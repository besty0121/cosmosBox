import * as THREE from 'three';
import { METERS_TO_SCENE } from '../physics/constants';
import { CelestialBody, ScaleMode, SpacecraftArchetype, Vec3 } from '../types/cosmos';

export interface SpacecraftMeshHandles {
  root: THREE.Group;
  plumeGroup: THREE.Group;
  plumeLight: THREE.PointLight;
  nozzleGlowMats: THREE.ShaderMaterial[];
  plumeMaterials: THREE.ShaderMaterial[];
  ionChannelMat?: THREE.ShaderMaterial;
  cathodeSprite?: THREE.Sprite;
  cathodeMat?: THREE.SpriteMaterial;
  locatorSprite: THREE.Sprite;
  locatorMat: THREE.SpriteMaterial;
  nozzleTemp: number;
  isIon: boolean;
}

interface SpacecraftTextureSet {
  solarColor: THREE.CanvasTexture;
  solarRoughness: THREE.CanvasTexture;
  solarBump: THREE.CanvasTexture;
  foilColor: THREE.CanvasTexture;
  foilBump: THREE.CanvasTexture;
  foilRoughness: THREE.CanvasTexture;
  hullColor: THREE.CanvasTexture;
  hullBump: THREE.CanvasTexture;
  hullRoughness: THREE.CanvasTexture;
  steelColor: THREE.CanvasTexture;
  steelBump: THREE.CanvasTexture;
  tpsColor: THREE.CanvasTexture;
  tpsBump: THREE.CanvasTexture;
  locatorTex: THREE.CanvasTexture;
  flareTex: THREE.CanvasTexture;
}

let cachedTextures: SpacecraftTextureSet | null = null;

