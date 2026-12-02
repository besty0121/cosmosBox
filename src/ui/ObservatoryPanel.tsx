import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Atom,
  CalendarClock,
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Globe,
  LocateFixed,
  Orbit,
  Radar,
  RefreshCw,
  Search,
  Sun,
  Target,
  Zap,
} from 'lucide-react';
import {
  MESSIER_110,
  NAMED_BRIGHT_STARS,
  OBSERVATORY_BOOKMARKS,
  OBSERVATORY_LOCATIONS,
} from '../data/skyCatalog';
import { DAY, HOUR, MONTH, WEEK } from '../physics/constants';
import { computeNeoGeocentricState } from '../services/neoService';
import { getSdoDirectUrl, getSdoImageUrl } from '../services/spaceWeatherService';
import { useCosmosStore } from '../store/useCosmosStore';
import { ObservatoryTab, SdoChannel, SkyTargetOption } from '../types/cosmos';

function toLocalDatetimeInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatUtcDisplay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
}

function describeSunState(altDeg: number): string {
  if (altDeg >= 6) return `白昼 (+${altDeg.toFixed(1)}°)`;
  if (altDeg >= -6) return `民用晨昏 (${altDeg.toFixed(1)}°)`;
  if (altDeg >= -12) return `航海晨昏 (${altDeg.toFixed(1)}°)`;
  if (altDeg >= -18) return `天文晨昏 (${altDeg.toFixed(1)}°)`;
  return `极深天文夜 (${altDeg.toFixed(1)}°)`;
}

