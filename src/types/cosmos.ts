export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type BodyCategory =
  | 'star'
  | 'rocky'
  | 'gas_giant'
  | 'ice_giant'
  | 'moon'
  | 'asteroid'
  | 'comet'
  | 'black_hole'
  | 'neutron_star'
  | 'spacecraft';

export type SpacecraftArchetype = 'chemical' | 'ion' | 'heavy';

export type ManualThrustAxis =
  | 'prograde'
  | 'retrograde'
  | 'normal'
  | 'antinormal'
  | 'radial_out'
  | 'radial_in';

export type ReferenceFrameMode = 'inertial' | 'rotating';

export interface SpacecraftPropulsion {
  archetype: SpacecraftArchetype;
  dryMassKg: number;
  fuelMassKg: number;
  maxFuelMassKg: number;
  ispSec: number;
  maxThrustN: number;
  throttle: number;
  thrustDirWorld: Vec3;
  totalDvUsed: number;
  manualAxis: ManualThrustAxis | null;
}

export interface ManeuverNode {
  id: string;
  spacecraftId: string;
  execSimTime: number;
  prograde: number;
  normal: number;
  radial: number;
  totalDv: number;
  burnDurationSec: number;
  autoExecute: boolean;
  state: 'planned' | 'warping' | 'burning' | 'done';
  remainingDv: number;
  burnDirWorld?: Vec3;
}

export interface OrbitalElements {
  primaryId: string;
  primaryName: string;
  primaryMass: number;
  primaryRadius: number;
  soiRadius: number;
  altitudeM: number;
  relSpeedMS: number;
  semiMajorAxisM: number;
  eccentricity: number;
  inclinationDeg: number;
  periapsisAltM: number;
  apoapsisAltM: number | null;
  orbitalPeriodSec: number | null;
  isEscaping: boolean;
}

export interface OrbitMarkerScreen {
  id: string;
  kind: 'pe' | 'ap' | 'ca' | 'node' | 'soi';
  label: string;
  detail: string;
  x: number;
  y: number;
  color: string;
}

export interface ClosestApproachInfo {
  pos: Vec3;
  targetPos: Vec3;
  targetName: string;
  distanceM: number;
  altitudeM: number;
  etaSec: number;
  entersSoi: boolean;
}

export interface TrajectoryForecast {
  spacecraftId: string;
  primaryId: string;
  targetId: string | null;
  refFrame: ReferenceFrameMode;
  anchorBodyId?: string | null;
  anchorPosAtForecast?: Vec3 | null;
  currentPath: Vec3[];
  maneuverPath: Vec3[];
  soiEncounterPath: Vec3[];
  pePoint: { pos: Vec3; altM: number; etaSec: number; bodyName: string } | null;
  apPoint: { pos: Vec3; altM: number; etaSec: number; bodyName: string } | null;
  nodeWorldPos: Vec3 | null;
  closestApproach: ClosestApproachInfo | null;
  phaseAngleDeg: number | null;
  idealPhaseAngleDeg: number | null;
  estimatedTransferDv: number | null;
  transferWindowReady: boolean;
  horizonSec: number;
}

export interface OrbitForecastSummary {
  spacecraftId: string;
  primaryId: string;
  peAltM: number | null;
  apAltM: number | null;
  closestApproach: ClosestApproachInfo | null;
  phaseAngleDeg: number | null;
  idealPhaseAngleDeg: number | null;
  estimatedTransferDv: number | null;
  transferWindowReady: boolean;
  hasManeuverPath: boolean;
}

export interface MissionStep {
  id: string;
  label: string;
  completed: boolean;
}

export interface MissionConfig {
  id: string;
  title: string;
  spacecraftName: string;
  targetBodyName: string;
  dvBudgetTarget: number;
}

export interface MissionState {
  missionId: string;
  title: string;
  spacecraftName: string;
  targetBodyName: string;
  dvBudgetTarget: number;
  initialHelioSpeedMS?: number;
  steps: MissionStep[];
  completed: boolean;
  crashed: boolean;
  efficiencyGrade: 'S' | 'A' | 'B' | 'C' | null;
}

export interface SpacecraftHudTelemetry {
  spacecraftId: string;
  name: string;
  archetype: SpacecraftArchetype;
  remainingDv: number;
  maxDv: number;
  fuelPct: number;
  throttle: number;
  totalDvUsed: number;
  manualAxis: ManualThrustAxis | null;
  elements: OrbitalElements | null;
  navball: {
    progradeLvlh: Vec3;
    normalLvlh: Vec3;
    maneuverLvlh: Vec3 | null;
    thrustLvlh: Vec3;
  } | null;
}

