import { BUG_IDS } from '../../src/bugs.ts';

/** The bugs of this run, from SHOP_BUGS: ids with commas between them, or `all`. */
export function plantedBugs(): string[] {
  const asked = process.env.SHOP_BUGS ?? '';
  return asked === 'all' ? [...BUG_IDS] : asked.split(',').filter(Boolean);
}
