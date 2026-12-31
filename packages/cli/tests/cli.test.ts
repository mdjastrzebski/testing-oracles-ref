import assert from 'node:assert/strict';
import { copyFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { RunReport } from '@layout-oracle/core';

import { BROKEN, CLEAN, cli, SHOP, withRun } from './helpers.ts';

const reportOf = (dir: string) => JSON.parse(readFileSync(join(dir, 'findings.json'), 'utf8')) as RunReport;

test('translate only writes the UI trees, one file for each test', () => {
  withRun(BROKEN, (dir) => {
    const { code, out } = cli(['translate', dir]);
    assert.equal(code, 0, out);
    assert.match(out, /ui-tree: 1 screen/);
    assert.deepEqual(readdirSync(join(dir, 'ui-tree')), ['a.jsonl']);
    assert.ok(!existsSync(join(dir, 'findings.json')));
  });
});

test('check translates again, so it never uses old trees', () => {
  withRun(BROKEN, (dir) => {
    cli(['translate', dir]);
    writeFileSync(join(dir, 'ui-tree', 'a.jsonl'), 'an old translation');
    cli(['check', dir]);
    assert.equal(reportOf(dir).screens, 1);
    assert.ok(reportOf(dir).findings.length);
    assert.equal(readFileSync(join(dir, 'ui-tree', 'a.jsonl'), 'utf8'), 'an old translation', 'and leaves them alone');
  });
});

test('a run says which adapter it needs, and one from before that is of agent-device', () => {
  const findings = (info: object) => withRun(BROKEN, (dir) => (cli(['check', dir]), reportOf(dir).findings), info);
  assert.ok(findings({}).length);
  assert.deepEqual(findings({ source: 'agent-device' }), findings({}));
});

for (const command of ['check', 'translate', 'report', 'score']) {
  test(`${command}: a source that no adapter is for is an error with the ones there are`, () => {
    withRun(CLEAN, (dir) => {
      const { code, out } = cli([command, dir]);
      assert.notEqual(code, 0);
      assert.match(out, /there is no adapter for the source "smoke-signals", only for agent-device, dom/);
    }, { source: 'smoke-signals' });
  });
}

test('the files of the app are those of the current folder, or where the options say', () => {
  const app = mkdtempSync(join(tmpdir(), 'layout-app-'));
  try {
    withRun(CLEAN, (dir) => {
      const lost = cli(['check', dir], app);
      assert.equal(lost.code, 2);
      assert.match(lost.out, /there is no design\.yaml in .*layout-app-.*use --design/);

      for (const file of ['design.yaml', 'tokens.json']) copyFileSync(`${SHOP}${file}`, join(app, file));
      cpSync(`${SHOP}fonts`, join(app, 'fonts'), { recursive: true });
      assert.match(cli(['check', dir], app).out, /there is no specs in .*use --specs/);

      cpSync(`${SHOP}specs`, join(app, 'specs'), { recursive: true });
      const own = cli(['check', dir], app);
      assert.equal(own.code, 0, own.out);
      const given = cli(['check', dir, '--design', `${SHOP}design.yaml`, '--specs', `${SHOP}specs`, '--waivers', `${SHOP}waivers.yaml`], tmpdir());
      assert.equal(given.out, own.out);
    });
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});

test('detection reads the planted bugs from the option', () => {
  withRun(BROKEN, (withBugs) => {
    withRun(CLEAN, (without) => {
      const planted = join(withBugs, 'my-bugs.yaml');
      writeFileSync(planted, 'chip:\n  what: A size that is cut off\n  kind: Clipping\n  found-by:\n    - { rule: off-screen, on: size-44 }\n');
      const { code, out } = cli(['detection', withBugs, without, '--planted', planted]);
      assert.equal(code, 0, out);
      assert.match(out, /Layout oracle: 1 of 1 bugs found/);
    });
  }, { bugs: ['chip'] });
});
