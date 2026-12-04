// The server as it is deployed: one process, started from its entry point and stopped by a signal.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const TSX = path.resolve(__dirname, '../../../node_modules/.bin/tsx');
const MAIN = path.resolve(__dirname, '../src/main.ts');

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

function run(env: Record<string, string>) {
  const child = spawn(TSX, [MAIN], { env: { PATH: process.env['PATH'] ?? '', LOG_LEVEL: 'error', ...env } });
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += String(d)));
  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
  return { child, exited, stderr: () => stderr };
}

async function ready(port: number, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) return;
    } catch {
      // Not listening yet.
    }
    if (Date.now() > end) throw new Error('the server never came up');
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe('the server process', () => {
  it.each(['SIGTERM', 'SIGINT'] as const)(
    'starts from the environment, and stops cleanly on %s',
    async (signal) => {
      const port = await freePort();
      const data = mkdtempSync(path.join(tmpdir(), 'ct-main-'));
      const p = run({
        PORT: String(port),
        DATA_DIR: data,
        DEFAULT_GAME_CODE: 'table',
        BUILD_ID: 'b1',
        // A proxy by name, as Docker gives it, and one that does not resolve: neither stops the start.
        TRUST_PROXY: 'localhost,no-such-host.invalid',
        SITE_PASSWORD: 'pw',
      });
      await ready(port);
      const config = await (await fetch(`http://127.0.0.1:${port}/api/config`)).json();
      expect(config).toMatchObject({ defaultGame: 'table', buildId: 'b1', passwordRequired: true });
      // The game is kept where DATA_DIR says.
      expect(readdirSync(data).length).toBeGreaterThan(0);
      // localhost was resolved, so the address it forwards is believed: one address's wrong password is not another's.
      const join = (password: string, from: string) =>
        fetch(`http://127.0.0.1:${port}/api/g/table/join`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': from },
          body: JSON.stringify({ name: 'Ann', password }),
        });
      expect((await join('wrong', '203.0.113.1')).status).toBe(401);
      expect((await join('pw', '203.0.113.1')).status).toBe(429);
      expect((await join('pw', '203.0.113.2')).status).toBe(200);
      p.child.kill(signal);
      expect(await p.exited).toBe(0);
    },
    30_000,
  );

  it('refuses to start when exposed without a password, saying why', async () => {
    const p = run({ PORT: String(await freePort()), PUBLIC_URL: 'https://x.example' });
    expect(await p.exited).toBe(1);
    expect(p.stderr()).toContain('SITE_PASSWORD is not set');
  }, 30_000);
});
