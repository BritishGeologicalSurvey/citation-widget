import { defineConfig } from 'vite';

export default defineConfig({
  base: '/citations-widget',
  build: {
    lib: {
      entry: 'src/doi-citations.ts', // Your component entry
      name: 'DoiCitations', // Global name for UMD build
      fileName: (format) => `doi-citations.${format}.js`,
      formats: ['es', 'umd'], // ES module and UMD for flexibility
    },
    rollupOptions: {
      // Externalize dependencies if any (e.g., lit, lodash)
      external: [],
      output: {
        globals: {
          // Example: 'lit': 'Lit'
        },
      },
    },
    target: 'esnext', // Keep modern syntax for web components
    outDir: 'dist',
    sourcemap: true,
    minify: true,
  },
});
