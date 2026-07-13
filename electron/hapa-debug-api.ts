import * as http from 'http';
import { randomBytes } from 'crypto';
import type { BrowserWindow } from 'electron';
import { DEFAULT_OVERWATCH_PROJECT_ID, appendOverwatchBoardEvent, getOverwatchBoardWritebackStatus, resolveOverwatchKanbanRoot } from './overwatch-board.ts';
import { controlHellWeekBinding, readHellWeekRunInbox, stageHellWeekRunContext } from './hell-week-run-context.ts';

export type HapaDebugApiHandle = {
  port: number;
  token: string;
  baseUrl: string;
  close: () => Promise<void>;
};

type StartHapaDebugApiOptions = {
  getMainWindow: () => BrowserWindow | null;
  getUserDataPath?: () => string;
  port?: number;
  token?: string;
};

const isLocalAddress = (addr: string): boolean => {
  const normalized = String(addr || '').trim();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1' ||
    normalized.endsWith('127.0.0.1')
  );
};

const getBearerToken = (req: http.IncomingMessage): string | null => {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1]?.trim() || null : null;
};

const DEBUG_IPC_INVOKE_ALLOWLIST = new Set([
  'getSystemStats',
  'getPersistenceStats',
  'p2pGetLength',
  'p2pCoreStatus',
  'nexusIndexPage',
  'cardLibraryBackendStatus',
  'cardLibraryMasterLedgerImport',
  'cardLibraryOpsSnapshot',
  'cardLibrarySearch',
  'cardRatesSummary',
  'cardRatesLedger',
]);

const DEBUG_SECRET_KEY_PARTS = [
  'apikey',
  'token',
  'secret',
  'password',
  'credential',
  'authorization',
  'privatekey',
  'clientsecret',
  'accesstoken',
  'refreshtoken',
  'firebaseconfig',
  'serviceaccount',
];

const isSecretLikeDebugKey = (key: string): boolean => {
  const normalized = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return DEBUG_SECRET_KEY_PARTS.some((part) => normalized.includes(part));
};

const redactDebugApiString = (value: string): string => {
  const redacted = value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted-api-key]')
    .replace(/\bsk-[A-Za-z0-9_-]{20,}\b/g, '[redacted-api-key]')
    .replace(/([?&](?:key|token|access_token|auth)=)[^&\s"']+/gi, '$1[redacted]')
    .replace(/data:[^;,]+;base64,[A-Za-z0-9+/=]+/gi, 'data:[redacted-base64]')
    .replace(/[A-Za-z0-9+/=]{800,}/g, '[redacted-large-payload]');

  if (redacted.length > 4000) {
    return `[redacted-large-string:${redacted.length}]`;
  }
  return redacted;
};

export const redactDebugApiValue = (value: any, depth = 0, seen = new WeakSet<object>()): any => {
  if (value === null || typeof value === 'undefined') return value;
  if (typeof value === 'string') return redactDebugApiString(value);
  if (typeof value !== 'object') return value;
  if (depth > 8) return '[redacted-depth-limit]';

  if (seen.has(value)) return '[redacted-circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactDebugApiValue(item, depth + 1, seen));
  }

  const out: Record<string, any> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = isSecretLikeDebugKey(key) ? '[redacted]' : redactDebugApiValue(item, depth + 1, seen);
  }
  return out;
};

const sendJson = (res: http.ServerResponse, status: number, payload: any) => {
  const body = JSON.stringify(redactDebugApiValue(payload ?? null));
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(body);
};

const readRequestBody = (req: http.IncomingMessage, maxBytes: number): Promise<string> =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];

    const onData = (chunk: any) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > maxBytes) {
        cleanup();
        try {
          req.destroy();
        } catch {
        }
        reject(new Error('payload_too_large'));
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => {
      cleanup();
      resolve(Buffer.concat(chunks).toString('utf-8'));
    };

    const onError = (err: any) => {
      cleanup();
      reject(err);
    };

    const onAborted = () => {
      cleanup();
      reject(new Error('aborted'));
    };

    function cleanup() {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onAborted);
    }

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });

const withTimeout = async <T,>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const getRendererSnapshot = async (win: BrowserWindow | null) => {
  if (!win || win.isDestroyed()) {
    return { available: false, error: 'main_window_unavailable' };
  }

  const href = (() => {
    try {
      return win.webContents.getURL();
    } catch {
      return '';
    }
  })();

  const isLoading = (() => {
    try {
      return win.webContents.isLoading();
    } catch {
      return false;
    }
  })();

  if (!href || href === 'about:blank') {
    return { available: true, href, loading: true, error: 'loading' };
  }

  if (isLoading) {
    return { available: true, href, loading: true, error: 'loading' };
  }

  try {
    const value = await withTimeout(
      win.webContents.executeJavaScript(
        `(() => {
          const state = (typeof window !== 'undefined' && window.__HAPA_DEBUG_STATE__) ? window.__HAPA_DEBUG_STATE__ : null;
          const scroller = document.querySelector('[data-virtual-grid-scroll-container="true"]');
          const scrollerMetrics = scroller ? (() => {
            try {
              const r = scroller.getBoundingClientRect();
              return {
                scrollTop: scroller.scrollTop,
                scrollHeight: scroller.scrollHeight,
                clientHeight: scroller.clientHeight,
                rect: { x: r.x, y: r.y, width: r.width, height: r.height },
                atBottom: scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2,
              };
            } catch {
              return null;
            }
          })() : null;
          return {
            href: location.href,
            pathname: location.pathname,
            hash: location.hash,
            title: document.title,
            hasVirtualGridScroller: !!scroller,
            virtualGridScroller: scrollerMetrics,
            debugState: state,
          };
        })()`,
        true,
      ),
      20000,
    );

    return { available: true, ...value };
  } catch (err: any) {
    return { available: true, error: err?.message || String(err) };
  }
};

