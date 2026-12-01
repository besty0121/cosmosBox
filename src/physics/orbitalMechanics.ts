import {
  CelestialBody,
  ClosestApproachInfo,
  ManeuverNode,
  ManualThrustAxis,
  OrbitalElements,
  ReferenceFrameMode,
  SpacecraftPropulsion,
  TrajectoryForecast,
  Vec3,
} from '../types/cosmos';
import { AU, DAY, G, HOUR } from './constants';
import { cloneVec3, crossVec3, distVec3, lenVec3, normalizeVec3, subVec3 } from './vec3';

export const G0_ACCEL = 9.80665;

function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function computeRemainingDv(prop: SpacecraftPropulsion): number {
  const dry = Math.max(1, prop.dryMassKg);
  const total = dry + Math.max(0, prop.fuelMassKg);
  if (total <= dry) return 0;
  return G0_ACCEL * prop.ispSec * Math.log(total / dry);
}

export function computeMaxDv(prop: SpacecraftPropulsion): number {
  const dry = Math.max(1, prop.dryMassKg);
  const total = dry + Math.max(0, prop.maxFuelMassKg);
  if (total <= dry) return 0;
  return G0_ACCEL * prop.ispSec * Math.log(total / dry);
}

export function computeBurnDuration(prop: SpacecraftPropulsion, dvMS: number): number {
  const absDv = Math.abs(dvMS);
  if (absDv <= 1e-4 || prop.maxThrustN <= 0 || prop.ispSec <= 0) return 0;
  const totalM = Math.max(1, prop.dryMassKg + Math.max(0, prop.fuelMassKg));
  const m1 = totalM * Math.exp(-absDv / (G0_ACCEL * prop.ispSec));
  const dm = Math.max(0, totalM - m1);
  const mdot = prop.maxThrustN / (G0_ACCEL * prop.ispSec);
  return mdot > 0 ? dm / mdot : 0;
}

/**
 * Computes hierarchical Laplace Sphere-of-Influence radii (meters) for all massive bodies.
 * Heaviest body gets Infinity; nested moons pick the smallest containing parent (e.g. Moon -> Earth).
 */
export function computeSoiMap(bodies: CelestialBody[]): Map<string, number> {
  const map = new Map<string, number>();
  const sorted = bodies
    .filter((b) => b.alive && b.category !== 'spacecraft' && b.mass > 1e18)
    .sort((a, b) => b.mass - a.mass);

  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    if (i === 0) {
      map.set(b.id, Infinity);
      continue;
    }

    let chosenParent: CelestialBody | null = null;
    let smallestParentSoi = Infinity;
    for (let j = 0; j < i; j++) {
      const p = sorted[j];
      if (p.mass < b.mass * 20) continue;
      const pSoi = map.get(p.id) ?? Infinity;
      const d = distVec3(b.position, p.position);
      if (d < pSoi && pSoi <= smallestParentSoi) {
        smallestParentSoi = pSoi;
        chosenParent = p;
      }
    }

    if (!chosenParent) {
      chosenParent = sorted[0];
    }
    const a = Math.max(b.radius * 2, distVec3(b.position, chosenParent.position));
    const soi = a * Math.pow(b.mass / Math.max(chosenParent.mass, 1), 0.4);
    map.set(b.id, soi);
  }

  return map;
}

/**
 * Selects the spacecraft's active gravitational primary (smallest containing SOI).
 */
export function findSpacecraftPrimary(
  craft: CelestialBody,
  bodies: CelestialBody[],
  soiMap = computeSoiMap(bodies)
): CelestialBody | null {
  let best: CelestialBody | null = null;
  let bestSoi = Infinity;

  for (const b of bodies) {
    if (!b.alive || b.id === craft.id || b.category === 'spacecraft' || b.mass <= 1e18) continue;
    const soi = soiMap.get(b.id) ?? Infinity;
    const d = distVec3(craft.position, b.position);
    if (d < soi && soi <= bestSoi) {
      bestSoi = soi;
      best = b;
    }
  }

  if (best) return best;

  // Fallback to strongest gravitational pull
  let bestAccel = -1;
  for (const b of bodies) {
    if (!b.alive || b.id === craft.id || b.category === 'spacecraft') continue;
    const d = Math.max(1e3, distVec3(craft.position, b.position));
    const accel = (G * b.mass) / (d * d);
    if (accel > bestAccel) {
      bestAccel = accel;
      best = b;
    }
  }
  return best;
}

/**
 * Orthonormal orbital maneuvering basis at relative state (r, v):
 * - prograde: unit tangent along velocity
 * - normal: unit angular momentum r x v (out-of-plane)
 * - radialOut: unit outward radial vector perpendicular to prograde & normal
 */
