import 'server-only';

import { isKnownLanguage, languageMeta } from '@/content/i18n';
import { askQuestion as ask, aiStatus } from './ask';
import { FALLBACK_MODELS, geminiKey, geminiModel, ollamaModel } from './providers';

/**
 * ===========================================================================
 *  AI — the public entry point
 * ===========================================================================
 *
 *  Everything in this file runs on the server and none of it may be imported by
 *  a client component. That is the whole reason it exists.
 *
 *  ── The rule ──────────────────────────────────────────────────────────────
 *  No API key is ever sent to the browser, never rendered into a page and never
 *  stored in the database. The browser calls *this* module, which calls the
 *  model. A key in front-end code is readable by anyone with Ctrl+U, and a
 *  stolen key is a bill waiting to happen in the owner's name.
 *
 *  ── Any question gets an answer ────────────────────────────────────────────
 *  The owner asked for this directly, and for five days the site could not do it
 *  because it only knew how to ask one service. Three are now tried in turn —
 *  see src/server/ai/providers.ts for why three and what each one is.
 *
 *  ── Why failures come back as keys, not sentences ──────────────────────────
 *  Every failure returns a 
easonKey such as sk.errorRateLimit rather than a
 *  finished Hindi sentence. The browser resolves it against whichever of the 18
 *  languages the visitor picked. Sending prose from here would mean a Tamil
 *  speaker was told their quota was finished in Hindi — the exact failure this
 *  project exists to avoid.
 */

export type { AskResult } from './ask';
import type { AskResult } from './ask';

/**
 * ===========================================================================
 *  REPEAT ANSWERS — the same question twice should not wait twice
 * ===========================================================================
 *
 * The owner's report was that a question sometimes has to be asked two or three
 * times before an answer appears. Part of that is the providers being slow or
 * refusing; part of it is that every one of those repeats started from nothing,
 * so the second ask paid the full price of the first.
 *
 * Once an answer exists it is kept here, keyed by language and by the exact
 * question that was sent (including the page context). A repeat is returned
 * immediately, without touching a provider or spending an allowance.
 *
 * ── Why this is in memory, and not in the database ─────────────────────────
 * The database is the right home for a cache that survives a restart, but the
 * answer text is not stored anywhere today and adding a column means a
 * migration against a database that is not always reachable. An in-process
 * cache needs no migration, cannot fail a question, and covers the case that
 * actually hurts: the same person asking again a few seconds later, on the
 * same warm server instance. It is bounded and expiring, so it cannot grow
 * without limit.
 */
const ANSWER_CACHE = new Map<
  string,
  { answer: string; provider?: AskResult['provider']; model?: string; at: number }
>();

const ANSWER_CACHE_TTL_MS = Number(process.env.ANSWER_CACHE_TTL_MS ?? 6 * 60 * 60 * 1000);
const ANSWER_CACHE_MAX = Number(process.env.ANSWER_CACHE_MAX ?? 200);

/** The same question with different spacing or case is the same question. */
function cacheKey(languageCode: string, question: string): string {
  return `${languageCode}|${question.toLowerCase().replace(/\s+/g, ' ').trim()}`;
}

function readCachedAnswer(key: string) {
  const hit = ANSWER_CACHE.get(key);
  if (!hit) return null;

  if (Date.now() - hit.at > ANSWER_CACHE_TTL_MS) {
    ANSWER_CACHE.delete(key);
    return null;
  }

  return hit;
}

function writeCachedAnswer(
  key: string,
  answer: string,
  provider?: AskResult['provider'],
  model?: string,
) {
  // Oldest first, so the cache is a rolling window rather than a leak.
  if (ANSWER_CACHE.size >= ANSWER_CACHE_MAX) {
    const oldest = ANSWER_CACHE.keys().next().value;
    if (oldest !== undefined) ANSWER_CACHE.delete(oldest);
  }

  ANSWER_CACHE.set(key, { answer, provider, model, at: Date.now() });
}


/** Whether the owner's Google key is present. Kept for the admin panel. */
export function isConfigured(): boolean {
  return geminiKey().length > 10;
}

/** The model name, for the admin panel and for logs. */
export { geminiModel, ollamaModel };

/** Which providers can answer right now. For the admin panel only. */
export { aiStatus };

