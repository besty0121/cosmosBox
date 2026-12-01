import * as THREE from 'three';
import {
  EarthWeatherProbe,
  LiveEarthEvent,
  LiveEarthEventCategory,
  LiveEarthQuake,
  LiveEarthSatelliteOmm,
  LiveEarthTelemetry,
  LiveEarthVisualConfig,
} from '../types/cosmos';

export const DEFAULT_LIVE_EARTH_CONFIG: LiveEarthVisualConfig = {
  active: false,
  utcSync: true,
  cloudSource: 'geo_sat',
  showWindStreams: true,
  showSatellites: true,
  showQuakes: true,
  showPrecipRadar: false,
  showEvents: true,
  lightningEnabled: true,
};

export const DEFAULT_LIVE_EARTH_TELEMETRY: LiveEarthTelemetry = {
  loading: false,
  lastUpdatedIso: null,
  cloudsStatus: 'idle',
  windStatus: 'idle',
  geoSatStatus: 'idle',
  precipStatus: 'idle',
  spaceWeatherStatus: 'idle',
  eventsStatus: 'idle',
  satellitesStatus: 'idle',
  quakesStatus: 'idle',
  ecmwfObservedAt: null,
  geoSatObservedAt: null,
  precipObservedAt: null,
  eventsLatestAt: null,
  satellitesUpdatedAt: null,
  satelliteCount: 0,
  quakesLatestAt: null,
  quakeCount: 0,
  kpIndex: null,
  kpObservedAt: null,
  ovationTime: null,
  eventCount: 0,
  subsolarLat: null,
  subsolarLon: null,
};

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Parse UTC timestamps from Open-Meteo ("2026-11-27T08:45" without Z),
 * NOAA ("2026-11-27 03:00:00.000"), or standard ISO-Z strings into epoch ms.
 */
