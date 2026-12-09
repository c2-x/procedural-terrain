import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs work both at a repository subpath and in local preview.
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
