// Dev-server settings for running Vite inside Docker. Used only by the `dev`
// service in docker-compose.yml; the normal build still uses vite.config.ts.
import { defineConfig, mergeConfig } from 'vite';
import baseConfig from './vite.config';

export default mergeConfig(
  baseConfig,
  defineConfig({
    server: {
      host: '0.0.0.0', // reachable from the host, not just inside the container
      port: 5173,
      strictPort: true,
      // Bind mounts from Windows (/mnt/c, Docker Desktop) don't deliver file
      // change events into the container, so poll instead.
      watch: { usePolling: true, interval: 300 },
    },
  }),
);
