/*
 * Adds the four `smriti.diya*` keys to every language table that can carry
 * them, so the lamp's button does not fall back to English on a page somebody
 * has just switched into Bengali or Tamil.
 *
 * Hindi and English were written by hand earlier (scripts/add-diya-keys.mjs).
 * The rest are written here. Kashmiri, Sindhi, Bodo, Manipuri and Santali are
 * deliberately left on the English fallback: a wrong line on a memorial page
 * is worse than a clear second language, and those five have had no native
 * reader over this text.
 *
 * Run once: node scripts/add-diya-translations.mjs
 */
import fs from 'node:fs';

const FILE = 'src/content/i18n.ts';
let src = fs.readFileSync(FILE, 'utf8');

const T = {
  BENGALI: {
    'smriti.diyaLabel': 'পাঁচবাতির প্রদীপ',
    'smriti.diyaButton': 'এটি চাপুন — বর্ষাকে শ্রদ্ধাঞ্জলি',
    'smriti.diyaHint': 'পাঁচটি বাতি একে একে জ্বলবে।',
    'smriti.diyaLit': 'পাঁচটি প্রদীপই জ্বলে উঠেছে। বর্ষাকে শ্রদ্ধাঞ্জলি।',
  },
  TAMIL: {
    'smriti.diyaLabel': 'ஐந்து திரி விளக்கு',
    'smriti.diyaButton': 'இதை அழுத்துங்கள் — வர்ஷாவுக்கு அஞ்சலி',
    'smriti.diyaHint': 'ஐந்து திரிகளும் ஒன்றன் பின் ஒன்றாக ஏற்றப்படும்.',
    'smriti.diyaLit': 'ஐந்து தீபங்களும் ஏற்றப்பட்டன. வர்ஷாவுக்கு அஞ்சலி.',
  },
  TELUGU: {
    'smriti.diyaLabel': 'ఐదు వత్తుల దీపం',
    'smriti.diyaButton': 'దీన్ని నొక్కండి — వర్షాకు నివాళి',
    'smriti.diyaHint': 'ఐదు వత్తులు ఒకటి తర్వాత ఒకటి వెలుగుతాయి.',
    'smriti.diyaLit': 'ఐదు దీపాలూ వెలిగాయి. వర్షాకు నివాళి.',
  },
  MARATHI: {
    'smriti.diyaLabel': 'पाचवातीची समई',
    'smriti.diyaButton': 'हे दाबा — वर्षा यांना श्रद्धांजली',
    'smriti.diyaHint': 'पाचही वाती एकामागून एक लागतील.',
    'smriti.diyaLit': 'पाचही दिवे लागले. वर्षा यांना श्रद्धांजली.',
  },
  GUJARATI: {
    'smriti.diyaLabel': 'પાંચ બત્તીની સમઈ',
    'smriti.diyaButton': 'આ દબાવો — વર્ષાને શ્રદ્ધાંજલિ',
    'smriti.diyaHint': 'પાંચેય બત્તી એક પછી એક પ્રગટશે.',
    'smriti.diyaLit': 'પાંચેય દીવા પ્રગટ્યા. વર્ષાને શ્રદ્ધાંજલિ.',
  },
  KANNADA: {
    'smriti.diyaLabel': 'ಐದು ಬತ್ತಿಯ ದೀಪ',
    'smriti.diyaButton': 'ಇದನ್ನು ಒತ್ತಿರಿ — ವರ್ಷಾಗೆ ನಮನ',
    'smriti.diyaHint': 'ಐದು ಬತ್ತಿಗಳು ಒಂದಾದ ಮೇಲೊಂದು ಬೆಳಗುತ್ತವೆ.',
    'smriti.diyaLit': 'ಐದೂ ದೀಪಗಳು ಬೆಳಗಿದವು. ವರ್ಷಾಗೆ ನಮನ.',
  },
  MALAYALAM: {
    'smriti.diyaLabel': 'അഞ്ചുതിരി വിളക്ക്',
    'smriti.diyaButton': 'ഇത് അമർത്തുക — വർഷയ്ക്ക് ആദരാഞ്ജലി',
    'smriti.diyaHint': 'അഞ്ചു തിരികളും ഓരോന്നായി കത്തും.',
    'smriti.diyaLit': 'അഞ്ചു വിളക്കുകളും കത്തി. വർഷയ്ക്ക് ആദരാഞ്ജലി.',
  },
  PUNJABI: {
    'smriti.diyaLabel': 'ਪੰਜ ਬੱਤੀਆਂ ਵਾਲੀ ਸਮਈ',
    'smriti.diyaButton': 'ਇਸ ਨੂੰ ਦਬਾਓ — ਵਰਸ਼ਾ ਨੂੰ ਸ਼ਰਧਾਂਜਲੀ',
    'smriti.diyaHint': 'ਪੰਜੇ ਬੱਤੀਆਂ ਇੱਕ-ਇੱਕ ਕਰਕੇ ਜਲਣਗੀਆਂ।',
    'smriti.diyaLit': 'ਪੰਜੇ ਦੀਵੇ ਜਲ ਉੱਠੇ। ਵਰਸ਼ਾ ਨੂੰ ਸ਼ਰਧਾਂਜਲੀ।',
  },
  URDU: {
    'smriti.diyaLabel': 'پانچ بتیوں کی سمائی',
    'smriti.diyaButton': 'اسے دبائیں — ورشا کو خراجِ عقیدت',
    'smriti.diyaHint': 'پانچوں بتیاں ایک ایک کر کے جلیں گی۔',
    'smriti.diyaLit': 'پانچوں چراغ جل اٹھے۔ ورشا کو خراجِ عقیدت۔',
  },
  ARABIC: {
    'smriti.diyaLabel': 'مشكاة بخمس فتائل',
    'smriti.diyaButton': 'اضغط هنا — تحية إلى فارشا',
    'smriti.diyaHint': 'ستشتعل الفتائل الخمس واحدة تلو الأخرى.',
    'smriti.diyaLit': 'اشتعلت الشموع الخمس. تحية إلى فارشا.',
  },
  SPANISH: {
    'smriti.diyaLabel': 'Lámpara de cinco mechas',
    'smriti.diyaButton': 'Pulse aquí — un homenaje a Varsha',
    'smriti.diyaHint': 'Las cinco mechas se encenderán una tras otra.',
    'smriti.diyaLit': 'Las cinco llamas están encendidas. Un homenaje a Varsha.',
  },
  ASSAMESE: {
    'smriti.diyaLabel': 'পাঁচবাতিৰ চাকি',
    'smriti.diyaButton': 'ইয়াত টিপক — বৰ্ষালৈ শ্ৰদ্ধাঞ্জলি',
    'smriti.diyaHint': 'পাঁচোটা বাতি এটাৰ পিছত এটা জ্বলিব।',
    'smriti.diyaLit': 'পাঁচোটা চাকিয়েই জ্বলি উঠিল। বৰ্ষালৈ শ্ৰদ্ধাঞ্জলি।',
  },
  ODIA: {
    'smriti.diyaLabel': 'ପାଞ୍ଚ ବତି ଦୀପ',
    'smriti.diyaButton': 'ଏହାକୁ ଦବାନ୍ତୁ — ବର୍ଷାଙ୍କୁ ଶ୍ରଦ୍ଧାଞ୍ଜଳି',
    'smriti.diyaHint': 'ପାଞ୍ଚୋଟି ବତି ଗୋଟିଏ ପରେ ଗୋଟିଏ ଜଳିବ।',
    'smriti.diyaLit': 'ପାଞ୍ଚୋଟି ଦୀପ ଜଳି ଉଠିଲା। ବର୍ଷାଙ୍କୁ ଶ୍ରଦ୍ଧାଞ୍ଜଳି।',
  },
  NEPALI: {
    'smriti.diyaLabel': 'पाँच बत्तीको समई',
    'smriti.diyaButton': 'यसलाई थिच्नुहोस् — वर्षालाई श्रद्धाञ्जली',
    'smriti.diyaHint': 'पाँचै बत्ती एक-एक गरी बल्नेछन्।',
    'smriti.diyaLit': 'पाँचै दियो बल्यो। वर्षालाई श्रद्धाञ्जली।',
  },
  SANSKRIT: {
    'smriti.diyaLabel': 'पञ्चवर्तिका दीपिका',
    'smriti.diyaButton': 'एतत् नुदतु — वर्षायै श्रद्धाञ्जलिः',
    'smriti.diyaHint': 'पञ्च वर्तिकाः क्रमेण प्रज्वलिष्यन्ति।',
    'smriti.diyaLit': 'पञ्च दीपाः प्रज्वलिताः। वर्षायै श्रद्धाञ्जलिः।',
  },
  KONKANI: {
    'smriti.diyaLabel': 'पांच बत्तीची समई',
    'smriti.diyaButton': 'हें दाबात — वर्षाक श्रद्धांजली',
    'smriti.diyaHint': 'पांचूय बत्ती एका फाटल्यान एक जळटल्यो.',
    'smriti.diyaLit': 'पांचूय दिवे जळ्ळे. वर्षाक श्रद्धांजली.',
  },
  MAITHILI: {
    'smriti.diyaLabel': 'पाँच बत्तीक समई',
    'smriti.diyaButton': 'एकरा दबाउ — वर्षा केँ श्रद्धांजलि',
    'smriti.diyaHint': 'पाँचू बत्ती एक-एक कऽ जलतै।',
    'smriti.diyaLit': 'पाँचू दीप जलि उठल। वर्षा केँ श्रद्धांजलि।',
  },
  DOGRI: {
    'smriti.diyaLabel': 'पंज बत्ती दी समई',
    'smriti.diyaButton': 'इहगी दबाओ — वर्षा गी श्रद्धांजलि',
    'smriti.diyaHint': 'पंजें बत्तियां इक-इक करी जलगी।',
    'smriti.diyaLit': 'पंजें दीवे जल उठे। वर्षा गी श्रद्धांजलि।',
  },
};

const entries = [...src.matchAll(/^const ([A-Z]+): Record<string, string> = \{/gm)];
if (entries.length !== 25) throw new Error(`expected 25 tables, found ${entries.length}`);

let added = 0;

// Backwards, so each splice leaves the earlier offsets untouched.
for (let i = entries.length - 1; i >= 0; i -= 1) {
  const name = entries[i][1];
  const table = T[name];
  if (!table) continue;

  const start = entries[i].index;
  const end = i + 1 < entries.length ? entries[i + 1].index : src.length;
  const body = src.slice(start, end);

  if (body.includes("'smriti.diyaButton'")) continue;

  const block = Object.entries(table)
    .map(([k, v]) => `  '${k}': '${v.replace(/'/g, "\\'")}',`)
    .join('\n');

  const next = body.replace(
    /^(\s*)'smriti\.ending':/m,
    (whole, indent) => `${block.replace(/^/gm, indent)}\n${indent}${whole.trimStart()}`,
  );
  if (next === body) throw new Error(`no smriti.ending anchor in ${name}`);

  src = src.slice(0, start) + next + src.slice(end);
  added += 1;
}

fs.writeFileSync(FILE, src, 'utf8');
console.log(`added diya translations to ${added} tables`);
