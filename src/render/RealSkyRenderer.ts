import * as THREE from 'three';
import {
  bvToRgb,
  CONSTELLATIONS_88,
  HIP_STARS,
  MESSIER_110,
  NAMED_BRIGHT_STARS,
} from '../data/skyCatalog';
import {
  DEG2RAD,
  equatorialToWorldUnit,
  ObserverBasis,
} from '../physics/ephemeris';
import { ObservatorySkySettings, SkyScreenLabel } from '../types/cosmos';

const SKY_RADIUS = 22000;
const DOME_RADIUS = 21650;
const GROUND_RADIUS = 21200;

export interface SkySyncParams {
  observatoryActive: boolean;
  stargazeMode: boolean;
  astroPhotoActive: boolean;
  camera: THREE.PerspectiveCamera;
  settings: ObservatorySkySettings;
  basis: ObserverBasis | null;
  sunDirWorld: THREE.Vector3 | null;
  sunAltDeg: number;
  eclipseFactor: number; // 0 = no eclipse, 1 = totality
  elapsedTime: number;
}

export class RealSkyRenderer {
  private group = new THREE.Group();
  private horizonGroup = new THREE.Group();

  private starMat: THREE.ShaderMaterial;
  private starPoints: THREE.Points;

  private constMat: THREE.LineBasicMaterial;
  private constLines: THREE.LineSegments;

  private messierMat: THREE.ShaderMaterial;
  private messierPoints: THREE.Points;

  private eqGridMat: THREE.LineBasicMaterial;
  private eqGridLines: THREE.LineSegments;

  private eclipticMat: THREE.LineBasicMaterial;
  private eclipticLine: THREE.LineLoop;

  private horizonGridMat: THREE.LineBasicMaterial;
  private horizonGridLines: THREE.LineSegments;

  private skyDomeMat: THREE.ShaderMaterial;
  private skyDomeMesh: THREE.Mesh;

  private groundMat: THREE.ShaderMaterial;
  private groundMesh: THREE.Mesh;

  private tmpBasisMat = new THREE.Matrix4();
  private tmpEast = new THREE.Vector3();
  private tmpUp = new THREE.Vector3();
  private tmpSouth = new THREE.Vector3();
  private tmpVec = new THREE.Vector3();
  private tmpCamForward = new THREE.Vector3();
  private tmpSunLocal = new THREE.Vector3();

  private readonly constellationCenters: {
    id: string;
    zh: string;
    en: string;
    rank: number;
    unitWorld: THREE.Vector3;
  }[] = [];

  private readonly namedStarsWorld: {
    id: string;
    zh: string;
    mag: number;
    unitWorld: THREE.Vector3;
  }[] = [];

  private readonly messierWorld: {
    id: string;
    zh: string;
    mag: number;
    type: string;
    unitWorld: THREE.Vector3;
  }[] = [];

