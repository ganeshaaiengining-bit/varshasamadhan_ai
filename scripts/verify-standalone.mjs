/**
 * ===========================================================================
 *  VERIFY THE ALL-IN-ONE PAGE
 * ===========================================================================
 *
 * Opens `index.html` in headless Chrome over the DevTools Protocol and checks
 * the things that were actually broken before, rather than checking that a file
 * exists.
 *
 * Run:  node scripts/verify-standalone.mjs [url]
 *
 * ── What is checked, and why each one earned its place ────────────────────
 *
 *  1. It opens in Hindi. Automatic language guessing is wrong for this
 *     audience: most visitors read Devanagari, and a browser set to English
 *     should not silently change their language.
 *
 *  2. Choosing a language changes *every* marked word. This is the bug that
 *     started all this: the picker wrote `<html lang>` and nothing else, so the
 *     page looked identical in every language. A check that only asserted
 *     `document.documentElement.lang` would have passed on the broken version,
 *     so the assertion here is on the *text*: after switching to English, no
 *     translated element may still contain Devanagari.
 *
 *  3. Text that is not marked is not silently left behind. The script reports
 *     any element carrying a `data-i18n` key with no entry in the chosen
 *     language, so a missing translation is visible rather than invisible.
 *
 *  4. The choice survives a reload, because a language picker that forgets is
 *     the same as no picker.
 *
 *  5. Arabic and Urdu flip the page to right-to-left. A translated page laid
 *     out left-to-right is not translated.
 *
 *  6. The helpline numbers follow the country. India 112, Britain 999, the
 *     United States 911 — three different numbers from one page, because a
 *     single world number does not exist.
 *
 *  7. Nothing is fetched from another origin. The page must work with no
 *     internet at all, so a single CDN link would undermine the whole idea.
 *
 *  8. No sideways scrolling at 360, 768 or 1440 px. A help page that cannot be
 *     read on a small phone has failed at the first step.
 *
 * Exit code is 0 only when every check passes.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SHOTS = join(ROOT, 'shots');

const URL_UNDER_TEST = process.argv[2] || 'http://localhost:3002/index.html';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── results ─────────────────────────────────────────────────────────────── */

const results = [];
function check(pass, name, detail = '') {
  results.push({ pass, name, detail });
  const mark = pass ? '  ok  ' : ' FAIL ';
  console.log(`  [${mark}] ${name}${detail ? ` — ${detail}` : ''}`);
  return pass;
}

/* ── a minimal CDP client ────────────────────────────────────────────────── */

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`${method} timed out`));
        }
      }, 60_000);
    });
  }

  /** Evaluate an expression in the page and return its value. */
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'page threw');
    }
    return res.result.value;
  }
}

function findChrome() {
  for (const path of CHROME_CANDIDATES) if (existsSync(path)) return path;
  throw new Error('Chrome or Edge not found');
}

/* ── the run ─────────────────────────────────────────────────────────────── */

