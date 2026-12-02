import * as THREE from 'three';
import { SdoChannel, SolarWeatherTelemetry } from '../types/cosmos';

export const DEFAULT_SOLAR_WEATHER: SolarWeatherTelemetry = {
  loading: false,
  source: 'idle',
  observedAtIso: null,
  windSpeedKmS: 380,
  btNt: 5.0,
  bzNt: -1.5,
  kpIndex: 2.0,
  xrayFluxWm2: 5e-7,
  flareClass: 'B5.0',
  flareBand: 'B',
  xrayHistoryFlux: [],
  rScale: 0,
  sScale: 0,
  gScale: 0,
  sunActivityIndex: 0.4,
  sdoChannel: '0171',
  sdo3dEnabled: false,
  sdo3dLoading: false,
};

const CACHE_TTL_MS = 5 * 60_000;
type SolarWeatherPayload = Omit<
  SolarWeatherTelemetry,
  'sdoChannel' | 'sdo3dEnabled' | 'sdo3dLoading'
>;
let swCache: { fetchedAt: number; data: SolarWeatherPayload } | null = null;
const sdoTexCache = new Map<SdoChannel, THREE.Texture>();

export async function loadSdoSunTexture(
  channel: SdoChannel,
  forceRefresh = false
): Promise<THREE.Texture | null> {
  if (!forceRefresh) {
    const cached = sdoTexCache.get(channel);
    if (cached) return cached;
  }

  const baseUrl = getSdoImageUrl(channel);
  const url = forceRefresh ? `${baseUrl}?t=${Date.now()}` : baseUrl;

  return new Promise<THREE.Texture | null>((resolve) => {
    let settled = false;
    const loader = new THREE.TextureLoader();
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, 12_000);

    loader.load(
      url,
      (tex) => {
        if (settled) {
          tex.dispose();
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = 4;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        sdoTexCache.set(channel, tex);
        resolve(tex);
      },
      undefined,
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    );
  });
}

export function classifyXrayFlux(fluxWm2: number): {
  label: string;
  band: 'A' | 'B' | 'C' | 'M' | 'X';
} {
  if (!Number.isFinite(fluxWm2) || fluxWm2 <= 0) {
    return { label: 'A1.0', band: 'A' };
  }
  if (fluxWm2 < 1e-7) {
    const val = Math.max(1.0, fluxWm2 / 1e-8);
    return { label: `A${val.toFixed(1)}`, band: 'A' };
  }
  if (fluxWm2 < 1e-6) {
    const val = fluxWm2 / 1e-7;
    return { label: `B${val.toFixed(1)}`, band: 'B' };
  }
  if (fluxWm2 < 1e-5) {
    const val = fluxWm2 / 1e-6;
    return { label: `C${val.toFixed(1)}`, band: 'C' };
  }
  if (fluxWm2 < 1e-4) {
    const val = fluxWm2 / 1e-5;
    return { label: `M${val.toFixed(1)}`, band: 'M' };
  }
  const val = fluxWm2 / 1e-4;
  return { label: `X${val.toFixed(1)}`, band: 'X' };
}

export function getSdoImageUrl(channel: SdoChannel): string {
  return `/api/sdo/latest_512_${channel}.jpg`;
}

