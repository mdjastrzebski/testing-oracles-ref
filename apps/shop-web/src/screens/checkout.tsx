import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';

import { useCart } from '../cart';
import { money, t } from '../i18n';
import { cardNumber, cartTotals, cvc, email, expiry, required, validate, type Errors, type MessageKey } from '../shared';
import { Button } from '../ui';

const RULES = { name: required, email, street: required, city: required, 'postal-code': required, card: cardNumber, expiry, cvc };
type FieldName = keyof typeof RULES;

const LABELS: Record<FieldName, MessageKey> = {
  name: 'checkout.name',
  email: 'checkout.email',
  street: 'checkout.street',
  city: 'checkout.city',
  'postal-code': 'checkout.postalCode',
  card: 'checkout.cardNumber',
  expiry: 'checkout.expiry',
  cvc: 'checkout.cvc',
};

export function CheckoutScreen() {
  const [{ cart, promoCode, orderEmail }, dispatch] = useCart();
  const [errors, setErrors] = useState<Errors<FieldName>>({});
  // An order empties the cart.
  if (!cart.length) return <Navigate to={orderEmail ? '/confirmation' : '/cart'} replace />;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<FieldName, string>;
    const found = validate(values, RULES);
    setErrors(found);
    if (!Object.keys(found).length) dispatch({ type: 'order', email: values.email.trim() });
  }

  const field = (name: FieldName) => (
    <label className="field" key={name}>
      <span className="caption">{t(LABELS[name])}</span>
      <input name={name} data-testid={`checkout-${name}`} aria-invalid={Boolean(errors[name])} />
      {errors[name] ? <span className="error" data-testid={`checkout-${name}-error`}>{t(errors[name])}</span> : null}
    </label>
  );

  return (
    <main className="screen checkout-screen" data-testid="checkout">
      <h1 className="title">{t('checkout.title')}</h1>
      <form noValidate onSubmit={submit}>
        <div className="columns">
          <section className="panel" data-testid="checkout-delivery">
            <h2 className="section">{t('checkout.address')}</h2>
            {(['name', 'email', 'street', 'city', 'postal-code'] as const).map(field)}
          </section>
          <section className="panel payment" data-testid="checkout-payment">
            <h2 className="section">{t('checkout.payment')}</h2>
            {(['card', 'expiry', 'cvc'] as const).map(field)}
            <Button type="submit" data-testid="checkout-place-order">{t('checkout.placeOrder', { total: money(cartTotals(cart, promoCode).totalUsd) })}</Button>
          </section>
        </div>
      </form>
    </main>
  );
}
