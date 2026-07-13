#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const DEFAULT_OUT_DIR = 'artifacts/card-library-visual-qa';
const DEFAULT_CARD_COUNT = 1200;
const PERFORMANCE_BUDGETS = {
  firstLoadMs: 1000,
  searchMs: 150,
  facetMs: 150,
  groupMs: 150,
  inspectorMs: 180,
  fallbackMs: 150,
  emptyMs: 150,
  scrollMs: 180,
};

const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (!arg.startsWith('--')) continue;
  const key = arg.slice(2);
  const next = process.argv[i + 1];
  if (next && !next.startsWith('--')) {
    args.set(key, next);
    i += 1;
  } else {
    args.set(key, 'true');
  }
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function buildCardLibraryVisualQaFixtureCards(count = DEFAULT_CARD_COUNT) {
  const types = [
    ['avatar-card', 'Avatar Card'],
    ['tarot-card', 'Tarot Card'],
    ['protocol-card', 'Protocol Card'],
    ['memory-card', 'Memory Card'],
    ['media-card', 'Media Card'],
    ['flow-card', 'Flow Card'],
    ['ability-card', 'Ability Card'],
  ];
  const grades = ['Legendary', 'Rare', 'Uncommon', 'Common', 'Needs Review'];
  const sources = ['avatar-builder', 'second-brain', 'hapa-dev-proto', 'overwind-import', 'worldbuilding-wiki'];
  const mediaKinds = ['image', 'video', 'message', 'audio'];
  const schemaVersions = ['hapa.avatar-card.v1', 'hapa.tarot-card.v1', 'hapa.protocol-card.v1', 'hapa.master-card.v2'];
  const validationStates = ['valid-foundation', 'needs-review', 'schema-warning'];
  const tagPool = ['avatar-builder', 'tarot', 'bridge', 'graded', 'overwind', 'redis-hot', 'operator', 'provenance'];

  return Array.from({ length: count }, (_, index) => {
    const [masterTypeId, masterTypeName] = types[index % types.length];
    const grade = grades[index % grades.length];
    const source = sources[index % sources.length];
    const mediaKind = mediaKinds[index % mediaKinds.length];
    const family = masterTypeName.replace(/\s+Card$/i, '');
    const tags = [
      source,
      slugify(masterTypeName),
      tagPool[index % tagPool.length],
      tagPool[(index + 3) % tagPool.length],
      grade.toLowerCase().replace(/\s+/g, '-'),
    ];

    return {
      cardId: `qa-card-${String(index).padStart(4, '0')}`,
      name: `${family} ${index} Ledger ${String(index % 97).padStart(2, '0')}`,
      masterTypeId,
      masterTypeName,
      tags: Array.from(new Set(tags)),
      qualityGrade: grade,
      sourceGroups: [source],
      mediaKind,
      schemaVersions: [schemaVersions[index % schemaVersions.length]],
      validationState: validationStates[index % validationStates.length],
      relationshipClasses: index % 3 === 0 ? ['cast', 'tarot-deck'] : index % 3 === 1 ? ['derived-from'] : ['mentions'],
      thumbnailHue: (index * 37) % 360,
      provenance: {
        ledger: source,
        digest: `sha256:${String(index * 7919).padStart(8, '0')}`,
        importedAt: `2026-06-${String((index % 28) + 1).padStart(2, '0')}T12:00:00.000Z`,
      },
    };
  });
}

