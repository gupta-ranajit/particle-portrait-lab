// GPU-driven 3D particle physics vertex shader.
// Note: `position` and `color` (via vertexColors: true) are injected by Three.js.

attribute float aAlpha;
attribute float aSeed;
attribute vec3 aScatter;

uniform float uTime;
uniform float uProgress;
uniform float uProgressLag;
uniform vec2 uMouse;
uniform vec2 uMouseVelocity;
uniform float uHover;
uniform float uPixelRatio;
uniform float uPointSize;
uniform float uSizeVariation;
uniform float uFloatAmplitude;
uniform float uFloatSpeed;
uniform float uAttractionRadius;
uniform float uAttractionStrength;
uniform float uRepulsionRadius;
uniform float uRepulsionStrength;
uniform float uTurbulenceStrength;
uniform float uTurbulenceFrequency;
uniform float uTurbulenceSpeed;
uniform float uSwirlStrength;
uniform float uStaggerAmount;

varying vec3 vColor;
varying float vAlpha;
varying float vSeed;
varying float vSpeed;
varying float vProgress;

// Smooth 3D trig-based turbulence field (curl-like organic flow on GPU).
vec3 computeTurbulence(vec3 p, float t, float seed) {
  float freq = uTurbulenceFrequency;
  float phase = seed * 6.2831853;
  vec3 q = p * freq + vec3(t, t * 0.83, t * 0.67) + phase * 0.25;

  float nx = sin(q.y * 1.7 + cos(q.z * 1.3 + t)) + 0.5 * cos(q.z * 2.3 - q.x * 1.1);
  float ny = sin(q.z * 1.6 + cos(q.x * 1.4 - t * 0.9)) + 0.5 * cos(q.x * 2.1 - q.y * 1.2);
  float nz = sin(q.x * 1.5 + cos(q.y * 1.2 + t * 1.1)) + 0.5 * cos(q.y * 2.0 - q.z * 1.3);

  return vec3(nx, ny, nz) * 0.6667;
}

void main() {
  vColor = color;
  vAlpha = aAlpha;
  vSeed = aSeed;

  // Staggered per-particle progress with smoothstep for natural inertia.
  float rawProgress = clamp(uProgress, 0.0, 1.0);
  float stagger = clamp(uStaggerAmount, 0.0, 0.6);
  float staggered = clamp((rawProgress * (1.0 + stagger) - aSeed * stagger), 0.0, 1.0);
  float easedProgress = staggered * staggered * (3.0 - 2.0 * staggered);
  vProgress = easedProgress;

  // Curved multi-directional arc during scatter/reconstruction transitions.
  vec3 scatterDir = normalize(aScatter + vec3(0.0001));
  vec3 refAxis = abs(scatterDir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 tangent = normalize(cross(scatterDir, refAxis));
  float arcFactor = sin(easedProgress * 3.14159265);
  vec3 curvedScatter = aScatter + tangent * (arcFactor * uSwirlStrength * (0.5 + aSeed));

  vec3 basePosition = mix(position, curvedScatter, easedProgress);

  // Subtle organic floating motion (gentle when assembled, richer when scattered).
  float phase = aSeed * 6.2831853;
  float floatTime = uTime * uFloatSpeed;
  float floatScale = uFloatAmplitude * (1.0 + easedProgress * 1.8);
  vec3 floatOffset = vec3(
    sin(floatTime + phase) * floatScale,
    cos(floatTime * 0.85 + phase * 1.3) * floatScale,
    sin(floatTime * 0.65 + phase * 0.7) * (floatScale * 0.7)
  );

  // GPU organic turbulence scaled by scatter progress so assembled face stays sharp.
  float turbTime = uTime * uTurbulenceSpeed;
  vec3 turb = computeTurbulence(basePosition, turbTime, aSeed);
  vec3 turbulenceOffset = turb * (uTurbulenceStrength * easedProgress);

  // Inertia wake from global progress lag + subtle 3D depth expansion.
  float inertiaDelta = rawProgress - clamp(uProgressLag, 0.0, 1.0);
  vec3 inertiaOffset = (aScatter - position) * (inertiaDelta * (0.18 + 0.22 * aSeed));
  float depthPulse = sin(easedProgress * 3.14159265) * (aSeed - 0.5) * 0.45;

  // Mouse attraction + close-range repulsion with smooth falloff.
  vec2 currentXY = basePosition.xy + turbulenceOffset.xy;
  vec2 toMouse = uMouse - currentXY;
  float distToMouse = length(toMouse);
  vec2 dirToMouse = distToMouse > 0.0001 ? toMouse / distToMouse : vec2(0.0);

  float attractFalloff = 1.0 - smoothstep(0.0, max(uAttractionRadius, 0.001), distToMouse);
  float repulseFalloff = 1.0 - smoothstep(0.0, max(uRepulsionRadius, 0.001), distToMouse);

  float seedScale = 0.75 + 0.5 * aSeed;
  float activeHover = uHover * mix(0.12, 1.0, easedProgress);

  vec2 attractForce = toMouse * (attractFalloff * attractFalloff * uAttractionStrength * activeHover * seedScale);
  vec2 repulseForce = -dirToMouse * (repulseFalloff * repulseFalloff * uRepulsionStrength * activeHover * (1.2 - 0.4 * aSeed));

  // Tangential velocity wake from pointer movement.
  vec2 velocityWake = uMouseVelocity * (attractFalloff * activeHover * 0.08 * seedScale);

  vec3 finalPosition = basePosition + floatOffset + turbulenceOffset + inertiaOffset;
  finalPosition.xy += attractForce + repulseForce + velocityWake;
  finalPosition.z += depthPulse + (attractFalloff * activeHover * 0.22 * (aSeed - 0.5));

  // Dynamic particle speed metric for trail/glow modulation in fragment shader.
  float motionSpeed = abs(inertiaDelta) * 2.5 + length(uMouseVelocity) * attractFalloff * 0.15 + length(turb) * easedProgress * 0.35;
  vSpeed = clamp(motionSpeed, 0.0, 1.0);

  vec4 mvPosition = modelViewMatrix * vec4(finalPosition, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Depth-attenuated particle sizing with subtle per-particle and motion variation.
  float depthScale = 1.0 / max(-mvPosition.z, 0.5);
  float randomSize = 1.0 + (aSeed - 0.5) * 2.0 * uSizeVariation;
  float motionSize = 1.0 + vSpeed * 0.22;
  float alphaSizeBoost = mix(0.75, 1.0, aAlpha);

  gl_PointSize = clamp(
    uPointSize * uPixelRatio * depthScale * randomSize * motionSize * alphaSizeBoost,
    1.0,
    64.0
  );
}
