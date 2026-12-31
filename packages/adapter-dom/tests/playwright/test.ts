import { test as base } from '@playwright/test';
import { withLayoutOracle } from '../../src/playwright/with-layout-oracle.ts';

export { expect } from '@playwright/test';
export const test = withLayoutOracle(base);
export const BASKET = new URL('../page/basket.html?bug=small-button', import.meta.url).href;
