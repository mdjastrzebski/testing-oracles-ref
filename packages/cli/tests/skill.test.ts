import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { cli } from './helpers.ts';

test('the files that the skill shows are valid', () => {
  const skill = readFileSync(new URL('../skills/create-layout-design/SKILL.md', import.meta.url), 'utf8');
  const [tokens] = [...skill.matchAll(/```json\n([\s\S]*?)```/g)].map(([, text]) => text!);
  const [design] = [...skill.matchAll(/```yaml\n([\s\S]*?)```/g)].map(([, text]) => text!);
  const app = mkdtempSync(join(tmpdir(), 'layout-skill-'));
  try {
    writeFileSync(join(app, 'tokens.json'), tokens!);
    writeFileSync(join(app, 'design.yaml'), design!);
    const { code, out } = cli(['validate'], app);
    assert.equal(code, 0, out);
    // The text styles wait for the fonts.
    assert.match(out, /✓ design\.yaml: 1 light colour, 2 lengths, 0 text styles for iOS, 0 text styles for Android/);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});
