import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/server/db';
import { safeRead } from '@/server/db-guard';
import { askQuestion, isConfigured } from '@/server/ai/gemini';
import { getLanguage } from '@/server/i18n';
import { isKnownLanguage, languageMeta } from '@/content/i18n';
import { categoryLabel } from '@/content/labels';
import { currentUser } from '@/server/auth/session';
import { asksForRecitedText } from '@/content/recitation';
import { AARTIS, aartiAnswer } from '@/content/aartis';
import { granthAnswer } from '@/content/granths';
import { COLLECTION } from '@/content/recordings';

/**
 * POST /api/ask
 *
 * The browser talks to this, never to Google. That indirection is the entire
 * reason the API key stays secret: this route reads the key from the server
 * environment, calls Google, and returns only the answer text.
 *
 * Also writes the question to `asked_questions` before answering, so the owner
 * can see what people are actually asking — including the ones the AI could not
 * answer, which is a to-do list rather than a failure.
 */

// Voice input needs a secure context, and this route is rate-limited by the
// ledger rather than by IP because the whole point is that many visitors share
// one address in some areas.
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  question: z.string().trim().min(3).max(800),
  category: z.string().trim().max(80).optional().default(''),
  lang: z.string().trim().max(10).optional(),
});

/** Words that mean the question is incomplete or a test. */
const TRIVIAL = new Set([
  'हाय',
  'हैलो',
  'नमस्ते',
  'नमस्कार',
  'test',
  'ok',
  'okay',
  'जी',
  'हाँ',
  'ना',
  'thanks',
  'धन्यवाद',
]);

