import * as THREE from 'three';
import { METERS_TO_SCENE } from '../physics/constants';
import { OBLIQUITY_J2000_RAD } from '../physics/ephemeris';
import {
  computeNeoGeocentricState,
  GEO_RADIUS_KM,
  LUNAR_DISTANCE_KM,
  sampleNeoGeocentricTrajectory,
} from '../services/neoService';
import { NeoCloseApproach, SkyScreenLabel } from '../types/cosmos';

const TRAJECTORY_POINTS = 97;

export class NeoRadarRenderer {
  private group = new THREE.Group();
  private geoRing: THREE.LineLoop;
  private moonRing: THREE.LineLoop;
  private outerRing: THREE.LineLoop;
  private spokes: THREE.LineSegments;
  private trajectoryLine: THREE.Line;
  private trajectoryMat: THREE.LineBasicMaterial;
  private trajectoryPositions = new Float32Array(TRAJECTORY_POINTS * 3);

  private perigeeMarker: THREE.Mesh;
  private neoBeacon: THREE.Mesh;
  private neoDropLine: THREE.Line;
  private neoDropPositions = new Float32Array(6);

  private perigeeScene = new THREE.Vector3();
  private neoScene = new THREE.Vector3();
  private cachedDes: string | null = null;
  private outerLd = 2;

  private tmpProj = new THREE.Vector3();
  private tmpForward = new THREE.Vector3();
  private tmpWorld = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    this.group.frustumCulled = false;
    scene.add(this.group);

    // 1. Geosynchronous Orbit (GEO = 42,164 km), aligned with Earth's J2000 equatorial plane
    const geoR = GEO_RADIUS_KM * 1000 * METERS_TO_SCENE;
    this.geoRing = this.createCircleLoop(geoR, 96, 0x4ae6ff, 0.72);
    this.geoRing.rotation.x = -OBLIQUITY_J2000_RAD;
    this.group.add(this.geoRing);

    // 2. 1 LD Lunar Distance Ring (384,400 km)
    const ldR = LUNAR_DISTANCE_KM * 1000 * METERS_TO_SCENE;
    this.moonRing = this.createCircleLoop(ldR, 128, 0x2ec4b6, 0.58);
    this.group.add(this.moonRing);

    // 3. Adaptive Outer Radar Range Ring (unit circle scaled by outerLd * ldR)
    this.outerRing = this.createCircleLoop(ldR, 128, 0x4c78b8, 0.34);
    this.group.add(this.outerRing);

