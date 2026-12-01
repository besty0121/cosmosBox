import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Eye,
  FastForward,
  Flame,
  Focus,
  Globe,
  Leaf,
  Lock,
  Map as MapIcon,
  Navigation,
  Orbit,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  Target,
  Trash2,
  Unlock,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  DAY,
  formatMass,
  formatRadius,
  HOUR,
  L_SUN,
  M_EARTH,
  M_JUPITER,
  M_SUN,
  R_EARTH,
  R_SUN,
} from '../physics/constants';
import { getWormholeDestinationName, WORMHOLE_DESTINATIONS } from '../scenarios/presets';
import { formatTimestampAndAge, LIVE_EARTH_QUICK_CITIES } from '../services/liveEarthService';
import { useCosmosStore } from '../store/useCosmosStore';
import { BodyCategory, LiveEarthCloudSource, ManualThrustAxis } from '../types/cosmos';

const CATEGORY_LABELS: Record<BodyCategory, string> = {
  star: '恒星',
  rocky: '岩质行星',
  gas_giant: '气态巨行星',
  ice_giant: '冰巨星',
  moon: '卫星',
  asteroid: '小行星',
  comet: '双尾冰彗星',
  black_hole: '黑洞',
  neutron_star: '中子星 / 脉冲星',
  spacecraft: '深空航天器',
};

function getMassUnit(category: BodyCategory, massKg: number): { label: string; unitKg: number } {
  if (category === 'spacecraft') {
    return { label: 'kg', unitKg: 1 };
  }
  if (category === 'star' || category === 'black_hole' || category === 'neutron_star' || massKg >= 0.05 * M_SUN) {
    return { label: 'M☉', unitKg: M_SUN };
  }
  if (category === 'gas_giant' || category === 'ice_giant' || massKg >= 0.1 * M_JUPITER) {
    return { label: 'M♃', unitKg: M_JUPITER };
  }
  return { label: 'M⊕', unitKg: M_EARTH };
}

function getRadiusUnit(category: BodyCategory, radiusM: number): { label: string; unitM: number } {
  if (category === 'spacecraft') {
    return { label: 'm', unitM: 1 };
  }
  if (category === 'star' || radiusM >= 0.15 * R_SUN) {
    return { label: 'R☉', unitM: R_SUN };
  }
  if (radiusM >= 0.15 * R_EARTH) {
    return { label: 'R⊕', unitM: R_EARTH };
  }
  return { label: 'km', unitM: 1000 };
}

function formatOrbitAlt(altM: number | null | undefined): string {
  if (altM === null || altM === undefined) return '逃逸双曲线';
  const km = altM / 1000;
  if (Math.abs(km) >= 1_000_000) return `${(altM / 1.495978707e11).toFixed(3)} AU`;
  if (Math.abs(km) >= 10_000) return `${(km / 1000).toFixed(1)}k km`;
  return `${Math.round(km).toLocaleString()} km`;
}

