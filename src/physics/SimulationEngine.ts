import {
  BodySnapshot,
  CelestialBody,
  CmeWave,
  CollisionEvent,
  GravitationalWaveSource,
  ManeuverNode,
  MissionConfig,
  MissionState,
  SimStepEvents,
  SpawnTemplate,
  SupernovaEvent,
  TidalStreamLink,
  Vec3,
} from '../types/cosmos';
import { AU, DAY, G, M_SUN, schwarzschildRadius } from './constants';
import { applyEphemerisToBodies, clampJd, dateToJulianDate } from './ephemeris';
import { DebrisSystem } from './debrisSystem';
import { GalaxySystem } from './galaxySystem';
import { computeAccelerations, findDominantBody, verletSubStep } from './integrator';
import {
  computeOrbitalBasis,
  computeOrbitalElements,
  computeRemainingDv,
  computeSoiMap,
  findSpacecraftPrimary,
  G0_ACCEL,
  maneuverDeltaVToWorld,
  manualAxisToWorld,
} from './orbitalMechanics';
import { getSpectralClass, stepStellarEvolution, triggerSupernova } from './stellar';
import { computeDensity, stepThermodynamics } from './thermodynamics';
import { cloneVec3, distVec3, lenVec3, normalizeVec3, subVec3 } from './vec3';

const MAX_TRAIL_POINTS = 360;
const MAX_SUBSTEPS_PER_FRAME = 180;

let idCounter = 1;
export function nextBodyId(prefix = 'body'): string {
  return `${prefix}_${idCounter++}`;
}

export class SimulationEngine {
  public bodies: CelestialBody[] = [];
  public debris = new DebrisSystem();
  public galaxy = new GalaxySystem();
  public simTime = 0;
  public timeScale = 15 * DAY;
  public paused = false;
  public autoThermo = true;
  public recentCollisions: CollisionEvent[] = [];
  public cmeWaves: CmeWave[] = [];
  public tidalStreams: TidalStreamLink[] = [];
  public maneuverNodes: ManeuverNode[] = [];
  public activeMission: MissionState | null = null;
  public ephemerisLocked = false;
  public ephemerisJd = dateToJulianDate(new Date());
  public soiWarp: {
    spacecraftId: string;
    targetId: string;
    mode: 'to_soi' | 'through_flyby';
    startedAtSimTime: number;
    minDistSeen: number;
  } | null = null;
  public gwSource: GravitationalWaveSource = {
    active: false,
    center: { x: 0, y: 0, z: 0 },
    phase: 0,
    amplitude: 0,
    separationMeters: AU,
  };

  private trailAccumulator = 0;
  private lastMinTau = Infinity;

  public loadBodies(bodies: CelestialBody[], defaultTimeScale: number, initialSimTime = 0): void {
    this.bodies = bodies;
    this.debris.clear();
    this.galaxy.clear();
    this.simTime = initialSimTime;
    this.timeScale = defaultTimeScale;
    this.paused = false;
    this.ephemerisLocked = false;
    this.ephemerisJd = dateToJulianDate(new Date());
    this.recentCollisions = [];
    this.cmeWaves = [];
    this.tidalStreams = [];
    this.maneuverNodes = [];
    this.activeMission = null;
    this.soiWarp = null;
    this.trailAccumulator = 0;
    this.lastMinTau = computeAccelerations(this.bodies);
    // Compute initial equilibrium temperatures & habitability immediately
    stepThermodynamics(this.bodies, 0, false);
  }

  public enableEphemerisLock(jd: number): void {
    this.ephemerisLocked = true;
    this.ephemerisJd = clampJd(jd);
    applyEphemerisToBodies(this.bodies, this.ephemerisJd);
    this.clearTrails();
    this.lastMinTau = computeAccelerations(this.bodies);
    stepThermodynamics(this.bodies, 0, false);
  }

  public setEphemerisJd(jd: number, clearTrails = true): void {
    this.ephemerisJd = clampJd(jd);
    applyEphemerisToBodies(this.bodies, this.ephemerisJd);
    if (clearTrails) {
      this.clearTrails();
    }
    this.lastMinTau = computeAccelerations(this.bodies);
    stepThermodynamics(this.bodies, 0, false);
  }

  public releaseEphemerisToNBody(): void {
    if (!this.ephemerisLocked) return;
    // Instantaneous orbital positions & velocities are already synced in bodies[]!
    this.ephemerisLocked = false;
    this.lastMinTau = computeAccelerations(this.bodies);
  }

  public addBody(body: CelestialBody): CelestialBody {
    this.bodies.push(body);
    this.lastMinTau = computeAccelerations(this.bodies);
    stepThermodynamics(this.bodies, 0, false);
    return body;
  }

  public spawnFromTemplate(
    template: SpawnTemplate,
    position: Vec3,
    velocity: Vec3,
    customName?: string
  ): CelestialBody {
    const existingCount = this.bodies.filter((b) => b.name.startsWith(template.name)).length;
    const name =
      customName ?? (existingCount > 0 ? `${template.name} #${existingCount + 1}` : template.name);

    const body: CelestialBody = {
      id: nextBodyId(template.id),
      name,
      category: template.category,
      mass: template.mass,
      radius: template.radius,
      position: cloneVec3(position),
      velocity: cloneVec3(velocity),
      acceleration: { x: 0, y: 0, z: 0 },
      temperature: template.temperature,
      luminosity: template.luminosity,
      albedo: template.albedo,
      greenhouse: template.greenhouse,
      waterFraction: template.waterFraction,
      atmosphereDensity: template.atmosphereDensity,
      impactHeat: 0,
      rocheStress: 0,
      accretionFlare: 0,
      rotationPeriod: template.rotationPeriod,
      rotationAngle: Math.random() * Math.PI * 2,
      axialTilt: template.axialTilt,
      color: template.color,
      secondaryColor: template.secondaryColor,
      atmosphereColor: template.atmosphereColor,
      hasRings: template.hasRings,
      ringInner: template.ringInner,
      ringOuter: template.ringOuter,
      ringColor: template.ringColor,
      isWormhole: template.isWormhole,
      wormholeThroatScale: template.wormholeThroatScale,
      wormholeLength: template.wormholeLength,
      wormholeDestination: template.wormholeDestination,
      seed: Math.random() * 1000,
      propulsion: template.propulsion
        ? {
            ...template.propulsion,
            throttle: 0,
            thrustDirWorld: { x: 1, y: 0, z: 0 },
            totalDvUsed: 0,
            manualAxis: null,
          }
        : undefined,
      trail: [cloneVec3(position)],
      alive: true,
    };

    return this.addBody(body);
  }

