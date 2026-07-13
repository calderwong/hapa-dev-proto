import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as os from 'os';
import * as path from 'path';
import { TLSSocket } from 'tls';
import { randomBytes } from 'crypto';
import { spawnSync } from 'child_process';
import type { AddressInfo } from 'net';

export type PhoneBridgeTarget = 'desktop' | 'mobile';

export interface PhoneBridgeEvent {
  seq: number;
  id: string;
  session: string;
  target: PhoneBridgeTarget;
  from: PhoneBridgeTarget | 'unknown';
  type: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface PhoneBridgeInfo {
  ok: true;
  session: string;
  mobileUrl: string;
  origin: string;
  apiBase: string;
  desktopApiBase: string;
  certificateUrl: string | null;
  httpsEnabled: boolean;
  httpPort: number;
  httpsPort: number | null;
  secureContextLikely: boolean;
  expiresAt: string;
  notes: string[];
}

export interface HapaPhoneBridgeHandle {
  httpPort: number;
  httpsPort: number | null;
  baseUrl: string;
  publicHttpOrigin: string;
  publicHttpsOrigin: string | null;
  certificateUrl: string | null;
  httpsEnabled: boolean;
  getInfo: (session?: string) => PhoneBridgeInfo;
  close: () => Promise<void>;
}

export interface StartHapaPhoneBridgeOptions {
  host?: string;
  port?: number;
  httpsPort?: number;
  publicHost?: string;
  certDir?: string;
  enableHttps?: boolean;
}

export interface PhoneBridgeStore {
  ensureSession: (id?: string) => PhoneBridgeSession;
  readEvents: (session: string, target: string, since?: number) => {
    ok: boolean;
    session: string;
    target: string;
    events: PhoneBridgeEvent[];
    nextSeq: number;
    error?: string;
  };
  postEvent: (body?: Record<string, unknown>) => {
    ok: boolean;
    session?: string;
    seq?: number;
    error?: string;
  };
  cleanup: () => void;
}

interface PhoneBridgeSession {
  id: string;
  seq: number;
  events: PhoneBridgeEvent[];
  createdAt: number;
  lastSeenAt: number;
}

interface PhoneBridgeRuntime {
  store: PhoneBridgeStore;
  cert: PhoneBridgeCertificate | null;
  getInfo: (session?: string) => PhoneBridgeInfo;
}

interface PhoneBridgeCertificate {
  key: Buffer;
  cert: Buffer;
  ca: Buffer;
}

const PHONE_BRIDGE_SESSION_TTL_MS = 1000 * 60 * 45;
const PHONE_BRIDGE_MESSAGE_TTL_MS = 1000 * 60 * 8;
const PHONE_BRIDGE_MAX_EVENTS = 240;
const PHONE_BRIDGE_BODY_LIMIT = 512 * 1024;

export function safePhoneBridgeSessionId(value = '') {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
}

export function safePhoneBridgeTarget(value = ''): PhoneBridgeTarget | '' {
  const target = String(value || '').trim().toLowerCase();
  return target === 'desktop' || target === 'mobile' ? target : '';
}

export function safePhoneBridgeEventType(value = '') {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.:-]/g, '')
    .slice(0, 80);
}