export type ScaleMode = 'playable' | 'real';

export type GalaxyVisualType =
  | 'andromeda'
  | 'dwarf_elliptical_compact'
  | 'dwarf_elliptical_diffuse';

export type GalaxySpectrumMode = 'optical' | 'infrared' | 'ultraviolet';

export type NebulaVisualType = 'pillars_of_creation' | 'ngc6611_cluster';

export type NebulaSpectrumMode = 'hst_optical' | 'jwst_nircam' | 'jwst_miri';

export type WormholeDestinationId =
  | 'pillars_of_creation'
  | 'andromeda_galaxy'
  | 'black_hole_tde'
  | 'wormhole_saturn';

export type LaunchMode = 'orbit' | 'slingshot' | 'stationary';

export type CameraMode = 'orbit' | 'surface' | 'cinematic' | 'flight' | 'director' | 'cupola' | 'stargaze';

export interface CelestialBody {
  id: string;
  name: string;
  category: BodyCategory;
  /** Mass in kg */
  mass: number;
  /** Physical radius in meters */
  radius: number;
  /** Position in meters (SI) */
  position: Vec3;
  /** Velocity in m/s (SI) */
  velocity: Vec3;
  /** Current acceleration in m/s^2 (SI) */
  acceleration: Vec3;

  // Thermal & surface properties
  /** Effective / surface temperature in Kelvin */
  temperature: number;
  /** Computed radiative equilibrium temperature in Kelvin */
  equilibriumTemp?: number;
  /** Radiated luminosity in Watts (mainly stars) */
  luminosity: number;
  /** Bond albedo [0..1] */
  albedo: number;
  /** Greenhouse warming factor [0..3] */
  greenhouse: number;
  /** Fraction of surface covered in liquid water [0..1] */
  waterFraction: number;
  /** Atmosphere thickness [0..2] */
  atmosphereDensity: number;
  /** Extra heat glow from recent impacts or tidal stress [0..1] */
  impactHeat: number;
  /** Tidal stress indicator [0..1] as body enters Roche limit */
  rocheStress?: number;
  /** Black hole accretion flare boost [0..1] when devouring matter */
  accretionFlare?: number;
  /** Habitability score [0..100] */
  habitability?: number;
  /** Geomagnetic aurora storm intensity [0..1.5] (0 = off, ~0.75 = Kp 5, 1.5 = G5 Kp 9 storm) */
  auroraIntensity?: number;
  /** Transient magnetosphere bow-shock shield flash [0..1] when struck by a solar CME */
  magnetosphereFlash?: number;
  /** Relativistic polar blazar jet power [0..1] ignited during black hole TDE / hyper-accretion */
  blazarJetPower?: number;
  /** Marks a compact degenerate White Dwarf capable of Roche-lobe accretion -> Type Ia Supernova at 1.44 M_sun */
  isWhiteDwarf?: boolean;
  /** Marks Jupiter-like magnetosphere host displaying UV polar aurora + Io plasma torus & flux tube */
  jupiterTorus?: boolean;
  /** Marks volcanic moon Io emitting ballistic sulfur umbrella plumes & feeding the Io plasma torus */
  volcanicIo?: boolean;
  /** Marks a massive foreground galaxy/dark-matter halo acting as a real-time GR gravitational lens */
  isGravitationalLens?: boolean;
  /** Elliptical quadrupole shear [0..0.32] (0 = circular Einstein Ring, ~0.24 = 4-image Einstein Cross) */
  lensShear?: number;
  /** Marks the primary distant background galaxy/quasar target for interactive gravitational lensing */
  isLensSource?: boolean;
  /** Marks a 3D volumetric galaxy assembly (Andromeda M31 and its satellites M32/M110) */
  galaxyType?: GalaxyVisualType;
  /** Dust absorption lane optical depth multiplier [0..1.8] for spiral galaxies */
  galaxyDustOpacity?: number;
  /** Multi-wavelength observation filter for galaxy visualization */
  galaxySpectrumMode?: GalaxySpectrumMode;
  /** Marks a 3D volumetric star-forming nebula or ionizing cluster (Pillars of Creation / NGC 6611) */
  nebulaType?: NebulaVisualType;
  /** Multi-telescope imaging mode (HST Optical / JWST NIRCam / JWST MIRI) */
  nebulaSpectrumMode?: NebulaSpectrumMode;
  /** Continuous infrared dust penetration factor [0 = opaque optical .. 1 = deep IR] */
  nebulaIrPenetration?: number;
  /** Volumetric dust column density multiplier [0.4..1.8] */
  nebulaDensity?: number;
  /** Marks a traversable Morris-Thorne / Ellis spacetime wormhole portal */
  isWormhole?: boolean;
  /** Dimensionless Morris-Thorne throat radius b0 [0.9..2.3] */
  wormholeThroatScale?: number;
  /** Throat tunnel curvature length scale a [0.15..2.8] */
  wormholeLength?: number;
  /** Connected destination universe scenario id */
  wormholeDestination?: WormholeDestinationId;

