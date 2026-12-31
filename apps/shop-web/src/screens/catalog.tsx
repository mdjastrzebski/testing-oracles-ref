import { useState } from 'react';
import { Link } from 'react-router';

import { money, t } from '../i18n';
import { CATEGORIES, imageOf, isSoldOut, PRODUCTS, type CategoryId, type Product } from '../shared';

export function CatalogScreen() {
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  return (
    <main className="screen catalog" data-testid="catalog">
      <h1 className="title" data-testid="catalog-title">{t('catalog.title')}</h1>
      <div className="chips">
        {(['all', ...CATEGORIES] as const).map((id) => (
          <button key={id} type="button" className="chip" data-testid={`category-${id}`} aria-pressed={category === id} onClick={() => setCategory(id)}>
            {t(`category.${id}`)}
          </button>
        ))}
      </div>
      <div className="grid" data-testid="catalog-list">
        {PRODUCTS.filter((product) => category === 'all' || product.category === category).map((product) => <Card key={product.id} product={product} />)}
      </div>
    </main>
  );
}

function Card({ product }: { product: Product }) {
  const id = `product-card-${product.id}`;
  return (
    <Link className="card" to={`/product/${product.id}`} data-testid={id}>
      <img src={imageOf(product)} alt="" />
      <div className="name-box" data-testid={`${id}-name-box`}>
        <p className="name" data-testid={`${id}-name`}>{product.name}</p>
      </div>
      <p className="price" data-testid={`${id}-price`}>{money(product.priceUsd)}</p>
      {isSoldOut(product) ? <p className="sold-out" data-testid={`${id}-sold-out`}>{t('product.outOfStock')}</p> : null}
    </Link>
  );
}
