import { Droplets, Flame, Gauge, MapPin, Wind, X } from 'lucide-react';
import { formatLatLon, formatTimestampAndAge } from '../services/liveEarthService';
import { useCosmosStore } from '../store/useCosmosStore';

export function LiveEarthOverlay() {
  const hudVisible = useCosmosStore((s) => s.hudVisible);
  const astroPhotoActive = useCosmosStore((s) => s.astroPhotoActive);
  const liveEarthConfig = useCosmosStore((s) => s.liveEarthConfig);
  const markers = useCosmosStore((s) => s.liveEarthMarkers);
  const probe = useCosmosStore((s) => s.earthWeatherProbe);

  const focusAndProbeEarthLocation = useCosmosStore((s) => s.focusAndProbeEarthLocation);
  const clearEarthWeatherProbe = useCosmosStore((s) => s.clearEarthWeatherProbe);

  if (!hudVisible || astroPhotoActive || !liveEarthConfig.active) {
    return null;
  }

  return (
    <>
      {liveEarthConfig.showEvents && markers.length > 0 && (
        <div className="live-earth-markers-layer">
          {markers.map((m) => {
            const badgeEmoji =
              m.category === 'severeStorms' ? '🌀' : m.category === 'volcanoes' ? '🌋' : '🔥';
            const shortTitle = m.title.length > 22 ? `${m.title.slice(0, 21)}…` : m.title;
            return (
              <button
                key={m.id}
                className={`earth-event-pin cat-${m.category}`}
                style={{
                  transform: `translate3d(${m.x}px, ${m.y}px, 0) translate(-50%, -115%)`,
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  focusAndProbeEarthLocation(m.lat, m.lon, m.title, {
                    title: m.title,
                    category: m.category,
                  });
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
    </>
  );
}
