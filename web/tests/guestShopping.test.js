import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  GUEST_CART, GUEST_WISHLIST, guestCartChanges, guestWishlistChanges,
} from '../src/utils/guestShopping.js';

function mockStorage(t) {
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });

  return storage;
}

// Load the storefront store with its normal Vite imports but no backend or credentials.
async function guestStore(t, stock = 10) {
  const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    configFile: false,
    envFile: false,
    server: { middlewareMode: true, watch: null, ws: false, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: 'test-auth',
      load(id) {
        if (id.endsWith('/src/lib/supabase.js')) return 'export const supabase = { auth: {} };';
      },
    }],
  });
  t.after(() => server.close());
  const { useStore } = await server.ssrLoadModule('/src/hooks/useStore.js');
  const { supabase } = await server.ssrLoadModule('/src/lib/supabase.js');
  supabase.auth.getSession = async () => ({ data: { session: null } });
  supabase.auth.onAuthStateChange = callback => callback('INITIAL_SESSION', null);
  useStore.setState({ fetchStoreSettings: () => {} });
  const { cartService } = await server.ssrLoadModule('/src/services/cartService.js');
  cartService.checkStock = async items => items.map(item => ({
    ...item, stock, stockKey: JSON.stringify([String(item.productId), item.size, item.color]),
  }));
  await useStore.getState().initAuth();
  return { useStore, server };
}

test('guest cart and wishlist survive initialization, edits and reload', async t => {
  const storage = mockStorage(t);
  const { useStore } = await guestStore(t);
  const product = { id: 42, price: '₹1,250', name: 'Bangles' };
  const { addToCart, toggleWishlist } = useStore.getState();
  await addToCart(product, 1, '2.4', 'blue');
  await addToCart({ ...product, id: '42' }, 2, '2.4', 'blue');
  await addToCart(product, 1, '2.6', 'blue');
  await addToCart(product, 1, '2.4', 'red');
  await toggleWishlist(product);

  const { useStore: refreshed } = await guestStore(t);
  const { cartItems, wishlistItems, toggleWishlist: toggle, updateCartQty, removeSelectedFromCart } = refreshed.getState();
  assert.deepEqual(cartItems.map(i => [i.size, i.color, i.qty, i.price]), [
    ['2.4', 'blue', 3, 1250], ['2.6', 'blue', 1, 1250], ['2.4', 'red', 1, 1250],
  ]);
  assert.equal(wishlistItems.length, 1);
  await toggle({ ...product, id: '42' });
  assert.equal(storage.has(GUEST_WISHLIST), false);
  await updateCartQty(cartItems[0].id, 4);
  assert.equal(JSON.parse(storage.get(GUEST_CART))[0].qty, 4);
  await removeSelectedFromCart(cartItems.map(i => i.id));
  assert.equal(storage.has(GUEST_CART), false);
});

test('sign-in keeps the larger quantity per variant and only inserts new favourites', () => {
  const guestCart = [
    { productId: 1, qty: 2, size: null, color: 'blue' },
    { productId: 1, qty: 4, size: 'M', color: 'red' },
  ];
  const account = [
    { productId: '1', qty: 3, size: '', color: 'blue' },
    { productId: 1, qty: 1, size: 'M', color: 'red' },
  ];
  assert.deepEqual(guestCartChanges('user', guestCart, account), [
    { user_id: 'user', product_id: 1, size: 'M', color: 'red', qty: 4 },
  ]);
  assert.deepEqual(guestWishlistChanges('user', [{ id: '1' }, { id: 2 }, { id: '2' }], [{ id: 1 }]), [
    { user_id: 'user', product_id: 2 },
  ]);
});

test('a failed cart write can be retried independently of a successful wishlist sync', async t => {
  const storage = mockStorage(t);
  const { useStore, server } = await guestStore(t);
  const { cartService } = await server.ssrLoadModule('/src/services/cartService.js');
  const { wishlistService } = await server.ssrLoadModule('/src/services/wishlistService.js');
  const { addToCart, toggleWishlist, syncCartAndWishlist } = useStore.getState();
  await addToCart({ id: 1, price: 500 });
  await toggleWishlist({ id: 2, price: 450 });

  useStore.setState({ user: { id: 'user' } });
  const saved = [];
  const cart = [];
  wishlistService.getWishlistItems = async () => saved;
  wishlistService.syncWishlistItems = async rows => saved.push({ id: rows[0].product_id });
  cartService.getCartItems = async () => cart;
  cartService.syncCartItems = async () => { throw new Error('offline'); };
  const errors = t.mock.method(console, 'error', () => {});
  await syncCartAndWishlist('user');
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(storage.has(GUEST_CART), true);
  assert.equal(storage.has(GUEST_WISHLIST), false);
  assert.deepEqual(useStore.getState().wishlistItems, [{ id: 2 }]);

  cartService.syncCartItems = async rows => cart.push({ productId: rows[0].product_id, qty: rows[0].qty });
  await syncCartAndWishlist('user');
  assert.equal(storage.has(GUEST_CART), false);
  assert.deepEqual(useStore.getState().cartItems, [{ productId: 1, qty: 1 }]);
});

