/**
 * Shared zero-cost deterministic parchi (handwritten grocery slip & WhatsApp text)
 * parser, PII scrubber, and Green / Yellow / Red live shelf matcher (US-24).
 */

export interface ParchLineExtracted {
  rawText: string;
  normalizedName: string;
  qty: number;
  unit: string;
}

export interface ParchiShelfCandidate {
  id: string;
  masterItemId: string;
  nameEn: string;
  nameKn: string;
  brand?: string;
  unit: string;
  sellingPrice: number;
  mrp: number;
  stockQty: number;
  inStock: boolean;
  imageUrl: string;
  categoryId?: string;
}

export type ParchiConfidence = 'green' | 'yellow' | 'red';

export interface ParchiMatchedLine {
  id: string;
  rawText: string;
  normalizedName: string;
  qty: number;
  unit: string;
  confidence: ParchiConfidence;
  score: number;
  selectedItem: ParchiShelfCandidate | null;
  alternatives: ParchiShelfCandidate[];
}

export const EXTERNAL_AI_PARCHI_PROMPT =
  'Read the attached grocery slip image carefully (it may be in English, Kannada, Hindi, or Dakhni). ' +
  'Exclude any phone numbers, names, or addresses. ' +
  'Reply ONLY with one grocery item per line in the format: Item Name - Qty Unit ' +
  '(example: Toor Dal - 1 kg). Do not add any intro, bullets, or extra commentary.';

export function buildChatGptParchiUrl(): string {
  return `https://chatgpt.com/?q=${encodeURIComponent(EXTERNAL_AI_PARCHI_PROMPT)}`;
}

const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){10,12}/g;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PIN_RE = /\b[1-8]\d{5}\b/g;
const PII_HEADER_RE =
  /^\s*(?:name|customer|phone|mob|mobile|ph|tel|call|contact|addr|address|house|flat|plot|door|street|road|landmark|near|delivery to|deliver to|send to|bill to|ಫೋನ್|ವಿಳಾಸ|ಹೆಸರು)\s*[:\-–]/i;
