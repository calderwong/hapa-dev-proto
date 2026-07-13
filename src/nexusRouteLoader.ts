type NexusRouteModule = typeof import('./pages/Nexus');

type NexusPrefetchState = {
    status: 'idle' | 'loading' | 'loaded' | 'error';
    reason: string;
    startedAt: string;
    completedAt?: string;
    error?: string;
};

let nexusRoutePromise: Promise<NexusRouteModule> | null = null;
let idleTimer: number | null = null;

const setPrefetchState = (next: NexusPrefetchState) => {
    if (typeof window === 'undefined') return;
    (window as any).__HAPA_NEXUS_ROUTE_PREFETCH__ = next;
};

export const loadNexusRoute = (): Promise<NexusRouteModule> => {
    if (!nexusRoutePromise) {
        nexusRoutePromise = import('./pages/Nexus');
    }
    return nexusRoutePromise;
};

export const prefetchNexusRoute = (reason: string = 'manual'): Promise<NexusRouteModule> => {
    if (typeof window !== 'undefined') {
        const current = (window as any).__HAPA_NEXUS_ROUTE_PREFETCH__ as NexusPrefetchState | undefined;
        if (current?.status === 'loaded') return loadNexusRoute();
        setPrefetchState({
            status: 'loading',
            reason,
            startedAt: new Date().toISOString(),
        });
    }

    return loadNexusRoute()
        .then((mod) => {
            const previousState = typeof window !== 'undefined'
                ? ((window as any).__HAPA_NEXUS_ROUTE_PREFETCH__ as NexusPrefetchState | undefined)
                : undefined;
            setPrefetchState({
                status: 'loaded',
                reason,
                startedAt: previousState?.startedAt || new Date().toISOString(),
                completedAt: new Date().toISOString(),
            });
            return mod;
        })
        .catch((err) => {
            setPrefetchState({
                status: 'error',
                reason,
                startedAt: new Date().toISOString(),
                completedAt: new Date().toISOString(),
                error: err instanceof Error ? err.message : String(err),
            });
            throw err;
        });
};

export const scheduleIdleNexusPrefetch = (delayMs: number = 3000): (() => void) => {
    if (typeof window === 'undefined') return () => {};
    if (idleTimer !== null) return () => {};

    setPrefetchState({
        status: 'idle',
        reason: 'scheduled-idle',
        startedAt: new Date().toISOString(),
    });

    idleTimer = window.setTimeout(() => {
        idleTimer = null;
        const run = () => {
            void prefetchNexusRoute('idle');
        };
        const requestIdle = (window as any).requestIdleCallback;
        if (typeof requestIdle === 'function') {
            requestIdle(run, { timeout: 2500 });
        } else {
            run();
        }
    }, Math.max(0, delayMs));

    return () => {
        if (idleTimer !== null) {
            window.clearTimeout(idleTimer);
            idleTimer = null;
        }
    };
};
