#!/usr/bin/env node
/**
 * Hylodirect Product Masterlist Image Audit, Optimization & Self-Hosted WebP Pipeline.
 * Usage:
 *   node scripts/manage-product-images.mjs --audit
 *   node scripts/manage-product-images.mjs --apply
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets', 'products');
const THUMB_DIR = path.join(ASSETS_DIR, 'thumbnails');
const MEDIUM_DIR = path.join(ASSETS_DIR, 'medium');
const DETAIL_DIR = path.join(ASSETS_DIR, 'detail');
const MANIFEST_PATH = path.join(ASSETS_DIR, 'manifest.json');

const VARIANT_SIZES = [
  { key: 'thumbnail', dir: THUMB_DIR, size: 240, quality: 80 },
  { key: 'medium', dir: MEDIUM_DIR, size: 480, quality: 82 },
  { key: 'detail', dir: DETAIL_DIR, size: 800, quality: 84 },
];

const CATEGORY_SVG_MAP = {
  'dairy-bakery': '/assets/illustrations/categories/dairy-bakery.svg',
  'dals-pulses': '/assets/illustrations/categories/dals-pulses.svg',
  'fresh-vegetables': '/assets/illustrations/categories/vegetables.svg',
  'groceries-kirana': '/assets/illustrations/categories/groceries.svg',
  'home-personal-care': '/assets/illustrations/categories/household.svg',
  'oils-ghee': '/assets/illustrations/categories/oils-ghee.svg',
  'pooja-daily-needs': '/assets/illustrations/categories/pooja-daily-needs.svg',
  'rice-atta-grains': '/assets/illustrations/categories/rice-atta-grains.svg',
  'sauces-pickles-instant': '/assets/illustrations/categories/sauces-pickles-instant.svg',
  'spices-masalas': '/assets/illustrations/categories/groceries.svg',
  'tea-coffee-snacks': '/assets/illustrations/categories/snacks.svg',
};

function loadEnvLocal() {
  const envPath = path.join(ROOT, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const k = trimmed.slice(0, eqIdx).trim();
    let v = trimmed.slice(eqIdx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

function getDb() {
  loadEnvLocal();
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_ADMIN_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = (
    process.env.FIREBASE_PRIVATE_KEY ||
    process.env.FIREBASE_ADMIN_PRIVATE_KEY ||
    ''
  ).replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Missing Firebase Admin environment credentials in .env.local');
  }
  const app =
    getApps()[0] ||
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
  return getFirestore(app);
}

/**
 * Normalizes product variants (e.g. 500 g, 1 kg, 5 kg, 4 pack) into a shared canonical family slug
 * so identical packaging/product types never store duplicate image files on disk.
 */
function toCanonicalFamilySlug(id, nameEn) {
  let slug = (id || nameEn || 'product')
    .toLowerCase()
    .replace(/^test_item_/, 'test-')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-');

  slug = slug
    .replace(/-(?:\d+-x-\d+|\d+(?:-\d+)?)-(?:kg|g|ml|l|pcs|pc|pack|packs|pads|sticks|tablets|sachets)(?:-|$).*/g, '')
    .replace(/-(?:single|twin-pack|3-pack|4-pack|6-pack|10-pack|pack-of-\d+|tray|saver|refill-kit|box)$/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return slug || id.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function splitLines(text, maxLen = 17, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + ' ' + word).length <= maxLen) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current.slice(0, maxLen));
  }
  if (lines.length === 0) lines.push('HyloDirect');
  return lines;
}

/**
 * Classifies an item into an accurate visual product archetype and color scheme
 * so every product without a verified manufacturer photo receives a distinct,
 * category-accurate studio illustration rendered to crisp compressed WebP.
 */
