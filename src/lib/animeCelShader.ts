/**
 * Classic Commercial Japanese Anime Cel & Ink Shader Pipeline
 *
 * Adapts MIT-licensed anime rendering & stylization techniques from Humanoit:
 *   https://github.com/azakhary/humanoit
 *   Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors (MIT License)
 *
 * Key adapted techniques:
 * 1. Preserves native `MeshStandardMaterial` textures/WebP maps/skinning/cutouts via `onBeforeCompile`
 *    (`#include <clipping_planes_pars_fragment>` & `#include <opaque_fragment>` hooks, matching Humanoit
 *    `src/studio/anime-materials.js`).
 * 2. Dual key + counter-light multi-band cel palette (`brAnimePalette`) with smooth cylindrical skin wrap,
 *    warm crimson-umber subsurface terminator, and dark-dye fold lift so black vests/shorts retain cel folds.
 * 3. Anisotropic hair lock angel-ring highlight crest + alternating cel metallic hardware reflection bands
 *    + dual anime eye catchlight glints + dyed grazing crease ink lines.
 * 4. Post-skinning outward `objectNormal` inverted-hull silhouette ink shell with view-space `-Z` depth bias
 *    so overlapping limbs and single-sheet garments never produce dark interior blotches.
 */
import * as THREE from 'three';

export interface AnimeShaderOptions {
  isBeast?: boolean;
  rimColor?: string;
  shadowTint?: string;
  outlineColor?: string;
  outlineScale?: number;
}

export interface HumanoitAnimeLookSettings {
  preset: 'classic90s' | 'humanoitCel' | 'seinenManga';
  /** Outer + inner crease ink strength (0..100) */
  ink: number;
  /** Cel band hardness (0..100) */
  bands: number;
  /** Warm skin & shadow hue shift (0..100) */
  warmth: number;
  /** Hair angel-ring, eye catchlight & metal reflection strength (0..100) */
  highlight: number;
  /** Stylized anime head proportion multiplier (1.00..1.20, Humanoit Anime template style) */
  headProportion: number;
}

export const HUMANOIT_ANIME_PRESETS: Record<
  HumanoitAnimeLookSettings['preset'],
  HumanoitAnimeLookSettings
> = {
  classic90s: {
    preset: 'classic90s',
    ink: 74,
    bands: 88,
    warmth: 68,
    highlight: 76,
    headProportion: 1.06,
  },
  humanoitCel: {
    preset: 'humanoitCel',
    ink: 58,
    bands: 76,
    warmth: 62,
    highlight: 82,
    headProportion: 1.1,
  },
  seinenManga: {
    preset: 'seinenManga',
    ink: 94,
    bands: 96,
    warmth: 54,
    highlight: 68,
    headProportion: 1.04,
  },
};

const ANIME_LOOK_STORAGE_KEY = 'br.humanoitAnimeLook.v1';

