/*
 * Adds `home.dedicationName` to every language table and normalises
 * `home.dedication1` so it always begins with a space.
 *
 * Why: the hero line was assembled in JSX as
 *   {VARSHA.honorific} {VARSHA.name} जी की स्मृति में{t('home.dedication1')}
 * which left "श्रीमती VARSHA जी" hard-coded in Devanagari on every page. The
 * honourific and the memorial verb are translated now; the name stays VARSHA in
 * Latin capitals in every language, which is the owner's rule.
 *
 * Run once: node scripts/add-dedication-name.mjs
 */
import fs from 'node:fs';

const FILE = 'src/content/i18n.ts';
let src = fs.readFileSync(FILE, 'utf8');

const NAME_BY_TABLE = {
  HINDI: 'श्रीमती VARSHA जी',
  ENGLISH: 'In memory of Smt. VARSHA',
  BENGALI: 'শ্রীমতী VARSHA',
  TAMIL: 'திருமதி VARSHA',
  TELUGU: 'శ్రీమతి VARSHA',
  MARATHI: 'श्रीमती VARSHA',
  GUJARATI: 'શ્રીમતી VARSHA',
  KANNADA: 'ಶ್ರೀಮತಿ VARSHA',
  MALAYALAM: 'ശ്രീമതി VARSHA',
  PUNJABI: 'ਸ੍ਰੀਮਤੀ VARSHA',
  URDU: 'محترمہ VARSHA',
  ARABIC: 'في ذكرى السيدة VARSHA',
  SPANISH: 'En memoria de la Sra. VARSHA',
  ASSAMESE: 'শ্ৰীমতী VARSHA',
  ODIA: 'ଶ୍ରୀମତୀ VARSHA',
  NEPALI: 'श्रीमती VARSHA',
  SANSKRIT: 'श्रीमती VARSHA',
  KASHMIRI: 'محترمہ VARSHA',
  SINDHI: 'محترمہ VARSHA',
  KONKANI: 'श्रीमती VARSHA',
  MAITHILI: 'श्रीमती VARSHA',
  DOGRI: 'श्रीमती VARSHA',
  BODO: 'श्रीमती VARSHA',
  MANIPURI: 'শ্রীমতী VARSHA',
  SANTALI: 'ᱥᱨᱤᱢᱚᱛᱤ VARSHA',
};

/*
 * These two already carried the memorial phrase inside dedication1 itself, so
 * leaving it there and adding a name would have said it twice.
 */
const DEDICATION1_OVERRIDE = {
  ARABIC: ' — خدمة مجانية تماماً.',
  SPANISH: ' — un servicio totalmente gratuito.',
};

const marks = [...src.matchAll(/^const ([A-Z]+): Record<string, string> = \{/gm)];
if (marks.length === 0) throw new Error('no table declarations found');

let out = src.slice(0, marks[0].index);
let added = 0;
let normalised = 0;

for (let i = 0; i < marks.length; i++) {
  const name = marks[i][1];
  const start = marks[i].index;
  const end = i + 1 < marks.length ? marks[i + 1].index : src.length;
  let block = src.slice(start, end);

  if (block.includes("'home.dedicationName'")) {
    out += block;
    continue;
  }

  const label = NAME_BY_TABLE[name];
  if (!label) throw new Error(`no dedication name for table ${name}`);

  // Normalise dedication1 to start with a space, so "Name" + dedication1 reads
  // as one sentence in every language.
  const m = block.match(/'home\.dedication1':\s*'((?:[^'\\]|\\.)*)'/);
  if (!m) throw new Error(`home.dedication1 missing from ${name}`);

  const override = DEDICATION1_OVERRIDE[name];
  if (override) {
    block = block.replace(
      /'home\.dedication1':\s*'((?:[^'\\]|\\.)*)'/,
      () => `'home.dedication1': '${override.replace(/'/g, "\\'")}'`,
    );
  } else if (!m[1].startsWith(' ')) {
    // Insert one space after the opening quote; nothing else is touched, so
    // escaped apostrophes and quotes inside the value survive as written.
    block = block.replace(
      /('home\.dedication1':\s*')/,
      "$1 ",
    );
    normalised++;
  }

  // Insert the new key on its own line, just above dedication1.
  block = block.replace(
    /^(\s*)'home\.dedication1':/m,
    `$1'home.dedicationName': '${label.replace(/'/g, "\\'")}',\n$1'home.dedication1':`,
  );
  added++;

  out += block;
}

fs.writeFileSync(FILE, out, 'utf8');
console.log(`dedicationName added to ${added} tables; ${normalised} dedication1 values spaced.`);