export function getSdoDirectUrl(channel: SdoChannel): string {
  return `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_${channel}.jpg`;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 10000): Promise<unknown | null> {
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

export async function fetchLiveSolarWeather(
  forceRefresh = false
): Promise<SolarWeatherPayload> {
  if (!forceRefresh && swCache && Date.now() - swCache.fetchedAt < CACHE_TTL_MS) {
    return swCache.data;
  }

  const [windRaw, magRaw, xrayRaw, kpRaw, scalesRaw] = await Promise.all([
    fetchJsonWithTimeout('https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json'),
    fetchJsonWithTimeout('https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json'),
    fetchJsonWithTimeout('https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json'),
    fetchJsonWithTimeout('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'),
    fetchJsonWithTimeout('https://services.swpc.noaa.gov/products/noaa-scales.json'),
  ]);

  let anyLive = false;
  let windSpeedKmS: number | null = null;
  let observedAtIso: string | null = null;

  if (Array.isArray(windRaw) && windRaw.length > 0) {
    const last = windRaw[windRaw.length - 1] as { proton_speed?: unknown; time_tag?: string };
    const spd = Number(last?.proton_speed);
    if (Number.isFinite(spd) && spd > 0) {
      windSpeedKmS = spd;
      observedAtIso = last.time_tag ?? observedAtIso;
      anyLive = true;
    }
  }

  let btNt: number | null = null;
  let bzNt: number | null = null;
  if (Array.isArray(magRaw) && magRaw.length > 0) {
    const last = magRaw[magRaw.length - 1] as {
      bt?: unknown;
      bz_gsm?: unknown;
      time_tag?: string;
    };
    const bt = Number(last?.bt);
    const bz = Number(last?.bz_gsm);
    if (Number.isFinite(bt)) {
      btNt = bt;
      anyLive = true;
    }
    if (Number.isFinite(bz)) {
      bzNt = bz;
      anyLive = true;
    }
    if (!observedAtIso && last?.time_tag) observedAtIso = last.time_tag;
  }

  let xrayFluxWm2: number | null = null;
  let flareClass = 'B5.0';
  let flareBand: 'A' | 'B' | 'C' | 'M' | 'X' = 'B';
  const xrayHistoryFlux: number[] = [];

  if (Array.isArray(xrayRaw)) {
    const longBand = xrayRaw.filter(
      (r): r is { flux: number; energy?: string; time_tag?: string } =>
        Boolean(
          r &&
            typeof r === 'object' &&
            (r as { energy?: string }).energy === '0.1-0.8nm' &&
            Number.isFinite(Number((r as { flux?: unknown }).flux)) &&
            Number((r as { flux?: unknown }).flux) > 0
        )
    );
    if (longBand.length > 0) {
      anyLive = true;
      const last = longBand[longBand.length - 1];
      xrayFluxWm2 = Number(last.flux);
      const cls = classifyXrayFlux(xrayFluxWm2);
      flareClass = cls.label;
      flareBand = cls.band;
      if (last.time_tag) observedAtIso = last.time_tag;

      // Downsample cleanly to ~48 bins across the 6h window
      const sampleCount = 48;
      const step = Math.max(1, Math.floor(longBand.length / sampleCount));
      for (let i = Math.max(0, longBand.length - sampleCount * step); i < longBand.length; i += step) {
        xrayHistoryFlux.push(Number(longBand[i].flux));
      }
      if (xrayHistoryFlux[xrayHistoryFlux.length - 1] !== xrayFluxWm2) {
        xrayHistoryFlux.push(xrayFluxWm2);
      }
    }
  }

  let kpIndex: number | null = null;
  if (Array.isArray(kpRaw) && kpRaw.length >= 2) {
    for (let i = kpRaw.length - 1; i >= 1; i--) {
      const row = kpRaw[i] as unknown[];
      if (Array.isArray(row) && row.length >= 2) {
        const k = Number(row[1]);
        if (Number.isFinite(k)) {
          kpIndex = k;
          anyLive = true;
          break;
        }
      }
    }
  }

  let rScale = 0;
  let sScale = 0;
  let gScale = 0;
  if (scalesRaw && typeof scalesRaw === 'object') {
    const current = (scalesRaw as Record<string, { R?: { Scale?: unknown }; S?: { Scale?: unknown }; G?: { Scale?: unknown } }>)['0'];
    if (current) {
      const r = Number(current.R?.Scale);
      const s = Number(current.S?.Scale);
      const g = Number(current.G?.Scale);
      if (Number.isFinite(r)) rScale = r;
      if (Number.isFinite(s)) sScale = s;
      if (Number.isFinite(g)) gScale = g;
    }
  }

  // Normalized sun activity [0.15 .. 1.5] driving 3D solar corona intensity
  const bandScore =
    flareBand === 'X' ? 1.4 : flareBand === 'M' ? 1.05 : flareBand === 'C' ? 0.72 : flareBand === 'B' ? 0.42 : 0.22;
  const windScore = windSpeedKmS !== null ? Math.max(0, (windSpeedKmS - 320) / 500) * 0.45 : 0.1;
  const sunActivityIndex = Math.max(0.15, Math.min(1.5, bandScore + windScore));

  const payload: SolarWeatherPayload = {
    loading: false,
    source: anyLive ? 'live' : 'fallback',
    observedAtIso: observedAtIso ?? new Date().toISOString(),
    windSpeedKmS: windSpeedKmS ?? 390,
    btNt: btNt ?? 5.2,
    bzNt: bzNt ?? -1.4,
    kpIndex: kpIndex ?? 2.0,
    xrayFluxWm2: xrayFluxWm2 ?? 5.2e-7,
    flareClass,
    flareBand,
    xrayHistoryFlux:
      xrayHistoryFlux.length > 0
        ? xrayHistoryFlux
        : [3.2e-7, 3.8e-7, 4.4e-7, 5.1e-7, 4.8e-7, 5.3e-7, 5.0e-7, 5.2e-7],
    rScale,
    sScale,
    gScale,
    sunActivityIndex,
  };

  swCache = { fetchedAt: Date.now(), data: payload };
  return payload;
}

export function computeAuroraIntensityFromWeather(
  kpIndex: number | null,
  bzNt: number | null
): number {
  const kp = kpIndex ?? 2.0;
  const bzBoost = bzNt !== null && bzNt < 0 ? Math.min(2.6, (-bzNt) * 0.22) : 0;
  const effKp = kp + bzBoost;
  return Math.max(0.28, Math.min(1.5, 0.28 + (effKp / 9) * 1.18));
}