  // Rotation & visual appearance
  /** Sidereal rotation period in seconds */
  rotationPeriod: number;
  /** Current rotation angle in radians */
  rotationAngle: number;
  /** Axial tilt in radians */
  axialTilt: number;
  /** Primary hex color */
  color: string;
  /** Secondary hex color (continents / bands / flare) */
  secondaryColor: string;
  /** Atmosphere glow hex color */
  atmosphereColor: string;
  /** Planetary ring properties */
  hasRings?: boolean;
  ringInner?: number; // multiplier of radius
  ringOuter?: number; // multiplier of radius
  ringColor?: string;
  /** Procedural noise seed */
  seed: number;
  /** Optional spacecraft propulsion state */
  propulsion?: SpacecraftPropulsion;

  // Orbit trail (in SI meters)
  trail: Vec3[];
  /** Optional parent body id hint for orbital telemetry */
  parentId?: string;
  /** Optional JPL analytic ephemeris solver key ('mercury'..'pluto','moon','halley','apophis') */
  ephemerisKey?: string;
  alive: boolean;
}

export interface DebrisParticle {
  position: Vec3;
  velocity: Vec3;
  /** Base cool color RGB [0..1] */
  baseColor: [number, number, number];
  /** Temperature in K (hot debris glows incandescent orange/white and cools over time) */
  temperature: number;
  /** Visual size scale */
  size: number;
  /** Age in simulated seconds */
  age: number;
  /** Max lifetime in simulated seconds (long for rings, shorter for supernova ejecta) */
  maxAge: number;
  /** Kind of debris for rendering nuances */
  kind: 'impact' | 'roche' | 'supernova';
  alive: boolean;
}

export interface CollisionEvent {
  position: Vec3;
  survivorId: string;
  absorbedName: string;
  survivorName: string;
  impactEnergy: number;
  combinedRadius: number;
  color: string;
  timestamp: number;
  catastrophic?: boolean;
}

export interface TidalDisruptionEvent {
  position: Vec3;
  victimName: string;
  primaryName: string;
  isBlackHole: boolean;
  timestamp: number;
}

export interface SupernovaEvent {
  position: Vec3;
  starName: string;
  remnantCategory: 'neutron_star' | 'black_hole' | 'none';
  remnantId: string;
  color: string;
  timestamp: number;
  isTypeIa?: boolean;
}

export interface CmeWave {
  id: string;
  starId: string;
  starName: string;
  origin: Vec3;
  direction: Vec3;
  radiusMeters: number;
  maxRadiusMeters: number;
  halfAngleRad: number;
  intensity: number;
  color: string;
  hitBodyIds: string[];
}

export interface CmeImpactEvent {
  position: Vec3;
  starName: string;
  targetName: string;
  targetId: string;
  hasAurora: boolean;
  timestamp: number;
}

export interface TidalStreamLink {
  kind: 'tde' | 'roche_bridge';
  donorId: string;
  accretorId: string;
  intensity: number; // [0..1]
  color: string;
}

export interface KilonovaEvent {
  position: Vec3;
  nameA: string;
  nameB: string;
  remnantId: string;
  isBlackHoleMerger: boolean;
  timestamp: number;
}

export interface GravitationalWaveSource {
  active: boolean;
  center: Vec3;
  phase: number;
  amplitude: number;
  separationMeters: number;
}

export interface SimStepEvents {
  collisions: CollisionEvent[];
  tidalDisruptions: TidalDisruptionEvent[];
  supernovas: SupernovaEvent[];
  kilonovas: KilonovaEvent[];
  cmeImpacts: CmeImpactEvent[];
}

