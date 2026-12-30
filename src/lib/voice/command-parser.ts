/**
 * Multi-town-neutral KN / EN / HI / Dakhni grocery phonetic & command parser (US-25).
 * Pure zero-cost deterministic helper exported for reuse by US-27 (WhatsApp Voice Order Bridge).
 */

export type VoiceLangCode = 'kn-IN' | 'en-IN' | 'hi-IN';

export type VoiceCommandIntent = 'search' | 'set_stock' | 'set_price' | 'delete';

export interface VoiceShelfItem {
  id: string;
  nameEn: string;
  nameKn: string;
  brand?: string;
  unit: string;
  sellingPrice: number;
  mrp: number;
  stockQty: number;
  isAvailable: boolean;
}

export interface ParsedVoiceCommand {
  intent: VoiceCommandIntent;
  rawTranscript: string;
  normalizedQuery: string;
  matchedItem: VoiceShelfItem | null;
  confidence: number;
  ambiguous: boolean;
  newIsAvailable?: boolean;
  newPrice?: number;
  priceSwingPercent?: number;
  requiresExtraConfirm: boolean;
}

/**
 * Multi-town-neutral phonetic & synonym map for Indian grocery terms.
 * Maps spoken Kannada, Hindi, Dakhni, and romanized spellings to canonical English search tokens.
 */
export const GROCERY_SYNONYMS: Readonly<Record<string, string>> = {
  // Pulses & staples
  'togari bele': 'toor dal',
  'togari': 'toor dal',
  'togaribele': 'toor dal',
  'tur dal': 'toor dal',
  'tuvar dal': 'toor dal',
  'arhar dal': 'toor dal',
  'hesaru bele': 'moong dal',
  'moong': 'moong dal',
  'kadale bele': 'chana dal',
  'uddina bele': 'urad dal',
  'akki': 'rice',
  'chawal': 'rice',
  'bhaat': 'rice',
  'godi': 'atta',
  'godhi': 'atta',
  'gehu': 'atta',
  'rava': 'sooji',
  'suji': 'sooji',
  'avalakki': 'poha',
  // Essentials
  'sakkare': 'sugar',
  'sakre': 'sugar',
  'cheeni': 'sugar',
  'chini': 'sugar',
  'shakkar': 'sugar',
  'bella': 'jaggery',
  'gud': 'jaggery',
  'uppu': 'salt',
  'namak': 'salt',
  'enne': 'oil',
  'tel': 'oil',
  'thuppa': 'ghee',
  'tuppa': 'ghee',
  'ghee': 'ghee',
  'haalu': 'milk',
  'halu': 'milk',
  'doodh': 'milk',
  'dudh': 'milk',
  'mosaru': 'curd',
  'dahi': 'curd',
  'majjige': 'buttermilk',
  'benne': 'butter',
  'makkhan': 'butter',
  'motte': 'egg',
  'anda': 'egg',
  'chaha': 'tea',
  'chai': 'tea',
  'kaapi': 'coffee',
  'biskut': 'biscuit',
  'sabun': 'soap',
  'detergent': 'detergent',
  // Produce & spices
  'eerulli': 'onion',
  'irulli': 'onion',
  'pyaz': 'onion',
  'kanda': 'onion',
  'aaloo': 'potato',
  'aloo': 'potato',
  'batata': 'potato',
  'bellulli': 'garlic',
  'lahsun': 'garlic',
  'shunti': 'ginger',
  'adrak': 'ginger',
  'arishina': 'turmeric',
  'haldi': 'turmeric',
  'menasu': 'chilli',
  'mirchi': 'chilli',
  'jeerige': 'jeera',
  'sasive': 'mustard',
  'rai': 'mustard',
  'dhaniya': 'coriander',
  'kothambari': 'coriander',
  // Kannada script common staples
  'ತೊಗರಿ ಬೇಳೆ': 'toor dal',
  'ಸಕ್ಕರೆ': 'sugar',
  'ಅಕ್ಕಿ': 'rice',
  'ಎಣ್ಣೆ': 'oil',
  'ಹಾಲು': 'milk',
  'ಉಪ್ಪು': 'salt',
  'ಬೆಲ್ಲ': 'jaggery',
  'ತುಪ್ಪ': 'ghee',
  'ಮೊಸರು': 'curd',
  'ಈರುಳ್ಳಿ': 'onion',
  'ಬೆಳ್ಳುಳ್ಳಿ': 'garlic',
};