    // 4. Radar azimuth spokes (8 radial sectors)
    const spokeVerts: number[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      spokeVerts.push(
        Math.cos(a) * ldR * 0.14,
        0,
        Math.sin(a) * ldR * 0.14,
        Math.cos(a) * ldR,
        0,
        Math.sin(a) * ldR
      );
    }
    const spokeGeo = new THREE.BufferGeometry();
    spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokeVerts, 3));
    this.spokes = new THREE.LineSegments(
      spokeGeo,
      new THREE.LineBasicMaterial({
        color: 0x39689e,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    this.spokes.frustumCulled = false;
    this.group.add(this.spokes);

    // 5. Selected NEO 3D hyperbolic trajectory curve
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute('position', new THREE.BufferAttribute(this.trajectoryPositions, 3));
    this.trajectoryMat = new THREE.LineBasicMaterial({
      color: 0xff8c42,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.trajectoryLine = new THREE.Line(trajGeo, this.trajectoryMat);
    this.trajectoryLine.frustumCulled = false;
    this.group.add(this.trajectoryLine);

    // 6. Perigee Closest-Approach Ring Marker
    const periGeo = new THREE.RingGeometry(0.65, 1.0, 24);
    const periMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.perigeeMarker = new THREE.Mesh(periGeo, periMat);
    this.group.add(this.perigeeMarker);

    // 7. Live Moving Asteroid Beacon + Ecliptic Drop Tether
    const beaconGeo = new THREE.OctahedronGeometry(1.0, 0);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xff5f6d,
      transparent: true,
      opacity: 0.96,
    });
    this.neoBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    this.group.add(this.neoBeacon);

    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.BufferAttribute(this.neoDropPositions, 3));
    this.neoDropLine = new THREE.Line(
      dropGeo,
      new THREE.LineBasicMaterial({
        color: 0xff9f68,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    this.neoDropLine.frustumCulled = false;
    this.group.add(this.neoDropLine);
  }

  private createCircleLoop(
    radius: number,
    segments: number,
    colorHex: number,
    opacity: number
  ): THREE.LineLoop {
    const verts: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      verts.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const loop = new THREE.LineLoop(
      geo,
      new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
      })
    );
    loop.frustumCulled = false;
    return loop;
  }

  public sync(params: {
    active: boolean;
    neo: NeoCloseApproach | null;
    earthRenderedPos: THREE.Vector3 | null;
    ephemerisJd: number;
    camera: THREE.PerspectiveCamera;
    elapsedTime: number;
  }): void {
    const { active, neo, earthRenderedPos, ephemerisJd, camera, elapsedTime } = params;
    if (!active || !neo || !earthRenderedPos) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    this.group.position.copy(earthRenderedPos);

    if (this.cachedDes !== neo.des) {
      this.cachedDes = neo.des;
      this.outerLd = neo.distLd > 1.75 ? Math.min(20, Math.ceil(neo.distLd * 1.15)) : 2;
      this.outerRing.scale.setScalar(this.outerLd);
      this.spokes.scale.setScalar(this.outerLd);

      const pts = sampleNeoGeocentricTrajectory(neo, undefined, TRAJECTORY_POINTS - 1);
      for (let i = 0; i < pts.length && i < TRAJECTORY_POINTS; i++) {
        this.trajectoryPositions[i * 3] = pts[i].x * METERS_TO_SCENE;
        this.trajectoryPositions[i * 3 + 1] = pts[i].y * METERS_TO_SCENE;
        this.trajectoryPositions[i * 3 + 2] = pts[i].z * METERS_TO_SCENE;
      }
      this.trajectoryLine.geometry.setDrawRange(0, Math.min(pts.length, TRAJECTORY_POINTS));
      (this.trajectoryLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      this.trajectoryMat.color.setHex(neo.isPha ? 0xff7052 : 0x5ce1ff);
      (this.neoBeacon.material as THREE.MeshBasicMaterial).color.setHex(
        neo.isPha ? 0xff5a68 : 0x62f2ff
      );
      (this.perigeeMarker.material as THREE.MeshBasicMaterial).color.setHex(
        neo.isPha ? 0xffb347 : 0x7be0ff
      );
    }

    // Perigee closest-approach reticle
    const periState = computeNeoGeocentricState(neo, neo.closeApproachJd);
    this.perigeeScene.set(
      periState.posMeters.x * METERS_TO_SCENE,
      periState.posMeters.y * METERS_TO_SCENE,
      periState.posMeters.z * METERS_TO_SCENE
    );
    this.perigeeMarker.position.copy(this.perigeeScene);
    this.perigeeMarker.quaternion.copy(camera.quaternion);
    this.tmpWorld.copy(this.perigeeScene).add(earthRenderedPos);
    const periCamDist = Math.max(0.05, camera.position.distanceTo(this.tmpWorld));
    const pulse = 1.0 + 0.14 * Math.sin(elapsedTime * 3.8);
    this.perigeeMarker.scale.setScalar(periCamDist * 0.015 * pulse);

    // Live moving asteroid beacon along hyperbolic flyby track
    const curState = computeNeoGeocentricState(neo, ephemerisJd);
    this.neoScene.set(
      curState.posMeters.x * METERS_TO_SCENE,
      curState.posMeters.y * METERS_TO_SCENE,
      curState.posMeters.z * METERS_TO_SCENE
    );
    this.neoBeacon.position.copy(this.neoScene);
    this.neoBeacon.rotation.y = elapsedTime * 1.6;
    this.neoBeacon.rotation.x = elapsedTime * 0.9;
    this.tmpWorld.copy(this.neoScene).add(earthRenderedPos);
    const neoCamDist = Math.max(0.05, camera.position.distanceTo(this.tmpWorld));
    this.neoBeacon.scale.setScalar(neoCamDist * 0.011);

    this.neoDropPositions[0] = this.neoScene.x;
    this.neoDropPositions[1] = this.neoScene.y;
    this.neoDropPositions[2] = this.neoScene.z;
    this.neoDropPositions[3] = this.neoScene.x;
    this.neoDropPositions[4] = 0;
    this.neoDropPositions[5] = this.neoScene.z;
    (this.neoDropLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public projectRadarLabels(
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    neo: NeoCloseApproach | null,
    earthRenderedPos: THREE.Vector3 | null,
    ephemerisJd: number
  ): SkyScreenLabel[] {
    if (!this.group.visible || !neo || !earthRenderedPos) return [];

    const labels: SkyScreenLabel[] = [];
    const occupied: { x: number; y: number }[] = [];
    camera.getWorldDirection(this.tmpForward);

    const pushLocalPoint = (
      id: string,
      title: string,
      subtitle: string | undefined,
      color: string,
      localPos: THREE.Vector3,
      minSepPx = 68
    ) => {
      this.tmpWorld.copy(localPos).add(earthRenderedPos);
      this.tmpProj.copy(this.tmpWorld).sub(camera.position);
      if (this.tmpProj.dot(this.tmpForward) <= 0.01) return;
      this.tmpWorld.project(camera);
      if (this.tmpWorld.z < -1 || this.tmpWorld.z > 1) return;
      const sx = (this.tmpWorld.x * 0.5 + 0.5) * viewportW;
      const sy = (-this.tmpWorld.y * 0.5 + 0.5) * viewportH;
      if (sx < 40 || sx > viewportW - 40 || sy < 44 || sy > viewportH - 48) return;
      for (const pt of occupied) {
        const dx = sx - pt.x;
        const dy = sy - pt.y;
        if (dx * dx + dy * dy < minSepPx * minSepPx) return;
      }
      occupied.push({ x: sx, y: sy });
      labels.push({
        id,
        kind: 'radar',
        title,
        subtitle,
        x: sx,
        y: sy,
        color,
        opacity: 0.94,
      });
    };

    const curState = computeNeoGeocentricState(neo, ephemerisJd);
    const shortName = neo.name.split('(')[0].trim();

    // Prioritize moving NEO badge + closest approach point
    pushLocalPoint(
      'radar_neo',
      shortName,
      `${curState.distLd.toFixed(2)} LD · ${(curState.distKm / 10000).toFixed(1)}万km`,
      neo.isPha ? '#ff7d6b' : '#73eeff',
      this.neoScene,
      58
    );

    pushLocalPoint(
      'radar_perigee',
      '最近交会点',
      `${neo.distLd.toFixed(2)} LD (${neo.distKm.toLocaleString()} km)`,
      '#ffd178',
      this.perigeeScene,
      62
    );

    const ldR = LUNAR_DISTANCE_KM * 1000 * METERS_TO_SCENE;
    const geoR = GEO_RADIUS_KM * 1000 * METERS_TO_SCENE;

    pushLocalPoint(
      'radar_ld',
      '1 LD 月球轨道',
      '38.4万 km',
      '#5ae0d2',
      this.tmpProj.set(ldR * 0.72, 0, ldR * 0.69),
      72
    );

    pushLocalPoint(
      'radar_geo',
      'GEO 同步轨道',
      '4.2万 km',
      '#6ce8ff',
      this.tmpProj.set(-geoR, 0, 0),
      64
    );

    if (this.outerLd > 1) {
      pushLocalPoint(
        'radar_outer',
        `${this.outerLd} LD 雷达外环`,
        undefined,
        '#7aa6e0',
        this.tmpProj.set(0, 0, -ldR * this.outerLd),
        70
      );
    }

    return labels;
  }

  public dispose(): void {
    for (const child of this.group.children) {
      const obj = child as { geometry?: THREE.BufferGeometry; material?: THREE.Material };
      obj.geometry?.dispose();
      obj.material?.dispose();
    }
  }
}