async function main() {
  console.log(`\n  all-in-one page: ${URL_UNDER_TEST}\n`);

  // Reachability first, so a forgotten server produces one clear line rather
  // than sixty confusing CDP timeouts.
  try {
    const res = await fetch(URL_UNDER_TEST, { signal: AbortSignal.timeout(15_000) });
    check(res.ok, 'page is served', `HTTP ${res.status}`);
    if (!res.ok) return finish();
    const html = await res.text();
    check(html.length > 40_000, 'page is the full file', `${Math.round(html.length / 1024)} KB`);
    check(
      !/<script[^>]+src=/i.test(html),
      'no external script tags',
      'everything is inline',
    );
    check(
      !/<link[^>]+href=["']https?:/i.test(html),
      'no external stylesheets or fonts',
      'works with no internet',
    );
  } catch (err) {
    check(false, 'page is served', err.message);
    return finish();
  }

  const profile = mkdtempSync(join(tmpdir(), 'vs-verify-'));
  const port = 9800 + Math.floor(Math.random() * 150);

  const chrome = spawn(
    findChrome(),
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--mute-audio',
      // Realistic autoplay policy: the invitation must appear when sound is
      // refused, instead of the page silently doing nothing.
      '--autoplay-policy=document-user-activation-required',
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${port}`,
      '--window-size=1440,1000',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let cdp;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      const deadline = Date.now() + 25_000;
      const attempt = async () => {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/json/list`);
          const targets = await res.json();
          const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (page) return resolve(page.webSocketDebuggerUrl);
        } catch {
          /* not listening yet */
        }
        if (Date.now() > deadline) return reject(new Error('Chrome did not open its port'));
        await sleep(200);
        void attempt();
      };
      void attempt();
    });

    const ws = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('CDP socket failed')), { once: true });
    });

    cdp = new Cdp(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: URL_UNDER_TEST });
    await sleep(2200);

    /* ── 1. default language ─────────────────────────────────────────────── */

    const boot = await cdp.eval(`(() => {
      const g = (s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : ''; };
      const marked = [...document.querySelectorAll('[data-i18n]')].length;
      return {
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        marked,
        tagline: g('[data-i18n="home.tagline"]'),
        askLabel: g('[data-i18n="ask.label"]'),
        send: g('button[type="submit"][data-i18n="ask.send"]'),
        helpline: g('[data-i18n="helpline.title"]'),
        primary: g('#primaryNum'),
        country: g('#countryName'),
        eyebrow: g('[data-i18n="kicker"]'),
        title: document.title,
        langOptions: document.querySelectorAll('#langTop option').length,
        countryOptions: document.querySelectorAll('#countryTop option').length,
        sunPainted: (() => {
          // The hero sun specifically. Asking for .sun__body alone finds the
          // 40px logo in the rail first, which made this check fail on a page
          // whose sun was perfectly fine.
          const el = document.querySelector('.sky .sun__body');
          if (!el) return false;
          const cs = getComputedStyle(el);
          /*
           * offsetWidth, not getBoundingClientRect.
           *
           * The sun rises — its entrance animation scales it from 0.82 to 1 over
           * two seconds. Measuring mid-animation returned 139px against a 140px
           * threshold, so this check passed or failed depending on how quickly
           * Chrome had painted. Layout size is unaffected by a transform, which
           * is exactly what should be measured here.
           */
          return (
            cs.backgroundImage.includes('gradient') && el.offsetWidth >= 140 && el.offsetWidth === el.offsetHeight
          );
        })(),
        brandLayers: document.querySelectorAll('.brand__rim, .brand__body, .brand__face').length,
        /*
         * Computed font sizes, because CSS fails silently.
         *
         * An invalid math expression drops the whole declaration and leaves the
         * browser default in place — no error, no warning, just a heading that
         * is 32px when it should be 56px. Reading the resolved value is the only
         * way to notice.
         */
        h1Size: parseFloat(getComputedStyle(document.querySelector('h1')).fontSize),
        h2Size: parseFloat(getComputedStyle(document.querySelector('h2')).fontSize),
        numSize: parseFloat(getComputedStyle(document.getElementById('primaryNum')).fontSize),
        /*
         * All three layers carry the same text, so they must measure the same.
         * Comparing them is a far better test than an arbitrary pixel count:
         * it catches a collapsed or misaligned layer, which is the failure that
         * makes the 3D effect look broken.
         */
        layerWidths: ['.brand__rim', '.brand__body', '.brand__face'].map((s) => {
          const el = document.querySelector(s);
          return el ? Math.round(el.getBoundingClientRect().width) : 0;
        }),
      };
    })()`);

    check(boot.lang === 'hi', 'opens in Hindi', `lang="${boot.lang}"`);
    check(boot.dir === 'ltr', 'Devanagari page is left-to-right', `dir="${boot.dir}"`);
    check(
      /[\u0900-\u097F]/.test(boot.tagline),
      'hero text is Devanagari on first open',
      boot.tagline.slice(0, 42),
    );
    check(boot.marked >= 40, 'many strings are marked translatable', `${boot.marked} elements`);
    check(boot.langOptions >= 18, 'language list is populated', `${boot.langOptions} languages`);
    check(boot.countryOptions >= 60, 'country list is populated', `${boot.countryOptions} countries`);
    check(boot.sunPainted, 'sun is drawn, not a missing image');
    check(boot.brandLayers === 3, 'title has three stacked layers', `${boot.brandLayers}`);
    const [rimW, bodyW, faceW] = boot.layerWidths;
    check(
      faceW > 140 && Math.abs(rimW - faceW) <= 2 && Math.abs(bodyW - faceW) <= 2,
      'the three title layers line up exactly',
      `${rimW} / ${bodyW} / ${faceW} px`,
    );
    check(
      boot.h1Size >= 40,
      'the name is set at hero size, not the browser default',
      `${boot.h1Size}px`,
    );
    check(boot.h2Size >= 24, 'section headings are scaled', `${boot.h2Size}px`);
    check(boot.numSize >= 36, 'the emergency number is unmissable', `${boot.numSize}px`);

    /* ── 2. switching language rewrites the page ─────────────────────────── */

    const switched = await cdp.eval(`(async () => {
      const sel = document.getElementById('langTop');
      const before = {};
      for (const el of document.querySelectorAll('[data-i18n]')) before[el.dataset.i18n] = el.textContent.trim();

      sel.value = 'en';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 60));

      const after = {};
      for (const el of document.querySelectorAll('[data-i18n]')) after[el.dataset.i18n] = el.textContent.trim();

      const stillDevanagari = [];
      const unchanged = [];
      for (const key of Object.keys(after)) {
        if (/[\\u0900-\\u097F]/.test(after[key])) stillDevanagari.push(key + '=' + after[key]);
        if (before[key] === after[key]) unchanged.push(key);
      }

      // Text on the page that is NOT marked, so it can never translate.
      //
      // Three things are legitimately excluded rather than counted:
      //   · the name of the site, which is a name and does not translate;
      //   · <option> text in the language picker, which shows each language in
      //     its own script on purpose — that is the meaning of the list;
      //   · the helpline numbers and their labels, which are reference data
      //     printed bilingually so a Kenyan can read "Police / Dhaika".
      //
      // <script> and <style> are excluded because their *source text* is not
      // page text; without that, the hex colours in the comments were reported
      // as untranslated Devanagari.
      const DATA_REGIONS = 'option, #brand, #secondaryList, #countryName, #footNumber';
      const SITE_NAME = 'वर्षा समाधान AI';
      const looseText = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const raw = (n.nodeValue || '').trim();
        if (raw.length < 3) continue;
        if (!/[\\u0900-\\u097F]/.test(raw)) continue;

        const parent = n.parentElement;
        if (!parent) continue;
        if (parent.closest('script, style, noscript, template')) continue;
        if (parent.dataset.i18n || parent.closest('[data-i18n]')) continue;
        if (parent.closest(DATA_REGIONS)) continue;

        // The site's own name may appear outside #brand — in the drawer header
        // and the footer. Strip it, and if nothing else is left, it was only
        // ever the name.
        const stripped = raw.split(SITE_NAME).join('').replace(/[©·•|—–\\-\\s]+/g, '');
        if (!stripped) continue;

        looseText.push(raw.slice(0, 40));
      }

      return {
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        title: document.title,
        tagline: after['home.tagline'],
        send: after['ask.send'],
        stillDevanagari,
        unchanged,
        looseText: [...new Set(looseText)].slice(0, 12),
        totals: Object.keys(after).length,
      };
    })()`);

    check(switched.lang === 'en', 'picker sets the document language', `lang="${switched.lang}"`);
    check(
      /[A-Za-z]/.test(switched.tagline) && !/[\u0900-\u097F]/.test(switched.tagline),
      'hero text changed to English',
      switched.tagline,
    );
    check(
      switched.stillDevanagari.length === 0,
      'no translated element still shows Devanagari',
      switched.stillDevanagari.length
        ? `${switched.stillDevanagari.length} left: ${switched.stillDevanagari.slice(0, 4).join(', ')}`
        : `all ${switched.totals} rewritten`,
    );
    check(
      switched.looseText.length === 0,
      'no unmarked Devanagari left behind',
      switched.looseText.length ? switched.looseText.join(' | ') : 'all text is marked',
    );
    const changed = switched.totals - switched.unchanged.length;
    check(
      changed >= switched.totals * 0.9,
      'nearly every string actually changed',
      `${changed} of ${switched.totals}`,
    );

    /* ── 3. the choice survives a reload ────────────────────────────────── */

    await cdp.send('Page.reload');
    await sleep(1800);
    const reloaded = await cdp.eval(`(() => ({
      lang: document.documentElement.lang,
      tagline: (document.querySelector('[data-i18n="home.tagline"]') || {}).textContent || '',
      picker: document.getElementById('langTop').value,
      country: document.getElementById('countryTop').value,
    }))()`);
    check(
      reloaded.lang === 'en' && reloaded.picker === 'en',
      'language survives a reload',
      `lang="${reloaded.lang}", picker="${reloaded.picker}"`,
    );

    /* ── 4. every offered language must actually speak ──────────────────── */

    /*
     * The original bug behind all of this, restated as a test: the picker
     * offered eighteen languages but only nine had strings, so the rest fell
     * back to English and the page looked unchanged. Asserting `<html lang>`
     * would have passed. Asserting the *text* catches it: every language other
     * than English and Hindi must produce a tagline different from both.
     */
    const sweep = await cdp.eval(`(async () => {
      const sel = document.getElementById('langTop');
      const codes = [...sel.options].map(o => o.value);
      const tag = () => document.querySelector('[data-i18n="home.tagline"]').textContent.trim();
      const out = [];
      for (const code of codes) {
        sel.value = code;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 30));
        out.push({
          code,
          lang: document.documentElement.lang,
          dir: document.documentElement.dir,
          tagline: tag(),
          title: document.title,
        });
      }
      return out;
    })()`);

    const enTag = (sweep.find((s) => s.code === 'en') || {}).tagline;
    const hiTag = (sweep.find((s) => s.code === 'hi') || {}).tagline;

    check(sweep.length >= 18, 'the picker offers every language', `${sweep.length} languages`);
    check(
      sweep.every((s) => s.lang === s.code),
      'each choice sets the matching document language',
      sweep.map((s) => s.lang).join(' '),
    );

    const silent = sweep.filter(
      (s) => s.code !== 'en' && s.code !== 'hi' && (s.tagline === enTag || s.tagline === hiTag || !s.tagline),
    );
    check(
      silent.length === 0,
      'no language silently falls back to English or Hindi',
      silent.length ? silent.map((s) => s.code).join(', ') : `all ${sweep.length} have their own text`,
    );

    const dirWrong = sweep.filter((s) => (s.code === 'ar' || s.code === 'ur') !== (s.dir === 'rtl'));
    check(
      dirWrong.length === 0,
      'only the right-to-left languages flip the page',
      dirWrong.length ? dirWrong.map((s) => `${s.code}=${s.dir}`).join(', ') : 'ok',
    );

    const ar = sweep.find((s) => s.code === 'ar') || {};
    check(/[\u0600-\u06FF]/.test(ar.tagline || ''), 'Arabic text is really Arabic', (ar.tagline || '').slice(0, 30));
    const zh = sweep.find((s) => s.code === 'zh') || {};
    check(/[\u4E00-\u9FFF]/.test(zh.tagline || ''), 'Chinese text is really Chinese', (zh.tagline || '').slice(0, 24));

    check(
      sweep.every((s) => /वर्षा समाधान AI|Varsha Samadhan AI/.test(s.title)),
      'the tab keeps the site name in every language',
      (sweep.find((s) => s.code === 'hi') || {}).title,
    );

    /* ── 5. country-based helplines ─────────────────────────────────────── */

    const countries = await cdp.eval(`(async () => {
      const sel = document.getElementById('countryTop');
      const read = async (code) => {
        sel.value = code;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 40));
        return {
          code,
          primary: document.getElementById('primaryNum').textContent.trim(),
          href: document.getElementById('primaryNum').getAttribute('href'),
          name: document.getElementById('countryName').textContent.trim(),
          secondary: document.querySelectorAll('#secondaryList li a').length,
          foot: document.getElementById('footNumber').textContent.trim(),
        };
      };
      return [await read('IN'), await read('GB'), await read('US'), await read('KE'), await read('BR')];
    })()`);

    const byCode = Object.fromEntries(countries.map((c) => [c.code, c]));
    check(byCode.IN.primary === '112', 'India shows 112', byCode.IN.primary);
    check(byCode.GB.primary === '999', 'Britain shows 999', byCode.GB.primary);
    check(byCode.US.primary === '911', 'United States shows 911', byCode.US.primary);
    check(byCode.KE.primary === '112', 'Kenya shows 112', byCode.KE.primary);
    check(byCode.BR.primary === '190', 'Brazil shows 190', byCode.BR.primary);
    check(
      byCode.IN.secondary >= 3,
      'India lists its extra services',
      `${byCode.IN.secondary} secondary numbers`,
    );
    check(
      countries.every((c) => /^tel:\d+$/.test(c.href)),
      'every number is a writable tel: link',
      countries.map((c) => c.href).join(' '),
    );

    /* ── 6. photographs of three languages, then back to Hindi ──────────── */

    /*
     * Proof that has to be looked at, not just counted. The numbers above say
     * the strings differ; these say the page still looks like a page once they
     * have changed — which is the part a translated string can still ruin.
     */
    mkdirSync(SHOTS, { recursive: true });
    for (const code of ['en', 'ar']) {
      await cdp.eval(`(async () => {
        const l = document.getElementById('langTop');
        l.value = '${code}'; l.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 120));
      })()`);

      /*
       * In a right-to-left page the rail and the space reserved for it both
       * have to move. They were pinned with physical properties once, and the
       * result was a rail sitting on top of the answer box in Arabic — a bug
       * that no string comparison would ever find.
       */
      if (code === 'ar') {
        const rtl = await cdp.eval(`(() => {
          const rail = document.querySelector('.bar').getBoundingClientRect();
          const card = document.querySelector('#askForm').getBoundingClientRect();
          const vw = document.documentElement.clientWidth;
          return {
            railLeft: Math.round(rail.left),
            railRight: Math.round(rail.right),
            cardLeft: Math.round(card.left),
            cardRight: Math.round(card.right),
            vw,
            overlap: !(card.right <= rail.left || card.left >= rail.right),
          };
        })()`);
        check(
          !rtl.overlap,
          'RTL moves the rail and keeps content clear of it',
          rtl.overlap
            ? `card ${rtl.cardLeft}-${rtl.cardRight} overlaps rail ${rtl.railLeft}-${rtl.railRight}`
            : `rail ${rtl.railLeft}-${rtl.railRight}, card ${rtl.cardLeft}-${rtl.cardRight}`,
        );
        check(
          rtl.railRight >= rtl.vw - 2,
          'the rail sits on the right in Arabic',
          `edge at ${rtl.railRight} of ${rtl.vw}`,
        );
      }

      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      writeFileSync(join(SHOTS, `standalone-lang-${code}.png`), Buffer.from(shot.data, 'base64'));
    }

    await cdp.eval(`(async () => {
      const l = document.getElementById('langTop');
      l.value = 'hi'; l.dispatchEvent(new Event('change', { bubbles: true }));
      const c = document.getElementById('countryTop');
      c.value = 'IN'; c.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 80));
    })()`);

    /* ── 7. nothing came from another origin ────────────────────────────── */

    const external = await cdp.eval(`(() => {
      const bad = [];
      for (const e of performance.getEntriesByType('resource')) {
        try {
          const u = new URL(e.name);
          if (u.origin !== location.origin && u.protocol.startsWith('http')) bad.push(e.name);
        } catch (_) {}
      }
      return bad;
    })()`);
    check(
      external.length === 0,
      'no request left this machine',
      external.length ? external.join(', ') : 'all resources are inline or local',
    );

    /* ── 8. layout at three widths, with screenshots ────────────────────── */

    mkdirSync(SHOTS, { recursive: true });
    for (const [w, h, label] of [
      [360, 800, 'phone'],
      [768, 1024, 'tablet'],
      [1440, 1000, 'desktop'],
    ]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: w < 700,
      });
      await sleep(700);

      const layout = await cdp.eval(`(() => {
        const de = document.documentElement;
        const overflow = de.scrollWidth - de.clientWidth;
        const wide = [];
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.right <= de.clientWidth + 1.5) continue;

          // Decorative artwork is meant to bleed past the edge and is clipped by
          // its own container; the rays, the glow and the sun's halo are all
          // marked aria-hidden for exactly this reason.
          if (el.closest('[aria-hidden="true"]')) continue;

          wide.push((el.className || el.tagName).toString().slice(0, 34) + ' @' + Math.round(r.right));
        }
        const field = document.querySelector('#ask');
        return {
          overflow,
          wide: [...new Set(wide)].slice(0, 8),
          railVisible: getComputedStyle(document.querySelector('.bar')).position === 'fixed',
          sun: document.querySelector('.sky .sun').offsetWidth,
          fieldWidth: field ? Math.round(field.getBoundingClientRect().width) : 0,
        };
      })()`);

      /*
       * Both numbers are needed.
       *
       * `scrollWidth - clientWidth` only reports overflow that the document can
       * actually scroll to. `body { overflow-x: hidden }` prevents that, so a
       * form control hanging off the right edge reports zero overflow and looks
       * fine to the check while a real visitor sees a clipped select. The list
       * of elements past the edge is the part that catches it.
       */
      check(
        layout.overflow <= 1 && layout.wide.length === 0,
        `nothing is clipped at ${w}px (${label})`,
        layout.overflow > 1 || layout.wide.length
          ? `${layout.overflow}px scrollable; past the edge: ${layout.wide.join('; ') || 'none'}`
          : 'all content inside the viewport',
      );

      // A second, stronger statement: forms and cards keep a readable width.
      check(
        layout.fieldWidth > 0 && layout.fieldWidth <= w,
        `controls fit at ${w}px (${label})`,
        `${layout.fieldWidth}px wide`,
      );

      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      writeFileSync(join(SHOTS, `standalone-${label}.png`), Buffer.from(shot.data, 'base64'));
    }

    /* ── 9. the opening-sound invitation ────────────────────────────────── */

    const sound = await cdp.eval(`(() => {
      const toast = document.getElementById('toast');
      return {
        exists: !!toast,
        visible: toast ? !toast.hidden : false,
        hasListen: !!document.getElementById('toastPlay'),
        buttons: document.querySelectorAll('[data-sound]').length,
        audio: typeof (window.AudioContext || window.webkitAudioContext) === 'function',
      };
    })()`);
    check(sound.audio, 'Web Audio is available in this browser');
    check(sound.buttons === 4, 'all four sound buttons are present', `${sound.buttons}`);
    check(
      sound.hasListen,
      'an invitation exists for when autoplay is refused',
      sound.visible ? 'showing (browser blocked sound)' : 'present, hidden after play',
    );

    /* ── 10. pressing a sound button must not throw ─────────────────────── */

    const played = await cdp.eval(`(async () => {
      try {
        document.querySelector('[data-sound="all"]').click();
        await new Promise(r => setTimeout(r, 400));
        const el = document.getElementById('soundState');
        return { ok: true, message: el ? el.textContent.trim() : '' };
      } catch (err) {
        return { ok: false, message: String(err && err.message || err) };
      }
    })()`);
    check(played.ok, 'pressing "all three" does not throw', played.message);

  } finally {
    try { chrome.kill(); } catch { /* already gone */ }
    await sleep(600);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* EPERM on Windows */ }
  }

  finish();
}

function finish() {
  const passed = results.filter((r) => r.pass).length;
  const total = results.length;
  console.log(`\n  ${passed}/${total} checks passed`);
  if (passed < total) {
    console.log('\n  failed:');
    for (const r of results.filter((x) => !x.pass)) {
      console.log(`    · ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
    }
  }
  console.log('');
  process.exitCode = passed === total ? 0 : 1;
}

main().catch((err) => {
  console.error(`\n  verifier crashed: ${err.message}\n`);
  process.exitCode = 1;
});