export function parseUtcTimestampMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s) return null;
  if (s.includes(' ') && !s.includes('T')) {
    s = s.replace(' ', 'T');
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    s = `${s}Z`;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Format UTC observation timestamp into local clock string + human relative latency (e.g. "16:45 (22分钟前)").
 */
export function formatTimestampAndAge(
  raw: string | null | undefined,
  fallback = '待获取'
): string {
  const ms = parseUtcTimestampMs(raw);
  if (ms === null) return fallback;
  const d = new Date(ms);
  const ageMin = Math.max(0, Date.now() - ms) / 60_000;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  let timeStr = `${hh}:${mm}`;
  let ageStr: string;
  if (ageMin < 2) {
    ageStr = '刚刚';
  } else if (ageMin < 60) {
    ageStr = `${Math.round(ageMin)}分钟前`;
  } else if (ageMin < 24 * 60) {
    const hrs = (ageMin / 60).toFixed(1).replace(/\.0$/, '');
    ageStr = `${hrs}小时前`;
  } else {
    timeStr = `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
    ageStr = `${Math.round(ageMin / 1440)}天前`;
  }
  return `${timeStr} (${ageStr})`;
}

export interface QuickEarthCity {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export const LIVE_EARTH_QUICK_CITIES: QuickEarthCity[] = [
  { id: 'beijing', name: '北京', lat: 39.904, lon: 116.407 },
  { id: 'tokyo', name: '东京', lat: 35.676, lon: 139.65 },
  { id: 'london', name: '伦敦', lat: 51.507, lon: -0.128 },
  { id: 'new_york', name: '纽约', lat: 40.713, lon: -74.006 },
  { id: 'sydney', name: '悉尼', lat: -33.869, lon: 151.209 },
];

const EARTH_OBLIQUITY_RAD = (23.44 * Math.PI) / 180;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const UP_Y = new THREE.Vector3(0, 1, 0);

/**
 * Convert geographic latitude / longitude (degrees) to unit vector on Three.js
 * SphereGeometry using standard equirectangular UV alignment (u=0.5 -> lon=0 -> +X).
 */
export function latLonToLocalUnit(
  latDeg: number,
  lonDeg: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const cosLat = Math.cos(lat);
  return out.set(cosLat * Math.cos(lon), Math.sin(lat), -cosLat * Math.sin(lon));
}

/**
 * Inverse of latLonToLocalUnit: converts unit point in Earth's local frame to degrees.
 */
export function localPointToLatLon(localUnit: THREE.Vector3): { lat: number; lon: number } {
  const ny = THREE.MathUtils.clamp(localUnit.y, -1, 1);
  const lat = Math.asin(ny) * RAD2DEG;
  const lon = Math.atan2(-localUnit.z, localUnit.x) * RAD2DEG;
  return { lat, lon };
}

export function formatLatLon(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

export function matchNearestCityLabel(lat: number, lon: number): string {
  for (const city of LIVE_EARTH_QUICK_CITIES) {
    const dLat = lat - city.lat;
    const dLon = ((lon - city.lon + 540) % 360) - 180;
    if (dLat * dLat + dLon * dLon <= 12.25) {
      return `${city.name} (${formatLatLon(lat, lon)})`;
    }
  }
  return `地球坐标 (${formatLatLon(lat, lon)})`;
}

/**
 * Compute current solar declination & subsolar longitude from real UTC clock.
 */
export function computeSubsolarPoint(date: Date): { latDeg: number; lonDeg: number } {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86_400_000) + 1;
  const latDeg = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const rawLon = ((12 - utcHours) * 15 + 540) % 360;
  const lonDeg = rawLon - 180;
  return { latDeg, lonDeg };
}

/**
 * Align Earth's 23.44° axial tilt quaternion & Y-spin rotation so the exact real-world
 * subsolar point faces sunDirWorld (synchronizing UTC day/night terminator globally).
 */
export function computeLiveEarthOrientation(
  date: Date,
  sunDirWorld: THREE.Vector3
): {
  tiltQuat: THREE.Quaternion;
  rotY: number;
  subsolarLat: number;
  subsolarLon: number;
} {
  const { latDeg: subsolarLat, lonDeg: subsolarLon } = computeSubsolarPoint(date);
  const sinDecl = Math.sin(subsolarLat * DEG2RAD);
  const sinObl = Math.sin(EARTH_OBLIQUITY_RAD);
  const cosObl = Math.cos(EARTH_OBLIQUITY_RAD);

  const sunHoriz = new THREE.Vector3(sunDirWorld.x, 0, sunDirWorld.z);
  if (sunHoriz.lengthSq() < 1e-6) {
    sunHoriz.set(1, 0, 0);
  } else {
    sunHoriz.normalize();
  }
  const perpHoriz = new THREE.Vector3(-sunHoriz.z, 0, sunHoriz.x);
  const perpMag = Math.sqrt(Math.max(0, sinObl * sinObl - sinDecl * sinDecl));

  const northWorld = new THREE.Vector3(
    sunHoriz.x * sinDecl + perpHoriz.x * perpMag,
    cosObl,
    sunHoriz.z * sinDecl + perpHoriz.z * perpMag
  ).normalize();

  const tiltQuat = new THREE.Quaternion().setFromUnitVectors(UP_Y, northWorld);
  const invTilt = tiltQuat.clone().invert();
  const sunLocalTilt = sunDirWorld.clone().normalize().applyQuaternion(invTilt);

  const sunLonTilt = Math.atan2(-sunLocalTilt.z, sunLocalTilt.x);
  const subsolarLonRad = subsolarLon * DEG2RAD;
  const rotY = sunLonTilt - subsolarLonRad;

  return { tiltQuat, rotY, subsolarLat, subsolarLon };
}

export function kpToAuroraIntensity(kp: number): number {
  return THREE.MathUtils.clamp(0.24 + (kp / 9) * 1.26, 0.24, 1.5);
}

function loadCorsImage(url: string, timeoutMs = 10000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        finish(img);
      } else {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

async function loadCorsImageWithRetry(
  url: string,
  timeoutMs = 16000
): Promise<HTMLImageElement | null> {
  const first = await loadCorsImage(url, timeoutMs);
  if (first) return first;
  await new Promise((r) => window.setTimeout(r, 400));
  return loadCorsImage(url, timeoutMs);
}

async function fetchTextWithTimeout(url: string, timeoutMs = 10000): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export interface LiveCloudGridResult {
  tex: THREE.DataTexture;
  coverGrid128x64: Uint8Array;
  windGrid128x64: Float32Array;
  observedAt: string | null;
}

let ecmwfCloudCache: {
  fetchedAt: number;
  coverGrid128x64: Uint8Array;
  windGrid128x64: Float32Array;
  observedAt: string | null;
} | null = null;

function createEcmwfDataTexture(buf: Uint8Array): THREE.DataTexture {
  const tex = new THREE.DataTexture(buf, 128, 64, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seamless global 3-layer cloud cover + 10m wind vector map via Open-Meteo ECMWF/GFS 10°×10°
 * batch grid (36×17 = 612 pts fetched in 2 parallel batches), bicubically upsampled to 128×64
 * RGBA cloud DataTexture + 128×64 [uEast, vNorth] km/h Float32 wind array.
 */
export async function fetchLiveCloudTexture(forceRefresh = false): Promise<LiveCloudGridResult | null> {
  if (
    !forceRefresh &&
    ecmwfCloudCache &&
    Date.now() - ecmwfCloudCache.fetchedAt < 10 * 60_000
  ) {
    const clonedBuf = new Uint8Array(ecmwfCloudCache.coverGrid128x64);
    return {
      tex: createEcmwfDataTexture(clonedBuf),
      coverGrid128x64: clonedBuf,
      windGrid128x64: new Float32Array(ecmwfCloudCache.windGrid128x64),
      observedAt: ecmwfCloudCache.observedAt,
    };
  }

  const COLS = 36;
  const LAT_BANDS = [-80, -70, -60, -50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80];
  const ROWS_WITH_POLES = LAT_BANDS.length + 2; // 19 rows: -90..+90 at 10-deg step
  const SPLIT_ROW = 9; // -80..0 (324 pts) & 10..80 (288 pts)

  const buildBatchUrl = (latSlice: number[]): string => {
    const lats: number[] = [];
    const lons: number[] = [];
    for (let r = 0; r < latSlice.length; r++) {
      for (let c = 0; c < COLS; c++) {
        lats.push(latSlice[r]);
        lons.push(-180 + c * 10);
      }
    }
    return (
      `https://api.open-meteo.com/v1/forecast?latitude=${lats.join(',')}&longitude=${lons.join(',')}` +
      '&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m'
    );
  };

  type BatchItem = {
    current?: {
      time?: string;
      cloud_cover?: number;
      cloud_cover_low?: number;
      cloud_cover_mid?: number;
      cloud_cover_high?: number;
      wind_speed_10m?: number;
      wind_direction_10m?: number;
    };
  };

  const fetchBatch = async (latSlice: number[], delayMs = 0): Promise<BatchItem[] | null> => {
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const url = buildBatchUrl(latSlice);
    const expected = latSlice.length * COLS;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, 800));
      }
      const text = await fetchTextWithTimeout(url, 12000);
      if (!text) continue;
      try {
        const json = JSON.parse(text);
        if (Array.isArray(json) && json.length >= expected) {
          return json as BatchItem[];
        }
      } catch {
        // retry once on transient response corruption
      }
    }
    return null;
  };

  const [batchA, batchB] = await Promise.all([
    fetchBatch(LAT_BANDS.slice(0, SPLIT_ROW), 0),
    fetchBatch(LAT_BANDS.slice(SPLIT_ROW), 180),
  ]);
  if (!batchA || !batchB) {
    if (ecmwfCloudCache) {
      const staleBuf = new Uint8Array(ecmwfCloudCache.coverGrid128x64);
      return {
        tex: createEcmwfDataTexture(staleBuf),
        coverGrid128x64: staleBuf,
        windGrid128x64: new Float32Array(ecmwfCloudCache.windGrid128x64),
        observedAt: ecmwfCloudCache.observedAt,
      };
    }
    return null;
  }
  const parsed = [...batchA, ...batchB];

  // Grid stored row-major [row][col][4] for cloud fractions, [row][col][2] for [uEast, vNorth] km/h
  const grid = new Float32Array(ROWS_WITH_POLES * COLS * 4);
  const wGrid = new Float32Array(ROWS_WITH_POLES * COLS * 2);
  let observedAt: string | null = null;
  for (let r = 0; r < LAT_BANDS.length; r++) {
    const destRow = r + 1;
    for (let c = 0; c < COLS; c++) {
      const cur = parsed[r * COLS + c]?.current;
      if (!observedAt && typeof cur?.time === 'string') {
        observedAt = cur.time;
      }
      const base = (destRow * COLS + c) * 4;
      grid[base] = clamp01(Number(cur?.cloud_cover ?? 0) / 100);
      grid[base + 1] = clamp01(Number(cur?.cloud_cover_low ?? cur?.cloud_cover ?? 0) / 100);
      grid[base + 2] = clamp01(Number(cur?.cloud_cover_mid ?? 0) / 100);
      grid[base + 3] = clamp01(Number(cur?.cloud_cover_high ?? 0) / 100);

      // Convert meteorological FROM-direction to East/North vector components in km/h
      const wspd = Number(cur?.wind_speed_10m ?? 0);
      const wdirRad = (Number(cur?.wind_direction_10m ?? 0) * Math.PI) / 180;
      const wBase = (destRow * COLS + c) * 2;
      wGrid[wBase] = Number.isFinite(wspd) ? -wspd * Math.sin(wdirRad) : 0;
      wGrid[wBase + 1] = Number.isFinite(wspd) ? -wspd * Math.cos(wdirRad) : 0;
    }
  }

  // Synthesize smooth azimuthal mean pole caps at row 0 (-90S) and row 18 (+90N)
  for (let ch = 0; ch < 4; ch++) {
    let southSum = 0;
    let northSum = 0;
    for (let c = 0; c < COLS; c++) {
      southSum += grid[(1 * COLS + c) * 4 + ch];
      northSum += grid[((ROWS_WITH_POLES - 2) * COLS + c) * 4 + ch];
    }
    const sMean = southSum / COLS;
    const nMean = northSum / COLS;
    for (let c = 0; c < COLS; c++) {
      grid[(0 * COLS + c) * 4 + ch] = sMean;
      grid[((ROWS_WITH_POLES - 1) * COLS + c) * 4 + ch] = nMean;
    }
  }

  // Periodic Catmull-Rom bicubic upsample to 128x64 RGBA DataTexture & wind vector grid
  const outW = 128;
  const outH = 64;
  const outBuf = new Uint8Array(outW * outH * 4);
  const windGrid128x64 = new Float32Array(outW * outH * 2);

  const sampleGridCell = (
    src: Float32Array,
    stride: number,
    r: number,
    c: number,
    ch: number
  ): number => {
    const rr = Math.max(0, Math.min(ROWS_WITH_POLES - 1, r));
    const cc = ((c % COLS) + COLS) % COLS;
    return src[(rr * COLS + cc) * stride + ch];
  };

  for (let y = 0; y < outH; y++) {
    const v = (y + 0.5) / outH;
    const gy = v * (ROWS_WITH_POLES - 1);
    const r1 = Math.floor(gy);
    const ty = gy - r1;

    for (let x = 0; x < outW; x++) {
      const u = (x + 0.5) / outW;
      const gx = u * COLS;
      const c1 = Math.floor(gx);
      const tx = gx - c1;

      const outIdx = (y * outW + x) * 4;
      for (let ch = 0; ch < 4; ch++) {
        const rowVals: [number, number, number, number] = [0, 0, 0, 0];
        for (let dy = -1; dy <= 2; dy++) {
          const p0 = sampleGridCell(grid, 4, r1 + dy, c1 - 1, ch);
          const p1 = sampleGridCell(grid, 4, r1 + dy, c1, ch);
          const p2 = sampleGridCell(grid, 4, r1 + dy, c1 + 1, ch);
          const p3 = sampleGridCell(grid, 4, r1 + dy, c1 + 2, ch);
          rowVals[dy + 1] = catmullRom(p0, p1, p2, p3, tx);
        }
        const val = clamp01(catmullRom(rowVals[0], rowVals[1], rowVals[2], rowVals[3], ty));
        outBuf[outIdx + ch] = Math.round(val * 255);
      }

      const wOutIdx = (y * outW + x) * 2;
      for (let wCh = 0; wCh < 2; wCh++) {
        const rowVals: [number, number, number, number] = [0, 0, 0, 0];
        for (let dy = -1; dy <= 2; dy++) {
          const p0 = sampleGridCell(wGrid, 2, r1 + dy, c1 - 1, wCh);
          const p1 = sampleGridCell(wGrid, 2, r1 + dy, c1, wCh);
          const p2 = sampleGridCell(wGrid, 2, r1 + dy, c1 + 1, wCh);
          const p3 = sampleGridCell(wGrid, 2, r1 + dy, c1 + 2, wCh);
          rowVals[dy + 1] = catmullRom(p0, p1, p2, p3, tx);
        }
        const wVal = catmullRom(rowVals[0], rowVals[1], rowVals[2], rowVals[3], ty);
        windGrid128x64[wOutIdx + wCh] = Math.max(-160, Math.min(160, wVal));
      }
    }
  }

  ecmwfCloudCache = {
    fetchedAt: Date.now(),
    coverGrid128x64: new Uint8Array(outBuf),
    windGrid128x64: new Float32Array(windGrid128x64),
    observedAt,
  };
  return {
    tex: createEcmwfDataTexture(outBuf),
    coverGrid128x64: outBuf,
    windGrid128x64,
    observedAt,
  };
}

