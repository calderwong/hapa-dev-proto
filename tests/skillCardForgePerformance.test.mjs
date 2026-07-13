import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync(new URL('../src/pages/SkillCardForge.tsx', import.meta.url), 'utf8');

test('Skill Forge bounds the preview gallery while preserving canonical run totals', () => {
  assert.match(source, /const CARD_PAGE_SIZE = 36/);
  assert.match(source, /const visibleCards = useMemo\(\(\) => filteredCards\.slice\(cardPageStart, cardPageStart \+ CARD_PAGE_SIZE\)/);
  assert.match(source, /\{visibleCards\.map\(\(card\) => <SkillCardPreview/);
  assert.doesNotMatch(source, /\{run\.cards\.map\(\(card\) => <SkillCardPreview/);
  assert.match(source, />\{run\.cards\.length\}<\/div><div className="text-\[9px\] uppercase text-slate-500">Cards/);
});

test('Skill Forge previews avoid broad rerenders and eager image decoding', () => {
  assert.match(source, /const SkillCardPreview = memo\(/);
  assert.match(source, /const selectPreview = useCallback\(\(cardId: string\) => setActiveCardId\(cardId\), \[\]\)/);
  assert.match(source, /onSelect=\{selectPreview\}/);
  assert.ok((source.match(/loading="lazy"/g) || []).length >= 2);
  assert.ok((source.match(/decoding="async"/g) || []).length >= 2);
});
