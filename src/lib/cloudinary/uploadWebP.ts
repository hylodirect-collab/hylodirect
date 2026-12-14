export interface CompressedUploadResult {
  secureUrl: string;
  publicId: string;
  sizeBytes: number;
  width: number;
  height: number;
}

const MAX_DIMENSION = 600;
const TARGET_MAX_BYTES = 80 * 1024; // 80 KB cap for fast 4G loading & Spark/Cloudinary free tier

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToWebPBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('WebP compression failed in this browser.'));
        else resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

export async function compressToWebPUnder80KB(file: File): Promise<{
  blob: Blob;
  width: number;
  height: number;
}> {
  const img = await loadImageFromFile(file);

  let width = img.width;
  let height = img.height;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, 0, 0, width, height);

  // Step down WebP quality until size <= 80 KB
  let quality = 0.84;
  let blob = await canvasToWebPBlob(canvas, quality);

  while (blob.size > TARGET_MAX_BYTES && quality > 0.35) {
    quality = Math.max(0.35, quality - 0.1);
    blob = await canvasToWebPBlob(canvas, quality);
  }

  // Final dimension fallback if an ultra-detailed image still exceeds 80 KB
  if (blob.size > TARGET_MAX_BYTES) {
    canvas.width = Math.round(width * 0.75);
    canvas.height = Math.round(height * 0.75);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    blob = await canvasToWebPBlob(canvas, 0.72);
    width = canvas.width;
    height = canvas.height;
  }

  return { blob, width, height };
}

export async function uploadImageToCloudinary(
  file: File,
  folder = 'hylodirect/categories'
): Promise<CompressedUploadResult> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error('Missing NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME or NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET in .env.local');
  }

  const { blob, width, height } = await compressToWebPUnder80KB(file);

  const formData = new FormData();
  formData.append('file', blob, `${Date.now()}.webp`);
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', folder);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cloudinary upload failed: ${errText}`);
  }

  const data = await res.json();
  return {
    secureUrl: data.secure_url,
    publicId: data.public_id,
    sizeBytes: blob.size,
    width,
    height,
  };
}