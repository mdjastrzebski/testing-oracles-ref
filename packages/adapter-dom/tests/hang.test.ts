import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Page } from 'playwright';

import { captureTo, GRACE } from '../src/capture/capture.ts';

test('a page that does not answer is a gap, and the test goes on', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-hang-'));
  try {
    const start = Date.now();
    await captureTo(dir, 'a', { evaluate: () => new Promise(() => {}) } as unknown as Page, { timeout: 50 }).capture('click');
    assert.ok(Date.now() - start < GRACE + 1000);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'a.jsonl'), 'utf8')), { version: 1, attemptId: 'a', step: 0, before: 'click', error: `the page could not be read: it did not answer in ${GRACE + 50} ms` });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
