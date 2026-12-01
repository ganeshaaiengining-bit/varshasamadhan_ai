// How many of the Hindi keys does each language actually have?
// Run: npx tsx scripts/lang-coverage.mjs
import { LANGUAGES, TABLES, HINDI } from '../src/content/i18n';

const hiKeys = Object.keys(HINDI);
const total = hiKeys.length;

const rows = LANGUAGES.map((l) => {
  const t = TABLES[l.code] ?? {};
  const have = hiKeys.filter((k) => typeof t[k] === 'string' && t[k].trim() !== '').length;
  const extra = Object.keys(t).filter((k) => !(k in HINDI)).length;
  return { code: l.code, name: l.native, have, missing: total - have, extra };
});

rows.sort((a, b) => a.have - b.have);
for (const r of rows) {
  const pct = Math.round((r.have / total) * 100);
  console.log(
    `${r.code.padEnd(4)} ${String(pct).padStart(3)}%  ${String(r.have).padStart(4)}/${total}  ${r.name}` +
      (r.missing ? `   MISSING ${r.missing}` : '') +
      (r.extra ? `   extra ${r.extra}` : ''),
  );
}
console.log(`\n${rows.filter((r) => r.missing === 0).length} of ${rows.length} languages complete.`);
