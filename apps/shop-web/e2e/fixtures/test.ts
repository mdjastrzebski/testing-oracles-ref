import { withLayoutOracle } from '@layout-oracle/adapter-dom/playwright';
import { test as base } from '@playwright/test';

import { plantedBugs } from './bugs.ts';

interface Shop {
  /** Opens a page of the shop, with the planted bugs of this run. */
  open: (path?: string, options?: { lang?: 'en' | 'de' }) => Promise<void>;
  /** Opens a product, puts it in the cart and goes to the cart. */
  buy: (id: string, options?: { size?: string; lang?: 'en' | 'de' }) => Promise<void>;
}

export const test = withLayoutOracle(base).extend<Shop>({
  open: async ({ page }, use) => {
    await use(async (path = '/', { lang } = {}) => {
      const query = new URLSearchParams();
      if (lang) query.set('lang', lang);
      const bugs = plantedBugs();
      if (bugs.length) query.set('bugs', bugs.join(','));
      await page.goto(query.size ? `${path}?${query}` : path);
    });
  },
  buy: async ({ page, open }, use) => {
    await use(async (id, { size, lang } = {}) => {
      await open(`/product/${id}`, { lang });
      if (size) await page.getByTestId(`size-${size}`).click();
      await page.getByTestId('add-to-cart').click();
      await page.getByTestId('nav-cart').click();
    });
  },
});

export { expect } from '@playwright/test';
