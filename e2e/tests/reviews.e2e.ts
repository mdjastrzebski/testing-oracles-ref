import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { openProduct, products, start, within } from './helpers.ts';
import { P2 } from './priority.ts';

test('[P2] guests are asked to sign in before writing a review', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await openProduct(screen, products.runner.id);
  await within(screen, 'product').scrollTo('write-review');
  await expect(screen.getByTestId('write-review')).toHaveText('Sign in to write a review');
});

test('[P2] write a review and see it on the product', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await openProduct(screen, products.runner.id);
  const product = within(screen, 'product');
  await product.scrollTo('write-review');
  await expect(screen.getByTestId('reviews-summary')).toHaveText('4.3 out of 5 · 3 reviews');
  await screen.getByTestId('write-review').tap();

  const review = within(screen, 'review');
  await review.tap('review-submit');
  await expect(screen.getByTestId('review-rating-error')).toHaveText('Choose a rating');

  await screen.getByTestId('review-star-5').tap();
  await review.fill('review-body', 'Great');
  await review.tap('review-submit');
  await expect(screen.getByTestId('review-body-error')).toHaveText('Write at least 10 characters');

  await review.fill('review-headline', 'My new favourite');
  await review.fill('review-body', 'Light, comfy and they look great with jeans.');
  await review.tap('review-submit');

  // WORKAROUND (scroll-during-transition): e2e does not wait for a closing
  // screen. A scroll that starts too early misses the summary, swipes away
  // from it, and never turns back.
  await expect(screen.getByTestId('review-form')).toBeHidden();
  await expect(screen.getByTestId('product-scroll')).toBeVisible();
  await product.scrollTo('reviews-summary', 'up');
  await expect(screen.getByTestId('reviews-summary')).toHaveText('4.5 out of 5 · 4 reviews');
  // New reviews get ids from r100 plus the number of reviews (6 seeded).
  await product.scrollTo('review-r106');
  await expect(screen.getByTestId('review-r106')).toContainText('My new favourite');
});
