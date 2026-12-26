// Default product catalog. Products are seeded into the database on first run.
// `cloneCatalog` returns fresh copies so callers can mutate stock safely.

const SHIPPING = { flat: 5.99, freeOver: 75 };

const DEFAULT_PRODUCTS = [
  {
    id: 'p-1',
    name: 'Aurora ANC Headphones',
    category: 'electronics',
    price: 149.99,
    compareAtPrice: 179.99,
    stock: 12,
    image: '/images/headphones.jpg',
    rating: 4.8,
    reviewCount: 214,
    badge: 'Best seller',
    description:
      'Over-ear wireless headphones with adaptive noise cancellation, a 40-hour battery and memory-foam ear cushions for all-day comfort.',
  },
  {
    id: 'p-2',
    name: 'Nova Mechanical Keyboard',
    category: 'electronics',
    price: 89.5,
    compareAtPrice: null,
    stock: 8,
    image: '/images/keyboard.jpg',
    rating: 4.7,
    reviewCount: 168,
    badge: 'New',
    description:
      'Compact 75% mechanical keyboard with hot-swappable tactile switches, soft backlight and a machined aluminium frame.',
  },
  {
    id: 'p-3',
    name: 'Atlas Leather Backpack',
    category: 'accessories',
    price: 74,
    compareAtPrice: null,
    stock: 15,
    image: '/images/backpack.jpg',
    rating: 4.6,
    reviewCount: 97,
    badge: null,
    description:
      'Minimal full-grain leather backpack with a padded 15-inch laptop sleeve, brass zippers and a water-resistant lining.',
  },
  {
    id: 'p-4',
    name: 'Pulse Smart Fitness Watch',
    category: 'electronics',
    price: 199,
    compareAtPrice: 229,
    stock: 6,
    image: '/images/watch.jpg',
    rating: 4.7,
    reviewCount: 143,
    badge: 'Sale',
    description:
      'Fitness watch with heart-rate and sleep tracking, built-in GPS, 10-day battery life and 5 ATM water resistance.',
  },
  {
    id: 'p-5',
    name: 'Terra Insulated Bottle',
    category: 'lifestyle',
    price: 29.99,
    compareAtPrice: null,
    stock: 25,
    image: '/images/bottle.jpg',
    rating: 4.5,
    reviewCount: 326,
    badge: null,
    description:
      'Double-wall vacuum insulated stainless steel bottle with a powder-coated white finish and bamboo lid. Keeps drinks cold for 24 hours or hot for 12. Leak-proof cap, 750 ml.',
  },
  {
    id: 'p-6',
    name: 'Halo Ergonomic Desk Lamp',
    category: 'lifestyle',
    price: 45,
    compareAtPrice: null,
    stock: 10,
    image: '/images/lamp.jpg',
    rating: 4.6,
    reviewCount: 88,
    badge: null,
    description:
      'Adjustable-arm LED desk lamp with three colour temperatures, stepless dimming and a flicker-free driver for comfortable reading.',
  },
  {
    id: 'p-7',
    name: 'Drift Bluetooth Speaker',
    category: 'electronics',
    price: 59.99,
    compareAtPrice: null,
    stock: 18,
    image: '/images/speaker.jpg',
    rating: 4.5,
    reviewCount: 152,
    badge: null,
    description:
      'Pocket-size wireless speaker with room-filling 360° sound, 14-hour playtime and a water-resistant fabric mesh.'
  },
  {
    id: 'p-8',
    name: 'Orbit Wireless Charger',
    category: 'accessories',
    price: 34.99,
    compareAtPrice: null,
    stock: 20,
    image: '/images/charger.jpg',
    rating: 4.4,
    reviewCount: 76,
    badge: null,
    description:
      'Slim 15 W wireless charging pad with an aluminium base and a soft fabric top. Charges through most phone cases and stays cool while powering up.',
  },
];

function cloneCatalog() {
  return DEFAULT_PRODUCTS.map((product) => ({ ...product }));
}

module.exports = { DEFAULT_PRODUCTS, SHIPPING, cloneCatalog };
