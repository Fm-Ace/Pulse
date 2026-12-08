import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

function localCollector(): Plugin {
  return {
    name: 'pulse-local-collector',
    apply: 'serve',
    configureServer(server) {
      const binary = process.env.PULSE_PREVIEW_BIN;
      if (!binary) return;
      const child = spawn(binary, { stdio: ['pipe', 'pipe', 'inherit'] });
      const lines = createInterface({ input: child.stdout });
      let pending: ((data: string | null) => void) | undefined;
      let last: Promise<string | null> | undefined;
      let requestTime = 0;
      lines.on('line', (line) => {
        pending?.(line);
        pending = undefined;
      });
      const unavailable = () => {
        pending?.(null);
        pending = undefined;
      };
      child.on('exit', unavailable);
      child.on('error', unavailable);
      child.stdin.on('error', unavailable);
      server.httpServer?.once('close', () => child.kill());
      server.middlewares.use('/__pulse/sample', async (req, res) => {
        const site = req.headers['sec-fetch-site'];
        if (site === 'cross-site' || site === 'same-site') {
          res.writeHead(403).end();
          return;
        }
        if (req.method !== 'GET') {
          res.writeHead(405).end();
          return;
        }
        if ((!last || Date.now() - requestTime >= 550) && !pending) {
          requestTime = Date.now();
          last = new Promise((resolve) => {
            if (!child.stdin.writable || child.exitCode !== null || child.signalCode !== null) {
              resolve(null);
              return;
            }
            const timeout = setTimeout(() => {
              child.kill();
              unavailable();
            }, 5000);
            pending = (data) => {
              clearTimeout(timeout);
              resolve(data);
            };
            child.stdin.write('\n');
          });
        }
        const data = await last;
        res.writeHead(data == null ? 503 : 200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        }).end(data ?? 'null');
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localCollector()],
  server: { port: 1420, strictPort: true, cors: false, watch: { ignored: ['**/target/**', '**/.xwin-cache/**', '**/src-tauri/gen/**'] } },
  clearScreen: false,
});
