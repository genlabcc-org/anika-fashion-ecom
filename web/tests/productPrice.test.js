import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSelection } from '../src/utils/productOptions.js';
import { getProductPrice } from '../src/utils/productPrice.js';

const base = { has_variants: true, price: 0, compare_price: 2000 };
const variants = [
  { size: '2.4', price: '950', compare_price: null, stock: 2 },
  { size: '2.6', price: '850', compare_price: '1000', stock: 3 },
  { size: '2.8', price: '750', stock: 0 },
  { size: '2.10', price: '650', stock: 4, is_active: false },
];

test('shows the lowest available price and its own MRP without selecting a size', () => {
  const selection = resolveSelection(base, variants);
  assert.equal(selection.selectedVariant, null);
  assert.deepEqual(getProductPrice({ base, variants, ...selection }), {
    payPrice: 850, strikePrice: 1000, isStartingPrice: true,
  });
});

test('selection replaces the starting price without borrowing another MRP', () => {
  const selection = resolveSelection(base, variants, '2.4');
  assert.deepEqual(getProductPrice({ base, variants, ...selection }), {
    payPrice: 950, strikePrice: 0, isStartingPrice: false,
  });
});

test('equal prices show a single amount and sold-out products retain a price', () => {
  const rows = variants.slice(0, 2).map(row => ({ ...row, price: 800, stock: 0 }));
  const price = getProductPrice({ base, variants: rows });
  assert.equal(price.payPrice, 800);
  assert.equal(price.isStartingPrice, false);
});

test('changing colour updates the price before a size is selected', () => {
  const rows = variants.slice(0, 2).map((row, i) => ({ ...row, color: i ? 'blue' : 'red' }));
  const selection = resolveSelection(base, rows, '', 'red');
  const price = getProductPrice({ base, variants: rows, ...selection });
  assert.equal(price.payPrice, 950);
  assert.equal(price.isStartingPrice, false);
});

test('uses a formatted card price during loading and the base price for simple products', () => {
  const card = { price: '₹1,499' };
  assert.equal(getProductPrice({ card }).payPrice, 1499);
  assert.equal(getProductPrice({ card, base: { price: 1299 } }).payPrice, 1299);
});
