import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useStore } from "../hooks/useStore";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import Toast from "../components/Toast";
import { SkeletonProductCard } from "../components/ui/Skeleton";
import { productService } from "../services/productService";
import SEO from "../components/SEO";
import "./categorypage.css";

import { ALL_PRODUCTS, rankProducts, searchResultLabel } from "../utils/productSearch";
import { getNavPath } from "../services/categoryRoute";

const DESKTOP_ITEMS_PER_PAGE = 9;
const MOBILE_ITEMS_PER_PAGE = 10;
const EMPTY_PRODUCTS = [];


// ─── Loading Skeleton ─────────────────────────────────────────
const ProductSkeleton = () => <SkeletonProductCard />;

export default function CategoryPage({ category }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const globalSearch = category === ALL_PRODUCTS;
  const urlQuery = searchParams.get("q") || "";
  const subcategoryParam = searchParams.get("sub") || "";

  // Viewport detection for responsive items per page (Desktop: 9, Mobile: 10)
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth <= 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const itemsPerPage = isMobile ? MOBILE_ITEMS_PER_PAGE : DESKTOP_ITEMS_PER_PAGE;

  // Zustand Store Hooks
  const showOutOfStock = useStore(state => state.showOutOfStock);
  const products = useStore(state => state.products[category] || EMPTY_PRODUCTS);
  const loading = useStore(state => state.loadingProducts);
  const fetchProductsByCategory = useStore(state => state.fetchProductsByCategory);
  const wishlistItems = useStore(state => state.wishlistItems);
  const toggleWishlist = useStore(state => state.toggleWishlist);
  const setSelectedProduct = useStore(state => state.setSelectedProduct);

  const allCategories = useStore(state => state.categories)
  const wishlistProductIds = useMemo(() => new Set(wishlistItems.map(w => String(w.id))), [wishlistItems]);

  // Search and filter states
  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [searchFailed, setSearchFailed] = useState(false);
  const [stockStatus, setStockStatus] = useState({ inStock: true, outOfStock: showOutOfStock });
  const [selectedSizes, setSelectedSizes] = useState([]);
  const [priceFrom, setPriceFrom] = useState("");
  const [priceTo, setPriceTo] = useState("");
  const [sortBy, setSortBy] = useState("featured");
  const [sizeMenuOpen, setSizeMenuOpen] = useState(true);
  const [priceMenuOpen, setPriceMenuOpen] = useState(true);
  const [sortMenuOpen, setSortMenuOpen] = useState(true);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState("success");

  // Keep stockStatus in sync if admin toggles showOutOfStock
  useEffect(() => {
    setStockStatus(prev => ({
      ...prev,
      outOfStock: showOutOfStock ? prev.outOfStock : false,
    }));
  }, [showOutOfStock]);

  // Fetch products from database through store (cached automatically)
  useEffect(() => {
    let cancelled = false;
    setSearchFailed(false);
    fetchProductsByCategory(category).catch(() => {
      if (!cancelled) setSearchFailed(true);
    });
    return () => { cancelled = true; };
  }, [category, fetchProductsByCategory]);

  const DEFAULT_CATEGORIES = ["Rings", "Earrings", "Bracelets", "Bangles", "Necklaces", "Anklets"];

  const categoryOptions = useMemo(() => {
    const customNames = (allCategories || [])
      .filter(c => c.is_active !== false)
      .map(c => c.name)
      .filter(Boolean)
      .filter(name => !DEFAULT_CATEGORIES.some(d => d.toLowerCase() === name.toLowerCase()))
    return [ALL_PRODUCTS, ...DEFAULT_CATEGORIES, ...customNames];
  }, [allCategories]);


  useEffect(() => {
    setSearchQuery(urlQuery);
    setCurrentPage(1);
  }, [category, urlQuery]);

  // Keep filters while refining a query in the same category.
  useEffect(() => {
    setSelectedSizes([]);
    setPriceFrom("");
    setPriceTo("");
    setSortBy("featured");
  }, [category]);

  const sizeOptions = useMemo(() => {
    const sizes = new Set(products.flatMap(product => product.sizes || []));
    return [...sizes].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  }, [products]);

  const handleNavClick = (link) => {

    if (link == category) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    navigate(getNavPath(link, allCategories));
  };

  const showToast = (message, type = "success") => {
    setToastMessage(message);
    setToastType(type);
  };

  const handleWishlistToggle = async (e, product) => {
    e.stopPropagation();
    const isWishlisted = wishlistProductIds.has(String(product.id));
    await toggleWishlist(product);
    if (isWishlisted) {
      showToast("Removed from wishlist", "info");
    } else {
      showToast("Added to wishlist", "success");
    }
  };

  const handleCategorySelect = (e) => {
    const value = e.target.value;
    if (value === category) return;
    const path = value === ALL_PRODUCTS ? "/category/all" : getNavPath(value, allCategories);
    navigate(searchQuery.trim() ? `${path}?q=${encodeURIComponent(searchQuery.trim())}` : path);
  };

  const handleSearchSubmit = () => {
    const params = new URLSearchParams(searchParams);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    else params.delete("q");
    setSearchParams(params, { replace: true });
    setCurrentPage(1);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === "Enter") handleSearchSubmit();
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    if (urlQuery) {
      const params = new URLSearchParams(searchParams);
      params.delete("q");
      setSearchParams(params, { replace: true });
    }
    setCurrentPage(1);
  };

  const handleStockToggle = (key) => {
    setStockStatus(prev => ({ ...prev, [key]: !prev[key] }));
    setCurrentPage(1);
  };

  const handleSizeToggle = (size) => {
    setSelectedSizes(prev =>
      prev.includes(size) ? prev.filter(s => s !== size) : [...prev, size]
    );
    setCurrentPage(1);
  };

  const toggleSizeMenu = () => setSizeMenuOpen(prev => !prev);

  const toggleFilterPanel = () => setFilterPanelOpen(prev => !prev);

  // Filter and sort products
  const filteredProducts = useMemo(() => {
    const matches = searchQuery.trim() ? rankProducts(products, searchQuery) : products;
    let result = matches.filter(product => {
      // Filter by subcategory URL parameter if present (?sub=SubcategoryName)
      if (subcategoryParam.trim()) {
        const targetSub = subcategoryParam.trim().toLowerCase();
        const pSub = String(product.subcategory || product.subcategory_id || "").trim().toLowerCase();
        if (pSub !== targetSub) {
          return false;
        }
      }

      const isProdOutOfStock =
        product.isOutOfStock ||
        product.stock === "out-of-stock" ||
        (typeof product.stock === "number" && product.stock <= 0) ||
        (product.stockQty !== undefined && product.stockQty <= 0);

      // If admin disabled displaying out-of-stock products, exclude them from website
      if (!showOutOfStock && isProdOutOfStock) return false;

      const inStockMatch = stockStatus.inStock && !isProdOutOfStock;
      const outOfStockMatch = stockStatus.outOfStock && isProdOutOfStock;
      if (!stockStatus.inStock && !stockStatus.outOfStock) return false;
      if (stockStatus.inStock && !stockStatus.outOfStock && !inStockMatch) return false;
      if (!stockStatus.inStock && stockStatus.outOfStock && !outOfStockMatch) return false;

      if (selectedSizes.length > 0) {
        const hasMatchingSize = product.sizes?.some(size => selectedSizes.includes(size));
        if (!hasMatchingSize) return false;
      }

      // Price filter (From / To)
      const pPrice = Number(product.price) || 0;
      if (priceFrom !== "" && !isNaN(Number(priceFrom))) {
        if (pPrice < Number(priceFrom)) return false;
      }
      if (priceTo !== "" && !isNaN(Number(priceTo))) {
        if (pPrice > Number(priceTo)) return false;
      }

      return true;
    });

    // Sorting
    if (sortBy === "price-low-high") {
      result = [...result].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (sortBy === "price-high-low") {
      result = [...result].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    } else if (sortBy === "name-asc") {
      result = [...result].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortBy === "name-desc") {
      result = [...result].sort((a, b) => (b.name || "").localeCompare(a.name || ""));
    }

    return result;
  }, [products, searchQuery, stockStatus, showOutOfStock, selectedSizes, subcategoryParam, priceFrom, priceTo, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  const currentItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredProducts.slice(start, start + itemsPerPage);
  }, [filteredProducts, currentPage, itemsPerPage]);


  const getPageNumbers = (current, total) => {
    const delta = 1;
    const pages = [];

    const range = [];
    for (let i = Math.max(2, current - delta); i <= Math.min(total - 1, current + delta); i++) {
      range.push(i);
    }

    pages.push(1);
    if (range[0] > 2) pages.push("...");
    pages.push(...range);
    if (range[range.length - 1] < total - 1) pages.push("...");
    if (total > 1) pages.push(total);

    return pages;
  }

  const handlePageChange = (direction) => {
    if (direction === "prev" && currentPage > 1) {
      setCurrentPage(prev => prev - 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (direction === "next" && currentPage < totalPages) {
      setCurrentPage(prev => prev + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleProductCardClick = (product) => {
    const hasMrp = Number(product.compare_price) > Number(product.price) && Number(product.price) > 0;
    const formattedProduct = {
      ...product,
      price: `₹${product.price}.00`,
      original: hasMrp ? `₹${product.compare_price}.00` : "",
      category: product.category || category
    };
    setSelectedProduct(formattedProduct);
    navigate(`/product/${product.productId || product.id}`);
  };

  const navCategoryPath = globalSearch ? "/category/all" : getNavPath(category, allCategories);
  const seoTitle = subcategoryParam
    ? `${subcategoryParam} - ${category} Collection`
    : `${category} Collection`;
  const seoDescription = `Explore our handcrafted ${category.toLowerCase()}${subcategoryParam ? ' in ' + subcategoryParam : ''
    } collection at ANIKA. Premium finish, bridal & festive designs with fast delivery across India.`;
  const seoBreadcrumbs = [
    { name: 'Home', path: '/' },
    { name: category, path: navCategoryPath },
    ...(subcategoryParam ? [{ name: subcategoryParam, path: `${navCategoryPath}?sub=${encodeURIComponent(subcategoryParam)}` }] : []),
  ];
  const itemListSchema = Array.isArray(products) && products.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${category} Collection - ANIKA Jewellery`,
    itemListElement: products.slice(0, 12).map((p, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      url: `https://www.anikafashion.in/product/${p.productId || p.id}`,
      name: p.name,
    })),
  } : null;

  return (
    <div className="categorypage-root">
      <SEO
        title={globalSearch ? "Search jewellery" : seoTitle}
        noindex={globalSearch || !!urlQuery}
        description={seoDescription}
        keywords={[category.toLowerCase(), `${category.toLowerCase()} jewellery`, 'handcrafted jewellery', 'luxury fashion jewellery', 'anika jewellery']}
        canonical={navCategoryPath}
        breadcrumbs={seoBreadcrumbs}
        schema={globalSearch ? null : itemListSchema}
      />
      <SiteHeader activeLink={category} onLinkClick={handleNavClick} />

      <div className="search-bar-container">
        <div className="search-bar-wrapper">
          <div className="category-select-wrapper">
            <select value={category} onChange={handleCategorySelect} className="category-dropdown-select">
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div className="search-input-field-wrapper">
            <input
              type="text"
              placeholder={`Search ${category.toLowerCase()}...`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              onKeyDown={handleSearchKeyDown}
              className="search-input-field"
            />
            {searchQuery && (
              <button type="button" onClick={handleClearSearch} className="search-input-clear-btn">✕</button>
            )}
            <button type="button" onClick={handleSearchSubmit} className="search-input-submit-btn">
              <svg viewBox="0 0 24 24" fill="none" width="18" height="18" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </button>
          </div>

          <button type="button" onClick={() => navigate("/cart")} className="search-view-cart-btn">
            <svg viewBox="0 0 24 24" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="2">
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            View Cart
          </button>
        </div>
      </div>

      <div className="categorypage-main-layout">
        <aside className="categorypage-sidebar">
          {/* ─── Filter and Sort trigger (replaces Stock Status header) ─── */}
          <button
            type="button"
            onClick={toggleFilterPanel}
            className="filter-sort-toggle-btn"
          >
            <svg viewBox="0 0 24 24" fill="none" width="18" height="18" stroke="currentColor" strokeWidth="2">
              <line x1="4" y1="6" x2="20" y2="6" />
              <circle cx="9" cy="6" r="2" fill="#fff" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <circle cx="15" cy="12" r="2" fill="#fff" />
              <line x1="4" y1="18" x2="20" y2="18" />
              <circle cx="11" cy="18" r="2" fill="#fff" />
            </svg>
            <span>Filter and sort</span>
          </button>

          {filterPanelOpen && (
            <>
              {/* ─── Sort By Section ─── */}
              <div className="sidebar-filter-section border-top">
                <button type="button" onClick={() => setSortMenuOpen(prev => !prev)} className="filter-collapse-header-btn">
                  <span className="filter-title-text">Sort By</span>
                  <svg className={`filter-chevron-icon ${sortMenuOpen ? "rotated" : ""}`} viewBox="0 0 24 24" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="2.5">
                    <path d="M18 15l-6-6-6 6" strokeLinecap="round" />
                  </svg>
                </button>
                {sortMenuOpen && (
                  <div className="filter-options-content">
                    <select
                      className="filter-sort-select"
                      value={sortBy}
                      onChange={(e) => { setSortBy(e.target.value); setCurrentPage(1); }}
                    >
                      <option value="featured">Featured / Default</option>
                      <option value="price-low-high">Price: Low to High</option>
                      <option value="price-high-low">Price: High to Low</option>
                      <option value="name-asc">Name: A to Z</option>
                      <option value="name-desc">Name: Z to A</option>
                    </select>
                  </div>
                )}
              </div>

              {/* ─── Price Filter Section (From / To) ─── */}
              <div className="sidebar-filter-section border-top">
                <button type="button" onClick={() => setPriceMenuOpen(prev => !prev)} className="filter-collapse-header-btn">
                  <span className="filter-title-text">Price (₹)</span>
                  <svg className={`filter-chevron-icon ${priceMenuOpen ? "rotated" : ""}`} viewBox="0 0 24 24" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="2.5">
                    <path d="M18 15l-6-6-6 6" strokeLinecap="round" />
                  </svg>
                </button>
                {priceMenuOpen && (
                  <div className="filter-price-range-container">
                    <div className="filter-price-inputs-row">
                      <div className="filter-price-field">
                        <label className="filter-price-label">From</label>
                        <div className="filter-price-input-wrapper">
                          <span className="filter-currency-symbol">₹</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="Min"
                            value={priceFrom}
                            onChange={(e) => { setPriceFrom(e.target.value); setCurrentPage(1); }}
                            className="filter-price-input"
                          />
                        </div>
                      </div>
                      <span className="filter-price-separator">–</span>
                      <div className="filter-price-field">
                        <label className="filter-price-label">To</label>
                        <div className="filter-price-input-wrapper">
                          <span className="filter-currency-symbol">₹</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="Max"
                            value={priceTo}
                            onChange={(e) => { setPriceTo(e.target.value); setCurrentPage(1); }}
                            className="filter-price-input"
                          />
                        </div>
                      </div>
                    </div>
                    {(priceFrom !== "" || priceTo !== "") && (
                      <button
                        type="button"
                        onClick={() => { setPriceFrom(""); setPriceTo(""); setCurrentPage(1); }}
                        className="filter-price-clear-btn"
                      >
                        Clear price
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* ─── Stock Status Section ─── */}
              <div className="sidebar-filter-section border-top">
                <h3 className="filter-title-no-collapse">Stock Status</h3>
                <div className="filter-options-content">
                  <label className="checkbox-item-label">
                    <input type="checkbox" className="filter-checkbox-input" checked={stockStatus.inStock} onChange={() => handleStockToggle("inStock")} />
                    <span className="checkbox-custom-box"></span>
                    <span className="checkbox-item-text">In Stock</span>
                  </label>
                  {showOutOfStock && (
                    <label className="checkbox-item-label">
                      <input type="checkbox" className="filter-checkbox-input" checked={stockStatus.outOfStock} onChange={() => handleStockToggle("outOfStock")} />
                      <span className="checkbox-custom-box"></span>
                      <span className="checkbox-item-text">Out of Stock</span>
                    </label>
                  )}
                </div>
              </div>

              {/* ─── Size Section ─── */}
              {sizeOptions.length > 0 && (
                <div className="sidebar-filter-section border-top">
                  <button type="button" onClick={toggleSizeMenu} className="filter-collapse-header-btn">
                    <span className="filter-title-text">Size</span>
                    <svg className={`filter-chevron-icon ${sizeMenuOpen ? "rotated" : ""}`} viewBox="0 0 24 24" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="2.5">
                      <path d="M18 15l-6-6-6 6" strokeLinecap="round" />
                    </svg>
                  </button>
                  {sizeMenuOpen && (
                    <div className="filter-options-content size-list-layout">
                      {sizeOptions.map(size => (
                        <label key={size} className="checkbox-item-label">
                          <input type="checkbox" className="filter-checkbox-input" checked={selectedSizes.includes(size)} onChange={() => handleSizeToggle(size)} />
                          <span className="checkbox-custom-box"></span>
                          <span className="checkbox-item-text">Size {size}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </aside>

        <main className="categorypage-content-panel">
          <nav className="breadcrumbs-nav-panel">
            <span onClick={() => navigate("/")} className="breadcrumb-nav-link">Home</span>
            <span className="breadcrumb-nav-separator">/</span>
            <span onClick={() => navigate(navCategoryPath)} className="breadcrumb-nav-link">{category}</span>
            {subcategoryParam && (
              <>
                <span className="breadcrumb-nav-separator">/</span>
                <span className="breadcrumb-nav-current-page">{subcategoryParam}</span>
              </>
            )}
          </nav>

          <div className="search-results-summary-header">
            <h2 className="search-query-results-title">
              {searchQuery || (globalSearch ? ALL_PRODUCTS : subcategoryParam ? `${category} — ${subcategoryParam}` : `All ${category}`)}
            </h2>
            <span className="search-results-divider-line"></span>
            <span className="search-results-count-badge">
              {loading ? "Loading..." : `${filteredProducts.length} Results`}
            </span>
          </div>

          {loading ? (
            // ─── Loading Skeleton Grid ─────────────────────────────
            <div className="product-results-grid">
              {Array.from({ length: 7 }).map((_, i) => (
                <ProductSkeleton key={i} />
              ))}
            </div>
          ) : searchFailed ? (
            <div className="results-empty-state-card" role="alert">
              Search unavailable. Please refresh and try again.
            </div>
          ) : currentItems.length === 0 ? (
            // ─── Empty State ───────────────────────────────────────
            <div className="results-empty-state-card">
              <svg viewBox="0 0 24 24" fill="none" width="48" height="48" stroke="#888" strokeWidth="1.5">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <h3 className="empty-state-title">No products found</h3>
              <p className="empty-state-subtitle">
                {subcategoryParam
                  ? `No products in "${subcategoryParam}" subcategory yet. Check back soon!`
                  : (products.length === 0
                    ? "No products in this category yet. Check back soon!"
                    : "No items match your filters. Try adjusting your search criteria.")}
              </p>
              {products.length > 0 && (
                <button type="button" onClick={() => {
                  handleClearSearch();
                  setSelectedSizes([]);
                  setStockStatus({ inStock: true, outOfStock: showOutOfStock });
                  setPriceFrom("");
                  setPriceTo("");
                  setSortBy("featured");
                }} className="empty-state-reset-btn">
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            // ─── Product Grid ──────────────────────────────────────
            <>
              <div className="product-results-grid">
                {currentItems.map(product => {
                  const label = searchResultLabel(product, searchQuery);
                  const isWishlisted = wishlistProductIds.has(String(product.id));
                  const isProdOutOfStock =
                    product.isOutOfStock ||
                    product.stock === "out-of-stock" ||
                    (typeof product.stock === "number" && product.stock <= 0) ||
                    (product.stockQty !== undefined && product.stockQty <= 0);

                  return (
                    <article
                      key={product.id}
                      onClick={() => handleProductCardClick(product)}
                      className={`grid-product-card ${isProdOutOfStock ? "grid-product-card--out-of-stock" : ""}`}
                    >
                      <div className="product-card-image-wrapper">
                        <img
                          src={productService.getResizedImageUrl(product.img, 'card')}
                          alt={product.name}
                          className="product-card-image-display"
                          loading="lazy"
                        />
                        {isProdOutOfStock && (
                          <span className="product-card-out-of-stock-badge">Out of Stock</span>
                        )}
                        <button
                          type="button"
                          aria-label="Toggle wishlist"
                          aria-pressed={isWishlisted}
                          onClick={(e) => handleWishlistToggle(e, product)}
                          className={`product-card-wishlist-toggle-btn ${isWishlisted ? "active" : ""}`}
                        >
                          <svg viewBox="0 0 24 24" fill={isWishlisted ? "#C42049" : "none"} stroke={isWishlisted ? "#C42049" : "#ffffff"} strokeWidth="2">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                          </svg>
                        </button>
                      </div>

                      <div className="product-card-body-details">
                        <h3 className="product-card-title-text">{product.name}</h3>
                        {/* <p className="product-card-subtitle-desc">{product.desc}</p> */}
                        <div className="product-card-price-row">
                          <span className="price-tag-now">₹{product.price}</span>
                          {Number(product.compare_price) > Number(product.price) && (
                            <span className="price-tag-was">₹{product.compare_price}</span>
                          )}
                          {/* {isProdOutOfStock && (
                            <span className="product-card-stock-tag">Out of stock</span>
                          )} */}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="pagination-bar-wrapper">
                <button
                  type="button"
                  onClick={() => handlePageChange("prev")}
                  disabled={currentPage === 1}
                  className="pagination-arrow-button"
                  aria-label="Previous page"
                >
                  <svg viewBox="0 0 24 24" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>

                <div className="pagination-numbers-row">
                  {getPageNumbers(currentPage, totalPages).map((p, i) =>
                    p == "..." ? (
                      <span key={`ellipsis-${i}`} className="pagination-ellipsis">…</span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setCurrentPage(p);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className={`pagination-number-btn ${currentPage === p ? "active" : ""}`}
                      >
                        {p}
                      </button>
                    )
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handlePageChange("next")}
                  disabled={currentPage === totalPages}
                  className="pagination-arrow-button"
                  aria-label="Next page"
                >
                  <svg viewBox="0 0 24 24" fill="none" width="16" height="16" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>

                </button>
              </div>
            </>
          )}
        </main>
      </div>

      <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage("")} />
      <SiteFooter />
    </div>
  );
}