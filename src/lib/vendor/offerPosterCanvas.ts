import QRCode from 'qrcode';
import { getReadableForegroundHex, isValidHexColor } from '@/lib/store/theme-guardrails';
import { resolveEffectivePlan } from '@/lib/plans/entitlements';
import type { StoreProfile } from '@/types/catalog';
import type { StoreItem } from '@/types/inventory';

export type PosterFormat = '9:16' | '1:1' | '16:9';
export type CanonicalPlanKey = 'starter' | 'growth' | 'power';

export interface OfferPosterCapabilities {
  planId: CanonicalPlanKey;
  maxItems: number;
  showWatermark: boolean;
}

export interface OfferPosterLabels {
  offSuffix: string;
  orderNow: string;
  scanToOrder: string;
  madeWithWatermark: string;
}

export interface OfferPosterInput {
  store: StoreProfile;
  items: StoreItem[];
  format: PosterFormat;
  locale: 'en' | 'kn';
  headline?: string;
  timeSlot?: string;
  stampBadgeText?: string;
  labels: OfferPosterLabels;
}

const FONT_FAMILY = '"Inter", "Noto Sans Kannada", system-ui, -apple-system, sans-serif';

const FORMAT_DIMENSIONS: Record<PosterFormat, { width: number; height: number }> = {
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '16:9': { width: 1280, height: 720 },
};

/**
 * Resolves canonical lowercase plan ID (`starter` | `growth` | `power`) and poster entitlements.
 */
export function getOfferPosterCapabilities(store: StoreProfile | null | undefined): OfferPosterCapabilities {
  const tier = resolveEffectivePlan(store);
  if (tier === 'POWER') {
    return { planId: 'power', maxItems: 4, showWatermark: false };
  }
  if (tier === 'GROWTH') {
    return { planId: 'growth', maxItems: 1, showWatermark: false };
  }
  return { planId: 'starter', maxItems: 1, showWatermark: true };
}

