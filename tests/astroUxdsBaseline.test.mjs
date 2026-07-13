import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  ASTRO_UXDS_COMPONENTS,
  ASTRO_UXDS_PACKAGE,
  ASTRO_UXDS_TOKEN_BRIDGE,
  normalizeAstroUxdsStatus,
} from '../src/astro/tokens.ts';
import { getAstroUxdsRegistrationSnapshot } from '../src/astro/setupAstro.ts';

const repoRoot = path.resolve(import.meta.dirname, '..');

test('Astro UXDS baseline matches package metadata and expected component tags', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const installedPackageJson = JSON.parse(
    fs.readFileSync(
      path.join(repoRoot, 'node_modules/@astrouxds/astro-web-components/package.json'),
      'utf8',
    ),
  );

  assert.equal(packageJson.dependencies[ASTRO_UXDS_PACKAGE.name], ASTRO_UXDS_PACKAGE.versionRange);
  assert.equal(installedPackageJson.name, ASTRO_UXDS_PACKAGE.name);
  assert.equal(installedPackageJson.version, ASTRO_UXDS_PACKAGE.installedVersion);
  assert.equal(installedPackageJson.license, ASTRO_UXDS_PACKAGE.license);
  assert.ok(ASTRO_UXDS_COMPONENTS.includes('rux-status'));
  assert.ok(ASTRO_UXDS_COMPONENTS.includes('rux-global-status-bar'));
});

test('Astro UXDS token bridge mirrors CSS variable and Tailwind key decisions', () => {
  const css = fs.readFileSync(path.join(repoRoot, 'src/index.css'), 'utf8');
  const tailwindConfig = fs.readFileSync(path.join(repoRoot, 'tailwind.config.js'), 'utf8');

  for (const token of Object.values(ASTRO_UXDS_TOKEN_BRIDGE.colors)) {
    const cssDeclaration = css.match(new RegExp(`${escapeRegExp(token.cssVar)}:\\s*([^;]+);`));
    assert.ok(cssDeclaration, token.cssVar);
    assert.ok(
      cssDeclaration[1].trim() === token.value || cssDeclaration[1].includes(token.value),
      `${token.cssVar} should use ${token.value} directly or as a CSS variable fallback`,
    );
    const [, tailwindColor] = token.tailwindKey.split('.');
    assert.ok(tailwindConfig.includes(`${tailwindColor}: '${token.value}'`), token.tailwindKey);
  }

  assert.ok(css.includes(`${ASTRO_UXDS_TOKEN_BRIDGE.fontFamily.cssVar}:`));
  assert.ok(tailwindConfig.includes("sans: ['Roboto', 'system-ui', 'sans-serif']"));
});

test('Astro UXDS status helpers normalize unknown values safely', () => {
  assert.equal(normalizeAstroUxdsStatus('NORMAL'), 'normal');
  assert.equal(normalizeAstroUxdsStatus('caution'), 'caution');
  assert.equal(normalizeAstroUxdsStatus('missing-status'), 'off');
  assert.equal(normalizeAstroUxdsStatus(undefined), 'off');

  const snapshot = getAstroUxdsRegistrationSnapshot();
  assert.equal(snapshot.packageName, ASTRO_UXDS_PACKAGE.name);
  assert.equal(snapshot.iconPath, '/icons/');
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
