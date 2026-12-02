import { create } from 'zustand';
import { cosmosAudio } from '../audio/CosmosAudio';
import {
  DAY,
  HOUR,
  M_SUN,
  schwarzschildRadius,
  temperatureToHex,
} from '../physics/constants';
import { computeCircularOrbitVelocity, findDominantBody } from '../physics/integrator';
import {
  OBSERVATORY_BOOKMARKS,
  OBSERVATORY_LOCATIONS,
} from '../data/skyCatalog';
import {
  computeNeoGeocentricState,
  CURATED_FALLBACK_NEOS,
  fetchLiveNeoCloseApproaches,
} from '../services/neoService';
import {
  computeAuroraIntensityFromWeather,
  DEFAULT_SOLAR_WEATHER,
  fetchLiveSolarWeather,
  loadSdoSunTexture,
} from '../services/spaceWeatherService';
import {
  clampJd,
  computeObserverSurfacePosMeters,
  dateToJulianDate,
  equatorialToWorldUnit,
  julianDateToDate,
} from '../physics/ephemeris';
import {
  computeBurnDuration,
  computeRemainingDv,
  computeTransferReferenceNode,
} from '../physics/orbitalMechanics';
import { SimulationEngine } from '../physics/SimulationEngine';
import { syncStarFromMass } from '../physics/stellar';
import { stepThermodynamics } from '../physics/thermodynamics';
import { lenVec3 } from '../physics/vec3';
import {
  ASTRO_TELESCOPE_PRESETS,
  DEFAULT_ASTRO_SETTINGS,
} from '../render/AstroPhotoPipeline';
import {
  computeDirectorTotalDuration,
  parseDirectorScript,
  serializeDirectorScript,
} from '../render/DirectorEngine';
import { GraphicsQuality, SceneManager } from '../render/SceneManager';
import { isMp4RecordingSupported } from '../render/VideoRecorder';
import {
  buildGeoSatTexturesFromBundle,
  computeSubsolarPoint,
  DEFAULT_LIVE_EARTH_CONFIG,
  DEFAULT_LIVE_EARTH_TELEMETRY,
  fetchGibsLatestTimestamps,
  fetchLiveCloudTexture,
  fetchLiveEarthEvents,
  fetchLiveEarthquakes,
  fetchLiveGeoSatBundle,
  fetchLivePrecipTexture,
  fetchLiveSatellites,
  fetchLiveSpaceWeather,
  fetchPointWeather,
  kpToAuroraIntensity,
  parseUtcTimestampMs,
} from '../services/liveEarthService';
import {
  createReturnWormholeBody,
  getWormholeDestinationName,
  SCENARIOS,
  WORMHOLE_DESTINATIONS,
} from '../scenarios/presets';
import { SPAWN_TEMPLATES } from '../scenarios/templates';
import {
  CosmosSaveData,
  createSavePayload,
  deleteLocalSave,
  downloadSaveAsJson,
  listLocalSaves,
  parseImportedSaveJson,
  saveToLocal,
} from '../storage/saveManager';
import {
  AstroPhotoSettings,
  AstroStackStatus,
  AstroTelescopePreset,
  BodySnapshot,
  CameraMode,
  CmeImpactEvent,
  CollisionEvent,
  CupolaTelemetry,
  DirectorFps,
  DirectorKeyframe,
  DirectorRecordingResult,
  DirectorResolution,
  DirectorVideoFormat,
  EarthWeatherProbe,
  GalaxySpectrumMode,
  KilonovaEvent,
  LaunchMode,
  LiveEarthEvent,
  LiveEarthEventCategory,
  LiveEarthQuake,
  LiveEarthSatelliteOmm,
  LiveEarthScreenMarker,
  LiveEarthTelemetry,
  LiveEarthVisualConfig,
  ManeuverNode,
  ManualThrustAxis,
  MissionState,
  NebulaSpectrumMode,
  NeoRadarState,
  ObservatorySkySettings,
  ObservatoryTab,
  ObservatoryTelemetry,
  OrbitForecastSummary,
  OrbitMarkerScreen,
  ReferenceFrameMode,
  ScaleMode,
  ScenarioDefinition,
  ScreenLabel,
  SdoChannel,
  SkyScreenLabel,
  SkyTargetOption,
  SolarWeatherTelemetry,
  SpacecraftHudTelemetry,
  SupernovaEvent,
  TidalDisruptionEvent,
  WormholeDestinationId,
} from '../types/cosmos';

interface CosmosState {
  scenarioId: string;
  paused: boolean;
  timeScale: number;
  simTime: number;
  fps: number;
  debrisCount: number;
  galaxyStarCount: number;

  // Visualization & Audio toggles
  graphicsQuality: GraphicsQuality;
  scaleMode: ScaleMode;
  showTrails: boolean;
  showGravityGrid: boolean;
  showHabitableZone: boolean;
  showVectors: boolean;
  showRocheLimits: boolean;
  showLabels: boolean;
  showSpaceWeatherField: boolean;
  autoThermo: boolean;
  audioMuted: boolean;

  hudVisible: boolean;
  bodyListOpen: boolean;
  saveModalOpen: boolean;
  directorOpen: boolean;
  directorKeyframes: DirectorKeyframe[];
  directorTimeSec: number;
  directorTotalSec: number;
  directorActiveIndex: number;
  directorPlaying: boolean;
  directorLoop: boolean;
  directorFormat: DirectorVideoFormat;
  directorResolution: DirectorResolution;
  directorFps: DirectorFps;
  directorIncludeAudio: boolean;
  recordingActive: boolean;
  recordingFormat: DirectorVideoFormat;
  recordingElapsedSec: number;
  lastRecording: DirectorRecordingResult | null;
  astroPhotoActive: boolean;
  astroSettings: AstroPhotoSettings;
  astroStackStatus: AstroStackStatus;
  wormholeTransit: {
    active: boolean;
    destinationName: string;
    phase: 'dive' | 'emerge';
  } | null;

  // Live Earth Weather & Space Weather State
  liveEarthConfig: LiveEarthVisualConfig;
  liveEarthTelemetry: LiveEarthTelemetry;
  liveEarthEvents: LiveEarthEvent[];
  liveEarthSatellites: LiveEarthSatelliteOmm[];
  liveEarthQuakes: LiveEarthQuake[];
  liveEarthMarkers: LiveEarthScreenMarker[];
  earthWeatherProbe: EarthWeatherProbe | null;
  cupolaStationId: number | null;
  cupolaTelemetry: CupolaTelemetry | null;

  // Spacecraft Orbital Mechanics, Maneuvers & Missions
  spacecraftTargetId: string | null;
  referenceFrameMode: ReferenceFrameMode;
  maneuverNodes: ManeuverNode[];
  spacecraftHud: SpacecraftHudTelemetry | null;
  orbitForecastSummary: OrbitForecastSummary | null;
  orbitMarkers: OrbitMarkerScreen[];
  activeMission: MissionState | null;
  soiWarpActive: boolean;

  // Live Cosmic Observatory & Ground Stargazing state
  observatoryActive: boolean;
  observatoryPanelOpen: boolean;
  observatoryTab: ObservatoryTab;
  observatorySkySettings: ObservatorySkySettings;
  observatoryTelemetry: ObservatoryTelemetry | null;
  skyLabels: SkyScreenLabel[];
  radarLabels: SkyScreenLabel[];
  neoRadar: NeoRadarState;
  solarWeather: SolarWeatherTelemetry;

  bodies: BodySnapshot[];
  screenLabels: ScreenLabel[];
  selectedBodyId: string | null;
  focusBodyId: string | null;
  cameraMode: CameraMode;
  cameraTargetName: string | null;
  flightGearIndex: number;
  flightSpeedUnits: number;

  spawnActive: boolean;
  selectedTemplateId: string;
  launchMode: LaunchMode;

  // Saves & Snapshots
  savedUniverses: CosmosSaveData[];
  snapshots: CosmosSaveData[];

  toast: string | null;

  engine: SimulationEngine | null;
  sceneManager: SceneManager | null;

  // Actions
  attachRuntime: (engine: SimulationEngine, sceneManager: SceneManager) => void;
  loadScenario: (scenarioId: string) => void;
  resetScenario: () => void;
  togglePause: () => void;
  setTimeScale: (secPerSec: number) => void;
  setScaleMode: (mode: ScaleMode) => void;
  toggleGraphicsQuality: () => void;

  toggleTrails: () => void;
  toggleGravityGrid: () => void;
  toggleHabitableZone: () => void;
  toggleVectors: () => void;
  toggleRocheLimits: () => void;
  toggleLabels: () => void;
  toggleSpaceWeatherField: () => void;
  toggleAutoThermo: () => void;
  toggleAudioMute: () => void;

  toggleHud: () => void;
  toggleBodyList: () => void;
  setSaveModalOpen: (open: boolean) => void;
  toggleDirectorOpen: () => void;
  setDirectorOpen: (open: boolean) => void;

  // Keyframe Choreography & Clean WebM Recording
  addDirectorKeyframe: (name?: string) => void;
  updateDirectorKeyframe: (id: string, patch: Partial<DirectorKeyframe>) => void;
  recaptureDirectorKeyframe: (id: string) => void;
  moveDirectorKeyframe: (id: string, delta: -1 | 1) => void;
  removeDirectorKeyframe: (id: string) => void;
  clearDirectorKeyframes: () => void;
  jumpToDirectorKeyframe: (id: string) => void;
  generateDirectorStoryboard: () => void;
  playDirectorScript: () => void;
  toggleDirectorPause: () => void;
  stopDirectorPlayback: () => void;
  seekDirectorTime: (timeSec: number) => void;
  setDirectorLoop: (loop: boolean) => void;
  setDirectorFormat: (format: DirectorVideoFormat) => void;
  setDirectorResolution: (res: DirectorResolution) => void;
  setDirectorFps: (fps: DirectorFps) => void;
  setDirectorIncludeAudio: (include: boolean) => void;
  recordDirectorScript: () => void;
  toggleFreeRecording: () => void;
  stopRecording: () => Promise<void>;
  exportDirectorScriptJson: () => void;
  importDirectorScriptJson: (text: string) => boolean;

  // Virtual Deep-Sky Astrophotography
  toggleAstroPhoto: () => void;
  setAstroPhotoActive: (active: boolean) => void;
  selectAstroTelescope: (preset: AstroTelescopePreset) => void;
  updateAstroSettings: (patch: Partial<AstroPhotoSettings>) => void;
  startAstroStacking: () => void;
  stopAstroStacking: () => void;
  resetAstroStack: () => void;
  exportAstroPhoto: () => void;

  // Live Earth Weather & Space Weather Actions
  setLiveEarthActive: (active: boolean) => void;
  updateLiveEarthConfig: (patch: Partial<LiveEarthVisualConfig>) => void;
  refreshLiveEarthData: (force?: boolean, silent?: boolean) => Promise<void>;
  probeEarthWeather: (
    lat: number,
    lon: number,
    labelOverride?: string,
    eventMeta?: { title: string; category: LiveEarthEventCategory },
    quakeMeta?: EarthWeatherProbe['quakeMeta']
  ) => Promise<void>;
  focusAndProbeEarthLocation: (
    lat: number,
    lon: number,
    labelOverride?: string,
    eventMeta?: { title: string; category: LiveEarthEventCategory },
    quakeMeta?: EarthWeatherProbe['quakeMeta']
  ) => void;
  clearEarthWeatherProbe: () => void;
  setLiveEarthMarkers: (markers: LiveEarthScreenMarker[]) => void;
  enterStationCupola: (noradId: number) => void;
  focusEarthSatellite: (noradId: number) => void;

  // Spacecraft Orbital Mechanics & Maneuver Actions
  setSpacecraftTarget: (targetId: string | null) => void;
  setReferenceFrameMode: (mode: ReferenceFrameMode) => void;
  createManeuverNode: (spacecraftId: string, timeOffsetSec?: number) => void;
  updateManeuverNode: (
    nodeId: string,
    patch: Partial<Pick<ManeuverNode, 'execSimTime' | 'prograde' | 'normal' | 'radial'>>
  ) => void;
  removeManeuverNode: (nodeId: string) => void;
  generateReferenceTransferNode: (spacecraftId: string) => void;
  executeManeuverNodeAuto: (nodeId: string) => void;
  warpSpacecraftToTargetSoi: (spacecraftId: string) => void;
  focusSpacecraftCloseUp: () => void;
  focusMissionOverview: () => void;
  loadNextSpaceflightMission: () => void;
  setSpacecraftManualThrust: (spacecraftId: string, axis: ManualThrustAxis | null) => void;
  syncSpacecraftHud: (
    hud: SpacecraftHudTelemetry | null,
    summary: OrbitForecastSummary | null,
    markers: OrbitMarkerScreen[],
    mission: MissionState | null
  ) => void;

  selectBody: (id: string | null) => void;
  focusBody: (id: string | null, zoomCloser?: boolean) => void;
  enterSurfaceView: (id: string) => void;
  cycleSurfaceSpot: () => void;
  toggleCinematicTour: () => void;
  toggleFreeFlight: () => void;
  shiftFlightGear: (delta: 1 | -1) => void;
  setFlightGear: (index: number) => void;
  exitSpecialCameraMode: () => void;
  deleteBody: (id: string) => void;

  setSpawnActive: (active: boolean) => void;
  setSelectedTemplateId: (templateId: string) => void;
  setLaunchMode: (mode: LaunchMode) => void;