export async function POST(request: Request) {
  /*
   * Sign in first.
   *
   * The owner decided this: nobody may ask anything until they have an account.
   * That is their service and their decision, and it is enforced here rather
   * than in the page, because a page is a suggestion and anything can post to
   * this endpoint without ever loading it.
   *
   * ── What it costs, and it is a real cost ─────────────────────────────────
   *
   * Every anonymous visitor now meets a form before the thing they came for. The
   * people this site is written for are elderly, often cannot read or write
   * easily, and are frequently on a borrowed phone. Asking somebody to choose a
   * name and invent a password before they may ask whether their mother's cough
   * needs a doctor will lose most of them before they begin.
   *
   * This is written down because it is a consequence of the decision rather than
   * a reason to reverse it, and it should not turn up later as a surprise. It is
   * two blocks to lift: this one, and the gate in the ask box.
   *
   * ── One thing the owner should know before this ships ────────────────────
   *
   * There is no database behind sign-in yet. So sign-in always fails, and this
   * gate means nobody can ask anything at all until it does. The service goes
   * from open to closed the moment this deploys, not gradually.
   */
  const user = await currentUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, needsLogin: true, fallback: true, reasonKey: 'ask.signInFirst' },
      { status: 401 },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, fallback: true, reason: 'अनुरोध समझ नहीं आया।' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, fallback: true, reason: 'कृपया अपना प्रश्न थोड़ा और साफ़ लिखें।' },
      { status: 400 },
    );
  }

  const { question, category } = parsed.data;

  /*
   * Did they ask for an aarti, a bhajan, a song, a katha?
   *
   * The answer is still written in full — the words are what the visitor came
   * for — but the answer card does not offer to read it aloud. An aarti read in
   * a computer voice, without its chaal, is not the thing the visitor asked for;
   * the owner would rather have the words alone. See `content/recitation.ts`.
   */
  const recited = asksForRecitedText(question);

  /*
   * Which language the answer is written in.
   *
   * The cookie is the channel the whole site uses, and it is the right default:
   * every page was rendered from it, so it matches what the visitor is looking
   * at. The body carries the same code — the ask box sends the language its own
   * page is in — and that copy exists for the browsers where the cookie does not
   * arrive: private mode, the webview inside a messaging app, and "block all
   * cookies". There the page still renders correctly, because the language is in
   * the address (`/or/...`), but this POST goes to `/api/ask`, which carries no
   * language in its path. Trusting the cookie alone meant an Odia page asked its
   * question and got a Hindi answer back, with nothing on the page to explain
   * why. So the body is honoured when it names a language the site actually
   * offers; the cookie wins only when it does not.
   */
  const cookieLanguage = await getLanguage();
  const askedLanguage = parsed.data.lang;
  const language =
    askedLanguage && isKnownLanguage(askedLanguage) && askedLanguage !== cookieLanguage.code
      ? languageMeta(askedLanguage)
      : cookieLanguage;
  const languageCode = language.code;

  /*
   * ── An aarti's words are stored, not generated ────────────────────────────
   *
   * The model used to be asked to recite. It cannot: it invented lines that are
   * in no aarti, and once wrote the site's own name into the verse. The owner's
   * words were "कौनसी भाषा है ये भी नहीं पता", and he was right.
   *
   * So a question that names a deity and asks for its aarti is answered from
   * `content/aartis.ts` — words checked against the recording on `/aarti` — and
   * never from the model. A deity whose text is not verified there gets an
   * honest "not yet, and here is what is", not an invention. Everything else,
   * including "आरती कैसे करें", still goes to the model.
   */
  const stored = aartiAnswer(question, languageCode);

  /*
   * ── And the granths: chalisa, sahasranama, haripath, Gita ─────────────────
   *
   * The owner asked for the same treatment here, in the same words: whichever
   * text the visitor names is the one that must appear, and it must be heard in
   * a real voice. So a named chalisa, stotra, mantra or paath is answered from
   * `content/granths.ts`, with the recording of that same text played inline.
   *
   * Aarti first: "हनुमान आरती" and "हनुमान चालीसा" are different texts and both
   * are stored, and the deity word alone must not decide between them.
   */
  const granth = stored ? null : granthAnswer(question, languageCode);

  /*
   * ── When the aarti being asked for is one of the recordings ───────────────
   *
   * The words are answered from the library, but the visitor who asked to
   * *hear* it then had to leave the page and find it on `/aarti`. The owner's
   * report was "गाकर सुनावो" — sing it — and a link is not singing.
   *
   * So the recording's own file goes back with the answer, and the card plays
   * it. It is the publisher's MP3, unaltered, with the singer and licence shown
   * beside it: the same rules as the listening page, since it is the same file.
   */
  const recording = stored?.slug ? COLLECTION.find((r) => r.slug === stored.slug) : undefined;

  /*
   * ── And when the site has no file of its own ─────────────────────────────
   *
   * The owner's complaint after the first attempt was that the listen button
   * had disappeared altogether. He was right: a visitor who asked for an aarti
   * should be able to hear *that* aarti, and if this site cannot supply the
   * file, the answer is to play the singer's own recording from where it is
   * published — not to fall silent, and never to substitute another aarti.
   *
   * So the aarti's own entry carries the video of that aarti, on the channel
   * that owns it. It is sent back here and played embedded in the card.
   */
  const aartiText = stored?.slug ? AARTIS.find((a) => a.slug === stored.slug) : undefined;
  const video = recording
    ? undefined
    : aartiText?.video
      ? { id: aartiText.video.id, title: aartiText.name, credit: aartiText.video.channel }
      : granth
        ? { id: granth.video.id, title: granth.name, credit: granth.video.channel }
        : undefined;

  // A greeting is not a question. Answering one wastes a metered call and tells
  // the visitor something is broken.
  //
  // Matched in several scripts, not just Devanagari: a visitor who has chosen
  // Tamil will say "வணக்கம்", and checking only Hindi would spend a metered
  // call answering a greeting and return a blank-feeling result to someone who
  // never asked anything.
  const greeting = question.replace(/[।.!?।]/g, '').trim().toLowerCase();
  if (TRIVIAL.has(greeting) || isGreetingIn(languageCode, greeting)) {
    return NextResponse.json({
      ok: false,
      fallback: true,
      reasonKey: 'ask.welcome',
      reason: 'आपका स्वागत है! नीचे अपनी समस्या लिखिए या कोई श्रेणी चुनिए।',
    });
  }

  const found = stored ?? granth;
  const result = found
    ? { ok: true, answer: found.answer, fallback: false }
    : await askQuestion(languageCode, question, category);

  /*
   * No database lookup, deliberately.
   *
   * There was a fallback here that matched the question against the sixteen
   * stored articles and returned the best one as the answer. It is gone, because
   * the owner said the only thing that is wanted is a direct answer:
   *
   *   "I don't want an article for any question. I want a direct answer. What is
   *    the use of an article for the user? He wants an immediate answer to his
   *    question."
   *
   * The objection is correct and the fallback deserved to go. A matched article
   * is not an answer to the question that was asked. Someone asking about
   * something they are actually experiencing got a page about something else and
   * had to work out whether it applied to them — that is more work than the
   * problem, not less.
   *
   * The articles stay as pages. They are worth having and are linked from the
   * topic list below. They are just no longer dressed up as answers.
   */

  /*
   * When there is no answer at all, hand back the site's own subject list.
   *
   * Without this the visitor reads "we do not have a direct answer" and reaches
   * the end of the page. That is a dead end, and a dead end on a help site is
   * indistinguishable from the site being useless — which is exactly the
   * complaint that prompted this.
   *
   * Nine links turn it into "not this one question, but here is everything we
   * do cover", and most of the sixteen articles sit under one of these. It costs
   * one small query and it only runs when there is genuinely nothing to say.
   */
  const topics =
    result.ok
      ? []
      : await safeRead(
          'ask:topics',
          () =>
            prisma.category.findMany({
              where: { isActive: true },
              orderBy: { sortOrder: 'asc' },
              select: { slug: true, title: true },
            }),
          [],
        );

  /*
   * The ledger is best-effort and deliberately never blocks the answer.
   *
   * `asked_questions` is both the owner's "what are people asking" list and the
   * daily cap on AI spend. Losing a write means the cap under-counts, so it is
   * worth logging loudly — but a visitor who has just been told how to deal with a
   * fire should not be handed an error page because their question could not be
   * filed. The answer has already been generated and paid for.
   */
  const fromCache = 'cached' in result && result.cached === true;

  try {
    await prisma.askedQuestion.create({
      data: {
        question,
        category,
        wasAnswered: result.ok,
        wasFailed: !result.ok,
        /*
         * Which provider actually answered, not which one was tried first.
         *
         * The daily cap counts rows where this is "gemini", so writing it here
         * is what stops the keyless providers from spending the keyed one's
         * allowance. Without the column every answered question counted, and
         * Gemini was being skipped for the day while it still had quota.
         */
        provider: result.ok ? (fromCache ? '' : (result.provider ?? '')) : '',

        /*
         * Which model inside that provider answered, by name.
         *
         * Google's free allowance is counted per model, so this column is what
         * makes tomorrow's count correct. Without it every Gemini answer was
         * added into one pile and divided by the number of models afterwards,
         * which is arithmetically fine and factually wrong: it cannot tell that
         * model one has spent its twenty while models two to six have spent
         * none, so the day gets declared over and forty untouched calls sit
         * there being unusable.
         *
         * Empty for the keyless providers, which have no allowance to keep
         * track of, and for anything that failed.
         */
        model: result.ok ? (fromCache ? '' : (result.model ?? '')) : '',
      },
      select: { id: true },
    });
  } catch (error) {
    console.error('[ask] could not record the question:', error);
  }

  return NextResponse.json({
    ...result,
    ...(recited || found ? { recited: true } : {}),
    ...(recording
      ? {
          audio: {
            src: recording.src,
            title: recording.titleDeva,
            credit: recording.credit,
            licence: recording.licence,
          },
        }
      : video
        ? { video }
        : {}),
    ...(topics.length > 0
      ? {
          topics: topics.map((topic) => ({
            ...topic,
            title: categoryLabel(languageCode, topic.slug, 'title', topic.title),
          })),
        }
      : {}),
  });
}

