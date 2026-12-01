import * as THREE from 'three';
import {
  CelestialBody,
  OrbitMarkerScreen,
  ScaleMode,
  TrajectoryForecast,
  Vec3,
} from '../types/cosmos';
import { computePlayableOrbitLift } from './SpacecraftVisuals';

const MAX_PATH_PTS = 1024;

function formatAltShort(altM: number): string {
  const km = altM / 1000;
  if (Math.abs(km) >= 1_000_000) return `${(altM / 1.495978707e11).toFixed(2)} AU`;
  if (Math.abs(km) >= 10_000) return `${(km / 1000).toFixed(1)}k km`;
  return `${Math.round(km).toLocaleString()} km`;
}

function formatEtaShort(sec: number): string {
  if (sec < 120) return `${Math.round(sec)}秒`;
  if (sec < 7200) return `${Math.round(sec / 60)}分钟`;
  if (sec < 2 * 86400) return `${(sec / 3600).toFixed(1)}小时`;
  return `${(sec / 86400).toFixed(1)}天`;
}

export class OrbitOverlayRenderer {
  private currentLine: THREE.Line;
  private currentPos = new Float32Array(MAX_PATH_PTS * 3);
  private maneuverLine: THREE.Line;
  private maneuverPos = new Float32Array(MAX_PATH_PTS * 3);
  private soiLine: THREE.Line;
  private soiPos = new Float32Array(MAX_PATH_PTS * 3);

  private nodePin: THREE.Mesh;
  private pePin: THREE.Mesh;
  private apPin: THREE.Mesh;
  private caPin: THREE.Mesh;

  private tmpVec = new THREE.Vector3();
  private tmpProj = new THREE.Vector3();
  private tmpShifted: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(private scene: THREE.Scene) {
    const makeLine = (
      buf: Float32Array,
      color: number,
      opacity: number,
      renderOrder = 6,
      depthTest = true
    ) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(buf, 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.renderOrder = renderOrder;
      line.visible = false;
      scene.add(line);
      return line;
    };

    this.currentLine = makeLine(this.currentPos, 0x4edbff, 0.6, 6, true);
    this.maneuverLine = makeLine(this.maneuverPos, 0xffc857, 0.96, 7, true);
    this.soiLine = makeLine(this.soiPos, 0x48f5a8, 1.0, 8, false);

    const pinGeo = new THREE.OctahedronGeometry(1, 0);
    const makePin = (color: number) => {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      const m = new THREE.Mesh(pinGeo, mat);
      m.visible = false;
      m.renderOrder = 9;
      scene.add(m);
      return m;
    };

    this.nodePin = makePin(0xffbe55);
    this.pePin = makePin(0x5ce1ff);
    this.apPin = makePin(0x9cb3d9);
    this.caPin = makePin(0x48f5a8);
  }

  public clear(): void {
    this.currentLine.visible = false;
    this.maneuverLine.visible = false;
    this.soiLine.visible = false;
    this.nodePin.visible = false;
    this.pePin.visible = false;
    this.apPin.visible = false;
    this.caPin.visible = false;
  }

  private liftShifted(
    worldPos: Vec3,
    shiftX: number,
    shiftY: number,
    shiftZ: number,
    originMeters: Vec3,
    scaleMode: ScaleMode,
    bodies: CelestialBody[],
    visLookup: (id: string) => { renderedPos: THREE.Vector3; renderedRadius: number } | undefined,
    out: THREE.Vector3
  ): THREE.Vector3 {
    this.tmpShifted.x = worldPos.x + shiftX;
    this.tmpShifted.y = worldPos.y + shiftY;
    this.tmpShifted.z = worldPos.z + shiftZ;
    return computePlayableOrbitLift(this.tmpShifted, scaleMode, originMeters, bodies, visLookup, out);
  }