function createSpacecraftTextures(): SpacecraftTextureSet {
  if (cachedTextures) return cachedTextures;

  // 1. Real GaAs Photovoltaic Solar Arrays (deep midnight charcoal-indigo, chamfered corners, silver fingers & gold tabs)
  const sc = document.createElement('canvas');
  sc.width = 512;
  sc.height = 512;
  const sctx = sc.getContext('2d')!;
  sctx.fillStyle = '#09101c';
  sctx.fillRect(0, 0, 512, 512);

  const sr = document.createElement('canvas');
  sr.width = 512;
  sr.height = 512;
  const srctx = sr.getContext('2d')!;
  srctx.fillStyle = '#484848';
  srctx.fillRect(0, 0, 512, 512);

  const sb = document.createElement('canvas');
  sb.width = 512;
  sb.height = 512;
  const sbctx = sb.getContext('2d')!;
  sbctx.fillStyle = '#707070';
  sbctx.fillRect(0, 0, 512, 512);

  const sCols = 8;
  const sRows = 4;
  const cw = 512 / sCols;
  const ch = 512 / sRows;
  for (let r = 0; r < sRows; r++) {
    for (let c = 0; c < sCols; c++) {
      const x = c * cw + 3;
      const y = r * ch + 3;
      const w = cw - 6;
      const h = ch - 6;
      const chm = 7;

      const bTone = 32 + ((r * 11 + c * 7) % 14);
      sctx.fillStyle = `rgb(${11 + ((r + c) % 4)}, ${20 + ((r * 3 + c) % 7)}, ${bTone})`;
      sctx.beginPath();
      sctx.moveTo(x + chm, y);
      sctx.lineTo(x + w - chm, y);
      sctx.lineTo(x + w, y + chm);
      sctx.lineTo(x + w, y + h - chm);
      sctx.lineTo(x + w - chm, y + h);
      sctx.lineTo(x + chm, y + h);
      sctx.lineTo(x, y + h - chm);
      sctx.lineTo(x, y + chm);
      sctx.closePath();
      sctx.fill();

      // Glossy anti-reflective coverglass roughness on wafer
      srctx.fillStyle = '#222222';
      srctx.fillRect(x, y, w, h);

      // Raised coverglass tile relief
      sbctx.fillStyle = '#b8b8b8';
      sbctx.fillRect(x, y, w, h);

      // Ultra-fine silver current-collecting fingers + central bus line
      sctx.fillStyle = 'rgba(176, 202, 232, 0.22)';
      for (let f = 1; f <= 6; f++) {
        sctx.fillRect(x + (w * f) / 7, y + 3, 1, h - 6);
      }
      sctx.fillStyle = 'rgba(196, 152, 68, 0.65)';
      sctx.fillRect(x + w * 0.5 - 1, y, 2, h);

      // Subtle copper-gold corner interconnect tabs
      sctx.fillStyle = '#b98c3a';
      sctx.fillRect(x - 1, y + h * 0.5 - 2, 4, 4);
      sctx.fillRect(x + w - 3, y + h * 0.5 - 2, 4, 4);
    }
    // Hairline silver interconnect strip between cell rows
    sctx.fillStyle = '#4c5e74';
    sctx.fillRect(0, r * ch, 512, 2);
  }

  const solarColor = new THREE.CanvasTexture(sc);
  solarColor.colorSpace = THREE.SRGBColorSpace;
  solarColor.wrapS = solarColor.wrapT = THREE.RepeatWrapping;
  solarColor.anisotropy = 4;
  const solarRoughness = new THREE.CanvasTexture(sr);
  solarRoughness.wrapS = solarRoughness.wrapT = THREE.RepeatWrapping;
  const solarBump = new THREE.CanvasTexture(sb);
  solarBump.wrapS = solarBump.wrapT = THREE.RepeatWrapping;

  // 2. Real Champagne-Gold Kapton MLI Thermal Blanket (multi-scale crinkle facets + quilted seams)
  const fc = document.createElement('canvas');
  fc.width = 512;
  fc.height = 512;
  const fctx = fc.getContext('2d')!;
  fctx.fillStyle = '#a87c32';
  fctx.fillRect(0, 0, 512, 512);

  const fb = document.createElement('canvas');
  fb.width = 512;
  fb.height = 512;
  const fbctx = fb.getContext('2d')!;
  fbctx.fillStyle = '#808080';
  fbctx.fillRect(0, 0, 512, 512);

  const fr = document.createElement('canvas');
  fr.width = 512;
  fr.height = 512;
  const frctx = fr.getContext('2d')!;
  frctx.fillStyle = '#424242';
  frctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1600; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    const w = 12 + ((i * 29) % 30);
    const h = 10 + ((i * 41) % 26);
    const l = 42 + ((i * 17) % 24);
    fctx.fillStyle = `hsl(${38 + (i % 6)}, ${58 + (i % 14)}%, ${l}%)`;
    fctx.beginPath();
    fctx.moveTo(x, y);
    fctx.lineTo(x + w, y + ((i % 11) - 5));
    fctx.lineTo(x + w * 0.45, y + h);
    fctx.closePath();
    fctx.fill();

    const bv = 65 + ((i * 43) % 165);
    fbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    fbctx.beginPath();
    fbctx.moveTo(x, y);
    fbctx.lineTo(x + w, y + ((i % 11) - 5));
    fbctx.lineTo(x + w * 0.45, y + h);
    fbctx.closePath();
    fbctx.fill();

    const rv = 48 + ((i * 23) % 45);
    frctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    frctx.fillRect(x, y, w * 0.6, h * 0.6);
  }
  // Quilted thermal seam tape bands & metallic grommet dots
  fctx.strokeStyle = 'rgba(220, 212, 188, 0.45)';
  fctx.lineWidth = 2.5;
  fbctx.strokeStyle = '#383838';
  fbctx.lineWidth = 3;
  for (let k = 128; k < 512; k += 128) {
    fctx.beginPath();
    fctx.moveTo(0, k);
    fctx.lineTo(512, k);
    fctx.stroke();
    fbctx.beginPath();
    fbctx.moveTo(0, k);
    fbctx.lineTo(512, k);
    fbctx.stroke();
  }

  const foilColor = new THREE.CanvasTexture(fc);
  foilColor.colorSpace = THREE.SRGBColorSpace;
  foilColor.wrapS = foilColor.wrapT = THREE.RepeatWrapping;
  const foilBump = new THREE.CanvasTexture(fb);
  foilBump.wrapS = foilBump.wrapT = THREE.RepeatWrapping;
  const foilRoughness = new THREE.CanvasTexture(fr);
  foilRoughness.wrapS = foilRoughness.wrapT = THREE.RepeatWrapping;

  // 3. Brushed Aluminum-Lithium & Off-White Ceramic Aerospace Panels (clean seams, rivets, louvers)
  const hc = document.createElement('canvas');
  hc.width = 512;
  hc.height = 512;
  const hctx = hc.getContext('2d')!;
  hctx.fillStyle = '#cfd7e0';
  hctx.fillRect(0, 0, 512, 512);

  const hb = document.createElement('canvas');
  hb.width = 512;
  hb.height = 512;
  const hbctx = hb.getContext('2d')!;
  hbctx.fillStyle = '#c0c0c0';
  hbctx.fillRect(0, 0, 512, 512);

  const hr = document.createElement('canvas');
  hr.width = 512;
  hr.height = 512;
  const hrctx = hr.getContext('2d')!;
  hrctx.fillStyle = '#585858';
  hrctx.fillRect(0, 0, 512, 512);

  const pCols = 8;
  const pRows = 8;
  const pw = 512 / pCols;
  const ph = 512 / pRows;
  for (let y = 0; y < pRows; y++) {
    for (let x = 0; x < pCols; x++) {
      const shade = 200 + ((x * 11 + y * 17) % 22);
      hctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${Math.min(240, shade + 9)})`;
      hctx.fillRect(x * pw + 1.5, y * ph + 1.5, pw - 3, ph - 3);
      hrctx.fillStyle = `rgb(${75 + ((x + y) % 28)}, ${75 + ((x + y) % 28)}, ${75 + ((x + y) % 28)})`;
      hrctx.fillRect(x * pw + 2, y * ph + 2, pw - 4, ph - 4);
      hbctx.fillStyle = '#c8c8c8';
      hbctx.fillRect(x * pw + 2, y * ph + 2, pw - 4, ph - 4);
    }
  }
  // Fine brushed grain + seam shadows + rivet points
  hctx.strokeStyle = 'rgba(42, 54, 70, 0.42)';
  hctx.lineWidth = 1.5;
  hbctx.strokeStyle = '#505050';
  hbctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i, 512);
    hctx.stroke();
    hctx.beginPath();
    hctx.moveTo(0, i);
    hctx.lineTo(512, i);
    hctx.stroke();

    hbctx.beginPath();
    hbctx.moveTo(i, 0);
    hbctx.lineTo(i, 512);
    hbctx.stroke();
    hbctx.beginPath();
    hbctx.moveTo(0, i);
    hbctx.lineTo(512, i);
    hbctx.stroke();
  }
  // Recessed umbilical bays & thermal louver grilles
  hctx.fillStyle = '#3b4654';
  hctx.fillRect(72, 138, 48, 28);
  hctx.fillRect(268, 330, 52, 26);
  for (let s = 0; s < 5; s++) {
    hctx.fillStyle = '#1f2630';
    hctx.fillRect(390, 80 + s * 6, 44, 3);
    hctx.fillRect(136, 400 + s * 6, 44, 3);
  }

  const hullColor = new THREE.CanvasTexture(hc);
  hullColor.colorSpace = THREE.SRGBColorSpace;
  hullColor.wrapS = hullColor.wrapT = THREE.RepeatWrapping;
  const hullBump = new THREE.CanvasTexture(hb);
  hullBump.wrapS = hullBump.wrapT = THREE.RepeatWrapping;
  const hullRoughness = new THREE.CanvasTexture(hr);
  hullRoughness.wrapS = hullRoughness.wrapT = THREE.RepeatWrapping;

  // 4. Brushed Ring-Welded 304L Stainless Steel (Starship hull)
  const stc = document.createElement('canvas');
  stc.width = 512;
  stc.height = 512;
  const stctx = stc.getContext('2d')!;
  stctx.fillStyle = '#adb7c2';
  stctx.fillRect(0, 0, 512, 512);

  const stb = document.createElement('canvas');
  stb.width = 512;
  stb.height = 512;
  const stbctx = stb.getContext('2d')!;
  stbctx.fillStyle = '#888888';
  stbctx.fillRect(0, 0, 512, 512);

  for (let ring = 0; ring < 10; ring++) {
    const ry = ring * 51.2;
    const tone = 166 + ((ring * 13) % 24);
    stctx.fillStyle = `rgb(${tone}, ${tone + 5}, ${tone + 11})`;
    stctx.fillRect(0, ry + 1, 512, 49);
    // Horizontal circumferential brushed grain streaks
    for (let g = 0; g < 18; g++) {
      stctx.fillStyle = g % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(30,40,55,0.06)';
      stctx.fillRect(0, ry + g * 2.6, 512, 1.4);
    }
    // Weld seam tint & micro-dimple bump
    stctx.fillStyle = 'rgba(55, 65, 80, 0.55)';
    stctx.fillRect(0, ry, 512, 2);
    stbctx.fillStyle = '#484848';
    stbctx.fillRect(0, ry, 512, 2.5);
  }
  const steelColor = new THREE.CanvasTexture(stc);
  steelColor.colorSpace = THREE.SRGBColorSpace;
  steelColor.wrapS = steelColor.wrapT = THREE.RepeatWrapping;
  const steelBump = new THREE.CanvasTexture(stb);
  steelBump.wrapS = steelBump.wrapT = THREE.RepeatWrapping;

  // 5. Hexagonal Black Silica TPS Heatshield Tiles (Starship belly & capsule heatshield)
  const tc = document.createElement('canvas');
  tc.width = 512;
  tc.height = 512;
  const tctx = tc.getContext('2d')!;
  tctx.fillStyle = '#0c0e12';
  tctx.fillRect(0, 0, 512, 512);

  const tb = document.createElement('canvas');
  tb.width = 512;
  tb.height = 512;
  const tbctx = tb.getContext('2d')!;
  tbctx.fillStyle = '#252525';
  tbctx.fillRect(0, 0, 512, 512);

  const hexR = 16;
  const dx = hexR * 1.732;
  const dy = hexR * 1.5;
  for (let row = -1; row < 26; row++) {
    for (let col = -1; col < 22; col++) {
      const cx = col * dx + (row % 2 === 0 ? 0 : dx * 0.5);
      const cy = row * dy;
      const g = 24 + ((row * 17 + col * 31) % 14);
      tctx.fillStyle = `rgb(${g}, ${g + 2}, ${g + 6})`;
      tbctx.fillStyle = `rgb(${155 + ((row + col) % 35)}, ${155 + ((row + col) % 35)}, ${155 + ((row + col) % 35)})`;
      for (const [ctx, rad] of [
        [tctx, hexR - 1.3],
        [tbctx, hexR - 1.5],
      ] as [CanvasRenderingContext2D, number][]) {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const px = cx + Math.cos(a) * rad;
          const py = cy + Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  const tpsColor = new THREE.CanvasTexture(tc);
  tpsColor.colorSpace = THREE.SRGBColorSpace;
  tpsColor.wrapS = tpsColor.wrapT = THREE.RepeatWrapping;
  const tpsBump = new THREE.CanvasTexture(tb);
  tpsBump.wrapS = tpsBump.wrapT = THREE.RepeatWrapping;

  // 6. Refined minimal diamond locator sprite for distant solar-system view
  const lc = document.createElement('canvas');
  lc.width = 128;
  lc.height = 128;
  const lctx = lc.getContext('2d')!;
  const lgrad = lctx.createRadialGradient(64, 64, 3, 64, 64, 52);
  lgrad.addColorStop(0, 'rgba(130, 232, 255, 0.34)');
  lgrad.addColorStop(0.55, 'rgba(72, 200, 255, 0.1)');
  lgrad.addColorStop(1, 'rgba(72, 200, 255, 0)');
  lctx.fillStyle = lgrad;
  lctx.fillRect(0, 0, 128, 128);
  lctx.strokeStyle = 'rgba(132, 238, 255, 0.92)';
  lctx.lineWidth = 2.6;
  lctx.beginPath();
  lctx.moveTo(64, 24);
  lctx.lineTo(104, 64);
  lctx.lineTo(64, 104);
  lctx.lineTo(24, 64);
  lctx.closePath();
  lctx.stroke();
  lctx.fillStyle = '#ffe599';
  lctx.beginPath();
  lctx.arc(64, 64, 4.5, 0, Math.PI * 2);
  lctx.fill();
  const locatorTex = new THREE.CanvasTexture(lc);
  locatorTex.colorSpace = THREE.SRGBColorSpace;

  // 7. Soft pinpoint hollow-cathode & thruster throat flare sprite
  const fl = document.createElement('canvas');
  fl.width = 128;
  fl.height = 128;
  const flctx = fl.getContext('2d')!;
  const flgrad = flctx.createRadialGradient(64, 64, 1, 64, 64, 60);
  flgrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  flgrad.addColorStop(0.18, 'rgba(210, 234, 255, 0.85)');
  flgrad.addColorStop(0.45, 'rgba(110, 175, 255, 0.28)');
  flgrad.addColorStop(1, 'rgba(70, 130, 255, 0)');
  flctx.fillStyle = flgrad;
  flctx.fillRect(0, 0, 128, 128);
  const flareTex = new THREE.CanvasTexture(fl);
  flareTex.colorSpace = THREE.SRGBColorSpace;

  cachedTextures = {
    solarColor,
    solarRoughness,
    solarBump,
    foilColor,
    foilBump,
    foilRoughness,
    hullColor,
    hullBump,
    hullRoughness,
    steelColor,
    steelBump,
    tpsColor,
    tpsBump,
    locatorTex,
    flareTex,
  };
  return cachedTextures;
}

/**
 * Radiatively-cooled niobium alloy nozzle skirt shader (Merlin Vacuum / Apollo SPS / Raptor Vacuum).
 * Simulates cold metallic gunmetal -> incandescent cherry-red -> orange-amber thermal glow with
 * turbine-exhaust film-cooling vertical streak modulation and structural stiffening ring shadows.
 */
function createNozzleGlowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTemp: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.6, 0.5, 0.6) },
      uColdColor: { value: new THREE.Color(0x282e37) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uTemp;
      uniform vec3 uSunDir;
      uniform vec3 uColdColor;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(vViewPos);
        vec3 viewN = normalize((viewMatrix * vec4(N, 0.0)).xyz);

        // Cold metallic niobium-alloy shading (key sun + subtle earthshine fill + specular highlight)
        float ndl = max(dot(N, L), 0.0);
        float hemi = 0.5 + 0.5 * N.y;
        vec3 coldBase = uColdColor * (0.28 + 0.85 * ndl + 0.22 * hemi);
        vec3 H = normalize(normalize((viewMatrix * vec4(L, 0.0)).xyz) + V);
        float spec = pow(max(dot(viewN, H), 0.0), 42.0) * (0.45 + 0.35 * ndl);
        vec3 color = coldBase + vec3(spec * 0.65);

        // Authentic radiative cooling thermal map along skirt height (vUv.y: 0=throat, 1=exit rim)
        float axialBand = smoothstep(0.08, 0.38, vUv.y) * (1.0 - 0.32 * smoothstep(0.72, 1.0, vUv.y));
        // Subtle MVac/SPS vertical film-cooling turbine streaks & stiffening rib shadows
        float ang = vUv.x * 6.2831853;
        float coolingStreak = 0.86 + 0.14 * sin(ang * 14.0 + sin(ang * 3.0) * 1.5);
        float ribShadow = 1.0 - 0.18 * smoothstep(0.92, 0.99, cos(vUv.y * 25.13));

        // Hot interior glow visible inside the bell cavity (!gl_FrontFacing)
        float innerHeatBoost = gl_FrontFacing ? 1.0 : 1.45;
        float tHeat = clamp(uTemp * axialBand * coolingStreak * ribShadow * innerHeatBoost, 0.0, 1.35);

        // Blackbody thermal radiation curve: cherry red -> orange-amber -> yellow-white
        vec3 cCherry = vec3(0.52, 0.03, 0.004);
        vec3 cOrange = vec3(1.18, 0.34, 0.04);
        vec3 cIncandescent = vec3(1.55, 0.92, 0.36);

        vec3 glow = mix(vec3(0.0), cCherry, smoothstep(0.03, 0.28, tHeat));
        glow = mix(glow, cOrange, smoothstep(0.28, 0.68, tHeat));
        glow = mix(glow, cIncandescent, smoothstep(0.68, 1.2, tHeat));

        gl_FragColor = vec4(color + glow, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

/**
 * Volumetric Prandtl-Meyer vacuum exhaust plume shader (zero hard cone edges!).
 * Dissolves smoothly at silhouette angles via pow(abs(dot(N, V)), 1.85) and models
 * supersonic expansion fan gradients + delicate Mach waves + ultra-high-speed flow filaments.
 */
function createChemicalVacuumPlumeMaterial(isMethalox: boolean, isInnerCore: boolean): THREE.ShaderMaterial {
  const coreColor = isMethalox ? new THREE.Color(0xdbeeff) : new THREE.Color(0xffe1b8);
  const fanColor = isMethalox ? new THREE.Color(0x4b74d8) : new THREE.Color(0xb65e68);

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThrottle: { value: 0 },
      uCoreColor: { value: coreColor },
      uFanColor: { value: fanColor },
      uInnerCore: { value: isInnerCore ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uThrottle;
      uniform vec3 uCoreColor;
      uniform vec3 uFanColor;
      uniform float uInnerCore;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        if (uThrottle < 0.01) discard;
        vec3 N = normalize(vViewNormal);
        vec3 V = normalize(vViewDir);
        // Smooth Fresnel edge falloff dissolves geometric silhouette while preserving visible gas column
        float fresnelPower = uInnerCore > 0.5 ? 1.35 : 1.45;
        float viewVol = pow(abs(dot(N, V)), fresnelPower);

        float y = clamp(vUv.y, 0.0, 1.0);
        float lipFade = smoothstep(0.0, 0.035, y);
        float decay = exp(-y * (uInnerCore > 0.5 ? 2.85 : 1.95)) * (1.0 - smoothstep(0.7, 1.0, y));

        float angle = vUv.x * 6.2831853;
        float streak1 = sin(y * 28.0 - uTime * 34.0 + sin(angle * 4.0) * 1.4);
        float streak2 = cos(angle * 7.0 + y * 14.0 - uTime * 22.0);
        float flowMod = 0.84 + 0.16 * (streak1 * 0.55 + streak2 * 0.45);

        // Supersonic Mach shock-diamond modulation inside the upper core
        float machWaves = uInnerCore > 0.5
          ? (0.65 + 0.55 * pow(max(0.0, cos(y * 22.0 - uTime * 10.0)), 2.0)) * exp(-y * 2.2) + 0.35
          : 0.85;

        float baseDensity = uInnerCore > 0.5 ? 1.55 : 0.62;
        float thScale = smoothstep(0.0, 0.1, uThrottle) * (0.55 + 0.45 * uThrottle);
        float intensity = baseDensity * viewVol * lipFade * decay * flowMod * machWaves * thScale;

        vec3 tint = mix(uCoreColor, uFanColor, smoothstep(0.06, 0.55, y));
        gl_FragColor = vec4(tint * intensity, clamp(intensity, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Translucent Hall-Effect xenon plasma plume & boron-nitride annular discharge ring shaders.
 */
function createIonPlumeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThrottle: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uThrottle;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        if (uThrottle < 0.01) discard;
        vec3 N = normalize(vViewNormal);
        vec3 V = normalize(vViewDir);
        float viewVol = pow(abs(dot(N, V)), 1.45);

        float y = clamp(vUv.y, 0.0, 1.0);
        float lipFade = smoothstep(0.0, 0.03, y);
        float decay = exp(-y * 1.85) * (1.0 - smoothstep(0.72, 1.0, y));
        float angle = vUv.x * 6.2831853;
        float plasma = 0.88 + 0.12 * sin(y * 24.0 - uTime * 28.0 + angle * 2.0);

        float thScale = smoothstep(0.0, 0.1, uThrottle) * (0.55 + 0.45 * uThrottle);
        float alpha = 0.92 * viewVol * lipFade * decay * plasma * thScale;

        vec3 colExit = vec3(0.76, 0.9, 1.28);
        vec3 colBeam = vec3(0.28, 0.58, 1.18);
        vec3 col = mix(colExit, colBeam, smoothstep(0.02, 0.42, y));
        gl_FragColor = vec4(col * alpha, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createIonChannelRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThrottle: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uThrottle;
      varying vec2 vUv;
      void main() {
        float ang = vUv.x * 6.2831853;
        float shimmer = 0.92 + 0.08 * sin(ang * 8.0 + uTime * 22.0);
        float coreMask = sin(vUv.y * 3.14159265);
        float drive = 0.18 + 1.25 * uThrottle;
        vec3 col = mix(vec3(0.26, 0.56, 1.05), vec3(0.84, 0.94, 1.25), smoothstep(0.4, 0.95, coreMask));
        float alpha = clamp(coreMask * drive * shimmer, 0.0, 1.0);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function buildSegmentedSolarWing(
  root: THREE.Group,
  dir: -1 | 1,
  segCount: number,
  segLen: number,
  wingChord: number,
  xRoot: number,
  zPos: number,
  solarMat: THREE.MeshStandardMaterial,
  alloyMat: THREE.MeshStandardMaterial,
  darkFrameMat: THREE.MeshStandardMaterial,
  foilMat: THREE.MeshStandardMaterial
): void {
  // Root titanium gimbal drum + kapton collar
  const gimbal = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.1, 12), foilMat);
  gimbal.rotation.z = Math.PI / 2;
  gimbal.position.set(dir * xRoot, 0, zPos);
  root.add(gimbal);

  // Articulated V-yoke deployment truss bars
  const yokeSpan = 0.19;
  for (const sgn of [-1, 1]) {
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, yokeSpan * 1.15, 6),
      alloyMat
    );
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = dir * sgn * 0.42;
    bar.position.set(dir * (xRoot + yokeSpan * 0.52), 0, zPos + sgn * (wingChord * 0.19));
    root.add(bar);
  }

  // Multi-panel folding wafer-thin GaAs segments with hinge gaps & titanium hinge pins
  const gap = 0.018;
  for (let s = 0; s < segCount; s++) {
    const segCenter = xRoot + yokeSpan + segLen * 0.5 + s * (segLen + gap);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(segLen, 0.012, wingChord),
      darkFrameMat
    );
    frame.position.set(dir * segCenter, 0, zPos);
    root.add(frame);

    const wafer = new THREE.Mesh(
      new THREE.BoxGeometry(segLen - 0.024, 0.015, wingChord - 0.028),
      solarMat
    );
    wafer.position.set(dir * segCenter, 0, zPos);
    root.add(wafer);

    if (s > 0) {
      const hingeX = xRoot + yokeSpan + s * (segLen + gap) - gap * 0.5;
      for (const sgn of [-1, 1]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.038, 8), alloyMat);
        pin.rotation.x = Math.PI / 2;
        pin.position.set(dir * hingeX, 0, zPos + sgn * (wingChord * 0.34));
        root.add(pin);
      }
    }
  }
}

function buildRcsQuadPod(
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  rotZ: number,
  hullMat: THREE.MeshStandardMaterial,
  darkAlloyMat: THREE.MeshStandardMaterial
): void {
  const pod = new THREE.Group();
  pod.position.set(x, y, z);
  pod.rotation.z = rotZ;

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.052, 0.095), hullMat);
  pod.add(housing);

  const nGeo = new THREE.ConeGeometry(0.014, 0.042, 10);
  const dirs: [number, number, number, number, number][] = [
    [0.018, 0, 0.062, Math.PI / 2, 0],
    [0.018, 0, -0.062, -Math.PI / 2, 0],
    [0.022, 0.038, 0, 0, 0],
    [0.022, -0.038, 0, Math.PI, 0],
  ];
  for (const [nx, ny, nz, rx, rz] of dirs) {
    const bell = new THREE.Mesh(nGeo, darkAlloyMat);
    bell.position.set(nx, ny, nz);
    bell.rotation.set(rx, 0, rz);
    pod.add(bell);
  }
  root.add(pod);
}

function buildOpenLatticeBoom(
  root: THREE.Group,
  startPos: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  radius: number,
  bays: number,
  mat: THREE.MeshStandardMaterial
): void {
  const grp = new THREE.Group();
  grp.position.copy(startPos);
  grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

  const bayLen = length / bays;
  const railOffsets: [number, number][] = [0, 1, 2].map((k) => {
    const a = (k / 3) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  });

  // 3 continuous longitudinal carbon-composite truss longerons
  for (const [rx, rz] of railOffsets) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, length, 6), mat);
    rail.position.set(rx, length * 0.5, rz);
    grp.add(rail);
  }

  // Transverse batten frames + cross diagonals
  for (let b = 1; b <= bays; b++) {
    const by = b * bayLen;
    for (let k = 0; k < 3; k++) {
      const p1 = railOffsets[k];
      const p2 = railOffsets[(k + 1) % 3];
      const dx = p2[0] - p1[0];
      const dz = p2[1] - p1[1];
      const span = Math.hypot(dx, dz);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, span, 5), mat);
      strut.position.set((p1[0] + p2[0]) * 0.5, by, (p1[1] + p2[1]) * 0.5);
      strut.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(dx, 0, dz).normalize()
      );
      grp.add(strut);
    }
  }

  root.add(grp);
}

function buildCurvedBellProfile(
  throatR: number,
  exitR: number,
  length: number,
  steps = 12
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Rao parabolic bell contour: steep initial divergence settling toward exit lip
    const r = throatR + (exitR - throatR) * Math.pow(t, 0.58);
    pts.push(new THREE.Vector2(r, t * length));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function buildVacuumPlumeShell(
  exitR: number,
  maxR: number,
  length: number,
  exponent: number
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = exitR + (maxR - exitR) * Math.pow(t, exponent);
    pts.push(new THREE.Vector2(r, t * length));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Lifts orbital positions in 'playable' scale smoothly outside enlarged planet/moon spheres
 * so spacecraft meshes and predicted trajectories never clip inside visual planetary surfaces.
 */
export function computePlayableOrbitLift(
  worldMeters: Vec3,
  scaleMode: ScaleMode,
  originMeters: Vec3,
  bodies: CelestialBody[],
  visLookup: (id: string) => { renderedPos: THREE.Vector3; renderedRadius: number } | undefined,
  out: THREE.Vector3
): THREE.Vector3 {
  out.set(
    (worldMeters.x - originMeters.x) * METERS_TO_SCENE,
    (worldMeters.y - originMeters.y) * METERS_TO_SCENE,
    (worldMeters.z - originMeters.z) * METERS_TO_SCENE
  );
  if (scaleMode !== 'playable') return out;

  for (let i = 0; i < bodies.length; i++) {
    const p = bodies[i];
    if (!p.alive || p.category === 'spacecraft' || p.category === 'star') continue;
    const pVis = visLookup(p.id);
    if (!pVis) continue;
    const outerZone = pVis.renderedRadius * 2.4;
    const dx = out.x - pVis.renderedPos.x;
    const dy = out.y - pVis.renderedPos.y;
    const dz = out.z - pVis.renderedPos.z;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq > 1e-14 && dSq < outerZone * outerZone) {
      const dScene = Math.sqrt(dSq);
      const pRealScene = Math.max(p.radius * METERS_TO_SCENE, 1e-6);
      const minVisualDist = pVis.renderedRadius * 1.18;
      const t = THREE.MathUtils.clamp(
        (dScene - pRealScene) / Math.max(outerZone - pRealScene, 1e-6),
        0,
        1
      );
      const liftedDist = THREE.MathUtils.lerp(minVisualDist, outerZone, t);
      const s = liftedDist / dScene;
      out.set(
        pVis.renderedPos.x + dx * s,
        pVis.renderedPos.y + dy * s,
        pVis.renderedPos.z + dz * s
      );
      break;
    }
  }
  return out;
}

/**
 * Builds a photorealistic hard-surface 3D spacecraft oriented nose-forward (+Z)
 * with custom GLSL radiatively-cooled niobium engine bells and Prandtl-Meyer / Hall-effect vacuum plumes.
 */
export function buildSpacecraftAssembly(archetype: SpacecraftArchetype): SpacecraftMeshHandles {
  const tex = createSpacecraftTextures();
  const root = new THREE.Group();
  const nozzleGlowMats: THREE.ShaderMaterial[] = [];
  const plumeMaterials: THREE.ShaderMaterial[] = [];

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.hullColor,
    bumpMap: tex.hullBump,
    bumpScale: 0.01,
    roughnessMap: tex.hullRoughness,
    metalness: 0.35,
    roughness: 0.42,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xc2ccd6,
    map: tex.hullColor,
    bumpMap: tex.hullBump,
    bumpScale: 0.006,
    metalness: 0.85,
    roughness: 0.28,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8e2,
    map: tex.steelColor,
    bumpMap: tex.steelBump,
    bumpScale: 0.012,
    metalness: 0.9,
    roughness: 0.24,
  });
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xe6be72,
    map: tex.foilColor,
    bumpMap: tex.foilBump,
    bumpScale: 0.024,
    roughnessMap: tex.foilRoughness,
    metalness: 0.92,
    roughness: 0.25,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.solarColor,
    roughnessMap: tex.solarRoughness,
    bumpMap: tex.solarBump,
    bumpScale: 0.005,
    metalness: 0.38,
    roughness: 0.16,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262c35,
    metalness: 0.72,
    roughness: 0.44,
  });
  const tpsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.tpsColor,
    bumpMap: tex.tpsBump,
    bumpScale: 0.014,
    metalness: 0.14,
    roughness: 0.78,
  });
  const glassViewportMat = new THREE.MeshStandardMaterial({
    color: 0x091320,
    metalness: 0.92,
    roughness: 0.06,
  });
  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xe2e6ec,
    roughness: 0.65,
    metalness: 0.08,
  });

  const plumeGroup = new THREE.Group();
  let ionChannelMat: THREE.ShaderMaterial | undefined;
  let cathodeSprite: THREE.Sprite | undefined;
  let cathodeMat: THREE.SpriteMaterial | undefined;
  const isIon = archetype === 'ion';

  if (archetype === 'ion') {
    // Voyager / Dawn / Psyche hybrid: Dominant ribbed parabolic High-Gain Dish facing +Z
    const dishPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      dishPts.push(new THREE.Vector2(0.01 + t * 0.61, 0.22 * t * t));
    }
    const dishGeo = new THREE.LatheGeometry(dishPts, 36);
    dishGeo.rotateX(Math.PI / 2);
    const dish = new THREE.Mesh(dishGeo, hullMat);
    dish.material.side = THREE.DoubleSide;
    dish.position.z = 0.26;
    root.add(dish);

    // 12 structural radial backing ribs behind the dish
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.56, 0.03), alloyMat);
      rib.position.set(Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0.29);
      rib.rotation.z = a - Math.PI / 2;
      rib.rotation.x = 0.28;
      root.add(rib);
    }

    // Tripod carbon feed-horn struts & X-band subreflector cap
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.3;
      const sx = Math.cos(a) * 0.24;
      const sy = Math.sin(a) * 0.24;
      const start = new THREE.Vector3(sx, sy, 0.32);
      const end = new THREE.Vector3(0, 0, 0.74);
      const span = start.distanceTo(end);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, span, 6), darkMetalMat);
      strut.position.copy(start).lerp(end, 0.5);
      strut.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        end.clone().sub(start).normalize()
      );
      root.add(strut);
    }
    const subReflector = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.052, 0.09, 18), alloyMat);
    subReflector.rotation.x = Math.PI / 2;
    subReflector.position.z = 0.75;
    root.add(subReflector);

    // Decagonal champagne-gold Kapton MLI main bus + top louver instrument deck
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.44, 10), foilMat);
    bus.rotation.x = Math.PI / 2;
    root.add(bus);

    const foreDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.06, 10), darkMetalMat);
    foreDeck.rotation.x = Math.PI / 2;
    foreDeck.position.z = 0.22;
    root.add(foreDeck);

    // Side optical science scan platform & dual camera barrels
    const scanArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.22), alloyMat);
    scanArm.position.set(0.35, -0.08, 0.05);
    root.add(scanArm);
    for (const dy of [-0.04, 0.04]) {
      const lensTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 12), darkMetalMat);
      lensTube.rotation.x = Math.PI / 2;
      lensTube.position.set(0.41, -0.08 + dy, 0.14);
      root.add(lensTube);
    }

    // Real open triangular-lattice magnetometer truss boom (+Y)
    buildOpenLatticeBoom(
      root,
      new THREE.Vector3(0, 0.3, -0.04),
      new THREE.Vector3(0, 1, -0.08),
      0.92,
      0.042,
      7,
      alloyMat
    );
    const magHead = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.12, 10), foilMat);
    magHead.position.set(0, 1.24, -0.11);
    root.add(magHead);

    // Cantilevered finned black-graphite RTG nuclear generator cylinder (-Y)
    const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.34, 8), darkMetalMat);
    rtgBoom.position.set(0, -0.34, -0.1);
    rtgBoom.rotation.x = 0.42;
    root.add(rtgBoom);
    const rtgBody = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.46, 12), tpsMat);
    rtgBody.position.set(0, -0.5, -0.18);
    rtgBody.rotation.x = 0.42;
    root.add(rtgBody);
    for (let fk = 0; fk < 8; fk++) {
      const fa = (fk / 8) * Math.PI * 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.44, 0.055), darkMetalMat);
      fin.position.set(
        Math.cos(fa) * 0.092,
        -0.5 + Math.sin(fa) * 0.038,
        -0.18 + Math.sin(fa) * 0.08
      );
      fin.rotation.set(0.42, 0, fa);
      root.add(fin);
    }

    // Twin 4-segment wafer-thin folding deep-space GaAs solar wings (dark midnight blue-black silicon)
    buildSegmentedSolarWing(root, -1, 4, 0.34, 0.48, 0.32, -0.02, solarMat, alloyMat, darkMetalMat, foilMat);
    buildSegmentedSolarWing(root, 1, 4, 0.34, 0.48, 0.32, -0.02, solarMat, alloyMat, darkMetalMat, foilMat);

    // Gimbaled Hall-Effect Xenon Thruster housing + Boron-Nitride ceramic discharge channel (-Z)
    const gimbalRing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.14, 24), darkMetalMat);
    gimbalRing.rotation.x = Math.PI / 2;
    gimbalRing.position.z = -0.28;
    root.add(gimbalRing);

    const bnInsulator = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.045, 12, 32), ceramicMat);
    bnInsulator.position.z = -0.35;
    root.add(bnInsulator);

    ionChannelMat = createIonChannelRingMaterial();
    const xenonRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.026, 12, 32), ionChannelMat);
    xenonRing.position.z = -0.372;
    root.add(xenonRing);

    // Off-axis hollow-cathode neutralizer emitter + crisp pinpoint plasma spark
    const cathodeMount = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.08, 8), alloyMat);
    cathodeMount.rotation.x = Math.PI / 2;
    cathodeMount.position.set(0.18, 0.14, -0.34);
    root.add(cathodeMount);

    cathodeMat = new THREE.SpriteMaterial({
      map: tex.flareTex,
      color: 0xa6dcff,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    cathodeSprite = new THREE.Sprite(cathodeMat);
    cathodeSprite.position.set(0.18, 0.14, -0.388);
    cathodeSprite.scale.set(0.09, 0.09, 1);
    root.add(cathodeSprite);

    // Collimated soft translucent Gaussian xenon ion plume
    plumeGroup.position.z = -0.375;
    const ionPlumeMat = createIonPlumeMaterial();
    plumeMaterials.push(ionPlumeMat);
    const ionPlumeGeo = buildVacuumPlumeShell(0.16, 0.44, 1.85, 0.85);
    const ionPlumeMesh = new THREE.Mesh(ionPlumeGeo, ionPlumeMat);
    ionPlumeMesh.renderOrder = 7;
    plumeGroup.add(ionPlumeMesh);
  } else if (archetype === 'heavy') {
    // SpaceX Starship Deep-Space Upper Stage: ring-welded stainless hull + hexagonal black TPS heatshield
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.18, 32), steelMat);
    tank.rotation.x = Math.PI / 2;
    root.add(tank);

    // Continuous hexagonal black ceramic TPS heatshield wrapping -Y windward belly
    const bellyTps = new THREE.Mesh(
      new THREE.CylinderGeometry(0.308, 0.308, 1.14, 24, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      tpsMat
    );
    bellyTps.rotation.x = Math.PI / 2;
    root.add(bellyTps);

    // External vertical LOX/CH4 transfer raceway spine along +Y
    const raceway = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.04, 1.12), alloyMat);
    raceway.position.set(0, 0.305, 0);
    root.add(raceway);

    // Smooth ogive LatheGeometry stainless nosecone + matching TPS windward belly cap
    const nosePts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const r = Math.max(0.006, 0.3 * Math.cos(t * Math.PI * 0.5));
      const y = 0.64 * Math.sin(t * Math.PI * 0.5);
      nosePts.push(new THREE.Vector2(r, y));
    }
    const noseGeo = new THREE.LatheGeometry(nosePts, 32);
    noseGeo.rotateX(Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, steelMat);
    nose.position.z = 0.59;
    root.add(nose);

    const noseTpsGeo = new THREE.LatheGeometry(
      nosePts.map((p) => new THREE.Vector2(p.x + 0.008, p.y)),
      20,
      Math.PI * 0.68,
      Math.PI * 0.64
    );
    noseTpsGeo.rotateX(Math.PI / 2);
    const noseTps = new THREE.Mesh(noseTpsGeo, tpsMat);
    noseTps.position.z = 0.59;
    root.add(noseTps);

    // Dark recessed specular crew deck visor glass (realistic dark glass, NOT bright yellow)
    const bridgeFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.068, 0.13), darkMetalMat);
    bridgeFrame.position.set(0, 0.19, 0.77);
    bridgeFrame.rotation.x = 0.42;
    root.add(bridgeFrame);
    const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.048, 0.138), glassViewportMat);
    bridgeGlass.position.copy(bridgeFrame.position);
    bridgeGlass.rotation.copy(bridgeFrame.rotation);
    root.add(bridgeGlass);

    // 4 sculpted aerodynamic stainless flaps (2 forward canards, 2 aft flaps) with TPS windward faces
    for (const dir of [-1, 1]) {
      const fwdFlap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.36), steelMat);
      fwdFlap.position.set(dir * 0.3, -0.05, 0.74);
      fwdFlap.rotation.set(0.05, dir * 0.34, dir * -0.18);
      root.add(fwdFlap);

      const aftFlap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.032, 0.52), steelMat);
      aftFlap.position.set(dir * 0.38, -0.1, -0.34);
      aftFlap.rotation.set(0, dir * 0.14, dir * -0.2);
      root.add(aftFlap);

      const aftHinge = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.54, 10), tpsMat);
      aftHinge.rotation.x = Math.PI / 2;
      aftHinge.position.set(dir * 0.27, -0.08, -0.34);
      root.add(aftHinge);
    }

    // Recessed aft propulsion skirt housing 3 huge RVac bells + 3 inner SL bells
    const aftSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.32, 0.22, 32, 1, true),
      darkMetalMat
    );
    aftSkirt.rotation.x = Math.PI / 2;
    aftSkirt.position.z = -0.68;
    root.add(aftSkirt);

    const bulkHead = new THREE.Mesh(new THREE.CircleGeometry(0.295, 24), darkMetalMat);
    bulkHead.rotation.y = Math.PI;
    bulkHead.position.z = -0.62;
    root.add(bulkHead);

    const rvacMat = createNozzleGlowMaterial();
    nozzleGlowMats.push(rvacMat);
    const rvacGeo = buildCurvedBellProfile(0.045, 0.138, 0.32, 12);
    const rslGeo = buildCurvedBellProfile(0.028, 0.072, 0.19, 10);

    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
      const bell = new THREE.Mesh(rvacGeo, rvacMat);
      bell.position.set(Math.cos(a) * 0.155, Math.sin(a) * 0.155, -0.64);
      root.add(bell);

      const aIn = a + Math.PI / 3;
      const innerBell = new THREE.Mesh(rslGeo, rvacMat);
      innerBell.position.set(Math.cos(aIn) * 0.068, Math.sin(aIn) * 0.068, -0.64);
      root.add(innerBell);
    }

    // Methalox pale sky-violet volumetric Prandtl-Meyer vacuum plume
    plumeGroup.position.z = -0.94;
    const outerPlumeMat = createChemicalVacuumPlumeMaterial(true, false);
    const innerPlumeMat = createChemicalVacuumPlumeMaterial(true, true);
    plumeMaterials.push(outerPlumeMat, innerPlumeMat);

    const outerMesh = new THREE.Mesh(buildVacuumPlumeShell(0.26, 1.38, 2.55, 0.56), outerPlumeMat);
    const innerMesh = new THREE.Mesh(buildVacuumPlumeShell(0.2, 0.62, 1.45, 0.68), innerPlumeMat);
    outerMesh.renderOrder = 7;
    innerMesh.renderOrder = 8;
    plumeGroup.add(outerMesh, innerMesh);
  } else {
    // Chemical Deep-Space Vehicle (NASA Orion ESM / Apollo CSM / Tianwen Precision Hybrid)
    const serviceMod = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.64, 32), hullMat);
    serviceMod.rotation.x = Math.PI / 2;
    serviceMod.position.z = -0.1;
    root.add(serviceMod);

    // 8 structural axial titanium rib splines along Service Module bays
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.58), alloyMat);
      rib.position.set(Math.cos(a) * 0.282, Math.sin(a) * 0.282, -0.1);
      rib.rotation.z = a;
      root.add(rib);
    }

    // Champagne-gold Kapton MLI aft equipment collar + interstage adaptor ring
    const aftCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.28, 0.18, 28), foilMat);
    aftCollar.rotation.x = Math.PI / 2;
    aftCollar.position.z = -0.34;
    root.add(aftCollar);

    const foreAdapter = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.29, 0.1, 32), darkMetalMat);
    foreAdapter.rotation.x = Math.PI / 2;
    foreAdapter.position.z = 0.23;
    root.add(foreAdapter);

    // Subtle exposed aft titanium spherical helium/propellant tank domes around engine mount
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), foilMat);
      dome.position.set(Math.cos(a) * 0.18, Math.sin(a) * 0.18, -0.44);
      root.add(dome);
    }

    // 4x authentic canted 4-nozzle RCS thruster quad pods on Service Module perimeter
    buildRcsQuadPod(root, 0.295, 0, 0.1, 0, alloyMat, darkMetalMat);
    buildRcsQuadPod(root, -0.295, 0, 0.1, Math.PI, alloyMat, darkMetalMat);
    buildRcsQuadPod(root, 0, 0.295, 0.1, Math.PI / 2, alloyMat, darkMetalMat);
    buildRcsQuadPod(root, 0, -0.295, 0.1, -Math.PI / 2, alloyMat, darkMetalMat);

    // Ablative hexagonal TPS heatshield rim + Conical 32° Crew Command Module
    const heatshield = new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.305, 0.055, 32), tpsMat);
    heatshield.rotation.x = Math.PI / 2;
    heatshield.position.z = 0.28;
    root.add(heatshield);

    const capsule = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.31, 0.44, 32), alloyMat);
    capsule.rotation.x = Math.PI / 2;
    capsule.position.z = 0.52;
    root.add(capsule);

    // Recessed dark quartz reflective crew viewports (zero cartoon glow)
    for (const sgn of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.042, 0.088), darkMetalMat);
      frame.position.set(sgn * 0.155, 0.115, 0.54);
      frame.rotation.set(-0.36, sgn * 0.38, 0);
      root.add(frame);

      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.026, 0.092), glassViewportMat);
      pane.position.copy(frame.position);
      pane.rotation.copy(frame.rotation);
      root.add(pane);
    }

    // Stepped passive/active docking ring with structural petals & probe rod
    const dockRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 10, 24), alloyMat);
    dockRing.position.z = 0.75;
    root.add(dockRing);
    const dockTunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.118, 0.08, 20), foilMat);
    dockTunnel.rotation.x = Math.PI / 2;
    dockTunnel.position.z = 0.74;
    root.add(dockTunnel);
    const probeTip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.042, 0.14, 12), darkMetalMat);
    probeTip.rotation.x = Math.PI / 2;
    probeTip.position.z = 0.84;
    root.add(probeTip);

    // Articulated S-band quadrupole 4-dish antenna boom
    const antMast = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.26, 8), alloyMat);
    antMast.position.set(0, 0.38, -0.22);
    root.add(antMast);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const miniDish = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.018, 0.024, 12), hullMat);
      miniDish.rotation.x = Math.PI * 0.35;
      miniDish.position.set(Math.cos(a) * 0.062, 0.5, -0.24 + Math.sin(a) * 0.062);
      root.add(miniDish);
    }

    // Twin wafer-thin 3-segment folding GaAs photovoltaic solar wings
    buildSegmentedSolarWing(root, -1, 3, 0.32, 0.4, 0.285, -0.06, solarMat, alloyMat, darkMetalMat, foilMat);
    buildSegmentedSolarWing(root, 1, 3, 0.32, 0.4, 0.285, -0.06, solarMat, alloyMat, darkMetalMat, foilMat);

    // Gimbal actuators + Sculpted Radiatively-Cooled Niobium SPS/MVac Bell Nozzle
    for (const sgn of [-1, 1]) {
      const actuator = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 6), alloyMat);
      actuator.position.set(sgn * 0.14, 0.08, -0.5);
      actuator.rotation.set(Math.PI * 0.42, 0, sgn * 0.32);
      root.add(actuator);
    }

    const spsBellMat = createNozzleGlowMaterial();
    nozzleGlowMats.push(spsBellMat);
    const spsBellGeo = buildCurvedBellProfile(0.075, 0.235, 0.44, 14);
    const spsBell = new THREE.Mesh(spsBellGeo, spsBellMat);
    spsBell.position.z = -0.44;
    root.add(spsBell);

    // Wide Prandtl-Meyer vacuum exhaust shell + subtle inner supersonic core (hypergolic amber-violet mist)
    plumeGroup.position.z = -0.86;
    const outerPlumeMat = createChemicalVacuumPlumeMaterial(false, false);
    const innerPlumeMat = createChemicalVacuumPlumeMaterial(false, true);
    plumeMaterials.push(outerPlumeMat, innerPlumeMat);

    const outerMesh = new THREE.Mesh(buildVacuumPlumeShell(0.22, 1.15, 2.25, 0.58), outerPlumeMat);
    const innerMesh = new THREE.Mesh(buildVacuumPlumeShell(0.15, 0.48, 1.28, 0.68), innerPlumeMat);
    outerMesh.renderOrder = 7;
    innerMesh.renderOrder = 8;
    plumeGroup.add(outerMesh, innerMesh);
  }

  plumeGroup.visible = false;
  root.add(plumeGroup);

  // Physically-attenuated aft exhaust bounce light illuminating Service Module gold foil & solar backs
  const plumeLight = new THREE.PointLight(isIon ? 0x5ca4ff : 0xff9448, 0, 1.0, 2.0);
  const plumeOffsetZ = archetype === 'heavy' ? -1.12 : archetype === 'ion' ? -0.55 : -0.98;
  plumeLight.position.set(0, -0.06, plumeOffsetZ);
  root.add(plumeLight);

  // Far-distance minimal aerospace diamond beacon sprite
  const locatorMat = new THREE.SpriteMaterial({
    map: tex.locatorTex,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const locatorSprite = new THREE.Sprite(locatorMat);
  locatorSprite.scale.set(1.9, 1.9, 1);
  locatorSprite.renderOrder = 9;
  locatorSprite.visible = false;
  root.add(locatorSprite);

  return {
    root,
    plumeGroup,
    plumeLight,
    nozzleGlowMats,
    plumeMaterials,
    ionChannelMat,
    cathodeSprite,
    cathodeMat,
    locatorSprite,
    locatorMat,
    nozzleTemp: 0,
    isIon,
  };
}

/**
 * Updates thermal inertia on radiatively-cooled niobium bells, volumetric GLSL exhaust plumes,
 * inverse-square scaled aft bounce lighting, Hall-effect ion ring & distant diamond beacon.
 */
export function updateSpacecraftVisual(
  handles: SpacecraftMeshHandles,
  params: {
    throttle: number;
    dt: number;
    elapsedTime: number;
    isSelected: boolean;
    camDist: number;
    renderedRadius: number;
    seed: number;
    sunDirWorld: THREE.Vector3;
  }
): void {
  const { throttle, dt, elapsedTime, isSelected, camDist, renderedRadius, seed, sunDirWorld } =
    params;

  // Authentic thermal inertia: heats up briskly on ignition, radiates down slowly after MECO/SECO
  const targetTemp = throttle > 0.01 ? Math.min(1, 0.35 + throttle * 0.65) : 0;
  const rate = targetTemp > handles.nozzleTemp ? 0.85 : 0.22;
  handles.nozzleTemp += (targetTemp - handles.nozzleTemp) * Math.min(1, Math.max(0.001, dt * rate));
  if (handles.nozzleTemp < 0.002 && targetTemp === 0) handles.nozzleTemp = 0;

  for (let i = 0; i < handles.nozzleGlowMats.length; i++) {
    const u = handles.nozzleGlowMats[i].uniforms;
    u.uTime.value = elapsedTime + seed;
    u.uTemp.value = handles.nozzleTemp;
    u.uSunDir.value.copy(sunDirWorld);
  }

  const isBurning = throttle > 0.01;
  handles.plumeGroup.visible = isBurning;
  if (isBurning) {
    const flicker = 0.94 + 0.06 * Math.sin(elapsedTime * 32.0 + seed);
    const zLen = handles.isIon ? 0.6 + throttle * 0.55 : 0.62 + throttle * 0.58;
    const xyExpand = handles.isIon ? 0.95 + throttle * 0.1 : 0.82 + throttle * 0.24;
    handles.plumeGroup.scale.set(xyExpand, xyExpand, zLen * flicker);
    for (let i = 0; i < handles.plumeMaterials.length; i++) {
      const u = handles.plumeMaterials[i].uniforms;
      u.uTime.value = elapsedTime + seed;
      u.uThrottle.value = throttle * flicker;
    }
  } else {
    for (let i = 0; i < handles.plumeMaterials.length; i++) {
      handles.plumeMaterials[i].uniforms.uThrottle.value = 0;
    }
  }

  if (handles.ionChannelMat) {
    handles.ionChannelMat.uniforms.uTime.value = elapsedTime + seed;
    handles.ionChannelMat.uniforms.uThrottle.value = throttle;
  }
  if (handles.cathodeMat && handles.cathodeSprite) {
    const cathDrive = isBurning ? 0.62 + 0.3 * Math.sin(elapsedTime * 26.0 + seed) : 0.16;
    handles.cathodeMat.opacity = cathDrive;
    const cs = isBurning ? 0.105 : 0.06;
    handles.cathodeSprite.scale.set(cs, cs, 1);
  }

  // Scale-invariant physical PointLight bounce (compensates r^2 so irradiance never blows out at close-up r=0.00045!)
  const bounceDrive = Math.max(handles.isIon ? throttle * 0.45 : handles.nozzleTemp * 0.4 + throttle * 0.85, 0);
  if (bounceDrive > 0.01) {
    const r = Math.max(renderedRadius, 1e-5);
    handles.plumeLight.intensity = bounceDrive * r * r * 1.45;
    handles.plumeLight.distance = Math.max(0.002, r * 4.5);
  } else {
    handles.plumeLight.intensity = 0;
  }

  // Far-distance aerospace diamond reticle (hidden on close-up or when already selected)
  const locatorFade = isSelected
    ? 0
    : THREE.MathUtils.smoothstep(
        camDist,
        Math.max(renderedRadius * 12, 0.08),
        Math.max(renderedRadius * 28, 0.28)
      );
  if (locatorFade > 0.02) {
    handles.locatorSprite.visible = true;
    const worldLocator =
      THREE.MathUtils.clamp(camDist * 0.048, 0.02, 20) / Math.max(renderedRadius, 1e-6);
    handles.locatorSprite.scale.set(worldLocator, worldLocator, 1);
    handles.locatorMat.opacity = 0.82 * locatorFade;
  } else {
    handles.locatorSprite.visible = false;
  }
}

export function disposeSpacecraftHandles(handles: SpacecraftMeshHandles): void {
  handles.root.traverse((child) => {
    const mesh = child as THREE.Mesh | THREE.Sprite;
    if ('geometry' in mesh && mesh.geometry) {
      mesh.geometry.dispose();
    }
    if ('material' in mesh && mesh.material) {
      const m = mesh.material;
      if (Array.isArray(m)) {
        m.forEach((mat) => mat.dispose());
      } else {
        m.dispose();
      }
    }
  });
}