export function createPhoneBridgeEventStore(): PhoneBridgeStore {
  const sessions = new Map<string, PhoneBridgeSession>();

  const ensureSession = (id = '') => {
    const sessionId = safePhoneBridgeSessionId(id) || randomPhoneBridgeSessionId();
    let record = sessions.get(sessionId);
    if (!record) {
      record = {
        id: sessionId,
        seq: 0,
        events: [],
        createdAt: Date.now(),
        lastSeenAt: Date.now(),
      };
      sessions.set(sessionId, record);
    }
    record.lastSeenAt = Date.now();
    return record;
  };

  const cleanup = () => {
    const now = Date.now();
    for (const [id, record] of sessions.entries()) {
      pruneEvents(record, now);
      if (
        now - record.lastSeenAt > PHONE_BRIDGE_SESSION_TTL_MS ||
        now - record.createdAt > PHONE_BRIDGE_SESSION_TTL_MS * 2
      ) {
        sessions.delete(id);
      }
    }
  };

  return {
    ensureSession,
    cleanup,
    readEvents(session, target, since = 0) {
      cleanup();
      const sessionId = safePhoneBridgeSessionId(session);
      const safeTarget = safePhoneBridgeTarget(target);
      const safeSince = Math.max(0, Number(since) || 0);
      if (!sessionId || !safeTarget) {
        return { ok: false, error: 'missing_session_or_target', session: sessionId, target: safeTarget, events: [], nextSeq: safeSince };
      }
      const record = ensureSession(sessionId);
      const events = record.events
        .filter((event) => event.target === safeTarget && event.seq > safeSince)
        .slice(0, 80);
      const nextSeq = events.reduce((max, event) => Math.max(max, event.seq), safeSince);
      return { ok: true, session: record.id, target: safeTarget, events, nextSeq };
    },
    postEvent(body = {}) {
      cleanup();
      const session = safePhoneBridgeSessionId(String(body.session || ''));
      const target = safePhoneBridgeTarget(String(body.target || ''));
      const from = safePhoneBridgeTarget(String(body.from || '')) || 'unknown';
      const type = safePhoneBridgeEventType(String(body.type || ''));
      if (!session || !target || !type) return { ok: false, error: 'missing_session_target_or_type' };
      const record = ensureSession(session);
      const payload = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? body.payload as Record<string, unknown>
        : {};
      const event: PhoneBridgeEvent = {
        seq: ++record.seq,
        id: `phone-bridge-${record.seq}`,
        session: record.id,
        target,
        from,
        type,
        payload,
        createdAt: Date.now(),
      };
      record.events.push(event);
      record.lastSeenAt = event.createdAt;
      pruneEvents(record);
      return { ok: true, session: record.id, seq: event.seq };
    },
  };
}