function loadInitialAnimeLook(): HumanoitAnimeLookSettings {
  const fallback = { ...HUMANOIT_ANIME_PRESETS.classic90s };
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(ANIME_LOOK_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<HumanoitAnimeLookSettings>;
    const clamp = (v: unknown, lo: number, hi: number, def: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
    const preset: HumanoitAnimeLookSettings['preset'] =
      parsed.preset === 'humanoitCel' || parsed.preset === 'seinenManga'
        ? parsed.preset
        : 'classic90s';
    return {
      preset,
      ink: clamp(parsed.ink, 0, 100, fallback.ink),
      bands: clamp(parsed.bands, 0, 100, fallback.bands),
      warmth: clamp(parsed.warmth, 0, 100, fallback.warmth),
      highlight: clamp(parsed.highlight, 0, 100, fallback.highlight),
      headProportion: clamp(parsed.headProportion, 1.0, 1.2, fallback.headProportion),
    };
  } catch {
    return fallback;
  }
}

let currentAnimeLook: HumanoitAnimeLookSettings = loadInitialAnimeLook();
const lookListeners = new Set<() => void>();

// Shared reactive uniforms so every live 3D fighter updates at 60 FPS when sliders move
const sharedLookUniforms = {
  uHumanoitInk: { value: currentAnimeLook.ink / 100 },
  uHumanoitBands: { value: currentAnimeLook.bands / 100 },
  uHumanoitWarmth: { value: currentAnimeLook.warmth / 100 },
  uHumanoitHighlight: { value: currentAnimeLook.highlight / 100 },
};

function syncSharedUniforms(): void {
  sharedLookUniforms.uHumanoitInk.value = currentAnimeLook.ink / 100;
  sharedLookUniforms.uHumanoitBands.value = currentAnimeLook.bands / 100;
  sharedLookUniforms.uHumanoitWarmth.value = currentAnimeLook.warmth / 100;
  sharedLookUniforms.uHumanoitHighlight.value = currentAnimeLook.highlight / 100;
}

export function getHumanoitAnimeLook(): HumanoitAnimeLookSettings {
  return { ...currentAnimeLook };
}

export function setHumanoitAnimeLook(
  patch: Partial<HumanoitAnimeLookSettings>
): HumanoitAnimeLookSettings {
  const clamp = (v: number | undefined, lo: number, hi: number, cur: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : cur;
  currentAnimeLook = {
    preset: patch.preset ?? currentAnimeLook.preset,
    ink: clamp(patch.ink, 0, 100, currentAnimeLook.ink),
    bands: clamp(patch.bands, 0, 100, currentAnimeLook.bands),
    warmth: clamp(patch.warmth, 0, 100, currentAnimeLook.warmth),
    highlight: clamp(patch.highlight, 0, 100, currentAnimeLook.highlight),
    headProportion: clamp(patch.headProportion, 1.0, 1.2, currentAnimeLook.headProportion),
  };
  syncSharedUniforms();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ANIME_LOOK_STORAGE_KEY, JSON.stringify(currentAnimeLook));
    }
  } catch {
    // ignore storage limits
  }
  for (const cb of lookListeners) {
    try {
      cb();
    } catch {
      // ignore subscriber errors
    }
  }
  return getHumanoitAnimeLook();
}

export function applyHumanoitAnimePreset(
  preset: HumanoitAnimeLookSettings['preset']
): HumanoitAnimeLookSettings {
  return setHumanoitAnimeLook({ ...HUMANOIT_ANIME_PRESETS[preset] });
}

export function subscribeHumanoitAnimeLook(cb: () => void): () => void {
  lookListeners.add(cb);
  return () => {
    lookListeners.delete(cb);
  };
}

export type EmissiveFlashMaterial = THREE.MeshStandardMaterial | THREE.MeshToonMaterial;

/**
 * Part classification across MPFB realistic GLBs, Humanoit exported GLBs
 * (`Cornea and iris`, `Hair contour`, `Hair volume`, `Skin`), Sculta `ACC_*` props, and procedural rigs.
 * partCode: 0 = cloth/fur, 1 = skin, 2 = hair/brow, 3 = metal/hardware, 4 = eye/iris
 */
export interface ClassifiedAnimePart {
  isEye: boolean;
  isHairOrBrow: boolean;
  isSkin: boolean;
  isMetalHardware: boolean;
  isAccessoryOrHead: boolean;
  partCode: number;
}

export function classifyMeshPart(
  meshName: string,
  matName: string,
  metalness = 0,
  isAccessoryNode = false
): ClassifiedAnimePart {
  const tag = `${meshName} ${matName}`.toLowerCase();
  const isEye =
    /\b(eye|eyes|low-poly|high-poly|cornea|iris|sclera)\b/.test(tag) &&
    !/eyebrow|eyepatch|eyewear/.test(tag);
  const isHairOrBrow =
    /\b(hair|brow|eyebrow|eyelash|lash|ponytail|braid|bob|bangs|afro|short0|long0|short_messy|locks|groom)\b/.test(
      tag
    );
  const isSkin =
    !isEye &&
    !isHairOrBrow &&
    /\b(skin|body|base|face|jaw|neck|cranium|porcelain|hand|foot)\b/.test(tag);
  const isMetalHardware =
    !isEye &&
    !isHairOrBrow &&
    !isSkin &&
    (metalness >= 0.45 ||
      isAccessoryNode ||
      /\b(metal|steel|gold|silver|brass|visor|buckle|dogtag|claw|blade|katana|kunai|ring|chain|emblem|armor|helm|collar|glasses)\b/.test(
        tag
      ));
  const isAccessoryOrHead =
    isSkin ||
    isAccessoryNode ||
    /\b(head|band|visor|mask|glasses|ear|horn|dogtag|necklace|collar|buckle|claw|crest|acc_)\b/.test(
      tag
    );

  const partCode = isEye ? 4 : isMetalHardware ? 3 : isHairOrBrow ? 2 : isSkin ? 1 : 0;
  return { isEye, isHairOrBrow, isSkin, isMetalHardware, isAccessoryOrHead, partCode };
}

