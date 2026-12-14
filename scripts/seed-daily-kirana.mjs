import fs from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const envText = fs.readFileSync('.env.local', 'utf8');
for (const line of envText.split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) {
    let val = match[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[match[1]] = val;
  }
}

initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  }),
});

const db = getFirestore();
const now = new Date().toISOString();

const CATEGORIES = [
  { id: 'rice-atta-grains', en: 'Rice, Atta & Grains', kn: '\u0C85\u0C95\u0CCD\u0C95\u0CBF, \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA7\u0CBE\u0CA8\u0CCD\u0CAF\u0C97\u0CB3\u0CC1', sortOrder: 1 },
  { id: 'dals-pulses', en: 'Dals & Pulses', kn: '\u0CAC\u0CC7\u0CB3\u0CC6\u0C95\u0CBE\u0CB3\u0CC1\u0C97\u0CB3\u0CC1', sortOrder: 2 },
  { id: 'oils-ghee', en: 'Cooking Oils & Ghee', kn: '\u0C85\u0CA1\u0CC1\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', sortOrder: 3 },
  { id: 'spices-masalas', en: 'Spices, Salt & Sugar', kn: '\u0CAE\u0CB8\u0CBE\u0CB2\u0CC6, \u0C89\u0CAA\u0CCD\u0CAA\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0C95\u0CCD\u0C95\u0CB0\u0CC6', sortOrder: 4 },
  { id: 'dairy-bakery', en: 'Dairy, Curd & Bakery', kn: '\u0CB9\u0CBE\u0CB2\u0CC1, \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CCD\u0CB0\u0CC6\u0CA1\u0CCD', sortOrder: 5 },
  { id: 'tea-coffee-snacks', en: 'Tea, Coffee, Snacks & Biscuits', kn: '\u0C9A\u0CB9\u0CBE, \u0C95\u0CBE\u0CAB\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD\u200C\u0C97\u0CB3\u0CC1', sortOrder: 6 },
  { id: 'sauces-pickles-instant', en: 'Noodles, Sauces & Pickles', kn: '\u0CA8\u0CC2\u0CA1\u0CB2\u0CCD\u0CB8\u0CCD, \u0CB8\u0CBE\u0CB8\u0CCD \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C89\u0C9A\u0CCD\u0C9A\u0CBF\u0CA8\u0C95\u0CBE\u0CAF\u0CBF', sortOrder: 7 },
  { id: 'home-personal-care', en: 'Soaps, Hair Oil, Repellents & Care', kn: '\u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1, \u0C95\u0CC2\u0C82\u0CA6\u0CB2\u0CC1 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C97\u0CC3\u0CB9 \u0CB8\u0CBE\u0CAE\u0C97\u0CCD\u0CB0\u0CBF', sortOrder: 8 },
  { id: 'pooja-daily-needs', en: 'Pooja, Baby Care & Daily Needs', kn: '\u0CAA\u0CC2\u0C9C\u0CBE \u0CB8\u0CBE\u0CAE\u0C97\u0CCD\u0CB0\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA6\u0CC8\u0CA8\u0C82\u0CA6\u0CBF\u0CA8 \u0C85\u0C97\u0CA4\u0CCD\u0CAF\u0C97\u0CB3\u0CC1', sortOrder: 9 },
];

