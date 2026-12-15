import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, closeStrongPasswordSheet, goToCheckout, products, signIn, start, submitCredentials, users, within } from './helpers.ts';
import { P0 } from './priority.ts';

test('[P0] sign in with a wrong, then the right password, and sign out', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await screen.getByTestId('tab-profile').tap();
  await expect(screen.getByTestId('profile-signed-out')).toBeVisible();

  await screen.getByTestId('profile-sign-in').tap();
  await signIn(screen, users.alex.email, 'wrong-password');
  await expect(screen.getByTestId('sign-in-error')).toHaveText('Incorrect email or password');
  await within(screen, 'signIn').fill('sign-in-password', users.alex.password);
  await submitCredentials(screen, 'signIn');
  await expect(screen.getByTestId('profile-name')).toHaveText(users.alex.name);

  await within(screen, 'profile').tap('profile-sign-out');
  await expect(screen.getByTestId('profile-signed-out')).toBeVisible();
});

test('[P0] create an account', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await screen.getByTestId('tab-profile').tap();
  await screen.getByTestId('profile-sign-up').tap();

  const signUpForm = within(screen, 'signUp');
  await signUpForm.fill('sign-up-name', 'Riley Chen');
  await signUpForm.fill('sign-up-email', users.alex.email);
  await signUpForm.fill('sign-up-password', 'short');
  await closeStrongPasswordSheet(screen);
  await submitCredentials(screen, 'signUp');
  await expect(screen.getByTestId('sign-up-password-error')).toHaveText('Use at least 8 characters');

  await signUpForm.fill('sign-up-password', 'riley-pass-1');
  await closeStrongPasswordSheet(screen);
  await submitCredentials(screen, 'signUp');
  await expect(screen.getByTestId('sign-up-error')).toHaveText('An account with this email already exists');

  await signUpForm.fill('sign-up-email', 'riley.chen@example.com');
  await submitCredentials(screen, 'signUp');
  await expect(screen.getByTestId('profile-name')).toHaveText('Riley Chen');

  await screen.getByTestId('tab-orders').tap();
  await expect(screen.getByTestId('orders-empty')).toBeVisible();
});

test('[P0] sign in from checkout to use saved addresses', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await addProductToCart(screen, products.mug.id);
  await goToCheckout(screen);
  await expect(screen.getByTestId('checkout-guest')).toBeVisible();

  await screen.getByTestId('checkout-sign-in').tap();
  await signIn(screen, users.alex.email, users.alex.password);

  await expect(screen.getByTestId('checkout-guest')).toBeHidden();
  await expect(screen.getByTestId('checkout-selected-address')).toContainText('221 Baker Street');
});
