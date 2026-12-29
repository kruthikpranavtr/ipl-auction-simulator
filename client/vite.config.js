import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// Content Security Policy of the public site: scripts only from the site itself, connections only to the services that rooms use
const env = process.env;
const relays = (env.VITE_RELAYS || 'wss://broker.emqx.io:8084,wss://broker.hivemq.com:8884').split(',').map((u) => new URL(u).origin === 'null' ? u.replace(/^(wss?:\/\/[^/]+).*/, '$1') : new URL(u).origin);
const peer = env.VITE_PEER_HOST ? `${env.VITE_PEER_HOST}:${env.VITE_PEER_PORT || 443}` : '0.peerjs.com';
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
  "img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org", `connect-src 'self' ${env.VITE_PEER_HOST ? `ws://${peer} http://${peer}` : `wss://${peer} https://${peer}`} ${relays.join(' ')}`,
  "worker-src 'self' blob:", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
].join('; ');
const csp = {
  name: 'csp', apply: 'build',
  transformIndexHtml: () => (env.VITE_BROWSER_MODE === 'true' && env.VITE_EMBEDDED !== 'true' ? [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }] : []),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), csp],
  resolve: {
    alias: { '@ipl/shared': path.resolve(__dirname, '../shared/src/index.js') },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
});
