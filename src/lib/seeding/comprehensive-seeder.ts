import type { Auth } from 'firebase-admin/auth';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { logServerEvent } from '@/lib/observability/logger.server';
import { DEFAULT_PLATFORM_SETTINGS } from '@/lib/platform/settings.server';
import { resolveServerCategoryImage, resolveServerProductImage } from '@/lib/media/product-images.server';
import type { UserRole } from '@/types/domain';
import type { AdminSubRole } from '@/types/promotional-offers';
import type { SellerProductStatus, SkuSyncStatus, StoreApprovalStatus } from '@/types/platform';

export const SEED_BATCH_TAG = 'hylodirect-comprehensive-v1';
export const TEST_ACCOUNT_PASSWORD = 'Test@1234';

export type SeedPreset = 'minimal' | 'standard' | 'large';

export interface SeedRunOptions {
  preset?: SeedPreset;
  extraMasterItems?: number;
  extraApprovedStores?: number;
  ordersPerApprovedStore?: number;
  minProductsBeforeSubmission?: number;
  updateGlobalMinProducts?: boolean;
  dryRun?: boolean;
  preserveExisting?: boolean;
  actorUid?: string;
  actorEmail?: string;
}

export interface WipeRunOptions {
  includeAuthUsers?: boolean;
  dryRun?: boolean;
}

export interface SeededCredentialDoc {
  roleLabel: string;
  email: string;
  password: string;
  phone?: string;
  roles: UserRole[];
  adminRole?: AdminSubRole;
  approvalState?: StoreApprovalStatus | 'NO_STORE';
  notes: string;
}

export interface SeedRunResult {
  ok: true;
  action: 'seed';
  dryRun: boolean;
  preset: SeedPreset;
  environment: string;
  counts: {
    admins: number;
    customers: number;
    storeOwners: number;
    stores: number;
    masterItems: number;
    storeItems: number;
    skuSubmissions: number;
    orders: number;
    notifications: number;
    auditLogs: number;
    offers: number;
    reviews: number;
  };
  minProductsBeforeSubmission: number;
  credentials: SeededCredentialDoc[];
}

export interface WipeRunResult {
  ok: true;
  action: 'wipe';
  dryRun: boolean;
  environment: string;
  deletedDocsByCollection: Record<string, number>;
  totalDeletedDocs: number;
  deletedAuthUsers: number;
}

export class SeedingEnvironmentError extends Error {
  constructor(
    message: string,
    public readonly status = 403,
    public readonly code = 'PRODUCTION_SEEDING_BLOCKED'
  ) {
    super(message);
    this.name = 'SeedingEnvironmentError';
  }
}

export function getRuntimeEnvironmentLabel(): string {
  return (
    process.env.VERCEL_ENV ||
    process.env.APP_ENV ||
    process.env.HYLO_ENV ||
    process.env.NODE_ENV ||
    'development'
  ).toLowerCase();
}

/**
 * Hard environment guard: prevents test data seeding or wiping in production.
 * Allowed environments: development, test, staging, preview (Vercel preview).
 */
export function assertNonProductionEnvironment(): string {
  const vercelEnv = (process.env.VERCEL_ENV || '').trim().toLowerCase();
  const appEnv = (process.env.APP_ENV || process.env.HYLO_ENV || '').trim().toLowerCase();
  const nodeEnv = (process.env.NODE_ENV || '').trim().toLowerCase();

  if (vercelEnv === 'production' || appEnv === 'production' || process.env.NEXT_PUBLIC_APP_ENV === 'production') {
    throw new SeedingEnvironmentError(
      'Test data seeding and wiping are strictly blocked in production environments.'
    );
  }

  const isExplicitNonProd =
    appEnv === 'staging' ||
    appEnv === 'test' ||
    appEnv === 'development' ||
    vercelEnv === 'preview' ||
    vercelEnv === 'development';

  if (nodeEnv === 'production' && !isExplicitNonProd) {
    throw new SeedingEnvironmentError(
      'Test data seeding is blocked when NODE_ENV=production unless APP_ENV=staging|test|development or VERCEL_ENV=preview.'
    );
  }

  return getRuntimeEnvironmentLabel();
}

class ChunkedBatchWriter {
  private ops: Array<{ ref: DocumentReference; data: Record<string, unknown>; merge: boolean }> = [];
  public totalWrites = 0;

  constructor(
    private readonly db: Firestore,
    private readonly dryRun: boolean,
    private readonly preserveExisting = true
  ) {}

  set(ref: DocumentReference, data: Record<string, unknown>, merge = true): void {
    this.totalWrites++;
    if (this.dryRun) return;
    this.ops.push({ ref, data, merge });
  }

  async flushAll(): Promise<void> {
    if (this.dryRun || this.ops.length === 0) return;
    const CHUNK_SIZE = 50;
    for (let i = 0; i < this.ops.length; i += CHUNK_SIZE) {
      const slice = this.ops.slice(i, i + CHUNK_SIZE);
      let opsToCommit = slice;
      if (this.preserveExisting && slice.length > 0) {
        const snaps = await this.db.getAll(...slice.map((op) => op.ref));
        const protectedPaths = new Set(
          snaps
            .filter((s) => s.exists && s.get('isTestData') !== true)
            .map((s) => s.ref.path)
        );
        opsToCommit = slice.filter((op) => !protectedPaths.has(op.ref.path));
      }
      if (opsToCommit.length === 0) continue;
      const batch = this.db.batch();
      for (const op of opsToCommit) {
        batch.set(op.ref, op.data, { merge: op.merge });
      }
      await batch.commit();
    }
    this.ops = [];
  }
}

export function resolveSeedVolumes(options: SeedRunOptions = {}) {
  const preset: SeedPreset =
    options.preset === 'minimal' || options.preset === 'large' ? options.preset : 'standard';

  const presetDefaults: Record<
    SeedPreset,
    { extraMasterItems: number; extraApprovedStores: number; ordersPerApprovedStore: number }
  > = {
    minimal: { extraMasterItems: 0, extraApprovedStores: 0, ordersPerApprovedStore: 2 },
    standard: { extraMasterItems: 24, extraApprovedStores: 2, ordersPerApprovedStore: 4 },
    large: { extraMasterItems: 60, extraApprovedStores: 5, ordersPerApprovedStore: 8 },
  };

  const base = presetDefaults[preset];
  const minProductsBeforeSubmission = Math.max(
    1,
    Math.min(
      100,
      Math.floor(
        options.minProductsBeforeSubmission ??
          (Number(process.env.SEED_MIN_PRODUCTS) || DEFAULT_PLATFORM_SETTINGS.minProductsBeforeSubmission)
      )
    )
  );

  return {
    preset,
    extraMasterItems: Math.max(
      0,
      Math.min(120, Math.floor(options.extraMasterItems ?? (Number(process.env.SEED_EXTRA_MASTER_ITEMS) || base.extraMasterItems)))
    ),
    extraApprovedStores: Math.max(
      0,
      Math.min(20, Math.floor(options.extraApprovedStores ?? (Number(process.env.SEED_EXTRA_STORES) || base.extraApprovedStores)))
    ),
    ordersPerApprovedStore: Math.max(
      1,
      Math.min(25, Math.floor(options.ordersPerApprovedStore ?? (Number(process.env.SEED_ORDERS_PER_STORE) || base.ordersPerApprovedStore)))
    ),
    minProductsBeforeSubmission,
    updateGlobalMinProducts: options.updateGlobalMinProducts !== false,
    dryRun: Boolean(options.dryRun),
  };
}

interface AdminSeedSpec {
  fallbackUid: string;
  email: string;
  name: string;
  phone: string;
  adminRole: AdminSubRole;
  notes: string;
}

const ADMIN_SEED_SPECS: AdminSeedSpec[] = [
  {
    fallbackUid: 'seed_admin_super',
    email: 'admin.super.test@hylodirect.in',
    name: 'Aarav Deshmukh (Super Admin)',
    phone: '9845900001',
    adminRole: 'super_admin',
    notes: 'Full access across Stores, Moderation, Master Catalog, Settings, Users & Seeding.',
  },
  {
    fallbackUid: 'seed_admin_stores',
    email: 'admin.stores.test@hylodirect.in',
    name: 'Kavya Patil (Store Ops Admin)',
    phone: '9845900002',
    adminRole: 'store_ops_admin',
    notes: 'Allowed to approve/reject/suspend stores; blocked from Settings & Master Catalog edits.',
  },
  {
    fallbackUid: 'seed_admin_moderation',
    email: 'admin.moderation.test@hylodirect.in',
    name: 'Rohan Joshi (Moderation Admin)',
    phone: '9845900003',
    adminRole: 'moderation_admin',
    notes: 'Allowed to review SKU submissions & moderate products; blocked from Settings.',
  },
  {
    fallbackUid: 'seed_admin_catalog',
    email: 'admin.catalog.test@hylodirect.in',
    name: 'Meera Hegde (Catalog Admin)',
    phone: '9845900004',
    adminRole: 'catalog_admin',
    notes: 'Allowed to manage Master Catalog & Categories; blocked from Store Approvals & Settings.',
  },
  {
    fallbackUid: 'seed_admin_settings',
    email: 'admin.settings.test@hylodirect.in',
    name: 'Vikram Kulkarni (Settings Admin)',
    phone: '9845900005',
    adminRole: 'settings_admin',
    notes: 'Allowed to update Platform Settings (e.g. min products count); blocked from Store/SKU approvals.',
  },
  {
    fallbackUid: 'seed_admin_limited',
    email: 'admin.limited.test@hylodirect.in',
    name: 'Neha Rao (Limited Analyst)',
    phone: '9845900006',
    adminRole: 'analyst',
    notes: 'Read-only Admin access; returns 403 ADMIN_PERMISSION_DENIED on write mutations.',
  },
];

const CUSTOMER_SEED_SPECS = [
  {
    fallbackUid: 'seed_customer_1',
    email: 'customer1.test@hylodirect.in',
    name: 'Ravi Patil',
    phone: '9845000001',
    addressLine: 'Basaveshwar Nagar, 2nd Cross, Shiggaon',
    landmark: 'Near Water Tank',
    pincode: '581205',
  },
  {
    fallbackUid: 'seed_customer_2',
    email: 'customer2.test@hylodirect.in',
    name: 'Sneha Kulkarni',
    phone: '9845000002',
    addressLine: 'Vidya Nagar, Near Bus Stand, Shiggaon',
    landmark: 'Opposite Govt School',
    pincode: '581205',
  },
  {
    fallbackUid: 'seed_customer_3',
    email: 'customer3.test@hylodirect.in',
    name: 'Imran Nadaf',
    phone: '9845000003',
    addressLine: 'Market Road, Ward 4, Shiggaon',
    landmark: 'Above Janatha Medicals',
    pincode: '581205',
  },
  {
    fallbackUid: 'seed_customer_4',
    email: 'customer4.test@hylodirect.in',
    name: 'Lakshmi Angadi',
    phone: '9845000004',
    addressLine: 'Bankapur Cross, Shiggaon',
    landmark: 'Next to Petrol Bunk',
    pincode: '581205',
  },
  {
    fallbackUid: 'seed_customer_5',
    email: 'customer5.test@hylodirect.in',
    name: 'Mahesh Gouda',
    phone: '9845000005',
    addressLine: 'KHB Colony, Main Road, Shiggaon',
    landmark: 'House No 42',
    pincode: '581205',
  },
];

const SEED_CATEGORIES = [
  { id: 'rice-atta-grains', en: 'Rice, Atta & Grains', kn: 'ಅಕ್ಕಿ, ಹಿಟ್ಟು ಮತ್ತು ಧಾನ್ಯಗಳು', sortOrder: 1 },
  { id: 'dals-pulses', en: 'Dals & Pulses', kn: 'ಬೇಳೆಕಾಳುಗಳು', sortOrder: 2 },
  { id: 'oils-ghee', en: 'Cooking Oils & Ghee', kn: 'ಅಡುಗೆ ಎಣ್ಣೆ ಮತ್ತು ತುಪ್ಪ', sortOrder: 3 },
  { id: 'spices-masalas', en: 'Spices, Salt & Sugar', kn: 'ಮಸಾಲೆ, ಉಪ್ಪು ಮತ್ತು ಸಕ್ಕರೆ', sortOrder: 4 },
  { id: 'dairy-bakery', en: 'Dairy, Curd & Bakery', kn: 'ಹಾಲು, ಮೊಸರು ಮತ್ತು ಬ್ರೆಡ್', sortOrder: 5 },
  { id: 'tea-coffee-snacks', en: 'Tea, Coffee & Snacks', kn: 'ಚಹಾ, ಕಾಫಿ ಮತ್ತು ತಿಂಡಿಗಳು', sortOrder: 6 },
  { id: 'fresh-vegetables', en: 'Fresh Vegetables & Produce', kn: 'ತಾಜಾ ತರಕಾರಿಗಳು', sortOrder: 7 },
  { id: 'home-personal-care', en: 'Home & Personal Care', kn: 'ಗೃಹ ಮತ್ತು ವೈಯಕ್ತಿಕ ಆರೈಕೆ', sortOrder: 8 },
  { id: 'sauces-pickles-instant', en: 'Noodles, Sauces & Pickles', kn: 'ನೂಡಲ್ಸ್ ಮತ್ತು ಉಪ್ಪಿನಕಾಯಿ', sortOrder: 9 },
  { id: 'pooja-daily-needs', en: 'Pooja & Daily Needs', kn: 'ಪೂಜಾ ಸಾಮಗ್ರಿ', sortOrder: 10 },
];

