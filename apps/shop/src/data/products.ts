export type CategoryId = 'apparel' | 'shoes' | 'home' | 'accessories';

export type Product = {
  id: string;
  name: string;
  category: CategoryId;
  /** Price in USD cents. Other currencies are converted for display. */
  priceUsd: number;
  description: string;
  /** Empty when the product has no size choice. */
  sizes: string[];
  /** A bundled asset (`require` result). */
  image: number;
  /** Units in stock per size, or under ONE_SIZE for products without sizes. */
  stock: Record<string, number>;
};

/** Stock key for products without a size choice. */
export const ONE_SIZE = 'one';

export function stockFor(product: Product, size?: string): number {
  return product.stock[size ?? ONE_SIZE] ?? 0;
}

export function isSoldOut(product: Product): boolean {
  return Object.values(product.stock).every((n) => n === 0);
}

/** Below this many units, the product page shows "Only N left". */
export const LOW_STOCK = 3;

export const CATEGORIES: CategoryId[] = ['apparel', 'shoes', 'home', 'accessories'];

const APPAREL_SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const SHOE_SIZES = ['38', '39', '40', '41', '42', '43', '44', '45'];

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

type Seed = Omit<Product, 'image' | 'sizes' | 'stock'> & {
  sizes?: string[];
  /** Overrides for the default stock of 10 per size. */
  stock?: Record<string, number>;
};

// Some names and descriptions are deliberately long, so that truncation and
// overflow have realistic material to work with.
const seeds: Seed[] = [
  { id: 'p01', category: 'apparel', name: 'Classic Cotton Tee', priceUsd: 1900, sizes: APPAREL_SIZES,
    description: 'A soft, everyday T-shirt made from 100% organic cotton. Relaxed fit, ribbed crew neck.' },
  { id: 'p02', category: 'apparel', name: 'Merino Wool Crewneck Sweater with Reinforced Elbows', priceUsd: 8900, sizes: APPAREL_SIZES,
    description: 'Fine-gauge merino wool that regulates temperature, resists odour and stays soft after many washes. Reinforced elbow patches add durability for years of wear.' },
  { id: 'p03', category: 'apparel', name: 'Linen Shirt', priceUsd: 4900, sizes: APPAREL_SIZES,
    description: 'Breathable washed linen with a relaxed collar. Gets softer with every wash.' },
  { id: 'p04', category: 'apparel', name: 'Waterproof Lightweight Packable Rain Jacket', priceUsd: 12900, sizes: APPAREL_SIZES,
    description: 'Fully taped seams, adjustable hood and a jacket that packs into its own chest pocket. Ideal for commuting, hiking and travelling light.' },
  { id: 'p05', category: 'apparel', name: 'Chino Trousers', priceUsd: 5900, sizes: APPAREL_SIZES,
    stock: { XS: 0, S: 0, M: 0, L: 0, XL: 0 },
    description: 'Slim-fit stretch chinos for the office or the weekend.' },
  { id: 'p06', category: 'apparel', name: 'Hoodie', priceUsd: 6400, sizes: APPAREL_SIZES,
    description: 'Heavyweight brushed fleece hoodie with a kangaroo pocket.' },

  { id: 'p07', category: 'shoes', name: 'Everyday Runner', priceUsd: 11900, sizes: SHOE_SIZES,
    description: 'Cushioned running shoe with a breathable knit upper.' },
  { id: 'p08', category: 'shoes', name: 'Leather Chelsea Boots', priceUsd: 18900, sizes: SHOE_SIZES,
    description: 'Full-grain leather boots with elastic side panels and a durable rubber sole.' },
  { id: 'p09', category: 'shoes', name: 'Canvas Sneakers', priceUsd: 5900, sizes: SHOE_SIZES,
    description: 'Low-top canvas sneakers with a vulcanised sole.' },
  { id: 'p10', category: 'shoes', name: 'Trail Hiking Shoes with Vibram Megagrip Outsole', priceUsd: 15900, sizes: SHOE_SIZES,
    stock: { '38': 0, '39': 0, '42': 2, '45': 0 },
    description: 'Aggressive lugs, a protective toe cap and a waterproof membrane keep you steady and dry on muddy, rocky trails.' },
  { id: 'p11', category: 'shoes', name: 'Slip-on Loafers', priceUsd: 9900, sizes: SHOE_SIZES,
    description: 'Suede loafers with a cushioned footbed.' },
  { id: 'p12', category: 'shoes', name: 'Wool Slippers', priceUsd: 3900, sizes: SHOE_SIZES,
    description: 'Felted wool slippers for cosy evenings.' },

  { id: 'p13', category: 'home', name: 'Ceramic Mug', priceUsd: 1600,
    description: 'Hand-glazed stoneware mug, 350 ml. Dishwasher safe.' },
  { id: 'p14', category: 'home', name: 'Scented Soy Candle', priceUsd: 2400,
    description: 'Cedar and bergamot, about 40 hours of burn time.' },
  { id: 'p15', category: 'home', name: 'Extra-Large Hand-Woven Cotton Throw Blanket', priceUsd: 7900,
    description: 'A generous throw woven from recycled cotton yarns, finished with knotted tassels. Perfect for the sofa, the bed or a picnic in the park.' },
  { id: 'p16', category: 'home', name: 'Linen Cushion Cover', priceUsd: 2900,
    description: '50 × 50 cm stonewashed linen cover with a hidden zip.' },
  { id: 'p17', category: 'home', name: 'Pour-over Coffee Set', priceUsd: 4500, stock: { one: 2 },
    description: 'Glass carafe and ceramic dripper for a clean, bright cup.' },
  { id: 'p18', category: 'home', name: 'Desk Plant', priceUsd: 2200,
    description: 'Easy-care pothos in a terracotta pot.' },

  { id: 'p19', category: 'accessories', name: 'Leather Wallet', priceUsd: 4900,
    description: 'Slim bifold wallet with six card slots.' },
  { id: 'p20', category: 'accessories', name: 'Canvas Tote Bag', priceUsd: 2900,
    description: 'Sturdy organic canvas tote with an inner pocket.' },
  { id: 'p21', category: 'accessories', name: 'Polarised Sunglasses with Scratch-Resistant Lenses', priceUsd: 13900,
    description: 'Lightweight acetate frames with polarised, UV400 lenses that cut glare on water, snow and roads. Comes with a hard case and cleaning cloth.' },
  { id: 'p22', category: 'accessories', name: 'Wool Beanie', priceUsd: 2500,
    description: 'Ribbed merino beanie in one size.' },
  { id: 'p23', category: 'accessories', name: 'Minimalist Watch', priceUsd: 16900, stock: { one: 0 },
    description: 'Sapphire crystal, stainless steel case and a leather strap.' },
  { id: 'p24', category: 'accessories', name: 'Umbrella', priceUsd: 3400,
    description: 'Windproof compact umbrella with automatic open and close.' },
];

const DEFAULT_STOCK = 10;

export const PRODUCTS: Product[] = seeds.map((s) => {
  const sizes = s.sizes ?? [];
  const keys = sizes.length > 0 ? sizes : [ONE_SIZE];
  const stock = Object.fromEntries(keys.map((k) => [k, s.stock?.[k] ?? DEFAULT_STOCK]));
  return { ...s, sizes, stock, image: images[s.id] };
});