export function computeOrbitalBasis(
  relPos: Vec3,
  relVel: Vec3
): { prograde: Vec3; normal: Vec3; radialOut: Vec3 } {
  const vLen = lenVec3(relVel);
  const rLen = lenVec3(relPos);
  const prograde =
    vLen > 1e-6
      ? normalizeVec3(relVel)
      : rLen > 1e-6
        ? normalizeVec3({ x: -relPos.z, y: 0, z: relPos.x })
        : { x: 1, y: 0, z: 0 };

  const h = crossVec3(relPos, prograde);
  const hLen = lenVec3(h);
  let normal: Vec3;
  if (hLen > 1e-5) {
    normal = { x: h.x / hLen, y: h.y / hLen, z: h.z / hLen };
  } else {
    normal = Math.abs(prograde.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    normal = normalizeVec3(crossVec3(normal, prograde));
  }

  let radialOut = normalizeVec3(crossVec3(prograde, normal));
  if (rLen > 1e-6 && dotVec3(radialOut, relPos) < 0) {
    radialOut = { x: -radialOut.x, y: -radialOut.y, z: -radialOut.z };
  }
  return { prograde, normal, radialOut };
}

export function maneuverDeltaVToWorld(
  relPos: Vec3,
  relVel: Vec3,
  progradeDv: number,
  normalDv: number,
  radialDv: number
): Vec3 {
  const { prograde, normal, radialOut } = computeOrbitalBasis(relPos, relVel);
  return {
    x: prograde.x * progradeDv + normal.x * normalDv + radialOut.x * radialDv,
    y: prograde.y * progradeDv + normal.y * normalDv + radialOut.y * radialDv,
    z: prograde.z * progradeDv + normal.z * normalDv + radialOut.z * radialDv,
  };
}

export function manualAxisToWorld(
  relPos: Vec3,
  relVel: Vec3,
  axis: ManualThrustAxis
): Vec3 {
  const { prograde, normal, radialOut } = computeOrbitalBasis(relPos, relVel);
  switch (axis) {
    case 'prograde':
      return prograde;
    case 'retrograde':
      return { x: -prograde.x, y: -prograde.y, z: -prograde.z };
    case 'normal':
      return normal;
    case 'antinormal':
      return { x: -normal.x, y: -normal.y, z: -normal.z };
    case 'radial_out':
      return radialOut;
    case 'radial_in':
      return { x: -radialOut.x, y: -radialOut.y, z: -radialOut.z };
  }
}

export function computeOrbitalElements(
  craft: CelestialBody,
  primary: CelestialBody,
  bodies: CelestialBody[],
  soiMap = computeSoiMap(bodies)
): OrbitalElements {
  const rVec = subVec3(craft.position, primary.position);
  const vVec = subVec3(craft.velocity, primary.velocity);
  const r = Math.max(1, lenVec3(rVec));
  const v = lenVec3(vVec);
  const mu = Math.max(1, G * primary.mass);
  const soiRadius = soiMap.get(primary.id) ?? Infinity;

  const hVec = crossVec3(rVec, vVec);
  const h = lenVec3(hVec);
  const rDotV = dotVec3(rVec, vVec);

  const eps = 0.5 * v * v - mu / r;
  const isEscaping = eps >= -1e-4;
  const semiMajorAxisM = Math.abs(eps) > 1e-6 ? -mu / (2 * eps) : r * 100;

  const scaleR = (v * v - mu / r) / mu;
  const scaleV = rDotV / mu;
  const eVec: Vec3 = {
    x: rVec.x * scaleR - vVec.x * scaleV,
    y: rVec.y * scaleR - vVec.y * scaleV,
    z: rVec.z * scaleR - vVec.z * scaleV,
  };
  const eccentricity = lenVec3(eVec);
  const inclinationDeg =
    h > 1e-3 ? (Math.acos(Math.max(-1, Math.min(1, hVec.y / h))) * 180) / Math.PI : 0;

  const periapsisR = (h * h) / (mu * (1 + eccentricity));
  const periapsisAltM = periapsisR - primary.radius;

  let apoapsisAltM: number | null = null;
  let orbitalPeriodSec: number | null = null;
  if (!isEscaping && eccentricity < 0.998 && semiMajorAxisM > 0) {
    apoapsisAltM = semiMajorAxisM * (1 + eccentricity) - primary.radius;
    orbitalPeriodSec = 2 * Math.PI * Math.sqrt((semiMajorAxisM * semiMajorAxisM * semiMajorAxisM) / mu);
  }

  return {
    primaryId: primary.id,
    primaryName: primary.name,
    primaryMass: primary.mass,
    primaryRadius: primary.radius,
    soiRadius,
    altitudeM: r - primary.radius,
    relSpeedMS: v,
    semiMajorAxisM,
    eccentricity,
    inclinationDeg,
    periapsisAltM,
    apoapsisAltM,
    orbitalPeriodSec,
    isEscaping,
  };
}

export function computeNavballVectors(
  craft: CelestialBody,
  primary: CelestialBody | null,
  node: ManeuverNode | null
): {
  progradeLvlh: Vec3;
  normalLvlh: Vec3;
  maneuverLvlh: Vec3 | null;
  thrustLvlh: Vec3;
} | null {
  if (!primary) return null;
  const rVec = subVec3(craft.position, primary.position);
  const vVec = subVec3(craft.velocity, primary.velocity);
  const rLen = lenVec3(rVec);
  if (rLen < 1) return null;

  const up = { x: rVec.x / rLen, y: rVec.y / rLen, z: rVec.z / rLen };
  const basis = computeOrbitalBasis(rVec, vVec);

  // Build horizontal North & East axes around local radial Up
  let eastRaw = crossVec3({ x: 0, y: 1, z: 0 }, up);
  if (lenVec3(eastRaw) < 1e-4) {
    eastRaw = crossVec3({ x: 0, y: 0, z: 1 }, up);
  }
  const east = normalizeVec3(eastRaw);
  const north = normalizeVec3(crossVec3(up, east));

  const toLvlh = (w: Vec3): Vec3 => {
    const x = dotVec3(w, east);
    const y = dotVec3(w, up);
    const z = dotVec3(w, north);
    const l = Math.hypot(x, y, z) || 1;
    return { x: x / l, y: y / l, z: z / l };
  };

  let maneuverLvlh: Vec3 | null = null;
  if (node && node.totalDv > 0.5) {
    const mDir =
      node.burnDirWorld ??
      normalizeVec3(maneuverDeltaVToWorld(rVec, vVec, node.prograde, node.normal, node.radial));
    maneuverLvlh = toLvlh(mDir);
  }

  const thrustWorld =
    craft.propulsion && lenVec3(craft.propulsion.thrustDirWorld) > 0.5
      ? normalizeVec3(craft.propulsion.thrustDirWorld)
      : basis.prograde;

  return {
    progradeLvlh: toLvlh(basis.prograde),
    normalLvlh: toLvlh(basis.normal),
    maneuverLvlh,
    thrustLvlh: toLvlh(thrustWorld),
  };
}

interface SimLightBody {
  id: string;
  mass: number;
  radius: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
}

interface SimTestParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
  active: boolean;
}

function cloneHeavyBodies(bodies: CelestialBody[]): SimLightBody[] {
  return bodies
    .filter(
      (b) =>
        b.alive &&
        b.category !== 'spacecraft' &&
        b.mass > 1e18 &&
        !b.galaxyType &&
        !b.nebulaType &&
        !b.isWormhole &&
        !b.isGravitationalLens &&
        !b.isLensSource
    )
    .map((b) => ({
      id: b.id,
      mass: b.mass,
      radius: b.radius,
      x: b.position.x,
      y: b.position.y,
      z: b.position.z,
      vx: b.velocity.x,
      vy: b.velocity.y,
      vz: b.velocity.z,
      ax: 0,
      ay: 0,
      az: 0,
    }));
}