/**
 * Clones/upgrades a material to a Humanoit-inspired Commercial Anime Cel MeshStandardMaterial,
 * keeping 100% of original diffuse/WebP maps, vertexColors, skinning, and alpha modes intact.
 */
export function convertToAnimeCelMaterial(
  srcMat: THREE.Material,
  partInfo: ClassifiedAnimePart,
  opts: AnimeShaderOptions = {}
): THREE.MeshStandardMaterial {
  const std = srcMat as THREE.MeshStandardMaterial;
  const cel: THREE.MeshStandardMaterial = std.isMeshStandardMaterial
    ? std.clone()
    : new THREE.MeshStandardMaterial({
        color: std.color ? std.color.clone() : new THREE.Color('#ffffff'),
        map: std.map || null,
        transparent: Boolean(std.transparent),
        opacity: std.opacity ?? 1,
        alphaTest: std.alphaTest ?? 0,
        side: std.side ?? THREE.FrontSide,
      });

  // Sanitize shader name (dots in GLTF material names like `yugo_skin.001` sit in `#define SHADER_NAME`)
  cel.name = `${(srcMat.name || 'mat').replace(/[^a-zA-Z0-9_]/g, '_')}_anime`;

  // Boost untextured base pigment slightly so procedural & Sculta surfaces pop like cel paint
  if (!cel.map && cel.color) {
    const hsl = { h: 0, s: 0, l: 0 };
    cel.color.getHSL(hsl);
    cel.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.14), Math.min(0.95, hsl.l * 1.04));
  }

  // Only enable alpha cutout when source material actually uses transparency or alphaTest
  if (std.transparent && (std.opacity ?? 1) >= 0.94 && Boolean(cel.map)) {
    cel.alphaTest = Math.max(0.28, std.alphaTest || 0.28);
    cel.transparent = false;
  }

  const roughness = typeof cel.roughness === 'number' ? cel.roughness : 0.52;
  const metalness = partInfo.isMetalHardware
    ? Math.max(0.68, typeof cel.metalness === 'number' ? cel.metalness : 0.68)
    : typeof cel.metalness === 'number'
      ? cel.metalness
      : 0.08;

  const rimColor = new THREE.Color(opts.rimColor || (opts.isBeast ? '#ff9e3d' : '#fff2d6'));
  const rimStrength = partInfo.isEye ? 0.08 : opts.isBeast ? 0.42 : 0.28;

  cel.customProgramCacheKey = () =>
    `br_humanoit_std_cel_v3_p${partInfo.partCode}_${opts.isBeast ? 'b' : 'h'}`;

  const fragHeaderAnchor = '#include <clipping_planes_pars_fragment>';
  const fragOutputAnchor = '#include <opaque_fragment>';

  cel.onBeforeCompile = (shader) => {
    if (
      !shader.fragmentShader.includes(fragHeaderAnchor) ||
      !shader.fragmentShader.includes(fragOutputAnchor)
    ) {
      return;
    }

    shader.uniforms.uHumanoitInk = sharedLookUniforms.uHumanoitInk;
    shader.uniforms.uHumanoitBands = sharedLookUniforms.uHumanoitBands;
    shader.uniforms.uHumanoitWarmth = sharedLookUniforms.uHumanoitWarmth;
    shader.uniforms.uHumanoitHighlight = sharedLookUniforms.uHumanoitHighlight;
    shader.uniforms.uAnimeRimColor = { value: rimColor };
    shader.uniforms.uAnimeRimStrength = { value: rimStrength };
    shader.uniforms.uPartCode = { value: partInfo.partCode };
    shader.uniforms.uCelRoughness = { value: roughness };
    shader.uniforms.uCelMetalness = { value: metalness };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        fragHeaderAnchor,
        `${fragHeaderAnchor}
        uniform float uHumanoitInk;
        uniform float uHumanoitBands;
        uniform float uHumanoitWarmth;
        uniform float uHumanoitHighlight;
        uniform vec3 uAnimeRimColor;
        uniform float uAnimeRimStrength;
        uniform float uPartCode;
        uniform float uCelRoughness;
        uniform float uCelMetalness;

        // Adapted from Humanoit (MIT License, Copyright (c) 2026 Avetis Zakharyan):
        // Two-layer cel shadow palette that preserves saturation without clipping dark channels.
        vec3 brAnimePalette( vec3 day, vec3 tint, float shade, float shadowStrength ) {
          vec3 layer = mix( vec3( 1.0 ), tint, clamp( shade, 0.0, 1.0 ) );
          vec3 col = day * mix( vec3( 1.0 ), layer, min( 1.0, 2.0 * shadowStrength ) );
          return col * mix( vec3( 1.0 ), layer, max( 0.0, 2.0 * shadowStrength - 1.0 ) );
        }
        `
      )
      .replace(
        fragOutputAnchor,
        `
        vec3 animeView = length( vViewPosition ) > 1e-5 ? normalize( vViewPosition ) : vec3( 0.0, 0.0, 1.0 );
        vec3 geoN = length( nonPerturbedNormal ) > 1e-5 ? normalize( nonPerturbedNormal ) : vec3( 0.0, 0.0, 1.0 );
        vec3 detailN = length( normal ) > 1e-5 ? normalize( normal ) : geoN;

        // Fixed dramatic 3/4 arcade stage key & counter light in view space (orbits cleanly with camera)
        vec3 keyDir = normalize( ( viewMatrix * vec4( normalize( vec3( 0.42, 0.72, 0.56 ) ), 0.0 ) ).xyz );
        vec3 counterDir = normalize( ( viewMatrix * vec4( normalize( vec3( -0.42, 0.55, -0.52 ) ), 0.0 ) ).xyz );
        vec3 upView = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );

        bool isCloth = ( uPartCode < 0.5 );
        bool isSkin = ( uPartCode > 0.5 && uPartCode < 1.5 );
        bool isHair = ( uPartCode > 1.5 && uPartCode < 2.5 );
        bool isMetal = ( uPartCode > 2.5 && uPartCode < 3.5 );
        bool isEye = ( uPartCode > 3.5 );

        vec3 shadeN = normalize( mix( geoN, detailN, isSkin ? 0.16 : 0.30 ) );
        float mainK = dot( shadeN, keyDir );
        float backK = 0.80 * dot( shadeN, counterDir );
        float deltaK = backK - mainK;

        // Humanoit smooth cylindrical wrap on skin vs crisp panel transition on garments/armor
        float skinWrap = 0.5 * ( mainK + backK + sqrt( deltaK * deltaK + 0.12 ) );
        float panelLevel = mix( mainK, backK, smoothstep( -0.12, 0.12, deltaK ) );
        float level = isSkin ? skinWrap : panelLevel;

        // Deterministic cel band width (crisp commercial anime steps at high uHumanoitBands, zero NaN derivative risk)
        float bandEdge = mix( 0.24, 0.024, clamp( uHumanoitBands, 0.0, 1.0 ) );
        float midThresh = isSkin ? 0.26 : 0.34;
        float deepThresh = isSkin ? -0.06 : -0.02;
        float midBand = 1.0 - smoothstep( midThresh - bandEdge, midThresh + bandEdge, level );
        float deepBand = 1.0 - smoothstep( deepThresh - bandEdge, deepThresh + bandEdge, level );
        float softWash = 1.0 - smoothstep( -0.32, 0.85, level );
        float celShade = mix( softWash, 0.68 * midBand + 0.32 * deepBand, 0.35 + 0.65 * uHumanoitBands );

        vec3 basePigment = clamp( diffuseColor.rgb, vec3( 0.0 ), vec3( 1.5 ) );
        float baseLuma = dot( basePigment, vec3( 0.213, 0.715, 0.072 ) );

        // Lift dark black/navy outfits (Yugo shorts/gloves, ShenLong coat) so cel folds stay clearly visible
        float darkDye = ( isCloth || isMetal ) ? ( 1.0 - smoothstep( 0.01, 0.18, baseLuma ) ) : 0.0;
        vec3 litColor = basePigment * ( isSkin ? vec3( 1.08, 1.05, 1.03 ) : vec3( 1.12, 1.11, 1.14 ) )
          + vec3( 0.035, 0.032, 0.045 ) * darkDye;
        litColor *= 1.0 + 0.18 * darkDye * smoothstep( 0.48, 0.84, level );

        vec3 skinTint = mix( vec3( 0.62, 0.59, 0.64 ), vec3( 0.78, 0.38, 0.32 ), uHumanoitWarmth );
        vec3 hairTint = mix( vec3( 0.30, 0.33, 0.49 ), vec3( 0.50, 0.34, 0.28 ), uHumanoitWarmth );
        vec3 clothTint = mix( vec3( 0.42, 0.44, 0.66 ), vec3( 0.63, 0.37, 0.43 ), uHumanoitWarmth );
        clothTint *= ( 1.0 - 0.28 * darkDye );

        vec3 activeTint = isSkin ? skinTint : ( isHair ? hairTint : clothTint );
        vec3 celDay = brAnimePalette( litColor, activeTint, celShade, isSkin ? 0.50 : 0.58 );

        // Warm subsurface crimson-amber terminator line along skin light-shadow border
        if ( isSkin ) {
          float termEdge = 1.0 - smoothstep( 0.01, 0.055 + bandEdge, abs( midThresh - level ) );
          celDay *= 1.0 - vec3( 0.0, 0.05, 0.06 ) * uHumanoitWarmth * termEdge * 1.15;
        }

        // Boost cel pigment vibrance so colors pop like commercial 90s/2000s Japanese arcade cel art
        float dayLuma = dot( celDay, vec3( 0.299, 0.587, 0.114 ) );
        celDay = max( vec3( 0.0 ), mix( vec3( dayLuma ), celDay, isEye ? 1.26 : ( isSkin ? 1.10 : 1.18 ) ) );

        // Stepped specular, anisotropic anime hair angel-ring & metallic cel reflection bands
        vec3 halfSum = animeView + keyDir;
        vec3 halfVec = length( halfSum ) > 1e-5 ? normalize( halfSum ) : keyDir;
        float specDot = max( dot( shadeN, halfVec ), 0.0 );
        float specEdge = 0.014 + 0.035 * ( 1.0 - uHumanoitBands );

        if ( isHair ) {
          float rise = dot( shadeN, upView );
          float crestArc = abs( rise - 0.44 + 0.10 * ( mainK - 0.5 ) );
          float hairRibbon = ( 1.0 - smoothstep( 0.05, 0.11, crestArc ) )
            * smoothstep( 0.08, 0.58, level )
            * smoothstep( 0.16, 0.65, abs( dot( shadeN, animeView ) ) );
          vec3 hairShineCol = mix( sqrt( clamp( basePigment, vec3( 0.0 ), vec3( 1.0 ) ) ), vec3( 1.0, 0.96, 0.92 ), 0.58 );
          celDay = mix( celDay, hairShineCol, hairRibbon * uHumanoitHighlight * 0.65 );
        } else if ( isMetal ) {
          vec3 reflRay = reflect( -animeView, shadeN );
          float skyPanel = dot( reflRay, normalize( keyDir + upView ) );
          float stripA = 1.0 - smoothstep( 0.08, 0.19, abs( skyPanel + 0.28 ) );
          float stripB = smoothstep( 0.12, 0.24, skyPanel );
          float hardSpec = smoothstep( 0.92 - specEdge, 0.92 + specEdge, specDot );
          vec3 metalCel = litColor * mix( vec3( 0.30, 0.28, 0.36 ), vec3( 1.25 ), max( stripA, stripB ) );
          celDay = mix( celDay, metalCel + vec3( 0.80 ) * hardSpec * uHumanoitHighlight, clamp( uCelMetalness * 0.70, 0.0, 0.80 ) );
        } else if ( isEye ) {
          float glintMain = smoothstep( 0.95 - specEdge, 0.95 + specEdge, specDot );
          vec3 fillSum = animeView + counterDir;
          vec3 fillHalf = length( fillSum ) > 1e-5 ? normalize( fillSum ) : counterDir;
          float glintSub = smoothstep( 0.97 - specEdge, 0.97 + specEdge, max( dot( shadeN, fillHalf ), 0.0 ) );
          celDay = basePigment * 1.18 + vec3( 1.0, 0.98, 1.0 ) * max( glintMain, 0.6 * glintSub ) * uHumanoitHighlight * 0.92;
        } else {
          float specCut = isSkin ? 0.95 : ( 0.97 - 0.07 * uCelRoughness );
          float shine = smoothstep( specCut - specEdge, specCut + specEdge, specDot ) * smoothstep( 0.02, 0.40, mainK ) * ( 1.0 - midBand );
          celDay += vec3( 1.0, 0.97, 0.92 ) * shine * uHumanoitHighlight * ( isSkin ? 0.16 : 0.24 );
        }

        if ( !isEye ) {
          float ndotv = clamp( abs( dot( geoN, animeView ) ), 0.0, 1.0 );
          float fresnel = 1.0 - ndotv;

          // Key-side stepped Fresnel rim light (golden/fiery Beast aura highlight)
          float keySideMask = smoothstep( -0.25, 0.35, mainK );
          float steppedRim = smoothstep( 0.64, 0.73, fresnel ) * keySideMask;
          celDay += uAnimeRimColor * steppedRim * uAnimeRimStrength;

          // Shadow-side grazing manga crease ink accent (dyed with local pigment, zero NaN division)
          float shadowSideMask = 1.0 - smoothstep( -0.10, 0.45, mainK );
          float creaseInk = smoothstep( 0.78, 0.90, fresnel ) * shadowSideMask * uHumanoitInk;
          vec3 dyedInk = isSkin
            ? vec3( 0.14, 0.05, 0.04 )
            : min( 0.24 * celDay, vec3( 0.085, 0.045, 0.075 ) );
          celDay = mix( celDay, dyedInk, clamp( creaseInk * 0.78, 0.0, 0.82 ) );
        }

        // Safe NaN-proof blend with 14% stage direct lighting + 100% emissive hit-flash / glowing eyes
        vec3 stageDirect = clamp( reflectedLight.directDiffuse, vec3( 0.0 ), vec3( 1.8 ) );
        outgoingLight = mix( celDay, celDay * 0.76 + stageDirect * 0.34, 0.14 ) + totalEmissiveRadiance;

        ${fragOutputAnchor}
        `
      );
  };

  return cel;
}

