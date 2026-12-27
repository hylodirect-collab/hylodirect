'use client';

const CANVAS_SIZE = 1000;
const HERO_SCALE_RATIO = 0.76;
const STUDIO_BG_HEX = '#F7F7F5';
const WEBP_QUALITY = 0.86;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

function canvasToWebpBlob(canvas: HTMLCanvasElement, quality = WEBP_QUALITY): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not export WebP image.'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

/**
 * Seller-side HTML5 Canvas pass: rotates (0/90/180/270 deg), centers/crops to 1:1 square,
 * and scales down to max 1000x1000 WebP (quality=0.86).
 */
export async function prepareSquareWebp(
  file: File,
  rotationDeg = 0
): Promise<{ blob: Blob; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const normRot = ((rotationDeg % 360) + 360) % 360;
    const swapDims = normRot === 90 || normRot === 270;
    const srcW = swapDims ? img.naturalHeight : img.naturalWidth;
    const srcH = swapDims ? img.naturalWidth : img.naturalHeight;

    // Render rotated source onto an intermediate canvas
    const rotCanvas = document.createElement('canvas');
    rotCanvas.width = srcW;
    rotCanvas.height = srcH;
    const rotCtx = rotCanvas.getContext('2d');
    if (!rotCtx) throw new Error('Canvas 2D context unavailable.');
    rotCtx.translate(srcW / 2, srcH / 2);
    rotCtx.rotate((normRot * Math.PI) / 180);
    rotCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    // Fit cleanly inside a 1:1 square canvas on neutral #F7F7F5 (preserves full bottle/pack)
    const targetSize = Math.min(CANVAS_SIZE, Math.max(srcW, srcH, 400));
    const scale = Math.min(targetSize / Math.max(1, srcW), targetSize / Math.max(1, srcH));
    const drawW = Math.round(srcW * scale);
    const drawH = Math.round(srcH * scale);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetSize;
    outCanvas.height = targetSize;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D context unavailable.');
    outCtx.fillStyle = STUDIO_BG_HEX;
    outCtx.fillRect(0, 0, targetSize, targetSize);
    outCtx.drawImage(
      rotCanvas,
      Math.round((targetSize - drawW) / 2),
      Math.round((targetSize - drawH) / 2),
      drawW,
      drawH
    );

    const blob = await canvasToWebpBlob(outCanvas, WEBP_QUALITY);
    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Admin-side HTML5 Canvas studio compositor (matches pipeline.py spec):
 * trims empty transparent margin, scales to 76% centered on 1000x1000 #F7F7F5,
 * draws a subtle blurred elliptical contact shadow beneath the base, exports WebP q=0.86.
 */
export async function compositeStudioHeroFromBlob(
  cutoutBlob: Blob
): Promise<{ blob: Blob; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(cutoutBlob);
  try {
    const img = await loadImageElement(objectUrl);
    const w = img.naturalWidth;
    const h = img.naturalHeight;

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = w;
    srcCanvas.height = h;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) throw new Error('Canvas 2D context unavailable.');
    srcCtx.drawImage(img, 0, 0);

    const { data } = srcCtx.getImageData(0, 0, w, h);
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const alpha = data[(y * w + x) * 4 + 3];
        if (alpha > 14) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const trimX = maxX >= minX ? minX : 0;
    const trimY = maxY >= minY ? minY : 0;
    const trimW = maxX >= minX ? maxX - minX + 1 : w;
    const trimH = maxY >= minY ? maxY - minY + 1 : h;

    const maxDim = Math.round(CANVAS_SIZE * HERO_SCALE_RATIO);
    const scale = Math.min(maxDim / Math.max(1, trimW), maxDim / Math.max(1, trimH));
    const drawW = Math.max(1, Math.round(trimW * scale));
    const drawH = Math.max(1, Math.round(trimH * scale));
    const pasteX = Math.round((CANVAS_SIZE - drawW) / 2);
    const pasteY = Math.round((CANVAS_SIZE - drawH) / 2);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = CANVAS_SIZE;
    outCanvas.height = CANVAS_SIZE;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D context unavailable.');

    outCtx.fillStyle = STUDIO_BG_HEX;
    outCtx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Subtle blurred elliptical contact shadow beneath product base
    const shadowW = Math.max(80, drawW * 0.72);
    const shadowH = Math.max(20, Math.min(48, drawH * 0.065));
    const shadowCx = CANVAS_SIZE / 2;
    const shadowCy = Math.min(CANVAS_SIZE - shadowH, pasteY + drawH + shadowH * 0.08);
    outCtx.save();
    outCtx.filter = 'blur(14px)';
    outCtx.fillStyle = 'rgba(25, 28, 34, 0.24)';
    outCtx.beginPath();
    outCtx.ellipse(shadowCx, shadowCy, shadowW / 2, shadowH / 2, 0, 0, Math.PI * 2);
    outCtx.fill();
    outCtx.restore();

    outCtx.drawImage(srcCanvas, trimX, trimY, trimW, trimH, pasteX, pasteY, drawW, drawH);

    const blob = await canvasToWebpBlob(outCanvas, WEBP_QUALITY);
    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
