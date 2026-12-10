/**
 * Central configuration for the ParticlePortrait Three.js scene, image pipeline, shader, and physics.
 */
export const PORTRAIT_CONFIG = {
  backgroundColor: 0x050507,
  maxPixelRatio: 2,
  lowEndMaxPixelRatio: 1.5,
  camera: {
    fov: 45,
    near: 0.1,
    far: 100,
    position: [0, 0, 5],
    // Padding factor when fitting portrait into narrow/mobile viewports.
    fitPadding: 1.08,
  },
  image: {
    src: '/images/portrait.png',
    crossOrigin: 'anonymous',
  },
  particles: {
    sampleStep: 4,
    lowEndSampleStep: 6,
    minAlpha: 18,
    alphaWeightPower: 2.0,
    // ~18% larger portrait height while preserving 3:4 aspect ratio.
    portraitHeight: 4.0,
    positionJitter: 0.3,
    depthJitter: 0.035,
    // Expanded 3D scatter radius so particles dissolve visibly beyond portrait bounds.
    scatterRadius: 4.8,
    // Perspective-attenuated shader point size (pixels at unit distance).
    pointSize: 22.0,
    sizeVariation: 0.26,
    colorVibrance: 1.16,
    hueVariation: 0.16,
    glowIntensity: 0.58,
    trailIntensity: 0.48,
    floatAmplitude: 0.012,
    floatSpeed: 0.75,
  },
  interaction: {
    // Exponential smoothing speeds (1/s) for frame-rate-independent transitions.
    progressSpeed: 4.5,
    inertiaLagSpeed: 2.3,
    hoverSpeed: 5.5,
    mouseLerpSpeed: 12.0,
    velocityDecaySpeed: 7.0,
    // Normalized distance from container center (0 = center, 1 = edge).
    centerAttractionRadius: 0.22,
    scatterThreshold: 0.62,
    // World-space cursor force parameters applied in vertex shader.
    attractionRadius: 1.85,
    attractionStrength: 0.56,
    repulsionRadius: 0.42,
    repulsionStrength: 0.3,
  },
  physics: {
    turbulenceStrength: 0.34,
    turbulenceFrequency: 1.35,
    turbulenceSpeed: 0.65,
    swirlStrength: 0.58,
    staggerAmount: 0.25,
  },
};
