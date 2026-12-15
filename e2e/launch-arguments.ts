/**
 * Arguments of every app launch. The config passes them to `app.*` launches.
 * A `device.openApp` call with its own arguments replaces the config's, so
 * `start` in tests/helpers.ts spreads these in.
 */
export const launchArguments = {
  // No simulated API latency: tests stay fast and deterministic.
  latency: 0,
  // Seeded bugs to turn on, such as E2E_BUGS=sizes-off-screen. See docs/bugs.md.
  ...(process.env.E2E_BUGS ? { bugs: process.env.E2E_BUGS } : {}),
};
