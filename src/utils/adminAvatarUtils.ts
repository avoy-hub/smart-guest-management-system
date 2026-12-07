import { isSafeImageUrl } from './universityImageFetcher';

const MAX_INPUT_FILE_BYTES = 8 * 1024 * 1024; // 8 MB raw input limit
const TARGET_AVATAR_PX = 256;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

/**
 * Pure TypeScript RFC 1321 MD5 implementation (used solely for Gravatar URL lookup).
 */
export function md5Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i += 1) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      const temp = D;
      D = C;
      C = B;
      const sum = (A + F + K[i] + M[g]) >>> 0;
      const shift = S[i];
      const rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
      B = (B + rotated) >>> 0;
      A = temp;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);

  return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getGravatarUrl(email?: string, size = 160): string {
  const normalized = (email ?? '').trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return '';
  const hash = md5Hex(normalized);
  return `https://www.gravatar.com/avatar/${hash}?d=404&s=${size}`;
}

const HONORIFIC_PREFIXES = new Set(['dr', 'dr.', 'prof', 'prof.', 'mr', 'mr.', 'ms', 'ms.', 'mrs', 'mrs.']);

export function getAdminInitials(name?: string, email?: string): string {
  const trimmedName = (name ?? '').trim();
  if (trimmedName) {
    const rawParts = trimmedName.split(/\s+/).filter(Boolean);
    const filteredParts =
      rawParts.length > 1 && HONORIFIC_PREFIXES.has(rawParts[0].toLowerCase())
        ? rawParts.slice(1)
        : rawParts;
    if (filteredParts.length >= 2) {
      const first = filteredParts[0][0] ?? '';
      const last = filteredParts[filteredParts.length - 1][0] ?? '';
      const combined = `${first}${last}`.toUpperCase();
      if (combined) return combined;
    }
    if (filteredParts.length === 1) {
      return filteredParts[0].slice(0, 2).toUpperCase();
    }
  }

  const trimmedEmail = (email ?? '').trim();
  if (trimmedEmail) {
    const localPart = trimmedEmail.split('@')[0] ?? '';
    const tokens = localPart.split(/[._-]+/).filter(Boolean);
    if (tokens.length >= 2) {
      return `${tokens[0][0] ?? ''}${tokens[1][0] ?? ''}`.toUpperCase();
    }
    if (tokens.length === 1) {
      return tokens[0].slice(0, 2).toUpperCase();
    }
  }

  return 'AD';
}

export async function compressAvatarImageFile(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Please choose a PNG, JPG, WEBP, or GIF image.');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Image file is too large. Please select an image under 8 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image file selected.'));
    image.src = rawDataUrl;
  });

  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Selected image has invalid dimensions.');
  }

  // Center-crop to square so circular avatars frame cleanly
  const squareSide = Math.min(srcWidth, srcHeight);
  const sx = Math.floor((srcWidth - squareSide) / 2);
  const sy = Math.floor((srcHeight - squareSide) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_AVATAR_PX;
  canvas.height = TARGET_AVATAR_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    img,
    sx,
    sy,
    squareSide,
    squareSide,
    0,
    0,
    TARGET_AVATAR_PX,
    TARGET_AVATAR_PX
  );

  const webpDataUrl = canvas.toDataURL('image/webp', 0.85);
  const finalDataUrl = webpDataUrl.startsWith('data:image/webp')
    ? webpDataUrl
    : canvas.toDataURL('image/jpeg', 0.85);

  if (!isSafeImageUrl(finalDataUrl)) {
    throw new Error('Processed image failed safety validation.');
  }

  return finalDataUrl;
}