function computeLightAccelerations(
  heavies: SimLightBody[],
  particles: SimTestParticle[]
): number {
  const hn = heavies.length;
  for (let i = 0; i < hn; i++) {
    heavies[i].ax = 0;
    heavies[i].ay = 0;
    heavies[i].az = 0;
  }

  for (let i = 0; i < hn; i++) {
    const bi = heavies[i];
    for (let j = i + 1; j < hn; j++) {
      const bj = heavies[j];
      const dx = bj.x - bi.x;
      const dy = bj.y - bi.y;
      const dz = bj.z - bi.z;
      const d2 = dx * dx + dy * dy + dz * dz + 1e6;
      const d = Math.sqrt(d2);
      const inv3 = G / (d2 * d);
      const fi = inv3 * bj.mass;
      const fj = inv3 * bi.mass;
      bi.ax += dx * fi;
      bi.ay += dy * fi;
      bi.az += dz * fi;
      bj.ax -= dx * fj;
      bj.ay -= dy * fj;
      bj.az -= dz * fj;
    }
  }

  let minParticleTauSq = Infinity;
  for (const p of particles) {
    if (!p.active) continue;
    p.ax = 0;
    p.ay = 0;
    p.az = 0;
    for (let i = 0; i < hn; i++) {
      const bi = heavies[i];
      const dx = bi.x - p.x;
      const dy = bi.y - p.y;
      const dz = bi.z - p.z;
      const d2 = dx * dx + dy * dy + dz * dz + 1e6;
      const d = Math.sqrt(d2);
      const f = (G * bi.mass) / (d2 * d);
      p.ax += dx * f;
      p.ay += dy * f;
      p.az += dz * f;
      const tauSq = (d2 * d) / Math.max(G * bi.mass, 1);
      if (tauSq < minParticleTauSq) {
        minParticleTauSq = tauSq;
      }
    }
  }

  return Number.isFinite(minParticleTauSq) ? Math.sqrt(minParticleTauSq) : 1e5;
}

function stepLightVerlet(
  heavies: SimLightBody[],
  particles: SimTestParticle[],
  dt: number
): number {
  const half = 0.5 * dt;
  for (let i = 0; i < heavies.length; i++) {
    const b = heavies[i];
    b.vx += b.ax * half;
    b.vy += b.ay * half;
    b.vz += b.az * half;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
  }
  for (const p of particles) {
    if (!p.active) continue;
    p.vx += p.ax * half;
    p.vy += p.ay * half;
    p.vz += p.az * half;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  }
  const minTau = computeLightAccelerations(heavies, particles);
  for (let i = 0; i < heavies.length; i++) {
    const b = heavies[i];
    b.vx += b.ax * half;
    b.vy += b.ay * half;
    b.vz += b.az * half;
  }
  for (const p of particles) {
    if (!p.active) continue;
    p.vx += p.ax * half;
    p.vy += p.ay * half;
    p.vz += p.az * half;
  }
  return minTau;
}

