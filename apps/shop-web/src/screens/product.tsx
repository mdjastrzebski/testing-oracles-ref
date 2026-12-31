import { useState } from 'react';
import { useParams } from 'react-router';

import { useCart } from '../cart';
import { money, t } from '../i18n';
import { getProduct, imageOf, isSoldOut, LOW_STOCK, stockFor, type Product } from '../shared';
import { Button, Stepper } from '../ui';

export function ProductScreen() {
  const product = getProduct(useParams().id ?? '');
  if (!product) return <main className="screen"><h1 className="title" data-testid="product-not-found">{t('product.notFound')}</h1></main>;
  return <Details key={product.id} product={product} />;
}

function Details({ product }: { product: Product }) {
  const [, dispatch] = useCart();
  const [size, setSize] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [sizeMissing, setSizeMissing] = useState(false);
  const [added, setAdded] = useState(false);
  const soldOut = isSoldOut(product);
  const stock = stockFor(product, size);
  const chosen = size !== undefined || !product.sizes.length;

  function add() {
    if (!chosen) return setSizeMissing(true);
    dispatch({ type: 'add', productId: product.id, size, quantity });
    setAdded(true);
  }

  return (
    <main className="screen product" data-testid="product">
      <img className="photo" data-testid="product-image" src={imageOf(product)} alt={product.name} />
      <div className="details">
        <h1 className="title" data-testid="product-name">{product.name}</h1>
        <p className="big-price" data-testid="product-price">{money(product.priceUsd)}</p>
        {soldOut ? <p className="sold-out" data-testid="product-sold-out">{t('product.outOfStock')}</p> : null}
        {chosen && stock > 0 && stock <= LOW_STOCK ? <p className="low-stock" data-testid="product-low-stock">{t('product.lowStock', { count: stock })}</p> : null}
        {product.sizes.length ? (
          <div className="sizes" role="group" aria-label={t('product.size')}>
            {product.sizes.map((one) => (
              <button
                key={one}
                type="button"
                className="chip"
                data-testid={`size-${one}`}
                aria-pressed={size === one}
                disabled={!stockFor(product, one)}
                onClick={() => {
                  setSize(one);
                  setQuantity(1);
                  setSizeMissing(false);
                }}>
                {one}
              </button>
            ))}
          </div>
        ) : null}
        {sizeMissing ? <p className="error" data-testid="size-error">{t('product.selectSize')}</p> : null}
        <p className="description" data-testid="product-description">{product.description}</p>
        {soldOut ? null : (
          <div className="buy">
            <Stepper testId="product-quantity" value={quantity} max={Math.max(1, stock)} onChange={setQuantity} decreaseLabel={t('cart.decrease', { name: product.name })} increaseLabel={t('cart.increase', { name: product.name })} />
            <Button data-testid="add-to-cart" onClick={add}>{t('product.addToCart')}</Button>
          </div>
        )}
        {added ? <p className="success" role="status" data-testid="product-added">{t('product.added')}</p> : null}
      </div>
    </main>
  );
}
