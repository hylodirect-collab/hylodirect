import fs from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { assertSeedScriptEnvironment, commitSeedOpsSafely, parseSeedCliFlags } from './_seed-guard.mjs';

const seedFlags = parseSeedCliFlags();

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
  { id: 'dairy-bakery', en: 'Dairy, Curd & Bread', kn: '\u0CB9\u0CBE\u0CB2\u0CC1, \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CCD\u0CB0\u0CC6\u0CA1\u0CCD', sortOrder: 5 },
  { id: 'tea-coffee-snacks', en: 'Tea, Coffee, Snacks & Biscuits', kn: '\u0C9A\u0CB9\u0CBE, \u0C95\u0CBE\u0CAB\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD\u200C\u0C97\u0CB3\u0CC1', sortOrder: 6 },
  { id: 'fresh-vegetables', en: 'Daily Vegetables & Staples', kn: '\u0CA4\u0CB0\u0C95\u0CBE\u0CB0\u0CBF\u0C97\u0CB3\u0CC1', sortOrder: 7 },
  { id: 'home-personal-care', en: 'Soaps, Detergent & Home Care', kn: '\u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAE\u0CA8\u0CC6 \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B\u0CA4\u0CC6', sortOrder: 8 },
];

// [nameEn, nameKn, unit, categoryId, suggestedMrp, suggestedSellingPrice, phoneticTokens]
const MULTI_PACK_ITEMS = [
  // Rice, Atta & Grains (Multiple pack sizes: 1kg, 2kg, 5kg, 10kg, 25kg)
  ['Sona Masoori Raw Rice', '\u0CB8\u0CCB\u0CA8\u0CBE \u0CAE\u0CB8\u0CC2\u0CB0\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '1 kg', 'rice-atta-grains', 72, 65, 'sona masoori akki rice 1kg'],
  ['Sona Masoori Raw Rice', '\u0CB8\u0CCB\u0CA8\u0CBE \u0CAE\u0CB8\u0CC2\u0CB0\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '5 kg', 'rice-atta-grains', 340, 315, 'sona masoori akki rice 5kg'],
  ['Sona Masoori Raw Rice', '\u0CB8\u0CCB\u0CA8\u0CBE \u0CAE\u0CB8\u0CC2\u0CB0\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '10 kg', 'rice-atta-grains', 670, 620, 'sona masoori akki rice 10kg'],
  ['Sona Masoori Raw Rice', '\u0CB8\u0CCB\u0CA8\u0CBE \u0CAE\u0CB8\u0CC2\u0CB0\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '25 kg', 'rice-atta-grains', 1625, 1490, 'sona masoori akki rice bag 25kg'],
  ['Sona Masoori Steam Rice', '\u0CB8\u0CCD\u0C9F\u0CC0\u0CAE\u0CCD \u0C85\u0C95\u0CCD\u0C95\u0CBF', '5 kg', 'rice-atta-grains', 355, 325, 'steam akki rice 5kg'],
  ['Sona Masoori Steam Rice', '\u0CB8\u0CCD\u0C9F\u0CC0\u0CAE\u0CCD \u0C85\u0C95\u0CCD\u0C95\u0CBF', '10 kg', 'rice-atta-grains', 690, 640, 'steam akki rice 10kg'],
  ['Sona Masoori Steam Rice', '\u0CB8\u0CCD\u0C9F\u0CC0\u0CAE\u0CCD \u0C85\u0C95\u0CCD\u0C95\u0CBF', '25 kg', 'rice-atta-grains', 1680, 1540, 'steam akki rice 25kg'],
  ['Idli Rice (Dosa Akki)', '\u0C87\u0CA1\u0CCD\u0CB2\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '1 kg', 'rice-atta-grains', 60, 54, 'idli dosa akki rice 1kg'],
  ['Idli Rice (Dosa Akki)', '\u0C87\u0CA1\u0CCD\u0CB2\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '5 kg', 'rice-atta-grains', 280, 255, 'idli dosa akki rice 5kg'],
  ['Aashirvaad Shudh Chakki Atta', '\u0C86\u0CB6\u0CC0\u0CB0\u0CCD\u0CB5\u0CBE\u0CA6\u0CCD \u0C97\u0CCB\u0CA7\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 58, 54, 'aashirvaad godhi hittu wheat flour 1kg'],
  ['Aashirvaad Shudh Chakki Atta', '\u0C86\u0CB6\u0CC0\u0CB0\u0CCD\u0CB5\u0CBE\u0CA6\u0CCD \u0C97\u0CCB\u0CA7\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '2 kg', 'rice-atta-grains', 112, 104, 'aashirvaad godhi hittu wheat flour 2kg'],
  ['Aashirvaad Shudh Chakki Atta', '\u0C86\u0CB6\u0CC0\u0CB0\u0CCD\u0CB5\u0CBE\u0CA6\u0CCD \u0C97\u0CCB\u0CA7\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '5 kg', 'rice-atta-grains', 265, 245, 'aashirvaad godhi hittu wheat flour 5kg'],
  ['Aashirvaad Shudh Chakki Atta', '\u0C86\u0CB6\u0CC0\u0CB0\u0CCD\u0CB5\u0CBE\u0CA6\u0CCD \u0C97\u0CCB\u0CA7\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '10 kg', 'rice-atta-grains', 515, 475, 'aashirvaad godhi hittu wheat flour 10kg'],
  ['Jowar Flour (Jolada Hittu)', '\u0C9C\u0CCB\u0CB3\u0CA6 \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 65, 58, 'jolada hittu jowar rotti flour 1kg'],
  ['Jowar Flour (Jolada Hittu)', '\u0C9C\u0CCB\u0CB3\u0CA6 \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '5 kg', 'rice-atta-grains', 310, 280, 'jolada hittu jowar rotti flour 5kg'],
  ['Ragi Flour (Ragi Hittu)', '\u0CB0\u0CBE\u0C97\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 56, 50, 'ragi hittu mudde flour 1kg'],
  ['Ragi Flour (Ragi Hittu)', '\u0CB0\u0CBE\u0C97\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '5 kg', 'rice-atta-grains', 265, 240, 'ragi hittu mudde flour 5kg'],
  ['Besan (Gram Flour)', '\u0C95\u0CA1\u0CB2\u0CC6 \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '500 g', 'rice-atta-grains', 62, 55, 'besan kadale hittu 500g'],
  ['Besan (Gram Flour)', '\u0C95\u0CA1\u0CB2\u0CC6 \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 118, 105, 'besan kadale hittu 1kg'],
  ['Medium Poha (Avalakki)', '\u0C85\u0CB5\u0CB2\u0C95\u0CCD\u0C95\u0CBF', '500 g', 'rice-atta-grains', 34, 30, 'avalakki poha 500g'],
  ['Medium Poha (Avalakki)', '\u0C85\u0CB5\u0CB2\u0C95\u0CCD\u0C95\u0CBF', '1 kg', 'rice-atta-grains', 64, 56, 'avalakki poha 1kg'],
  ['Bombay Rava (Sooji)', '\u0CAC\u0CBE\u0C82\u0CAC\u0CC6 \u0CB0\u0CB5\u0CC6', '500 g', 'rice-atta-grains', 32, 28, 'rava rave sooji 500g'],
  ['Bombay Rava (Sooji)', '\u0CAC\u0CBE\u0C82\u0CAC\u0CC6 \u0CB0\u0CB5\u0CC6', '1 kg', 'rice-atta-grains', 58, 52, 'rava rave sooji 1kg'],

  // Dals & Pulses (500g, 1kg, 2kg, 5kg)
  ['Toor Dal (Unpolished)', '\u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '500 g', 'dals-pulses', 90, 82, 'togari bele toor dal 500g'],
  ['Toor Dal (Unpolished)', '\u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 175, 158, 'togari bele toor dal 1kg'],
  ['Toor Dal (Unpolished)', '\u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '2 kg', 'dals-pulses', 345, 310, 'togari bele toor dal 2kg'],
  ['Toor Dal (Unpolished)', '\u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '5 kg', 'dals-pulses', 850, 765, 'togari bele toor dal 5kg'],
  ['Tata Sampann Toor Dal', '\u0C9F\u0CBE\u0C9F\u0CBE \u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '500 g', 'dals-pulses', 102, 92, 'tata togari bele toor dal 500g'],
  ['Tata Sampann Toor Dal', '\u0C9F\u0CBE\u0C9F\u0CBE \u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 195, 178, 'tata togari bele toor dal 1kg'],
  ['Moong Dal (Yellow)', '\u0CB9\u0CC6\u0CB8\u0CB0\u0CC1 \u0CAC\u0CC7\u0CB3\u0CC6', '500 g', 'dals-pulses', 75, 68, 'hesaru bele moong dal 500g'],
  ['Moong Dal (Yellow)', '\u0CB9\u0CC6\u0CB8\u0CB0\u0CC1 \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 145, 132, 'hesaru bele moong dal 1kg'],
  ['Chana Dal', '\u0C95\u0CA1\u0CB2\u0CC6 \u0CAC\u0CC7\u0CB3\u0CC6', '500 g', 'dals-pulses', 58, 52, 'kadale bele chana dal 500g'],
  ['Chana Dal', '\u0C95\u0CA1\u0CB2\u0CC6 \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 110, 98, 'kadale bele chana dal 1kg'],
  ['Urad Dal (Split / Whole)', '\u0C89\u0CA6\u0CCD\u0CA6\u0CBF\u0CA8 \u0CAC\u0CC7\u0CB3\u0CC6', '500 g', 'dals-pulses', 85, 76, 'uddina bele urad dal 500g'],
  ['Urad Dal (Split / Whole)', '\u0C89\u0CA6\u0CCD\u0CA6\u0CBF\u0CA8 \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 165, 148, 'uddina bele urad dal 1kg'],
  ['Raw Groundnuts (Peanuts)', '\u0CB6\u0CC7\u0C82\u0C97\u0CBE \u0C95\u0CBE\u0CB3\u0CC1', '500 g', 'dals-pulses', 75, 68, 'shenga kalu groundnut 500g'],
  ['Raw Groundnuts (Peanuts)', '\u0CB6\u0CC7\u0C82\u0C97\u0CBE \u0C95\u0CBE\u0CB3\u0CC1', '1 kg', 'dals-pulses', 145, 130, 'shenga kalu groundnut 1kg'],
  ['Roasted Gram (Hurigadale)', '\u0CB9\u0CC1\u0CB0\u0CBF\u0C97\u0CA1\u0CB2\u0CC6', '250 g', 'dals-pulses', 36, 32, 'hurigadale chutney dal 250g'],
  ['Roasted Gram (Hurigadale)', '\u0CB9\u0CC1\u0CB0\u0CBF\u0C97\u0CA1\u0CB2\u0CC6', '500 g', 'dals-pulses', 68, 60, 'hurigadale chutney dal 500g'],

  // Cooking Oils & Hair/Coconut Oils (All standard bottle/pouch/can sizes)
  ['Parachute Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '100 ml', 'oils-ghee', 48, 45, 'parachute kobbari enne coconut oil 100ml'],
  ['Parachute Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '250 ml', 'oils-ghee', 115, 108, 'parachute kobbari enne coconut oil 250ml'],
  ['Parachute Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '500 ml', 'oils-ghee', 220, 205, 'parachute kobbari enne coconut oil 500ml'],
  ['Parachute Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 425, 395, 'parachute kobbari enne coconut oil 1l'],
  ['Sunpure Refined Sunflower Oil', '\u0CB8\u0CA8\u0CCD\u200C\u0CAA\u0CCD\u0CAF\u0CC2\u0CB0\u0CCD \u0CB8\u0CC2\u0CB0\u0CCD\u0CAF\u0C95\u0CBE\u0C82\u0CA4\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '500 ml', 'oils-ghee', 80, 74, 'sunpure enne sunflower oil 500ml'],
  ['Sunpure Refined Sunflower Oil', '\u0CB8\u0CA8\u0CCD\u200C\u0CAA\u0CCD\u0CAF\u0CC2\u0CB0\u0CCD \u0CB8\u0CC2\u0CB0\u0CCD\u0CAF\u0C95\u0CBE\u0C82\u0CA4\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 155, 142, 'sunpure enne sunflower oil 1l'],
  ['Sunpure Refined Sunflower Oil', '\u0CB8\u0CA8\u0CCD\u200C\u0CAA\u0CCD\u0CAF\u0CC2\u0CB0\u0CCD \u0CB8\u0CC2\u0CB0\u0CCD\u0CAF\u0C95\u0CBE\u0C82\u0CA4\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '5 L', 'oils-ghee', 760, 695, 'sunpure enne sunflower oil 5l can'],
  ['Fortune Sunlite Sunflower Oil', '\u0CAB\u0CBE\u0CB0\u0CCD\u0C9A\u0CCD\u0CAF\u0CC2\u0CA8\u0CCD \u0C85\u0CA1\u0CC1\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 158, 144, 'fortune enne sunflower oil 1l'],
  ['Fortune Sunlite Sunflower Oil', '\u0CAB\u0CBE\u0CB0\u0CCD\u0C9A\u0CCD\u0CAF\u0CC2\u0CA8\u0CCD \u0C85\u0CA1\u0CC1\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '5 L', 'oils-ghee', 775, 710, 'fortune enne sunflower oil 5l can'],
  ['Gold Winner Sunflower Oil', '\u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0CB5\u0CBF\u0CA8\u0CCD\u0CA8\u0CB0\u0CCD \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 156, 142, 'gold winner enne oil 1l'],
  ['Gold Winner Sunflower Oil', '\u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0CB5\u0CBF\u0CA8\u0CCD\u0CA8\u0CB0\u0CCD \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '5 L', 'oils-ghee', 765, 699, 'gold winner enne oil 5l'],
  ['Nandini Pure Cow Ghee', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CB8\u0CC1\u0CB5\u0CBF\u0CA8 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', '100 ml', 'oils-ghee', 90, 88, 'nandini tuppa ghee 100ml'],
  ['Nandini Pure Cow Ghee', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CB8\u0CC1\u0CB5\u0CBF\u0CA8 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', '200 ml', 'oils-ghee', 175, 172, 'nandini tuppa ghee 200ml'],
  ['Nandini Pure Cow Ghee', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CB8\u0CC1\u0CB5\u0CBF\u0CA8 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', '500 ml', 'oils-ghee', 430, 425, 'nandini tuppa ghee 500ml'],
  ['Nandini Pure Cow Ghee', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CB8\u0CC1\u0CB5\u0CBF\u0CA8 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', '1 L', 'oils-ghee', 850, 835, 'nandini tuppa ghee 1l'],

  // Spices, Salt & Sugar (Multiple weights)
  ['White Crystal Sugar', '\u0CB8\u0C95\u0CCD\u0C95\u0CB0\u0CC6', '1 kg', 'spices-masalas', 50, 46, 'sakkare sugar 1kg'],
  ['White Crystal Sugar', '\u0CB8\u0C95\u0CCD\u0C95\u0CB0\u0CC6', '2 kg', 'spices-masalas', 98, 90, 'sakkare sugar 2kg'],
  ['White Crystal Sugar', '\u0CB8\u0C95\u0CCD\u0C95\u0CB0\u0CC6', '5 kg', 'spices-masalas', 240, 220, 'sakkare sugar 5kg'],
  ['Organic Jaggery Cube (Bella)', '\u0CAC\u0CC6\u0CB2\u0CCD\u0CB2', '500 g', 'spices-masalas', 36, 32, 'bella jaggery 500g'],
  ['Organic Jaggery Cube (Bella)', '\u0CAC\u0CC6\u0CB2\u0CCD\u0CB2', '1 kg', 'spices-masalas', 68, 60, 'bella jaggery 1kg'],
  ['Tata Iodized Salt', '\u0C9F\u0CBE\u0C9F\u0CBE \u0C89\u0CAA\u0CCD\u0CAA\u0CC1', '1 kg', 'spices-masalas', 28, 26, 'tata uppu salt 1kg'],
  ['MTR Red Chilli Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0C96\u0CBE\u0CB0\u0CA6 \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'spices-masalas', 48, 44, 'mtr kharada pudi chilli powder 100g'],
  ['MTR Red Chilli Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0C96\u0CBE\u0CB0\u0CA6 \u0CAA\u0CC1\u0CA1\u0CBF', '200 g', 'spices-masalas', 92, 85, 'mtr kharada pudi chilli powder 200g'],
  ['MTR Red Chilli Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0C96\u0CBE\u0CB0\u0CA6 \u0CAA\u0CC1\u0CA1\u0CBF', '500 g', 'spices-masalas', 220, 202, 'mtr kharada pudi chilli powder 500g'],
  ['MTR Turmeric Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0C85\u0CB0\u0CBF\u0CB6\u0CBF\u0CA8 \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'spices-masalas', 36, 33, 'mtr arishina pudi turmeric 100g'],
  ['MTR Turmeric Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0C85\u0CB0\u0CBF\u0CB6\u0CBF\u0CA8 \u0CAA\u0CC1\u0CA1\u0CBF', '200 g', 'spices-masalas', 68, 62, 'mtr arishina pudi turmeric 200g'],
  ['MTR Sambar Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0CB8\u0CBE\u0C82\u0CAC\u0CBE\u0CB0\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'spices-masalas', 55, 50, 'mtr sambar pudi 100g'],
  ['MTR Sambar Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0CB8\u0CBE\u0C82\u0CAC\u0CBE\u0CB0\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '200 g', 'spices-masalas', 105, 96, 'mtr sambar pudi 200g'],
  ['MTR Sambar Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0CB8\u0CBE\u0C82\u0CAC\u0CBE\u0CB0\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '500 g', 'spices-masalas', 245, 225, 'mtr sambar pudi 500g'],
  ['Mustard Seeds (Sasive)', '\u0CB8\u0CBE\u0CB8\u0CBF\u0CB5\u0CC6', '100 g', 'spices-masalas', 18, 16, 'sasive mustard seeds 100g'],
  ['Mustard Seeds (Sasive)', '\u0CB8\u0CBE\u0CB8\u0CBF\u0CB5\u0CC6', '250 g', 'spices-masalas', 40, 35, 'sasive mustard seeds 250g'],
  ['Cumin Seeds (Jeerige)', '\u0C9C\u0CC0\u0CB0\u0CBF\u0C97\u0CC6', '100 g', 'spices-masalas', 50, 45, 'jeerige jeera cumin 100g'],
  ['Cumin Seeds (Jeerige)', '\u0C9C\u0CC0\u0CB0\u0CBF\u0C97\u0CC6', '250 g', 'spices-masalas', 118, 105, 'jeerige jeera cumin 250g'],

  // Dairy, Curd & Bakery (All daily pouch sizes)
  ['Nandini Toned Milk (Blue)', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CBE\u0CB2\u0CC1', '500 ml', 'dairy-bakery', 27, 27, 'nandini haalu milk 500ml'],
  ['Nandini Toned Milk (Blue)', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CBE\u0CB2\u0CC1', '1 L', 'dairy-bakery', 52, 52, 'nandini haalu milk 1l'],
  ['Nandini Shubham Milk (Orange)', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB6\u0CC1\u0CAD\u0C82 \u0CB9\u0CBE\u0CB2\u0CC1', '500 ml', 'dairy-bakery', 32, 32, 'nandini shubham haalu milk 500ml'],
  ['Nandini Shubham Milk (Orange)', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB6\u0CC1\u0CAD\u0C82 \u0CB9\u0CBE\u0CB2\u0CC1', '1 L', 'dairy-bakery', 62, 62, 'nandini shubham haalu milk 1l'],
  ['Nandini Fresh Curd', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1', '200 g', 'dairy-bakery', 15, 15, 'nandini mosaru curd 200g'],
  ['Nandini Fresh Curd', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1', '500 g', 'dairy-bakery', 33, 33, 'nandini mosaru curd 500g'],
  ['Nandini Fresh Curd', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1', '1 kg', 'dairy-bakery', 64, 64, 'nandini mosaru curd 1kg'],
  ['Nandini Paneer', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAA\u0CA8\u0CC0\u0CB0\u0CCD', '200 g', 'dairy-bakery', 115, 110, 'nandini paneer 200g'],
  ['Nandini Paneer', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAA\u0CA8\u0CC0\u0CB0\u0CCD', '500 g', 'dairy-bakery', 275, 260, 'nandini paneer 500g'],
  ['Amul Pasteurised Butter', '\u0C85\u0CAE\u0CC2\u0CB2\u0CCD \u0CAC\u0CC6\u0CA3\u0CCD\u0CA3\u0CC6', '100 g', 'dairy-bakery', 60, 58, 'amul benne butter 100g'],
  ['Amul Pasteurised Butter', '\u0C85\u0CAE\u0CC2\u0CB2\u0CCD \u0CAC\u0CC6\u0CA3\u0CCD\u0CA3\u0CC6', '500 g', 'dairy-bakery', 285, 275, 'amul benne butter 500g'],
  ['Farm Fresh Eggs', '\u0CAE\u0CCA\u0C9F\u0CCD\u0C9F\u0CC6', '6 pcs', 'dairy-bakery', 48, 45, 'motte eggs 6'],
  ['Farm Fresh Eggs', '\u0CAE\u0CCA\u0C9F\u0CCD\u0C9F\u0CC6', '12 pcs', 'dairy-bakery', 92, 86, 'motte eggs 12 dozen'],
  ['Farm Fresh Eggs Tray', '\u0CAE\u0CCA\u0C9F\u0CCD\u0C9F\u0CC6 \u0C9F\u0CCD\u0CB0\u0CC7', '30 pcs', 'dairy-bakery', 220, 205, 'motte eggs tray 30'],

  // Tea, Coffee, Noodles & Biscuits (Small, Medium & Family packs)
  ['Brooke Bond Red Label Tea', '\u0CB0\u0CC6\u0CA1\u0CCD \u0CB2\u0CC7\u0CAC\u0CB2\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'tea-coffee-snacks', 58, 54, 'red label chaha pudi tea 100g'],
  ['Brooke Bond Red Label Tea', '\u0CB0\u0CC6\u0CA1\u0CCD \u0CB2\u0CC7\u0CAC\u0CB2\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '250 g', 'tea-coffee-snacks', 140, 130, 'red label chaha pudi tea 250g'],
  ['Brooke Bond Red Label Tea', '\u0CB0\u0CC6\u0CA1\u0CCD \u0CB2\u0CC7\u0CAC\u0CB2\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '500 g', 'tea-coffee-snacks', 270, 250, 'red label chaha pudi tea 500g'],
  ['Tata Tea Chakra Gold', '\u0C9A\u0C95\u0CCD\u0CB0 \u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'tea-coffee-snacks', 60, 56, 'chakra gold tea 100g'],
  ['Tata Tea Chakra Gold', '\u0C9A\u0C95\u0CCD\u0CB0 \u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '250 g', 'tea-coffee-snacks', 145, 135, 'chakra gold tea 250g'],
  ['Tata Tea Chakra Gold', '\u0C9A\u0C95\u0CCD\u0CB0 \u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '500 g', 'tea-coffee-snacks', 280, 260, 'chakra gold tea 500g'],
  ['Bru Instant Coffee', '\u0CAC\u0CCD\u0CB0\u0CC2 \u0C95\u0CBE\u0CAB\u0CBF \u0CAA\u0CC1\u0CA1\u0CBF', '50 g', 'tea-coffee-snacks', 118, 110, 'bru coffee pudi 50g'],
  ['Bru Instant Coffee', '\u0CAC\u0CCD\u0CB0\u0CC2 \u0C95\u0CBE\u0CAB\u0CBF \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'tea-coffee-snacks', 225, 210, 'bru coffee pudi 100g'],
  ['Bru Instant Coffee', '\u0CAC\u0CCD\u0CB0\u0CC2 \u0C95\u0CBE\u0CAB\u0CBF \u0CAA\u0CC1\u0CA1\u0CBF', '200 g', 'tea-coffee-snacks', 430, 399, 'bru coffee pudi 200g'],
  ['Parle-G Original Gluco Biscuits', '\u0CAA\u0CBE\u0CB0\u0CCD\u0CB2\u0CC6-\u0C9C\u0CBF \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '100 g', 'tea-coffee-snacks', 10, 10, 'parle g biscuit 100g'],
  ['Parle-G Original Gluco Biscuits', '\u0CAA\u0CBE\u0CB0\u0CCD\u0CB2\u0CC6-\u0C9C\u0CBF \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '250 g', 'tea-coffee-snacks', 30, 28, 'parle g biscuit 250g'],
  ['Parle-G Original Gluco Biscuits', '\u0CAA\u0CBE\u0CB0\u0CCD\u0CB2\u0CC6-\u0C9C\u0CBF \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '800 g', 'tea-coffee-snacks', 90, 82, 'parle g biscuit family pack 800g'],
  ['Britannia Good Day Cashew', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA1\u0CC7 \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '100 g', 'tea-coffee-snacks', 25, 23, 'good day biscuit 100g'],
  ['Britannia Good Day Cashew', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA1\u0CC7 \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '200 g', 'tea-coffee-snacks', 45, 42, 'good day biscuit 200g'],
  ['Britannia Good Day Cashew', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA1\u0CC7 \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '600 g', 'tea-coffee-snacks', 120, 110, 'good day biscuit family pack 600g'],
  ['Maggi 2-Minute Masala Noodles', '\u0CAE\u0CCD\u0CAF\u0CBE\u0C97\u0CBF \u0CA8\u0CC2\u0CA1\u0CB2\u0CCD\u0CB8\u0CCD', '70 g (1 Pack)', 'tea-coffee-snacks', 15, 14, 'maggi noodles single 70g'],
  ['Maggi 2-Minute Masala Noodles', '\u0CAE\u0CCD\u0CAF\u0CBE\u0C97\u0CBF \u0CA8\u0CC2\u0CA1\u0CB2\u0CCD\u0CB8\u0CCD', '280 g (4 Pack)', 'tea-coffee-snacks', 60, 56, 'maggi noodles 4 pack 280g'],
  ['Maggi 2-Minute Masala Noodles', '\u0CAE\u0CCD\u0CAF\u0CBE\u0C97\u0CBF \u0CA8\u0CC2\u0CA1\u0CB2\u0CCD\u0CB8\u0CCD', '560 g (8 Pack)', 'tea-coffee-snacks', 115, 106, 'maggi noodles 8 pack 560g'],

  // Daily Vegetables & Staples (500g, 1kg, 2kg, 5kg)
  ['Fresh Red Onion', '\u0C88\u0CB0\u0CC1\u0CB3\u0CCD\u0CB3\u0CBF', '1 kg', 'fresh-vegetables', 40, 35, 'eerulli onion 1kg'],
  ['Fresh Red Onion', '\u0C88\u0CB0\u0CC1\u0CB3\u0CCD\u0CB3\u0CBF', '2 kg', 'fresh-vegetables', 78, 68, 'eerulli onion 2kg'],
  ['Fresh Red Onion', '\u0C88\u0CB0\u0CC1\u0CB3\u0CCD\u0CB3\u0CBF', '5 kg', 'fresh-vegetables', 185, 160, 'eerulli onion 5kg'],
  ['Fresh Potato', '\u0C86\u0CB2\u0CC2\u0C97\u0CA1\u0CCD\u0CA1\u0CC6', '1 kg', 'fresh-vegetables', 38, 34, 'aalugadde potato 1kg'],
  ['Fresh Potato', '\u0C86\u0CB2\u0CC2\u0C97\u0CA1\u0CCD\u0CA1\u0CC6', '2 kg', 'fresh-vegetables', 74, 65, 'aalugadde potato 2kg'],
  ['Farm Tomato', '\u0C9F\u0CCA\u0CAE\u0CCD\u0CAF\u0CBE\u0C9F\u0CCA', '500 g', 'fresh-vegetables', 20, 16, 'tomato 500g'],
  ['Farm Tomato', '\u0C9F\u0CCA\u0CAE\u0CCD\u0CAF\u0CBE\u0C9F\u0CCA', '1 kg', 'fresh-vegetables', 35, 30, 'tomato 1kg'],

  // Soaps, Detergent & Home Care (Multiple pack sizes)
  ['Surf Excel Easy Wash Detergent', '\u0CB8\u0CB0\u0CCD\u0CAB\u0CCD \u0C8E\u0C95\u0CCD\u0CB8\u0CC6\u0CB2\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '500 g', 'home-personal-care', 74, 68, 'surf excel detergent powder 500g'],
  ['Surf Excel Easy Wash Detergent', '\u0CB8\u0CB0\u0CCD\u0CAB\u0CCD \u0C8E\u0C95\u0CCD\u0CB8\u0CC6\u0CB2\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '1 kg', 'home-personal-care', 142, 132, 'surf excel detergent powder 1kg'],
  ['Surf Excel Easy Wash Detergent', '\u0CB8\u0CB0\u0CCD\u0CAB\u0CCD \u0C8E\u0C95\u0CCD\u0CB8\u0CC6\u0CB2\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '2 kg', 'home-personal-care', 275, 255, 'surf excel detergent powder 2kg'],
  ['Surf Excel Easy Wash Detergent', '\u0CB8\u0CB0\u0CCD\u0CAB\u0CCD \u0C8E\u0C95\u0CCD\u0CB8\u0CC6\u0CB2\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '4 kg', 'home-personal-care', 530, 490, 'surf excel detergent powder 4kg'],
  ['Vim Dishwash Bar', '\u0CB5\u0CBF\u0CAE\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '200 g', 'home-personal-care', 22, 20, 'vim dishwash bar 200g'],
  ['Vim Dishwash Bar', '\u0CB5\u0CBF\u0CAE\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '300 g', 'home-personal-care', 32, 30, 'vim dishwash bar 300g'],
  ['Vim Dishwash Bar (3 Pack)', '\u0CB5\u0CBF\u0CAE\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1 (3)', '900 g', 'home-personal-care', 92, 84, 'vim dishwash bar 3 pack 900g'],
  ['Vim Dishwash Gel Lemon', '\u0CB5\u0CBF\u0CAE\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD', '250 ml', 'home-personal-care', 58, 54, 'vim dishwash liquid gel 250ml'],
  ['Vim Dishwash Gel Lemon', '\u0CB5\u0CBF\u0CAE\u0CCD \u0CB2\u0CBF\u0C95\u0CCD\u0CB5\u0CBF\u0CA1\u0CCD', '750 ml', 'home-personal-care', 165, 152, 'vim dishwash liquid gel 750ml'],
  ['Santoor Sandal & Turmeric Soap', '\u0CB8\u0C82\u0CA4\u0CC2\u0CB0\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '100 g (Single)', 'home-personal-care', 38, 36, 'santoor sabunu soap single'],
  ['Santoor Sandal & Turmeric Soap', '\u0CB8\u0C82\u0CA4\u0CC2\u0CB0\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '4 x 100 g (Pack of 4)', 'home-personal-care', 144, 132, 'santoor sabunu soap 4 pack'],
  ['Santoor Sandal & Turmeric Soap', '\u0CB8\u0C82\u0CA4\u0CC2\u0CB0\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '8 x 100 g (Pack of 8)', 'home-personal-care', 278, 252, 'santoor sabunu soap 8 pack'],
  ['Lifebuoy Total 10 Soap', '\u0CB2\u0CC8\u0CAB\u0CCD\u200C\u0CAC\u0CBE\u0CAF\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '125 g (Single)', 'home-personal-care', 36, 34, 'lifebuoy sabunu bath soap single'],
  ['Lifebuoy Total 10 Soap', '\u0CB2\u0CC8\u0CAB\u0CCD\u200C\u0CAC\u0CBE\u0CAF\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '4 x 125 g (Pack of 4)', 'home-personal-care', 136, 126, 'lifebuoy sabunu bath soap 4 pack'],
  ['Colgate Strong Teeth Toothpaste', '\u0C95\u0CCB\u0CB2\u0CCD\u0C97\u0CC7\u0C9F\u0CCD \u0C9F\u0CC2\u0CA5\u0CCD\u200C\u0CAA\u0CC7\u0CB8\u0CCD\u0C9F\u0CCD', '100 g', 'home-personal-care', 62, 58, 'colgate toothpaste 100g'],
  ['Colgate Strong Teeth Toothpaste', '\u0C95\u0CCB\u0CB2\u0CCD\u0C97\u0CC7\u0C9F\u0CCD \u0C9F\u0CC2\u0CA5\u0CCD\u200C\u0CAA\u0CC7\u0CB8\u0CCD\u0C9F\u0CCD', '200 g', 'home-personal-care', 115, 105, 'colgate toothpaste 200g'],
  ['Colgate Strong Teeth Toothpaste', '\u0C95\u0CCB\u0CB2\u0CCD\u0C97\u0CC7\u0C9F\u0CCD \u0C9F\u0CC2\u0CA5\u0CCD\u200C\u0CAA\u0CC7\u0CB8\u0CCD\u0C9F\u0CCD', '500 g (Saver)', 'home-personal-care', 260, 235, 'colgate toothpaste 500g saver'],
  ['Lizol Disinfectant Floor Cleaner', '\u0CB2\u0CC8\u0C9C\u0CBE\u0CB2\u0CCD \u0CAB\u0CCD\u0CB2\u0CCB\u0CB0\u0CCD \u0C95\u0CCD\u0CB2\u0CC0\u0CA8\u0CB0\u0CCD', '500 ml', 'home-personal-care', 118, 108, 'lizol floor cleaner 500ml'],
  ['Lizol Disinfectant Floor Cleaner', '\u0CB2\u0CC8\u0C9C\u0CBE\u0CB2\u0CCD \u0CAB\u0CCD\u0CB2\u0CCB\u0CB0\u0CCD \u0C95\u0CCD\u0CB2\u0CC0\u0CA8\u0CB0\u0CCD', '1 L', 'home-personal-care', 225, 205, 'lizol floor cleaner 1l'],
  ['Lizol Disinfectant Floor Cleaner', '\u0CB2\u0CC8\u0C9C\u0CBE\u0CB2\u0CCD \u0CAB\u0CCD\u0CB2\u0CCB\u0CB0\u0CCD \u0C95\u0CCD\u0CB2\u0CC0\u0CA8\u0CB0\u0CCD', '2 L', 'home-personal-care', 415, 375, 'lizol floor cleaner 2l'],
];

function buildTokens(en, kn, unit, extra) {
  const parts = `${en} ${kn} ${unit} ${extra}`
    .toLowerCase()
    .split(/[\s,;|/()-]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  return Array.from(new Set(parts));
}

async function seedMultiPackVariants() {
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

  for (const [en, kn, unit, categoryId, suggestedMrp, suggestedSellingPrice, extra] of MULTI_PACK_ITEMS) {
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

  assertSeedScriptEnvironment(seedFlags);
  const { written, skippedExisting } = await commitSeedOpsSafely(db, ops, seedFlags);
  console.log(
    `[SUCCESS] Multi-pack SKU seed complete (${written} written, ${skippedExisting} preserved existing, dryRun=${seedFlags.dryRun}, force=${seedFlags.force}).`
  );
}

await seedMultiPackVariants();