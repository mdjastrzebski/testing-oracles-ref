import type { RunInfo } from './capture/format.ts';
import type { ReportedFinding, RunReport } from './check.ts';
import type { Finding } from './rules/rule.ts';
import type { Waivers } from './waivers.ts';

/** Findings of one rule on elements of one kind, such as the prices of all product cards. */
interface Problem {
  /** The finding that was seen first. It stands for the others. */
  first: ReportedFinding;
  findings: ReportedFinding[];
  /** Attempt ids of the tests that came across it. */
  tests: Set<string>;
  screens: number;
}

export const SPEC_ERRORS = 'The screens show something a spec cannot be right about. Fix the spec.';

/** The tests and the layout findings of a run as one Markdown page, for GitHub's job summary. */
export function renderReport(info: RunInfo, report: RunReport): string {
  const problems = groupFindings(report.findings);
  const problemsIn = (id: string) => problems.filter(({ tests }) => tests.has(id)).length;
  const { run } = info;
  const notRun = run?.notRun ?? [];
  const errors = run?.errors ?? [];

  const tests = Object.entries(info.tests).map(([id, test]) => ({ ...test, ...splitPriority(test.title), id, problems: problemsIn(id) }));
  const failed = tests.filter(({ status }) => status !== 'passed');
  const bad = tests
    .filter((test) => test.status !== 'passed' || test.problems)
    .sort((a, b) => Number(a.status === 'passed') - Number(b.status === 'passed') || b.problems - a.problems);
  const good = tests.filter((test) => !bad.includes(test));

  const row = (test: (typeof tests)[number]) =>
    `| ${text(test.name)} | ${test.priority} | ${test.status === 'passed' ? '✅' : `❌ ${text(test.status)}`} | ${
      test.problems ? `🔴 ${test.problems}` : report.screensOf[test.id] ? '✅' : 'not checked'
    } | ${seconds(test.durationMs)} |`;
  const table = (rows: string[]) => ['| Test | Priority | Result | Layout | Time |', '|---|---|---|---|---|', ...rows].join('\n');

  const passing = tests.length > 0 && !failed.length && !notRun.length && !errors.length;
  const specErrors = report.specErrors ?? [];
  const wrong = [problems.length && count(problems.length, 'problem'), specErrors.length && count(specErrors.length, 'spec error')].filter(Boolean).join(', ');
  const layout = wrong || (report.screens ? 'no problems' : 'not checked');
  const unchecked = Object.entries(report.unchecked);

  return [
    `## ${passing && !wrong && report.screens ? '🟢' : '🔴'} Tests ${tests.length - failed.length}/${tests.length + notRun.length} passed · Layout: ${layout}`,
    [run?.target, count(report.screens, 'screen'), run && minutes(run.durationMs), info.bugs.length && `planted bugs: ${info.bugs.join(', ')}`].filter(Boolean).join(' · '),
    errors.length && `### Run errors\n\n${errors.map((error) => `- ${text(error)}`).join('\n')}`,
    bad.length && table(bad.map(row)),
    good.length && details(bad.length ? `${count(good.length, 'test')} with no problems` : `All ${count(good.length, 'test')}`, table(good.map(row))),
    notRun.length && `### Tests that did not run\n\n${notRun.map(({ title, reason }) => `- ${text(title)}: ${text(reason)}`).join('\n')}`,
    failed.length && `### Failed tests\n\n${failed.map((test) => `- **${text(test.name)}** (${text(test.file)}): ${text(test.error ?? test.status)}`).join('\n')}`,
    problems.length &&
      ['### Layout problems', '', '| Problem | Rule | First seen | Screens |', '|---|---|---|---|', ...problems.map(problemRow)].join('\n'),
    report.findings.length > problems.length &&
      details(`All ${report.findings.length} findings`, report.findings.map((finding) => `- ${message(finding)} (${text(finding.rule)})`).join('\n')),
    unchecked.length &&
      details(`${count(unchecked.length, 'rule')} not checked`, unchecked.map(([rule, why]) => `- **${text(rule)}**: ${text(why.join('; '))}`).join('\n')),
    specErrors.length && `### Spec errors\n\n${SPEC_ERRORS}\n\n${specErrors.map((error) => `- ${text(error)}`).join('\n')}`,
    report.waivers && waiverSection(report.waivers),
    adjustedSection(report),
    byCause(report),
    report.gaps.length && details(count(report.gaps.length, 'gap'), report.gaps.map((gap) => `- ${text(gap)}`).join('\n')),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * One layout bug often shows on every card of a list, as a finding for each.
 * Findings of the same rule on elements that differ only in a number or a text
 * become one problem, so the report is as long as the list of bugs.
 */
export function groupFindings(findings: ReportedFinding[]): Problem[] {
  const groups = new Map<string, ReportedFinding[]>();
  for (const finding of findings) {
    const key = [finding.rule, ...Object.keys(finding.elements).map(kind)].join('|');
    groups.set(key, [...(groups.get(key) ?? []), finding]);
  }
  return [...groups.values()].map((group) => {
    const seenOn = group.flatMap((finding) => finding.seenOn);
    return {
      first: group[0]!,
      findings: group,
      tests: new Set(seenOn.map(({ attemptId }) => attemptId)),
      screens: new Set(seenOn.map(({ attemptId, step }) => `${attemptId} ${step}`)).size,
    };
  });
}

/** `cart-line-p07-42-price` and `cart-line-p13-price` are both `cart-line-*-price`, and every text is a `text`. */
const kind = (element: string) =>
  element.startsWith('text "') ? 'text' : element.replace(/-[a-z]*\d+(?:-(?:\d+|X*[SML]))?(?=-|$)/g, '-*');

function problemRow({ first, findings, screens }: Problem): string {
  const similar = findings.length > 1 ? `, and ${findings.length - 1} similar` : '';
  return `| ${message(first)}${similar} | ${text(first.rule)} | ${text(splitPriority(first.test).name)}, step ${first.step} | ${screens} |`;
}

/** The message of a finding, with test ids as code. */
export function message({ message, elements }: Pick<Finding, 'message' | 'elements'>): string {
  const ids = Object.keys(elements).filter((name) => /^[\w-]+$/.test(name));
  if (!ids.length) return text(message);
  // Longest first, as the id of a row is the start of the ids inside it.
  const pattern = new RegExp(`(?<![\\w-])(${ids.sort((a, b) => b.length - a.length).join('|')})(?![\\w-])`);
  return message.split(pattern).map((part, i) => (i % 2 ? `\`${part}\`` : text(part))).join('');
}

export function splitPriority(title: string): { priority: string; name: string } {
  const [, priority = '', name = title] = /^\[(P\d)\] (.*)$/s.exec(title) ?? [];
  return { priority, name };
}

/** Texts come from the app and from errors, so nothing in them may act as Markdown or HTML, or end a table cell. */
export const text = (value: string) =>
  value.replace(/\s+/g, ' ').replace(/[&<>|*_`~[\]\\@#]/g, (character) => `&#${character.charCodeAt(0)};`);

/** What waivers took out, and the waivers to look at again: those past their date and those that matched nothing. */
export function waiverSection({ waived, expired, unused }: Omit<Waivers, 'findings'>, note = ''): string | undefined {
  const lines = [
    ...waived.map(({ finding, waiver }) => `- ${message(finding)} (${text(finding.rule)}): ${text(waiver.why)}, until ${waiver.until}`),
    ...expired.map(({ rule, on, until }) => `- ⏰ The waiver for ${text(rule)} on ${text(on)} expired on ${until}. What it covered counts again.`),
    ...unused.map(({ rule, on }) => `- ❌ The waiver for ${text(rule)} on ${text(on)} matched no finding. Remove it.`),
  ];
  if (!lines.length) return undefined;
  const title = [waived.length && `${count(waived.length, 'waived finding')}`, expired.length && `${count(expired.length, 'expired waiver')}`, unused.length && `${count(unused.length, 'unused waiver')}`]
    .filter(Boolean)
    .join(', ');
  return details(`Waived: ${title}${note ? ` (${note})` : ''}`, lines.join('\n'));
}

/** What specs changed about the automatic checks. A check that was turned off must not look like one that passed. */
export function adjustedSection({ adjusted = [] }: RunReport, note = ''): string | undefined {
  if (!adjusted.length) return undefined;
  const lines = adjusted.flatMap(({ spec, check, change, why, screens, heldBack }) => [
    `- **${text(check)}** ${text(change)} (${text(spec)}): ${text(why)}. ${count(heldBack.length, 'finding')} held back on ${count(screens, 'screen')}.`,
    ...heldBack.map((finding) => `  - ${message(finding)}`),
  ]);
  return details(`${count(adjusted.length, 'automatic check setting')} from spec files${note ? ` (${note})` : ''}`, lines.join('\n'));
}

/** Rules that were not checked, by what hid the elements they need. */
export function byCause({ uncheckedBy = {} }: RunReport): string | undefined {
  const causes = Object.entries(uncheckedBy).sort(([, a], [, b]) => b.length - a.length);
  if (!causes.length) return undefined;
  return details(`Not checked, by what hid the elements`, causes.map(([cause, rules]) => `- **${text(cause)}**: ${rules.map(text).join(', ')}`).join('\n'));
}

export const details = (summary: string, body: string) => `<details>\n<summary>${summary}</summary>\n\n${body}\n\n</details>`;
export const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
export const minutes = (ms: number) => `${Math.floor(Math.round(ms / 1000) / 60)}m ${Math.round(ms / 1000) % 60}s`;