export interface SpawnTemplate {
  id: string;
  name: string;
  subtitle: string;
  category: BodyCategory;
  mass: number;
  radius: number;
  temperature: number;
  luminosity: number;
  albedo: number;
  greenhouse: number;
  waterFraction: number;
  atmosphereDensity: number;
  rotationPeriod: number;
  axialTilt: number;
  color: string;
  secondaryColor: string;
  atmosphereColor: string;
  hasRings?: boolean;
  ringInner?: number;
  ringOuter?: number;
  ringColor?: string;
  isWormhole?: boolean;
  wormholeThroatScale?: number;
  wormholeLength?: number;
  wormholeDestination?: WormholeDestinationId;
  propulsion?: Omit<
    SpacecraftPropulsion,
    'throttle' | 'thrustDirWorld' | 'totalDvUsed' | 'manualAxis'
  >;
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  description: string;
  defaultTimeScale: number; // sim seconds per real second
  defaultCameraDistanceAU: number;
  defaultFocusBodyName?: string;
  defaultCameraAngles?: { azimuthDeg: number; elevationDeg: number };
  defaultShowGravityGrid?: boolean;
  defaultScaleMode?: ScaleMode;
  defaultTargetBodyName?: string;
  defaultReferenceFrame?: ReferenceFrameMode;
  missionConfig?: MissionConfig;
  autoLaunchCme?: boolean;
  createBodies: () => CelestialBody[];
  setupGalaxy?: (
    spawnSpiralDisk: (
      core: CelestialBody,
      count: number,
      innerRadiusM: number,
      outerRadiusM: number,
      tiltXDeg: number,
      tiltZDeg: number,
      spinDir: 1 | -1,
      coreHue: 'warm' | 'cool'
    ) => void,
    bodies: CelestialBody[]
  ) => void;
}

export interface ScreenLabel {
  id: string;
  name: string;
  x: number;
  y: number;
  color: string;
  selected: boolean;
  subtitle: string;
}

export interface BodySnapshot {
  id: string;
  name: string;
  category: BodyCategory;
  mass: number;
  radius: number;
  densityKgM3: number;
  speed: number;
  temperature: number;
  equilibriumTemp: number;
  luminosity: number;
  albedo: number;
  greenhouse: number;
  waterFraction: number;
  atmosphereDensity: number;
  impactHeat: number;
  rocheStress: number;
  accretionFlare: number;
  habitability: number;
  auroraIntensity?: number;
  magnetosphereFlash?: number;
  blazarJetPower?: number;
  isWhiteDwarf?: boolean;
  isGravitationalLens?: boolean;
  lensShear?: number;
  galaxyType?: GalaxyVisualType;
  galaxyDustOpacity?: number;
  galaxySpectrumMode?: GalaxySpectrumMode;
  nebulaType?: NebulaVisualType;
  nebulaSpectrumMode?: NebulaSpectrumMode;
  nebulaIrPenetration?: number;
  nebulaDensity?: number;
  isWormhole?: boolean;
  wormholeThroatScale?: number;
  wormholeLength?: number;
  wormholeDestination?: WormholeDestinationId;
  jupiterTorus?: boolean;
  volcanicIo?: boolean;
  rotationPeriod: number;
  axialTiltDeg: number;
  spectralClass: string | null;
  distanceToPrimaryAU: number | null;
  primaryName: string | null;
  color: string;
  propulsion?: SpacecraftPropulsion;
}

export type DirectorEasing = 'cinematicSlow' | 'easeInOut' | 'smoothstep' | 'linear';

export type DirectorResolution = 'viewport' | '720p' | '1080p';

export type DirectorFps = 30 | 60;

export type DirectorVideoFormat = 'mp4' | 'webm';

export interface DirectorKeyframe {
  id: string;
  name: string;
  /** Transition duration from previous keyframe into this keyframe (seconds) */
  durationSec: number;
  /** Stationary hold time at this keyframe (seconds) */
  holdSec: number;
  easing: DirectorEasing;
  anchorBodyId: string | null;
  anchorBodyName: string | null;
  /** Camera position in scene units relative to anchor / originMeters */
  position: Vec3;
  /** Floating origin fallback in SI meters when anchor body is absent or null */
  originMeters: Vec3;
  quaternion: [number, number, number, number];
  fov: number;
  timeScale: number;
  nebulaSpectrumMode?: NebulaSpectrumMode;
  nebulaIrPenetration?: number;
  galaxySpectrumMode?: GalaxySpectrumMode;
  galaxyDustOpacity?: number;
  auroraIntensity?: number;
  lensShear?: number;
}