function pickProductVisual(nameEn, categoryId) {
  const name = `${nameEn || ''} ${categoryId || ''}`.toLowerCase();

  if (/\bmilk\b|lassi|buttermilk/.test(name)) {
    return { kind: 'milk_pouch', bg1: '#EFF6FF', bg2: '#DBEAFE', primary: '#1E3A8A', accent: '#3B82F6', foil: '#93C5FD' };
  }
  if (/curd|dahi|yogurt|paneer|cheese|butter|cream/.test(name)) {
    return { kind: 'dairy_tub', bg1: '#FFFBEB', bg2: '#FEF3C7', primary: '#1E3A8A', accent: '#F59E0B', foil: '#FDE68A' };
  }
  if (/egg/.test(name)) {
    return { kind: 'eggs', bg1: '#FFF7ED', bg2: '#FFEDD5', primary: '#9A3412', accent: '#F59E0B', foil: '#FDE68A' };
  }
  if (/bread|bun|pav|rusk|bakery|toast/.test(name)) {
    return { kind: 'bakery', bg1: '#FEF3C7', bg2: '#FDE68A', primary: '#78350F', accent: '#D97706', foil: '#FBBF24' };
  }
  if (/tomato|onion|potato|ginger|garlic|vegetable|chilli\s+green|curry\s+leaves|coriander\s+leaves|lemon|carrot|beans/.test(name)) {
    const veggieColor =
      /tomato/.test(name) ? '#DC2626' :
      /onion/.test(name) ? '#9333EA' :
      /potato|ginger/.test(name) ? '#B45309' :
      /garlic|coconut|copra/.test(name) ? '#78716C' :
      '#15803D';
    return { kind: 'produce', bg1: '#ECFDF5', bg2: '#D1FAE5', primary: '#064E3B', accent: veggieColor, foil: '#6EE7B7' };
  }
  if (/banana|mango|apple|fruit/.test(name)) {
    return { kind: 'fruit', bg1: '#FEFCE8', bg2: '#FEF08A', primary: '#854D0E', accent: '#EAB308', foil: '#86EFAC' };
  }
  if (/\boil\b|sunflower|groundnut\s+oil|mustard\s+oil|sesame\s+oil|coconut\s+oil|ghee/.test(name)) {
    return { kind: 'oil_bottle', bg1: '#FFFBEB', bg2: '#FDE68A', primary: '#92400E', accent: '#F59E0B', foil: '#FEF08A' };
  }
  if (/rice|atta|flour|rava|sooji|poha|avalakki|besan|ragi|sabudana|wheat|oats/.test(name)) {
    return { kind: 'grain_sack', bg1: '#FFF7ED', bg2: '#FFEDD5', primary: '#1E3A8A', accent: '#D97706', foil: '#FCD34D' };
  }
  if (/dal|pulse|moong|urad|chana|gram|peanuts|groundnut|rajma|kabuli|beans/.test(name)) {
    return { kind: 'pulses_pouch', bg1: '#ECFDF5', bg2: '#D1FAE5', primary: '#065F46', accent: '#D97706', foil: '#A7F3D0' };
  }
  if (/tea|coffee|chai|bru|nescafe/.test(name)) {
    return { kind: 'tea_coffee', bg1: '#FEF2F2', bg2: '#FECACA', primary: '#7F1D1D', accent: '#B45309', foil: '#FCA5A5' };
  }
  if (/biscuit|cookie|good\s+day|parle|marie|bourbon|fantasy|mixture|namkeen|chips|snack|bhujia/.test(name)) {
    return { kind: 'snack_pack', bg1: '#EFF6FF', bg2: '#FEF3C7', primary: '#1E3A8A', accent: '#F59E0B', foil: '#FDE68A' };
  }
  if (/masala|spice|chilli|turmeric|haldi|cumin|jeera|jeerige|coriander|dhaniya|pepper|mustard|salt|sugar|jaggery|tamarind|cardamom|clove|cinnamon/.test(name)) {
    return { kind: 'spice_pack', bg1: '#FFF1F2', bg2: '#FFE4E6', primary: '#9F1239', accent: '#EA580C', foil: '#FDBA74' };
  }
  if (/noodle|maggi|yippee|vermicelli|pasta|sauce|ketchup|pickle|jam|honey/.test(name)) {
    return { kind: 'jar_bottle', bg1: '#FFF1F2', bg2: '#FEF3C7', primary: '#BE123C', accent: '#F59E0B', foil: '#FDE68A' };
  }
  if (/soap|shampoo|conditioner|toothpaste|colgate|dant|pepsodent|closeup|face|handwash|sanitizer|lotion|cream|hair\s+oil|almond\s+drops|parachute/.test(name)) {
    return { kind: 'personal_care', bg1: '#F0FDFA', bg2: '#CCFBF1', primary: '#0F766E', accent: '#0EA5E9', foil: '#99F6E4' };
  }
  if (/detergent|surf|rin|wheel|ariel|tide|vim|dishwash|harpic|lizol|phenol|cleaner|mosquito|all\s+out|good\s+knight/.test(name)) {
    return { kind: 'home_care', bg1: '#EFF6FF', bg2: '#E0F2FE', primary: '#1D4ED8', accent: '#10B981', foil: '#BAE6FD' };
  }
  if (/agarbatti|incense|camphor|kapoor|matchbox|battery|eveready|sanitary|whisper|stayfree|diaper|pooja|wick|diya/.test(name)) {
    return { kind: 'pooja_utility', bg1: '#FEFCE8', bg2: '#FEF3C7', primary: '#1E3A8A', accent: '#D97706', foil: '#FDE68A' };
  }

  return { kind: 'grain_sack', bg1: '#F8FAFC', bg2: '#E2E8F0', primary: '#1E3A8A', accent: '#F59E0B', foil: '#CBD5E1' };
}

