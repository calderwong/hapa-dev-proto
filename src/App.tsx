// import React from 'react';
import { HashRouter as Router, Routes, Route } from 'react-router-dom';
import { useEffect } from 'react';
import Layout from './components/Layout';
import { HandProvider } from './contexts/HandContext';
import { DragCanvasProvider } from './contexts/DragCanvasContext';
import { NavigationHistoryProvider } from './contexts/NavigationHistoryContext';
import Chat from './pages/Chat';
import Settings from './pages/Settings';
import { initFirebase, validateFirebaseConfigJson } from './firebase';
// import { ToastProvider } from './context/ToastContext'; // Temporarily disabled - causes white screen

import P2P from './pages/P2P';
import Admin from './pages/Admin';
import LocalLlama from './pages/LocalLlama';
import LocalVision from './pages/LocalVision';
import Archives from './pages/Archives';
import Revid from './pages/Revid';
import RevidMedia from './pages/RevidMedia';
import CardLibrary from './pages/CardLibrary';
import Forge from './pages/Forge';
import ThorsHamma from './pages/ThorsHamma';
import Prototypes from './pages/Prototypes';

import WormholeAstro from './pages/WormholeAstro';
import Wiki from './pages/Wiki';
import Profile from './pages/Profile';
import Pets from './pages/Pets';
import CampRefactor from './pages/CampRefactor';
import Pipeline from './pages/Pipeline';
import Mermaid from './pages/Mermaid';
import FlowForger from './pages/FlowForger';
import NodeFlows from './pages/NodeFlows';
import Nexus from './pages/Nexus';
import OperatorRealityPanel from './pages/OperatorRealityPanel';
import MasterDashboard from './pages/MasterDashboard';
import AtlasDashboard from './pages/AtlasDashboard';
import HapaCardQuest from './pages/HapaCardQuest';

function App() {
  useEffect(() => {
    const init = async () => {
      if (window.electronAPI) {
        const settings = await window.electronAPI.getSettings();
        if (settings.firebaseConfig) {
          const parsed = validateFirebaseConfigJson(settings.firebaseConfig);
          if (parsed.ok) initFirebase(settings.firebaseConfig);
        }
      }
    };
    init();
  }, []);

  return (
    <>
      {/* Hidden Stencil warmup - forces lazy-loaded components to fully initialize */}
      <div className="stencil-warmup" aria-hidden="true">
        <rux-icon icon="check"></rux-icon>
        <rux-status status="normal"></rux-status>
      </div>

      <HandProvider>
        <DragCanvasProvider>
          <Router>
            <NavigationHistoryProvider>
              <Routes>
                <Route path="/" element={<Layout />}>
                  <Route index element={<Chat />} />
                  <Route path="archives" element={<Archives />} />
                  <Route path="p2p" element={<P2P />} />
                  <Route path="settings" element={<Settings />} />
                  <Route path="admin" element={<Admin />} />
                  <Route path="master" element={<MasterDashboard />} />
                  <Route path="atlas" element={<AtlasDashboard />} />
                  <Route path="hapa-card-quest" element={<HapaCardQuest />} />
                  <Route path="local-llama" element={<LocalLlama />} />
                  <Route path="local-vision" element={<LocalVision />} />
                  <Route path="revid" element={<Revid />} />
                  <Route path="revid-media" element={<RevidMedia />} />
                  <Route path="cards" element={<CardLibrary />} />
                  <Route path="nexus" element={<Nexus />} />
                  <Route path="forge" element={<Forge />} />
                  <Route path="wormhole" element={<WormholeAstro />} />
                  <Route path="wiki" element={<Wiki />} />
                  <Route path="profile" element={<Profile />} />
                  <Route path="operator" element={<OperatorRealityPanel />} />
                  <Route path="pets" element={<Pets />} />
                  <Route path="camp" element={<CampRefactor />} />
                  <Route path="pipeline" element={<Pipeline />} />
                  <Route path="mermaid" element={<Mermaid />} />
                  <Route path="node-flows" element={<NodeFlows />} />
                  <Route path="flow" element={<FlowForger />} />
                  <Route path="thors-hamma" element={<ThorsHamma />} />
                  <Route path="prototypes" element={<Prototypes />} />
                </Route>
              </Routes>
            </NavigationHistoryProvider>
          </Router>
        </DragCanvasProvider>
      </HandProvider>
    </>
  );
}

export default App;