function computePhaseAndTransferMetrics(
  craft: CelestialBody,
  primary: CelestialBody | null,
  target: CelestialBody | null,
  bodies: CelestialBody[],
  soiMap: Map<string, number>
): {
  phaseAngleDeg: number | null;
  idealPhaseAngleDeg: number | null;
  estimatedTransferDv: number | null;
  transferWindowReady: boolean;
  mode: 'moon_like' | 'interplanetary' | 'capture' | 'approach' | 'none';
} {
  if (!primary || !target || target.id === craft.id) {
    return {
      phaseAngleDeg: null,
      idealPhaseAngleDeg: null,
      estimatedTransferDv: null,
      transferWindowReady: false,
      mode: 'none',
    };
  }

  const normDeg = (deg: number) => {
    let d = ((deg % 360) + 360) % 360;
    if (d > 180) d -= 360;
    return d;
  };

  if (primary.id === target.id) {
    const elems = computeOrbitalElements(craft, primary, bodies, soiMap);
    const r = Math.max(primary.radius * 1.1, lenVec3(subVec3(craft.position, primary.position)));
    const mu = G * primary.mass;
    const vEll = Math.sqrt((mu / r) * 1.35);
    const estDv = elems.isEscaping ? Math.max(80, elems.relSpeedMS - vEll) : 0;
    return {
      phaseAngleDeg: null,
      idealPhaseAngleDeg: null,
      estimatedTransferDv: estDv > 0 ? estDv : null,
      transferWindowReady: elems.isEscaping,
      mode: elems.isEscaping ? 'capture' : 'none',
    };
  }

  const targetSoi = soiMap.get(target.id) ?? Infinity;
  const primarySoi = soiMap.get(primary.id) ?? Infinity;

  // Regime A: Target orbits craft's current primary (e.g. Earth -> Moon)
  if (distVec3(target.position, primary.position) < primarySoi) {
    const r1 = Math.max(primary.radius * 1.05, distVec3(craft.position, primary.position));
    const r2 = Math.max(r1 * 1.2, distVec3(target.position, primary.position));
    const mu = G * primary.mass;
    const tH = Math.PI * Math.sqrt(Math.pow(r1 + r2, 3) / (8 * mu));
    const omega2 = Math.sqrt(mu / Math.pow(r2, 3));
    const idealDeg = normDeg(((Math.PI - omega2 * tH) * 180) / Math.PI);

    const rc = subVec3(craft.position, primary.position);
    const rt = subVec3(target.position, primary.position);
    const vc = subVec3(craft.velocity, primary.velocity);
    const hSign = Math.sign(crossVec3(rc, vc).y) || -1;
    // Signed prograde angle from craft to target along orbital motion direction
    const aC = Math.atan2(rc.z, rc.x);
    const aT = Math.atan2(rt.z, rt.x);
    const phaseDeg = normDeg((((aT - aC) * (hSign < 0 ? 1 : -1)) * 180) / Math.PI);
    const dvH = Math.sqrt(mu / r1) * (Math.sqrt((2 * r2) / (r1 + r2)) - 1);

    return {
      phaseAngleDeg: phaseDeg,
      idealPhaseAngleDeg: idealDeg,
      estimatedTransferDv: dvH,
      transferWindowReady: true,
      mode: 'moon_like',
    };
  }

  // Regime B: Both primary and target orbit a shared massive star (e.g. Earth -> Mars)
  const star = bodies
    .filter((b) => b.alive && b.category === 'star')
    .sort((a, b) => b.mass - a.mass)[0];
  if (
    star &&
    primary.id !== star.id &&
    target.id !== star.id &&
    targetSoi < Infinity
  ) {
    const rA = Math.max(1e9, distVec3(primary.position, star.position));
    const rB = Math.max(1e9, distVec3(target.position, star.position));
    const muS = G * star.mass;
    const idealRad = Math.PI * (1 - Math.pow((rA + rB) / (2 * rB), 1.5));
    const idealDeg = normDeg((idealRad * 180) / Math.PI);

    const rp = subVec3(primary.position, star.position);
    const rt = subVec3(target.position, star.position);
    const vp = subVec3(primary.velocity, star.velocity);
    const hSign = Math.sign(crossVec3(rp, vp).y) || -1;
    const aP = Math.atan2(rp.z, rp.x);
    const aT = Math.atan2(rt.z, rt.x);
    const phaseDeg = normDeg((((aT - aP) * (hSign < 0 ? 1 : -1)) * 180) / Math.PI);

    const vInf = Math.abs(Math.sqrt(muS / rA) * (Math.sqrt((2 * rB) / (rA + rB)) - 1));
    const r1 = Math.max(primary.radius * 1.08, distVec3(craft.position, primary.position));
    const muP = G * primary.mass;
    const dvOberth = Math.sqrt(vInf * vInf + (2 * muP) / r1) - Math.sqrt(muP / r1);

    return {
      phaseAngleDeg: phaseDeg,
      idealPhaseAngleDeg: idealDeg,
      estimatedTransferDv: dvOberth,
      transferWindowReady: Math.abs(normDeg(phaseDeg - idealDeg)) < 14,
      mode: 'interplanetary',
    };
  }

  // Regime C: Heliocentric approach toward outer target (e.g. Voyager -> Jupiter slingshot)
  if (star && primary.id === star.id && target.id !== star.id) {
    const rC = subVec3(craft.position, star.position);
    const rT = subVec3(target.position, star.position);
    const vC = subVec3(craft.velocity, star.velocity);
    const hSign = Math.sign(crossVec3(rC, vC).y) || -1;
    const phaseDeg = normDeg(
      (((Math.atan2(rT.z, rT.x) - Math.atan2(rC.z, rC.x)) * (hSign < 0 ? 1 : -1)) * 180) / Math.PI
    );
    return {
      phaseAngleDeg: phaseDeg,
      idealPhaseAngleDeg: 0,
      estimatedTransferDv: 120,
      transferWindowReady: Math.abs(phaseDeg) < 28,
      mode: 'approach',
    };
  }

  return {
    phaseAngleDeg: null,
    idealPhaseAngleDeg: null,
    estimatedTransferDv: null,
    transferWindowReady: false,
    mode: 'none',
  };
}

/**
 * Computes an N-body trajectory forecast for `craft`:
 * - currentPath (cyan) and maneuverPath (gold) + inside-SOI encounter segment
 * - Pe, Ap, CA markers & phase-angle transfer readout
 * - Optional Y-axis co-rotating frame transform between `refPrimary` and `refSecondary` (shows Apollo Figure-8!).
 */
