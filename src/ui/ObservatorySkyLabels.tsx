import { useCosmosStore } from '../store/useCosmosStore';

export function ObservatorySkyLabels() {
  const hudVisible = useCosmosStore((s) => s.hudVisible);
  const astroPhotoActive = useCosmosStore((s) => s.astroPhotoActive);
  const cameraMode = useCosmosStore((s) => s.cameraMode);
  const observatoryActive = useCosmosStore((s) => s.observatoryActive);
  const neoRadarActive = useCosmosStore((s) => s.neoRadar.radarActive);
  const skyLabels = useCosmosStore((s) => s.skyLabels);
  const radarLabels = useCosmosStore((s) => s.radarLabels);

  if (!hudVisible || astroPhotoActive) {
    return null;
  }

  const showSky = cameraMode === 'stargaze' && skyLabels.length > 0;
  const showRadar =
    observatoryActive && neoRadarActive && cameraMode === 'orbit' && radarLabels.length > 0;

  if (!showSky && !showRadar) {
    return null;
  }

  const list = showSky ? skyLabels : radarLabels;

  return (
    <div className="sky-labels-layer">
      {list.map((lbl) => (
        <div
          key={lbl.id}
          className={`sky-label-tag is-${lbl.kind}`}
          style={{
            transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -50%)`,
            color: lbl.color,
            opacity: lbl.opacity,
          }}
        >
          <span className="sky-label-main">{lbl.title}</span>
          {lbl.subtitle && <span className="sky-label-sub">{lbl.subtitle}</span>}
        </div>
      ))}
    </div>
  );
}