const OUT_OF_STOCK_PATTERNS = [
  /\bout\s+of\s+stock\b/i,
  /\bno\s+stock\b/i,
  /\bstock\s+illa\b/i,
  /\bstock\s+khatam\b/i,
  /\bkhatam\b/i,
  /\bbandh\b/i,
  /\bsold\s+out\b/i,
  /\bunavailable\b/i,
  /\bkhali\b/i,
  /\bmugidide\b/i,
  /\billa\b/i,
  /(?:ಸ್ಟಾಕ್\s*ಇಲ್ಲ|ಮುಗಿದಿದೆ|ಖಾಲಿ|ಬಂದ್|ಲಭ್ಯವಿಲ್ಲ)/,
];

const IN_STOCK_PATTERNS = [
  /\bback\s+in\s+stock\b/i,
  /\bin\s+stock\b/i,
  /\bstock\s+ide\b/i,
  /\bstock\s+aaya\b/i,
  /\bstock\s+bandide\b/i,
  /\bavailable\b/i,
  /\bchalu\b/i,
  /(?:ಸ್ಟಾಕ್\s*ಇದೆ|ಲಭ್ಯ|ಬಂದಿದೆ|ಚಾಲು)/,
];

const DELETE_PATTERNS = [
  /\bdelete\b/i,
  /\bremove\b/i,
  /\barchive\b/i,
  /\bhatado\b/i,
  /\bnikalo\b/i,
  /\btege\b/i,
  /(?:ತೆಗೆದುಹಾಕಿ|ಅಳಿಸಿ)/,
];

const PRICE_KEYWORD_RE =
  /(?:₹|rs\.?|inr|rupees?|rupayi|rupaye|price|rate|bele|beleya|daam|ದರ|ಬೆಲೆ|ರೂಪಾಯಿ)\s*(\d+(?:\.\d{1,2})?)/i;
const TRAILING_PRICE_RE = /\s+(\d{2,5}(?:\.\d{1,2})?)\s*(?:₹|rs\.?|rupees?|rupayi|ರೂಪಾಯಿ)?$/i;
const UNIT_ONLY_RE = /\b\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|l|ltr|ml|pkt|pc|pcs)\b/gi;

const FILLER_WORDS_RE =
  /\b(?:please|make|mark|set|update|change|to|as|into|is|the|ka|ki|ke|ko|karo|madi|haaki|search|find|show|huduki)\b/gi;

export function isLargePriceSwing(oldPrice: number, newPrice: number): boolean {
  if (!Number.isFinite(oldPrice) || oldPrice <= 0 || !Number.isFinite(newPrice) || newPrice <= 0) {
    return false;
  }
  const pct = Math.abs(newPrice - oldPrice) / oldPrice;
  return pct > 0.3;
}

export function computePriceSwingPercent(oldPrice: number, newPrice: number): number {
  if (!Number.isFinite(oldPrice) || oldPrice <= 0 || !Number.isFinite(newPrice)) return 0;
  return Math.round(((newPrice - oldPrice) / oldPrice) * 100);
}

export function normalizeVoiceTranscript(raw: string): string {
  let clean = (raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  // Apply multi-word and single-word phonetic synonym replacements (longest keys first)
  const keys = Object.keys(GROCERY_SYNONYMS).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, 'gi');
    if (re.test(clean)) {
      clean = clean.replace(re, (match) => {
        const leadingSpace = match.startsWith(' ') ? ' ' : '';
        return `${leadingSpace}${GROCERY_SYNONYMS[key]}`;
      });
    }
  }
  return clean.replace(/\s+/g, ' ').trim();
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0C80-\u0CFF\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function scoreShelfItem(query: string, item: VoiceShelfItem): number {
  const qNorm = normalizeVoiceTranscript(query).toLowerCase();
  const qTokens = tokenize(qNorm);
  if (qTokens.length === 0) return 0;

  const haystack = `${item.nameEn} ${item.nameKn} ${item.brand || ''} ${item.unit}`.toLowerCase();
  if (haystack.includes(qNorm) && qNorm.length >= 3) return 0.96;

  const hTokens = new Set(tokenize(haystack));
  let hits = 0;
  for (const qt of qTokens) {
    if (hTokens.has(qt)) {
      hits += 1;
    } else {
      for (const ht of hTokens) {
        if (ht.length >= 3 && (ht.startsWith(qt) || qt.startsWith(ht))) {
          hits += 0.65;
          break;
        }
      }
    }
  }
  return Math.min(1, Number((hits / qTokens.length).toFixed(3)));
}