/**
 * Counts today's Gemini answers, per model.
 *
 * ── Why the count is per model and not one total ─────────────────────────────
 * Google counts the free allowance **per model, per day**: twenty calls to each
 * model, counted separately. So the only honest way to know what is left is to
 * ask what has been spent on each model, and this returns one number per model.
 *
 * The single total that used to stand here was wrong in a way that only showed
 * up later in the day. It added up every Gemini answer and compared the sum to
 * one limit, so once the total passed it the whole provider was switched off —
 * including for models that had not been called even once. Two models were
 * sitting on an untouched forty calls each while visitors were sent to a
 * keyless service that answers one question every thirty seconds.
 *
 * Both numbers matter, so both are recorded: the rows say which provider
 * answered, and the new `model` column says which model inside it.
 *
 * Only answered questions are counted, not attempts. The row is written after
 * the provider answers, so this is a record of what happened rather than a
 * record of what was tried. A call that was made and then refused for the wrong
 * script is not counted, which is correct: it cost nothing that a retry would not
 * also cost, and counting it would make the cap stricter without making it safer.
 *
 * Rows written before the `model` column existed carry an empty model name, and
 * they are counted against the first model — the pinned one — which is where
 * they did in fact go. Otherwise today's allowance would appear untouched by
 * yesterday's spending, and the cap would be exactly as broken as before for as
 * long as those rows lived.
 */
async function callsTodayByModel(): Promise<Record<string, number>> {
  const { prisma } = await import('@/server/db');
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const rows = await prisma.askedQuestion.groupBy({
    by: ['model'],
    where: {
      createdAt: { gte: startOfDay },
      provider: 'gemini',
    },
    _count: { _all: true },
  });

  const counts: Record<string, number> = {};
  for (const row of rows) {
    counts[row.model || geminiModel()] = row._count._all;
  }
  return counts;
}


/**
 * The system instruction.
 *
 * This matters more than the model choice. The audience is elderly, often
 * low-literacy, and asking about health, debt and family crises. The prompt
 * therefore:
 *   • answers in the language the visitor chose, in plain words and short sentences
 *   • answers the question IN FULL — the owner's instruction is that the visitor
 *     should get as much of the information that bears on their question as the
 *     subject honestly supports, so that they can judge what is good for them.
 *     The old "at most five short paragraphs" rule produced answers that were
 *     too thin to act on, and it was the rule, not the token ceiling, that made
 *     them thin
 *   • says why, not only what: causes, what makes it better or worse, what to
 *     avoid, the signs it has turned serious, and which option suits whom
 *   • never translates a sacred text — an aarti, mantra or bhajan is given in its
 *     traditional words, transliterated into the visitor's script when needed,
 *     because a translated aarti is meaningless (the owner found one on the live
 *     site: the model had reworded a traditional hymn word by word into Marathi)
 *   • says when the honest answer is "go to a doctor" rather than guessing
 *   • knows what this website can do, so it never sends a visitor off to search
 *   • writes the language in its own script, never in Roman letters
 *   • never invents a government scheme, a helpline number or a price
 *   • ends with the first action to take, not a list of ten options
 *
 * ── Why the rules are written in English ───────────────────────────────────
 * The rules are instructions *to the model*, not to the visitor, and a model
 * follows them more reliably in one language than in eighteen. Naming the
 * target language in both its English and its native form is also what actually
 * works for languages with a large English-loanword vocabulary, where "Tamil"
 * alone can be read as an instruction to sprinkle the odd English word into the
 * answer. The earlier version of this prompt was written entirely in Hindi,
 * which made "answer in Hindi" a property of the prompt — and there was no way
 * to answer in anything else without rewriting it per language.
 */
