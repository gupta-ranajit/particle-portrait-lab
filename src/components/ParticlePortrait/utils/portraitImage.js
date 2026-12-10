import * as THREE from 'three';

/**
 * Loads a portrait image asynchronously using Three.js TextureLoader.
 * @param {string} src - Public URL or path to the image asset.
 * @param {object} [options]
 * @param {string} [options.crossOrigin='anonymous'] - CORS mode for pixel extraction safety.
 * @returns {Promise<THREE.Texture>}
 */
export function loadPortraitTexture(src, { crossOrigin = 'anonymous' } = {}) {
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin(crossOrigin);

  return new Promise((resolve, reject) => {
    loader.load(
      src,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.premultiplyAlpha = false;
        texture.needsUpdate = true;
        resolve(texture);
      },
      undefined,
      (error) => {
        const message =
          error instanceof Error ? error.message : `Failed to load portrait image at "${src}"`;
        reject(new Error(message));
      }
    );
  });
}

/**
 * Extracts raw RGBA pixel color and alpha data from a loaded image element.
 * Releases the temporary offscreen canvas immediately after reading pixel data.
 * @param {HTMLImageElement | HTMLCanvasElement | ImageBitmap} image
 * @returns {{ width: number, height: number, aspectRatio: number, data: Uint8ClampedArray }}
 */
export function extractPortraitPixelData(image) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  if (!width || !height) {
    throw new Error('Portrait image has invalid dimensions.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    canvas.width = 0;
    canvas.height = 0;
    throw new Error('Unable to acquire 2D canvas context for portrait pixel extraction.');
  }

  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);

  // Release offscreen canvas backing store immediately.
  canvas.width = 0;
  canvas.height = 0;

  return {
    width,
    height,
    aspectRatio: width / height,
    data,
  };
}
