import hipStarsRaw from './hipStars.json';
import constellationsRaw from './constellations88.json';
import messierRaw from './messier110.json';

/** [raDeg, decDeg, vMag, bvColorIndex] */
export type HipStarTuple = [number, number, number, number];

export interface ConstellationEntry {
  id: string;
  en: string;
  zh: string;
  rank: number;
  raDeg: number;
  decDeg: number;
  lines: [number, number][][];
}

export interface MessierEntry {
  id: string;
  ngc: string;
  en: string;
  zh: string;
  type: string;
  mag: number;
  dim: string;
  raDeg: number;
  decDeg: number;
}

export interface NamedBrightStar {
  id: string;
  zh: string;
  en: string;
  constellation: string;
  raDeg: number;
  decDeg: number;
  mag: number;
  bv: number;
}

export interface ObservatoryLocation {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  defaultBortle: number;
}

export interface AstronomicalBookmark {
  id: string;
  title: string;
  subtitle: string;
  utcIso: string; // 'now' or ISO-8601 UTC timestamp
  recommendedFocusBody?: string;
  recommendedLocationId?: string;
  recommendedGoToQuery?: string;
}

export const HIP_STARS = hipStarsRaw as HipStarTuple[];
export const CONSTELLATIONS_88 = constellationsRaw as ConstellationEntry[];
export const MESSIER_110 = messierRaw as MessierEntry[];

/**
 * Convert Hipparcos B-V color index (-0.4 .. +2.0) to realistic linear-sRGB star tint.
 * Uses Ballesteros (2012) effective temperature + Mitchell-Charity Planckian approximation.
 */
export function bvToRgb(bv: number): [number, number, number] {
  const c = Math.max(-0.35, Math.min(1.95, bv));
  const t = 4600 * (1 / (0.92 * c + 1.7) + 1 / (0.92 * c + 0.62));
  const x = t / 100;

  let r: number;
  let g: number;
  let b: number;

  if (x <= 66) {
    r = 255;
    g = Math.max(0, Math.min(255, 99.4708 * Math.log(Math.max(1, x)) - 161.1196));
  } else {
    r = Math.max(0, Math.min(255, 329.6987 * Math.pow(x - 60, -0.1332)));
    g = Math.max(0, Math.min(255, 288.1222 * Math.pow(x - 60, -0.0755)));
  }

  if (x >= 66) {
    b = 255;
  } else if (x <= 19) {
    b = 0;
  } else {
    b = Math.max(0, Math.min(255, 138.5177 * Math.log(x - 10) - 305.0448));
  }

  // Subtle desaturation so bright stars read naturally rather than neon
  const nr = 0.72 * (r / 255) + 0.28;
  const ng = 0.72 * (g / 255) + 0.28;
  const nb = 0.72 * (b / 255) + 0.28;
  return [nr, ng, nb];
}