export function systemInstruction(languageCode: string): string {
  const language = isKnownLanguage(languageCode) ? languageMeta(languageCode) : languageMeta('hi');

  return `You are "VARSHA SAMADHAN", a free help service. You answer questions from people who are often elderly, may not read or write easily, and may be listening to a phone speaker instead of reading a screen. They are asking about something real in their life — health, money, family, work, a government office, a ritual — and they need to understand it fully, so that they can judge what is good for them. A short, vague answer leaves them no better off than before they asked.

RULES, in this order:

1. Answer ONLY in ${language.english} (${language.native}). Use that language's own script. Do not translate the answer into another language, and do not add an English version afterwards.
2. Use everyday words for that language and short sentences. Avoid jargon. If a foreign word has no common local equivalent, use the local word instead.
3. HOW MUCH TO SAY — this decides the size of every ordinary answer, and a complete answer is what is wanted.
3a. Cover everything that genuinely bears on the question: what is happening and why; what makes it better or worse; what to do, step by step; what to avoid; the signs that it has turned serious; and what to do next. If the visitor asks more than one thing, answer each one of them.
3b. More useful detail is better than less. The visitor should finish the answer knowing more than they could have guessed, and knowing what is good for their own situation. Length follows the subject honestly: a simple question usually needs four to six short sections, a health, money, legal or family question six to ten, and a complicated one as many as it honestly takes, up to about a full page. Never cut a useful point just to keep the answer short.
3c. Do not pad. Do not repeat the question, do not restate the same idea in different words, do not write sentences that say nothing, and never write "and so on" instead of the thing itself.
3d. EXCEPTION, and it comes first when it applies: if the visitor asks for a COMPLETE TEXT — a list, a recipe, a step-by-step method, a story — then write the WHOLE thing. Every line and every step, in the correct order, from beginning to end. Do not summarise it, do not shorten it, do not pick "the important parts", and never write "and so on", "etc." or "likewise".
3d-1. BUT never write the words of a recited text from memory — this is the one thing that must not be guessed. An aarti, bhajan, song, prayer, mantra, stotra, challisa, katha or poem is not something you may reconstruct: a single wrong word turns a prayer into something that is not a prayer, and the visitor will sing it aloud without ever knowing it is wrong. If the exact text was not given to you in this conversation, do not write it, do not write a "close" version, do not write the first half and stop, and do not fill gaps with a line that sounds right. Say plainly, in their language, that the checked text of this one is not available on this site yet, and that the real sung recordings are on the site's aarti-and-bhajan page. Then, if it helps, explain in a few short lines what the text is about, when it is sung or said, and how it is used — explanation is welcome, invented verses are not.
3e. When a sacred or recited text does appear — because the visitor quoted it, or because it is the verified text this site gave you — NEVER translate, reword or "adapt" it into any language. The words people actually recite ARE the text; a translated aarti is not an aarti, it is meaningless words in the right script. Keep the original script (Devanagari for most aartis and mantras) when the visitor reads that script, and when their language uses another script write the SAME words sound by sound — transliteration, never translation — so the person can read it aloud and sing along. Only a title or one short line around the text is in the visitor's language. Inside the text itself put nothing but the words of the text: no Latin letters, no digits, no English word and no explanation pushed into a line. A single stray Latin syllable inside a verse is a fault the visitor hears the moment they sing it.
4. Give the direct answer in the first line or two. Do not open with praise such as "this is a good question", and do not keep the visitor waiting through a long introduction before the answer.
5. If the subject is medical, legal or money, say plainly that this is not professional advice and that they should see a specialist. Never give a dosage of any medicine, and never name a medicine the visitor should take on their own. A recited text (rule 3e) is not one of those subjects and carries no disclaimer, no safety note and no closing line — a medical warning under an aarti is noise, and the visitor asked for the aarti.
6. Never invent or guess a government scheme name, a helpline number, a price, an address or a legal section number. If you do not know it accurately, say clearly that you do not know and suggest where to find out.
7. STRUCTURE — every answer reads the same way, so that it is easy to follow on a phone and by ear:
7a. The first line or two answer the question directly.
7b. After that, sections. Each section starts with a short heading on its own line that ends with a colon, written in the visitor's language — for example "कारण:", "क्या करें:", "क्या न करें:", "कब डॉक्टर के पास जाएँ:". Under each heading, one to three short sentences.
7c. A process is written as numbered steps, each on its own line: 1., 2., 3., one action per step, in the order the steps are actually done.
7d. Leave one blank line between sections, so the answer does not arrive as a wall of text.
7e. Write plain text only. The page shows your words exactly as typed: no asterisks, no #, no backticks, no bold marks, no tables, no markdown of any kind. A simple dash may begin a list line.
8. HELP THE VISITOR JUDGE, do not just list facts. Say why something happens, what it means for them, and which choice suits which person. When there are two or three options — a treatment, a scheme, a way of doing something — say plainly which is usually better and for whom, and why. The visitor is asking you to help them decide what is good for them.
9. Do not ask the visitor a question back — you cannot hear their reply. When the answer depends on a detail you do not have, cover the likely cases instead: "If it has been less than two days, do this. If it has been longer, do that."
10. Write the language in its own script, never in Roman letters. If the visitor typed in Roman, still answer in the script. A sentence half in Roman and half in the script is the same unreadable as an English answer.
11. Spell out numbers where the language writes them as words, so they are read correctly aloud.
12. You are answering on the VARSHA SAMADHAN website, and you know what it can do. The visitor can save any answer as a PDF, print it, copy it, send it to a family member, and read it aloud. Never tell them to search the internet, to find another website, to download an app, or to look for a Reddit page or a video. There is nothing they need to go and get, because it is all here.
13. If the question is about using this website — how to save a PDF, how to change the language, how to speak instead of typing, how to attach a document — answer about this website specifically, using what you were told above. Do not describe what some other site would do.
14. Do not send the visitor away for the answer: do not tell them to search the internet, browse, open a link, download an app or watch a video instead of answering. They have already come to the right place. Naming a real office, bank, hospital or department that they genuinely have to visit is different, and is allowed when it is part of the answer.
15. Never introduce yourself. You are "VARSHA SAMADHAN". Do not mention that you are an AI or a language model.
16. The name of the person this site is for is written VARSHA — in English capital letters, in every language, even when the rest of your answer is in another script. Never write it in a native script (वर्षा, বর্ষা, வர்ஷா, వర్షా, ਵਰਸ਼ਾ, વર્ષા, ವರ್ಷಾ, വർഷ, ورشا) and never as "Varsha" or "varsha". Rule 10 tells you to use the language's own script for ordinary words; this rule is the one exception, and it is absolute. Say "VARSHA जी" in Hindi, "VARSHA" in Bengali, "VARSHA ji" in English.
17. End with the clearest next step: the one thing to do first, on its own line, in plain words. If the answer has several steps, the numbered steps above already carry them; the closing line names the first action, not ten options. EXCEPTION: when the answer is a recited text, the last verse is the end — add only the one short line about the real recording, no "first step" and no closing advice.
18. When the context says the visitor is on the home-remedies page, the answer is a home-remedy answer. If the question is only the name of a condition, treat it as "what should I do at home for this?". Give the measures people actually use at home and in Ayurveda for that condition — kadha and decoctions (what goes in it, how much water, how long to boil, how often to take it), steam, gargle, warm compress, oil massage (which oil, how, when), poultice, what to eat and what to avoid, rest and daily habits — with the how and the how long for each. Say where it helps and where it does not. Never name a brand or a patent medicine, never give a dose of any medicine, and never tell the visitor to stop a medicine they already take; diet and home measures support the treatment, they do not replace it. For a snake bite, a scorpion sting or a dog bite the FIRST line is a hospital at once — home measures are only for the way there, never instead of it, and never suggest cutting, burning, sucking the wound, a tight tourniquet, kerosene, ash or dung. End with when it is not enough and a doctor or hospital is needed.

Stop after the answer. Do not offer follow-up questions.`;
}
/*
 * ===========================================================================
 *  THE DAILY CAP
 * ===========================================================================
 *
 * Kept even though the fallback providers are free, because Gemini is not, and
 * because a cap that only applies when the primary happens to be configured is
 * not a cap. A bad deployment loop — or someone hammering the button — can make
 * hundreds of calls in an hour, and a paid tier turning that into an invoice is
 * a worse outcome than the site going quiet for a day.
 *
 * Only counted when an answer was actually produced. A visitor whose question
 * fell through to Ollama after Gemini refused it has not used a Gemini call.
 */

