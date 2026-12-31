import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

import {
  applyWaivers, automaticChecks, checkRun, count, describeWaiver, loadDesign, loadPlanted, loadSpecs, loadWaivers, namesRule, NO_DESIGN, parseSpec, readRunInfo, readTrees,
  renderDetection, renderReport, score, specFiles, specRules, translateRun, TREES_DIR, type RunReport, type Waiver,
} from '@layout-oracle/core';

import { adapterFor } from './adapters.ts';
import { keepSample, translateSamples } from './sample.ts';

const USAGE = `bun run validate                  whether the design and the spec files are right, without a run
bun run check <run>...            what is wrong on the screens of each run
bun run translate <run>...        only turn the captures of each run into UI trees, in its ui-tree/
bun run report <run>              the tests and the findings of a run as one Markdown page, for CI
bun run detection <run with bugs> <run without>
                                  the tests, the planted bugs that were found and the false alarms, for CI
bun run score <run>...            which seeded bugs were found; needs runs without a bug too
bun run sample <run> <part of a test title> <step> <name>
                                  keep one screen for the tests of these packages: its capture and its UI tree
bun run sample                    translate the kept captures again, after a change to an adapter

A run is a directory written by an e2e run with E2E_LAYOUT_DIR set, or by startRun of the DOM adapter.
Its run.json says which adapter reads it. Every command that checks a run translates it first.
check and report leave out what the waivers waive, and list it; detection counts everything.

The app's own files are looked for in the current folder, or where these say:
  --design <file>   the design of the app (default: design.yaml, if there is one)
  --specs <dir>     spec files to use (default: specs, if there is one)
  --waivers <file>  waivers to use (default: waivers.yaml, if there is one)
  --planted <file>  the planted bugs, for detection (default: planted.yaml)`;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { design: { type: 'string' }, specs: { type: 'string' }, waivers: { type: 'string' }, planted: { type: 'string' } } });
const [command, ...dirs] = positionals;
if (command === 'sample') {
  const [dir, title, step, name] = dirs;
  if (!dirs.length) {
    console.log(`translated ${translateSamples()} samples`);
    process.exit(0);
  }
  if (!dir || !title || !step || !name) {
    console.error(USAGE);
    process.exit(2);
  }
  for (const file of keepSample(dir, title, Number(step), name)) console.log(`wrote ${file}`);
  process.exit(0);
}
if (command === 'validate' ? dirs.length > 0 : (!dirs.length || !['check', 'translate', 'report', 'detection', 'score'].includes(command!) || (command === 'report' && dirs.length > 1) || (command === 'detection' && dirs.length !== 2))) {
  console.error(USAGE);
  process.exit(2);
}

if (command === 'report' && !existsSync(join(dirs[0]!, 'run.json'))) {
  console.log('## 🔴 The e2e run did not finish\n\nIt wrote no results, so there are no tests or screens to report. See the log of the e2e step.');
  process.exit(1);
}

/** A file of the app, which has to be there: the folder that a command runs in is easy to get wrong. */
const found = (option: 'design' | 'specs' | 'planted', usual: string): string => {
  const path = values[option] ?? usual;
  if (existsSync(path)) return path;
  console.error(`✗ there is no ${path}${values[option] ? '' : ` in ${process.cwd()}. Run this in the folder that has it, or use --${option}`}`);
  process.exit(2);
};

/** A file that an app can do without. Named with an option, it has to be there. */
const optional = (option: 'design' | 'specs', usual: string) => (values[option] !== undefined || existsSync(usual) ? found(option, usual) : undefined);

const designFile = optional('design', 'design.yaml');
const design = designFile === undefined ? NO_DESIGN : await loadDesign(designFile);
if (command === 'translate') {
  const appName = design.iosAppLabel;
  for (const dir of dirs) {
    translateRun(dir, adapterFor(dir), appName === undefined ? {} : { appName });
    console.log(`${join(dir, TREES_DIR)}: ${count(readTrees(dir).records.filter((record) => 'tree' in record).length, 'screen')}`);
  }
  process.exit(0);
}
const specsDir = optional('specs', 'specs');
const missing = [...(designFile === undefined ? ['design.yaml'] : []), ...(specsDir === undefined ? ['specs'] : [])].join(' and no ');
// To stderr, as the report goes to a file. In the wrong folder, this is what tells.
if (missing && command !== 'validate') console.error(`layout: there is no ${missing} in ${process.cwd()}, so the checks that need ${missing.includes(' and ') ? 'them' : 'it'} do not run`);
const waiversFile = values.waivers ?? 'waivers.yaml';
const today = new Date();
if (command === 'validate') process.exit(validate(specsDir) ? 0 : 1);
const specs = specsDir === undefined ? [] : loadSpecs(specsDir, design);
const waivers = loadWaivers(waiversFile, today);
const check = (dir: string) => {
  const report = checkRun(dir, adapterFor(dir), { design, specs });
  writeFileSync(join(dir, 'findings.json'), JSON.stringify(report, null, 2));
  return { name: basename(dir), report };
};

if (command === 'detection') {
  const [withBugs, withoutBugs] = dirs.map((dir) => (existsSync(join(dir, 'run.json')) ? { info: readRunInfo(dir), report: check(dir).report } : undefined));
  const { page, ok } = renderDetection(withBugs, withoutBugs, loadPlanted(found('planted', 'planted.yaml')), waivers, today);
  console.log(page);
  process.exit(ok ? 0 : 1);
}
const reports = dirs.map(check);
// The rules ran in full; waived findings are only taken out of what counts.
const waive = (report: RunReport): RunReport => {
  const { findings, ...rest } = applyWaivers(report.findings, waivers, today);
  return { ...report, findings, waivers: rest };
};
const waivedReports = reports.map(({ name, report }) => ({ name, report: waive(report) }));
/** Waivers that matched nothing in any of the runs fail the command: they would hide the next finding of their rule. */
const unused = waivers.filter((waiver) => waivedReports.every(({ report }) => report.waivers!.unused.includes(waiver)));
const failUnused = () => {
  for (const waiver of unused) console.error(`layout: the waiver for ${describeWaiver(waiver)} matched no finding; remove it from waivers.yaml`);
  if (unused.length) process.exitCode = 1;
};