export function buildCardLibraryVisualQaHtml(cards = buildCardLibraryVisualQaFixtureCards()) {
  const cardsJson = JSON.stringify(cards);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Card Library Visual QA Fixture</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b1020;
      --panel: #121a2b;
      --panel-2: #18243a;
      --line: #2b3e5e;
      --text: #eef5ff;
      --muted: #9fb1ca;
      --cyan: #4bd6d1;
      --green: #8cd867;
      --amber: #ffc861;
      --pink: #ff6fab;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      overflow: hidden;
      background: var(--bg);
      color: var(--text);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      letter-spacing: 0;
    }
    button, input, select {
      font: inherit;
      letter-spacing: 0;
    }
    .shell {
      display: grid;
      grid-template-rows: auto auto 1fr;
      gap: 10px;
      height: 100vh;
      padding: 14px;
    }
    .topbar, .controls, .facets, .results, .inspector {
      border: 1px solid var(--line);
      background: color-mix(in srgb, var(--panel) 92%, black);
      border-radius: 8px;
    }
    .topbar {
      display: grid;
      grid-template-columns: minmax(220px, 1fr) auto auto;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
    }
    h1 {
      margin: 0;
      font-size: 18px;
      line-height: 1.15;
      font-weight: 750;
    }
    .subtle {
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
    }
    .metric, .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 28px;
      padding: 4px 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      color: var(--text);
      background: #0d1526;
      white-space: normal;
      text-align: center;
      font-size: 12px;
    }
    .badge[data-mode="fallback"] {
      border-color: color-mix(in srgb, var(--amber) 70%, var(--line));
      color: var(--amber);
    }
    .controls {
      display: grid;
      grid-template-columns: minmax(180px, 2fr) repeat(2, minmax(108px, auto)) minmax(140px, auto);
      gap: 10px;
      padding: 10px;
      align-items: center;
    }
    .search {
      width: 100%;
      min-height: 40px;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: #09111f;
      color: var(--text);
      padding: 8px 12px;
      outline: none;
    }
    .search:focus, button:focus-visible, select:focus-visible {
      outline: 2px solid var(--cyan);
      outline-offset: 2px;
    }
    .control-button, .chip, .tab {
      min-height: 36px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: #0f1829;
      color: var(--text);
      padding: 7px 10px;
      cursor: pointer;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .control-button:hover, .chip:hover, .tab:hover {
      border-color: var(--cyan);
    }
    .group-select {
      width: 100%;
      min-height: 36px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: #0f1829;
      color: var(--text);
      padding: 7px 10px;
    }
    .layout {
      min-height: 0;
      display: grid;
      grid-template-columns: 250px minmax(420px, 1fr) 340px;
      gap: 10px;
    }
    .facets, .results, .inspector {
      min-height: 0;
      padding: 12px;
    }
    .facets {
      overflow: auto;
    }
    .facet-title {
      margin: 0 0 8px;
      color: var(--muted);
      font-size: 11px;
      text-transform: uppercase;
      font-weight: 750;
    }
    .chip-stack {
      display: grid;
      gap: 8px;
      margin-bottom: 14px;
    }
    .chip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      text-align: left;
    }
    .chip[aria-pressed="true"] {
      border-color: var(--green);
      color: var(--green);
      background: #132316;
    }
    .results {
      display: grid;
      grid-template-rows: auto auto 1fr;
      gap: 10px;
      overflow: hidden;
    }
    .group-summary {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      min-height: 30px;
      align-items: center;
    }
    .group-pill {
      border: 1px solid #3c5276;
      border-radius: 999px;
      padding: 4px 8px;
      font-size: 11px;
      color: #d8e6ff;
      background: #0e182a;
    }
    .scrollport {
      overflow: auto;
      min-height: 0;
      border: 1px solid #223653;
      border-radius: 8px;
      background: #09101d;
      contain: strict;
    }
    .card-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
      padding: 10px;
    }
    .card {
      display: grid;
      grid-template-rows: 84px auto auto;
      gap: 7px;
      min-height: 188px;
      width: 100%;
      border: 1px solid #314a6d;
      border-radius: 8px;
      background: #111b2d;
      color: var(--text);
      padding: 8px;
      text-align: left;
      cursor: pointer;
      overflow: hidden;
    }
    .card[aria-selected="true"] {
      border-color: var(--pink);
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--pink) 50%, transparent);
    }
    .thumb {
      width: 100%;
      min-height: 84px;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.14);
      background-color: #1e2b3f;
      background-size: cover;
    }
    .card-title {
      min-height: 36px;
      overflow: hidden;
      color: #f6fbff;
      font-size: 13px;
      font-weight: 740;
      line-height: 1.25;
    }
    .card-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      color: var(--muted);
      font-size: 10px;
      line-height: 1.2;
    }
    .tiny {
      border: 1px solid #40587f;
      border-radius: 999px;
      padding: 2px 5px;
      background: #0e1829;
      color: #cbd8ea;
    }
    .inspector {
      display: grid;
      grid-template-rows: auto auto 1fr;
      gap: 10px;
      overflow: hidden;
    }
    .inspector[hidden] {
      display: none;
    }
    .tab-row {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .tab[aria-selected="true"] {
      border-color: var(--cyan);
      color: var(--cyan);
    }
    .inspector-body {
      overflow: auto;
      border: 1px solid #263954;
      border-radius: 8px;
      padding: 10px;
      background: #0d1627;
    }
    .kv {
      display: grid;
      grid-template-columns: 98px 1fr;
      gap: 8px;
      margin: 0 0 8px;
      font-size: 12px;
      line-height: 1.35;
    }
    .kv b {
      color: var(--muted);
      font-weight: 650;
    }
    .empty {
      display: grid;
      place-items: center;
      min-height: 260px;
      padding: 24px;
      color: var(--muted);
      text-align: center;
    }
    @media (max-width: 900px) {
      body { overflow: auto; }
      .shell { height: auto; min-height: 100vh; }
      .topbar, .controls, .layout {
        grid-template-columns: 1fr;
      }
      .scrollport {
        min-height: 420px;
      }
      .inspector {
        min-height: 360px;
      }
    }
  </style>
</head>
<body>
  <main class="shell" data-testid="card-library-visual-fixture">
    <header class="topbar" data-zone-check="topbar">
      <div>
        <h1>Card Library Master Ledger QA</h1>
        <div class="subtle">Deterministic fixture for search, facets, groups, inspector, fallback, empty state, and virtual scroll.</div>
      </div>
      <div class="metric" data-testid="row-count" data-qa-check="no-clip">0 cards</div>
      <div class="badge" data-testid="backend-banner" data-qa-check="no-clip">Overwind hot path</div>
    </header>

    <section class="controls" data-zone-check="controls">
      <input class="search" data-testid="search-input" data-qa-check="no-clip" type="search" placeholder="Search card title, type, tag, schema, grade..." />
      <button class="control-button" data-testid="backend-fallback-toggle" data-qa-check="no-clip" type="button">Simulate Backend Fallback</button>
      <button class="control-button" data-testid="clear-filters" data-qa-check="no-clip" type="button">Clear Filters</button>
      <select class="group-select" data-testid="group-select" data-qa-check="no-clip" aria-label="Group cards">
        <option value="none">Group: None</option>
        <option value="type">Group: Type</option>
        <option value="source">Group: Source</option>
        <option value="tag">Group: Tag</option>
        <option value="grade">Group: Grade</option>
        <option value="schema">Group: Schema</option>
      </select>
    </section>

    <section class="layout">
      <aside class="facets" data-zone-check="facets">
        <p class="facet-title">Type</p>
        <div class="chip-stack">
          <button class="chip" data-testid="facet-type-avatar-card" data-facet-type="avatar-card" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Avatar Card</span><span>type</span></button>
          <button class="chip" data-testid="facet-type-tarot-card" data-facet-type="tarot-card" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Tarot Card</span><span>type</span></button>
          <button class="chip" data-testid="facet-type-protocol-card" data-facet-type="protocol-card" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Protocol Card</span><span>type</span></button>
        </div>
        <p class="facet-title">Tag</p>
        <div class="chip-stack">
          <button class="chip" data-testid="facet-tag-avatar-builder" data-facet-tag="avatar-builder" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Avatar Builder</span><span>tag</span></button>
          <button class="chip" data-testid="facet-tag-overwind" data-facet-tag="overwind" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Overwind</span><span>tag</span></button>
          <button class="chip" data-testid="facet-tag-provenance" data-facet-tag="provenance" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Provenance</span><span>tag</span></button>
        </div>
        <p class="facet-title">Grade</p>
        <div class="chip-stack">
          <button class="chip" data-testid="facet-grade-legendary" data-facet-grade="Legendary" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Legendary</span><span>grade</span></button>
          <button class="chip" data-testid="facet-grade-rare" data-facet-grade="Rare" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Rare</span><span>grade</span></button>
          <button class="chip" data-testid="facet-grade-needs-review" data-facet-grade="Needs Review" data-qa-check="no-clip" aria-pressed="false" type="button"><span>Needs Review</span><span>grade</span></button>
        </div>
      </aside>

      <section class="results" data-zone-check="results">
        <div class="subtle" data-testid="scenario-label">Ready</div>
        <div class="group-summary" data-testid="group-summary"></div>
        <div class="scrollport" data-testid="result-scroll">
          <div data-testid="top-spacer"></div>
          <div class="card-grid" data-testid="card-grid"></div>
          <div data-testid="bottom-spacer"></div>
        </div>
      </section>

      <aside class="inspector" data-zone-check="inspector" data-testid="inspector-panel" hidden>
        <div>
          <strong data-testid="inspector-title">No card selected</strong>
          <div class="subtle" data-testid="inspector-subtitle">Select a card to inspect provenance.</div>
        </div>
        <div class="tab-row">
          <button class="tab" data-testid="inspector-tab-overview" data-inspector-tab="overview" data-qa-check="no-clip" aria-selected="true" type="button">Overview</button>
          <button class="tab" data-testid="inspector-tab-provenance" data-inspector-tab="provenance" data-qa-check="no-clip" aria-selected="false" type="button">Provenance</button>
          <button class="tab" data-testid="inspector-tab-raw" data-inspector-tab="raw" data-qa-check="no-clip" aria-selected="false" type="button">Raw JSON</button>
        </div>
        <div class="inspector-body" data-testid="inspector-body"></div>
      </aside>
    </section>
  </main>

  <script>
    const allCards = ${cardsJson};
    const ROW_HEIGHT = 210;
    const WINDOW_SIZE = 96;
    const state = {
      query: '',
      typeFacets: new Set(),
      tagFacets: new Set(),
      gradeFacets: new Set(),
      groupBy: 'none',
      backend: 'overwind-elasticsearch-redis-sql',
      selectedId: null,
      inspectorTab: 'overview',
    };
    const $ = (selector) => document.querySelector(selector);
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
    const normalize = (value) => String(value || '').toLowerCase();
    const scrollport = $('[data-testid="result-scroll"]');
    const grid = $('[data-testid="card-grid"]');
    const topSpacer = $('[data-testid="top-spacer"]');
    const bottomSpacer = $('[data-testid="bottom-spacer"]');

    function cardHaystack(card) {
      return normalize([
        card.cardId,
        card.name,
        card.masterTypeName,
        card.qualityGrade,
        card.mediaKind,
        card.validationState,
        ...(card.tags || []),
        ...(card.sourceGroups || []),
        ...(card.schemaVersions || []),
      ].join(' '));
    }

    function filteredCards() {
      const query = normalize(state.query).trim();
      return allCards.filter((card) => {
        if (query && !cardHaystack(card).includes(query)) return false;
        if (state.typeFacets.size && !state.typeFacets.has(card.masterTypeId)) return false;
        if (state.gradeFacets.size && !state.gradeFacets.has(card.qualityGrade)) return false;
        if (state.tagFacets.size && !(card.tags || []).some((tag) => state.tagFacets.has(tag))) return false;
        return true;
      });
    }

    function groupValue(card) {
      if (state.groupBy === 'type') return card.masterTypeName;
      if (state.groupBy === 'source') return (card.sourceGroups || [])[0] || 'unknown-source';
      if (state.groupBy === 'tag') return (card.tags || [])[0] || 'untagged';
      if (state.groupBy === 'grade') return card.qualityGrade || 'Ungraded';
      if (state.groupBy === 'schema') return (card.schemaVersions || [])[0] || 'schema-missing';
      return 'Library';
    }

    function buildGroups(cards) {
      if (state.groupBy === 'none') return [];
      const counts = new Map();
      for (const card of cards) {
        const value = groupValue(card);
        counts.set(value, (counts.get(value) || 0) + 1);
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 10)
        .map(([label, count]) => ({ label, count }));
    }

    function updateFacetButtons() {
      document.querySelectorAll('[data-facet-type]').forEach((button) => {
        button.setAttribute('aria-pressed', state.typeFacets.has(button.dataset.facetType) ? 'true' : 'false');
      });
      document.querySelectorAll('[data-facet-tag]').forEach((button) => {
        button.setAttribute('aria-pressed', state.tagFacets.has(button.dataset.facetTag) ? 'true' : 'false');
      });
      document.querySelectorAll('[data-facet-grade]').forEach((button) => {
        button.setAttribute('aria-pressed', state.gradeFacets.has(button.dataset.facetGrade) ? 'true' : 'false');
      });
    }

    function renderInspector() {
      const inspector = $('[data-testid="inspector-panel"]');
      const card = allCards.find((item) => item.cardId === state.selectedId);
      inspector.hidden = !card;
      if (!card) return;
      $('[data-testid="inspector-title"]').textContent = card.name;
      $('[data-testid="inspector-subtitle"]').textContent = card.masterTypeName + ' / ' + card.qualityGrade;
      document.querySelectorAll('[data-inspector-tab]').forEach((button) => {
        button.setAttribute('aria-selected', button.dataset.inspectorTab === state.inspectorTab ? 'true' : 'false');
      });
      const body = $('[data-testid="inspector-body"]');
      if (state.inspectorTab === 'provenance') {
        body.innerHTML = [
          ['Source', (card.sourceGroups || []).join(', ')],
          ['Digest', card.provenance.digest],
          ['Imported', card.provenance.importedAt],
          ['Schema', (card.schemaVersions || []).join(', ')],
          ['Relations', (card.relationshipClasses || []).join(', ')],
          ['Validation', card.validationState],
        ].map(([key, value]) => '<div class="kv"><b>' + escapeHtml(key) + '</b><span>' + escapeHtml(value) + '</span></div>').join('');
      } else if (state.inspectorTab === 'raw') {
        body.innerHTML = '<pre class="subtle">' + escapeHtml(JSON.stringify(card, null, 2)) + '</pre>';
      } else {
        body.innerHTML = [
          ['Type', card.masterTypeName],
          ['Grade', card.qualityGrade],
          ['Media', card.mediaKind],
          ['Tags', (card.tags || []).join(', ')],
        ].map(([key, value]) => '<div class="kv"><b>' + escapeHtml(key) + '</b><span>' + escapeHtml(value) + '</span></div>').join('');
      }
    }

    function renderCards(cards) {
      const columns = Math.max(1, Math.floor((scrollport.clientWidth || 600) / 170));
      const totalRows = Math.max(1, Math.ceil(cards.length / columns));
      const startRow = cards.length ? Math.min(Math.floor(scrollport.scrollTop / ROW_HEIGHT), totalRows - 1) : 0;
      const startIndex = startRow * columns;
      const endIndex = Math.min(cards.length, startIndex + WINDOW_SIZE);
      const slice = cards.slice(startIndex, endIndex);
      topSpacer.style.height = String(startRow * ROW_HEIGHT) + 'px';
      const shownRows = Math.ceil(slice.length / columns);
      bottomSpacer.style.height = String(Math.max(0, totalRows - startRow - shownRows) * ROW_HEIGHT) + 'px';

      if (!cards.length) {
        grid.innerHTML = '<div class="empty" data-testid="empty-state">No cards match the current search and facet set.</div>';
        return { columns, totalRows, renderedCards: 0, startIndex };
      }

      grid.innerHTML = slice.map((card, localIndex) => {
        const hue = Number(card.thumbnailHue || 0);
        const bg = 'linear-gradient(135deg, hsl(' + hue + ' 70% 44%), hsl(' + ((hue + 62) % 360) + ' 74% 34%) 52%, hsl(' + ((hue + 146) % 360) + ' 68% 46%))';
        const selected = card.cardId === state.selectedId ? 'true' : 'false';
        const tabIndex = localIndex < 8 ? '0' : '-1';
        return '<button class="card" data-card="' + escapeHtml(card.cardId) + '" data-testid="card-' + escapeHtml(card.cardId) + '" aria-selected="' + selected + '" tabindex="' + tabIndex + '" type="button">' +
          '<div class="thumb" data-testid="thumb" style="background-image: ' + bg + '"></div>' +
          '<div class="card-title" data-qa-check="no-clip">' + escapeHtml(card.name) + '</div>' +
          '<div class="card-meta">' +
          '<span class="tiny">' + escapeHtml(card.masterTypeName) + '</span>' +
          '<span class="tiny">' + escapeHtml(card.qualityGrade) + '</span>' +
          '<span class="tiny">' + escapeHtml((card.sourceGroups || [])[0]) + '</span>' +
          '</div>' +
        '</button>';
      }).join('');
      document.querySelectorAll('[data-card]').forEach((button) => {
        button.addEventListener('click', () => {
          state.selectedId = button.dataset.card;
          state.inspectorTab = 'overview';
          render();
        });
      });
      return { columns, totalRows, renderedCards: slice.length, startIndex };
    }

    function render() {
      const startedAt = performance.now();
      const cards = filteredCards();
      const groups = buildGroups(cards);
      updateFacetButtons();

      $('[data-testid="row-count"]').textContent = cards.length.toLocaleString() + ' cards';
      const backend = $('[data-testid="backend-banner"]');
      backend.textContent = state.backend === 'overwind-elasticsearch-redis-sql' ? 'Overwind ES/Redis/SQL hot path' : 'Local SQLite fallback active';
      backend.dataset.mode = state.backend === 'overwind-elasticsearch-redis-sql' ? 'hot' : 'fallback';
      $('[data-testid="scenario-label"]').textContent = state.query || state.typeFacets.size || state.tagFacets.size || state.gradeFacets.size
        ? 'Filtered master-ledger view'
        : 'All master-ledger cards';
      $('[data-testid="group-summary"]').innerHTML = groups.length
        ? groups.map((group) => '<span class="group-pill" data-qa-check="no-clip">' + escapeHtml(group.label) + ' (' + group.count + ')</span>').join('')
        : '<span class="subtle">No grouping active</span>';

      const viewport = renderCards(cards);
      renderInspector();

      window.__CARD_LIBRARY_QA_RENDER_ID__ = (window.__CARD_LIBRARY_QA_RENDER_ID__ || 0) + 1;
      window.__CARD_LIBRARY_QA_LAST_RENDER_MS__ = performance.now() - startedAt;
      window.__CARD_LIBRARY_QA_SUMMARY__ = {
        totalRows: cards.length,
        renderedCards: viewport.renderedCards,
        columns: viewport.columns,
        totalVirtualRows: viewport.totalRows,
        startIndex: viewport.startIndex,
        groupBy: state.groupBy,
        groupCount: groups.length,
        selectedId: state.selectedId,
        inspectorTab: state.inspectorTab,
        backend: state.backend,
        query: state.query,
        empty: cards.length === 0,
      };
      window.__CARD_LIBRARY_QA_READY__ = true;
    }

    let scrollQueued = false;
    scrollport.addEventListener('scroll', () => {
      if (scrollQueued) return;
      scrollQueued = true;
      requestAnimationFrame(() => {
        scrollQueued = false;
        render();
      });
    });
    $('[data-testid="search-input"]').addEventListener('input', (event) => {
      state.query = event.target.value;
      scrollport.scrollTop = 0;
      render();
    });
    $('[data-testid="backend-fallback-toggle"]').addEventListener('click', () => {
      state.backend = state.backend === 'overwind-elasticsearch-redis-sql' ? 'sqlite-local-fallback' : 'overwind-elasticsearch-redis-sql';
      render();
    });
    $('[data-testid="clear-filters"]').addEventListener('click', () => {
      state.query = '';
      state.typeFacets.clear();
      state.tagFacets.clear();
      state.gradeFacets.clear();
      state.groupBy = 'none';
      state.selectedId = null;
      $('[data-testid="search-input"]').value = '';
      $('[data-testid="group-select"]').value = 'none';
      scrollport.scrollTop = 0;
      render();
    });
    $('[data-testid="group-select"]').addEventListener('change', (event) => {
      state.groupBy = event.target.value;
      render();
    });
    document.querySelectorAll('[data-facet-type]').forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset.facetType;
        state.typeFacets.has(value) ? state.typeFacets.delete(value) : state.typeFacets.add(value);
        scrollport.scrollTop = 0;
        render();
      });
    });
    document.querySelectorAll('[data-facet-tag]').forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset.facetTag;
        state.tagFacets.has(value) ? state.tagFacets.delete(value) : state.tagFacets.add(value);
        scrollport.scrollTop = 0;
        render();
      });
    });
    document.querySelectorAll('[data-facet-grade]').forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset.facetGrade;
        state.gradeFacets.has(value) ? state.gradeFacets.delete(value) : state.gradeFacets.add(value);
        scrollport.scrollTop = 0;
        render();
      });
    });
    document.querySelectorAll('[data-inspector-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        state.inspectorTab = button.dataset.inspectorTab;
        render();
      });
    });

    render();
  </script>
