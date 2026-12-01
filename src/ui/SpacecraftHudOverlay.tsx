import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Circle,
  Compass,
  Eye,
  FastForward,
  Flame,
  Map as MapIcon,
  Orbit,
  Rocket,
  RotateCcw,
  Square,
  Zap,
} from 'lucide-react';
import { useCosmosStore } from '../store/useCosmosStore';
import { Vec3 } from '../types/cosmos';

function formatSpeed(ms: number): string {
  const abs = Math.abs(ms);
  if (abs >= 1000) return `${(ms / 1000).toFixed(2)} km/s`;
  return `${Math.round(ms)} m/s`;
}

function formatAlt(m: number): string {
  const km = m / 1000;
  if (Math.abs(km) >= 1_000_000) return `${(m / 1.495978707e11).toFixed(3)} AU`;
  if (Math.abs(km) >= 10_000) return `${(km / 1000).toFixed(1)}k km`;
  return `${Math.round(km).toLocaleString()} km`;
}

function projectNavballMarker(
  vec: Vec3 | null | undefined,
  thrust: Vec3 | null | undefined,
  cx: number,
  cy: number,
  radius: number
): { x: number; y: number; front: boolean } | null {
  if (!vec) return null;
  const px = vec.x;
  const py = vec.y;
  const pz = vec.z;
  const refZ = thrust ? px * thrust.x + py * thrust.y + pz * thrust.z : px;
  const front = refZ >= -0.15;
  const x = cx + Math.max(-0.92, Math.min(0.92, px)) * radius;
  const y = cy - Math.max(-0.92, Math.min(0.92, py)) * radius;
  return { x, y, front };
}

