import type { MobileContext } from '@e2e-dev/mobile';
import { expect, type Screen } from 'e2e';

import { launchArguments } from '../launch-arguments.ts';

/** Seeded products used across journeys. Prices are USD. */
export const products = {
  tee: { id: 'p01', name: 'Classic Cotton Tee', price: '$19.00' },
  chinos: { id: 'p05', name: 'Chino Trousers', price: '$59.00' },
  runner: { id: 'p07', name: 'Everyday Runner', price: '$119.00' },
  trail: { id: 'p10', name: 'Trail Hiking Shoes with Vibram Megagrip Outsole', price: '$159.00' },
  mug: { id: 'p13', name: 'Ceramic Mug', price: '$16.00' },
  tote: { id: 'p20', name: 'Canvas Tote Bag', price: '$29.00' },
  watch: { id: 'p23', name: 'Minimalist Watch', price: '$169.00' },
} as const;

/** Seeded accounts. */
export const users = {
  alex: { email: 'alex.morgan@example.com', password: 'shop1234', name: 'Alex Morgan' },
  sam: { email: 'sam.taylor@example.com', password: 'shop1234', name: 'Sam Taylor' },
} as const;

/**
 * Test cards. As with a payment provider's test mode, the card number
 * decides whether the payment goes through.
 */
export const cards = {
  success: '4242424242424242',
  declined: '4000000000000002',
  insufficientFunds: '4000000000009995',
} as const;

/**
 * Starts the app on fresh seed data. The app reads `-user` and `-orders`
 * when it builds its seed, so it clears saved data before the launch.
 * `largeText` sets the phone's text size to its first accessibility size.
 * Every test sets it, so none inherits it from the one before. It is the
 * phone's own setting, and not a launch argument for this app, so the layout
 * oracle can read it with each screen.
 */
export async function start(
  context: MobileContext,
  { largeText, ...seed }: { user?: 'alex' | 'sam'; orders?: 'none'; largeText?: boolean } = {},
) {
  const { app, screen, unstable_raw } = context;
  const { client, selection } = unstable_raw;
  await client.settings.update({ ...selection, setting: 'text-size', state: largeText ? 'accessibility-medium' : 'large' });
  await context.storage.clear();
  await app.open({ launchArguments: { ...launchArguments, ...seed } });
  // Wait for the first screen: a deep link sent while the app is still
  // starting arrives before its router listens, and is dropped.
  await expect(screen.getByTestId('catalog-list')).toBeVisible();
}

/**
 * The scroll view of each screen. Tests scroll inside these with `within`,
 * and not with `screen.scrollUntilVisible`, because `clearView` needs the
 * view's box to tell which part of it nothing covers.
 */
const scrollViews = {
  catalog: 'catalog-list',
  product: 'product-scroll',
  checkout: 'checkout-scroll',
  signIn: 'sign-in',
  signUp: 'sign-up',
  review: 'review-form',
  profile: 'profile',
  editProfile: 'edit-profile-form',
  addresses: 'addresses-list',
  address: 'address-form',
  settings: 'settings',
  order: 'order-details',
} as const;

export type ScreenName = keyof typeof scrollViews;

/**
 * Sticky bars over the bottom of a scroll view, which `clearView` keeps
 * targets above.
 */
const stickyBars: Partial<Record<ScreenName, string>> = { product: 'product-bar' };

type Locator = ReturnType<Screen['getByTestId']>;

/** How long to wait for a node's box to show up, or to hold still. */
const BOX_TIMEOUT = 10_000;

const pause = () => new Promise((resolve) => setTimeout(resolve, 150));

/**
 * A node's box, or null when it is not on screen (it may have scrolled away).
 * WORKAROUND (no-box-while-keyboard-moves): while the iOS keyboard moves, e2e
 * reads a node as visible but gives it no box, so this reads again until the
 * keyboard stops or the deadline passes.
 * Remove when e2e waits for the keyboard before it answers `boundingBox()`.
 */
