import {
  DEFAULT_UNIVERSITY_IMAGE_URL,
  findVerifiedUniversityPhoto,
} from '../data/universityPhotos';
import { generateCampusIllustrationDataUrl } from './campusArtworkGenerator';

export { DEFAULT_UNIVERSITY_IMAGE_URL, generateCampusIllustrationDataUrl };

const STOP_WORDS = new Set(['of', 'and', 'the', 'for', 'in', 'at', 'on', '&']);

const EXCLUDED_IMAGE_TERMS =
  /(logo|seal|crest|coat_of_arms|coat-of-arms|emblem|flag|map|icon|diagram|signature|monogram|portrait|founder|chancellor|vice[-_\s]?chancellor|rector|president|minister|prime_minister|award|ceremony|convocation|speech|professor|bust|statue|monochrome|black_and_white|black-and-white|grayscale|greyscale|b&w|vintage|historical|18\d\d|19[0-7]\d|newspaper|grave|tomb|obituary|sketch|drawing|\.svg|\.png|\.webp|\.gif|\.pdf|\.tiff?)/i;

const PREFERRED_CAMPUS_TERMS =
  /(campus|building|hall|gate|aerial|courtyard|library|academic|university|auditorium|quad|plaza|tower|faculty|garden)/i;

const SAFE_RASTER_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/assets/')) return true;
  if (SAFE_RASTER_DATA_URL_REGEX.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function matchKnownUniversityImage(universityName: string): string | null {
  return findVerifiedUniversityPhoto(universityName);
}

/**
 * Returns the exact `imageUrl` stored in Firebase RTDB when non-empty and safe.
 * Returns `null` when Firebase has no `imageUrl` (or it is empty/invalid).
 */
export function resolveFirebaseImageUrl(storedImageUrl?: string): string | null {
  if (!isSafeImageUrl(storedImageUrl)) return null;
  return storedImageUrl.trim();
}

/**
 * Resolves the display image source for a university:
 * 1. Exact non-empty `imageUrl` from Firebase RTDB `/universities`.
 * 2. Otherwise, a clean, vibrant dynamically generated campus illustration
 *    branded with the university's name and short code.
 */
export function resolveUniversityDisplayImage(
  universityName: string,
  storedImageUrl?: string,
  shortCode?: string
): string {
  const firebaseUrl = resolveFirebaseImageUrl(storedImageUrl);
  if (firebaseUrl) {
    return firebaseUrl;
  }
  return generateCampusIllustrationDataUrl(universityName, shortCode);
}

export function deriveShortCode(uniName: string, existingCodes: string[]): string {
  const existingSet = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
  const trimmed = uniName.trim();

  const parenMatch = trimmed.match(/\(([A-Za-z0-9]{2,12})\)/);
  let base = '';
  if (parenMatch) {
    base = parenMatch[1].toUpperCase();
  } else {
    const words = trimmed
      .replace(/[^A-Za-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    if (words.length === 1) {
      base = words[0].toUpperCase().slice(0, 10);
    } else {
      const significant = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
      const sourceWords = significant.length >= 2 ? significant : words;
      base = sourceWords
        .map((w) => w[0].toUpperCase())
        .join('')
        .slice(0, 8);
    }
  }

  if (!base) base = 'UNI';
  if (!existingSet.has(base)) return base;

  let suffix = 2;
  while (existingSet.has(`${base}${suffix}`)) {
    suffix += 1;
  }
  return `${base}${suffix}`;
}

interface CommonsSearchPage {
  index?: number;
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    mime?: string;
    width?: number;
    height?: number;
  }>;
}

interface CommonsSearchResponse {
  query?: {
    pages?: Record<string, CommonsSearchPage>;
  };
}

function stripQueryParams(rawUrl: string): string {
  const qIndex = rawUrl.indexOf('?');
  return qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function isImageColorful(url: string): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return true;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, 5000);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(true);
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let totalChroma = 0;
        const pixelCount = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          const max = Math.max(data[i], data[i + 1], data[i + 2]);
          const min = Math.min(data[i], data[i + 1], data[i + 2]);
          totalChroma += max - min;
        }
        const avgChroma = totalChroma / Math.max(1, pixelCount);
        resolve(avgChroma >= 16);
      } catch {
        resolve(true);
      }
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(false);
    };

    img.src = url;
  });
}