  public detonateSupernova(id: string): SupernovaEvent | null {
    const star = this.getBody(id);
    if (!star || star.category !== 'star') return null;
    const ev = triggerSupernova(star, this.bodies, this.debris, this.simTime);
    this.lastMinTau = computeAccelerations(this.bodies);
    stepThermodynamics(this.bodies, 0, false);
    return ev;
  }

  /**
   * Launches a 3D Coronal Mass Ejection (CME) from a star:
   * - `randomRegion = true`: erupts from a random 3D active sunspot region in the ±34° solar active belt (360° longitude)!
   * - `randomRegion = false`: aims toward Earth / targetBodyId (with subtle ±5° active-region variation) to test magnetosphere & G5 auroras.
   */
  public launchCME(
    starId?: string,
    targetBodyId?: string,
    randomRegion = false
  ): CmeWave | null {
    const star =
      (starId ? this.getBody(starId) : null) ??
      this.bodies.find((b) => b.alive && b.category === 'star' && !b.isWhiteDwarf) ??
      null;
    if (!star) return null;

    let dir: Vec3 = { x: 1, y: 0, z: 0 };

    if (randomRegion) {
      // Authentic solar butterfly-diagram sunspot active latitude belt (±6° to ±34° N/S, any 0..360° longitude!)
      const hemi = Math.random() < 0.5 ? 1 : -1;
      const latRad = hemi * ((6 + Math.random() * 28) * Math.PI) / 180;
      const lonRad = Math.random() * Math.PI * 2;
      const cosLat = Math.cos(latRad);
      dir = {
        x: cosLat * Math.cos(lonRad),
        y: Math.sin(latRad),
        z: cosLat * Math.sin(lonRad),
      };
    } else {
      let target: CelestialBody | null = targetBodyId ? this.getBody(targetBodyId) : null;
      if (!target) {
        target =
          this.bodies.find((b) => b.alive && b.name.includes('地球')) ??
          this.bodies.find((b) => b.alive && b.category === 'rocky' && b.atmosphereDensity > 0.15) ??
          this.bodies.find((b) => b.alive && b.id !== star.id && b.category !== 'star') ??
          null;
      }

      if (target) {
        const dx = target.position.x - star.position.x;
        const dy = target.position.y - star.position.y;
        const dz = target.position.z - star.position.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > 1) {
          // Subtle natural ±5° active-region offset so repeated targeted bursts aren't carbon-identical
          const jitterYaw = (Math.random() - 0.5) * 0.14;
          const jitterPitch = (Math.random() - 0.5) * 0.16;
          const bx = dx / d;
          const by = dy / d;
          const bz = dz / d;
          const cosY = Math.cos(jitterYaw);
          const sinY = Math.sin(jitterYaw);
          const rx = bx * cosY - bz * sinY;
          const rz = bx * sinY + bz * cosY;
          const ry = by + jitterPitch;
          const len = Math.hypot(rx, ry, rz) || 1;
          dir = { x: rx / len, y: ry / len, z: rz / len };
        }
      }
    }