const CHATTER_RE =
  /^(?:sure[!.,]*|certainly[!.,]*|of course[!.,]*|here(?:'s| is| are)\b.*|below(?:\s+is|\s+are)\b.*|i (?:found|extracted|read)\b.*|hope this helps.*|let me know.*|please note.*|note:.*|grocery list[:\-]*|shopping list[:\-]*|order list[:\-]*|items?[:\-]*)$/i;

const UNIT_PATTERN =
  '(?:kg|kgs|kilo|kilos|gm|gms|g|gram|grams|ltr|ltrs|litre|litres|liter|liters|l|ml|pkt|pkts|packet|packets|pack|packs|bag|bags|box|boxes|btl|bottle|bottles|tin|can|pc|pcs|piece|pieces|nos|no|dozen|dz|bundle|bunch|ಕಿಲೋ|ಕೆಜಿ|ಗ್ರಾಂ|ಲೀ|ಲೀಟರ್|ಪ್ಯಾಕೆಟ್)';

export function stripPiiFromText(raw: string): string {
  return raw
    .replace(EMAIL_RE, ' ')
    .replace(PHONE_RE, ' ')
    .replace(PIN_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLikelyPiiLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (PII_HEADER_RE.test(trimmed)) return true;
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length >= 10 && digitsOnly.length / Math.max(1, trimmed.length) > 0.65) {
    return true;
  }
  return false;
}

export function normalizeParchiUnit(rawUnit: string): string {
  const u = rawUnit.trim().toLowerCase();
  if (!u) return '';
  if (['kg', 'kgs', 'kilo', 'kilos', 'ಕಿಲೋ', 'ಕೆಜಿ'].includes(u)) return 'kg';
  if (['g', 'gm', 'gms', 'gram', 'grams', 'ಗ್ರಾಂ'].includes(u)) return 'g';
  if (['l', 'ltr', 'ltrs', 'litre', 'litres', 'liter', 'liters', 'ಲೀ', 'ಲೀಟರ್'].includes(u)) return 'L';
  if (u === 'ml') return 'ml';
  if (['pkt', 'pkts', 'packet', 'packets', 'pack', 'packs', 'ಪ್ಯಾಕೆಟ್'].includes(u)) return 'pkt';
  if (['pc', 'pcs', 'piece', 'pieces', 'nos', 'no'].includes(u)) return 'pcs';
  if (['dozen', 'dz'].includes(u)) return 'dozen';
  if (['btl', 'bottle', 'bottles'].includes(u)) return 'btl';
  return rawUnit.trim().slice(0, 16);
}

/**
 * Forgiving ₹0 deterministic text parser for forwarded WhatsApp lists or
 * pasted output from external AI apps (ChatGPT / Gemini / Google Lens).
 */
export function parseParchiText(rawInput: string): ParchLineExtracted[] {
  if (!rawInput || typeof rawInput !== 'string') return [];

  // Strip markdown code fences
  const unfenced = rawInput.replace(/```[a-z]*\s*/gi, '\n').replace(/```/g, '\n');
  const rawLines = unfenced.split(/\r?\n|;|,(?=\s*(?:\d|[-*•]))/);
  const results: ParchLineExtracted[] = [];

  for (const original of rawLines) {
    if (results.length >= 40) break;
    let line = original.trim();
    if (!line) continue;

    // Strip bullets, checkboxes, numbering ("1.", "2)", "-", "*", "•")
    line = line
      .replace(/^[\s>*•\-–—·]+/, '')
      .replace(/^\[[ xX]?\]\s*/, '')
      .replace(/^\d{1,2}[.)]\s+/, '')
      .trim();

    if (!line || line.length < 2) continue;
    if (isLikelyPiiLine(line)) continue;
    if (CHATTER_RE.test(line)) continue;

    const scrubbed = stripPiiFromText(line);
    if (!scrubbed || scrubbed.length < 2) continue;

    let qty = 1;
    let unit = '';
    let name = scrubbed;

    // Pattern A: "Item Name - 2 kg" / "Item Name: 500g" / "Item Name 1kg"
    const dashMatch = scrubbed.match(
      new RegExp(`^(.+?)\\s*[-–—:]\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})?\\s*$`, 'i')
    );
    // Pattern B: "2 kg Toor Dal" / "500g Sugar"
    const leadQtyMatch = scrubbed.match(
      new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})\\s+(?:of\\s+)?(.+)$`, 'i')
    );
    // Pattern C: "2 x Surf Excel 500g"
    const leadTimesMatch = scrubbed.match(/^(\d{1,2})\s*[xX×]\s+(.+)$/);
    // Pattern D: "Surf Excel 500g x 2"
    const trailTimesMatch = scrubbed.match(/^(.+?)\s*[xX×]\s*(\d{1,2})\s*$/);
    // Pattern E: "Toor Dal 1 kg"
    const trailQtyUnitMatch = scrubbed.match(
      new RegExp(`^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})\\s*$`, 'i')
    );

    if (dashMatch) {
      name = dashMatch[1].trim();
      qty = Math.max(1, Math.min(99, Math.round(Number(dashMatch[2]) || 1)));
      unit = normalizeParchiUnit(dashMatch[3] || '');
    } else if (leadQtyMatch) {
      const rawNum = Number(leadQtyMatch[1]) || 1;
      const u = normalizeParchiUnit(leadQtyMatch[2] || '');
      qty = u === 'g' || u === 'ml' ? 1 : Math.max(1, Math.min(99, Math.round(rawNum)));
      unit = u === 'g' || u === 'ml' ? `${rawNum} ${u}` : u;
      name = leadQtyMatch[3].trim();
    } else if (leadTimesMatch) {
      qty = Math.max(1, Math.min(99, Number(leadTimesMatch[1]) || 1));
      name = leadTimesMatch[2].trim();
    } else if (trailTimesMatch) {
      name = trailTimesMatch[1].trim();
      qty = Math.max(1, Math.min(99, Number(trailTimesMatch[2]) || 1));
    } else if (trailQtyUnitMatch) {
      const rawNum = Number(trailQtyUnitMatch[2]) || 1;
      const u = normalizeParchiUnit(trailQtyUnitMatch[3] || '');
      qty = u === 'g' || u === 'ml' ? 1 : Math.max(1, Math.min(99, Math.round(rawNum)));
      unit = u === 'g' || u === 'ml' ? `${rawNum} ${u}` : u;
      name = trailQtyUnitMatch[1].trim();
    }

    name = name.replace(/[-–—:,]+$/, '').replace(/\s+/g, ' ').trim();
    if (!name || name.length < 2) continue;

    results.push({
      rawText: scrubbed.slice(0, 120),
      normalizedName: name.slice(0, 100),
      qty,
      unit: unit.slice(0, 20),
    });
  }

  return results;
}

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\u0C80-\u0CFF\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function scoreCandidate(line: ParchLineExtracted, item: ParchiShelfCandidate): number {
  const queryText = `${line.normalizedName} ${line.unit}`.toLowerCase().trim();
  const itemText = `${item.nameEn} ${item.nameKn} ${item.brand || ''} ${item.unit}`
    .toLowerCase()
    .trim();

  if (!queryText || !itemText) return 0;

  if (
    item.nameEn.toLowerCase().trim() === line.normalizedName.toLowerCase().trim() ||
    (item.nameKn && item.nameKn.toLowerCase().trim() === line.normalizedName.toLowerCase().trim())
  ) {
    return item.inStock ? 0.98 : 0.3;
  }

  const qTokens = tokenize(line.normalizedName);
  const iTokens = new Set(tokenize(`${item.nameEn} ${item.nameKn} ${item.brand || ''}`));
  if (qTokens.length === 0) return 0;

  let hitScore = 0;
  for (const qt of qTokens) {
    if (iTokens.has(qt)) {
      hitScore += 1;
    } else {
      for (const it of iTokens) {
        if (it.length >= 3 && (it.startsWith(qt) || qt.startsWith(it))) {
          hitScore += 0.65;
          break;
        }
      }
    }
  }

  let score = hitScore / qTokens.length;

  // Mild bonus when pack unit aligns
  if (line.unit) {
    const cleanLineUnit = line.unit.replace(/\s+/g, '').toLowerCase();
    const cleanItemUnit = item.unit.replace(/\s+/g, '').toLowerCase();
    if (cleanItemUnit && (cleanItemUnit.includes(cleanLineUnit) || cleanLineUnit.includes(cleanItemUnit))) {
      score += 0.1;
    }
  }

  // Exact substring bonus
  if (item.nameEn.toLowerCase().includes(line.normalizedName.toLowerCase())) {
    score = Math.max(score, 0.8);
  }

  // OOS items cannot auto-select green
  if (!item.inStock || item.stockQty <= 0) {
    return Math.min(0.35, score * 0.45);
  }

  return Math.min(1, Number(score.toFixed(3)));
}

/**
 * Matches parsed parchi lines against live shelf items into Green / Yellow / Red bands.
 */
export function matchParchiLinesToShelf(
  lines: ParchLineExtracted[],
  shelfItems: ParchiShelfCandidate[]
): ParchiMatchedLine[] {
  return lines.map((line, index) => {
    const scored = shelfItems
      .map((item) => ({ item, score: scoreCandidate(line, item) }))
      .filter((entry) => entry.score >= 0.25)
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    const second = scored[1];
    const id = `parchi_${index}_${line.normalizedName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`;

    if (best && best.score >= 0.72 && (!second || best.score - second.score >= 0.12)) {
      return {
        id,
        ...line,
        confidence: 'green',
        score: best.score,
        selectedItem: best.item,
        alternatives: scored.slice(0, 3).map((s) => s.item),
      };
    }

    if (best && best.score >= 0.4 && best.item.inStock && best.item.stockQty > 0) {
      return {
        id,
        ...line,
        confidence: 'yellow',
        score: best.score,
        selectedItem: best.item,
        alternatives: scored
          .filter((s) => s.item.inStock && s.item.stockQty > 0)
          .slice(0, 3)
          .map((s) => s.item),
      };
    }

    return {
      id,
      ...line,
      confidence: 'red',
      score: best ? best.score : 0,
      selectedItem: null,
      alternatives: [],
    };
  });
}

export function formatWhatsAppParchiSummary(
  matches: ParchiMatchedLine[],
  storeName: string,
  locale: 'en' | 'kn'
): string {
  const isKn = locale === 'kn';
  const matched = matches.filter((m) => m.selectedItem);
  const unmatched = matches.filter((m) => !m.selectedItem);
  let subtotal = 0;

  const lines: string[] = [
    isKn ? `*${storeName} — ಪರ್ಚಿ ಆರ್ಡರ್ ಸಾರಾಂಶ*` : `*${storeName} — Parchi Order Summary*`,
    '',
  ];

  for (const row of matched) {
    const item = row.selectedItem!;
    const lineTotal = item.sellingPrice * row.qty;
    subtotal += lineTotal;
    const itemTitle = (isKn ? item.nameKn : item.nameEn) || item.nameEn;
    lines.push(`- ${itemTitle} (${item.unit}) x ${row.qty} = Rs.${lineTotal}`);
  }

  lines.push('');
  lines.push(
    isKn
      ? `ಅಂದಾಜು ಮೊತ್ತ: *Rs.${Math.round(subtotal)}* (${matched.length} ವಸ್ತುಗಳು)`
      : `Estimated Total: *Rs.${Math.round(subtotal)}* (${matched.length} items)`
  );

  if (unmatched.length > 0) {
    lines.push('');
    lines.push(isKn ? 'ಲಭ್ಯವಿಲ್ಲದ ವಸ್ತುಗಳು:' : 'Unavailable / Needs check:');
    for (const row of unmatched) {
      lines.push(`- ${row.normalizedName}${row.unit ? ` (${row.unit})` : ''} x ${row.qty}`);
    }
  }

  return lines.join('\n');
}
