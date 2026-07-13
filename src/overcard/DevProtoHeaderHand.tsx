import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { OvercardConnectionStatus, OvercardHand } from '@hapa/overcard/react';
import { canonicalOvercardAdapter } from './canonicalAdapter';

export function DevProtoHeaderHand() {
  const navigate = useNavigate();
  const [dockTarget, setDockTarget] = useState<HTMLElement | null>(null);
  const openManager = (intent: { kind: 'hand' | 'deck' | 'set' }) => {
    if (intent.kind === 'deck') navigate('/cards');
    if (intent.kind === 'set') navigate('/formations');
  };
  return (
    <div ref={setDockTarget} className="devproto-header-hand" data-overcard-dock-target="devproto-header">
      <OvercardHand
        surfaceId="hapa-dev-proto"
        operatorId="local-operator"
        defaultPresentationMode="docked-minified"
        dockTarget={dockTarget}
        onOpenManager={openManager}
        onOpenLibrary={() => navigate('/cards')}
      />
      <OvercardConnectionStatus adapter={canonicalOvercardAdapter} className="devproto-header-hand__connection" />
    </div>
  );
}
