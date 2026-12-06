/**
 * One-off: fill in Taamara's menu details, the same fields Shop admin edits.
 *
 *   - a description for every dish (shown when a diner opens it)
 *   - the Student favourite mark on the dishes students go for (the menu's Favourites tab)
 *   - which meal tabs each section shows under
 *
 * Only these fields change; names, prices, photos and stock are left alone. After this, the kitchen
 * changes any of it from Shop admin → Menu.
 *
 *   GCLOUD_PROJECT=reva-nest-foodcourt npx ts-node src/taamara-details.ts            # preview
 *   GCLOUD_PROJECT=reva-nest-foodcourt npx ts-node src/taamara-details.ts --apply    # do it
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { FAVOURITE_TAG, type MealKey, type VendorMenu } from '@foodcourt/shared';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!PROJECT) {
  console.error('Usage: GCLOUD_PROJECT=<project> ts-node src/taamara-details.ts [--apply]');
  process.exit(1);
}
const APPLY = process.argv.includes('--apply');
const VENDOR_ID = 'vendor-taamara';

const DESC: Record<string, string> = {
  // Breakfast Idly + Combo
  'tm-idli-2': 'Two soft, fluffy steamed rice-and-lentil idlis with hot sambar and fresh coconut chutney.',
  'tm-idli-2-vada': 'The classic breakfast: two steamed idlis and a crisp medu vada, with sambar and coconut chutney.',
  'tm-tatte-idli-1': 'One big, plate-sized Bidadi-style idli, extra soft and spongy, served with sambar and chutney.',
  'tm-ghee-pudi-idli-2': 'Two idlis tossed in melted ghee and spicy gunpowder podi. Comes with coconut chutney.',
  'tm-ghee-pudi-tatte-idli-1': 'Our big tatte idli smeared with ghee and fiery gunpowder podi, with sambar and chutney.',
  'tm-ghee-button-idli': 'Bite-sized mini idlis soaked in ghee and sambar. Easy to eat, hard to stop.',
  'tm-ghee-rava-idli': 'Semolina idli with cashews, carrot and curry leaves, finished with ghee. With chutney and sagu.',
  'tm-ghee-sambar-vada': 'A crisp medu vada dunked in hot sambar and topped with ghee and fresh coriander.',
  'tm-vada-2': 'Two golden medu vadas, crisp outside and soft inside, with sambar and coconut chutney.',
  'tm-breakfast-combo': 'A full plate: two idlis, one vada, one masala dosa and upma or pongal, with sambar and chutneys.',
  // Pongal & Paddu
  'tm-ghee-pongal': 'Creamy rice and moong dal cooked with ghee, black pepper, cumin, ginger and cashews. With chutney and sambar.',
  'tm-ghee-paddu': 'Crisp-edged, soft-centred dumplings from dosa batter, cooked in ghee with onion and chilli. With chutney.',
  'tm-ghee-upma-karabath': 'Karnataka-style rava upma with vegetables, mustard and curry leaves, finished with ghee. With chutney.',
  'tm-poha': 'Light flattened rice with onion, peanuts, turmeric and curry leaves, topped with coriander and lemon.',
  // Dosa Items
  'tm-wheat-dosa': 'A thin, crisp dosa made from whole-wheat batter, lighter than the rice version. With sambar and chutney.',
  'tm-ghee-plain-dosa': 'A golden, paper-thin rice dosa roasted in ghee. Served with sambar and coconut chutney.',
  'tm-ghee-set-dosa': 'Three small, thick and spongy dosas brushed with ghee, served with sagu and coconut chutney.',
  'tm-ragi-dosa': 'A lacy dosa made with finger millet, earthy, crisp and filling. With sambar and chutney.',
  'tm-ghee-andhra-karam-dosa': 'A crisp ghee dosa spread with fiery Andhra red-chilli and garlic paste. For spice lovers.',
  'tm-masala-dosa': 'Our bestseller: a crisp golden dosa wrapped around spiced potato masala, with sambar and chutney.',
  'tm-pesarattu-green-moong-dosa': 'Andhra-style green moong dal dosa with ginger, chilli and cumin. High in protein. With chutney.',
  'tm-ghee-onion-dosa': 'A crisp dosa loaded with chopped onions and green chilli, roasted in ghee. With sambar and chutney.',
  'tm-onion-uttapam': 'A thick, soft rice pancake topped with onions, green chilli and coriander. With sambar and chutney.',
  'tm-masala-uttapam': 'A thick uttapam topped with onion, tomato, carrot and spices, cooked till golden. With chutney.',
  'tm-cheese-uttapam': 'A soft, thick uttapam topped with vegetables and a generous layer of melted cheese.',
  // Special Dosa Items
  'tm-ghee-andhra-karam-masala-dosa': 'Masala dosa with a spicy Andhra chilli-garlic paste and roasted in ghee. Hot and loaded.',
  'tm-butter-benne-masala-dosa': 'Davangere-style benne dosa: soft inside, crisp outside, rich with butter and potato masala.',
  'tm-open-butter-masala-dosa': 'An open-faced dosa with potato masala spread on top and a big dollop of butter.',
  'tm-ghee-pudi-masala-dosa': 'Masala dosa dusted with gunpowder podi and roasted in ghee. Spicy, nutty and crisp.',
  'tm-schezwan-masala-dosa': 'Indo-Chinese twist: a crisp dosa with tangy Schezwan sauce, vegetables and potato masala.',
  'tm-ragi-masala-dosa': 'A crisp finger-millet dosa filled with potato masala. Wholesome and filling.',
  'tm-beetroot-masala-dosa': 'A crisp dosa topped with grated beetroot and carrot, filled with potato masala.',
  'tm-paneer-masala-dosa': 'A crisp dosa filled with spiced paneer bhurji and potato masala, with sambar and chutney.',
  'tm-cheese-masala-dosa': 'Masala dosa loaded with melted, gooey cheese. A student favourite.',
  'tm-paneer-cheese-masala-dosa': 'Spiced paneer, potato masala and melted cheese in one crisp dosa. The full works.',
  // Roti & Poori
  'tm-chapati-curry': 'Two soft whole-wheat chapatis with a homestyle vegetable curry.',
  'tm-parota-curry': 'Two flaky, layered Kerala parotas with spicy vegetable kurma.',
  'tm-poori': 'Puffed, golden pooris with potato sagu.',
  'tm-aloo-parota': 'Whole-wheat paratha stuffed with spiced mashed potato, cooked with butter. With curd and pickle.',
  'tm-channa-batora': 'Two big, fluffy bhaturas with spicy Punjabi chole, onion and pickle.',
  'tm-chapati-parota-channa-curry': 'Your choice of chapati or parota with a rich, spicy chana (chickpea) curry.',
  'tm-ragi-roti': 'A rustic Karnataka-style finger-millet roti with onion and dill, served with chutney.',
  'tm-coin-parota': 'Mini coin-sized flaky parotas, crisp at the edges, with spicy kurma for dipping.',
  // Rice & Biryani
  'tm-south-indian-meals': 'A full South Indian thali: rice, sambar, rasam, poriyal, kootu, curd, papad, pickle and a sweet.',
  'tm-vegetable-hyderabadi-dum-biryani': 'Fragrant basmati and vegetables slow-cooked dum-style with saffron, mint and fried onion. With raita.',
  'tm-vegetable-palav': 'Mildly spiced basmati pulao with mixed vegetables and whole spices. With raita.',
  'tm-pappu-annam-with-avakaya-ghee': 'Andhra comfort food: rice and soft dal with a spoon of ghee and tangy mango avakaya pickle.',
  'tm-tomato-rice': 'Tangy tomato rice tempered with mustard, curry leaves and spices, with raita and papad.',
  'tm-ghee-sambar-rice': 'Hot rice cooked into sambar with lentils and vegetables, topped with ghee and boondi.',
  'tm-mango-rice': 'Tangy raw-mango rice with peanuts, mustard and curry leaves. A South Indian classic.',
  'tm-lemon-rice-chitranna': 'Karnataka chitranna: rice with lemon, turmeric, peanuts, green chilli and curry leaves.',
  'tm-gongura-rice': 'Andhra-style rice with tangy, spicy gongura (sorrel leaf) and a garlic tempering.',
  'tm-puliogare': 'Tamarind rice with roasted peanuts, sesame and a temple-style spice blend. Sweet, sour and spicy.',
  'tm-ghee-jira-rice': 'Basmati rice tossed with cumin seeds and ghee. Simple and fragrant.',
  'tm-curd-rice': 'Cool, creamy curd rice tempered with mustard, ginger and curry leaves, topped with pomegranate.',
  'tm-veg-fried-rice': 'Wok-tossed rice with crunchy vegetables, spring onion and soy, Indo-Chinese style.',
  'tm-schezwan-paneer-fried-rice': 'Spicy Schezwan fried rice with paneer cubes, vegetables and spring onion.',
  'tm-schezwan-mushroom-fried-rice': 'Fiery Schezwan fried rice with sautéed mushrooms, vegetables and spring onion.',
  // Snacks
  'tm-samosa': 'Crisp, flaky pastry filled with spiced potato and peas. With green and tamarind chutney.',
  'tm-masala-vada-2': 'Two crunchy chana-dal vadas with onion, green chilli and curry leaves. Perfect with chai.',
  'tm-bonda-2': 'Two golden fried potato bondas in gram-flour batter, soft and spiced inside. With chutney.',
  'tm-mirchi-bajji': 'Large green chillies dipped in spiced gram-flour batter and fried crisp. With chutney.',
  'tm-pakoda': 'Crispy onion pakodas with gram flour, curry leaves and green chilli. Best with hot chai.',
  'tm-veg-puff': 'A flaky, buttery bakery puff filled with spiced mixed vegetables.',
  'tm-paneer-puff': 'A flaky, buttery puff filled with spiced paneer and onion masala.',
  'tm-pani-puri': 'Crisp puris filled with spiced potato and chickpeas, dunked in tangy mint-tamarind water.',
  'tm-dahi-puri': 'Crisp puris with potato, sweet curd, tamarind and green chutneys, topped with sev.',
  'tm-maska-bun': 'A soft, sweet bun split and loaded with butter. Best dunked in chai.',
  'tm-gobi-manchurian': 'Crispy cauliflower florets tossed in a tangy, spicy Indo-Chinese Manchurian sauce.',
  'tm-peanut-salad': 'Boiled peanuts tossed with onion, tomato, cucumber, chilli, lemon and chaat masala.',
  // Bobas
  'tm-cold-coffee-boba': 'Iced creamy coffee with chewy brown-sugar tapioca pearls. Coffee and boba in one.',
  'tm-chocolate-boba': 'Rich chocolate milk tea with chewy tapioca pearls, served chilled.',
  'tm-strawberry-boba': 'Pink strawberry milk tea with chewy tapioca pearls. Sweet, fruity and chilled.',
  'tm-mango-boba': 'Thick mango milk tea with chewy tapioca pearls. Summer in a cup.',
  'tm-vanilla-boba': 'Smooth vanilla milk tea with chewy tapioca pearls. A classic.',
  'tm-oreo-boba': 'Creamy cookies-and-cream milk tea blended with Oreo, with chewy tapioca pearls.',
  // Waffles
  'tm-choco-nutella-blast': 'A warm, crisp waffle loaded with Nutella, chocolate drizzle and banana slices.',
  'tm-oreo-choco-crunch': 'A warm waffle topped with chocolate sauce, crushed Oreo and a scoop of ice cream.',
  'tm-red-velvet-crunch-delight': 'A red velvet waffle with cream-cheese drizzle and white chocolate crunch.',
  'tm-brownie-choco-delight': 'A chocolate waffle with brownie chunks, chocolate sauce and roasted nuts.',
  'tm-classic-vanilla-dream': 'A golden waffle with vanilla ice cream, strawberry sauce and honey.',
  // Beverages
  'tm-tea': 'Hot cutting chai boiled with milk, ginger and cardamom.',
  'tm-coffee': 'Strong South Indian filter coffee, frothy and sweet, served the traditional way.',
  'tm-milk': 'A glass of hot or cold full-cream milk.',
  'tm-black-coffee': 'Strong black coffee, no milk. Sugar on request.',
  'tm-boost': 'Hot or cold milk with Boost malt chocolate. An energy boost between classes.',
  'tm-badam-milk': 'Warm or chilled milk with ground almonds, saffron and cardamom.',
  'tm-buttermilk': 'Chilled spiced buttermilk (masala chaas) with ginger, green chilli, curry leaves and coriander.',
  'tm-horlicks': 'Hot or cold milk with Horlicks malt. Creamy and comforting.',
  'tm-cold-coffee': 'Thick, creamy blended iced coffee. The study-session essential.',
};

/** The Favourites tab: what students at campus food courts go for. */
const FAVOURITES = [
  'tm-cold-coffee-boba',
  'tm-oreo-boba',
  'tm-chocolate-boba',
  'tm-mango-boba',
  'tm-strawberry-boba',
  'tm-choco-nutella-blast',
  'tm-oreo-choco-crunch',
  'tm-red-velvet-crunch-delight',
  'tm-brownie-choco-delight',
  'tm-cold-coffee',
  'tm-maska-bun',
  'tm-pani-puri',
  'tm-cheese-masala-dosa',
  'tm-schezwan-masala-dosa',
  'tm-paneer-cheese-masala-dosa',
  'tm-gobi-manchurian',
  'tm-schezwan-paneer-fried-rice',
  'tm-cheese-uttapam',
];