export async function startHapaPhoneBridge(options: StartHapaPhoneBridgeOptions = {}): Promise<HapaPhoneBridgeHandle> {
  const host = options.host || process.env.HAPA_PHONE_BRIDGE_HOST || '0.0.0.0';
  const publicHost = options.publicHost || process.env.HAPA_PHONE_BRIDGE_PUBLIC_HOST || firstLanIPv4Address() || '127.0.0.1';
  const store = createPhoneBridgeEventStore();
  let httpPort = 0;
  let httpsPort: number | null = null;
  let publicHttpOrigin = '';
  let publicHttpsOrigin: string | null = null;
  let cert: PhoneBridgeCertificate | null = null;

  const runtime: PhoneBridgeRuntime = {
    store,
    cert: null,
    getInfo(session = '') {
      const record = store.ensureSession(session);
      const desktopApiBase = `http://127.0.0.1:${httpPort}`;
      const mobileOrigin = publicHttpsOrigin || publicHttpOrigin;
      const certificateUrl = cert ? `${publicHttpOrigin}/api/phone-bridge/ca.crt` : null;
      const mobileUrl = `${mobileOrigin}/phone-card?session=${encodeURIComponent(record.id)}`;
      return {
        ok: true,
        session: record.id,
        mobileUrl,
        origin: mobileOrigin,
        apiBase: desktopApiBase,
        desktopApiBase,
        certificateUrl,
        httpsEnabled: Boolean(publicHttpsOrigin),
        httpPort,
        httpsPort,
        secureContextLikely: Boolean(publicHttpsOrigin) || /^(http:\/\/(localhost|127\.0\.0\.1|\[::1\]))/.test(mobileUrl),
        expiresAt: new Date(record.createdAt + PHONE_BRIDGE_SESSION_TTL_MS).toISOString(),
        notes: [
          publicHttpsOrigin
            ? 'Phone camera and mic use the HTTPS phone bridge. Install and trust the Hapa local CA if the phone warns about the certificate.'
            : 'Phone camera and mic usually require HTTPS on mobile browsers. The bridge is running in HTTP fallback mode.',
          'The bridge keeps WebRTC signaling messages in memory only and prunes them automatically.',
        ],
      };
    },
  };

  const httpServer = http.createServer((req, res) => {
    void routePhoneBridgeRequest(req, res, runtime);
  });
  await listen(httpServer, host, Number(options.port || process.env.HAPA_PHONE_BRIDGE_PORT || 0) || 0);
  httpPort = getServerPort(httpServer);
  publicHttpOrigin = `http://${publicHost}:${httpPort}`;

  let httpsServer: https.Server | null = null;
  if (options.enableHttps !== false) {
    try {
      const certDir = options.certDir || path.join(os.homedir(), '.hapa-dev-proto', 'phone-bridge-certs');
      cert = ensurePhoneBridgeCertificate(certDir, [publicHost, '127.0.0.1', 'localhost', ...localLanIPv4Addresses()]);
      runtime.cert = cert;
      httpsServer = https.createServer({ key: cert.key, cert: cert.cert }, (req, res) => {
        void routePhoneBridgeRequest(req, res, runtime);
      });
      await listen(httpsServer, host, Number(options.httpsPort || process.env.HAPA_PHONE_BRIDGE_HTTPS_PORT || 0) || 0);
      httpsPort = getServerPort(httpsServer);
      publicHttpsOrigin = `https://${publicHost}:${httpsPort}`;
    } catch (error) {
      cert = null;
      runtime.cert = null;
      console.warn('[PhoneBridge] HTTPS bridge unavailable; falling back to HTTP:', error);
    }
  }

  return {
    httpPort,
    httpsPort,
    baseUrl: `http://127.0.0.1:${httpPort}`,
    publicHttpOrigin,
    publicHttpsOrigin,
    certificateUrl: cert ? `${publicHttpOrigin}/api/phone-bridge/ca.crt` : null,
    httpsEnabled: Boolean(publicHttpsOrigin),
    getInfo: (session?: string) => runtime.getInfo(session),
    close: async () => {
      await Promise.all([
        closeServer(httpServer),
        httpsServer ? closeServer(httpsServer) : Promise.resolve(),
      ]);
    },
  };
}

function pruneEvents(record: PhoneBridgeSession, now = Date.now()) {
  record.events = record.events
    .filter((event) => now - Number(event.createdAt || 0) < PHONE_BRIDGE_MESSAGE_TTL_MS)
    .slice(-PHONE_BRIDGE_MAX_EVENTS);
}

function randomPhoneBridgeSessionId() {
  return `phone-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
}

async function routePhoneBridgeRequest(req: http.IncomingMessage, res: http.ServerResponse, runtime: PhoneBridgeRuntime) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const requestProtocol = req.socket instanceof TLSSocket ? 'https' : 'http';
  const url = new URL(req.url || '/', `${requestProtocol}://${req.headers.host || '127.0.0.1'}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/health' || pathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'hapa-dev-proto-phone-bridge', time: new Date().toISOString() });
    return;
  }

  if (pathname === '/api/phone-bridge/info' && req.method === 'GET') {
    sendJson(res, 200, runtime.getInfo(url.searchParams.get('session') || ''));
    return;
  }

  if (pathname === '/api/phone-bridge/events' && req.method === 'GET') {
    sendJson(
      res,
      200,
      runtime.store.readEvents(
        url.searchParams.get('session') || '',
        url.searchParams.get('target') || '',
        Number(url.searchParams.get('since') || 0) || 0,
      ),
    );
    return;
  }

  if (pathname === '/api/phone-bridge/events' && req.method === 'POST') {
    const body = await readJsonBody(req);
    sendJson(res, 200, runtime.store.postEvent(body));
    return;
  }

  if (pathname === '/api/phone-bridge/ca.crt' && req.method === 'GET') {
    if (!runtime.cert) {
      sendJson(res, 404, { ok: false, error: 'phone_bridge_ca_not_ready' });
      return;
    }
    res.writeHead(200, {
      'content-type': 'application/x-x509-ca-cert',
      'content-disposition': 'attachment; filename="hapa-dev-proto-phone-bridge-ca.crt"',
      'cache-control': 'no-store',
    });
    res.end(runtime.cert.ca);
    return;
  }

  if ((pathname === '/phone-card' || pathname === '/') && req.method === 'GET') {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(buildPhoneCardMobileHtml());
    return;
  }

  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  sendJson(res, 404, { ok: false, error: 'not_found' });
}