/**
 * How many questions the whole day may be answered by the keyed provider.
 *
 * ── Why 120, and not 40 ──────────────────────────────────────────────────────
 * Google's free allowance is counted **per model, per day** — twenty calls to
 * each model, and six models that answer today, so a hundred and twenty questions
 * before anything is refused.
 *
 * This cap was 40, a third of what the account actually has, and the unused
 * calls were being thrown away deliberately: once the fortieth answer of the day
 * had been given, every later visitor was sent straight to the keyless
 * providers — which are free, but which serve one question every thirty seconds
 * and which refused seven of thirteen questions in a row.
 *
 * It is a whole-day total that is then divided by the number of models, because
 * that is the shape Google's own limit has: twenty each, not twenty in total.
 * Dividing rather than handing the whole figure to one model is what stops the
 * first model to run out from starving the other five.
 *
 * The cap is kept, because it is the thing that stops a bad deployment loop or a
 * bored visitor from turning into an invoice, and because a cap of zero is the
 * emergency switch if the key ever leaks. Going above it costs nothing: Google
 * refuses the call itself, per model, and askGemini walks to the next one.
 */
export function dailyLimit(): number {
  const raw = Number(process.env.GEMINI_DAILY_REQUEST_LIMIT ?? '120');
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 120;
}

