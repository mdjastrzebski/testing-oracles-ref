import { requireOptionalNativeModule } from 'expo';
import { Platform, Settings } from 'react-native';

// Android only; see modules/launch-args.
const LaunchArgs = requireOptionalNativeModule<{ get(name: string): string | null }>('LaunchArgs');

/**
 * Reads a launch argument; e2e passes them via `app.launchArguments`. On iOS,
 * `-name value` process arguments land in NSUserDefaults, which React Native's
 * `Settings` reads. On Android they are extras of the launch intent.
 */
export function launchArg(name: string): string | undefined {
  const value = Platform.OS === 'ios' ? Settings.get(name) : LaunchArgs?.get(name);
  if (value === undefined || value === null) return undefined;
  return String(value);
}

/** Simulated API latency in ms. `-latency 0` disables it. */
export const API_LATENCY_MS = (() => {
  const raw = launchArg('latency');
  const parsed = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 300;
})();

/*
 * The arguments below only shape the seed data, which the app uses until its
 * state first changes and gets saved. After that, the saved state wins until
 * the app data is cleared.
 */

/** `-user alex` or `-user sam` starts signed in as a seeded user. */
export const SEED_USER = launchArg('user');

/** `-orders none` starts with an empty order history. */
export const SEED_ORDERS = launchArg('orders') !== 'none';
