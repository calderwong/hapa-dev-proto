import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('the app shell fills the space below the fixed runtime status strip', () => {
  const renderer = read('../src/main.tsx');
  const layout = read('../src/components/Layout.tsx');

  assert.match(
    renderer,
    /grid h-full min-h-0 grid-rows-\[28px_minmax\(0,1fr\)\]/,
  );

  const shellMarker = layout.indexOf('data-ui-mode={uiMode}');
  assert.notEqual(shellMarker, -1, 'Layout should expose its UI mode on the app shell');
  const shellOpening = layout.slice(layout.lastIndexOf('<div', shellMarker), shellMarker + 80);
  assert.match(shellOpening, /className="[^"]*\bh-full\b[^"]*"/);
  assert.doesNotMatch(shellOpening, /\bh-screen\b/);
});

test('the native Hapa header preserves Hand, live-card, and profile ingress controls', () => {
  const layout = read('../src/components/Layout.tsx');
  const headerStart = layout.indexOf('<header data-hapa-app-header="true">');
  const headerEnd = layout.indexOf('</header>', headerStart);

  assert.notEqual(headerStart, -1, 'Layout should use the native Hapa app header');
  assert.notEqual(headerEnd, -1, 'native Hapa app header should be closed');
  assert.doesNotMatch(layout, /<rux-global-status-bar\b/);

  const header = layout.slice(headerStart, headerEnd + '</header>'.length);
  assert.match(header, /<DevProtoHeaderHand\s*\/>/);
  const handStart = header.indexOf('className="hapa-runtime-header__hand');
  const handEnd = header.indexOf('</section>', handStart);
  assert.doesNotMatch(header.slice(handStart, handEnd), /navigationLocked|pointerEvents/);
  assert.match(header, /<LiveCardHeaderControls\b/);
  assert.match(layout, /data-live-card-header-button="webcam"/);
  assert.match(layout, /data-live-card-header-button="phone"/);
  assert.match(layout, />\s*CAM\s*</);
  assert.match(layout, />\s*PHONE\s*</);

  const profileMarker = header.indexOf('data-profile-ingress="true"');
  assert.notEqual(profileMarker, -1, 'header should expose a stable profile ingress hook');
  const profileLink = header.slice(header.lastIndexOf('<Link', profileMarker), header.indexOf('</Link>', profileMarker));
  assert.match(profileLink, /to="\/profile"/);
  assert.match(profileLink, /data-profile-ingress="true"/);
});

test('live cards resolve the native Hapa header boundary', () => {
  const liveCards = read('../src/contexts/LiveCardsContext.tsx');

  assert.match(
    liveCards,
    /document\.querySelector\('\[data-hapa-app-header="true"\]'\)/,
  );
  assert.doesNotMatch(liveCards, /querySelector\('rux-global-status-bar'\)/);
});
