import 'server-only';

/**
 * Built-in static dictionary for common HyloDirect commerce, plan,
 * category, and campaign CTA terms (zero latency, zero API cost).
 */
const STATIC_KN_DICTIONARY: Readonly<Record<string, string>> = {
  // Plans
  starter: 'ಸ್ಟಾರ್ಟರ್',
  growth: 'ಗ್ರೋತ್',
  power: 'ಪವರ್',

  // CTAs & Badges
  'shop now': 'ಈಗ ಖರೀದಿಸಿ',
  'browse stores': 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ',
  'explore offers': 'ಕೊಡುಗೆಗಳನ್ನು ನೋಡಿ',
  'view menu': 'ಮೆನು ನೋಡಿ',
  'view catalogue': 'ಕ್ಯಾಟಲಾಗ್ ನೋಡಿ',
  'view medicines': 'ಔಷಧಿಗಳನ್ನು ನೋಡಿ',
  'order now': 'ಈಗ ಆರ್ಡರ್ ಮಾಡಿ',
  'register store': 'ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ',
  'finish store setup': 'ಅಂಗಡಿ ಸೆಟಪ್ ಪೂರ್ಣಗೊಳಿಸಿ',
  'free delivery': 'ಉಚಿತ ಡೆಲಿವರಿ',
  'new user': 'ಹೊಸ ಬಳಕೆದಾರ',
  'new-user offer': 'ಹೊಸ ಬಳಕೆದಾರರ ಕೊಡುಗೆ',
  'flash deal': 'ಫ್ಲ್ಯಾಶ್ ಡೀಲ್',
  'weekend sale': 'ವಾರಾಂತ್ಯದ ಮಾರಾಟ',
  'open now': 'ಈಗ ತೆರೆದಿದೆ',
  'pickup bonus': 'ಪಿಕಪ್ ಬೋನಸ್',
  'festival offer': 'ಹಬ್ಬದ ಕೊಡುಗೆ',
  'festival special': 'ಹಬ್ಬದ ವಿಶೇಷ',
  'partner boost': 'ಪಾಲುದಾರ ಬೂಸ್ಟ್',
  'counter pickup': 'ಕೌಂಟರ್ ಪಿಕಪ್',

  // Categories
  fruits: 'ಹಣ್ಣುಗಳು',
  vegetables: 'ತರಕಾರಿಗಳು',
  'fruits & vegetables': 'ಹಣ್ಣುಗಳು ಮತ್ತು ತರಕಾರಿಗಳು',
  gifts: 'ಉಡುಗೊರೆಗಳು',
  'gifts & novelty': 'ಉಡುಗೊರೆಗಳು',
  stationery: 'ಸ್ಟೇಷನರಿ',
  books: 'ಪುಸ್ತಕಗಳು',
  'books & stationery': 'ಪುಸ್ತಕಗಳು ಮತ್ತು ಸ್ಟೇಷನರಿ',
  'bakery & sweets': 'ಬೇಕರಿ ಮತ್ತು ಸಿಹಿತಿಂಡಿಗಳು',
  bakery: 'ಬೇಕರಿ',
  sweets: 'ಸಿಹಿತಿಂಡಿಗಳು',
  'electronics & accessories': 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್ ಮತ್ತು ಸಾಮಗ್ರಿಗಳು',
  electronics: 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್',
  'groceries & kirana': 'ದಿನಸಿ ಮತ್ತು ಕಿರಾಣಿ',
  groceries: 'ದಿನಸಿ',
  kirana: 'ಕಿರಾಣಿ',
  dairy: 'ಡೈರಿ',
  'dairy & milk': 'ಡೈರಿ ಮತ್ತು ಹಾಲು',
  'tea & snacks': 'ಟೀ ಮತ್ತು ತಿಂಡಿಗಳು',
  'tiffin & snacks': 'ಟಿಫಿನ್ ಮತ್ತು ತಿಂಡಿಗಳು',
  snacks: 'ತಿಂಡಿಗಳು',
  'toys & games': 'ಆಟಿಕೆಗಳು ಮತ್ತು ಆಟಗಳು',
  'flowers & pooja': 'ಹೂವು ಮತ್ತು ಪೂಜಾ ಸಾಮಗ್ರಿ',
  'mobile & accessories': 'ಮೊಬೈಲ್ ಮತ್ತು ಸಾಮಗ್ರಿಗಳು',
  'home & kitchen': 'ಮನೆ ಮತ್ತು ಅಡುಗೆಮನೆ',
  'home & personal care': 'ಮನೆ ಮತ್ತು ವೈಯಕ್ತಿಕ ಆರೈಕೆ',
  'pet care': 'ಸಾಕುಪ್ರಾಣಿ ಆರೈಕೆ',
  'baby care': 'ಶಿಶು ಆರೈಕೆ',
  pooja: 'ಪೂಜಾ ಸಾಮಗ್ರಿ',
  'pooja items': 'ಪೂಜಾ ಸಾಮಗ್ರಿಗಳು',
  pharmacy: 'ಫಾರ್ಮಸಿ',
  hardware: 'ಹಾರ್ಡ್‌ವೇರ್',
  'noodles & pickles': 'ನೂಡಲ್ಸ್ ಮತ್ತು ಉಪ್ಪಿನಕಾಯಿ',
};

const KANNADA_RANGE_RE = /[\u0C80-\u0CFF]/;

/**
 * Checks whether a string already contains Kannada script.
 */
export function hasKannadaScript(text: string): boolean {
  return KANNADA_RANGE_RE.test(text);
}

/**
 * Fail-soft server-side English -> Kannada translator.
 * 1. Returns existing string if already Kannada or empty.
 * 2. Checks the fast built-in static commerce dictionary.
 * 3. Calls Gemini API (if GEMINI_API_KEY is set) with strict 4s timeout.
 * 4. Always falls back cleanly to the English string — never throws or blocks saves.
 */
export async function autoTranslateToKannada(text: string): Promise<string> {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (hasKannadaScript(clean)) return clean;

  const dictHit = STATIC_KN_DICTIONARY[clean.toLowerCase()];
  if (dictHit) return dictHit;

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return clean;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Translate this short Indian local-commerce UI label or headline into natural, concise Kannada. Preserve brand names, ₹ numbers, percentages, and coupon codes verbatim. Return ONLY the translated Kannada string with no quotes or explanation:\n\n${clean}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 120,
          },
        }),
      }
    );
    if (!res.ok) return clean;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const translated = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    if (!translated || translated.length > Math.max(240, clean.length * 4)) {
      return clean;
    }
    return translated.replace(/^["'`]+|["'`]+$/g, '').trim() || clean;
  } catch {
    return clean;
  }
}

/**
 * Translates a bilingual `{ en, kn? }` object in place if `kn` is missing.
 */
export async function ensureBilingualKn(
  copy: { en?: string; kn?: string } | undefined | null
): Promise<{ en: string; kn: string }> {
  const en = (copy?.en || '').trim();
  const existingKn = (copy?.kn || '').trim();
  if (!en) return { en: '', kn: existingKn };
  if (existingKn && hasKannadaScript(existingKn)) return { en, kn: existingKn };
  const kn = await autoTranslateToKannada(en);
  return { en, kn };
}
