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

## Skills for a coding agent

| Skill | What the agent does |
|---|---|
| [`create-layout-design`](skills/create-layout-design/SKILL.md) | Creates `design.yaml` and the token file from the theme and the components of an app, and lists what it could not find |
| [`create-layout-spec`](skills/create-layout-spec/SKILL.md) | Writes spec files from a saved run and the app's code. It reviews the layout first, so that a bug of today does not become a rule, and reports possible bugs and open questions |

Copy their folders to where your agent looks for skills, such as `.claude/skills/`, and
correct the links to these docs if it can't open them. Then ask for a layout design, or
for the specs of a screen. Review the result as you would review code.

The tests here are those that need more than one package: the import rules, and
what the oracle finds on the adapter's [saved
screens](../adapter-agent-device/README.md#samples), from the capture to the
findings.