interface GeoSatConfig {
  id: 'himawari' | 'goes_west' | 'goes_east';
  satLonDeg: number;
  irLayer: string;
  visLayer: string;
  /** GIBS Visible encoding exponent: Himawari AHI Band 3 = 1.0 (linear); GOES ABI Band 2 = 2.0 (sqrt-encoded -> linear = v * v). */
  visGamma: number;
}

export interface GeoSatSatelliteFrame {
  config: GeoSatConfig;
  irImg: HTMLImageElement;
  visImg: HTMLImageElement | null;
}

export interface GeoSatLayerBundle {
  satellites: GeoSatSatelliteFrame[];
}

const GEO_SAT_CONFIGS: readonly GeoSatConfig[] = [
  {
    id: 'himawari',
    satLonDeg: 140.7,
    irLayer: 'Himawari_AHI_Band13_Clean_Infrared',
    visLayer: 'Himawari_AHI_Band3_Red_Visible_1km',
    visGamma: 1.0,
  },
  {
    id: 'goes_west',
    satLonDeg: -137.0,
    irLayer: 'GOES-West_ABI_Band13_Clean_Infrared',
    visLayer: 'GOES-West_ABI_Band2_Red_Visible_1km',
    visGamma: 2.0,
  },
  {
    id: 'goes_east',
    satLonDeg: -75.2,
    irLayer: 'GOES-East_ABI_Band13_Clean_Infrared',
    visLayer: 'GOES-East_ABI_Band2_Red_Visible_1km',
    visGamma: 2.0,
  },
];

function buildGibsFullGlobeUrl(layer: string, bucketSuffix: string): string {
  return (
    'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?service=WMS&request=GetMap&version=1.3.0' +
    `&layers=${layer}&styles=&format=image/png&transparent=true` +
    `&width=2048&height=1024&crs=EPSG:4326&bbox=-90,-180,90,180${bucketSuffix}`
  );
}

/**
 * Fetch each geostationary satellite (Himawari-9, GOES-West, GOES-East) as a coherent full-globe
 * 2048×1024 frame for both Band 13 Clean IR and 1 km Daytime Visible without sub-bbox sector cuts.
 */
export async function fetchLiveGeoSatBundle(
  forceRefresh = false
): Promise<GeoSatLayerBundle | null> {
  const bucketSuffix = forceRefresh
    ? `&_t=${Date.now()}`
    : `&_t=${Math.floor(Date.now() / (10 * 60_000))}`;
  const frames = await Promise.all(
    GEO_SAT_CONFIGS.map(async (config): Promise<GeoSatSatelliteFrame | null> => {
      const [irImg, visImg] = await Promise.all([
        loadCorsImageWithRetry(buildGibsFullGlobeUrl(config.irLayer, bucketSuffix), 16000),
        loadCorsImageWithRetry(buildGibsFullGlobeUrl(config.visLayer, bucketSuffix), 16000),
      ]);
      if (!irImg) return null;
      return { config, irImg, visImg };
    })
  );

  const satellites = frames.filter((f): f is GeoSatSatelliteFrame => f !== null);
  return satellites.length > 0 ? { satellites } : null;
}

function boxSmoothPeriodicChannel(
  src: Float32Array,
  w: number,
  h: number,
  radius: number
): Float32Array {
  const totalPx = w * h;
  const invWin = 1 / (2 * radius + 1);
  const horiz = new Float32Array(totalPx);
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const xx = ((k % w) + w) % w;
      sum += src[rowOff + xx];
    }
    horiz[rowOff] = sum * invWin;
    for (let x = 1; x < w; x++) {
      const addX = (x + radius) % w;
      const subX = (x - radius - 1 + w) % w;
      sum += src[rowOff + addX] - src[rowOff + subX];
      horiz[rowOff + x] = sum * invWin;
    }
  }

  const out = new Float32Array(totalPx);
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const yy = Math.max(0, Math.min(h - 1, k));
      sum += horiz[yy * w + x];
    }
    out[x] = sum * invWin;
    for (let y = 1; y < h; y++) {
      const addY = Math.min(h - 1, y + radius);
      const subY = Math.max(0, y - radius - 1);
      sum += horiz[addY * w + x] - horiz[subY * w + x];
      out[y * w + x] = sum * invWin;
    }
  }
  return out;
}

/**
 * Derive a radiometrically calibrated GeoSat cloud mask + Band 13 color texture (flipY=true)
 * by blending each geostationary satellite independently according to its spherical view cosine
 * and inward periodic edge feather (linearizing GOES sqrt(R) vs Himawari linear reflectance).
 */