test('repeated adds, overlapping taps and quantity edits respect stock for guests', async t => {
  const storage = mockStorage(t);
  const { useStore } = await guestStore(t, 2);
  const { addToCart, updateCartQty, closeCartDrawer } = useStore.getState();
  const item = { id: 42, name: 'Bangle', price: 250 };
  await Promise.all(Array.from({ length: 25 }, () => addToCart(item)));
  const id = useStore.getState().cartItems[0].id;
  assert.equal(useStore.getState().addedCartItemId, id);
  assert.equal(useStore.getState().cartItems[0].qty, 1);
  await addToCart(item);
  closeCartDrawer();
  await addToCart(item);
  assert.match(useStore.getState().cartError, /Only 2/);
  assert.equal(useStore.getState().addedCartItemId, null);
  for (const qty of [25, 0, -1, 1.5]) await updateCartQty(id, qty);
  assert.equal(useStore.getState().cartItems[0].qty, 2);
  assert.equal(JSON.parse(storage.get(GUEST_CART))[0].qty, 2);
  await updateCartQty(id, 1);
  assert.equal(useStore.getState().cartItems[0].qty, 1);
});

test('previously oversized guest carts are capped on reload and again at sign-in', async t => {
  const storage = mockStorage(t);
  storage.set(GUEST_CART, JSON.stringify([{ id: 'guest', productId: 5, qty: 25 }]));
  const { useStore, server } = await guestStore(t, 2);
  assert.equal(useStore.getState().cartItems[0].qty, 2);
  assert.equal(JSON.parse(storage.get(GUEST_CART))[0].qty, 2);
  const { cartService } = await server.ssrLoadModule('/src/services/cartService.js');
  const { wishlistService } = await server.ssrLoadModule('/src/services/wishlistService.js');
  let rows = [];
  cartService.checkStock = async items => items.map(item => ({ ...item, stock: 1, stockKey: '5' }));
  cartService.getCartItems = async () => rows;
  cartService.syncCartItems = async changes => {
    assert.equal(changes[0].qty, 1);
    rows = [{ id: 7, productId: 5, qty: 1, stock: 1, stockKey: '5' }];
  };
  wishlistService.getWishlistItems = async () => [];
  useStore.setState({ user: { id: 'account' } });
  await useStore.getState().syncCartAndWishlist('account');
  assert.equal(useStore.getState().cartItems[0].qty, 1);
});

test('account cart checks before writing, handles a sellout and never confirms a failed write', async t => {
  mockStorage(t);
  const { useStore, server } = await guestStore(t, 2);
  const { cartService } = await server.ssrLoadModule('/src/services/cartService.js');
  const { addToCart, updateCartQty, closeCartDrawer } = useStore.getState();
  const item = { id: 5, name: 'Ring', price: 500 };
  useStore.setState({ user: { id: 'account' } });
  let qty = 0;
  const writes = [];
  cartService.addCartItem = async (user, id, next) => writes.push(qty = next);
  cartService.updateCartItemQty = async (id, next) => writes.push(qty = next);
  cartService.getCartItems = async () => [{ id: 7, productId: 5, qty, stock: 2 }];
  await addToCart(item);
  await addToCart(item);
  assert.equal(useStore.getState().addedCartItemId, 7);
  closeCartDrawer();
  await addToCart(item);
  await updateCartQty(7, 25);
  assert.deepEqual(writes, [1, 2]);
  assert.equal(useStore.getState().addedCartItemId, null);
  t.mock.method(console, 'error', () => {});
  cartService.updateCartItemQty = async () => { throw new Error('offline'); };
  await updateCartQty(7, 1);
  assert.match(useStore.getState().cartError, /try again/);
  assert.equal(useStore.getState().loadingCart, false);
  cartService.checkStock = async items => items.map(row => ({ ...row, stock: 0 }));
  await addToCart(item);
  assert.match(useStore.getState().cartError, /out of stock/);
  assert.equal(useStore.getState().addedCartItemId, null);
});

test('wishlist notifications follow guest changes and an old dismissal cannot hide a new addition', async t => {
  mockStorage(t);
  const { useStore } = await guestStore(t);
  const { toggleWishlist, dismissWishlistNotice } = useStore.getState();
  await toggleWishlist({ id: 1 });
  const first = useStore.getState().wishlistNotice;
  assert.equal(first.message, 'Item added to Wishlist!');
  await toggleWishlist({ id: 2 });
  dismissWishlistNotice(first);
  assert.equal(useStore.getState().wishlistNotice.productId, 2);
  await toggleWishlist({ id: 2 });
  const removal = useStore.getState().wishlistNotice;
  assert.equal(removal.type, 'info');
  dismissWishlistNotice(removal);
  await toggleWishlist({ id: 3 }, { notify: false });
  assert.equal(useStore.getState().wishlistNotice, null);
});

test('account wishlist success needs a confirmed addition', async t => {
  mockStorage(t);
  const { useStore, server } = await guestStore(t);
  const { wishlistService } = await server.ssrLoadModule('/src/services/wishlistService.js');
  useStore.setState({ user: { id: 'shopper' } });
  const { toggleWishlist } = useStore.getState();
  t.mock.method(console, 'error', () => {});
  wishlistService.addWishlistItem = async () => { throw new Error('offline'); };
  assert.equal(await toggleWishlist({ id: 7 }), false);
  assert.equal(useStore.getState().wishlistNotice.type, 'error');
  wishlistService.addWishlistItem = async () => {};
  wishlistService.getWishlistItems = async () => [];
  assert.equal(await toggleWishlist({ id: 7 }), false);
  assert.equal(useStore.getState().wishlistNotice.type, 'error');
  wishlistService.getWishlistItems = async () => [{ id: '7' }];
  assert.equal(await toggleWishlist({ id: 7 }), true);
  assert.equal(useStore.getState().wishlistNotice.message, 'Item added to Wishlist!');
});