interface MasterSeedSpec {
  id: string;
  systemSku: string;
  nameEn: string;
  nameKn: string;
  brand: string;
  categoryId: string;
  subcategory: string;
  unit: string;
  description: string;
  barcode: string;
  attributes: Record<string, string>;
  variantGroupId?: string;
  variantLabel?: { en: string; kn: string };
  mrp: number;
  sellingPrice: number;
  imageMode: 'multi' | 'single' | 'missing' | 'png' | 'svg';
  isActive: boolean;
}

const CORE_MASTER_ITEMS: MasterSeedSpec[] = [
  {
    id: 'seed-master-sona-rice-1kg',
    systemSku: 'HYLO-SKU-RICE-001',
    nameEn: 'HyloHarvest Sona Masoori Raw Rice',
    nameKn: 'ಹೈಲೋಹಾರ್ವೆಸ್ಟ್ ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
    brand: 'HyloHarvest',
    categoryId: 'rice-atta-grains',
    subcategory: 'Raw & Steam Rice',
    unit: '1 kg',
    description: 'Aged Karnataka Sona Masoori raw rice ideal for daily meals.',
    barcode: '8901058001011',
    attributes: { weight: '1 kg', material: 'Food-grade pouch', size: 'Medium grain', color: 'Ivory White' },
    variantGroupId: 'var_seed_sona_rice',
    variantLabel: { en: '1 kg', kn: '1 ಕೆಜಿ' },
    mrp: 75,
    sellingPrice: 66,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-sona-rice-5kg',
    systemSku: 'HYLO-SKU-RICE-005',
    nameEn: 'HyloHarvest Sona Masoori Raw Rice',
    nameKn: 'ಹೈಲೋಹಾರ್ವೆಸ್ಟ್ ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
    brand: 'HyloHarvest',
    categoryId: 'rice-atta-grains',
    subcategory: 'Raw & Steam Rice',
    unit: '5 kg',
    description: 'Family pack aged Sona Masoori raw rice from Haveri paddy mills.',
    barcode: '8901058001059',
    attributes: { weight: '5 kg', material: 'Woven carry pack', size: 'Family bag', color: 'Ivory White' },
    variantGroupId: 'var_seed_sona_rice',
    variantLabel: { en: '5 kg', kn: '5 ಕೆಜಿ' },
    mrp: 360,
    sellingPrice: 318,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-sona-rice-10kg',
    systemSku: 'HYLO-SKU-RICE-010',
    nameEn: 'HyloHarvest Sona Masoori Raw Rice',
    nameKn: 'ಹೈಲೋಹಾರ್ವೆಸ್ಟ್ ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
    brand: 'HyloHarvest',
    categoryId: 'rice-atta-grains',
    subcategory: 'Raw & Steam Rice',
    unit: '10 kg',
    description: 'Bulk monthly pack Sona Masoori raw rice.',
    barcode: '8901058001103',
    attributes: { weight: '10 kg', material: 'Stitched sack', size: 'Value 10 kg', color: 'Ivory White' },
    variantGroupId: 'var_seed_sona_rice',
    variantLabel: { en: '10 kg', kn: '10 ಕೆಜಿ' },
    mrp: 695,
    sellingPrice: 615,
    imageMode: 'single',
    isActive: true,
  },
  {
    id: 'seed-master-aashirvaad-atta-5kg',
    systemSku: 'HYLO-SKU-ATTA-005',
    nameEn: 'Aashirvaad Shudh Chakki Atta',
    nameKn: 'ಆಶೀರ್ವಾದ್ ಶುದ್ಧ ಚಕ್ಕಿ ಗೋಧಿ ಹಿಟ್ಟು',
    brand: 'Aashirvaad',
    categoryId: 'rice-atta-grains',
    subcategory: 'Wheat & Millet Flours',
    unit: '5 kg',
    description: '100% whole wheat chakki-ground atta.',
    barcode: '8901725123451',
    attributes: { weight: '5 kg', material: 'HDPE pouch', color: 'Cream', size: '5 kg' },
    mrp: 275,
    sellingPrice: 242,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-toor-dal-1kg',
    systemSku: 'HYLO-SKU-DAL-001',
    nameEn: 'Tata Sampann Unpolished Toor Dal',
    nameKn: 'ಟಾಟಾ ಸಂಪನ್ ತೊಗರಿ ಬೇಳೆ',
    brand: 'Tata Sampann',
    categoryId: 'dals-pulses',
    subcategory: 'Toor & Moong Dal',
    unit: '1 kg',
    description: 'Unpolished farm-sourced toor dal for rich sambar.',
    barcode: '8904043901015',
    attributes: { weight: '1 kg', color: 'Golden Yellow', material: 'Stand-up pouch', size: '1 kg' },
    mrp: 195,
    sellingPrice: 172,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-toor-dal-dup-risk',
    systemSku: 'HYLO-SKU-DAL-001B',
    nameEn: 'Toor Dal (Unpolished) Local Mill',
    nameKn: 'ತೊಗರಿ ಬೇಳೆ (ಸ್ಥಳೀಯ)',
    brand: 'Tata Sampann',
    categoryId: 'dals-pulses',
    subcategory: 'Toor & Moong Dal',
    unit: '1 kg',
    description: 'Duplicate-risk catalog variant for duplicate detection testing.',
    barcode: '',
    attributes: { weight: '1 kg', color: 'Yellow' },
    mrp: 185,
    sellingPrice: 168,
    imageMode: 'missing',
    isActive: true,
  },
  {
    id: 'seed-master-sunpure-oil-1l',
    systemSku: 'HYLO-SKU-OIL-001',
    nameEn: 'Sunpure Refined Sunflower Oil',
    nameKn: 'ಸನ್‌ಪ್ಯೂರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ',
    brand: 'Sunpure',
    categoryId: 'oils-ghee',
    subcategory: 'Sunflower & Groundnut Oil',
    unit: '1 L',
    description: 'Physically refined vitamin-fortified sunflower cooking oil.',
    barcode: '8906009881011',
    attributes: { weight: '1 L', material: 'Spout pouch', size: '1 Litre', color: 'Light Amber' },
    variantGroupId: 'var_seed_sunpure_oil',
    variantLabel: { en: '1 L Pouch', kn: '1 ಲೀ ಪೌಚ್' },
    mrp: 160,
    sellingPrice: 138,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-sunpure-oil-5l',
    systemSku: 'HYLO-SKU-OIL-005',
    nameEn: 'Sunpure Refined Sunflower Oil Can',
    nameKn: 'ಸನ್‌ಪ್ಯೂರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ ಕ್ಯಾನ್',
    brand: 'Sunpure',
    categoryId: 'oils-ghee',
    subcategory: 'Sunflower & Groundnut Oil',
    unit: '5 L',
    description: '5 Litre family jar sunflower oil.',
    barcode: '8906009885019',
    attributes: { weight: '5 L', material: 'HDPE Jar', size: '5 Litre', color: 'Light Amber' },
    variantGroupId: 'var_seed_sunpure_oil',
    variantLabel: { en: '5 L Jar', kn: '5 ಲೀ ಜಾರ್' },
    mrp: 785,
    sellingPrice: 685,
    imageMode: 'single',
    isActive: true,
  },
  {
    id: 'seed-master-nandini-ghee-200ml',
    systemSku: 'HYLO-SKU-GHEE-200',
    nameEn: 'Nandini Pure Cow Ghee',
    nameKn: 'ನಂದಿನಿ ಹಸುವಿನ ತುಪ್ಪ',
    brand: 'Nandini',
    categoryId: 'oils-ghee',
    subcategory: 'Ghee & Vanaspati',
    unit: '200 ml',
    description: 'Rich aromatic pure cow ghee by KMF Nandini.',
    barcode: '8906010502019',
    attributes: { weight: '200 ml', material: 'Pouch', color: 'Golden', size: '200 ml' },
    variantGroupId: 'var_seed_nandini_ghee',
    variantLabel: { en: '200 ml', kn: '200 ಮಿಲಿ' },
    mrp: 175,
    sellingPrice: 170,
    imageMode: 'single',
    isActive: true,
  },
  {
    id: 'seed-master-nandini-ghee-500ml',
    systemSku: 'HYLO-SKU-GHEE-500',
    nameEn: 'Nandini Pure Cow Ghee',
    nameKn: 'ನಂದಿನಿ ಹಸುವಿನ ತುಪ್ಪ',
    brand: 'Nandini',
    categoryId: 'oils-ghee',
    subcategory: 'Ghee & Vanaspati',
    unit: '500 ml',
    description: '500 ml jar pure cow ghee.',
    barcode: '8906010505010',
    attributes: { weight: '500 ml', material: 'PET Jar', color: 'Golden', size: '500 ml' },
    variantGroupId: 'var_seed_nandini_ghee',
    variantLabel: { en: '500 ml', kn: '500 ಮಿಲಿ' },
    mrp: 430,
    sellingPrice: 418,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-mtr-sambar-200g',
    systemSku: 'HYLO-SKU-SPICE-200',
    nameEn: 'MTR Sambar Masala Powder',
    nameKn: 'ಎಂಟಿಆರ್ ಸಾಂಬಾರ್ ಪುಡಿ',
    brand: 'MTR',
    categoryId: 'spices-masalas',
    subcategory: 'Blended Masalas',
    unit: '200 g',
    description: 'Authentic Karnataka-style sambar powder.',
    barcode: '8901042992006',
    attributes: { weight: '200 g', material: 'Carton box', color: 'Spiced Red', size: '200 g' },
    mrp: 110,
    sellingPrice: 94,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-byadagi-chilli-250g',
    systemSku: 'HYLO-SKU-SPICE-250',
    nameEn: 'Byadagi Whole Red Chilli (Stemless)',
    nameKn: 'ಬ್ಯಾಡಗಿ ಒಣ ಮೆಣಸಿನಕಾಯಿ',
    brand: 'HyloHarvest',
    categoryId: 'spices-masalas',
    subcategory: 'Whole Spices',
    unit: '250 g',
    description: 'Sun-dried Haveri Byadagi chillies with deep natural color.',
    barcode: '8901058004258',
    attributes: { weight: '250 g', color: 'Crimson Red', material: 'Sealed pouch', size: '250 g' },
    mrp: 150,
    sellingPrice: 128,
    imageMode: 'single',
    isActive: true,
  },
  {
    id: 'seed-master-nandini-milk-500ml',
    systemSku: 'HYLO-SKU-DAIRY-500',
    nameEn: 'Nandini Pasteurised Toned Milk',
    nameKn: 'ನಂದಿನಿ ಟೋನ್ಡ್ ಹಾಲು',
    brand: 'Nandini',
    categoryId: 'dairy-bakery',
    subcategory: 'Fresh Milk & Curd',
    unit: '500 ml',
    description: 'Daily farm-chilled blue packet toned milk.',
    barcode: '8906010500015',
    attributes: { weight: '500 ml', material: 'Poly pouch', color: 'Blue Pack', size: '500 ml' },
    mrp: 27,
    sellingPrice: 27,
    imageMode: 'single',
    isActive: true,
  },
  {
    id: 'seed-master-nandini-curd-500g',
    systemSku: 'HYLO-SKU-DAIRY-501',
    nameEn: 'Nandini Fresh Thick Curd',
    nameKn: 'ನಂದಿನಿ ತಾಜಾ ಮೊಸರು',
    brand: 'Nandini',
    categoryId: 'dairy-bakery',
    subcategory: 'Fresh Milk & Curd',
    unit: '500 g',
    description: 'Creamy probiotic curd for everyday meals.',
    barcode: '8906010500121',
    attributes: { weight: '500 g', material: 'Pouch', color: 'White', size: '500 g' },
    mrp: 35,
    sellingPrice: 32,
    imageMode: 'single',
    isActive: true,
  },
  {
    id: 'seed-master-red-label-250g',
    systemSku: 'HYLO-SKU-TEA-250',
    nameEn: 'Brooke Bond Red Label Tea',
    nameKn: 'ರೆಡ್ ಲೇಬಲ್ ಚಹಾ ಪುಡಿ',
    brand: 'Brooke Bond',
    categoryId: 'tea-coffee-snacks',
    subcategory: 'Tea & Coffee',
    unit: '250 g',
    description: 'Rich Assam CTC blend with tulsi and ginger aroma.',
    barcode: '8901030702501',
    attributes: { weight: '250 g', material: 'Carton', color: 'Red Pack', size: '250 g' },
    mrp: 145,
    sellingPrice: 129,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-cothas-coffee-200g',
    systemSku: 'HYLO-SKU-COF-200',
    nameEn: 'Cothas Speciality Blend Filter Coffee',
    nameKn: 'ಕೋಥಾಸ್ ಫಿಲ್ಟರ್ ಕಾಫಿ ಪುಡಿ',
    brand: 'Cothas',
    categoryId: 'tea-coffee-snacks',
    subcategory: 'Tea & Coffee',
    unit: '200 g',
    description: '85-15 Chikmagalur Arabica & Chicory roast.',
    barcode: '',
    attributes: { weight: '200 g', material: 'Foil pouch', color: 'Dark Roast', size: '200 g' },
    mrp: 140,
    sellingPrice: 124,
    imageMode: 'png',
    isActive: true,
  },
  {
    id: 'seed-master-surf-excel-1kg',
    systemSku: 'HYLO-SKU-CARE-001',
    nameEn: 'Surf Excel Easy Wash Detergent',
    nameKn: 'ಸರ್ಫ್ ಎಕ್ಸೆಲ್ ಡಿಟರ್ಜೆಂಟ್ ಪುಡಿ',
    brand: 'Surf Excel',
    categoryId: 'home-personal-care',
    subcategory: 'Laundry & Dishwash',
    unit: '1 kg',
    description: 'Stain removal detergent powder.',
    barcode: '8901030801006',
    attributes: { weight: '1 kg', material: 'Pouch', color: 'Blue', size: '1 kg' },
    mrp: 145,
    sellingPrice: 128,
    imageMode: 'multi',
    isActive: true,
  },
  {
    id: 'seed-master-mysore-sandal-pack3',
    systemSku: 'HYLO-SKU-CARE-003',
    nameEn: 'Mysore Sandal Gold Bath Soap (3 Pack)',
    nameKn: 'ಮೈಸೂರು ಸ್ಯಾಂಡಲ್ ಸಾಬೂನು',
    brand: 'Mysore Sandal',
    categoryId: 'home-personal-care',
    subcategory: 'Bath & Oral Care',
    unit: '3 x 75 g',
    description: 'Pure natural sandalwood oil soap multipack.',
    barcode: '8901287303034',
    attributes: { weight: '225 g', material: 'Paper carton', color: 'Sandal Gold', size: '3 x 75 g' },
    mrp: 135,
    sellingPrice: 122,
    imageMode: 'svg',
    isActive: true,
  },
  {
    id: 'seed-master-farm-tomato-1kg',
    systemSku: 'HYLO-SKU-VEG-001',
    nameEn: 'Fresh Nati Farm Tomatoes',
    nameKn: 'ತಾಜಾ ನಾಟಿ ಟೊಮೆಟೊ',
    brand: 'FarmFresh',
    categoryId: 'fresh-vegetables',
    subcategory: 'Daily Vegetables',
    unit: '1 kg',
    description: 'Morning-harvested local tomatoes.',
    barcode: '',
    attributes: { weight: '1 kg', color: 'Red', size: 'Grade A' },
    mrp: 45,
    sellingPrice: 34,
    imageMode: 'single',
    isActive: true,
  },
  {
    id: 'seed-master-inactive-season',
    systemSku: 'HYLO-SKU-ARCH-099',
    nameEn: 'Diwali Heritage Mithai Gift Box (Archived)',
    nameKn: 'ದೀಪಾವಳಿ ಸಿಹಿ ಗಿಫ್ಟ್ ಬಾಕ್ಸ್',
    brand: 'HyloHarvest',
    categoryId: 'tea-coffee-snacks',
    subcategory: 'Festive Specials',
    unit: '500 g',
    description: 'Inactive seasonal master SKU kept for active/inactive filter testing.',
    barcode: '8901058999999',
    attributes: { weight: '500 g', material: 'Rigid gift box', color: 'Gold & Navy' },
    mrp: 450,
    sellingPrice: 399,
    imageMode: 'missing',
    isActive: false,
  },
];