export function buildGeoSatTexturesFromBundle(
  bundle: GeoSatLayerBundle,
  ecmwfBuf128x64: Uint8Array | null
): { maskTex: THREE.DataTexture; colorTex: THREE.Texture } | null {
  if (bundle.satellites.length === 0) return null;

  const w = 2048;
  const h = 1024;
  const totalPx = w * h;

  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = w;
  scratchCanvas.height = h;
  const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!scratchCtx) return null;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const colorCtx = colorCanvas.getContext('2d');
  if (!colorCtx) return null;

  const sampleEcmwfTotal = (u: number, vSouthUp: number): number => {
    if (!ecmwfBuf128x64) return 1.0;
    const fx = u * 128 - 0.5;
    const fy = vSouthUp * 64 - 0.5;
    const x0 = ((Math.floor(fx) % 128) + 128) % 128;
    const x1 = (x0 + 1) % 128;
    const y0 = Math.max(0, Math.min(63, Math.floor(fy)));
    const y1 = Math.max(0, Math.min(63, y0 + 1));
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const c00 = ecmwfBuf128x64[(y0 * 128 + x0) * 4] / 255;
    const c10 = ecmwfBuf128x64[(y0 * 128 + x1) * 4] / 255;
    const c01 = ecmwfBuf128x64[(y1 * 128 + x0) * 4] / 255;
    const c11 = ecmwfBuf128x64[(y1 * 128 + x1) * 4] / 255;
    return (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty;
  };

  const latDegArr = new Float32Array(h);
  const sinLatArr = new Float32Array(h);
  const cosLatArr = new Float32Array(h);
  const vSouthUpArr = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    const vNorthUp = (y + 0.5) / h;
    vSouthUpArr[y] = 1 - vNorthUp;
    const latDeg = 90 - vNorthUp * 180;
    const latRad = latDeg * DEG2RAD;
    latDegArr[y] = latDeg;
    sinLatArr[y] = Math.sin(latRad);
    cosLatArr[y] = Math.cos(latRad);
  }

  const uArr = new Float32Array(w);
  const lonDegArr = new Float32Array(w);
  const lonRadArr = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w;
    const lonDeg = u * 360 - 180;
    uArr[x] = u;
    lonDegArr[x] = lonDeg;
    lonRadArr[x] = lonDeg * DEG2RAD;
  }

  const now = new Date();
  const subNow = computeSubsolarPoint(now);
  const subObs = computeSubsolarPoint(new Date(now.getTime() - 30 * 60_000));
  const subLatRadNow = subNow.latDeg * DEG2RAD;
  const subLonRadNow = subNow.lonDeg * DEG2RAD;
  const sinSubLatNow = Math.sin(subLatRadNow);
  const cosSubLatNow = Math.cos(subLatRadNow);
  const subLatRadObs = subObs.latDeg * DEG2RAD;
  const subLonRadObs = subObs.lonDeg * DEG2RAD;
  const sinSubLatObs = Math.sin(subLatRadObs);
  const cosSubLatObs = Math.cos(subLatRadObs);

  const irWSum = new Float32Array(totalPx);
  const irCloudSum = new Float32Array(totalPx);
  const chromaSum = new Float32Array(totalPx);
  const colorRSum = new Float32Array(totalPx);
  const colorGSum = new Float32Array(totalPx);
  const colorBSum = new Float32Array(totalPx);
  const visWSum = new Float32Array(totalPx);
  const visCloudSum = new Float32Array(totalPx);
  const maxVisCov = new Float32Array(totalPx);
  const diskMaskAcc = new Float32Array(totalPx);

  const irCov = new Float32Array(totalPx);
  const visCov = new Float32Array(totalPx);
  const cosLonDiff = new Float32Array(w);

  for (const sat of bundle.satellites) {
    scratchCtx.clearRect(0, 0, w, h);
    scratchCtx.drawImage(sat.irImg, 0, 0, w, h);
    let irRgba: Uint8ClampedArray;
    try {
      irRgba = scratchCtx.getImageData(0, 0, w, h).data;
    } catch {
      continue;
    }

    for (let i = 0; i < totalPx; i++) {
      irCov[i] = irRgba[i * 4 + 3] >= 8 ? 1 : 0;
    }
    const irBlur = boxSmoothPeriodicChannel(irCov, w, h, 24);

    let visRgba: Uint8ClampedArray | null = null;
    let visBlur: Float32Array | null = null;
    if (sat.visImg) {
      scratchCtx.clearRect(0, 0, w, h);
      scratchCtx.drawImage(sat.visImg, 0, 0, w, h);
      try {
        visRgba = scratchCtx.getImageData(0, 0, w, h).data;
        for (let i = 0; i < totalPx; i++) {
          visCov[i] = visRgba[i * 4 + 3] >= 8 ? 1 : 0;
        }
        visBlur = boxSmoothPeriodicChannel(visCov, w, h, 24);
      } catch {
        visRgba = null;
        visBlur = null;
      }
    }

    for (let x = 0; x < w; x++) {
      cosLonDiff[x] = Math.cos((lonDegArr[x] - sat.config.satLonDeg) * DEG2RAD);
    }
    const isSqrtVis = sat.config.visGamma === 2.0;

    for (let y = 0; y < h; y++) {
      const latDeg = latDegArr[y];
      const absLat = Math.abs(latDeg);
      const sinLat = sinLatArr[y];
      const cosLat = cosLatArr[y];
      const vSouthUp = vSouthUpArr[y];
      const rowOff = y * w;

      for (let x = 0; x < w; x++) {
        const idx = rowOff + x;
        if (irCov[idx] <= 0.5) continue;

        const cosView = cosLat * cosLonDiff[x];
        if (cosView <= 0.14) continue;

        const irFeather = clamp01((irBlur[idx] - 0.52) / 0.48);
        if (irFeather <= 0.001) continue;

        const angW = Math.pow(smoothstep01(0.16, 0.72, cosView), 2.8);
        const wIr = angW * irFeather;
        if (wIr <= 1e-4) continue;

        const satDiskFade = irFeather * smoothstep01(0.18, 0.56, cosView);
        if (satDiskFade > diskMaskAcc[idx]) {
          diskMaskAcc[idx] = satDiskFade;
        }

        const p = idx * 4;
        const irR = irRgba[p];
        const irG = irRgba[p + 1];
        const irB = irRgba[p + 2];
        const r = irR / 255;
        const g = irG / 255;
        const b = irB / 255;
        const vMax = Math.max(r, g, b);
        const vMin = Math.min(r, g, b);
        const vSat = (vMax - vMin) / Math.max(vMax, 1e-4);

        const chroma = smoothstep01(0.14, 0.36, vSat) * smoothstep01(0.28, 0.52, vMax);
        const grayCloud = Math.pow(smoothstep01(0.42, 0.96, vMax), 1.25);
        let irCloud = Math.max(grayCloud, chroma * 0.92);

        const u = uArr[x];
        let ecmwfCov = 1.0;
        let ecmwfSampled = false;
        if (ecmwfBuf128x64 && absLat > 34) {
          ecmwfCov = sampleEcmwfTotal(u, vSouthUp);
          ecmwfSampled = true;
          const coldLatWeight = smoothstep01(34, 48, absLat);
          const coldGuard =
            1 - coldLatWeight * (1 - Math.max(chroma, smoothstep01(0.04, 0.22, ecmwfCov)));
          irCloud *= coldGuard;
        }

        irWSum[idx] += wIr;
        irCloudSum[idx] += irCloud * wIr;
        chromaSum[idx] += chroma * wIr;
        colorRSum[idx] += irR * wIr;
        colorGSum[idx] += irG * wIr;
        colorBSum[idx] += irB * wIr;

        if (visRgba && visBlur && visCov[idx] > 0.5 && cosView > 0.40) {
          const visFeather = clamp01((visBlur[idx] - 0.52) / 0.48);
          if (visFeather > 0.002) {
            const lonRad = lonRadArr[x];
            const cosZNow =
              sinLat * sinSubLatNow + cosLat * cosSubLatNow * Math.cos(lonRad - subLonRadNow);
            const cosZObs =
              sinLat * sinSubLatObs + cosLat * cosSubLatObs * Math.cos(lonRad - subLonRadObs);
            const cosZMin = Math.min(cosZNow, cosZObs);
            const dayWeight = smoothstep01(0.22, 0.44, cosZMin);
            if (dayWeight > 0.005) {
              const cosZDen = Math.max(Math.max(cosZNow, cosZObs), 0.28);
              const viewGuard = smoothstep01(0.42, 0.66, cosView);
              const visRaw = visRgba[p] / 255;
              const visLin = isSqrtVis ? visRaw * visRaw : visRaw;
              const rayleigh = (0.016 / Math.max(cosView, 0.40)) * (1 + 0.35 / cosZDen);
              const visAlbedo = clamp01((visLin - rayleigh) / cosZDen);
              let visCloud = Math.pow(smoothstep01(0.14, 0.70, visAlbedo), 1.05);
              if (ecmwfBuf128x64 && absLat > 32 && visAlbedo < 0.34) {
                if (!ecmwfSampled) {
                  ecmwfCov = sampleEcmwfTotal(u, vSouthUp);
                }
                const dryLat = smoothstep01(32, 40, absLat);
                const lowAlb = 1 - smoothstep01(0.22, 0.34, visAlbedo);
                const desertGuard =
                  1 - dryLat * lowAlb * (1 - smoothstep01(0.02, 0.14, ecmwfCov)) * 0.72;
                visCloud *= desertGuard;
              }
              const visAngW = Math.pow(smoothstep01(0.40, 0.70, cosView), 2.2) * visFeather;
              visWSum[idx] += visAngW;
              visCloudSum[idx] += visCloud * dayWeight * visAngW;
              const vCov = viewGuard * visFeather;
              if (vCov > maxVisCov[idx]) {
                maxVisCov[idx] = vCov;
              }
            }
          }
        }
      }
    }
  }

  const maskBuf = new Uint8Array(totalPx * 4);
  const colorImgData = colorCtx.createImageData(w, h);
  const colorData = colorImgData.data;

  for (let i = 0; i < totalPx; i++) {
    const wIrTot = irWSum[i];
    const dMask = diskMaskAcc[i];
    if (wIrTot <= 1e-4 || dMask <= 0.001) continue;

    const invW = 1 / wIrTot;
    const irCloud = irCloudSum[i] * invW;
    const chroma = chromaSum[i] * invW;
    const visCloud = visWSum[i] > 1e-4 ? (visCloudSum[i] / visWSum[i]) * maxVisCov[i] : 0;
    const satCloud = Math.max(irCloud, visCloud);

    const p = i * 4;
    maskBuf[p] = Math.round(clamp01(satCloud) * 255);
    maskBuf[p + 1] = Math.round(clamp01(dMask) * 255);
    maskBuf[p + 2] = Math.round(clamp01(chroma) * 255);
    maskBuf[p + 3] = Math.round(clamp01(irCloud) * 255);

    colorData[p] = Math.min(255, Math.round(colorRSum[i] * invW));
    colorData[p + 1] = Math.min(255, Math.round(colorGSum[i] * invW));
    colorData[p + 2] = Math.min(255, Math.round(colorBSum[i] * invW));
    colorData[p + 3] = 255;
  }

  colorCtx.putImageData(colorImgData, 0, 0);

  const maskTex = new THREE.DataTexture(maskBuf, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  maskTex.flipY = true;
  maskTex.generateMipmaps = true;
  maskTex.colorSpace = THREE.NoColorSpace;
  maskTex.wrapS = THREE.RepeatWrapping;
  maskTex.wrapT = THREE.ClampToEdgeWrapping;
  maskTex.minFilter = THREE.LinearMipmapLinearFilter;
  maskTex.magFilter = THREE.LinearFilter;
  maskTex.needsUpdate = true;

  const colorTex = new THREE.Texture(colorCanvas);
  colorTex.generateMipmaps = true;
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.minFilter = THREE.LinearMipmapLinearFilter;
  colorTex.magFilter = THREE.LinearFilter;
  colorTex.needsUpdate = true;

  return { maskTex, colorTex };
}

