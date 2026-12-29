import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ALL_PRODUCTS, rankProducts, searchResultLabel } from "../utils/productSearch";
import { useStore } from "../hooks/useStore";
import "./SearchBar.css";

export default function SearchBar({
  className = "",
  onProductSelected,
  autoFocus = false,
  onClose,
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const fetchProducts = useStore(s => s.fetchProductsByCategory);

  const navigate = useNavigate();
  const setSelectedProduct = useStore((s) => s.setSelectedProduct);
  const showOutOfStock = useStore((s) => s.showOutOfStock);

  // Auto-focus when requested
  useEffect(() => {
    if (autoFocus) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [autoFocus]);

  // Close dropdown on outside click or touch
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, []);

  // Debounced search with race-condition guard
  useEffect(() => {
    const trimmed = query.trim();

    setResults([]);
    setFailed(false);
    if (trimmed.length < 2) {
      setLoading(false);
      setIsOpen(false);
      return;
    }

    setLoading(true);
    setIsOpen(true);
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const catalog = await fetchProducts(ALL_PRODUCTS);
        if (cancelled) return;
        const visible = showOutOfStock ? catalog : catalog.filter(p => !p.isOutOfStock);
        setResults(rankProducts(visible, trimmed));
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, showOutOfStock, fetchProducts]);

  const viewResults = () => {
    if (query.trim().length < 2) return;
    setIsOpen(false);
    onClose?.();
    navigate(`/category/all?q=${encodeURIComponent(query.trim())}`);
  };

  const handleSelectProduct = (product) => {
    setSelectedProduct(product);
    setIsOpen(false);
    setQuery("");
    setResults([]);
    if (onProductSelected) {
      onProductSelected(product);
    }
    if (onClose) {
      onClose();
    }
    navigate(`/product/${product.productId || product.id}`);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      setIsOpen(false);
      inputRef.current?.blur();
      if (onClose) {
        onClose();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      viewResults();
    }
  };

  const handleClear = () => {
    setQuery("");
    setResults([]);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  const showDropdown = isOpen && query.trim().length >= 2;

  return (
    <div className={`sb-container ${className}`} ref={containerRef}>
      <div className="sb-input-wrapper">
        <span className="sb-icon" aria-hidden="true">
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </span>

        <input
          ref={inputRef}
          type="text"
          className="sb-input"
          placeholder="Search jewellery, styles or SKU…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (query.trim().length >= 2) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          autoCorrect="off"
          spellCheck="false"
          aria-label="Search products by keyword or SKU"
        />

        {query.length > 0 && (
          <button
            type="button"
            className="sb-clear-btn"
            onClick={handleClear}
            aria-label="Clear search"
          >
            ×
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="sb-dropdown">
          {loading ? (
            <div className="sb-status sb-status--loading">
              <span className="sb-spinner" aria-hidden="true" />
              <span>Searching...</span>
            </div>
          ) : failed ? (
            <div className="sb-status" role="alert">Search unavailable. Please try again.</div>
          ) : results.length === 0 ? (
            <div className="sb-status sb-status--empty">
              No products found
            </div>
          ) : (
            <div className="sb-results-list">
              <button type="button" className="sb-view-all" onClick={viewResults}>
                View all {results.length} {results.length === 1 ? 'result' : 'results'} →
              </button>
              {results.slice(0, 6).map((product) => {
                const label = searchResultLabel(product, query) || product.category;
                const formattedPrice =
                  "₹" + Number(product.price || 0).toLocaleString("en-IN");

                return (
                  <button
                    type="button"
                    key={product.id}
                    className="sb-item"
                    onClick={() => handleSelectProduct(product)}
                  >
                    <img
                      src={product.img}
                      alt={product.name}
                      className="sb-item-img"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src = "/src/assets/cart/bangle1.webp";
                      }}
                    />
                    <div className="sb-item-info">
                      <div className="sb-item-title-row">
                        <span className="sb-item-name">{product.name}</span>
                        {product.sku && (
                          <span className="sb-item-sku">
                            {product.sku}
                          </span>
                        )}
                      </div>
                      <div className="sb-item-meta">
                        {label && (
                          <span className="sb-item-category">
                            {label}
                          </span>
                        )}
                        <span className="sb-item-price">{formattedPrice}</span>
                        {product.isOutOfStock && (
                          <span className="sb-item-stock-tag" style={{
                            fontSize: "10px",
                            fontWeight: 600,
                            color: "#b91c1c",
                            background: "#fee2e2",
                            padding: "1px 6px",
                            borderRadius: "4px",
                            textTransform: "uppercase",
                            letterSpacing: "0.3px",
                            marginLeft: "auto",
                          }}>
                            Out of Stock
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
