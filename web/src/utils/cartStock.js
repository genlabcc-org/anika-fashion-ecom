import { productSize } from './productOptions.js';

const normalize = value => String(value ?? '').trim().toLowerCase();

// A hidden, shared size or colour may be absent from the cart. Never substitute
// another variant when a selected option has sold out or been removed.
export function cartVariant(product, item) {
  if (!product?.has_variants) return null;
  const size = normalize(productSize(item.size));
  const color = normalize(item.color);
  const matches = (product.product_variants || []).filter(row =>
    row.is_active !== false &&
    (!size || normalize(productSize(row.size)) === size) &&
    (!color || normalize(row.color) === color)
  );
  return matches.length === 1 ? matches[0] : null;
}

export function withStock(item, product, variant = cartVariant(product, item)) {
  const source = product?.has_variants ? variant : product;
  const stock = !source || product.is_active === false ? 0 : Number(source.stock);
  return {
    ...item,
    stock: Number.isSafeInteger(stock) && stock > 0 ? stock : 0,
    stockKey: JSON.stringify([String(item.productId), variant?.variant_id ?? null]),
  };
}

// Options on a non-variant listing draw from a single product stock count.
export function maxCartQty(item, items) {
  if (item.stock == null) return 0;
  const others = items.reduce((sum, row) =>
    row !== item && row.stockKey === item.stockKey ? sum + row.qty : sum, 0);
  return Math.max(0, item.stock - others);
}

export function stockError(items) {
  for (const item of items) {
    const max = maxCartQty(item, items);
    if (!Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > max) {
      if (!item.stock) return `${item.name} is out of stock.`;
      return `Only ${item.stock} available for ${item.name}. Please check your quantity.`;
    }
  }
  return '';
}

// Existing lines have priority over guest additions at sign-in. Reserve one
// unit per saved option where possible, even if the first line requests more.
export function capCart(items, existingCount = items.length) {
  const reserved = new Map();
  for (const { stockKey } of items.slice(0, existingCount)) {
    reserved.set(stockKey, (reserved.get(stockKey) || 0) + 1);
  }
  const remaining = new Map();
  return items.map((item, index) => {
    const key = item.stockKey;
    const existing = index < existingCount;
    const left = remaining.get(key) ?? item.stock;
    if (existing) reserved.set(key, reserved.get(key) - 1);
    const available = Math.max(0, left - (reserved.get(key) || 0));
    const qty = Math.min(available, Math.max(1, Math.floor(Number(item.qty)) || 1));
    remaining.set(key, left - qty);
    // Sold-out saved rows stay visible for removal. Never insert a new one.
    return { ...item, qty: existing ? Math.max(1, qty) : qty };
  });
}
