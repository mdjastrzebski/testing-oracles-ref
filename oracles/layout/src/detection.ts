import type { RunInfo } from './capture/format.ts';
import type { RunReport } from './check.ts';
import { detect, type Detection, type PlantedBugs } from './planted.ts';
import { adjustedSection, count, details, message, minutes, seconds, SPEC_ERRORS, splitPriority, text, waiverSection } from './report.ts';
import { applyWaivers, type Waiver } from './waivers.ts';

/** A run of the suite and what the oracle says about it. Without one, the run did not finish. */
export interface CheckedRun {
  info: RunInfo;
  report: RunReport;
}

/**
 * What the oracle adds to green tests, as one Markdown page: the same scenarios
 * pass with every planted bug on, and the oracle finds the bugs. A second run
 * without the bugs shows its false alarms.
 */
export function renderDetection(
  withBugs: CheckedRun | undefined,
  withoutBugs: CheckedRun | undefined,
  planted: PlantedBugs,
  waivers: Waiver[] = [],
  today = new Date(),
): { page: string; ok: boolean } {
  if (!withBugs || !withoutBugs) {
    const missing = [!withBugs && 'with the planted bugs', !withoutBugs && 'without bugs'].filter(Boolean).join(' and the run ');
    return { ok: false, page: `## 🔴 No score: an e2e run did not finish\n\nThe run ${missing} wrote no results. See the log of its e2e job.` };
  }
  const { bugs, notShown, falseAlarms, unexpected } = detect(withBugs.report, withoutBugs.report, planted, withBugs.info.run?.target);
  const missed = bugs.filter(({ proof }) => !proof);
  const found = bugs.length - missed.length;
  const tests = testsOf(withBugs.info);
  const control = testsOf(withoutBugs.info);
  const checked = withBugs.report.screens > 0 && withoutBugs.report.screens > 0;
  const errors = specErrors(withBugs.report, withoutBugs.report);
  const ok = tests.ok && control.ok && checked && bugs.length > 0 && !missed.length && !falseAlarms.length && !errors.length;

  const notShownNote =
    notShown.length && `<sub>Not counted, as they don't show on ${text(withBugs.info.run?.target ?? 'this platform')}: ${notShown.map((id) => text(planted[id]!.what)).join(' · ')}.</sub>`;

  const page = [
    `## ${tests.ok ? '✅' : '❌'} Tests: ${tests.passed} of ${tests.total} passed · ${missed.length || !bugs.length ? '❌' : '🎯'} Layout oracle: ${found} of ${bugs.length} bugs found${errors.length ? ` · ❌ ${count(errors.length, 'spec error')}` : ''}`,
    `Both results come from the same run, with ${count(withBugs.report.bugs.length, 'bug')} planted in the app.${tests.ok ? ' The tests noticed none of them.' : ''}`,

    `### ${tests.ok ? '✅' : '❌'} Business scenarios: ${tests.passed} of ${tests.total} passed`,
    tests.problems,
    details(`All ${count(tests.total, 'scenario')}`, scenarios(withBugs.info)),

    `### ${missed.length || !bugs.length ? '❌' : '🎯'} Planted bugs: ${found} of ${bugs.length} found`,
    missed.map(({ bug }) => `- ❌ **${text(bug.what)}** (${text(bug.kind)}) was missed`).join('\n'),
    details(`All ${count(bugs.length, 'planted bug')}`, [bugTable(bugs), notShownNote].filter(Boolean).join('\n\n')),
    unexpected.length &&
      details(`⚠️ ${count(unexpected.length, 'other finding')} that no planted bug explains`, unexpected.map((finding) => `- ${message(finding)} (${text(finding.rule)}; ${where(finding)})`).join('\n')),

    `### ${falseAlarms.length || !withoutBugs.report.screens ? '❌' : '✅'} False alarms: ${withoutBugs.report.screens ? falseAlarms.length : 'not checked'}`,
    `The same scenarios with no bugs planted: ${control.passed} of ${control.total} passed, ${count(withoutBugs.report.screens, 'screen')} checked.`,
    control.problems,
    falseAlarms.length && falseAlarms.map((finding) => `- ${message(finding)} (${text(finding.rule)}; ${where(finding)})`).join('\n'),

    errors.length && `### ❌ Spec errors: ${errors.length}\n\n${SPEC_ERRORS}\n\n${errors.join('\n')}`,

    // Waivers decide what fails `check`, not the score: a waived false alarm is still a false alarm here.
    waiverSection(applyWaivers(withoutBugs.report.findings, waivers, today), 'in the run without bugs, still counted here'),
    // A setting can hide a planted bug as well as a false alarm.
    adjustedSection(withBugs.report, 'with bugs'),
    adjustedSection(withoutBugs.report, 'without bugs'),
    notChecked(withBugs, withoutBugs),
    `<sub>${[withBugs.info.run?.target, `with bugs: ${summary(withBugs)}`, `without: ${summary(withoutBugs)}`].filter(Boolean).join(' · ')}</sub>`,
  ];
  return { ok, page: page.filter(Boolean).join('\n\n') };
}

