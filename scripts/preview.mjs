import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const localCargo = resolve(homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo');
const result = spawnSync(existsSync(localCargo) ? localCargo : 'cargo', [
  'build', '--release', '--locked', '-p', 'pulse-monitor', '--bin', 'pulse-preview',
], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

process.env.PULSE_PREVIEW_BIN = resolve(process.env.CARGO_TARGET_DIR ?? 'target', 'release',
  process.platform === 'win32' ? 'pulse-preview.exe' : 'pulse-preview');
const server = await createServer();
await server.listen();
server.printUrls();