export function InspectorPanel() {
  const selectedBodyId = useCosmosStore((s) => s.selectedBodyId);
  const focusBodyId = useCosmosStore((s) => s.focusBodyId);
  const cameraMode = useCosmosStore((s) => s.cameraMode);
  const bodies = useCosmosStore((s) => s.bodies);
  const autoThermo = useCosmosStore((s) => s.autoThermo);

  const selectBody = useCosmosStore((s) => s.selectBody);
  const focusBody = useCosmosStore((s) => s.focusBody);
  const enterSurfaceView = useCosmosStore((s) => s.enterSurfaceView);
  const deleteBody = useCosmosStore((s) => s.deleteBody);
  const scaleBodyMass = useCosmosStore((s) => s.scaleBodyMass);
  const setBodyMassKg = useCosmosStore((s) => s.setBodyMassKg);
  const setBodyRadiusM = useCosmosStore((s) => s.setBodyRadiusM);
  const scaleBodyVelocity = useCosmosStore((s) => s.scaleBodyVelocity);
  const setBodySpeedKmS = useCosmosStore((s) => s.setBodySpeedKmS);
  const stabilizeBodyOrbit = useCosmosStore((s) => s.stabilizeBodyOrbit);
  const updateBodyProps = useCosmosStore((s) => s.updateBodyProps);
  const triggerBodySupernova = useCosmosStore((s) => s.triggerBodySupernova);
  const launchSolarCME = useCosmosStore((s) => s.launchSolarCME);
  const setAndromedaViewPreset = useCosmosStore((s) => s.setAndromedaViewPreset);
  const setPillarsViewPreset = useCosmosStore((s) => s.setPillarsViewPreset);
  const toggleFreeFlight = useCosmosStore((s) => s.toggleFreeFlight);
  const traverseWormhole = useCosmosStore((s) => s.traverseWormhole);
  const liveEarthConfig = useCosmosStore((s) => s.liveEarthConfig);
  const liveEarthTelemetry = useCosmosStore((s) => s.liveEarthTelemetry);
  const liveEarthEvents = useCosmosStore((s) => s.liveEarthEvents);
  const liveEarthSatellites = useCosmosStore((s) => s.liveEarthSatellites);
  const liveEarthQuakes = useCosmosStore((s) => s.liveEarthQuakes);
  const setLiveEarthActive = useCosmosStore((s) => s.setLiveEarthActive);
  const updateLiveEarthConfig = useCosmosStore((s) => s.updateLiveEarthConfig);
  const refreshLiveEarthData = useCosmosStore((s) => s.refreshLiveEarthData);
  const focusAndProbeEarthLocation = useCosmosStore((s) => s.focusAndProbeEarthLocation);
  const enterStationCupola = useCosmosStore((s) => s.enterStationCupola);
  const focusEarthSatellite = useCosmosStore((s) => s.focusEarthSatellite);
  const simTime = useCosmosStore((s) => s.simTime);
  const spacecraftHud = useCosmosStore((s) => s.spacecraftHud);
  const spacecraftTargetId = useCosmosStore((s) => s.spacecraftTargetId);
  const orbitForecastSummary = useCosmosStore((s) => s.orbitForecastSummary);
  const maneuverNodes = useCosmosStore((s) => s.maneuverNodes);
  const soiWarpActive = useCosmosStore((s) => s.soiWarpActive);
  const setSpacecraftTarget = useCosmosStore((s) => s.setSpacecraftTarget);
  const createManeuverNode = useCosmosStore((s) => s.createManeuverNode);
  const updateManeuverNode = useCosmosStore((s) => s.updateManeuverNode);
  const removeManeuverNode = useCosmosStore((s) => s.removeManeuverNode);
  const generateReferenceTransferNode = useCosmosStore((s) => s.generateReferenceTransferNode);
  const executeManeuverNodeAuto = useCosmosStore((s) => s.executeManeuverNodeAuto);
  const warpSpacecraftToTargetSoi = useCosmosStore((s) => s.warpSpacecraftToTargetSoi);
  const focusSpacecraftCloseUp = useCosmosStore((s) => s.focusSpacecraftCloseUp);
  const focusMissionOverview = useCosmosStore((s) => s.focusMissionOverview);
  const setSpacecraftManualThrust = useCosmosStore((s) => s.setSpacecraftManualThrust);

  const body = selectedBodyId ? bodies.find((b) => b.id === selectedBodyId) ?? null : null;

  const [massInput, setMassInput] = useState('');
  const [radiusInput, setRadiusInput] = useState('');
  const [speedInput, setSpeedInput] = useState('');
  const [advancedSpacecraftOpen, setAdvancedSpacecraftOpen] = useState(false);

  useEffect(() => {
    if (!body) return;
    const mUnit = getMassUnit(body.category, body.mass);
    const rUnit = getRadiusUnit(body.category, body.radius);
    setMassInput((body.mass / mUnit.unitKg).toPrecision(4));
    setRadiusInput((body.radius / rUnit.unitM).toPrecision(4));
    setSpeedInput((body.speed / 1000).toFixed(2));
  }, [body?.id, body?.mass, body?.radius]);

  if (!body || cameraMode !== 'orbit') return null;

  const isLocked = focusBodyId === body.id;
  const tempC = body.temperature - 273.15;
  const densityGCm3 = body.densityKgM3 / 1000;
  const massUnit = getMassUnit(body.category, body.mass);
  const radiusUnit = getRadiusUnit(body.category, body.radius);
  const rotHours = Math.abs(body.rotationPeriod) / HOUR;

  const commitMass = () => {
    const val = parseFloat(massInput);
    if (Number.isFinite(val) && val > 0) {
      setBodyMassKg(body.id, val * massUnit.unitKg);
    }
  };

  const commitRadius = () => {
    const val = parseFloat(radiusInput);
    if (Number.isFinite(val) && val > 0) {
      setBodyRadiusM(body.id, val * radiusUnit.unitM);
    }
  };

  const commitSpeed = () => {
    const val = parseFloat(speedInput);
    if (Number.isFinite(val) && val >= 0) {
      setBodySpeedKmS(body.id, val);
    }
  };

  return (
    <div className="glass-panel inspector-panel">
      <div className="panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            className="body-orb"
            style={{
              background: body.isWormhole
                ? 'radial-gradient(circle, #183a64 25%, #5ce1ff 75%, #c58aff 100%)'
                : body.category === 'black_hole'
                  ? '#111'
                  : body.color,
              color: body.isWormhole
                ? '#76dcff'
                : body.category === 'black_hole'
                  ? '#ff8b3d'
                  : body.color,
              border: body.isWormhole
                ? '1.5px solid #76dcff'
                : body.category === 'black_hole'
                  ? '1.5px solid #ff8b3d'
                  : 'none',
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 13.5,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {body.name}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {body.isWormhole
                ? '可穿越虫洞 · Morris-Thorne 时空门'
                : body.galaxyType === 'andromeda'
                  ? '旋涡星系 · SA(s)b (NGC 224)'
                  : body.galaxyType === 'dwarf_elliptical_compact'
                    ? '致密矮椭圆伴星系 · cE2 (NGC 221)'
                    : body.galaxyType === 'dwarf_elliptical_diffuse'
                      ? '矮椭圆伴星系 · dE5 pec (NGC 205)'
                      : (body.spectralClass ?? CATEGORY_LABELS[body.category])}
            </div>
          </div>
        </div>
        <button
          className="hud-btn icon-only"
          style={{ height: 26, width: 26 }}
          onClick={() => selectBody(null)}
        >
          <X size={13} />
        </button>
      </div>

      <div className="inspector-body">
        {/* Live status badges */}
        {body.rocheStress > 0.05 && (
          <div className="status-banner danger">
            <AlertTriangle size={13} />
            <span>洛希极限潮汐撕裂警告 ({Math.round(body.rocheStress * 100)}%)</span>
          </div>
        )}

        {body.isWhiteDwarf && (
          <div
            className="status-banner"
            style={{
              background: 'rgba(84, 184, 255, 0.14)',
              borderColor: 'rgba(116, 208, 255, 0.45)',
              color: '#a8e4ff',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: 5,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
              <span>钱德拉塞卡极限 (Ia 型超新星)</span>
              <span className="mono">
                {(body.mass / M_SUN).toFixed(3)} / 1.440 M☉
              </span>
            </div>
            <div
              style={{
                height: 5,
                borderRadius: 3,
                background: 'rgba(255,255,255,0.12)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, (body.mass / (1.44 * M_SUN)) * 100)}%`,
                  background: 'linear-gradient(90deg, #5ce1ff, #ffae42, #ff4d4d)',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
          </div>
        )}

        {(body.blazarJetPower ?? 0) > 0.05 && (
          <div
            className="status-banner"
            style={{
              background: 'rgba(116, 86, 255, 0.18)',
              borderColor: 'rgba(148, 122, 255, 0.5)',
              color: '#c9b8ff',
            }}
          >
            <Sparkles size={13} />
            <span>相对论性耀变体喷流激活 ({Math.round((body.blazarJetPower ?? 0) * 100)}%)</span>
          </div>
        )}

        {!body.galaxyType && !body.isWormhole && body.category === 'rocky' && body.habitability > 0 && (
          <div className="status-banner habitable">
            <Leaf size={13} />
            <span>行星宜居指数：{body.habitability}%</span>
          </div>
        )}

        <div className="btn-row">
          <button
            className={`hud-btn ${isLocked ? 'active' : ''}`}
            onClick={() => focusBody(isLocked ? null : body.id, false)}
            title="锁定镜头随天体移动"
          >
            {isLocked ? <Unlock size={13} /> : <Lock size={13} />}
            {isLocked ? '解除锁定' : '跟随锁定'}
          </button>
          <button
            className="hud-btn"
            onClick={() => focusBody(body.id, true)}
            title="将镜头拉近至该天体"
          >
            <Focus size={13} />
            拉近观察
          </button>
          {!body.galaxyType &&
            !body.isWormhole &&
            body.category !== 'star' &&
            body.category !== 'black_hole' &&
            body.category !== 'spacecraft' && (
            <button
              className="hud-btn active"
              onClick={() => enterSurfaceView(body.id)}
              title="降落到天体表面仰望地平线与星空 (V)"
            >
              <Compass size={13} />
              降落观景
            </button>
          )}
          <button
            className="hud-btn danger icon-only"
            style={{ flex: '0 0 32px' }}
            onClick={() => deleteBody(body.id)}
            title="删除该天体"
          >
            <Trash2 size={13} />
          </button>
        </div>

        {/* Core telemetry readout */}
        {body.isWormhole ? (
          <div className="stat-grid">
            <div className="stat-card">
              <div className="stat-label">时空度规</div>
              <div className="stat-value mono">Morris-Thorne</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">事件视界</div>
              <div className="stat-value" style={{ color: '#70f7c8' }}>无（双向可穿越）</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">喉部半径 b₀</div>
              <div className="stat-value mono">{(body.wormholeThroatScale ?? 1.55).toFixed(2)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">连接彼岸星域</div>
              <div className="stat-value" style={{ fontSize: 11.5 }}>
                {getWormholeDestinationName(body.wormholeDestination ?? 'pillars_of_creation')}
              </div>
            </div>
          </div>
        ) : body.galaxyType ? (
          <div className="stat-grid">
            <div className="stat-card">
              <div className="stat-label">总质量</div>
              <div className="stat-value mono">{formatMass(body.mass)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">星系半径</div>
              <div className="stat-value mono">{formatRadius(body.radius)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">物理直径</div>
              <div className="stat-value mono">
                {body.galaxyType === 'andromeda'
                  ? '15.2 万光年'
                  : body.galaxyType === 'dwarf_elliptical_compact'
                    ? '6,500 光年'
                    : '1.7 万光年'}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">距地球</div>
              <div className="stat-value mono">
                {body.galaxyType === 'andromeda'
                  ? '254 万光年'
                  : body.galaxyType === 'dwarf_elliptical_compact'
                    ? '249 万光年'
                    : '269 万光年'}
              </div>
            </div>
          </div>
        ) : body.category === 'spacecraft' && body.propulsion ? (
          <div className="stat-grid">
            <div className="stat-card">
              <div className="stat-label">飞船质量</div>
              <div className="stat-value mono">{(body.mass / 1000).toFixed(1)} t</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">引擎比冲 Isp</div>
              <div className="stat-value mono">{body.propulsion.ispSec} s</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">相对速度</div>
              <div className="stat-value mono">
                {((spacecraftHud?.elements?.relSpeedMS ?? body.speed) / 1000).toFixed(2)} km/s
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">剩余 Δv</div>
              <div className="stat-value mono" style={{ color: '#63e8ff' }}>
                {spacecraftHud
                  ? `${Math.round(spacecraftHud.remainingDv).toLocaleString()} m/s`
                  : '—'}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">近拱点 Pe</div>
              <div className="stat-value mono">
                {formatOrbitAlt(
                  orbitForecastSummary?.peAltM ?? spacecraftHud?.elements?.periapsisAltM
                )}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">远拱点 Ap</div>
              <div className="stat-value mono">
                {formatOrbitAlt(
                  orbitForecastSummary?.apAltM ?? spacecraftHud?.elements?.apoapsisAltM
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="stat-grid">
            <div className="stat-card">
              <div className="stat-label">质量</div>
              <div className="stat-value mono">{formatMass(body.mass)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">
                {body.category === 'black_hole' ? '史瓦西半径' : '物理半径'}
              </div>
              <div className="stat-value mono">{formatRadius(body.radius)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">运动速度</div>
              <div className="stat-value mono">{(body.speed / 1000).toFixed(2)} km/s</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">
                {body.category === 'black_hole'
                  ? '吸积活跃度'
                  : body.category === 'star'
                    ? '辐射光度'
                    : '平均密度'}
              </div>
              <div className="stat-value mono">
                {body.category === 'black_hole'
                  ? `${Math.round(body.accretionFlare * 100)}%`
                  : body.category === 'star'
                    ? `${(body.luminosity / L_SUN).toFixed(2)} L☉`
                    : `${densityGCm3 > 1000 ? densityGCm3.toExponential(1) : densityGCm3.toFixed(2)} g/cm³`}
              </div>
            </div>
            <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
              <div className="stat-label">
                {body.category === 'black_hole'
                  ? '事件视界状态'
                  : `表面温度 ${autoThermo && body.category !== 'star' && body.category !== 'neutron_star' ? `（辐射平衡 ≈ ${Math.round(body.equilibriumTemp)} K）` : ''}`}
              </div>
              <div className="stat-value mono">
                {body.category === 'black_hole'
                  ? '引力奇点 · 相对论吸积盘'
                  : `${Math.round(body.temperature)} K (${Math.round(tempC)}°C)`}
              </div>
            </div>
            {body.distanceToPrimaryAU !== null && (
              <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                <div className="stat-label">距主引力源（{body.primaryName}）</div>
                <div className="stat-value mono">
                  {body.distanceToPrimaryAU < 0.05
                    ? `${Math.round(body.distanceToPrimaryAU * 1.496e8).toLocaleString()} km`
                    : `${body.distanceToPrimaryAU.toFixed(3)} AU`}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Spacecraft Orbital Mechanics & Maneuver Planner */}
        {body.category === 'spacecraft' && body.propulsion && (() => {
          const prop = body.propulsion;
          const elem = spacecraftHud?.elements;
          const activeNode =
            maneuverNodes.find((n) => n.spacecraftId === body.id && n.state !== 'done') ?? null;
          const targetCandidates = bodies.filter(
            (b) => b.id !== body.id && b.category !== 'spacecraft' && !b.galaxyType && !b.nebulaType
          );
          const curTarget = targetCandidates.find((b) => b.id === spacecraftTargetId) ?? null;
          const timeOffsetMax = elem?.orbitalPeriodSec
            ? Math.max(1800, Math.round(elem.orbitalPeriodSec * 1.2))
            : 2 * DAY;
          const maxSliderDv = prop.ispSec > 1000 ? 6000 : 4500;

          const padAxes: { axis: ManualThrustAxis; label: string }[] = [
            { axis: 'prograde', label: '顺行 (I)' },
            { axis: 'retrograde', label: '逆行 (K)' },
            { axis: 'normal', label: '法向+ (J)' },
            { axis: 'antinormal', label: '法向- (L)' },
            { axis: 'radial_out', label: '径向外 (U)' },
            { axis: 'radial_in', label: '径向内 (O)' },
          ];

          return (
            <div className="control-section maneuver-section">
              <div className="section-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>🚀 轨道力学与机动规划器</span>
                <span className="mono" style={{ color: '#63e8ff', fontSize: 10.5 }}>
                  推进剂 {Math.round(spacecraftHud?.fuelPct ?? 100)}%
                </span>
              </div>

              {/* Top always-visible quick view & flight workflow buttons */}
              <div className="btn-row">
                <button
                  type="button"
                  className="hud-btn"
                  style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                  onClick={focusSpacecraftCloseUp}
                >
                  <Eye size={12} />
                  近看飞船
                </button>
                <button
                  type="button"
                  className="hud-btn"
                  style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                  onClick={focusMissionOverview}
                >
                  <MapIcon size={12} />
                  全景轨道
                </button>
              </div>

              {curTarget && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {!activeNode ? (
                    <button
                      type="button"
                      className="hud-btn active"
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={() => generateReferenceTransferNode(body.id)}
                      title="根据当前轨道与霍曼/多体引力窗口自动求解精准参考变轨节点"
                    >
                      <Target size={13} />
                      一键生成转移参考节点
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`hud-btn ${activeNode.autoExecute ? 'amber active' : 'active'}`}
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={() => executeManeuverNodeAuto(activeNode.id)}
                    >
                      <Flame size={13} />
                      {activeNode.state === 'burning'
                        ? `自动点火中 · 剩余 ${Math.round(activeNode.remainingDv)} m/s（点击中止）`
                        : activeNode.state === 'warping'
                          ? '正在加速接近节点…（点击取消）'
                          : '加速至节点并自动点火'}
                    </button>
                  )}

                  <button
                    type="button"
                    className={`hud-btn ${soiWarpActive ? 'amber active' : ''}`}
                    style={{ width: '100%', justifyContent: 'center', fontSize: 11.5 }}
                    onClick={() => warpSpacecraftToTargetSoi(body.id)}
                  >
                    <FastForward size={13} />
                    {soiWarpActive ? '停止快进目标 SOI' : '快进至目标引力区 (SOI)'}
                  </button>
                </div>
              )}

              {elem && (
                <div className="stat-grid">
                  <div className="stat-card">
                    <div className="stat-label">主引力源 (SOI)</div>
                    <div className="stat-value" style={{ fontSize: 11.5 }}>{elem.primaryName}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">偏心率 / 倾角</div>
                    <div className="stat-value mono" style={{ fontSize: 11.5 }}>
                      e={elem.eccentricity.toFixed(3)} · {elem.inclinationDeg.toFixed(1)}°
                    </div>
                  </div>
                </div>
              )}

              <div className="exact-row" style={{ marginTop: 2 }}>
                <span className="exact-label">目标天体</span>
                <select
                  className="hud-select"
                  style={{ flex: 1, minWidth: 0, height: 28, fontSize: 11.5 }}
                  value={curTarget?.id ?? ''}
                  onChange={(e) => setSpacecraftTarget(e.target.value || null)}
                >
                  <option value="">无（仅当前轨道）</option>
                  {targetCandidates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              {curTarget && (
                <div className="maneuver-window-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>目标交会 / 相位窗口</span>
                    <span
                      className="mono"
                      style={{
                        color: orbitForecastSummary?.transferWindowReady ? '#48f5a8' : '#ffd166',
                        fontWeight: 600,
                      }}
                    >
                      {orbitForecastSummary?.phaseAngleDeg !== null &&
                      orbitForecastSummary?.phaseAngleDeg !== undefined
                        ? `相位 ${orbitForecastSummary.phaseAngleDeg.toFixed(1)}°${
                            orbitForecastSummary.idealPhaseAngleDeg !== null
                              ? ` (理想 ${orbitForecastSummary.idealPhaseAngleDeg.toFixed(1)}°)`
                              : ''
                          }`
                        : orbitForecastSummary?.transferWindowReady
                          ? '到达捕获窗口'
                          : '引力影响区分析'}
                    </span>
                  </div>
                  {orbitForecastSummary?.closestApproach && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                      <span style={{ color: 'var(--text-secondary)' }}>预测最近交会 (CA)</span>
                      <span
                        className="mono"
                        style={{
                          color: orbitForecastSummary.closestApproach.entersSoi ? '#48f5a8' : '#ffb86b',
                        }}
                      >
                        {formatOrbitAlt(orbitForecastSummary.closestApproach.altitudeM)}
                        {orbitForecastSummary.closestApproach.entersSoi ? ' · 进入 SOI!' : ''}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {activeNode && (
                <div className="maneuver-window-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, color: '#ffcf70' }}>
                      机动节点 · 总 Δv {Math.round(activeNode.totalDv).toLocaleString()} m/s
                    </span>
                    <button
                      className="hud-btn danger icon-only"
                      style={{ width: 22, height: 22 }}
                      onClick={() => removeManeuverNode(activeNode.id)}
                      title="删除机动节点"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>

                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
                    点火倒计时 T-
                    {Math.max(0, Math.round(activeNode.execSimTime - simTime)).toLocaleString()}s · 预计燃烧{' '}
                    {activeNode.burnDurationSec.toFixed(0)}s
                  </div>

                  <div className="slider-row">
                    <div className="slider-header">
                      <span>节点位置提前/延后</span>
                      <span className="mono">
                        +{Math.max(10, Math.round(activeNode.execSimTime - simTime))}s
                      </span>
                    </div>
                    <input
                      type="range"
                      className="cosmos-slider"
                      min={15}
                      max={timeOffsetMax}
                      step={Math.max(10, Math.round(timeOffsetMax / 180))}
                      disabled={activeNode.state === 'burning'}
                      value={Math.min(timeOffsetMax, Math.max(15, activeNode.execSimTime - simTime))}
                      onChange={(e) =>
                        updateManeuverNode(activeNode.id, {
                          execSimTime: simTime + parseFloat(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="slider-row">
                    <div className="slider-header">
                      <span>顺行 / 逆行 (Δv)</span>
                      <span className="mono" style={{ color: '#48f5a8' }}>
                        {activeNode.prograde >= 0 ? '+' : ''}
                        {Math.round(activeNode.prograde)} m/s
                      </span>
                    </div>
                    <input
                      type="range"
                      className="cosmos-slider"
                      min={-maxSliderDv}
                      max={maxSliderDv}
                      step={10}
                      disabled={activeNode.state === 'burning'}
                      value={Math.max(-maxSliderDv, Math.min(maxSliderDv, activeNode.prograde))}
                      onChange={(e) =>
                        updateManeuverNode(activeNode.id, { prograde: parseFloat(e.target.value) })
                      }
                    />
                  </div>
                </div>
              )}

              {/* Collapsible Advanced / Pro Manual Controls */}
              <button
                type="button"
                className="hud-btn inspector-advanced-toggle"
                onClick={() => setAdvancedSpacecraftOpen((v) => !v)}
              >
                <span>⚙️ 专业手动微调（高级）</span>
                {advancedSpacecraftOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>

              {advancedSpacecraftOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {!activeNode && (
                    <button
                      type="button"
                      className="hud-btn"
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={() => createManeuverNode(body.id, Math.min(900, timeOffsetMax * 0.25))}
                    >
                      <Plus size={13} />
                      在前方轨道添加自定义机动节点
                    </button>
                  )}

                  {activeNode && (
                    <div className="maneuver-window-card">
                      <div className="slider-row">
                        <div className="slider-header">
                          <span>法向变轨 (Normal)</span>
                          <span className="mono" style={{ color: '#c58aff' }}>
                            {activeNode.normal >= 0 ? '+' : ''}
                            {Math.round(activeNode.normal)} m/s
                          </span>
                        </div>
                        <input
                          type="range"
                          className="cosmos-slider"
                          min={-1500}
                          max={1500}
                          step={10}
                          disabled={activeNode.state === 'burning'}
                          value={Math.max(-1500, Math.min(1500, activeNode.normal))}
                          onChange={(e) =>
                            updateManeuverNode(activeNode.id, { normal: parseFloat(e.target.value) })
                          }
                        />
                      </div>

                      <div className="slider-row">
                        <div className="slider-header">
                          <span>径向调整 (Radial)</span>
                          <span className="mono" style={{ color: '#5ce1ff' }}>
                            {activeNode.radial >= 0 ? '+' : ''}
                            {Math.round(activeNode.radial)} m/s
                          </span>
                        </div>
                        <input
                          type="range"
                          className="cosmos-slider"
                          min={-1500}
                          max={1500}
                          step={10}
                          disabled={activeNode.state === 'burning'}
                          value={Math.max(-1500, Math.min(1500, activeNode.radial))}
                          onChange={(e) =>
                            updateManeuverNode(activeNode.id, { radial: parseFloat(e.target.value) })
                          }
                        />
                      </div>
                    </div>
                  )}

                  <div className="section-title" style={{ marginTop: 2 }}>
                    手动姿态微调推力（按住喷射）
                  </div>
                  <div className="maneuver-pad-grid">
                    {padAxes.map((item) => {
                      const active = prop.manualAxis === item.axis;
                      return (
                        <button
                          key={item.axis}
                          className={`hud-btn maneuver-pad-btn ${active ? 'amber active' : ''}`}
                          onPointerDown={() => setSpacecraftManualThrust(body.id, item.axis)}
                          onPointerUp={() => setSpacecraftManualThrust(body.id, null)}
                          onPointerLeave={() => {
                            if (prop.manualAxis === item.axis) setSpacecraftManualThrust(body.id, null);
                          }}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Mass & Radius Exact Editor */}
        {!body.galaxyType && !body.isWormhole && body.category !== 'spacecraft' && (
        <>
        <div className="control-section">
          <div className="section-title">质量与尺寸（精确编辑）</div>
          <div className="btn-row">
            <button className="hud-btn" onClick={() => scaleBodyMass(body.id, 0.5)}>
              ×0.5
            </button>
            <button className="hud-btn" onClick={() => scaleBodyMass(body.id, 0.8)}>
              ×0.8
            </button>
            <button className="hud-btn" onClick={() => scaleBodyMass(body.id, 1.25)}>
              ×1.25
            </button>
            <button className="hud-btn" onClick={() => scaleBodyMass(body.id, 2.0)}>
              ×2.0
            </button>
          </div>

          <div className="exact-row">
            <span className="exact-label">质量 ({massUnit.label})</span>
            <input
              className="hud-input mono"
              value={massInput}
              onChange={(e) => setMassInput(e.target.value)}
              onBlur={commitMass}
              onKeyDown={(e) => e.key === 'Enter' && commitMass()}
            />
          </div>

          {body.category !== 'black_hole' && (
            <div className="exact-row">
              <span className="exact-label">半径 ({radiusUnit.label})</span>
              <input
                className="hud-input mono"
                value={radiusInput}
                onChange={(e) => setRadiusInput(e.target.value)}
                onBlur={commitRadius}
                onKeyDown={(e) => e.key === 'Enter' && commitRadius()}
              />
            </div>
          )}
        </div>

        {/* Kinematics & Spin */}
        <div className="control-section">
          <div className="section-title">轨道速度与自转</div>
          <div className="btn-row">
            <button
              className="hud-btn active"
              onClick={() => stabilizeBodyOrbit(body.id)}
              title="将当前天体速度自动校准为环绕主引力源的稳定圆轨道"
            >
              自动入轨
            </button>
            <button className="hud-btn" onClick={() => scaleBodyVelocity(body.id, 0)}>
              归零制动
            </button>
            <button className="hud-btn" onClick={() => scaleBodyVelocity(body.id, 0.85)}>
              -15%
            </button>
            <button className="hud-btn" onClick={() => scaleBodyVelocity(body.id, 1.15)}>
              +15%
            </button>
          </div>

          <div className="exact-row">
            <span className="exact-label">速度 (km/s)</span>
            <input
              className="hud-input mono"
              value={speedInput}
              onChange={(e) => setSpeedInput(e.target.value)}
              onBlur={commitSpeed}
              onKeyDown={(e) => e.key === 'Enter' && commitSpeed()}
            />
          </div>

          <div className="slider-row">
            <div className="slider-header">
              <span>自转轴倾角</span>
              <span className="mono">{Math.round(body.axialTiltDeg)}°</span>
            </div>
            <input
              type="range"
              className="cosmos-slider"
              min={0}
              max={180}
              step={1}
              value={Math.min(180, Math.max(0, body.axialTiltDeg))}
              onChange={(e) =>
                updateBodyProps(body.id, { axialTiltDeg: parseFloat(e.target.value) })
              }
            />
          </div>

          {body.category !== 'black_hole' && body.category !== 'neutron_star' && (
            <div className="slider-row">
              <div className="slider-header">
                <span>自转周期</span>
                <span className="mono">{rotHours.toFixed(1)} 小时</span>
              </div>
              <input
                type="range"
                className="cosmos-slider"
                min={2}
                max={720}
                step={1}
                value={Math.min(720, Math.max(2, rotHours))}
                onChange={(e) =>
                  updateBodyProps(body.id, { rotationHours: parseFloat(e.target.value) })
                }
              />
            </div>
          )}
        </div>

        {/* Thermodynamics & Surface Climate */}
        {body.category !== 'black_hole' && body.category !== 'neutron_star' && (
          <div className="control-section">
            <div className="section-title">热力学与气候演化</div>

            <div className="slider-row">
              <div className="slider-header">
                <span>当前温度</span>
                <span className="mono">{Math.round(body.temperature)} K</span>
              </div>
              <input
                type="range"
                className="cosmos-slider"
                min={body.category === 'star' ? 2400 : 40}
                max={body.category === 'star' ? 32000 : 2200}
                step={body.category === 'star' ? 100 : 10}
                value={Math.min(body.category === 'star' ? 32000 : 2200, body.temperature)}
                onChange={(e) =>
                  updateBodyProps(body.id, { temperature: parseFloat(e.target.value) })
                }
              />
            </div>

            {body.category !== 'star' && (
              <>
                <div className="slider-row">
                  <div className="slider-header">
                    <span>反照率 (Albedo)</span>
                    <span className="mono">{body.albedo.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    className="cosmos-slider"
                    min={0.02}
                    max={0.9}
                    step={0.01}
                    value={body.albedo}
                    onChange={(e) =>
                      updateBodyProps(body.id, { albedo: parseFloat(e.target.value) })
                    }
                  />
                </div>

                <div className="slider-row">
                  <div className="slider-header">
                    <span>温室效应</span>
                    <span className="mono">{body.greenhouse.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    className="cosmos-slider"
                    min={0}
                    max={2.6}
                    step={0.05}
                    value={body.greenhouse}
                    onChange={(e) =>
                      updateBodyProps(body.id, { greenhouse: parseFloat(e.target.value) })
                    }
                  />
                </div>
              </>
            )}

            {body.category === 'rocky' && (
              <>
                <div className="slider-row">
                  <div className="slider-header">
                    <span>液态水覆盖率</span>
                    <span className="mono">{Math.round(body.waterFraction * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    className="cosmos-slider"
                    min={0}
                    max={0.95}
                    step={0.01}
                    value={body.waterFraction}
                    onChange={(e) =>
                      updateBodyProps(body.id, { waterFraction: parseFloat(e.target.value) })
                    }
                  />
                </div>

                <div className="slider-row">
                  <div className="slider-header">
                    <span>大气层厚度</span>
                    <span className="mono">{body.atmosphereDensity.toFixed(2)} atm</span>
                  </div>
                  <input
                    type="range"
                    className="cosmos-slider"
                    min={0}
                    max={2}
                    step={0.05}
                    value={body.atmosphereDensity}
                    onChange={(e) =>
                      updateBodyProps(body.id, {
                        atmosphereDensity: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                {(body.name.includes('地球') || body.auroraIntensity !== undefined) && (() => {
                  const auroraVal = body.auroraIntensity ?? 0.78;
                  const kp = Math.min(9, Math.round(auroraVal * 6));
                  const kpLabel =
                    kp === 0
                      ? '平静'
                      : kp <= 4
                        ? '活跃'
                        : kp <= 6
                          ? 'G2 地磁暴'
                          : kp <= 8
                            ? 'G4 强地磁暴'
                            : 'G5 超级极光暴';
                  return (
                    <div className="slider-row" style={{ marginTop: 6 }}>
                      <div className="slider-header">
                        <span>南北极光 · 地磁暴</span>
                        <span className="mono" style={{ color: '#4ff2a6' }}>
                          Kp {kp} · {kpLabel}
                        </span>
                      </div>
                      <input
                        type="range"
                        className="cosmos-slider"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={auroraVal}
                        onChange={(e) =>
                          updateBodyProps(body.id, {
                            auroraIntensity: parseFloat(e.target.value),
                          })
                        }
                      />
                      <button
                        className="hud-btn"
                        style={{
                          marginTop: 6,
                          width: '100%',
                          justifyContent: 'center',
                          borderColor:
                            auroraVal >= 1.35 ? 'rgba(79, 242, 166, 0.7)' : undefined,
                          color: auroraVal >= 1.35 ? '#66ffbd' : undefined,
                        }}
                        onClick={() =>
                          updateBodyProps(body.id, {
                            auroraIntensity: auroraVal >= 1.35 ? 0.78 : 1.5,
                          })
                        }
                        title="模拟太阳日冕物质抛射 (CME) 冲击地球磁层，激发出扩张至中纬度的 G5 级红绿极光幕帘"
                      >
                        <Sparkles size={13} />
                        {auroraVal >= 1.35 ? '恢复常态极光 (Kp 5)' : '触发 G5 级极光大爆发 (Kp 9)'}
                      </button>
                    </div>
                  );
                })()}

                {body.name.includes('地球') && (
                  <div className="live-earth-section">
                    <div className="section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>🌐 实时地球气象系统</span>
                      {liveEarthConfig.active && (() => {
                        const now = new Date();
                        const hh = String(now.getHours()).padStart(2, '0');
                        const mm = String(now.getMinutes()).padStart(2, '0');
                        const offsetMin = -now.getTimezoneOffset();
                        const sign = offsetMin >= 0 ? '+' : '-';
                        const absMin = Math.abs(offsetMin);
                        const offH = Math.floor(absMin / 60);
                        const offM = absMin % 60;
                        const tzTag =
                          offsetMin === 0
                            ? 'UTC'
                            : offM === 0
                              ? `UTC${sign}${offH}`
                              : `UTC${sign}${offH}:${String(offM).padStart(2, '0')}`;
                        const utcStr = now.toISOString().slice(11, 16);
                        return (
                          <span
                            className="mono"
                            style={{ fontSize: 10, color: '#5ce1ff' }}
                            title={`实时本地时间（对应协调世界时 ${utcStr} UTC）`}
                          >
                            {hh}:{mm} {tzTag}
                          </span>
                        );
                      })()}
                    </div>

                    <div className="btn-row" style={{ marginBottom: liveEarthConfig.active ? 8 : 0 }}>
                      <button
                        className={`hud-btn ${liveEarthConfig.active ? 'active' : ''}`}
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={() => setLiveEarthActive(!liveEarthConfig.active)}
                        title="接入全球实况云系 (ECMWF/GFS)、IMERG 30m 降水雷达、NOAA 实时极光、EONET 活跃灾害追踪与点击查当地天气"
                      >
                        <Globe size={13} />
                        {liveEarthConfig.active ? '实时气象运行中' : '开启实时地球气象'}
                      </button>
                      {liveEarthConfig.active && (
                        <button
                          className="hud-btn icon-only"
                          style={{ flex: '0 0 32px' }}
                          onClick={() => void refreshLiveEarthData(true)}
                          disabled={liveEarthTelemetry.loading}
                          title="立即强制刷新卫星云图、降水与空间天气数据"
                        >
                          <RefreshCw
                            size={13}
                            className={liveEarthTelemetry.loading ? 'spin-icon' : ''}
                          />
                        </button>
                      )}
                    </div>

                    {liveEarthConfig.active && (
                      <>
                        <div className="live-source-tabs" role="tablist" aria-label="云图数据源切换">
                          {(
                            [
                              {
                                id: 'ecmwf',
                                label: 'ECMWF 模型',
                                tip: 'Open-Meteo 全球 10° 三层物理模型云量（无死角 · ~15分钟延迟）',
                              },
                              {
                                id: 'geo_sat',
                                label: '向日葵/GOES',
                                tip: 'NASA GIBS 向日葵9号+GOES-West/East 白昼 1km 可见光 + 夜间 Band 13 红外实拍融合 · 欧非高纬 ECMWF 补盲',
                              },
                              {
                                id: 'geo_sat_ir',
                                label: '卫星红外 IR',
                                tip: 'Band 13 红外云顶亮温伪彩，高亮台风与强对流冷云顶',
                              },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              role="tab"
                              aria-selected={liveEarthConfig.cloudSource === opt.id}
                              className={`live-source-tab ${liveEarthConfig.cloudSource === opt.id ? 'active' : ''}`}
                              onClick={() =>
                                updateLiveEarthConfig({ cloudSource: opt.id as LiveEarthCloudSource })
                              }
                              title={opt.tip}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="live-source-note">
                          {liveEarthConfig.cloudSource === 'ecmwf' &&
                            '全球 10° 三层模型云量 · 延迟最低，欧非与极区全覆盖'}
                          {liveEarthConfig.cloudSource === 'geo_sat' &&
                            '向日葵/GOES 白昼可见光 + 夜间红外实拍融合 · 欧非高纬 ECMWF 补盲'}
                          {liveEarthConfig.cloudSource === 'geo_sat_ir' &&
                            'Band 13 红外亮温伪彩 · 蓝青黄红高亮深对流与台风眼区'}
                        </div>

                        <div className="live-source-ledger">
                          {liveEarthConfig.cloudSource === 'ecmwf' ? (
                            <div
                              className="live-source-row"
                              title="Open-Meteo ECMWF/GFS 全球 10° 实时网格（总/低/中/高云量）"
                            >
                              <span className="live-source-name">☁️ 云图 · ECMWF 10°</span>
                              <span
                                className={`live-source-time mono ${
                                  liveEarthTelemetry.cloudsStatus === 'live'
                                    ? 'is-live'
                                    : liveEarthTelemetry.cloudsStatus === 'offline'
                                      ? 'is-off'
                                      : ''
                                }`}
                              >
                                {liveEarthTelemetry.loading &&
                                liveEarthTelemetry.cloudsStatus === 'idle'
                                  ? '拉取中…'
                                  : liveEarthTelemetry.cloudsStatus === 'offline'
                                    ? '离线回退'
                                    : formatTimestampAndAge(
                                        liveEarthTelemetry.ecmwfObservedAt,
                                        '约15分钟内'
                                      )}
                              </span>
                            </div>
                          ) : (
                            <div
                              className="live-source-row"
                              title="NASA GIBS Himawari-9 + GOES-West/East Band 13 + ECMWF 10° 补盲"
                            >
                              <span className="live-source-name">🛰️ 云图 · 向日葵/GOES</span>
                              <span
                                className={`live-source-time mono ${
                                  liveEarthTelemetry.geoSatStatus === 'live'
                                    ? 'is-live'
                                    : liveEarthTelemetry.geoSatStatus === 'offline'
                                      ? 'is-off'
                                      : ''
                                }`}
                              >
                                {liveEarthTelemetry.loading &&
                                liveEarthTelemetry.geoSatStatus === 'idle'
                                  ? '拉取中…'
                                  : liveEarthTelemetry.geoSatStatus === 'offline'
                                    ? '已回退模型'
                                    : formatTimestampAndAge(
                                        liveEarthTelemetry.geoSatObservedAt,
                                        '约1.5小时前'
                                      )}
                              </span>
                            </div>
                          )}

                          <div
                            className="live-source-row"
                            title="NASA GPM IMERG 30分钟降水反演（卫星反演固有延迟约4-6小时）"
                          >
                            <span className="live-source-name">🌧️ 降水 · GPM IMERG</span>
                            <span
                              className={`live-source-time mono ${
                                liveEarthTelemetry.precipStatus === 'live'
                                  ? 'is-live'
                                  : liveEarthTelemetry.precipStatus === 'offline'
                                    ? 'is-off'
                                    : ''
                              }`}
                            >
                              {liveEarthTelemetry.precipStatus === 'live'
                                ? formatTimestampAndAge(
                                    liveEarthTelemetry.precipObservedAt,
                                    '约4-6小时前'
                                  )
                                : liveEarthTelemetry.precipStatus === 'offline'
                                  ? '离线'
                                  : '同步中…'}
                            </span>
                          </div>

                          <div
                            className="live-source-row"
                            title="NOAA SWPC 行星 Kp 地磁指数 + OVATION 极光卵模型"
                          >
                            <span className="live-source-name">
                              🌌 地磁 · NOAA
                              {liveEarthTelemetry.kpIndex !== null
                                ? ` Kp ${liveEarthTelemetry.kpIndex.toFixed(1)}`
                                : ''}
                            </span>
                            <span
                              className={`live-source-time mono ${
                                liveEarthTelemetry.spaceWeatherStatus === 'live' ? 'is-live' : ''
                              }`}
                            >
                              {liveEarthTelemetry.spaceWeatherStatus === 'live'
                                ? formatTimestampAndAge(
                                    liveEarthTelemetry.kpObservedAt ??
                                      liveEarthTelemetry.ovationTime,
                                    '实时同步'
                                  )
                                : liveEarthTelemetry.spaceWeatherStatus === 'offline'
                                  ? '离线'
                                  : '同步中…'}
                            </span>
                          </div>

                          <div
                            className="live-source-row"
                            title="NASA EONET v3 全球气旋、野火、火山活动实时追踪"
                          >
                            <span className="live-source-name">
                              🌋 灾害 · EONET ({liveEarthTelemetry.eventCount}处)
                            </span>
                            <span
                              className={`live-source-time mono ${
                                liveEarthTelemetry.eventsStatus === 'live' ? 'is-live' : ''
                              }`}
                            >
                              {liveEarthTelemetry.eventsStatus === 'live'
                                ? formatTimestampAndAge(
                                    liveEarthTelemetry.eventsLatestAt,
                                    '实时追踪'
                                  )
                                : liveEarthTelemetry.eventsStatus === 'offline'
                                  ? '离线'
                                  : '同步中…'}
                            </span>
                          </div>

                          <div
                            className="live-source-row"
                            title="Open-Meteo ECMWF 全球 10 米风矢量网格平流流线"
                          >
                            <span className="live-source-name">🌬️ 风场 · Open-Meteo 10m</span>
                            <span
                              className={`live-source-time mono ${
                                liveEarthTelemetry.windStatus === 'live' ? 'is-live' : ''
                              }`}
                            >
                              {liveEarthTelemetry.windStatus === 'live'
                                ? formatTimestampAndAge(
                                    liveEarthTelemetry.ecmwfObservedAt,
                                    '风场已同步'
                                  )
                                : liveEarthTelemetry.windStatus === 'offline'
                                  ? '离线'
                                  : '同步中…'}
                            </span>
                          </div>

                          <div
                            className="live-source-row"
                            title="CelesTrak NORAD OMM 在轨空间站与望远镜星历外推"
                          >
                            <span className="live-source-name">
                              🛰️ 轨控 · CelesTrak ({liveEarthTelemetry.satelliteCount}星)
                            </span>
                            <span
                              className={`live-source-time mono ${
                                liveEarthTelemetry.satellitesStatus === 'live' ||
                                liveEarthTelemetry.satellitesStatus === 'fallback'
                                  ? 'is-live'
                                  : ''
                              }`}
                            >
                              {liveEarthTelemetry.satellitesStatus === 'live'
                                ? formatTimestampAndAge(
                                    liveEarthTelemetry.satellitesUpdatedAt,
                                    '实时星历'
                                  )
                                : liveEarthTelemetry.satellitesStatus === 'fallback'
                                  ? '内置星历'
                                  : liveEarthTelemetry.satellitesStatus === 'offline'
                                    ? '离线'
                                    : '同步中…'}
                            </span>
                          </div>

                          <div
                            className="live-source-row"
                            title="USGS 最近 24 小时全球 M2.5+ 地震实时震源信息"
                          >
                            <span className="live-source-name">
                              🌊 地震 · USGS M2.5+ ({liveEarthTelemetry.quakeCount}次)
                            </span>
                            <span
                              className={`live-source-time mono ${
                                liveEarthTelemetry.quakesStatus === 'live' ? 'is-live' : ''
                              }`}
                            >
                              {liveEarthTelemetry.quakesStatus === 'live'
                                ? formatTimestampAndAge(
                                    liveEarthTelemetry.quakesLatestAt,
                                    '24h 实时'
                                  )
                                : liveEarthTelemetry.quakesStatus === 'offline'
                                  ? '离线'
                                  : '同步中…'}
                            </span>
                          </div>
                        </div>

                        <div className="live-earth-toggles">
                          <button
                            className={`hud-btn ${liveEarthConfig.utcSync ? 'active' : ''}`}
                            style={{ fontSize: 11, justifyContent: 'center', height: 27 }}
                            onClick={() =>
                              updateLiveEarthConfig({ utcSync: !liveEarthConfig.utcSync })
                            }
                            title="使地球自转与 23.44° 倾角精确同步此时现实全球昼夜晨昏线"
                          >
                            真实昼夜同步
                          </button>
                          <button
                            className={`hud-btn ${liveEarthConfig.showPrecipRadar ? 'active' : ''}`}
                            style={{ fontSize: 11, justifyContent: 'center', height: 27 }}
                            onClick={() =>
                              updateLiveEarthConfig({
                                showPrecipRadar: !liveEarthConfig.showPrecipRadar,
                              })
                            }
                            title="在地球云层上方叠加 NASA GPM IMERG 30 分钟降水雷达图"
                          >
                            <CloudRain size={12} />
                            降水雷达层
                          </button>
                          <button
                            className={`hud-btn ${liveEarthConfig.showEvents ? 'active' : ''}`}
                            style={{ fontSize: 11, justifyContent: 'center', height: 27 }}
                            onClick={() =>
                              updateLiveEarthConfig({ showEvents: !liveEarthConfig.showEvents })
                            }
                            title="在地球 3D 表面标注活跃热带气旋、火山与野火"
                          >
                            气旋/火山标点
                          </button>
                          <button
                            className={`hud-btn ${liveEarthConfig.lightningEnabled ? 'active' : ''}`}
                            style={{ fontSize: 11, justifyContent: 'center', height: 27 }}
                            onClick={() =>
                              updateLiveEarthConfig({
                                lightningEnabled: !liveEarthConfig.lightningEnabled,
                              })
                            }
                            title="在夜半球强对流风暴区闪烁蓝白雷暴闪电"
                          >
                            <Zap size={12} />
                            夜侧雷暴闪电
                          </button>
                          <button
                            className={`hud-btn ${liveEarthConfig.showWindStreams ? 'active' : ''}`}
                            style={{ fontSize: 11, justifyContent: 'center', height: 27 }}
                            onClick={() =>
                              updateLiveEarthConfig({
                                showWindStreams: !liveEarthConfig.showWindStreams,
                              })
                            }
                            title="按 ECMWF 实况风矢量平流绘制全球高空/近地面风场流线"
                          >
                            <Wind size={12} />
                            全球风场流线
                          </button>
                          <button
                            className={`hud-btn ${liveEarthConfig.showSatellites ? 'active' : ''}`}
                            style={{ fontSize: 11, justifyContent: 'center', height: 27 }}
                            onClick={() =>
                              updateLiveEarthConfig({
                                showSatellites: !liveEarthConfig.showSatellites,
                              })
                            }
                            title="显示 ISS、中国天宫空间站与哈勃望远镜实时在轨 3D 轨迹"
                          >
                            <Orbit size={12} />
                            空间站轨迹
                          </button>
                          <button
                            className={`hud-btn ${liveEarthConfig.showQuakes ? 'active' : ''}`}
                            style={{ fontSize: 11, justifyContent: 'center', height: 27 }}
                            onClick={() =>
                              updateLiveEarthConfig({ showQuakes: !liveEarthConfig.showQuakes })
                            }
                            title="在 3D 地球表面渲染 USGS 24 小时内 M2.5+ 地震 P/S 波扩散脉冲"
                          >
                            <Activity size={12} />
                            实时地震波
                          </button>
                        </div>

                        {liveEarthSatellites.length > 0 && (
                          <>
                            <div className="section-title" style={{ marginTop: 8, marginBottom: 4 }}>
                              近地空间站过境（ISS / 天宫 / 哈勃）
                            </div>
                            <div className="live-station-list">
                              {liveEarthSatellites.map((sat) => (
                                <div key={sat.noradId} className="live-station-row">
                                  <span
                                    className="live-station-name"
                                    title={`${sat.name} (NORAD ${sat.noradId})`}
                                  >
                                    <span
                                      className="live-station-dot"
                                      style={{ backgroundColor: sat.color }}
                                    />
                                    {sat.displayName}
                                  </span>
                                  <div className="live-station-actions">
                                    <button
                                      className="hud-btn live-station-btn"
                                      onClick={() => focusEarthSatellite(sat.noradId)}
                                      title={`将轨道视角对准 ${sat.displayName}`}
                                    >
                                      <Focus size={11} /> 聚焦
                                    </button>
                                    <button
                                      className="hud-btn live-station-btn"
                                      onClick={() => enterStationCupola(sat.noradId)}
                                      title={`进入 ${sat.displayName} 穹顶舷窗第一人称视角`}
                                    >
                                      <Eye size={11} /> 舷窗视角
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </>
                        )}

                        <div className="section-title" style={{ marginTop: 8, marginBottom: 4 }}>
                          城市、灾情与强震快查
                        </div>
                        <div className="live-city-row">
                          {LIVE_EARTH_QUICK_CITIES.map((city) => (
                            <button
                              key={city.id}
                              className="hud-btn live-city-chip"
                              onClick={() =>
                                focusAndProbeEarthLocation(city.lat, city.lon, city.name)
                              }
                            >
                              {city.name}
                            </button>
                          ))}
                        </div>

                        {liveEarthEvents.length > 0 && (
                          <div className="live-event-list">
                            {liveEarthEvents.slice(0, 3).map((ev) => {
                              const icon =
                                ev.category === 'severeStorms'
                                  ? '🌀'
                                  : ev.category === 'volcanoes'
                                    ? '🌋'
                                    : '🔥';
                              return (
                                <button
                                  key={ev.id}
                                  className="hud-btn live-event-jump"
                                  onClick={() =>
                                    focusAndProbeEarthLocation(ev.lat, ev.lon, ev.title, {
                                      title: ev.title,
                                      category: ev.category,
                                    })
                                  }
                                  title="定位至该事件并拉取当地实时天气"
                                >
                                  <span>{icon}</span>
                                  <span className="live-event-jump-name">{ev.title}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {liveEarthQuakes.length > 0 && (
                          <div className="live-event-list" style={{ marginTop: 4 }}>
                            {[...liveEarthQuakes]
                              .sort((a, b) => b.mag - a.mag)
                              .slice(0, 3)
                              .map((q) => (
                                <button
                                  key={q.id}
                                  className="hud-btn live-event-jump"
                                  onClick={() =>
                                    focusAndProbeEarthLocation(q.lat, q.lon, q.place, undefined, {
                                      mag: q.mag,
                                      depthKm: q.depthKm,
                                      place: q.place,
                                      timeIso: q.timeIso,
                                    })
                                  }
                                  title={`震源深度 ${q.depthKm.toFixed(1)} km — 点击定位震中并查看实时气象`}
                                >
                                  <span>🌊</span>
                                  <span className="live-event-jump-name">
                                    M{q.mag.toFixed(1)} · {q.place}
                                  </span>
                                </button>
                              ))}
                          </div>
                        )}

                        <div className="live-earth-tip">
                          提示：可直接点击 3D 地球表面查询天气，或点击空间站「舷窗视角」从在轨舱窗俯瞰地球
                        </div>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
        </>
        )}

        {/* Andromeda Galaxy (M31) & Satellites Observatory Panel */}
        {body.galaxyType && (() => {
          const dustVal = body.galaxyDustOpacity ?? 1.0;
          const specMode = body.galaxySpectrumMode ?? 'optical';
          const isM31 = body.galaxyType === 'andromeda';
          const isM32 = body.galaxyType === 'dwarf_elliptical_compact';
          return (
            <div className="control-section">
              <div className="section-title">
                {isM31 ? '仙女座星系观测台' : '矮椭圆伴星系观测档案'}
              </div>

              <div className="stat-grid" style={{ marginBottom: 8 }}>
                {isM31 ? (
                  <>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">观测几何与距离</div>
                      <div className="stat-value mono" style={{ fontSize: 11.5 }}>
                        距地球 254 万光年 (778 kpc) · 倾角 77° · PA 38°
                      </div>
                    </div>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">银心特征</div>
                      <div className="stat-value" style={{ fontSize: 11.5 }}>
                        P1/P2 双星核 · M31* ≈ 1.4×10⁸ M☉
                      </div>
                    </div>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">标志性结构</div>
                      <div className="stat-value" style={{ fontSize: 11.5 }}>
                        10 kpc 恒星形成环 · 巨星云 NGC 206 · 约 1 万亿颗恒星
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">形态分类</div>
                      <div className="stat-value" style={{ fontSize: 11.5 }}>
                        {isM32 ? 'cE2 致密椭圆星系 (NGC 221)' : 'dE5 pec 矮椭圆星系 (NGC 205)'}
                      </div>
                    </div>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">天体物理特征</div>
                      <div className="stat-value" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
                        {isM32
                          ? '核球恒星极度致密，外层包层疑在与 M31 的近距潮汐交汇中被剥离'
                          : '外包层柔和延展，核周保有微弱暗尘埃云团与年轻蓝星群，与 M31 存在潮汐互动'}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {isM31 ? (
                <>
                  <div className="section-title" style={{ marginTop: 8 }}>多波段观测</div>
                  <div className="btn-row" style={{ marginBottom: 8 }}>
                    <button
                      className={`hud-btn ${specMode === 'optical' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => updateBodyProps(body.id, { galaxySpectrumMode: 'optical' })}
                    >
                      光学实拍
                    </button>
                    <button
                      className={`hud-btn ${specMode === 'infrared' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => updateBodyProps(body.id, { galaxySpectrumMode: 'infrared' })}
                    >
                      红外尘埃环
                    </button>
                    <button
                      className={`hud-btn ${specMode === 'ultraviolet' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => updateBodyProps(body.id, { galaxySpectrumMode: 'ultraviolet' })}
                    >
                      紫外星环
                    </button>
                  </div>

                  <div className="slider-row">
                    <div className="slider-header">
                      <span>尘埃消光带浓度</span>
                      <span className="mono" style={{ color: '#e6b88a' }}>
                        {Math.round(dustVal * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      className="cosmos-slider"
                      min={0}
                      max={1.8}
                      step={0.05}
                      value={dustVal}
                      onChange={(e) =>
                        updateBodyProps(body.id, { galaxyDustOpacity: parseFloat(e.target.value) })
                      }
                    />
                  </div>

                  <div className="section-title" style={{ marginTop: 8 }}>天文快捷视角</div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 6,
                    }}
                  >
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setAndromedaViewPreset('earth')}
                    >
                      🔭 地球视角 (77°)
                    </button>
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setAndromedaViewPreset('face_on')}
                    >
                      🛸 俯视星系盘
                    </button>
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setAndromedaViewPreset('edge_on')}
                    >
                      🌌 侧视尘埃带
                    </button>
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setAndromedaViewPreset('core')}
                    >
                      🔬 深入双星核
                    </button>
                  </div>
                </>
              ) : (
                <button
                  className="hud-btn active"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => setAndromedaViewPreset('earth')}
                >
                  🔭 返回仙女座全貌 (77° 地球视角)
                </button>
              )}
            </div>
          );
        })()}

        {/* Pillars of Creation (M16) & NGC 6611 Ionizing Cluster Observatory */}
        {body.nebulaType && (() => {
          const isPillars = body.nebulaType === 'pillars_of_creation';
          const specMode = body.nebulaSpectrumMode ?? 'jwst_nircam';
          const irVal =
            body.nebulaIrPenetration ?? (specMode === 'hst_optical' ? 0.0 : 0.92);
          const densityVal = body.nebulaDensity ?? 1.0;

          return (
            <div className="control-section">
              <div className="section-title">
                {isPillars ? '鹰状星云 · 创生之柱观测台' : 'NGC 6611 幼年星团观测档案'}
              </div>

              <div className="stat-grid" style={{ marginBottom: 8 }}>
                {isPillars ? (
                  <>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">天体尺度与方位</div>
                      <div className="stat-value mono" style={{ fontSize: 11.5 }}>
                        距地球约 6,500 光年 (M16 巨蛇座) · 主柱跨高约 4–5 光年
                      </div>
                    </div>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">光致蒸发与恒星孕育</div>
                      <div className="stat-value" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
                        冷分子氢气与硅酸盐尘埃柱顶部包裹 EGGs 蒸发气态球，红宝石色原恒星与 HH 喷流正在其间诞生
                      </div>
                    </div>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">雕刻辐射源</div>
                      <div className="stat-value" style={{ fontSize: 11.5 }}>
                        外上侧 NGC 6611 幼年 O/B 星团强烈紫外电离风自左上方向下冲刷柱群
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">星团性质</div>
                      <div className="stat-value" style={{ fontSize: 11.5 }}>
                        年龄约 100–200 万年 · 富含 O4/O5/B 型极端大质量炽热恒星
                      </div>
                    </div>
                    <div className="stat-card" style={{ gridColumn: '1 / -1' }}>
                      <div className="stat-label">动力学效应</div>
                      <div className="stat-value" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
                        持续释放强紫外电离辐射与高速恒星风，吹散 M16 分子云并雕刻出创生之柱的三维手指状空腔
                      </div>
                    </div>
                  </>
                )}
              </div>

              {isPillars ? (
                <>
                  <div className="section-title" style={{ marginTop: 8 }}>多波段望远镜观测</div>
                  <div className="btn-row" style={{ marginBottom: 8 }}>
                    <button
                      className={`hud-btn ${specMode === 'hst_optical' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                      onClick={() =>
                        updateBodyProps(body.id, {
                          nebulaSpectrumMode: 'hst_optical',
                          nebulaIrPenetration: 0.0,
                        })
                      }
                    >
                      哈勃可见光 (HST)
                    </button>
                    <button
                      className={`hud-btn ${specMode === 'jwst_nircam' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                      onClick={() =>
                        updateBodyProps(body.id, {
                          nebulaSpectrumMode: 'jwst_nircam',
                          nebulaIrPenetration: 0.92,
                        })
                      }
                    >
                      韦伯近红外 (NIRCam)
                    </button>
                    <button
                      className={`hud-btn ${specMode === 'jwst_miri' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                      onClick={() =>
                        updateBodyProps(body.id, {
                          nebulaSpectrumMode: 'jwst_miri',
                          nebulaIrPenetration: 0.98,
                        })
                      }
                    >
                      韦伯中红外 (MIRI)
                    </button>
                  </div>

                  <div className="slider-row">
                    <div className="slider-header">
                      <span>红外尘埃穿透 (HST ⇄ JWST)</span>
                      <span className="mono" style={{ color: '#f3a36d' }}>
                        {Math.round(irVal * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      className="cosmos-slider"
                      min={0}
                      max={1}
                      step={0.02}
                      value={irVal}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        updateBodyProps(body.id, {
                          nebulaIrPenetration: v,
                          nebulaSpectrumMode: v >= 0.45 ? 'jwst_nircam' : 'hst_optical',
                        });
                      }}
                    />
                  </div>

                  <div className="slider-row">
                    <div className="slider-header">
                      <span>冷分子尘埃柱浓度</span>
                      <span className="mono" style={{ color: '#9cd2e6' }}>
                        {Math.round(densityVal * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      className="cosmos-slider"
                      min={0.4}
                      max={1.8}
                      step={0.05}
                      value={densityVal}
                      onChange={(e) =>
                        updateBodyProps(body.id, { nebulaDensity: parseFloat(e.target.value) })
                      }
                    />
                  </div>

                  <div className="section-title" style={{ marginTop: 8 }}>ESO MUSE 3D 快捷视角</div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 6,
                      marginBottom: 8,
                    }}
                  >
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setPillarsViewPreset('classic')}
                    >
                      🏛️ 哈勃/韦伯经典视角
                    </button>
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setPillarsViewPreset('canyon')}
                    >
                      🏜️ 柱间峡谷仰视
                    </button>
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setPillarsViewPreset('muse_side')}
                    >
                      📐 ESO MUSE 3D 侧视
                    </button>
                    <button
                      className="hud-btn"
                      style={{ justifyContent: 'center', fontSize: 11.5 }}
                      onClick={() => setPillarsViewPreset('tips')}
                    >
                      🌟 柱顶原恒星喷流
                    </button>
                  </div>

                  <button
                    className="hud-btn active"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => toggleFreeFlight()}
                  >
                    🛸 驾驶飞船穿越创生之柱 (F)
                  </button>
                </>
              ) : (
                <button
                  className="hud-btn active"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => setPillarsViewPreset('classic')}
                >
                  🏛️ 返回创生之柱全景
                </button>
              )}
            </div>
          );
        })()}

        {/* Gravitational Lensing Controls (Einstein Ring <-> 4-Image Einstein Cross) */}
        {body.isGravitationalLens && (() => {
          const shearVal = body.lensShear ?? 0;
          const modeLabel =
            shearVal < 0.05
              ? '完美爱因斯坦环'
              : shearVal < 0.16
                ? '椭圆透镜双弧'
                : '四重爱因斯坦十字';
          return (
            <div className="control-section">
              <div className="section-title">广义相对论引力透镜</div>
              <div className="slider-row">
                <div className="slider-header">
                  <span>四极剪切 / 椭率 (γ)</span>
                  <span className="mono" style={{ color: '#8ad8ff' }}>
                    {shearVal.toFixed(2)} · {modeLabel}
                  </span>
                </div>
                <input
                  type="range"
                  className="cosmos-slider"
                  min={0}
                  max={0.28}
                  step={0.01}
                  value={shearVal}
                  onChange={(e) =>
                    updateBodyProps(body.id, { lensShear: parseFloat(e.target.value) })
                  }
                />
              </div>
              <div className="btn-row" style={{ marginTop: 6 }}>
                <button
                  className={`hud-btn ${shearVal < 0.05 ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => updateBodyProps(body.id, { lensShear: 0.0 })}
                >
                  ⭕ 爱因斯坦环
                </button>
                <button
                  className={`hud-btn ${shearVal >= 0.18 ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => updateBodyProps(body.id, { lensShear: 0.24 })}
                >
                  ✚ 爱因斯坦十字
                </button>
              </div>
              <div style={{ fontSize: 11, opacity: 0.72, marginTop: 6, lineHeight: 1.45 }}>
                拖动鼠标环绕透镜可实时弯折背景星系弧；调节上方质量（×0.5 / ×2）可实时缩放爱因斯坦半径 θₑ ∝ √M。
              </div>
            </div>
          );
        })()}

        {/* Traversable Morris-Thorne Wormhole Portal Controls */}
        {body.isWormhole && (() => {
          const curDest = body.wormholeDestination ?? 'pillars_of_creation';
          const throatScale = body.wormholeThroatScale ?? 1.55;
          const throatLength = body.wormholeLength ?? 1.0;

          return (
            <div className="control-section">
              <div className="section-title">🌀 虫洞时空传送门控制台</div>

              <div className="section-title" style={{ marginTop: 4 }}>彼岸连接目标宇宙</div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 6,
                  marginBottom: 10,
                }}
              >
                {WORMHOLE_DESTINATIONS.map((dest) => (
                  <button
                    key={dest.id}
                    className={`hud-btn ${curDest === dest.id ? 'active' : ''}`}
                    style={{ justifyContent: 'center', fontSize: 11.5 }}
                    onClick={() => updateBodyProps(body.id, { wormholeDestination: dest.id })}
                  >
                    {`${dest.label.split(' ')[0]} ${dest.shortLabel}`}
                  </button>
                ))}
              </div>

              <div className="slider-row">
                <div className="slider-header">
                  <span>虫洞喉部半径 (b₀)</span>
                  <span className="mono" style={{ color: '#76dcff' }}>
                    {throatScale.toFixed(2)} rₛ
                  </span>
                </div>
                <input
                  type="range"
                  className="cosmos-slider"
                  min={0.9}
                  max={2.3}
                  step={0.05}
                  value={throatScale}
                  onChange={(e) =>
                    updateBodyProps(body.id, { wormholeThroatScale: parseFloat(e.target.value) })
                  }
                />
              </div>

              <div className="slider-row">
                <div className="slider-header">
                  <span>喉管长度与爱因斯坦环曲率 (a)</span>
                  <span className="mono" style={{ color: '#c89bff' }}>
                    {throatLength.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  className="cosmos-slider"
                  min={0.15}
                  max={2.8}
                  step={0.05}
                  value={throatLength}
                  onChange={(e) =>
                    updateBodyProps(body.id, { wormholeLength: parseFloat(e.target.value) })
                  }
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8 }}>
                <button
                  className="hud-btn wormhole-cta"
                  onClick={() => traverseWormhole(body.id)}
                >
                  <Rocket size={14} />
                  🚀 一键穿越虫洞
                </button>
                <button
                  className="hud-btn"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => toggleFreeFlight()}
                >
                  <Navigation size={13} />
                  🛸 驾驶飞船亲身穿喉 (F)
                </button>
              </div>

              <div style={{ fontSize: 11, opacity: 0.72, marginTop: 7, lineHeight: 1.45 }}>
                拖动鼠标可 360° 透视晶球彼岸星域；在飞船模式 (`F`) 中直接飞入喉部将自动触发时空跃迁并在抵达点生成双向返回星门。
              </div>
            </div>
          );
        })()}

        {/* Stellar Evolution / CME & Supernova Triggers */}
        {body.category === 'star' && (
          <div className="control-section">
            <div className="section-title">恒星高能与演化实验</div>
            {!body.isWhiteDwarf && (
              <div className="btn-row" style={{ marginBottom: 8 }}>
                <button
                  className="hud-btn"
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    borderColor: 'rgba(255, 168, 66, 0.55)',
                    color: '#ffbe6b',
                  }}
                  onClick={() => launchSolarCME(body.id, 'random')}
                  title="在太阳 ±34° 黑子活跃带随机经纬度触发日冕爆发（CME），同步掀起太阳海啸波纹与日珥喷涌"
                >
                  <Sparkles size={13} />
                  随机日冕爆发
                </button>
                <button
                  className="hud-btn"
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    borderColor: 'rgba(102, 200, 255, 0.48)',
                    color: '#88d6ff',
                  }}
                  onClick={() => launchSolarCME(body.id, 'target')}
                  title="朝地球/行星方向定向触发超级太阳风暴，实时观测地球磁层偏转与 G5 极光大爆发"
                >
                  定向冲击地球
                </button>
              </div>
            )}
            <button
              className="hud-btn supernova-btn"
              onClick={() => triggerBodySupernova(body.id)}
              title="立即引爆该恒星，质量 < 8 M☉ 将坍缩为中子星，≥ 8 M☉ 将坍缩为黑洞"
            >
              <Sparkles size={14} />
              触发超新星爆发（{body.mass >= 8 * M_SUN ? '坍缩为黑洞' : '坍缩为中子星'}）
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