function isValidCommonsCampusCandidate(
  title: string,
  info: NonNullable<CommonsSearchPage['imageinfo']>[number]
): string | null {
  const mime = (info.mime ?? '').toLowerCase();
  if (mime !== 'image/jpeg') {
    return null;
  }

  if (!/\.(jpe?g)$/i.test(title.trim())) {
    return null;
  }

  const width = info.width ?? 0;
  const height = info.height ?? 0;
  if (width < 600 || height < 350 || width < height) {
    return null;
  }

  const rawCandidate =
    width <= 4500 && info.url ? info.url : (info.thumburl ?? info.url ?? '');
  const candidateUrl = stripQueryParams(rawCandidate);
  if (!isSafeImageUrl(candidateUrl)) return null;

  if (EXCLUDED_IMAGE_TERMS.test(title) || EXCLUDED_IMAGE_TERMS.test(candidateUrl)) {
    return null;
  }

  return candidateUrl;
}

const imageCache = new Map<string, string | undefined>();
const pendingImageRequests = new Map<string, Promise<string | undefined>>();

async function resolveUniversityCampusImageUncached(
  cleanName: string
): Promise<string | undefined> {
  // 1. Check verified Bangladeshi university real-photo config first
  const knownImage = findVerifiedUniversityPhoto(cleanName);
  if (knownImage) {
    return knownImage;
  }

  // 2. Query Wikimedia Commons specifically for real campus building .jpg photographs
  const searchQueries = [
    `${cleanName} campus building`,
    `${cleanName} campus`,
    `${cleanName} building`,
  ];
  const candidates: Array<{ url: string; score: number }> = [];
  const seenUrls = new Set<string>();

  for (const q of searchQueries) {
    const commonsUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
      `&gsrsearch=${encodeURIComponent(q)}&gsrlimit=12` +
      `&prop=imageinfo&iiprop=url|mime|dimensions&iiurlwidth=1280&format=json&origin=*`;

    const data = await fetchJsonWithTimeout<CommonsSearchResponse>(commonsUrl);
    const pages = Object.values(data?.query?.pages ?? {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99)
    );

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const title = page.title ?? '';
      const candidateUrl = isValidCommonsCampusCandidate(title, info);
      if (!candidateUrl || seenUrls.has(candidateUrl)) continue;
      seenUrls.add(candidateUrl);

      let score = 0;
      if (PREFERRED_CAMPUS_TERMS.test(title)) score += 3;
      if (/building|campus|gate|hall/i.test(title)) score += 2;
      if ((info.width ?? 0) >= 1200) score += 1;
      candidates.push({ url: candidateUrl, score });
    }

    if (candidates.length >= 6) break;
  }

  candidates.sort((a, b) => b.score - a.score);

  for (const candidate of candidates.slice(0, 6)) {
    const colorful = await isImageColorful(candidate.url);
    if (colorful) {
      return candidate.url;
    }
  }

  // 3. Return undefined if Wikimedia has no real campus photo so UI renders vibrant branded artwork
  return undefined;
}

export async function fetchUniversityCampusImage(
  universityName: string
): Promise<string | undefined> {
  const cleanName = universityName.trim();
  if (!cleanName) return undefined;

  const known = findVerifiedUniversityPhoto(cleanName);
  if (known) return known;

  const cacheKey = cleanName.toLowerCase();
  if (imageCache.has(cacheKey)) {
    return imageCache.get(cacheKey);
  }

  const existingPromise = pendingImageRequests.get(cacheKey);
  if (existingPromise) return existingPromise;

  const promise = resolveUniversityCampusImageUncached(cleanName)
    .then((url) => {
      imageCache.set(cacheKey, url);
      pendingImageRequests.delete(cacheKey);
      return url;
    })
    .catch(() => {
      pendingImageRequests.delete(cacheKey);
      return undefined;
    });

  pendingImageRequests.set(cacheKey, promise);
  return promise;
}
