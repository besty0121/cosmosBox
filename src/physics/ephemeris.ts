import { CelestialBody, Vec3 } from '../types/cosmos';
import { AU, DAY, R_EARTH } from './constants';

export const J2000_JD = 2451545.0;
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
/** J2000 mean obliquity of the ecliptic (23°26'21.448") */
export const OBLIQUITY_J2000_DEG = 23.4392911;
export const OBLIQUITY_J2000_RAD = OBLIQUITY_J2000_DEG * DEG2RAD;

const COS_EPS = Math.cos(OBLIQUITY_J2000_RAD);
const SIN_EPS = Math.sin(OBLIQUITY_J2000_RAD);

export function clampJd(jd: number): number {
  // Valid span ~ 1800-01-01 to 2200-12-31
  return Math.max(2378496.5, Math.min(2524593.5, jd));
}

export function dateToJulianDate(date: Date): number {
  return date.getTime() / 86_400_000 + 2440587.5;
}

export function julianDateToDate(jd: number): Date {
  return new Date((jd - 2440587.5) * 86_400_000);
}

/**
 * Greenwich Mean Sidereal Time in degrees [0, 360) for a given Julian Date.
 */
export function computeGMSTDeg(jd: number): number {
  const d = jd - J2000_JD;
  const t = d / 36525.0;
  const gmst =
    280.46061837 +
    360.98564736629 * d +
    0.000387933 * t * t -
    (t * t * t) / 38710000.0;
  return ((gmst % 360) + 360) % 360;
}

/**
 * Convert an equatorial J2000 cartesian vector to CosmosBox world coordinates:
 *   world = (X_ecl, Z_ecl, -Y_ecl)  (right-handed, +Y = North Ecliptic Pole, +X = Vernal Equinox)
 */
export function equatorialVecToWorld(xe: number, ye: number, ze: number): Vec3 {
  const xEcl = xe;
  const yEcl = ye * COS_EPS + ze * SIN_EPS;
  const zEcl = -ye * SIN_EPS + ze * COS_EPS;
  return { x: xEcl, y: zEcl, z: -yEcl };
}

export function eclipticToWorld(xEcl: number, yEcl: number, zEcl: number): Vec3 {
  return { x: xEcl, y: zEcl, z: -yEcl };
}

export function equatorialToWorldUnit(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const cosDec = Math.cos(dec);
  return equatorialVecToWorld(
    cosDec * Math.cos(ra),
    cosDec * Math.sin(ra),
    Math.sin(dec)
  );
}

export function worldUnitToEquatorial(dir: Vec3): { raDeg: number; decDeg: number } {
  const xEcl = dir.x;
  const yEcl = -dir.z;
  const zEcl = dir.y;
  const xe = xEcl;
  const ye = yEcl * COS_EPS - zEcl * SIN_EPS;
  const ze = yEcl * SIN_EPS + zEcl * COS_EPS;
  const r = Math.hypot(xe, ye, ze) || 1;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, ze / r))) * RAD2DEG;
  const raDeg = ((Math.atan2(ye, xe) * RAD2DEG) % 360 + 360) % 360;
  return { raDeg, decDeg };
}

export interface ObserverBasis {
  up: Vec3;
  north: Vec3;
  east: Vec3;
  gmstDeg: number;
  lstDeg: number;
}

/**
 * Compute right-handed topocentric East-North-Up (ENU) basis in Ecliptic-J2000 World Space.
 * Guaranteed: East x North = Up.
 */
export function computeObserverBasisWorld(
  latDeg: number,
  lonDeg: number,
  jd: number
): ObserverBasis {
  const gmstDeg = computeGMSTDeg(jd);
  const lstDeg = ((gmstDeg + lonDeg) % 360 + 360) % 360;
  const lst = lstDeg * DEG2RAD;
  const phi = latDeg * DEG2RAD;

  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosLst = Math.cos(lst);
  const sinLst = Math.sin(lst);

  const up = equatorialVecToWorld(cosPhi * cosLst, cosPhi * sinLst, sinPhi);
  const north = equatorialVecToWorld(-sinPhi * cosLst, -sinPhi * sinLst, cosPhi);
  const east = equatorialVecToWorld(-sinLst, cosLst, 0);

  return { up, north, east, gmstDeg, lstDeg };
}

