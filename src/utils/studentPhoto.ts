import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../services/firebase';

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_RAW_BYTES = 5 * 1024 * 1024; // 5 MB
const TARGET_DIMENSION = 280;
const FALLBACK_MAX_DATA_URL_LENGTH = 32_000; // ~24 KB binary thumbnail fallback if Storage rules aren't enabled

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The selected file could not be decoded as an image.'));
    img.src = src;
  });
}

function renderSquareThumbnail(
  img: HTMLImageElement,
  size: number,
  quality: number
): Promise<{ blob: Blob; dataUrl: string }> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('Image processing is not supported in this browser.'));
  }

  // Center-crop square thumbnail on white background (handles transparent PNGs cleanly)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const side = Math.min(srcW, srcH);
  const sx = Math.max(0, (srcW - side) / 2);
  const sy = Math.max(0, (srcH - side) / 2);

  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not compress the selected photo.'));
          return;
        }
        resolve({ blob, dataUrl });
      },
      'image/jpeg',
      quality
    );
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Upload timed out')), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface ProcessStudentPhotoResult {
  photoUrl: string;
  storageType: 'firebase-storage' | 'inline-thumbnail';
}

/**
 * Validates, center-crops, and compresses a student photo.
 * Tries uploading to Firebase Storage first; if Storage is unavailable/unconfigured
 * in the current Firebase project, falls back to a compact compressed JPEG thumbnail
 * (<= ~24 KB) so photo upload reliably works without manual URL entry.
 */
export async function processAndUploadStudentPhoto(
  file: File,
  libraryId: string,
  studentCode?: string
): Promise<ProcessStudentPhotoResult> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_TYPES.includes(mime)) {
    throw new Error('Please upload a JPG, PNG, or WebP image.');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Photo must be 5 MB or smaller.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);
  const { blob, dataUrl: primaryDataUrl } = await renderSquareThumbnail(img, TARGET_DIMENSION, 0.8);

  const safeLib = (libraryId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeCode = (studentCode || 'student').replace(/[^a-zA-Z0-9_-]/g, '_');
  const storagePath = `libraries/${safeLib}/students/${safeCode}_${Date.now()}.jpg`;

  try {
    const fileRef = ref(storage, storagePath);
    await withTimeout(
      uploadBytes(fileRef, blob, {
        contentType: 'image/jpeg',
        cacheControl: 'public, max-age=31536000',
      }),
      6000
    );
    const downloadUrl = await withTimeout(getDownloadURL(fileRef), 4000);
    return { photoUrl: downloadUrl, storageType: 'firebase-storage' };
  } catch {
    // Fallback to compact thumbnail so upload succeeds even if Storage rules aren't enabled yet
    if (primaryDataUrl.length <= FALLBACK_MAX_DATA_URL_LENGTH) {
      return { photoUrl: primaryDataUrl, storageType: 'inline-thumbnail' };
    }
    const { dataUrl: compact1 } = await renderSquareThumbnail(img, 200, 0.65);
    if (compact1.length <= FALLBACK_MAX_DATA_URL_LENGTH) {
      return { photoUrl: compact1, storageType: 'inline-thumbnail' };
    }
    const { dataUrl: compact2 } = await renderSquareThumbnail(img, 160, 0.55);
    return { photoUrl: compact2, storageType: 'inline-thumbnail' };
  }
}
