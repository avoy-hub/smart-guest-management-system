/**
 * Verified real campus photographs for Bangladeshi universities.
 *
 * Edit the URLs below anytime to swap in a different real Wikimedia Commons
 * or direct campus photograph (.jpg / .jpeg) for any university.
 *
 * All URLs here point to real, full-color campus photographs — no AI-generated
 * images, illustrations, logos, or monochrome portraits.
 */

export const DEFAULT_UNIVERSITY_IMAGE_URL =
  '/assets/aistudio/WhatsApp_Image_2026-11-21_at_2.10.16_AM_ad644043.jpeg';

export type UniversityPhotoKey = 'BUET' | 'BAUST' | 'DU' | 'RUET' | 'KUET' | 'SUST';

export const UNIVERSITY_REAL_PHOTOS: Record<UniversityPhotoKey, string> = {
  // BUET — Old Academic Building (Wikimedia Commons real photograph)
  BUET: 'https://upload.wikimedia.org/wikipedia/commons/b/be/Old_Academic_Building_at_the_Bangladesh_University_of_Engineering_and_Technology.jpg',

  // BAUST — Real campus photograph
  BAUST: '/assets/aistudio/WhatsApp_Image_2026-11-21_at_2.10.16_AM_ad644043.jpeg',

  // University of Dhaka (DU) — Curzon Hall (Wikimedia Commons real photograph)
  DU: 'https://upload.wikimedia.org/wikipedia/commons/3/3b/Curzon_Hall%2C_Dhaka_University_02.jpg',

  // RUET — Administrative Building (Wikimedia Commons real photograph)
  RUET: 'https://upload.wikimedia.org/wikipedia/commons/9/92/Front_side_of_Admin_Building%2C_RUET.jpg',

  // KUET — Campus (Wikimedia Commons real photograph)
  KUET: 'https://upload.wikimedia.org/wikipedia/commons/9/9e/KUET_Campus.jpg',

  // SUST — Campus Academic Area (Wikimedia Commons real photograph)
  SUST: 'https://upload.wikimedia.org/wikipedia/commons/5/5a/Sust_campus_5.JPG',
};

/**
 * Matches a university name (full name or short code) against the curated
 * real-photo map above. Returns `null` for universities not in the map so
 * Wikimedia Commons search can fetch their real campus photo dynamically.
 */
export function findVerifiedUniversityPhoto(universityName: string): string | null {
  const lower = universityName.trim().toLowerCase();
  if (!lower) return null;

  if (
    /\bbaust\b/.test(lower) ||
    lower.includes('bangladesh army university of science and technology')
  ) {
    return UNIVERSITY_REAL_PHOTOS.BAUST;
  }

  if (
    /\bbuet\b/.test(lower) ||
    lower.includes('bangladesh university of engineering')
  ) {
    return UNIVERSITY_REAL_PHOTOS.BUET;
  }

  if (
    /\bdu\b/.test(lower) ||
    lower.includes('dhaka university') ||
    lower.includes('university of dhaka')
  ) {
    return UNIVERSITY_REAL_PHOTOS.DU;
  }

  if (
    /\bruet\b/.test(lower) ||
    lower.includes('rajshahi university of engineering')
  ) {
    return UNIVERSITY_REAL_PHOTOS.RUET;
  }

  if (
    /\bkuet\b/.test(lower) ||
    lower.includes('khulna university of engineering')
  ) {
    return UNIVERSITY_REAL_PHOTOS.KUET;
  }

  if (
    /\bsust\b/.test(lower) ||
    lower.includes('shahjalal university of science')
  ) {
    return UNIVERSITY_REAL_PHOTOS.SUST;
  }

  return null;
}