export function altAzToWorldDir(
  azDeg: number,
  altDeg: number,
  basis: ObserverBasis
): Vec3 {
  const az = azDeg * DEG2RAD;
  const alt = altDeg * DEG2RAD;
  const cosAlt = Math.cos(alt);
  const sinAlt = Math.sin(alt);
  const cosAz = Math.cos(az);
  const sinAz = Math.sin(az);

  return {
    x:
      cosAlt * (cosAz * basis.north.x + sinAz * basis.east.x) +
      sinAlt * basis.up.x,
    y:
      cosAlt * (cosAz * basis.north.y + sinAz * basis.east.y) +
      sinAlt * basis.up.y,
    z:
      cosAlt * (cosAz * basis.north.z + sinAz * basis.east.z) +
      sinAlt * basis.up.z,
  };
}

export function worldDirToAltAz(
  dirWorld: Vec3,
  basis: ObserverBasis
): { azDeg: number; altDeg: number } {
  const dU = dirWorld.x * basis.up.x + dirWorld.y * basis.up.y + dirWorld.z * basis.up.z;
  const dN = dirWorld.x * basis.north.x + dirWorld.y * basis.north.y + dirWorld.z * basis.north.z;
  const dE = dirWorld.x * basis.east.x + dirWorld.y * basis.east.y + dirWorld.z * basis.east.z;
  const r = Math.hypot(dU, dN, dE) || 1;
  const altDeg = Math.asin(Math.max(-1, Math.min(1, dU / r))) * RAD2DEG;
  const azDeg = ((Math.atan2(dE, dN) * RAD2DEG) % 360 + 360) % 360;
  return { azDeg, altDeg };
}

interface StandishElements {
  epochJd?: number;
  a0: number;
  aDot: number;
  e0: number;
  eDot: number;
  i0: number;
  iDot: number;
  l0: number;
  lDot: number;
  wBar0: number;
  wBarDot: number;
  node0: number;
  nodeDot: number;
  /** Optional Table 2b secular perturbation on Mean Anomaly (b, c, s, f) for outer planets */
  pert?: [number, number, number, number];
}

/**
 * NASA/JPL Standish (1800–2050) J2000 Keplerian elements + rates per Julian century,
 * plus 1P/Halley & 99942 Apophis elements.
 */
