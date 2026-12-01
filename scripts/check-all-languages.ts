/*
 * Every language, every main page: is there any Devanagari left that a visitor
 * would read?
 *
 *   npx tsx scripts/check-all-languages.ts
 *
 * The Python checker covers eleven languages in depth and also looks for Latin
 * leaking into non-Latin pages. This one is the wide sweep: all 25 languages in
 * the switcher, on the pages that carry no Hindi content. A Devanagari run here
 * means a string was missed — the exact bug the owner reported.
 */
import { LANGUAGES } from '../src/content/i18n';

const BASE = process.env.VS_BASE ?? 'http://127.0.0.1:3001';

// Pages whose text is all interface. Articles, reviews and the memorial story
// are Hindi by design, so they are not in this list.
const PAGES = ['/', '/sahayata', '/samaroh', '/madad', '/pustakalay', '/gharguti'];

// These languages are written in Devanagari, so Devanagari on their pages is
// correct and is not counted.
const DEVANAGARI_LANGUAGES = new Set(['hi', 'mr', 'ne', 'sa', 'kok', 'mai', 'doi', 'brx']);

const DEVANAGARI = /[\u0900-\u0963\u0966-\u097F]/;

function visible(html: string): string {
  return html
    .replace(/<(script|style|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ');
}

async function fetchPage(path: string, code: string): Promise<string> {
  const response = await fetch(`${BASE}${path}`, {
    headers: { Cookie: `vs-lang=${code}`, 'User-Agent': 'check-all-languages/1.0' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return visible(await response.text());
}

const faults: { code: string; path: string; text: string }[] = [];
let checked = 0;

async function main(): Promise<void> {
  for (const language of LANGUAGES) {
    if (DEVANAGARI_LANGUAGES.has(language.code)) continue;
    for (const path of PAGES) {
      checked++;
      try {
        const text = await fetchPage(path, language.code);
        const runs = text.match(new RegExp(`[^\\s]*${DEVANAGARI.source}[^\\s]*`, 'g'));
        if (runs && runs.length > 0) {
          faults.push({ code: language.code, path, text: runs.slice(0, 3).join(' | ').slice(0, 90) });
        }
      } catch (error) {
        faults.push({ code: language.code, path, text: `ERROR ${(error as Error).message}` });
      }
    }
  }

  for (const fault of faults) {
    console.log(`  ${fault.code.padEnd(4)} ${fault.path.padEnd(14)} ${fault.text}`);
  }

  console.log(
    `\n  ${checked - faults.length} of ${checked} page-and-language combinations have no Devanagari left.`,
  );
  process.exit(faults.length === 0 ? 0 : 1);
}

void main();
