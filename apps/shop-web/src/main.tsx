import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router';

import { plantBugs } from './bugs';
import { CartProvider, useCart } from './cart';
import { language, money, t } from './i18n';
import { CartScreen } from './screens/cart';
import { CatalogScreen } from './screens/catalog';
import { CheckoutScreen } from './screens/checkout';
import { ConfirmationScreen } from './screens/confirmation';
import { ProductScreen } from './screens/product';
import { cartCount, FREE_SHIPPING_THRESHOLD_USD } from './shared';
import './styles.css';
import { applyTokens } from './theme';

function Header() {
  const [{ cart }] = useCart();
  const count = cartCount(cart);
  return (
    <header className="header" data-testid="header">
      <Link className="nav" to="/" data-testid="nav-shop">{t('tab.shop')}</Link>
      <p className="offer" data-testid="header-offer">{t('product.freeShipping', { amount: money(FREE_SHIPPING_THRESHOLD_USD) })}</p>
      <Link className="nav" to="/cart" data-testid="nav-cart">
        {count === 0 ? t('tab.cart') : count === 1 ? t('tab.cartCountOne') : t('tab.cartCount', { count })}
      </Link>
    </header>
  );
}

/** A new screen starts at its top. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    // Not returned: new browsers give a promise, and React would call it as a cleanup.
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

plantBugs(new URL(location.href));
applyTokens();
document.documentElement.lang = language;

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <CartProvider>
      <ScrollToTop />
      <Header />
      <Routes>
        <Route path="/" element={<CatalogScreen />} />
        <Route path="/product/:id" element={<ProductScreen />} />
        <Route path="/cart" element={<CartScreen />} />
        <Route path="/checkout" element={<CheckoutScreen />} />
        <Route path="/confirmation" element={<ConfirmationScreen />} />
      </Routes>
    </CartProvider>
  </BrowserRouter>,
);
