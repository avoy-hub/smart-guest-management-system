/**
 * Generates vibrant, crisp architectural campus artwork (SVG data URL)
 * dynamically branded with a university's name and short code.
 *
 * Used whenever a university in Firebase Realtime Database has no `imageUrl`
 * or when its configured `imageUrl` fails to load.
 */

interface CampusPalette {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunCore: string;
  sunGlow: string;
  farHill: string;
  midHill: string;
  groundPrimary: string;
  groundPath: string;
  buildingLight: string;
  buildingMid: string;
  buildingShadow: string;
  roofAccent: string;
  roofHighlight: string;
  windowGlow: string;
  windowGlass: string;
  treePrimary: string;
  treeHighlight: string;
  treeDeep: string;
  badgeBg: string;
  badgeBorder: string;
  badgeAccent: string;
}

const PALETTES: CampusPalette[] = [
  // 1. Vibrant Cobalt Sky, Sandstone Facade & Emerald Lawn
  {
    skyTop: '#0F4C81',
    skyMid: '#2563EB',
    skyHorizon: '#BAE6FD',
    sunCore: '#FEF08A',
    sunGlow: '#F59E0B',
    farHill: '#60A5FA',
    midHill: '#34D399',
    groundPrimary: '#10B981',
    groundPath: '#F1F5F9',
    buildingLight: '#FFFBEB',
    buildingMid: '#FDE68A',
    buildingShadow: '#D97706',
    roofAccent: '#1E3A8A',
    roofHighlight: '#3B82F6',
    windowGlow: '#FDE047',
    windowGlass: '#0284C7',
    treePrimary: '#059669',
    treeHighlight: '#34D399',
    treeDeep: '#065F46',
    badgeBg: '#0B136B',
    badgeBorder: '#93C5FD',
    badgeAccent: '#38BDF8',
  },
  // 2. Golden Sunrise, Warm Terracotta & Teal Gardens
  {
    skyTop: '#0369A1',
    skyMid: '#0EA5E9',
    skyHorizon: '#FDBA74',
    sunCore: '#FFFBEB',
    sunGlow: '#FB923C',
    farHill: '#7DD3FC',
    midHill: '#2DD4BF',
    groundPrimary: '#0D9488',
    groundPath: '#FEF3C7',
    buildingLight: '#FFF7ED',
    buildingMid: '#FED7AA',
    buildingShadow: '#C2410C',
    roofAccent: '#9A3412',
    roofHighlight: '#EA580C',
    windowGlow: '#FBBF24',
    windowGlass: '#0369A1',
    treePrimary: '#16A34A',
    treeHighlight: '#4ADE80',
    treeDeep: '#166534',
    badgeBg: '#0F172A',
    badgeBorder: '#FDBA74',
    badgeAccent: '#F59E0B',
  },
  // 3. Royal Indigo Horizon, Modern Glass Atrium & Lush Mint
  {
    skyTop: '#1E1B4B',
    skyMid: '#4338CA',
    skyHorizon: '#F9A8D4',
    sunCore: '#FEF3C7',
    sunGlow: '#EC4899',
    farHill: '#818CF8',
    midHill: '#14B8A6',
    groundPrimary: '#059669',
    groundPath: '#E2E8F0',
    buildingLight: '#F8FAFC',
    buildingMid: '#E0E7FF',
    buildingShadow: '#4F46E5',
    roofAccent: '#312E81',
    roofHighlight: '#6366F1',
    windowGlow: '#FDE047',
    windowGlass: '#38BDF8',
    treePrimary: '#15803D',
    treeHighlight: '#4ADE80',
    treeDeep: '#14532D',
    badgeBg: '#1E1B4B',
    badgeBorder: '#C4B5FD',
    badgeAccent: '#F472B6',
  },
  // 4. Crisp Cyan Daylight, Ivory Columns & Coral Accents
  {
    skyTop: '#0C4A6E',
    skyMid: '#0284C7',
    skyHorizon: '#E0F2FE',
    sunCore: '#FEF9C3',
    sunGlow: '#FACC15',
    farHill: '#38BDF8',
    midHill: '#22C55E',
    groundPrimary: '#16A34A',
    groundPath: '#F8FAFC',
    buildingLight: '#FFFFFF',
    buildingMid: '#E2E8F0',
    buildingShadow: '#475569',
    roofAccent: '#BE123C',
    roofHighlight: '#F43F5E',
    windowGlow: '#BAE6FD',
    windowGlass: '#0369A1',
    treePrimary: '#047857',
    treeHighlight: '#34D399',
    treeDeep: '#064E3B',
    badgeBg: '#0C4A6E',
    badgeBorder: '#7DD3FC',
    badgeAccent: '#FB7185',
  },
];

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deriveAcronym(name: string, shortCode?: string): string {
  const cleanCode = shortCode?.trim().toUpperCase();
  if (cleanCode) return cleanCode.slice(0, 10);
  const stopWords = new Set(['of', 'and', 'the', 'for', 'in', 'at', 'on', '&']);
  const words = name
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'CAMPUS';
  if (words.length === 1) return words[0].toUpperCase().slice(0, 8);
  const sig = words.filter((w) => !stopWords.has(w.toLowerCase()));
  const src = sig.length >= 2 ? sig : words;
  return src
    .map((w) => w[0].toUpperCase())
    .join('')
    .slice(0, 8);
}