function buildImagesForMode(id: string, mode: MasterSeedSpec['imageMode'], categoryId: string): {
  imageUrl: string;
  images: string[];
} {
  const catSvgMap: Record<string, string> = {
    'rice-atta-grains': '/assets/illustrations/categories/rice-atta-grains.svg',
    'dals-pulses': '/assets/illustrations/categories/dals-pulses.svg',
    'oils-ghee': '/assets/illustrations/categories/oils-ghee.svg',
    'spices-masalas': '/assets/illustrations/categories/groceries.svg',
    'dairy-bakery': '/assets/illustrations/categories/dairy-bakery.svg',
    'tea-coffee-snacks': '/assets/illustrations/categories/snacks.svg',
    'fresh-vegetables': '/assets/illustrations/categories/vegetables.svg',
    'home-personal-care': '/assets/illustrations/categories/household.svg',
    'sauces-pickles-instant': '/assets/illustrations/categories/sauces-pickles-instant.svg',
    'pooja-daily-needs': '/assets/illustrations/categories/pooja-daily-needs.svg',
  };

  if (mode === 'missing') {
    return { imageUrl: '', images: [] };
  }
  if (mode === 'png') {
    return { imageUrl: '/icon-512.png', images: ['/icon-512.png', '/icon-192.png'] };
  }
  if (mode === 'svg') {
    const svg = catSvgMap[categoryId] || '/assets/placeholders/products/default-product.svg';
    return { imageUrl: svg, images: [svg, '/assets/banners/home/local-market-home.svg'] };
  }

  const slugMap: Record<string, string> = {
    'seed-master-sona-rice-1kg': 'sona-masoori-raw-rice-5-kg',
    'seed-master-sona-rice-5kg': 'sona-masoori-raw-rice-5-kg',
    'seed-master-sona-rice-10kg': 'sona-masoori-raw-rice-10-kg',
    'seed-master-aashirvaad-atta-5kg': 'aashirvaad-shudh-chakki-atta-5-kg',
    'seed-master-toor-dal-1kg': 'tata-sampann-toor-dal-1-kg',
    'seed-master-sunpure-oil-1l': 'sunpure-refined-sunflower-oil-1-l',
    'seed-master-sunpure-oil-5l': 'sunpure-refined-sunflower-oil-5-l',
    'seed-master-nandini-ghee-200ml': 'nandini-pure-cow-ghee-200-ml',
    'seed-master-nandini-ghee-500ml': 'nandini-pure-cow-ghee-500-ml',
    'seed-master-mtr-sambar-200g': 'mtr-sambar-powder-200-g',
    'seed-master-byadagi-chilli-250g': 'byadagi-whole-red-chilli-250-g',
    'seed-master-nandini-milk-500ml': 'nandini-toned-milk-blue-500-ml',
    'seed-master-nandini-curd-500g': 'nandini-fresh-curd-500-g',
    'seed-master-red-label-250g': 'brooke-bond-red-label-tea-250-g',
    'seed-master-surf-excel-1kg': 'surf-excel-easy-wash-detergent-1-kg',
    'seed-master-farm-tomato-1kg': 'farm-tomato-1-kg',
  };
  const manifestKey = slugMap[id] || id;
  const medium = resolveServerProductImage(manifestKey, '', 'medium');
  const detail = resolveServerProductImage(manifestKey, '', 'detail');
  const thumb = resolveServerProductImage(manifestKey, '', 'thumbnail');

  if (mode === 'single') {
    return { imageUrl: medium, images: [medium] };
  }
  return {
    imageUrl: medium,
    images: Array.from(new Set([detail, medium, thumb, catSvgMap[categoryId]].filter(Boolean))),
  };
}

function buildExtraMasterSpecs(count: number): MasterSeedSpec[] {
  const brands = ['HyloHarvest', 'Nandini', 'Tata Sampann', 'MTR', 'Sunpure', 'Aashirvaad'];
  const units = ['250 g', '500 g', '1 kg', '2 kg', '500 ml'];
  const categories = SEED_CATEGORIES.map((c) => c.id);
  const out: MasterSeedSpec[] = [];

  for (let i = 1; i <= count; i++) {
    const brand = brands[(i - 1) % brands.length];
    const unit = units[(i - 1) % units.length];
    const categoryId = categories[(i - 1) % categories.length];
    const mrp = 45 + (i % 12) * 25;
    const sellingPrice = Math.max(20, Math.round(mrp * (i % 3 === 0 ? 0.85 : 0.9)));
    const padded = String(i).padStart(3, '0');
    out.push({
      id: `seed-master-bulk-${padded}`,
      systemSku: `HYLO-SKU-BULK-${padded}`,
      nameEn: `${brand} Select Pantry Pack #${padded}`,
      nameKn: `${brand} ಆಯ್ಕೆ ಪ್ಯಾಕ್ #${padded}`,
      brand,
      categoryId,
      subcategory: 'Everyday Staples',
      unit,
      description: `Configurable catalog item #${padded} for search, filter, and pagination testing.`,
      barcode: i % 4 === 0 ? '' : `89010589${padded}1`,
      attributes: { weight: unit, material: 'Sealed pouch', size: i % 2 === 0 ? 'Standard' : 'Family' },
      mrp,
      sellingPrice,
      imageMode: i % 9 === 0 ? 'missing' : i % 3 === 0 ? 'multi' : 'single',
      isActive: i % 15 !== 0,
    });
  }
  return out;
}

interface StoreOwnerPersonaSpec {
  key: string;
  fallbackUid: string;
  email: string;
  ownerName: string;
  phone: string;
  notes: string;
  hasStore: boolean;
  approvalStatus?: StoreApprovalStatus;
  onboardingStatus?: 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'PENDING_REVIEW' | 'VERIFIED' | 'ACTION_REQUIRED';
  onboardingStep?: 1 | 2 | 3 | 4 | 5;
  taxMode: 'gst_registered' | 'non_gst' | 'none';
  gstConfirmed?: boolean;
  eligibilityOutcome?: 'ELIGIBLE_NON_GST' | 'NEEDS_REVIEW';
  hasBankDetails: boolean;
  hasLogoAndBanner: boolean;
  storeNameEn?: string;
  storeNameKn?: string;
  storeCategory?: string;
  addressLine?: string;
  pincode?: string;
  productTargetMode: 'zero' | 'one' | 'min_minus_one' | 'exact_min' | 'above_min' | 'custom_rich' | 'moderation_edge';
  adminFeedback?: string;
  internalNote?: string;
  isPausedForDues?: boolean;
  duesBalance?: number;
}