  // Deep property editor actions
  scaleBodyMass: (id: string, factor: number) => void;
  setBodyMassKg: (id: string, massKg: number) => void;
  setBodyRadiusM: (id: string, radiusM: number) => void;
  scaleBodyVelocity: (id: string, factor: number) => void;
  setBodySpeedKmS: (id: string, speedKmS: number) => void;
  stabilizeBodyOrbit: (id: string) => void;
  updateBodyProps: (
    id: string,
    patch: Partial<{
      temperature: number;
      albedo: number;
      greenhouse: number;
      waterFraction: number;
      atmosphereDensity: number;
      auroraIntensity: number;
      lensShear: number;
      galaxyDustOpacity: number;
      galaxySpectrumMode: GalaxySpectrumMode;
      nebulaSpectrumMode: NebulaSpectrumMode;
      nebulaIrPenetration: number;
      nebulaDensity: number;
      wormholeThroatScale: number;
      wormholeLength: number;
      wormholeDestination: WormholeDestinationId;
      rotationHours: number;
      axialTiltDeg: number;
    }>
  ) => void;
  traverseWormhole: (bodyId: string) => void;
  setAndromedaViewPreset: (preset: 'earth' | 'face_on' | 'edge_on' | 'core') => void;
  setPillarsViewPreset: (preset: 'classic' | 'canyon' | 'muse_side' | 'tips') => void;
  triggerBodySupernova: (id: string) => void;
  launchSolarCME: (starId?: string, mode?: 'random' | 'target') => void;

  // Persistence, Snapshots & Photo
  takeSnapshot: () => void;
  restoreLatestSnapshot: () => void;
  saveUniverseLocal: (name: string) => void;
  loadSaveData: (save: CosmosSaveData) => void;
  removeLocalSave: (id: string) => void;
  exportCurrentJson: (name?: string) => void;
  importSaveJsonText: (text: string) => boolean;
  captureScreenshot: () => void;

  syncTelemetry: (fps: number) => void;
  setScreenLabels: (labels: ScreenLabel[]) => void;
  pushCollisionToast: (event: CollisionEvent) => void;
  pushTidalToast: (event: TidalDisruptionEvent) => void;
  pushSupernovaToast: (event: SupernovaEvent) => void;
  pushKilonovaToast: (event: KilonovaEvent) => void;
  pushCmeImpactToast: (event: CmeImpactEvent) => void;
  showToast: (msg: string) => void;

  // Live Cosmic Observatory actions
  setObservatoryPanelOpen: (open: boolean) => void;
  setObservatoryTab: (tab: ObservatoryTab) => void;
  setObservatoryDateUtc: (utcMs: number) => void;
  jumpToObservatoryBookmark: (bookmarkId: string) => void;
  releaseObservatoryToNBody: () => void;
  relockObservatoryEphemeris: () => void;
  enterStargazeView: (lat?: number, lon?: number, label?: string) => void;
  selectObservatoryLocation: (locationId: string) => void;
  setCustomObservatoryCoords: (lat: number, lon: number, label?: string) => void;
  updateObservatorySkySettings: (patch: Partial<ObservatorySkySettings>) => void;
  toggleEarthPickToLand: () => void;
  handleObservatoryEarthPicked: (lat: number, lon: number) => void;
  slewToSkyTarget: (target: SkyTargetOption) => void;
  openGroundAstroPhoto: () => void;
  requestBrowserGeolocation: () => void;
  setObservatoryTelemetry: (telemetry: ObservatoryTelemetry) => void;
  setSkyLabels: (labels: SkyScreenLabel[]) => void;
  setRadarLabels: (labels: SkyScreenLabel[]) => void;
  refreshNeoRadar: (force?: boolean) => Promise<void>;
  selectNeoAndOpenRadar: (des: string) => void;
  jumpToNeoPerigee: (des: string, offsetHours?: number) => void;
  exitNeoRadar: () => void;
  spawnNeoIntoNBody: (des: string) => void;
  refreshSolarWeather: (force?: boolean) => Promise<void>;
  setSdoChannel: (channel: SdoChannel) => void;
  setSdo3dSunEnabled: (enabled: boolean) => Promise<void>;
  focusObservatorySun: () => void;
  triggerLiveSolarStorm: () => void;
}

let toastTimer: number | null = null;
let liveEarthRefreshSeq = 0;
let liveEarthProbeSeq = 0;
let sdoSunTexSeq = 0;
let liveEarthAutoRefreshTimer: number | null = null;

function syncLiveEarthAutoRefreshTimer(active: boolean, onTick: () => void) {
  if (liveEarthAutoRefreshTimer !== null) {
    window.clearInterval(liveEarthAutoRefreshTimer);
    liveEarthAutoRefreshTimer = null;
  }
  if (active) {
    liveEarthAutoRefreshTimer = window.setInterval(onTick, 15 * 60_000);
  }
}

function applyMassUpdate(
  body: NonNullable<ReturnType<SimulationEngine['getBody']>>,
  nextMass: number
) {
  const prevMass = Math.max(body.mass, 1);
  const clampedMass = Math.max(1e15, Math.min(200 * M_SUN, nextMass));
  const ratio = clampedMass / prevMass;
  body.mass = clampedMass;

  if (body.category === 'black_hole' && !body.isWormhole) {
    body.radius = schwarzschildRadius(body.mass);
  } else if (body.category === 'star') {
    syncStarFromMass(body);
  } else if (body.category !== 'neutron_star' && !body.isWormhole) {
    body.radius *= Math.cbrt(ratio);
    if (body.mass >= 0.075 * M_SUN) {
      body.category = 'star';
      syncStarFromMass(body);
    }
  }
}

