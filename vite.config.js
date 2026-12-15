import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { handleApi } from './server/api.js';

// Serves /api/* (tweet lookup, media proxy, ffmpeg render) during `vite` dev/preview.
const tweetApi = {
  name: 'tweet-api',
  configureServer(s) { s.middlewares.use(handleApi); },
  configurePreviewServer(s) { s.middlewares.use(handleApi); },
};

export default defineConfig({
  plugins: [react(), tweetApi],
  build: { rollupOptions: { input: { main: 'index.html', tweet: 'tweet.html' } } },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.js'],
  },
});