let gibsCapCache: { fetchedAt: number; geoSatTime: string | null; precipTime: string | null } | null =
  null;

function extractGibsLayerLatestTime(xml: string, layerName: string): string | null {
  const marker = `<Name>${layerName}</Name>`;
  const idx = xml.indexOf(marker);
  if (idx < 0) return null;
  const block = xml.slice(idx, idx + 2500);
  const dimIdx = block.indexOf('<Dimension');
  if (dimIdx < 0) return null;
  const dimEnd = block.indexOf('</Dimension>', dimIdx);
  const dimSlice = block.slice(dimIdx, dimEnd > dimIdx ? dimEnd + 12 : dimIdx + 600);
  const defMatch = dimSlice.match(/default="(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)"/);
  if (defMatch) return defMatch[1];
  const allTimes = dimSlice.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/g);
  return allTimes && allTimes.length > 0 ? allTimes[allTimes.length - 1] : null;
}

/**
 * Parse exact latest observation ISO timestamps from NASA GIBS WMS GetCapabilities
 * for Himawari/GOES Band 13 IR and IMERG 30-min Precipitation (10-min cache).
 */
export async function fetchGibsLatestTimestamps(forceRefresh = false): Promise<{
  geoSatTime: string | null;
  precipTime: string | null;
}> {
  if (!forceRefresh && gibsCapCache && Date.now() - gibsCapCache.fetchedAt < 10 * 60_000) {
    return { geoSatTime: gibsCapCache.geoSatTime, precipTime: gibsCapCache.precipTime };
  }
  const url =
    'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?service=WMS&request=GetCapabilities&version=1.3.0';
  const xml = await fetchTextWithTimeout(url, 15000);
  if (!xml) {
    return {
      geoSatTime: gibsCapCache?.geoSatTime ?? null,
      precipTime: gibsCapCache?.precipTime ?? null,
    };
  }
  const geoSatTime =
    extractGibsLayerLatestTime(xml, 'Himawari_AHI_Band13_Clean_Infrared') ??
    extractGibsLayerLatestTime(xml, 'GOES-West_ABI_Band13_Clean_Infrared') ??
    extractGibsLayerLatestTime(xml, 'GOES-East_ABI_Band13_Clean_Infrared');
  const precipTime = extractGibsLayerLatestTime(xml, 'IMERG_Precipitation_Rate_30min');
  gibsCapCache = { fetchedAt: Date.now(), geoSatTime, precipTime };
  return { geoSatTime, precipTime };
}

/**
 * NASA GIBS GPM IMERG 30-min real-time precipitation radar WMS layer (EPSG:4326).
 */