    const wave: CmeWave = {
      id: nextBodyId('cme'),
      starId: star.id,
      starName: star.name,
      origin: cloneVec3(star.position),
      direction: dir,
      radiusMeters: Math.max(star.radius * 2.5, 0.04 * AU),
      maxRadiusMeters: 2.4 * AU,
      halfAngleRad: 0.56,
      intensity: 1.25,
      color: star.atmosphereColor || '#ff9c38',
      hitBodyIds: [],
    };
    this.cmeWaves.push(wave);
    if (this.cmeWaves.length > 6) this.cmeWaves.shift();
    return wave;
  }

  public removeBody(id: string): void {
    this.bodies = this.bodies.filter((b) => b.id !== id);
    this.lastMinTau = computeAccelerations(this.bodies);
  }

  public getBody(id: string | null): CelestialBody | null {
    if (!id) return null;
    return this.bodies.find((b) => b.id === id && b.alive) ?? null;
  }

  public clearTrails(): void {
    for (const b of this.bodies) {
      b.trail = [cloneVec3(b.position)];
    }
  }

  private spawnCatastrophicFragment = (
    parent: CelestialBody,
    velOffset: Vec3,
    massFrac: number
  ): void => {
    const fragMass = Math.max(1e20, parent.mass * massFrac);
    const fragRadius = Math.max(3.5e5, parent.radius * Math.cbrt(massFrac));
    const dirLen = Math.max(lenVec3(velOffset), 1);
    const offsetDist = parent.radius * 1.45 + fragRadius * 1.2;

    const frag: CelestialBody = {
      id: nextBodyId('frag'),
      name: `${parent.name} 碎片`,
      category: 'asteroid',
      mass: fragMass,
      radius: fragRadius,
      position: {
        x: parent.position.x + (velOffset.x / dirLen) * offsetDist,
        y: parent.position.y + (velOffset.y / dirLen) * offsetDist,
        z: parent.position.z + (velOffset.z / dirLen) * offsetDist,
      },
      velocity: {
        x: parent.velocity.x + velOffset.x,
        y: parent.velocity.y + velOffset.y,
        z: parent.velocity.z + velOffset.z,
      },
      acceleration: { x: 0, y: 0, z: 0 },
      temperature: Math.min(2600, Math.max(1200, parent.temperature + 900)),
      luminosity: 0,
      albedo: 0.14,
      greenhouse: 0,
      waterFraction: 0,
      atmosphereDensity: 0,
      impactHeat: 0.95,
      rocheStress: 0,
      rotationPeriod: (4 + Math.random() * 14) * 3600,
      rotationAngle: Math.random() * Math.PI * 2,
      axialTilt: Math.random() * 0.6,
      color: parent.secondaryColor || '#8c7a6b',
      secondaryColor: '#52463d',
      atmosphereColor: '#000000',
      seed: Math.random() * 1000,
      trail: [],
      alive: true,
    };
    this.bodies.push(frag);
  };

  /**
   * Advances simulation by dtRealSeconds:
   * - Symplectic Velocity Verlet N-body integration + adaptive sub-stepping
   * - Collisions, fragmentation, Roche tidal tearing
   * - Orbiting debris/ring particle system
   * - Multi-star thermodynamics & real-time climate evolution
   * - Stellar stability, supernovas & black hole accretion
   */
  public step(dtRealSeconds: number): SimStepEvents {
    const events: SimStepEvents = {
      collisions: [],
      tidalDisruptions: [],
      supernovas: [],
      kilonovas: [],
      cmeImpacts: [],
    };
    if (this.paused || (this.bodies.length === 0 && this.debris.particles.length === 0)) {
      this.updateGravitationalWaveSource();
      this.refreshTidalStreamsOnly();
      return events;
    }

    const clampedReal = Math.min(dtRealSeconds, 0.05);
    this.adjustWarpBeforeStep(clampedReal);
    const totalSimDt = clampedReal * this.timeScale;

    if (this.ephemerisLocked) {
      if (Math.abs(totalSimDt) > 1e-6) {
        const prevJd = this.ephemerisJd;
        this.ephemerisJd = clampJd(this.ephemerisJd + totalSimDt / DAY);
        const actualDt = (this.ephemerisJd - prevJd) * DAY;
        applyEphemerisToBodies(this.bodies, this.ephemerisJd);
        this.simTime += actualDt;
        stepThermodynamics(this.bodies, Math.abs(actualDt), this.autoThermo);

        this.trailAccumulator += clampedReal;
        if (this.trailAccumulator >= 0.032) {
          this.trailAccumulator = 0;
          for (const b of this.bodies) {
            if (!b.alive) continue;
            const last = b.trail[b.trail.length - 1];
            if (!last || distVec3(last, b.position) > Math.max(b.radius * 0.5, AU * 0.0005)) {
              b.trail.push(cloneVec3(b.position));
              if (b.trail.length > MAX_TRAIL_POINTS) {
                b.trail.shift();
              }
            }
          }
        }
      }
      return events;
    }

    if (totalSimDt <= 0) return events;

    const hasSpacecraft = this.bodies.some((b) => b.alive && b.category === 'spacecraft');
    const isActivelyBurning =
      hasSpacecraft &&
      (this.bodies.some((b) => b.alive && b.propulsion && (b.propulsion.manualAxis !== null || b.propulsion.throttle > 0.01)) ||
        this.maneuverNodes.some((n) => n.state === 'burning'));

    let maxSafeDt = Number.isFinite(this.lastMinTau)
      ? Math.max(hasSpacecraft ? 4 : 60, this.lastMinTau * (hasSpacecraft ? 0.03 : 0.045))
      : totalSimDt;
    if (isActivelyBurning) {
      maxSafeDt = Math.min(maxSafeDt, Math.max(2.0, totalSimDt / 12));
    }

    const subSteps = Math.max(
      1,
      Math.min(MAX_SUBSTEPS_PER_FRAME, Math.ceil(totalSimDt / maxSafeDt))
    );
    const subDt = totalSimDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      const subTime = this.simTime + s * subDt;
      if (hasSpacecraft) {
        this.stepSpacecraftPropulsion(subDt, subTime);
      }
      this.lastMinTau = verletSubStep(
        this.bodies,
        this.debris,
        subDt,
        this.simTime + (s + 1) * subDt,
        events.collisions,
        events.tidalDisruptions,
        events.kilonovas,
        this.spawnCatastrophicFragment
      );
    }

    // Step orbiting debris/ring particles & galaxy collision stars
    const debrisSteps = Math.min(12, Math.max(1, Math.ceil(subSteps / 6)));
    const debrisDt = totalSimDt / debrisSteps;
    for (let d = 0; d < debrisSteps; d++) {
      this.debris.step(debrisDt, this.bodies);
    }

    if (this.galaxy.stars.length > 0) {
      const galaxySteps = Math.min(6, Math.max(1, Math.ceil(subSteps / 12)));
      const galaxyDt = totalSimDt / galaxySteps;
      for (let g = 0; g < galaxySteps; g++) {
        this.galaxy.step(galaxyDt, this.bodies);
      }
    }

    this.simTime += totalSimDt;

    // Multi-star thermodynamics & stellar/black-hole evolution
    stepThermodynamics(this.bodies, totalSimDt, this.autoThermo);
    stepStellarEvolution(this.bodies, this.debris, totalSimDt, this.simTime, events.supernovas);

    // Stage 5 High-Energy Physics: Solar CME -> Earth Magnetosphere/Aurora, Black Hole TDE & Roche-Lobe Bridges
    this.stepHighEnergyEvents(clampedReal, totalSimDt, events);

    // Prune absorbed/shredded bodies
    if (
      events.collisions.length > 0 ||
      events.tidalDisruptions.length > 0 ||
      events.supernovas.length > 0
    ) {
      this.bodies = this.bodies.filter((b) => b.alive);
      this.lastMinTau = computeAccelerations(this.bodies);
      if (events.collisions.length > 0) {
        this.recentCollisions.push(...events.collisions);
        if (this.recentCollisions.length > 20) {
          this.recentCollisions.splice(0, this.recentCollisions.length - 20);
        }
      }
    }

    // Record orbital trails smoothly
    this.trailAccumulator += clampedReal;
    if (this.trailAccumulator >= 0.032) {
      this.trailAccumulator = 0;
      for (const b of this.bodies) {
        if (!b.alive) continue;
        const last = b.trail[b.trail.length - 1];
        if (!last || distVec3(last, b.position) > Math.max(b.radius * 0.5, AU * 0.0005)) {
          b.trail.push(cloneVec3(b.position));
          if (b.trail.length > MAX_TRAIL_POINTS) {
            b.trail.shift();
          }
        }
      }
    }

    // Update active compact-binary gravitational wave emitter & mission objectives
    this.updateGravitationalWaveSource();
    this.updateMissionProgress();

    return events;
  }

  public initMission(config: MissionConfig): void {
    const craft = this.bodies.find((b) => b.alive && b.name === config.spacecraftName) ?? null;
    const star =
      this.bodies
        .filter((b) => b.alive && b.category === 'star')
        .sort((a, b) => b.mass - a.mass)[0] ?? null;
    const initialHelioSpeedMS =
      craft && star ? lenVec3(subVec3(craft.velocity, star.velocity)) : undefined;

    let steps = [
      { id: 'plan', label: '规划或校准转移轨道节点', completed: false },
      { id: 'tli', label: '点火进入转移轨道', completed: false },
      { id: 'soi', label: `抵达${config.targetBodyName}引力影响球 (SOI)`, completed: false },
      { id: 'capture', label: `完成${config.targetBodyName}捕获入轨`, completed: false },
    ];
    if (config.id === 'mars_hohmann') {
      steps = [
        { id: 'plan', label: '生成或调整地球→火星转移节点', completed: false },
        { id: 'escape', label: '逃逸地球进入日心霍曼转移轨道', completed: false },
        { id: 'soi', label: '抵达火星引力影响球 (SOI)', completed: false },
        { id: 'capture', label: '近火点减速完成绕火捕获', completed: false },
      ];
    } else if (config.id === 'jupiter_slingshot') {
      steps = [
        { id: 'plan', label: '设定中途修正节点或手动调姿', completed: false },
        { id: 'soi', label: '飞入木星引力影响球 (SOI)', completed: false },
        { id: 'boost', label: '借力甩出实现日心速度激增 (≥ +2.2 km/s)', completed: false },
      ];
    }

    this.activeMission = {
      missionId: config.id,
      title: config.title,
      spacecraftName: config.spacecraftName,
      targetBodyName: config.targetBodyName,
      dvBudgetTarget: config.dvBudgetTarget,
      initialHelioSpeedMS,
      steps,
      completed: false,
      crashed: false,
      efficiencyGrade: null,
    };
  }

  public startSoiWarp(
    spacecraftId: string,
    targetId: string,
    mode: 'to_soi' | 'through_flyby' = 'to_soi'
  ): void {
    const craft = this.getBody(spacecraftId);
    const target = this.getBody(targetId);
    const initialDist = craft && target ? distVec3(craft.position, target.position) : Infinity;
    this.soiWarp = {
      spacecraftId,
      targetId,
      mode,
      startedAtSimTime: this.simTime,
      minDistSeen: initialDist,
    };
    this.paused = false;
  }

  public cancelSoiWarp(): void {
    this.soiWarp = null;
  }

  private adjustWarpBeforeStep(clampedReal: number): void {
    let hasActiveAutoNode = false;
    for (const node of this.maneuverNodes) {
      if (node.state === 'done' || !node.autoExecute) continue;
      hasActiveAutoNode = true;
      this.soiWarp = null;
      const craft = this.getBody(node.spacecraftId);
      if (!craft || !craft.propulsion) {
        node.state = 'done';
        node.autoExecute = false;
        continue;
      }

      const burnStart = node.execSimTime - node.burnDurationSec * 0.5;
      const timeToStart = burnStart - this.simTime;
      const burnScale = Math.max(1, Math.min(95, node.burnDurationSec / 2.4));

      if (timeToStart <= 0) {
        if (node.state !== 'burning') {
          node.state = 'burning';
          const primary = findSpacecraftPrimary(craft, this.bodies);
          const relPos = primary ? subVec3(craft.position, primary.position) : craft.position;
          const relVel = primary ? subVec3(craft.velocity, primary.velocity) : craft.velocity;
          node.burnDirWorld = normalizeVec3(
            maneuverDeltaVToWorld(relPos, relVel, node.prograde, node.normal, node.radial)
          );
          this.timeScale = burnScale;
        } else {
          this.timeScale = Math.min(this.timeScale, burnScale);
        }
        break;
      }

      if (node.state === 'warping') {
        const idealScale = Math.max(
          burnScale,
          Math.min(2592000, timeToStart / Math.max(clampedReal * 8, 0.35))
        );
        this.timeScale = idealScale;
        break;
      }
    }

    if (hasActiveAutoNode || !this.soiWarp) return;

    const craft = this.getBody(this.soiWarp.spacecraftId);
    const target = this.getBody(this.soiWarp.targetId);
    if (!craft || !target || !craft.alive || !target.alive) {
      this.soiWarp = null;
      return;
    }

    const dx = craft.position.x - target.position.x;
    const dy = craft.position.y - target.position.y;
    const dz = craft.position.z - target.position.z;
    const d = Math.hypot(dx, dy, dz);
    this.soiWarp.minDistSeen = Math.min(this.soiWarp.minDistSeen, d);

    const rvx = craft.velocity.x - target.velocity.x;
    const rvy = craft.velocity.y - target.velocity.y;
    const rvz = craft.velocity.z - target.velocity.z;
    const vClose = -(dx * rvx + dy * rvy + dz * rvz) / Math.max(d, 1);

    const soiMap = computeSoiMap(this.bodies);
    const targetSoi = soiMap.get(target.id) ?? 6.6e7;
    const elapsed = this.simTime - this.soiWarp.startedAtSimTime;

    const gravitySafeMax = Number.isFinite(this.lastMinTau)
      ? Math.max(120, this.lastMinTau * 18)
      : 2592000;

    if (this.soiWarp.mode === 'through_flyby') {
      if (
        this.activeMission?.completed ||
        elapsed > 120 * DAY ||
        (vClose < -2500 && d > targetSoi * 1.4 && elapsed > 2 * DAY)
      ) {
        this.soiWarp = null;
        this.timeScale = Math.min(this.timeScale, 1800);
        return;
      }
      const flybyScale =
        d > targetSoi
          ? Math.max(43200, Math.min(259200, d / 3.5e5))
          : Math.max(3600, Math.min(43200, d / 1.5e5));
      this.timeScale = Math.min(flybyScale, gravitySafeMax);
      return;
    }

    // 'to_soi' mode: arrive cleanly inside Moon/Mars SOI ready for capture burn
    if (d <= targetSoi * 0.8) {
      this.soiWarp = null;
      this.timeScale = Math.min(this.timeScale, 120);
      return;
    }
    if (
      elapsed > 365 * DAY ||
      (elapsed > 2 * DAY && d > this.soiWarp.minDistSeen * 1.3 && d > targetSoi * 1.5 && vClose < -180)
    ) {
      this.soiWarp = null;
      this.timeScale = Math.min(this.timeScale, 60);
      return;
    }

    const distToSoi = Math.max(0, d - targetSoi * 0.78);
    const etaSec = distToSoi / Math.max(vClose, 400);
    const desiredScale = Math.max(120, Math.min(2592000, etaSec / 3.2));
    this.timeScale = Math.min(desiredScale, gravitySafeMax);
  }

  private stepSpacecraftPropulsion(subDt: number, currentSimTime: number): void {
    if (this.maneuverNodes.length > 0) {
      this.maneuverNodes = this.maneuverNodes.filter(
        (n) => !(n.state === 'planned' && !n.autoExecute && n.execSimTime < currentSimTime - 4)
      );
    }
    const soiMap = computeSoiMap(this.bodies);
    for (const b of this.bodies) {
      if (!b.alive || b.category !== 'spacecraft' || !b.propulsion) continue;
      const prop = b.propulsion;
      prop.throttle = 0;

      const primary = findSpacecraftPrimary(b, this.bodies, soiMap);
      const relPos = primary ? subVec3(b.position, primary.position) : b.position;
      const relVel = primary ? subVec3(b.velocity, primary.velocity) : b.velocity;
      const remFuelDv = computeRemainingDv(prop);

      const activeNode = this.maneuverNodes.find(
        (n) => n.spacecraftId === b.id && n.autoExecute && n.state !== 'done'
      );

      let burnedThisStep = false;
      if (activeNode) {
        const burnStart = activeNode.execSimTime - activeNode.burnDurationSec * 0.5;
        if (currentSimTime >= burnStart - 0.1) {
          activeNode.state = 'burning';
          if (prop.fuelMassKg <= 0.01 || activeNode.remainingDv <= 0.05 || remFuelDv <= 0.01) {
            activeNode.state = 'done';
            activeNode.remainingDv = 0;
            activeNode.autoExecute = false;
            this.timeScale = Math.min(this.timeScale, 60);
          } else {
            const totalM = Math.max(1, prop.dryMassKg + prop.fuelMassKg);
            const maxAccel = prop.maxThrustN / totalM;
            const dvStep = Math.min(activeNode.remainingDv, maxAccel * subDt, remFuelDv);

            let dir: Vec3;
            if (Math.abs(activeNode.normal) < 1 && Math.abs(activeNode.radial) < 1) {
              const basis = computeOrbitalBasis(relPos, relVel);
              dir =
                activeNode.prograde >= 0
                  ? basis.prograde
                  : { x: -basis.prograde.x, y: -basis.prograde.y, z: -basis.prograde.z };
            } else {
              if (!activeNode.burnDirWorld) {
                activeNode.burnDirWorld = normalizeVec3(
                  maneuverDeltaVToWorld(
                    relPos,
                    relVel,
                    activeNode.prograde,
                    activeNode.normal,
                    activeNode.radial
                  )
                );
              }
              dir = activeNode.burnDirWorld;
            }

            b.velocity.x += dir.x * dvStep;
            b.velocity.y += dir.y * dvStep;
            b.velocity.z += dir.z * dvStep;

            const dm = totalM * (1 - Math.exp(-dvStep / Math.max(1, G0_ACCEL * prop.ispSec)));
            prop.fuelMassKg = Math.max(0, prop.fuelMassKg - dm);
            b.mass = prop.dryMassKg + prop.fuelMassKg;
            prop.totalDvUsed += dvStep;
            prop.throttle = 1.0;
            prop.thrustDirWorld = cloneVec3(dir);
            activeNode.remainingDv = Math.max(0, activeNode.remainingDv - dvStep);
            burnedThisStep = true;

            if (activeNode.remainingDv <= 0.05 || prop.fuelMassKg <= 0.01) {
              activeNode.state = 'done';
              activeNode.remainingDv = 0;
              activeNode.autoExecute = false;
              this.timeScale = Math.min(this.timeScale, 60);
            }
          }
        }
      }

      if (!burnedThisStep && prop.manualAxis && remFuelDv > 0.01 && prop.fuelMassKg > 0.01) {
        const dir = manualAxisToWorld(relPos, relVel, prop.manualAxis);
        const totalM = Math.max(1, prop.dryMassKg + prop.fuelMassKg);
        const throttleFrac = 0.65;
        const maxAccel = (prop.maxThrustN * throttleFrac) / totalM;
        const dvStep = Math.min(remFuelDv, maxAccel * subDt);

        b.velocity.x += dir.x * dvStep;
        b.velocity.y += dir.y * dvStep;
        b.velocity.z += dir.z * dvStep;

        const dm = totalM * (1 - Math.exp(-dvStep / Math.max(1, G0_ACCEL * prop.ispSec)));
        prop.fuelMassKg = Math.max(0, prop.fuelMassKg - dm);
        b.mass = prop.dryMassKg + prop.fuelMassKg;
        prop.totalDvUsed += dvStep;
        prop.throttle = throttleFrac;
        prop.thrustDirWorld = cloneVec3(dir);
      }
    }
  }

  public updateMissionProgress(): void {
    const m = this.activeMission;
    if (!m || m.crashed) return;
    const craft = this.bodies.find((b) => b.alive && b.name === m.spacecraftName) ?? null;
    if (!craft || !craft.propulsion) {
      m.crashed = true;
      return;
    }

    const soiMap = computeSoiMap(this.bodies);
    const primary = findSpacecraftPrimary(craft, this.bodies, soiMap);
    const target = this.bodies.find((b) => b.alive && b.name === m.targetBodyName) ?? null;
    const elems = primary ? computeOrbitalElements(craft, primary, this.bodies, soiMap) : null;
    const hasPlannedNode = this.maneuverNodes.some((n) => n.spacecraftId === craft.id);

    const mark = (id: string, cond: boolean) => {
      const s = m.steps.find((st) => st.id === id);
      if (s && cond) s.completed = true;
    };

    if (m.missionId === 'apollo_lunar') {
      mark('plan', hasPlannedNode || craft.propulsion.totalDvUsed >= 50);
      mark(
        'tli',
        Boolean(
          (primary?.name.includes('地球') &&
            elems &&
            (elems.isEscaping || (elems.apoapsisAltM ?? 0) > 2.9e8)) ||
            (target && primary?.id === target.id)
        )
      );
      mark(
        'soi',
        Boolean(
          target &&
            (primary?.id === target.id ||
              distVec3(craft.position, target.position) < (soiMap.get(target.id) ?? 6.6e7))
        )
      );
      mark(
        'capture',
        Boolean(target && primary?.id === target.id && elems && !elems.isEscaping && elems.eccentricity < 0.98)
      );
    } else if (m.missionId === 'mars_hohmann') {
      mark('plan', hasPlannedNode || craft.propulsion.totalDvUsed >= 100);
      mark(
        'escape',
        Boolean(
          (primary?.name.includes('地球') && elems && elems.isEscaping) ||
            (primary?.category === 'star' &&
              elems &&
              !elems.isEscaping &&
              (elems.apoapsisAltM ?? 0) > 1.32 * AU) ||
            (target && primary?.id === target.id)
        )
      );
      mark(
        'soi',
        Boolean(
          target &&
            (primary?.id === target.id ||
              distVec3(craft.position, target.position) < (soiMap.get(target.id) ?? 5.7e8))
        )
      );
      mark(
        'capture',
        Boolean(target && primary?.id === target.id && elems && !elems.isEscaping && elems.eccentricity < 0.98)
      );
    } else if (m.missionId === 'jupiter_slingshot') {
      const inJupSoi = Boolean(
        target &&
          (primary?.id === target.id ||
            distVec3(craft.position, target.position) < (soiMap.get(target.id) ?? 4.8e10))
      );
      mark('plan', hasPlannedNode || craft.propulsion.totalDvUsed >= 5 || inJupSoi);
      mark('soi', inJupSoi);
      const star =
        this.bodies
          .filter((b) => b.alive && b.category === 'star')
          .sort((a, b) => b.mass - a.mass)[0] ?? null;
      const helioSpeed = star ? lenVec3(subVec3(craft.velocity, star.velocity)) : 0;
      const soiDone = m.steps.find((st) => st.id === 'soi')?.completed ?? false;
      mark(
        'boost',
        Boolean(
          soiDone &&
            m.initialHelioSpeedMS !== undefined &&
            helioSpeed - m.initialHelioSpeedMS >= 2200
        )
      );
    }

    if (!m.completed && m.steps.every((st) => st.completed)) {
      m.completed = true;
      const ratio = craft.propulsion.totalDvUsed / Math.max(1, m.dvBudgetTarget);
      m.efficiencyGrade = ratio <= 1.08 ? 'S' : ratio <= 1.25 ? 'A' : ratio <= 1.5 ? 'B' : 'C';
    }
  }

  public updateGravitationalWaveSource(): void {
    let bestAmp = 0;
    let bestCenter: Vec3 = { x: 0, y: 0, z: 0 };
    let bestPhase = 0;
    let bestSep = AU;

    const compact = this.bodies.filter(
      (b) => b.alive && (b.category === 'black_hole' || b.category === 'neutron_star')
    );

    for (let i = 0; i < compact.length; i++) {
      for (let j = i + 1; j < compact.length; j++) {
        const a = compact[i];
        const b = compact[j];
        const dx = b.position.x - a.position.x;
        const dy = b.position.y - a.position.y;
        const dz = b.position.z - a.position.z;
        const sep = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (sep > 2.2 * AU || sep < 1e6) continue;

        const rAU = sep / AU;
        const amp = Math.min(1.0, 0.45 / Math.pow(Math.max(0.18, rAU), 1.15));
        if (amp > bestAmp) {
          bestAmp = amp;
          const totalM = a.mass + b.mass;
          bestCenter = {
            x: (a.position.x * a.mass + b.position.x * b.mass) / totalM,
            y: (a.position.y * a.mass + b.position.y * b.mass) / totalM,
            z: (a.position.z * a.mass + b.position.z * b.mass) / totalM,
          };
          bestPhase = Math.atan2(dz, dx);
          bestSep = sep;
        }
      }
    }

    this.gwSource.active = bestAmp > 0.05;
    this.gwSource.center = bestCenter;
    this.gwSource.phase = bestPhase;
    this.gwSource.amplitude = bestAmp;
    this.gwSource.separationMeters = bestSep;
  }

  private refreshTidalStreamsOnly(): void {
    const links: TidalStreamLink[] = [];
    for (let i = 0; i < this.bodies.length; i++) {
      const donor = this.bodies[i];
      if (!donor.alive || donor.category !== 'star' || donor.isWhiteDwarf) continue;
      for (let j = 0; j < this.bodies.length; j++) {
        if (i === j) continue;
        const acc = this.bodies[j];
        if (!acc.alive) continue;
        const isBH = acc.category === 'black_hole';
        const isCompact = Boolean(acc.isWhiteDwarf) || acc.category === 'neutron_star';
        if (!isBH && !isCompact) continue;

        const d = distVec3(donor.position, acc.position);
        const maxDist = isBH ? 0.78 * AU : 0.68 * AU;
        if (d >= maxDist) continue;
        const intensity = Math.min(1, Math.max(0.12, (maxDist - d) / (maxDist * 0.68)));
        links.push({
          kind: isBH ? 'tde' : 'roche_bridge',
          donorId: donor.id,
          accretorId: acc.id,
          intensity,
          color: donor.color,
        });
      }
    }
    this.tidalStreams = links;
  }

  private stepHighEnergyEvents(realDt: number, simDt: number, events: SimStepEvents): void {
    // 1. Decay transient magnetosphere bow-shock flashes & relativistic blazar jets
    for (const b of this.bodies) {
      if (!b.alive) continue;
      if (b.magnetosphereFlash && b.magnetosphereFlash > 0.002) {
        b.magnetosphereFlash *= Math.exp(-realDt * 0.16);
        if (b.magnetosphereFlash < 0.004) b.magnetosphereFlash = 0;
      }
      if (b.blazarJetPower && b.blazarJetPower > 0.002) {
        b.blazarJetPower *= Math.exp(-realDt * 0.055);
        if (b.blazarJetPower < 0.004) b.blazarJetPower = 0;
      }
    }

    // 2. Step expanding 3D Coronal Mass Ejection (CME) solar-wind shockfronts
    const survivingCmes: CmeWave[] = [];
    for (const cme of this.cmeWaves) {
      // Smooth dramatic ~4.5-6s real-time transit across 1 AU (coupled gently to physical ~2000 km/s speed)
      const physDr = 2.1e6 * simDt;
      const dr = Math.min(0.26 * AU * realDt, Math.max(0.17 * AU * realDt, physDr));
      const prevR = cme.radiusMeters;
      cme.radiusMeters += dr;

      // Update wave origin if parent star moved slightly
      const parentStar = this.getBody(cme.starId);
      if (parentStar) {
        cme.origin = cloneVec3(parentStar.position);
      }

      // Check CME shockfront arrival at planets!
      const cosHalf = Math.cos(cme.halfAngleRad);
      for (const target of this.bodies) {
        if (!target.alive || target.id === cme.starId || target.category === 'star') continue;
        if (cme.hitBodyIds.includes(target.id)) continue;

        const dx = target.position.x - cme.origin.x;
        const dy = target.position.y - cme.origin.y;
        const dz = target.position.z - cme.origin.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1e6) continue;

        // Did the expanding shell cross this body's orbital radius inside the CME cone?
        if (dist >= prevR * 0.85 && dist <= cme.radiusMeters + 0.04 * AU) {
          const cosAng = (dx * cme.direction.x + dy * cme.direction.y + dz * cme.direction.z) / dist;
          if (cosAng >= cosHalf) {
            cme.hitBodyIds.push(target.id);
            const isEarthLike = target.name.includes('地球') || target.auroraIntensity !== undefined;
            if (isEarthLike && target.atmosphereDensity > 0.12) {
              target.magnetosphereFlash = 1.0;
              target.auroraIntensity = 1.5; // Auto-ignite G5 Kp 9 Superstorm Aurora!
            } else if (target.category === 'rocky' || target.category === 'gas_giant' || target.category === 'ice_giant') {
              target.magnetosphereFlash = Math.max(target.magnetosphereFlash ?? 0, 0.72);
              if (target.atmosphereDensity > 0.1) {
                target.impactHeat = Math.min(0.35, target.impactHeat + 0.08);
              }
            }
            events.cmeImpacts.push({
              position: cloneVec3(target.position),
              starName: cme.starName,
              targetName: target.name,
              targetId: target.id,
              hasAurora: isEarthLike && target.atmosphereDensity > 0.12,
              timestamp: this.simTime,
            });
          }
        }
      }

      if (cme.radiusMeters < cme.maxRadiusMeters) {
        survivingCmes.push(cme);
      }
    }
    this.cmeWaves = survivingCmes;

    // 3. Evaluate Active Black Hole TDE Spaghettification & Close Binary Roche-Lobe Mass Transfer Bridges
    const activeLinks: TidalStreamLink[] = [];
    for (let i = 0; i < this.bodies.length; i++) {
      const donor = this.bodies[i];
      if (!donor.alive || donor.category !== 'star' || donor.isWhiteDwarf) continue;

      for (let j = 0; j < this.bodies.length; j++) {
        if (i === j) continue;
        const acc = this.bodies[j];
        if (!acc.alive) continue;

        const isBH = acc.category === 'black_hole';
        const isWD = Boolean(acc.isWhiteDwarf);
        const isNS = acc.category === 'neutron_star';
        if (!isBH && !isWD && !isNS) continue;

        const d = distVec3(donor.position, acc.position);
        const maxDist = isBH ? 0.78 * AU : 0.68 * AU;
        if (d >= maxDist) continue;

        const intensity = Math.min(1, Math.max(0.15, (maxDist - d) / (maxDist * 0.68)));
        activeLinks.push({
          kind: isBH ? 'tde' : 'roche_bridge',
          donorId: donor.id,
          accretorId: acc.id,
          intensity,
          color: donor.color,
        });

        donor.rocheStress = Math.max(donor.rocheStress ?? 0, intensity);

        if (isBH) {
          // Gradual Tidal Disruption (Spaghettification) + Relativistic Blazar Jet Ignition!
          const stripFrac = Math.min(0.18, (0.04 + intensity * 0.075) * realDt);
          const massLost = donor.mass * stripFrac;
          donor.mass = Math.max(0.05 * M_SUN, donor.mass - massLost);
          donor.radius *= Math.cbrt(Math.max(0.4, 1 - stripFrac));
          donor.temperature = Math.min(28000, donor.temperature + intensity * 380 * realDt);

          acc.mass += massLost * 0.68;
          acc.radius = Math.max(acc.radius, schwarzschildRadius(acc.mass));
          acc.accretionFlare = Math.min(1.0, (acc.accretionFlare ?? 0) + intensity * 0.65 * realDt + 0.15);
          acc.blazarJetPower = Math.min(1.0, (acc.blazarJetPower ?? 0) + (0.35 + intensity * 0.65) * realDt);

          if (Math.random() < 0.45 + intensity * 0.45) {
            this.debris.spawnRocheStream(donor, acc, Math.round(4 + intensity * 8), false);
          }

          // Final total disruption once stripped down or diving into the event horizon
          if (donor.mass <= 0.20 * M_SUN || d < 0.065 * AU) {
            this.debris.spawnRocheStream(donor, acc, 280, true);
            acc.mass += donor.mass * 0.65;
            acc.radius = Math.max(acc.radius, schwarzschildRadius(acc.mass));
            acc.accretionFlare = 1.0;
            acc.blazarJetPower = 1.0;
            donor.alive = false;
            events.tidalDisruptions.push({
              position: cloneVec3(donor.position),
              victimName: donor.name,
              primaryName: acc.name,
              isBlackHole: true,
              timestamp: this.simTime,
            });
            break;
          }
        } else {
          // Roche-Lobe Overflow Mass Transfer from Donor Red Giant -> White Dwarf / Neutron Star!
          const transferRate = isWD ? 0.0085 * M_SUN : 0.005 * M_SUN;
          const massXfer = Math.min(donor.mass * 0.15, transferRate * intensity * realDt);
          donor.mass = Math.max(0.25 * M_SUN, donor.mass - massXfer);
          acc.mass += massXfer;
          acc.impactHeat = Math.min(1.0, Math.max(acc.impactHeat, 0.35 + intensity * 0.55));

          if (Math.random() < 0.35 + intensity * 0.35) {
            this.debris.spawnRocheStream(donor, acc, Math.round(3 + intensity * 5), false);
          }

          // Chandrasekhar Limit (1.44 M_sun) -> Type Ia Thermonuclear Supernova!
          if (isWD && acc.mass >= 1.44 * M_SUN) {
            const blastPos = cloneVec3(acc.position);
            const blastVel = cloneVec3(acc.velocity);
            const wdName = acc.name;
            acc.alive = false;
            this.debris.spawnSupernovaShell(blastPos, blastVel, acc.radius, '#b8ecff');

            // Realistic slight shock kick to the surviving donor star
            const dx = donor.position.x - blastPos.x;
            const dy = donor.position.y - blastPos.y;
            const dz = donor.position.z - blastPos.z;
            const distKick = Math.max(Math.hypot(dx, dy, dz), 1);
            donor.velocity.x += (dx / distKick) * 9500;
            donor.velocity.y += (dy / distKick) * 9500;
            donor.velocity.z += (dz / distKick) * 9500;
            donor.impactHeat = 1.0;

            events.supernovas.push({
              position: blastPos,
              starName: wdName,
              remnantCategory: 'none',
              remnantId: '',
              color: '#c4f0ff',
              timestamp: this.simTime,
              isTypeIa: true,
            });
            break;
          }
        }
      }
    }
    this.tidalStreams = activeLinks;
  }

  public getBodySnapshots(): BodySnapshot[] {
    return this.bodies
      .filter((b) => b.alive)
      .map((b) => {
        const dominant = findDominantBody(this.bodies, b.position, b.id);
        const speed = lenVec3(b.velocity);
        const distAU = dominant ? distVec3(b.position, dominant.position) / AU : null;
        return {
          id: b.id,
          name: b.name,
          category: b.category,
          mass: b.mass,
          radius: b.radius,
          densityKgM3: computeDensity(b.mass, b.radius),
          speed,
          temperature: b.temperature,
          equilibriumTemp: b.equilibriumTemp ?? b.temperature,
          luminosity: b.luminosity,
          albedo: b.albedo,
          greenhouse: b.greenhouse,
          waterFraction: b.waterFraction,
          atmosphereDensity: b.atmosphereDensity,
          impactHeat: b.impactHeat,
          rocheStress: b.rocheStress ?? 0,
          accretionFlare: b.accretionFlare ?? 0,
          habitability: b.habitability ?? 0,
          auroraIntensity: b.auroraIntensity,
          magnetosphereFlash: b.magnetosphereFlash ?? 0,
          blazarJetPower: b.blazarJetPower ?? 0,
          isWhiteDwarf: b.isWhiteDwarf,
          isGravitationalLens: b.isGravitationalLens,
          lensShear: b.lensShear,
          galaxyType: b.galaxyType,
          galaxyDustOpacity: b.galaxyDustOpacity,
          galaxySpectrumMode: b.galaxySpectrumMode,
          nebulaType: b.nebulaType,
          nebulaSpectrumMode: b.nebulaSpectrumMode,
          nebulaIrPenetration: b.nebulaIrPenetration,
          nebulaDensity: b.nebulaDensity,
          isWormhole: b.isWormhole,
          wormholeThroatScale: b.wormholeThroatScale,
          wormholeLength: b.wormholeLength,
          wormholeDestination: b.wormholeDestination,
          jupiterTorus: b.jupiterTorus,
          volcanicIo: b.volcanicIo,
          rotationPeriod: b.rotationPeriod,
          axialTiltDeg: (b.axialTilt * 180) / Math.PI,
          spectralClass: b.category === 'star' ? getSpectralClass(b.temperature) : null,
          distanceToPrimaryAU: distAU,
          primaryName: dominant ? dominant.name : null,
          color: b.color,
          propulsion: b.propulsion
            ? {
                ...b.propulsion,
                thrustDirWorld: cloneVec3(b.propulsion.thrustDirWorld),
              }
            : undefined,
        };
      });
  }
}
