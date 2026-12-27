// What people type in Kannada, Hindi, or the same words in English letters, and the word menus use for it.

const NATIVE: Record<string, string> = {
  // Kannada
  ಊಟ: 'meals', ಅನ್ನ: 'rice', ಸಾರು: 'rasam', ಸಾಂಬಾರ್: 'sambar', ಮಜ್ಜಿಗೆ: 'butter milk', ಮೊಸರು: 'curd', ಮೊಸರನ್ನ: 'curd rice', ಚಿತ್ರಾನ್ನ: 'lemon rice', ದೋಸೆ: 'dosa', ಮಸಾಲೆ: 'masala', ಮಸಾಲ: 'masala',
  ಇಡ್ಲಿ: 'idli', ವಡೆ: 'vada', ಪೂರಿ: 'poori', ಚಪಾತಿ: 'chapathi', ಪರೋಟ: 'parotta', ರೊಟ್ಟಿ: 'roti', ಉಪ್ಪಿಟ್ಟು: 'upma', ಅವಲಕ್ಕಿ: 'poha', ಬಿರಿಯಾನಿ: 'biriyani', ಪಲಾವ್: 'pulao', ಕಾಫಿ: 'coffee', ಚಹಾ: 'tea', ಟೀ: 'tea',
  ಹಾಲು: 'milk', ನೀರು: 'water', ಜ್ಯೂಸ್: 'juice', ಹಣ್ಣು: 'fruit', ಮಾವು: 'mango', ನಿಂಬೆ: 'lemon', ಮೊಟ್ಟೆ: 'egg', ಕೋಳಿ: 'chicken', ಚಿಕನ್: 'chicken', ಮೀನು: 'fish', ಪನೀರ್: 'paneer', ಲಸ್ಸಿ: 'lassi', ತಿಂಡಿ: 'breakfast', ಸಿಹಿ: 'sweet', ಐಸ್ಕ್ರೀಮ್: 'ice cream', ಬಜ್ಜಿ: 'bajji', ಸಮೋಸ: 'samosa', ಆಲೂಗಡ್ಡೆ: 'aloo', ತುಪ್ಪ: 'ghee', ಬೆಣ್ಣೆ: 'butter',
  // Hindi
  खाना: 'meals', थाली: 'thali', चावल: 'rice', दाल: 'dal', रोटी: 'roti', चपाती: 'chapathi', परांठा: 'paratha', पराठा: 'paratha', पूरी: 'poori', दही: 'curd', छाछ: 'butter milk', मट्ठा: 'butter milk', लस्सी: 'lassi', चाय: 'tea', कॉफी: 'coffee', कॉफ़ी: 'coffee',
  दूध: 'milk', पानी: 'water', जूस: 'juice', आम: 'mango', नींबू: 'lemon', अंडा: 'egg', अंडे: 'egg', मुर्गा: 'chicken', चिकन: 'chicken', मछली: 'fish', पनीर: 'paneer', बिरयानी: 'biriyani', पुलाव: 'pulao', डोसा: 'dosa', दोसा: 'dosa', मसाला: 'masala', इडली: 'idli', वड़ा: 'vada', वडा: 'vada',
  उपमा: 'upma', पोहा: 'poha', नाश्ता: 'breakfast', मिठाई: 'sweet', आइसक्रीम: 'ice cream', समोसा: 'samosa', आलू: 'aloo', घी: 'ghee', मक्खन: 'butter', नूडल्स: 'noodles', चाट: 'chaat',
};

const ROMAN: Record<string, string> = {
  oota: 'meals', uta: 'meals', khana: 'meals', anna: 'rice', chawal: 'rice', saaru: 'rasam', saru: 'rasam', majjige: 'butter milk', chaas: 'butter milk', chaach: 'butter milk', chhaas: 'butter milk', mosaru: 'curd', mosaranna: 'curd rice', dahi: 'curd', chitranna: 'lemon rice',
  uppittu: 'upma', upittu: 'upma', avalakki: 'poha', chai: 'tea', chaha: 'tea', haalu: 'milk', halu: 'milk', doodh: 'milk', neeru: 'water', pani: 'water', paani: 'water', motte: 'egg', mottai: 'egg', anda: 'egg', koli: 'chicken', kozhi: 'chicken', murgh: 'chicken', murga: 'chicken', meenu: 'fish', meen: 'fish', machli: 'fish',
  tindi: 'breakfast', nashta: 'breakfast', sihi: 'sweet', mithai: 'sweet', mavina: 'mango', aam: 'mango', nimbe: 'lemon', nimbu: 'lemon', thuppa: 'ghee', tuppa: 'ghee', benne: 'butter', makhan: 'butter', rotti: 'roti', aloogadde: 'aloo', kosu: 'cabbage', eerulli: 'onion', pyaz: 'onion',
};

const isNative = (w: string) => /[\u0900-\u097F\u0C80-\u0CFF]/.test(w);
const swap = (query: string, words: Record<string, string>): string => query.split(/\s+/).map((w) => words[w.normalize('NFC').toLowerCase()] ?? w).join(' ');
// Joiners inside a Kannada or Hindi word are invisible and typed differently by different keyboards.
const tidy = (q: string): string => q.replace(/[\u200c\u200d]/g, '');

const NATIVE_NFC = Object.fromEntries(Object.entries(NATIVE).map(([k, v]) => [tidy(k).normalize('NFC'), v]));

/** Kannada or Hindi script turned into menu words. English letters pass through untouched. */
export const readNative = (query: string): string => (isNative(query) ? swap(tidy(query), NATIVE_NFC) : query);

/** The same words typed in English letters ("majjige"). Only tried when the menu has no such dish by that name; null when nothing changes. */
export function readRoman(query: string): string | null {
  const out = swap(query, ROMAN);
  return out.toLowerCase() === query.toLowerCase() ? null : out;
}