function renderArtworkByKind(visual) {
  const { kind, primary, accent, foil } = visual;
  switch (kind) {
    case 'oil_bottle':
      return `
        <g transform="translate(150,70)">
          <rect x="65" y="0" width="50" height="24" rx="8" fill="${primary}"/>
          <path d="M55 24h70l16 42v170c0 16-12 28-28 28H67c-16 0-28-12-28-28V66l16-42z" fill="${accent}" stroke="${primary}" stroke-width="6"/>
          <rect x="52" y="102" width="76" height="92" rx="14" fill="#FFFFFF" opacity="0.94"/>
          <circle cx="90" cy="148" r="24" fill="${foil}"/>
          <path d="M90 128c8 10 13 18 13 24a13 13 0 1 1-26 0c0-6 5-14 13-24z" fill="${accent}"/>
          <path d="M56 76v145" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" opacity="0.45"/>
        </g>`;
    case 'milk_pouch':
    case 'dairy_tub':
      return kind === 'milk_pouch'
        ? `<g transform="translate(150,72)">
            <rect x="34" y="14" width="112" height="236" rx="22" fill="#FFFFFF" stroke="${primary}" stroke-width="6"/>
            <rect x="34" y="14" width="112" height="36" rx="14" fill="${primary}"/>
            <path d="M34 145c26-18 86 18 112 0v85c0 11-9 20-20 20H54c-11 0-20-9-20-20v-85z" fill="${accent}" opacity="0.22"/>
            <path d="M90 78c14 18 22 30 22 40a22 22 0 1 1-44 0c0-10 8-22 22-40z" fill="${accent}"/>
            <circle cx="83" cy="112" r="5" fill="#FFFFFF" opacity="0.8"/>
          </g>`
        : `<g transform="translate(135,105)">
            <rect x="18" y="34" width="174" height="148" rx="26" fill="#FFFFFF" stroke="${primary}" stroke-width="6"/>
            <rect x="8" y="16" width="194" height="32" rx="14" fill="${accent}" stroke="${primary}" stroke-width="6"/>
            <rect x="44" y="78" width="122" height="72" rx="16" fill="${foil}"/>
            <circle cx="105" cy="114" r="22" fill="${primary}"/>
            <circle cx="105" cy="114" r="10" fill="${accent}"/>
          </g>`;
    case 'eggs':
      return `
        <g transform="translate(120,105)">
          <rect x="12" y="102" width="216" height="86" rx="22" fill="#D97706" stroke="${primary}" stroke-width="6"/>
          <ellipse cx="64" cy="88" rx="34" ry="48" fill="#FFFBEB" stroke="${primary}" stroke-width="5"/>
          <ellipse cx="120" cy="80" rx="34" ry="50" fill="#FEF3C7" stroke="${primary}" stroke-width="5"/>
          <ellipse cx="176" cy="88" rx="34" ry="48" fill="#FFFBEB" stroke="${primary}" stroke-width="5"/>
          <rect x="12" y="128" width="216" height="34" rx="10" fill="${accent}" opacity="0.35"/>
        </g>`;
    case 'bakery':
      return `
        <g transform="translate(125,95)">
          <path d="M26 95c0-42 36-74 90-74s90 32 90 74v96c0 14-12 24-26 24H52c-14 0-26-10-26-24V95z" fill="#FDE68A" stroke="${primary}" stroke-width="6"/>
          <path d="M40 92c0-30 28-54 76-54s76 24 76 54" stroke="${accent}" stroke-width="10" stroke-linecap="round" fill="none"/>
          <rect x="52" y="116" width="128" height="68" rx="16" fill="#FFFFFF" opacity="0.9"/>
          <circle cx="88" cy="150" r="14" fill="${accent}" opacity="0.65"/>
          <circle cx="144" cy="150" r="14" fill="${accent}" opacity="0.65"/>
        </g>`;
    case 'produce':
    case 'fruit':
      return `
        <g transform="translate(120,82)">
          <circle cx="105" cy="135" r="78" fill="${accent}" stroke="${primary}" stroke-width="6"/>
          <circle cx="156" cy="156" r="54" fill="${accent}" stroke="${primary}" stroke-width="5" opacity="0.92"/>
          <path d="M105 58c-6-22 10-38 30-40-4 18-12 32-30 40z" fill="#16A34A" stroke="${primary}" stroke-width="4"/>
          <path d="M105 58c18-16 38-12 48 4-18 8-34 6-48-4z" fill="#22C55E" stroke="${primary}" stroke-width="4"/>
          <path d="M62 114a34 34 0 0 1 32-24" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" opacity="0.45"/>
        </g>`;
    case 'grain_sack':
    case 'pulses_pouch':
      return `
        <g transform="translate(135,70)">
          <path d="M52 24h106l12 24v190c0 16-12 28-28 28H68c-16 0-28-12-28-28V48l12-24z" fill="#FFFFFF" stroke="${primary}" stroke-width="6"/>
          <rect x="40" y="24" width="130" height="28" rx="10" fill="${primary}"/>
          <circle cx="105" cy="140" r="54" fill="${foil}"/>
          <path d="M105 100c14 14 20 26 20 38a20 20 0 1 1-40 0c0-12 6-24 20-38z" fill="${accent}"/>
          <circle cx="84" cy="164" r="7" fill="${primary}" opacity="0.7"/>
          <circle cx="126" cy="164" r="7" fill="${primary}" opacity="0.7"/>
        </g>`;
    case 'tea_coffee':
      return `
        <g transform="translate(135,75)">
          <rect x="26" y="20" width="158" height="232" rx="22" fill="${primary}"/>
          <rect x="44" y="54" width="122" height="148" rx="16" fill="#FFFFFF"/>
          <path d="M74 128h62v18a31 31 0 0 1-62 0v-18z" fill="${accent}"/>
          <path d="M136 132h12a10 10 0 0 1 0 20h-12" stroke="${accent}" stroke-width="6" fill="none"/>
          <path d="M90 96c0-10 8-14 8-22M112 96c0-10 8-14 8-22" stroke="${primary}" stroke-width="5" stroke-linecap="round"/>
        </g>`;
    case 'snack_pack':
    case 'spice_pack':
      return `
        <g transform="translate(135,72)">
          <rect x="26" y="18" width="158" height="236" rx="24" fill="${accent}" stroke="${primary}" stroke-width="6"/>
          <rect x="26" y="18" width="158" height="26" rx="12" fill="${primary}"/>
          <rect x="26" y="228" width="158" height="26" rx="12" fill="${primary}"/>
          <circle cx="105" cy="136" r="52" fill="#FFFFFF"/>
          <circle cx="105" cy="136" r="32" fill="${foil}"/>
          <circle cx="96" cy="128" r="6" fill="${primary}"/>
          <circle cx="116" cy="142" r="5" fill="${primary}"/>
          <circle cx="102" cy="150" r="4" fill="${primary}"/>
        </g>`;
    case 'jar_bottle':
      return `
        <g transform="translate(145,74)">
          <rect x="48" y="6" width="94" height="32" rx="10" fill="${primary}"/>
          <rect x="24" y="38" width="142" height="218" rx="34" fill="#FFFFFF" stroke="${primary}" stroke-width="6"/>
          <rect x="36" y="88" width="118" height="114" rx="18" fill="${accent}"/>
          <circle cx="95" cy="145" r="34" fill="#FFFFFF"/>
          <path d="M80 145h30M95 130v30" stroke="${primary}" stroke-width="6" stroke-linecap="round"/>
        </g>`;
    case 'personal_care':
    case 'home_care':
      return `
        <g transform="translate(140,70)">
          <rect x="66" y="0" width="68" height="26" rx="8" fill="${primary}"/>
          <rect x="32" y="26" width="136" height="234" rx="32" fill="#FFFFFF" stroke="${primary}" stroke-width="6"/>
          <rect x="46" y="76" width="108" height="132" rx="20" fill="${foil}"/>
          <circle cx="100" cy="136" r="34" fill="${accent}"/>
          <path d="M100 112l7 16 17 2-13 11 4 17-15-9-15 9 4-17-13-11 17-2z" fill="#FFFFFF"/>
        </g>`;
    default:
      return `
        <g transform="translate(135,76)">
          <rect x="26" y="18" width="158" height="230" rx="26" fill="#FFFFFF" stroke="${primary}" stroke-width="6"/>
          <circle cx="105" cy="126" r="56" fill="${foil}"/>
          <path d="M105 84c14 20 22 34 22 46a22 22 0 1 1-44 0c0-12 8-26 22-46z" fill="${accent}"/>
          <rect x="52" y="200" width="106" height="18" rx="9" fill="${primary}"/>
        </g>`;
  }
}