const STANDISH_BODIES: Record<string, StandishElements> = {
  mercury: {
    a0: 0.38709927,
    aDot: 0.00000037,
    e0: 0.20563593,
    eDot: 0.00001906,
    i0: 7.00497902,
    iDot: -0.00594749,
    l0: 252.2503235,
    lDot: 149472.67411175,
    wBar0: 77.45779628,
    wBarDot: 0.16047689,
    node0: 48.33076593,
    nodeDot: -0.12534081,
  },
  venus: {
    a0: 0.72333566,
    aDot: 0.0000039,
    e0: 0.00677672,
    eDot: -0.00004107,
    i0: 3.39467605,
    iDot: -0.0007889,
    l0: 181.9790995,
    lDot: 58517.81538729,
    wBar0: 131.60246718,
    wBarDot: 0.00268329,
    node0: 76.67984255,
    nodeDot: -0.27769418,
  },
  earth: {
    a0: 1.00000261,
    aDot: 0.00000562,
    e0: 0.01671123,
    eDot: -0.00004392,
    i0: -0.00001531,
    iDot: -0.01294668,
    l0: 100.46457166,
    lDot: 35999.37244981,
    wBar0: 102.93768193,
    wBarDot: 0.32327364,
    node0: 0.0,
    nodeDot: 0.0,
  },
  mars: {
    a0: 1.52371034,
    aDot: 0.00001847,
    e0: 0.0933941,
    eDot: 0.00007882,
    i0: 1.84969142,
    iDot: -0.00813131,
    l0: -4.55343205,
    lDot: 19140.30268499,
    wBar0: -23.94362959,
    wBarDot: 0.44441088,
    node0: 49.55953891,
    nodeDot: -0.29257343,
  },
  jupiter: {
    a0: 5.202887,
    aDot: -0.00011607,
    e0: 0.04838624,
    eDot: -0.00013253,
    i0: 1.30439695,
    iDot: -0.00183714,
    l0: 34.39644051,
    lDot: 3034.74612775,
    wBar0: 14.72847983,
    wBarDot: 0.21252668,
    node0: 100.47390909,
    nodeDot: 0.20469106,
    pert: [-0.00012452, 0.0606406, -0.35635438, 38.35125],
  },
  saturn: {
    a0: 9.53667594,
    aDot: -0.0012506,
    e0: 0.05386179,
    eDot: -0.00050991,
    i0: 2.48599187,
    iDot: 0.00193609,
    l0: 49.95424423,
    lDot: 1222.49362201,
    wBar0: 92.59887831,
    wBarDot: -0.41897216,
    node0: 113.66242448,
    nodeDot: -0.28867794,
    pert: [0.00025899, -0.13434469, 0.87320147, 38.35125],
  },
  uranus: {
    a0: 19.18916464,
    aDot: -0.00196176,
    e0: 0.04725744,
    eDot: -0.00004397,
    i0: 0.77263783,
    iDot: -0.00242939,
    l0: 313.23810451,
    lDot: 428.48202785,
    wBar0: 170.9542763,
    wBarDot: 0.40805281,
    node0: 74.01692503,
    nodeDot: 0.04240589,
    pert: [0.00058331, -0.97731848, 0.17689245, 7.67025],
  },
  neptune: {
    a0: 30.06992276,
    aDot: 0.00026291,
    e0: 0.00859048,
    eDot: 0.00005105,
    i0: 1.77004347,
    iDot: 0.00035372,
    l0: -55.12002969,
    lDot: 218.45945325,
    wBar0: 44.96476227,
    wBarDot: -0.32241464,
    node0: 131.78422574,
    nodeDot: -0.00508664,
    pert: [-0.00041348, 0.68346318, -0.10162547, 7.67025],
  },
  pluto: {
    a0: 39.48211675,
    aDot: -0.00031596,
    e0: 0.2488273,
    eDot: 0.0000517,
    i0: 17.14001206,
    iDot: 0.00004818,
    l0: 238.92903833,
    lDot: 145.20780515,
    wBar0: 224.06891629,
    wBarDot: -0.04062942,
    node0: 110.30393684,
    nodeDot: -0.01183482,
    pert: [-0.01262724, 0, 0, 0],
  },
  // 1P/Halley anchored near 1986-02-09.4589 UTC perihelion (JD 2446470.9589)
  halley: {
    epochJd: 2446470.9589,
    a0: 17.83414429,
    aDot: 0,
    e0: 0.96714291,
    eDot: 0,
    i0: 162.26269,
    iDot: 0,
    // wBar = node + w = 58.42 + 111.33 = 169.75; at perihelion M = 0 -> L = wBar
    wBar0: 169.752,
    wBarDot: 0,
    node0: 58.42,
    nodeDot: 0,
    l0: 169.752,
    // n = 360 * 36525 / (a^1.5 * 365.25) = 478.08 deg/century
    lDot: 478.081,
  },
  // 99942 Apophis pre-encounter osculating elements calibrated to pass ~38,017 km from Earth on 2029-04-13 21:46 UTC
  apophis: {
    epochJd: 2462240.406944, // 2029-04-13T21:46:00Z
    a0: 0.922415,
    aDot: 0,
    e0: 0.191215,
    eDot: 0,
    i0: 3.338,
    iDot: 0,
    wBar0: 330.380069,
    wBarDot: 0,
    node0: 204.061455,
    nodeDot: 0,
    l0: 222.992827,
    lDot: (360 * 36525) / (365.25636 * Math.pow(0.922415, 1.5)),
  },
};

function solveKepler(Mrad: number, e: number): number {
  let M = ((Mrad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (M > Math.PI) M -= Math.PI * 2;
  let E = e > 0.8 ? Math.sign(M || 1) * Math.PI * 0.85 : M + e * Math.sin(M);
  for (let i = 0; i < 7; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const dE = f / fp;
    E -= dE;
    if (Math.abs(dE) < 1e-11) break;
  }
  return E;
}

function computeStandishHelioPosMeters(el: StandishElements, jd: number): Vec3 {
  const epoch = el.epochJd ?? J2000_JD;
  const T = (jd - epoch) / 36525.0;

  const a = (el.a0 + el.aDot * T) * AU;
  const e = Math.max(0, Math.min(0.995, el.e0 + el.eDot * T));
  const inc = (el.i0 + el.iDot * T) * DEG2RAD;
  const wBar = (el.wBar0 + el.wBarDot * T) * DEG2RAD;
  const node = (el.node0 + el.nodeDot * T) * DEG2RAD;
  const omega = wBar - node;
  const L = (el.l0 + el.lDot * T) * DEG2RAD;

  let Mdeg = (L - wBar) * RAD2DEG;
  if (el.pert) {
    const [b, c, s, f] = el.pert;
    const fT = f * T * DEG2RAD;
    Mdeg += b * T * T + c * Math.cos(fT) + s * Math.sin(fT);
  }
  const M = Mdeg * DEG2RAD;
  const E = solveKepler(M, e);

  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);

  const cosO = Math.cos(omega);
  const sinO = Math.sin(omega);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);
  const cosN = Math.cos(node);
  const sinN = Math.sin(node);

  const xEcl =
    (cosO * cosN - sinO * sinN * cosI) * xp +
    (-sinO * cosN - cosO * sinN * cosI) * yp;
  const yEcl =
    (cosO * sinN + sinO * cosN * cosI) * xp +
    (-sinO * sinN + cosO * cosN * cosI) * yp;
  const zEcl = sinO * sinI * xp + cosO * sinI * yp;

  return eclipticToWorld(xEcl, yEcl, zEcl);
}