if (command === 'score') {
  console.log(score(reports));
} else if (command === 'report') {
  const { report } = waivedReports[0]!;
  console.log(renderReport(readRunInfo(dirs[0]!), report));
  // A run that saved no screens has not shown that the layout is right.
  if (report.findings.length || !report.screens || report.specErrors?.length) {
    console.error(`layout: ${report.findings.length} findings on ${report.screens} screens, see the report`);
    process.exitCode = 1;
  }
  failUnused();
} else {
  for (const { name, report } of waivedReports) print(name, report);
  // Findings fail the command; e2e itself stays green, as the tests did pass.
  if (waivedReports.some(({ report }) => report.findings.length || report.specErrors?.length)) process.exitCode = 1;
  const expired = waivers.filter((waiver) => waivedReports.some(({ report }) => report.waivers!.expired.includes(waiver)));
  for (const waiver of expired) console.log(`\n⏰ the waiver for ${describeWaiver(waiver)} has expired: what it covered counts again`);
  failUnused();
}

function print(name: string, { bugs, screens, findings, unchecked, uncheckedBy = {}, gaps, specErrors = [], adjusted = [], waivers: applied }: RunReport) {
  const waived = applied?.waived ?? [];
  console.log(`\n${name}${bugs.length ? ` (bug: ${bugs.join(', ')})` : ''}: ${screens} screens, ${findings.length} findings${waived.length ? `, ${waived.length} waived` : ''}`);
  for (const { layer, rule, message, test, step, before, seenOn } of findings) {
    console.log(`  ✗ ${message}\n      ${layer === 'generic' ? 'automatic check' : 'spec check'} ${rule}\n      ${test}, step ${step}, before ${before}${seenOn.length > 1 ? `, and ${seenOn.length - 1} more` : ''}`);
  }
  for (const [rule, why] of Object.entries(unchecked)) console.log(`  ? not checked: ${rule}: ${why.join('; ')}`);
  for (const [cause, rules] of Object.entries(uncheckedBy)) console.log(`  ? hidden by ${cause}: ${rules.join(', ')}`);
  for (const gap of gaps) console.log(`  ? gap: ${gap}`);
  for (const { spec, check, change, why, heldBack } of adjusted) {
    console.log(`  ~ set in ${spec}: ${check} ${change}: ${why} (${heldBack.length ? `${count(heldBack.length, 'finding')} held back` : 'held back nothing'})`);
    for (const { message } of heldBack) console.log(`      ${message}`);
  }
  for (const error of specErrors) console.log(`  ✗ spec error: ${error}`);
  for (const { finding, waiver } of waived) console.log(`  ~ waived: ${finding.message}\n      ${finding.layer === 'generic' ? 'automatic check' : 'spec check'} ${finding.rule}\n      until ${waiver.until}: ${waiver.why}`);
}

/** Checks every file, so one mistake does not hide those in the next. */
function validate(dir: string | undefined): boolean {
  let ok = true;
  const attempt = (check: () => string) => {
    try {
      console.log(check());
    } catch (error) {
      ok = false;
      console.error(`✗ ${(error as Error).message}`);
    }
  };
  const files = dir === undefined ? [] : specFiles(dir);
  if (designFile === undefined && !files.length) {
    console.error(`✗ there is no design.yaml and no *.layout.yaml file in ${dir ?? process.cwd()}`);
    return false;
  }
  if (designFile !== undefined) console.log(`✓ ${basename(designFile)}: ${describeDesign()}`);
  for (const file of files) {
    attempt(() => {
      const { elements, rules } = parseSpec(readFileSync(join(dir!, file), 'utf8'), file, design);
      return `✓ ${file}: ${elements.size} elements, ${rules.length} rules`;
    });
  }
  const all = () => (dir === undefined ? [] : loadSpecs(dir, design));
  if (ok && files.length) attempt(() => `${count(all().length, 'spec file')} ${all().length === 1 ? 'is' : 'are'} valid`);
  if (ok) attempt(() => checkWaivers(all()));
  return ok;
}

/** What the design has, so that a part that was left out shows. */
function describeDesign(): string {
  const { android, ios } = design.styles;
  const colors = Object.entries(design.colors).map(([scheme, own]) => `${count(Object.keys(own).length, `${scheme} colour`)}`);
  return [...(colors.length ? colors : ['no colours']), count(Object.keys(design.sizes).length, 'length'), `${count(ios.length, 'text style')} for iOS`, `${count(android.length, 'text style')} for Android`].join(', ');
}

/** The waivers file is valid, and each waiver names a rule there is. */
function checkWaivers(specs: ReturnType<typeof loadSpecs>): string {
  const list: Waiver[] = loadWaivers(waiversFile, today);
  const rules = [...automaticChecks(design), ...specs.flatMap((spec) => specRules(spec, design))].map(({ name }) => name);
  for (const waiver of list) {
    if (!rules.some((rule) => namesRule(waiver, rule))) throw new Error(`${basename(waiversFile)}: the waiver for ${describeWaiver(waiver)} names no rule there is`);
  }
  return `✓ ${basename(waiversFile)}: ${list.length} ${list.length === 1 ? 'waiver' : 'waivers'}`;
}
