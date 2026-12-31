# Agent notes

## Driving the app with agent-device

- With agent-device, swipe flings and the content coasts. To bring an element
  into view, use `scroll <dir> --until <selector>`. For a small nudge, use
  `gesture pan <x> <y> <dx> <dy> 1000`.
- Run `apps/shop/node_modules/.bin/agent-device` (pinned to the version e2e uses),
  not `bunx agent-device`: a newer daemon blocks the older client. Close your
  session when done (`agent-device close`), or the next e2e run cannot claim
  the simulator.

The e2e tests can't use those agent-device commands directly, so
`apps/shop/e2e/tests/helpers.ts` does the same with slow drags inside each screen's
scroll view; see `apps/shop/e2e/README.md`.
