// Fragment shader for soft circular particles with vibrant RGB hue variation, halos, and trails.
precision highp float;

uniform float uTime;
uniform float uGlowIntensity;
uniform float uTrailIntensity;
uniform float uColorVibrance;
uniform float uHueVariation;

varying vec3 vColor;
varying float vAlpha;
varying float vSeed;
varying float vSpeed;
varying float vProgress;

// Rodrigues' rotation around the luminance axis (1, 1, 1) for fast hue shift.
vec3 shiftHue(vec3 color, float angle) {
  const vec3 k = vec3(0.577350269);
  float cosAngle = cos(angle);
  return color * cosAngle + cross(k, color) * sin(angle) + k * dot(k, color) * (1.0 - cosAngle);
}

vec3 boostVibrance(vec3 color, float vibrance) {
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(luma), color, vibrance), 0.0, 1.0);
}

void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist = length(centered);

  if (dist > 0.5) {
    discard;
  }

  // Smooth core and colorful outer halo with zero hard ring transition.
  float core = 1.0 - smoothstep(0.0, 0.27, dist);
  float halo = pow(1.0 - smoothstep(0.0, 0.5, dist), 2.1);

  // Subtle per-particle hue variation & vibrance boost while keeping facial tones recognizable.
  float hueAngle = (vSeed - 0.5) * 6.2831853 * uHueVariation * (0.45 + 0.55 * vProgress);
  vec3 vibrantBase = boostVibrance(vColor, uColorVibrance);
  vec3 variedColor = clamp(shiftHue(vibrantBase, hueAngle), 0.0, 1.0);

  // Multicolor RGB prism aura in the outer halo, amplified during scatter & motion.
  float prismAngle = atan(centered.y, centered.x) + vSeed * 6.2831853 + uTime * 1.5;
  vec3 prismTint = vec3(
    0.5 + 0.5 * sin(prismAngle),
    0.5 + 0.5 * sin(prismAngle + 2.0943951),
    0.5 + 0.5 * sin(prismAngle + 4.1887902)
  );

  float trailFactor = clamp(vSpeed * 0.75 + vProgress * 0.45, 0.0, 1.0) * uTrailIntensity;
  vec3 haloColor = mix(variedColor, mix(variedColor, prismTint, 0.55), 0.25 + trailFactor * 0.75);
  haloColor *= 1.0 + uGlowIntensity * (0.45 + 0.3 * vSpeed);

  // Anchor core close to original portrait color so facial details remain crisp.
  vec3 coreColor = mix(vColor, variedColor, 0.35 + 0.35 * vProgress);
  vec3 finalColor = clamp(mix(haloColor, coreColor, core), 0.0, 1.0);

  float alphaWeight = core * 0.9 + halo * (0.38 + uGlowIntensity * 0.38 + trailFactor * 0.2);
  float finalAlpha = clamp(alphaWeight * vAlpha, 0.0, 1.0);

  gl_FragColor = vec4(finalColor, finalAlpha);
}
