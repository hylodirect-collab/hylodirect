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
  { id: 'dairy-bakery', en: 'Dairy, Curd & Bread', kn: '\u0CB9\u0CBE\u0CB2\u0CC1, \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CCD\u0CB0\u0CC6\u0CA1\u0CCD', sortOrder: 5 },
  { id: 'tea-coffee-snacks', en: 'Tea, Coffee, Snacks & Biscuits', kn: '\u0C9A\u0CB9\u0CBE, \u0C95\u0CBE\u0CAB\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD\u200C\u0C97\u0CB3\u0CC1', sortOrder: 6 },
  { id: 'fresh-vegetables', en: 'Daily Vegetables & Staples', kn: '\u0CA4\u0CB0\u0C95\u0CBE\u0CB0\u0CBF\u0C97\u0CB3\u0CC1', sortOrder: 7 },
  { id: 'home-personal-care', en: 'Soaps, Detergent & Home Care', kn: '\u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAE\u0CA8\u0CC6 \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B\u0CA4\u0CC6', sortOrder: 8 },
];

// [nameEn, nameKn, unit, categoryId, suggestedMrp, suggestedSellingPrice, phoneticTokens]
const CURATED_KA_ITEMS = [
  ['Sona Masoori Raw Rice', '\u0CB8\u0CCB\u0CA8\u0CBE \u0CAE\u0CB8\u0CC2\u0CB0\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '5 kg', 'rice-atta-grains', 340, 315, 'sona masoori akki rice'],
  ['Sona Masoori Raw Rice', '\u0CB8\u0CCB\u0CA8\u0CBE \u0CAE\u0CB8\u0CC2\u0CB0\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '10 kg', 'rice-atta-grains', 670, 620, 'sona masoori akki rice 10kg'],
  ['Sona Masoori Raw Rice', '\u0CB8\u0CCB\u0CA8\u0CBE \u0CAE\u0CB8\u0CC2\u0CB0\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '25 kg', 'rice-atta-grains', 1625, 1490, 'sona masoori akki rice bag 25kg'],
  ['Sona Masoori Steam Rice', '\u0CB8\u0CCD\u0C9F\u0CC0\u0CAE\u0CCD \u0C85\u0C95\u0CCD\u0C95\u0CBF', '10 kg', 'rice-atta-grains', 690, 640, 'steam akki rice'],
  ['Idli Rice (Dosa Akki)', '\u0C87\u0CA1\u0CCD\u0CB2\u0CBF \u0C85\u0C95\u0CCD\u0C95\u0CBF', '5 kg', 'rice-atta-grains', 280, 255, 'idli dosa akki rice'],
  ['Aashirvaad Shudh Chakki Atta', '\u0C86\u0CB6\u0CC0\u0CB0\u0CCD\u0CB5\u0CBE\u0CA6\u0CCD \u0C97\u0CCB\u0CA7\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '5 kg', 'rice-atta-grains', 265, 245, 'aashirvaad godhi hittu wheat flour chapati'],
  ['Aashirvaad Shudh Chakki Atta', '\u0C86\u0CB6\u0CC0\u0CB0\u0CCD\u0CB5\u0CBE\u0CA6\u0CCD \u0C97\u0CCB\u0CA7\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 58, 54, 'aashirvaad godhi hittu wheat flour'],
  ['Jowar Flour (Jolada Hittu)', '\u0C9C\u0CCB\u0CB3\u0CA6 \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 65, 58, 'jolada hittu jowar rotti flour'],
  ['Ragi Flour (Ragi Hittu)', '\u0CB0\u0CBE\u0C97\u0CBF \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 56, 50, 'ragi hittu mudde flour'],
  ['Besan (Gram Flour)', '\u0C95\u0CA1\u0CB2\u0CC6 \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '500 g', 'rice-atta-grains', 62, 55, 'besan kadale hittu bajji'],
  ['Medium Poha (Avalakki)', '\u0C85\u0CB5\u0CB2\u0C95\u0CCD\u0C95\u0CBF', '1 kg', 'rice-atta-grains', 64, 56, 'avalakki poha beaten rice'],
  ['Paper Poha (Thin Avalakki)', '\u0CA4\u0CC6\u0CB3\u0CC1 \u0C85\u0CB5\u0CB2\u0C95\u0CCD\u0C95\u0CBF', '500 g', 'rice-atta-grains', 38, 34, 'thelu avalakki chivda'],
  ['Bombay Rava (Sooji)', '\u0CAC\u0CBE\u0C82\u0CAC\u0CC6 \u0CB0\u0CB5\u0CC6', '1 kg', 'rice-atta-grains', 58, 52, 'rava rave sooji uppittu'],
  ['Chiroti Rava', '\u0C9A\u0CBF\u0CB0\u0CCB\u0C9F\u0CBF \u0CB0\u0CB5\u0CC6', '500 g', 'rice-atta-grains', 34, 30, 'chiroti rave fine sooji'],
  ['Maida (Refined Wheat Flour)', '\u0CAE\u0CC8\u0CA6\u0CBE \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1', '1 kg', 'rice-atta-grains', 52, 46, 'maida hittu'],
  ['Sabudana (Sago)', '\u0CB8\u0CBE\u0CAC\u0C95\u0CCD\u0C95\u0CBF', '500 g', 'rice-atta-grains', 48, 42, 'sabakki sabudana sago'],

  ['Toor Dal (Unpolished)', '\u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 175, 158, 'togari bele toor dal sambar'],
  ['Tata Sampann Toor Dal', '\u0C9F\u0CBE\u0C9F\u0CBE \u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 195, 178, 'tata togari bele toor dal'],
  ['Moong Dal (Yellow)', '\u0CB9\u0CC6\u0CB8\u0CB0\u0CC1 \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 145, 132, 'hesaru bele moong dal'],
  ['Whole Green Moong', '\u0CB9\u0CC6\u0CB8\u0CB0\u0CC1 \u0C95\u0CBE\u0CB3\u0CC1', '1 kg', 'dals-pulses', 135, 122, 'hesaru kalu green gram'],
  ['Chana Dal', '\u0C95\u0CA1\u0CB2\u0CC6 \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 110, 98, 'kadale bele chana dal'],
  ['Kala Chana (Bengal Gram)', '\u0C95\u0CA1\u0CB2\u0CC6 \u0C95\u0CBE\u0CB3\u0CC1', '1 kg', 'dals-pulses', 105, 94, 'kadale kalu black chana'],
  ['Urad Dal (Split / Whole)', '\u0C89\u0CA6\u0CCD\u0CA6\u0CBF\u0CA8 \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 165, 148, 'uddina bele urad dal idli'],
  ['Masoor Dal (Red Lentil)', '\u0CAE\u0CB8\u0CC2\u0CB0\u0CCD \u0CAC\u0CC7\u0CB3\u0CC6', '1 kg', 'dals-pulses', 120, 108, 'masoor bele red dal'],
  ['Roasted Gram (Hurigadale)', '\u0CB9\u0CC1\u0CB0\u0CBF\u0C97\u0CA1\u0CB2\u0CC6', '500 g', 'dals-pulses', 68, 60, 'hurigadale chutney dal putani'],
  ['Raw Groundnuts (Peanuts)', '\u0CB6\u0CC7\u0C82\u0C97\u0CBE \u0C95\u0CBE\u0CB3\u0CC1', '1 kg', 'dals-pulses', 145, 130, 'shenga kalu groundnut peanut'],
  ['Kabuli Chana (White Chickpeas)', '\u0C95\u0CBE\u0CAC\u0CC2\u0CB2\u0CBF \u0C95\u0CA1\u0CB2\u0CC6', '500 g', 'dals-pulses', 85, 76, 'kabuli kadale chole'],

  ['Sunpure Refined Sunflower Oil', '\u0CB8\u0CA8\u0CCD\u200C\u0CAA\u0CCD\u0CAF\u0CC2\u0CB0\u0CCD \u0CB8\u0CC2\u0CB0\u0CCD\u0CAF\u0C95\u0CBE\u0C82\u0CA4\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 155, 142, 'sunpure enne sunflower oil'],
  ['Fortune Sunlite Sunflower Oil', '\u0CAB\u0CBE\u0CB0\u0CCD\u0C9A\u0CCD\u0CAF\u0CC2\u0CA8\u0CCD \u0C85\u0CA1\u0CC1\u0C97\u0CC6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 158, 144, 'fortune enne sunflower oil'],
  ['Gold Winner Sunflower Oil', '\u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0CB5\u0CBF\u0CA8\u0CCD\u0CA8\u0CB0\u0CCD \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 156, 142, 'gold winner enne oil'],
  ['Cold Pressed Groundnut Oil', '\u0CB6\u0CC7\u0C82\u0C97\u0CBE \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '1 L', 'oils-ghee', 220, 198, 'shenga enne groundnut oil'],
  ['Nandini Pure Cow Ghee', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CB8\u0CC1\u0CB5\u0CBF\u0CA8 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', '500 ml', 'oils-ghee', 430, 425, 'nandini tuppa ghee'],
  ['Nandini Pure Cow Ghee', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CB8\u0CC1\u0CB5\u0CBF\u0CA8 \u0CA4\u0CC1\u0CAA\u0CCD\u0CAA', '200 ml', 'oils-ghee', 175, 172, 'nandini tuppa ghee pouch'],
  ['Parachute Coconut Oil', '\u0CAA\u0CCD\u0CAF\u0CBE\u0CB0\u0CBE\u0C9A\u0CC2\u0C9F\u0CCD \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6', '250 ml', 'oils-ghee', 115, 108, 'kobbari enne coconut oil'],

  ['White Crystal Sugar', '\u0CB8\u0C95\u0CCD\u0C95\u0CB0\u0CC6', '1 kg', 'spices-masalas', 50, 46, 'sakkare sugar'],
  ['Organic Jaggery Cube (Bella)', '\u0CAC\u0CC6\u0CB2\u0CCD\u0CB2', '1 kg', 'spices-masalas', 68, 60, 'bella jaggery unde bella'],
  ['Tata Iodized Salt', '\u0C9F\u0CBE\u0C9F\u0CBE \u0C89\u0CAA\u0CCD\u0CAA\u0CC1', '1 kg', 'spices-masalas', 28, 26, 'tata uppu salt'],
  ['Crystal Rock Salt (Kallu Uppu)', '\u0C95\u0CB2\u0CCD\u0CB2\u0CC1 \u0C89\u0CAA\u0CCD\u0CAA\u0CC1', '1 kg', 'spices-masalas', 24, 20, 'kallu uppu crystal salt'],
  ['Byadagi Whole Red Chilli', '\u0CAC\u0CCD\u0CAF\u0CBE\u0CA1\u0C97\u0CBF \u0CAE\u0CC6\u0CA3\u0CB8\u0CBF\u0CA8\u0C95\u0CBE\u0CAF\u0CBF', '250 g', 'spices-masalas', 140, 125, 'byadagi menasinakayi red chilli'],
  ['MTR Red Chilli Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0C96\u0CBE\u0CB0\u0CA6 \u0CAA\u0CC1\u0CA1\u0CBF', '200 g', 'spices-masalas', 92, 85, 'mtr kharada pudi chilli powder'],
  ['MTR Turmeric Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0C85\u0CB0\u0CBF\u0CB6\u0CBF\u0CA8 \u0CAA\u0CC1\u0CA1\u0CBF', '200 g', 'spices-masalas', 68, 62, 'mtr arishina pudi haldi turmeric'],
  ['MTR Sambar Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0CB8\u0CBE\u0C82\u0CAC\u0CBE\u0CB0\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '200 g', 'spices-masalas', 105, 96, 'mtr sambar pudi'],
  ['MTR Rasam Powder', '\u0C8E\u0C82\u0C9F\u0CBF\u0C86\u0CB0\u0CCD \u0CB0\u0CB8\u0C82 \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'spices-masalas', 58, 53, 'mtr rasam saaru pudi'],
  ['Mustard Seeds (Sasive)', '\u0CB8\u0CBE\u0CB8\u0CBF\u0CB5\u0CC6', '200 g', 'spices-masalas', 32, 28, 'sasive mustard seeds'],
  ['Cumin Seeds (Jeerige)', '\u0C9C\u0CC0\u0CB0\u0CBF\u0C97\u0CC6', '200 g', 'spices-masalas', 95, 85, 'jeerige jeera cumin'],
  ['Seedless Tamarind (Hunasehannu)', '\u0CB9\u0CC1\u0CA3\u0CB8\u0CC6\u0CB9\u0CA3\u0CCD\u0CA3\u0CC1', '500 g', 'spices-masalas', 90, 80, 'hunasehannu tamarind'],
  ['Coriander Seeds (Dhaniya)', '\u0C95\u0CCA\u0CA4\u0CCD\u0CA4\u0C82\u0CAC\u0CB0\u0CBF \u0CAC\u0CC0\u0C9C', '250 g', 'spices-masalas', 48, 42, 'dhaniya kottambari beeja'],
  ['LG Asafoetida (Hing) Powder', '\u0C87\u0C82\u0C97\u0CC1', '50 g', 'spices-masalas', 88, 82, 'ingu hing asafoetida'],

  ['Nandini Toned Milk (Blue)', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB9\u0CBE\u0CB2\u0CC1', '500 ml', 'dairy-bakery', 27, 27, 'nandini haalu milk'],
  ['Nandini Shubham Milk (Orange)', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CB6\u0CC1\u0CAD\u0C82 \u0CB9\u0CBE\u0CB2\u0CC1', '500 ml', 'dairy-bakery', 32, 32, 'nandini shubham haalu milk'],
  ['Nandini Fresh Curd', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1', '500 g', 'dairy-bakery', 33, 33, 'nandini mosaru curd dahi'],
  ['Nandini Fresh Curd Pouch', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAE\u0CCA\u0CB8\u0CB0\u0CC1', '200 g', 'dairy-bakery', 15, 15, 'nandini mosaru 200g curd'],
  ['Nandini Paneer', '\u0CA8\u0C82\u0CA6\u0CBF\u0CA8\u0CBF \u0CAA\u0CA8\u0CC0\u0CB0\u0CCD', '200 g', 'dairy-bakery', 115, 110, 'nandini paneer'],
  ['Amul Pasteurised Butter', '\u0C85\u0CAE\u0CC2\u0CB2\u0CCD \u0CAC\u0CC6\u0CA3\u0CCD\u0CA3\u0CC6', '100 g', 'dairy-bakery', 60, 58, 'amul benne butter'],
  ['Fresh White Sandwich Bread', '\u0CAC\u0CCD\u0CB0\u0CC6\u0CA1\u0CCD', '400 g', 'dairy-bakery', 45, 42, 'bread loaf'],
  ['Farm Fresh Eggs (6 Pack)', '\u0CAE\u0CCA\u0C9F\u0CCD\u0C9F\u0CC6 (6)', '6 pcs', 'dairy-bakery', 48, 45, 'motte eggs'],

  ['Brooke Bond Red Label Tea', '\u0CB0\u0CC6\u0CA1\u0CCD \u0CB2\u0CC7\u0CAC\u0CB2\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '250 g', 'tea-coffee-snacks', 140, 130, 'red label chaha pudi tea'],
  ['Tata Tea Chakra Gold', '\u0C9A\u0C95\u0CCD\u0CB0 \u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0C9A\u0CB9\u0CBE \u0CAA\u0CC1\u0CA1\u0CBF', '250 g', 'tea-coffee-snacks', 145, 135, 'chakra gold tea chaha'],
  ['Bru Instant Coffee', '\u0CAC\u0CCD\u0CB0\u0CC2 \u0C95\u0CBE\u0CAB\u0CBF \u0CAA\u0CC1\u0CA1\u0CBF', '100 g', 'tea-coffee-snacks', 225, 210, 'bru coffee pudi'],
  ['Cothas Filter Coffee Powder', '\u0C95\u0CCB\u0CA5\u0CBE\u0CB8\u0CCD \u0CAB\u0CBF\u0CB2\u0CCD\u0C9F\u0CB0\u0CCD \u0C95\u0CBE\u0CAB\u0CBF', '200 g', 'tea-coffee-snacks', 135, 128, 'cothas filter coffee pudi'],
  ['Parle-G Original Gluco Biscuits', '\u0CAA\u0CBE\u0CB0\u0CCD\u0CB2\u0CC6-\u0C9C\u0CBF \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '250 g', 'tea-coffee-snacks', 30, 28, 'parle g biscuit'],
  ['Britannia Good Day Cashew', '\u0C97\u0CC1\u0CA1\u0CCD \u0CA1\u0CC7 \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '200 g', 'tea-coffee-snacks', 45, 42, 'good day biscuit'],
  ['Britannia Marie Gold', '\u0CAE\u0CC7\u0CB0\u0CBF \u0C97\u0CCB\u0CB2\u0CCD\u0CA1\u0CCD \u0CAC\u0CBF\u0CB8\u0CCD\u0C95\u0CA4\u0CCD', '250 g', 'tea-coffee-snacks', 40, 38, 'marie gold biscuit'],
  ['Maggi 2-Minute Masala Noodles', '\u0CAE\u0CCD\u0CAF\u0CBE\u0C97\u0CBF \u0CA8\u0CC2\u0CA1\u0CB2\u0CCD\u0CB8\u0CCD', '280 g', 'tea-coffee-snacks', 60, 56, 'maggi noodles'],

  ['Fresh Red Onion', '\u0C88\u0CB0\u0CC1\u0CB3\u0CCD\u0CB3\u0CBF', '1 kg', 'fresh-vegetables', 40, 35, 'eerulli onion'],
  ['Fresh Potato', '\u0C86\u0CB2\u0CC2\u0C97\u0CA1\u0CCD\u0CA1\u0CC6', '1 kg', 'fresh-vegetables', 38, 34, 'aalugadde potato'],
  ['Farm Tomato', '\u0C9F\u0CCA\u0CAE\u0CCD\u0CAF\u0CBE\u0C9F\u0CCA', '1 kg', 'fresh-vegetables', 35, 30, 'tomato'],
  ['Garlic (Bellulli)', '\u0CAC\u0CC6\u0CB3\u0CCD\u0CB3\u0CC1\u0CB3\u0CCD\u0CB3\u0CBF', '250 g', 'fresh-vegetables', 55, 48, 'bellulli garlic'],
  ['Fresh Ginger (Shunti)', '\u0CB6\u0CC1\u0C82\u0CA0\u0CBF', '250 g', 'fresh-vegetables', 40, 35, 'shunti ginger'],
  ['Dry Coconut (Copra)', '\u0C92\u0CA3 \u0C95\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CBF', '500 g', 'fresh-vegetables', 95, 88, 'ona kobbari dry coconut'],

  ['Surf Excel Easy Wash Detergent', '\u0CB8\u0CB0\u0CCD\u0CAB\u0CCD \u0C8E\u0C95\u0CCD\u0CB8\u0CC6\u0CB2\u0CCD \u0CAA\u0CC1\u0CA1\u0CBF', '1 kg', 'home-personal-care', 142, 132, 'surf excel detergent powder'],
  ['Rin Detergent Bar (4 Pack)', '\u0CB0\u0CBF\u0CA8\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '4 pcs', 'home-personal-care', 44, 40, 'rin soap bar'],
  ['Vim Dishwash Bar', '\u0CB5\u0CBF\u0CAE\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '300 g', 'home-personal-care', 32, 30, 'vim dishwash bar'],
  ['Lifebuoy Total 10 Soap (4 Pack)', '\u0CB2\u0CC8\u0CAB\u0CCD\u200C\u0CAC\u0CBE\u0CAF\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '4 pcs', 'home-personal-care', 136, 126, 'lifebuoy sabunu bath soap'],
  ['Santoor Sandal & Turmeric Soap (4 Pack)', '\u0CB8\u0C82\u0CA4\u0CC2\u0CB0\u0CCD \u0CB8\u0CBE\u0CAC\u0CC2\u0CA8\u0CC1', '4 pcs', 'home-personal-care', 144, 132, 'santoor sabunu soap'],
  ['Colgate Strong Teeth Toothpaste', '\u0C95\u0CCB\u0CB2\u0CCD\u0C97\u0CC7\u0C9F\u0CCD \u0C9F\u0CC2\u0CA5\u0CCD\u200C\u0CAA\u0CC7\u0CB8\u0CCD\u0C9F\u0CCD', '200 g', 'home-personal-care', 115, 105, 'colgate toothpaste'],
  ['Lizol Disinfectant Floor Cleaner', '\u0CB2\u0CC8\u0C9C\u0CBE\u0CB2\u0CCD \u0CAB\u0CCD\u0CB2\u0CCB\u0CB0\u0CCD \u0C95\u0CCD\u0CB2\u0CC0\u0CA8\u0CB0\u0CCD', '500 ml', 'home-personal-care', 118, 108, 'lizol floor cleaner'],
  ['Cycle Pure Agarbatti', '\u0CB8\u0CC8\u0C95\u0CB2\u0CCD \u0C85\u0C97\u0CB0\u0CAC\u0CA4\u0CCD\u0CA4\u0CBF', '1 pack', 'home-personal-care', 55, 50, 'agarbatti pooja incense'],
];

const OFF_CATEGORY_FEEDS = [
  { offTag: 'cereals-and-potatoes', categoryId: 'rice-atta-grains', defaultMrp: 85 },
  { offTag: 'legumes-and-their-products', categoryId: 'dals-pulses', defaultMrp: 120 },
  { offTag: 'fats', categoryId: 'oils-ghee', defaultMrp: 160 },
  { offTag: 'spices', categoryId: 'spices-masalas', defaultMrp: 65 },
  { offTag: 'dairies', categoryId: 'dairy-bakery', defaultMrp: 55 },
  { offTag: 'biscuits-and-cakes', categoryId: 'tea-coffee-snacks', defaultMrp: 40 },
  { offTag: 'snacks', categoryId: 'tea-coffee-snacks', defaultMrp: 35 },
  { offTag: 'teas-and-herbal-teas', categoryId: 'tea-coffee-snacks', defaultMrp: 130 },
];

function buildTokens(en, kn, unit, extra) {
  const parts = `${en} ${kn} ${unit} ${extra}`
    .toLowerCase()
    .split(/[\s,;|/()-]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  return Array.from(new Set(parts));
}

function estimateMrpFromQuantity(qtyStr, fallbackMrp) {
  const lower = (qtyStr || '').toLowerCase();
  const numMatch = lower.match(/(\d+(\.\d+)?)/);
  if (!numMatch) return fallbackMrp;
  const val = parseFloat(numMatch[1]);
  if (lower.includes('kg') || lower.includes(' l') || lower.endsWith('l')) {
    return Math.max(25, Math.round(val * 110));
  }
  if (lower.includes('g') || lower.includes('ml')) {
    if (val >= 500) return Math.round(fallbackMrp * 1.4);
    if (val <= 100) return Math.max(10, Math.round(fallbackMrp * 0.45));
  }
  return fallbackMrp;
}

async function commitInChunks(operations) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = db.batch();
    for (const op of chunk) {
      batch.set(op.ref, op.data, { merge: true });
    }
    await batch.commit();
  }
}

async function runFullSeed() {
  const writeOps = [];
  const seenSlugs = new Set();

  for (const cat of CATEGORIES) {
    writeOps.push({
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

  for (const [en, kn, unit, categoryId, suggestedMrp, suggestedSellingPrice, extra] of CURATED_KA_ITEMS) {
    const slug = `${en}-${unit}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    seenSlugs.add(slug);

    writeOps.push({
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

  console.log(`[1/2] Prepared ${CURATED_KA_ITEMS.length} Karnataka staples with market MRPs...`);

  let webImported = 0;
  for (const feed of OFF_CATEGORY_FEEDS) {
    try {
      const url = `https://in.openfoodfacts.org/api/v2/search?countries_tags_en=india&categories_tags_en=${encodeURIComponent(feed.offTag)}&fields=code,product_name,brands,quantity,image_front_small_url&page_size=55`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'HyloDirect/1.0 (admin@hylodirect.in)' },
      });
      if (!res.ok) continue;

      const json = await res.json();
      const products = json.products || [];

      for (const p of products) {
        const rawName = (p.product_name || '').trim();
        if (rawName.length < 3) continue;

        const brand = (p.brands || '').split(',')[0].trim();
        const fullEn =
          brand && !rawName.toLowerCase().startsWith(brand.toLowerCase())
            ? `${brand} ${rawName}`
            : rawName;
        const unit = (p.quantity || '1 pack').trim();
        const slug = `in-${p.code || fullEn}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
          .slice(0, 80);

        if (seenSlugs.has(slug)) continue;
        seenSlugs.add(slug);

        const mrp = estimateMrpFromQuantity(unit, feed.defaultMrp);
        const selling = Math.max(5, Math.round(mrp * 0.94));

        writeOps.push({
          ref: db.collection('master_items').doc(slug),
          data: {
            name: { en: fullEn, kn: fullEn },
            unit,
            categoryId: feed.categoryId,
            imageUrl: p.image_front_small_url || '',
            searchTokens: buildTokens(fullEn, '', unit, `${brand} ${feed.offTag}`),
            suggestedMrp: mrp,
            suggestedSellingPrice: selling,
            source: 'openfoodfacts-in',
            isActive: true,
            updatedAt: now,
          },
        });
        webImported++;
      }
      console.log(`   -> Fetched ${feed.offTag}: total web SKUs collected = ${webImported}`);
    } catch (err) {
      console.warn(`   [WARN] Skipped ${feed.offTag}: ${err.message}`);
    }
  }

  console.log(`[2/2] Writing ${writeOps.length} total records to Firestore in safe chunks...`);
  await commitInChunks(writeOps);
  console.log(
    `[SUCCESS] Master Library updated with ${CURATED_KA_ITEMS.length} Karnataka staples + ${webImported} web SKUs (${CURATED_KA_ITEMS.length + webImported} total items)!`
  );
}

await runFullSeed();