// [nameEn, nameKn, unit, categoryId, suggestedMrp, suggestedSellingPrice, phoneticTokens]
const DAILY_KIRANA_ITEMS = [
  // Hair Oils & Coconut Oils (Parachute + Parachute Advansed + other daily oils)
  ['Parachute Advansed Jasmine Hair Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C85\u0CA1\u0CCD\u0CB5\u0CBE\u0CA8\u0CCD\u0CB8\u0CCD\u0CA1\u0CCD \u0CAE\u0CB2\u0CCD\u0CB2\u0CBF\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '100 ml', 'home-personal-care', 55, 50, 'parachute advansed jasmine hair oil 100ml'],
  ['Parachute Advansed Jasmine Hair Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C85\u0CA1\u0CCD\u0CB5\u0CBE\u0CA8\u0CCD\u0CB8\u0CCD\u0CA1\u0CCD \u0CAE\u0CB2\u0CCD\u0CB2\u0CBF\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '200 ml', 'home-personal-care', 105, 96, 'parachute advansed jasmine hair oil 200ml'],
  ['Parachute Advansed Jasmine Hair Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C85\u0CA1\u0CCD\u0CB5\u0CBE\u0CA8\u0CCD\u0CB8\u0CCD\u0CA1\u0CCD \u0CAE\u0CB2\u0CCD\u0CB2\u0CBF\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '300 ml', 'home-personal-care', 150, 138, 'parachute advansed jasmine hair oil 300ml'],
  ['Parachute Advansed Aloe Vera Hair Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C85\u0CA1\u0CCD\u0CB5\u0CBE\u0CA8\u0CCD\u0CB8\u0CCD\u0CA1\u0CCD \u0C85\u0CB2\u0CCB\u0CB5\u0CC7\u0CB0\u0CBE \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '190 ml', 'home-personal-care', 110, 100, 'parachute advansed aloe vera hair oil'],
  ['Parachute Advansed Ayurvedic Hair Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C85\u0CA1\u0CCD\u0CB5\u0CBE\u0CA8\u0CCD\u0CB8\u0CCD\u0CA1\u0CCD \u0C86\u0CAF\u0CC1\u0CB0\u0CCD\u0CB5\u0CC7\u0CA6\u0CBF\u0C95\u0CCD \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '190 ml', 'home-personal-care', 115, 105, 'parachute advansed ayurvedic hair oil'],
  ['Parachute 100% Pure Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '50 ml', 'oils-ghee', 22, 20, 'parachute coconut oil 50ml'],
  ['Parachute 100% Pure Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '100 ml', 'oils-ghee', 45, 42, 'parachute coconut oil 100ml'],
  ['Parachute 100% Pure Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '250 ml', 'oils-ghee', 115, 108, 'parachute coconut oil 250ml'],
  ['Parachute 100% Pure Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '500 ml', 'oils-ghee', 220, 205, 'parachute coconut oil 500ml'],
  ['Parachute 100% Pure Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 425, 395, 'parachute coconut oil 1l'],
  ['Bajaj Almond Drops Hair Oil', '\u0CAC\u0C9C\u0CBE\u0C9C\u0CCD \u0CAC\u0CA6\u0CBE\u0C82 \u0C95\u0CC2\u0C82\u0CA6\u0CB2\u0CC1 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '100 ml', 'home-personal-care', 68, 62, 'bajaj almond hair oil 100ml'],
  ['Bajaj Almond Drops Hair Oil', '\u0CAC\u0C9C\u0CBE\u0C9C\u0CCD \u0CAC\u0CA6\u0CBE\u0C82 \u0C95\u0CC2\u0C82\u0CA6\u0CB2\u0CC1 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '200 ml', 'home-personal-care', 132, 120, 'bajaj almond hair oil 200ml'],

  // Mosquito Repellents (Mortein, Good Knight, All Out, Hit)
  ['Mortein Liquid Vaporiser Refill', '\u0CAE\u0CCA\u0CB0\u0CCD\u0C9F\u0CC0\u0CA8\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD \u0CB0\u0CC0\u0CAB\u0CBF\u0CB2\u0CCD', '45 ml (Single)', 'home-personal-care', 82, 76, 'mortein liquid refill 45ml mosquito'],
  ['Mortein Liquid Vaporiser Twin Pack', '\u0CAE\u0CCA\u0CB0\u0CCD\u0C9F\u0CC0\u0CA8\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD \u0C9F\u0CCD\u0CB5\u0CBF\u0CA8\u0CCD \u0CAA\u0CCD\u0CAF\u0CBE\u0C95\u0CCD', '2 x 45 ml', 'home-personal-care', 155, 142, 'mortein twin pack refill 2x45ml'],
  ['Mortein Liquid Combo (Machine + Refill)', '\u0CAE\u0CCA\u0CB0\u0CCD\u0C9F\u0CC0\u0CA8\u0CCD \u0CAE\u0CB7\u0CC0\u0CA8\u0CCD + \u0CB0\u0CC0\u0CAB\u0CBF\u0CB2\u0CCD', '1 Kit (45 ml)', 'home-personal-care', 110, 102, 'mortein machine refill combo'],
  ['Mortein PowerBooster Mosquito Coils', '\u0CAE\u0CCA\u0CB0\u0CCD\u0C9F\u0CC0\u0CA8\u0CCD \u0CB8\u0CC1\u0CB0\u0CC1\u0CB3\u0CBF (10 Coils)', '10 Coils', 'home-personal-care', 38, 35, 'mortein mosquito coil 10'],
  ['Mortein PowerBooster Mosquito Coils Box', '\u0CAE\u0CCA\u0CB0\u0CCD\u0C9F\u0CC0\u0CA8\u0CCD \u0CB8\u0CC1\u0CB0\u0CC1\u0CB3\u0CBF (30 Coils)', '30 Coils', 'home-personal-care', 98, 90, 'mortein mosquito coil 30'],

  ['Good Knight Gold Flash Liquid Refill', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA8\u0CC8\u0C9F\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD \u0CB0\u0CC0\u0CAB\u0CBF\u0CB2\u0CCD', '45 ml (Single)', 'home-personal-care', 82, 76, 'good night goodknight liquid refill 45ml'],
  ['Good Knight Gold Flash Liquid Twin Pack', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA8\u0CC8\u0C9F\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD (2 Pack)', '2 x 45 ml', 'home-personal-care', 155, 142, 'good night goodknight refill 2 pack'],
  ['Good Knight Gold Flash Liquid Value Pack', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA8\u0CC8\u0C9F\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD (4 Pack)', '4 x 45 ml', 'home-personal-care', 355, 295, 'good night goodknight refill 4 pack 180ml'],
  ['Good Knight Flash Machine + Refill Kit', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA8\u0CC8\u0C9F\u0CCD \u0CAE\u0CB7\u0CC0\u0CA8\u0CCD + \u0CB0\u0CC0\u0CAB\u0CBF\u0CB2\u0CCD', '1 Kit (45 ml)', 'home-personal-care', 110, 102, 'good night machine refill'],

  ['All Out Ultra Liquid Mosquito Refill', '\u0C86\u0CB2\u0CCD \u0C94\u0C9F\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD \u0CB0\u0CC0\u0CAB\u0CBF\u0CB2\u0CCD', '45 ml (Single)', 'home-personal-care', 82, 76, 'all out liquid refill 45ml'],
  ['All Out Ultra Liquid Twin Pack', '\u0C86\u0CB2\u0CCD \u0C94\u0C9F\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD (2 Pack)', '2 x 45 ml', 'home-personal-care', 155, 142, 'all out twin pack refill'],
  ['HIT Mosquito & Cockroach Spray', '\u0CB9\u0CBF\u0C9F\u0CCD \u0CB8\u0CCD\u0CAA\u0CCD\u0CB0\u0CC7', '200 ml', 'home-personal-care', 115, 105, 'hit spray 200ml'],
  ['HIT Mosquito & Cockroach Spray', '\u0CB9\u0CBF\u0C9F\u0CCD \u0CB8\u0CCD\u0CAA\u0CCD\u0CB0\u0CC7', '400 ml', 'home-personal-care', 205, 188, 'hit spray 400ml'],

  // Shampoos, Soaps & Personal Care
  ['Clinic Plus Strong & Long Shampoo', '\u0C95\u0CCD\u0CB2\u0CBF\u0CA8\u0CBF\u0C95\u0CCD \u0CAA\u0CCD\u0CB2\u0CB8\u0CCD \u0CB6\u0CBE\u0C82\u0CAA\u0CC2', '175 ml', 'home-personal-care', 125, 112, 'clinic plus shampoo 175ml'],
  ['Clinic Plus Strong & Long Shampoo', '\u0C95\u0CCD\u0CB2\u0CBF\u0CA8\u0CBF\u0C95\u0CCD \u0CAA\u0CCD\u0CB2\u0CB8\u0CCD \u0CB6\u0CBE\u0C82\u0CAA\u0CC2', '340 ml', 'home-personal-care', 235, 210, 'clinic plus shampoo 340ml'],
  ['Dove Intense Repair Shampoo', '\u0CA1\u0CB5\u0CCD \u0CB6\u0CBE\u0C82\u0CAA\u0CC2', '180 ml', 'home-personal-care', 165, 148, 'dove shampoo 180ml'],
  ['Dove Intense Repair Shampoo', '\u0CA1\u0CB5\u0CCD \u0CB6\u0CBE\u0C82\u0CAA\u0CC2', '340 ml', 'home-personal-care', 295, 265, 'dove shampoo 340ml'],
  ['Head & Shoulders Anti-Dandruff Shampoo', '\u0CB9\u0CC6\u0CA1\u0CCD \u0C85\u0C82\u0CA1\u0CCD \u0CB6\u0CCB\u0CB2\u0CCD\u0CA1\u0CB0\u0CCD\u0CB8\u0CCD \u0CB6\u0CBE\u0C82\u0CAA\u0CC2', '180 ml', 'home-personal-care', 175, 158, 'head shoulders shampoo 180ml'],
  ['Mysore Sandal Soap', '\u0CAE\u0CC8\u0CB8\u0CC2\u0CB0\u0CC1 \u0CB8\u0C82\u0CA6\u0CB2\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '75 g (Single)', 'home-personal-care', 42, 40, 'mysore sandal soap 75g'],
  ['Mysore Sandal Soap (3 Pack)', '\u0CAE\u0CC8\u0CB8\u0CC2\u0CB0\u0CC1 \u0CB8\u0C82\u0CA6\u0CB2\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1 (3)', '3 x 75 g', 'home-personal-care', 122, 114, 'mysore sandal soap 3 pack'],
  ['Dove Cream Beauty Bathing Bar', '\u0CA1\u0CB5\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '100 g (Single)', 'home-personal-care', 68, 62, 'dove soap 100g'],
  ['Dove Cream Beauty Bathing Bar (3 Pack)', '\u0CA1\u0CB5\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1 (3)', '3 x 100 g', 'home-personal-care', 195, 178, 'dove soap 3 pack'],
  ['Patanjali Dant Kanti Toothpaste', '\u0CA6\u0C82\u0CA4 \u0C95\u0CBE\u0C82\u0CA4\u0CBF \u0C9F\u0CC2\u0CA5\u0CCD\u200C\u0CAA\u0CC7\u0CB8\u0CCD\u0C9F\u0CCD', '100 g', 'home-personal-care', 55, 50, 'dant kanti toothpaste 100g'],
  ['Patanjali Dant Kanti Toothpaste', '\u0CA6\u0C82\u0CA4 \u0C95\u0CBE\u0C82\u0CA4\u0CBF \u0C9F\u0CC2\u0CA5\u0CCD\u200C\u0CAA\u0CC7\u0CB8\u0CCD\u0C9F\u0CCD', '200 g', 'home-personal-care', 105, 95, 'dant kanti toothpaste 200g'],

  // Noodles, Sauces, Pickles & Ready-to-Cook
  ['Kissan Fresh Tomato Ketchup', '\u0C95\u0CBF\u0CB8\u0CBE\u0CA8\u0CCD \u0C9F\u0CCA\u0CAE\u0CCD\u0CAF\u0CBE\u0C9F\u0CCA \u0C95\u0CC6\u0C9A\u0CAA\u0CCD', '200 g', 'sauces-pickles-instant', 55, 50, 'kissan tomato ketchup 200g'],
  ['Kissan Fresh Tomato Ketchup', '\u0C95\u0CBF\u0CB8\u0CBE\u0CA8\u0CCD \u0C9F\u0CCA\u0CAE\u0CCD\u0CAF\u0CBE\u0C9F\u0CCA \u0C95\u0CC6\u0C9A\u0CAA\u0CCD', '850 g', 'sauces-pickles-instant', 135, 122, 'kissan tomato ketchup 850g bottle'],
  ['Yippee Magic Masala Noodles', '\u0CAF\u0CBF\u0CAA\u0CC0 \u0CA8\u0CC2\u0CA1\u0CB2\u0CCD\u0CB8\u0CCD', '260 g (4 Pack)', 'sauces-pickles-instant', 56, 52, 'yippee noodles 4 pack'],
  ['Bambino Roasted Vermicelli (Semige)', '\u0CB6\u0CC7\u0CB5\u0CBF\u0C97\u0CC6', '450 g', 'sauces-pickles-instant', 45, 42, 'semige vermicelli seviyan 450g'],
  ['MTR Gulab Jamun Mix', '\u0C97\u0CC1\u0CB2\u0CBE\u0CAC\u0CCD \u0C9C\u0CBE\u0CAE\u0CC2\u0CA8\u0CCD \u0CAE\u0CBF\u0C95\u0CCD\u0CB8\u0CCD', '165 g', 'sauces-pickles-instant', 85, 78, 'gulab jamun mix mtr'],
  ['MTR Rava Idli Mix', '\u0CB0\u0CB5\u0CC6 \u0C87\u0CA1\u0CCD\u0CB2\u0CBF \u0CAE\u0CBF\u0C95\u0CCD\u0CB8\u0CCD', '500 g', 'sauces-pickles-instant', 120, 110, 'rava idli mix mtr'],
  ['Mixed Pickle (Uppinakayi)', '\u0C89\u0CAA\u0CCD\u0CAA\u0CBF\u0CA8\u0C95\u0CBE\u0CAF\u0CBF', '400 g', 'sauces-pickles-instant', 95, 86, 'uppinakayi pickle achar'],
  ['Mango Pickle (Mavinakayi Uppinakayi)', '\u0CAE\u0CBE\u0CB5\u0CBF\u0CA8\u0C95\u0CBE\u0CAF\u0CBF \u0C89\u0CAA\u0CCD\u0CAA\u0CBF\u0CA8\u0C95\u0CBE\u0CAF\u0CBF', '400 g', 'sauces-pickles-instant', 95, 86, 'mavinakayi pickle mango achar'],

  // Biscuits, Rusk & Daily Snacks
  ['Britannia Milk Bikis Biscuits', '\u0CAE\u0CBF\u0CB2\u0CCD\u0C95\u0CCD \u0CAC\u0CBF\u0C95\u0CBF\u0CB8\u0CCD \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '120 g', 'tea-coffee-snacks', 20, 19, 'milk bikis biscuit'],
  ['Britannia Bourbon Cream Biscuits', '\u0CAC\u0CCB\u0CB0\u0CCD\u0CAC\u0CCA\u0CA8\u0CCD \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '120 g', 'tea-coffee-snacks', 30, 28, 'bourbon biscuit'],
  ['Sunfeast Dark Fantasy Choco Fills', '\u0CA1\u0CBE\u0CB0\u0CCD\u0C95\u0CCD \u0CAB\u0CBE\u0C82\u0C9F\u0CB8\u0CBF \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '150 g', 'tea-coffee-snacks', 40, 38, 'dark fantasy biscuit'],
  ['Britannia Bake Rusk', '\u0CB0\u0CB8\u0CCD\u0C95\u0CCD (Rusk)', '182 g', 'tea-coffee-snacks', 35, 32, 'rusk toast tea time'],
  ['Britannia Bake Rusk', '\u0CB0\u0CB8\u0CCD\u0C95\u0CCD (Rusk)', '364 g', 'tea-coffee-snacks', 68, 62, 'rusk toast family pack'],
  ['Haldiram Aloo Bhujia', '\u0C86\u0CB2\u0CC2 \u0CAD\u0CC1\u0C9C\u0CBF\u0CAF\u0CBE', '150 g', 'tea-coffee-snacks', 42, 38, 'aloo bhujia snack'],
  ['Haldiram Aloo Bhujia', '\u0C86\u0CB2\u0CC2 \u0CAD\u0CC1\u0C9C\u0CBF\u0CAF\u0CBE', '400 g', 'tea-coffee-snacks', 105, 95, 'aloo bhujia 400g'],
  ['Haldiram Khatta Meetha Mixture', '\u0C96\u0C9F\u0CCD\u0C9F\u0CBE \u0CAE\u0CC0\u0CA0\u0CBE \u0CAE\u0CBF\u0C95\u0CCD\u0CB6\u0CCD\u0C9A\u0CB0\u0CCD', '180 g', 'tea-coffee-snacks', 45, 42, 'khatta meetha mixture snack'],
  ['Lay\'s India\'s Magic Masala Chips', '\u0CB2\u0CC7\u0CB8\u0CCD \u0C9A\u0CBF\u0CAA\u0CCD\u0CB8\u0CCD', '50 g', 'tea-coffee-snacks', 20, 20, 'lays chips masala'],
  ['Kurkure Masala Munch', '\u0C95\u0CC1\u0CB0\u0CCD\u0C95\u0CC1\u0CB0\u0CC7', '75 g', 'tea-coffee-snacks', 20, 20, 'kurkure snack'],

  // Pooja, Baby Care & Daily Household Essentials
  ['Cycle Three-In-One Agarbatti', '\u0CB8\u0CC8\u0C95\u0CB2\u0CCD \u0C85\u0C97\u0CB0\u0CAC\u0CA4\u0CCD\u0CA4\u0CBF', '100 Sticks', 'pooja-daily-needs', 65, 60, 'cycle agarbatti incense pooja'],
  ['Mangaldeep Sandal Agarbatti', '\u0CAE\u0C82\u0C97\u0CB3\u0CA6\u0CC0\u0CAA \u0C85\u0C97\u0CB0\u0CAC\u0CA4\u0CCD\u0CA4\u0CBF', '108 Sticks', 'pooja-daily-needs', 70, 64, 'mangaldeep agarbatti pooja'],
  ['Pure Camphor Tablets (Kapoor)', '\u0C95\u0CB0\u0CCD\u0CAA\u0CC2\u0CB0', '50 g', 'pooja-daily-needs', 65, 58, 'kapoor camphor pooja'],
  ['Safety Matchboxes (10 Pack)', '\u0CA6\u0CC7\u0CB6\u0CA8\u0CCD\u0C9F\u0CC0 / \u0CAC\u0CC6\u0C82\u0C95\u0CBF \u0CAA\u0CCA\u0C9F\u0CCD\u0C9F\u0CA3', '10 pcs', 'pooja-daily-needs', 20, 18, 'matchbox 10 pack'],
  ['Whisper Ultra Clean Sanitary Pads (XL)', '\u0CB5\u0CBF\u0CB8\u0CCD\u0CAA\u0CB0\u0CCD \u0CB8\u0CCD\u0CAF\u0CBE\u0CA8\u0CBF\u0C9F\u0CB0\u0CBF \u0CAA\u0CCD\u0CAF\u0CBE\u0CA1\u0CCD', '15 Pads', 'pooja-daily-needs', 145, 132, 'whisper sanitary pads xl'],
  ['Stayfree Secure Sanitary Pads (XL)', '\u0CB8\u0CCD\u0C9F\u0CC7\u0CAB\u0CCD\u0CB0\u0CC0 \u0CB8\u0CCD\u0CAF\u0CBE\u0CA8\u0CBF\u0C9F\u0CB0CBF \u0CAA\u0CCD\u0CCD\u0CAF\u0CBE\u0CA1\u0CCD', '18 Pads', 'pooja-daily-needs', 110, 99, 'stayfree sanitary pads xl'],
  ['Pampers Active Baby Diapers (Medium)', '\u0CAA\u0CBE\u0C82\u0CAA\u0CB0\u0CCD\u0CB8\u0CCD \u0CA1\u0CAF\u0CAA\u0CB0\u0CCD (M)', '22 Diapers', 'pooja-daily-needs', 320, 290, 'pampers diaper medium'],
  ['Pampers Active Baby Diapers (Large)', '\u0CAA\u0CBE\u0C82\u0CAA\u0CB0\u0CCD\u0CB8\u0CCD \u0CA1\u0CAF\u0CAA\u0CB0\u0CCD (L)', '20 Diapers', 'pooja-daily-needs', 340, 308, 'pampers diaper large'],
  ['Eveready AA Alkaline Batteries', '\u0C8E\u0CB5\u0CB0\u0CC7\u0CA1\u0CBF AA \u0CAC\u0CCD\u0CAF\u0CBE\u0C9F\u0CB0\u0CBF', '4 pcs', 'pooja-daily-needs', 110, 98, 'eveready aa battery cell'],
  ['Eveready AAA Alkaline Batteries', '\u0C8E\u0CB5\u0CB0\u0CC7\u0CA1\u0CBF AAA \u0CAC\u0CCD\u0CAF\u0CBE\u0C9F\u0CB0\u0CBF', '4 pcs', 'pooja-daily-needs', 110, 98, 'eveready aaa battery cell'],
];

function buildTokens(en, kn, unit, extra) {
  const parts = `${en} ${kn} ${unit} ${extra}`
    .toLowerCase()
    .split(/[\s,;|/()-]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  return Array.from(new Set(parts));
}

async function seedDailyKirana() {
  const ops = [];

  for (const cat of CATEGORIES) {
    ops.push({
      ref: db.collection('categories').doc(cat.id),
      data: {
        name: { en: cat.en, kn: cat.kn },
        imageUrl: '',
        sortOrder: cat.sortOrder,
        isActive: true,
        updatedAt: now,
      },
    });
  }

  for (const [en, kn, unit, categoryId, suggestedMrp, suggestedSellingPrice, extra] of DAILY_KIRANA_ITEMS) {
    const slug = `${en}-${unit}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    ops.push({
      ref: db.collection('master_items').doc(slug),
      data: {
        name: { en, kn },
        unit,
        categoryId,
        imageUrl: '',
        searchTokens: buildTokens(en, kn, unit, extra),
        suggestedMrp,
        suggestedSellingPrice,
        source: 'curated-ka',
        isActive: true,
        updatedAt: now,
      },
    });
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = db.batch();
    for (const op of chunk) {
      batch.set(op.ref, op.data, { merge: true });
    }
    await batch.commit();
  }

  console.log(
    `[SUCCESS] Seeded ${CATEGORIES.length} categories and ${DAILY_KIRANA_ITEMS.length} high-velocity daily kirana SKUs with multi-pack sizes & reference prices!`
  );
}

await seedDailyKirana();