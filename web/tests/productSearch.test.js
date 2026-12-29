import test from 'node:test';
import assert from 'node:assert/strict';
import { productSearchFields, rankProducts, searchResultLabel } from '../src/utils/productSearch.js';

const categories = [
  { category_id: 1, name: 'Chains' },
  { category_id: 2, name: 'Bangles' },
  { category_id: 3, name: 'Earrings' },
];

function search(rows, query) {
  const indexed = rows.map(row => ({ ...row, searchFields: productSearchFields(row, categories) }));
  return rankProducts(indexed, query).map(p => p.name);
}

test('chain and chains find names, compound words and secondary categories in the same order', () => {
  const rows = [
    { name: 'Ruby pendant', category_id: 3, category_ids: [3, '1'] },
    { name: 'Hipchain' },
    { name: 'Gold Chain' },
    { name: 'Chain' },
    { name: 'Bow Chains' },
    { name: 'Other', description: 'A delicate chain with a charm' },
  ];
  const expected = ['Chain', 'Hipchain', 'Gold Chain', 'Bow Chains', 'Ruby pendant', 'Other'];
  for (const query of ['chain', ' Chains ', 'CHAIN']) assert.deepEqual(search(rows, query), expected);
});

test('individual keywords and combinations can span category, subcategory, tags and description', () => {
  const row = {
    name: 'Lakshmi', category_id: 2, subcategories: { name: 'Temple' },
    tags: ['kundan', 'antique gold'], keywords: 'mango, festive',
    description: 'An elegant bridal design.',
  };
  for (const query of ['bridal', 'temple', 'antique', 'bangle', 'bangles', 'festive', 'kundan',
    'BRIDAL   bangles', 'temple antique', 'mango bridal', 'gold lakshmi']) {
    assert.deepEqual(search([row], query), [row.name], query);
  }
  assert.deepEqual(search([row], 'bridal chains'), []);
  assert.deepEqual(search([row], ' %_,() '), []);
});

test('nose pins match spelling, spacing, punctuation and legacy option labels', () => {
  const rows = [
    { name: 'Gold Nose-Pin' }, { name: 'Baby Earstud', sizes: ['2nd/noseoin'] },
    { name: 'Second stud', product_variants: [{ size: '2nd stud /nose pin' }] },
    { name: 'Plain Earstud' },
  ];
  for (const query of ['nosepin', 'nose pin', 'NOSE-PINS', 'nose pins', 'mookuthi']) {
    assert.deepEqual(search(rows, query), ['Gold Nose-Pin', 'Baby Earstud', 'Second stud']);
  }
});

test('jhumka variants and prefixes match without including unrelated or inactive listings', () => {
  const rows = [
    { name: 'Temple Jhumka' }, { name: 'Gold Jumki' },
    { name: 'Jhumka', is_active: false }, { name: 'Stud', description: 'Wear during festivals' },
  ];
  assert.deepEqual(search(rows, 'jhumkas'), ['Temple Jhumka', 'Gold Jumki']);
  assert.deepEqual(search(rows, 'jhum'), ['Temple Jhumka', 'Gold Jumki']);
  assert.deepEqual(search([...rows, { name: 'Earrings' }], 'rings'), []);
});

test('exact SKUs rank first and only active variant SKUs and labels are searchable', () => {
  const rows = [
    { name: 'AF-001' },
    { name: 'Lotus', sku: 'AF-001', product_variants: [
      { sku: 'LOT-V2' }, { sku: 'LOT-V3', size: '2nd/nosepin', is_active: false },
    ] },
  ];
  assert.deepEqual(search(rows, 'af-001'), ['Lotus', 'AF-001']);
  assert.deepEqual(search(rows, 'lot v2'), ['Lotus']);
  assert.deepEqual(search(rows, 'LOT-V3'), []);
  assert.deepEqual(search(rows, 'nose pin'), []);
});

test('nose pin results explain an earstud match without renaming the product', () => {
  const product = { name: 'Baby Earstud', sizes: ['2nd/nosepin'] };
  const row = { ...product, searchFields: productSearchFields(product) };
  assert.equal(searchResultLabel(row, 'nose pins'), 'Nose pin');
  assert.equal(searchResultLabel(row, 'earstud'), '');
  assert.equal(row.name, 'Baby Earstud');
});