const STORE_OWNER_PERSONAS: StoreOwnerPersonaSpec[] = [
  {
    key: 'new_no_store',
    fallbackUid: 'seed_so_new_no_store',
    email: 'so.new.test@hylodirect.in',
    ownerName: 'Kiran Deshpande',
    phone: '9845110001',
    notes: 'Newly registered Store Owner with NO store profile and NO onboarding draft yet.',
    hasStore: false,
    taxMode: 'none',
    hasBankDetails: false,
    hasLogoAndBanner: false,
    productTargetMode: 'zero',
  },
  {
    key: 'draft_incomplete',
    fallbackUid: 'seed_so_draft_incomplete',
    email: 'so.draft-incomplete.test@hylodirect.in',
    ownerName: 'Suresh Nadkarni',
    phone: '9845110002',
    notes: 'Incomplete store profile saved as DRAFT with onboarding progress at Step 3 (Scenario 1 Resume).',
    hasStore: true,
    approvalStatus: 'DRAFT',
    onboardingStatus: 'IN_PROGRESS',
    onboardingStep: 3,
    taxMode: 'gst_registered',
    gstConfirmed: false,
    hasBankDetails: false,
    hasLogoAndBanner: false,
    storeNameEn: 'Nadkarni Provision Draft',
    storeNameKn: 'ನಾಡ್ಕರ್ಣಿ ಕಿರಾಣಿ ಡ್ರಾಫ್ಟ್',
    storeCategory: 'kirana',
    addressLine: 'Station Road, Shiggaon',
    pincode: '581205',
    productTargetMode: 'zero',
  },
  {
    key: 'below_min_gst',
    fallbackUid: 'seed_so_below_min_gst',
    email: 'so.gst-registered.test@hylodirect.in',
    ownerName: 'Manjunath Shet',
    phone: '9845110003',
    notes: 'GST-registered business with complete profile, logo/banner, bank details, and (min - 1) products (Scenario 2).',
    hasStore: true,
    approvalStatus: 'ONBOARDING_IN_PROGRESS',
    onboardingStatus: 'IN_PROGRESS',
    onboardingStep: 5,
    taxMode: 'gst_registered',
    gstConfirmed: true,
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Annapurna Super Mart (GST)',
    storeNameKn: 'ಅನ್ನಪೂರ್ಣ ಸೂಪರ್ ಮಾರ್ಟ್',
    storeCategory: 'supermarket',
    addressLine: 'MG Circle, Market Road, Shiggaon',
    pincode: '581205',
    productTargetMode: 'min_minus_one',
  },
  {
    key: 'one_product_nongst',
    fallbackUid: 'seed_so_one_product',
    email: 'so.one-product.test@hylodirect.in',
    ownerName: 'Deepa Hosamani',
    phone: '9845110004',
    notes: 'Non-GST unregistered pathway store with 1 product, missing bank details & missing logo/banner.',
    hasStore: true,
    approvalStatus: 'ONBOARDING_IN_PROGRESS',
    onboardingStatus: 'IN_PROGRESS',
    onboardingStep: 5,
    taxMode: 'non_gst',
    eligibilityOutcome: 'ELIGIBLE_NON_GST',
    hasBankDetails: false,
    hasLogoAndBanner: false,
    storeNameEn: 'Deepa Home Pantry',
    storeNameKn: 'ದೀಪಾ ಹೋಮ್ ಪ್ಯಾಂಟ್ರಿ',
    storeCategory: 'home_business',
    addressLine: 'Vidya Nagar 1st Cross, Shiggaon',
    pincode: '581205',
    productTargetMode: 'one',
  },
  {
    key: 'exact_min_ready',
    fallbackUid: 'seed_so_exact_min',
    email: 'so.ready-exact-min.test@hylodirect.in',
    ownerName: 'Prakash Kulkarni',
    phone: '9845110005',
    notes: 'Complete profile with EXACTLY minimum required products; ready for submission (Scenario 2 completion).',
    hasStore: true,
    approvalStatus: 'READY_FOR_SUBMISSION',
    onboardingStatus: 'IN_PROGRESS',
    onboardingStep: 5,
    taxMode: 'gst_registered',
    gstConfirmed: true,
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Prakash Grains & Staples',
    storeNameKn: 'ಪ್ರಕಾಶ್ ಧಾನ್ಯ ಮಳಿಗೆ',
    storeCategory: 'kirana',
    addressLine: 'APMC Yard Road, Shiggaon',
    pincode: '581205',
    productTargetMode: 'exact_min',
  },
  {
    key: 'above_min_drafts',
    fallbackUid: 'seed_so_above_min_drafts',
    email: 'so.above-min-drafts.test@hylodirect.in',
    ownerName: 'Savita Biradar',
    phone: '9845110006',
    notes: 'More than minimum products (min + 3), including DRAFT state products.',
    hasStore: true,
    approvalStatus: 'ONBOARDING_IN_PROGRESS',
    onboardingStatus: 'IN_PROGRESS',
    onboardingStep: 5,
    taxMode: 'non_gst',
    eligibilityOutcome: 'ELIGIBLE_NON_GST',
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Biradar Family Store',
    storeNameKn: 'ಬಿರಾದಾರ್ ಫ್ಯಾಮಿಲಿ ಸ್ಟೋರ್',
    storeCategory: 'kirana',
    addressLine: 'Bus Stand Road, Shiggaon',
    pincode: '581205',
    productTargetMode: 'above_min',
  },
  {
    key: 'submitted_pending',
    fallbackUid: 'seed_so_submitted',
    email: 'so.submitted-pending.test@hylodirect.in',
    ownerName: 'Basavaraj Hiremath',
    phone: '9845110007',
    notes: 'SUBMITTED store awaiting Admin review (use for Scenario 4 & Scenario 8 concurrent approval).',
    hasStore: true,
    approvalStatus: 'SUBMITTED',
    onboardingStatus: 'SUBMITTED',
    onboardingStep: 5,
    taxMode: 'gst_registered',
    gstConfirmed: true,
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Hiremath Provisions & Mart',
    storeNameKn: 'ಹಿರೇಮಠ್ ಪ್ರಾವಿಷನ್ಸ್',
    storeCategory: 'kirana',
    addressLine: 'Old PB Road, Shiggaon',
    pincode: '581205',
    productTargetMode: 'above_min',
    internalNote: 'Submitted with GST verification active. Ready for first-pass approval.',
  },
  {
    key: 'under_review',
    fallbackUid: 'seed_so_under_review',
    email: 'so.under-review.test@hylodirect.in',
    ownerName: 'Fakkirappa Angadi',
    phone: '9845110008',
    notes: 'UNDER_REVIEW store currently opened in Admin inspection with internal review notes.',
    hasStore: true,
    approvalStatus: 'UNDER_REVIEW',
    onboardingStatus: 'PENDING_REVIEW',
    onboardingStep: 5,
    taxMode: 'non_gst',
    eligibilityOutcome: 'NEEDS_REVIEW',
    hasBankDetails: false,
    hasLogoAndBanner: true,
    storeNameEn: 'Angadi Spice & Kirana House',
    storeNameKn: 'ಅಂಗಡಿ ಮಸಾಲೆ ಮನೆ',
    storeCategory: 'spices',
    addressLine: 'Gandhi Chowk, Shiggaon',
    pincode: '581205',
    productTargetMode: 'exact_min',
    internalNote: 'Checking non-GST intra-state eligibility declaration and missing bank IFSC.',
  },
  {
    key: 'changes_requested',
    fallbackUid: 'seed_so_changes_req',
    email: 'so.changes-requested.test@hylodirect.in',
    ownerName: 'Shankarappa Korawar',
    phone: '9845110009',
    notes: 'CHANGES_REQUESTED store with clear Admin feedback & rejected/changes items (Scenario 4).',
    hasStore: true,
    approvalStatus: 'CHANGES_REQUESTED',
    onboardingStatus: 'ACTION_REQUIRED',
    onboardingStep: 5,
    taxMode: 'gst_registered',
    gstConfirmed: true,
    hasBankDetails: true,
    hasLogoAndBanner: false,
    storeNameEn: 'Korawar General Emporium',
    storeNameKn: 'ಕೊರವರ್ ಜನರಲ್ ಎಂಪೋರಿಯಂ',
    storeCategory: 'kirana',
    addressLine: 'Bankapur Naka, Shiggaon',
    pincode: '581205',
    productTargetMode: 'exact_min',
    adminFeedback: 'Please upload a clearer store banner and fix pack weight on Toor Dal listing.',
    internalNote: 'Requested banner upload + weight clarification.',
  },
  {
    key: 'approved_kirana',
    fallbackUid: 'seed_so_approved_kirana',
    email: 'so.approved-kirana.test@hylodirect.in',
    ownerName: 'Siddheshwar Patil',
    phone: '9845110010',
    notes: 'APPROVED live storefront with variants, low/zero/high stock, custom SKU, orders & notifications.',
    hasStore: true,
    approvalStatus: 'APPROVED',
    onboardingStatus: 'VERIFIED',
    onboardingStep: 5,
    taxMode: 'gst_registered',
    gstConfirmed: true,
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Siddheshwar Kirana & Provisions',
    storeNameKn: 'ಸಿದ್ದೇಶ್ವರ ಕಿರಾಣಿ ಮತ್ತು ಪ್ರಾವಿಷನ್ಸ್',
    storeCategory: 'kirana',
    addressLine: 'Market Road, Shiggaon 581205',
    pincode: '581205',
    productTargetMode: 'custom_rich',
  },
  {
    key: 'approved_dairy',
    fallbackUid: 'seed_so_approved_dairy',
    email: 'so.approved-dairy.test@hylodirect.in',
    ownerName: 'Maheshwari Gowda',
    phone: '9845110011',
    notes: 'APPROVED dairy & bakery store (non-GST pathway) with active orders and low-stock items.',
    hasStore: true,
    approvalStatus: 'APPROVED',
    onboardingStatus: 'VERIFIED',
    onboardingStep: 5,
    taxMode: 'non_gst',
    eligibilityOutcome: 'ELIGIBLE_NON_GST',
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Nandini Fresh Dairy & Bakery',
    storeNameKn: 'ನಂದಿನಿ ಫ್ರೆಶ್ ಡೈರಿ ಮತ್ತು ಬೇಕರಿ',
    storeCategory: 'dairy',
    addressLine: 'Bus Stand Circle, Shiggaon 581205',
    pincode: '581205',
    productTargetMode: 'above_min',
  },
  {
    key: 'approved_produce',
    fallbackUid: 'seed_so_approved_produce',
    email: 'so.approved-produce.test@hylodirect.in',
    ownerName: 'Yellappa Nadaf',
    phone: '9845110012',
    notes: 'APPROVED produce store with missing store logo/banner & incomplete bank details for fallback checks.',
    hasStore: true,
    approvalStatus: 'APPROVED',
    onboardingStatus: 'VERIFIED',
    onboardingStep: 5,
    taxMode: 'non_gst',
    eligibilityOutcome: 'ELIGIBLE_NON_GST',
    hasBankDetails: false,
    hasLogoAndBanner: false,
    storeNameEn: 'Shiggaon Farm Fresh Produce',
    storeNameKn: 'ಶಿಗ್ಗಾಂವ್ ಫಾರ್ಮ್ ಫ್ರೆಶ್ ತರಕಾರಿ',
    storeCategory: 'vegetables',
    addressLine: 'APMC Gate 2, Shiggaon 581205',
    pincode: '581205',
    productTargetMode: 'exact_min',
  },
  {
    key: 'rejected',
    fallbackUid: 'seed_so_rejected',
    email: 'so.rejected.test@hylodirect.in',
    ownerName: 'Ramesh Dodamani',
    phone: '9845110013',
    notes: 'REJECTED store with explicit rejection feedback and rejection audit history.',
    hasStore: true,
    approvalStatus: 'REJECTED',
    onboardingStatus: 'ACTION_REQUIRED',
    onboardingStep: 5,
    taxMode: 'non_gst',
    eligibilityOutcome: 'NEEDS_REVIEW',
    hasBankDetails: false,
    hasLogoAndBanner: false,
    storeNameEn: 'Dodamani Traders (Rejected)',
    storeNameKn: 'ದೊಡಮನಿ ಟ್ರೇಡರ್ಸ್',
    storeCategory: 'kirana',
    addressLine: 'Industrial Estate, Shiggaon',
    pincode: '581205',
    productTargetMode: 'exact_min',
    adminFeedback: 'PAN entity name does not match store owner identity. Re-verify PAN and resubmit.',
    internalNote: 'Rejected due to PAN mismatch.',
  },
  {
    key: 'suspended',
    fallbackUid: 'seed_so_suspended',
    email: 'so.suspended.test@hylodirect.in',
    ownerName: 'Ganesh Kamat',
    phone: '9845110014',
    notes: 'SUSPENDED store due to overdue settlement balance (> Rs 2,500 threshold).',
    hasStore: true,
    approvalStatus: 'SUSPENDED',
    onboardingStatus: 'VERIFIED',
    onboardingStep: 5,
    taxMode: 'gst_registered',
    gstConfirmed: true,
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Kamat Daily Mart (Suspended)',
    storeNameKn: 'ಕಾಮತ್ ಡೈಲಿ ಮಾರ್ಟ್',
    storeCategory: 'kirana',
    addressLine: 'Temple Road, Shiggaon',
    pincode: '581205',
    productTargetMode: 'exact_min',
    adminFeedback: 'Store temporarily suspended due to overdue dues of INR 3,200.',
    internalNote: 'Auto-suspended under dues rule (>2500 INR).',
    isPausedForDues: true,
    duesBalance: 3200,
  },
  {
    key: 'moderation_edge',
    fallbackUid: 'seed_so_moderation_edge',
    email: 'so.moderation-risk.test@hylodirect.in',
    ownerName: 'Ashok Banakar',
    phone: '9845110015',
    notes: 'APPROVED store containing custom SKUs (matchable, genuinely new, similar-name, incomplete) + duplicate-risk listings (Scenarios 3 & 5).',
    hasStore: true,
    approvalStatus: 'APPROVED',
    onboardingStatus: 'VERIFIED',
    onboardingStep: 5,
    taxMode: 'gst_registered',
    gstConfirmed: true,
    hasBankDetails: true,
    hasLogoAndBanner: true,
    storeNameEn: 'Banakar Mega Provision & SKUs',
    storeNameKn: 'ಬಣಕಾರ್ ಮೆಗಾ ಪ್ರಾವಿಷನ್',
    storeCategory: 'supermarket',
    addressLine: 'PB Highway Circle, Shiggaon',
    pincode: '581205',
    productTargetMode: 'moderation_edge',
  },
];

function buildExtraApprovedPersonas(count: number): StoreOwnerPersonaSpec[] {
  const out: StoreOwnerPersonaSpec[] = [];
  for (let i = 1; i <= count; i++) {
    out.push({
      key: `extra_approved_${i}`,
      fallbackUid: `seed_so_extra_${i}`,
      email: `so.extra-${i}.test@hylodirect.in`,
      ownerName: `Shiggaon Merchant #${i}`,
      phone: `984512000${i}`,
      notes: `Additional approved store #${i} generated for scale/pagination testing.`,
      hasStore: true,
      approvalStatus: i % 2 === 0 ? 'SUBMITTED' : 'APPROVED',
      onboardingStatus: i % 2 === 0 ? 'SUBMITTED' : 'VERIFIED',
      onboardingStep: 5,
      taxMode: i % 2 === 0 ? 'non_gst' : 'gst_registered',
      gstConfirmed: i % 2 !== 0,
      eligibilityOutcome: 'ELIGIBLE_NON_GST',
      hasBankDetails: true,
      hasLogoAndBanner: true,
      storeNameEn: `HyloLocal Partner Store #${i}`,
      storeNameKn: `ಹೈಲೋಲೋಕಲ್ ಸ್ಟೋರ್ #${i}`,
      storeCategory: 'kirana',
      addressLine: `Ward ${i + 2}, Shiggaon`,
      pincode: '581205',
      productTargetMode: 'exact_min',
    });
  }
  return out;
}