export async function fetchLivePrecipTexture(forceRefresh = false): Promise<THREE.Texture | null> {
  const bucket = forceRefresh
    ? `&_t=${Date.now()}`
    : `&_t=${Math.floor(Date.now() / (15 * 60_000))}`;
  const url =
    'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?service=WMS&request=GetMap&version=1.3.0&layers=IMERG_Precipitation_Rate_30min&styles=&format=image/png&transparent=true&width=1024&height=512&crs=EPSG:4326&bbox=-90,-180,90,180' +
    bucket;
  const img = await loadCorsImage(url, 12000);
  if (!img) return null;

  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * NOAA SWPC live Planetary Kp index + OVATION 30-min global aurora oval probability texture.
 */
export async function fetchLiveSpaceWeather(): Promise<{
  kpIndex: number | null;
  kpObservedAt: string | null;
  ovationTex: THREE.DataTexture | null;
  ovationTime: string | null;
}> {
  const [kpText, ovText] = await Promise.all([
    fetchTextWithTimeout('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', 10000),
    fetchTextWithTimeout('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json', 12000),
  ]);

  let kpIndex: number | null = null;
  let kpObservedAt: string | null = null;

  if (kpText) {
    try {
      const parsed = JSON.parse(kpText) as unknown[];
      for (let i = parsed.length - 1; i >= 0; i--) {
        const entry = parsed[i];
        if (Array.isArray(entry) && entry.length >= 2) {
          const val = Number(entry[1]);
          if (Number.isFinite(val)) {
            kpIndex = val;
            kpObservedAt = typeof entry[0] === 'string' ? entry[0] : null;
            break;
          }
        } else if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const val = Number(rec.Kp ?? rec.kp_index ?? rec.kp);
          if (Number.isFinite(val)) {
            kpIndex = val;
            kpObservedAt = typeof rec.time_tag === 'string' ? rec.time_tag : null;
            break;
          }
        }
      }
    } catch {
      // Ignore malformed Kp payload
    }
  }

  let ovationTex: THREE.DataTexture | null = null;
  let ovationTime: string | null = null;

  if (ovText) {
    try {
      const ov = JSON.parse(ovText) as {
        'Forecast Time'?: string;
        forecast_time?: string;
        coordinates?: [number, number, number][];
      };
      ovationTime = ov['Forecast Time'] ?? ov.forecast_time ?? null;
      if (Array.isArray(ov.coordinates) && ov.coordinates.length > 0) {
        const w = 360;
        const h = 181;
        const buf = new Uint8Array(w * h * 4);
        for (let i = 0; i < buf.length; i += 4) {
          buf[i + 3] = 255;
        }
        for (const pt of ov.coordinates) {
          if (!Array.isArray(pt) || pt.length < 3) continue;
          const lon = Number(pt[0]);
          const lat = Number(pt[1]);
          const prob = Number(pt[2]);
          if (!Number.isFinite(lon) || !Number.isFinite(lat) || !Number.isFinite(prob)) continue;
          // Map Greenwich lon=0 to u=0.5 (col=180) matching Three.js SphereGeometry UV
          const col = (((Math.round(lon) % 360) + 360 + 180) % 360);
          const row = Math.min(180, Math.max(0, Math.round(lat + 90)));
          const v = Math.min(255, Math.max(0, Math.round(prob * 2.55)));
          const idx = (row * w + col) * 4;
          buf[idx] = v;
          buf[idx + 1] = v;
          buf[idx + 2] = v;
          buf[idx + 3] = 255;
        }
        ovationTex = new THREE.DataTexture(buf, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
        ovationTex.flipY = false;
        ovationTex.generateMipmaps = false;
        ovationTex.wrapS = THREE.RepeatWrapping;
        ovationTex.wrapT = THREE.ClampToEdgeWrapping;
        ovationTex.minFilter = THREE.LinearFilter;
        ovationTex.magFilter = THREE.LinearFilter;
        ovationTex.colorSpace = THREE.NoColorSpace;
        ovationTex.needsUpdate = true;
      }
    } catch {
      // Ignore malformed OVATION payload
    }
  }

  return { kpIndex, kpObservedAt, ovationTex, ovationTime };
}

function extractGeometryPoint(geom: { type?: string; coordinates?: unknown }): [number, number] | null {
  if (!geom || !geom.coordinates) return null;
  if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
    const lon = Number(geom.coordinates[0]);
    const lat = Number(geom.coordinates[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return [lon, lat];
  } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && Array.isArray(geom.coordinates[0])) {
    const ring = geom.coordinates[0] as unknown[];
    let sumLon = 0;
    let sumLat = 0;
    let count = 0;
    for (const c of ring) {
      if (Array.isArray(c) && c.length >= 2) {
        sumLon += Number(c[0]);
        sumLat += Number(c[1]);
        count++;
      }
    }
    if (count > 0) return [sumLon / count, sumLat / count];
  }
  return null;
}

/**
 * NASA EONET v3 global active natural events (cyclones, volcanoes, wildfires).
 */
export async function fetchLiveEarthEvents(): Promise<LiveEarthEvent[]> {
  const text = await fetchTextWithTimeout(
    'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=60',
    10000
  );
  if (!text) return [];

  try {
    const data = JSON.parse(text) as {
      events?: Array<{
        id: string;
        title: string;
        description?: string | null;
        categories?: Array<{ id: string }>;
        geometry?: Array<{ date?: string; type?: string; coordinates?: unknown }>;
      }>;
    };
    if (!Array.isArray(data.events)) return [];

    const storms: LiveEarthEvent[] = [];
    const volcanoes: LiveEarthEvent[] = [];
    const fires: LiveEarthEvent[] = [];

    for (const ev of data.events) {
      const catId = ev.categories?.[0]?.id;
      if (catId !== 'severeStorms' && catId !== 'volcanoes' && catId !== 'wildfires') continue;
      const latestGeom = ev.geometry?.[ev.geometry.length - 1];
      if (!latestGeom) continue;
      const pt = extractGeometryPoint(latestGeom);
      if (!pt) continue;
      const item: LiveEarthEvent = {
        id: ev.id,
        title: ev.title,
        category: catId,
        lon: pt[0],
        lat: pt[1],
        date: latestGeom.date ?? '',
        description: ev.description ?? undefined,
      };
      if (catId === 'severeStorms') storms.push(item);
      else if (catId === 'volcanoes') volcanoes.push(item);
      else fires.push(item);
    }

    return [...storms.slice(0, 8), ...volcanoes.slice(0, 6), ...fires.slice(0, 6)];
  } catch {
    return [];
  }
}

function decodeWmoWeather(code: number): { label: string; emoji: string } {
  if (code === 0) return { label: '晴朗无云', emoji: '☀️' };
  if (code <= 2) return { label: '少云 / 局部多云', emoji: '⛅' };
  if (code === 3) return { label: '阴天厚云', emoji: '☁️' };
  if (code === 45 || code === 48) return { label: '雾 / 冻雾', emoji: '🌫️' };
  if (code >= 51 && code <= 57) return { label: '毛毛雨', emoji: '🌦️' };
  if (code >= 61 && code <= 67) return { label: code >= 65 ? '强降雨' : '降雨', emoji: '🌧️' };
  if (code >= 71 && code <= 77) return { label: '降雪 / 冰晶', emoji: '❄️' };
  if (code >= 80 && code <= 82) return { label: '阵雨', emoji: '🌦️' };
  if (code === 85 || code === 86) return { label: '阵雪', emoji: '🌨️' };
  if (code >= 95) return { label: '强对流雷暴', emoji: '⛈️' };
  return { label: '多变天气', emoji: '🌤️' };
}

function formatWindDirection(deg: number): string {
  const dirs = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

function formatLocalSolarTime(lon: number, now = new Date()): string {
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const offsetMinutes = Math.round((lon / 15) * 60);
  const localMinutes = ((utcMinutes + offsetMinutes) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(localMinutes / 60)).padStart(2, '0');
  const mm = String(localMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

const pointWeatherCache = new Map<string, { fetchedAt: number; data: EarthWeatherProbe }>();

/**
 * Open-Meteo real-time local surface weather lookup for any lat/lon on Earth.
 */
export async function fetchPointWeather(
  lat: number,
  lon: number,
  labelOverride?: string,
  eventMeta?: { title: string; category: LiveEarthEventCategory },
  quakeMeta?: EarthWeatherProbe['quakeMeta']
): Promise<EarthWeatherProbe> {
  const label = labelOverride ?? matchNearestCityLabel(lat, lon);
  const localSolarTime = formatLocalSolarTime(lon);
  const cacheKey = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  const cached = pointWeatherCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 5 * 60_000) {
    return {
      ...cached.data,
      label,
      localSolarTime,
      eventTitle: eventMeta?.title,
      eventCategory: eventMeta?.category,
      quakeMeta,
    };
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m';

  let text = await fetchTextWithTimeout(url, 10000);
  if (!text) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    text = await fetchTextWithTimeout(url, 10000);
  }
  if (!text) {
    return {
      lat,
      lon,
      label,
      loading: false,
      localSolarTime,
      error: '实时气象站连接超时，当前处于离线状态',
      eventTitle: eventMeta?.title,
      eventCategory: eventMeta?.category,
      quakeMeta,
    };
  }

  try {
    const json = JSON.parse(text) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        weather_code?: number;
        cloud_cover?: number;
        surface_pressure?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
      };
    };
    const c = json.current;
    if (!c) {
      throw new Error('Missing current payload');
    }
    const code = Number(c.weather_code ?? 0);
    const decoded = decodeWmoWeather(code);
    const windDeg = Number(c.wind_direction_10m ?? 0);

    const probe: EarthWeatherProbe = {
      lat,
      lon,
      label,
      loading: false,
      temperatureC: c.temperature_2m,
      apparentTempC: c.apparent_temperature,
      humidityPct: c.relative_humidity_2m,
      precipitationMm: c.precipitation,
      cloudCoverPct: c.cloud_cover,
      pressureHpa: c.surface_pressure,
      windSpeedKmh: c.wind_speed_10m,
      windDirDeg: windDeg,
      windDirLabel: formatWindDirection(windDeg),
      weatherCode: code,
      weatherLabel: decoded.label,
      weatherEmoji: decoded.emoji,
      localSolarTime,
      observedTime: c.time,
      eventTitle: eventMeta?.title,
      eventCategory: eventMeta?.category,
      quakeMeta,
    };
    pointWeatherCache.set(cacheKey, { fetchedAt: Date.now(), data: probe });
    return probe;
  } catch {
    return {
      lat,
      lon,
      label,
      loading: false,
      localSolarTime,
      error: '气象数据解析失败',
      eventTitle: eventMeta?.title,
      eventCategory: eventMeta?.category,
      quakeMeta,
    };
  }
}

// ============================================================================
// LEO SPACE STATIONS (CelesTrak OMM + Kepler/J2 Propagator) & USGS EARTHQUAKES
// ============================================================================

const GM_EARTH_KM3_S2 = 398600.4418;
const R_EQ_EARTH_KM = 6378.137;
const R_MEAN_EARTH_KM = 6371.0;
const J2_EARTH = 1.08262668e-3;

interface TrackedStationMeta {
  noradId: number;
  displayName: string;
  color: string;
  fallbackMeanMotion: number;
  fallbackEcc: number;
  fallbackIncDeg: number;
  fallbackRaanDeg: number;
  fallbackArgpDeg: number;
  fallbackMeanAnomDeg: number;
}

const TRACKED_STATIONS: TrackedStationMeta[] = [
  {
    noradId: 25544,
    displayName: 'ISS 国际空间站',
    color: '#5ce1ff',
    fallbackMeanMotion: 15.4965,
    fallbackEcc: 0.00074,
    fallbackIncDeg: 51.631,
    fallbackRaanDeg: 200.59,
    fallbackArgpDeg: 78.49,
    fallbackMeanAnomDeg: 45.0,
  },
  {
    noradId: 48274,
    displayName: '中国空间站·天宫',
    color: '#ffc86b',
    fallbackMeanMotion: 15.5984,
    fallbackEcc: 0.00095,
    fallbackIncDeg: 41.471,
    fallbackRaanDeg: 36.68,
    fallbackArgpDeg: 318.74,
    fallbackMeanAnomDeg: 185.0,
  },
  {
    noradId: 20580,
    displayName: '哈勃太空望远镜 (HST)',
    color: '#c4a6ff',
    fallbackMeanMotion: 15.3245,
    fallbackEcc: 0.00022,
    fallbackIncDeg: 28.475,
    fallbackRaanDeg: 29.14,
    fallbackArgpDeg: 176.9,
    fallbackMeanAnomDeg: 290.0,
  },
];

/**
 * Propagate NORAD OMM mean orbital elements (Kepler + first-order J2 secular precession + IAU GMST)
 * to instantaneous geodetic sub-satellite coordinates, altitude (km), and orbital speed (km/s).
 */
export function propagateOmmToGeodetic(
  omm: LiveEarthSatelliteOmm,
  dateMs: number
): { lat: number; lon: number; altKm: number; speedKms: number } {
  const epochMs = parseUtcTimestampMs(omm.epochIso) ?? dateMs;
  const dtSec = (dateMs - epochMs) / 1000;

  const n0 = (omm.meanMotionRevPerDay * 2 * Math.PI) / 86400;
  const a = Math.cbrt(GM_EARTH_KM3_S2 / (n0 * n0));
  const e = Math.min(0.25, Math.max(0, omm.eccentricity));
  const inc = omm.inclinationDeg * DEG2RAD;
  const p = a * (1 - e * e);

  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);
  const j2Factor = J2_EARTH * Math.pow(R_EQ_EARTH_KM / p, 2) * n0;
  const raanDot = -1.5 * j2Factor * cosI;
  const argpDot = 0.75 * j2Factor * (5 * cosI * cosI - 1);

  const raan = omm.raanDeg * DEG2RAD + raanDot * dtSec;
  const argp = omm.argPericenterDeg * DEG2RAD + argpDot * dtSec;
  const mRaw = (omm.meanAnomalyDeg * DEG2RAD + n0 * dtSec) % (2 * Math.PI);
  const M = mRaw < 0 ? mRaw + 2 * Math.PI : mRaw;

  let E = M + e * Math.sin(M);
  for (let i = 0; i < 4; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    E -= f / Math.max(1e-6, fp);
  }

  const sinE = Math.sin(E);
  const cosE = Math.cos(E);
  const nu = Math.atan2(Math.sqrt(Math.max(0, 1 - e * e)) * sinE, cosE - e);
  const uArg = argp + nu;
  const rKm = a * (1 - e * cosE);
  const altKm = Math.max(120, rKm - R_MEAN_EARTH_KM);
  const speedKms = Math.sqrt(GM_EARTH_KM3_S2 * (2 / rKm - 1 / a));

  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosU = Math.cos(uArg);
  const sinU = Math.sin(uArg);

  const xEci = rKm * (cosO * cosU - sinO * sinU * cosI);
  const yEci = rKm * (sinO * cosU + cosO * sinU * cosI);
  const zEci = rKm * (sinU * sinI);

  const jd = dateMs / 86_400_000 + 2440587.5;
  const d = jd - 2451545.0;
  const gmstDeg = (((280.46061837 + 360.98564736629 * d) % 360) + 360) % 360;
  const gmst = gmstDeg * DEG2RAD;
  const cosG = Math.cos(gmst);
  const sinG = Math.sin(gmst);

  const xEcef = xEci * cosG + yEci * sinG;
  const yEcef = -xEci * sinG + yEci * cosG;
  const zEcef = zEci;

  const lat = Math.asin(Math.max(-1, Math.min(1, zEcef / rKm))) * RAD2DEG;
  const lon = Math.atan2(yEcef, xEcef) * RAD2DEG;
  return { lat, lon, altKm, speedKms };
}

