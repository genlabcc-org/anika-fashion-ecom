import test from 'node:test';
import assert from 'node:assert/strict';
import { capCart, withStock, stockError, maxCartQty } from '../src/utils/cartStock.js';

test('stock follows the active variant even with a hidden size, without falling back to a different colour', () => {
  const product = { stock: 12, has_variants: true, product_variants: [
    { variant_id: 10, size: 'One Size', color: 'red', stock: 2 },
    { variant_id: 11, size: 'One Size', color: 'blue', stock: 0 },
    { variant_id: 12, size: 'One Size', color: 'gold', stock: 10, is_active: false },
  ] };
  const row = color => withStock({ productId: 1, color, qty: 2 }, product);
  assert.equal(row('Red').stock, 2);
  assert.equal(stockError([row('red')]), '');
  for (const color of ['blue', 'gold', 'missing', '']) assert.equal(row(color).stock, 0);
  assert.equal(withStock({ productId: 1, color: 'red', size: 'S' }, product).stock, 0);
});

test('sizes share base stock unless the listing has separate variants', () => {
  const rows = ['S', 'M'].map(size => withStock({ productId: 1, size, qty: 1 }, { stock: 2 }));
  assert.equal(maxCartQty(rows[0], rows), 1);
  rows[1].qty = 2;
  assert.match(stockError(rows), /Only 2/);
  const product = { has_variants: true, product_variants: [
    { variant_id: 1, size: 'S', stock: 1 }, { variant_id: 2, size: 'M', stock: 2 },
  ] };
  assert.equal(stockError(rows.map(row => withStock(row, product))), '');
});

test('missing and inactive listings cannot be purchased', () => {
  for (const product of [undefined, { stock: 10, is_active: false }, { stock: null }]) {
    assert.match(stockError([withStock({ productId: 1, qty: 1 }, product)]), /out of stock/);
  }
});

test('a sign-in merge cannot allocate the same base stock twice across options', () => {
  const items = ['S', 'M', 'L'].map(size => withStock({ productId: 42, size, qty: 3 }, { stock: 2 }));
  assert.deepEqual(capCart(items, 1).map(item => item.qty), [2, 0, 0]);
  assert.deepEqual(capCart(items, 2).map(item => item.qty), [1, 1, 0]);
});