  constructor(scene: THREE.Scene) {
    this.group.frustumCulled = false;
    this.group.visible = false;
    scene.add(this.group);

    this.horizonGroup.frustumCulled = false;
    this.group.add(this.horizonGroup);

    // 1. 4,259 Hipparcos Stars (real RA/Dec/Mag/B-V)
    const starCount = HIP_STARS.length;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const starMag = new Float32Array(starCount);
    const starPhase = new Float32Array(starCount);

    for (let i = 0; i < starCount; i++) {
      const [ra, dec, mag, bv] = HIP_STARS[i];
      const u = equatorialToWorldUnit(ra, dec);
      starPos[i * 3] = u.x * SKY_RADIUS;
      starPos[i * 3 + 1] = u.y * SKY_RADIUS;
      starPos[i * 3 + 2] = u.z * SKY_RADIUS;
      const [r, g, b] = bvToRgb(bv);
      starCol[i * 3] = r;
      starCol[i * 3 + 1] = g;
      starCol[i * 3 + 2] = b;
      starMag[i] = mag;
      starPhase[i] = (ra * 0.137 + dec * 0.293) % (Math.PI * 2);
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    starGeo.setAttribute('aMag', new THREE.BufferAttribute(starMag, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));

    this.starMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: 1.0 },
        uBortle: { value: 3.0 },
        uSkySuppression: { value: 0.0 },
        uFovScale: { value: 1.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aMag;
        attribute float aPhase;
        attribute vec3 color;
        uniform float uPixelRatio;
        uniform float uBortle;
        uniform float uSkySuppression;
        uniform float uFovScale;
        uniform float uTime;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = color;
          float limitingMag = mix(6.1, 3.0, clamp((uBortle - 1.0) / 8.0, 0.0, 1.0));
          limitingMag -= uSkySuppression * 6.8;

          float vis = smoothstep(limitingMag + 0.55, limitingMag - 1.2, aMag);
          float brightBoost = pow(clamp((4.6 - aMag) / 6.0, 0.0, 1.0), 1.65);
          float scint = 1.0 + 0.08 * sin(uTime * 3.1 + aPhase);

          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;

          float basePx = (1.15 + brightBoost * 5.6) * uFovScale * uPixelRatio;
          gl_PointSize = clamp(basePx * mix(0.65, 1.05, vis), 0.0, 11.0) * step(0.015, vis);
          vAlpha = vis * mix(0.32, 1.0, brightBoost) * scint;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.01) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float core = exp(-r * r * 5.5);
          float halo = exp(-r * r * 1.9) * 0.42;
          float intensity = (core + halo) * vAlpha;
          vec3 col = mix(vColor, vec3(1.0), core * 0.48);
          gl_FragColor = vec4(col * intensity * 1.35, clamp(intensity, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.starPoints.renderOrder = -3;
    this.starPoints.frustumCulled = false;
    this.group.add(this.starPoints);

    // 2. 88 IAU Constellation Stick Figures
    const segVerts: number[] = [];
    for (const c of CONSTELLATIONS_88) {
      const cu = equatorialToWorldUnit(c.raDeg, c.decDeg);
      this.constellationCenters.push({
        id: c.id,
        zh: c.zh,
        en: c.en,
        rank: c.rank,
        unitWorld: new THREE.Vector3(cu.x, cu.y, cu.z),
      });
      for (const poly of c.lines) {
        for (let j = 0; j < poly.length - 1; j++) {
          const [ra1, dec1] = poly[j];
          const [ra2, dec2] = poly[j + 1];
          const u1 = equatorialToWorldUnit(ra1, dec1);
          const u2 = equatorialToWorldUnit(ra2, dec2);
          segVerts.push(
            u1.x * (SKY_RADIUS - 30),
            u1.y * (SKY_RADIUS - 30),
            u1.z * (SKY_RADIUS - 30),
            u2.x * (SKY_RADIUS - 30),
            u2.y * (SKY_RADIUS - 30),
            u2.z * (SKY_RADIUS - 30)
          );
        }
      }
    }
    const constGeo = new THREE.BufferGeometry();
    constGeo.setAttribute('position', new THREE.Float32BufferAttribute(segVerts, 3));
    this.constMat = new THREE.LineBasicMaterial({
      color: 0x5c8de8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      depthTest: true,
    });
    this.constLines = new THREE.LineSegments(constGeo, this.constMat);
    this.constLines.renderOrder = -3;
    this.constLines.frustumCulled = false;
    this.group.add(this.constLines);

    // 3. 110 Messier Deep-Sky Objects
    const mCount = MESSIER_110.length;
    const mPos = new Float32Array(mCount * 3);
    const mCol = new Float32Array(mCount * 3);
    const mKind = new Float32Array(mCount); // 0=galaxy, 1=nebula/snr, 2=cluster
    for (let i = 0; i < mCount; i++) {
      const m = MESSIER_110[i];
      const u = equatorialToWorldUnit(m.raDeg, m.decDeg);
      mPos[i * 3] = u.x * (SKY_RADIUS - 60);
      mPos[i * 3 + 1] = u.y * (SKY_RADIUS - 60);
      mPos[i * 3 + 2] = u.z * (SKY_RADIUS - 60);
      this.messierWorld.push({
        id: m.id,
        zh: m.zh,
        mag: m.mag,
        type: m.type,
        unitWorld: new THREE.Vector3(u.x, u.y, u.z),
      });

      const isGalaxy = m.type === 's' || m.type === 'e' || m.type === 'i';
      const isNebula = m.type === 'sfr' || m.type === 'pn' || m.type === 'snr';
      if (isGalaxy) {
        mCol[i * 3] = 1.0;
        mCol[i * 3 + 1] = 0.78;
        mCol[i * 3 + 2] = 0.45;
        mKind[i] = 0;
      } else if (isNebula) {
        mCol[i * 3] = 0.96;
        mCol[i * 3 + 1] = 0.44;
        mCol[i * 3 + 2] = 0.72;
        mKind[i] = 1;
      } else {
        mCol[i * 3] = 0.42;
        mCol[i * 3 + 1] = 0.88;
        mCol[i * 3 + 2] = 1.0;
        mKind[i] = 2;
      }
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    mGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
    mGeo.setAttribute('aKind', new THREE.BufferAttribute(mKind, 1));
    this.messierMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: 1.0 },
        uOpacity: { value: 0.85 },
        uFovScale: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aKind;
        attribute vec3 color;
        uniform float uPixelRatio;
        uniform float uFovScale;
        varying vec3 vColor;
        varying float vKind;
        void main() {
          vColor = color;
          vKind = aKind;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(12.0 * uFovScale * uPixelRatio, 8.0, 22.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vKind;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float r = length(p) * 2.0;
          if (r > 1.0) discard;
          // Subtle dashed/ring deep-sky marker + faint nebular core
          float ring = smoothstep(0.14, 0.0, abs(r - 0.68));
          float core = exp(-r * r * 6.5) * 0.65;
          float ang = atan(p.y, p.x);
          float dash = vKind > 1.5 ? smoothstep(0.0, 0.3, sin(ang * 4.0)) : 1.0;
          float alpha = (ring * dash * 0.85 + core) * uOpacity;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.messierPoints = new THREE.Points(mGeo, this.messierMat);
    this.messierPoints.renderOrder = -2;
    this.messierPoints.frustumCulled = false;
    this.group.add(this.messierPoints);

    // Precompute named bright star vectors
    for (const s of NAMED_BRIGHT_STARS) {
      const u = equatorialToWorldUnit(s.raDeg, s.decDeg);
      this.namedStarsWorld.push({
        id: s.id,
        zh: s.zh,
        mag: s.mag,
        unitWorld: new THREE.Vector3(u.x, u.y, u.z),
      });
    }

    // 4. Equatorial J2000 Grid (RA/Dec)
    this.eqGridMat = new THREE.LineBasicMaterial({
      color: 0x3b78c4,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.eqGridLines = new THREE.LineSegments(
      this.buildSphericalGridGeo((ra, dec) => {
        const u = equatorialToWorldUnit(ra, dec);
        return [u.x * (SKY_RADIUS - 80), u.y * (SKY_RADIUS - 80), u.z * (SKY_RADIUS - 80)];
      }),
      this.eqGridMat
    );
    this.eqGridLines.renderOrder = -2;
    this.eqGridLines.frustumCulled = false;
    this.group.add(this.eqGridLines);

    // 5. Ecliptic Plane Circle (y = 0 in World Ecliptic J2000 frame)
    const eclVerts: number[] = [];
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      eclVerts.push(Math.cos(a) * (SKY_RADIUS - 85), 0, -Math.sin(a) * (SKY_RADIUS - 85));
    }
    const eclGeo = new THREE.BufferGeometry();
    eclGeo.setAttribute('position', new THREE.Float32BufferAttribute(eclVerts, 3));
    this.eclipticMat = new THREE.LineBasicMaterial({
      color: 0xe6ad48,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.eclipticLine = new THREE.LineLoop(eclGeo, this.eclipticMat);
    this.eclipticLine.renderOrder = -2;
    this.eclipticLine.frustumCulled = false;
    this.group.add(this.eclipticLine);

    // 6. Local Horizon Alt-Az Grid (inside horizonGroup rotated into East-Up-South ENU)
    this.horizonGridMat = new THREE.LineBasicMaterial({
      color: 0x2ec4b6,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.horizonGridLines = new THREE.LineSegments(
      this.buildSphericalGridGeo((azDeg, altDeg) => {
        const az = azDeg * DEG2RAD;
        const alt = altDeg * DEG2RAD;
        const cosAlt = Math.cos(alt);
        const r = SKY_RADIUS - 90;
        // Local basis (X = East, Y = Up, Z = South = -North)
        return [
          r * cosAlt * Math.sin(az),
          r * Math.sin(alt),
          -r * cosAlt * Math.cos(az),
        ];
      }, true),
      this.horizonGridMat
    );
    this.horizonGridLines.renderOrder = -2;
    this.horizonGridLines.frustumCulled = false;
    this.horizonGroup.add(this.horizonGridLines);

    // 7. Upper Rayleigh + Mie Atmospheric Sky Dome (rendered BEHIND Sun/Moon/Stars)
    const skyGeo = new THREE.SphereGeometry(DOME_RADIUS, 64, 48);
    this.skyDomeMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirLocal: { value: new THREE.Vector3(0, 1, 0) },
        uSunAltDeg: { value: -25.0 },
        uBortle: { value: 3.0 },
        uEclipseFactor: { value: 0.0 },
        uShowAtmosphere: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDirLocal;
        uniform float uSunAltDeg;
        uniform float uBortle;
        uniform float uEclipseFactor;
        uniform float uShowAtmosphere;
        varying vec3 vLocalDir;

        void main() {
          if (uShowAtmosphere < 0.5) discard;
          vec3 d = normalize(vLocalDir);
          if (d.y < -0.02) discard;

          float alt = max(d.y, 0.0);
          float dayFactor = smoothstep(-5.5, 16.0, uSunAltDeg) * (1.0 - 0.94 * uEclipseFactor);
          float twilightFactor =
            smoothstep(-16.0, -3.0, uSunAltDeg) * (1.0 - smoothstep(2.5, 14.0, uSunAltDeg)) * (1.0 - 0.6 * uEclipseFactor);
          float eclipseTw = smoothstep(0.2, 1.0, uEclipseFactor) * smoothstep(-2.0, 18.0, uSunAltDeg);

          // Rayleigh vertical sky gradient
          vec3 zenithDay = vec3(0.08, 0.28, 0.68);
          vec3 horizDay = vec3(0.42, 0.65, 0.90);
          vec3 daySky = mix(horizDay, zenithDay, pow(alt, 0.48)) * dayFactor;

          // Twilight / Civil-Nautical band
          float sunDot = max(dot(d, normalize(uSunDirLocal)), 0.0);
          vec3 zenithTw = vec3(0.02, 0.045, 0.14);
          vec3 horizTw = mix(vec3(0.12, 0.20, 0.38), vec3(0.84, 0.38, 0.15), pow(sunDot, 2.2));
          vec3 twSky = mix(horizTw, zenithTw, pow(alt, 0.42)) * twilightFactor * 0.9;

          // Deep indigo totality umbra sky with warm 360° horizon sunset band hugging low altitude
          float eclipseBand = pow(1.0 - alt, 14.0);
          vec3 eclipseZenith = vec3(0.012, 0.028, 0.088);
          vec3 eclipseHoriz = vec3(0.28, 0.16, 0.10);
          vec3 eclipseSky = mix(eclipseZenith, eclipseHoriz, eclipseBand) * eclipseTw;

          // Forward Mie scattering halo around Sun (muted during totality so corona stands out)
          float mie = pow(sunDot, 10.0) * 0.36 * (dayFactor + twilightFactor * 0.65);
          vec3 mieCol = mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.96, 0.88), dayFactor) * mie;

          // Bortle light-pollution skyglow dome near horizon at night
          float bortle01 = clamp((uBortle - 1.0) / 8.0, 0.0, 1.0);
          float nightFrac = clamp(1.0 - dayFactor - twilightFactor * 0.45 - eclipseTw * 0.6, 0.0, 1.0);
          vec3 lpHorizon = mix(vec3(0.015, 0.028, 0.06), vec3(0.26, 0.22, 0.17), bortle01 * bortle01);
          vec3 lpZenith = mix(vec3(0.004, 0.008, 0.02), vec3(0.06, 0.075, 0.11), bortle01);
          vec3 nightSky = mix(lpHorizon, lpZenith, pow(alt, 0.45)) * nightFrac;

          vec3 color = daySky + twSky + eclipseSky + mieCol + nightSky;
          float alpha = clamp(
            dayFactor * 0.94 + twilightFactor * 0.78 + eclipseTw * 0.76 + bortle01 * 0.65 * (1.0 - 0.55 * alt) + mie * 0.5,
            0.0,
            0.96
          );
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(color, alpha * smoothstep(-0.02, 0.01, d.y));
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.skyDomeMesh = new THREE.Mesh(skyGeo, this.skyDomeMat);
    this.skyDomeMesh.renderOrder = -5;
    this.skyDomeMesh.frustumCulled = false;
    this.horizonGroup.add(this.skyDomeMesh);

    // 8. Lower Horizon Terrain Silhouette (cleanly occludes below-horizon objects with zero Z-fighting)
    const groundGeo = new THREE.SphereGeometry(GROUND_RADIUS, 72, 36);
    this.groundMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunAltDeg: { value: -25.0 },
        uShowHorizon: { value: 1.0 },
        uEclipseFactor: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uSunAltDeg;
        uniform float uShowHorizon;
        uniform float uEclipseFactor;
        varying vec3 vLocalDir;

        void main() {
          if (uShowHorizon < 0.5) discard;
          vec3 d = normalize(vLocalDir);
          float az = atan(d.x, -d.z);
          // Subtle distant observatory ridge contour (0.002 .. 0.016 rad)
          float ridge = 0.0055 + 0.0045 * sin(az * 3.0 + 0.7) + 0.0028 * cos(az * 7.0 - 1.1) + 0.0014 * sin(az * 13.0);
          float below = 1.0 - smoothstep(ridge - 0.003, ridge + 0.0025, d.y);
          if (below < 0.02) discard;

          float dayAmt = smoothstep(-6.0, 14.0, uSunAltDeg) * (1.0 - 0.85 * uEclipseFactor);
          vec3 hillTop = mix(vec3(0.018, 0.028, 0.052), vec3(0.075, 0.105, 0.14), dayAmt);
          vec3 groundDeep = mix(vec3(0.006, 0.010, 0.020), vec3(0.032, 0.045, 0.068), dayAmt);
          float depthFade = clamp(-d.y * 4.5, 0.0, 1.0);
          vec3 col = mix(hillTop, groundDeep, depthFade);

          // Crisp subtle horizon glow hairline right on the mountain ridge
          float edgeGlow = exp(-pow((d.y - ridge) / 0.0045, 2.0)) * 0.25;
          col += vec3(0.18, 0.42, 0.62) * edgeGlow;

          gl_FragColor = vec4(col, below * 0.98);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    this.groundMesh.renderOrder = 18;
    this.groundMesh.frustumCulled = false;
    this.horizonGroup.add(this.groundMesh);
  }

  private buildSphericalGridGeo(
    toXyz: (lonDeg: number, latDeg: number) => [number, number, number],
    aboveHorizonOnly = false
  ): THREE.BufferGeometry {
    const verts: number[] = [];
    const latLines = aboveHorizonOnly ? [0, 15, 30, 45, 60, 75] : [-60, -30, 0, 30, 60];
    for (const lat of latLines) {
      for (let lon = 0; lon < 360; lon += 4) {
        const p1 = toXyz(lon, lat);
        const p2 = toXyz(lon + 4, lat);
        verts.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
      }
    }
    const minLat = aboveHorizonOnly ? 0 : -80;
    const maxLat = 85;
    for (let lon = 0; lon < 360; lon += 30) {
      for (let lat = minLat; lat < maxLat; lat += 5) {
        const p1 = toXyz(lon, lat);
        const p2 = toXyz(lon, lat + 5);
        verts.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    return geo;
  }

  public sync(params: SkySyncParams): void {
    const {
      observatoryActive,
      stargazeMode,
      astroPhotoActive,
      camera,
      settings,
      basis,
      sunDirWorld,
      sunAltDeg,
      eclipseFactor,
      elapsedTime,
    } = params;

    this.group.visible = observatoryActive;
    if (!observatoryActive) return;

    this.group.position.copy(camera.position);

    const effectiveShowAtmo = stargazeMode && settings.showAtmosphere && !astroPhotoActive;
    const daySuppression = effectiveShowAtmo
      ? THREE.MathUtils.smoothstep(sunAltDeg, -10, 6) * (1.0 - 0.78 * eclipseFactor)
      : 0.0;
    const fovScale = THREE.MathUtils.clamp(60 / Math.max(camera.fov, 1.5), 0.75, 2.4);
    const pxRatio = Math.min(window.devicePixelRatio || 1, 1.5);

    this.starMat.uniforms.uPixelRatio.value = pxRatio;
    this.starMat.uniforms.uBortle.value = stargazeMode ? settings.bortleScale : 1.0;
    this.starMat.uniforms.uSkySuppression.value = daySuppression;
    this.starMat.uniforms.uFovScale.value = Math.sqrt(fovScale);
    this.starMat.uniforms.uTime.value = elapsedTime;

    const showLines = !astroPhotoActive && settings.showConstellations && daySuppression < 0.85;
    this.constLines.visible = showLines;
    if (showLines) {
      this.constMat.opacity = (1 - daySuppression * 0.92) * (stargazeMode ? 0.36 : 0.24);
    }

    const showMessier =
      !astroPhotoActive && stargazeMode && settings.showMessier && daySuppression < 0.7;
    this.messierPoints.visible = showMessier;
    if (showMessier) {
      this.messierMat.uniforms.uPixelRatio.value = pxRatio;
      this.messierMat.uniforms.uFovScale.value = Math.sqrt(fovScale);
      this.messierMat.uniforms.uOpacity.value = (1 - daySuppression) * 0.85;
    }

    this.eqGridLines.visible = !astroPhotoActive && settings.showEquatorialGrid;
    this.eclipticLine.visible = !astroPhotoActive && settings.showEcliptic;

    // Horizon grid, sky dome, and terrain silhouette are strictly for stargaze ground view
    const showGround = stargazeMode && basis !== null;
    this.horizonGroup.visible = showGround;
    if (showGround && basis) {
      this.tmpEast.set(basis.east.x, basis.east.y, basis.east.z);
      this.tmpUp.set(basis.up.x, basis.up.y, basis.up.z);
      this.tmpSouth.set(-basis.north.x, -basis.north.y, -basis.north.z);
      // Right-handed ENU basis (det = +1): X=East, Y=Up, Z=South
      this.tmpBasisMat.makeBasis(this.tmpEast, this.tmpUp, this.tmpSouth);
      this.horizonGroup.quaternion.setFromRotationMatrix(this.tmpBasisMat);

      this.horizonGridLines.visible = !astroPhotoActive && settings.showHorizonGrid;

      if (sunDirWorld) {
        this.tmpSunLocal.set(
          sunDirWorld.dot(this.tmpEast),
          sunDirWorld.dot(this.tmpUp),
          sunDirWorld.dot(this.tmpSouth)
        );
        this.skyDomeMat.uniforms.uSunDirLocal.value.copy(this.tmpSunLocal);
      }
      this.skyDomeMat.uniforms.uSunAltDeg.value = sunAltDeg;
      this.skyDomeMat.uniforms.uBortle.value = settings.bortleScale;
      this.skyDomeMat.uniforms.uEclipseFactor.value = eclipseFactor;
      this.skyDomeMat.uniforms.uShowAtmosphere.value =
        settings.showAtmosphere && !astroPhotoActive ? 1.0 : 0.0;

      this.groundMat.uniforms.uSunAltDeg.value = sunAltDeg;
      this.groundMat.uniforms.uShowHorizon.value = astroPhotoActive ? 0.0 : 1.0;
      this.groundMat.uniforms.uEclipseFactor.value = eclipseFactor;
    }
  }

  public projectSkyLabels(
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    settings: ObservatorySkySettings,
    basis: ObserverBasis | null,
    sunAltDeg: number,
    eclipseFactor: number
  ): SkyScreenLabel[] {
    if (!basis) return [];
    const labels: SkyScreenLabel[] = [];
    const occupied: { x: number; y: number }[] = [];
    camera.getWorldDirection(this.tmpCamForward);

    const daySuppression = settings.showAtmosphere
      ? THREE.MathUtils.smoothstep(sunAltDeg, -8, 6) * (1.0 - 0.78 * eclipseFactor)
      : 0.0;

    const projectUnit = (
      unit: THREE.Vector3,
      minAltDeg: number,
      checkOverlapPxSq: number
    ): { x: number; y: number } | null => {
      if (unit.dot(this.tmpCamForward) < 0.08) return null;
      const altSin =
        unit.x * basis.up.x + unit.y * basis.up.y + unit.z * basis.up.z;
      if (altSin < Math.sin(minAltDeg * DEG2RAD)) return null;

      this.tmpVec.copy(unit).multiplyScalar(SKY_RADIUS).add(camera.position);
      this.tmpVec.project(camera);
      if (this.tmpVec.z < -1 || this.tmpVec.z > 1) return null;
      const sx = (this.tmpVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-this.tmpVec.y * 0.5 + 0.5) * viewportH;
      if (sx < 40 || sx > viewportW - 40 || sy < 44 || sy > viewportH - 54) return null;

      if (checkOverlapPxSq > 0) {
        for (const pt of occupied) {
          const dx = sx - pt.x;
          const dy = sy - pt.y;
          if (dx * dx + dy * dy < checkOverlapPxSq) return null;
        }
        occupied.push({ x: sx, y: sy });
      }
      return { x: sx, y: sy };
    };

    // 1. Compass horizon ticks (always helpful in stargaze mode)
    const compassDirs: { id: string; title: string; azDeg: number }[] = [
      { id: 'c_n', title: '北 N', azDeg: 0 },
      { id: 'c_ne', title: '东北', azDeg: 45 },
      { id: 'c_e', title: '东 E', azDeg: 90 },
      { id: 'c_se', title: '东南', azDeg: 135 },
      { id: 'c_s', title: '南 S', azDeg: 180 },
      { id: 'c_sw', title: '西南', azDeg: 225 },
      { id: 'c_w', title: '西 W', azDeg: 270 },
      { id: 'c_nw', title: '西北', azDeg: 315 },
    ];
    for (const c of compassDirs) {
      const az = c.azDeg * DEG2RAD;
      const alt = 1.6 * DEG2RAD;
      const ca = Math.cos(alt);
      this.tmpVec
        .set(
          ca * (Math.cos(az) * basis.north.x + Math.sin(az) * basis.east.x) +
            Math.sin(alt) * basis.up.x,
          ca * (Math.cos(az) * basis.north.y + Math.sin(az) * basis.east.y) +
            Math.sin(alt) * basis.up.y,
          ca * (Math.cos(az) * basis.north.z + Math.sin(az) * basis.east.z) +
            Math.sin(alt) * basis.up.z
        )
        .normalize();
      if (this.tmpVec.dot(this.tmpCamForward) < 0.08) continue;
      this.tmpVec.multiplyScalar(SKY_RADIUS).add(camera.position).project(camera);
      if (this.tmpVec.z < -1 || this.tmpVec.z > 1) continue;
      const sx = (this.tmpVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-this.tmpVec.y * 0.5 + 0.5) * viewportH;
      if (sx > 24 && sx < viewportW - 24 && sy > 36 && sy < viewportH - 36) {
        labels.push({
          id: c.id,
          kind: 'compass',
          title: c.title,
          x: sx,
          y: sy,
          color: c.title.includes('N') ? '#ff8b66' : '#5ce1ff',
          opacity: 0.9,
        });
      }
    }

    if (daySuppression > 0.72) return labels;

    // 2. Flagship Messier objects
    if (settings.showMessier) {
      const magCut = camera.fov < 22 ? 9.5 : 5.8;
      for (const m of this.messierWorld) {
        if (m.mag > magCut) continue;
        const pos = projectUnit(m.unitWorld, 2.0, 72 * 72);
        if (!pos) continue;
        labels.push({
          id: `m_${m.id}`,
          kind: 'messier',
          title: m.id,
          subtitle: m.zh,
          x: pos.x,
          y: pos.y,
          color: '#f7a8d8',
          opacity: (1 - daySuppression) * 0.88,
        });
      }
    }

    // 3. Bright named stars
    if (settings.showStarLabels) {
      const starCut = camera.fov < 25 ? 2.6 : 1.35;
      for (const s of this.namedStarsWorld) {
        if (s.mag > starCut) continue;
        const pos = projectUnit(s.unitWorld, 3.0, 88 * 88);
        if (!pos) continue;
        labels.push({
          id: `s_${s.id}`,
          kind: 'star',
          title: s.zh.split(' ')[0],
          subtitle: s.zh.split(' ').slice(1).join(' '),
          x: pos.x,
          y: pos.y,
          color: '#d8ecff',
          opacity: (1 - daySuppression) * 0.92,
        });
      }
    }

    // 4. 88 Constellations (prioritized by rank when wide FOV)
    if (settings.showConstellations && settings.showStarLabels) {
      const maxRank = camera.fov < 32 ? 3 : 2;
      for (const c of this.constellationCenters) {
        if (c.rank > maxRank) continue;
        const pos = projectUnit(c.unitWorld, 5.0, 108 * 108);
        if (!pos) continue;
        labels.push({
          id: `const_${c.id}`,
          kind: 'constellation',
          title: c.zh,
          subtitle: c.id,
          x: pos.x,
          y: pos.y,
          color: '#88b8ff',
          opacity: (1 - daySuppression) * 0.82,
        });
      }
    }

    return labels;
  }

  public dispose(): void {
    this.starPoints.geometry.dispose();
    this.starMat.dispose();
    this.constLines.geometry.dispose();
    this.constMat.dispose();
    this.messierPoints.geometry.dispose();
    this.messierMat.dispose();
    this.eqGridLines.geometry.dispose();
    this.eqGridMat.dispose();
    this.eclipticLine.geometry.dispose();
    this.eclipticMat.dispose();
    this.horizonGridLines.geometry.dispose();
    this.horizonGridMat.dispose();
    this.skyDomeMesh.geometry.dispose();
    this.skyDomeMat.dispose();
    this.groundMesh.geometry.dispose();
    this.groundMat.dispose();
  }
}