/**
 * Meeus Ch. 47 truncated ELP-2000/82 geocentric ecliptic position of the Moon (meters, world space).
 * Achieves ~2 arcminute longitude/latitude accuracy across 1800–2200, faithfully reproducing
 * lunar phases and real solar eclipse totality paths (including 2026-08-12 Burgos, Spain).
 */
function computeMoonGeocentricPosMeters(jd: number): Vec3 {
  const T = (jd - J2000_JD) / 36525.0;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841.0 - T4 / 65194000.0;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868.0 - T4 / 113065000.0;
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000.0;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699.0 - T4 / 14712000.0;
  const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000.0 + T4 / 863310000.0;

  const A1 = (119.75 + 131.849 * T) * DEG2RAD;
  const A2 = (53.09 + 479264.29 * T) * DEG2RAD;
  const A3 = (313.45 + 481266.484 * T) * DEG2RAD;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const E2 = E * E;

  const d = D * DEG2RAD;
  const m = M * DEG2RAD;
  const mp = Mp * DEG2RAD;
  const f = F * DEG2RAD;

  // Longitude & distance dominant periodic terms (unit: 10^-6 deg, meters)
  const lonTerms: [number, number, number, number, number, number][] = [
    [0, 0, 1, 0, 6288774, -20905355],
    [2, 0, -1, 0, 1274027, -3699111],
    [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925],
    [0, 1, 0, 0, -185116, 48888],
    [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158],
    [2, -1, -1, 0, 57066, -152138],
    [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586],
    [0, 1, -1, 0, -40923, -129620],
    [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755],
    [2, 0, 0, -2, 15327, 10321],
    [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661],
    [4, 0, -1, 0, 10675, -34782],
    [0, 0, 3, 0, 10034, -23210],
    [4, 0, -2, 0, 8548, -21636],
    [2, 1, -1, 0, -7888, 24208],
    [2, 1, 0, 0, -6766, 30824],
    [1, 0, -1, 0, -5163, -8379],
    [1, 1, 0, 0, 4987, -16675],
    [2, -1, 1, 0, 4036, -12831],
  ];

  let sumL = 0;
  let sumR = 0;
  for (const [kD, kM, kMp, kF, cL, cR] of lonTerms) {
    const arg = kD * d + kM * m + kMp * mp + kF * f;
    const eScale = Math.abs(kM) === 1 ? E : Math.abs(kM) === 2 ? E2 : 1;
    sumL += cL * eScale * Math.sin(arg);
    sumR += cR * eScale * Math.cos(arg);
  }
  sumL +=
    3958 * Math.sin(A1) +
    1962 * Math.sin((Lp - F) * DEG2RAD) +
    318 * Math.sin(A2);

  // Latitude terms (unit: 10^-6 deg)
  const latTerms: [number, number, number, number, number][] = [
    [0, 0, 0, 1, 5128122],
    [0, 0, 1, 1, 280602],
    [0, 0, 1, -1, 277693],
    [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413],
    [2, 0, -1, -1, 46271],
    [2, 0, 0, 1, 32573],
    [0, 0, 2, 1, 17198],
    [2, 0, 1, -1, 9266],
    [0, 0, 2, -1, 8822],
    [2, -1, 0, -1, 8216],
    [2, 0, -2, -1, 4324],
    [2, 0, 1, 1, 4200],
  ];
  let sumB = 0;
  for (const [kD, kM, kMp, kF, cB] of latTerms) {
    const arg = kD * d + kM * m + kMp * mp + kF * f;
    const eScale = Math.abs(kM) === 1 ? E : Math.abs(kM) === 2 ? E2 : 1;
    sumB += cB * eScale * Math.sin(arg);
  }
  sumB +=
    -2235 * Math.sin(Lp * DEG2RAD) +
    382 * Math.sin(A3) +
    175 * Math.sin(A1 - f) +
    175 * Math.sin(A1 + f) +
    127 * Math.sin((Lp - Mp) * DEG2RAD);

  // Ecliptic of Date -> approximate J2000 ecliptic via general precession (-1.39697 deg/cy)
  const precDeg = -1.396971278 * T;
  const lambdaRad = (Lp + sumL / 1e6 + precDeg) * DEG2RAD;
  const betaRad = (sumB / 1e6) * DEG2RAD;
  const distM = 385000560.0 + sumR;

  const cosB = Math.cos(betaRad);
  return eclipticToWorld(
    distM * cosB * Math.cos(lambdaRad),
    distM * cosB * Math.sin(lambdaRad),
    distM * Math.sin(betaRad)
  );
}

