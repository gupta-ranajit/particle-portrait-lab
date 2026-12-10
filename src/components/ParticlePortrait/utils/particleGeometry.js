import * as THREE from 'three';

/**
 * Generates a Three.js BufferGeometry of 3D particles from extracted RGBA portrait pixel data.
 * Uses alpha-weighted sampling to skip fully transparent background pixels while preserving
 * soft hair and edge details.
 *
 * @param {{ width: number, height: number, aspectRatio: number, data: Uint8ClampedArray }} pixelData
 * @param {object} [options]
 * @param {number} [options.sampleStep=5] - Pixel grid stride (lower = higher particle density).
 * @param {number} [options.minAlpha=4] - Minimum 0-255 alpha value required to consider a pixel.
 * @param {number} [options.alphaWeightPower=0.85] - Exponent for alpha-weighted sampling probability.
 * @param {number} [options.portraitHeight=3.4] - World-space height of the centered portrait.
 * @param {number} [options.positionJitter=0.35] - Sub-pixel XY jitter ratio relative to sampleStep.
 * @param {number} [options.depthJitter=0.03] - Subtle Z-axis depth variation for 3D volume.
 * @param {number} [options.scatterRadius=3.5] - Maximum radius for random 3D scatter destinations.
 * @returns {{ geometry: THREE.BufferGeometry, count: number }}
 */
export function createPortraitParticleGeometry(pixelData, options = {}) {
  const { width, height, aspectRatio, data } = pixelData;
  const {
    sampleStep = 5,
    minAlpha = 4,
    alphaWeightPower = 0.85,
    portraitHeight = 3.4,
    positionJitter = 0.35,
    depthJitter = 0.03,
    scatterRadius = 3.5,
  } = options;

  const step = Math.max(1, Math.floor(sampleStep));
  const portraitWidth = portraitHeight * aspectRatio;
  const maxSamples = Math.ceil(width / step) * Math.ceil(height / step);

  const positions = new Float32Array(maxSamples * 3);
  const colors = new Float32Array(maxSamples * 3);
  const alphas = new Float32Array(maxSamples);
  const seeds = new Float32Array(maxSamples);
  const scatters = new Float32Array(maxSamples * 3);

  const tempColor = new THREE.Color();
  const jitterXScale = (step / width) * portraitWidth * positionJitter;
  const jitterYScale = (step / height) * portraitHeight * positionJitter;

  let count = 0;

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const pixelIndex = (y * width + x) * 4;
      const alphaByte = data[pixelIndex + 3];

      if (alphaByte <= minAlpha) {
        continue;
      }

      const normalizedAlpha = alphaByte / 255;
      if (normalizedAlpha < 1 && Math.random() > Math.pow(normalizedAlpha, alphaWeightPower)) {
        continue;
      }

      const i3 = count * 3;

      // Centered world coordinates preserving original aspect ratio (+Y up).
      const px = (x / width - 0.5) * portraitWidth + (Math.random() - 0.5) * jitterXScale;
      const py = (0.5 - y / height) * portraitHeight + (Math.random() - 0.5) * jitterYScale;
      const pz = (Math.random() - 0.5) * depthJitter;

      positions[i3] = px;
      positions[i3 + 1] = py;
      positions[i3 + 2] = pz;

      // Sampled RGB converted from sRGB byte values for accurate Three.js rendering.
      tempColor.setRGB(
        data[pixelIndex] / 255,
        data[pixelIndex + 1] / 255,
        data[pixelIndex + 2] / 255,
        THREE.SRGBColorSpace
      );
      colors[i3] = tempColor.r;
      colors[i3 + 1] = tempColor.g;
      colors[i3 + 2] = tempColor.b;

      alphas[count] = normalizedAlpha;
      seeds[count] = Math.random();

      // Uniformly distributed random 3D scatter destination within a sphere.
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = scatterRadius * Math.cbrt(Math.random());
      const sinPhi = Math.sin(phi);

      scatters[i3] = radius * sinPhi * Math.cos(theta);
      scatters[i3 + 1] = radius * sinPhi * Math.sin(theta);
      scatters[i3 + 2] = radius * Math.cos(phi);

      count += 1;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(0, count * 3), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors.slice(0, count * 3), 3));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas.slice(0, count), 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds.slice(0, count), 1));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatters.slice(0, count * 3), 3));
  geometry.computeBoundingSphere();

  return { geometry, count };
}