export interface DirectorRecordingResult {
  filename: string;
  mimeType: string;
  format: DirectorVideoFormat;
  fallbackFrom?: DirectorVideoFormat;
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}

export interface DirectorScriptFile {
  version: 1;
  scenarioId: string;
  exportedAt: number;
  keyframes: DirectorKeyframe[];
}

export type AstroTelescopePreset =
  | 'eyepiece'
  | 'hubble'
  | 'jwst'
  | 'newtonian'
  | 'refractor';

export type AstroFilterMode = 'lrgb' | 'sho' | 'ha' | 'oiii' | 'ir';

export interface AstroPhotoSettings {
  telescope: AstroTelescopePreset;
  filter: AstroFilterMode;
  /** Equivalent focal length in mm (200..2400) */
  focalLengthMm: number;
  /** ISO sensitivity (100..6400) */
  iso: number;
  /** Simulated single sub-exposure in seconds (1..30) */
  subExposureSec: number;
  /** Target number of frames to stack (8..128) */
  targetFrames: number;
  /** Bortle sky light-pollution class (1..9) */
  bortle: number;
  /** Defocus blur [0..1] (diffraction donut on reflectors, soft disk on refractors) */
  defocus: number;
  /** Non-destructive Asinh midtone stretch [0..1] */
  stretch: number;
  /** Non-destructive black point clip [0..0.35] */
  blackPoint: number;
  /** Color saturation [0..1.8] */
  saturation: number;
  /** Diffraction starburst intensity [0..2.2] */
  spikeStrength: number;
  /** Toggle circular eyepiece field stop mask */
  eyepieceMask: boolean;
  /** Toggle hairline eyepiece reticle & scale ticks */
  showReticle: boolean;
  /** Lock equatorial tracking mount during stacking (disable to capture star/orbit trails) */
  mountLock: boolean;
  /** Append dark observatory metadata plate at bottom of exported PNG */
  includeObservatoryPlate: boolean;
}

export interface AstroStackStatus {
  stacking: boolean;
  stackedFrames: number;
  targetFrames: number;
  totalExposureSec: number;
  snrGain: number;
  completed: boolean;
}

export type LiveEarthEventCategory = 'severeStorms' | 'volcanoes' | 'wildfires';

export interface LiveEarthEvent {
  id: string;
  title: string;
  category: LiveEarthEventCategory;
  lat: number;
  lon: number;
  date: string;
  description?: string;
}

export interface LiveEarthSatelliteOmm {
  noradId: number;
  name: string;
  displayName: string;
  color: string;
  epochIso: string;
  meanMotionRevPerDay: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argPericenterDeg: number;
  meanAnomalyDeg: number;
  isFallback?: boolean;
}

export interface LiveEarthQuake {
  id: string;
  mag: number;
  place: string;
  timeIso: string;
  lat: number;
  lon: number;
  depthKm: number;
}

export interface CupolaTelemetry {
  noradId: number;
  name: string;
  lat: number;
  lon: number;
  altKm: number;
  speedKms: number;
  sunlit: boolean;
}

export interface LiveEarthScreenMarker {
  id: string;
  kind: 'event' | 'quake' | 'satellite';
  title: string;
  category?: LiveEarthEventCategory;
  lat: number;
  lon: number;
  x: number;
  y: number;
  noradId?: number;
  mag?: number;
  depthKm?: number;
  timeIso?: string;
  altKm?: number;
}

export interface EarthWeatherProbe {
  lat: number;
  lon: number;
  label: string;
  loading: boolean;
  error?: string;
  temperatureC?: number;
  apparentTempC?: number;
  humidityPct?: number;
  precipitationMm?: number;
  cloudCoverPct?: number;
  pressureHpa?: number;
  windSpeedKmh?: number;
  windDirDeg?: number;
  windDirLabel?: string;
  weatherCode?: number;
  weatherLabel?: string;
  weatherEmoji?: string;
  localSolarTime?: string;
  observedTime?: string;
  eventTitle?: string;
  eventCategory?: LiveEarthEventCategory;
  quakeMeta?: {
    mag: number;
    depthKm: number;
    place: string;
    timeIso: string;
  };
}

