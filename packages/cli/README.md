# `@layout-oracle/cli`

The commands of the [layout oracle](../README.md#use). It is the only package that
knows both the checks and the adapters: `src/adapters.ts` lists the adapters, and
picks one by the `source` in the run's `run.json`. A run from before there was a
`source` is from agent-device.

The commands look for the app's own files in the current folder. Options name
files that are somewhere else, as the `layout` script of the
[shop](../../apps/shop/package.json) does:

| Option | Default |
|---|---|
| `--design <file>` | `design.yaml` |
| `--specs <dir>` | `specs` |
| `--waivers <file>` | `waivers.yaml`, if there is one |
| `--planted <file>` | `planted.yaml`, only for `detection` |

`bun run layout check` without a run lists all commands.

The tests here are those that need more than one package: the import rules, and
that the oracle finds nothing on the [screens of real
phones](../adapter-agent-device/README.md#samples).
