import type { PublicTownListing } from '@/lib/town-hub/types';
import { formatInrAmount, formatSalaryRange } from '@/lib/town-hub/validation';

export interface ShareCardLabels {
  verifiedStamp: string;
  sourcePrefix: string;
  partnerPrefix: string;
  perMonth: string;
  perDay: string;
  negotiable: string;
  depositPrefix: string;
  offSuffix: string;
  urgentHiring: string;
  categoryLabel: string;
}

const CANVAS_SIZE = 1080;
const PADDING = 72;
const FONT_FAMILY = '"Inter", "Noto Sans Kannada", system-ui, -apple-system, sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapLines(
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
        current = word;
        while (current.length > 3 && ctx.measureText(`${current}...`).width > maxWidth) {
          current = current.slice(0, -1);
        }
        lines.push(ctx.measureText(word).width > maxWidth ? `${current}...` : word);
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  bgColor: string,
  textColor: string,
  borderColor?: string
): number {
  ctx.font = `700 24px ${FONT_FAMILY}`;
  const metrics = ctx.measureText(label);
  const padX = 24;
  const height = 52;
  const width = Math.ceil(metrics.width + padX * 2);

  drawRoundedRect(ctx, x, y, width, height, 26);
  ctx.fillStyle = bgColor;
  ctx.fill();
  if (borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = textColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + padX, y + height / 2 + 1);
  return width;
}

export function buildCanonicalListingUrl(
  listing: Pick<PublicTownListing, 'type' | 'id'>,
  locale: 'en' | 'kn'
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hylodirect.in';
  return `${origin}/${locale}/town-hub/${listing.type}/${listing.id}`;
}

export function buildShareTextSummary(
  listing: PublicTownListing,
  canonicalUrl: string,
  labels: ShareCardLabels
): string {
  const lines: string[] = [];
  if (listing.type === 'update') {
    lines.push(`${labels.verifiedStamp} · ${listing.townName}`);
    lines.push(listing.title);
    if (listing.windowText) lines.push(listing.windowText);
    lines.push(`${labels.sourcePrefix}: ${listing.sourceLabel}`);
  } else if (listing.type === 'rent') {
    lines.push(`${labels.categoryLabel} · ${listing.townName}`);
    lines.push(listing.title);
    lines.push(`${formatInrAmount(listing.rentAmount)}${labels.perMonth} · ${listing.area}`);
  } else if (listing.type === 'flash_deal') {
    const pct =
      listing.mrpAmount && listing.mrpAmount > listing.priceAmount
        ? Math.round(((listing.mrpAmount - listing.priceAmount) / listing.mrpAmount) * 100)
        : 0;
    lines.push(`${labels.categoryLabel} · ${listing.townName}`);
    lines.push(listing.title);
    lines.push(
      `${formatInrAmount(listing.priceAmount)}${pct > 0 ? ` (${pct}% ${labels.offSuffix})` : ''} · ${listing.storeName}`
    );
  } else if (listing.type === 'buy_sell') {
    lines.push(`${labels.categoryLabel} · ${listing.townName}`);
    lines.push(listing.title);
    lines.push(`${formatInrAmount(listing.priceAmount)} (${listing.condition}) · ${listing.area}`);
  } else if (listing.type === 'event') {
    lines.push(`${labels.categoryLabel} · ${listing.townName}`);
    lines.push(listing.title);
    const when = new Date(listing.eventDateTime).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    });
    lines.push(`${when} · ${listing.venue}`);
  } else if (listing.type === 'alert') {
    lines.push(`${listing.alertTag.toUpperCase()} · ${listing.townName}`);
    lines.push(listing.title);
    lines.push(`${listing.area} — ${listing.description.slice(0, 100)}`);
  } else {
    const salary = formatSalaryRange(listing.salaryMin, listing.salaryMax, listing.salaryPeriod, {
      perMonth: labels.perMonth,
      perDay: labels.perDay,
      negotiable: labels.negotiable,
    });
    lines.push(`${listing.isUrgentHiring ? `${labels.urgentHiring} · ` : ''}${listing.townName}`);
    lines.push(`${listing.roleTitle} — ${listing.businessName}`);
    lines.push(`${salary} · ${listing.timings} · ${listing.area}`);
  }
  lines.push(canonicalUrl);
  return lines.join('\n');
}

