export const GUEST_CART = 'anika_guest_cart';
export const GUEST_WISHLIST = 'anika_guest_wishlist';

export function readGuestItems(key) {
  try {
    const items = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(items) ? items.filter(item => item?.id != null) : [];
  } catch {
    return [];
  }
}

export function saveGuestItems(key, items) {
  try {
    if (items.length) localStorage.setItem(key, JSON.stringify(items));
    else localStorage.removeItem(key);
  } catch (error) {
    // The in-memory cart and wishlist still work if browser storage is full.
    console.warn('Unable to persist guest items', error);
  }
}

export function sameCartVariant(item, productId, size, color) {
  return String(item.productId) === String(productId) &&
    (item.size || '') === (size || '') && (item.color || '') === (color || '');
}

// Only upsert guest items that change the account cart. Keeping the larger
// quantity makes retrying a partially completed sign-in safe.
export function guestCartChanges(userId, guest, account) {
  const changes = new Map();
  for (const { productId, size, color, qty } of guest) {
    const existing = account.find(item => sameCartVariant(item, productId, size, color));
    const key = JSON.stringify([String(productId), size || '', color || '']);
    if (qty <= (existing?.qty || 0) || qty <= (changes.get(key)?.qty || 0)) continue;
    changes.set(key, { user_id: userId, product_id: productId, qty, size: size || '', color: color || '' });
  }
  return [...changes.values()];
}

export function guestWishlistChanges(userId, guest, account) {
  const saved = new Set(account.map(item => String(item.id)));
  const changes = [];
  for (const { id } of guest) {
    if (saved.has(String(id))) continue;
    saved.add(String(id));
    changes.push({ user_id: userId, product_id: id });
  }
  return changes;
}