/**
 * Compute visual orbital sphere radius from km altitude cleanly above clouds (~1.015) and radar.
 */
export function orbitalAltitudeToSceneRadius(altKm: number): number {
  return 1.072 + Math.max(0, Math.min(0.06, ((altKm - 350) / 6371) * 0.9));
}

/**
 * Sample Earth-fixed (ECEF) 3D track points spanning [-15 min .. +80 min] around dateMs.
 */
export function sampleSatelliteOrbitTrack(
  omm: LiveEarthSatelliteOmm,
  dateMs: number,
  steps = 96
): Array<{ pos: THREE.Vector3; lat: number; lon: number; altKm: number; tNorm: number }> {
  const startOffsetMs = -15 * 60_000;
  const spanMs = 95 * 60_000;
  const pts: Array<{ pos: THREE.Vector3; lat: number; lon: number; altKm: number; tNorm: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const tNorm = i / steps;
    const tMs = dateMs + startOffsetMs + spanMs * tNorm;
    const state = propagateOmmToGeodetic(omm, tMs);
    const radius = orbitalAltitudeToSceneRadius(state.altKm);
    const pos = latLonToLocalUnit(state.lat, state.lon, new THREE.Vector3()).multiplyScalar(radius);
    pts.push({ pos, lat: state.lat, lon: state.lon, altKm: state.altKm, tNorm });
  }
  return pts;
}

