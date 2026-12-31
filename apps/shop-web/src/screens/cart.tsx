import { useState } from 'react';
import { useNavigate } from 'react-router';

import { useCart } from '../cart';
import { money, t } from '../i18n';
import { cartTotals, checkPromo, getProduct, imageOf, stockFor, type CartLine } from '../shared';
import { Button, Stepper } from '../ui';

export function CartScreen() {
  const [{ cart, promoCode }] = useCart();
  const navigate = useNavigate();
  if (!cart.length) {
    return (
      <main className="screen empty" data-testid="cart-empty">
        <h1 className="title">{t('cart.empty.title')}</h1>
        <p className="muted">{t('cart.empty.body')}</p>
        <Button data-testid="cart-start-shopping" onClick={() => navigate('/')}>{t('cart.empty.cta')}</Button>
      </main>
    );
  }
  const { subtotalUsd, discountUsd, shippingUsd, totalUsd } = cartTotals(cart, promoCode);
  return (
    <main className="screen cart" data-testid="cart">
      <div className="lines" data-testid="cart-list">
        {cart.map((line) => <Line key={line.key} line={line} />)}
        <Promo subtotalUsd={subtotalUsd} />
      </div>
      <section className="summary" data-testid="cart-summary">
        <SummaryRow id="cart-subtotal" label={t('cart.subtotal')} value={money(subtotalUsd)} />
        {discountUsd > 0 ? <SummaryRow id="cart-discount" label={t('cart.discount')} value={`−${money(discountUsd)}`} /> : null}
        <SummaryRow id="cart-shipping" label={t('cart.shipping')} value={shippingUsd === 0 ? t('cart.shippingFree') : money(shippingUsd)} />
        <SummaryRow id="cart-total" label={t('cart.total')} value={money(totalUsd)} />
        <Button className="checkout" data-testid="cart-checkout" onClick={() => navigate('/checkout')}>{t('cart.checkout')}</Button>
      </section>
    </main>
  );
}

function SummaryRow({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className={`summary-row ${id}`}>
      <span className="label">{label}</span>
      <span className="value" data-testid={id}>{value}</span>
    </div>
  );
}

function Line({ line }: { line: CartLine }) {
  const [, dispatch] = useCart();
  const product = getProduct(line.productId);
  if (!product) return null;
  const id = `cart-line-${line.key}`;
  return (
    <article className="line" data-testid={id}>
      <img src={imageOf(product)} alt="" />
      <div className="line-body">
        <div className="line-top">
          <p className="line-name" data-testid={`${id}-name`}>{product.name}</p>
          <p className="line-price" data-testid={`${id}-price`}>{money(product.priceUsd * line.quantity)}</p>
        </div>
        {line.size ? <p className="caption" data-testid={`${id}-size`}>{t('cart.size', { size: line.size })}</p> : null}
        <div className="line-controls">
          <Stepper
            testId={`${id}-quantity`}
            value={line.quantity}
            max={Math.min(10, stockFor(product, line.size))}
            onChange={(quantity) => dispatch({ type: 'setQuantity', key: line.key, quantity })}
            decreaseLabel={t('cart.decrease', { name: product.name })}
            increaseLabel={t('cart.increase', { name: product.name })}
          />
          <button type="button" className="remove" data-testid={`${id}-remove`} aria-label={t('cart.remove', { name: product.name })} onClick={() => dispatch({ type: 'remove', key: line.key })}>
            ✕
          </button>
        </div>
      </div>
    </article>
  );
}

function Promo({ subtotalUsd }: { subtotalUsd: number }) {
  const [{ promoCode }, dispatch] = useCart();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();

  if (promoCode) {
    return (
      <div className="promo">
        <p className="success" data-testid="promo-applied">{t('promo.applied', { code: promoCode })}</p>
        <Button variant="secondary" data-testid="promo-remove" onClick={() => dispatch({ type: 'promo' })}>{t('promo.remove')}</Button>
      </div>
    );
  }
  return (
    <form
      className="promo"
      onSubmit={(event) => {
        event.preventDefault();
        const result = checkPromo(code, subtotalUsd);
        if (typeof result === 'string') setError(t(result, { amount: money(2500) }));
        else dispatch({ type: 'promo', code: result.code });
      }}>
      <input
        data-testid="promo-input"
        aria-label={t('promo.label')}
        placeholder={t('promo.label')}
        value={code}
        onChange={(event) => {
          setCode(event.target.value);
          setError(undefined);
        }}
      />
      <Button type="submit" variant="secondary" data-testid="promo-apply" disabled={!code.trim()}>{t('promo.apply')}</Button>
      {error ? <p className="promo-error" data-testid="promo-error">{error}</p> : null}
    </form>
  );
}
