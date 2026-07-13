import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { setupAstro } from './astro/setupAstro'
import { OvercardProvider } from '@hapa/overcard/react'
import '@hapa/overcard/styles.css'
import {
  blockedBridgeStartupStatus,
  canonicalOvercardAdapter,
  configureDevProtoOvercardAdapter,
} from './overcard/canonicalAdapter'
import { DevProtoOvercardMigration } from './overcard/devProtoMigration'
import SystemStatusBar from './components/SystemStatusBar'
import { devProtoOvercardRenderers } from './overcard/renderers'

async function init() {
  try {
    const startupStatusReader = window.electronAPI?.overcardGetStartupStatus;
    if (typeof startupStatusReader === 'function') {
      try {
        const startupStatus = await startupStatusReader();
        const credentialReader = window.electronAPI?.overcardGetOpaqueRendererCredential;
        const opaqueRendererCredential = startupStatus.allowed && typeof credentialReader === 'function'
          ? await credentialReader()
          : null;
        configureDevProtoOvercardAdapter(startupStatus, {
          token: opaqueRendererCredential || undefined,
        });
      } catch (error) {
        configureDevProtoOvercardAdapter(blockedBridgeStartupStatus(
          `Dev Proto could not verify Shared Hand startup safety: ${error instanceof Error ? error.message : String(error)}`,
        ));
      }
    }
    await setupAstro();
    console.log('[main] Rendering React');

    // Tell Electron main process that the renderer is ready to be shown.
    // We deliberately signal before/around React mount so the user sees the app as soon as
    // the renderer is responsive (and the rest can hydrate in the background).
    try {
      (window as any).electronAPI?.bootRendererReady?.();
    } catch {
      // ignore
    }
    
    createRoot(document.getElementById('root')!).render(
      <div className="grid h-full min-h-0 grid-rows-[28px_minmax(0,1fr)]" data-hapa-runtime-shell="true">
        <SystemStatusBar />
        <div className="min-h-0 overflow-hidden">
          <OvercardProvider
            adapter={canonicalOvercardAdapter}
            renderers={devProtoOvercardRenderers}
            theme={{ accent: '#22d3ee', surface: '#050a14', text: '#e6fbff' }}
          >
            <DevProtoOvercardMigration />
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
          </OvercardProvider>
        </div>
      </div>
    );
  } catch (err) {
    console.error('[main] Failed to initialize:', err);
  }
}

init();
