import type { HallCalendarDoc } from '@/lib/halls/types';
import {
  getDaysInMonth,
  isValidMonthKey,
  resolveEffectiveDaySlots,
} from '@/lib/halls/calendar';
import { formatInrAmount } from '@/lib/town-hub/validation';

const CANVAS_W = 1080;
const CANVAS_H = 1080;
const FONT_STACK = '"Inter", "Noto Sans Kannada", system-ui, -apple-system, sans-serif';

function roundRect(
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

/**
 * Generates a 1080x1080 PNG Blob showing open dates for the selected month.
 * Pure client-side HTML5 Canvas (zero server/AI cost). Available on `power` plan.
 */
export async function generateHallOpenDatesPoster(input: {
  hallName: string;
  townName: string;
  monthKey: string;
  startingTariffInr: number;
  capacity: number;
  phone: string;
  calendar: HallCalendarDoc | null;
  locale: 'en' | 'kn';
}): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // fail soft
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');

  const isKn = input.locale === 'kn';
  const monthKey = isValidMonthKey(input.monthKey) ? input.monthKey : '';
  const monthLabel = monthKey
    ? new Date(`${monthKey}-01T00:00:00Z`).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : input.monthKey;

  // Background — Navy calm gradient matching HyloDirect palette
  const bgGrad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
  bgGrad.addColorStop(0, '#0F172A');
  bgGrad.addColorStop(0.55, '#1E3A8A');
  bgGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Subtle decorative top amber accent line
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(72, 68, 120, 8);

  // Header
  ctx.fillStyle = '#F59E0B';
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText(
    isKn ? `ಲಭ್ಯ ದಿನಾಂಕಗಳು · ${monthLabel}` : `OPEN DATES · ${monthLabel.toUpperCase()}`,
    72,
    126
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 54px ${FONT_STACK}`;
  ctx.fillText(input.hallName.slice(0, 32), 72, 200);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 30px ${FONT_STACK}`;
  ctx.fillText(
    `${input.townName}  ·  ${input.capacity.toLocaleString('en-IN')} ${isKn ? 'ಸಾಮರ್ಥ್ಯ' : 'guests'}  ·  ${isKn ? 'ಆರಂಭ' : 'From'} ${formatInrAmount(input.startingTariffInr)}`,
    72,
    252
  );

  // Calendar grid card
  roundRect(ctx, 64, 296, CANVAS_W - 128, 608, 32);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  const days = getDaysInMonth(monthKey);
  const nowMs = Date.now();
  const cols = 7;
  const cellW = 122;
  const cellH = 82;
  const gap = 10;
  const startX = 98;
  const startY = 382;
  const weekdays = isKn
    ? ['ಭಾ', 'ಸೋ', 'ಮಂ', 'ಬು', 'ಗು', 'ಶು', 'ಶ']
    : ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  ctx.textAlign = 'center';
  ctx.font = `700 20px ${FONT_STACK}`;
  ctx.fillStyle = '#64748B';
  weekdays.forEach((wd, i) => {
    ctx.fillText(wd, startX + i * (cellW + gap) + cellW / 2, 352);
  });

  const firstWeekday = monthKey
    ? new Date(`${monthKey}-01T00:00:00Z`).getUTCDay()
    : 0;

  days.forEach((ymd, idx) => {
    const pos = firstWeekday + idx;
    const col = pos % cols;
    const row = Math.floor(pos / cols);
    const x = startX + col * (cellW + gap);
    const y = startY + row * (cellH + gap);
    const dayNum = String(Number(ymd.slice(8, 10)));
    const eff = resolveEffectiveDaySlots(input.calendar?.days?.[ymd], nowMs);
    const bothBooked = eff.morning.status === 'booked' && eff.evening.status === 'booked';
    const anyFree = eff.morning.status === 'available' || eff.evening.status === 'available';

    roundRect(ctx, x, y, cellW, cellH, 16);
    if (bothBooked) {
      ctx.fillStyle = '#FEE2E2';
    } else if (anyFree) {
      ctx.fillStyle =
        eff.morning.status === 'available' && eff.evening.status === 'available'
          ? '#ECFDF5'
          : '#FEF3C7';
    } else {
      ctx.fillStyle = '#FEF3C7';
    }
    ctx.fill();

    ctx.fillStyle = bothBooked ? '#B91C1C' : anyFree ? '#047857' : '#B45309';
    ctx.font = `700 30px ${FONT_STACK}`;
    ctx.fillText(dayNum, x + cellW / 2, y + 40);

    ctx.font = `600 14px ${FONT_STACK}`;
    ctx.fillText(
      bothBooked
        ? isKn
          ? 'ಬುಕ್'
          : 'FULL'
        : eff.morning.status === 'available' && eff.evening.status === 'available'
          ? isKn
            ? 'ಲಭ್ಯ'
            : 'OPEN'
          : isKn
            ? 'ಭಾಗಶಃ'
            : 'PART',
      x + cellW / 2,
      y + 64
    );
  });

  // Footer contact strip
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 32px ${FONT_STACK}`;
  ctx.fillText(
    `${isKn ? 'ಬುಕಿಂಗ್‌ಗೆ ಕರೆ ಮಾಡಿ:' : 'Call to book:'} ${input.phone}`,
    72,
    968
  );
  ctx.fillStyle = '#F59E0B';
  ctx.font = `600 24px ${FONT_STACK}`;
  ctx.fillText('HyloDirect Town Hub', 72, 1012);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not export poster image.'))),
      'image/png'
    );
  });
}
