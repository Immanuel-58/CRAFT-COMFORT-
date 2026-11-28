import { parentPort, workerData } from 'node:worker_threads';
import pg from 'pg';

pg.types.setTypeParser(1700, (val: string | null) => (val === null ? null : parseFloat(val)));

const ctrl = new Int32Array(workerData.sab, 0, 4);
const dataBuf = new Uint8Array(workerData.sab, 16);
const decoder = new TextDecoder();
const encoder = new TextEncoder();

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

let cleanUrl = workerData.databaseUrl;
try {
  const parsed = new URL(workerData.databaseUrl);
  parsed.searchParams.delete('sslmode');
  cleanUrl = parsed.toString();
} catch {}

const pool = new pg.Pool({
  connectionString: cleanUrl,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
});

parentPort?.on('message', async (cmd: string) => {
  if (cmd === 'query') {
    try {
      const len = ctrl[1];
      const text = decoder.decode(dataBuf.subarray(0, len));
      const req = JSON.parse(text);
      
      const result = await pool.query(req.sql, req.params);
      const resPayload = JSON.stringify({
        rows: result.rows || [],
        rowCount: result.rowCount || 0,
      });
      const resBytes = encoder.encode(resPayload);
      dataBuf.set(resBytes);
      ctrl[1] = resBytes.length;
      Atomics.store(ctrl, 0, 2); // 2 = success
    } catch (err: any) {
      const errBytes = encoder.encode(err?.message || String(err));
      dataBuf.set(errBytes);
      ctrl[1] = errBytes.length;
      Atomics.store(ctrl, 0, 3); // 3 = error
    } finally {
      Atomics.notify(ctrl, 0, 1);
    }
  } else if (cmd === 'ping') {
    try {
      await pool.query('SELECT 1');
      Atomics.store(ctrl, 0, 2);
    } catch (err: any) {
      const errBytes = encoder.encode(err?.message || String(err));
      dataBuf.set(errBytes);
      ctrl[1] = errBytes.length;
      Atomics.store(ctrl, 0, 3);
    } finally {
      Atomics.notify(ctrl, 0, 1);
    }
  }
});
