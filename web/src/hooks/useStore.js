import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { productService } from '../services/productService';
import { variantService } from '../services/variantService';
import { cartService } from '../services/cartService';
import { wishlistService } from '../services/wishlistService';
import { authService } from '../services/authService';
import { orderService } from '../services/orderService';
import { settingsService } from '../services/settingsService';
import { capCart, maxCartQty } from '../utils/cartStock';
import { ALL_PRODUCTS, productSearchFields } from '../utils/productSearch';
import { getProductOptions } from '../utils/productOptions';
import {
  GUEST_CART, GUEST_WISHLIST, readGuestItems, saveGuestItems,
  sameCartVariant, guestCartChanges, guestWishlistChanges,
} from '../utils/guestShopping';
import { clean } from '../utils/customerName';

/** Strip currency symbols & commas so */
const parsePrice = (v) => {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/[₹,\s]/g, ''));
  return isNaN(n) ? 0 : n;
};


// ── Product Detail Cache ────────────────────────────────────────────────────
// In-memory session cache with 5-minute TTL and in-flight request deduplication.
const PD_CACHE_KEY = 'anika_pd_cache';
const PD_TTL_MS = 5 * 60 * 1000;
const VISIT_THROTTLE_MS = 15 * 60 * 1000;
const inflightPd = new Map();
const inflightProfileSyncs = new Map();
let authInitialized = false;
let catalogRequest;
const SEARCH_TTL_MS = 2 * 60 * 1000;

/** Clean up legacy stale cache from localStorage and return empty session cache */
const loadPdCache = () => {
  try {
    localStorage.removeItem(PD_CACHE_KEY);
  } catch { }
  return {};
};

// Recheck saved quantities before merging old guest carts into an account.
async function getCartChanges(userId, guest, account) {
  const changes = guestCartChanges(userId, guest, account);
  const merged = [...account];
  for (const { product_id: productId, size, color, qty } of changes) {
    const index = merged.findIndex(row => sameCartVariant(row, productId, size, color));
    if (index < 0) merged.push({ productId, size, color, qty });
    else merged[index] = { ...merged[index], qty };
  }
  const checked = changes.length ? await cartService.checkStock(merged) : merged;
  return capCart(checked, account.length).flatMap(({ productId, size, color, qty, stock }, index) =>
    stock && qty > 0 && qty !== account[index]?.qty
      ? [{ user_id: userId, product_id: productId, size: size || '', color: color || '', qty }]
      : []
  );
}

