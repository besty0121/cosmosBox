import * as THREE from 'three';
import {
  latLonToLocalUnit,
  orbitalAltitudeToSceneRadius,
  propagateOmmToGeodetic,
  sampleSatelliteOrbitTrack,
} from '../services/liveEarthService';
import { LiveEarthQuake, LiveEarthSatelliteOmm } from '../types/cosmos';

const WIND_PARTICLE_COUNT = 1600;
const WIND_TRAIL_POINTS = 8; // 7 segments per ribbon
const WIND_SEGS_PER_PARTICLE = WIND_TRAIL_POINTS - 1;
const WIND_RADIUS = 1.0155;
const QUAKE_RADIUS = 1.0145;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const TRACK_STEPS = 96;

const SHARED_QUAKE_GEO = new THREE.PlaneGeometry(1, 1);

function createWindStreamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        gl_FragColor = vec4(vColor, clamp(vAlpha, 0.0, 0.56));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

function createEarthQuakeRippleMaterial(mag: number, phaseOffset: number): THREE.ShaderMaterial {
  const color =
    mag >= 5.5
      ? new THREE.Color('#ff3b63')
      : mag >= 4.2
        ? new THREE.Color('#ff7a36')
        : new THREE.Color('#ffb84d');

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: color },
      uPhase: { value: phaseOffset },
      uMagBoost: { value: THREE.MathUtils.clamp((mag - 2.2) / 4.2, 0.35, 1.35) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uPhase;
      uniform float uMagBoost;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        if (d > 1.0) discard;

        float core = exp(-d * d * 42.0) * 0.95;

        // Primary S-wave expanding ring
        float cyc1 = fract(uTime * 0.42 + uPhase);
        float r1 = mix(0.08, 0.92, cyc1);
        float ring1 = exp(-pow(max(0.0, abs(d - r1)) / 0.055, 2.0)) * (1.0 - cyc1);

        // Secondary P-wave outer ring offset by half period
        float cyc2 = fract(uTime * 0.42 + uPhase + 0.5);
        float r2 = mix(0.08, 0.92, cyc2);
        float ring2 = exp(-pow(max(0.0, abs(d - r2)) / 0.045, 2.0)) * (1.0 - cyc2) * 0.72;

        float edgeFade = 1.0 - smoothstep(0.75, 0.99, d);
        float intensity = (core + (ring1 + ring2) * 0.85) * edgeFade * uMagBoost;
        float alpha = clamp(intensity * 0.92, 0.0, 0.94);
        if (alpha < 0.01) discard;

        vec3 col = mix(uColor, vec3(1.0, 0.96, 0.88), clamp(core * 0.75, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createOrbitLineMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      attribute float aTrackAlpha;
      varying float vTrackAlpha;
      void main() {
        vTrackAlpha = aTrackAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vTrackAlpha;
      void main() {
        if (vTrackAlpha < 0.01) discard;
        gl_FragColor = vec4(uColor, clamp(vTrackAlpha * 0.78, 0.0, 0.82));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

function buildStationMiniature(noradId: number, accentHex: string): {
  root: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const hullMat = new THREE.MeshBasicMaterial({ color: '#e6effa' });
  const goldMat = new THREE.MeshBasicMaterial({ color: '#f3be5a' });
  const solarBlueMat = new THREE.MeshBasicMaterial({ color: '#5c9dff' });
  const beaconMat = new THREE.MeshBasicMaterial({ color: accentHex });
  disposables.push(hullMat, goldMat, solarBlueMat, beaconMat);

  if (noradId === 20580) {
    // Hubble Space Telescope miniature
    const barrelGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.015, 10);
    barrelGeo.rotateX(Math.PI * 0.5);
    const panelGeo = new THREE.BoxGeometry(0.017, 0.0006, 0.005);
    disposables.push(barrelGeo, panelGeo);

    root.add(new THREE.Mesh(barrelGeo, hullMat));
    root.add(new THREE.Mesh(panelGeo, solarBlueMat));
  } else if (noradId === 48274) {
    // Tiangong (CSS) T-shape modules + twin solar arrays
    const coreGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 0.018, 10);
    coreGeo.rotateX(Math.PI * 0.5);
    const crossGeo = new THREE.BoxGeometry(0.016, 0.0024, 0.0028);
    const wingGeo = new THREE.BoxGeometry(0.024, 0.0006, 0.0055);
    disposables.push(coreGeo, crossGeo, wingGeo);

    root.add(new THREE.Mesh(coreGeo, hullMat));
    const lab = new THREE.Mesh(crossGeo, hullMat);
    lab.position.set(0, 0, 0.004);
    root.add(lab);

    const w1 = new THREE.Mesh(wingGeo, goldMat);
    w1.position.set(0, 0, -0.004);
    const w2 = new THREE.Mesh(wingGeo, goldMat);
    w2.position.set(0, 0, 0.005);
    root.add(w1, w2);
  } else {
    // ISS integrated truss + habitation modules + 4 twin solar wings
    const trussGeo = new THREE.BoxGeometry(0.028, 0.0022, 0.0022);
    const bodyGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.016, 10);
    bodyGeo.rotateX(Math.PI * 0.5);
    const arrayGeo = new THREE.BoxGeometry(0.0045, 0.0006, 0.022);
    disposables.push(trussGeo, bodyGeo, arrayGeo);

    root.add(new THREE.Mesh(trussGeo, hullMat));
    root.add(new THREE.Mesh(bodyGeo, hullMat));
    for (const xPos of [-0.012, -0.007, 0.007, 0.012]) {
      const wing = new THREE.Mesh(arrayGeo, goldMat);
      wing.position.set(xPos, 0, 0);
      root.add(wing);
    }
  }

  const beaconGeo = new THREE.SphereGeometry(0.0042, 8, 8);
  disposables.push(beaconGeo);
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.set(0, 0.0045, 0);
  root.add(beacon);

  return { root, disposables };
}

interface SatelliteVisualEntry {
  omm: LiveEarthSatelliteOmm;
  holder: THREE.Group;
  modelRoot: THREE.Group;
  trackLine: THREE.Line;
  trackGeo: THREE.BufferGeometry;
  trackMat: THREE.ShaderMaterial;
  nadirLine: THREE.Line;
  nadirGeo: THREE.BufferGeometry;
  nadirMat: THREE.LineBasicMaterial;
  disposables: Array<{ dispose: () => void }>;
  lastTrackBuiltMs: number;
  lat: number;
  lon: number;
  altKm: number;
  speedKms: number;
  localPos: THREE.Vector3;
  localForward: THREE.Vector3;
  localUp: THREE.Vector3;
}

export interface LiveEarthStationProjection {
  noradId: number;
  name: string;
  lat: number;
  lon: number;
  altKm: number;
  speedKms: number;
  localPos: THREE.Vector3;
}

export class LiveEarthLayers {
  public readonly group = new THREE.Group();

  // Wind streamlines state
  private windGroup = new THREE.Group();
  private windGrid128x64: Float32Array | null = null;
  private windLineSegments: THREE.LineSegments;
  private windGeo: THREE.BufferGeometry;
  private windMat: THREE.ShaderMaterial;
  private windPositions: Float32Array;
  private windColors: Float32Array;
  private windAlphas: Float32Array;
  private pLat = new Float32Array(WIND_PARTICLE_COUNT);
  private pLon = new Float32Array(WIND_PARTICLE_COUNT);
  private pAge = new Float32Array(WIND_PARTICLE_COUNT);
  private pMaxAge = new Float32Array(WIND_PARTICLE_COUNT);
  private pHead = new Uint8Array(WIND_PARTICLE_COUNT);
  private histXYZ = new Float32Array(WIND_PARTICLE_COUNT * WIND_TRAIL_POINTS * 3);

  // LEO satellites state
  private satellitesGroup = new THREE.Group();
  private stationEntries: SatelliteVisualEntry[] = [];

  // USGS seismic ripples state
  private quakesGroup = new THREE.Group();
  private quakeMeshes: THREE.Mesh[] = [];

  private tempPos = new THREE.Vector3();
  private tempNextPos = new THREE.Vector3();
  private tempPrevPos = new THREE.Vector3();
  private tempRight = new THREE.Vector3();
  private tempUp = new THREE.Vector3();
  private tempFwd = new THREE.Vector3();
  private tempMat4 = new THREE.Matrix4();

  constructor() {
    this.group.add(this.quakesGroup);
    this.group.add(this.windGroup);
    this.group.add(this.satellitesGroup);

    // Initialize wind ribbon buffers
    const totalVerts = WIND_PARTICLE_COUNT * WIND_SEGS_PER_PARTICLE * 2;
    this.windPositions = new Float32Array(totalVerts * 3);
    this.windColors = new Float32Array(totalVerts * 3);
    this.windAlphas = new Float32Array(totalVerts);

    this.windGeo = new THREE.BufferGeometry();
    this.windGeo.setAttribute('position', new THREE.BufferAttribute(this.windPositions, 3));
    this.windGeo.setAttribute('aColor', new THREE.BufferAttribute(this.windColors, 3));
    this.windGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.windAlphas, 1));
    this.windMat = createWindStreamMaterial();
    this.windLineSegments = new THREE.LineSegments(this.windGeo, this.windMat);
    this.windLineSegments.frustumCulled = false;
    this.windLineSegments.renderOrder = 5;
    this.windGroup.add(this.windLineSegments);

    for (let i = 0; i < WIND_PARTICLE_COUNT; i++) {
      this.respawnWindParticle(i, true);
    }
  }

  private respawnWindParticle(idx: number, randomizeAge = false): void {
    // Equal-area spherical distribution avoiding polar singularity
    const uLat = Math.random() * 1.92 - 0.96;
    const lat = Math.asin(uLat) * RAD2DEG;
    const lon = Math.random() * 360 - 180;
    this.pLat[idx] = lat;
    this.pLon[idx] = lon;
    const maxAge = 2.6 + Math.random() * 2.8;
    this.pMaxAge[idx] = maxAge;
    this.pAge[idx] = randomizeAge ? Math.random() * maxAge : 0;
    this.pHead[idx] = 0;

    latLonToLocalUnit(lat, lon, this.tempPos).multiplyScalar(WIND_RADIUS);
    const pBase = idx * WIND_TRAIL_POINTS * 3;
    for (let h = 0; h < WIND_TRAIL_POINTS; h++) {
      const off = pBase + h * 3;
      this.histXYZ[off] = this.tempPos.x;
      this.histXYZ[off + 1] = this.tempPos.y;
      this.histXYZ[off + 2] = this.tempPos.z;
    }
  }

  private sampleWindVector(latDeg: number, lonDeg: number): [number, number] {
    const grid = this.windGrid128x64;
    if (!grid) return [0, 0];
    const uNorm = ((((lonDeg + 180) % 360) + 360) % 360) / 360;
    const vNorm = THREE.MathUtils.clamp((latDeg + 90) / 180, 0.005, 0.995);
    const fx = uNorm * 128 - 0.5;
    const fy = vNorm * 64 - 0.5;
    const x0 = ((Math.floor(fx) % 128) + 128) % 128;
    const x1 = (x0 + 1) % 128;
    const y0 = Math.max(0, Math.min(63, Math.floor(fy)));
    const y1 = Math.max(0, Math.min(63, y0 + 1));
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);

    const i00 = (y0 * 128 + x0) * 2;
    const i10 = (y0 * 128 + x1) * 2;
    const i01 = (y1 * 128 + x0) * 2;
    const i11 = (y1 * 128 + x1) * 2;

    const uE =
      (grid[i00] * (1 - tx) + grid[i10] * tx) * (1 - ty) +
      (grid[i01] * (1 - tx) + grid[i11] * tx) * ty;
    const vN =
      (grid[i00 + 1] * (1 - tx) + grid[i10 + 1] * tx) * (1 - ty) +
      (grid[i01 + 1] * (1 - tx) + grid[i11 + 1] * tx) * ty;
    return [uE, vN];
  }

  private updateWindStreamlines(dt: number): void {
    if (!this.windGrid128x64) return;
    const stepDt = Math.min(dt, 0.05);
    if (stepDt <= 0) return;

    const degPerKmhSec = 0.075;
    for (let i = 0; i < WIND_PARTICLE_COUNT; i++) {
      let age = this.pAge[i] + stepDt;
      const maxAge = this.pMaxAge[i];
      if (age >= maxAge || Math.abs(this.pLat[i]) > 84) {
        this.respawnWindParticle(i, false);
        age = this.pAge[i];
      } else {
        this.pAge[i] = age;
      }

      const [uE, vN] = this.sampleWindVector(this.pLat[i], this.pLon[i]);
      const spd = Math.hypot(uE, vN);
      const cosLat = Math.max(0.24, Math.cos(this.pLat[i] * DEG2RAD));
      let nextLon = this.pLon[i] + (uE / cosLat) * degPerKmhSec * stepDt;
      if (nextLon > 180) nextLon -= 360;
      if (nextLon < -180) nextLon += 360;
      const nextLat = THREE.MathUtils.clamp(this.pLat[i] + vN * degPerKmhSec * stepDt, -84, 84);
      this.pLon[i] = nextLon;
      this.pLat[i] = nextLat;

      const nextHead = (this.pHead[i] + 1) % WIND_TRAIL_POINTS;
      this.pHead[i] = nextHead;
      latLonToLocalUnit(nextLat, nextLon, this.tempPos).multiplyScalar(WIND_RADIUS);
      const headOff = (i * WIND_TRAIL_POINTS + nextHead) * 3;
      this.histXYZ[headOff] = this.tempPos.x;
      this.histXYZ[headOff + 1] = this.tempPos.y;
      this.histXYZ[headOff + 2] = this.tempPos.z;

      // Color ramp: calm cyan -> trade-wind teal -> jet-stream amber
      const spdT = THREE.MathUtils.clamp(spd / 52, 0, 1);
      const rCol = spdT < 0.5 ? THREE.MathUtils.lerp(0.32, 0.30, spdT * 2) : THREE.MathUtils.lerp(0.30, 1.0, (spdT - 0.5) * 2);
      const gCol = spdT < 0.5 ? THREE.MathUtils.lerp(0.84, 0.96, spdT * 2) : THREE.MathUtils.lerp(0.96, 0.72, (spdT - 0.5) * 2);
      const bCol = spdT < 0.5 ? THREE.MathUtils.lerp(1.0, 0.72, spdT * 2) : THREE.MathUtils.lerp(0.72, 0.28, (spdT - 0.5) * 2);

      const lifeEnv = Math.sin(Math.PI * THREE.MathUtils.clamp(age / maxAge, 0, 1));
      const baseAlpha = lifeEnv * (0.24 + 0.34 * spdT);

      const segBaseVert = i * WIND_SEGS_PER_PARTICLE * 2;
      for (let s = 0; s < WIND_SEGS_PER_PARTICLE; s++) {
        // Walk from oldest tail toward head so s=0 is tail, s=WIND_SEGS_PER_PARTICLE-1 ends at head
        const idx0 = (nextHead + 1 + s) % WIND_TRAIL_POINTS;
        const idx1 = (nextHead + 2 + s) % WIND_TRAIL_POINTS;
        const hOff0 = (i * WIND_TRAIL_POINTS + idx0) * 3;
        const hOff1 = (i * WIND_TRAIL_POINTS + idx1) * 3;

        const v0 = segBaseVert + s * 2;
        const v1 = v0 + 1;
        this.windPositions[v0 * 3] = this.histXYZ[hOff0];
        this.windPositions[v0 * 3 + 1] = this.histXYZ[hOff0 + 1];
        this.windPositions[v0 * 3 + 2] = this.histXYZ[hOff0 + 2];

        this.windPositions[v1 * 3] = this.histXYZ[hOff1];
        this.windPositions[v1 * 3 + 1] = this.histXYZ[hOff1 + 1];
        this.windPositions[v1 * 3 + 2] = this.histXYZ[hOff1 + 2];

        this.windColors[v0 * 3] = rCol;
        this.windColors[v0 * 3 + 1] = gCol;
        this.windColors[v0 * 3 + 2] = bCol;
        this.windColors[v1 * 3] = rCol;
        this.windColors[v1 * 3 + 1] = gCol;
        this.windColors[v1 * 3 + 2] = bCol;

        const w0 = s / WIND_SEGS_PER_PARTICLE;
        const w1 = (s + 1) / WIND_SEGS_PER_PARTICLE;
        this.windAlphas[v0] = baseAlpha * w0;
        this.windAlphas[v1] = baseAlpha * w1;
      }
    }

    (this.windGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.windGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.windGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  public setWindGrid(grid: Float32Array | null): void {
    this.windGrid128x64 = grid;
    if (grid) {
      for (let i = 0; i < WIND_PARTICLE_COUNT; i++) {
        this.respawnWindParticle(i, true);
      }
      // Pre-warm 25 tiny steps so ribbons immediately have clean lengths on load
      for (let k = 0; k < 25; k++) {
        this.updateWindStreamlines(0.04);
      }
    }
  }

  public setSatellites(omms: LiveEarthSatelliteOmm[]): void {
    this.clearSatellites();
    const nowMs = Date.now();

    for (const omm of omms) {
      const holder = new THREE.Group();
      const { root: modelRoot, disposables } = buildStationMiniature(omm.noradId, omm.color);
      holder.add(modelRoot);
      this.satellitesGroup.add(holder);

      const vertCount = TRACK_STEPS + 1;
      const trackPositions = new Float32Array(vertCount * 3);
      const trackAlphas = new Float32Array(vertCount);
      const trackGeo = new THREE.BufferGeometry();
      trackGeo.setAttribute('position', new THREE.BufferAttribute(trackPositions, 3));
      trackGeo.setAttribute('aTrackAlpha', new THREE.BufferAttribute(trackAlphas, 1));
      const trackMat = createOrbitLineMaterial(omm.color);
      const trackLine = new THREE.Line(trackGeo, trackMat);
      trackLine.frustumCulled = false;
      trackLine.renderOrder = 4;
      this.satellitesGroup.add(trackLine);

      const nadirGeo = new THREE.BufferGeometry();
      nadirGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const nadirMat = new THREE.LineBasicMaterial({
        color: omm.color,
        transparent: true,
        opacity: 0.48,
      });
      const nadirLine = new THREE.Line(nadirGeo, nadirMat);
      nadirLine.frustumCulled = false;
      this.satellitesGroup.add(nadirLine);

      const entry: SatelliteVisualEntry = {
        omm,
        holder,
        modelRoot,
        trackLine,
        trackGeo,
        trackMat,
        nadirLine,
        nadirGeo,
        nadirMat,
        disposables,
        lastTrackBuiltMs: 0,
        lat: 0,
        lon: 0,
        altKm: 410,
        speedKms: 7.66,
        localPos: new THREE.Vector3(),
        localForward: new THREE.Vector3(1, 0, 0),
        localUp: new THREE.Vector3(0, 1, 0),
      };
      this.rebuildStationTrack(entry, nowMs);
      this.updateSingleStation(entry, nowMs, null);
      this.stationEntries.push(entry);
    }
  }

  private rebuildStationTrack(entry: SatelliteVisualEntry, nowMs: number): void {
    const pts = sampleSatelliteOrbitTrack(entry.omm, nowMs, TRACK_STEPS);
    const posAttr = entry.trackGeo.attributes.position as THREE.BufferAttribute;
    const alphaAttr = entry.trackGeo.attributes.aTrackAlpha as THREE.BufferAttribute;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
      // Bright near current satellite position (tNorm ≈ 0.158), tapering along tail and future arc
      const pastFade = p.tNorm < 0.16 ? p.tNorm / 0.16 : 1.0 - (p.tNorm - 0.16) / 0.84;
      alphaAttr.setX(i, 0.16 + 0.84 * THREE.MathUtils.clamp(pastFade, 0, 1));
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    entry.lastTrackBuiltMs = nowMs;
  }

  private updateSingleStation(
    entry: SatelliteVisualEntry,
    nowMs: number,
    hiddenCupolaNoradId: number | null
  ): void {
    if (nowMs - entry.lastTrackBuiltMs > 90_000) {
      this.rebuildStationTrack(entry, nowMs);
    }

    const cur = propagateOmmToGeodetic(entry.omm, nowMs);
    const prev = propagateOmmToGeodetic(entry.omm, nowMs - 1000);
    const next = propagateOmmToGeodetic(entry.omm, nowMs + 1000);

    const curR = orbitalAltitudeToSceneRadius(cur.altKm);
    const prevR = orbitalAltitudeToSceneRadius(prev.altKm);
    const nextR = orbitalAltitudeToSceneRadius(next.altKm);

    latLonToLocalUnit(cur.lat, cur.lon, entry.localPos).multiplyScalar(curR);
    latLonToLocalUnit(prev.lat, prev.lon, this.tempPrevPos).multiplyScalar(prevR);
    latLonToLocalUnit(next.lat, next.lon, this.tempNextPos).multiplyScalar(nextR);

    entry.localUp.copy(entry.localPos).normalize();
    this.tempFwd.subVectors(this.tempNextPos, this.tempPrevPos);
    if (this.tempFwd.lengthSq() < 1e-10) {
      this.tempFwd.set(0, 0, 1);
    } else {
      this.tempFwd.normalize();
    }
    entry.localForward.copy(this.tempFwd);

    this.tempRight.crossVectors(entry.localUp, this.tempFwd).normalize();
    this.tempUp.crossVectors(this.tempRight, this.tempFwd).normalize();
    this.tempMat4.makeBasis(this.tempRight, this.tempUp, this.tempFwd);
    entry.holder.position.copy(entry.localPos);
    entry.holder.quaternion.setFromRotationMatrix(this.tempMat4);
    entry.holder.visible = entry.omm.noradId !== hiddenCupolaNoradId;

    const nadirAttr = entry.nadirGeo.attributes.position as THREE.BufferAttribute;
    nadirAttr.setXYZ(0, entry.localPos.x, entry.localPos.y, entry.localPos.z);
    nadirAttr.setXYZ(
      1,
      entry.localUp.x * 1.004,
      entry.localUp.y * 1.004,
      entry.localUp.z * 1.004
    );
    nadirAttr.needsUpdate = true;

    entry.lat = cur.lat;
    entry.lon = cur.lon;
    entry.altKm = cur.altKm;
    entry.speedKms = cur.speedKms;
  }

  public setQuakes(quakes: LiveEarthQuake[]): void {
    this.clearQuakes();
    for (let i = 0; i < quakes.length; i++) {
      const q = quakes[i];
      const mat = createEarthQuakeRippleMaterial(q.mag, (i * 0.27) % 1.0);
      const mesh = new THREE.Mesh(SHARED_QUAKE_GEO, mat);
      mesh.renderOrder = 5;
      const unit = latLonToLocalUnit(q.lat, q.lon, new THREE.Vector3());
      mesh.position.copy(unit).multiplyScalar(QUAKE_RADIUS);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), unit);
      const size = 0.068 + Math.min(0.145, Math.max(0, q.mag - 2.5) * 0.026);
      mesh.scale.setScalar(size);
      this.quakesGroup.add(mesh);
      this.quakeMeshes.push(mesh);
    }
  }

  public update(
    dt: number,
    elapsedTime: number,
    showWindStreams: boolean,
    showSatellites: boolean,
    showQuakes: boolean,
    hiddenCupolaNoradId: number | null
  ): void {
    this.windGroup.visible = showWindStreams && this.windGrid128x64 !== null;
    if (this.windGroup.visible) {
      this.updateWindStreamlines(dt);
    }

    this.satellitesGroup.visible = showSatellites && this.stationEntries.length > 0;
    if (this.stationEntries.length > 0) {
      const nowMs = Date.now();
      for (const entry of this.stationEntries) {
        this.updateSingleStation(entry, nowMs, hiddenCupolaNoradId);
      }
    }

    this.quakesGroup.visible = showQuakes && this.quakeMeshes.length > 0;
    if (this.quakesGroup.visible) {
      for (const m of this.quakeMeshes) {
        (m.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsedTime;
      }
    }
  }

  public getStationProjections(): LiveEarthStationProjection[] {
    return this.stationEntries.map((e) => ({
      noradId: e.omm.noradId,
      name: e.omm.displayName,
      lat: e.lat,
      lon: e.lon,
      altKm: e.altKm,
      speedKms: e.speedKms,
      localPos: e.localPos,
    }));
  }

  public getStationWorldPose(
    noradId: number,
    earthSurfaceMatrixWorld: THREE.Matrix4,
    earthCenterWorld: THREE.Vector3
  ): {
    name: string;
    position: THREE.Vector3;
    forward: THREE.Vector3;
    nadir: THREE.Vector3;
    right: THREE.Vector3;
    lat: number;
    lon: number;
    altKm: number;
    speedKms: number;
  } | null {
    const entry = this.stationEntries.find((e) => e.omm.noradId === noradId);
    if (!entry) return null;

    // Ensure up-to-the-frame propagation for Cupola smoothness
    const nowMs = Date.now();
    this.updateSingleStation(entry, nowMs, noradId);

    const worldPos = entry.localPos.clone().applyMatrix4(earthSurfaceMatrixWorld);
    const nadir = earthCenterWorld.clone().sub(worldPos).normalize();
    const worldNext = entry.localPos
      .clone()
      .addScaledVector(entry.localForward, 0.05)
      .applyMatrix4(earthSurfaceMatrixWorld);
    const forward = worldNext.sub(worldPos);
    if (forward.lengthSq() < 1e-10) {
      forward.copy(entry.localForward).transformDirection(earthSurfaceMatrixWorld);
    }
    // Project onto local orbital horizon perpendicular to nadir
    forward.addScaledVector(nadir, -forward.dot(nadir)).normalize();
    const right = new THREE.Vector3().crossVectors(forward, nadir).normalize();

    return {
      name: entry.omm.displayName,
      position: worldPos,
      forward,
      nadir,
      right,
      lat: entry.lat,
      lon: entry.lon,
      altKm: entry.altKm,
      speedKms: entry.speedKms,
    };
  }

  private clearSatellites(): void {
    for (const entry of this.stationEntries) {
      this.satellitesGroup.remove(entry.holder);
      this.satellitesGroup.remove(entry.trackLine);
      this.satellitesGroup.remove(entry.nadirLine);
      entry.trackGeo.dispose();
      entry.trackMat.dispose();
      entry.nadirGeo.dispose();
      entry.nadirMat.dispose();
      for (const d of entry.disposables) {
        d.dispose();
      }
    }
    this.stationEntries = [];
  }

  private clearQuakes(): void {
    for (const m of this.quakeMeshes) {
      this.quakesGroup.remove(m);
      (m.material as THREE.Material).dispose();
    }
    this.quakeMeshes = [];
  }

  public dispose(): void {
    this.clearSatellites();
    this.clearQuakes();
    this.windGeo.dispose();
    this.windMat.dispose();
  }
}