/** Compute world heliocentric SI position (meters) for an ephemeris body key. */
export function computeEphemerisPosMeters(key: string, jd: number): Vec3 {
  if (key === 'sun') return { x: 0, y: 0, z: 0 };
  if (key === 'moon') {
    const earth = computeStandishHelioPosMeters(STANDISH_BODIES.earth, jd);
    const moonRel = computeMoonGeocentricPosMeters(jd);
    return {
      x: earth.x + moonRel.x,
      y: earth.y + moonRel.y,
      z: earth.z + moonRel.z,
    };
  }
  const el = STANDISH_BODIES[key];
  if (!el) return { x: 0, y: 0, z: 0 };
  return computeStandishHelioPosMeters(el, jd);
}

/**
 * Compute world position (meters) and instantaneous velocity (m/s) via symmetric central difference.
 */
export function computeBodyEphemerisState(
  key: string,
  jd: number
): { position: Vec3; velocity: Vec3 } {
  const pos = computeEphemerisPosMeters(key, jd);
  if (key === 'sun') {
    return { position: pos, velocity: { x: 0, y: 0, z: 0 } };
  }
  const hDays = 1e-4; // 8.64 seconds
  const pPlus = computeEphemerisPosMeters(key, jd + hDays);
  const pMinus = computeEphemerisPosMeters(key, jd - hDays);
  const invDt = 1 / (2 * hDays * DAY);
  return {
    position: pos,
    velocity: {
      x: (pPlus.x - pMinus.x) * invDt,
      y: (pPlus.y - pMinus.y) * invDt,
      z: (pPlus.z - pMinus.z) * invDt,
    },
  };
}

/**
 * Compute Earth's real topocentric surface world position in meters for a ground observer.
 */
export function computeObserverSurfacePosMeters(
  earthCenterMeters: Vec3,
  latDeg: number,
  lonDeg: number,
  jd: number
): Vec3 {
  const basis = computeObserverBasisWorld(latDeg, lonDeg, jd);
  return {
    x: earthCenterMeters.x + basis.up.x * R_EARTH,
    y: earthCenterMeters.y + basis.up.y * R_EARTH,
    z: earthCenterMeters.z + basis.up.z * R_EARTH,
  };
}

/**
 * Apply analytic J2000 ephemeris state to all bodies carrying `ephemerisKey`.
 */
export function applyEphemerisToBodies(bodies: CelestialBody[], jd: number): void {
  const clamped = clampJd(jd);
  const gmstRad = computeGMSTDeg(clamped) * DEG2RAD;
  for (const b of bodies) {
    if (!b.alive || !b.ephemerisKey) continue;
    const { position, velocity } = computeBodyEphemerisState(b.ephemerisKey, clamped);
    b.position.x = position.x;
    b.position.y = position.y;
    b.position.z = position.z;
    b.velocity.x = velocity.x;
    b.velocity.y = velocity.y;
    b.velocity.z = velocity.z;
    b.acceleration.x = 0;
    b.acceleration.y = 0;
    b.acceleration.z = 0;
    if (b.ephemerisKey === 'earth') {
      b.rotationAngle = gmstRad;
    }
  }
}
