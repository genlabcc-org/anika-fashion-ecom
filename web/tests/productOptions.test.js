import test from 'node:test';
import assert from 'node:assert/strict';
import { getProductOptions, resolveSelection, wishlistOptionLabel } from '../src/utils/productOptions.js';

const product = { has_variants: true, category: 'Bangles' };

test('colour-only variants ignore stale sizes, inactive rows and the bangle category', () => {
  const rows = [
    { size: null, color: 'red' },
    { size: ' ', color: 'blue', stock: 0 },
    { size: '2.4', color: 'red', is_active: false },
  ];
  const base = { ...product, sizes: ['2.4'] };
  const selection = resolveSelection(base, rows, '2.4', 'blue');
  assert.deepEqual(selection.sizes, []);
  assert.equal(selection.selectedSize, '');
  assert.deepEqual(selection.availableColors, ['red', 'blue']);
  assert.equal(selection.selectedVariant, rows[1]);
  assert.equal(wishlistOptionLabel(getProductOptions(base, rows)), 'Select Colour');
});

test('old earring labels and their spelling variations do not require a size', () => {
  const labels = ['2nd/nosepin', '2nd /Nosepin', '2nsd/ nosepin', '2nd/noseoin', '2nd/nose', '2nd stud /nose pin', 'earcuff', 'Bugadi '];
  const rows = labels.map((size, i) => ({ size, color: String(i) }));
  for (const row of rows) {
    const selection = resolveSelection(product, rows, '', row.color);
    assert.deepEqual(selection.sizes, []);
    assert.equal(selection.selectedVariant, row);
  }
});

test('bangles with multiple sizes and no varying colour require just a size', () => {
  for (const color of [null, 'gold']) {
    const rows = [{ size: '2.4', color }, { size: '2.6', color }];
    const initial = resolveSelection(product, rows);
    assert.deepEqual(initial.sizes, ['2.4', '2.6']);
    assert.deepEqual(initial.availableColors, []);
    assert.equal(initial.selectedVariant, null);
    assert.equal(resolveSelection(product, rows, '2.6', 'blue').selectedVariant, rows[1]);
    assert.equal(wishlistOptionLabel(getProductOptions(product, rows)), 'Select Size');
  }
});

test('a shared size does not force selection when only colour varies', () => {
  const rows = [{ size: 'M', color: 'red' }, { size: 'M', color: 'blue' }];
  assert.deepEqual(getProductOptions(product, rows), { sizes: [], colors: ['red', 'blue'] });
  assert.equal(resolveSelection(product, rows).selectedVariant, rows[0]);
});

test('both choices are shown and changing sizes keeps only matching colours', () => {
  const rows = [
    { size: '2.4', color: 'red' }, { size: '2.4', color: 'blue' },
    { size: '2.6', color: 'blue' },
  ];
  const initial = resolveSelection(product, rows);
  assert.deepEqual(initial.sizes, ['2.4', '2.6']);
  assert.deepEqual(initial.availableColors, ['red', 'blue']);
  assert.equal(initial.selectedVariant, null);
  assert.equal(resolveSelection(product, rows, '2.4', 'blue').selectedVariant, rows[1]);
  const changed = resolveSelection(product, rows, '2.6', 'red');
  assert.deepEqual(changed.availableColors, ['blue']);
  assert.equal(changed.selectedColor, 'blue');
  assert.equal(changed.selectedVariant, rows[2]);
  assert.equal(wishlistOptionLabel(getProductOptions(product, rows)), 'Select Size & Colour');
});

test('products without variant rows use only their explicitly configured options', () => {
  const plain = { category: 'Bangles', has_variants: false };
  assert.deepEqual(getProductOptions(plain), { sizes: [], colors: [] });
  assert.equal(wishlistOptionLabel(getProductOptions(plain)), null);
  const colors = resolveSelection({ ...plain, colors: 'red, blue,red' }, []);
  assert.deepEqual(colors.sizes, []);
  assert.equal(colors.selectedColor, 'red');
  assert.deepEqual(getProductOptions({ ...plain, sizes: [' 2.4', '2.6', ''] }), { sizes: ['2.4', '2.6'], colors: [] });
});
