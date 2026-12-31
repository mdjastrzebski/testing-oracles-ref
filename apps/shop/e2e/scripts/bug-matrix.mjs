// Runs tests once per seeded bug, on every simulator in devices.json (or
// E2E_DEVICE), and prints which bugs keep the tests green. Simulators run in
// parallel, but each runs every bug itself: layout depends on screen size.
//
//   node e2e/scripts/bug-matrix.mjs                  only the tests in bugs.json
//   node e2e/scripts/bug-matrix.mjs --all            the whole suite per bug
//   node e2e/scripts/bug-matrix.mjs id1 none         some bugs; "none" = no bug,
//                                                with the tests of the others
//   --record <dir>                               save a video of each run
//   --layout <dir>                               save the layout of each run's
//                                                screens, for the layout oracle
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { all: { type: 'boolean' }, record: { type: 'string' }, layout: { type: 'string' } },
});
const root = new URL('../..', import.meta.url).pathname;
const json = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
const reachedBy = json('e2e/bugs.json');
const devices = process.env.E2E_DEVICE?.split(',') ?? json('e2e/devices.json').ios.map((d) => d.udid);
const bugs = positionals.length ? positionals : Object.keys(reachedBy);
for (const bug of bugs) if (bug !== 'none' && !reachedBy[bug]) throw new Error(`Unknown bug: ${bug}`);
if (values.record) mkdirSync(values.record, { recursive: true });
const output = join(root, '.e2e/matrix');
mkdirSync(output, { recursive: true });

const exit = (child) => new Promise((resolve) => child.once('exit', resolve));

async function run(bug, device) {
  const id = `${bug}-${device.slice(0, 8)}`;
  const tests = bug === 'none' ? [...new Set(bugs.flatMap((b) => reachedBy[b] ?? []))] : reachedBy[bug];
  const args = ['run', '--target', 'ios', '--output', `.e2e/matrix/${id}`];
  if (!values.all) for (const test of tests) args.push('--grep', test);

  const video = values.record
    ? spawn('xcrun', ['simctl', 'io', device, 'recordVideo', '--force', join(values.record, `${id}.mp4`)], { stdio: 'ignore' })
    : undefined;
  const e2e = spawn(join(root, 'node_modules/.bin/e2e'), args, {
    cwd: root,
    env: { ...process.env, E2E_DEVICE: device, E2E_SESSION: `bugs-${device.slice(0, 8)}`, E2E_BUGS: bug === 'none' ? '' : bug, ...(values.layout ? { E2E_LAYOUT_DIR: join(resolve(values.layout), id) } : {}) },
  });
  let log = '';
  e2e.stdout.on('data', (chunk) => (log += chunk));
  e2e.stderr.on('data', (chunk) => (log += chunk));
  const code = await exit(e2e);
  if (video) {
    const stopped = exit(video);
    video.kill('SIGINT');
    await stopped;
  }
  writeFileSync(join(output, `${id}.log`), log);
  console.log(`${code === 0 ? 'green' : 'RED  '}  ${bug}  ${device}`);
  return code === 0;
}

const results = await Promise.all(
  devices.map(async (device) => {
    const green = [];
    for (const bug of bugs) green.push(await run(bug, device));
    return green;
  }),
);
process.exit(results.flat().every(Boolean) ? 0 : 1);