export const useCosmosStore = create<CosmosState>((set, get) => ({
  scenarioId: SCENARIOS[0].id,
  paused: false,
  timeScale: 15 * DAY,
  simTime: 0,
  fps: 60,
  debrisCount: 0,
  galaxyStarCount: 0,

  graphicsQuality: 'high',
  scaleMode: 'playable',
  showTrails: true,
  showGravityGrid: false,
  showHabitableZone: false,
  showVectors: false,
  showRocheLimits: false,
  showLabels: false,
  showSpaceWeatherField: true,
  autoThermo: true,
  audioMuted: false,

  hudVisible: true,
  bodyListOpen: false,
  saveModalOpen: false,
  directorOpen: false,
  directorKeyframes: [],
  directorTimeSec: 0,
  directorTotalSec: 0,
  directorActiveIndex: 0,
  directorPlaying: false,
  directorLoop: false,
  directorFormat: isMp4RecordingSupported() ? 'mp4' : 'webm',
  directorResolution: '720p',
  directorFps: 30,
  directorIncludeAudio: false,
  recordingActive: false,
  recordingFormat: 'mp4',
  recordingElapsedSec: 0,
  lastRecording: null,
  astroPhotoActive: false,
  astroSettings: { ...DEFAULT_ASTRO_SETTINGS },
  astroStackStatus: {
    stacking: false,
    stackedFrames: 0,
    targetFrames: DEFAULT_ASTRO_SETTINGS.targetFrames,
    totalExposureSec: 0,
    snrGain: 1,
    completed: false,
  },
  wormholeTransit: null,
  liveEarthConfig: { ...DEFAULT_LIVE_EARTH_CONFIG },
  liveEarthTelemetry: { ...DEFAULT_LIVE_EARTH_TELEMETRY },
  liveEarthEvents: [],
  liveEarthSatellites: [],
  liveEarthQuakes: [],
  liveEarthMarkers: [],
  earthWeatherProbe: null,
  cupolaStationId: null,
  cupolaTelemetry: null,
  spacecraftTargetId: null,
  referenceFrameMode: 'inertial',
  maneuverNodes: [],
  spacecraftHud: null,
  orbitForecastSummary: null,
  orbitMarkers: [],
  activeMission: null,
  soiWarpActive: false,

  observatoryActive: false,
  observatoryPanelOpen: true,
  observatoryTab: 'ephemeris',
  observatorySkySettings: {
    showAtmosphere: true,
    showConstellations: true,
    showStarLabels: true,
    showMessier: true,
    showHorizonGrid: true,
    showEquatorialGrid: false,
    showEcliptic: true,
    bortleScale: 1,
  },
  observatoryTelemetry: null,
  skyLabels: [],
  radarLabels: [],
  neoRadar: {
    loading: false,
    source: 'idle',
    lastUpdatedIso: null,
    items: CURATED_FALLBACK_NEOS,
    selectedDes: CURATED_FALLBACK_NEOS[0].des,
    radarActive: false,
  },
  solarWeather: { ...DEFAULT_SOLAR_WEATHER },

  bodies: [],
  screenLabels: [],
  selectedBodyId: null,
  focusBodyId: null,
  cameraMode: 'orbit',
  cameraTargetName: null,
  flightGearIndex: 3,
  flightSpeedUnits: 0,

  spawnActive: false,
  selectedTemplateId: SPAWN_TEMPLATES[0].id,
  launchMode: 'orbit',

  savedUniverses: listLocalSaves(),
  snapshots: [],

  toast: null,

  engine: null,
  sceneManager: null,

  attachRuntime: (engine, sceneManager) => {
    set({ engine, sceneManager });
    get().loadScenario(get().scenarioId);
  },

  loadScenario: (scenarioId) => {
    const { engine, sceneManager, autoThermo } = get();
    const scenario: ScenarioDefinition =
      SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
    if (!engine || !sceneManager) return;

    if (sceneManager.isVideoRecording()) {
      void sceneManager.stopVideoRecording();
    }
    if (get().astroPhotoActive) {
      sceneManager.resetAstroStack();
    }

    const bodies = scenario.createBodies();
    engine.autoThermo = autoThermo;
    engine.loadBodies(bodies, scenario.defaultTimeScale);

    if (scenario.setupGalaxy) {
      scenario.setupGalaxy(
        (core, count, innerR, outerR, tiltX, tiltZ, spin, hue) =>
          engine.galaxy.spawnSpiralDisk(core, count, innerR, outerR, tiltX, tiltZ, spin, hue),
        engine.bodies
      );
    }

    const nextScaleMode = scenario.defaultScaleMode ?? 'playable';
    sceneManager.scaleMode = nextScaleMode;

    sceneManager.frameScenario(
      scenario.defaultCameraDistanceAU,
      scenario.defaultFocusBodyName,
      scenario.defaultCameraAngles
    );
    sceneManager.setSpawnMode(false, null, get().launchMode);
    const enableGrid = Boolean(scenario.defaultShowGravityGrid);
    sceneManager.showGravityGrid = enableGrid;
    const nextShowLabels = scenario.missionConfig ? true : get().showLabels;
    sceneManager.showLabels = nextShowLabels;

    const nextRefFrame: ReferenceFrameMode = scenario.defaultReferenceFrame ?? 'inertial';
    const targetBody = scenario.defaultTargetBodyName
      ? engine.bodies.find((b) => b.alive && b.name === scenario.defaultTargetBodyName) ?? null
      : null;
    sceneManager.setReferenceFrameMode(nextRefFrame);
    sceneManager.setSpacecraftTarget(targetBody?.id ?? null);

    if (scenario.missionConfig) {
      engine.initMission(scenario.missionConfig);
      const missionCraft = engine.bodies.find(
        (b) => b.alive && b.category === 'spacecraft' && b.name === scenario.missionConfig?.spacecraftName
      );
      if (missionCraft) {
        sceneManager.selectedBodyId = missionCraft.id;
      }
    }

    if (scenario.autoLaunchCme) {
      engine.launchCME();
      cosmosAudio.playCmeLaunch();
    }

    const prevLiveConfig = get().liveEarthConfig;
    const isLiveEarthPreset = scenario.id === 'live_earth';
    const isObservatoryPreset = scenario.id === 'live_observatory';
    const nextLiveConfig: LiveEarthVisualConfig = {
      ...prevLiveConfig,
      active: isLiveEarthPreset,
    };
    sceneManager.setLiveEarthConfig(nextLiveConfig);
    sceneManager.setEarthProbeCoords(null);
    sdoSunTexSeq++;
    sceneManager.setLiveSdoSun(null, '0171', false);

    if (isObservatoryPreset) {
      const nowJd = dateToJulianDate(new Date());
      engine.enableEphemerisLock(nowJd);
      sceneManager.setObservatorySkySettings(get().observatorySkySettings);
      sceneManager.setNeoRadarState(false, null);
      sceneManager.setObservatoryActive(true);
    } else {
      sceneManager.setNeoRadarState(false, null);
      sceneManager.setSolarActivityBoost(0);
      sceneManager.setObservatoryActive(false);
    }

    set({
      scenarioId: scenario.id,
      paused: false,
      scaleMode: nextScaleMode,
      timeScale: scenario.defaultTimeScale,
      simTime: 0,
      debrisCount: 0,
      galaxyStarCount: engine.galaxy.stars.length,
      showGravityGrid: enableGrid,
      showLabels: nextShowLabels,
      cameraMode: 'orbit',
      cameraTargetName: null,
      spawnActive: false,
      observatoryActive: isObservatoryPreset,
      observatoryPanelOpen: isObservatoryPreset ? true : get().observatoryPanelOpen,
      skyLabels: [],
      radarLabels: [],
      neoRadar: {
        ...get().neoRadar,
        radarActive: false,
      },
      solarWeather: {
        ...get().solarWeather,
        sdo3dEnabled: false,
        sdo3dLoading: false,
      },
      directorKeyframes: [],
      directorTimeSec: 0,
      directorTotalSec: 0,
      directorActiveIndex: 0,
      directorPlaying: false,
      liveEarthConfig: nextLiveConfig,
      liveEarthEvents: [],
      liveEarthSatellites: [],
      liveEarthQuakes: [],
      liveEarthMarkers: [],
      earthWeatherProbe: null,
      cupolaStationId: null,
      cupolaTelemetry: null,
      spacecraftTargetId: targetBody?.id ?? null,
      referenceFrameMode: nextRefFrame,
      maneuverNodes: [],
      spacecraftHud: null,
      orbitForecastSummary: null,
      orbitMarkers: [],
      activeMission: engine.activeMission
        ? { ...engine.activeMission, steps: engine.activeMission.steps.map((s) => ({ ...s })) }
        : null,
      soiWarpActive: false,
      astroStackStatus: {
        stacking: false,
        stackedFrames: 0,
        targetFrames: get().astroSettings.targetFrames,
        totalExposureSec: 0,
        snrGain: 1,
        completed: false,
      },
      selectedBodyId: sceneManager.selectedBodyId,
      focusBodyId: sceneManager.focusBodyId,
      bodies: engine.getBodySnapshots(),
    });
    syncLiveEarthAutoRefreshTimer(isLiveEarthPreset, () => {
      if (get().liveEarthConfig.active) {
        void get().refreshLiveEarthData(false, true);
      }
    });
    if (isLiveEarthPreset) {
      void get().refreshLiveEarthData(false);
    }
    if (isObservatoryPreset) {
      void get().refreshNeoRadar(false);
      void get().refreshSolarWeather(false);
    }
    get().showToast(`已载入预设：${scenario.name}`);
  },

  resetScenario: () => {
    get().loadScenario(get().scenarioId);
  },

  togglePause: () => {
    const { engine, paused } = get();
    if (!engine) return;
    engine.cancelSoiWarp();
    engine.paused = !paused;
    set({ paused: engine.paused, soiWarpActive: false });
  },

  setTimeScale: (secPerSec) => {
    const { engine } = get();
    if (!engine) return;
    engine.cancelSoiWarp();
    engine.timeScale = secPerSec;
    if (engine.paused && secPerSec > 0) {
      engine.paused = false;
      set({ paused: false });
    }
    set({ timeScale: secPerSec, soiWarpActive: false });
  },

  setScaleMode: (mode) => {
    const { sceneManager } = get();
    if (sceneManager) sceneManager.scaleMode = mode;
    set({ scaleMode: mode });
    get().showToast(mode === 'real' ? '已切换至：真实天文比例' : '已切换至：智能视觉缩放');
  },

  toggleGraphicsQuality: () => {
    const { sceneManager, graphicsQuality } = get();
    const next: GraphicsQuality = graphicsQuality === 'high' ? 'fast' : 'high';
    if (sceneManager) sceneManager.setGraphicsQuality(next);
    set({ graphicsQuality: next });
    get().showToast(
      next === 'fast'
        ? '⚡ 已切换至：极致流畅模式（直出渲染，关闭泛光）'
        : '✨ 已切换至：高画质模式（开启 HDR 泛光）'
    );
  },

  toggleTrails: () => {
    const { sceneManager, showTrails } = get();
    const next = !showTrails;
    if (sceneManager) sceneManager.showTrails = next;
    set({ showTrails: next });
  },

  toggleGravityGrid: () => {
    const { sceneManager, showGravityGrid } = get();
    const next = !showGravityGrid;
    if (sceneManager) sceneManager.showGravityGrid = next;
    set({ showGravityGrid: next });
    get().showToast(next ? '已开启：3D 时空弯曲引力网格' : '已关闭：时空弯曲引力网格');
  },

  toggleHabitableZone: () => {
    const { sceneManager, showHabitableZone } = get();
    const next = !showHabitableZone;
    if (sceneManager) sceneManager.showHabitableZone = next;
    set({ showHabitableZone: next });
  },

  toggleVectors: () => {
    const { sceneManager, showVectors } = get();
    const next = !showVectors;
    if (sceneManager) sceneManager.showVectors = next;
    set({ showVectors: next });
  },

  toggleRocheLimits: () => {
    const { sceneManager, showRocheLimits } = get();
    const next = !showRocheLimits;
    if (sceneManager) sceneManager.showRocheLimits = next;
    set({ showRocheLimits: next });
  },

  toggleLabels: () => {
    const { sceneManager, showLabels } = get();
    const next = !showLabels;
    if (sceneManager) sceneManager.showLabels = next;
    set({ showLabels: next, screenLabels: next ? get().screenLabels : [] });
  },

  toggleSpaceWeatherField: () => {
    const { sceneManager, showSpaceWeatherField } = get();
    const next = !showSpaceWeatherField;
    if (sceneManager) sceneManager.showSpaceWeatherField = next;
    set({ showSpaceWeatherField: next });
    get().showToast(
      next
        ? '已开启 NASA SVS 科学视图：显示太阳风带电粒子流与 3D 磁力线'
        : '已切换至纯肉眼光学模式：仅保留可见耀斑、日珥与地球极光'
    );
  },

  toggleAutoThermo: () => {
    const { engine, autoThermo } = get();
    const next = !autoThermo;
    if (engine) engine.autoThermo = next;
    set({ autoThermo: next });
    get().showToast(
      next ? '已开启：动态热力学与气候演化' : '已暂停：自动热力学演化（保留手动温度）'
    );
  },

  toggleAudioMute: () => {
    const next = !get().audioMuted;
    cosmosAudio.setMuted(next);
    set({ audioMuted: next });
    get().showToast(next ? '🔇 已静音宇宙音效' : '🔊 已开启程序化太空音效');
  },

  toggleHud: () => set((s) => ({ hudVisible: !s.hudVisible })),

  toggleBodyList: () => {
    const { bodyListOpen, astroPhotoActive, sceneManager } = get();
    const next = !bodyListOpen;
    if (next && astroPhotoActive) {
      sceneManager?.setAstroPhotoActive(false);
    }
    set({
      bodyListOpen: next,
      ...(next ? { directorOpen: false, astroPhotoActive: false } : {}),
    });
  },

  setSaveModalOpen: (open) => {
    if (open) set({ savedUniverses: listLocalSaves() });
    set({ saveModalOpen: open });
  },

  toggleDirectorOpen: () => {
    const { directorOpen, astroPhotoActive, sceneManager } = get();
    const next = !directorOpen;
    if (next && astroPhotoActive) {
      sceneManager?.setAstroPhotoActive(false);
    }
    set({
      directorOpen: next,
      ...(next ? { bodyListOpen: false, astroPhotoActive: false } : {}),
    });
  },

  setDirectorOpen: (open) => {
    const { astroPhotoActive, sceneManager } = get();
    if (open && astroPhotoActive) {
      sceneManager?.setAstroPhotoActive(false);
    }
    set({
      directorOpen: open,
      ...(open ? { bodyListOpen: false, astroPhotoActive: false } : {}),
    });
  },

  toggleAstroPhoto: () => {
    get().setAstroPhotoActive(!get().astroPhotoActive);
  },

  setAstroPhotoActive: (active) => {
    const { sceneManager, astroSettings } = get();
    sceneManager?.setAstroPhotoActive(active, astroSettings);
    set({
      astroPhotoActive: active,
      ...(active ? { bodyListOpen: false, directorOpen: false } : {}),
    });
    if (active) {
      get().showToast('🔭 已进入虚拟深空天文摄影台（可切换光学目镜与长曝光堆栈）');
    }
  },

  selectAstroTelescope: (preset) => {
    const spec = ASTRO_TELESCOPE_PRESETS[preset];
    get().updateAstroSettings({
      telescope: preset,
      focalLengthMm: spec.defaultFocalMm,
      eyepieceMask: spec.defaultEyepieceMask,
      spikeStrength: spec.defaultSpikeStrength,
    });
    get().showToast(`🔭 已切换光学系统：${spec.label}（${spec.defaultFocalMm}mm）`);
  },

  updateAstroSettings: (patch) => {
    const { sceneManager, astroSettings } = get();
    const next: AstroPhotoSettings = { ...astroSettings, ...patch };
    sceneManager?.updateAstroPhotoSettings(next);
    set({ astroSettings: next });
  },

  startAstroStacking: () => {
    const { sceneManager, astroSettings } = get();
    if (!sceneManager) return;
    sceneManager.startAstroStacking();
    get().showToast(
      `📸 开始长曝光堆栈（目标 ${astroSettings.targetFrames} 帧 · ISO ${astroSettings.iso}）`
    );
  },

  stopAstroStacking: () => {
    get().sceneManager?.stopAstroStacking();
    get().showToast('🖼 已定格堆栈主底片，可在「暗房出片」微调拉伸曲线');
  },

  resetAstroStack: () => {
    get().sceneManager?.resetAstroStack();
    get().showToast('↺ 已恢复实时取景预览');
  },

  exportAstroPhoto: () => {
    const { sceneManager, scenarioId, selectedBodyId, engine, astroStackStatus } = get();
    if (!sceneManager) return;
    const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
    const targetName =
      (selectedBodyId ? engine?.getBody(selectedBodyId)?.name : null) ??
      scenario.defaultFocusBodyName ??
      null;
    const res = sceneManager.exportAstroPhoto(scenario.name, targetName);
    cosmosAudio.playSpawnPing();
    get().showToast(
      astroStackStatus.stackedFrames > 0
        ? `📷 已出片（${astroStackStatus.stackedFrames} 帧堆栈）：${res.filename}`
        : `📷 已出片（实时光学观测）：${res.filename}`
    );
  },

  setLiveEarthActive: (active) => {
    const { sceneManager, liveEarthConfig, cameraMode } = get();
    const nextConfig: LiveEarthVisualConfig = { ...liveEarthConfig, active };
    if (!active && cameraMode === 'cupola') {
      sceneManager?.exitSpecialCameraMode(true);
    }
    sceneManager?.setLiveEarthConfig(nextConfig);
    if (!active) {
      liveEarthRefreshSeq++;
      liveEarthProbeSeq++;
      syncLiveEarthAutoRefreshTimer(false, () => {});
      sceneManager?.setEarthProbeCoords(null);
      set({
        liveEarthConfig: nextConfig,
        liveEarthEvents: [],
        liveEarthSatellites: [],
        liveEarthQuakes: [],
        liveEarthMarkers: [],
        earthWeatherProbe: null,
        cupolaStationId: null,
        cupolaTelemetry: null,
        liveEarthTelemetry: { ...get().liveEarthTelemetry, loading: false },
      });
      get().showToast('🌍 已退出实时地球气象模式（恢复物理沙盒云图）');
      return;
    }

    set({ liveEarthConfig: nextConfig });
    syncLiveEarthAutoRefreshTimer(true, () => {
      if (get().liveEarthConfig.active) {
        void get().refreshLiveEarthData(false, true);
      }
    });
    void get().refreshLiveEarthData(false);
  },

  updateLiveEarthConfig: (patch) => {
    const { sceneManager, liveEarthConfig, liveEarthTelemetry } = get();
    const nextConfig: LiveEarthVisualConfig = { ...liveEarthConfig, ...patch };
    sceneManager?.setLiveEarthConfig(nextConfig);
    const anyMarkers = nextConfig.showEvents || nextConfig.showSatellites || nextConfig.showQuakes;
    set({
      liveEarthConfig: nextConfig,
      liveEarthMarkers: nextConfig.active && anyMarkers ? get().liveEarthMarkers : [],
    });
    if (
      patch.cloudSource &&
      patch.cloudSource !== 'ecmwf' &&
      nextConfig.active &&
      liveEarthTelemetry.geoSatStatus !== 'live' &&
      !liveEarthTelemetry.loading
    ) {
      void get().refreshLiveEarthData(false);
    }
  },

  refreshLiveEarthData: async (force = false, silent = false) => {
    const reqId = ++liveEarthRefreshSeq;
    const sub = computeSubsolarPoint(new Date());
    set({
      liveEarthTelemetry: {
        ...get().liveEarthTelemetry,
        loading: silent ? get().liveEarthTelemetry.loading : true,
        subsolarLat: sub.latDeg,
        subsolarLon: sub.lonDeg,
      },
    });

    const [cloudRes, precipRes, geoBundleRes, gibsCapRes, swRes, eventsRes, satRes, quakeRes] =
      await Promise.allSettled([
        fetchLiveCloudTexture(force),
        fetchLivePrecipTexture(force),
        fetchLiveGeoSatBundle(force),
        fetchGibsLatestTimestamps(force),
        fetchLiveSpaceWeather(),
        fetchLiveEarthEvents(),
        fetchLiveSatellites(force),
        fetchLiveEarthquakes(force),
      ]);

    const cloudGrid = cloudRes.status === 'fulfilled' ? cloudRes.value : null;
    const cloudTex = cloudGrid?.tex ?? null;
    const precipTex = precipRes.status === 'fulfilled' ? precipRes.value : null;
    const geoBundle = geoBundleRes.status === 'fulfilled' ? geoBundleRes.value : null;
    const gibsTimes =
      gibsCapRes.status === 'fulfilled'
        ? gibsCapRes.value
        : { geoSatTime: null, precipTime: null };
    const geoBuilt = geoBundle
      ? buildGeoSatTexturesFromBundle(geoBundle, cloudGrid?.coverGrid128x64 ?? null)
      : null;
    const sw =
      swRes.status === 'fulfilled'
        ? swRes.value
        : { kpIndex: null, kpObservedAt: null, ovationTex: null, ovationTime: null };
    const events = eventsRes.status === 'fulfilled' ? eventsRes.value : [];
    const sats =
      satRes.status === 'fulfilled'
        ? satRes.value
        : { items: [], updatedAt: null, isFallback: true };
    const quakeData =
      quakeRes.status === 'fulfilled' ? quakeRes.value : { items: [], latestAt: null };

    // Discard stale responses if toggled OFF or superseded
    if (reqId !== liveEarthRefreshSeq || !get().liveEarthConfig.active) {
      cloudTex?.dispose();
      precipTex?.dispose();
      geoBuilt?.maskTex.dispose();
      geoBuilt?.colorTex.dispose();
      sw.ovationTex?.dispose();
      return;
    }

    const { sceneManager, engine } = get();
    sceneManager?.setLiveEarthTextures({
      cloudTex,
      precipTex,
      ovationTex: sw.ovationTex,
      geoSatMaskTex: geoBuilt?.maskTex ?? null,
      geoSatColorTex: geoBuilt?.colorTex ?? null,
    });
    sceneManager?.setLiveEarthEvents(events);
    sceneManager?.setLiveEarthDynamicLayers({
      windGrid: cloudGrid?.windGrid128x64 ?? null,
      satellites: sats.items,
      quakes: quakeData.items,
    });

    if (sw.kpIndex !== null && engine) {
      const liveAuroraVal = kpToAuroraIntensity(sw.kpIndex);
      for (const b of engine.bodies) {
        if (b.alive && b.name.includes('地球')) {
          b.auroraIntensity = liveAuroraVal;
        }
      }
      set({ bodies: engine.getBodySnapshots() });
    }

    let eventsLatestAt: string | null = null;
    let eventsLatestMs = -Infinity;
    for (const ev of events) {
      const ms = parseUtcTimestampMs(ev.date);
      if (ms !== null && ms > eventsLatestMs) {
        eventsLatestMs = ms;
        eventsLatestAt = ev.date;
      }
    }

    const subNow = computeSubsolarPoint(new Date());
    const cloudsStatus = cloudTex ? 'live' : 'offline';
    const windStatus = cloudGrid?.windGrid128x64 ? 'live' : 'offline';
    const geoSatStatus = geoBuilt ? 'live' : 'offline';
    const precipStatus = precipTex ? 'live' : 'offline';
    const spaceWeatherStatus = sw.kpIndex !== null || sw.ovationTex ? 'live' : 'offline';
    const eventsStatus = events.length > 0 ? 'live' : 'offline';
    const satellitesStatus =
      sats.items.length === 0 ? 'offline' : sats.isFallback ? 'fallback' : 'live';
    const quakesStatus = quakeData.items.length > 0 ? 'live' : 'offline';

    set({
      liveEarthEvents: events,
      liveEarthSatellites: sats.items,
      liveEarthQuakes: quakeData.items,
      liveEarthTelemetry: {
        loading: false,
        lastUpdatedIso: new Date().toISOString(),
        cloudsStatus,
        windStatus,
        geoSatStatus,
        precipStatus,
        spaceWeatherStatus,
        eventsStatus,
        satellitesStatus,
        quakesStatus,
        ecmwfObservedAt: cloudGrid?.observedAt ?? null,
        geoSatObservedAt: gibsTimes.geoSatTime,
        precipObservedAt: gibsTimes.precipTime,
        eventsLatestAt,
        satellitesUpdatedAt: sats.updatedAt,
        satelliteCount: sats.items.length,
        quakesLatestAt: quakeData.latestAt,
        quakeCount: quakeData.items.length,
        kpIndex: sw.kpIndex,
        kpObservedAt: sw.kpObservedAt,
        ovationTime: sw.ovationTime,
        eventCount: events.length,
        subsolarLat: subNow.latDeg,
        subsolarLon: subNow.lonDeg,
      },
    });

    const okParts: string[] = [];
    if (cloudsStatus === 'live') okParts.push('ECMWF 云图与风场');
    if (geoSatStatus === 'live') okParts.push('向日葵/GOES');
    if (satellitesStatus === 'live') okParts.push(`${sats.items.length} 颗空间站`);
    if (quakesStatus === 'live') okParts.push(`${quakeData.items.length} 次地震`);
    if (sw.kpIndex !== null) okParts.push(`Kp ${sw.kpIndex.toFixed(1)}`);

    if (!silent) {
      if (okParts.length > 0) {
        get().showToast(`🌐 实时地球已同步：${okParts.join(' · ')}`);
      } else {
        get().showToast('⚠️ 在线气象源暂时不可达，已自动回退本地高清离线云图');
      }
    }
  },

  probeEarthWeather: async (lat, lon, labelOverride, eventMeta, quakeMeta) => {
    const reqId = ++liveEarthProbeSeq;
    const { sceneManager } = get();
    sceneManager?.setEarthProbeCoords({ lat, lon });

    set({
      earthWeatherProbe: {
        lat,
        lon,
        label: labelOverride ?? `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`,
        loading: true,
        eventTitle: eventMeta?.title,
        eventCategory: eventMeta?.category,
        quakeMeta,
      },
    });

    const result = await fetchPointWeather(lat, lon, labelOverride, eventMeta, quakeMeta);
    if (reqId !== liveEarthProbeSeq || !get().liveEarthConfig.active) return;
    set({ earthWeatherProbe: result });
  },

  focusAndProbeEarthLocation: (lat, lon, labelOverride, eventMeta, quakeMeta) => {
    const { sceneManager, engine } = get();
    if (!sceneManager || !engine) return;
    const earth = engine.bodies.find((b) => b.alive && b.name.includes('地球'));
    if (earth) {
      sceneManager.focusEarthLatLon(lat, lon);
      set({
        selectedBodyId: earth.id,
        focusBodyId: earth.id,
        cameraMode: 'orbit',
        cameraTargetName: null,
        cupolaStationId: null,
        cupolaTelemetry: null,
      });
    }
    void get().probeEarthWeather(lat, lon, labelOverride, eventMeta, quakeMeta);
  },

  clearEarthWeatherProbe: () => {
    liveEarthProbeSeq++;
    get().sceneManager?.setEarthProbeCoords(null);
    set({ earthWeatherProbe: null });
  },

  setLiveEarthMarkers: (markers) => set({ liveEarthMarkers: markers }),

  enterStationCupola: (noradId) => {
    const { sceneManager, engine, liveEarthConfig } = get();
    if (!sceneManager || !engine) return;
    if (!liveEarthConfig.active) {
      get().setLiveEarthActive(true);
    }
    const sat = get().liveEarthSatellites.find((s) => s.noradId === noradId);
    sceneManager.enterStationCupola(noradId);
    set({
      cupolaStationId: noradId,
      cameraMode: 'cupola',
    });
    if (sat) {
      get().showToast(`🛰️ 已进入「${sat.displayName}」穹顶舱舷窗视角（拖拽环视，Esc 退出）`);
    }
  },

  focusEarthSatellite: (noradId) => {
    const { sceneManager, engine } = get();
    if (!sceneManager || !engine) return;
    const sat = get().liveEarthSatellites.find((s) => s.noradId === noradId);
    sceneManager.focusEarthSatellite(noradId);
    set({
      cupolaStationId: null,
      cupolaTelemetry: null,
    });
    if (sat) {
      get().showToast(`🛰️ 已聚焦实时过境目标：${sat.displayName}`);
    }
  },

  setSpacecraftTarget: (targetId) => {
    const { sceneManager } = get();
    sceneManager?.setSpacecraftTarget(targetId);
    set({ spacecraftTargetId: targetId });
  },

  setReferenceFrameMode: (mode) => {
    const { sceneManager } = get();
    sceneManager?.setReferenceFrameMode(mode);
    set({ referenceFrameMode: mode });
    get().showToast(
      mode === 'rotating'
        ? '已切换至：双星共转参考系（可直观查看 8 字自由返回轨道）'
        : '已切换至：惯性参考系'
    );
  },

  createManeuverNode: (spacecraftId, timeOffsetSec = 600) => {
    const { engine, sceneManager } = get();
    if (!engine) return;
    const craft = engine.getBody(spacecraftId);
    if (!craft || !craft.propulsion) return;

    // Replace existing node for cleanliness
    engine.maneuverNodes = engine.maneuverNodes.filter((n) => n.spacecraftId !== spacecraftId);
    const id = `node_${Date.now()}`;
    const node: ManeuverNode = {
      id,
      spacecraftId,
      execSimTime: engine.simTime + Math.max(30, timeOffsetSec),
      prograde: 100,
      normal: 0,
      radial: 0,
      totalDv: 100,
      burnDurationSec: computeBurnDuration(craft.propulsion, 100),
      autoExecute: false,
      state: 'planned',
      remainingDv: 100,
    };
    engine.maneuverNodes.push(node);
    sceneManager?.invalidateOrbitForecast();
    set({ maneuverNodes: engine.maneuverNodes.map((n) => ({ ...n })) });
    cosmosAudio.playSpawnPing();
  },

  updateManeuverNode: (nodeId, patch) => {
    const { engine, sceneManager } = get();
    if (!engine) return;
    const node = engine.maneuverNodes.find((n) => n.id === nodeId);
    if (!node || node.state === 'burning' || node.state === 'done') return;

    if (patch.execSimTime !== undefined) {
      node.execSimTime = Math.max(engine.simTime + 10, patch.execSimTime);
    }
    if (patch.prograde !== undefined) node.prograde = patch.prograde;
    if (patch.normal !== undefined) node.normal = patch.normal;
    if (patch.radial !== undefined) node.radial = patch.radial;

    node.totalDv = Math.hypot(node.prograde, node.normal, node.radial);
    node.remainingDv = node.totalDv;
    const craft = engine.getBody(node.spacecraftId);
    if (craft?.propulsion) {
      node.burnDurationSec = computeBurnDuration(craft.propulsion, node.totalDv);
    }

    sceneManager?.invalidateOrbitForecast();
    set({ maneuverNodes: engine.maneuverNodes.map((n) => ({ ...n })) });
  },

  removeManeuverNode: (nodeId) => {
    const { engine, sceneManager } = get();
    if (!engine) return;
    const targetNode = engine.maneuverNodes.find((n) => n.id === nodeId);
    if (targetNode) {
      const craft = engine.getBody(targetNode.spacecraftId);
      if (craft?.propulsion) {
        craft.propulsion.throttle = 0;
      }
    }
    engine.maneuverNodes = engine.maneuverNodes.filter((n) => n.id !== nodeId);
    sceneManager?.invalidateOrbitForecast();
    set({ maneuverNodes: engine.maneuverNodes.map((n) => ({ ...n })) });
  },

  generateReferenceTransferNode: (spacecraftId) => {
    const { engine, sceneManager, spacecraftTargetId } = get();
    if (!engine || !sceneManager) return;
    const craft = engine.getBody(spacecraftId);
    if (!craft || !craft.propulsion) return;

    let target = spacecraftTargetId ? engine.getBody(spacecraftTargetId) : null;
    if (!target && engine.activeMission) {
      target =
        engine.bodies.find((b) => b.alive && b.name === engine.activeMission?.targetBodyName) ??
        null;
    }
    if (!target) {
      target =
        engine.bodies.find((b) => b.alive && b.name === '月球') ??
        engine.bodies.find((b) => b.alive && b.name === '火星') ??
        engine.bodies.find((b) => b.alive && b.name === '木星') ??
        null;
    }
    if (!target) {
      get().showToast('请先在下方选定一个目标天体');
      return;
    }

    const res = computeTransferReferenceNode(
      craft,
      target,
      engine.bodies,
      engine.simTime,
      `node_${Date.now()}`
    );
    engine.maneuverNodes = engine.maneuverNodes.filter((n) => n.spacecraftId !== spacecraftId);
    engine.maneuverNodes.push(res.node);
    const dtToNode = Math.max(60, res.node.execSimTime - engine.simTime);
    const maxPlanningScale = Math.max(1, Math.min(15, dtToNode / 180));
    if (engine.timeScale > maxPlanningScale) {
      engine.timeScale = maxPlanningScale;
    }
    sceneManager.setSpacecraftTarget(target.id);
    sceneManager.invalidateOrbitForecast();

    cosmosAudio.playSpawnPing();
    set({
      spacecraftTargetId: target.id,
      timeScale: engine.timeScale,
      maneuverNodes: engine.maneuverNodes.map((n) => ({ ...n })),
    });
    const dv = Math.round(res.node.totalDv);
    const rem = Math.round(computeRemainingDv(craft.propulsion));
    get().showToast(
      `⚡ 已生成飞往「${target.name}」参考机动节点：Δv ${dv.toLocaleString()} m/s（剩余预算 ${rem.toLocaleString()} m/s）`
    );
  },

  executeManeuverNodeAuto: (nodeId) => {
    const { engine, sceneManager } = get();
    if (!engine) return;
    const node = engine.maneuverNodes.find((n) => n.id === nodeId);
    if (!node || node.state === 'done') return;

    if (node.autoExecute) {
      node.autoExecute = false;
      node.state = 'planned';
      engine.timeScale = Math.min(engine.timeScale, 60);
      const craft = engine.getBody(node.spacecraftId);
      if (craft?.propulsion) craft.propulsion.throttle = 0;
      set({
        timeScale: engine.timeScale,
        maneuverNodes: engine.maneuverNodes.map((n) => ({ ...n })),
      });
      get().showToast('已暂停/取消自动节点点火');
      return;
    }

    engine.cancelSoiWarp();
    node.autoExecute = true;
    node.state = 'warping';
    engine.paused = false;
    sceneManager?.invalidateOrbitForecast();
    set({
      paused: false,
      soiWarpActive: false,
      maneuverNodes: engine.maneuverNodes.map((n) => ({ ...n })),
    });
    get().showToast('🔥 正在时间加速接近机动节点，到达窗口后将自动点燃引擎...');
  },

  warpSpacecraftToTargetSoi: (spacecraftId) => {
    const { engine, sceneManager, spacecraftTargetId } = get();
    if (!engine) return;

    if (engine.soiWarp) {
      engine.cancelSoiWarp();
      engine.timeScale = Math.min(engine.timeScale, 120);
      set({ soiWarpActive: false, timeScale: engine.timeScale });
      get().showToast('已停止目标 SOI 快进巡航');
      return;
    }

    let target = spacecraftTargetId ? engine.getBody(spacecraftTargetId) : null;
    if (!target && engine.activeMission) {
      target =
        engine.bodies.find((b) => b.alive && b.name === engine.activeMission?.targetBodyName) ??
        null;
    }
    if (!target) {
      target =
        engine.bodies.find((b) => b.alive && b.name === '月球') ??
        engine.bodies.find((b) => b.alive && b.name === '火星') ??
        engine.bodies.find((b) => b.alive && b.name === '木星') ??
        null;
    }
    if (!target) {
      get().showToast('请先选择一个目标天体');
      return;
    }

    const mode =
      engine.activeMission?.missionId === 'jupiter_slingshot' ? 'through_flyby' : 'to_soi';
    sceneManager?.setSpacecraftTarget(target.id);
    sceneManager?.invalidateOrbitForecast();
    engine.startSoiWarp(spacecraftId, target.id, mode);
    cosmosAudio.playSpawnPing();
    set({
      spacecraftTargetId: target.id,
      paused: false,
      soiWarpActive: true,
    });
    get().showToast(
      mode === 'through_flyby'
        ? `⏩ 正在加速飞掠「${target.name}」，观察引力弹弓加速过程...`
        : `⏩ 正在快进飞向「${target.name}」引力影响区（入区后自动减速）...`
    );
  },

  focusSpacecraftCloseUp: () => {
    const { engine, sceneManager, selectedBodyId, activeMission } = get();
    if (!engine || !sceneManager) return;
    let craft = selectedBodyId ? engine.getBody(selectedBodyId) : null;
    if (!craft || craft.category !== 'spacecraft') {
      craft =
        (activeMission
          ? engine.bodies.find((b) => b.alive && b.name === activeMission.spacecraftName)
          : null) ??
        engine.bodies.find((b) => b.alive && b.category === 'spacecraft') ??
        null;
    }
    if (!craft) return;
    sceneManager.exitSpecialCameraMode(false);
    sceneManager.selectedBodyId = craft.id;
    sceneManager.focusOnBody(craft.id, true);
    cosmosAudio.playSpawnPing();
    set({
      selectedBodyId: craft.id,
      focusBodyId: craft.id,
      cameraMode: 'orbit',
      cameraTargetName: null,
    });
  },

  focusMissionOverview: () => {
    const { sceneManager } = get();
    if (!sceneManager) return;
    sceneManager.resetCameraToMissionOverview();
    cosmosAudio.playSpawnPing();
    set({
      selectedBodyId: sceneManager.selectedBodyId,
      focusBodyId: sceneManager.focusBodyId,
      cameraMode: 'orbit',
      cameraTargetName: null,
    });
  },

  loadNextSpaceflightMission: () => {
    const missionOrder = ['apollo_lunar', 'mars_hohmann', 'jupiter_slingshot'];
    const curIdx = missionOrder.indexOf(get().scenarioId);
    const nextId = missionOrder[(curIdx + 1) % missionOrder.length];
    get().loadScenario(nextId);
  },

  setSpacecraftManualThrust: (spacecraftId, axis) => {
    const { engine, sceneManager } = get();
    if (!engine) return;
    const craft = engine.getBody(spacecraftId);
    if (!craft?.propulsion) return;
    craft.propulsion.manualAxis = axis;
    if (axis && engine.paused) {
      engine.paused = false;
      set({ paused: false });
    }
    sceneManager?.invalidateOrbitForecast();
  },

  syncSpacecraftHud: (hud, summary, markers, mission) => {
    const { engine } = get();
    set({
      spacecraftHud: hud,
      orbitForecastSummary: summary,
      orbitMarkers: markers,
      activeMission: mission,
      ...(engine
        ? {
            timeScale: engine.timeScale,
            soiWarpActive: Boolean(engine.soiWarp),
            maneuverNodes: engine.maneuverNodes.map((n) => ({ ...n })),
          }
        : {}),
    });
  },

  addDirectorKeyframe: (name) => {
    const { sceneManager, directorKeyframes } = get();
    if (!sceneManager) return;
    const kf = sceneManager.captureCurrentKeyframe(
      name ?? `机位 ${directorKeyframes.length + 1}`
    );
    const next = [...directorKeyframes, kf];
    sceneManager.setDirectorKeyframes(next);
    cosmosAudio.playSpawnPing();
    set({
      directorKeyframes: next,
      directorTotalSec: computeDirectorTotalDuration(next),
    });
    get().showToast(`🎬 已记录关键机位 #${next.length}：${kf.name}`);
  },

  updateDirectorKeyframe: (id, patch) => {
    const { sceneManager, directorKeyframes } = get();
    const next = directorKeyframes.map((k) => (k.id === id ? { ...k, ...patch } : k));
    sceneManager?.setDirectorKeyframes(next);
    set({
      directorKeyframes: next,
      directorTotalSec: computeDirectorTotalDuration(next),
    });
  },

  recaptureDirectorKeyframe: (id) => {
    const { sceneManager, directorKeyframes } = get();
    if (!sceneManager) return;
    const target = directorKeyframes.find((k) => k.id === id);
    if (!target) return;
    const captured = sceneManager.captureCurrentKeyframe(target.name);
    const next = directorKeyframes.map((k) =>
      k.id === id
        ? {
            ...captured,
            id: k.id,
            name: k.name,
            durationSec: k.durationSec,
            holdSec: k.holdSec,
            easing: k.easing,
          }
        : k
    );
    sceneManager.setDirectorKeyframes(next);
    cosmosAudio.playSpawnPing();
    set({
      directorKeyframes: next,
      directorTotalSec: computeDirectorTotalDuration(next),
    });
    get().showToast(`🎯 已覆盖更新机位：${target.name}`);
  },

  moveDirectorKeyframe: (id, delta) => {
    const { sceneManager, directorKeyframes } = get();
    const idx = directorKeyframes.findIndex((k) => k.id === id);
    if (idx < 0) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= directorKeyframes.length) return;
    const next = [...directorKeyframes];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    sceneManager?.setDirectorKeyframes(next);
    set({
      directorKeyframes: next,
      directorTotalSec: computeDirectorTotalDuration(next),
    });
  },

  removeDirectorKeyframe: (id) => {
    const { sceneManager, directorKeyframes } = get();
    const next = directorKeyframes.filter((k) => k.id !== id);
    sceneManager?.setDirectorKeyframes(next);
    const total = computeDirectorTotalDuration(next);
    set((s) => ({
      directorKeyframes: next,
      directorTotalSec: total,
      directorTimeSec: Math.min(s.directorTimeSec, total),
      directorActiveIndex: Math.min(s.directorActiveIndex, Math.max(0, next.length - 1)),
    }));
  },

  clearDirectorKeyframes: () => {
    const { sceneManager, cameraMode } = get();
    if (cameraMode === 'director') {
      sceneManager?.exitSpecialCameraMode(true);
    }
    sceneManager?.setDirectorKeyframes([]);
    set({
      directorKeyframes: [],
      directorTimeSec: 0,
      directorTotalSec: 0,
      directorActiveIndex: 0,
      directorPlaying: false,
    });
  },

  jumpToDirectorKeyframe: (id) => {
    const { sceneManager, directorKeyframes, engine } = get();
    if (!sceneManager) return;
    const kf = directorKeyframes.find((k) => k.id === id);
    if (!kf) return;
    sceneManager.previewDirectorKeyframe(kf);
    set({
      directorPlaying: false,
      directorActiveIndex: directorKeyframes.findIndex((k) => k.id === id),
      timeScale: kf.timeScale,
      bodies: engine ? engine.getBodySnapshots() : get().bodies,
    });
  },

  generateDirectorStoryboard: () => {
    const { sceneManager, scenarioId } = get();
    if (!sceneManager) return;
    const next = sceneManager.generateScenarioStoryboard(scenarioId);
    if (next.length === 0) return;
    sceneManager.setDirectorKeyframes(next);
    cosmosAudio.playSpawnPing();
    set({
      directorKeyframes: next,
      directorTimeSec: 0,
      directorTotalSec: computeDirectorTotalDuration(next),
      directorActiveIndex: 0,
      directorPlaying: false,
    });
    get().showToast(`✨ 已生成「${next.length} 机位」智能分镜脚本`);
  },

  playDirectorScript: () => {
    const { sceneManager, directorKeyframes, directorLoop, directorTimeSec, directorTotalSec } =
      get();
    if (!sceneManager) return;
    if (directorKeyframes.length < 2) {
      get().showToast('请至少记录 2 个关键机位后再预览运镜');
      return;
    }
    const startAt = directorTimeSec >= directorTotalSec - 0.05 ? 0 : directorTimeSec;
    const started = sceneManager.startDirectorPlayback(directorKeyframes, {
      loop: directorLoop,
      startTimeSec: startAt,
    });
    if (started) {
      set({ directorPlaying: true, directorTimeSec: startAt });
    }
  },

  toggleDirectorPause: () => {
    const { sceneManager, cameraMode, directorPlaying } = get();
    if (!sceneManager) return;
    if (cameraMode !== 'director') {
      get().playDirectorScript();
      return;
    }
    if (directorPlaying) {
      sceneManager.pauseDirectorPlayback();
      set({ directorPlaying: false });
    } else {
      sceneManager.resumeDirectorPlayback();
      set({ directorPlaying: true });
    }
  },

  stopDirectorPlayback: () => {
    const { sceneManager, cameraMode } = get();
    if (!sceneManager) return;
    if (cameraMode === 'director') {
      sceneManager.exitSpecialCameraMode(true);
    }
    set({ directorPlaying: false, directorTimeSec: 0, directorActiveIndex: 0 });
  },

  seekDirectorTime: (timeSec) => {
    const { sceneManager, directorKeyframes } = get();
    if (!sceneManager || directorKeyframes.length === 0) return;
    sceneManager.seekDirectorTime(timeSec, directorKeyframes);
    set({ directorTimeSec: timeSec });
  },

  setDirectorLoop: (loop) => set({ directorLoop: loop }),

  setDirectorFormat: (format) => set({ directorFormat: format }),

  setDirectorResolution: (res) => set({ directorResolution: res }),

  setDirectorFps: (fps) => set({ directorFps: fps }),

  setDirectorIncludeAudio: (include) => set({ directorIncludeAudio: include }),

  recordDirectorScript: () => {
    const {
      sceneManager,
      directorKeyframes,
      directorFormat,
      directorResolution,
      directorFps,
      directorIncludeAudio,
      scenarioId,
      recordingActive,
    } = get();
    if (!sceneManager) return;
    if (recordingActive) {
      void get().stopRecording();
      return;
    }
    if (directorKeyframes.length < 2) {
      get().showToast('请至少准备 2 个关键机位后再运镜录制');
      return;
    }
    if (directorIncludeAudio && !get().audioMuted) {
      cosmosAudio.ensureStarted();
    }
    const started = sceneManager.startDirectorPlayback(directorKeyframes, {
      startTimeSec: 0,
      record: {
        format: directorFormat,
        resolution: directorResolution,
        fps: directorFps,
        includeAudio: directorIncludeAudio,
        filenamePrefix: `${scenarioId}-choreo`,
      },
    });
    if (started) {
      const activeFmt = get().recordingFormat.toUpperCase();
      set({ directorPlaying: true, directorTimeSec: 0, recordingActive: true, recordingElapsedSec: 0 });
      get().showToast(
        activeFmt !== directorFormat.toUpperCase()
          ? `⏺ 浏览器暂不支持原生 ${directorFormat.toUpperCase()}，已切换纯净 ${activeFmt} 关键帧短片录制（${directorResolution} · ${directorFps}fps）`
          : `⏺ 开始录制纯净 ${activeFmt} 关键帧短片（${directorResolution} · ${directorFps}fps）`
      );
    }
  },

  toggleFreeRecording: () => {
    const {
      sceneManager,
      recordingActive,
      directorFormat,
      directorResolution,
      directorFps,
      directorIncludeAudio,
      scenarioId,
    } = get();
    if (!sceneManager) return;
    if (recordingActive) {
      void get().stopRecording();
      return;
    }
    if (directorIncludeAudio && !get().audioMuted) {
      cosmosAudio.ensureStarted();
    }
    const ok = sceneManager.startFreeRecording({
      format: directorFormat,
      resolution: directorResolution,
      fps: directorFps,
      includeAudio: directorIncludeAudio,
      filenamePrefix: `${scenarioId}-live`,
    });
    if (ok) {
      const activeFmt = get().recordingFormat.toUpperCase();
      set({ recordingActive: true, recordingElapsedSec: 0 });
      get().showToast(
        activeFmt !== directorFormat.toUpperCase()
          ? `⏺ 浏览器暂不支持原生 ${directorFormat.toUpperCase()}，已切换纯净 ${activeFmt} 自由录屏（${directorResolution} · ${directorFps}fps）`
          : `⏺ 已开始纯净画布 ${activeFmt} 自由录屏（${directorResolution} · ${directorFps}fps）`
      );
    }
  },

  stopRecording: async () => {
    const { sceneManager } = get();
    if (!sceneManager) return;
    await sceneManager.stopVideoRecording();
  },

  exportDirectorScriptJson: () => {
    const { scenarioId, directorKeyframes } = get();
    if (directorKeyframes.length === 0) {
      get().showToast('暂无关键机位可导出');
      return;
    }
    const json = serializeDirectorScript(scenarioId, directorKeyframes);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CosmosBox-${scenarioId}-script.director.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    get().showToast(`📤 已导出运镜脚本（${directorKeyframes.length} 个机位）`);
  },

  importDirectorScriptJson: (text) => {
    const parsed = parseDirectorScript(text);
    if (!parsed) {
      get().showToast('❌ 导入失败：无效的运镜脚本 JSON 格式');
      return false;
    }
    const { sceneManager } = get();
    sceneManager?.setDirectorKeyframes(parsed);
    set({
      directorKeyframes: parsed,
      directorTimeSec: 0,
      directorTotalSec: computeDirectorTotalDuration(parsed),
      directorActiveIndex: 0,
      directorPlaying: false,
    });
    get().showToast(`📥 已导入运镜脚本（${parsed.length} 个机位）`);
    return true;
  },

  selectBody: (id) => {
    const { sceneManager } = get();
    if (sceneManager) sceneManager.selectedBodyId = id;
    set({ selectedBodyId: id });
  },

  focusBody: (id, zoomCloser = false) => {
    const { sceneManager } = get();
    if (sceneManager) {
      sceneManager.exitSpecialCameraMode(false);
      sceneManager.selectedBodyId = id;
      sceneManager.focusOnBody(id, zoomCloser);
    }
    set({ focusBodyId: id, selectedBodyId: id, cameraMode: 'orbit', cameraTargetName: null });
  },

  enterSurfaceView: (id) => {
    const { sceneManager } = get();
    if (!sceneManager) return;
    const ok = sceneManager.enterSurfaceView(id);
    if (!ok) {
      get().showToast('恒星与黑洞表面无法降落，请选择行星、卫星或彗星');
    }
  },

  cycleSurfaceSpot: () => {
    get().sceneManager?.cycleSurfaceSpot();
  },

  toggleCinematicTour: () => {
    const { sceneManager, cameraMode } = get();
    if (!sceneManager) return;
    if (cameraMode === 'cinematic') {
      sceneManager.exitSpecialCameraMode(true);
    } else {
      sceneManager.startCinematicTour();
    }
  },

  toggleFreeFlight: () => {
    const { sceneManager, cameraMode } = get();
    if (!sceneManager) return;
    if (cameraMode === 'flight') {
      sceneManager.exitSpecialCameraMode(true);
    } else {
      sceneManager.startFreeFlight();
      get().showToast('🛸 已进入 6 自由度飞船巡航（WASD/QE 移动 · 滚轮变速）');
    }
  },

  shiftFlightGear: (delta) => {
    get().sceneManager?.shiftFlightGear(delta);
  },

  setFlightGear: (index) => {
    get().sceneManager?.setFlightGear(index);
  },

  exitSpecialCameraMode: () => {
    get().sceneManager?.exitSpecialCameraMode(true);
  },

  setAndromedaViewPreset: (preset) => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager) return;
    sceneManager.exitSpecialCameraMode(false);
    const m31 = engine.bodies.find((b) => b.alive && b.galaxyType === 'andromeda');
    sceneManager.setAndromedaViewPreset(preset);
    if (m31) {
      set({
        focusBodyId: m31.id,
        selectedBodyId: m31.id,
        cameraMode: 'orbit',
        cameraTargetName: null,
      });
    }
  },

  setPillarsViewPreset: (preset) => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager) return;
    sceneManager.exitSpecialCameraMode(false);
    const pillars = engine.bodies.find((b) => b.alive && b.nebulaType === 'pillars_of_creation');
    sceneManager.setPillarsViewPreset(preset);
    if (pillars) {
      set({
        focusBodyId: pillars.id,
        selectedBodyId: pillars.id,
        cameraMode: 'orbit',
        cameraTargetName: null,
      });
    }
  },

  deleteBody: (id) => {
    const { engine, sceneManager, selectedBodyId, focusBodyId } = get();
    if (!engine || !sceneManager) return;
    const b = engine.getBody(id);
    engine.removeBody(id);
    if (selectedBodyId === id) {
      sceneManager.selectedBodyId = null;
      set({ selectedBodyId: null });
    }
    if (focusBodyId === id) {
      sceneManager.focusBodyId = null;
      set({ focusBodyId: null });
    }
    set({ bodies: engine.getBodySnapshots() });
    if (b) get().showToast(`已移除天体：${b.name}`);
  },

  setSpawnActive: (active) => {
    const { sceneManager, selectedTemplateId, launchMode } = get();
    const tpl = SPAWN_TEMPLATES.find((t) => t.id === selectedTemplateId) ?? SPAWN_TEMPLATES[0];
    if (sceneManager) {
      sceneManager.setSpawnMode(active, active ? tpl : null, launchMode);
    }
    set({ spawnActive: active });
  },

  setSelectedTemplateId: (templateId) => {
    const { sceneManager, launchMode } = get();
    const tpl = SPAWN_TEMPLATES.find((t) => t.id === templateId) ?? SPAWN_TEMPLATES[0];
    if (sceneManager) {
      sceneManager.setSpawnMode(true, tpl, launchMode);
    }
    set({ selectedTemplateId: templateId, spawnActive: true });
  },

  setLaunchMode: (mode) => {
    const { sceneManager, spawnActive, selectedTemplateId } = get();
    const tpl = SPAWN_TEMPLATES.find((t) => t.id === selectedTemplateId) ?? SPAWN_TEMPLATES[0];
    if (sceneManager && spawnActive) {
      sceneManager.setSpawnMode(true, tpl, mode);
    }
    set({ launchMode: mode });
  },

  scaleBodyMass: (id, factor) => {
    const { engine } = get();
    if (!engine) return;
    const body = engine.getBody(id);
    if (!body) return;
    applyMassUpdate(body, body.mass * factor);
    stepThermodynamics(engine.bodies, 0, false);
    set({ bodies: engine.getBodySnapshots() });
  },

  setBodyMassKg: (id, massKg) => {
    const { engine } = get();
    if (!engine || !Number.isFinite(massKg) || massKg <= 0) return;
    const body = engine.getBody(id);
    if (!body) return;
    applyMassUpdate(body, massKg);
    stepThermodynamics(engine.bodies, 0, false);
    set({ bodies: engine.getBodySnapshots() });
  },

  setBodyRadiusM: (id, radiusM) => {
    const { engine } = get();
    if (!engine || !Number.isFinite(radiusM) || radiusM <= 0) return;
    const body = engine.getBody(id);
    if (!body || body.category === 'black_hole') return;
    body.radius = Math.max(1e4, Math.min(200 * 6.9634e8, radiusM));
    set({ bodies: engine.getBodySnapshots() });
  },

  scaleBodyVelocity: (id, factor) => {
    const { engine } = get();
    if (!engine) return;
    const body = engine.getBody(id);
    if (!body) return;
    body.velocity.x *= factor;
    body.velocity.y *= factor;
    body.velocity.z *= factor;
    set({ bodies: engine.getBodySnapshots() });
  },

  setBodySpeedKmS: (id, speedKmS) => {
    const { engine } = get();
    if (!engine || !Number.isFinite(speedKmS) || speedKmS < 0) return;
    const body = engine.getBody(id);
    if (!body) return;
    const targetMs = speedKmS * 1000;
    const curSpeed = lenVec3(body.velocity);
    if (curSpeed > 1e-3) {
      const s = targetMs / curSpeed;
      body.velocity.x *= s;
      body.velocity.y *= s;
      body.velocity.z *= s;
    } else {
      body.velocity.x = targetMs;
    }
    set({ bodies: engine.getBodySnapshots() });
  },

  stabilizeBodyOrbit: (id) => {
    const { engine } = get();
    if (!engine) return;
    const body = engine.getBody(id);
    if (!body) return;
    const primary = findDominantBody(engine.bodies, body.position, body.id);
    if (!primary) {
      get().showToast('当前没有可环绕的主引力源');
      return;
    }
    const circVel = computeCircularOrbitVelocity(body.position, primary);
    body.velocity.x = circVel.x;
    body.velocity.y = circVel.y;
    body.velocity.z = circVel.z;
    set({ bodies: engine.getBodySnapshots() });
    get().showToast(`🛸 已将 ${body.name} 自动调整为环绕 ${primary.name} 的稳定圆轨道`);
  },

  updateBodyProps: (id, patch) => {
    const { engine } = get();
    if (!engine) return;
    const body = engine.getBody(id);
    if (!body) return;

    if (patch.temperature !== undefined) {
      body.temperature = patch.temperature;
      if (body.category === 'star') {
        body.color = temperatureToHex(body.temperature);
        body.secondaryColor = temperatureToHex(Math.max(2200, body.temperature * 0.72));
        body.atmosphereColor = temperatureToHex(Math.max(2600, body.temperature * 0.86));
      }
    }
    if (patch.albedo !== undefined) body.albedo = patch.albedo;
    if (patch.greenhouse !== undefined) body.greenhouse = patch.greenhouse;
    if (patch.waterFraction !== undefined) body.waterFraction = patch.waterFraction;
    if (patch.atmosphereDensity !== undefined) body.atmosphereDensity = patch.atmosphereDensity;
    if (patch.auroraIntensity !== undefined) body.auroraIntensity = patch.auroraIntensity;
    if (patch.lensShear !== undefined) body.lensShear = patch.lensShear;
    if (patch.galaxyDustOpacity !== undefined) body.galaxyDustOpacity = patch.galaxyDustOpacity;
    if (patch.galaxySpectrumMode !== undefined) body.galaxySpectrumMode = patch.galaxySpectrumMode;
    if (patch.nebulaSpectrumMode !== undefined) body.nebulaSpectrumMode = patch.nebulaSpectrumMode;
    if (patch.nebulaIrPenetration !== undefined) body.nebulaIrPenetration = patch.nebulaIrPenetration;
    if (patch.nebulaDensity !== undefined) body.nebulaDensity = patch.nebulaDensity;
    if (patch.wormholeThroatScale !== undefined) {
      body.wormholeThroatScale = patch.wormholeThroatScale;
    }
    if (patch.wormholeLength !== undefined) body.wormholeLength = patch.wormholeLength;
    if (patch.wormholeDestination !== undefined) {
      body.wormholeDestination = patch.wormholeDestination;
    }
    if (patch.rotationHours !== undefined) {
      body.rotationPeriod = Math.max(0.5, patch.rotationHours) * HOUR;
    }
    if (patch.axialTiltDeg !== undefined) {
      body.axialTilt = (patch.axialTiltDeg * Math.PI) / 180;
    }
    stepThermodynamics(engine.bodies, 0, false);
    set({ bodies: engine.getBodySnapshots() });
  },

  traverseWormhole: (bodyId) => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager) return;
    const body = engine.getBody(bodyId);
    if (!body || !body.isWormhole) return;

    const destId: WormholeDestinationId = body.wormholeDestination ?? 'pillars_of_creation';
    const originScenarioId = get().scenarioId;
    const destLabel = getWormholeDestinationName(destId);

    sceneManager.startWormholeTransit(
      bodyId,
      destLabel,
      () => {
        get().loadScenario(destId);

        const validOrigin = WORMHOLE_DESTINATIONS.some(
          (d) => d.id === originScenarioId && d.id !== destId
        );
        const returnDest: WormholeDestinationId = validOrigin
          ? (originScenarioId as WormholeDestinationId)
          : destId === 'wormhole_saturn'
            ? 'pillars_of_creation'
            : 'wormhole_saturn';

        if (destId === 'wormhole_saturn') {
          const existingWh = engine.bodies.find((b) => b.alive && b.isWormhole);
          if (existingWh) {
            existingWh.wormholeDestination = returnDest;
          }
        } else {
          const placement = sceneManager.computeReturnWormholePlacement();
          const returnPortal = createReturnWormholeBody(
            returnDest,
            placement.position,
            placement.velocity
          );
          engine.addBody(returnPortal);
        }

        set({ bodies: engine.getBodySnapshots() });
      },
      () => {
        get().showToast(`🌀 虫洞跃迁完成：已抵达 ${destLabel}（双向返回星门已就绪）`);
      }
    );
  },

  triggerBodySupernova: (id) => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager) return;
    const ev = engine.detonateSupernova(id);
    if (!ev) return;
    sceneManager.spawnSupernovaFX(ev);
    cosmosAudio.playSupernova();
    get().pushSupernovaToast(ev);
    set({
      bodies: engine.getBodySnapshots(),
      debrisCount: engine.debris.particles.length,
    });
  },

  launchSolarCME: (starId, mode = 'random') => {
    const { engine } = get();
    if (!engine) return;
    const isRandom = mode === 'random';
    const wave = engine.launchCME(starId, undefined, isRandom);
    if (!wave) {
      get().showToast('当前场景没有可喷发日冕物质抛射的恒星');
      return;
    }
    cosmosAudio.playCmeLaunch();
    get().showToast(
      isRandom
        ? `☀️ ${wave.starName} 活跃黑子区发生随机日冕爆发（CME）！`
        : `☀️ ${wave.starName} 朝行星方向爆发超级日冕物质抛射（CME）！`
    );
  },

  takeSnapshot: () => {
    const { engine, scenarioId, autoThermo, snapshots } = get();
    if (!engine) return;
    const snap = createSavePayload(`快照 #${snapshots.length + 1}`, {
      scenarioId,
      simTime: engine.simTime,
      timeScale: engine.timeScale,
      autoThermo,
      bodies: engine.bodies,
    });
    const next = [...snapshots.slice(-9), snap];
    cosmosAudio.playSpawnPing();
    set({ snapshots: next });
    get().showToast(`📸 已保存时间快照（当前共 ${next.length} 个可回溯点）`);
  },

  restoreLatestSnapshot: () => {
    const { snapshots } = get();
    if (snapshots.length === 0) {
      get().showToast('暂无快照可回溯，请先点击“打快照”');
      return;
    }
    const latest = snapshots[snapshots.length - 1];
    get().loadSaveData(latest);
    set({ snapshots: snapshots.slice(0, -1) });
    get().showToast(`⏪ 已回溯至：${latest.name}`);
  },

  saveUniverseLocal: (name) => {
    const { engine, scenarioId, autoThermo } = get();
    if (!engine) return;
    const payload = createSavePayload(name, {
      scenarioId,
      simTime: engine.simTime,
      timeScale: engine.timeScale,
      autoThermo,
      bodies: engine.bodies,
    });
    const nextList = saveToLocal(payload);
    cosmosAudio.playSpawnPing();
    set({ savedUniverses: nextList });
    get().showToast(`💾 已保存自定义宇宙：${payload.name}`);
  },

  loadSaveData: (save) => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager) return;
    const clonedBodies = save.bodies.map((b) => ({
      ...b,
      position: { ...b.position },
      velocity: { ...b.velocity },
      acceleration: { x: 0, y: 0, z: 0 },
      trail: [{ ...b.position }],
      alive: true,
    }));
    engine.autoThermo = save.autoThermo;
    engine.loadBodies(clonedBodies, save.timeScale, save.simTime);
    if (get().astroPhotoActive) {
      sceneManager.resetAstroStack();
    }
    const primaryName = clonedBodies[0]?.name;
    sceneManager.frameScenario(3.4, primaryName);
    set({
      scenarioId: save.scenarioId,
      simTime: save.simTime,
      timeScale: save.timeScale,
      autoThermo: save.autoThermo,
      paused: false,
      debrisCount: 0,
      galaxyStarCount: 0,
      directorKeyframes: [],
      directorTimeSec: 0,
      directorTotalSec: 0,
      directorActiveIndex: 0,
      directorPlaying: false,
      astroStackStatus: {
        stacking: false,
        stackedFrames: 0,
        targetFrames: get().astroSettings.targetFrames,
        totalExposureSec: 0,
        snrGain: 1,
        completed: false,
      },
      selectedBodyId: sceneManager.selectedBodyId,
      focusBodyId: sceneManager.focusBodyId,
      bodies: engine.getBodySnapshots(),
      saveModalOpen: false,
    });
    get().showToast(`📂 已载入宇宙存档：${save.name}`);
  },

  removeLocalSave: (id) => {
    const next = deleteLocalSave(id);
    set({ savedUniverses: next });
    get().showToast('已删除本地存档');
  },

  exportCurrentJson: (name) => {
    const { engine, scenarioId, autoThermo } = get();
    if (!engine) return;
    const payload = createSavePayload(name ?? 'CosmosBox宇宙', {
      scenarioId,
      simTime: engine.simTime,
      timeScale: engine.timeScale,
      autoThermo,
      bodies: engine.bodies,
    });
    downloadSaveAsJson(payload);
    get().showToast(`📤 已导出 JSON 文件：${payload.name}.cosmos.json`);
  },

  importSaveJsonText: (text) => {
    const parsed = parseImportedSaveJson(text);
    if (!parsed) {
      get().showToast('❌ 导入失败：无效的 CosmosBox JSON 存档格式');
      return false;
    }
    const next = saveToLocal(parsed);
    set({ savedUniverses: next });
    get().loadSaveData(parsed);
    return true;
  },

  captureScreenshot: () => {
    const { sceneManager } = get();
    if (!sceneManager) return;
    sceneManager.captureScreenshot();
    cosmosAudio.playSpawnPing();
    get().showToast('📷 已保存无 UI 高清宇宙截图 (PNG)');
  },

  syncTelemetry: (fps) => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager) return;
    set({
      fps,
      simTime: engine.simTime,
      debrisCount: engine.debris.particles.length,
      galaxyStarCount: engine.galaxy.stars.length,
      bodies: engine.getBodySnapshots(),
      focusBodyId: sceneManager.focusBodyId,
      selectedBodyId: sceneManager.selectedBodyId,
    });
  },

  setScreenLabels: (labels) => set({ screenLabels: labels }),

  pushCollisionToast: (event) => {
    cosmosAudio.playCollision(event.impactEnergy, event.catastrophic);
    if (event.absorbedName.includes('飞船') || event.absorbedName.includes('探针') || event.absorbedName.includes('指令舱') || event.absorbedName.includes('货运舰')) {
      get().showToast(`🚨 任务失败：${event.absorbedName} 撞毁于 ${event.survivorName} 表面`);
      return;
    }
    get().showToast(
      event.catastrophic
        ? `☄️ 灾难性撞击：${event.survivorName} 与 ${event.absorbedName} 剧烈撞击并抛射碎片云！`
        : `💥 碰撞融合：${event.survivorName} 吞并了 ${event.absorbedName}`
    );
  },

  pushTidalToast: (event) => {
    cosmosAudio.playTidalDisruption();
    get().showToast(
      event.isBlackHole
        ? `🌀 潮汐撕裂事件（TDE）：${event.victimName} 被 ${event.primaryName} 撕碎并吸入吸积盘！`
        : `💫 洛希极限撕裂：${event.victimName} 在 ${event.primaryName} 引力下解体为行星环！`
    );
  },

  pushSupernovaToast: (event) => {
    cosmosAudio.playSupernova();
    if (event.isTypeIa) {
      get().showToast(
        `💥 Ia 型热核超新星爆发！${event.starName} 吸积突破 1.44 M☉ 钱德拉塞卡极限并彻底炸碎！`
      );
      return;
    }
    const remnantLabel =
      event.remnantCategory === 'black_hole' ? '恒星级黑洞' : '高速脉冲中子星';
    get().showToast(`🌟 超新星爆发！${event.starName} 剧烈爆炸并坍缩为${remnantLabel}！`);
  },

  pushKilonovaToast: (event) => {
    cosmosAudio.playGravitationalWaveChirp(!event.isBlackHoleMerger);
    if (event.isBlackHoleMerger) {
      get().showToast(`🌀 致密双星并合！释放强引力波涟漪与 LIGO 啁啾激波！`);
    } else {
      get().showToast(`💥 双中子星千新星爆发（Kilonova）！抛射重元素云并坍缩为黑洞！`);
    }
  },

  pushCmeImpactToast: (event) => {
    cosmosAudio.playMagnetosphereHit();
    if (event.hasAurora) {
      get().showToast(
        `🧲 太阳风暴撞击${event.targetName}！偶极磁场成功偏转太阳风，南北极爆发 G5 级（Kp 9）超级极光！`
      );
    } else {
      get().showToast(`☀️ 来自 ${event.starName} 的日冕物质抛射冲击了 ${event.targetName}！`);
    }
  },

  showToast: (msg) => {
    set({ toast: msg });
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      set({ toast: null });
      toastTimer = null;
    }, 3800);
  },

  setObservatoryPanelOpen: (open) => set({ observatoryPanelOpen: open }),

  setObservatoryTab: (tab) => set({ observatoryTab: tab }),

  setObservatoryDateUtc: (utcMs) => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager || !Number.isFinite(utcMs)) return;
    const jd = clampJd(dateToJulianDate(new Date(utcMs)));
    engine.enableEphemerisLock(jd);
    sceneManager.emitObservatoryTelemetryNow();
    set({ bodies: engine.getBodySnapshots() });
  },

  jumpToObservatoryBookmark: (bookmarkId) => {
    const { engine, sceneManager, cameraMode } = get();
    if (!engine || !sceneManager) return;
    const bm = OBSERVATORY_BOOKMARKS.find((b) => b.id === bookmarkId);
    if (!bm) return;

    const targetDate = bm.utcIso === 'now' ? new Date() : new Date(bm.utcIso);
    const jd = clampJd(dateToJulianDate(targetDate));
    engine.enableEphemerisLock(jd);

    if (bm.recommendedLocationId) {
      const loc = OBSERVATORY_LOCATIONS.find((l) => l.id === bm.recommendedLocationId);
      if (loc) {
        sceneManager.setStargazeLocation(loc.lat, loc.lon, loc.name);
        get().updateObservatorySkySettings({ bortleScale: loc.defaultBortle });
      }
    }

    sceneManager.emitObservatoryTelemetryNow();
    set({ bodies: engine.getBodySnapshots() });

    if (cameraMode === 'stargaze' && bm.recommendedGoToQuery) {
      const targetBody = engine.bodies.find(
        (b) => b.alive && b.name.includes(bm.recommendedGoToQuery!)
      );
      if (targetBody) {
        get().slewToSkyTarget({
          id: targetBody.id,
          kind: 'planet',
          label: targetBody.name,
          subtitle: '太阳系天体',
          bodyId: targetBody.id,
        });
      }
    } else if (cameraMode !== 'stargaze' && bm.recommendedFocusBody) {
      const body = engine.bodies.find(
        (b) => b.alive && b.name.includes(bm.recommendedFocusBody!)
      );
      if (body) {
        sceneManager.selectedBodyId = body.id;
        sceneManager.focusOnBody(body.id, true);
        set({ selectedBodyId: body.id, focusBodyId: body.id });
      }
    }

    get().showToast(`🕰️ 已跳转天象：${bm.title}`);
  },

  releaseObservatoryToNBody: () => {
    const { engine, sceneManager, cameraMode } = get();
    if (!engine || !sceneManager) return;
    if (cameraMode === 'stargaze') {
      sceneManager.exitSpecialCameraMode(true);
    }
    engine.releaseEphemerisToNBody();
    if (engine.timeScale === 1) {
      engine.timeScale = 1 * DAY;
      set({ timeScale: 1 * DAY });
    }
    sceneManager.emitObservatoryTelemetryNow();
    get().showToast('⚛️ 已接管为 N 体物理沙盒：可自由投放天体、调整质量或发射飞行器');
  },

  relockObservatoryEphemeris: () => {
    const { engine, sceneManager } = get();
    if (!engine || !sceneManager) return;
    engine.enableEphemerisLock(engine.ephemerisJd);
    sceneManager.emitObservatoryTelemetryNow();
    set({ bodies: engine.getBodySnapshots() });
    get().showToast('🔭 已重新锁定至 JPL J2000 解析星历（精确同步历史与未来时刻）');
  },

  enterStargazeView: (lat, lon, label) => {
    const { sceneManager, engine } = get();
    if (!sceneManager || !engine) return;
    if (!engine.ephemerisLocked) {
      engine.enableEphemerisLock(engine.ephemerisJd);
    }
    const ok = sceneManager.enterStargazeMode(lat, lon, label);
    if (ok) {
      set({ observatoryTab: 'stargaze' });
      const info = label ?? get().observatoryTelemetry?.locationName ?? '青海冷湖天文台';
      get().showToast(`🔭 已降落地面观星台：${info}（拖拽环顾天穹，滚轮缩放，T 键切入天文摄影）`);
    }
  },

  selectObservatoryLocation: (locationId) => {
    const loc = OBSERVATORY_LOCATIONS.find((l) => l.id === locationId);
    if (!loc) return;
    const { sceneManager } = get();
    if (!sceneManager) return;
    sceneManager.setStargazeLocation(loc.lat, loc.lon, loc.name);
    get().updateObservatorySkySettings({ bortleScale: loc.defaultBortle });
    get().showToast(`📍 观测点已切换：${loc.name}（Bortle ${loc.defaultBortle} 级暗夜）`);
  },

  setCustomObservatoryCoords: (lat, lon, label) => {
    const clampedLat = Math.max(-89.9, Math.min(89.9, lat));
    const clampedLon = Math.max(-180, Math.min(180, lon));
    const finalLabel =
      label ??
      `自定义坐标 (${Math.abs(clampedLat).toFixed(2)}°${clampedLat >= 0 ? 'N' : 'S'}, ${Math.abs(clampedLon).toFixed(2)}°${clampedLon >= 0 ? 'E' : 'W'})`;
    get().sceneManager?.setStargazeLocation(clampedLat, clampedLon, finalLabel);
    get().showToast(`📍 观测坐标已设为：${finalLabel}`);
  },

  updateObservatorySkySettings: (patch) => {
    const next = { ...get().observatorySkySettings, ...patch };
    get().sceneManager?.setObservatorySkySettings(next);
    set({ observatorySkySettings: next });
  },

  toggleEarthPickToLand: () => {
    const { sceneManager, observatoryTelemetry, cameraMode } = get();
    if (!sceneManager) return;
    if (cameraMode === 'stargaze') {
      sceneManager.exitSpecialCameraMode(true);
    }
    const next = !(observatoryTelemetry?.earthPickToLand ?? false);
    if (next) {
      const earth = get().engine?.bodies.find(
        (b) => b.alive && (b.ephemerisKey === 'earth' || b.name.includes('地球'))
      );
      if (earth) {
        sceneManager.selectedBodyId = earth.id;
        sceneManager.focusOnBody(earth.id, true);
      }
    }
    sceneManager.setEarthPickToLand(next);
    if (next) {
      get().showToast('🌍 请直接在 3D 地球表面点击任意位置降落观星');
    }
  },

  handleObservatoryEarthPicked: (lat, lon) => {
    const label = `地球点选 (${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'})`;
    get().enterStargazeView(lat, lon, label);
  },

  slewToSkyTarget: (target) => {
    const { sceneManager, engine, cameraMode, observatoryTelemetry } = get();
    if (!sceneManager || !engine) return;
    if (cameraMode !== 'stargaze') {
      get().enterStargazeView();
    }
    let dirWorld = { x: 0, y: 1, z: 0 };
    if (target.kind === 'planet' && target.bodyId) {
      const b = engine.getBody(target.bodyId);
      const earth = engine.bodies.find(
        (e) => e.alive && (e.ephemerisKey === 'earth' || e.name.includes('地球'))
      );
      if (!b || !earth) return;
      const obsMeters = observatoryTelemetry
        ? computeObserverSurfacePosMeters(
            earth.position,
            observatoryTelemetry.latDeg,
            observatoryTelemetry.lonDeg,
            engine.ephemerisJd
          )
        : earth.position;
      const dx = b.position.x - obsMeters.x;
      const dy = b.position.y - obsMeters.y;
      const dz = b.position.z - obsMeters.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      dirWorld = { x: dx / len, y: dy / len, z: dz / len };
    } else if (target.raDeg !== undefined && target.decDeg !== undefined) {
      dirWorld = equatorialToWorldUnit(target.raDeg, target.decDeg);
    }

    const res = sceneManager.slewStargazeToWorldDir(dirWorld);
    if (res.aboveHorizon) {
      get().showToast(`🔭 赤道仪 GoTo 已锁定：${target.label}（高度角 ${res.altDeg.toFixed(1)}°）`);
    } else {
      get().showToast(
        `⚠️ ${target.label} 当前位于地平线下（高度 ${res.altDeg.toFixed(1)}°），已转向目标方位 ${res.azDeg.toFixed(0)}°`
      );
    }
    if (observatoryTelemetry) {
      sceneManager.emitObservatoryTelemetryNow();
    }
  },

  openGroundAstroPhoto: () => {
    const { cameraMode, sceneManager, observatorySkySettings } = get();
    if (!sceneManager) return;
    if (cameraMode !== 'stargaze') {
      get().enterStargazeView();
    }
    const nextAstro = {
      ...get().astroSettings,
      bortle: observatorySkySettings.bortleScale,
    };
    sceneManager.setAstroPhotoActive(true, nextAstro);
    set({ astroPhotoActive: true, astroSettings: nextAstro });
    get().showToast('📷 已切入地面实景天文摄影（长曝堆栈自动启动赤道仪恒星跟踪）');
  },

  requestBrowserGeolocation: () => {
    if (!navigator.geolocation) {
      get().showToast('⚠️ 当前浏览器不支持地理定位，请直接选择观测站或输入经纬度');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(3));
        const lon = Number(pos.coords.longitude.toFixed(3));
        get().enterStargazeView(
          lat,
          lon,
          `当前位置 (${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'})`
        );
      },
      () => {
        get().showToast('⚠️ 未获取定位权限，已保持当前观测点坐标');
      },
      { timeout: 6000 }
    );
  },

  setObservatoryTelemetry: (telemetry) => set({ observatoryTelemetry: telemetry }),

  setSkyLabels: (labels) => set({ skyLabels: labels }),

  setRadarLabels: (labels) => set({ radarLabels: labels }),

  refreshNeoRadar: async (force = false) => {
    set((s) => ({ neoRadar: { ...s.neoRadar, loading: true } }));
    const res = await fetchLiveNeoCloseApproaches(force);
    const curSelected = get().neoRadar.selectedDes;
    const stillExists = res.items.some((x) => x.des === curSelected);
    const nextSelected = stillExists ? curSelected : res.items[0]?.des ?? null;
    const nextTarget = res.items.find((x) => x.des === nextSelected) ?? null;

    set((s) => {
      if (s.observatoryActive && s.neoRadar.radarActive) {
        s.sceneManager?.setNeoRadarState(true, nextTarget);
      }
      return {
        neoRadar: {
          ...s.neoRadar,
          loading: false,
          source: res.source,
          lastUpdatedIso: res.fetchedAtIso,
          items: res.items,
          selectedDes: nextSelected,
        },
      };
    });
  },

  selectNeoAndOpenRadar: (des) => {
    const { engine, sceneManager, neoRadar } = get();
    if (!engine || !sceneManager) return;
    const neo = neoRadar.items.find((x) => x.des === des);
    if (!neo) return;

    // Jump smoothly right near close approach so the flyby inside GEO/1 LD is immediately framed
    engine.enableEphemerisLock(neo.closeApproachJd);
    engine.paused = false;
    engine.timeScale = 600;
    const ok = sceneManager.enterNeoRadarView(neo);
    if (!ok) return;

    sceneManager.emitObservatoryTelemetryNow();
    set({
      scaleMode: 'real',
      timeScale: 600,
      paused: false,
      observatoryTab: 'neo',
      bodies: engine.getBodySnapshots(),
      selectedBodyId: sceneManager.selectedBodyId,
      focusBodyId: sceneManager.focusBodyId,
      neoRadar: {
        ...neoRadar,
        selectedDes: neo.des,
        radarActive: true,
      },
    });
    get().showToast(
      `📡 地月近地雷达已锁定 ${neo.name}（最近距地 ${neo.distLd.toFixed(2)} LD / ${neo.distKm.toLocaleString()} km）`
    );
  },

  jumpToNeoPerigee: (des, offsetHours = 0) => {
    const { engine, sceneManager, neoRadar } = get();
    if (!engine || !sceneManager) return;
    const neo = neoRadar.items.find((x) => x.des === des);
    if (!neo) return;
    const targetJd = clampJd(neo.closeApproachJd + offsetHours / 24);
    engine.enableEphemerisLock(targetJd);
    sceneManager.setNeoRadarState(true, neo);
    if (!neoRadar.radarActive) {
      sceneManager.enterNeoRadarView(neo);
    }
    sceneManager.emitObservatoryTelemetryNow();
    set({
      bodies: engine.getBodySnapshots(),
      neoRadar: {
        ...neoRadar,
        selectedDes: neo.des,
        radarActive: true,
      },
    });
  },

  exitNeoRadar: () => {
    const { sceneManager, engine } = get();
    if (!sceneManager) return;
    sceneManager.setNeoRadarState(false, null);
    sceneManager.scaleMode = 'playable';
    const sun = engine?.bodies.find((b) => b.alive && b.category === 'star') ?? null;
    sceneManager.frameScenario(2.8, sun?.name, { azimuthDeg: 32, elevationDeg: 54 });
    set((s) => ({
      scaleMode: 'playable',
      radarLabels: [],
      selectedBodyId: sceneManager.selectedBodyId,
      focusBodyId: sceneManager.focusBodyId,
      neoRadar: {
        ...s.neoRadar,
        radarActive: false,
      },
    }));
  },

  spawnNeoIntoNBody: (des) => {
    const { engine, sceneManager, neoRadar } = get();
    if (!engine || !sceneManager) return;
    const neo = neoRadar.items.find((x) => x.des === des);
    const earth = engine.bodies.find(
      (b) => b.alive && (b.ephemerisKey === 'earth' || b.name.includes('地球'))
    );
    if (!neo || !earth) return;

    const stateGeo = computeNeoGeocentricState(neo, engine.ephemerisJd);
    const worldPos = {
      x: earth.position.x + stateGeo.posMeters.x,
      y: earth.position.y + stateGeo.posMeters.y,
      z: earth.position.z + stateGeo.posMeters.z,
    };
    const worldVel = {
      x: earth.velocity.x + stateGeo.velMS.x,
      y: earth.velocity.y + stateGeo.velMS.y,
      z: earth.velocity.z + stateGeo.velMS.z,
    };

    engine.releaseEphemerisToNBody();
    const rMeters = Math.max(120, neo.diameterM * 0.5);
    const massKg = Math.max(1e9, (4 / 3) * Math.PI * Math.pow(rMeters, 3) * 2600);
    const tpl = SPAWN_TEMPLATES.find((t) => t.category === 'asteroid') ?? SPAWN_TEMPLATES[0];
    const spawned = engine.spawnFromTemplate(
      {
        ...tpl,
        mass: massKg,
        radius: Math.max(85_000, rMeters * 400),
      },
      worldPos,
      worldVel,
      neo.name.split('(')[0].trim()
    );

    sceneManager.setNeoRadarState(false, null);
    sceneManager.scaleMode = 'playable';
    sceneManager.selectedBodyId = spawned.id;
    sceneManager.focusOnBody(spawned.id, true);
    engine.paused = false;
    engine.timeScale = 600;
    sceneManager.emitObservatoryTelemetryNow();

    set((s) => ({
      paused: false,
      scaleMode: 'playable',
      timeScale: 600,
      radarLabels: [],
      bodies: engine.getBodySnapshots(),
      selectedBodyId: spawned.id,
      focusBodyId: spawned.id,
      neoRadar: {
        ...s.neoRadar,
        radarActive: false,
      },
    }));
    cosmosAudio.playSpawnPing();
    get().showToast(`⚛️ 已在近地点投放真实小行星「${spawned.name}」并接管为 N 体物理模拟`);
  },

  refreshSolarWeather: async (force = false) => {
    set((s) => ({ solarWeather: { ...s.solarWeather, loading: true } }));
    const res = await fetchLiveSolarWeather(force);
    const { engine, sceneManager } = get();
    const { sdoChannel, sdo3dEnabled, sdo3dLoading } = get().solarWeather;
    const full: SolarWeatherTelemetry = {
      ...res,
      sdoChannel,
      sdo3dEnabled,
      sdo3dLoading,
    };

    if (get().observatoryActive && engine && sceneManager) {
      const earth = engine.bodies.find(
        (b) => b.alive && (b.ephemerisKey === 'earth' || b.name.includes('地球'))
      );
      if (earth) {
        earth.auroraIntensity = computeAuroraIntensityFromWeather(res.kpIndex, res.bzNt);
      }
      sceneManager.setSolarActivityBoost(res.sunActivityIndex);
    }

    set({ solarWeather: full });

    if (force && sdo3dEnabled && get().observatoryActive) {
      const reqId = ++sdoSunTexSeq;
      void loadSdoSunTexture(sdoChannel, true).then((tex) => {
        if (
          reqId !== sdoSunTexSeq ||
          !get().observatoryActive ||
          !get().solarWeather.sdo3dEnabled
        ) {
          return;
        }
        if (tex) {
          get().sceneManager?.setLiveSdoSun(tex, get().solarWeather.sdoChannel, true);
        }
      });
    }
  },

  setSdoChannel: (channel) => {
    set((s) => ({ solarWeather: { ...s.solarWeather, sdoChannel: channel } }));
    if (get().solarWeather.sdo3dEnabled && get().observatoryActive) {
      const reqId = ++sdoSunTexSeq;
      set((s) => ({ solarWeather: { ...s.solarWeather, sdo3dLoading: true } }));
      void loadSdoSunTexture(channel, false).then((tex) => {
        if (
          reqId !== sdoSunTexSeq ||
          !get().observatoryActive ||
          !get().solarWeather.sdo3dEnabled
        ) {
          return;
        }
        const { sceneManager } = get();
        if (!tex) {
          sceneManager?.setLiveSdoSun(null, channel, false);
          set((s) => ({
            solarWeather: { ...s.solarWeather, sdo3dEnabled: false, sdo3dLoading: false },
          }));
          get().showToast('⚠️ NASA SDO 纹理暂不可达，已切回 3D 程序化光球');
          return;
        }
        sceneManager?.setLiveSdoSun(tex, channel, true);
        set((s) => ({ solarWeather: { ...s.solarWeather, sdo3dLoading: false } }));
        const chLabel =
          channel === '0171' ? '171Å 日冕' : channel === '0304' ? '304Å 日珥' : 'HMI 黑子';
        get().showToast(`🛰️ 3D 太阳已切换 NASA SDO ${chLabel} 实拍波段`);
      });
    }
  },

  setSdo3dSunEnabled: async (enabled) => {
    if (!get().observatoryActive) {
      get().sceneManager?.setLiveSdoSun(null, '0171', false);
      set((s) => ({
        solarWeather: { ...s.solarWeather, sdo3dEnabled: false, sdo3dLoading: false },
      }));
      return;
    }

    const reqId = ++sdoSunTexSeq;
    const channel = get().solarWeather.sdoChannel;

    if (!enabled) {
      get().sceneManager?.setLiveSdoSun(null, channel, false);
      set((s) => ({
        solarWeather: { ...s.solarWeather, sdo3dEnabled: false, sdo3dLoading: false },
      }));
      get().showToast('☀️ 3D 太阳已切回程序化沸腾光球');
      return;
    }

    set((s) => ({ solarWeather: { ...s.solarWeather, sdo3dLoading: true } }));
    const tex = await loadSdoSunTexture(channel, false);
    if (reqId !== sdoSunTexSeq || !get().observatoryActive) return;

    const { engine, sceneManager, cameraMode } = get();
    if (!tex) {
      sceneManager?.setLiveSdoSun(null, channel, false);
      set((s) => ({
        solarWeather: { ...s.solarWeather, sdo3dEnabled: false, sdo3dLoading: false },
      }));
      get().showToast('⚠️ NASA SDO 纹理暂不可达，已保持 3D 程序化光球');
      return;
    }

    sceneManager?.setLiveSdoSun(tex, channel, true);
    set((s) => ({
      solarWeather: { ...s.solarWeather, sdo3dEnabled: true, sdo3dLoading: false },
    }));

    if (cameraMode === 'orbit' && engine && sceneManager) {
      const sun = engine.bodies.find((b) => b.alive && b.category === 'star');
      if (sun) {
        sceneManager.selectedBodyId = sun.id;
        sceneManager.scaleMode = 'playable';
        sceneManager.focusSunEarthFacing(sun.id, true);
        set({
          selectedBodyId: sun.id,
          focusBodyId: sun.id,
          scaleMode: 'playable',
        });
      }
    }

    const chLabel =
      channel === '0171' ? '171Å 日冕' : channel === '0304' ? '304Å 日珥' : 'HMI 黑子';
    get().showToast(`🛰️ 3D 太阳已同步 NASA SDO ${chLabel} 实拍日面`);
  },

  focusObservatorySun: () => {
    const { engine, sceneManager, cameraMode } = get();
    if (!engine || !sceneManager) return;
    if (cameraMode === 'stargaze') {
      sceneManager.exitSpecialCameraMode(true);
    }
    sceneManager.setNeoRadarState(false, null);
    sceneManager.scaleMode = 'playable';
    const sun = engine.bodies.find((b) => b.alive && b.category === 'star');
    if (sun) {
      sceneManager.selectedBodyId = sun.id;
      sceneManager.focusSunEarthFacing(sun.id, false);
      set((s) => ({
        scaleMode: 'playable',
        radarLabels: [],
        selectedBodyId: sun.id,
        focusBodyId: sun.id,
        neoRadar: { ...s.neoRadar, radarActive: false },
      }));
      get().showToast('☀️ 已聚焦实时太阳表面与活跃日冕区域');
    }
  },

  triggerLiveSolarStorm: () => {
    const { engine, sceneManager, solarWeather, cameraMode } = get();
    if (!engine || !sceneManager) return;
    if (cameraMode === 'stargaze') {
      sceneManager.exitSpecialCameraMode(true);
    }
    if (engine.ephemerisLocked) {
      engine.releaseEphemerisToNBody();
    }
    sceneManager.setNeoRadarState(false, null);
    sceneManager.scaleMode = 'playable';
    const sun = engine.bodies.find((b) => b.alive && b.category === 'star');
    const earth = engine.bodies.find(
      (b) => b.alive && (b.ephemerisKey === 'earth' || b.name.includes('地球'))
    );
    const cme = engine.launchCME(sun?.id, earth?.id, false);
    if (cme) {
      cme.intensity = Math.max(0.95, 0.8 + solarWeather.sunActivityIndex * 0.75);
    }
    engine.paused = false;
    engine.timeScale = 0.22 * DAY;
    sceneManager.frameScenario(1.08, sun?.name, { azimuthDeg: 28, elevationDeg: 32 });
    sceneManager.emitObservatoryTelemetryNow();
    cosmosAudio.playCmeLaunch();
    set((s) => ({
      paused: false,
      scaleMode: 'playable',
      timeScale: 0.22 * DAY,
      radarLabels: [],
      selectedBodyId: sceneManager.selectedBodyId,
      focusBodyId: sceneManager.focusBodyId,
      neoRadar: { ...s.neoRadar, radarActive: false },
    }));
    get().showToast(
      `⚡ 已按实测 ${solarWeather.flareClass} 耀斑等级定向发射 CME 风暴冲击地球磁层`
    );
  },
}));