const runDomQuery = async (win: BrowserWindow | null, selector: string) => {
  if (!win || win.isDestroyed()) {
    return { available: false, error: 'main_window_unavailable' };
  }

  const safeSelector = String(selector || '').trim();
  if (!safeSelector) {
    return { available: true, selector: safeSelector, error: 'selector_required' };
  }

  if (safeSelector.length > 250) {
    return { available: true, selector: safeSelector.slice(0, 250), error: 'selector_too_long' };
  }

  try {
    if (win.webContents.isLoading()) {
      return { available: true, selector: safeSelector, error: 'loading' };
    }
  } catch {
  }

  try {
    const value = await withTimeout(
      win.webContents.executeJavaScript(
        `(() => {
          const selector = ${JSON.stringify(safeSelector)};
          try {
            const nodes = Array.from(document.querySelectorAll(selector));
            const count = nodes.length;
            const items = nodes.slice(0, 3).map((el, idx) => {
              try {
                const r = el.getBoundingClientRect();
                const scrollHeight = el.scrollHeight ?? null;
                const clientHeight = el.clientHeight ?? null;
                const scrollTop = el.scrollTop ?? null;
                const area = r ? r.width * r.height : null;
                const scrollable =
                  typeof scrollHeight === 'number' &&
                  typeof clientHeight === 'number' &&
                  scrollHeight > clientHeight + 2;
                return {
                  index: idx,
                  rect: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null,
                  scrollHeight,
                  clientHeight,
                  scrollTop,
                  atBottom:
                    typeof scrollTop === 'number' &&
                    typeof clientHeight === 'number' &&
                    typeof scrollHeight === 'number'
                      ? scrollTop + clientHeight >= scrollHeight - 2
                      : null,
                  area,
                  scrollable,
                };
              } catch {
                return { index: idx, error: 'metric_error' };
              }
            });

            const scrollableCandidates = items.filter((it) => it && it.scrollable && typeof it.area === 'number');
            const chosen =
              scrollableCandidates.length > 0
                ? scrollableCandidates.reduce((best, it) => (it.area > (best.area ?? -1) ? it : best), scrollableCandidates[0])
                : null;
            const chooseCandidateIndex =
              chosen && typeof chosen.index === 'number' && Number.isFinite(chosen.index) ? chosen.index : null;

            const hasAnyScrollable = scrollableCandidates.length > 0;

            return {
              selector,
              count,
              exists: count > 0,
              hasAnyScrollable,
              chooseCandidateIndex,
              items,
            };
          } catch (err) {
            return { selector, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        true,
      ),
      20000,
    );

    return { available: true, ...value };
  } catch (err: any) {
    return { available: true, selector: safeSelector, error: err?.message || String(err) };
  }
};

const evalInRenderer = async (win: BrowserWindow | null, script: string, timeoutMs: number = 1500) => {
  if (!win || win.isDestroyed()) {
    return { available: false, error: 'main_window_unavailable' };
  }

  try {
    const value = await withTimeout(win.webContents.executeJavaScript(script, true), timeoutMs);
    return { available: true, value };
  } catch (err: any) {
    return { available: true, error: err?.message || String(err) };
  }
};

export async function startHapaDebugApi(options: StartHapaDebugApiOptions): Promise<HapaDebugApiHandle> {
  const userDataPath = () => options.getUserDataPath?.() || process.cwd();
  const token =
    typeof options.token === 'string' && options.token.trim().length > 0
      ? options.token.trim()
      : randomBytes(32).toString('hex');

  const host = '127.0.0.1';

  const server = http.createServer(async (req, res) => {
    const remoteAddr = req.socket.remoteAddress || '';
    if (!isLocalAddress(remoteAddr)) {
      sendJson(res, 403, { ok: false, error: 'forbidden' });
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const method = (req.method || 'GET').toUpperCase();

    const isAllowedPost =
      method === 'POST' &&
      (url.pathname === '/v1/ipc/invoke' || url.pathname === '/v1/overwatch/board-events' || url.pathname === '/v1/formations/state' || url.pathname === '/v1/hell-week/run-context' || url.pathname === '/v1/hell-week/binding-control');

    if (method !== 'GET' && !isAllowedPost) {
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
      return;
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      sendJson(res, 200, { ok: true, service: 'hapa-debug-api', time: new Date().toISOString() });
      return;
    }

    const providedToken = getBearerToken(req) || url.searchParams.get('token');
    if (!providedToken || providedToken !== token) {
      sendJson(res, 401, { ok: false, error: 'unauthorized' });
      return;
    }

    const win = options.getMainWindow();

    if (url.pathname === '/v1/info') {
      sendJson(res, 200, {
        ok: true,
        pid: process.pid,
        platform: process.platform,
        versions: process.versions,
      });
      return;
    }

    if (url.pathname === '/capabilities' || url.pathname === '/v1/capabilities') {
      sendJson(res, 200, {
        ok: true,
        api_version: 'v1',
        service: 'hapa-debug-api',
        time: new Date().toISOString(),
        auth: { type: 'bearer' },
        capabilities: {
          renderer: true,
          ipc: true,
          ipcInvoke: {
            path: '/v1/ipc/invoke',
            method: 'POST',
            denyPrefixes: ['on'],
            allowlist: Array.from(DEBUG_IPC_INVOKE_ALLOWLIST).sort(),
            maxBodyBytes: 262144,
            maxArgs: 8,
          },
          cardLibraryBackendStatus: {
            path: '/v1/ipc/card-library-backend-status',
            method: 'GET',
            timeoutMs: 4000,
          },
          cardLibraryMasterLedgerImport: {
            path: '/v1/ipc/card-library-master-ledger-import',
            method: 'GET',
            defaultDryRun: true,
            timeoutMs: 30000,
          },
          cardLibraryOpsSnapshot: {
            path: '/v1/ipc/card-library-ops-snapshot',
            method: 'GET',
            timeoutMs: 4000,
          },
          cardLibrarySearch: {
            path: '/v1/ipc/card-library-search',
            method: 'GET',
            timeoutMs: 4000,
          },
          overwatchBoardWriteback: {
            path: '/v1/overwatch/board-events',
            statusPath: '/v1/overwatch/board-status',
            method: 'POST',
            appendOnly: true,
            maxBodyBytes: 131072,
            projectId: DEFAULT_OVERWATCH_PROJECT_ID,
          },
          formations: {
            statePath: '/v1/formations/state',
            capabilitiesPath: '/v1/formations/capabilities',
            methods: ['GET', 'POST'],
            canonical: true,
            maxBodyBytes: 5242880,
          },
          hellWeekRunContext: {
            path: '/v1/hell-week/run-context',
            bindingControlPath: '/v1/hell-week/binding-control',
            methods: ['GET', 'POST'],
            canonicalRuntimeContext: true,
            consumeOnNextRun: true,
          },
        },
      });
      return;
    }

    if (url.pathname === '/v1/overwatch/board-status') {
      const projectId = String(url.searchParams.get('projectId') || DEFAULT_OVERWATCH_PROJECT_ID).trim();
      const status = getOverwatchBoardWritebackStatus(resolveOverwatchKanbanRoot(), projectId);
      sendJson(res, status.ok ? 200 : 409, { ok: status.ok, boardWriteback: status });
      return;
    }

    if (url.pathname === '/v1/overwatch/board-events') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }

      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        sendJson(res, 400, { ok: false, error: 'content_type_required' });
        return;
      }

      let payload: any;
      try {
        const rawBody = await withTimeout(readRequestBody(req, 128 * 1024), 5000);
        payload = rawBody && rawBody.trim().length > 0 ? JSON.parse(rawBody) : null;
      } catch (err: any) {
        const msg = String(err && err.message ? err.message : err);
        if (msg === 'payload_too_large') {
          sendJson(res, 413, { ok: false, error: 'payload_too_large' });
          return;
        }
        if (msg === 'timeout') {
          sendJson(res, 408, { ok: false, error: 'timeout' });
          return;
        }
        sendJson(res, 400, { ok: false, error: 'invalid_json', message: msg });
        return;
      }

      const result = appendOverwatchBoardEvent(payload || {}, {
        rootAbs: resolveOverwatchKanbanRoot(),
        projectId: payload?.projectId || DEFAULT_OVERWATCH_PROJECT_ID,
        dryRun: payload?.dryRun === true,
      });
      sendJson(res, result.ok ? 200 : 400, { ok: result.ok, boardWriteback: result });
      return;
    }

    if (url.pathname === '/v1/formations/capabilities') {
      const { FORMATION_CAPABILITIES } = await import('./formation-store.ts');
      sendJson(res, 200, FORMATION_CAPABILITIES);
      return;
    }

    if (url.pathname === '/v1/hell-week/run-context') {
      if (method === 'GET') { sendJson(res, 200, { ok: true, inbox: await readHellWeekRunInbox(userDataPath()) }); return; }
      try {
        const rawBody = await withTimeout(readRequestBody(req, 256 * 1024), 5000);
        const payload = rawBody ? JSON.parse(rawBody) : null;
        const inbox = await stageHellWeekRunContext(userDataPath(), payload?.runtimeContext ?? payload, String(payload?.actor || 'hapa-avatar-builder'));
        sendJson(res, 200, { ok: true, inbox });
      } catch (error) { sendJson(res, 400, { ok: false, error: 'hell_week_context_invalid', message: error instanceof Error ? error.message : String(error) }); }
      return;
    }

    if (url.pathname === '/v1/hell-week/binding-control') {
      if (method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method_not_allowed' }); return; }
      try {
        const rawBody = await withTimeout(readRequestBody(req, 64 * 1024), 5000);
        const payload = rawBody ? JSON.parse(rawBody) : {};
        const inbox = await controlHellWeekBinding(userDataPath(), { bindingId: String(payload.bindingId || ''), status: payload.status, actor: String(payload.actor || 'hapa-avatar-builder'), at: new Date().toISOString() });
        sendJson(res, 200, { ok: true, inbox });
      } catch (error) { sendJson(res, 400, { ok: false, error: 'hell_week_binding_control_invalid', message: error instanceof Error ? error.message : String(error) }); }
      return;
    }

    if (url.pathname === '/v1/formations/state') {
      const { readFormationState, writeFormationState } = await import('./formation-store.ts');
      if (method === 'GET') {
        const state = await readFormationState();
        sendJson(res, 200, { ok: true, state });
        return;
      }
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) { sendJson(res, 400, { ok: false, error: 'content_type_required' }); return; }
      try {
        const rawBody = await withTimeout(readRequestBody(req, 5 * 1024 * 1024), 5000);
        const state = rawBody ? JSON.parse(rawBody) : null;
        const result = await writeFormationState(state, 'loopback-api');
        sendJson(res, 200, result);
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
      }
      return;
    }

    if (url.pathname === '/v1/renderer/state') {
      const snapshot = await getRendererSnapshot(win);
      sendJson(res, 200, { ok: true, renderer: snapshot });
      return;
    }

    if (url.pathname === '/v1/renderer/dom') {
      const selector = url.searchParams.get('selector') || '';
      const result = await runDomQuery(win, selector);
      sendJson(res, 200, { ok: true, dom: result });
      return;
    }

    if (url.pathname === '/v1/renderer/scroll-virtual-grid') {
      const modeRaw = String(url.searchParams.get('mode') || '').trim();
      const mode = modeRaw === 'wheel' ? 'wheel' : 'scrollTop';
      const to = String(url.searchParams.get('to') || '').trim();
      const topRaw = url.searchParams.get('top');
      const deltaRaw = url.searchParams.get('delta');
      const deltaYRaw = url.searchParams.get('deltaY');

      const parseIntSafe = (raw: string | null): number | null => {
        if (typeof raw !== 'string') return null;
        const t = raw.trim();
        if (!t) return null;
        const parsed = Number.parseInt(t, 10);
        if (!Number.isFinite(parsed)) return null;
        return parsed;
      };

      const parseNumberSafe = (raw: string | null): number | null => {
        if (typeof raw !== 'string') return null;
        const t = raw.trim();
        if (!t) return null;
        const parsed = Number.parseFloat(t);
        if (!Number.isFinite(parsed)) return null;
        return parsed;
      };

      const top = parseIntSafe(topRaw);
      const delta = parseIntSafe(deltaRaw);
      const deltaY = parseNumberSafe(deltaYRaw);

      const allowedTo = ['top', 'bottom', 'start', 'end', 'near-bottom', 'near-top'];
      if (mode === 'scrollTop' && to && !allowedTo.includes(to)) {
        sendJson(res, 200, { ok: true, scrollVirtualGrid: null, error: 'to_invalid' });
        return;
      }

      if (mode === 'scrollTop' && !to && typeof top !== 'number' && typeof delta !== 'number') {
        sendJson(res, 200, { ok: true, scrollVirtualGrid: null, error: 'to_or_top_or_delta_required' });
        return;
      }
      if (mode === 'wheel' && typeof deltaY !== 'number') {
        sendJson(res, 200, { ok: true, scrollVirtualGrid: null, error: 'deltaY_required_for_wheel' });
        return;
      }

      const limitedTop = typeof top === 'number' ? Math.max(0, Math.min(top, 50_000_000)) : null;
      const limitedDelta = typeof delta === 'number' ? Math.max(-500_000, Math.min(delta, 500_000)) : null;
      const limitedDeltaY =
        typeof deltaY === 'number' ? Math.max(-500_000, Math.min(deltaY, 500_000)) : null;

      const result = await evalInRenderer(
        win,
        `(() => {
          const mode = ${JSON.stringify(mode)};
          const to = ${JSON.stringify(to)};
          const top = ${JSON.stringify(limitedTop)};
          const delta = ${JSON.stringify(limitedDelta)};
          const deltaY = ${JSON.stringify(limitedDeltaY)};
          try {
            const nodes = Array.from(document.querySelectorAll('[data-virtual-grid-scroll-container="true"]'));
            if (!nodes.length) return { ok: false, error: 'scroller_not_found', candidatesCount: 0 };

            const candidates = nodes.map((el, idx) => {
              const r = el.getBoundingClientRect();
              const scrollHeight = el.scrollHeight ?? 0;
              const clientHeight = el.clientHeight ?? 0;
              const area = r ? r.width * r.height : 0;
              const scrollable = scrollHeight > clientHeight + 2;
              return { el, idx, area, scrollHeight, clientHeight, scrollable };
            });

            const scrollableCandidates = candidates.filter((c) => c.scrollable);
            const chosen =
              scrollableCandidates.length > 0
                ? scrollableCandidates.reduce((best, c) => (c.area > best.area ? c : best), scrollableCandidates[0])
                : null;

            const scroller = chosen ? chosen.el : candidates[0].el;
            const chosenIndex = chosen ? chosen.idx : 0;
            const maxScrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
            const before = {
              scrollTop: scroller.scrollTop,
              scrollHeight: scroller.scrollHeight,
              clientHeight: scroller.clientHeight,
              maxScrollTop,
              atBottom: scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2,
            };

            if (mode === 'wheel') {
              try {
                scroller.dispatchEvent(
                  new WheelEvent('wheel', { deltaY: typeof deltaY === 'number' ? deltaY : 0, bubbles: true, cancelable: true }),
                );
              } catch (err) {
                return { ok: false, error: String(err && err.message ? err.message : err), mode };
              }
            } else {
              let next = before.scrollTop;
              if (to) {
                if (to === 'top' || to === 'start' || to === 'near-top') next = 0;
                if (to === 'bottom' || to === 'end' || to === 'near-bottom') next = maxScrollTop;
              } else if (typeof top === 'number') {
                next = top;
              } else if (typeof delta === 'number') {
                next = before.scrollTop + delta;
              }

              if (!Number.isFinite(next)) next = before.scrollTop;
              next = Math.max(0, Math.min(next, maxScrollTop));

              try {
                scroller.scrollTop = next;
              } catch {
              }
              try {
                scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
              } catch {
              }
            }

            const after = {
              scrollTop: scroller.scrollTop,
              scrollHeight: scroller.scrollHeight,
              clientHeight: scroller.clientHeight,
              maxScrollTop,
              atBottom: scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2,
            };

            return {
              ok: true,
              mode,
              requested: { to, top, delta, deltaY },
              selectedIndex: chosenIndex,
              candidatesCount: candidates.length,
              before,
              after,
            };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        2500,
      );

      sendJson(res, 200, { ok: true, scrollVirtualGrid: result });
      return;
    }

    if (url.pathname === '/v1/renderer/navigate') {
      const raw = String(url.searchParams.get('hash') || url.searchParams.get('path') || '').trim();
      if (!raw) {
        sendJson(res, 200, { ok: true, navigate: null, error: 'hash_or_path_required' });
        return;
      }

      if (raw.length > 200) {
        sendJson(res, 200, { ok: true, navigate: null, error: 'hash_or_path_too_long' });
        return;
      }

      const nextHash = raw.startsWith('#') ? raw : raw.startsWith('/') ? `#${raw}` : `#/${raw}`;
      const result = await evalInRenderer(
        win,
        `(() => {
          const nextHash = ${JSON.stringify(nextHash)};
          try {
            const before = String(location.hash || '');
            location.hash = nextHash;
            return { ok: true, before, after: String(location.hash || ''), requested: nextHash };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err), requested: nextHash };
          }
        })()`,
        2000,
      );
      sendJson(res, 200, { ok: true, navigate: result });
      return;
    }

    if (url.pathname === '/v1/renderer/click') {
      const selector = String(url.searchParams.get('selector') || '').trim();
      const text = String(url.searchParams.get('text') || '').trim();
      const tag = String(url.searchParams.get('tag') || 'rux-button,button,a').trim();
      const indexRaw = url.searchParams.get('index');
      const index = indexRaw ? Number.parseInt(indexRaw, 10) : 0;

      if (!Number.isFinite(index) || index < 0 || index > 200) {
        sendJson(res, 200, { ok: true, click: null, error: 'index_invalid' });
        return;
      }

      if (!selector && !text) {
        sendJson(res, 200, { ok: true, click: null, error: 'selector_or_text_required' });
        return;
      }

      if (selector.length > 250 || text.length > 120 || tag.length > 120) {
        sendJson(res, 200, { ok: true, click: null, error: 'input_too_long' });
        return;
      }

      const result = await evalInRenderer(
        win,
        `(() => {
          const selector = ${JSON.stringify(selector)};
          const text = ${JSON.stringify(text)};
          const tag = ${JSON.stringify(tag)};
          const index = ${JSON.stringify(index)};
          try {
            const method = selector ? 'selector' : 'text';
            let nodes = [];
            let target = null;

            if (selector) {
              try {
                target = document.querySelector(selector);
              } catch (err) {
                return {
                  ok: false,
                  clicked: false,
                  method,
                  error: 'selector_invalid',
                  message: String(err && err.message ? err.message : err),
                  selector,
                };
              }

              try {
                nodes = Array.from(document.querySelectorAll(selector));
              } catch {
                nodes = target ? [target] : [];
              }

              if (index > 0) {
                target = nodes[index] || null;
              }
            } else {
              const needle = String(text || '').trim().toLowerCase();
              nodes = Array.from(document.querySelectorAll(tag)).filter((el) => {
                try {
                  const t = String(el && el.textContent ? el.textContent : '').trim().toLowerCase();
                  return t.includes(needle);
                } catch {
                  return false;
                }
              });
              target = nodes[index] || null;
            }

            const count = nodes.length;
            if (!target) {
              return { ok: false, clicked: false, method, error: 'not_found', count, index, selector, text, tag };
            }

            try {
              if (typeof target.scrollIntoView === 'function') {
                target.scrollIntoView({ block: 'center' });
              }
            } catch {
            }

            const matchedText = (() => {
              try {
                return String(target.textContent || '').trim();
              } catch {
                return '';
              }
            })();
            const tagName = (() => {
              try {
                return String(target.tagName || '').trim();
              } catch {
                return '';
              }
            })();
            const href = (() => {
              try {
                return typeof target.href === 'string' ? target.href : null;
              } catch {
                return null;
              }
            })();

            try {
              if (typeof target.click === 'function') {
                target.click();
              } else {
                target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
              }
            } catch (err) {
              return {
                ok: false,
                clicked: false,
                method,
                error: 'click_failed',
                message: String(err && err.message ? err.message : err),
                matchedText,
                tag: tagName,
                href,
              };
            }

            return {
              ok: true,
              clicked: true,
              method,
              matchedText,
              tag: tagName,
              href,
              count,
              index,
            };
          } catch (err) {
            return {
              ok: false,
              clicked: false,
              error: String(err && err.message ? err.message : err),
              selector,
              text,
              tag,
              index,
            };
          }
        })()`,
        2500,
      );

      sendJson(res, 200, { ok: true, click: result });
      return;
    }

    if (url.pathname === '/v1/renderer/text') {
      const selector = String(url.searchParams.get('selector') || '').trim();
      if (!selector) {
        sendJson(res, 200, { ok: true, text: null, error: 'selector_required' });
        return;
      }
      if (selector.length > 250) {
        sendJson(res, 200, { ok: true, text: null, error: 'selector_too_long' });
        return;
      }

      const result = await evalInRenderer(
        win,
        `(() => {
          const selector = ${JSON.stringify(selector)};
          try {
            const el = document.querySelector(selector);
            if (!el) return { ok: false, selector, error: 'not_found' };
            const value = String(el.textContent || '').trim();
            return { ok: true, selector, value };
          } catch (err) {
            return { ok: false, selector, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        2000,
      );

      sendJson(res, 200, { ok: true, text: result });
      return;
    }

    if (url.pathname === '/v1/ipc/invoke') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }

      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        sendJson(res, 400, { ok: false, error: 'content_type_required' });
        return;
      }

      const maxBodyBytes = 256 * 1024;
      let payload: any;
      try {
        const rawBody = await withTimeout(readRequestBody(req, maxBodyBytes), 5000);
        payload = rawBody && rawBody.trim().length > 0 ? JSON.parse(rawBody) : null;
      } catch (err: any) {
        const msg = String(err && err.message ? err.message : err);
        if (msg === 'payload_too_large') {
          sendJson(res, 413, { ok: false, error: 'payload_too_large' });
          return;
        }
        if (msg === 'timeout') {
          sendJson(res, 408, { ok: false, error: 'timeout' });
          return;
        }
        sendJson(res, 400, { ok: false, error: 'invalid_json', message: msg });
        return;
      }

      const requestedMethod = typeof payload?.method === 'string' ? payload.method.trim() : '';
      if (!requestedMethod) {
        sendJson(res, 400, { ok: false, error: 'method_required' });
        return;
      }
      if (requestedMethod.length > 200) {
        sendJson(res, 400, { ok: false, error: 'method_too_long' });
        return;
      }
      if (!/^[a-zA-Z0-9_]+$/.test(requestedMethod)) {
        sendJson(res, 400, { ok: false, error: 'method_invalid' });
        return;
      }
      if (requestedMethod.startsWith('on')) {
        sendJson(res, 400, { ok: false, error: 'method_not_allowed' });
        return;
      }
      if (!DEBUG_IPC_INVOKE_ALLOWLIST.has(requestedMethod)) {
        sendJson(res, 400, {
          ok: false,
          error: 'method_not_allowed',
          allowedMethods: Array.from(DEBUG_IPC_INVOKE_ALLOWLIST).sort(),
        });
        return;
      }

      const maxArgs = 8;
      let args: any[] = [];
      if (Array.isArray(payload?.args)) {
        args = payload.args;
      } else if (payload && Object.prototype.hasOwnProperty.call(payload, 'args')) {
        args = [payload.args];
      } else if (payload && Object.prototype.hasOwnProperty.call(payload, 'params')) {
        args = [payload.params];
      } else if (payload && Object.prototype.hasOwnProperty.call(payload, 'payload')) {
        args = [payload.payload];
      } else if (payload && Object.prototype.hasOwnProperty.call(payload, 'arg')) {
        args = [payload.arg];
      }

      if (args.length > maxArgs) {
        sendJson(res, 400, { ok: false, error: 'args_too_many', maxArgs });
        return;
      }

      const timeoutRaw = payload?.timeoutMs;
      const timeoutMs =
        typeof timeoutRaw === 'number' && Number.isFinite(timeoutRaw) && timeoutRaw > 0
          ? Math.min(Math.max(Math.floor(timeoutRaw), 250), 120000)
          : 30000;

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          const method = ${JSON.stringify(requestedMethod)};
          const args = ${JSON.stringify(args)};
          try {
            if (!api || typeof api !== 'object') return { ok: false, method, error: 'electron_api_unavailable' };
            if (!Object.prototype.hasOwnProperty.call(api, method)) return { ok: false, method, error: 'method_not_found' };
            const fn = api[method];
            if (typeof fn !== 'function') return { ok: false, method, error: 'method_not_function' };
            const startedAt = Date.now();
            const res = await fn(...args);
            return { ok: true, method, durationMs: Date.now() - startedAt, result: res };
          } catch (err) {
            return { ok: false, method, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        timeoutMs,
      );

      sendJson(res, 200, { ok: true, ipcInvoke: result });
      return;
    }

    if (url.pathname === '/v1/ipc/p2p-get-length') {
      const coreName = String(url.searchParams.get('coreName') || url.searchParams.get('name') || '').trim();
      if (!coreName) {
        sendJson(res, 200, { ok: true, result: null, error: 'coreName_required' });
        return;
      }

      if (coreName.length > 200) {
        sendJson(res, 200, { ok: true, result: null, error: 'coreName_too_long' });
        return;
      }

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.p2pGetLength !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const length = await api.p2pGetLength(${JSON.stringify(coreName)});
            return { ok: true, coreName: ${JSON.stringify(coreName)}, length };
          } catch (err) {
            return { ok: false, coreName: ${JSON.stringify(coreName)}, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        2500,
      );
      sendJson(res, 200, { ok: true, p2pGetLength: result });
      return;
    }

    if (url.pathname === '/v1/ipc/p2p-sync-core-by-key') {
      const name = String(url.searchParams.get('name') || '').trim();
      const keyHex = String(url.searchParams.get('keyHex') || url.searchParams.get('key') || '').trim();
      if (!name) {
        sendJson(res, 200, { ok: true, result: null, error: 'name_required' });
        return;
      }
      if (!keyHex) {
        sendJson(res, 200, { ok: true, result: null, error: 'keyHex_required' });
        return;
      }
      if (name.length > 200) {
        sendJson(res, 200, { ok: true, result: null, error: 'name_too_long' });
        return;
      }
      if (keyHex.length > 200) {
        sendJson(res, 200, { ok: true, result: null, error: 'keyHex_too_long' });
        return;
      }

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.p2pSyncCoreByKey !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const res = await api.p2pSyncCoreByKey({ name: ${JSON.stringify(name)}, keyHex: ${JSON.stringify(keyHex)} });
            return { ok: true, name: ${JSON.stringify(name)}, res };
          } catch (err) {
            return { ok: false, name: ${JSON.stringify(name)}, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        5000,
      );
      sendJson(res, 200, { ok: true, p2pSyncCoreByKey: result });
      return;
    }

    if (url.pathname === '/v1/ipc/p2p-stop-sync-core') {
      const name = String(url.searchParams.get('name') || '').trim();
      if (!name) {
        sendJson(res, 200, { ok: true, result: null, error: 'name_required' });
        return;
      }
      if (name.length > 200) {
        sendJson(res, 200, { ok: true, result: null, error: 'name_too_long' });
        return;
      }

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.p2pStopSyncCore !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const res = await api.p2pStopSyncCore({ name: ${JSON.stringify(name)} });
            return { ok: true, name: ${JSON.stringify(name)}, res };
          } catch (err) {
            return { ok: false, name: ${JSON.stringify(name)}, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        3000,
      );
      sendJson(res, 200, { ok: true, p2pStopSyncCore: result });
      return;
    }

    if (url.pathname === '/v1/ipc/p2p-core-status') {
      const name = String(url.searchParams.get('name') || '').trim();
      if (!name) {
        sendJson(res, 200, { ok: true, result: null, error: 'name_required' });
        return;
      }
      if (name.length > 200) {
        sendJson(res, 200, { ok: true, result: null, error: 'name_too_long' });
        return;
      }

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.p2pCoreStatus !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const res = await api.p2pCoreStatus({ name: ${JSON.stringify(name)} });
            return { ok: true, name: ${JSON.stringify(name)}, res };
          } catch (err) {
            return { ok: false, name: ${JSON.stringify(name)}, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        3000,
      );
      sendJson(res, 200, { ok: true, p2pCoreStatus: result });
      return;
    }

    if (url.pathname === '/v1/ipc/p2p-sync-card-cores-from-index') {
      const indexCoreName = String(url.searchParams.get('indexCoreName') || 'card-library').trim();
      const maxCoresRaw = url.searchParams.get('maxCores');
      if (!indexCoreName) {
        sendJson(res, 200, { ok: true, result: null, error: 'indexCoreName_required' });
        return;
      }
      if (indexCoreName.length > 200) {
        sendJson(res, 200, { ok: true, result: null, error: 'indexCoreName_too_long' });
        return;
      }

      let maxCores: number | undefined = undefined;
      if (typeof maxCoresRaw === 'string' && maxCoresRaw.trim().length > 0) {
        const parsed = Number.parseInt(maxCoresRaw, 10);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          sendJson(res, 200, { ok: true, result: null, error: 'maxCores_invalid' });
          return;
        }
        maxCores = Math.min(parsed, 5000);
      }

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.p2pSyncCardCoresFromIndex !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const res = await api.p2pSyncCardCoresFromIndex({ indexCoreName: ${JSON.stringify(indexCoreName)}, maxCores: ${typeof maxCores === 'number' ? maxCores : 'undefined'} });
            return { ok: true, indexCoreName: ${JSON.stringify(indexCoreName)}, res };
          } catch (err) {
            return { ok: false, indexCoreName: ${JSON.stringify(indexCoreName)}, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        15000,
      );
      sendJson(res, 200, { ok: true, p2pSyncCardCoresFromIndex: result });
      return;
    }

    if (url.pathname === '/v1/ipc/persistence-stats') {
      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.getPersistenceStats !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const stats = await api.getPersistenceStats();
            return { ok: true, stats };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        2500,
      );
      sendJson(res, 200, { ok: true, persistenceStats: result });
      return;
    }

    if (url.pathname === '/v1/ipc/system-stats') {
      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.getSystemStats !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const stats = await api.getSystemStats();
            return { ok: true, stats };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        10000,
      );
      sendJson(res, 200, { ok: true, systemStats: result });
      return;
    }

    if (url.pathname === '/v1/ipc/diagnostics-snapshot') {
      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.getDiagnosticsSnapshot !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const snapshot = await api.getDiagnosticsSnapshot();
            return { ok: true, snapshot };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        10000,
      );
      sendJson(res, 200, { ok: true, diagnosticsSnapshot: result });
      return;
    }

    if (url.pathname === '/v1/ipc/persistence-rebuild-card-library-index') {
      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.persistenceRebuildCardLibraryIndex !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const res = await api.persistenceRebuildCardLibraryIndex();
            return { ok: true, res };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        60000,
      );
      sendJson(res, 200, { ok: true, persistenceRebuildCardLibraryIndex: result });
      return;
    }

    if (url.pathname === '/v1/ipc/card-library-backend-status') {
      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.cardLibraryBackendStatus !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const res = await api.cardLibraryBackendStatus();
            return { ok: true, res };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        4000,
      );
      sendJson(res, 200, { ok: true, cardLibraryBackendStatus: result });
      return;
    }

    if (url.pathname === '/v1/ipc/card-library-master-ledger-import') {
      const limitRaw = url.searchParams.get('limit');
      const batchSizeRaw = url.searchParams.get('batchSize');
      const actionRaw = String(url.searchParams.get('action') || '').trim().toLowerCase();
      const action = actionRaw === 'import' || actionRaw === 'clear' ? actionRaw : 'dry-run';
      const dryRun = action === 'dry-run' || url.searchParams.get('dryRun') !== 'false';
      const limitParsed = typeof limitRaw === 'string' && limitRaw.trim().length > 0 ? Number.parseInt(limitRaw, 10) : undefined;
      const batchSizeParsed = typeof batchSizeRaw === 'string' && batchSizeRaw.trim().length > 0 ? Number.parseInt(batchSizeRaw, 10) : undefined;
      const payload: any = {
        artifactPath: String(url.searchParams.get('artifactPath') || '').trim() || undefined,
        action,
        dryRun,
        limit: typeof limitParsed === 'number' && Number.isFinite(limitParsed) && limitParsed > 0 ? Math.min(limitParsed, 250000) : undefined,
        batchSize: typeof batchSizeParsed === 'number' && Number.isFinite(batchSizeParsed) && batchSizeParsed > 0 ? Math.min(batchSizeParsed, 1000) : undefined,
        clearImportedFirst: url.searchParams.get('clearImportedFirst') === 'true',
        includeOverlays: url.searchParams.get('includeOverlays') === 'true',
      };

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.cardLibraryMasterLedgerImport !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          const payload = ${JSON.stringify(payload)};
          try {
            const res = await api.cardLibraryMasterLedgerImport(payload);
            return { ok: true, payload, res };
          } catch (err) {
            return { ok: false, payload, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        30000,
      );
      sendJson(res, 200, { ok: true, cardLibraryMasterLedgerImport: result });
      return;
    }

    if (url.pathname === '/v1/ipc/card-library-ops-snapshot') {
      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.cardLibraryOpsSnapshot !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          try {
            const res = await api.cardLibraryOpsSnapshot();
            return { ok: true, res };
          } catch (err) {
            return { ok: false, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        4000,
      );
      sendJson(res, 200, { ok: true, cardLibraryOpsSnapshot: result });
      return;
    }

    if (url.pathname === '/v1/ipc/card-library-search') {
      const limitRaw = url.searchParams.get('limit');
      const cursorRaw = url.searchParams.get('cursor');
      const splitValues = (value: string | null): string[] =>
        String(value || '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 200);
      const limitParsed = typeof limitRaw === 'string' && limitRaw.trim().length > 0 ? Number.parseInt(limitRaw, 10) : null;
      const cursorParsed = typeof cursorRaw === 'string' && cursorRaw.trim().length > 0 ? Number.parseInt(cursorRaw, 10) : null;
      const payload: any = {
        coreName: String(url.searchParams.get('coreName') || 'card-library').trim(),
        query: String(url.searchParams.get('query') || url.searchParams.get('search') || '').trim() || undefined,
        cursor: typeof cursorParsed === 'number' && Number.isFinite(cursorParsed) && cursorParsed >= 0 ? cursorParsed : 0,
        limit:
          typeof limitParsed === 'number' && Number.isFinite(limitParsed) && limitParsed > 0
            ? Math.min(limitParsed, 500)
            : undefined,
        sortBy: String(url.searchParams.get('sortBy') || 'newest').trim() || 'newest',
        groupBy: String(url.searchParams.get('groupBy') || 'none').trim() || 'none',
        backend: String(url.searchParams.get('backend') || 'auto').trim() || 'auto',
        includeFacets: url.searchParams.get('includeFacets') !== 'false',
        filters: {
          filterTypes: splitValues(url.searchParams.get('filterTypes')),
          types: splitValues(url.searchParams.get('types')),
          mediaKinds: splitValues(url.searchParams.get('mediaKinds')),
          sources: splitValues(url.searchParams.get('sources')),
          tags: splitValues(url.searchParams.get('tags')),
          grades: splitValues(url.searchParams.get('grades')),
          schemas: splitValues(url.searchParams.get('schemas')),
          validationStates: splitValues(url.searchParams.get('validationStates')),
          contentProfile: url.searchParams.get('contentProfile') === 'complete' ? 'complete' : 'all',
        },
      };

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.cardLibrarySearch !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          const payload = ${JSON.stringify(payload)};
          try {
            const res = await api.cardLibrarySearch(payload);
            return { ok: true, payload, res };
          } catch (err) {
            return { ok: false, payload, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        4000,
      );
      sendJson(res, 200, { ok: true, cardLibrarySearch: result });
      return;
    }

    if (url.pathname === '/v1/ipc/nexus-index-page') {
      const coreName = String(url.searchParams.get('coreName') || 'card-library').trim();
      if (!coreName) {
        sendJson(res, 200, { ok: true, result: null, error: 'coreName_required' });
        return;
      }
      if (coreName.length > 200) {
        sendJson(res, 200, { ok: true, result: null, error: 'coreName_too_long' });
        return;
      }

      const cursorRaw = url.searchParams.get('cursor');
      const limitRaw = url.searchParams.get('limit');
      const direction = String(url.searchParams.get('direction') || 'reverse').trim() || 'reverse';

      let cursor: number | undefined = undefined;
      if (typeof cursorRaw === 'string' && cursorRaw.trim().length > 0) {
        const parsed = Number.parseInt(cursorRaw, 10);
        if (!Number.isFinite(parsed) || parsed < 0) {
          sendJson(res, 200, { ok: true, result: null, error: 'cursor_invalid' });
          return;
        }
        cursor = parsed;
      } else if (direction !== 'reverse') {
        cursor = 0;
      }

      const limitParsed = typeof limitRaw === 'string' && limitRaw.trim().length > 0 ? Number.parseInt(limitRaw, 10) : null;
      const limit =
        typeof limitParsed === 'number' && Number.isFinite(limitParsed) && limitParsed > 0
          ? Math.min(limitParsed, 5000)
          : undefined;

      const payload: any = {
        coreName,
        direction,
      };
      if (typeof cursor === 'number') payload.cursor = cursor;
      if (typeof limit === 'number') payload.limit = limit;

      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          if (!api || typeof api.nexusIndexPage !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          const payload = ${JSON.stringify(payload)};
          try {
            const res = await api.nexusIndexPage(payload);
            return { ok: true, payload, res };
          } catch (err) {
            return { ok: false, payload, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        4000,
      );
      sendJson(res, 200, { ok: true, nexusIndexPage: result });
      return;
    }

    if (url.pathname === '/v1/ipc/card-rates-summary' || url.pathname === '/v1/ipc/card-rates-ledger') {
      const limitRaw = url.searchParams.get('limit');
      const includeRecords = url.pathname === '/v1/ipc/card-rates-ledger';
      const limitParsed = typeof limitRaw === 'string' && limitRaw.trim().length > 0 ? Number.parseInt(limitRaw, 10) : null;
      const limit =
        typeof limitParsed === 'number' && Number.isFinite(limitParsed) && limitParsed > 0
          ? Math.min(limitParsed, 5000)
          : undefined;

      const cardIds = String(url.searchParams.get('cardIds') || url.searchParams.get('cardId') || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .slice(0, 5000);

      const payload: any = {};
      if (typeof limit === 'number') payload.limit = limit;
      if (cardIds.length > 0) payload.cardIds = cardIds;
      if (includeRecords) payload.includeRecords = true;

      const methodName = includeRecords ? 'cardRatesLedger' : 'cardRatesSummary';
      const result = await evalInRenderer(
        win,
        `(async () => {
          const api = (window).electronAPI;
          const methodName = ${JSON.stringify(methodName)};
          if (!api || typeof api[methodName] !== 'function') return { ok: false, error: 'electron_api_unavailable' };
          const payload = ${JSON.stringify(payload)};
          try {
            const res = await api[methodName](payload);
            return { ok: true, payload, res };
          } catch (err) {
            return { ok: false, payload, error: String(err && err.message ? err.message : err) };
          }
        })()`,
        10000,
      );
      sendJson(res, 200, includeRecords ? { ok: true, cardRatesLedger: result } : { ok: true, cardRatesSummary: result });
      return;
    }

    if (url.pathname === '/v1/checks/cards-loaded') {
      const minRaw = url.searchParams.get('min');
      const min = minRaw ? Number.parseInt(minRaw, 10) : 120;
      const snapshot = await getRendererSnapshot(win);
      const count =
        snapshot &&
        snapshot.debugState &&
        snapshot.debugState.cardLibrary &&
        typeof snapshot.debugState.cardLibrary.cardsCount === 'number'
          ? snapshot.debugState.cardLibrary.cardsCount
          : null;

      if (typeof count !== 'number') {
        sendJson(res, 200, { ok: true, result: null, error: 'card_library_state_unavailable', renderer: snapshot });
        return;
      }

      sendJson(res, 200, { ok: true, min, count, result: count > min });
      return;
    }

    if (url.pathname === '/v1/checks/operator-panel-ready') {
      const requireSnapshotRaw = url.searchParams.get('requireSnapshot');
      const requireSnapshot = requireSnapshotRaw === '1' || requireSnapshotRaw === 'true';
      const snapshot = await getRendererSnapshot(win);
      const panel = snapshot && (snapshot as any).debugState && (snapshot as any).debugState.operatorRealityPanel
        ? (snapshot as any).debugState.operatorRealityPanel
        : null;

      const active = !!(panel && panel.active);
      const hasSnapshot = !!(panel && panel.snapshot);
      const ok = requireSnapshot ? (active && hasSnapshot) : active;

      sendJson(res, 200, {
        ok: true,
        requireSnapshot,
        active,
        hasSnapshot,
        result: ok,
        operatorRealityPanel: panel,
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  });

  const requestedPort =
    typeof options.port === 'number' && Number.isFinite(options.port) && options.port > 0 ? options.port : 0;

  const listenOn = (port: number) =>
    new Promise<void>((resolve, reject) => {
      const onError = (err: any) => {
        server.removeListener('listening', onListening);
        reject(err);
      };

      const onListening = () => {
        server.removeListener('error', onError);
        resolve();
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, host);
    });

  try {
    await listenOn(requestedPort);
  } catch (err: any) {
    if (err?.code === 'EADDRINUSE' && requestedPort !== 0) {
      await listenOn(0);
    } else {
      throw err;
    }
  }

  const address = server.address();
  const port = typeof address === 'object' && address && typeof address.port === 'number' ? address.port : requestedPort;
  const baseUrl = `http://${host}:${port}`;

  return {
    port,
    token,
    baseUrl,
    close: () =>
      new Promise<void>((resolve) => {
        try {
          server.close(() => resolve());
        } catch {
          resolve();
        }
      }),
  };
}