  private fillLinePoints(
    line: THREE.Line,
    buf: Float32Array,
    pts: Vec3[],
    shiftX: number,
    shiftY: number,
    shiftZ: number,
    originMeters: Vec3,
    scaleMode: ScaleMode,
    bodies: CelestialBody[],
    visLookup: (id: string) => { renderedPos: THREE.Vector3; renderedRadius: number } | undefined
  ): void {
    const count = Math.min(pts.length, MAX_PATH_PTS);
    if (count < 2) {
      line.visible = false;
      return;
    }
    for (let i = 0; i < count; i++) {
      this.liftShifted(
        pts[i],
        shiftX,
        shiftY,
        shiftZ,
        originMeters,
        scaleMode,
        bodies,
        visLookup,
        this.tmpVec
      );
      const i3 = i * 3;
      buf[i3] = this.tmpVec.x;
      buf[i3 + 1] = this.tmpVec.y;
      buf[i3 + 2] = this.tmpVec.z;
    }
    line.visible = true;
    line.geometry.setDrawRange(0, count);
    (line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public sync(
    forecast: TrajectoryForecast | null,
    bodies: CelestialBody[],
    visLookup: (id: string) => { renderedPos: THREE.Vector3; renderedRadius: number } | undefined,
    originMeters: Vec3,
    scaleMode: ScaleMode,
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number
  ): OrbitMarkerScreen[] {
    if (!forecast) {
      this.clear();
      return [];
    }

    let shiftX = 0;
    let shiftY = 0;
    let shiftZ = 0;
    if (forecast.anchorBodyId && forecast.anchorPosAtForecast) {
      const anchorBody = bodies.find((b) => b.alive && b.id === forecast.anchorBodyId);
      if (anchorBody) {
        shiftX = anchorBody.position.x - forecast.anchorPosAtForecast.x;
        shiftY = anchorBody.position.y - forecast.anchorPosAtForecast.y;
        shiftZ = anchorBody.position.z - forecast.anchorPosAtForecast.z;
      }
    }

    (this.currentLine.material as THREE.LineBasicMaterial).opacity =
      forecast.maneuverPath.length > 1 ? 0.26 : 0.62;

    this.fillLinePoints(
      this.currentLine,
      this.currentPos,
      forecast.currentPath,
      shiftX,
      shiftY,
      shiftZ,
      originMeters,
      scaleMode,
      bodies,
      visLookup
    );
    this.fillLinePoints(
      this.maneuverLine,
      this.maneuverPos,
      forecast.maneuverPath,
      shiftX,
      shiftY,
      shiftZ,
      originMeters,
      scaleMode,
      bodies,
      visLookup
    );
    this.fillLinePoints(
      this.soiLine,
      this.soiPos,
      forecast.soiEncounterPath,
      shiftX,
      shiftY,
      shiftZ,
      originMeters,
      scaleMode,
      bodies,
      visLookup
    );

    const markers: OrbitMarkerScreen[] = [];

    const placePin = (
      mesh: THREE.Mesh,
      worldPos: Vec3 | null | undefined,
      id: string,
      kind: OrbitMarkerScreen['kind'],
      label: string,
      detail: string,
      color: string
    ) => {
      if (!worldPos) {
        mesh.visible = false;
        return;
      }
      this.liftShifted(
        worldPos,
        shiftX,
        shiftY,
        shiftZ,
        originMeters,
        scaleMode,
        bodies,
        visLookup,
        this.tmpVec
      );
      const camD = camera.position.distanceTo(this.tmpVec);
      if (camD < 0.025) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mesh.position.copy(this.tmpVec);
      mesh.scale.setScalar(THREE.MathUtils.clamp(camD * 0.006, 0.00004, 0.22));

      this.tmpProj.copy(this.tmpVec).project(camera);
      if (this.tmpProj.z < -1 || this.tmpProj.z > 1) return;
      const sx = Math.round(((this.tmpProj.x * 0.5 + 0.5) * viewportW) * 2) / 2;
      const sy = Math.round(((-this.tmpProj.y * 0.5 + 0.5) * viewportH) * 2) / 2;
      if (sx < 16 || sx > viewportW - 16 || sy < 48 || sy > viewportH - 36) return;
      if (markers.some((m) => Math.hypot(m.x - sx, m.y - sy) < 56)) return;
      markers.push({ id, kind, label, detail, x: sx, y: sy, color });
    };

    // Place pins in strict visual priority order (ca/soi > node > ap > pe) to prevent clutter
    if (forecast.closestApproach && forecast.targetId) {
      const ca = forecast.closestApproach;
      placePin(
        this.caPin,
        ca.pos,
        'ca',
        ca.entersSoi ? 'soi' : 'ca',
        ca.entersSoi ? `进入 ${ca.targetName} SOI` : `交会 CA ${formatAltShort(ca.altitudeM)}`,
        `${ca.targetName} · T-${formatEtaShort(ca.etaSec)}`,
        ca.entersSoi ? '#48f5a8' : '#ffb86b'
      );
    } else {
      this.caPin.visible = false;
    }

    placePin(
      this.nodePin,
      forecast.nodeWorldPos,
      'node',
      'node',
      '机动节点',
      'Δv 计划点',
      '#ffbe55'
    );

    if (
      forecast.apPoint &&
      forecast.pePoint &&
      forecast.apPoint.altM > forecast.pePoint.altM * 1.08 + 5e4
    ) {
      placePin(
        this.apPin,
        forecast.apPoint.pos,
        'ap',
        'ap',
        `Ap ${formatAltShort(forecast.apPoint.altM)}`,
        `${forecast.apPoint.bodyName} · ${formatEtaShort(forecast.apPoint.etaSec)}`,
        '#9cb3d9'
      );
    } else {
      this.apPin.visible = false;
    }

    if (forecast.pePoint && forecast.pePoint.altM > -1e9) {
      placePin(
        this.pePin,
        forecast.pePoint.pos,
        'pe',
        'pe',
        `Pe ${formatAltShort(forecast.pePoint.altM)}`,
        `${forecast.pePoint.bodyName} · ${formatEtaShort(forecast.pePoint.etaSec)}`,
        '#5ce1ff'
      );
    } else {
      this.pePin.visible = false;
    }

    return markers;
  }

  public dispose(): void {
    for (const line of [this.currentLine, this.maneuverLine, this.soiLine]) {
      this.scene.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    const geo = this.nodePin.geometry;
    for (const pin of [this.nodePin, this.pePin, this.apPin, this.caPin]) {
      this.scene.remove(pin);
      (pin.material as THREE.Material).dispose();
    }
    geo.dispose();
  }
}
