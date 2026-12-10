import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Lightweight Vite plugin to import .glsl, .vert, and .frag files as strings.
 */
function glslLoader() {
  const shaderRegex = /\.(glsl|vert|frag)$/;

  return {
    name: 'glsl-loader',
    transform(code, id) {
      if (!shaderRegex.test(id)) {
        return null;
      }

      return {
        code: `export default ${JSON.stringify(code)};`,
        map: null,
      };
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), glslLoader()],
});