/** Curated brightest J2000 navigation stars & recognizable asterisms */
export const NAMED_BRIGHT_STARS: NamedBrightStar[] = [
  { id: 'sirius', zh: '天狼星 α CMa', en: 'Sirius', constellation: 'CMa', raDeg: 101.287, decDeg: -16.716, mag: -1.44, bv: 0.01 },
  { id: 'canopus', zh: '老人星 α Car', en: 'Canopus', constellation: 'Car', raDeg: 95.988, decDeg: -52.696, mag: -0.62, bv: 0.16 },
  { id: 'rigil_kent', zh: '南门二 α Cen', en: 'Alpha Centauri', constellation: 'Cen', raDeg: 219.902, decDeg: -60.834, mag: -0.01, bv: 0.71 },
  { id: 'arcturus', zh: '大角星 α Boo', en: 'Arcturus', constellation: 'Boo', raDeg: 213.915, decDeg: 19.182, mag: -0.05, bv: 1.24 },
  { id: 'vega', zh: '织女星 α Lyr', en: 'Vega', constellation: 'Lyr', raDeg: 279.235, decDeg: 38.784, mag: 0.03, bv: 0.0 },
  { id: 'capella', zh: '五车二 α Aur', en: 'Capella', constellation: 'Aur', raDeg: 79.172, decDeg: 45.998, mag: 0.08, bv: 0.8 },
  { id: 'rigel', zh: '参宿七 β Ori', en: 'Rigel', constellation: 'Ori', raDeg: 78.634, decDeg: -8.202, mag: 0.18, bv: -0.03 },
  { id: 'procyon', zh: '南河三 α CMi', en: 'Procyon', constellation: 'CMi', raDeg: 114.825, decDeg: 5.225, mag: 0.4, bv: 0.43 },
  { id: 'achernar', zh: '水委一 α Eri', en: 'Achernar', constellation: 'Eri', raDeg: 24.429, decDeg: -57.237, mag: 0.45, bv: -0.16 },
  { id: 'betelgeuse', zh: '参宿四 α Ori', en: 'Betelgeuse', constellation: 'Ori', raDeg: 88.793, decDeg: 7.407, mag: 0.45, bv: 1.85 },
  { id: 'hadar', zh: '马腹一 β Cen', en: 'Hadar', constellation: 'Cen', raDeg: 210.956, decDeg: -60.373, mag: 0.61, bv: -0.23 },
  { id: 'altair', zh: '牛郎星 α Aql', en: 'Altair', constellation: 'Aql', raDeg: 297.696, decDeg: 8.868, mag: 0.76, bv: 0.22 },
  { id: 'acrux', zh: '十字架二 α Cru', en: 'Acrux', constellation: 'Cru', raDeg: 186.65, decDeg: -63.099, mag: 0.77, bv: -0.24 },
  { id: 'aldebaran', zh: '毕宿五 α Tau', en: 'Aldebaran', constellation: 'Tau', raDeg: 68.98, decDeg: 16.509, mag: 0.87, bv: 1.54 },
  { id: 'antares', zh: '心宿二 α Sco', en: 'Antares', constellation: 'Sco', raDeg: 247.352, decDeg: -26.432, mag: 0.96, bv: 1.83 },
  { id: 'spica', zh: '角宿一 α Vir', en: 'Spica', constellation: 'Vir', raDeg: 201.298, decDeg: -11.161, mag: 0.98, bv: -0.23 },
  { id: 'pollux', zh: '北河三 β Gem', en: 'Pollux', constellation: 'Gem', raDeg: 116.329, decDeg: 28.026, mag: 1.16, bv: 0.99 },
  { id: 'fomalhaut', zh: '北落师门 α PsA', en: 'Fomalhaut', constellation: 'PsA', raDeg: 344.413, decDeg: -29.622, mag: 1.17, bv: 0.14 },
  { id: 'deneb', zh: '天津四 α Cyg', en: 'Deneb', constellation: 'Cyg', raDeg: 310.358, decDeg: 45.28, mag: 1.25, bv: 0.09 },
  { id: 'regulus', zh: '轩辕十四 α Leo', en: 'Regulus', constellation: 'Leo', raDeg: 152.093, decDeg: 11.967, mag: 1.36, bv: -0.09 },
  { id: 'castor', zh: '北河二 α Gem', en: 'Castor', constellation: 'Gem', raDeg: 113.649, decDeg: 31.888, mag: 1.58, bv: 0.03 },
  { id: 'bellatrix', zh: '参宿五 γ Ori', en: 'Bellatrix', constellation: 'Ori', raDeg: 81.283, decDeg: 6.35, mag: 1.64, bv: -0.22 },
  { id: 'alnilam', zh: '参宿二 ε Ori', en: 'Alnilam', constellation: 'Ori', raDeg: 84.053, decDeg: -1.202, mag: 1.69, bv: -0.18 },
  { id: 'alnitak', zh: '参宿一 ζ Ori', en: 'Alnitak', constellation: 'Ori', raDeg: 85.19, decDeg: -1.943, mag: 1.74, bv: -0.2 },
  { id: 'mintaka', zh: '参宿三 δ Ori', en: 'Mintaka', constellation: 'Ori', raDeg: 83.002, decDeg: -0.299, mag: 2.25, bv: -0.21 },
  { id: 'saiph', zh: '参宿六 κ Ori', en: 'Saiph', constellation: 'Ori', raDeg: 86.939, decDeg: -9.67, mag: 2.07, bv: -0.17 },
  { id: 'dubhe', zh: '天枢 α UMa', en: 'Dubhe', constellation: 'UMa', raDeg: 165.932, decDeg: 61.751, mag: 1.79, bv: 1.06 },
  { id: 'merak', zh: '天璇 β UMa', en: 'Merak', constellation: 'UMa', raDeg: 165.46, decDeg: 56.382, mag: 2.34, bv: 0.03 },
  { id: 'phecda', zh: '天玑 γ UMa', en: 'Phecda', constellation: 'UMa', raDeg: 178.458, decDeg: 53.695, mag: 2.41, bv: 0.04 },
  { id: 'megrez', zh: '天权 δ UMa', en: 'Megrez', constellation: 'UMa', raDeg: 183.857, decDeg: 57.033, mag: 3.32, bv: 0.08 },
  { id: 'alioth', zh: '玉衡 ε UMa', en: 'Alioth', constellation: 'UMa', raDeg: 193.507, decDeg: 55.96, mag: 1.76, bv: -0.02 },
  { id: 'mizar', zh: '开阳 ζ UMa', en: 'Mizar', constellation: 'UMa', raDeg: 200.981, decDeg: 54.925, mag: 2.23, bv: 0.06 },
  { id: 'alkaid', zh: '摇光 η UMa', en: 'Alkaid', constellation: 'UMa', raDeg: 206.885, decDeg: 49.313, mag: 1.85, bv: -0.19 },
  { id: 'polaris', zh: '北极星 α UMi', en: 'Polaris', constellation: 'UMi', raDeg: 37.954, decDeg: 89.264, mag: 1.97, bv: 0.6 },
  { id: 'algol', zh: '大陵五 β Per', en: 'Algol', constellation: 'Per', raDeg: 47.042, decDeg: 40.956, mag: 2.09, bv: -0.05 },
  { id: 'shaula', zh: '尾宿八 λ Sco', en: 'Shaula', constellation: 'Sco', raDeg: 263.402, decDeg: -37.104, mag: 1.62, bv: -0.23 },
  { id: 'elnath', zh: '五车五 β Tau', en: 'Elnath', constellation: 'Tau', raDeg: 81.573, decDeg: 28.607, mag: 1.65, bv: -0.13 },
  { id: 'alpheratz', zh: '壁宿二 α And', en: 'Alpheratz', constellation: 'And', raDeg: 2.097, decDeg: 29.09, mag: 2.07, bv: -0.04 },
  { id: 'caph', zh: '王良一 β Cas', en: 'Caph', constellation: 'Cas', raDeg: 2.295, decDeg: 59.15, mag: 2.28, bv: 0.34 },
  { id: 'hamal', zh: '娄宿三 α Ari', en: 'Hamal', constellation: 'Ari', raDeg: 31.793, decDeg: 23.462, mag: 2.01, bv: 1.15 },
];

