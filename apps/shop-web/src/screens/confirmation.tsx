import { Navigate, useNavigate } from 'react-router';

import { useCart } from '../cart';
import { t } from '../i18n';
import { Button } from '../ui';

export function ConfirmationScreen() {
  const [{ orderEmail }] = useCart();
  const navigate = useNavigate();
  if (!orderEmail) return <Navigate to="/" replace />;
  return (
    <main className="screen confirmation" data-testid="confirmation">
      <h1 className="title" data-testid="confirmation-heading">{t('confirmation.heading')}</h1>
      <p data-testid="confirmation-body">{t('confirmation.body', { number: 1043 })}</p>
      <section className="panel updates" data-testid="confirmation-updates">
        <p className="caption">{t('checkout.email')}</p>
        <p className="email" data-testid="confirmation-email">{orderEmail}</p>
      </section>
      <p className="muted hint" data-testid="confirmation-guest-hint">{t('confirmation.guestHint')}</p>
      <Button className="continue" data-testid="confirmation-continue" onClick={() => navigate('/')}>{t('confirmation.continue')}</Button>
    </main>
  );
}