type CelesTrakGpRecord = {
  NORAD_CAT_ID?: number;
  OBJECT_NAME?: string;
  EPOCH?: string;
  MEAN_MOTION?: number;
  ECCENTRICITY?: number;
  INCLINATION?: number;
  RA_OF_ASC_NODE?: number;
  ARG_OF_PERICENTER?: number;
  MEAN_ANOMALY?: number;
};

function parseCelesTrakRecord(
  rec: CelesTrakGpRecord,
  meta: TrackedStationMeta
): LiveEarthSatelliteOmm {
  return {
    noradId: meta.noradId,
    name: String(rec.OBJECT_NAME ?? meta.displayName),
    displayName: meta.displayName,
    color: meta.color,
    epochIso: String(rec.EPOCH ?? new Date().toISOString()),
    meanMotionRevPerDay: Number(rec.MEAN_MOTION ?? meta.fallbackMeanMotion),
    eccentricity: Number(rec.ECCENTRICITY ?? meta.fallbackEcc),
    inclinationDeg: Number(rec.INCLINATION ?? meta.fallbackIncDeg),
    raanDeg: Number(rec.RA_OF_ASC_NODE ?? meta.fallbackRaanDeg),
    argPericenterDeg: Number(rec.ARG_OF_PERICENTER ?? meta.fallbackArgpDeg),
    meanAnomalyDeg: Number(rec.MEAN_ANOMALY ?? meta.fallbackMeanAnomDeg),
    isFallback: false,
  };
}

function buildFallbackStationOmm(meta: TrackedStationMeta): LiveEarthSatelliteOmm {
  return {
    noradId: meta.noradId,
    name: meta.displayName,
    displayName: meta.displayName,
    color: meta.color,
    epochIso: new Date().toISOString(),
    meanMotionRevPerDay: meta.fallbackMeanMotion,
    eccentricity: meta.fallbackEcc,
    inclinationDeg: meta.fallbackIncDeg,
    raanDeg: meta.fallbackRaanDeg,
    argPericenterDeg: meta.fallbackArgpDeg,
    meanAnomalyDeg: meta.fallbackMeanAnomDeg,
    isFallback: true,
  };
}

let satCache: {
  fetchedAt: number;
  items: LiveEarthSatelliteOmm[];
  updatedAt: string | null;
  isFallback: boolean;
} | null = null;

/**
 * Fetch live CelesTrak NORAD OMM orbital elements for ISS (25544), CSS Tiangong (48274), and HST (20580).
 * Cached 15 minutes with automatic fallback nominal elements if offline.
 */
export async function fetchLiveSatellites(forceRefresh = false): Promise<{
  items: LiveEarthSatelliteOmm[];
  updatedAt: string | null;
  isFallback: boolean;
}> {
  if (!forceRefresh && satCache && Date.now() - satCache.fetchedAt < 15 * 60_000) {
    return {
      items: satCache.items,
      updatedAt: satCache.updatedAt,
      isFallback: satCache.isFallback,
    };
  }

  const [stationsText, hstText] = await Promise.all([
    fetchTextWithTimeout('https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json', 10000),
    fetchTextWithTimeout('https://celestrak.org/NORAD/elements/gp.php?CATNR=20580&FORMAT=json', 10000),
  ]);

  const byId = new Map<number, CelesTrakGpRecord>();
  const absorbPayload = (rawText: string | null) => {
    if (!rawText) return;
    try {
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        for (const rec of parsed as CelesTrakGpRecord[]) {
          const id = Number(rec?.NORAD_CAT_ID);
          if (Number.isFinite(id) && !byId.has(id)) {
            byId.set(id, rec);
          }
        }
      }
    } catch {
      // Ignore invalid GP JSON
    }
  };
  absorbPayload(stationsText);
  absorbPayload(hstText);

  let liveHits = 0;
  let newestEpochIso: string | null = null;
  let newestMs = -Infinity;
  const items: LiveEarthSatelliteOmm[] = TRACKED_STATIONS.map((meta) => {
    const rec = byId.get(meta.noradId);
    if (rec && Number.isFinite(Number(rec.MEAN_MOTION))) {
      liveHits++;
      const omm = parseCelesTrakRecord(rec, meta);
      const epMs = parseUtcTimestampMs(omm.epochIso);
      if (epMs !== null && epMs > newestMs) {
        newestMs = epMs;
        newestEpochIso = omm.epochIso;
      }
      return omm;
    }
    return buildFallbackStationOmm(meta);
  });

  const isFallback = liveHits === 0;
  const updatedAt = newestEpochIso;
  satCache = { fetchedAt: Date.now(), items, updatedAt, isFallback };
  return { items, updatedAt, isFallback };
}

let quakeCache: {
  fetchedAt: number;
  items: LiveEarthQuake[];
  latestAt: string | null;
} | null = null;

/**
 * Fetch USGS real-time global M2.5+ past-24h earthquakes (CORS *), returning up to 36 events.
 */
export async function fetchLiveEarthquakes(forceRefresh = false): Promise<{
  items: LiveEarthQuake[];
  latestAt: string | null;
}> {
  if (!forceRefresh && quakeCache && Date.now() - quakeCache.fetchedAt < 5 * 60_000) {
    return { items: quakeCache.items, latestAt: quakeCache.latestAt };
  }

  const text = await fetchTextWithTimeout(
    'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    10000
  );
  if (!text) {
    return quakeCache
      ? { items: quakeCache.items, latestAt: quakeCache.latestAt }
      : { items: [], latestAt: null };
  }

  try {
    const json = JSON.parse(text) as {
      features?: Array<{
        id?: string;
        properties?: { mag?: number | null; place?: string | null; time?: number | null };
        geometry?: { coordinates?: [number, number, number?] };
      }>;
    };

    const list: LiveEarthQuake[] = [];
    for (const f of json.features ?? []) {
      const coords = f.geometry?.coordinates;
      const mag = Number(f.properties?.mag ?? NaN);
      const timeMs = Number(f.properties?.time ?? NaN);
      if (!coords || coords.length < 2 || !Number.isFinite(mag) || !Number.isFinite(timeMs)) {
        continue;
      }
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      const depthKm = Math.max(0, Number(coords[2] ?? 10));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      list.push({
        id: String(f.id ?? `quake-${lat.toFixed(2)}-${lon.toFixed(2)}`),
        mag,
        place: String(f.properties?.place ?? '未知震区'),
        timeIso: new Date(timeMs).toISOString(),
        lat,
        lon,
        depthKm,
      });
    }

    // Prioritize strongest quakes first while preserving recency tie-breaks
    list.sort((a, b) => b.mag - a.mag || Date.parse(b.timeIso) - Date.parse(a.timeIso));
    const trimmed = list.slice(0, 36);
    let latestMs = -Infinity;
    let latestAt: string | null = null;
    for (const q of trimmed) {
      const ms = Date.parse(q.timeIso);
      if (Number.isFinite(ms) && ms > latestMs) {
        latestMs = ms;
        latestAt = q.timeIso;
      }
    }
    quakeCache = { fetchedAt: Date.now(), items: trimmed, latestAt };
    return { items: trimmed, latestAt };
  } catch {
    return quakeCache
      ? { items: quakeCache.items, latestAt: quakeCache.latestAt }
      : { items: [], latestAt: null };
  }
}