function buildProductStudioSvg(nameEn, categoryNameEn, categoryId) {
  const visual = pickProductVisual(nameEn, categoryId);
  const lines = splitLines(nameEn, 18, 2);
  const catLabel = escapeXml((categoryNameEn || categoryId || 'Grocery').slice(0, 26));
  const artwork = renderArtworkByKind(visual);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${visual.bg1}"/>
      <stop offset="100%" stop-color="${visual.bg2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="46%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="800" height="800" rx="72" fill="url(#bg)"/>
  <circle cx="400" cy="330" r="290" fill="url(#glow)"/>
  <ellipse cx="400" cy="520" rx="190" ry="26" fill="${visual.primary}" opacity="0.12"/>
  <g transform="translate(160,115) scale(1.14)">
    ${artwork}
  </g>
  <rect x="70" y="576" width="660" height="168" rx="34" fill="#FFFFFF" fill-opacity="0.94" stroke="${visual.primary}" stroke-opacity="0.14" stroke-width="3"/>
  <rect x="275" y="556" width="250" height="36" rx="18" fill="${visual.primary}"/>
  <text x="400" y="580" text-anchor="middle" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="18" font-weight="800" fill="#F59E0B">${catLabel}</text>
  <text x="400" y="${lines.length > 1 ? '642' : '664'}" text-anchor="middle" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="36" font-weight="800" fill="#0F172A">${escapeXml(lines[0])}</text>
  ${lines[1] ? `<text x="400" y="690" text-anchor="middle" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="34" font-weight="700" fill="#334155">${escapeXml(lines[1])}</text>` : ''}
</svg>`;
}

async function writeWebpVariantsFromBuffer(inputBuffer, slug) {
  const results = {};
  for (const v of VARIANT_SIZES) {
    const outPath = path.join(v.dir, `${slug}.webp`);
    await sharp(inputBuffer)
      .resize(v.size, v.size, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .webp({ quality: v.quality, effort: 4 })
      .toFile(outPath);
    const stat = fs.statSync(outPath);
    results[v.key] = {
      url: `/assets/products/${path.basename(v.dir)}/${slug}.webp`,
      bytes: stat.size,
    };
  }
  return results;
}

async function tryFetchVerifiedExternalImage(url) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'HyloDirect-ImagePipeline/1.0' },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(buf).metadata();
    if (!meta.width || !meta.height || meta.width < 120 || meta.height < 120) {
      return null;
    }
    return buf;
  } catch {
    return null;
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const db = getDb();

  console.info(`=== Hylodirect Product Image Pipeline (${apply ? 'APPLY' : 'AUDIT ONLY'}) ===`);
  const [catSnap, masterSnap, storeItemsSnap] = await Promise.all([
    db.collection('categories').get(),
    db.collection('master_items').get(),
    db.collection('store_items').get(),
  ]);

  const categories = catSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const catNameMap = new Map(categories.map((c) => [c.id, c.name?.en || c.id]));
  const masterItems = masterSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const storeItems = storeItemsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const missingMaster = masterItems.filter((i) => !String(i.imageUrl || '').trim()).length;
  const externalMaster = masterItems.filter((i) => /^https?:\/\//i.test(String(i.imageUrl || ''))).length;
  const missingStoreItems = storeItems.filter((i) => !String(i.imageUrl || '').trim()).length;
  const missingCategories = categories.filter((c) => !String(c.imageUrl || '').trim()).length;

  console.info('Audit Snapshot:', {
    categoriesTotal: categories.length,
    categoriesMissingOrExternal: missingCategories + categories.filter((c) => /^https?:\/\//i.test(String(c.imageUrl || ''))).length,
    masterItemsTotal: masterItems.length,
    masterItemsMissingImage: missingMaster,
    masterItemsExternalUrl: externalMaster,
    storeItemsTotal: storeItems.length,
    storeItemsMissingImage: missingStoreItems,
  });

  if (!apply) {
    console.info('Run with --apply to optimize images, build WebP variants, and update Firestore.');
    return;
  }

  for (const v of VARIANT_SIZES) {
    fs.mkdirSync(v.dir, { recursive: true });
  }

  // Combine master items + test store items into canonical product families to prevent duplicate assets
  const allProducts = [
    ...masterItems.map((m) => ({
      docCollection: 'master_items',
      id: m.id,
      nameEn: m.name?.en || m.id,
      categoryId: m.categoryId || 'groceries-kirana',
      existingUrl: String(m.imageUrl || '').trim(),
    })),
    ...storeItems
      .filter((s) => !masterItems.some((m) => m.id === s.masterItemId || m.id === s.id))
      .map((s) => ({
        docCollection: 'store_items',
        id: s.masterItemId || s.id,
        nameEn: s.name?.en || s.id,
        categoryId: s.categoryId || 'groceries-kirana',
        existingUrl: String(s.imageUrl || '').trim(),
      })),
  ];

  const familyGroups = new Map();
  for (const p of allProducts) {
    const slug = toCanonicalFamilySlug(p.id, p.nameEn);
    const list = familyGroups.get(slug) || [];
    list.push(p);
    familyGroups.set(slug, list);
  }

  console.info(`Grouped ${allProducts.length} SKUs into ${familyGroups.size} canonical product image families.`);

  const manifest = {
    generatedAt: new Date().toISOString(),
    stats: {
      canonicalFamilies: familyGroups.size,
      totalMappedSkus: allProducts.length,
      sourcedExternalVerified: 0,
      generatedStudioWebp: 0,
      brokenExternalReplaced: 0,
      totalBytes: 0,
    },
    items: {},
  };

  const familyEntries = [...familyGroups.entries()];
  const concurrency = 6;
  let cursor = 0;

  async function processNextFamily() {
    while (cursor < familyEntries.length) {
      const idx = cursor++;
      const [slug, group] = familyEntries[idx];
      const representative = group[0];

      // Reuse already-built local WebP variants if present so incremental runs stay fast
      const allVariantsExist = VARIANT_SIZES.every((v) =>
        fs.existsSync(path.join(v.dir, `${slug}.webp`))
      );

      let sourceKind = 'cached_local';
      let variantInfo = {};

      if (allVariantsExist) {
        for (const v of VARIANT_SIZES) {
          const outPath = path.join(v.dir, `${slug}.webp`);
          variantInfo[v.key] = {
            url: `/assets/products/${path.basename(v.dir)}/${slug}.webp`,
            bytes: fs.statSync(outPath).size,
          };
        }
      } else {
        const externalCandidate = group.find((g) => /^https?:\/\//i.test(g.existingUrl))?.existingUrl;
        let buffer = externalCandidate ? await tryFetchVerifiedExternalImage(externalCandidate) : null;

        if (buffer) {
          sourceKind = 'openfoodfacts_webp';
          manifest.stats.sourcedExternalVerified++;
        } else {
          if (externalCandidate) manifest.stats.brokenExternalReplaced++;
          const svg = buildProductStudioSvg(
            representative.nameEn,
            catNameMap.get(representative.categoryId) || representative.categoryId,
            representative.categoryId
          );
          buffer = await sharp(Buffer.from(svg), { density: 144 }).png().toBuffer();
          sourceKind = 'studio_webp';
          manifest.stats.generatedStudioWebp++;
        }

        variantInfo = await writeWebpVariantsFromBuffer(buffer, slug);
      }

      const bytesForFamily = Object.values(variantInfo).reduce((s, x) => s + x.bytes, 0);
      manifest.stats.totalBytes += bytesForFamily;

      for (const sku of group) {
        manifest.items[sku.id] = {
          slug,
          source: sourceKind,
          thumbnail: variantInfo.thumbnail.url,
          medium: variantInfo.medium.url,
          detail: variantInfo.detail.url,
        };
      }

      if ((idx + 1) % 30 === 0 || idx + 1 === familyEntries.length) {
        console.info(`Processed ${idx + 1}/${familyEntries.length} product families...`);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => processNextFamily()));

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));

  // Batch update Firestore categories, master_items, store_items
  let batch = db.batch();
  let ops = 0;
  async function flushBatch(force = false) {
    if (ops >= 400 || (force && ops > 0)) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  }

  let updatedCategories = 0;
  for (const cat of categories) {
    const targetUrl = CATEGORY_SVG_MAP[cat.id];
    if (targetUrl && cat.imageUrl !== targetUrl) {
      batch.set(db.collection('categories').doc(cat.id), { imageUrl: targetUrl }, { merge: true });
      ops++;
      updatedCategories++;
      await flushBatch();
    }
  }

  let updatedMasterItems = 0;
  for (const m of masterItems) {
    const mapped = manifest.items[m.id];
    if (mapped && m.imageUrl !== mapped.medium) {
      batch.set(
        db.collection('master_items').doc(m.id),
        { imageUrl: mapped.medium, thumbnailUrl: mapped.thumbnail, detailImageUrl: mapped.detail },
        { merge: true }
      );
      ops++;
      updatedMasterItems++;
      await flushBatch();
    }
  }

  let updatedStoreItems = 0;
  for (const s of storeItems) {
    const mapped = manifest.items[s.masterItemId] || manifest.items[s.id];
    if (mapped && s.imageUrl !== mapped.medium) {
      batch.set(
        db.collection('store_items').doc(s.id),
        { imageUrl: mapped.medium, thumbnailUrl: mapped.thumbnail, detailImageUrl: mapped.detail },
        { merge: true }
      );
      ops++;
      updatedStoreItems++;
      await flushBatch();
    }
  }

  await flushBatch(true);

  console.info('=== Image Pipeline Completed ===');
  console.info(
    JSON.stringify(
      {
        ...manifest.stats,
        totalMegabytes: Number((manifest.stats.totalBytes / (1024 * 1024)).toFixed(2)),
        updatedCategories,
        updatedMasterItems,
        updatedStoreItems,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Image pipeline failed:', err);
  process.exit(1);
});