async function ensureAuthUser(
  auth: Auth,
  spec: {
    email: string;
    password: string;
    displayName: string;
    roles: UserRole[];
    adminRole?: AdminSubRole;
    approvalStatus: 'APPROVED' | 'PENDING_APPROVAL';
    fallbackUid: string;
  },
  dryRun: boolean
): Promise<string> {
  if (dryRun) return spec.fallbackUid;

  try {
    let record;
    try {
      record = await auth.getUserByEmail(spec.email);
    } catch {
      record = await auth.createUser({
        email: spec.email,
        password: spec.password,
        displayName: spec.displayName,
        emailVerified: true,
      });
    }

    const primaryRole = spec.roles[0] || 'customer';
    const desiredClaims: Record<string, unknown> = {
      ...(record.customClaims || {}),
      role: primaryRole,
      roles: spec.roles,
      approvalStatus: spec.approvalStatus,
      ...(spec.adminRole ? { adminRole: spec.adminRole } : {}),
    };

    await auth.setCustomUserClaims(record.uid, desiredClaims);
    return record.uid;
  } catch (err) {
    logServerEvent('warn', 'seeder.auth_ensure_fallback', {
      fallbackUid: spec.fallbackUid,
      error: err instanceof Error ? err.name : 'auth_error',
    });
    return spec.fallbackUid;
  }
}