function setCors(res: http.ServerResponse) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > PHONE_BRIDGE_BODY_LIMIT) {
        req.destroy();
        resolve({});
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(text || '{}');
        resolve(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function listen(server: http.Server | https.Server, host: string, port: number) {
  return new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function closeServer(server: http.Server | https.Server) {
  return new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

function getServerPort(server: http.Server | https.Server) {
  const address = server.address() as AddressInfo | null;
  return address && typeof address === 'object' ? Number(address.port || 0) : 0;
}

function ensurePhoneBridgeCertificate(certDir: string, hostCandidates: string[]): PhoneBridgeCertificate {
  fs.mkdirSync(certDir, { recursive: true });
  const caKeyPath = path.join(certDir, 'hapa-dev-proto-phone-bridge-ca.key');
  const caCertPath = path.join(certDir, 'hapa-dev-proto-phone-bridge-ca.crt');
  const serverKeyPath = path.join(certDir, 'hapa-dev-proto-phone-bridge.key');
  const serverCsrPath = path.join(certDir, 'hapa-dev-proto-phone-bridge.csr');
  const serverCertPath = path.join(certDir, 'hapa-dev-proto-phone-bridge.crt');
  const configPath = path.join(certDir, 'hapa-dev-proto-phone-bridge-openssl.cnf');
  const metaPath = path.join(certDir, 'hapa-dev-proto-phone-bridge.json');
  const hosts = Array.from(new Set(hostCandidates.map((host) => String(host || '').trim()).filter(Boolean)));

  const meta = readJsonFile(metaPath);
  const haveFiles = [caKeyPath, caCertPath, serverKeyPath, serverCertPath].every((item) => fs.existsSync(item));
  const haveHosts = hosts.every((host) => Array.isArray(meta?.hosts) && meta.hosts.includes(host));
  if (!haveFiles || !haveHosts) {
    const config = buildOpenSslConfig(hosts);
    fs.writeFileSync(configPath, config);
    runOpenSsl(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '825', '-keyout', caKeyPath, '-out', caCertPath, '-subj', '/CN=Hapa Dev Proto Phone Bridge Local CA']);
    runOpenSsl(['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', serverKeyPath, '-out', serverCsrPath, '-config', configPath]);
    runOpenSsl(['x509', '-req', '-in', serverCsrPath, '-CA', caCertPath, '-CAkey', caKeyPath, '-CAcreateserial', '-out', serverCertPath, '-days', '825', '-sha256', '-extfile', configPath, '-extensions', 'v3_req']);
    fs.writeFileSync(metaPath, JSON.stringify({ kind: 'hapa-dev-proto-phone-bridge-local-ca', hosts, generatedAt: new Date().toISOString() }, null, 2));
  }

  return {
    key: fs.readFileSync(serverKeyPath),
    cert: fs.readFileSync(serverCertPath),
    ca: fs.readFileSync(caCertPath),
  };
}

function buildOpenSslConfig(hosts: string[]) {
  const dns = hosts.filter((host) => !/^\d+\.\d+\.\d+\.\d+$/.test(host));
  const ips = hosts.filter((host) => /^\d+\.\d+\.\d+\.\d+$/.test(host));
  const altNames = [
    ...dns.map((host, index) => `DNS.${index + 1} = ${host}`),
    ...ips.map((host, index) => `IP.${index + 1} = ${host}`),
  ].join('\n');
  return `[req]
prompt = no
distinguished_name = req_distinguished_name
req_extensions = v3_req

[req_distinguished_name]
CN = Hapa Dev Proto Phone Bridge

[v3_req]
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
${altNames}
`;
}

function runOpenSsl(args: string[]) {
  const result = spawnSync('openssl', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `openssl failed: ${args.join(' ')}`);
  }
}

function readJsonFile(filePath: string): any {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function firstLanIPv4Address() {
  return localLanIPv4Addresses()[0] || '';
}

function localLanIPv4Addresses() {
  const nets = os.networkInterfaces();
  const addresses: string[] = [];
  for (const items of Object.values(nets)) {
    for (const item of items || []) {
      if (item && item.family === 'IPv4' && !item.internal) addresses.push(item.address);
    }
  }
  return addresses;
}

function buildPhoneCardMobileHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Hapa Phone Card</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #02040a; color: #eef8ff; }
    * { box-sizing: border-box; letter-spacing: 0; }
    body { margin: 0; min-height: 100vh; background: #02040a; overflow: hidden; }
    main { min-height: 100vh; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 10px; padding: max(14px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom)); }
    header, footer, .controls { border: 1px solid rgba(69,242,200,.28); border-radius: 8px; background: rgba(5, 11, 22, .9); padding: 12px; }
    header { display: flex; justify-content: space-between; gap: 10px; align-items: flex-start; }
    h1 { margin: 0; font-size: 20px; line-height: 1; }
    .kicker, .status, .session, label, button, footer { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .kicker { color: #45f2c8; font-size: 12px; text-transform: uppercase; }
    .session { color: #a9d9ff; font-size: 11px; overflow-wrap: anywhere; text-align: right; }
    .stage { position: relative; min-height: 0; overflow: hidden; border: 1px solid rgba(96,123,155,.38); border-radius: 8px; background: #06111f; }
    video { width: 100%; height: 100%; object-fit: cover; display: block; background: #07111f; }
    .reticle { position: absolute; left: 50%; top: 50%; width: 54px; height: 54px; transform: translate(-50%, -50%); border: 1px solid rgba(246,201,109,.9); border-radius: 50%; pointer-events: none; }
    .reticle::before, .reticle::after { content: ""; position: absolute; background: rgba(246,201,109,.9); }
    .reticle::before { left: 50%; top: -10px; bottom: -10px; width: 1px; }
    .reticle::after { top: 50%; left: -10px; right: -10px; height: 1px; }
    .stage-status { position: absolute; left: 10px; right: 10px; bottom: 10px; display: flex; gap: 8px; flex-wrap: wrap; }
    .pill { border: 1px solid rgba(169,217,255,.28); border-radius: 6px; background: rgba(2,4,10,.72); color: #d8edff; padding: 5px 7px; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .controls { display: grid; gap: 10px; }
    .buttons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    button { min-height: 44px; border: 1px solid rgba(125,189,255,.32); border-radius: 8px; background: #081322; color: #eaf8ff; font-size: 12px; font-weight: 800; }
    button.primary { border-color: rgba(69,242,200,.7); color: #dfffee; }
    button.hot { border-color: rgba(246,201,109,.7); color: #fff4cc; }
    button:disabled { opacity: .45; }
    .sliders { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 10px; }
    label { display: grid; gap: 3px; color: #cfe7ff; font-size: 11px; }
    label span { display: flex; justify-content: space-between; gap: 8px; }
    input[type="range"] { width: 100%; accent-color: #45f2c8; }
    .status { color: #dfffee; font-size: 12px; overflow-wrap: anywhere; }
    .error { color: #ff746d; font-weight: 800; }
    @media (orientation: landscape) {
      main { grid-template-columns: minmax(0, 1fr) 360px; grid-template-rows: auto minmax(0, 1fr); }
      header { grid-column: 1 / 3; }
      .controls { align-self: stretch; overflow-y: auto; }
      footer { grid-column: 1 / 3; }
    }
  </style>
</head>
<body>
  <main data-phone-card-mobile="true">
    <header>
      <div>
        <div class="kicker">Hapa Phone Card</div>
        <h1>Mobile Bridge</h1>
      </div>
      <div class="session" id="sessionLabel"></div>
    </header>
    <section class="stage">
      <video id="preview" muted playsinline autoplay></video>
      <div class="reticle" aria-hidden="true"></div>
      <div class="stage-status">
        <span class="pill" id="securePill">secure?</span>
        <span class="pill" id="peerPill">peer idle</span>
        <span class="pill" id="posePill">pose idle</span>
      </div>
    </section>
    <section class="controls">
      <div class="buttons">
        <button class="primary" id="startButton" type="button">Start Camera</button>
        <button id="switchButton" type="button">Switch Camera</button>
        <button class="hot" id="laserButton" type="button">Laser Tag</button>
        <button class="hot" id="tractorButton" type="button">Tractor</button>
        <button id="motionButton" type="button">Phone Aim</button>
        <button id="resetButton" type="button">Reset Pose</button>
      </div>
      <div class="sliders" id="sliders"></div>
    </section>
    <footer>
      <div class="status" id="status">Loading session</div>
      <div class="status error" id="error"></div>
    </footer>
  </main>
  <script>
    (function () {
      var params = new URLSearchParams(location.search);
      var session = (params.get("session") || "").replace(/[^a-zA-Z0-9_-]/g, "");
      var statusEl = document.getElementById("status");
      var errorEl = document.getElementById("error");
      var preview = document.getElementById("preview");
      var sessionLabel = document.getElementById("sessionLabel");
      var securePill = document.getElementById("securePill");
      var peerPill = document.getElementById("peerPill");
      var posePill = document.getElementById("posePill");
      var sliders = document.getElementById("sliders");
      var stream = null;
      var pc = null;
      var channel = null;
      var videoSender = null;
      var audioSender = null;
      var since = 0;
      var pollTimer = 0;
      var poseTimer = 0;
      var facing = "environment";
      var pose = { x: 0.32, y: 1.28, z: 1.14, yaw: 0, pitch: -0.08, roll: 0, cameraFacing: facing, laserTagged: false, tractorActive: false };
      var sliderDefs = [
        ["x", -3.2, 3.2, 0.01], ["y", 0.55, 3.2, 0.01], ["z", -2.3, 2.7, 0.01],
        ["yaw", -3.14, 3.14, 0.01], ["pitch", -1.55, 1.55, 0.01], ["roll", -3.14, 3.14, 0.01]
      ];

      function setStatus(text) { statusEl.textContent = text; }
      function setError(text) { errorEl.textContent = text || ""; }
      function api(path) { return path; }
      function mediaConstraints() {
        return {
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        };
      }
      function postEvent(target, type, payload) {
        if (!session) return Promise.resolve(null);
        return fetch(api("/api/phone-bridge/events"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session: session, from: "mobile", target: target, type: type, payload: payload || {} })
        }).then(function (response) { return response.json().catch(function () { return null; }); });
      }
      function poll() {
        if (!session) return;
        fetch(api("/api/phone-bridge/events?session=" + encodeURIComponent(session) + "&target=mobile&since=" + since))
          .then(function (response) { return response.json(); })
          .then(function (payload) {
            since = Math.max(since, Number(payload.nextSeq || since) || since);
            (payload.events || []).forEach(function (event) {
              if (event.type === "answer" && event.payload && event.payload.sdp && pc) {
                pc.setRemoteDescription(new RTCSessionDescription(event.payload)).then(function () { setStatus("Connected to Tarot Draw"); });
              }
              if (event.type === "candidate" && event.payload && event.payload.candidate && pc) {
                pc.addIceCandidate(new RTCIceCandidate(event.payload)).catch(function () {});
              }
            });
          })
          .catch(function () { setStatus("Waiting for Tarot Draw desktop"); })
          .finally(function () { pollTimer = window.setTimeout(poll, 420); });
      }
      function sendPacket(packet) {
        if (!channel || channel.readyState !== "open") return false;
        if (channel.bufferedAmount > 512 * 1024) return false;
        channel.send(JSON.stringify(packet));
        return true;
      }
      function sendPose() {
        pose.cameraFacing = facing;
        sendPacket({ type: "pose", pose: pose, cameraFacing: facing, sentAt: Date.now() });
        posePill.textContent = "pose " + pose.x.toFixed(1) + "," + pose.y.toFixed(1) + "," + pose.z.toFixed(1);
      }
      function sendAction(action) {
        if (action === "laser-tag") pose.laserTagged = true;
        if (action === "tractor-toggle") pose.tractorActive = !pose.tractorActive;
        sendPacket({ type: "phone-action", action: action, actionId: "phone-action-" + Date.now().toString(36), pose: pose, cameraFacing: facing, sentAt: Date.now() });
        sendPose();
      }
      function renderSliders() {
        sliders.innerHTML = "";
        sliderDefs.forEach(function (def) {
          var key = def[0];
          var label = document.createElement("label");
          var row = document.createElement("span");
          var name = document.createElement("span");
          var value = document.createElement("strong");
          var input = document.createElement("input");
          name.textContent = key.toUpperCase();
          value.textContent = Number(pose[key]).toFixed(2);
          input.type = "range";
          input.min = String(def[1]);
          input.max = String(def[2]);
          input.step = String(def[3]);
          input.value = String(pose[key]);
          input.addEventListener("input", function () {
            pose[key] = Number(input.value);
            value.textContent = Number(pose[key]).toFixed(2);
            sendPose();
          });
          row.appendChild(name);
          row.appendChild(value);
          label.appendChild(row);
          label.appendChild(input);
          sliders.appendChild(label);
        });
      }
      function syncSliderValues() {
        Array.from(sliders.querySelectorAll("label")).forEach(function (label, index) {
          var def = sliderDefs[index];
          if (!def) return;
          var input = label.querySelector("input");
          var value = label.querySelector("strong");
          input.value = String(pose[def[0]]);
          value.textContent = Number(pose[def[0]]).toFixed(2);
        });
      }
      async function start() {
        if (!session) { setError("Missing session."); return; }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setError("Camera access is unavailable. Use the HTTPS bridge URL on mobile.");
          return;
        }
        setError("");
        setStatus("Requesting camera and microphone");
        stream = await navigator.mediaDevices.getUserMedia(mediaConstraints()).catch(function (error) {
          setError(error.message || "Camera blocked");
          return null;
        });
        if (!stream) return;
        preview.srcObject = stream;
        preview.play().catch(function () {});
        pc = new RTCPeerConnection({ iceServers: [] });
        stream.getTracks().forEach(function (track) {
          var sender = pc.addTrack(track, stream);
          if (track.kind === "video") videoSender = sender;
          if (track.kind === "audio") audioSender = sender;
        });
        pc.onicecandidate = function (event) {
          if (event.candidate) postEvent("desktop", "candidate", event.candidate.toJSON ? event.candidate.toJSON() : event.candidate);
        };
        pc.onconnectionstatechange = function () {
          peerPill.textContent = pc.connectionState || "peer";
          if (pc.connectionState === "connected") setStatus("Phone Card live in Tarot Draw");
        };
        channel = pc.createDataChannel("phone-controls", { ordered: false, maxRetransmits: 0 });
        channel.onopen = function () {
          peerPill.textContent = "controls online";
          setStatus("Flight controls online");
          sendPose();
          if (poseTimer) window.clearInterval(poseTimer);
          poseTimer = window.setInterval(sendPose, 120);
        };
        channel.onclose = function () { peerPill.textContent = "controls closed"; };
        channel.onmessage = function (event) {
          try {
            var message = JSON.parse(event.data || "{}");
            if (message.type === "phone-tool-state" && message.tools && message.tools.status) setStatus(String(message.tools.status));
          } catch (_) {}
        };
        var offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
        await pc.setLocalDescription(offer);
        await postEvent("desktop", "hello", { label: "Phone Card" });
        await postEvent("desktop", "offer", pc.localDescription && pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription);
        if (pollTimer) window.clearTimeout(pollTimer);
        poll();
        setStatus("Waiting for desktop answer");
      }
      async function switchCamera() {
        if (!stream || !navigator.mediaDevices) return;
        facing = facing === "user" ? "environment" : "user";
        pose.cameraFacing = facing;
        var next = await navigator.mediaDevices.getUserMedia({ video: mediaConstraints().video, audio: false }).catch(function (error) {
          setError(error.message || "Camera switch blocked");
          return null;
        });
        if (!next) return;
        var nextTrack = next.getVideoTracks()[0];
        if (!nextTrack) return;
        var old = stream.getVideoTracks();
        if (videoSender && videoSender.replaceTrack) await videoSender.replaceTrack(nextTrack);
        old.forEach(function (track) { stream.removeTrack(track); track.stop(); });
        stream.addTrack(nextTrack);
        next.getAudioTracks().forEach(function (track) { track.stop(); });
        preview.srcObject = stream;
        sendPose();
      }
      async function requestMotion() {
        try {
          if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
            var permission = await DeviceOrientationEvent.requestPermission();
            if (permission !== "granted") { setError("Motion permission denied."); return; }
          }
          window.addEventListener("deviceorientation", function (event) {
            if (typeof event.alpha === "number") pose.yaw = (event.alpha / 180) * Math.PI;
            if (typeof event.beta === "number") pose.pitch = Math.max(-1.55, Math.min(1.55, ((event.beta - 75) / 180) * Math.PI));
            if (typeof event.gamma === "number") pose.roll = Math.max(-3.14, Math.min(3.14, (event.gamma / 180) * Math.PI));
            syncSliderValues();
            sendPose();
          }, true);
          setStatus("Phone aim telemetry active");
        } catch (error) {
          setError(error.message || "Motion telemetry unavailable");
        }
      }
      function resetPose() {
        pose = { x: 0.32, y: 1.28, z: 1.14, yaw: 0, pitch: -0.08, roll: 0, cameraFacing: facing, laserTagged: false, tractorActive: false };
        syncSliderValues();
        sendPose();
      }
      window.addEventListener("beforeunload", function () {
        if (pollTimer) window.clearTimeout(pollTimer);
        if (poseTimer) window.clearInterval(poseTimer);
        if (channel) channel.close();
        if (pc) pc.close();
        if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
      });
      document.getElementById("startButton").addEventListener("click", function () { start().catch(function (error) { setError(error.message || "Start failed"); }); });
      document.getElementById("switchButton").addEventListener("click", function () { switchCamera().catch(function (error) { setError(error.message || "Switch failed"); }); });
      document.getElementById("laserButton").addEventListener("click", function () { sendAction("laser-tag"); });
      document.getElementById("tractorButton").addEventListener("click", function () { sendAction("tractor-toggle"); });
      document.getElementById("motionButton").addEventListener("click", function () { requestMotion(); });
      document.getElementById("resetButton").addEventListener("click", resetPose);
      sessionLabel.textContent = session || "missing session";
      securePill.textContent = window.isSecureContext ? "secure" : "not secure";
      renderSliders();
      if (!session) setError("Missing bridge session.");
      else postEvent("desktop", "viewer-ready", { secureContext: window.isSecureContext, href: location.href }).then(function () { setStatus("Ready to start phone camera"); });
    })();
  </script>
</body>
</html>`;
}