function buildXrayChartPoints(history: number[], w = 268, h = 54): { line: string; area: string } {
  if (history.length === 0) return { line: '', area: '' };
  const logMin = -8.2;
  const logMax = -3.8;
  const coords = history.map((flux, idx) => {
    const x = history.length === 1 ? w / 2 : (idx / (history.length - 1)) * w;
    const lg = Math.log10(Math.max(1e-9, flux));
    const norm = Math.max(0, Math.min(1, (lg - logMin) / (logMax - logMin)));
    const y = h - 4 - norm * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M ${coords.join(' L ')}`;
  const area = `${line} L ${w},${h} L 0,${h} Z`;
  return { line, area };
}

export function ObservatoryPanel() {
  const hudVisible = useCosmosStore((s) => s.hudVisible);
  const astroPhotoActive = useCosmosStore((s) => s.astroPhotoActive);
  const observatoryActive = useCosmosStore((s) => s.observatoryActive);
  const panelOpen = useCosmosStore((s) => s.observatoryPanelOpen);
  const activeTab = useCosmosStore((s) => s.observatoryTab);
  const telemetry = useCosmosStore((s) => s.observatoryTelemetry);
  const skySettings = useCosmosStore((s) => s.observatorySkySettings);
  const neoRadar = useCosmosStore((s) => s.neoRadar);
  const solarWeather = useCosmosStore((s) => s.solarWeather);
  const cameraMode = useCosmosStore((s) => s.cameraMode);
  const paused = useCosmosStore((s) => s.paused);
  const timeScale = useCosmosStore((s) => s.timeScale);
  const bodies = useCosmosStore((s) => s.bodies);

  const setPanelOpen = useCosmosStore((s) => s.setObservatoryPanelOpen);
  const setTab = useCosmosStore((s) => s.setObservatoryTab);
  const setObservatoryDateUtc = useCosmosStore((s) => s.setObservatoryDateUtc);
  const jumpToBookmark = useCosmosStore((s) => s.jumpToObservatoryBookmark);
  const releaseToNBody = useCosmosStore((s) => s.releaseObservatoryToNBody);
  const relockEphemeris = useCosmosStore((s) => s.relockObservatoryEphemeris);
  const setTimeScale = useCosmosStore((s) => s.setTimeScale);
  const togglePause = useCosmosStore((s) => s.togglePause);
  const enterStargazeView = useCosmosStore((s) => s.enterStargazeView);
  const exitSpecialCameraMode = useCosmosStore((s) => s.exitSpecialCameraMode);
  const selectLocation = useCosmosStore((s) => s.selectObservatoryLocation);
  const setCustomCoords = useCosmosStore((s) => s.setCustomObservatoryCoords);
  const updateSkySettings = useCosmosStore((s) => s.updateObservatorySkySettings);
  const toggleEarthPickToLand = useCosmosStore((s) => s.toggleEarthPickToLand);
  const slewToSkyTarget = useCosmosStore((s) => s.slewToSkyTarget);
  const openGroundAstroPhoto = useCosmosStore((s) => s.openGroundAstroPhoto);
  const requestBrowserGeolocation = useCosmosStore((s) => s.requestBrowserGeolocation);

  const refreshNeoRadar = useCosmosStore((s) => s.refreshNeoRadar);
  const selectNeoAndOpenRadar = useCosmosStore((s) => s.selectNeoAndOpenRadar);
  const jumpToNeoPerigee = useCosmosStore((s) => s.jumpToNeoPerigee);
  const exitNeoRadar = useCosmosStore((s) => s.exitNeoRadar);
  const spawnNeoIntoNBody = useCosmosStore((s) => s.spawnNeoIntoNBody);

  const refreshSolarWeather = useCosmosStore((s) => s.refreshSolarWeather);
  const setSdoChannel = useCosmosStore((s) => s.setSdoChannel);
  const setSdo3dSunEnabled = useCosmosStore((s) => s.setSdo3dSunEnabled);
  const focusObservatorySun = useCosmosStore((s) => s.focusObservatorySun);
  const triggerLiveSolarStorm = useCosmosStore((s) => s.triggerLiveSolarStorm);

  const [dateInput, setDateInput] = useState<string>(() => toLocalDatetimeInputValue(Date.now()));
  const [searchQuery, setSearchQuery] = useState('');
  const [latDraft, setLatDraft] = useState('38.606');
  const [lonDraft, setLonDraft] = useState('93.896');
  const [sdoFallbackState, setSdoFallbackState] = useState<'proxy' | 'direct' | 'none'>('proxy');

  useEffect(() => {
    setSdoFallbackState('proxy');
  }, [solarWeather.sdoChannel]);

  useEffect(() => {
    if (telemetry?.latDeg !== undefined && telemetry?.lonDeg !== undefined) {
      setLatDraft(telemetry.latDeg.toFixed(3));
      setLonDraft(telemetry.lonDeg.toFixed(3));
    }
  }, [telemetry?.latDeg, telemetry?.lonDeg]);

  const allTargets = useMemo<SkyTargetOption[]>(() => {
    const planetTargets: SkyTargetOption[] = bodies
      .filter((b) => !b.name.includes('地球'))
      .map((b) => ({
        id: b.id,
        kind: 'planet',
        label: b.name,
        subtitle:
          b.category === 'star'
            ? '恒星'
            : b.category === 'moon'
              ? '天然卫星 / 矮行星'
              : b.category === 'comet'
                ? '彗星'
                : b.category === 'asteroid'
                  ? '近地小行星'
                  : '太阳系行星',
        bodyId: b.id,
      }));

    const starTargets: SkyTargetOption[] = NAMED_BRIGHT_STARS.map((s) => ({
      id: `star_${s.id}`,
      kind: 'star',
      label: s.zh,
      subtitle: `${s.en} · ${s.mag.toFixed(1)}等`,
      raDeg: s.raDeg,
      decDeg: s.decDeg,
      mag: s.mag,
    }));

    const messierTargets: SkyTargetOption[] = MESSIER_110.map((m) => ({
      id: `dso_${m.id}`,
      kind: 'messier',
      label: `${m.id} ${m.zh !== m.id ? m.zh : m.en}`,
      subtitle: `${m.ngc || m.id} · ${m.mag.toFixed(1)}等`,
      raDeg: m.raDeg,
      decDeg: m.decDeg,
      mag: m.mag,
    }));

    return [...planetTargets, ...starTargets, ...messierTargets];
  }, [bodies]);

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      const quickIds = new Set([
        '太阳',
        '月球',
        '金星',
        '火星',
        '木星',
        '土星',
        '天狼星 α CMa',
        '参宿四 α Ori',
        '织女星 α Lyr',
        '北极星 α UMi',
      ]);
      const basics = allTargets.filter((t) => quickIds.has(t.label));
      const dsoPicks = allTargets.filter((t) =>
        ['M31', 'M42', 'M45', 'M13', 'M57'].some((code) => t.id === `dso_${code}`)
      );
      return [...basics, ...dsoPicks];
    }
    return allTargets
      .filter(
        (t) =>
          t.label.toLowerCase().includes(q) ||
          t.subtitle.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [allTargets, searchQuery]);

  const selectedNeo = useMemo(
    () => neoRadar.items.find((n) => n.des === neoRadar.selectedDes) ?? neoRadar.items[0] ?? null,
    [neoRadar.items, neoRadar.selectedDes]
  );

  const selectedNeoLive = useMemo(() => {
    if (!selectedNeo || !telemetry) return null;
    return computeNeoGeocentricState(selectedNeo, telemetry.ephemerisJd);
  }, [selectedNeo, telemetry]);

  const xrayChart = useMemo(
    () => buildXrayChartPoints(solarWeather.xrayHistoryFlux),
    [solarWeather.xrayHistoryFlux]
  );

  if (!hudVisible || !observatoryActive || astroPhotoActive) {
    return null;
  }

  if (!panelOpen) {
    return (
      <button
        className="glass-panel observatory-collapsed-pill"
        onClick={() => setPanelOpen(true)}
        title="展开实时太阳系观测台面板"
      >
        <Orbit size={14} color="#5ce1ff" />
        <span>观测台面板</span>
        {telemetry && (
          <span className="obs-pill-chip">
            {telemetry.ephemerisLocked ? '星历锁定' : 'N体沙盒'}
          </span>
        )}
        <ChevronDown size={13} />
      </button>
    );
  }

  const tabs: { id: ObservatoryTab; label: string }[] = [
    { id: 'ephemeris', label: '星历时间' },
    { id: 'stargaze', label: '地面观星' },
    { id: 'neo', label: '近地雷达' },
    { id: 'spaceweather', label: '空间天气' },
  ];

  const speedPresets = [
    { label: '-1天/s', val: -DAY },
    { label: '1×实时', val: 1 },
    { label: '1时/s', val: HOUR },
    { label: '1天/s', val: DAY },
    { label: '1周/s', val: WEEK },
    { label: '1月/s', val: MONTH },
  ];

  const isLocked = telemetry?.ephemerisLocked ?? true;
  const isStargaze = cameraMode === 'stargaze';

  const sdoImgSrc =
    sdoFallbackState === 'proxy'
      ? getSdoImageUrl(solarWeather.sdoChannel)
      : getSdoDirectUrl(solarWeather.sdoChannel);

  const sdoChannels: { id: SdoChannel; label: string; desc: string }[] = [
    { id: '0171', label: '171Å 日冕', desc: 'SDO AIA 171Å 极紫外日冕磁环' },
    { id: '0304', label: '304Å 日珥', desc: 'SDO AIA 304Å 色球过渡区喷发' },
    { id: 'HMIIF', label: 'HMI 黑子', desc: 'SDO HMI 可见光太阳黑子群' },
  ];

  return (
    <aside className="glass-panel observatory-panel">
      <div className="panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <Orbit size={15} color="#5ce1ff" />
          <span style={{ whiteSpace: 'nowrap' }}>实时太阳系观测台</span>
          <span className={`obs-mode-badge ${isLocked ? 'is-locked' : 'is-nbody'}`}>
            {isLocked ? 'JPL 星历' : 'N体沙盒'}
          </span>
        </div>
        <button
          className="hud-btn icon-only"
          style={{ height: 24, width: 24 }}
          onClick={() => setPanelOpen(false)}
          title="收起观测台面板"
        >
          <ChevronUp size={13} />
        </button>
      </div>

      <div className="obs-tabs-bar">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`obs-tab-btn ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="obs-body">
        {activeTab === 'ephemeris' && (
          <>
            <div className="obs-clock-card">
              <div className="obs-clock-row">
                <CalendarClock size={13} color="#5ce1ff" />
                <span className="mono obs-clock-utc">
                  {telemetry ? formatUtcDisplay(telemetry.utcIso) : '同步中...'}
                </span>
              </div>
              <div className="obs-clock-meta">
                <span>JD {telemetry ? telemetry.ephemerisJd.toFixed(4) : '—'}</span>
                <span>本地 {telemetry ? new Date(telemetry.utcIso).toLocaleString() : '—'}</span>
              </div>
            </div>

            <div className="obs-date-jump-row">
              <input
                type="datetime-local"
                className="obs-input"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                title="选择 1800–2200 年间任意本地时间"
              />
              <button
                className="hud-btn active"
                style={{ height: 28, fontSize: 11, flexShrink: 0 }}
                onClick={() => {
                  const parsed = new Date(dateInput).getTime();
                  if (Number.isFinite(parsed)) {
                    setObservatoryDateUtc(parsed);
                  }
                }}
              >
                跳转
              </button>
              <button
                className="hud-btn"
                style={{ height: 28, fontSize: 11, flexShrink: 0 }}
                onClick={() => {
                  const now = Date.now();
                  setDateInput(toLocalDatetimeInputValue(now));
                  jumpToBookmark('now');
                }}
                title="立即同步真实此刻 UTC 时间"
              >
                <RefreshCw size={11} />
                此刻
              </button>
            </div>

            <div className="obs-speed-row">
              <button
                className={`hud-btn obs-speed-btn ${paused ? 'amber active' : ''}`}
                onClick={togglePause}
              >
                {paused ? '继续' : '暂停'}
              </button>
              {speedPresets.map((sp) => (
                <button
                  key={sp.label}
                  className={`hud-btn obs-speed-btn ${!paused && Math.abs(timeScale - sp.val) < 0.5 ? 'active' : ''}`}
                  onClick={() => {
                    if (sp.val < 0 && !isLocked) {
                      relockEphemeris();
                    }
                    setTimeScale(sp.val);
                  }}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            <div className="obs-action-duo">
              <button
                className="hud-btn active"
                style={{ justifyContent: 'center', height: 32, fontSize: 11.5 }}
                onClick={() => (isStargaze ? exitSpecialCameraMode() : enterStargazeView())}
              >
                <Compass size={13} />
                {isStargaze ? '返回太阳系轨道' : '降落地面观星'}
              </button>
              {isLocked ? (
                <button
                  className="hud-btn amber"
                  style={{ justifyContent: 'center', height: 32, fontSize: 11.5 }}
                  onClick={releaseToNBody}
                  title="锁定当前天象瞬间，交由 N 体引力物理引擎自由演化（可改质量、放飞船、模拟撞击）"
                >
                  <Atom size={13} />
                  接管 N 体沙盒
                </button>
              ) : (
                <button
                  className="hud-btn active"
                  style={{ justifyContent: 'center', height: 32, fontSize: 11.5 }}
                  onClick={relockEphemeris}
                >
                  <RefreshCw size={13} />
                  重锁星历时间
                </button>
              )}
            </div>

            <div className="section-title" style={{ marginTop: 2 }}>
              历史与未来天象书签 (1800–2200)
            </div>
            <div className="obs-bookmark-list">
              {OBSERVATORY_BOOKMARKS.filter((b) => b.id !== 'now').map((bm) => (
                <button
                  key={bm.id}
                  className="obs-bookmark-card"
                  onClick={() => {
                    setDateInput(toLocalDatetimeInputValue(new Date(bm.utcIso).getTime()));
                    jumpToBookmark(bm.id);
                  }}
                >
                  <div className="obs-bookmark-title">{bm.title}</div>
                  <div className="obs-bookmark-sub">{bm.subtitle}</div>
                </button>
              ))}
            </div>
          </>
        )}

        {activeTab === 'stargaze' && (
          <>
            <div className="obs-action-duo">
              <button
                className={`hud-btn ${isStargaze ? 'amber active' : 'active'}`}
                style={{ justifyContent: 'center', height: 32, fontSize: 11.5 }}
                onClick={() => (isStargaze ? exitSpecialCameraMode() : enterStargazeView())}
              >
                <Compass size={13} />
                {isStargaze ? '返回太阳系视图' : '降落地面观星'}
              </button>
              <button
                className="hud-btn"
                style={{ justifyContent: 'center', height: 32, fontSize: 11.5 }}
                onClick={openGroundAstroPhoto}
              >
                <Camera size={13} />
                地面天文摄影
              </button>
            </div>

            {telemetry && (
              <div className="obs-telemetry-grid">
                <div>
                  <span className="obs-tk">指向 Az / Alt</span>
                  <span className="mono">
                    {telemetry.azDeg.toFixed(0)}° / {telemetry.altDeg.toFixed(1)}°
                  </span>
                </div>
                <div>
                  <span className="obs-tk">太阳高度 / 天况</span>
                  <span>{describeSunState(telemetry.sunAltDeg)}</span>
                </div>
                <div>
                  <span className="obs-tk">当前站址</span>
                  <span className="obs-truncate">{telemetry.locationName}</span>
                </div>
                <div>
                  <span className="obs-tk">月相 / 视场</span>
                  <span className="mono">
                    {telemetry.moonPhasePct}% · FOV {telemetry.fovDeg.toFixed(0)}°
                  </span>
                </div>
              </div>
            )}

            <div className="section-title">赤道仪 GoTo 寻星</div>
            <div className="obs-search-wrap">
              <Search size={12} color="#8ba6cf" />
              <input
                type="text"
                className="obs-search-input"
                placeholder="搜行星 / 亮星 / 梅西耶 (如 土星、M42、天狼星)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="obs-goto-chips">
              {filteredTargets.map((t) => (
                <button
                  key={t.id}
                  className="obs-goto-chip"
                  onClick={() => slewToSkyTarget(t)}
                  title={t.subtitle}
                >
                  <Crosshair size={10} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            <div className="section-title">全球观测站与经纬度定位</div>
            <div className="obs-loc-chips">
              {OBSERVATORY_LOCATIONS.map((loc) => (
                <button
                  key={loc.id}
                  className={`obs-loc-btn ${telemetry?.locationName === loc.name ? 'active' : ''}`}
                  onClick={() => selectLocation(loc.id)}
                  title={`${loc.region} (Bortle ${loc.defaultBortle})`}
                >
                  {loc.name}
                </button>
              ))}
            </div>

            <div className="obs-coords-row">
              <input
                type="number"
                step="0.1"
                className="obs-coord-input mono"
                value={latDraft}
                onChange={(e) => setLatDraft(e.target.value)}
                title="纬度 (-89.9 .. +89.9)"
              />
              <input
                type="number"
                step="0.1"
                className="obs-coord-input mono"
                value={lonDraft}
                onChange={(e) => setLonDraft(e.target.value)}
                title="经度 (-180 .. +180)"
              />
              <button
                className="hud-btn"
                style={{ height: 26, fontSize: 10.5 }}
                onClick={() => {
                  const la = parseFloat(latDraft);
                  const lo = parseFloat(lonDraft);
                  if (Number.isFinite(la) && Number.isFinite(lo)) {
                    setCustomCoords(la, lo);
                  }
                }}
              >
                应用
              </button>
              <button
                className="hud-btn icon-only"
                style={{ height: 26, width: 26 }}
                onClick={requestBrowserGeolocation}
                title="使用浏览器当前地理定位"
              >
                <LocateFixed size={12} />
              </button>
              <button
                className={`hud-btn ${telemetry?.earthPickToLand ? 'amber active' : ''}`}
                style={{ height: 26, fontSize: 10.5 }}
                onClick={toggleEarthPickToLand}
                title="回到地球轨道并点击地球表面任意一点降落"
              >
                <Globe size={11} />
                点地球
              </button>
            </div>

            <div className="section-title">天穹图层与光污染控制</div>
            <div className="obs-toggle-grid">
              {[
                { key: 'showAtmosphere', label: '昼夜大气' },
                { key: 'showConstellations', label: '88星座连线' },
                { key: 'showStarLabels', label: '星座亮星名' },
                { key: 'showMessier', label: '梅西耶深空' },
                { key: 'showHorizonGrid', label: '地平网格' },
                { key: 'showEquatorialGrid', label: '赤道网格' },
                { key: 'showEcliptic', label: '黄道线' },
              ].map((item) => {
                const k = item.key as keyof typeof skySettings;
                const active = Boolean(skySettings[k]);
                return (
                  <button
                    key={item.key}
                    className={`hud-btn obs-toggle-btn ${active ? 'active' : ''}`}
                    onClick={() => updateSkySettings({ [k]: !active })}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="slider-row" style={{ marginTop: 2 }}>
              <div className="slider-header">
                <span>波特尔光污染等级</span>
                <span className="mono">
                  Bortle {skySettings.bortleScale} ({skySettings.bortleScale <= 2 ? '极佳暗夜' : skySettings.bortleScale <= 5 ? '郊区夜空' : '城市光害'})
                </span>
              </div>
              <input
                type="range"
                className="cosmos-slider"
                min={1}
                max={9}
                step={1}
                value={skySettings.bortleScale}
                onChange={(e) =>
                  updateSkySettings({ bortleScale: parseInt(e.target.value, 10) })
                }
              />
            </div>
          </>
        )}

        {activeTab === 'neo' && (
          <>
            <div className="obs-source-row">
              <span
                className={`obs-source-pill ${neoRadar.source === 'live' ? 'is-live' : 'is-fallback'}`}
              >
                <Radar size={11} />
                {neoRadar.loading
                  ? '正在同步 JPL 雷达...'
                  : neoRadar.source === 'live'
                    ? 'NASA/JPL CNEOS 实时'
                    : '离线近地精选目录'}
              </span>
              <button
                className="hud-btn icon-only"
                style={{ height: 24, width: 24 }}
                onClick={() => void refreshNeoRadar(true)}
                title="重新拉取 NASA/JPL 近期掠地小行星数据"
              >
                <RefreshCw size={11} />
              </button>
            </div>

            {selectedNeo && (
              <div className="obs-radar-focus-card">
                <div className="obs-radar-focus-head">
                  <span style={{ fontWeight: 700, fontSize: 12, color: '#eef6ff' }}>
                    {selectedNeo.name}
                  </span>
                  <span className={`obs-pha-pill ${selectedNeo.isPha ? 'is-pha' : ''}`}>
                    {selectedNeo.isPha ? 'PHA 潜在威胁' : '近地飞掠'}
                  </span>
                </div>
                <div className="obs-telemetry-grid">
                  <div>
                    <span className="obs-tk">最近距地</span>
                    <span className="mono">
                      {selectedNeo.distLd.toFixed(2)} LD ({(selectedNeo.distKm / 10000).toFixed(1)}万km)
                    </span>
                  </div>
                  <div>
                    <span className="obs-tk">当前实测距离</span>
                    <span className="mono">
                      {selectedNeoLive
                        ? `${selectedNeoLive.distLd.toFixed(2)} LD`
                        : `${selectedNeo.distLd.toFixed(2)} LD`}
                    </span>
                  </div>
                  <div>
                    <span className="obs-tk">相对速率 / 直径</span>
                    <span className="mono">
                      {selectedNeo.vRelKmS.toFixed(1)} km/s · ~{selectedNeo.diameterM}m
                    </span>
                  </div>
                  <div>
                    <span className="obs-tk">最近飞掠时刻</span>
                    <span className="mono" style={{ fontSize: 9.8 }}>
                      {selectedNeo.closeApproachUtc.slice(0, 16).replace('T', ' ')}Z
                    </span>
                  </div>
                </div>

                <div className="obs-radar-btn-row">
                  <button
                    className={`hud-btn ${neoRadar.radarActive ? 'amber active' : 'active'}`}
                    style={{ height: 28, fontSize: 11, justifyContent: 'center' }}
                    onClick={() =>
                      neoRadar.radarActive
                        ? exitNeoRadar()
                        : selectNeoAndOpenRadar(selectedNeo.des)
                    }
                  >
                    <Radar size={12} />
                    {neoRadar.radarActive ? '退出雷达视角' : '开启地月 3D 雷达'}
                  </button>
                  <button
                    className="hud-btn"
                    style={{ height: 28, fontSize: 11, justifyContent: 'center' }}
                    onClick={() => jumpToNeoPerigee(selectedNeo.des, 0)}
                    title="精准锁定至最近交会瞬间并显示 GEO / 1 LD 轨道圈"
                  >
                    <Target size={12} />
                    跳至近地点
                  </button>
                </div>

                <button
                  className="hud-btn"
                  style={{ height: 29, fontSize: 11, justifyContent: 'center', width: '100%' }}
                  onClick={() => spawnNeoIntoNBody(selectedNeo.des)}
                  title="在真实掠地位置投放该小行星并切换为全物理 N 体沙盒（可发射飞船拦截或改变速度模拟偏转）"
                >
                  <Atom size={12} />
                  在近地点投放并转入 N 体沙盒模拟
                </button>
              </div>
            )}

            <div className="section-title">近期掠地小行星监测清单 ({neoRadar.items.length})</div>
            <div className="obs-neo-list">
              {neoRadar.items.map((item) => {
                const isSel = selectedNeo?.des === item.des;
                return (
                  <button
                    key={item.des}
                    className={`obs-neo-item ${isSel ? 'selected' : ''}`}
                    onClick={() => selectNeoAndOpenRadar(item.des)}
                  >
                    <div className="obs-neo-top">
                      <span className="obs-neo-name">{item.name}</span>
                      <span className={`obs-pha-pill ${item.isPha ? 'is-pha' : ''}`}>
                        {item.distLd.toFixed(2)} LD
                      </span>
                    </div>
                    <div className="obs-neo-sub">
                      <span>{item.closeApproachUtc.slice(0, 16).replace('T', ' ')} UTC</span>
                      <span className="mono">
                        {item.vRelKmS.toFixed(1)} km/s · ~{item.diameterM}m
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {activeTab === 'spaceweather' && (
          <>
            <div className="obs-source-row">
              <span
                className={`obs-source-pill ${solarWeather.source === 'live' ? 'is-live' : 'is-fallback'}`}
              >
                <Activity size={11} />
                {solarWeather.loading
                  ? '正在同步 NOAA SWPC...'
                  : solarWeather.source === 'live'
                    ? 'NOAA SWPC + GOES 实时'
                    : '离线空间天气基准'}
              </span>
              <button
                className="hud-btn icon-only"
                style={{ height: 24, width: 24 }}
                onClick={() => void refreshSolarWeather(true)}
                title="立即刷新 NOAA 太阳风与 GOES X 射线耀斑"
              >
                <RefreshCw size={11} />
              </button>
            </div>

            <div className="obs-scales-strip">
              {[
                { key: 'R', title: 'R 无线电中断', val: solarWeather.rScale },
                { key: 'S', title: 'S 太阳辐射暴', val: solarWeather.sScale },
                { key: 'G', title: 'G 地磁暴等级', val: solarWeather.gScale },
              ].map((sc) => (
                <div
                  key={sc.key}
                  className={`obs-scale-box ${sc.val >= 3 ? 'is-high' : sc.val >= 1 ? 'is-warn' : ''}`}
                  title={sc.title}
                >
                  <span className="obs-scale-code">
                    {sc.key}
                    {sc.val}
                  </span>
                  <span className="obs-scale-name">{sc.title.slice(2)}</span>
                </div>
              ))}
            </div>

            <div className="obs-telemetry-grid">
              <div>
                <span className="obs-tk">实时太阳风速</span>
                <span className="mono">
                  {solarWeather.windSpeedKmS !== null
                    ? `${Math.round(solarWeather.windSpeedKmS)} km/s`
                    : '—'}
                </span>
              </div>
              <div>
                <span className="obs-tk">行星际磁场 Bt / Bz</span>
                <span
                  className="mono"
                  style={{
                    color: (solarWeather.bzNt ?? 0) < -3 ? '#ff9982' : '#d8f4ff',
                  }}
                >
                  {solarWeather.btNt?.toFixed(1) ?? '—'} / {solarWeather.bzNt?.toFixed(1) ?? '—'} nT
                </span>
              </div>
              <div>
                <span className="obs-tk">GOES X射线耀斑</span>
                <span className="mono" style={{ color: '#ffd37d' }}>
                  {solarWeather.flareClass} 级
                </span>
              </div>
              <div>
                <span className="obs-tk">行星地磁指数 Kp</span>
                <span className="mono">
                  Kp {solarWeather.kpIndex !== null ? solarWeather.kpIndex.toFixed(1) : '—'}
                </span>
              </div>
            </div>

            <div className="obs-xray-card">
              <div className="obs-xray-head">
                <span>GOES 近 6 小时 X 射线通量 (0.1–0.8 nm)</span>
                <span className="mono" style={{ color: '#ffcb74' }}>
                  {solarWeather.flareClass}
                </span>
              </div>
              <svg viewBox="0 0 268 54" className="obs-xray-svg">
                <defs>
                  <linearGradient id="xrayFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffae42" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#5ce1ff" stopOpacity="0.04" />
                  </linearGradient>
                </defs>
                {/* M-class (-4), C-class (-5), B-class (-6) threshold lines */}
                <line x1="0" y1="10" x2="268" y2="10" stroke="rgba(255,105,97,0.3)" strokeDasharray="3 3" />
                <line x1="0" y1="21" x2="268" y2="21" stroke="rgba(255,190,90,0.28)" strokeDasharray="3 3" />
                <line x1="0" y1="32" x2="268" y2="32" stroke="rgba(92,225,255,0.22)" strokeDasharray="3 3" />
                {xrayChart.area && <path d={xrayChart.area} fill="url(#xrayFill)" />}
                {xrayChart.line && (
                  <path
                    d={xrayChart.line}
                    fill="none"
                    stroke="#6be4ff"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            </div>

            <div className="obs-sdo-card">
              <div className="obs-sdo-top">
                <span style={{ fontSize: 10.5, fontWeight: 600, whiteSpace: 'nowrap' }}>SDO 实时日面</span>
                <div className="obs-sdo-tabs">
                  {sdoChannels.map((ch) => (
                    <button
                      key={ch.id}
                      className={`obs-sdo-btn ${solarWeather.sdoChannel === ch.id ? 'active' : ''}`}
                      onClick={() => setSdoChannel(ch.id)}
                      title={ch.desc}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="obs-sdo-img-wrap">
                {sdoFallbackState !== 'none' ? (
                  <img
                    src={sdoImgSrc}
                    alt="NASA SDO Live Solar Disc"
                    className="obs-sdo-img"
                    onError={() =>
                      setSdoFallbackState((prev) => (prev === 'proxy' ? 'direct' : 'none'))
                    }
                  />
                ) : (
                  <div className="obs-sdo-fallback">
                    <Sun size={24} color="#ffae42" />
                    <span>SDO 日面影像暂未连通（已启用 3D 日冕实时建模）</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                className={`obs-sdo-sync-btn ${solarWeather.sdo3dEnabled ? 'active' : ''}`}
                disabled={solarWeather.sdo3dLoading}
                onClick={() => void setSdo3dSunEnabled(!solarWeather.sdo3dEnabled)}
              >
                <Globe size={12} />
                <span>
                  {solarWeather.sdo3dLoading
                    ? '正在同步 NASA SDO 纹理...'
                    : solarWeather.sdo3dEnabled
                      ? '3D 太阳：SDO 实拍同步中（点击切回程序化光球）'
                      : '将当前 SDO 实拍映射到 3D 太阳表面'}
                </span>
              </button>
              {solarWeather.sdo3dEnabled && (
                <div className="obs-sdo-sync-hint">
                  向地半球实时同步 NASA SDO 影像 · 背面按当前波段延展
                </div>
              )}
            </div>

            <div className="obs-action-duo">
              <button
                className="hud-btn"
                style={{ height: 30, fontSize: 11, justifyContent: 'center' }}
                onClick={focusObservatorySun}
              >
                <Sun size={12} />
                观察 3D 太阳
              </button>
              <button
                className="hud-btn amber active"
                style={{ height: 30, fontSize: 11, justifyContent: 'center' }}
                onClick={triggerLiveSolarStorm}
                title="依据当前实测耀斑等级向地球发射日冕物质抛射冲击磁层"
              >
                <Zap size={12} />
                触发当前级 CME
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
