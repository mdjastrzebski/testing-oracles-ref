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
| `--design <file>` | `design.yaml`, if there is one |
| `--specs <dir>` | `specs`, if there is one |
| `--waivers <file>` | `waivers.yaml`, if there is one |
| `--planted <file>` | `planted.yaml`, only for `detection` |

Without a design or specs the automatic checks still run, and the CLI says what is
missing. A file that an option names has to be there.

`bun run check` without a run lists all commands.

## Create the design

[`skills/create-layout-design`](skills/create-layout-design/SKILL.md) is a skill for
a coding agent. It creates `design.yaml` and the token file from the theme and the
components of an app, checks them, and lists what it could not find. Copy its folder
to where your agent looks for skills, such as `.claude/skills/`, and ask it to create
the layout design. Then review the result as you would review code.

The tests here are those that need more than one package: the import rules, and
that the UI trees in `core/samples/` are what the adapter makes of its own
samples.
