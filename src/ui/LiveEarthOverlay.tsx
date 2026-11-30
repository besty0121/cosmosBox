import { Activity, Droplets, Eye, Flame, Gauge, MapPin, Moon, Sun, Wind, X } from 'lucide-react';
import { formatLatLon, formatTimestampAndAge } from '../services/liveEarthService';
import { useCosmosStore } from '../store/useCosmosStore';

export function LiveEarthOverlay() {
  const hudVisible = useCosmosStore((s) => s.hudVisible);
  const astroPhotoActive = useCosmosStore((s) => s.astroPhotoActive);
  const cameraMode = useCosmosStore((s) => s.cameraMode);
  const liveEarthConfig = useCosmosStore((s) => s.liveEarthConfig);
  const markers = useCosmosStore((s) => s.liveEarthMarkers);
  const probe = useCosmosStore((s) => s.earthWeatherProbe);
  const cupolaTelemetry = useCosmosStore((s) => s.cupolaTelemetry);
  const liveEarthSatellites = useCosmosStore((s) => s.liveEarthSatellites);

  const focusAndProbeEarthLocation = useCosmosStore((s) => s.focusAndProbeEarthLocation);
  const clearEarthWeatherProbe = useCosmosStore((s) => s.clearEarthWeatherProbe);
  const enterStationCupola = useCosmosStore((s) => s.enterStationCupola);
  const exitSpecialCameraMode = useCosmosStore((s) => s.exitSpecialCameraMode);

  if (!hudVisible || astroPhotoActive || !liveEarthConfig.active) {
    return null;
  }

  const showPins =
    cameraMode !== 'cupola' &&
    (liveEarthConfig.showEvents || liveEarthConfig.showSatellites || liveEarthConfig.showQuakes) &&
    markers.length > 0;

  return (
    <>
      {showPins && (
        <div className="live-earth-markers-layer">
          {markers.map((m) => {
            if (m.kind === 'satellite') {
              const shortTitle = m.title.length > 18 ? `${m.title.slice(0, 17)}…` : m.title;
              const altText = m.altKm !== undefined ? ` · ${Math.round(m.altKm)}km` : '';
              return (
                <button
                  key={m.id}
                  className="earth-event-pin cat-satellite"
                  style={{
                    transform: `translate3d(${m.x}px, ${m.y}px, 0) translate(-50%, -115%)`,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (m.noradId !== undefined) {
                      enterStationCupola(m.noradId);
                    }
                  }}
                  title={`${m.title} (${formatLatLon(m.lat, m.lon)}${altText}) — 点击进入穹顶舷窗第一人称视角`}
                >
                  <span>🛰️</span>
                  <span className="earth-event-pin-title">
                    {shortTitle}
                    {altText}
                  </span>
                </button>
              );
            }

            if (m.kind === 'quake') {
              const shortTitle = m.title.length > 18 ? `${m.title.slice(0, 17)}…` : m.title;
              const magPrefix = m.mag !== undefined ? `M${m.mag.toFixed(1)} ` : '';
              return (
                <button
                  key={m.id}
                  className="earth-event-pin cat-quake"
                  style={{
                    transform: `translate3d(${m.x}px, ${m.y}px, 0) translate(-50%, -115%)`,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    focusAndProbeEarthLocation(m.lat, m.lon, m.title, undefined, {
                      mag: m.mag ?? 0,
                      depthKm: m.depthKm ?? 10,
                      place: m.title,
                      timeIso: m.timeIso ?? '',
                    });
                  }}
                  title={`${magPrefix}${m.title} (震源 ${(m.depthKm ?? 10).toFixed(1)} km) — 点击聚焦并查询当地气象与震情`}
                >
                  <span>🌊</span>
                  <span className="earth-event-pin-title">
                    {magPrefix}
                    {shortTitle}
                  </span>
                </button>
              );
            }

            const badgeEmoji =
              m.category === 'severeStorms' ? '🌀' : m.category === 'volcanoes' ? '🌋' : '🔥';
            const shortTitle = m.title.length > 22 ? `${m.title.slice(0, 21)}…` : m.title;
            return (
              <button
                key={m.id}
                className={`earth-event-pin cat-${m.category ?? 'wildfires'}`}
                style={{
                  transform: `translate3d(${m.x}px, ${m.y}px, 0) translate(-50%, -115%)`,
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  focusAndProbeEarthLocation(
                    m.lat,
                    m.lon,
                    m.title,
                    m.category ? { title: m.title, category: m.category } : undefined
                  );
                }}
                title={`${m.title} (${formatLatLon(m.lat, m.lon)}) — 点击聚焦并查询当地实时气象`}
              >
                <span>{badgeEmoji}</span>
                <span className="earth-event-pin-title">{shortTitle}</span>
              </button>
            );
          })}
        </div>
      )}

      {probe && (
        <div
          className="glass-panel earth-weather-probe-card"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="probe-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <MapPin size={14} color="#5ce1ff" style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div className="probe-card-title">{probe.label}</div>
                <div className="probe-card-sub mono">
                  {formatLatLon(probe.lat, probe.lon)}
                  {probe.localSolarTime ? ` · 地方太阳时 ${probe.localSolarTime}` : ''}
                </div>
              </div>
            </div>
            <button
              className="hud-btn icon-only"
              style={{ width: 24, height: 24, flexShrink: 0 }}
              onClick={clearEarthWeatherProbe}
              title="关闭气象探针"
            >
              <X size={12} />
            </button>
          </div>

          {probe.eventTitle && (
            <div className="probe-event-tag">
              <Flame size={12} />
              <span>活跃事件：{probe.eventTitle}</span>
            </div>
          )}

          {probe.quakeMeta && (
            <div className="probe-quake-tag">
              <Activity size={12} />
              <span>
                地震速报：M{probe.quakeMeta.mag.toFixed(1)} · 震源{' '}
                {probe.quakeMeta.depthKm.toFixed(1)} km ·{' '}
                {formatTimestampAndAge(probe.quakeMeta.timeIso, '24h 内')}
              </span>
            </div>
          )}

          {probe.loading ? (
            <div className="probe-loading">正在向 Open-Meteo 请求该坐标实时地面气象…</div>
          ) : probe.error ? (
            <div className="probe-error">{probe.error}</div>
          ) : (
            <>
              <div className="probe-hero-row">
                <div className="probe-temp-wrap">
                  <span style={{ fontSize: 22 }}>{probe.weatherEmoji ?? '🌤️'}</span>
                  <span className="probe-temp mono">
                    {probe.temperatureC !== undefined ? `${probe.temperatureC.toFixed(1)}°C` : '--'}
                  </span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{probe.weatherLabel ?? '--'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    体感{' '}
                    <span className="mono">
                      {probe.apparentTempC !== undefined
                        ? `${probe.apparentTempC.toFixed(1)}°C`
                        : '--'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="probe-metrics-grid">
                <div className="probe-metric">
                  <span className="probe-metric-label">
                    <Wind size={11} /> 地面风
                  </span>
                  <span className="probe-metric-val mono">
                    {probe.windSpeedKmh !== undefined ? `${Math.round(probe.windSpeedKmh)} km/h` : '--'}{' '}
                    {probe.windDirLabel ?? ''}
                  </span>
                </div>
                <div className="probe-metric">
                  <span className="probe-metric-label">
                    <Droplets size={11} /> 湿度 / 降水
                  </span>
                  <span className="probe-metric-val mono">
                    {probe.humidityPct ?? '--'}% / {probe.precipitationMm?.toFixed(1) ?? '0.0'} mm
                  </span>
                </div>
                <div className="probe-metric">
                  <span className="probe-metric-label">☁️ 总云量</span>
                  <span className="probe-metric-val mono">
                    {probe.cloudCoverPct !== undefined ? `${Math.round(probe.cloudCoverPct)}%` : '--'}
                  </span>
                </div>
                <div className="probe-metric">
                  <span className="probe-metric-label">
                    <Gauge size={11} /> 气压
                  </span>
                  <span className="probe-metric-val mono">
                    {probe.pressureHpa !== undefined ? `${Math.round(probe.pressureHpa)} hPa` : '--'}
                  </span>
                </div>
              </div>

              <div className="probe-source-footer mono">
                <span>来源: Open-Meteo ECMWF 模型</span>
                <span>{formatTimestampAndAge(probe.observedTime, '约15分钟内')}</span>
              </div>
            </>
          )}
        </div>
      )}

      {cameraMode === 'cupola' && (
        <>
          <div className="cupola-hud-frame" aria-hidden="true">
            <div className="cupola-corner tl" />
            <div className="cupola-corner tr" />
            <div className="cupola-corner bl" />
            <div className="cupola-corner br" />
          </div>
          <div
            className="glass-panel cupola-telemetry-bar"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="cupola-telemetry-main">
              <span className="cupola-badge">
                <Eye size={13} /> 穹顶舷窗视角
              </span>
              <strong className="cupola-station-title">
                {cupolaTelemetry?.name ?? '空间站轨道舷窗'}
              </strong>
              {cupolaTelemetry && (
                <div className="cupola-metrics mono">
                  <span>高度 {cupolaTelemetry.altKm.toFixed(0)} km</span>
                  <span>·</span>
                  <span>速度 {cupolaTelemetry.speedKms.toFixed(2)} km/s</span>
                  <span>·</span>
                  <span>{formatLatLon(cupolaTelemetry.lat, cupolaTelemetry.lon)}</span>
                  <span
                    className={`cupola-status-pill ${
                      cupolaTelemetry.sunlit ? 'is-sunlit' : 'is-shadow'
                    }`}
                  >
                    {cupolaTelemetry.sunlit ? <Sun size={10} /> : <Moon size={10} />}
                    {cupolaTelemetry.sunlit ? '阳照区' : '地影区'}
                  </span>
                </div>
              )}
            </div>
            <div className="cupola-controls-row">
              {liveEarthSatellites.length > 0 && (
                <div className="cupola-switch-row">
                  {liveEarthSatellites.map((sat) => (
                    <button
                      key={sat.noradId}
                      className={`hud-btn cupola-switch-btn ${
                        cupolaTelemetry?.noradId === sat.noradId ? 'active' : ''
                      }`}
                      onClick={() => enterStationCupola(sat.noradId)}
                      title={`切换至 ${sat.name} 舷窗`}
                    >
                      {sat.displayName}
                    </button>
                  ))}
                </div>
              )}
              <span className="cupola-hint">左键拖拽环视天际线</span>
              <button
                className="hud-btn amber active cupola-exit-btn"
                onClick={exitSpecialCameraMode}
                title="退出空间站舷窗视角 (Esc)"
              >
                <X size={12} /> 退出舷窗 (Esc)
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