export function buildOfferPosterStoreUrl(storeId: string, locale: 'en' | 'kn'): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hylodirect.in';
  return `${origin}/${locale}/store/${encodeURIComponent(storeId)}?utm_source=wa_status`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        let clipped = word;
        while (clipped.length > 2 && ctx.measureText(`${clipped}...`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(ctx.measureText(word).width > maxWidth ? `${clipped}...` : word);
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

function discountPercent(mrp: number, sellingPrice: number): number {
  if (!Number.isFinite(mrp) || !Number.isFinite(sellingPrice) || mrp <= sellingPrice || mrp <= 0) {
    return 0;
  }
  return Math.round(((mrp - sellingPrice) / mrp) * 100);
}

function loadCorsSafeImage(url: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const trimmed = url.trim();
    if (!trimmed || trimmed.startsWith('data:') === false && !/^https?:\/\//i.test(trimmed)) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = trimmed;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  let offsetX = x;
  let offsetY = y;
  if (imgRatio > boxRatio) {
    drawW = h * imgRatio;
    offsetX = x - (drawW - w) / 2;
  } else {
    drawH = w / imgRatio;
    offsetY = y - (drawH - h) / 2;
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function drawPlaceholderTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  accentHex: string,
  titleInitial: string
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#EEF2F7');
  grad.addColorStop(1, '#E2E8F0');
  ctx.fillStyle = grad;
  ctx.fill();

  const badgeSize = Math.min(w, h) * 0.36;
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, badgeSize / 2, 0, Math.PI * 2);
  ctx.fillStyle = accentHex;
  ctx.fill();

  ctx.fillStyle = getReadableForegroundHex(accentHex);
  ctx.font = `700 ${Math.round(badgeSize * 0.48)}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleInitial || 'H', x + w / 2, y + h / 2 + 2);
  ctx.restore();
}

async function generateQrImage(url: string): Promise<HTMLImageElement | null> {
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      margin: 1,
      width: 220,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
    return await loadCorsSafeImage(dataUrl, 2000);
  } catch {
    return null;
  }
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Generates a crisp PNG WhatsApp Status / Group / Banner Offer Poster client-side.
 * Uses zero AI APIs and falls back cleanly on CORS image failures so `toBlob()` never taints.
 */
export async function renderOfferPosterBlob(input: OfferPosterInput): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Offer poster canvas requires a browser environment.');
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue with fallback fonts
    }
  }

  const { store, format, locale, stampBadgeText, labels } = input;
  const capabilities = getOfferPosterCapabilities(store);
  const selectedItems = input.items.slice(0, capabilities.maxItems);
  if (selectedItems.length === 0) {
    throw new Error('Select at least one item to generate a poster.');
  }

  const { width, height } = FORMAT_DIMENSIONS[format];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const rawAccent = store.theme?.accentHex || '';
  const accentHex = isValidHexColor(rawAccent) ? rawAccent.trim() : '#1E3A8A';
  const accentFg = getReadableForegroundHex(accentHex);
  const storeName =
    (locale === 'kn' ? store.name?.kn : store.name?.en) ||
    store.name?.en ||
    store.name?.kn ||
    'HyloDirect Store';
  const headline = (input.headline || '').trim();
  const timeSlot = (input.timeSlot || '').trim();
  const storeUrl = buildOfferPosterStoreUrl(store.id, locale);
  const displayUrl = storeUrl.replace(/^https?:\/\//i, '').split('?')[0];

  // Preload product images + QR in parallel
  const [loadedImages, qrImage] = await Promise.all([
    Promise.all(
      selectedItems.map((item) => {
        const imgUrl = item.images?.[0] || item.imageUrl || '';
        return loadCorsSafeImage(imgUrl);
      })
    ),
    generateQrImage(storeUrl),
  ]);

  // Base light canvas surface
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Header height adapts cleanly per format
  const pad = format === '16:9' ? 44 : 56;
  const headerH =
    format === '9:16'
      ? headline
        ? 360
        : 290
      : format === '1:1'
        ? headline
          ? 245
          : 195
        : headline
          ? 175
          : 145;

  // Theme gradient header band
  const headerGrad = ctx.createLinearGradient(0, 0, width, headerH);
  headerGrad.addColorStop(0, accentHex);
  headerGrad.addColorStop(1, shadeHex(accentHex, 0.72));
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, width, headerH);

  // Subtle decorative dot grid on right side of header
  ctx.save();
  ctx.fillStyle = accentFg === '#FFFFFF' ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.10)';
  for (let gx = Math.floor(width * 0.58); gx < width - 20; gx += 26) {
    for (let gy = 22; gy < headerH - 18; gy += 26) {
      ctx.beginPath();
      ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Header store name & optional time-slot pill
  ctx.fillStyle = accentFg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const headerTextMaxW = timeSlot ? width - pad * 2 - 300 : width - pad * 2;
  const storeFontSize = format === '9:16' ? 62 : format === '1:1' ? 50 : 42;
  ctx.font = `700 ${storeFontSize}px ${FONT_FAMILY}`;
  const storeLines = wrapTextLines(ctx, storeName, headerTextMaxW, 2);
  let headerY = format === '16:9' ? 30 : 48;
  for (const line of storeLines) {
    ctx.fillText(line, pad, headerY);
    headerY += Math.round(storeFontSize * 1.28);
  }

  if (timeSlot) {
    ctx.font = `700 ${format === '16:9' ? 20 : 24}px ${FONT_FAMILY}`;
    const slotW = Math.min(340, Math.ceil(ctx.measureText(timeSlot).width + 38));
    const slotH = format === '16:9' ? 42 : 50;
    const slotX = width - pad - slotW;
    const slotY = format === '16:9' ? 28 : 48;
    drawRoundedRect(ctx, slotX, slotY, slotW, slotH, slotH / 2);
    ctx.fillStyle = '#F59E0B';
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(timeSlot, slotX + slotW / 2, slotY + slotH / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  if (headline) {
    ctx.fillStyle =
      accentFg === '#FFFFFF' ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.86)';
    const headlineSize = format === '9:16' ? 38 : format === '1:1' ? 30 : 26;
    ctx.font = `600 ${headlineSize}px ${FONT_FAMILY}`;
    const hlLines = wrapTextLines(ctx, headline, width - pad * 2, 1);
    if (hlLines[0]) {
      ctx.fillText(hlLines[0], pad, Math.min(headerH - headlineSize - 24, headerY + 6));
    }
  }

  // Footer band geometry
  const footerH = format === '9:16' ? 220 : format === '1:1' ? 165 : 118;
  const contentTop = headerH + (format === '16:9' ? 24 : 36);
  const contentBottom = height - footerH - (format === '16:9' ? 20 : 28);
  const contentW = width - pad * 2;
  const contentH = Math.max(200, contentBottom - contentTop);

  // Render single-item hero or multi-item grid
  if (selectedItems.length === 1) {
    const item = selectedItems[0];
    const img = loadedImages[0];
    const itemTitle =
      (locale === 'kn' ? item.name?.kn : item.name?.en) ||
      item.name?.en ||
      item.name?.kn ||
      'Product';
    const pct = discountPercent(item.mrp, item.sellingPrice);

    drawRoundedRect(ctx, pad, contentTop, contentW, contentH, 32);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (format === '16:9') {
      // Horizontal split for 16:9
      const imgSize = contentH - 48;
      const imgX = pad + 24;
      const imgY = contentTop + 24;
      if (img) {
        drawCoverImage(ctx, img, imgX, imgY, imgSize, imgSize, 22);
      } else {
        drawPlaceholderTile(
          ctx,
          imgX,
          imgY,
          imgSize,
          imgSize,
          22,
          accentHex,
          itemTitle.slice(0, 1).toUpperCase()
        );
      }
      if (pct > 0) {
        drawRoundedRect(ctx, imgX + 16, imgY + 16, 134, 46, 23);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 22px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${pct}% ${labels.offSuffix}`, imgX + 83, imgY + 40);
      }

      const infoX = imgX + imgSize + 40;
      const infoW = contentW - imgSize - 88;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 40px ${FONT_FAMILY}`;
      const lines = wrapTextLines(ctx, itemTitle, infoW, 2);
      let iy = contentTop + 56;
      for (const line of lines) {
        ctx.fillText(line, infoX, iy);
        iy += 54;
      }
      if (item.unit) {
        ctx.fillStyle = '#64748B';
        ctx.font = `500 26px ${FONT_FAMILY}`;
        ctx.fillText(item.unit, infoX, iy + 6);
        iy += 44;
      }
      const priceY = contentTop + contentH - 110;
      ctx.fillStyle = accentHex;
      ctx.font = `700 66px ${FONT_FAMILY}`;
      const spText = formatInr(item.sellingPrice);
      ctx.fillText(spText, infoX, priceY);
      if (item.mrp > item.sellingPrice) {
        const spW = ctx.measureText(spText).width;
        const mrpText = formatInr(item.mrp);
        ctx.font = `500 32px ${FONT_FAMILY}`;
        ctx.fillStyle = '#64748B';
        const mx = infoX + spW + 24;
        const my = priceY + 26;
        ctx.fillText(mrpText, mx, my);
        const mrpW = ctx.measureText(mrpText).width;
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(mx, my + 18);
        ctx.lineTo(mx + mrpW, my + 18);
        ctx.stroke();
      }
    } else {
      // Vertical card for 9:16 and 1:1
      const imgPad = format === '9:16' ? 40 : 28;
      const maxImgH = format === '9:16' ? Math.round(contentH * 0.6) : Math.round(contentH * 0.56);
      const imgW = contentW - imgPad * 2;
      const imgX = pad + imgPad;
      const imgY = contentTop + imgPad;

      if (img) {
        drawCoverImage(ctx, img, imgX, imgY, imgW, maxImgH, 24);
      } else {
        drawPlaceholderTile(
          ctx,
          imgX,
          imgY,
          imgW,
          maxImgH,
          24,
          accentHex,
          itemTitle.slice(0, 1).toUpperCase()
        );
      }

      if (pct > 0) {
        const pillW = format === '9:16' ? 186 : 148;
        const pillH = format === '9:16' ? 62 : 50;
        drawRoundedRect(ctx, imgX + 20, imgY + 20, pillW, pillH, pillH / 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 ${format === '9:16' ? 30 : 24}px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${pct}% ${labels.offSuffix}`, imgX + 20 + pillW / 2, imgY + 20 + pillH / 2 + 1);
      }

      let iy = imgY + maxImgH + (format === '9:16' ? 42 : 24);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      const titleFont = format === '9:16' ? 52 : 36;
      ctx.font = `700 ${titleFont}px ${FONT_FAMILY}`;
      const titleLines = wrapTextLines(ctx, itemTitle, imgW, 2);
      for (const line of titleLines) {
        ctx.fillText(line, imgX, iy);
        iy += Math.round(titleFont * 1.32);
      }
      if (item.unit) {
        ctx.fillStyle = '#64748B';
        ctx.font = `500 ${format === '9:16' ? 32 : 24}px ${FONT_FAMILY}`;
        ctx.fillText(item.unit, imgX, iy + 6);
      }

      const priceFont = format === '9:16' ? 88 : 62;
      const priceY = contentTop + contentH - imgPad - priceFont - 12;
      ctx.fillStyle = accentHex;
      ctx.font = `700 ${priceFont}px ${FONT_FAMILY}`;
      const spText = formatInr(item.sellingPrice);
      ctx.fillText(spText, imgX, priceY);

      if (item.mrp > item.sellingPrice) {
        const spW = ctx.measureText(spText).width;
        const mrpFont = format === '9:16' ? 42 : 30;
        ctx.font = `500 ${mrpFont}px ${FONT_FAMILY}`;
        ctx.fillStyle = '#64748B';
        const mrpText = formatInr(item.mrp);
        const mx = imgX + spW + 26;
        const my = priceY + Math.round((priceFont - mrpFont) * 0.62);
        ctx.fillText(mrpText, mx, my);
        const mrpW = ctx.measureText(mrpText).width;
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(mx, my + Math.round(mrpFont * 0.56));
        ctx.lineTo(mx + mrpW, my + Math.round(mrpFont * 0.56));
        ctx.stroke();
      }
    }
  } else {
    // Multi-item grid (up to 4 items — `power` plan)
    const count = selectedItems.length;
    const cols = format === '16:9' ? (count === 2 ? 2 : count) : 2;
    const rows = Math.ceil(count / cols);
    const gap = format === '16:9' ? 18 : 24;
    const cellW = Math.floor((contentW - gap * (cols - 1)) / cols);
    const cellH = Math.floor((contentH - gap * (rows - 1)) / rows);

    for (let i = 0; i < count; i++) {
      const item = selectedItems[i];
      const img = loadedImages[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = pad + col * (cellW + gap);
      const cy = contentTop + row * (cellH + gap);
      const itemTitle =
        (locale === 'kn' ? item.name?.kn : item.name?.en) ||
        item.name?.en ||
        item.name?.kn ||
        'Product';
      const pct = discountPercent(item.mrp, item.sellingPrice);

      drawRoundedRect(ctx, cx, cy, cellW, cellH, 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.stroke();

      const cPad = 18;
      const innerW = cellW - cPad * 2;
      const imgH = Math.max(100, Math.round(cellH * 0.56));
      if (img) {
        drawCoverImage(ctx, img, cx + cPad, cy + cPad, innerW, imgH, 16);
      } else {
        drawPlaceholderTile(
          ctx,
          cx + cPad,
          cy + cPad,
          innerW,
          imgH,
          16,
          accentHex,
          itemTitle.slice(0, 1).toUpperCase()
        );
      }

      if (pct > 0) {
        drawRoundedRect(ctx, cx + cPad + 10, cy + cPad + 10, 110, 38, 19);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 18px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${pct}% ${labels.offSuffix}`, cx + cPad + 65, cy + cPad + 30);
      }

      let ty = cy + cPad + imgH + 16;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      const tFont = format === '16:9' ? 22 : 26;
      ctx.font = `700 ${tFont}px ${FONT_FAMILY}`;
      const tLines = wrapTextLines(ctx, itemTitle, innerW, 2);
      for (const line of tLines) {
        ctx.fillText(line, cx + cPad, ty);
        ty += Math.round(tFont * 1.28);
      }

      const py = cy + cellH - cPad - (format === '16:9' ? 34 : 44);
      ctx.fillStyle = accentHex;
      ctx.font = `700 ${format === '16:9' ? 32 : 40}px ${FONT_FAMILY}`;
      const spText = formatInr(item.sellingPrice);
      ctx.fillText(spText, cx + cPad, py);
      if (item.mrp > item.sellingPrice) {
        const spW = ctx.measureText(spText).width;
        const mFont = format === '16:9' ? 20 : 24;
        ctx.font = `500 ${mFont}px ${FONT_FAMILY}`;
        ctx.fillStyle = '#64748B';
        const mrpText = formatInr(item.mrp);
        const mx = cx + cPad + spW + 14;
        const my = py + 10;
        ctx.fillText(mrpText, mx, my);
        const mw = ctx.measureText(mrpText).width;
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mx, my + Math.round(mFont * 0.56));
        ctx.lineTo(mx + mw, my + Math.round(mFont * 0.56));
        ctx.stroke();
      }
    }
  }

  // Footer band with store link, optional QR, and starter-only watermark
  const footerY = height - footerH;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, footerY, width, footerH);

  const qrSize = format === '9:16' ? 140 : format === '1:1' ? 112 : 82;
  if (qrImage) {
    drawRoundedRect(ctx, width - pad - qrSize - 10, footerY + (footerH - qrSize) / 2 - 6, qrSize + 12, qrSize + 12, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.drawImage(qrImage, width - pad - qrSize - 4, footerY + (footerH - qrSize) / 2, qrSize, qrSize);
  }

  if (stampBadgeText && capabilities.planId === 'power') {
    const bFont = format === '16:9' ? 16 : 20;
    ctx.font = `700 ${bFont}px ${FONT_FAMILY}`;
    const bText = stampBadgeText.trim().slice(0, 36);
    const bWidth = Math.min(width - pad * 2 - qrSize - 40, ctx.measureText(bText).width + 28);
    const bx = pad;
    const by = footerY - (format === '16:9' ? 40 : 48);
    drawRoundedRect(ctx, bx, by, bWidth, format === '16:9' ? 30 : 36, 999);
    ctx.fillStyle = '#F59E0B';
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(bText, bx + 14, by + (format === '16:9' ? 15 : 18));
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#F59E0B';
  ctx.font = `700 ${format === '9:16' ? 30 : format === '1:1' ? 24 : 20}px ${FONT_FAMILY}`;
  ctx.fillText(labels.orderNow, pad, footerY + (format === '16:9' ? 20 : 34));

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 ${format === '9:16' ? 26 : format === '1:1' ? 22 : 18}px ${FONT_FAMILY}`;
  const linkMaxW = width - pad * 2 - qrSize - 36;
  const linkLines = wrapTextLines(ctx, displayUrl, linkMaxW, 1);
  if (linkLines[0]) {
    ctx.fillText(linkLines[0], pad, footerY + (format === '9:16' ? 80 : format === '1:1' ? 72 : 52));
  }

  if (capabilities.showWatermark) {
    ctx.fillStyle = 'rgba(226,232,240,0.75)';
    ctx.font = `500 ${format === '9:16' ? 22 : format === '1:1' ? 18 : 15}px ${FONT_FAMILY}`;
    ctx.fillText(
      labels.madeWithWatermark,
      pad,
      footerY + footerH - (format === '16:9' ? 30 : 48)
    );
  } else if (qrImage) {
    ctx.fillStyle = 'rgba(226,232,240,0.75)';
    ctx.font = `500 ${format === '9:16' ? 22 : format === '1:1' ? 18 : 15}px ${FONT_FAMILY}`;
    ctx.fillText(
      labels.scanToOrder,
      pad,
      footerY + footerH - (format === '16:9' ? 30 : 48)
    );
  }

  return await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not export offer poster PNG.'));
      }, 'image/png');
    } catch {
      reject(new Error('Canvas export blocked by image security policy.'));
    }
  });
}
