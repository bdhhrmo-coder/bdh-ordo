import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// One version number: client/package.json. The login page and sidebar show it.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Dev: API calls go to the Node server on :8090. Production: the Node server serves this build.
export default defineConfig({
  plugins: [react()],
  base: '/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: { proxy: { '/api': 'http://localhost:8090' } }
});