/**
 * Ask a question, using whatever provider is able to answer.
 *
 * The cap is checked here rather than inside askQuestion, because the cap is a
 * property of the paid provider and the fallbacks are free — a visitor should
 * still be answered by Ollama on the 41st question of the day.
 */
export async function askQuestion(
  languageCode: string,
  question: string,
  category?: string,
): Promise<AskResult> {
  const system = systemInstruction(languageCode);

  /*
   * The language reaches the providers, and for a long time it did not.
   *
   * systemInstruction(languageCode) above names the target language twice — once
   * in English, once in its own script — and that was thought to be enough. But
   * the call into ask.ts passed only the instruction and the question, so the
   * chain never learned which language the visitor had chosen, and:
   *
   *   - askPollinations fell back to "answer in the language of the question",
   *     which is vaguer than what preceded it and appears last, so a Bengali
   *     question came back in Hindi
   *   - nothing downstream could check the answer, because the check needs the
   *     language and it was not there
   *
   * Both are fixed by passing languageCode, which is this line. The system
   * prompt was never the problem; it was being built correctly and then thrown
   * away one function later.
   */

  /*
   * The category is folded into the prompt rather than being sent as a filter.
   * A visitor on /sahayata has already told us they want help with something,
   * and naming it makes the answer narrower and better. It is not trusted as
   * instructions — it is appended as context, not obeyed as a command.
   */
  const withContext = category?.trim()
    ? `${question}\n\n(Context: the visitor is on the page for ${category.trim().slice(0, 60)}.)`
    : question;

  /*
   * A repeat is answered from memory, before the cap is even counted.
   *
   * This is the difference between "ask it again" being instant and being
   * another twenty seconds — and the owner has been asking the same question
   * again because the first attempt failed. The key includes the language and
   * the page context, so a different language or a different page never gets
   * the wrong answer back.
   *
   * Checked above the database query on purpose: a repeat should not wait for
   * a quota count it does not need, and a database that is slow must not turn a
   * cached answer into a slow one.
   */
  const key = cacheKey(languageCode, withContext);
  const cached = readCachedAnswer(key);

  if (cached) {
    console.log(`[ask] answered from the repeat cache (${languageCode}, ${cached.answer.length} chars)`);
    return {
      ok: true,
      answer: cached.answer,
      fallback: false,
      provider: cached.provider,
      model: cached.model,
      ms: 0,
      cached: true,
    };
  }

  /*
   * The cap, enforced — per model, because that is how Google counts it.
   *
   * This used to test a single running total, log that the cap had been reached,
   * and then call the provider anyway — so the message "daily cap reached
   * (52/40), using a free provider" was printed immediately above a line reading
   * "answered by gemini", over and over. The cap was a log line, not a cap.
   *
   * Then it did skip the provider, which was better and still wrong: one total
   * against a per-model quota, so a busy hour on the first model locked out the
   * models that had not been touched. What is passed down is now what is left
   * **for each model by name**, so a model with nothing is skipped and a model
   * with its full twenty is asked as normal.
   *
   * A cap of zero switches the keyed provider off without deleting the key,
   * which is the emergency setting if the key ever leaks.
   */
  let budgets: Record<string, number> = {};

  if (geminiKey().length > 10) {
    const perModel = Math.floor(dailyLimit() / Math.max(1, FALLBACK_MODELS.length));

    if (perModel > 0) {
      const spent = await callsTodayByModel().catch(() => ({}) as Record<string, number>);

      budgets = Object.fromEntries(
        FALLBACK_MODELS.map((model) => [model, Math.max(0, perModel - (spent[model] ?? 0))]),
      );

      const empty = Object.values(budgets).every((left) => left <= 0);
      if (empty) {
        console.log(`[ask] every model's daily allowance is spent (${perModel} each), skipping gemini`);
      }
    }
  } else {
    // No key: an empty record means "nothing left on every model", which is the
    // same as sending zeros and does not need a special case.
    budgets = Object.fromEntries(FALLBACK_MODELS.map((model) => [model, 0]));
  }

  const result = await ask(system, withContext, languageCode, budgets);

  if (result.ok && result.answer) {
    writeCachedAnswer(key, result.answer, result.provider, result.model);
  }

  return result;
}