const MEALS: Record<string, MealKey[]> = {
  'tm-breakfast': ['breakfast'],
  'tm-pongal-paddu': ['breakfast'],
  'tm-dosa': ['breakfast', 'dinner'],
  'tm-special-dosa': ['breakfast', 'dinner'],
  'tm-roti-poori': ['lunch', 'dinner'],
  'tm-rice-biryani': ['lunch', 'dinner'],
  'tm-snacks': ['snacks'],
  'tm-boba': ['snacks'],
  'tm-waffles': ['snacks'],
  'tm-beverages': ['breakfast', 'snacks'],
};

const db = getFirestore(initializeApp({ projectId: PROJECT }), process.env.FIRESTORE_DATABASE || 'default');

async function main() {
  const ref = db.doc(`menus/${VENDOR_ID}`);
  const menu = (await ref.get()).data() as VendorMenu | undefined;
  if (!menu) throw new Error(`menus/${VENDOR_ID} not found in ${PROJECT}`);
  const ids = new Set(menu.categories.flatMap((c) => c.items.map((i) => i.id)));
  const unknown = [...Object.keys(DESC), ...FAVOURITES].filter((id) => !ids.has(id));
  const unknownSections = Object.keys(MEALS).filter((id) => !menu.categories.some((c) => c.id === id));
  if (unknown.length || unknownSections.length) throw new Error(`Not on the menu: ${[...unknown, ...unknownSections].join(', ')}`);
  const tooLong = Object.entries(DESC).filter(([, d]) => d.length > 200);
  if (tooLong.length) throw new Error(`Over 200 letters: ${tooLong.map(([id]) => id).join(', ')}`);
  const fav = new Set(FAVOURITES);

  const categories = menu.categories.map((cat) => ({
    ...cat,
    ...(MEALS[cat.id] ? { meals: MEALS[cat.id] } : {}),
    items: cat.items.map((item) => {
      const others = (item.tags ?? []).filter((t) => t !== FAVOURITE_TAG);
      const tags = fav.has(item.id) ? [...others, FAVOURITE_TAG] : others;
      const { tags: _old, ...rest } = item;
      return { ...rest, ...(DESC[item.id] ? { desc: DESC[item.id] } : {}), ...(tags.length ? { tags } : {}) };
    }),
  }));
  const missing = [...ids].filter((id) => !DESC[id]);
  console.log(`${Object.keys(DESC).length} descriptions, ${FAVOURITES.length} favourites, ${Object.keys(MEALS).length} sections placed`);
  if (missing.length) console.log(`! No description written for: ${missing.join(', ')}`);
  if (!APPLY) return console.log('\nDry run. Add --apply to save.');
  const now = Date.now();
  await ref.set({ ...menu, categories, version: menu.version + 1, updatedAt: now });
  await db.collection('auditLogs').add({ at: now, by: 'script:taamara-details', area: 'menus', action: 'MENU_DETAILS', vendorId: VENDOR_ID });
  console.log(`Done: menu v${menu.version} → v${menu.version + 1}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