export type LiveEarthCloudSource = 'ecmwf' | 'geo_sat' | 'geo_sat_ir';

export interface LiveEarthTelemetry {
  loading: boolean;
  lastUpdatedIso: string | null;
  cloudsStatus: 'idle' | 'live' | 'offline';
  windStatus: 'idle' | 'live' | 'offline';
  geoSatStatus: 'idle' | 'live' | 'offline';
  precipStatus: 'idle' | 'live' | 'offline';
  spaceWeatherStatus: 'idle' | 'live' | 'offline';
  eventsStatus: 'idle' | 'live' | 'offline';
  satellitesStatus: 'idle' | 'live' | 'fallback' | 'offline';
  quakesStatus: 'idle' | 'live' | 'offline';
  ecmwfObservedAt: string | null;
  geoSatObservedAt: string | null;
  precipObservedAt: string | null;
  eventsLatestAt: string | null;
  satellitesUpdatedAt: string | null;
  satelliteCount: number;
  quakesLatestAt: string | null;
  quakeCount: number;
  kpIndex: number | null;
  kpObservedAt: string | null;
  ovationTime: string | null;
  eventCount: number;
  subsolarLat: number | null;
  subsolarLon: number | null;
}

export interface LiveEarthVisualConfig {
  active: boolean;
  utcSync: boolean;
  cloudSource: LiveEarthCloudSource;
  showWindStreams: boolean;
  showSatellites: boolean;
  showQuakes: boolean;
  showPrecipRadar: boolean;
  showEvents: boolean;
  lightningEnabled: boolean;
}

export type ObservatoryTab = 'ephemeris' | 'stargaze' | 'neo' | 'spaceweather';

export interface ObservatorySkySettings {
  showAtmosphere: boolean;
  showConstellations: boolean;
  showStarLabels: boolean;
  showMessier: boolean;
  showHorizonGrid: boolean;
  showEquatorialGrid: boolean;
  showEcliptic: boolean;
  bortleScale: number;
}

export interface ObservatoryTelemetry {
  ephemerisJd: number;
  utcIso: string;
  ephemerisLocked: boolean;
  latDeg: number;
  lonDeg: number;
  locationName: string;
  azDeg: number;
  altDeg: number;
  fovDeg: number;
  sunAltDeg: number;
  sunAzDeg: number;
  moonPhasePct: number;
  earthPickToLand: boolean;
}

export interface SkyTargetOption {
  id: string;
  kind: 'planet' | 'star' | 'messier';
  label: string;
  subtitle: string;
  raDeg?: number;
  decDeg?: number;
  bodyId?: string;
  mag?: number;
}

export interface SkyScreenLabel {
  id: string;
  kind: 'constellation' | 'star' | 'messier' | 'compass' | 'radar';
  title: string;
  subtitle?: string;
  x: number;
  y: number;
  color: string;
  opacity: number;
}

export interface NeoCloseApproach {
  des: string;
  name: string;
  closeApproachJd: number;
  closeApproachUtc: string;
  distAu: number;
  distKm: number;
  distLd: number;
  vRelKmS: number;
  hMag: number;
  diameterM: number;
  isPha: boolean;
  inclinationDeg: number;
  nodeDeg: number;
  argPeriDeg: number;
  isFeatured?: boolean;
}

export interface NeoRadarState {
  loading: boolean;
  source: 'idle' | 'live' | 'fallback';
  lastUpdatedIso: string | null;
  items: NeoCloseApproach[];
  selectedDes: string | null;
  radarActive: boolean;
}

export type SdoChannel = '0171' | '0304' | 'HMIIF';

export interface SolarWeatherTelemetry {
  loading: boolean;
  source: 'idle' | 'live' | 'fallback';
  observedAtIso: string | null;
  windSpeedKmS: number | null;
  btNt: number | null;
  bzNt: number | null;
  kpIndex: number | null;
  xrayFluxWm2: number | null;
  flareClass: string;
  flareBand: 'A' | 'B' | 'C' | 'M' | 'X';
  xrayHistoryFlux: number[];
  rScale: number;
  sScale: number;
  gScale: number;
  sunActivityIndex: number;
  sdoChannel: SdoChannel;
  sdo3dEnabled: boolean;
  sdo3dLoading: boolean;
}
