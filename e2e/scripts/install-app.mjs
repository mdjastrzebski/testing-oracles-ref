// Boots every simulator in devices.json (or E2E_DEVICE, comma-separated) and
// installs the Release build of apps/shop on it. Build first with
// `bun run ios:release` from the repo root.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const devices = process.env.E2E_DEVICE
  ? process.env.E2E_DEVICE.split(',')
  : JSON.parse(readFileSync(new URL('../devices.json', import.meta.url), 'utf8')).ios.map((d) => d.udid);

const derived = join(homedir(), 'Library/Developer/Xcode/DerivedData');
const build = readdirSync(derived).find((dir) => dir.startsWith('Shop-'));
if (!build) throw new Error('No Shop build in DerivedData; run `bun run ios:release` first.');
const app = join(derived, build, 'Build/Products/Release-iphonesimulator/Shop.app');

for (const udid of devices) {
  try {
    execFileSync('xcrun', ['simctl', 'boot', udid], { stdio: 'ignore' });
  } catch {
    // Already booted.
  }
  execFileSync('xcrun', ['simctl', 'bootstatus', udid, '-b'], { stdio: 'ignore' });
  execFileSync('xcrun', ['simctl', 'install', udid, app], { stdio: 'inherit' });
  console.log(`installed on ${udid}`);
}
