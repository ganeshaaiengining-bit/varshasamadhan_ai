/*
 * Adds the `hp.*` keys used to translate the stored `helpline` strings.
 *
 * Only Hindi and English are written on purpose. The chain in translate() is
 * chosen → English → Hindi, so every other language shows these in English
 * rather than in Hindi. A wrong translation of "ambulance" or "mental health
 * support" is a safety problem, not a cosmetic one, and English is the one
 * second language this site can vouch for. Numbers are never touched.
 *
 * Run once: node scripts/add-helpline-keys.mjs
 */
import fs from 'node:fs';

const FILE = 'src/content/i18n.ts';
let src = fs.readFileSync(FILE, 'utf8');

const HINDI = {
  'hp.fire': 'अग्निशमन',
  'hp.police': 'पुलिस',
  'hp.ambulance': 'एम्बुलेंस',
  'hp.emergency': 'आपातकाल',
  'hp.power': 'बिजली शिकायत',
  'hp.water': 'पानी',
  'hp.electricityHelpline': 'विद्युत्सहायता helpline',
  'hp.mentalHealth': 'मानसिक स्वास्थ्य सहायता',
  'hp.childPsychologist': 'बाल मनोवैज्ञानिक',
  'hp.elderHelpline': 'बुज़ुर्ग हेल्पलाइन',
  'hp.childHealth': 'बाल स्वास्थ्य',
  'hp.tollFree': 'टोल फ़्री',
  'hp.free': 'मुफ़्त',
};

const ENGLISH = {
  'hp.fire': 'Fire',
  'hp.police': 'Police',
  'hp.ambulance': 'Ambulance',
  'hp.emergency': 'Emergency',
  'hp.power': 'Power complaint',
  'hp.water': 'Water',
  'hp.electricityHelpline': 'Electricity helpline',
  'hp.mentalHealth': 'Mental health support',
  'hp.childPsychologist': 'Child psychologist',
  'hp.elderHelpline': 'Elder helpline',
  'hp.childHealth': 'Child health',
  'hp.tollFree': 'toll free',
  'hp.free': 'free',
};

function lines(table) {
  return Object.entries(table)
    .map(([k, v]) => `  '${k}': '${v.replace(/'/g, "\\'")}',`)
    .join('\n');
}

// The first two `home.dedicationName` lines are the HINDI and ENGLISH tables,
// in that order — they are the first two table declarations in the file.
let seen = 0;
src = src.replace(/^(\s*)'home\.dedicationName':/gm, (whole, indent) => {
  seen++;
  if (seen === 1) return `${lines(HINDI).replace(/^/gm, indent)}\n${indent}'home.dedicationName':`;
  if (seen === 2) return `${lines(ENGLISH).replace(/^/gm, indent)}\n${indent}'home.dedicationName':`;
  return whole;
});

if (seen < 2) throw new Error(`expected at least 2 dedicationName anchors, found ${seen}`);
fs.writeFileSync(FILE, src, 'utf8');
console.log(`hp.* keys inserted into the first ${Math.min(seen, 2)} tables (${seen} anchors seen).`);
