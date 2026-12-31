import type { RunReport } from './check.ts';
import { fingerprint } from './rules/rule.ts';

/**
 * Which seeded bugs the oracle found. A finding counts for a bug only when no
 * run without bugs has it; what those runs do have is a false alarm.
 */
export function score(runs: { name: string; report: RunReport }[]): string {
  const clean = runs.filter(({ report }) => !report.bugs.length);
  const seeded = runs.filter(({ report }) => report.bugs.length);
  if (!clean.length) throw new Error('score needs at least one run without a bug, to tell findings from false alarms');

  const alarms = new Map(clean.flatMap(({ report }) => report.findings.map((finding) => [fingerprint(finding), finding])));
  const rows = seeded.map(({ name, report }) => {
    const found = report.findings.filter((finding) => !alarms.has(fingerprint(finding)));
    const by = (layer: string) => found.filter((finding) => finding.layer === layer).length;
    // A run with gaps that found nothing has not shown that the oracle misses the bug.
    const verdict = found.length ? 'found' : report.gaps.length ? 'unclear, see gaps' : 'missed';
    return `| ${report.bugs.join(', ')} | ${name} | ${verdict} | ${by('generic')} | ${by('spec')} | ${report.gaps.length} |`;
  });
  return [
    `False alarms: ${alarms.size} in ${clean.length} clean runs, ${clean.reduce((sum, { report }) => sum + report.screens, 0)} screens, ${clean.reduce((sum, { report }) => sum + report.gaps.length, 0)} gaps`,
    ...[...alarms.values()].map(({ rule, message }) => `- ${rule}: ${message}`),
    '',
    '| Bug | Run | Result | Generic findings | Spec findings | Gaps |',
    '|---|---|---|---|---|---|',
    ...rows,
  ].join('\n');
}