export function propagateNBodyForecast(
  craft: CelestialBody,
  bodies: CelestialBody[],
  simTime: number,
  node: ManeuverNode | null,
  targetBody: CelestialBody | null,
  refFrame: ReferenceFrameMode,
  refPrimary: CelestialBody | null,
  refSecondary: CelestialBody | null
): TrajectoryForecast {
  const soiMap = computeSoiMap(bodies);
  const primary = findSpacecraftPrimary(craft, bodies, soiMap);
  const elems = primary ? computeOrbitalElements(craft, primary, bodies, soiMap) : null;
  const phaseInfo = computePhaseAndTransferMetrics(craft, primary, targetBody, bodies, soiMap);

  const heavies = cloneHeavyBodies(bodies);
  const pIdxRefPri = refPrimary ? heavies.findIndex((b) => b.id === refPrimary.id) : -1;
  const pIdxRefSec = refSecondary ? heavies.findIndex((b) => b.id === refSecondary.id) : -1;
  const pIdxPri = primary ? heavies.findIndex((b) => b.id === primary.id) : -1;
  const pIdxTarget = targetBody ? heavies.findIndex((b) => b.id === targetBody.id) : -1;

  const hasValidNode = Boolean(
    node &&
      node.spacecraftId === craft.id &&
      node.totalDv > 0.25 &&
      node.state !== 'done' &&
      !(node.state === 'planned' && !node.autoExecute && simTime > node.execSimTime + 4)
  );

  // Determine adaptive horizon matched to mission scale
  let horizonSec = elems?.orbitalPeriodSec
    ? Math.max(2 * HOUR, Math.min(365 * DAY, elems.orbitalPeriodSec * 1.25))
    : 12 * DAY;

  if (phaseInfo.mode === 'moon_like') {
    horizonSec = 8.5 * DAY;
  } else if (phaseInfo.mode === 'interplanetary') {
    horizonSec = 285 * DAY;
  } else if (phaseInfo.mode === 'approach' && targetBody) {
    const distAU = distVec3(craft.position, targetBody.position) / AU;
    horizonSec = distAU < 0.7 ? 75 * DAY : 220 * DAY;
  } else if (targetBody && primary && targetBody.id === primary.id) {
    horizonSec = elems?.orbitalPeriodSec
      ? Math.max(4 * HOUR, Math.min(24 * DAY, elems.orbitalPeriodSec * 1.4))
      : 6 * DAY;
  }

  if (hasValidNode && node) {
    const dtNode = Math.max(0, node.execSimTime - simTime);
    horizonSec = Math.max(horizonSec, dtNode + 3 * DAY);
  }

  const pCurr: SimTestParticle = {
    x: craft.position.x,
    y: craft.position.y,
    z: craft.position.z,
    vx: craft.velocity.x,
    vy: craft.velocity.y,
    vz: craft.velocity.z,
    ax: 0,
    ay: 0,
    az: 0,
    active: true,
  };
  const pMan: SimTestParticle = {
    ...pCurr,
    active: hasValidNode,
  };
  const particles = hasValidNode ? [pCurr, pMan] : [pCurr];

  let minTau = computeLightAccelerations(heavies, particles);

  const rotateActive =
    refFrame === 'rotating' && pIdxRefPri >= 0 && pIdxRefSec >= 0 && pIdxRefPri !== pIdxRefSec;
  const originPri0 =
    rotateActive
      ? {
          x: heavies[pIdxRefPri].x,
          y: heavies[pIdxRefPri].y,
          z: heavies[pIdxRefPri].z,
        }
      : null;
  const theta0 =
    rotateActive
      ? Math.atan2(
          heavies[pIdxRefSec].z - heavies[pIdxRefPri].z,
          heavies[pIdxRefSec].x - heavies[pIdxRefPri].x
        )
      : 0;

  const mapPoint = (wx: number, wy: number, wz: number): Vec3 => {
    if (!rotateActive || !originPri0) return { x: wx, y: wy, z: wz };
    const pri = heavies[pIdxRefPri];
    const sec = heavies[pIdxRefSec];
    const thetaNow = Math.atan2(sec.z - pri.z, sec.x - pri.x);
    const dTheta = theta0 - thetaNow;
    const rx = wx - pri.x;
    const ry = wy - pri.y;
    const rz = wz - pri.z;
    const c = Math.cos(dTheta);
    const s = Math.sin(dTheta);
    return {
      x: originPri0.x + rx * c + rz * s,
      y: originPri0.y + ry,
      z: originPri0.z - rx * s + rz * c,
    };
  };

  const currentPath: Vec3[] = [mapPoint(pCurr.x, pCurr.y, pCurr.z)];
  const maneuverPath: Vec3[] = [];
  const soiEncounterPath: Vec3[] = [];

  let nodeWorldPos: Vec3 | null = null;
  let burnedNode = !hasValidNode;

  // Track Pe / Ap & Closest Approach on whichever trajectory is planned (maneuver if active, else current)
  let minPriDist = Infinity;
  let maxPriDist = -1;
  let pePoint: TrajectoryForecast['pePoint'] = null;
  let apPoint: TrajectoryForecast['apPoint'] = null;

  let minTgtDist = Infinity;
  let closestApproach: ClosestApproachInfo | null = null;
  const targetSoi = targetBody ? (soiMap.get(targetBody.id) ?? 1e12) : 0;

  const isBoundPri = Boolean(elems && !elems.isEscaping && (elems.orbitalPeriodSec ?? 0) > 0);
  const currCloseStopTime =
    isBoundPri && elems?.orbitalPeriodSec
      ? Math.min(horizonSec, elems.orbitalPeriodSec * 1.18)
      : horizonSec;

  const maxStepDt = Math.max(180, horizonSec / 260);
  const maxSubsteps = 1500;
  let tElapsed = 0;
  let sampleTimerCurr = 0;
  let sampleTimerMan = 0;
  const sampleInterval = Math.max(45, horizonSec / 220);
  const currSampleInterval =
    isBoundPri && elems?.orbitalPeriodSec
      ? Math.max(15, Math.min(sampleInterval, elems.orbitalPeriodSec / 72))
      : Math.max(30, sampleInterval * 0.55);
  let lastManPriDist = -1;
  let prevManPt: Vec3 | null = null;
  let wasInsideTargetSoi = false;
  let enteredTargetSoi = false;
  let lastCurrAngle =
    pIdxPri >= 0
      ? Math.atan2(pCurr.z - heavies[pIdxPri].z, pCurr.x - heavies[pIdxPri].x)
      : 0;

  for (let step = 0; step < maxSubsteps && tElapsed < horizonSec; step++) {
    let dt = Math.min(maxStepDt, Math.max(24, minTau * 0.11));
    if (pCurr.active && isBoundPri && elems?.orbitalPeriodSec) {
      dt = Math.min(dt, Math.max(20, elems.orbitalPeriodSec / 64));
    }
    const rem = horizonSec - tElapsed;
    if (dt > rem) dt = rem;

    // Hit maneuver node instant cleanly
    if (!burnedNode && node) {
      const timeToNode = node.execSimTime - (simTime + tElapsed);
      if (timeToNode > 0 && timeToNode < dt) {
        dt = Math.max(1, timeToNode);
      }
    }

    minTau = stepLightVerlet(heavies, particles, dt);
    tElapsed += dt;

    if (!burnedNode && node && simTime + tElapsed >= node.execSimTime - 0.5) {
      burnedNode = true;
      const priNow = pIdxPri >= 0 ? heavies[pIdxPri] : null;
      // Pick active primary at burn moment
      let burnPri = priNow;
      let bestBurnSoi = Infinity;
      for (const h of heavies) {
        const s = soiMap.get(h.id) ?? Infinity;
        const d = Math.hypot(pMan.x - h.x, pMan.y - h.y, pMan.z - h.z);
        if (d < s && s <= bestBurnSoi) {
          bestBurnSoi = s;
          burnPri = h;
        }
      }
      const rRel = burnPri
        ? { x: pMan.x - burnPri.x, y: pMan.y - burnPri.y, z: pMan.z - burnPri.z }
        : { x: pMan.x, y: pMan.y, z: pMan.z };
      const vRel = burnPri
        ? { x: pMan.vx - burnPri.vx, y: pMan.vy - burnPri.vy, z: pMan.vz - burnPri.vz }
        : { x: pMan.vx, y: pMan.vy, z: pMan.vz };
      const dvWorld = maneuverDeltaVToWorld(
        rRel,
        vRel,
        node.prograde,
        node.normal,
        node.radial
      );
      pMan.vx += dvWorld.x;
      pMan.vy += dvWorld.y;
      pMan.vz += dvWorld.z;
      nodeWorldPos = mapPoint(pMan.x, pMan.y, pMan.z);
      maneuverPath.push(cloneVec3(nodeWorldPos));
      sampleTimerMan = 0;
    }

    if (pCurr.active && tElapsed > currCloseStopTime && (!hasValidNode || burnedNode)) {
      currentPath.push(mapPoint(pCurr.x, pCurr.y, pCurr.z));
      pCurr.active = false;
    }

    let currAngleMoved = false;
    if (pCurr.active && pIdxPri >= 0) {
      const priNow = heavies[pIdxPri];
      const ang = Math.atan2(pCurr.z - priNow.z, pCurr.x - priNow.x);
      let dAng = Math.abs(ang - lastCurrAngle);
      if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
      if (dAng >= 0.085) {
        currAngleMoved = true;
        lastCurrAngle = ang;
      }
    }

    sampleTimerCurr += dt;
    if (
      pCurr.active &&
      currentPath.length < 500 &&
      (sampleTimerCurr >= currSampleInterval || currAngleMoved || tElapsed >= horizonSec - 1)
    ) {
      sampleTimerCurr = 0;
      currentPath.push(mapPoint(pCurr.x, pCurr.y, pCurr.z));
    }

    const activeProbe = hasValidNode ? pMan : pCurr;
    if (hasValidNode && burnedNode && pMan.active) {
      sampleTimerMan += dt;
      const curD =
        pIdxPri >= 0
          ? Math.hypot(
              pMan.x - heavies[pIdxPri].x,
              pMan.y - heavies[pIdxPri].y,
              pMan.z - heavies[pIdxPri].z
            )
          : 0;
      const movedEnough =
        lastManPriDist < 0 || Math.abs(curD - lastManPriDist) > Math.max(curD * 0.035, 1e6);
      if (sampleTimerMan >= sampleInterval * 0.65 || movedEnough || tElapsed >= horizonSec - 1) {
        sampleTimerMan = 0;
        lastManPriDist = curD;
        const pt = mapPoint(pMan.x, pMan.y, pMan.z);
        maneuverPath.push(pt);
        if (pIdxTarget >= 0) {
          const tgt = heavies[pIdxTarget];
          const dtg = Math.hypot(pMan.x - tgt.x, pMan.y - tgt.y, pMan.z - tgt.z);
          const insideSoi = dtg < targetSoi;
          if (insideSoi) {
            enteredTargetSoi = true;
            if (!wasInsideTargetSoi && prevManPt) {
              soiEncounterPath.push(prevManPt);
            }
            soiEncounterPath.push(pt);
          } else if (wasInsideTargetSoi) {
            soiEncounterPath.push(pt);
          }
          wasInsideTargetSoi = insideSoi;

          // Terminate chaotic post-flyby tail once transfer leaves target SOI
          if (
            enteredTargetSoi &&
            !insideSoi &&
            (phaseInfo.mode === 'moon_like' || phaseInfo.mode === 'interplanetary')
          ) {
            if (!rotateActive) {
              pMan.active = false;
            } else if (pIdxRefPri >= 0 && pIdxRefSec >= 0) {
              const rRefPri = Math.hypot(
                pMan.x - heavies[pIdxRefPri].x,
                pMan.y - heavies[pIdxRefPri].y,
                pMan.z - heavies[pIdxRefPri].z
              );
              const dPriSec = Math.hypot(
                heavies[pIdxRefSec].x - heavies[pIdxRefPri].x,
                heavies[pIdxRefSec].y - heavies[pIdxRefPri].y,
                heavies[pIdxRefSec].z - heavies[pIdxRefPri].z
              );
              if (rRefPri > dPriSec * 1.65) {
                pMan.active = false;
              }
            }
          }
        }
        prevManPt = pt;
      }
    }

    // Check Pe/Ap on reference primary (or target once inside target SOI)
    if (pIdxPri >= 0 && activeProbe.active && (!hasValidNode || burnedNode)) {
      const pri = heavies[pIdxPri];
      const dp = Math.hypot(activeProbe.x - pri.x, activeProbe.y - pri.y, activeProbe.z - pri.z);
      if (dp < minPriDist && tElapsed > 20) {
        minPriDist = dp;
        pePoint = {
          pos: mapPoint(activeProbe.x, activeProbe.y, activeProbe.z),
          altM: dp - pri.radius,
          etaSec: tElapsed,
          bodyName: primary?.name ?? '',
        };
      }
      if (dp > maxPriDist && tElapsed > 20) {
        maxPriDist = dp;
        apPoint = {
          pos: mapPoint(activeProbe.x, activeProbe.y, activeProbe.z),
          altM: dp - pri.radius,
          etaSec: tElapsed,
          bodyName: primary?.name ?? '',
        };
      }
    }

    // Closest approach to targetBody
    if (pIdxTarget >= 0 && targetBody && activeProbe.active) {
      const tgt = heavies[pIdxTarget];
      const dtg = Math.hypot(activeProbe.x - tgt.x, activeProbe.y - tgt.y, activeProbe.z - tgt.z);
      if (dtg < minTgtDist) {
        minTgtDist = dtg;
        closestApproach = {
          pos: mapPoint(activeProbe.x, activeProbe.y, activeProbe.z),
          targetPos: mapPoint(tgt.x, tgt.y, tgt.z),
          targetName: targetBody.name,
          distanceM: dtg,
          altitudeM: dtg - tgt.radius,
          etaSec: tElapsed,
          entersSoi: dtg < targetSoi,
        };
      }
    }

    if (!pCurr.active && (!hasValidNode || (burnedNode && !pMan.active))) {
      break;
    }
  }

  // Suppress noisy Pe / Ap markers when hovering on a nearly circular orbit without an active maneuver
  const hasMeaningfulEcc =
    maxPriDist > minPriDist * 1.12 || !isBoundPri || (hasValidNode && (node?.totalDv ?? 0) > 50);
  if (!hasMeaningfulEcc) {
    pePoint = null;
    apPoint = null;
  }

  return {
    spacecraftId: craft.id,
    primaryId: primary?.id ?? '',
    targetId: targetBody?.id ?? null,
    refFrame: rotateActive ? 'rotating' : 'inertial',
    anchorBodyId: primary?.id ?? null,
    anchorPosAtForecast: primary ? cloneVec3(primary.position) : null,
    currentPath,
    maneuverPath,
    soiEncounterPath,
    pePoint,
    apPoint,
    nodeWorldPos,
    closestApproach,
    phaseAngleDeg: phaseInfo.phaseAngleDeg,
    idealPhaseAngleDeg: phaseInfo.idealPhaseAngleDeg,
    estimatedTransferDv: phaseInfo.estimatedTransferDv,
    transferWindowReady: phaseInfo.transferWindowReady,
    horizonSec,
  };
}

