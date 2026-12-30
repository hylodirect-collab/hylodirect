export interface KarnatakaTownEntry {
  townId: string;
  name: string;
  district: string;
  pinStart: number;
  pinEnd: number;
}

export const KARNATAKA_PIN_MIN = 560001;
export const KARNATAKA_PIN_MAX = 591346;

/**
 * Curated canonical Karnataka district & major taluk towns for typo-free normalization.
 * Multi-town neutral: never favors or defaults to a single pilot town.
 */
export const KARNATAKA_TOWNS: readonly KarnatakaTownEntry[] = [
  { townId: 'bengaluru', name: 'Bengaluru', district: 'Bengaluru Urban', pinStart: 560001, pinEnd: 560110 },
  { townId: 'mysuru', name: 'Mysuru', district: 'Mysuru', pinStart: 570001, pinEnd: 570034 },
  { townId: 'mangaluru', name: 'Mangaluru', district: 'Dakshina Kannada', pinStart: 575001, pinEnd: 575030 },
  { townId: 'hubballi', name: 'Hubballi', district: 'Dharwad', pinStart: 580020, pinEnd: 580032 },
  { townId: 'dharwad', name: 'Dharwad', district: 'Dharwad', pinStart: 580001, pinEnd: 580011 },
  { townId: 'belagavi', name: 'Belagavi', district: 'Belagavi', pinStart: 590001, pinEnd: 590019 },
  { townId: 'kalaburagi', name: 'Kalaburagi', district: 'Kalaburagi', pinStart: 585101, pinEnd: 585106 },
  { townId: 'davanagere', name: 'Davanagere', district: 'Davanagere', pinStart: 577001, pinEnd: 577006 },
  { townId: 'ballari', name: 'Ballari', district: 'Ballari', pinStart: 583101, pinEnd: 583105 },
  { townId: 'vijayapura', name: 'Vijayapura', district: 'Vijayapura', pinStart: 586101, pinEnd: 586109 },
  { townId: 'shivamogga', name: 'Shivamogga', district: 'Shivamogga', pinStart: 577201, pinEnd: 577205 },
  { townId: 'tumakuru', name: 'Tumakuru', district: 'Tumakuru', pinStart: 572101, pinEnd: 572106 },
  { townId: 'raichur', name: 'Raichur', district: 'Raichur', pinStart: 584101, pinEnd: 584104 },
  { townId: 'bidar', name: 'Bidar', district: 'Bidar', pinStart: 585401, pinEnd: 585403 },
  { townId: 'hospet', name: 'Hosapete', district: 'Vijayanagara', pinStart: 583201, pinEnd: 583203 },
  { townId: 'gadag', name: 'Gadag', district: 'Gadag', pinStart: 582101, pinEnd: 582103 },
  { townId: 'hassan', name: 'Hassan', district: 'Hassan', pinStart: 573201, pinEnd: 573202 },
  { townId: 'udupi', name: 'Udupi', district: 'Udupi', pinStart: 576101, pinEnd: 576107 },
  { townId: 'mandya', name: 'Mandya', district: 'Mandya', pinStart: 571401, pinEnd: 571405 },
  { townId: 'kolar', name: 'Kolar', district: 'Kolar', pinStart: 563101, pinEnd: 563102 },
  { townId: 'chikkamagaluru', name: 'Chikkamagaluru', district: 'Chikkamagaluru', pinStart: 577101, pinEnd: 577102 },
  { townId: 'chikkaballapur', name: 'Chikkaballapur', district: 'Chikkaballapur', pinStart: 562101, pinEnd: 562105 },
  { townId: 'chitradurga', name: 'Chitradurga', district: 'Chitradurga', pinStart: 577501, pinEnd: 577502 },
  { townId: 'haveri', name: 'Haveri', district: 'Haveri', pinStart: 581110, pinEnd: 581110 },
  { townId: 'ranebennur', name: 'Ranebennur', district: 'Haveri', pinStart: 581115, pinEnd: 581115 },
  { townId: 'savanur', name: 'Savanur', district: 'Haveri', pinStart: 581118, pinEnd: 581118 },
  { townId: 'hangal', name: 'Hangal', district: 'Haveri', pinStart: 581104, pinEnd: 581104 },
  { townId: 'bagalkote', name: 'Bagalkote', district: 'Bagalkote', pinStart: 587101, pinEnd: 587103 },
  { townId: 'karwar', name: 'Karwar', district: 'Uttara Kannada', pinStart: 581301, pinEnd: 581306 },
  { townId: 'sirsi', name: 'Sirsi', district: 'Uttara Kannada', pinStart: 581401, pinEnd: 581402 },
  { townId: 'yadgir', name: 'Yadgir', district: 'Yadgir', pinStart: 585201, pinEnd: 585202 },
  { townId: 'koppal', name: 'Koppal', district: 'Koppal', pinStart: 583231, pinEnd: 583232 },
  { townId: 'ramanagara', name: 'Ramanagara', district: 'Ramanagara', pinStart: 562159, pinEnd: 562160 },
  { townId: 'madikeri', name: 'Madikeri', district: 'Kodagu', pinStart: 571201, pinEnd: 571201 },
  { townId: 'chamarajanagar', name: 'Chamarajanagar', district: 'Chamarajanagar', pinStart: 571313, pinEnd: 571313 },
  { townId: 'gokak', name: 'Gokak', district: 'Belagavi', pinStart: 591307, pinEnd: 591307 },
  { townId: 'athani', name: 'Athani', district: 'Belagavi', pinStart: 591304, pinEnd: 591304 },
  { townId: 'gangavathi', name: 'Gangavathi', district: 'Koppal', pinStart: 583227, pinEnd: 583227 },
  { townId: 'bhatkal', name: 'Bhatkal', district: 'Uttara Kannada', pinStart: 581320, pinEnd: 581320 },
  { townId: 'puttur', name: 'Puttur', district: 'Dakshina Kannada', pinStart: 574201, pinEnd: 574203 },
] as const;