/**
 * Creates a GPU-skinned inverted-hull outer ink outline material.
 * Extrudes along post-skinning `objectNormal` (never inverted by `FLIP_SIDED`) and applies
 * a `-0.008m` view-space Z pushback so thin garments/limbs never bleed ink onto front surfaces.
 */
export function createAnimeOutlineMaterial(
  thickness: number,
  inkHex = '#14080b'
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    name: 'br_humanoit_ink_outline',
    color: new THREE.Color(inkHex),
    side: THREE.BackSide,
    depthWrite: true,
    transparent: false,
  });

  mat.customProgramCacheKey = () => `br_humanoit_outline_v3_${thickness.toFixed(4)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineBaseWidth = { value: thickness };
    shader.uniforms.uHumanoitInk = sharedLookUniforms.uHumanoitInk;
    shader.uniforms.uOutlineDepthBias = { value: 0.008 };

    shader.vertexShader =
      `
      uniform float uOutlineBaseWidth;
      uniform float uHumanoitInk;
      uniform float uOutlineDepthBias;
      ` +
      shader.vertexShader
        .replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1')
        .replace(
          '#include <skinning_vertex>',
          `
          #include <skinning_vertex>
          vec3 outwardNorm = length( objectNormal ) > 1e-5 ? normalize( objectNormal ) : vec3( 0.0, 1.0, 0.0 );
          transformed += outwardNorm * ( uOutlineBaseWidth * uHumanoitInk * 1.25 );
          `
        )
        .replace(
          '#include <project_vertex>',
          `
          vec4 mvPosition = vec4( transformed, 1.0 );
          #ifdef USE_BATCHING
            mvPosition = batchingMatrix * mvPosition;
          #endif
          #ifdef USE_INSTANCING
            mvPosition = instanceMatrix * mvPosition;
          #endif
          mvPosition = modelViewMatrix * mvPosition;
          mvPosition.z -= uOutlineDepthBias;
          gl_Position = projectionMatrix * mvPosition;
          `
        );
  };

  return mat;
}

/**
 * Converts an entire character hierarchy (SkinnedMesh + static Meshes + BR_* Sculta accessories
 * + Humanoit exported GLB rigs) to authentic Classic Commercial Anime Cel-Shading + Inked Outlines.
 */
export function applyAnimeCelShadingToCharacter(
  root: THREE.Object3D,
  opts: AnimeShaderOptions = {}
): EmissiveFlashMaterial[] {
  const flashMaterials: EmissiveFlashMaterial[] = [];
  const meshesToOutline: Array<{ mesh: THREE.Mesh; thickness: number; inkColor: string }> = [];
  const outlineScale = opts.outlineScale ?? 1.0;
  const defaultInk = opts.outlineColor || (opts.isBeast ? '#1a0709' : '#14080b');

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.isAnimeOutline) return;
    if (!mesh.material) return;

    const isAccessoryNode = Boolean(mesh.userData.isAccessory);
    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let allowOutlineForMesh = true;
    let delicatePart = isAccessoryNode;
    let isSkinMesh = false;

    const converted = srcMats.map((mt) => {
      if (!mt) return mt;
      const basic = mt as THREE.MeshBasicMaterial;
      if (
        basic.isMeshBasicMaterial &&
        (basic.blending === THREE.AdditiveBlending || basic.wireframe)
      ) {
        allowOutlineForMesh = false;
        return mt.clone();
      }

      const std = mt as THREE.MeshStandardMaterial;
      const part = classifyMeshPart(
        mesh.name || '',
        mt.name || '',
        typeof std.metalness === 'number' ? std.metalness : 0,
        isAccessoryNode
      );
      if (part.isEye || part.isHairOrBrow) {
        allowOutlineForMesh = false;
      }
      if (part.isAccessoryOrHead) {
        delicatePart = true;
      }
      if (part.isSkin) {
        isSkinMesh = true;
      }

      if (std.transparent && (std.opacity ?? 1) < 0.85 && !part.isHairOrBrow) {
        allowOutlineForMesh = false;
        return mt.clone();
      }

      const celMat = convertToAnimeCelMaterial(mt, part, opts);
      flashMaterials.push(celMat);
      return celMat;
    });

    mesh.material = Array.isArray(mesh.material) ? converted : converted[0];

    if (allowOutlineForMesh && outlineScale > 0.01 && mesh.geometry) {
      const thickness = (delicatePart ? 0.0042 : 0.0072) * outlineScale;
      const inkColor = isSkinMesh && !opts.outlineColor ? '#210b09' : defaultInk;
      meshesToOutline.push({ mesh, thickness, inkColor });
    }
  });

  for (const { mesh, thickness, inkColor } of meshesToOutline) {
    const parent = mesh.parent;
    if (!parent) continue;

    const outlineMat = createAnimeOutlineMaterial(thickness, inkColor);
    const skinned = mesh as THREE.SkinnedMesh;

    if (skinned.isSkinnedMesh && skinned.skeleton) {
      const outlineSkinned = new THREE.SkinnedMesh(skinned.geometry, outlineMat);
      outlineSkinned.name = `${mesh.name || 'mesh'}_ink_outline`;
      outlineSkinned.userData.isAnimeOutline = true;
      outlineSkinned.userData.sharedGeometry = true;
      outlineSkinned.position.copy(skinned.position);
      outlineSkinned.quaternion.copy(skinned.quaternion);
      outlineSkinned.scale.copy(skinned.scale);
      outlineSkinned.bindMode = skinned.bindMode;
      outlineSkinned.bind(skinned.skeleton, skinned.bindMatrix);
      outlineSkinned.frustumCulled = false;
      outlineSkinned.castShadow = false;
      outlineSkinned.receiveShadow = false;
      parent.add(outlineSkinned);
    } else {
      const outlineStatic = new THREE.Mesh(mesh.geometry, outlineMat);
      outlineStatic.name = `${mesh.name || 'mesh'}_ink_outline`;
      outlineStatic.userData.isAnimeOutline = true;
      outlineStatic.userData.sharedGeometry = true;
      outlineStatic.position.copy(mesh.position);
      outlineStatic.quaternion.copy(mesh.quaternion);
      outlineStatic.scale.copy(mesh.scale);
      outlineStatic.castShadow = false;
      outlineStatic.receiveShadow = false;
      parent.add(outlineStatic);
    }
  }

  return flashMaterials;
}