/**
 * Evaluates closest distance (meters) from a test maneuver candidate over `horizonSec`.
 */
function probeCandidateClosestApproach(
  craft: CelestialBody,
  bodies: CelestialBody[],
  targetId: string,
  simTime: number,
  execSimTime: number,
  progradeDv: number,
  normalDv: number,
  radialDv: number,
  horizonSec: number
): number {
  const heavies = cloneHeavyBodies(bodies);
  const tIdx = heavies.findIndex((b) => b.id === targetId);
  if (tIdx < 0) return Infinity;
  const soiMap = computeSoiMap(bodies);

  const p: SimTestParticle = {
    x: craft.position.x,
    y: craft.position.y,
    z: craft.position.z,
    vx: craft.velocity.x,
    vy: craft.velocity.y,
    vz: craft.velocity.z,
    ax: 0,
    ay: 0,
    az: 0,
    active: true,
  };
  let minTau = computeLightAccelerations(heavies, [p]);
  let tElapsed = 0;
  let burned = false;
  let minDist = Infinity;
  const maxDt = Math.max(400, horizonSec / 180);

  for (let s = 0; s < 1200 && tElapsed < horizonSec; s++) {
    let dt = Math.min(maxDt, Math.max(40, minTau * 0.18));
    const rem = horizonSec - tElapsed;
    if (dt > rem) dt = rem;
    if (!burned) {
      const ttn = execSimTime - (simTime + tElapsed);
      if (ttn > 0 && ttn < dt) dt = Math.max(1, ttn);
    }

    minTau = stepLightVerlet(heavies, [p], dt);
    tElapsed += dt;

    if (!burned && simTime + tElapsed >= execSimTime - 0.5) {
      burned = true;
      let burnPri = heavies[0];
      let bestSoi = Infinity;
      for (const h of heavies) {
        const soi = soiMap.get(h.id) ?? Infinity;
        const d = Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z);
        if (d < soi && soi <= bestSoi) {
          bestSoi = soi;
          burnPri = h;
        }
      }
      const rRel = { x: p.x - burnPri.x, y: p.y - burnPri.y, z: p.z - burnPri.z };
      const vRel = { x: p.vx - burnPri.vx, y: p.vy - burnPri.vy, z: p.vz - burnPri.vz };
      const dv = maneuverDeltaVToWorld(rRel, vRel, progradeDv, normalDv, radialDv);
      p.vx += dv.x;
      p.vy += dv.y;
      p.vz += dv.z;
    }

    if (burned) {
      const tgt = heavies[tIdx];
      const d = Math.hypot(p.x - tgt.x, p.y - tgt.y, p.z - tgt.z);
      if (d < minDist) minDist = d;
    }
  }
  return minDist;
}