</body>
</html>`;
}

export function summarizeCardLibraryVisualQaReport(report) {
  const timings = report?.timings || {};
  const budgets = report?.budgets || PERFORMANCE_BUDGETS;
  const budgetFailures = Object.entries(budgets)
    .filter(([key, budget]) => Number.isFinite(timings[key]) && timings[key] > budget)
    .map(([key, budget]) => ({ key, actualMs: timings[key], budgetMs: budget }));
  const focusOrder = Array.isArray(report?.focusOrder) ? report.focusOrder : [];
  return {
    ok: report?.ok === true && budgetFailures.length === 0,
    screenshotCount: Array.isArray(report?.screenshots) ? report.screenshots.length : 0,
    budgetFailures,
    focusCoversSearch: focusOrder.includes('search-input'),
    focusCoversFilters: focusOrder.some((id) => String(id).startsWith('facet-')),
    focusCoversCards: focusOrder.some((id) => String(id).startsWith('card-')),
    focusCoversInspector: focusOrder.some((id) => String(id).startsWith('inspector-tab-')),
    rowCounts: report?.rowCounts || {},
  };
}

async function launchBrowser(headed) {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const options = {
    headless: !headed,
    viewport: { width: 1440, height: 900 },
  };
  if (executablePath) return chromium.launch({ ...options, executablePath });
  try {
    return await chromium.launch({ ...options, channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome' });
  } catch {
    return chromium.launch(options);
  }
}

async function waitForNextRender(page, action) {
  const before = await page.evaluate(() => window.__CARD_LIBRARY_QA_RENDER_ID__ || 0);
  const started = Date.now();
  await action();
  await page.waitForFunction((renderId) => (window.__CARD_LIBRARY_QA_RENDER_ID__ || 0) > renderId, before, { timeout: 5000 });
  return Date.now() - started;
}

async function readSummary(page) {
  return page.evaluate(() => ({
    ...window.__CARD_LIBRARY_QA_SUMMARY__,
    lastRenderMs: window.__CARD_LIBRARY_QA_LAST_RENDER_MS__,
    renderId: window.__CARD_LIBRARY_QA_RENDER_ID__,
  }));
}

async function screenshotPage(page, outDir, filename) {
  const filePath = path.join(outDir, filename);
  await page.screenshot({ path: filePath, fullPage: true });
  return filePath;
}

function pixelStats(buffer) {
  const png = PNG.sync.read(buffer);
  let colorfulSamples = 0;
  let brightSamples = 0;
  let totalSamples = 0;
  const stride = 12;
  for (let i = 0; i < png.data.length; i += 4 * stride) {
    const r = png.data[i];
    const g = png.data[i + 1];
    const b = png.data[i + 2];
    const a = png.data[i + 3];
    if (a < 16) continue;
    totalSamples += 1;
    if (r + g + b > 100) brightSamples += 1;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 18) colorfulSamples += 1;
  }
  return { width: png.width, height: png.height, totalSamples, brightSamples, colorfulSamples };
}

async function thumbnailPixelChecks(page) {
  const boxes = await page.locator('[data-testid="thumb"]').evaluateAll((nodes) =>
    nodes.slice(0, 5).map((node, index) => {
      const rect = node.getBoundingClientRect();
      return {
        index,
        x: Math.max(0, rect.x),
        y: Math.max(0, rect.y),
        width: Math.max(1, Math.min(rect.width, 180)),
        height: Math.max(1, Math.min(rect.height, 100)),
      };
    }),
  );
  const checks = [];
  for (const box of boxes) {
    const buffer = await page.screenshot({ clip: box });
    const stats = pixelStats(buffer);
    assert(stats.colorfulSamples > 8, `thumbnail ${box.index} appears blank: ${JSON.stringify(stats)}`);
    checks.push({ ...box, stats });
  }
  assert(checks.length >= 3, 'expected at least three visible thumbnails for pixel checks');
  return checks;
}

async function layoutChecks(page, label) {
  const result = await page.evaluate(() => {
    const rectFor = (node) => {
      const rect = node.getBoundingClientRect();
      return {
        id: node.getAttribute('data-testid') || node.getAttribute('data-zone-check') || node.className || node.tagName,
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const zones = Array.from(document.querySelectorAll('[data-zone-check]'))
      .map(rectFor)
      .filter((rect) => rect.width > 1 && rect.height > 1);
    const overlaps = [];
    for (let i = 0; i < zones.length; i += 1) {
      for (let j = i + 1; j < zones.length; j += 1) {
        const overlapX = Math.max(0, Math.min(zones[i].right, zones[j].right) - Math.max(zones[i].left, zones[j].left));
        const overlapY = Math.max(0, Math.min(zones[i].bottom, zones[j].bottom) - Math.max(zones[i].top, zones[j].top));
        if (overlapX > 2 && overlapY > 2) overlaps.push({ a: zones[i].id, b: zones[j].id, overlapX, overlapY });
      }
    }
    const clipped = Array.from(document.querySelectorAll('[data-qa-check="no-clip"]'))
      .filter((node) => {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        return node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2;
      })
      .map((node) => ({
        id: node.getAttribute('data-testid') || node.textContent.trim().slice(0, 60),
        text: node.textContent.trim().slice(0, 80),
        clientWidth: node.clientWidth,
        scrollWidth: node.scrollWidth,
        clientHeight: node.clientHeight,
        scrollHeight: node.scrollHeight,
      }));
    const blankThumbnails = Array.from(document.querySelectorAll('[data-testid="thumb"]'))
      .slice(0, 24)
      .filter((node) => {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return rect.width < 20 || rect.height < 20 || style.backgroundImage === 'none';
      })
      .length;
    return { zones, overlaps, clipped, blankThumbnails };
  });
  assert(result.overlaps.length === 0, `${label}: layout zones overlap: ${JSON.stringify(result.overlaps)}`);
  assert(result.clipped.length === 0, `${label}: text is clipped: ${JSON.stringify(result.clipped)}`);
  assert(result.blankThumbnails === 0, `${label}: blank thumbnails detected`);
  return { label, ...result };
}

async function collectFocusOrder(page) {
  await page.locator('[data-testid="search-input"]').focus();
  const order = [];
  for (let i = 0; i < 28; i += 1) {
    const id = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active) return 'none';
      return active.getAttribute('data-testid') || active.getAttribute('aria-label') || active.tagName.toLowerCase();
    });
    if (!order.includes(id)) order.push(id);
    await page.keyboard.press('Tab');
  }
  assert(order.includes('search-input'), `focus order missed search: ${JSON.stringify(order)}`);
  assert(order.some((id) => id.startsWith('facet-')), `focus order missed facets: ${JSON.stringify(order)}`);
  assert(order.includes('group-select'), `focus order missed group select: ${JSON.stringify(order)}`);
  assert(order.some((id) => id.startsWith('card-')), `focus order missed cards: ${JSON.stringify(order)}`);
  assert(order.some((id) => id.startsWith('inspector-tab-')), `focus order missed inspector tabs: ${JSON.stringify(order)}`);
  return order;
}

async function runDesktopScenario(browser, htmlUrl, outDir) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const timings = {};
  const rowCounts = {};
  const screenshots = [];
  const checks = [];
  try {
    const started = Date.now();
    await page.goto(htmlUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__CARD_LIBRARY_QA_READY__ === true, null, { timeout: 5000 });
    timings.firstLoadMs = Date.now() - started;
    let summary = await readSummary(page);
    rowCounts.firstLoad = summary.totalRows;
    assert(summary.totalRows >= DEFAULT_CARD_COUNT, `first load row count too low: ${JSON.stringify(summary)}`);
    assert(summary.renderedCards > 0, `first load rendered no cards: ${JSON.stringify(summary)}`);
    checks.push(await layoutChecks(page, 'first-load'));
    const thumbs = await thumbnailPixelChecks(page);
    screenshots.push({ name: 'first-load', filePath: await screenshotPage(page, outDir, 'card-library-first-load.png') });

    timings.searchMs = await waitForNextRender(page, async () => {
      await page.locator('[data-testid="search-input"]').fill('avatar 42');
    });
    summary = await readSummary(page);
    rowCounts.search = summary.totalRows;
    assert(summary.totalRows > 0 && summary.totalRows < rowCounts.firstLoad, `search did not narrow rows: ${JSON.stringify(summary)}`);

    timings.facetMs = await waitForNextRender(page, async () => {
      await page.locator('[data-testid="facet-type-avatar-card"]').click();
    });
    summary = await readSummary(page);
    rowCounts.facet = summary.totalRows;
    assert(summary.totalRows > 0, `facet removed all rows unexpectedly: ${JSON.stringify(summary)}`);

    timings.groupMs = await waitForNextRender(page, async () => {
      await page.locator('[data-testid="group-select"]').selectOption('source');
    });
    summary = await readSummary(page);
    rowCounts.group = summary.totalRows;
    assert(summary.groupBy === 'source' && summary.groupCount > 0, `group mode not active: ${JSON.stringify(summary)}`);
    checks.push(await layoutChecks(page, 'search-facet-group'));
    screenshots.push({ name: 'search-facet-group', filePath: await screenshotPage(page, outDir, 'card-library-search-facet-group.png') });

    timings.inspectorMs = await waitForNextRender(page, async () => {
      await page.locator('[data-card]').first().click();
    });
    await waitForNextRender(page, async () => {
      await page.locator('[data-testid="inspector-tab-provenance"]').click();
    });
    summary = await readSummary(page);
    rowCounts.inspector = summary.totalRows;
    assert(summary.selectedId && summary.inspectorTab === 'provenance', `inspector did not open provenance: ${JSON.stringify(summary)}`);
    checks.push(await layoutChecks(page, 'inspector-provenance'));
    screenshots.push({ name: 'inspector-provenance', filePath: await screenshotPage(page, outDir, 'card-library-inspector-provenance.png') });

    timings.fallbackMs = await waitForNextRender(page, async () => {
      await page.locator('[data-testid="backend-fallback-toggle"]').click();
    });
    summary = await readSummary(page);
    assert(summary.backend === 'sqlite-local-fallback', `backend fallback not shown: ${JSON.stringify(summary)}`);

    timings.emptyMs = await waitForNextRender(page, async () => {
      await page.locator('[data-testid="search-input"]').fill('zzzz-no-card');
    });
    summary = await readSummary(page);
    rowCounts.empty = summary.totalRows;
    assert(summary.empty === true && summary.totalRows === 0, `empty state not reached: ${JSON.stringify(summary)}`);
    await page.waitForSelector('[data-testid="empty-state"]', { timeout: 2000 });
    checks.push(await layoutChecks(page, 'fallback-empty'));
    screenshots.push({ name: 'fallback-empty', filePath: await screenshotPage(page, outDir, 'card-library-fallback-empty.png') });

    await waitForNextRender(page, async () => {
      await page.locator('[data-testid="clear-filters"]').click();
    });
    timings.scrollMs = await waitForNextRender(page, async () => {
      await page.locator('[data-testid="result-scroll"]').evaluate((node) => {
        node.scrollTop = 6400;
        node.dispatchEvent(new Event('scroll'));
      });
    });
    summary = await readSummary(page);
    rowCounts.scrollTotal = summary.totalRows;
    rowCounts.scrollStartIndex = summary.startIndex;
    assert(summary.totalRows >= DEFAULT_CARD_COUNT && summary.startIndex > 0, `large-list scroll did not advance: ${JSON.stringify(summary)}`);
    checks.push(await layoutChecks(page, 'large-list-scroll'));
    screenshots.push({ name: 'large-list-scroll', filePath: await screenshotPage(page, outDir, 'card-library-large-list-scroll.png') });

    await waitForNextRender(page, async () => {
      await page.locator('[data-card]').first().click();
    });
    const focusOrder = await collectFocusOrder(page);

    return {
      timings,
      rowCounts,
      screenshots,
      checks,
      thumbnailPixelChecks: thumbs,
      focusOrder,
    };
  } finally {
    await page.close();
  }
}

async function runMobileLayoutScenario(browser, htmlUrl, outDir) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  try {
    await page.goto(htmlUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__CARD_LIBRARY_QA_READY__ === true, null, { timeout: 5000 });
    const checks = [await layoutChecks(page, 'mobile-first-load')];
    const screenshots = [{ name: 'mobile-first-load', filePath: await screenshotPage(page, outDir, 'card-library-mobile-first-load.png') }];
    return { checks, screenshots, summary: await readSummary(page) };
  } finally {
    await page.close();
  }
}

async function main() {
  const outDir = path.resolve(args.get('out') || process.env.CARD_LIBRARY_VISUAL_QA_OUT || DEFAULT_OUT_DIR);
  const cardCount = Number(args.get('cards') || process.env.CARD_LIBRARY_VISUAL_QA_CARDS || DEFAULT_CARD_COUNT);
  const headed = args.get('headed') === 'true' || process.env.CARD_LIBRARY_VISUAL_QA_HEADED === '1';
  await fs.mkdir(outDir, { recursive: true });

  const htmlPath = path.join(outDir, 'card-library-visual-fixture.html');
  const cards = buildCardLibraryVisualQaFixtureCards(Number.isFinite(cardCount) && cardCount > 0 ? cardCount : DEFAULT_CARD_COUNT);
  await fs.writeFile(htmlPath, buildCardLibraryVisualQaHtml(cards), 'utf8');
  const htmlUrl = pathToFileURL(htmlPath).href;
  const browser = await launchBrowser(headed);

  try {
    const desktop = await runDesktopScenario(browser, htmlUrl, outDir);
    const mobile = await runMobileLayoutScenario(browser, htmlUrl, outDir);
    const timings = desktop.timings;
    const budgetFailures = Object.entries(PERFORMANCE_BUDGETS)
      .filter(([key, budget]) => Number.isFinite(timings[key]) && timings[key] > budget)
      .map(([key, budget]) => ({ key, actualMs: timings[key], budgetMs: budget }));
    assert(budgetFailures.length === 0, `performance budgets exceeded: ${JSON.stringify(budgetFailures)}`);

    const report = {
      ok: true,
      generatedAt: new Date().toISOString(),
      deterministic: true,
      route: htmlUrl,
      outDir,
      fixture: {
        cardCount: cards.length,
        typeCount: new Set(cards.map((card) => card.masterTypeId)).size,
        tagCount: new Set(cards.flatMap((card) => card.tags || [])).size,
        gradeCount: new Set(cards.map((card) => card.qualityGrade)).size,
      },
      budgets: PERFORMANCE_BUDGETS,
      timings,
      rowCounts: desktop.rowCounts,
      focusOrder: desktop.focusOrder,
      checks: {
        desktopLayout: desktop.checks,
        mobileLayout: mobile.checks,
        thumbnailPixelChecks: desktop.thumbnailPixelChecks,
      },
      screenshots: [...desktop.screenshots, ...mobile.screenshots],
      mobileSummary: mobile.summary,
      summary: summarizeCardLibraryVisualQaReport({
        ok: true,
        timings,
        budgets: PERFORMANCE_BUDGETS,
        rowCounts: desktop.rowCounts,
        focusOrder: desktop.focusOrder,
        screenshots: [...desktop.screenshots, ...mobile.screenshots],
      }),
    };
    const reportPath = path.join(outDir, 'report.json');
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify({ ...report, reportPath }, null, 2));
  } finally {
    await browser.close();
  }
}

const mainModulePath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === mainModulePath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
