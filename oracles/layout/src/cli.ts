import { existsSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

import { checkRun, type RunReport } from './check.ts';
import { readRun } from './capture/format.ts';
import { renderDetection } from './detection.ts';
import { loadPlanted } from './planted.ts';
import { renderReport } from './report.ts';
import { saveSample } from './sample.ts';
import { score } from './score.ts';
import { loadSpecs } from './spec.ts';
import { loadDesign } from './design.ts';

const USAGE = `node src/cli.ts check <run>...   what is wrong on the screens of each run
node src/cli.ts report <run>     the tests and the findings of a run as one Markdown page, for CI
node src/cli.ts detection <run with bugs> <run without>
                                 the tests, the planted bugs that were found and the false alarms, for CI
node src/cli.ts score <run>...   which seeded bugs were found; needs runs without a bug too
node src/cli.ts sample <run> <part of a test title> <step> <name>
                                 keep one screen in samples/, for the rule tests

A run is a directory written by an e2e run with E2E_LAYOUT_DIR set.
  --specs <dir>   spec files to use (default: specs)`;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { specs: { type: 'string' } } });
const [command, ...dirs] = positionals;
if (command === 'sample') {
  const [dir, title, step, name] = dirs;
  if (!dir || !title || !step || !name) {
    console.error(USAGE);
    process.exit(2);
  }
  console.log(`wrote ${saveSample(dir, title, Number(step), name)}`);
  process.exit(0);
}
if (!dirs.length || !['check', 'report', 'detection', 'score'].includes(command!) || (command === 'report' && dirs.length > 1) || (command === 'detection' && dirs.length !== 2)) {
  console.error(USAGE);
  process.exit(2);
}

if (command === 'report' && !existsSync(join(dirs[0]!, 'run.json'))) {
  console.log('## 🔴 The e2e run did not finish\n\nIt wrote no results, so there are no tests or screens to report. See the log of the e2e step.');
  process.exit(1);
}

const specs = loadSpecs(values.specs ?? new URL('../specs', import.meta.url).pathname);
const design = await loadDesign(new URL('../design.yaml', import.meta.url).pathname);
const check = (dir: string) => {
  const report = checkRun(dir, specs, design);
  writeFileSync(join(dir, 'findings.json'), JSON.stringify(report, null, 2));
  return { name: basename(dir), report };
};

if (command === 'detection') {
  const [withBugs, withoutBugs] = dirs.map((dir) => (existsSync(join(dir, 'run.json')) ? { info: readRun(dir).info, report: check(dir).report } : undefined));
  const { page, ok } = renderDetection(withBugs, withoutBugs, loadPlanted());
  console.log(page);
  process.exit(ok ? 0 : 1);
}
const reports = dirs.map(check);

if (command === 'score') {
  console.log(score(reports));
} else if (command === 'report') {
  const { report } = reports[0]!;
  console.log(renderReport(readRun(dirs[0]!).info, report));
  // A run that saved no screens has not shown that the layout is right.
  if (report.findings.length || !report.screens) {
    console.error(`layout: ${report.findings.length} findings on ${report.screens} screens, see the report`);
    process.exitCode = 1;
  }
} else {
  for (const { name, report } of reports) print(name, report);
  // Findings fail the command; e2e itself stays green, as the tests did pass.
  if (reports.some(({ report }) => report.findings.length)) process.exitCode = 1;
}

function print(name: string, { bugs, screens, findings, unchecked, gaps }: RunReport) {
  console.log(`\n${name}${bugs.length ? ` (bug: ${bugs.join(', ')})` : ''}: ${screens} screens, ${findings.length} findings`);
  for (const { layer, rule, message, test, step, before, seenOn } of findings) {
    console.log(`  ✗ ${message}\n      ${layer} rule ${rule}\n      ${test}, step ${step}, before ${before}${seenOn.length > 1 ? `, and ${seenOn.length - 1} more` : ''}`);
  }
  for (const [rule, why] of Object.entries(unchecked)) console.log(`  ? not checked: ${rule}: ${why.join('; ')}`);
  for (const gap of gaps) console.log(`  ? gap: ${gap}`);
}
