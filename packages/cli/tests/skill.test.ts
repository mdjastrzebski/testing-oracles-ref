import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { cli } from './helpers.ts';

/** The first example in a skill that is written in this language. */
function example(skill: string, language: string): string {
  const text = readFileSync(new URL(`../skills/${skill}/SKILL.md`, import.meta.url), 'utf8');
  const found = text.match(new RegExp('```' + language + '\\n([\\s\\S]*?)```'))?.[1];
  assert.ok(found, `${skill} has no ${language} example`);
  return found;
}

test('the files that the skills show are valid, also together', () => {
  const app = mkdtempSync(join(tmpdir(), 'layout-skill-'));
  try {
    writeFileSync(join(app, 'tokens.json'), example('create-layout-design', 'json'));
    writeFileSync(join(app, 'design.yaml'), example('create-layout-design', 'yaml'));
    mkdirSync(join(app, 'specs'));
    writeFileSync(join(app, 'specs/booking.layout.yaml'), example('create-layout-spec', 'yaml'));
    const { code, out } = cli(['validate'], app);
    assert.equal(code, 0, out);
    // The text styles wait for the fonts.
    assert.match(out, /✓ design\.yaml: 1 light colour, 2 lengths, 0 text styles for iOS, 0 text styles for Android/);
    assert.match(out, /✓ booking\.layout\.yaml: 4 elements, 2 rules/);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});