/**
 * Greetings in the scripts most of the offered languages use.
 *
 * Deliberately a short list and not a full language table. A greeting is cheap to
 * miss — the cost of not recognising one is one wasted answer — while a long
 * hardcoded list of foreign words is a second translation file to keep in step
 * with `i18n.ts`, for very little gain.
 */
function isGreetingIn(language: string, text: string): boolean {
  const sets: Record<string, string[]> = {
    ta: ['வணக்கம்', 'நமச்சிவ'],
    te: ['నమస్కారం'],
    bn: ['নমস্কার', 'আসসালামু'],
    ml: ['നമസ്കാരം'],
    kn: ['ನಮಸ್ಕಾರ'],
    gu: ['નમસ્તે'],
    mr: ['नमस्कार'],
    pa: ['ਸਤਿਸ੍ਰੀਅਕਾਲ'],
    ur: ['السلام علیکم'],
    ar: ['مرحبا', 'السلام عليكم'],
    es: ['hola', 'buenos días'],
    en: ['hello', 'hi there'],
  };

  const words = sets[language];
  if (!words) return false;
  return words.some((w) => text === w || text.startsWith(w));
}

/** GET tells the client whether AI is available, so the UI can say so honestly. */
export async function GET() {
  return NextResponse.json(
    { configured: isConfigured() },
    { headers: { 'cache-control': 'no-store' } },
  );
}