/** Missed bugs come first, so a drop in detection is the first thing to see. */
function bugTable(bugs: Detection['bugs']): string {
  const rows = [...bugs]
    .sort((a, b) => Number(Boolean(a.proof)) - Number(Boolean(b.proof)))
    .map(({ bug, proof }) => `| ${text(bug.what)} | ${text(bug.kind)} | ${proof ? `🎯 | ${message(proof)} | ${text(splitPriority(proof.test).name)}` : '❌ missed | | '} |`);
  return ['| Planted bug | Kind | Found | What the oracle measured | First seen in |', '|---|---|---|---|---|', ...rows].join('\n');
}

function testsOf({ tests, run }: RunInfo) {
  const all = Object.values(tests);
  const notRun = run?.notRun ?? [];
  const errors = run?.errors ?? [];
  const failed = all.filter(({ status }) => status !== 'passed');
  const problems = [
    ...failed.map(({ title, file, error, status }) => `- ❌ **${text(splitPriority(title).name)}** (${text(file)}): ${text(error ?? status)}`),
    ...notRun.map(({ title, reason }) => `- ❌ **${text(splitPriority(title).name)}** did not run: ${text(reason)}`),
    ...errors.map((error) => `- ❌ ${text(error)}`),
  ];
  return { passed: all.length - failed.length, total: all.length + notRun.length, ok: all.length > 0 && !problems.length, problems: problems.join('\n') };
}

function scenarios({ tests }: RunInfo): string {
  const rows = Object.values(tests).map(({ title, status, durationMs }) => {
    const { name, priority } = splitPriority(title);
    return `| ${text(name)} | ${priority} | ${status === 'passed' ? '✅' : `❌ ${text(status)}`} | ${seconds(durationMs)} |`;
  });
  return ['| Scenario | Priority | Result | Time |', '|---|---|---|---|', ...rows].join('\n');
}

/** The spec errors of both runs, each once. A wrong spec makes the score wrong too, so they fail it. */
function specErrors({ specErrors: withBugs = [] }: RunReport, { specErrors: withoutBugs = [] }: RunReport): string[] {
  return [...new Set([...withBugs, ...withoutBugs])].map((error) => {
    const seenIn = !withoutBugs.includes(error) ? 'with bugs' : !withBugs.includes(error) ? 'without bugs' : 'both runs';
    return `- ${text(error)} (${seenIn})`;
  });
}

/** What either run could not judge, as that is no pass. */
function notChecked(...runs: CheckedRun[]): string | undefined {
  const lines = runs.flatMap(({ report }, i) => {
    const run = i ? 'without bugs' : 'with bugs';
    return [
      ...Object.entries(report.unchecked).map(([rule, why]) => `- **${text(rule)}** (${run}): ${text(short(why.join('; ')))}`),
      ...report.gaps.map((gap) => `- ${text(gap)} (${run})`),
    ];
  });
  return lines.length ? details('What the oracle could not check', lines.join('\n')) : undefined;
}

/** A reason can name every card of a list. `check` prints all of it. */
const short = (reason: string) => (reason.length > 160 ? `${reason.slice(0, 160)}…` : reason);

const where = ({ test, step }: { test: string; step: number }) => `${text(splitPriority(test).name)}, step ${step}`;
const summary = ({ info, report }: CheckedRun) => [count(report.screens, 'screen'), info.run && minutes(info.run.durationMs)].filter(Boolean).join(', ');