/**
 * Generates a newspaper-crisp 1080x1080 PNG WhatsApp Share Card entirely client-side
 * via HTML5 Canvas (zero external image or AI API cost).
 */
export async function renderTownHubSharePoster(
  listing: PublicTownListing,
  canonicalUrl: string,
  labels: ShareCardLabels
): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas share card requires a browser environment.');
  }
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context.');
  }

  // Clean editorial paper background (matches HyloDirect locked palette)
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  // Inner crisp card frame
  drawRoundedRect(ctx, 36, 36, CANVAS_SIZE - 72, CANVAS_SIZE - 72, 36);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Top Navy accent bar
  ctx.save();
  drawRoundedRect(ctx, 36, 36, CANVAS_SIZE - 72, 16, 8);
  ctx.fillStyle = '#1E3A8A';
  ctx.fill();
  ctx.restore();

  // Wordmark: HyloDirect (Navy + Amber)
  ctx.textBaseline = 'middle';
  ctx.font = `700 44px ${FONT_FAMILY}`;
  ctx.fillStyle = '#1E3A8A';
  const hyloWidth = ctx.measureText('Hylo').width;
  ctx.fillText('Hylo', PADDING, 128);
  ctx.fillStyle = '#F59E0B';
  ctx.fillText('Direct', PADDING + hyloWidth, 128);

  // Town Name pill aligned right
  ctx.font = `700 24px ${FONT_FAMILY}`;
  const townPillLabel = listing.townName;
  const townW = Math.ceil(ctx.measureText(townPillLabel).width + 48);
  drawPill(ctx, townPillLabel, CANVAS_SIZE - PADDING - townW, 102, '#EFF6FF', '#1E3A8A', '#BFDBFE');

  // Divider under top bar
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PADDING, 186);
  ctx.lineTo(CANVAS_SIZE - PADDING, 186);
  ctx.stroke();

  // Stamp / Category Pills
  let pillX = PADDING;
  const pillY = 224;
  if (listing.type === 'update') {
    const w1 = drawPill(ctx, labels.categoryLabel, pillX, pillY, '#FFFBEB', '#92400E', '#FDE68A');
    pillX += w1 + 16;
    drawPill(ctx, labels.verifiedStamp.toUpperCase(), pillX, pillY, '#ECFDF5', '#047857', '#A7F3D0');
  } else if (listing.type === 'job' && listing.isUrgentHiring) {
    const w1 = drawPill(ctx, labels.categoryLabel, pillX, pillY, '#EFF6FF', '#1D4ED8', '#BFDBFE');
    pillX += w1 + 16;
    drawPill(ctx, labels.urgentHiring.toUpperCase(), pillX, pillY, '#FFFBEB', '#92400E', '#FDE68A');
  } else if (listing.type === 'flash_deal') {
    drawPill(ctx, labels.categoryLabel, pillX, pillY, '#FFFBEB', '#92400E', '#FDE68A');
  } else if (listing.type === 'alert' && listing.alertTag === 'Blood Donor') {
    drawPill(ctx, labels.categoryLabel.toUpperCase(), pillX, pillY, '#FEF2F2', '#DC2626', '#FECACA');
  } else if (listing.type === 'event') {
    drawPill(ctx, labels.categoryLabel, pillX, pillY, '#ECFDF5', '#047857', '#A7F3D0');
  } else {
    drawPill(ctx, labels.categoryLabel, pillX, pillY, '#EFF6FF', '#1D4ED8', '#BFDBFE');
  }

  // Headline
  const contentWidth = CANVAS_SIZE - PADDING * 2;
  let cursorY = 326;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 58px ${FONT_FAMILY}`;
  const headlineText = listing.type === 'job' ? listing.roleTitle : listing.title;
  const headlineLines = wrapLines(ctx, headlineText, contentWidth, 3);
  for (const line of headlineLines) {
    ctx.fillText(line, PADDING, cursorY);
    cursorY += 76;
  }
  cursorY += 16;

  // Primary Highlight / Key Facts Block
  if (listing.type === 'update') {
    ctx.fillStyle = '#475569';
    ctx.font = `400 32px ${FONT_FAMILY}`;
    const bodyLines = wrapLines(ctx, listing.body, contentWidth, 4);
    for (const line of bodyLines) {
      ctx.fillText(line, PADDING, cursorY);
      cursorY += 48;
    }
    if (listing.windowText) {
      cursorY += 20;
      drawRoundedRect(ctx, PADDING, cursorY, contentWidth, 84, 20);
      ctx.fillStyle = '#F1F5F9';
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 30px ${FONT_FAMILY}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(listing.windowText.slice(0, 56), PADDING + 28, cursorY + 42);
      cursorY += 108;
    }
  } else if (listing.type === 'rent') {
    drawRoundedRect(ctx, PADDING, cursorY, contentWidth, 168, 24);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#1E3A8A';
    ctx.font = `700 56px ${FONT_FAMILY}`;
    ctx.fillText(`${formatInrAmount(listing.rentAmount)}${labels.perMonth}`, PADDING + 32, cursorY + 32);

    ctx.fillStyle = '#475569';
    ctx.font = `500 28px ${FONT_FAMILY}`;
    const subParts: string[] = [listing.area];
    if (listing.depositAmount !== undefined) {
      subParts.unshift(`${labels.depositPrefix} ${formatInrAmount(listing.depositAmount)}`);
    }
    ctx.fillText(subParts.join('  ·  '), PADDING + 32, cursorY + 112);
    cursorY += 204;
  } else if (listing.type === 'flash_deal') {
    const discountPct =
      listing.mrpAmount && listing.mrpAmount > listing.priceAmount
        ? Math.round(((listing.mrpAmount - listing.priceAmount) / listing.mrpAmount) * 100)
        : 0;
    drawRoundedRect(ctx, PADDING, cursorY, contentWidth, 176, 24);
    ctx.fillStyle = '#FFFBEB';
    ctx.fill();
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 60px ${FONT_FAMILY}`;
    const priceText = formatInrAmount(listing.priceAmount);
    const priceW = ctx.measureText(priceText).width;
    ctx.fillText(priceText, PADDING + 32, cursorY + 30);

    if (discountPct > 0) {
      drawPill(
        ctx,
        `${discountPct}% ${labels.offSuffix}`,
        PADDING + 32 + priceW + 24,
        cursorY + 34,
        '#1E3A8A',
        '#FFFFFF'
      );
    }

    ctx.fillStyle = '#92400E';
    ctx.font = `600 28px ${FONT_FAMILY}`;
    ctx.fillText(`${listing.storeName}  ·  ${listing.area}`, PADDING + 32, cursorY + 116);
    cursorY += 212;
  } else if (listing.type === 'buy_sell') {
    drawRoundedRect(ctx, PADDING, cursorY, contentWidth, 168, 24);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#1E3A8A';
    ctx.font = `700 56px ${FONT_FAMILY}`;
    ctx.fillText(formatInrAmount(listing.priceAmount), PADDING + 32, cursorY + 32);

    ctx.fillStyle = '#475569';
    ctx.font = `500 28px ${FONT_FAMILY}`;
    ctx.fillText(`${listing.condition}  ·  ${listing.area}`, PADDING + 32, cursorY + 112);
    cursorY += 204;
  } else if (listing.type === 'event') {
    const when = new Date(listing.eventDateTime).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    });
    drawRoundedRect(ctx, PADDING, cursorY, contentWidth, 176, 24);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#047857';
    ctx.font = `700 38px ${FONT_FAMILY}`;
    ctx.fillText(when, PADDING + 32, cursorY + 32);

    ctx.fillStyle = '#0F172A';
    ctx.font = `600 28px ${FONT_FAMILY}`;
    ctx.fillText(`${listing.venue}  ·  ${listing.area}`, PADDING + 32, cursorY + 108);
    cursorY += 212;
  } else if (listing.type === 'alert') {
    ctx.fillStyle = '#475569';
    ctx.font = `400 32px ${FONT_FAMILY}`;
    const descLines = wrapLines(ctx, listing.description, contentWidth, 4);
    for (const line of descLines) {
      ctx.fillText(line, PADDING, cursorY);
      cursorY += 48;
    }
    cursorY += 20;
    drawRoundedRect(ctx, PADDING, cursorY, contentWidth, 84, 20);
    ctx.fillStyle = listing.alertTag === 'Blood Donor' ? '#FEF2F2' : '#F1F5F9';
    ctx.fill();
    ctx.fillStyle = listing.alertTag === 'Blood Donor' ? '#DC2626' : '#0F172A';
    ctx.font = `600 30px ${FONT_FAMILY}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(`${listing.alertTag}  ·  ${listing.area}`.slice(0, 56), PADDING + 28, cursorY + 42);
    cursorY += 108;
  } else {
    const salaryText = formatSalaryRange(
      listing.salaryMin,
      listing.salaryMax,
      listing.salaryPeriod,
      {
        perMonth: labels.perMonth,
        perDay: labels.perDay,
        negotiable: labels.negotiable,
      }
    );
    ctx.fillStyle = '#1E3A8A';
    ctx.font = `600 34px ${FONT_FAMILY}`;
    ctx.fillText(listing.businessName, PADDING, cursorY);
    cursorY += 58;

    drawRoundedRect(ctx, PADDING, cursorY, contentWidth, 168, 24);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 48px ${FONT_FAMILY}`;
    ctx.fillText(salaryText, PADDING + 32, cursorY + 32);

    ctx.fillStyle = '#475569';
    ctx.font = `500 28px ${FONT_FAMILY}`;
    ctx.fillText(`${listing.timings}  ·  ${listing.area}`, PADDING + 32, cursorY + 108);
    cursorY += 204;
  }

  // Source line for Verified Notices
  if (listing.type === 'update') {
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 26px ${FONT_FAMILY}`;
    const srcText = `${labels.sourcePrefix}: ${listing.sourceLabel}`;
    const srcLines = wrapLines(ctx, srcText, contentWidth, 2);
    for (const line of srcLines) {
      ctx.fillText(line, PADDING, Math.min(cursorY, 820));
      cursorY += 38;
    }
  }

  // Bottom bar (Partner Credit + Clean Canonical URL)
  const footerTop = 876;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PADDING, footerTop);
  ctx.lineTo(CANVAS_SIZE - PADDING, footerTop);
  ctx.stroke();

  const partnerName =
    listing.type === 'update' || listing.type === 'event'
      ? listing.partnerCredit?.name
      : undefined;
  ctx.textBaseline = 'top';
  if (partnerName) {
    ctx.fillStyle = '#047857';
    ctx.font = `600 26px ${FONT_FAMILY}`;
    ctx.fillText(`${labels.partnerPrefix}: ${partnerName}`, PADDING, footerTop + 26);
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = `500 24px ${FONT_FAMILY}`;
    ctx.fillText('HyloDirect Town Hub', PADDING, footerTop + 26);
  }

  const displayUrl = canonicalUrl.replace(/^https?:\/\//, '');
  ctx.fillStyle = '#1E3A8A';
  ctx.font = `600 24px ${FONT_FAMILY}`;
  const urlLines = wrapLines(ctx, displayUrl, contentWidth, 1);
  ctx.fillText(urlLines[0] || displayUrl, PADDING, footerTop + 72);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Could not export poster image.'));
        else resolve(blob);
      },
      'image/png',
      0.95
    );
  });
}
