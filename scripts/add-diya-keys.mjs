/*
 * Adds the four `smriti.diya*` keys for the five-wick lamp.
 *
 * Written for Hindi and English only, on purpose. translate() falls back
 * language → English → Hindi, so every other language shows the English line
 * rather than a Hindi one, and the lamp keeps its meaning everywhere. Three
 * sentences about a funeral lamp are exactly the kind of thing that reads as
 * clumsy when translated by a machine and is better left in one clear second
 * language until somebody from that language can write it properly.
 *
 * Run once: node scripts/add-diya-keys.mjs
 */
import fs from 'node:fs';

const FILE = 'src/content/i18n.ts';
let src = fs.readFileSync(FILE, 'utf8');

const HINDI = {
  'smriti.diyaLabel': 'पंचमुखी समई',
  'smriti.diyaButton': 'इसे दबाइए — वर्षा जी को श्रद्धांजलि',
  'smriti.diyaHint': 'पाँचों बाती एक-एक करके जलेंगी।',
  'smriti.diyaLit': 'पाँचों दीये जल उठे। वर्षा जी को श्रद्धांजलि।',
};

const ENGLISH = {
  'smriti.diyaLabel': 'Five-wick lamp',
  'smriti.diyaButton': 'Press this — a tribute to Varsha',
  'smriti.diyaHint': 'Five wicks will light, one after another.',
  'smriti.diyaLit': 'All five flames are lit. A tribute to Varsha.',
};

function block(table) {
  return Object.entries(table)
    .map(([k, v]) => `  '${k}': '${v.replace(/'/g, "\\'")}',`)
    .join('\n');
}

// The first two `smriti.ending` lines are the HINDI and ENGLISH tables, in that
// order — they are the first two table declarations in the file.
let seen = 0;
src = src.replace(/^(\s*)'smriti\.ending':/gm, (whole, indent) => {
  seen += 1;
  if (seen === 1) return `${block(HINDI).replace(/^/gm, indent)}\n${indent}${whole.trimStart()}`;
  if (seen === 2) return `${block(ENGLISH).replace(/^/gm, indent)}\n${indent}${whole.trimStart()}`;
  return whole;
});

if (seen < 2) throw new Error(`expected at least 2 smriti.ending anchors, found ${seen}`);

fs.writeFileSync(FILE, src, 'utf8');
console.log(`inserted diya keys into ${seen >= 2 ? 'Hindi and English' : 'nothing'}`);
