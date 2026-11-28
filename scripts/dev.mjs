import { spawn } from 'node:child_process';
import path from 'node:path';

const viteBin = path.resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');

const serverProc = spawn(process.execPath, ['server/index.ts'], {
  stdio: 'inherit',
});

const viteProc = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '5173'], {
  stdio: 'inherit',
});

function shutdown() {
  serverProc.kill();
  viteProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

serverProc.on('exit', code => {
  if (code && code !== 0) {
    console.error(`[dev] API server exited with code ${code}`);
    viteProc.kill();
    process.exit(code);
  }
});

viteProc.on('exit', code => {
  serverProc.kill();
  process.exit(code ?? 0);
});