export async function runComprehensiveSeed(options: SeedRunOptions = {}): Promise<SeedRunResult> {
  const environment = assertNonProductionEnvironment();
  const cfg = resolveSeedVolumes(options);
  const auth = adminAuth;
  const db = adminDb;
  const writer = new ChunkedBatchWriter(db, cfg.dryRun, options.preserveExisting !== false);

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const yesterdayIso = new Date(nowMs - 86400000).toISOString();
  const twoDaysAgoIso = new Date(nowMs - 2 * 86400000).toISOString();
  const endOfferIso = new Date(nowMs + 30 * 86400000).toISOString();

  // 1. City & Categories & Global Platform Settings
  writer.set(db.collection('cities').doc('shiggaon'), {
    id: 'shiggaon',
    name: { en: 'Shiggaon', kn: 'ಶಿಗ್ಗಾಂವ್' },
    pincodes: ['581205'],
    isActive: true,
    isSeeded: true,
    systemDeliveryFee: 25,
    autoCancelMinutes: 20,
    isTestData: true,
    seedBatch: SEED_BATCH_TAG,
    updatedAt: nowIso,
  });

  for (const cat of SEED_CATEGORIES) {
    writer.set(db.collection('categories').doc(cat.id), {
      name: { en: cat.en, kn: cat.kn },
      imageUrl: resolveServerCategoryImage(cat.id, ''),
      sortOrder: cat.sortOrder,
      isActive: true,
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      updatedAt: nowIso,
    });
  }

  let auditLogsCount = 0;

  if (cfg.updateGlobalMinProducts) {
    writer.set(db.collection('platform_settings').doc('global'), {
      ...DEFAULT_PLATFORM_SETTINGS,
      minProductsBeforeSubmission: cfg.minProductsBeforeSubmission,
      updatedAt: nowIso,
      updatedByUid: options.actorUid || 'seed_admin_settings',
      updatedByEmail: options.actorEmail || 'admin.settings.test@hylodirect.in',
    });

    writer.set(db.collection('platform_settings_audit_logs').doc('seed_settings_audit_1'), {
      actorUid: 'seed_admin_settings',
      actorEmail: 'admin.settings.test@hylodirect.in',
      settingKey: 'minProductsBeforeSubmission',
      previousValue: 8,
      nextValue: cfg.minProductsBeforeSubmission,
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: twoDaysAgoIso,
    });
    auditLogsCount++;
  }

  // 2. Master Catalogue Items
  const allMasterSpecs = [...CORE_MASTER_ITEMS, ...buildExtraMasterSpecs(cfg.extraMasterItems)];
  for (const m of allMasterSpecs) {
    const imgs = buildImagesForMode(m.id, m.imageMode, m.categoryId);
    const tokens = Array.from(
      new Set(
        `${m.nameEn} ${m.nameKn} ${m.brand} ${m.categoryId} ${m.subcategory} ${m.unit} ${m.barcode}`
          .toLowerCase()
          .split(/[\s,;|/()-]+/)
          .filter((t) => t.length >= 2)
      )
    );

    writer.set(db.collection('master_items').doc(m.id), {
      systemSku: m.systemSku,
      brand: m.brand,
      categoryId: m.categoryId,
      subcategory: m.subcategory,
      description: m.description,
      barcode: m.barcode,
      attributes: m.attributes,
      name: { en: m.nameEn, kn: m.nameKn },
      unit: m.unit,
      packSize: m.unit,
      ...(m.variantGroupId ? { variantGroupId: m.variantGroupId } : {}),
      ...(m.variantLabel ? { variantLabel: m.variantLabel } : {}),
      imageUrl: imgs.imageUrl,
      images: imgs.images,
      searchTokens: tokens,
      suggestedMrp: m.mrp,
      suggestedSellingPrice: m.sellingPrice,
      source: 'admin',
      isActive: m.isActive,
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: twoDaysAgoIso,
      updatedAt: nowIso,
    });
  }

  // 3. Admins
  const credentials: SeededCredentialDoc[] = [];
  const adminUids: Record<string, string> = {};

  for (const adm of ADMIN_SEED_SPECS) {
    const roles: UserRole[] = ['admin', 'customer'];
    const uid = await ensureAuthUser(
      auth,
      {
        email: adm.email,
        password: TEST_ACCOUNT_PASSWORD,
        displayName: adm.name,
        roles,
        adminRole: adm.adminRole,
        approvalStatus: 'APPROVED',
        fallbackUid: adm.fallbackUid,
      },
      cfg.dryRun
    );
    adminUids[adm.adminRole] = uid;

    writer.set(db.collection('users').doc(uid), {
      uid,
      email: adm.email,
      displayName: adm.name,
      name: adm.name,
      phone: adm.phone,
      phoneVerified: true,
      emailVerified: true,
      role: 'admin',
      roles,
      adminRole: adm.adminRole,
      approvalStatus: 'APPROVED',
      cityId: 'shiggaon',
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: twoDaysAgoIso,
      updatedAt: nowIso,
    });

    credentials.push({
      roleLabel: `ADMIN (${adm.adminRole})`,
      email: adm.email,
      password: TEST_ACCOUNT_PASSWORD,
      phone: adm.phone,
      roles,
      adminRole: adm.adminRole,
      notes: adm.notes,
    });
  }

  // 4. Customers + Addresses + Wishlists
  const customerUids: string[] = [];
  for (let idx = 0; idx < CUSTOMER_SEED_SPECS.length; idx++) {
    const c = CUSTOMER_SEED_SPECS[idx];
    const uid = await ensureAuthUser(
      auth,
      {
        email: c.email,
        password: TEST_ACCOUNT_PASSWORD,
        displayName: c.name,
        roles: ['customer'],
        approvalStatus: 'APPROVED',
        fallbackUid: c.fallbackUid,
      },
      cfg.dryRun
    );
    customerUids.push(uid);

    writer.set(db.collection('users').doc(uid), {
      uid,
      email: c.email,
      displayName: c.name,
      name: c.name,
      phone: c.phone,
      phoneVerified: true,
      emailVerified: true,
      role: 'customer',
      roles: ['customer'],
      approvalStatus: 'APPROVED',
      cityId: 'shiggaon',
      pincode: c.pincode,
      defaultAddress: c.addressLine,
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: twoDaysAgoIso,
      updatedAt: nowIso,
    });

    writer.set(db.collection('users').doc(uid).collection('addresses').doc(`seed_addr_${idx + 1}`), {
      id: `seed_addr_${idx + 1}`,
      label: 'Home',
      recipientName: c.name,
      phone: c.phone,
      addressLine: c.addressLine,
      landmark: c.landmark,
      city: 'Shiggaon',
      state: 'Karnataka',
      pincode: c.pincode,
      isDefault: true,
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      updatedAt: nowIso,
    });

    credentials.push({
      roleLabel: 'CUSTOMER',
      email: c.email,
      password: TEST_ACCOUNT_PASSWORD,
      phone: c.phone,
      roles: ['customer'],
      notes: `Active customer account #${idx + 1} with saved address & order history.`,
    });
  }

  // 5. Store Owners + Stores + Onboarding + Tax Registry + Products + SKUs + Notifications
  const allPersonas = [...STORE_OWNER_PERSONAS, ...buildExtraApprovedPersonas(cfg.extraApprovedStores)];
  const activeMastersForStores = CORE_MASTER_ITEMS.filter((m) => m.isActive);
  let storeItemsCount = 0;
  let skuSubmissionsCount = 0;
  let notificationsCount = 0;
  let storesCount = 0;
  const approvedStoreSeeds: Array<{
    uid: string;
    nameEn: string;
    nameKn: string;
    upiId: string;
    itemIds: Array<{ storeItemId: string; masterItemId: string; name: { en: string; kn: string }; unit: string; sellingPrice: number; categoryId: string }>;
  }> = [];

  for (let sIdx = 0; sIdx < allPersonas.length; sIdx++) {
    const persona = allPersonas[sIdx];
    const roles: UserRole[] = ['vendor', 'customer'];
    const uid = await ensureAuthUser(
      auth,
      {
        email: persona.email,
        password: TEST_ACCOUNT_PASSWORD,
        displayName: persona.ownerName,
        roles,
        approvalStatus: persona.approvalStatus === 'APPROVED' ? 'APPROVED' : 'PENDING_APPROVAL',
        fallbackUid: persona.fallbackUid,
      },
      cfg.dryRun
    );

    writer.set(db.collection('users').doc(uid), {
      uid,
      email: persona.email,
      displayName: persona.ownerName,
      name: persona.ownerName,
      phone: persona.phone,
      phoneVerified: persona.hasStore,
      emailVerified: true,
      role: 'vendor',
      roles,
      approvalStatus: persona.approvalStatus === 'APPROVED' ? 'APPROVED' : 'PENDING_APPROVAL',
      cityId: 'shiggaon',
      pincode: persona.pincode || '581205',
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: twoDaysAgoIso,
      updatedAt: nowIso,
    });

    credentials.push({
      roleLabel: 'STORE_OWNER',
      email: persona.email,
      password: TEST_ACCOUNT_PASSWORD,
      phone: persona.phone,
      roles,
      approvalState: persona.hasStore ? persona.approvalStatus : 'NO_STORE',
      notes: persona.notes,
    });

    if (!persona.hasStore) {
      continue;
    }

    storesCount++;
    const cleanPincode = persona.pincode || '581205';
    const upiId = `${persona.key.replace(/_/g, '.')}.test@upi`;
    const fakeGstin = `29AABCS${String(1400 + sIdx).padStart(4, '0')}B1Z${(sIdx % 9) + 1}`;
    const fakePan = `ABCPK${String(1200 + sIdx).padStart(4, '0')}F`;

    const kycSummary =
      persona.taxMode === 'gst_registered'
        ? {
            registrationType: 'gst_registered',
            taxVerificationStatus: persona.gstConfirmed ? 'VERIFIED' : 'PENDING_PROVIDER',
            verificationSource: 'sandbox_test',
            gstinMasked: `29XXXX${fakeGstin.slice(6, 10)}XX${fakeGstin.slice(-3)}`,
            legalName: `${persona.storeNameEn} Enterprises`,
            tradeName: persona.storeNameEn,
            gstStatus: 'Active',
            stateName: 'Karnataka',
            constitution: 'Proprietorship',
            submittedAt: yesterdayIso,
          }
        : {
            registrationType: 'non_gst',
            taxVerificationStatus:
              persona.eligibilityOutcome === 'NEEDS_REVIEW' ? 'PENDING_REVIEW' : 'VERIFIED',
            verificationSource: 'sandbox_test',
            panMasked: `XXXXX${fakePan.slice(5, 9)}X`,
            legalName: persona.ownerName,
            constitution: 'Individual / Sole Proprietor',
            eligibilityOutcome: persona.eligibilityOutcome || 'ELIGIBLE_NON_GST',
            submittedAt: yesterdayIso,
          };

    writer.set(db.collection('seller_onboarding').doc(uid), {
      uid,
      status: persona.onboardingStatus || 'IN_PROGRESS',
      currentStep: persona.onboardingStep || 5,
      verifiedPhone: persona.phone,
      phoneVerifiedAt: twoDaysAgoIso,
      ownerName: persona.ownerName,
      ownerEmail: persona.email,
      registrationType: persona.taxMode === 'gst_registered' ? 'gst_registered' : 'non_gst',
      ...(persona.taxMode === 'gst_registered'
        ? {
            gstData: {
              gstin: fakeGstin,
              gstinMasked: kycSummary.gstinMasked,
              embeddedPan: fakeGstin.slice(2, 12),
              verificationStatus: persona.gstConfirmed ? 'VERIFIED' : 'PENDING_PROVIDER',
              verificationSource: 'sandbox_test',
              legalName: kycSummary.legalName,
              tradeName: persona.storeNameEn,
              gstStatus: 'Active',
              stateCode: '29',
              stateName: 'Karnataka',
              constitution: 'Proprietorship',
              registeredAddress: `${persona.addressLine}, ${cleanPincode}`,
              detectedPincode: cleanPincode,
              confirmedBySeller: Boolean(persona.gstConfirmed),
              verifiedAt: yesterdayIso,
            },
          }
        : {
            panData: {
              pan: fakePan,
              panMasked: kycSummary.panMasked,
              verificationStatus: kycSummary.taxVerificationStatus,
              verificationSource: 'sandbox_test',
              registeredName: persona.ownerName,
              panEntityType: 'Individual',
              businessType: 'kirana_retail',
              businessAddress: `${persona.addressLine}`,
              pincode: cleanPincode,
              eligibility: {
                turnoverBand: persona.eligibilityOutcome === 'NEEDS_REVIEW' ? 'unsure' : 'under_limit',
                supplyScope: 'intra_state',
                notCompulsoryCategory: true,
                eligibilityOutcome: persona.eligibilityOutcome || 'ELIGIBLE_NON_GST',
                declarationAccepted: true,
                declaredAt: yesterdayIso,
              },
              confirmedBySeller: true,
              verifiedAt: yesterdayIso,
            },
          }),
      storeSetup: {
        storeNameEn: persona.storeNameEn,
        storeNameKn: persona.storeNameKn,
        upiId,
        cityId: 'shiggaon',
        pincode: cleanPincode,
        openingHours: '07:00 AM - 09:30 PM',
        hasOwnDelivery: true,
        deliveryFee: 20,
        freeDeliveryMinCart: 249,
        minOrderValue: 75,
        pickupPrepMinutes: 15,
      },
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: twoDaysAgoIso,
      updatedAt: nowIso,
    });

    const approvalStatus = persona.approvalStatus || 'DRAFT';
    const approvalHistory = [
      {
        status: 'DRAFT' as StoreApprovalStatus,
        actorUid: uid,
        actorEmail: persona.email,
        note: 'Store onboarding started.',
        at: twoDaysAgoIso,
      },
    ];
    if (['SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(approvalStatus)) {
      approvalHistory.push({
        status: 'SUBMITTED',
        actorUid: uid,
        actorEmail: persona.email,
        note: 'Application submitted for Admin review.',
        at: yesterdayIso,
      });
    }
    if (['APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'SUSPENDED', 'UNDER_REVIEW'].includes(approvalStatus)) {
      approvalHistory.push({
        status: approvalStatus,
        actorUid: adminUids.store_ops_admin || 'seed_admin_stores',
        actorEmail: 'admin.stores.test@hylodirect.in',
        note: persona.adminFeedback || `Status updated to ${approvalStatus}`,
        at: nowIso,
      });
    }

    writer.set(db.collection('stores').doc(uid), {
      id: uid,
      ownerUid: uid,
      ownerEmail: persona.email,
      ownerName: persona.ownerName,
      name: { en: persona.storeNameEn, kn: persona.storeNameKn },
      phone: persona.phone,
      upiId,
      cityId: 'shiggaon',
      pincodes: [cleanPincode],
      storeCategory: persona.storeCategory || 'kirana',
      isOpen: approvalStatus === 'APPROVED',
      closedNote: approvalStatus === 'SUSPENDED' ? 'Paused pending dues clearance' : '',
      hasOwnDelivery: true,
      deliveryFee: 20,
      freeDeliveryMinCart: 249,
      minOrderValue: 75,
      selfPickupEnabled: true,
      pickupPrepMinutes: 15,
      systemDeliveryEnabled: true,
      isApproved: approvalStatus === 'APPROVED',
      approvalStatus,
      isActive: approvalStatus !== 'REJECTED' && approvalStatus !== 'SUSPENDED',
      isPausedForDues: Boolean(persona.isPausedForDues),
      duesBalance: persona.duesBalance ?? 0,
      searchBoostWeight: approvalStatus === 'APPROVED' ? 2 : 1,
      submissionRef: `HYLO-STR-SEED-${String(sIdx + 1).padStart(2, '0')}`,
      submittedAt: ['SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(
        approvalStatus
      )
        ? yesterdayIso
        : '',
      reviewedAt: ['UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(approvalStatus)
        ? nowIso
        : '',
      reviewedByEmail: ['UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(
        approvalStatus
      )
        ? 'admin.stores.test@hylodirect.in'
        : '',
      adminFeedback: persona.adminFeedback || '',
      internalReviewNotes: persona.internalNote || '',
      requiredProductsSnapshot: cfg.minProductsBeforeSubmission,
      approvalHistory,
      ...(persona.hasLogoAndBanner
        ? {
            logoUrl: '/assets/branding/logo/hylodirect-mark.svg',
            bannerUrl: '/assets/banners/home/local-market-home.svg',
          }
        : {}),
      ...(persona.hasBankDetails
        ? {
            bankDetails: {
              accountHolderName: persona.ownerName,
              accountNumberMasked: `••••${String(4100 + sIdx)}`,
              ifsc: 'SBIN0004812',
              bankName: 'State Bank of India',
            },
          }
        : {}),
      kycSummary,
      place: {
        addressLine: persona.addressLine || 'Market Road, Shiggaon',
        landmark: 'Near Main Circle',
        googlePlaceId: null,
        googleMapsUrl: null,
        location: null,
        openingHours: '07:00 AM - 09:30 PM',
      },
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: twoDaysAgoIso,
      updatedAt: nowIso,
    });

    // Audit log for non-draft store transitions
    if (['CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(approvalStatus)) {
      writer.set(db.collection('admin_audit_logs').doc(`seed_audit_store_${persona.key}`), {
        actorUid: adminUids.store_ops_admin || 'seed_admin_stores',
        actorEmail: 'admin.stores.test@hylodirect.in',
        module: 'store_approvals',
        action: approvalStatus,
        targetId: uid,
        targetStatus: approvalStatus,
        note: persona.adminFeedback || persona.internalNote || `Seeded transition to ${approvalStatus}`,
        isTestData: true,
        seedBatch: SEED_BATCH_TAG,
        createdAt: nowIso,
      });
      auditLogsCount++;
    }

    // Store notifications matching required lifecycle cases
    const notifyMap: Partial<Record<StoreApprovalStatus, { title: string; message: string; read: boolean }>> = {
      SUBMITTED: {
        title: DEFAULT_PLATFORM_SETTINGS.notificationTemplates.storeSubmittedTitle,
        message: `Application HYLO-STR-SEED-${String(sIdx + 1).padStart(2, '0')} is waiting in the Admin queue.`,
        read: false,
      },
      APPROVED: {
        title: DEFAULT_PLATFORM_SETTINGS.notificationTemplates.storeApprovedTitle,
        message: `"${persona.storeNameEn}" is live and accepting customer orders in Shiggaon.`,
        read: false,
      },
      CHANGES_REQUESTED: {
        title: DEFAULT_PLATFORM_SETTINGS.notificationTemplates.storeChangesTitle,
        message: persona.adminFeedback || 'Please update the requested store profile details.',
        read: false,
      },
      REJECTED: {
        title: 'Store Application Rejected',
        message: persona.adminFeedback || 'Your application was rejected. Review feedback to resubmit.',
        read: false,
      },
      SUSPENDED: {
        title: 'Store Suspended Due to Overdue Dues',
        message: persona.adminFeedback || 'Store paused pending settlement dues.',
        read: false,
      },
    };
    const storeNotice = notifyMap[approvalStatus];
    if (storeNotice) {
      writer.set(db.collection('user_notifications').doc(`seed_notif_store_${persona.key}`), {
        uid,
        title: storeNotice.title,
        message: storeNotice.message,
        category: 'store_approval',
        referenceId: uid,
        actionHref: '/en/vendor/dashboard',
        read: storeNotice.read,
        isTestData: true,
        seedBatch: SEED_BATCH_TAG,
        createdAt: nowIso,
      });
      notificationsCount++;
    }

    // Seed Store Items around minProductsBeforeSubmission
    const targetCount =
      persona.productTargetMode === 'zero'
        ? 0
        : persona.productTargetMode === 'one'
          ? 1
          : persona.productTargetMode === 'min_minus_one'
            ? Math.max(1, cfg.minProductsBeforeSubmission - 1)
            : persona.productTargetMode === 'exact_min'
              ? cfg.minProductsBeforeSubmission
              : persona.productTargetMode === 'above_min'
                ? cfg.minProductsBeforeSubmission + 3
                : persona.productTargetMode === 'custom_rich'
                  ? Math.max(cfg.minProductsBeforeSubmission + 5, 15)
                  : Math.max(cfg.minProductsBeforeSubmission + 2, 12);

    const storeItemsForOrders: NonNullable<(typeof approvedStoreSeeds)[number]['itemIds']> = [];

    for (let i = 0; i < targetCount; i++) {
      const m = activeMastersForStores[i % activeMastersForStores.length];
      const imgs = buildImagesForMode(m.id, m.imageMode, m.categoryId);
      const itemDocId = `${uid}_${m.id}_n${i + 1}`;
      const isZeroStock = persona.key === 'approved_kirana' && i === 1;
      const isLowStock = (persona.key === 'approved_kirana' || persona.key === 'approved_dairy') && i === 2;
      const isHighStock = i === 0;
      const stockQty = isZeroStock ? 0 : isLowStock ? 3 : isHighStock ? 180 : 28 + (i % 15);
      const sellingPrice = Math.max(10, m.sellingPrice - (i % 3) * 2);

      let itemStatus: SellerProductStatus = 'APPROVED';
      let moderationNote = '';
      if (approvalStatus === 'REJECTED') itemStatus = 'REJECTED';
      else if (approvalStatus === 'CHANGES_REQUESTED' && i < 2) {
        itemStatus = 'CHANGES_REQUESTED';
        moderationNote = 'Verify pack weight and add clear front-pack photo.';
      } else if (persona.productTargetMode === 'above_min' && i >= targetCount - 2) {
        itemStatus = 'DRAFT';
      } else if (approvalStatus === 'SUBMITTED' || approvalStatus === 'UNDER_REVIEW') {
        itemStatus = 'PENDING_APPROVAL';
      } else if (persona.key === 'moderation_edge' && i === 0) {
        itemStatus = 'PENDING_APPROVAL';
      } else if (persona.key === 'moderation_edge' && i === 1) {
        itemStatus = 'REJECTED';
        moderationNote = 'Duplicate product title with conflicting pack weight.';
      }

      const itemPayload = {
        storeId: uid,
        ownerUid: uid,
        cityId: 'shiggaon',
        masterItemId: m.id,
        categoryId: m.categoryId,
        subcategory: m.subcategory,
        brand: m.brand,
        description: m.description,
        barcode: m.barcode,
        attributes: m.attributes,
        name: { en: m.nameEn, kn: m.nameKn },
        unit: m.unit,
        ...(m.variantGroupId ? { variantGroupId: m.variantGroupId } : {}),
        ...(m.variantLabel ? { variantLabel: m.variantLabel } : {}),
        imageUrl: imgs.imageUrl,
        images: imgs.images,
        searchTokens: [m.nameEn, m.nameKn, m.brand, m.unit, m.categoryId]
          .join(' ')
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean),
        mrp: m.mrp,
        sellingPrice,
        stockQty,
        isAvailable: stockQty > 0 && itemStatus === 'APPROVED',
        status: itemStatus,
        skuSyncStatus: 'MASTER_LINKED' as SkuSyncStatus,
        isSellerCreated: false,
        moderationNote,
        searchBoostWeight: approvalStatus === 'APPROVED' ? 2 : 1,
        isTestData: true,
        seedBatch: SEED_BATCH_TAG,
        createdAt: twoDaysAgoIso,
        updatedAt: nowIso,
      };

      writer.set(db.collection('store_items').doc(itemDocId), itemPayload);
      storeItemsCount++;

      if (approvalStatus === 'APPROVED' && itemPayload.isAvailable && stockQty > 5) {
        storeItemsForOrders.push({
          storeItemId: itemDocId,
          masterItemId: m.id,
          name: { en: m.nameEn, kn: m.nameKn },
          unit: m.unit,
          sellingPrice,
          categoryId: m.categoryId,
        });
      }
    }

    // Seed seller-created Custom SKUs & SKU Review Queue scenarios on approved_kirana & moderation_edge
    if (persona.key === 'approved_kirana' || persona.key === 'moderation_edge') {
      const customCases: Array<{
        slug: string;
        nameEn: string;
        nameKn: string;
        brand: string;
        categoryId: string;
        unit: string;
        barcode: string;
        mrp: number;
        sellingPrice: number;
        stockQty: number;
        sellerSku: string;
        subStatus: 'PENDING_REVIEW' | 'MATCHED_EXISTING' | 'APPROVED_NEW_MASTER' | 'REJECTED';
        itemStatus: SellerProductStatus;
        skuSyncStatus: SkuSyncStatus;
        matchedMasterItemId?: string;
        images: string[];
        attributes: Record<string, string>;
        note?: string;
      }> =
        persona.key === 'approved_kirana'
          ? [
              {
                slug: 'custom-haveri-jaggery-powder',
                nameEn: 'Haveri Organic Jaggery Powder',
                nameKn: 'ಹಾವೇರಿ ಸಾವಯವ ಬೆಲ್ಲದ ಪುಡಿ',
                brand: 'MalnadFarms',
                categoryId: 'spices-masalas',
                unit: '500 g',
                barcode: '8909991100012',
                mrp: 85,
                sellingPrice: 74,
                stockQty: 22,
                sellerSku: 'KIR-JAG-500',
                subStatus: 'PENDING_REVIEW',
                itemStatus: 'PENDING_APPROVAL',
                skuSyncStatus: 'NEW_SKU_PENDING_REVIEW',
                images: ['/assets/illustrations/categories/groceries.svg'],
                attributes: { weight: '500 g', color: 'Golden Brown', material: 'Kraft pouch' },
              },
              {
                slug: 'custom-coldpress-sesame-oil-synced',
                nameEn: 'Chekko Cold Pressed Sesame Oil',
                nameKn: 'ಗಾಣದ ಎಳ್ಳೆಣ್ಣೆ',
                brand: 'HyloHarvest',
                categoryId: 'oils-ghee',
                unit: '500 ml',
                barcode: '8909991100029',
                mrp: 240,
                sellingPrice: 215,
                stockQty: 14,
                sellerSku: 'KIR-SES-500',
                subStatus: 'APPROVED_NEW_MASTER',
                itemStatus: 'APPROVED',
                skuSyncStatus: 'APPROVED_AS_MASTER',
                matchedMasterItemId: 'seed-master-sunpure-oil-1l',
                images: ['/assets/illustrations/categories/oils-ghee.svg'],
                attributes: { weight: '500 ml', material: 'Glass bottle' },
              },
            ]
          : [
              {
                slug: 'custom-match-tata-toor-dal',
                nameEn: 'Tata Sampann Unpolished Toor Dal Pack',
                nameKn: 'ಟಾಟಾ ತೊಗರಿ ಬೇಳೆ',
                brand: 'Tata Sampann',
                categoryId: 'dals-pulses',
                unit: '1 kg',
                barcode: '8904043901015', // Exact barcode match -> high suggestion score!
                mrp: 195,
                sellingPrice: 169,
                stockQty: 40,
                sellerSku: 'MOD-MATCH-DAL',
                subStatus: 'PENDING_REVIEW',
                itemStatus: 'PENDING_APPROVAL',
                skuSyncStatus: 'NEW_SKU_PENDING_REVIEW',
                images: ['/assets/illustrations/categories/dals-pulses.svg'],
                attributes: { weight: '1 kg', color: 'Yellow' },
              },
              {
                slug: 'custom-genuinely-new-millet-mix',
                nameEn: 'Shiggaon Heritage 9-Millet Health Mix',
                nameKn: 'ಶಿಗ್ಗಾಂವ್ ಸಿರಿಧಾನ್ಯ ಮಿಕ್ಸ್',
                brand: 'SiridhanyaCo',
                categoryId: 'rice-atta-grains',
                unit: '500 g',
                barcode: '8908882200501',
                mrp: 180,
                sellingPrice: 155,
                stockQty: 18,
                sellerSku: 'MOD-MILLET-500',
                subStatus: 'PENDING_REVIEW',
                itemStatus: 'PENDING_APPROVAL',
                skuSyncStatus: 'NEW_SKU_PENDING_REVIEW',
                images: ['/assets/illustrations/categories/rice-atta-grains.svg', '/icon-192.png'],
                attributes: { weight: '500 g', material: 'Foil zip pouch', size: '500 g' },
              },
              {
                slug: 'custom-similar-sona-aged',
                nameEn: 'HyloHarvest Sona Masoori Raw Rice (2-Yr Vintage)',
                nameKn: 'ಹಳೆಯ ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
                brand: 'HyloHarvest',
                categoryId: 'rice-atta-grains',
                unit: '5 kg',
                barcode: '8908882200599',
                mrp: 410,
                sellingPrice: 365,
                stockQty: 12,
                sellerSku: 'MOD-RICE-VINT',
                subStatus: 'PENDING_REVIEW',
                itemStatus: 'PENDING_APPROVAL',
                skuSyncStatus: 'NEW_SKU_PENDING_REVIEW',
                images: ['/assets/illustrations/categories/rice-atta-grains.svg'],
                attributes: { weight: '5 kg', size: '24-month aged', color: 'White' },
              },
              {
                slug: 'custom-incomplete-sku',
                nameEn: 'Loose Masala Jar',
                nameKn: 'ಮಸಾಲೆ ಜಾರ್',
                brand: '',
                categoryId: '',
                unit: '200 g',
                barcode: '',
                mrp: 90,
                sellingPrice: 80,
                stockQty: 6,
                sellerSku: 'MOD-INCOMP-01',
                subStatus: 'PENDING_REVIEW',
                itemStatus: 'PENDING_APPROVAL',
                skuSyncStatus: 'NEW_SKU_PENDING_REVIEW',
                images: [],
                attributes: {},
                note: 'Incomplete brand, missing category and images for validation testing.',
              },
            ];

      for (const cs of customCases) {
        const customDocId = `${uid}_${cs.slug}`;
        const primaryImg = cs.images[0] || '/assets/placeholders/products/default-product.svg';

        writer.set(db.collection('store_items').doc(customDocId), {
          storeId: uid,
          ownerUid: uid,
          cityId: 'shiggaon',
          masterItemId: cs.matchedMasterItemId || cs.slug,
          categoryId: cs.categoryId || 'spices-masalas',
          brand: cs.brand,
          sellerSku: cs.sellerSku,
          barcode: cs.barcode,
          attributes: cs.attributes,
          name: { en: cs.nameEn, kn: cs.nameKn },
          unit: cs.unit,
          imageUrl: cs.images.length > 0 ? primaryImg : '',
          images: cs.images,
          searchTokens: [cs.nameEn, cs.brand, cs.sellerSku, cs.barcode].filter(Boolean).join(' ').toLowerCase().split(/\s+/),
          mrp: cs.mrp,
          sellingPrice: cs.sellingPrice,
          stockQty: cs.stockQty,
          isAvailable: cs.itemStatus === 'APPROVED' && cs.stockQty > 0,
          status: cs.itemStatus,
          skuSyncStatus: cs.skuSyncStatus,
          isSellerCreated: true,
          moderationNote: cs.note || '',
          searchBoostWeight: 1,
          isTestData: true,
          seedBatch: SEED_BATCH_TAG,
          createdAt: yesterdayIso,
          updatedAt: nowIso,
        });
        storeItemsCount++;

        writer.set(db.collection('seller_sku_submissions').doc(customDocId), {
          id: customDocId,
          storeId: uid,
          ownerUid: uid,
          ownerEmail: persona.email,
          storeName: persona.storeNameEn,
          storeItemId: customDocId,
          sellerSku: cs.sellerSku,
          barcode: cs.barcode,
          name: { en: cs.nameEn, kn: cs.nameKn },
          brand: cs.brand,
          categoryId: cs.categoryId,
          unit: cs.unit,
          attributes: cs.attributes,
          mrp: cs.mrp,
          sellingPrice: cs.sellingPrice,
          images: cs.images,
          status: cs.subStatus,
          ...(cs.matchedMasterItemId ? { matchedMasterItemId: cs.matchedMasterItemId } : {}),
          ...(cs.note ? { moderationNote: cs.note } : {}),
          isTestData: true,
          seedBatch: SEED_BATCH_TAG,
          createdAt: yesterdayIso,
          updatedAt: nowIso,
        });
        skuSubmissionsCount++;
      }

      if (persona.key === 'approved_kirana') {
        // Seed low-stock, out-of-stock, product-approved, product-rejected, and SKU notifications
        const kiranaNotifs = [
          {
            id: 'seed_notif_kirana_lowstock',
            title: 'Low Stock Warning: Sunpure Oil',
            message: 'Only 3 unit(s) remaining on your shelf. Restock soon to avoid stockout.',
            category: 'orders',
          },
          {
            id: 'seed_notif_kirana_outofstock',
            title: 'Out of Stock Alert: Sona Masoori 5 kg',
            message: 'Stock reached 0 units and item was marked temporarily unavailable.',
            category: 'orders',
          },
          {
            id: 'seed_notif_kirana_skusync',
            title: DEFAULT_PLATFORM_SETTINGS.notificationTemplates.skuApprovedTitle,
            message: 'Chekko Cold Pressed Sesame Oil was approved and synced to Master Catalogue.',
            category: 'sku_sync',
          },
          {
            id: 'seed_notif_kirana_neworder',
            title: 'New Order Received (#SEED-ORD-1)',
            message: 'Customer Ravi Patil placed a Store Delivery order worth INR 485.',
            category: 'orders',
          },
        ];
        for (const kn of kiranaNotifs) {
          writer.set(db.collection('user_notifications').doc(kn.id), {
            uid,
            title: kn.title,
            message: kn.message,
            category: kn.category,
            referenceId: uid,
            actionHref: '/en/vendor/dashboard',
            read: false,
            isTestData: true,
            seedBatch: SEED_BATCH_TAG,
            createdAt: nowIso,
          });
          notificationsCount++;
        }

        writer.set(db.collection('sku_sync_audit_logs').doc('seed_sku_audit_1'), {
          submissionId: `${uid}_custom-coldpress-sesame-oil-synced`,
          action: 'APPROVE_NEW_MASTER',
          storeId: uid,
          ownerUid: uid,
          masterItemId: 'seed-master-sunpure-oil-1l',
          systemSku: 'HYLO-SKU-SES-500',
          actorUid: adminUids.moderation_admin || 'seed_admin_moderation',
          actorEmail: 'admin.moderation.test@hylodirect.in',
          isTestData: true,
          seedBatch: SEED_BATCH_TAG,
          createdAt: yesterdayIso,
        });
        auditLogsCount++;
      }
    }

    if (approvalStatus === 'APPROVED' && storeItemsForOrders.length >= 2) {
      approvedStoreSeeds.push({
        uid,
        nameEn: persona.storeNameEn || 'Store',
        nameKn: persona.storeNameKn || 'ಅಂಗಡಿ',
        upiId,
        itemIds: storeItemsForOrders,
      });
    }
  }

  // 6. Orders, Reviews & Metrics across Approved Stores
  let ordersCount = 0;
  let reviewsCount = 0;
  const orderStatuses = ['PENDING_ACCEPTANCE', 'PREPARING', 'DELIVERED', 'CANCELLED', 'DELIVERED', 'OUT_FOR_DELIVERY'] as const;

  for (let stIdx = 0; stIdx < approvedStoreSeeds.length; stIdx++) {
    const storeSeed = approvedStoreSeeds[stIdx];
    for (let oIdx = 0; oIdx < cfg.ordersPerApprovedStore; oIdx++) {
      const custIdx = (stIdx + oIdx) % customerUids.length;
      const cust = CUSTOMER_SEED_SPECS[custIdx];
      const cUid = customerUids[custIdx];
      const status = orderStatuses[oIdx % orderStatuses.length];
      const orderTimeMs = nowMs - (oIdx % 7) * 86400000 - oIdx * 3600000;
      const createdAt = new Date(orderTimeMs).toISOString();
      const first = storeSeed.itemIds[0];
      const second = storeSeed.itemIds[1 % storeSeed.itemIds.length];
      const lineItems = [
        {
          storeItemId: first.storeItemId,
          masterItemId: first.masterItemId,
          categoryId: first.categoryId,
          name: first.name,
          unit: first.unit,
          qty: 2,
          unitPrice: first.sellingPrice,
          lineTotal: first.sellingPrice * 2,
        },
        ...(second.storeItemId !== first.storeItemId
          ? [
              {
                storeItemId: second.storeItemId,
                masterItemId: second.masterItemId,
                categoryId: second.categoryId,
                name: second.name,
                unit: second.unit,
                qty: 1,
                unitPrice: second.sellingPrice,
                lineTotal: second.sellingPrice,
              },
            ]
          : []),
      ];

      const itemsSubtotal = lineItems.reduce((acc, li) => acc + li.lineTotal, 0);
      const deliveryFee = itemsSubtotal >= 249 ? 0 : 20;
      const discountAmount = oIdx === 0 && itemsSubtotal >= 100 ? 50 : 0;
      const grandTotal = Math.max(1, itemsSubtotal + deliveryFee - discountAmount);
      const orderId = `seed_order_${stIdx + 1}_${oIdx + 1}`;

      writer.set(db.collection('orders').doc(orderId), {
        id: orderId,
        customerUid: cUid,
        customerEmail: cust.email,
        customerName: cust.name,
        customerPhone: cust.phone,
        deliveryAddress: cust.addressLine,
        pincode: cust.pincode,
        storeId: storeSeed.uid,
        storeOwnerUid: storeSeed.uid,
        storeName: { en: storeSeed.nameEn, kn: storeSeed.nameKn },
        storeUpiId: storeSeed.upiId,
        cityId: 'shiggaon',
        fulfillmentMode: oIdx % 3 === 0 ? 'SELF_PICKUP' : 'STORE_DELIVERY',
        items: lineItems,
        itemsSubtotal,
        deliveryFee: oIdx % 3 === 0 ? 0 : deliveryFee,
        deliveryFeeOwner: oIdx % 3 === 0 ? 'NONE' : 'STORE',
        ...(discountAmount > 0 ? { couponCode: 'TEST50', discountAmount } : {}),
        grandTotal,
        status,
        paymentStatus: status === 'DELIVERED' ? 'PAID_CONFIRMED' : status === 'CANCELLED' ? 'AUTO_CANCELLED' : 'PENDING_STORE_ACCEPTANCE',
        acceptDeadlineAt: new Date(nowMs + 20 * 60000).toISOString(),
        autoCancelMinutes: 20,
        pickupCode: oIdx % 3 === 0 ? `4${stIdx}${oIdx}9` : null,
        isLockedForEdit: status !== 'PENDING_ACCEPTANCE',
        isLockedForCancel: status === 'DELIVERED',
        isTestData: true,
        seedBatch: SEED_BATCH_TAG,
        createdAt,
        updatedAt: nowIso,
      });
      ordersCount++;
    }

    // Seed verified review & telemetry for storefront badges
    const featuredItem = storeSeed.itemIds[0];
    writer.set(db.collection('product_metrics').doc(featuredItem.storeItemId), {
      viewCount: 140 + stIdx * 25,
      cartAddCount: 38 + stIdx * 8,
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      updatedAt: nowIso,
    });
    writer.set(db.collection('product_reviews').doc(`seed_review_${stIdx + 1}`), {
      storeItemId: featuredItem.storeItemId,
      storeId: storeSeed.uid,
      customerUid: customerUids[0],
      customerName: CUSTOMER_SEED_SPECS[0].name,
      rating: 5,
      comment: 'Fresh quality and super-fast delivery in Shiggaon!',
      status: 'approved',
      isTestData: true,
      seedBatch: SEED_BATCH_TAG,
      createdAt: yesterdayIso,
    });
    reviewsCount++;
  }

  // 7. Promotional Offers (TEST50 Customer + 0% Commission Seller Banner)
  writer.set(db.collection('promotional_offers').doc('test_offer_customer_50'), {
    campaignName: 'Test Customer ₹50 Off',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    status: 'live',
    priority: 100,
    displayOrder: 1,
    isFallback: false,
    offerType: 'discount',
    themeColor: '#1E3A8A',
    copy: {
      title: { en: 'Flat ₹50 OFF', kn: 'ಆರ್ಡರ್‌ನಲ್ಲಿ ₹50 ರಿಯಾಯಿತಿ' },
      subtitle: { en: 'On orders above ₹100 in Shiggaon', kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ₹100 ಮೇಲ್ಪಟ್ಟ ಆರ್ಡರ್‌ಗೆ' },
      badge: { en: 'Test Offer', kn: 'ಟೆಸ್ಟ್ ಆಫರ್' },
      ctaLabel: { en: 'Shop Now', kn: 'ಈಗ ಖರೀದಿಸಿ' },
    },
    cta: { destinationType: 'route', destinationValue: '/' },
    media: { url: '', type: 'image', altText: 'Flat 50 rupees off', aspectRatio: '16:9' },
    coupon: {
      code: 'TEST50',
      discountType: 'flat',
      discountValue: 50,
      minOrderValue: 100,
      maxRedemptions: 500,
      redemptionCount: 0,
      perUserLimit: 10,
      newUserOnly: false,
    },
    targeting: { userSegment: 'all', cityId: 'shiggaon', pincodes: ['581205'], storeOwnerStatuses: [] },
    schedule: { startAt: twoDaysAgoIso, endAt: endOfferIso, timezone: 'Asia/Kolkata' },
    isTestData: true,
    seedBatch: SEED_BATCH_TAG,
    createdBy: options.actorUid || 'seed_admin_super',
    updatedBy: options.actorUid || 'seed_admin_super',
    approvedBy: options.actorUid || 'seed_admin_super',
    createdAt: twoDaysAgoIso,
    updatedAt: nowIso,
  });

  writer.set(db.collection('public_promotional_offers').doc('test_offer_customer_50'), {
    campaignId: 'test_offer_customer_50',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    status: 'live',
    priority: 100,
    displayOrder: 1,
    isFallback: false,
    themeColor: '#1E3A8A',
    copy: {
      title: { en: 'Flat ₹50 OFF', kn: 'ಆರ್ಡರ್‌ನಲ್ಲಿ ₹50 ರಿಯಾಯಿತಿ' },
      subtitle: { en: 'On orders above ₹100 in Shiggaon', kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ₹100 ಮೇಲ್ಪಟ್ಟ ಆರ್ಡರ್‌ಗೆ' },
      badge: { en: 'Test Offer', kn: 'ಟೆಸ್ಟ್ ಆಫರ್' },
      ctaLabel: { en: 'Shop Now', kn: 'ಈಗ ಖರೀದಿಸಿ' },
    },
    cta: { destinationType: 'route', destinationValue: '/' },
    media: { url: '', type: 'image', altText: 'Flat 50 rupees off', aspectRatio: '16:9' },
    couponCode: 'TEST50',
    pincodes: ['581205'],
    storeOwnerStatuses: [],
    startAt: twoDaysAgoIso,
    endAt: endOfferIso,
    isTestData: true,
    seedBatch: SEED_BATCH_TAG,
    updatedAt: nowIso,
  });

  writer.set(db.collection('promotional_offers').doc('test_offer_vendor_zero'), {
    campaignName: 'Test Store Owner 0% Commission',
    audience: 'store_owner',
    placements: ['store_owner_landing_carousel', 'store_owner_dashboard_banner'],
    status: 'live',
    priority: 100,
    displayOrder: 1,
    isFallback: false,
    offerType: 'commission_waiver',
    themeColor: '#F59E0B',
    copy: {
      title: { en: '0% Commission for 30 Days', kn: '30 ದಿನಗಳವರೆಗೆ 0% ಕಮಿಷನ್' },
      subtitle: { en: 'Grow your Shiggaon shop online with zero fees', kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಬೆಳೆಸಿ' },
      badge: { en: 'Partner Perk', kn: 'ಪಾರ್ಟ್ನರ್ ಕೊಡುಗೆ' },
      ctaLabel: { en: 'View Dashboard', kn: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ನೋಡಿ' },
    },
    cta: { destinationType: 'route', destinationValue: '/vendor/dashboard' },
    media: { url: '', type: 'image', altText: 'Zero commission', aspectRatio: '16:9' },
    coupon: { discountType: 'flat', discountValue: 0, minOrderValue: 0, redemptionCount: 0, perUserLimit: 1, newUserOnly: false },
    targeting: { userSegment: 'all', cityId: 'shiggaon', pincodes: ['581205'], storeOwnerStatuses: [] },
    schedule: { startAt: twoDaysAgoIso, endAt: endOfferIso, timezone: 'Asia/Kolkata' },
    isTestData: true,
    seedBatch: SEED_BATCH_TAG,
    createdBy: options.actorUid || 'seed_admin_super',
    updatedBy: options.actorUid || 'seed_admin_super',
    approvedBy: options.actorUid || 'seed_admin_super',
    createdAt: twoDaysAgoIso,
    updatedAt: nowIso,
  });

  writer.set(db.collection('public_promotional_offers').doc('test_offer_vendor_zero'), {
    campaignId: 'test_offer_vendor_zero',
    audience: 'store_owner',
    placements: ['store_owner_landing_carousel', 'store_owner_dashboard_banner'],
    status: 'live',
    priority: 100,
    displayOrder: 1,
    isFallback: false,
    themeColor: '#F59E0B',
    copy: {
      title: { en: '0% Commission for 30 Days', kn: '30 ದಿನಗಳವರೆಗೆ 0% ಕಮಿಷನ್' },
      subtitle: { en: 'Grow your Shiggaon shop online with zero fees', kn: 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಬೆಳೆಸಿ' },
      badge: { en: 'Partner Perk', kn: 'ಪಾರ್ಟ್ನರ್ ಕೊಡುಗೆ' },
      ctaLabel: { en: 'View Dashboard', kn: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ನೋಡಿ' },
    },
    cta: { destinationType: 'route', destinationValue: '/vendor/dashboard' },
    media: { url: '', type: 'image', altText: 'Zero commission', aspectRatio: '16:9' },
    couponCode: null,
    pincodes: ['581205'],
    storeOwnerStatuses: [],
    startAt: twoDaysAgoIso,
    endAt: endOfferIso,
    isTestData: true,
    seedBatch: SEED_BATCH_TAG,
    updatedAt: nowIso,
  });

  await writer.flushAll();

  return {
    ok: true,
    action: 'seed',
    dryRun: cfg.dryRun,
    preset: cfg.preset,
    environment,
    counts: {
      admins: ADMIN_SEED_SPECS.length,
      customers: CUSTOMER_SEED_SPECS.length,
      storeOwners: allPersonas.length,
      stores: storesCount,
      masterItems: allMasterSpecs.length,
      storeItems: storeItemsCount,
      skuSubmissions: skuSubmissionsCount,
      orders: ordersCount,
      notifications: notificationsCount,
      auditLogs: auditLogsCount,
      offers: 2,
      reviews: reviewsCount,
    },
    minProductsBeforeSubmission: cfg.minProductsBeforeSubmission,
    credentials,
  };
}

const WIPE_COLLECTIONS = [
  'stores',
  'store_items',
  'master_items',
  'seller_sku_submissions',
  'seller_onboarding',
  'orders',
  'user_notifications',
  'admin_audit_logs',
  'sku_sync_audit_logs',
  'platform_settings_audit_logs',
  'verification_audit_logs',
  'promotional_offers',
  'public_promotional_offers',
  'product_reviews',
  'product_metrics',
] as const;

export async function wipeComprehensiveTestData(options: WipeRunOptions = {}): Promise<WipeRunResult> {
  const environment = assertNonProductionEnvironment();
  const db = adminDb;
  const auth = adminAuth;
  const dryRun = Boolean(options.dryRun);

  const deletedDocsByCollection: Record<string, number> = {};
  let totalDeletedDocs = 0;

  async function deleteRefs(refs: DocumentReference[]): Promise<void> {
    if (dryRun || refs.length === 0) return;
    const CHUNK_SIZE = 400;
    for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
      const batch = db.batch();
      for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  }

  for (const col of WIPE_COLLECTIONS) {
    let colCount = 0;
    let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
    while (true) {
      let q = db.collection(col).where('isTestData', '==', true).limit(50);
      if (lastDoc) q = q.startAfter(lastDoc);
      const snap = await q.get();
      if (snap.empty) break;
      colCount += snap.size;
      totalDeletedDocs += snap.size;
      lastDoc = snap.docs[snap.docs.length - 1];
      await deleteRefs(snap.docs.map((d) => d.ref));
      if (snap.size < 50) break;
    }
    deletedDocsByCollection[col] = colCount;
  }

  // Delete synthetic user profiles + their addresses subcollections via cursor pages
  let addressDeletes = 0;
  let userDeletes = 0;
  let lastUserDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  while (true) {
    let uQuery = db.collection('users').where('isTestData', '==', true).limit(50);
    if (lastUserDoc) uQuery = uQuery.startAfter(lastUserDoc);
    const usersSnap = await uQuery.get();
    if (usersSnap.empty) break;
    for (const uDoc of usersSnap.docs) {
      const addrSnap = await uDoc.ref.collection('addresses').where('isTestData', '==', true).limit(50).get();
      addressDeletes += addrSnap.size;
      await deleteRefs(addrSnap.docs.map((a) => a.ref));
    }
    userDeletes += usersSnap.size;
    lastUserDoc = usersSnap.docs[usersSnap.docs.length - 1];
    await deleteRefs(usersSnap.docs.map((d) => d.ref));
    if (usersSnap.size < 50) break;
  }
  deletedDocsByCollection['users_addresses'] = addressDeletes;
  deletedDocsByCollection['users'] = userDeletes;
  totalDeletedDocs += addressDeletes + userDeletes;

  let deletedAuthUsers = 0;
  if (options.includeAuthUsers) {
    const allTestEmails = [
      ...ADMIN_SEED_SPECS.map((a) => a.email),
      ...CUSTOMER_SEED_SPECS.map((c) => c.email),
      ...STORE_OWNER_PERSONAS.map((s) => s.email),
      ...buildExtraApprovedPersonas(20).map((s) => s.email),
    ];
    for (const email of allTestEmails) {
      if (!email.endsWith('.test@hylodirect.in')) continue;
      try {
        const rec = await auth.getUserByEmail(email);
        if (!dryRun) {
          await auth.deleteUser(rec.uid);
        }
        deletedAuthUsers++;
      } catch {
        // user doesn't exist in Auth
      }
    }
  }

  return {
    ok: true,
    action: 'wipe',
    dryRun,
    environment,
    deletedDocsByCollection,
    totalDeletedDocs,
    deletedAuthUsers,
  };
}