export const useStore = create((set, get) => ({
  // --- Authentication State ---
  session: null,
  user: null,
  sessionLoading: true,

  // --- Admin ---
  isAdmin: false,
  adminChecked: false,

  // --- Addresses ---
  addresses: [],
  loadingAddresses: false,
  addressesFetchedFor: null,

  // --- Catalog Caching ---
  categories: [],
  products: {}, // { categoryName: [products] }
  productDetails: loadPdCache(), // { productId: { cachedAt, images, base, variants } } (session cache, 5-min TTL)
  loadingCategories: false,
  loadingProducts: false,
  searchLoadedAt: 0,
  showOutOfStock: settingsService.getShowOutOfStockSync(),

  // --- Cart and Wishlist ---
  addedCartItemId: null,
  cartError: '',
  cartItems: readGuestItems(GUEST_CART),
  wishlistItems: readGuestItems(GUEST_WISHLIST),
  wishlistNotice: null,
  loadingCart: false,
  loadingWishlist: false,

  // --- Orders ---
  orders: [],
  loadingOrders: false,
  ordersFetchedFor: null,
  newOrdersCount: 0,

  // --- Selected Product ---
  selectedProduct: (() => {
    const saved = localStorage.getItem('anika_selected_product');
    try {
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  })(),

  // --- Selected Admin Order ---
  selectedAdminOrder: (() => {
    const saved = localStorage.getItem('anika_selected_admin_order');
    try {
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  })(),

  // --- Selected Admin Customer ---
  selectedAdminCustomer: (() => {
    const saved = localStorage.getItem('anika_selected_admin_customer');
    try {
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  })(),

  // --- Actions ---

  // Initialize Auth & Session
  initAuth: async () => {
    // React Strict Mode can mount the app twice. Register one auth listener.
    if (authInitialized) return;
    authInitialized = true;
    try {
      get().fetchStoreSettings();
      const session = await authService.getSession();
      if (session) {
        set({ session, user: session.user });
        await get().syncCartAndWishlist(session.user.id);
        get().checkAdminStatus(session.user.id);
        await get().syncProfileFromMetadata(session.user);
      } else if (get().cartItems.length) {
        const items = capCart(await cartService.checkStock(get().cartItems));
        saveGuestItems(GUEST_CART, items);
        set({ cartItems: items });
      }
    } catch (err) {
      console.error('Failed to initialize auth in store:', err);
    } finally {
      set({ sessionLoading: false });
    }

    // Subscribe to auth state changes (keep callback synchronous to avoid Supabase auth lock deadlocks)
    supabase.auth.onAuthStateChange((event, session) => {
      // console.log('Auth event in Zustand store:', event, session?.user?.id);
      if (session) {
        const currentUser = get().user;
        if (!currentUser || currentUser.id !== session.user.id) {
          // New sign-in (or first load) — set user synchronously, defer DB calls outside the auth lock
          set({ session, user: session.user });
          setTimeout(async () => {
            try {
              await get().syncCartAndWishlist(session.user.id);
              get().checkAdminStatus(session.user.id);
              await get().syncProfileFromMetadata(session.user);
            } catch (err) {
              console.error('Post-login store sync error:', err);
            }
          }, 0);
        } else {
          // Same user, but metadata may have changed (e.g. profile edit) — keep it fresh
          set({ session, user: session.user });
          if (event === 'SIGNED_IN') {
            setTimeout(() => {
              get().syncProfileFromMetadata(session.user);
            }, 0);
          }
        }
      } else if (get().user) {
        // A guest also receives INITIAL_SESSION with a null session. Only
        // clear account data when transitioning from a signed-in user.
        set({
          session: null,
          user: null,
          isAdmin: false,
          adminChecked: false,
          addedCartItemId: null,
          cartError: '',
          cartItems: [],
          wishlistItems: [],
          wishlistNotice: null,
          loadingCart: false,
          loadingWishlist: false,
          orders: [],
          ordersFetchedFor: null,
          newOrdersCount: 0,
          addresses: [],
          addressesFetchedFor: null
        });
        saveGuestItems(GUEST_CART, []);
        saveGuestItems(GUEST_WISHLIST, []);
      }
    });

    // Validate product image cache on refresh (price is always fresh)
    get().validateProductImageCache();
  },


  checkAdminStatus: async (userId) => {
    if (!userId) {
      set({ isAdmin: false, adminChecked: true });
      return false;
    }
    try {
      const data = await authService.checkAdminUser(userId);
      const isAdmin = data?.role === "admin";
      set({ isAdmin, adminChecked: true });
      return isAdmin;
    } catch (err) {
      console.error('Admin check error:', err.message);
      set({ isAdmin: false, adminChecked: true });
      return false;
    }
  },



  // Caching Addresses
  fetchAddresses: async (userId, { force = false } = {}) => {
    if (!userId) return [];
    const { addressesFetchedFor, addresses } = get();
    if (!force && addressesFetchedFor === userId) return addresses;

    set({ loadingAddresses: true });
    try {
      const data = await orderService.getAddresses(userId);
      set({ addresses: data || [], loadingAddresses: false, addressesFetchedFor: userId });
      return data || [];
    } catch (err) {
      console.error('Error fetching addresses in store:', err);
      set({ loadingAddresses: false });
      return [];
    }
  },

  // Caching Categories
  fetchCategories: async (options = {}) => {
    const force = options?.force === true;
    if (!force && get().categories.length > 0) return get().categories;
    set({ loadingCategories: true });
    try {
      const data = await productService.getCategories();
      set({ categories: data || [], loadingCategories: false });
      return data;
    } catch (err) {
      console.error('Error fetching categories in store:', err);
      set({ loadingCategories: false });
      return [];
    }
  },

  invalidateCategoriesCache: () => set({ categories: [] }),

  updateCategoryInStore: (updatedCat) => {
    if (!updatedCat) return;
    const targetId = updatedCat.category_id || updatedCat.id;
    set((state) => {
      const exists = state.categories.some((c) => (c.category_id || c.id) === targetId);
      if (exists) {
        return {
          categories: state.categories.map((c) =>
            (c.category_id || c.id) === targetId ? { ...c, ...updatedCat } : c
          ),
        };
      }
      return { categories: [updatedCat, ...state.categories] };
    });
  },

  // Caching Products by Category
  fetchProductsByCategory: async (categoryName) => {
    const globalSearch = categoryName === ALL_PRODUCTS;
    const cached = get().products[categoryName];
    if (cached && (!globalSearch || Date.now() - get().searchLoadedAt < SEARCH_TTL_MS)) return cached;
    if (globalSearch && catalogRequest) return catalogRequest;

    const load = async () => {
      const [productsData, categories] = await Promise.all([
        globalSearch ? productService.getSearchCatalog() : productService.getProductsByCategoryName(categoryName),
        get().fetchCategories(),
      ]);
      const mapped = (productsData || []).map(p => {
        const category = globalSearch ? p.categories?.name || '' : categoryName;
        const variants = (p.product_variants || []).filter(v => v.is_active !== false);
        const hasVariants = !!p.has_variants;
        const prices = variants.map(v => Number(v.price)).filter(price => price > 0);

        const sellingPrice = hasVariants && prices.length
          ? Math.min(...prices)
          : (Number(p.price) || 0);

        const mrp = hasVariants && variants.length
          ? Math.max(...variants.map(v => Number(v.compare_price) || 0))
          : (Number(p.compare_price) || 0);

        const totalStock = hasVariants
          ? variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0)
          : (Number(p.stock) || 0);

        const firstVariantImage = hasVariants
          ? variants.find(v => v.images?.length > 0)?.images?.[0]
          : null;

        const productImgs = Array.isArray(p.images) && p.images.length > 0
          ? p.images
          : (p.image_url ? [p.image_url] : []);

        return {
          id: p.product_id || p.id,
          productId: p.product_id || p.id,
          img: firstVariantImage || p.image_url || (p.images && p.images[0]) || '/src/assets/cart/bangle1.webp',
          images: productImgs,
          name: p.name,
          sku: p.sku || variants.find(v => v.sku)?.sku || '',
          category,
          searchFields: productSearchFields({ ...p, category }, categories),
          desc: p.description || '',
          description: p.description || '',
          price: sellingPrice,
          compare_price: mrp,
          ...getProductOptions(p),
          stock: totalStock > 0 ? 'in-stock' : 'out-of-stock',
          stockQty: totalStock,
          isOutOfStock: totalStock <= 0,
          subcategory: p.subcategory || p.subcategories?.name || null,
          subcategory_id: p.subcategory_id || null,
          category_id: p.category_id,
          category_ids: p.category_ids || (p.category_id ? [p.category_id] : []),
        };
      });
      set(state => ({
        products: {
          ...state.products,
          [categoryName]: mapped
        },
        ...(globalSearch && { searchLoadedAt: Date.now() }),
      }));
      return mapped;
    };

    set({ loadingProducts: true });
    const request = load().catch(err => {
      console.error(`Error fetching products for category ${categoryName}:`, err);
      if (globalSearch) throw err;
      return [];
    }).finally(() => {
      if (globalSearch) catalogRequest = null;
      set({ loadingProducts: false });
    });
    if (globalSearch) catalogRequest = request;
    return request;
  },

  invalidateProductsCache: () => set({ products: {}, productDetails: {} }),

  fetchStoreSettings: async () => {
    try {
      const showOutOfStock = await settingsService.getShowOutOfStock();
      set({ showOutOfStock });
      return showOutOfStock;
    } catch (e) {
      console.warn('Failed to load store settings:', e);
      return get().showOutOfStock;
    }
  },

  setShowOutOfStock: async (val) => {
    const boolVal = Boolean(val);
    set(state => ({
      showOutOfStock: boolVal,
      products: {}, // Invalidate category products cache to reflect stock filter immediately
    }));
    await settingsService.setShowOutOfStock(boolVal);
  },

  loadProductById: async (productId) => {
    // If we have fresh productDetails AND already have name/desc, skip DB query
    const cachedDetails = get().productDetails[productId];
    const isFresh =
      cachedDetails?.base &&
      Object.prototype.hasOwnProperty.call(cachedDetails.base, 'description') &&
      (Date.now() - cachedDetails.cachedAt < PD_TTL_MS);
    const sel = get().selectedProduct;
    const sameSel = String(sel?.productId || sel?.id) === String(productId);

    let existingMeta = sameSel ? sel : null;
    if (!existingMeta) {
      for (const catList of Object.values(get().products || {})) {
        const found = (catList || []).find(p => String(p.productId || p.id) === String(productId));
        if (found) { existingMeta = found; break; }
      }
    }

    if (isFresh && existingMeta?.name) {
      const resolvedDesc = cachedDetails.base?.description ?? existingMeta.description ?? existingMeta.desc ?? '';
      const product = {
        ...existingMeta,
        id: productId,
        productId,
        desc: resolvedDesc,
        description: resolvedDesc,
        img: cachedDetails.images[0] || existingMeta.img,
        images: cachedDetails.images,
        has_variants: cachedDetails.base.has_variants,
      };
      get().setSelectedProduct(product);
      return product;
    }

    const { data, error } = await supabase
      .from('products')
      .select('product_id, name, description, price, compare_price, image_url, images, has_variants, categories!category_id(name), product_variants(price, compare_price, stock, images)')
      .eq('product_id', productId)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) return null;

    const variants = data.product_variants || [];
    const hasVariants = !!data.has_variants && variants.length > 0;
    const prices = variants.map(v => Number(v.price)).filter(Boolean);

    const productImgs = Array.isArray(data.images) && data.images.length > 0
      ? data.images
      : (data.image_url ? [data.image_url] : []);

    const product = {
      id: data.product_id,
      productId: data.product_id,
      name: data.name,
      desc: data.description || '',
      description: data.description || '',
      category: data.categories?.name,
      price: hasVariants ? Math.min(...prices) : Number(data.price) || 0,
      compare_price: hasVariants
        ? Math.max(...variants.map(v => Number(v.compare_price) || 0))
        : Number(data.compare_price) || 0,
      img: variants.find(v => v.images?.length)?.images?.[0] || data.image_url || productImgs[0] || '',
      images: productImgs,
      has_variants: hasVariants,
    };
    get().setSelectedProduct(product);
    return product;
  },

  // Caching Individual Product Details (images + price + variants)
  // Single embedded select with 5-minute TTL and in-flight deduplication
  fetchProductDetails: async (productId, { force = false } = {}) => {
    if (!productId) return null;
    const cached = get().productDetails[productId];

    // Cache hit only if within TTL and price/stock/description (base) is present
    if (
      !force &&
      cached?.base &&
      Object.prototype.hasOwnProperty.call(cached.base, 'description') &&
      (Date.now() - cached.cachedAt < PD_TTL_MS)
    ) {
      return cached;
    }

    // In-flight request deduplication
    if (inflightPd.has(productId)) {
      return inflightPd.get(productId);
    }

    const fetchPromise = (async () => {
      try {
        const { data, error } = await supabase
          .from('products')
          .select(`description, images, image_url, price, compare_price, sku, stock, stock_alert, sizes, colors, has_variants,
                   product_variants(variant_id, sku, size, color, price, compare_price, stock, stock_alert, images, is_active, created_at)`)
          .eq('product_id', productId)
          .maybeSingle();

        if (error || !data) return null;

        let rawImgs = [];
        if (Array.isArray(data.images) && data.images.length > 0) {
          rawImgs = data.images;
        } else if (data.image_url) {
          rawImgs = [data.image_url];
        }
        // De-duplicate URLs and filter out falsy/empty values
        const images = [...new Set(rawImgs.map(u => typeof u === 'string' ? u.trim() : u).filter(Boolean))];

        const rawVariants = data.product_variants || [];
        const variantRows = rawVariants
          .filter(v => v.is_active !== false)
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

        const baseData = {
          description: data.description ?? '',
          price: data.price,
          compare_price: data.compare_price,
          sku: data.sku,
          stock: data.stock,
          stock_alert: data.stock_alert,
          sizes: data.sizes,
          colors: data.colors,
          has_variants: data.has_variants,
        };

        const details = { cachedAt: Date.now(), images, base: baseData, variants: variantRows };
        const updatedCache = { ...get().productDetails, [productId]: details };
        set({ productDetails: updatedCache });
        return details;
      } catch (err) {
        console.error(`Error fetching product details for ${productId}:`, err);
        return null;
      } finally {
        inflightPd.delete(productId);
      }
    })();

    inflightPd.set(productId, fetchPromise);
    return fetchPromise;
  },

  validateProductImageCache: () => { },

  // Caching Orders
  fetchOrders: async (userId, { force = false } = {}) => {
    if (!userId) return [];
    const { ordersFetchedFor, orders } = get();
    if (!force && ordersFetchedFor === userId) return orders;

    set({ loadingOrders: true });
    try {
      const data = await orderService.getOrders(userId);
      set({ orders: data || [], loadingOrders: false, ordersFetchedFor: userId });
      return data || [];
    } catch (err) {
      console.error('Error fetching orders in store:', err);
      set({ loadingOrders: false });
      return [];
    }
  },

  invalidateOrders: () => set({ ordersFetchedFor: null }),

  refreshOrders: async (userId) => {
    return get().fetchOrders(userId, { force: true });
  },

  // --- Admin Order Badge ---
  fetchNewOrdersCount: async () => {
    try {
      const count = await orderService.getNewOrdersCount();
      set({ newOrdersCount: count });
      return count;
    } catch (err) {
      console.error('Error fetching new orders count:', err);
      return 0;
    }
  },

  subscribeToOrders: () => {
    get().fetchNewOrdersCount();

    let debounceTimer = null;
    const handleOrderChange = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        get().fetchNewOrdersCount();
      }, 300);
    };

    const channelName = `admin-orders-badge-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        handleOrderChange
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  },

  markOrdersRead: async (ids, read = true) => {
    if (!ids || ids.length === 0) return [];
    const prevCount = get().newOrdersCount;
    const prevOrders = get().orders;
    const prevSelected = get().selectedAdminOrder;

    let delta = 0;
    if (read) {
      const unreadCount = prevOrders.filter(o => ids.includes(o.id) && o.admin_read === false).length;
      delta = unreadCount > 0 ? -unreadCount : -ids.length;
    } else {
      const readCount = prevOrders.filter(o => ids.includes(o.id) && o.admin_read !== false).length;
      delta = readCount > 0 ? readCount : ids.length;
    }
    const optimisticCount = Math.max(0, prevCount + delta);

    set((state) => ({
      newOrdersCount: optimisticCount,
      orders: state.orders.map((o) =>
        ids.includes(o.id) ? { ...o, admin_read: Boolean(read) } : o
      ),
      selectedAdminOrder: state.selectedAdminOrder && ids.includes(state.selectedAdminOrder.id)
        ? { ...state.selectedAdminOrder, admin_read: Boolean(read) }
        : state.selectedAdminOrder,
    }));

    // Optimistically update admin list listeners (e.g. useAdminData)
    ids.forEach((id) => {
      get()._adminOrderListeners.forEach((fn) => {
        try {
          fn(id, { admin_read: Boolean(read) });
        } catch (_) { }
      });
    });

    try {
      const data = await orderService.setOrdersRead(ids, read);
      return data;
    } catch (err) {
      console.error('Failed to update orders read status:', err);
      set({
        newOrdersCount: prevCount,
        orders: prevOrders,
        selectedAdminOrder: prevSelected,
      });

      // Rollback admin list listeners
      ids.forEach((id) => {
        const prevOrder = prevOrders.find((o) => o.id === id);
        const prevRead = prevOrder ? prevOrder.admin_read : !read;
        get()._adminOrderListeners.forEach((fn) => {
          try {
            fn(id, { admin_read: prevRead });
          } catch (_) { }
        });
      });

      throw err;
    }
  },

  // --- Admin Order List & Realtime Sync Actions ---
  _adminOrderListeners: new Set(),
  registerAdminOrderListener: (listener) => {
    const listeners = get()._adminOrderListeners;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  updateOrderInList: (orderId, patch) => {
    if (!orderId || !patch) return;
    const currentSelected = get().selectedAdminOrder;
    const updatedSelected = currentSelected && currentSelected.id === orderId
      ? { ...currentSelected, ...patch }
      : currentSelected;

    set((state) => ({
      orders: state.orders.map((o) => (o.id === orderId ? { ...o, ...patch } : o)),
      selectedAdminOrder: updatedSelected,
    }));

    if (updatedSelected && currentSelected && currentSelected.id === orderId) {
      try {
        localStorage.setItem('anika_selected_admin_order', JSON.stringify(updatedSelected));
      } catch (_) { }
    }

    // Broadcast update to all registered admin listeners (e.g. useAdminData)
    get()._adminOrderListeners.forEach((fn) => {
      try {
        fn(orderId, patch);
      } catch (err) {
        console.error('Error in admin order listener:', err);
      }
    });
  },

  // --- Selected Product Actions ---
  setSelectedProduct: (product) => {
    set({ selectedProduct: product });
    if (product) {
      localStorage.setItem('anika_selected_product', JSON.stringify(product));
    } else {
      localStorage.removeItem('anika_selected_product');
    }
  },

  setSelectedAdminOrder: (orderOrFn) => {
    const nextOrder = typeof orderOrFn === 'function' ? orderOrFn(get().selectedAdminOrder) : orderOrFn;
    set({ selectedAdminOrder: nextOrder });
    if (nextOrder) {
      localStorage.setItem('anika_selected_admin_order', JSON.stringify(nextOrder));
    } else {
      localStorage.removeItem('anika_selected_admin_order');
    }
  },

  setSelectedAdminCustomer: (customerOrFn) => {
    const nextCustomer = typeof customerOrFn === 'function' ? customerOrFn(get().selectedAdminCustomer) : customerOrFn;
    set({ selectedAdminCustomer: nextCustomer });
    if (nextCustomer) {
      localStorage.setItem('anika_selected_admin_customer', JSON.stringify(nextCustomer));
    } else {
      localStorage.removeItem('anika_selected_admin_customer');
    }
  },

  // --- Cart Actions ---
  closeCartDrawer: () => set({ addedCartItemId: null, cartError: '' }),
  clearCartError: () => set({ cartError: '' }),

  addToCart: async (product, qty = 1, size = '', color = '') => {
    const productId = product.productId || product.id || product.product_id;
    if (!productId || !Number.isSafeInteger(qty) || qty < 1) return;
    const existing = get().cartItems.find(item => sameCartVariant(item, productId, size, color));
    const price = parsePrice(product.price);
    const mrp = parsePrice(product.originalPrice || product.original || product.compare_price);
    const item = existing || {
      productId,
      name: product.name,
      price,
      originalPrice: mrp > price ? mrp : 0,
      category: product.category,
      size: size || '',
      color: color || '',
      image: product.img || product.image || product.images?.[0] || '/src/assets/cart/bangle1.webp',
      deliveryDate: '2 - 3 Days',
    };
    return get().setCartQuantity(item, (existing?.qty || 0) + qty, true);
  },

  updateCartQty: (itemId, qty) => {
    const item = get().cartItems.find(row => row.id === itemId);
    if (item) return get().setCartQuantity(item, qty, false);
  },

  setCartQuantity: async (item, qty, openDrawer) => {
    const { user, cartItems, loadingCart, sessionLoading } = get();
    if (loadingCart || sessionLoading || !Number.isSafeInteger(qty) || qty < 1) return;
    // Take the lock before the first await so rapid taps cannot race the stock check.
    set({ loadingCart: true, cartError: '' });
    try {
      const { productId, size, color } = item;
      const matches = row => sameCartVariant(row, productId, size, color);
      const related = cartItems.filter(row => String(row.productId) === String(productId));
      if (!item.id) related.push(item);
      const checked = await cartService.checkStock(related);
      if (get().user?.id !== user?.id || get().cartItems !== cartItems) return;
      const current = checked.find(matches);
      const max = maxCartQty(current, checked);
      const refreshed = cartItems.map(row => checked.find(i => i.id === row.id) || row);
      if (qty > max) {
        const inCart = current.stock - max + (item.qty || 0);
        set({
          cartItems: refreshed,
          cartError: !current.stock ? 'This item is out of stock.'
            : inCart ? `Only ${current.stock} in stock. You already have ${inCart} in your cart.`
              : `Only ${current.stock} in stock. Please reduce the quantity.`,
        });
        return;
      }

      let updated;
      if (user) {
        if (item.id) await cartService.updateCartItemQty(item.id, qty);
        else await cartService.addCartItem(user.id, productId, qty, size, color);
        updated = await cartService.getCartItems(user.id);
      } else {
        const changed = { ...current, qty, id: item.id || `guest_${Date.now()}_${Math.random().toString(36).slice(2)}` };
        updated = refreshed.map(row => matches(row) ? changed : row);
        if (!item.id) updated.push(changed);
        saveGuestItems(GUEST_CART, updated);
      }
      if (get().user?.id !== user?.id) return;
      const saved = updated.find(matches);
      if (!saved || saved.qty !== qty) throw new Error('Cart change was not saved');
      set({ cartItems: updated, ...(openDrawer && { addedCartItemId: saved.id }) });
    } catch (error) {
      console.error('Cart update failed:', error);
      set({ cartError: 'Unable to update your cart. Please try again.' });
    } finally {
      if (get().user?.id === user?.id) set({ loadingCart: false });
    }
  },

  removeFromCart: async (itemId) => {
    set({ cartError: '' });
    const user = get().user;
    if (user) {
      set({ loadingCart: true });
      try {
        await cartService.deleteCartItems([itemId]);
        const updatedItems = await cartService.getCartItems(user.id);
        set({ cartItems: updatedItems, loadingCart: false });
      } catch (err) {
        console.error('Error removing from cart:', err);
        set({ loadingCart: false, cartError: 'Unable to remove this item. Please try again.' });
      }
    } else {
      const localCart = get().cartItems.filter(item => item.id !== itemId);
      set({ cartItems: localCart });
      saveGuestItems(GUEST_CART, localCart);
    }
  },

  removeSelectedFromCart: async (selectedIds) => {
    if (!selectedIds || selectedIds.length === 0) return;
    const user = get().user;
    if (user) {
      set({ loadingCart: true });
      try {
        await cartService.deleteCartItems(selectedIds);
        const updatedItems = await cartService.getCartItems(user.id);
        set({ cartItems: updatedItems, loadingCart: false });
      } catch (err) {
        console.error('Error removing selected from cart:', err);
        set({ loadingCart: false });
      }
    } else {
      const localCart = get().cartItems.filter(item => !selectedIds.includes(item.id));
      set({ cartItems: localCart });
      saveGuestItems(GUEST_CART, localCart);
    }
  },

  // --- Wishlist Actions ---
  dismissWishlistNotice: (notice) => {
    if (get().wishlistNotice === notice) set({ wishlistNotice: null });
  },

  toggleWishlist: async (product, { notify = true } = {}) => {
    const user = get().user;
    const productId = product.productId || product.id || product.product_id;
    if (!productId) return;
    const matchesProduct = item => String(item.id ?? item.productId) === String(productId);
    const exists = get().wishlistItems.some(matchesProduct);
    if (user) {
      set({ loadingWishlist: true });
      try {
        if (exists) {
          await wishlistService.deleteWishlistItem(user.id, productId);
        } else {
          await wishlistService.addWishlistItem(user.id, productId);
        }
        const updatedItems = await wishlistService.getWishlistItems(user.id);
        if (get().user?.id !== user.id) return false;
        if (updatedItems.some(matchesProduct) === exists) {
          throw new Error('Wishlist change was not confirmed');
        }
        set({ wishlistItems: updatedItems, loadingWishlist: false });
      } catch (err) {
        console.error('Error toggling wishlist:', err);
        if (get().user?.id === user.id) {
          set({
            loadingWishlist: false,
            wishlistNotice: { productId, type: 'error', message: 'Unable to update your wishlist. Please try again.' },
          });
        }
        return false;
      }
    } else {
      // Guest local update
      let localWishlist = [...get().wishlistItems];
      if (exists) {
        localWishlist = localWishlist.filter(item => !matchesProduct(item));
      } else {
        const price = parsePrice(product.price);
        const rawMrp = parsePrice(product.originalPrice || product.compare_price || 0);
        const originalPrice = rawMrp > price ? rawMrp : 0;
        const details = get().productDetails[productId];
        const options = details
          ? getProductOptions(details.base, details.variants)
          : { sizes: product.sizes, colors: product.colors };
        localWishlist.push({
          ...options,
          id: productId,
          productId: productId,
          name: product.name,
          price: price,
          originalPrice: originalPrice,
          category: product.category || '',
          qty: 1,
          image: product.img || product.image || (product.images && product.images[0]) || '/src/assets/cart/bangle1.webp',
          deliveryDate: '2 - 3 Days'
        });
      }
      set({ wishlistItems: localWishlist });
      saveGuestItems(GUEST_WISHLIST, localWishlist);
    }

    if (notify) {
      set({
        wishlistNotice: exists
          ? { productId, type: 'info', message: 'Item removed from wishlist.' }
          : { productId, type: 'success', message: 'Item added to Wishlist!' },
      });
    }
    return !exists;
  },

  removeFromWishlist: async (productId) => {
    const user = get().user;
    if (user) {
      set({ loadingWishlist: true });
      try {
        await wishlistService.deleteWishlistItem(user.id, productId);
        const updatedItems = await wishlistService.getWishlistItems(user.id);
        set({ wishlistItems: updatedItems, loadingWishlist: false });
      } catch (err) {
        console.error('Error removing from wishlist:', err);
        set({ loadingWishlist: false });
      }
    } else {
      const localWishlist = get().wishlistItems.filter(w => String(w.id) !== String(productId));
      set({ wishlistItems: localWishlist });
      saveGuestItems(GUEST_WISHLIST, localWishlist);
    }
  },

  removeSelectedFromWishlist: async (selectedProductIds) => {
    if (!selectedProductIds || selectedProductIds.length === 0) return;
    const user = get().user;
    if (user) {
      set({ loadingWishlist: true });
      try {
        // Get the DB IDs matching these product IDs for this user
        const currentWishlist = get().wishlistItems;
        const dbIdsToDelete = currentWishlist
          .filter(item => selectedProductIds.includes(item.id))
          .map(item => item.dbId)
          .filter(Boolean);

        await wishlistService.deleteWishlistItems(dbIdsToDelete);
        const updatedItems = await wishlistService.getWishlistItems(user.id);
        set({ wishlistItems: updatedItems, loadingWishlist: false });
      } catch (err) {
        console.error('Error removing selected from wishlist:', err);
        set({ loadingWishlist: false });
      }
    } else {
      const localWishlist = get().wishlistItems.filter(item => !selectedProductIds.includes(item.id));
      set({ wishlistItems: localWishlist });
      saveGuestItems(GUEST_WISHLIST, localWishlist);
    }
  },

  // --- Synchronization Actions (Merge guest state to DB) ---
  syncCartAndWishlist: async (userId) => {
    if (!userId || get().user?.id !== userId) return;
    set({ loadingCart: true, loadingWishlist: true });

    const syncList = async (key, stateKey, loadingKey, fetchItems, getChanges, upsert) => {
      let items;
      try {
        const guest = readGuestItems(key);
        items = await fetchItems(userId);
        if (get().user?.id !== userId) return;
        const changes = await getChanges(userId, guest, items);
        if (get().user?.id !== userId) return;
        if (changes.length) {
          await upsert(changes);
          if (get().user?.id !== userId) return;
          items = await fetchItems(userId);
        }
        if (guest.length && get().user?.id === userId) saveGuestItems(key, []);
      } catch (error) {
        // Keep local items for a retry on reload. The other list syncs independently.
        console.error(`Failed to sync ${stateKey}:`, error);
      } finally {
        if (get().user?.id === userId) {
          set({ [stateKey]: items || [], [loadingKey]: false });
        }
      }
    };

    await Promise.all([
      syncList(GUEST_CART, 'cartItems', 'loadingCart',
        cartService.getCartItems, getCartChanges, cartService.syncCartItems),
      syncList(GUEST_WISHLIST, 'wishlistItems', 'loadingWishlist',
        wishlistService.getWishlistItems, guestWishlistChanges, wishlistService.syncWishlistItems),
    ]);
  },
  syncProfileFromMetadata: async (user) => {
    if (!user?.id) return;

    const cleanName = clean(user.user_metadata?.name || user.user_metadata?.full_name);
    const cleanEmail = clean(user.email);
    const rawAuthPhone = user.phone ? `+${String(user.phone).replace(/^\+/, '')}` : '';
    const cleanPhone = clean(rawAuthPhone) || clean(user.user_metadata?.phone);
    const cacheKey = `anika_profile_synced_${user.id}`;
    const visitKey = `anika_last_visit_${user.id}`;
    const currentHash = `${cleanEmail || ''}|${cleanPhone || ''}|${cleanName || ''}`;

    let metadataSynced = false;
    let visitFresh = false;
    try {
      metadataSynced = sessionStorage.getItem(cacheKey) === currentHash;
      const lastVisitTs = Number(localStorage.getItem(visitKey) || 0);
      visitFresh = lastVisitTs > 0 && (Date.now() - lastVisitTs) < VISIT_THROTTLE_MS;
    } catch { }

    if (metadataSynced && visitFresh) {
      return; // Profile metadata and recent visit already recorded recently
    }

    if (inflightProfileSyncs.has(user.id)) {
      return inflightProfileSyncs.get(user.id);
    }

    const syncPromise = (async () => {
      const nowIso = new Date().toISOString();
      const updatePayload = {
        updated_at: nowIso,
      };
      if (cleanEmail) {
        updatePayload.email = cleanEmail;
      }
      if (cleanPhone) {
        updatePayload.phone = cleanPhone;
      }
      if (cleanName) {
        updatePayload.name = cleanName;
      }

      // Use UPDATE first to satisfy existing RLS UPDATE policy (no INSERT policy needed when row exists)
      const { data: updatedRows, error: updateError } = await supabase
        .from("profiles")
        .update(updatePayload)
        .eq("id", user.id)
        .select("id");

      let syncErr = updateError;
      if (!updateError && (!updatedRows || updatedRows.length === 0)) {
        const { error: upsertError } = await supabase
          .from("profiles")
          .upsert({ id: user.id, ...updatePayload }, { onConflict: "id" });
        syncErr = upsertError;
      }

      if (syncErr) {
        console.error("Profile sync failed:", syncErr);
      } else {
        try {
          sessionStorage.setItem(cacheKey, currentHash);
          localStorage.setItem(visitKey, String(Date.now()));
        } catch { }
      }
    })().finally(() => {
      inflightProfileSyncs.delete(user.id);
    });

    inflightProfileSyncs.set(user.id, syncPromise);
    return syncPromise;
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('anika_setting_changed', (e) => {
    if (e.detail?.key === 'show_out_of_stock') {
      useStore.setState({
        showOutOfStock: Boolean(e.detail.value),
        products: {},
      });
    }
  });
}