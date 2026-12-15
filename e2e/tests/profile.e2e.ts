import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { start, within } from './helpers.ts';
import { P1 } from './priority.ts';

test('[P1] edit the profile name and see it in the header', P1, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await screen.getByTestId('tab-profile').tap();
  await expect(screen.getByTestId('profile-name')).toHaveText('Alex Morgan');

  await screen.getByTestId('profile-edit').tap();
  const editProfile = within(screen, 'editProfile');
  await editProfile.fill('edit-profile-email', 'not-an-email');
  await editProfile.tap('edit-profile-save');
  await expect(screen.getByTestId('edit-profile-email-error')).toHaveText('Enter a valid email address');

  await editProfile.fill('edit-profile-name', 'Jordan Lee');
  await editProfile.fill('edit-profile-email', 'jordan.lee@example.com');
  await editProfile.tap('edit-profile-save');

  await expect(screen.getByTestId('profile-name')).toHaveText('Jordan Lee');
  await expect(screen.getByTestId('profile-email')).toHaveText('jordan.lee@example.com');
});
