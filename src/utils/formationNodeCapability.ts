export function describeFormationNode(node: any) {
  const capabilities = Array.isArray(node?.capabilities) ? node.capabilities : [];
  const installed = capabilities.includes('placement-sdk-v1') && capabilities.includes('formation-manifest-v1');
  const running = node?.availability === 'online'; const trusted = node?.trust === 'trusted' || node?.trust === 'self'; const compatible = node?.compatible === true && installed;
  const state = !installed ? 'not installed' : !running ? node?.availability || 'offline' : !compatible ? 'incompatible' : !trusted ? 'trust required' : 'host ready';
  return { installed, running, trusted, compatible, authorized: false, state, canHost: installed && running && compatible, canActivate: installed && running && compatible && trusted, explanation: installed && running && compatible && trusted ? 'Compatible and trusted; activation still requires explicit authorization.' : `Cannot host Formation: ${state}.` };
}
