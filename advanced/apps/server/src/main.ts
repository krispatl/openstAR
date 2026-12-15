import './quiet';
import { serve } from '@hono/node-server';
import { createServer as createHttpsServer } from 'node:https';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');

const env = process.env;
const PORT = Number(env.PORT ?? 8787);
const HOST = env.HOST ?? '127.0.0.1';
const DATA_DIR = resolve(env.DATA_DIR ?? join(root, 'data'));
mkdirSync(DATA_DIR, { recursive: true });

function adminToken() {
  if (env.ADMIN_TOKEN) return env.ADMIN_TOKEN;
  const f = join(DATA_DIR, 'admin-token');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  const t = randomBytes(18).toString('base64url');
  writeFileSync(f, t + '\n', { mode: 0o600 });
  return t;
}
const ADMIN_TOKEN = adminToken();

// loaded after ./quiet so the node:sqlite warning filter is in place
const { createApp } = await import('./app');
const { app } = createApp({
  dataDir: DATA_DIR,
  adminToken: ADMIN_TOKEN,
  publicUrl: env.PUBLIC_URL,
  studioDist: resolve(env.STUDIO_DIST ?? join(root, 'apps/studio/dist')),
  viewerDist: resolve(env.VIEWER_DIST ?? join(root, 'apps/viewer/dist')),
  maxUploadMB: env.MAX_UPLOAD_MB ? Number(env.MAX_UPLOAD_MB) : undefined,
});

/** self-signed TLS so phones on the LAN get camera access (HTTPS=1) */
async function tls() {
  if (env.TLS_CERT && env.TLS_KEY) return { cert: readFileSync(env.TLS_CERT), key: readFileSync(env.TLS_KEY) };
  if (env.HTTPS !== '1') return null;
  const certFile = join(DATA_DIR, 'tls-cert.pem');
  const keyFile = join(DATA_DIR, 'tls-key.pem');
  if (!existsSync(certFile)) {
    const selfsigned = (await import('selfsigned')).default;
    const ips = lanIps();
    const pems = await selfsigned.generate([{ name: 'commonName', value: 'tether.local' }], {
      keySize: 2048,
      algorithm: 'sha256',
      notAfterDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 825),
      extensions: [
        {
          name: 'subjectAltName',
          altNames: [
            { type: 2 as const, value: "localhost" },
            { type: 7 as const, ip: "127.0.0.1" },
            ...ips.map((ip) => ({ type: 7 as const, ip })),
          ],
        },
      ],
    });
    writeFileSync(certFile, pems.cert);
    writeFileSync(keyFile, pems.private, { mode: 0o600 });
  }
  return { cert: readFileSync(certFile), key: readFileSync(keyFile) };
}

function lanIps() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
}

const tlsOpts = await tls();
const proto = tlsOpts ? 'https' : 'http';
serve(
  {
    fetch: app.fetch,
    port: PORT,
    hostname: HOST,
    ...(tlsOpts ? { createServer: createHttpsServer, serverOptions: tlsOpts } : {}),
  },
  () => {
    const urls = [`${proto}://localhost:${PORT}`, ...lanIps().map((ip) => `${proto}://${ip}:${PORT}`)];
    console.log(`\n  openstAR // server ${proto.toUpperCase()}`);
    console.log(`  studio   ${urls[0]}/studio/`);
    for (const u of urls.slice(1)) console.log(`  lan      ${u}/studio/`);
    console.log('  Key stored in data/admin-token unless ADMIN_TOKEN is set');
    console.log(`  data     ${DATA_DIR}`);
    if (!tlsOpts) console.log(`  phones need HTTPS for the camera: run with HTTPS=1 (self-signed) or behind a tunnel`);
    console.log('');
  },
);


