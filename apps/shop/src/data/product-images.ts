import type { Product } from './products';

// Apart from the products, as only Metro knows `require` for a picture. The web shop has the products too.
const images: Record<string, number> = {
  p01: require('@/assets/products/p01.png'),
  p02: require('@/assets/products/p02.png'),
  p03: require('@/assets/products/p03.png'),
  p04: require('@/assets/products/p04.png'),
  p05: require('@/assets/products/p05.png'),
  p06: require('@/assets/products/p06.png'),
  p07: require('@/assets/products/p07.png'),
  p08: require('@/assets/products/p08.png'),
  p09: require('@/assets/products/p09.png'),
  p10: require('@/assets/products/p10.png'),
  p11: require('@/assets/products/p11.png'),
  p12: require('@/assets/products/p12.png'),
  p13: require('@/assets/products/p13.png'),
  p14: require('@/assets/products/p14.png'),
  p15: require('@/assets/products/p15.png'),
  p16: require('@/assets/products/p16.png'),
  p17: require('@/assets/products/p17.png'),
  p18: require('@/assets/products/p18.png'),
  p19: require('@/assets/products/p19.png'),
  p20: require('@/assets/products/p20.png'),
  p21: require('@/assets/products/p21.png'),
  p22: require('@/assets/products/p22.png'),
  p23: require('@/assets/products/p23.png'),
  p24: require('@/assets/products/p24.png'),
};

/** The bundled picture of a product. */
export const imageOf = (product: Product): number => images[product.id];
