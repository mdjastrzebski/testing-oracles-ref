import { dirname, resolve } from 'node:path';

export interface LayoutOracleOptions {
  /** The folder for the runs, from that of the config. A project with a name gets a folder of its own in it. */
  dir: string;
  /** The planted bugs that are on. */
  bugs?: string[];
  /** Whether to save a picture of each screen too. The checks need it for colours that the page does not say, such as those of text over a photo. */
  screenshots?: boolean;
  /** How long to wait for a page to come to rest, in milliseconds. */
  timeout?: number;
}

/** What `withLayoutOracle` adds to `use` in the config. */
export interface LayoutOracleUse {
  /** Saves what the page shows before each action, for the layout oracle. Without it, nothing is saved. */
  layoutOracle: LayoutOracleOptions | undefined;
}

/** The folder of the run of one project. The fixture and the reporter have to agree on it. */
export const runDir = ({ dir }: LayoutOracleOptions, project: string, configFile: string | undefined): string =>
  resolve(configFile ? dirname(configFile) : '.', dir, project.replace(/[^\p{L}\p{N}._-]+/gu, '-'));

/** The name of an attempt, which is also that of its file. The id of a test is another one in each project and each repeat. */
export const attemptIdOf = (testId: string, retry: number): string => `${testId}-${retry}`;
