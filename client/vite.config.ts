import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: API calls go to the Node server on :8090. Production: the Node server serves this build.
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: { proxy: { '/api': 'http://localhost:8090' } }
});