function findBestShelfMatch(
  query: string,
  items: VoiceShelfItem[]
): { item: VoiceShelfItem | null; confidence: number; ambiguous: boolean } {
  if (!query.trim() || items.length === 0) {
    return { item: null, confidence: 0, ambiguous: false };
  }
  const scored = items
    .map((item) => ({ item, score: scoreShelfItem(query, item) }))
    .filter((s) => s.score >= 0.35)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { item: null, confidence: 0, ambiguous: false };
  }
  const best = scored[0];
  const second = scored[1];
  const ambiguous = Boolean(
    best.score < 0.72 || (second && best.score - second.score < 0.1)
  );
  return { item: best.item, confidence: best.score, ambiguous };
}

/**
 * Deterministically parses spoken/typed seller voice commands in KN / EN / HI / Dakhni.
 */
export function parseVoiceCommand(
  rawTranscript: string,
  shelfItems: VoiceShelfItem[]
): ParsedVoiceCommand {
  const trimmed = (rawTranscript || '').replace(/\s+/g, ' ').trim();
  if (!trimmed) {
    return {
      intent: 'search',
      rawTranscript: '',
      normalizedQuery: '',
      matchedItem: null,
      confidence: 0,
      ambiguous: false,
      requiresExtraConfirm: false,
    };
  }

  let intent: VoiceCommandIntent = 'search';
  let newIsAvailable: boolean | undefined;
  let newPrice: number | undefined;
  let working = trimmed;

  if (DELETE_PATTERNS.some((re) => re.test(working))) {
    intent = 'delete';
    for (const re of DELETE_PATTERNS) working = working.replace(re, ' ');
  } else if (OUT_OF_STOCK_PATTERNS.some((re) => re.test(working))) {
    intent = 'set_stock';
    newIsAvailable = false;
    for (const re of OUT_OF_STOCK_PATTERNS) working = working.replace(re, ' ');
  } else if (IN_STOCK_PATTERNS.some((re) => re.test(working))) {
    intent = 'set_stock';
    newIsAvailable = true;
    for (const re of IN_STOCK_PATTERNS) working = working.replace(re, ' ');
  } else {
    const kwMatch = working.match(PRICE_KEYWORD_RE);
    if (kwMatch) {
      const val = Number(kwMatch[1]);
      if (Number.isFinite(val) && val > 0) {
        intent = 'set_price';
        newPrice = val;
        working = working.replace(kwMatch[0], ' ');
      }
    } else {
      // Check trailing price number after stripping unit tokens like "500g" / "1L"
      const withoutUnits = working.replace(UNIT_ONLY_RE, ' ').trim();
      const trailMatch = withoutUnits.match(TRAILING_PRICE_RE);
      if (trailMatch) {
        const val = Number(trailMatch[1]);
        if (Number.isFinite(val) && val >= 5 && val <= 99999) {
          intent = 'set_price';
          newPrice = val;
          working = working.replace(new RegExp(`\\b${trailMatch[1]}\\b\\s*$`), ' ');
        }
      }
    }
  }

  const cleanedQuery = normalizeVoiceTranscript(
    working.replace(FILLER_WORDS_RE, ' ').replace(/[-–—,.:;!?]+/g, ' ')
  );

  if (intent === 'search') {
    const match = findBestShelfMatch(cleanedQuery, shelfItems);
    return {
      intent: 'search',
      rawTranscript: trimmed,
      normalizedQuery: cleanedQuery,
      matchedItem: match.item,
      confidence: match.confidence,
      ambiguous: false,
      requiresExtraConfirm: false,
    };
  }

  const match = findBestShelfMatch(cleanedQuery, shelfItems);
  const priceSwingPercent =
    intent === 'set_price' && match.item && newPrice !== undefined
      ? computePriceSwingPercent(match.item.sellingPrice, newPrice)
      : undefined;
  const requiresExtraConfirm = Boolean(
    intent === 'delete' ||
      (intent === 'set_price' &&
        match.item &&
        newPrice !== undefined &&
        isLargePriceSwing(match.item.sellingPrice, newPrice))
  );

  return {
    intent,
    rawTranscript: trimmed,
    normalizedQuery: cleanedQuery,
    matchedItem: match.item,
    confidence: match.confidence,
    ambiguous: !match.item || match.ambiguous,
    ...(newIsAvailable !== undefined ? { newIsAvailable } : {}),
    ...(newPrice !== undefined ? { newPrice } : {}),
    ...(priceSwingPercent !== undefined ? { priceSwingPercent } : {}),
    requiresExtraConfirm,
  };
}