/**
 * Generates an accurate KSP-style reference transfer or capture ManeuverNode for `craft -> target`.
 * Uses analytical Hohmann + Oberth geometry followed by fast N-body candidate refinement!
 */
export function computeTransferReferenceNode(
  craft: CelestialBody,
  target: CelestialBody,
  bodies: CelestialBody[],
  simTime: number,
  nodeId: string
): {
  node: ManeuverNode;
  phaseAngleDeg: number | null;
  idealPhaseAngleDeg: number | null;
  estimatedTransferDv: number | null;
  transferWindowReady: boolean;
} {
  const soiMap = computeSoiMap(bodies);
  const primary = findSpacecraftPrimary(craft, bodies, soiMap);
  const prop = craft.propulsion;
  const info = computePhaseAndTransferMetrics(craft, primary, target, bodies, soiMap);

  let execSimTime = simTime + 300;
  let prograde = info.estimatedTransferDv ?? 500;
  let normal = 0;
  let radial = 0;

  if (primary && info.mode === 'moon_like') {
    const elems = computeOrbitalElements(craft, primary, bodies, soiMap);
    const period = elems.orbitalPeriodSec ?? 7000;
    const r1 = Math.max(primary.radius * 1.05, distVec3(craft.position, primary.position));
    const r2 = distVec3(target.position, primary.position);
    const mu = G * primary.mass;
    const baseDv = Math.sqrt(mu / r1) * (Math.sqrt((2 * r2) / (r1 + r2)) - 1);
    const desiredAltDist = target.radius * 2.5; // Aim cleanly ~2,600 km above lunar surface for Figure-8!

    let bestDt = period * 0.25;
    let bestDv = baseDv * 0.992;
    let bestScore = Infinity;

    // Stage 1: scan full parking orbit at 16 phase steps to nail optimal TLI departure angle
    for (let k = 0; k < 16; k++) {
      const dt = Math.max(90, period * (0.15 + (k / 16) * 0.95));
      const d = probeCandidateClosestApproach(
        craft,
        bodies,
        target.id,
        simTime,
        simTime + dt,
        baseDv * 0.992,
        0,
        0,
        5.2 * DAY
      );
      const score = Math.abs(d - desiredAltDist) + (d < target.radius * 1.15 ? 1e8 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestDt = dt;
      }
    }

    // Stage 2: refine dt and dv around best window for crisp lunar encounter
    for (let k = -3; k <= 3; k++) {
      for (let m = -2; m <= 2; m++) {
        const dt = Math.max(90, bestDt + period * 0.014 * k);
        const dv = baseDv * (0.988 + m * 0.008);
        const d = probeCandidateClosestApproach(
          craft,
          bodies,
          target.id,
          simTime,
          simTime + dt,
          dv,
          0,
          0,
          5.2 * DAY
        );
        const score = Math.abs(d - desiredAltDist) + (d < target.radius * 1.15 ? 1e8 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestDt = dt;
          bestDv = dv;
        }
      }
    }

    execSimTime = simTime + bestDt;
    prograde = bestDv;
  } else if (primary && info.mode === 'interplanetary') {
    const elems = computeOrbitalElements(craft, primary, bodies, soiMap);
    const period = elems.orbitalPeriodSec ?? 9000;
    const baseDv = info.estimatedTransferDv ?? 3600;
    const desiredDist = target.radius * 6;

    let bestDt = period * 0.2;
    let bestDv = baseDv;
    let bestScore = Infinity;

    const evaluateCandidate = (dt: number, dv: number) => {
      const clampedDt = Math.max(120, dt);
      const d = probeCandidateClosestApproach(
        craft,
        bodies,
        target.id,
        simTime,
        simTime + clampedDt,
        dv,
        0,
        0,
        285 * DAY
      );
      const score = Math.abs(d - desiredDist);
      if (score < bestScore) {
        bestScore = score;
        bestDt = clampedDt;
        bestDv = dv;
      }
    };

    const refineGrid = (
      halfSteps: number,
      dtStep: number,
      centerDv: number,
      dvStep: number,
      evalFn: (dt: number, dv: number) => void
    ) => {
      const anchorDt = bestDt;
      for (let k = -halfSteps; k <= halfSteps; k++) {
        const dt = anchorDt + dtStep * k;
        for (let m = -halfSteps; m <= halfSteps; m++) {
          evalFn(dt, centerDv + dvStep * m);
        }
      }
    };

    // Stage 1: 24-point parking orbit azimuth scan (shifted forward >= 0.12*period so node won't expire immediately)
    for (let k = 0; k < 24; k++) {
      const dt = period * (0.12 + (k / 24) * 1.0);
      evaluateCandidate(dt, baseDv * 1.02);
    }

    // Stage 2: 7x7 medium grid around best ejection phase and C3 energy
    refineGrid(3, period * 0.012, baseDv * 1.03, baseDv * 0.03, evaluateCandidate);

    // Stages 3 & 4: Optimize directly against propagateNBodyForecast so planned node matches rendered CA / SOI
    let bestForecastScore = Infinity;
    const evaluateForecastCandidate = (dt: number, dv: number) => {
      const clampedDt = Math.max(120, dt);
      const candNode: ManeuverNode = {
        id: nodeId,
        spacecraftId: craft.id,
        execSimTime: simTime + clampedDt,
        prograde: dv,
        normal: 0,
        radial: 0,
        totalDv: Math.abs(dv),
        burnDurationSec: prop ? computeBurnDuration(prop, Math.abs(dv)) : 60,
        autoExecute: false,
        state: 'planned',
        remainingDv: Math.abs(dv),
      };
      const fc = propagateNBodyForecast(craft, bodies, simTime, candNode, target, 'inertial', null, null);
      const d = fc.closestApproach?.distanceM ?? Infinity;
      const score = Math.abs(d - desiredDist) + (d < target.radius * 1.4 ? 1e10 : 0);
      if (score < bestForecastScore) {
        bestForecastScore = score;
        bestDt = clampedDt;
        bestDv = dv;
      }
    };

    // Stage 3: 7x7 forecast-aligned sweep bridging fast-probe vs forecast integrator offset
    refineGrid(3, period * 0.007, bestDv, 40, evaluateForecastCandidate);

    // Stage 4: 5x5 ultra-fine polish deep into target SOI
    refineGrid(2, period * 0.0017, bestDv, 9, evaluateForecastCandidate);

    execSimTime = simTime + bestDt;
    prograde = bestDv;
  } else if (primary && info.mode === 'capture') {
    // Find exact periapsis ETA around target and schedule optimal retrograde capture burn
    const heavies = cloneHeavyBodies(bodies);
    const pIdx = heavies.findIndex((b) => b.id === primary.id);
    const p: SimTestParticle = {
      x: craft.position.x,
      y: craft.position.y,
      z: craft.position.z,
      vx: craft.velocity.x,
      vy: craft.velocity.y,
      vz: craft.velocity.z,
      ax: 0,
      ay: 0,
      az: 0,
      active: true,
    };
    let minTau = computeLightAccelerations(heavies, [p]);
    let t = 0;
    let bestT = 300;
    let minD = Infinity;
    let vAtPe = lenVec3(subVec3(craft.velocity, primary.velocity));
    const maxHorizon = 3 * DAY;

    for (let s = 0; s < 300 && t < maxHorizon; s++) {
      const dt = Math.min(900, Math.max(30, minTau * 0.12));
      minTau = stepLightVerlet(heavies, [p], dt);
      t += dt;
      if (pIdx >= 0) {
        const pri = heavies[pIdx];
        const d = Math.hypot(p.x - pri.x, p.y - pri.y, p.z - pri.z);
        if (d < minD) {
          minD = d;
          bestT = t;
          vAtPe = Math.hypot(p.vx - pri.vx, p.vy - pri.vy, p.vz - pri.vz);
        }
      }
    }

    const mu = G * primary.mass;
    const vCap = Math.sqrt((mu / Math.max(primary.radius * 1.15, minD)) * 1.32);
    execSimTime = simTime + Math.max(60, bestT);
    prograde = -Math.max(120, vAtPe - vCap);
  } else if (info.mode === 'approach') {
    execSimTime = simTime + 12 * HOUR;
    prograde = 140;
  }

  const totalDv = Math.hypot(prograde, normal, radial);
  const burnDurationSec = prop ? computeBurnDuration(prop, totalDv) : 0;

  return {
    node: {
      id: nodeId,
      spacecraftId: craft.id,
      execSimTime,
      prograde,
      normal,
      radial,
      totalDv,
      burnDurationSec,
      autoExecute: false,
      state: 'planned',
      remainingDv: totalDv,
    },
    phaseAngleDeg: info.phaseAngleDeg,
    idealPhaseAngleDeg: info.idealPhaseAngleDeg,
    estimatedTransferDv: info.estimatedTransferDv,
    transferWindowReady: info.transferWindowReady,
  };
}