async function boxOf(target: Locator, deadline = Date.now() + BOX_TIMEOUT) {
  try {
    while (await target.isVisible()) {
      const box = await target.boundingBox();
      if (box) return box;
      if (Date.now() >= deadline) return null;
      await pause();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Screens with a fill since the last settled action, so the keyboard may
 * still be opening and moving the content.
 */
const filled = new WeakSet<Screen>();

/**
 * WORKAROUND (settle-after-fill): after a fill, e2e waits at most 500 ms for
 * the screen, and the iOS keyboard can start to open later than that. It can
 * still be sliding over the next target, or shifting it, when that target is
 * read. Waits until the box holds for three reads in a row; false if the node
 * went off screen, for example under the keyboard.
 * Remove when e2e pins agent-device 0.22.21 or later (e2e-inc/e2e#3219).
 */
async function untilStill(target: Locator) {
  let last: string | null = null;
  let same = 0;
  // One deadline for all the reads, so the waits in `boxOf` do not add up.
  const deadline = Date.now() + BOX_TIMEOUT;
  for (let i = 0; same < 2 && (i === 0 || Date.now() < deadline); i++) {
    if (i > 0) await pause();
    const box = await boxOf(target, deadline);
    // Compare the numbers: agent-device returns the keys in a random order.
    const now = box && [box.x, box.y, box.width, box.height].join();
    same = i > 0 && now === last ? same + 1 : 0;
    last = now;
  }
  return last !== null;
}

/**
 * Taps a node right after a fill outside `within`, once the keyboard has
 * stopped moving it. WORKAROUND (settle-after-fill), see `untilStill`.
 */
export async function tapAfterFill(target: Locator) {
  await untilStill(target);
  await target.tap();
}

/**
 * WORKAROUND (covered-node): moves a node fully into the part of the scroll
 * view that nothing covers:
 * below the navigation header (translucent on iOS 26+, content scrolls under
 * it) and above a sticky bar or the view's bottom. e2e counts a node that
 * shows a sliver past those edges as visible, but a tap at its centre lands
 * on whatever covers it. A quick swipe flings the content several times its
 * length, so this drags slowly, which moves it by about the drag. Returns
 * false if the node is not on screen, for example under the keyboard.
 * Remove when e2e scrolls a covered node clear (e2e-inc/e2e#1324).
 */
async function clearView(screen: Screen, view: Locator, target: Locator, barId?: string) {
  for (let i = 0; i < 3; i++) {
    // The target first: this waits for the keyboard, which can resize the view.
    const box = await boxOf(target);
    const area = box && (await boxOf(view));
    if (!area) return false;
    const header = await boxOf(screen.getByRole('navigation').first());
    const bar = barId ? await boxOf(screen.getByTestId(barId)) : null;
    const top = Math.max(area.y, header ? header.y + header.height : 0);
    const bottom = Math.min(area.y + area.height, bar ? bar.y : Infinity);
    // Boxes are in points on iOS and in dp on Android (pixels before agent-device 0.22.6).
    const unit = area.width / 390;
    const margin = 12 * unit;
    let shift = 0; // content moves this much; negative is up
    if (box.y < top) shift = top + margin - box.y;
    else if (box.y + box.height > bottom) shift = bottom - margin - (box.y + box.height);
    if (shift === 0) return true;
    const x = Math.round(area.x + area.width / 2);
    const mid = (top + bottom) / 2;
    const half = (bottom - top) / 2 - margin;
    // A drag's first ~10 points only beat the touch slop and move nothing, so
    // every drag gets that much extra and is never shorter than 30 points.
    const wanted = Math.sign(shift) * Math.max(30 * unit, Math.abs(shift) + 12 * unit);
    const drag = Math.max(-half, Math.min(half, wanted));
    await screen.swipe({
      from: { x, y: Math.round(mid - drag / 2) },
      to: { x, y: Math.round(mid + drag / 2) },
      duration: 800,
    });
    // The content can glide on after the drag, and e2e waits for that only
    // before it acts on a node, not before it reads a box.
    await untilStill(target);
  }
  return (await boxOf(target)) !== null;
}

/**
 * Actions on one screen that scroll its scroll view to the node first:
 * `within(screen, 'checkout').fill('checkout-card', '4242…')`. Taps work
 * while the keyboard is up, so nothing dismisses it. `clearView` waits for its
 * own drags to end; e2e does that for other scrolls before it acts on a node.
 * The first action after a fill also waits, for the keyboard.
 */
export function within(screen: Screen, name: ScreenName) {
  const view = screen.getByTestId(scrollViews[name]);
  const bar = stickyBars[name];

  async function scrollTo(testId: string, direction: 'up' | 'down' = 'down') {
    const target = screen.getByTestId(testId);
    // WORKAROUND (settle-after-fill): the keyboard may still cover a node that
    // just read as visible; then scroll on to it.
    for (let attempt = 0; attempt < 3; attempt++) {
      await view.scrollUntilVisible(target, { direction });
      if (!(await clearView(screen, view, target, bar))) continue;
      if (!filled.has(screen)) return target;
      if (!(await untilStill(target))) continue;
      filled.delete(screen);
      // The keyboard may have moved the node partly under an edge.
      if (await clearView(screen, view, target, bar)) return target;
    }
    throw new Error(`${testId} does not stay in view in ${scrollViews[name]}`);
  }

  return {
    scrollTo,
    async tap(testId: string, direction: 'up' | 'down' = 'down') {
      await (await scrollTo(testId, direction)).tap();
    },
    async fill(testId: string, value: string) {
      try {
        await (await scrollTo(testId)).fill(value);
      } catch (error) {
        // Moving focus to a field with another keyboard type (text to number
        // pad) re-lays out the form, and the focusing tap now and then lands
        // where the field just was. agent-device then reads the field back
        // empty; like a user, tap it again.
        if (!String(error).includes('read-back did not match')) throw error;
        await (await scrollTo(testId)).fill(value);
      }
      filled.add(screen);
    },
  };
}

/** From the catalog, opens a product, scrolling the grid when needed. */
export async function openProduct(screen: Screen, id: string) {
  await within(screen, 'catalog').tap(`product-card-${id}`);
  await expect(screen.getByTestId('product-name')).toBeVisible();
}

/** On a product screen, picks a size. */
export async function pickSize(screen: Screen, size: string) {
  await within(screen, 'product').tap(`size-${size}`);
}

/** On a product screen, picks a size (if given) and adds to the cart. */
export async function addToCart(screen: Screen, size?: string) {
  if (size) await pickSize(screen, size);
  await screen.getByTestId('add-to-cart').tap();
  await expect(screen.getByTestId('product-added')).toBeVisible();
}

/** Opens a product from the Shop tab and adds it to the cart. */
export async function addProductToCart(screen: Screen, id: string, size?: string) {
  await screen.getByTestId('tab-shop').tap();
  // The Shop tab keeps its stack, so it may show the last product; as on any
  // iOS tab bar, tapping the active tab again goes back to its first screen.
  if (!(await screen.getByTestId('catalog-list').isVisible())) {
    await screen.getByTestId('tab-shop').tap();
  }
  // The catalog keeps its scroll position from the last visit.
  await screen.getByTestId('catalog-list').scrollTo('top');
  await openProduct(screen, id);
  await addToCart(screen, size);
}

/** Opens checkout from the Cart tab. */
export async function goToCheckout(screen: Screen) {
  await screen.getByTestId('tab-cart').tap();
  await screen.getByTestId('cart-checkout').tap();
  await expect(screen.getByTestId('checkout-scroll')).toBeVisible();
}

/** Fills the checkout payment fields. */
export async function fillPayment(screen: Screen, card: string = cards.success) {
  const checkout = within(screen, 'checkout');
  await checkout.fill('checkout-card', card);
  await checkout.fill('checkout-expiry', '12/30');
  await checkout.fill('checkout-cvc', '123');
}

export async function placeOrder(screen: Screen) {
  await within(screen, 'checkout').tap('checkout-place-order');
}

/**
 * Submits a sign-in or sign-up form. After a successful submit iOS may offer
 * to save the password in a system sheet over the app; like a user, the
 * test answers "Not Now". The sheet shows up a moment after the form closes,
 * so this watches for it briefly.
 */
export async function submitCredentials(screen: Screen, form: 'signIn' | 'signUp') {
  const submitId = form === 'signIn' ? 'sign-in-submit' : 'sign-up-submit';
  await within(screen, form).tap(submitId);
  // A form that stays open (an error) gets no sheet.
  const formClosedBy = Date.now() + 2000;
  while (await screen.getByTestId(submitId).isVisible()) {
    if (Date.now() > formClosedBy) return;
  }
  const notNow = screen.getByText('Not Now');
  const sheetBy = Date.now() + 4000;
  while (Date.now() < sheetBy) {
    if (await notNow.isVisible()) {
      await notNow.tap();
      return;
    }
  }
}

/** Fills the sign-in modal and submits it. */
export async function signIn(screen: Screen, email: string, password: string) {
  await expect(screen.getByTestId('sign-in')).toBeVisible();
  const form = within(screen, 'signIn');
  await form.fill('sign-in-email', email);
  await form.fill('sign-in-password', password);
  await submitCredentials(screen, 'signIn');
}

/**
 * On a new-password field iOS offers a generated password in a system sheet;
 * a user who types their own closes it.
 */
export async function closeStrongPasswordSheet(screen: Screen) {
  if (await screen.getByText('Use Strong Password?').isVisible()) {
    await screen.getByTestId('xmark').tap();
  }
}

/** Opens Profile → Settings. */
export async function openSettings(screen: Screen) {
  await screen.getByTestId('tab-profile').tap();
  await within(screen, 'profile').tap('profile-settings');
  await expect(screen.getByTestId('settings')).toBeVisible();
}