export const OBSERVATORY_LOCATIONS: ObservatoryLocation[] = [
  { id: 'lenghu', name: '青海冷湖天文台', region: '中国 · 赛什腾山暗夜基地', lat: 38.606, lon: 93.896, defaultBortle: 1 },
  { id: 'beijing', name: '北京兴隆站附近', region: '中国 · 京津冀观测点', lat: 39.904, lon: 116.407, defaultBortle: 6 },
  { id: 'alma', name: '阿塔卡马沙漠 ALMA', region: '智利 · 南半球暗夜', lat: -23.029, lon: -67.755, defaultBortle: 1 },
  { id: 'maunakea', name: '莫纳克亚山顶', region: '夏威夷 · 4205米极佳视宁度', lat: 19.821, lon: -155.468, defaultBortle: 1 },
  { id: 'burgos_eclipse', name: '西班牙布尔戈斯', region: '2026-08-12 日全食带', lat: 42.344, lon: -3.697, defaultBortle: 3 },
  { id: 'greenwich', name: '格林尼治天文台', region: '英国 · 本初子午线', lat: 51.477, lon: -0.001, defaultBortle: 7 },
  { id: 'tokyo', name: '东京', region: '日本 · 东亚都会区', lat: 35.676, lon: 139.65, defaultBortle: 8 },
  { id: 'new_york', name: '纽约', region: '美国 · 北美东岸', lat: 40.713, lon: -74.006, defaultBortle: 8 },
  { id: 'sydney', name: '悉尼', region: '澳大利亚 · 南天观测', lat: -33.869, lon: 151.209, defaultBortle: 6 },
  { id: 'zhongshan', name: '南极中山站', region: '南极圈 · 极昼极夜极光带', lat: -69.373, lon: 76.372, defaultBortle: 1 },
];

export const OBSERVATORY_BOOKMARKS: AstronomicalBookmark[] = [
  {
    id: 'now',
    title: '回到此刻实时',
    subtitle: '实时同步当前 UTC 世界时与真实行星排布',
    utcIso: 'now',
    recommendedFocusBody: '地球',
  },
  {
    id: 'eclipse_2026',
    title: '2026 西班牙日全食',
    subtitle: '2026-08-12 18:31 UTC · 布尔戈斯食甚，月影精确掩食太阳',
    utcIso: '2026-08-12T18:31:00Z',
    recommendedFocusBody: '地球',
    recommendedLocationId: 'burgos_eclipse',
    recommendedGoToQuery: '太阳',
  },
  {
    id: 'apophis_2029',
    title: '2029 阿波菲斯超近掠地',
    subtitle: '2029-04-13 21:46 UTC · 距地仅 ~38,000 km 掠过地球同步轨道内侧',
    utcIso: '2029-04-13T21:46:00Z',
    recommendedFocusBody: '99942 阿波菲斯',
  },
  {
    id: 'great_conjunction_2020',
    title: '2020 冬至土木超级大合',
    subtitle: '2020-12-21 18:20 UTC · 木星与土星相距仅 0.1° 近乎重合',
    utcIso: '2020-12-21T18:20:00Z',
    recommendedFocusBody: '木星',
    recommendedGoToQuery: '木星',
  },
  {
    id: 'apollo_11',
    title: '1969 阿波罗 11 号登月夜',
    subtitle: '1969-07-20 20:17 UTC · 静海基地真实地月与星象还原',
    utcIso: '1969-07-20T20:17:40Z',
    recommendedFocusBody: '月球',
  },
  {
    id: 'halley_1986',
    title: '1986 哈雷大彗星近日点回归',
    subtitle: '1986-02-09 10:00 UTC · 哈雷彗星抵达距太阳最近处',
    utcIso: '1986-02-09T10:00:00Z',
    recommendedFocusBody: '1P/哈雷彗星',
  },
];