const ALIASES: Record<string, string> = {
  bangalore: 'bengaluru',
  mysore: 'mysuru',
  mangalore: 'mangaluru',
  hubli: 'hubballi',
  belgaum: 'belagavi',
  gulbarga: 'kalaburagi',
  bellary: 'ballari',
  bijapur: 'vijayapura',
  shimoga: 'shivamogga',
  tumkur: 'tumakuru',
  hospet: 'hospet',
  hosapete: 'hospet',
  chickmagalur: 'chikkamagaluru',
  bagalkot: 'bagalkote',
};

export function toCanonicalTownId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return ALIASES[cleaned] || cleaned;
}

export function isValidKarnatakaPin(pin: unknown): boolean {
  const digits = String(pin ?? '').replace(/\D/g, '');
  if (digits.length !== 6) return false;
  const num = Number(digits);
  return Number.isInteger(num) && num >= KARNATAKA_PIN_MIN && num <= KARNATAKA_PIN_MAX;
}

export function normalizeKarnatakaTown(input: {
  townId?: string | null;
  townName?: string | null;
  district?: string | null;
  pinCode?: string | null;
}): {
  valid: boolean;
  townId: string;
  name: string;
  district: string;
  pinCode: string;
  matchedCatalog: boolean;
} {
  const cleanPin = String(input.pinCode ?? '').replace(/\D/g, '').slice(0, 6);
  const candidateSlug = toCanonicalTownId(input.townId || input.townName || '');

  const bySlug = candidateSlug
    ? KARNATAKA_TOWNS.find((t) => t.townId === candidateSlug)
    : undefined;
  const byPin =
    !bySlug && isValidKarnatakaPin(cleanPin)
      ? KARNATAKA_TOWNS.find(
          (t) => Number(cleanPin) >= t.pinStart && Number(cleanPin) <= t.pinEnd
        )
      : undefined;

  const matched = bySlug || byPin;
  if (matched) {
    return {
      valid: true,
      townId: matched.townId,
      name: matched.name,
      district: matched.district,
      pinCode: cleanPin,
      matchedCatalog: true,
    };
  }

  const fallbackName = String(input.townName || input.townId || '').trim().slice(0, 80);
  const fallbackDistrict = String(input.district || '').trim().slice(0, 60);
  return {
    valid: Boolean(candidateSlug && candidateSlug.length >= 2 && fallbackName.length >= 2),
    townId: candidateSlug,
    name: fallbackName,
    district: fallbackDistrict,
    pinCode: cleanPin,
    matchedCatalog: false,
  };
}

export function searchKarnatakaTowns(query: string, limit = 12): KarnatakaTownEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return KARNATAKA_TOWNS.slice(0, limit);
  const aliasId = ALIASES[q];
  return KARNATAKA_TOWNS.filter(
    (t) =>
      t.townId === aliasId ||
      t.name.toLowerCase().includes(q) ||
      t.district.toLowerCase().includes(q) ||
      t.townId.includes(q)
  ).slice(0, limit);
}
