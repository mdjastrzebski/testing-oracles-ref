# `@layout-oracle/cli`

The commands of the [layout oracle](../README.md#use). It is the only package that
knows both the checks and the adapters: `src/adapters.ts` lists the adapters, and
picks one by the `source` in the run's `run.json`. A run from before there was a
`source` is from agent-device.

Run the commands in the folder with the app's own files, as the scripts in
[`e2e/layout`](../../e2e/layout/package.json) do. Options name files that are somewhere
else:

| Option | Default |
|---|---|
| `--design <file>` | `design.yaml` |
| `--specs <dir>` | `specs` |
| `--waivers <file>` | `waivers.yaml`, if there is one |
| `--planted <file>` | `planted.yaml`, only for `detection` |

`bun run check` without a run lists all commands.

The tests here are those that need more than one package: the import rules, and
what the oracle finds on the adapter's [saved
screens](../adapter-agent-device/README.md#samples), from the capture to the
findings.
