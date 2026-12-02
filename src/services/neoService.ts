import { AU, DAY, G, M_EARTH, R_EARTH } from '../physics/constants';
import { dateToJulianDate, DEG2RAD, eclipticToWorld } from '../physics/ephemeris';
import { NeoCloseApproach, Vec3 } from '../types/cosmos';

export const LUNAR_DISTANCE_KM = 384400;
export const GEO_RADIUS_KM = 42164;

const MU_EARTH = G * M_EARTH; // ~3.986e14 m^3/s^2
const CACHE_TTL_MS = 15 * 60_000;

interface NeoCacheEntry {
  fetchedAt: number;
  source: 'live' | 'fallback';
  items: NeoCloseApproach[];
}

let neoCache: NeoCacheEntry | null = null;

function hashStringUnit(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function estimateDiameterMeters(hMag: number): number {
  if (!Number.isFinite(hMag)) return 80;
  // Standard NASA CNEOS conversion assuming p_v = 0.14 albedo
  const km = (1329 / Math.sqrt(0.14)) * Math.pow(10, -0.2 * hMag);
  return Math.max(3, Math.round(km * 1000));
}

function parseJplDateCd(cd: string): string {
  // Format example: "2026-Dec-04 23:00"
  const parsed = new Date(`${cd.replace(' ', 'T')}Z`);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return cd;
}

const FEATURED_APOPHIS_2029: NeoCloseApproach = {
  des: '99942',
  name: '99942 阿波菲斯 (Apophis)',
  closeApproachJd: dateToJulianDate(new Date('2029-04-13T21:46:00Z')),
  closeApproachUtc: '2029-04-13T21:46:00.000Z',
  distAu: 38017 / (AU / 1000),
  distKm: 38017,
  distLd: 38017 / LUNAR_DISTANCE_KM,
  vRelKmS: 7.42,
  hMag: 19.7,
  diameterM: 370,
  isPha: true,
  inclinationDeg: 38.5,
  nodeDeg: 204.1,
  argPeriDeg: 112.0,
  isFeatured: true,
};

export const CURATED_FALLBACK_NEOS: NeoCloseApproach[] = [
  {
    des: '2026 WZ4',
    name: '2026 WZ4 (近地飞掠基准)',
    closeApproachJd: dateToJulianDate(new Date('2026-12-04T23:00:00Z')),
    closeApproachUtc: '2026-12-04T23:00:00.000Z',
    distAu: 0.001306,
    distKm: Math.round(0.001306 * (AU / 1000)),
    distLd: (0.001306 * (AU / 1000)) / LUNAR_DISTANCE_KM,
    vRelKmS: 11.4,
    hMag: 25.8,
    diameterM: estimateDiameterMeters(25.8),
    isPha: true,
    inclinationDeg: 14.2,
    nodeDeg: 74.0,
    argPeriDeg: 28.0,
  },
  FEATURED_APOPHIS_2029,
  {
    des: '2023 DZ2',
    name: '2023 DZ2 (城市级小行星)',
    closeApproachJd: dateToJulianDate(new Date('2026-12-18T14:30:00Z')),
    closeApproachUtc: '2026-12-18T14:30:00.000Z',
    distAu: 0.00116,
    distKm: 173500,
    distLd: 173500 / LUNAR_DISTANCE_KM,
    vRelKmS: 7.8,
    hMag: 24.2,
    diameterM: 54,
    isPha: true,
    inclinationDeg: 9.8,
    nodeDeg: 188.0,
    argPeriDeg: 45.0,
  },
  {
    des: '2024 PT5',
    name: '2024 PT5 (迷你临时捕获月)',
    closeApproachJd: dateToJulianDate(new Date('2027-01-09T08:15:00Z')),
    closeApproachUtc: '2027-01-09T08:15:00.000Z',
    distAu: 0.012,
    distKm: 1795000,
    distLd: 1795000 / LUNAR_DISTANCE_KM,
    vRelKmS: 1.37,
    hMag: 27.6,
    diameterM: 11,
    isPha: false,
    inclinationDeg: 3.1,
    nodeDeg: 304.0,
    argPeriDeg: 120.0,
  },
  {
    des: '101955',
    name: '101955 贝努 (Bennu)',
    closeApproachJd: dateToJulianDate(new Date('2135-09-25T16:00:00Z')),
    closeApproachUtc: '2135-09-25T16:00:00.000Z',
    distAu: 0.0019,
    distKm: 284000,
    distLd: 284000 / LUNAR_DISTANCE_KM,
    vRelKmS: 6.01,
    hMag: 20.6,
    diameterM: 490,
    isPha: true,
    inclinationDeg: 6.0,
    nodeDeg: 2.0,
    argPeriDeg: 66.0,
  },
  {
    des: '2001 FO32',
    name: '2001 FO32 (高速巨型小行星)',
    closeApproachJd: dateToJulianDate(new Date('2027-03-21T16:00:00Z')),
    closeApproachUtc: '2027-03-21T16:00:00.000Z',
    distAu: 0.0135,
    distKm: 2019000,
    distLd: 2019000 / LUNAR_DISTANCE_KM,
    vRelKmS: 34.4,
    hMag: 17.7,
    diameterM: 900,
    isPha: true,
    inclinationDeg: 39.0,
    nodeDeg: 181.0,
    argPeriDeg: 132.0,
  },
];

async function fetchJplJson(url: string, timeoutMs = 10000): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchLiveNeoCloseApproaches(forceRefresh = false): Promise<{
  source: 'live' | 'fallback';
  items: NeoCloseApproach[];
  fetchedAtIso: string;
}> {
  if (!forceRefresh && neoCache && Date.now() - neoCache.fetchedAt < CACHE_TTL_MS) {
    return {
      source: neoCache.source,
      items: neoCache.items,
      fetchedAtIso: new Date(neoCache.fetchedAt).toISOString(),
    };
  }

  const query =
    '/api/jpl/cad.api?dist-max=0.05&date-min=now&sort=dist&limit=18&diameter=true&fullname=true';
  const raw = (await fetchJplJson(query)) as {
    fields?: string[];
    data?: (string | null)[][];
  } | null;

  if (raw && Array.isArray(raw.fields) && Array.isArray(raw.data) && raw.data.length > 0) {
    const idx = new Map<string, number>();
    raw.fields.forEach((f, i) => idx.set(f, i));

    const getField = (row: (string | null)[], key: string): string | null => {
      const k = idx.get(key);
      return k !== undefined ? row[k] ?? null : null;
    };

    const parsed: NeoCloseApproach[] = [];
    for (const row of raw.data) {
      const des = (getField(row, 'des') ?? '').trim();
      const jdNum = Number(getField(row, 'jd'));
      const distAu = Number(getField(row, 'dist'));
      const vRelKmS = Number(getField(row, 'v_rel'));
      const hMag = Number(getField(row, 'h') ?? 24);
      const diamKmStr = getField(row, 'diameter');
      const diamKm = diamKmStr !== null ? Number(diamKmStr) : NaN;
      const cdStr = getField(row, 'cd') ?? '';
      const fullname = (getField(row, 'fullname') ?? des).replace(/[()]/g, '').trim();

      if (!des || !Number.isFinite(jdNum) || !Number.isFinite(distAu)) continue;
      const distKm = distAu * (AU / 1000);
      const distLd = distKm / LUNAR_DISTANCE_KM;
      const diameterM =
        Number.isFinite(diamKm) && diamKm > 0
          ? Math.round(diamKm * 1000)
          : estimateDiameterMeters(hMag);

      const s1 = hashStringUnit(des);
      const s2 = hashStringUnit(`${des}_node`);
      const s3 = hashStringUnit(`${des}_arg`);

      parsed.push({
        des,
        name: fullname || des,
        closeApproachJd: jdNum,
        closeApproachUtc: parseJplDateCd(cdStr),
        distAu,
        distKm: Math.round(distKm),
        distLd,
        vRelKmS: Number.isFinite(vRelKmS) ? vRelKmS : 12.0,
        hMag: Number.isFinite(hMag) ? hMag : 24.0,
        diameterM,
        isPha: (Number.isFinite(hMag) && hMag <= 22.0) || distLd <= 2.0,
        inclinationDeg: 4 + s1 * 48,
        nodeDeg: s2 * 360,
        argPeriDeg: -50 + s3 * 100,
      });
    }

    if (parsed.length > 0) {
      if (!parsed.some((p) => p.des === '99942')) {
        parsed.splice(Math.min(1, parsed.length), 0, FEATURED_APOPHIS_2029);
      }
      neoCache = {
        fetchedAt: Date.now(),
        source: 'live',
        items: parsed,
      };
      return {
        source: 'live',
        items: parsed,
        fetchedAtIso: new Date(neoCache.fetchedAt).toISOString(),
      };
    }
  }

  neoCache = {
    fetchedAt: Date.now(),
    source: 'fallback',
    items: CURATED_FALLBACK_NEOS,
  };
  return {
    source: 'fallback',
    items: CURATED_FALLBACK_NEOS,
    fetchedAtIso: new Date(neoCache.fetchedAt).toISOString(),
  };
}

function solveHyperbolicKepler(mh: number, e: number): number {
  let H = Math.asinh(mh / Math.max(1.01, e));
  for (let i = 0; i < 8; i++) {
    const f = e * Math.sinh(H) - H - mh;
    const fp = e * Math.cosh(H) - 1;
    const dH = f / fp;
    H -= dH;
    if (Math.abs(dH) < 1e-11) break;
  }
  return H;
}

/**
 * Compute analytical hyperbolic geocentric state of a NEO at Julian Date `jd`.
 * Guarantees exact close-approach distance `neo.distKm` at `jd === neo.closeApproachJd`.
 */
export function computeNeoGeocentricState(
  neo: NeoCloseApproach,
  jd: number
): {
  posMeters: Vec3;
  velMS: Vec3;
  speedKmS: number;
  distKm: number;
  distLd: number;
} {
  const rp = Math.max(R_EARTH + 400_000, neo.distKm * 1000);
  const vInf = Math.max(900, neo.vRelKmS * 1000);
  const absA = MU_EARTH / (vInf * vInf);
  const e = 1 + rp / absA;
  const n = Math.sqrt(MU_EARTH / (absA * absA * absA));

  // Clamp evaluation window smoothly to ±45 days around close approach for stable graphics
  const dtSec = Math.max(-45 * DAY, Math.min(45 * DAY, (jd - neo.closeApproachJd) * DAY));
  const mh = n * dtSec;
  const H = solveHyperbolicKepler(mh, e);

  const coshH = Math.cosh(H);
  const sinhH = Math.sinh(H);
  const rootE = Math.sqrt(Math.max(1e-6, e * e - 1));

  const xp = absA * (e - coshH);
  const yp = absA * rootE * sinhH;

  const dHdt = n / Math.max(1e-8, e * coshH - 1);
  const vxp = -absA * sinhH * dHdt;
  const vyp = absA * rootE * coshH * dHdt;

  const omega = neo.argPeriDeg * DEG2RAD;
  const inc = neo.inclinationDeg * DEG2RAD;
  const node = neo.nodeDeg * DEG2RAD;

  const cosO = Math.cos(omega);
  const sinO = Math.sin(omega);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);
  const cosN = Math.cos(node);
  const sinN = Math.sin(node);

  const rotateToWorld = (x: number, y: number): Vec3 => {
    const xEcl =
      (cosO * cosN - sinO * sinN * cosI) * x + (-sinO * cosN - cosO * sinN * cosI) * y;
    const yEcl =
      (cosO * sinN + sinO * cosN * cosI) * x + (-sinO * sinN + cosO * cosN * cosI) * y;
    const zEcl = sinO * sinI * x + cosO * sinI * y;
    return eclipticToWorld(xEcl, yEcl, zEcl);
  };

  const posMeters = rotateToWorld(xp, yp);
  const velMS = rotateToWorld(vxp, vyp);
  const distM = Math.hypot(posMeters.x, posMeters.y, posMeters.z);
  const speedMS = Math.hypot(velMS.x, velMS.y, velMS.z);

  return {
    posMeters,
    velMS,
    speedKmS: speedMS / 1000,
    distKm: distM / 1000,
    distLd: distM / (LUNAR_DISTANCE_KM * 1000),
  };
}

/**
 * Sample geocentric hyperbolic flyby points centered at the perigee encounter window.
 */
export function sampleNeoGeocentricTrajectory(
  neo: NeoCloseApproach,
  halfSpanHours?: number,
  steps = 96
): Vec3[] {
  const autoSpanH = Math.max(6, Math.min(72, (neo.distLd * LUNAR_DISTANCE_KM) / Math.max(2, neo.vRelKmS) / 1400));
  const spanDays = (halfSpanHours ?? autoSpanH) / 24;
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = -1 + (2 * i) / steps;
    const st = computeNeoGeocentricState(neo, neo.closeApproachJd + t * spanDays);
    pts.push(st.posMeters);
  }
  return pts;
}