export function SpacecraftHudOverlay() {
  const [missionCollapsed, setMissionCollapsed] = useState(false);

  const hudVisible = useCosmosStore((s) => s.hudVisible);
  const astroPhotoActive = useCosmosStore((s) => s.astroPhotoActive);
  const bodyListOpen = useCosmosStore((s) => s.bodyListOpen);
  const directorOpen = useCosmosStore((s) => s.directorOpen);
  const cameraMode = useCosmosStore((s) => s.cameraMode);
  const focusBodyId = useCosmosStore((s) => s.focusBodyId);
  const spacecraftHud = useCosmosStore((s) => s.spacecraftHud);
  const orbitMarkers = useCosmosStore((s) => s.orbitMarkers);
  const activeMission = useCosmosStore((s) => s.activeMission);
  const referenceFrameMode = useCosmosStore((s) => s.referenceFrameMode);
  const maneuverNodes = useCosmosStore((s) => s.maneuverNodes);
  const soiWarpActive = useCosmosStore((s) => s.soiWarpActive);

  const setReferenceFrameMode = useCosmosStore((s) => s.setReferenceFrameMode);
  const generateReferenceTransferNode = useCosmosStore((s) => s.generateReferenceTransferNode);
  const executeManeuverNodeAuto = useCosmosStore((s) => s.executeManeuverNodeAuto);
  const warpSpacecraftToTargetSoi = useCosmosStore((s) => s.warpSpacecraftToTargetSoi);
  const focusSpacecraftCloseUp = useCosmosStore((s) => s.focusSpacecraftCloseUp);
  const focusMissionOverview = useCosmosStore((s) => s.focusMissionOverview);
  const loadNextSpaceflightMission = useCosmosStore((s) => s.loadNextSpaceflightMission);
  const resetScenario = useCosmosStore((s) => s.resetScenario);

  if (!hudVisible || astroPhotoActive || cameraMode === 'cupola') {
    return null;
  }

  const hasCraftOrMission = Boolean(spacecraftHud || activeMission);
  if (!hasCraftOrMission) {
    return null;
  }

  const nb = spacecraftHud?.navball;
  const pitchRad = nb ? Math.asin(Math.max(-1, Math.min(1, nb.thrustLvlh.y))) : 0;
  const pitchOffsetPx = (pitchRad / (Math.PI * 0.5)) * 44;

  const proPt = nb ? projectNavballMarker(nb.progradeLvlh, nb.thrustLvlh, 54, 54, 42) : null;
  const retroPt = nb
    ? projectNavballMarker(
        { x: -nb.progradeLvlh.x, y: -nb.progradeLvlh.y, z: -nb.progradeLvlh.z },
        nb.thrustLvlh,
        54,
        54,
        42
      )
    : null;
  const normPt = nb ? projectNavballMarker(nb.normalLvlh, nb.thrustLvlh, 54, 54, 42) : null;
  const manPt = nb?.maneuverLvlh
    ? projectNavballMarker(nb.maneuverLvlh, nb.thrustLvlh, 54, 54, 42)
    : null;

  const craftId = spacecraftHud?.spacecraftId ?? null;
  const activeNode =
    craftId ? maneuverNodes.find((n) => n.spacecraftId === craftId && n.state !== 'done') ?? null : null;

  const hideTopLeftCard = bodyListOpen || directorOpen;
  const isCloseUpCraft = Boolean(craftId && focusBodyId === craftId);

  const tliOrEscapeDone = Boolean(
    activeMission?.steps.some((st) => (st.id === 'tli' || st.id === 'escape') && st.completed)
  );
  const soiDone = Boolean(activeMission?.steps.some((st) => st.id === 'soi' && st.completed));
  const currentStepId = activeMission?.steps.find((st) => !st.completed)?.id ?? null;

  const renderGuidedCta = () => {
    if (activeMission?.crashed) {
      return (
        <div className="mission-banner-alert is-crash">
          <AlertTriangle size={13} />
          <span>航天器撞毁，可点击重置再试</span>
          <button
            className="hud-btn"
            style={{ height: 22, padding: '0 7px', fontSize: 10.5, marginLeft: 'auto' }}
            onClick={resetScenario}
          >
            <RotateCcw size={11} /> 重置
          </button>
        </div>
      );
    }

    if (activeMission?.completed) {
      return (
        <div className="mission-cta-box is-win">
          <div className="mission-cta-hint" style={{ color: '#a8ffda', fontWeight: 600 }}>
            <Award size={13} color="#ffdf6e" />
            <span>
              任务达成！能效评级 <strong className="mono">{activeMission.efficiencyGrade}</strong>
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="mission-cta-btn is-primary"
              style={{ flex: 1 }}
              onClick={loadNextSpaceflightMission}
            >
              <Rocket size={13} />
              下一个航天任务
            </button>
            <button
              type="button"
              className="hud-btn"
              style={{ height: 30, padding: '0 9px', fontSize: 11 }}
              onClick={resetScenario}
              title="重玩本任务"
            >
              <RotateCcw size={12} />
            </button>
          </div>
        </div>
      );
    }

    if (!craftId) return null;

    if (activeNode && activeNode.autoExecute) {
      const burning = activeNode.state === 'burning';
      return (
        <div className="mission-cta-box is-burning">
          <div className="mission-cta-hint">
            <Flame size={12} color="#ffbe55" />
            <span>
              {burning ? '主引擎正在精准点火变轨，请稍候…' : '正时间加速接近最佳点火窗口…'}
            </span>
          </div>
          <button
            type="button"
            className="mission-cta-btn is-amber"
            onClick={() => executeManeuverNodeAuto(activeNode.id)}
          >
            <Square size={12} />
            {burning
              ? `中止点火 · 剩余 ${Math.round(activeNode.remainingDv)} m/s`
              : '取消加速接近节点'}
          </button>
        </div>
      );
    }

    if (activeNode) {
      return (
        <div className="mission-cta-box">
          <div className="mission-cta-hint">
            <Flame size={12} color="#63e8ff" />
            <span>
              {soiDone
                ? '近点刹车点已就绪，点击自动减速绕轨捕获'
                : '金色规划线已瞄准目标！点击自动加速点火'}
            </span>
          </div>
          <button
            type="button"
            className="mission-cta-btn is-amber"
            onClick={() => executeManeuverNodeAuto(activeNode.id)}
          >
            <Flame size={13} />
            {soiDone ? '自动执行近点刹车' : '第 2 步：自动加速并点火入轨'}
          </button>
        </div>
      );
    }

    if (soiWarpActive) {
      return (
        <div className="mission-cta-box is-burning">
          <div className="mission-cta-hint">
            <FastForward size={12} color="#63e8ff" />
            <span>正高速巡航飞向目标引力区（入区自动减速）</span>
          </div>
          <button
            type="button"
            className="mission-cta-btn is-amber"
            onClick={() => warpSpacecraftToTargetSoi(craftId)}
          >
            <Square size={12} />
            停止快进巡航
          </button>
        </div>
      );
    }

    if (activeMission?.missionId === 'jupiter_slingshot') {
      return (
        <div className="mission-cta-box">
          <div className="mission-cta-hint">
            <FastForward size={12} color="#63e8ff" />
            <span>可先「近看飞船」，再点击加速飞掠木星见证弹弓效应</span>
          </div>
          <button
            type="button"
            className="mission-cta-btn is-primary"
            onClick={() => warpSpacecraftToTargetSoi(craftId)}
          >
            <FastForward size={13} />
            加速见证木星引力弹弓
          </button>
        </div>
      );
    }

    if (soiDone) {
      return (
        <div className="mission-cta-box">
          <div className="mission-cta-hint">
            <Orbit size={12} color="#48f5a8" />
            <span>已进入目标引力圈！规划近点逆向刹车完成入轨</span>
          </div>
          <button
            type="button"
            className="mission-cta-btn is-green"
            onClick={() => generateReferenceTransferNode(craftId)}
          >
            <Zap size={13} />
            第 4 步：规划近点刹车入轨
          </button>
        </div>
      );
    }

    if (tliOrEscapeDone) {
      return (
        <div className="mission-cta-box">
          <div className="mission-cta-hint">
            <FastForward size={12} color="#63e8ff" />
            <span>已入转移轨道！点击一键快进直达目标引力影响区</span>
          </div>
          <button
            type="button"
            className="mission-cta-btn is-primary"
            onClick={() => warpSpacecraftToTargetSoi(craftId)}
          >
            <FastForward size={13} />
            第 3 步：快进至目标引力区 (SOI)
          </button>
        </div>
      );
    }

    return (
      <div className="mission-cta-box">
        <div className="mission-cta-hint">
          <Zap size={12} color="#63e8ff" />
          <span>第 1 步：自动求解最佳变轨窗口并绘制金色轨道</span>
        </div>
        <button
          type="button"
          className="mission-cta-btn is-primary"
          onClick={() => generateReferenceTransferNode(craftId)}
        >
          <Zap size={13} />
          第 1 步：一键规划转移轨道
        </button>
      </div>
    );
  };

  return (
    <>
      {orbitMarkers.length > 0 && (
        <div className="orbit-markers-layer">
          {orbitMarkers.map((m) => (
            <div
              key={m.id}
              className={`orbit-marker-pill kind-${m.kind}`}
              style={{
                transform: `translate3d(${m.x}px, ${m.y}px, 0) translate(-50%, -120%)`,
                borderColor: m.color,
              }}
            >
              <span className="orbit-marker-dot" style={{ background: m.color }} />
              <span className="orbit-marker-label" style={{ color: m.color }}>
                {m.label}
              </span>
              <span className="orbit-marker-detail mono">{m.detail}</span>
            </div>
          ))}
        </div>
      )}

      {!hideTopLeftCard && (
        <div className="glass-panel spacecraft-mission-card">
          <div className="spacecraft-mission-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <Orbit size={14} color="#5ce1ff" />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#eef5ff',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeMission ? activeMission.title : '航天飞行任务中心'}
              </span>
            </div>
            <button
              className="hud-btn"
              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
              onClick={() => setMissionCollapsed((v) => !v)}
            >
              {missionCollapsed ? '展开' : '收起'}
            </button>
          </div>

          <div className="mission-camera-row">
            <button
              type="button"
              className={`hud-btn mission-cam-btn ${isCloseUpCraft ? 'active' : ''}`}
              onClick={focusSpacecraftCloseUp}
              title="拉近镜头欣赏 3D 航天器本体与喷口推进"
            >
              <Eye size={12} />
              近看飞船
            </button>
            <button
              type="button"
              className={`hud-btn mission-cam-btn ${!isCloseUpCraft ? 'active' : ''}`}
              onClick={focusMissionOverview}
              title="回到任务全景视角查看完整转移轨道"
            >
              <MapIcon size={12} />
              全景轨道
            </button>
          </div>

          {!missionCollapsed && (
            <>
              <div className="orbit-legend-bar" aria-label="轨道颜色图例">
                <span className="orbit-legend-item">
                  <span className="orbit-legend-swatch is-cyan" />
                  <span>当前轨道</span>
                </span>
                <span className="orbit-legend-item">
                  <span className="orbit-legend-swatch is-gold" />
                  <span>变轨规划</span>
                </span>
                <span className="orbit-legend-item">
                  <span className="orbit-legend-swatch is-green" />
                  <span>目标引力区</span>
                </span>
              </div>

              <div className="ref-frame-switch" role="group" aria-label="轨道参考系切换">
                <button
                  type="button"
                  className={`ref-frame-btn ${referenceFrameMode === 'inertial' ? 'active' : ''}`}
                  onClick={() => setReferenceFrameMode('inertial')}
                >
                  惯性参考系
                </button>
                <button
                  type="button"
                  className={`ref-frame-btn ${referenceFrameMode === 'rotating' ? 'active' : ''}`}
                  onClick={() => setReferenceFrameMode('rotating')}
                  title="将主天体与目标天体角速度固定，直观观测阿波罗 8 字自由返回轨迹"
                >
                  共转系 · 8字轨迹
                </button>
              </div>

              {renderGuidedCta()}

              {activeMission && (
                <div className="mission-checklist">
                  {activeMission.steps.map((st, idx) => {
                    const isCur = !st.completed && st.id === currentStepId;
                    return (
                      <div
                        key={st.id}
                        className={`mission-step-row ${st.completed ? 'is-done' : isCur ? 'is-current' : ''}`}
                      >
                        {st.completed ? (
                          <CheckCircle2 size={13} color="#48f5a8" />
                        ) : isCur ? (
                          <span className="mission-step-pulse" />
                        ) : (
                          <Circle size={13} color="rgba(160,185,220,0.4)" />
                        )}
                        <span>
                          {idx + 1}. {st.label}
                        </span>
                      </div>
                    );
                  })}

                  <div className="mission-budget-row">
                    <span style={{ color: 'var(--text-secondary)' }}>已消耗 Δv</span>
                    <span className="mono" style={{ color: '#9cdbff' }}>
                      {Math.round(spacecraftHud?.totalDvUsed ?? 0).toLocaleString()} /{' '}
                      {activeMission.dvBudgetTarget.toLocaleString()} m/s
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {spacecraftHud && (
        <div className="glass-panel spacecraft-navball-panel">
          <div className="navball-gauge-wrap">
            <svg viewBox="0 0 108 108" width="108" height="108" aria-label="航天器航向球">
              <defs>
                <clipPath id="cosmos-navball-clip">
                  <circle cx="54" cy="54" r="46" />
                </clipPath>
              </defs>
              <g clipPath="url(#cosmos-navball-clip)">
                <rect x="0" y="0" width="108" height={54 + pitchOffsetPx} fill="#1d5f9e" />
                <rect
                  x="0"
                  y={54 + pitchOffsetPx}
                  width="108"
                  height={60 - pitchOffsetPx}
                  fill="#4d3b2b"
                />
                <line
                  x1="4"
                  y1={54 + pitchOffsetPx}
                  x2="104"
                  y2={54 + pitchOffsetPx}
                  stroke="#e8f3ff"
                  strokeWidth="1.2"
                  strokeOpacity="0.85"
                />
                <line
                  x1="36"
                  y1={36 + pitchOffsetPx}
                  x2="72"
                  y2={36 + pitchOffsetPx}
                  stroke="#9ad4ff"
                  strokeWidth="0.9"
                  strokeOpacity="0.5"
                />
                <line
                  x1="36"
                  y1={72 + pitchOffsetPx}
                  x2="72"
                  y2={72 + pitchOffsetPx}
                  stroke="#d9b589"
                  strokeWidth="0.9"
                  strokeOpacity="0.5"
                />
              </g>

              <circle
                cx="54"
                cy="54"
                r="46"
                fill="none"
                stroke="rgba(120, 200, 255, 0.45)"
                strokeWidth="1.5"
              />

              {normPt && (
                <polygon
                  points={`${normPt.x},${normPt.y - 5} ${normPt.x - 4.5},${normPt.y + 3.5} ${normPt.x + 4.5},${normPt.y + 3.5}`}
                  fill="none"
                  stroke="#c58aff"
                  strokeWidth="1.4"
                  opacity={normPt.front ? 0.95 : 0.4}
                />
              )}

              {retroPt && (
                <g opacity={retroPt.front ? 0.92 : 0.42}>
                  <circle cx={retroPt.x} cy={retroPt.y} r="4.5" fill="none" stroke="#ff6b6b" strokeWidth="1.4" />
                  <line x1={retroPt.x - 4} y1={retroPt.y - 4} x2={retroPt.x + 4} y2={retroPt.y + 4} stroke="#ff6b6b" strokeWidth="1.2" />
                  <line x1={retroPt.x + 4} y1={retroPt.y - 4} x2={retroPt.x - 4} y2={retroPt.y + 4} stroke="#ff6b6b" strokeWidth="1.2" />
                </g>
              )}

              {proPt && (
                <g opacity={proPt.front ? 0.98 : 0.45}>
                  <circle cx={proPt.x} cy={proPt.y} r="5" fill="none" stroke="#48f5a8" strokeWidth="1.6" />
                  <line x1={proPt.x - 8} y1={proPt.y} x2={proPt.x - 5} y2={proPt.y} stroke="#48f5a8" strokeWidth="1.5" />
                  <line x1={proPt.x + 5} y1={proPt.y} x2={proPt.x + 8} y2={proPt.y} stroke="#48f5a8" strokeWidth="1.5" />
                  <line x1={proPt.x} y1={proPt.y - 8} x2={proPt.x} y2={proPt.y - 5} stroke="#48f5a8" strokeWidth="1.5" />
                </g>
              )}

              {manPt && (
                <g>
                  <circle cx={manPt.x} cy={manPt.y} r="6.5" fill="none" stroke="#ffbe55" strokeWidth="1.6" strokeDasharray="3 2" />
                  <circle cx={manPt.x} cy={manPt.y} r="1.8" fill="#ffbe55" />
                </g>
              )}

              <path
                d="M 43 54 L 50 54 L 54 58 L 58 54 L 65 54"
                fill="none"
                stroke="#ffdc7a"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div className="navball-telemetry">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#eef5ff' }}>
                {spacecraftHud.name}
              </span>
              {spacecraftHud.throttle > 0.01 && (
                <span className="navball-burn-badge mono">
                  <Flame size={10} />
                  {Math.round(spacecraftHud.throttle * 100)}%
                </span>
              )}
            </div>

            {spacecraftHud.elements && (
              <div className="navball-kv-grid mono">
                <div>
                  <span className="navball-k">相对 {spacecraftHud.elements.primaryName}</span>
                  <span>{formatSpeed(spacecraftHud.elements.relSpeedMS)}</span>
                </div>
                <div>
                  <span className="navball-k">高度 ALT</span>
                  <span>{formatAlt(spacecraftHud.elements.altitudeM)}</span>
                </div>
              </div>
            )}

            <div className="navball-bar-block">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
                <span style={{ color: 'var(--text-secondary)' }}>剩余 Δv</span>
                <span className="mono" style={{ color: '#6ee7ff' }}>
                  {Math.round(spacecraftHud.remainingDv).toLocaleString()} m/s ({Math.round(spacecraftHud.fuelPct)}%)
                </span>
              </div>
              <div className="navball-bar-track">
                <div
                  className="navball-bar-fill"
                  style={{ width: `${Math.min(100, Math.max(0, spacecraftHud.fuelPct))}%` }}
                />
              </div>
            </div>

            {activeNode && (
              <div className="navball-node-pill mono">
                <Compass size={11} color="#ffbe55" />
                <span>
                  节点 {Math.round(activeNode.remainingDv)} m/s ·{' '}
                  {activeNode.state === 'burning'
                    ? '正在点火'
                    : activeNode.state === 'warping'
                      ? '加速接近'
                      : '已规划'}
                </span>
              </div>
            )}

            <div className="navball-key-hint">按住 I/K 顺逆 · J/L 法向 · U/O 径向微调</div>
          </div>
        </div>
      )}
    </>
  );
}
