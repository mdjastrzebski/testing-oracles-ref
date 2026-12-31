import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { RunInfo } from '@layout-oracle/core';
import type { FullConfig, FullProject, FullResult, Reporter, Suite, TestError } from '@playwright/test/reporter';

import { SOURCE } from '../capture/format.ts';
import { attemptIdOf, runDir, type LayoutOracleOptions, type LayoutOracleUse } from './options.ts';

const optionsOf = ({ use }: FullProject): LayoutOracleOptions | undefined => (use as Partial<LayoutOracleUse>).layoutOracle;

/**
 * Writes the `run.json` of each project whose `use` has `layoutOracle`: which test each file of captures is from, how
 * the tests went and which planted bugs were on. All workers of a project share one run.
 */
export default class LayoutOracleReporter implements Reporter {
  #config!: FullConfig;
  #suite!: Suite;
  #errors: string[] = [];

  onBegin(config: FullConfig, suite: Suite) {
    this.#config = config;
    this.#suite = suite;
    // So that a run that is cut short does not look like the one before it.
    for (const { dir } of this.#runs()) rmSync(join(dir, 'run.json'), { force: true });
  }

  onError(error: TestError) {
    this.#errors.push(messageOf(error));
  }

  onEnd({ status, duration }: FullResult) {
    for (const { dir, project, suite, bugs = [] } of this.#runs()) {
      const tests: RunInfo['tests'] = {};
      const notRun: NonNullable<RunInfo['run']>['notRun'] = [];
      for (const test of suite.allTests()) {
        // Without the project and the file, which are the first after an empty one.
        const title = test.titlePath().slice(3).join(' > ');
        const ran = test.results.filter((result) => result.status !== 'skipped');
        for (const result of ran) {
          tests[attemptIdOf(test.id, result.retry)] = {
            title,
            file: relative(this.#config.rootDir, test.location.file),
            // A test that has to fail, by `test.fail()`, did what it should.
            status: result.status === test.expectedStatus ? 'passed' : result.status,
            durationMs: result.duration,
            ...(result.error && result.status !== test.expectedStatus ? { error: messageOf(result.error) } : {}),
          };
        }
        // Not those that the tests themselves skip.
        if (!ran.length && test.expectedStatus !== 'skipped') notRun.push({ title, reason: 'the run stopped before it' });
      }
      const run = { status, target: project.name, durationMs: Math.round(duration), errors: this.#errors, notRun };
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'run.json'), JSON.stringify({ source: SOURCE, bugs, tests, run } satisfies RunInfo, null, 2));
    }
  }

  printsToStdio() {
    return false;
  }

  /** The projects of this run that save their screens. */
  #runs() {
    return this.#suite.suites.flatMap((suite) => {
      const project = suite.project();
      const options = project && optionsOf(project);
      return options ? [{ ...options, dir: runDir(options, project.name, this.#config.configFile), project, suite }] : [];
    });
  }
}

/** The first line, without the colours for a terminal. */
const messageOf = ({ message, value }: TestError) => (message ?? value ?? 'unknown error').replace(/\u001b\[[\d;]*m/g, '').split('\n')[0]!;