function truncateLabel(name: string, maxLen = 48): string {
  const clean = name.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

const artworkCache = new Map<string, string>();

export function generateCampusIllustrationDataUrl(
  universityName: string,
  shortCode?: string
): string {
  const cleanName = universityName.trim() || 'University Campus';
  const badgeCode = deriveAcronym(cleanName, shortCode);
  const cacheKey = `${cleanName.toLowerCase()}::${badgeCode}`;

  const cached = artworkCache.get(cacheKey);
  if (cached) return cached;

  const hash = hashString(cacheKey);
  const p = PALETTES[hash % PALETTES.length];
  const sunX = 940 + (hash % 180);
  const sunY = 120 + (hash % 45);
  const safeTitle = escapeXml(truncateLabel(cleanName, 50));
  const safeCode = escapeXml(badgeCode);
  const nameFontSize = cleanName.length > 38 ? 20 : cleanName.length > 26 ? 23 : 26;

  // Build dynamic architectural window grid on left and right wings
  const wingWindows: string[] = [];
  for (let row = 0; row < 3; row += 1) {
    const wy = 285 + row * 40;
    for (let col = 0; col < 4; col += 1) {
      const lx = 268 + col * 42;
      const rx = 868 + col * 42;
      const fillL = (row + col + hash) % 3 === 0 ? p.windowGlow : p.windowGlass;
      const fillR = (row + col + hash + 1) % 3 === 0 ? p.windowGlow : p.windowGlass;
      wingWindows.push(
        `<rect x="${lx}" y="${wy}" width="24" height="24" rx="3" fill="${fillL}" opacity="0.92"/>`
      );
      wingWindows.push(
        `<rect x="${rx}" y="${wy}" width="24" height="24" rx="3" fill="${fillR}" opacity="0.92"/>`
      );
    }
  }

  // Center atrium glowing glass grid
  const atriumWindows: string[] = [];
  for (let row = 0; row < 3; row += 1) {
    const wy = 248 + row * 44;
    for (let col = 0; col < 5; col += 1) {
      const cx = 532 + col * 46;
      const fillC = (row + col) % 2 === 0 ? p.windowGlass : p.windowGlow;
      atriumWindows.push(
        `<rect x="${cx}" y="${wy}" width="30" height="28" rx="4" fill="${fillC}" opacity="0.9"/>`
      );
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" width="1280" height="640" role="img" aria-label="${safeTitle} campus illustration">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.skyTop}"/>
      <stop offset="56%" stop-color="${p.skyMid}"/>
      <stop offset="100%" stop-color="${p.skyHorizon}"/>
    </linearGradient>
    <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${p.sunCore}" stop-opacity="0.95"/>
      <stop offset="40%" stop-color="${p.sunGlow}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${p.sunGlow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lawn" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.midHill}"/>
      <stop offset="100%" stop-color="${p.groundPrimary}"/>
    </linearGradient>
    <linearGradient id="pool" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${p.skyMid}" stop-opacity="0.85"/>
      <stop offset="50%" stop-color="${p.skyHorizon}" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="${p.skyMid}" stop-opacity="0.85"/>
    </linearGradient>
    <filter id="softShadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#0F172A" flood-opacity="0.24"/>
    </filter>
  </defs>

  <!-- Sky Backdrop -->
  <rect width="1280" height="640" fill="url(#sky)"/>
  <circle cx="${sunX}" cy="${sunY}" r="185" fill="url(#sunGlow)"/>
  <circle cx="${sunX}" cy="${sunY}" r="42" fill="${p.sunCore}"/>

  <!-- Stylized Atmospheric Clouds -->
  <g fill="#FFFFFF" opacity="0.22">
    <ellipse cx="220" cy="115" rx="95" ry="26"/>
    <ellipse cx="268" cy="106" rx="58" ry="24"/>
    <ellipse cx="1070" cy="168" rx="110" ry="28"/>
    <ellipse cx="1020" cy="158" rx="64" ry="22"/>
  </g>

  <!-- Distant Campus Hills & Skyline -->
  <path d="M0 390 Q240 315 510 365 T1010 350 T1280 380 L1280 460 L0 460 Z" fill="${p.farHill}" opacity="0.5"/>
  <path d="M0 420 Q320 358 640 395 T1280 390 L1280 480 L0 480 Z" fill="${p.midHill}" opacity="0.72"/>

  <!-- Background Silhouette Towers -->
  <g fill="${p.roofAccent}" opacity="0.25">
    <rect x="90" y="295" width="76" height="130" rx="6"/>
    <rect x="1115" y="285" width="84" height="140" rx="6"/>
  </g>

  <!-- Main Grand University Academic Complex -->
  <g filter="url(#softShadow)">
    <!-- Left Academic Wing -->
    <rect x="240" y="262" width="215" height="176" rx="6" fill="${p.buildingMid}"/>
    <rect x="232" y="248" width="231" height="18" rx="4" fill="${p.roofAccent}"/>
    <rect x="240" y="266" width="215" height="8" fill="${p.roofHighlight}"/>

    <!-- Right Academic Wing -->
    <rect x="825" y="262" width="215" height="176" rx="6" fill="${p.buildingMid}"/>
    <rect x="817" y="248" width="231" height="18" rx="4" fill="${p.roofAccent}"/>
    <rect x="825" y="266" width="215" height="8" fill="${p.roofHighlight}"/>

    <!-- Central Pavilion & Rotunda -->
    <rect x="448" y="210" width="384" height="228" rx="8" fill="${p.buildingLight}"/>
    <rect x="448" y="210" width="24" height="228" fill="${p.buildingMid}"/>
    <rect x="808" y="210" width="24" height="228" fill="${p.buildingMid}"/>

    <!-- Central Clock Tower / Dome Crown -->
    <path d="M552 175 Q640 122 728 175 Z" fill="${p.roofAccent}"/>
    <rect x="536" y="172" width="208" height="24" rx="4" fill="${p.roofHighlight}"/>
    <rect x="434" y="194" width="412" height="20" rx="5" fill="${p.roofAccent}"/>
    <rect x="637" y="106" width="6" height="32" rx="3" fill="${p.sunCore}"/>
    <circle cx="640" cy="156" r="14" fill="${p.sunCore}" stroke="${p.roofHighlight}" stroke-width="3"/>

    <!-- Window Grids -->
    ${wingWindows.join('\n    ')}
    ${atriumWindows.join('\n    ')}

    <!-- Grand Entrance Colonnade & Arched Portico -->
    <rect x="546" y="378" width="188" height="60" rx="4" fill="${p.buildingShadow}" opacity="0.22"/>
    <path d="M604 438 L604 392 Q640 364 676 392 L676 438 Z" fill="${p.badgeBg}"/>
    <path d="M560 438 L560 398 Q576 382 592 398 L592 438 Z" fill="${p.windowGlass}" opacity="0.88"/>
    <path d="M688 438 L688 398 Q704 382 720 398 L720 438 Z" fill="${p.windowGlass}" opacity="0.88"/>

    <!-- Steps -->
    <rect x="524" y="438" width="232" height="10" rx="2" fill="${p.groundPath}"/>
    <rect x="510" y="448" width="260" height="10" rx="2" fill="#E2E8F0"/>
  </g>

  <!-- Vibrant Campus Foreground Grounds -->
  <rect x="0" y="454" width="1280" height="186" fill="url(#lawn)"/>

  <!-- Central Pedestrian Promenade & Reflecting Pool -->
  <polygon points="560,458 720,458 840,640 440,640" fill="${p.groundPath}" opacity="0.92"/>
  <rect x="568" y="486" width="144" height="44" rx="22" fill="url(#pool)" stroke="#FFFFFF" stroke-width="3"/>
  <ellipse cx="640" cy="508" rx="46" ry="8" fill="#FFFFFF" opacity="0.35"/>

  <!-- Left & Right Vibrant Campus Trees -->
  <g>
    <!-- Left cluster -->
    <rect x="86" y="388" width="14" height="82" rx="4" fill="#78350F"/>
    <circle cx="93" cy="358" r="52" fill="${p.treeDeep}"/>
    <circle cx="75" cy="346" r="40" fill="${p.treePrimary}"/>
    <circle cx="106" cy="336" r="32" fill="${p.treeHighlight}"/>

    <rect x="174" y="405" width="12" height="65" rx="4" fill="#78350F"/>
    <circle cx="180" cy="382" r="42" fill="${p.treePrimary}"/>
    <circle cx="168" cy="368" r="28" fill="${p.treeHighlight}"/>

    <!-- Right cluster -->
    <rect x="1096" y="402" width="12" height="68" rx="4" fill="#78350F"/>
    <circle cx="1102" cy="378" r="44" fill="${p.treePrimary}"/>
    <circle cx="1116" cy="364" r="28" fill="${p.treeHighlight}"/>

    <rect x="1178" y="384" width="14" height="86" rx="4" fill="#78350F"/>
    <circle cx="1185" cy="354" r="54" fill="${p.treeDeep}"/>
    <circle cx="1202" cy="342" r="40" fill="${p.treePrimary}"/>
    <circle cx="1170" cy="332" r="30" fill="${p.treeHighlight}"/>
  </g>

  <!-- Dynamic University Identity Crest Plate (Upper Center — clear of bottom hero overlay text) -->
  <g filter="url(#softShadow)">
    <rect x="270" y="36" width="740" height="66" rx="14" fill="${p.badgeBg}" fill-opacity="0.88" stroke="${p.badgeBorder}" stroke-width="2"/>
    <rect x="284" y="47" width="112" height="44" rx="10" fill="${p.badgeAccent}"/>
    <text x="340" y="76" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="800" fill="${p.badgeBg}">${safeCode}</text>
    <text x="700" y="77" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${nameFontSize}" font-weight="700" fill="#FFFFFF">${safeTitle}</text>
  </g>
</svg>`;

  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  if (artworkCache.size >= 100) {
    const firstKey = artworkCache.keys().next().value;
    if (firstKey) artworkCache.delete(firstKey);
  }
  artworkCache.set(cacheKey, dataUrl);
  return dataUrl;
}
