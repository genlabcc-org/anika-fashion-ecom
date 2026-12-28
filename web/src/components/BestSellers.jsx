import React, { useState, useEffect } from 'react';
import { useStore } from '../hooks/useStore';
import { productService } from '../services/productService';
import { SkeletonProductCard } from './ui/Skeleton';
import './BestSellers.css';

const DISPLAY_LIMIT = 8;
const CANDIDATE_LIMIT = 24;

export default function BestSellers({ onProductClick }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const wishlistItems = useStore((state) => state.wishlistItems);
  const toggleWishlist = useStore((state) => state.toggleWishlist);
  const showOutOfStock = useStore((state) => state.showOutOfStock);

  const wishlistProductIds = wishlistItems.map((w) => String(w.id || w.productId));

  useEffect(() => {
    let isMounted = true;

    const fetchBestSellers = async () => {
      try {
        // Fetch top 24 ranked best-selling products so filtering out-of-stock still yields 8 items
        const data = await productService.getBestSellers(CANDIDATE_LIMIT);

        const mapped = (data || []).map((p) => {
          const variants = p.product_variants || [];
          const hasVariants = !!p.has_variants && variants.length > 0;

          const totalStock = hasVariants
            ? variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0)
            : (Number(p.stock) || 0);

          const isOutOfStock = totalStock <= 0;

          const variantPrices = hasVariants
            ? variants.map((v) => Number(v.price)).filter((n) => Number.isFinite(n) && n > 0)
            : [];
          const sellingPrice = hasVariants && variantPrices.length > 0
            ? Math.min(...variantPrices)
            : (Number(p.price) || 0);

          const mrp = hasVariants
            ? Math.max(...variants.map((v) => Number(v.compare_price) || 0))
            : (Number(p.compare_price) || 0);

          const firstVariantImage = hasVariants
            ? variants.find((v) => v.images?.length > 0)?.images?.[0]
            : null;

          const img =
            firstVariantImage ||
            (Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : (p.image_url || ''));

          const categoryName = p.categories?.name || '';
          const discountPct =
            mrp > sellingPrice && sellingPrice > 0
              ? Math.round(((mrp - sellingPrice) / mrp) * 100)
              : 0;

          return {
            id: p.product_id,
            productId: p.product_id,
            name: p.name,
            desc: p.description || '',
            description: p.description || '',
            img,
            images: Array.isArray(p.images) && p.images.length > 0 ? p.images : (p.image_url ? [p.image_url] : []),
            category: categoryName,
            categorySlug: p.categories?.slug || '',
            price: sellingPrice ? `₹${sellingPrice.toLocaleString('en-IN')}` : '',
            original: mrp && mrp > sellingPrice ? `₹${mrp.toLocaleString('en-IN')}` : '',
            rawPrice: sellingPrice,
            rawMrp: mrp,
            discountPct,
            has_variants: hasVariants,
            stock: totalStock,
            isOutOfStock,
            totalSold: Number(p.total_sold) || 0,
            show_out_of_stock: p.show_out_of_stock !== false,
          };
        });

        if (isMounted) {
          setProducts(mapped);
          setLoading(false);
        }
      } catch (err) {
        console.error('Failed to load best sellers:', err);
        if (isMounted) setLoading(false);
      }
    };

    fetchBestSellers();
    return () => {
      isMounted = false;
    };
  }, []);

  const visibleProducts = products
    .filter((p) => !p.isOutOfStock || (showOutOfStock && p.show_out_of_stock !== false))
    .slice(0, DISPLAY_LIMIT);

  const handleWishlistClick = (e, product) => {
    e.stopPropagation();
    toggleWishlist({
      id: product.id,
      productId: product.id,
      name: product.name,
      category: product.category,
      img: product.img,
      price: product.rawPrice,
      compare_price: product.rawMrp > product.rawPrice ? product.rawMrp : 0,
      originalPrice: product.rawMrp > product.rawPrice ? product.rawMrp : 0,
    });
  };

  return (
    <section className="best-sellers-section">
      <div className="best-sellers-header">
        <span className="best-sellers-eyebrow">Customer Favorites</span>
        <h2 className="best-sellers-title">Best Sellers</h2>
        <p className="best-sellers-subtitle">
          Our most coveted pieces, cherished for their enduring craftsmanship and elegance.
        </p>
      </div>

      {loading ? (
        <div className="best-sellers-grid">
          {Array.from({ length: DISPLAY_LIMIT }).map((_, i) => (
            <SkeletonProductCard key={i} />
          ))}
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="best-sellers-empty">
          <p>No products available currently. Check back soon!</p>
        </div>
      ) : (
        <div className="best-sellers-grid">
          {visibleProducts.map((product) => {
            const isWishlisted = wishlistProductIds.includes(String(product.id));
            return (
              <article
                key={product.id}
                className={`best-seller-card ${product.isOutOfStock ? "best-seller-card--out-of-stock" : ""}`}
                onClick={() => onProductClick && onProductClick(product)}
              >
                <div className="best-seller-img-box">
                  {product.isOutOfStock ? (
                    <span className="best-seller-out-of-stock-badge">
                      Out of Stock
                    </span>
                  ) : product.discountPct > 0 ? (
                    <span className="best-seller-offer-badge">
                      {product.discountPct}% Off
                    </span>
                  ) : null}

                  <button
                    type="button"
                    aria-label="Toggle Wishlist"
                    aria-pressed={isWishlisted}
                    className={`best-seller-wishlist-btn ${isWishlisted ? 'active' : ''}`}
                    onClick={(e) => handleWishlistClick(e, product)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill={isWishlisted ? '#C42049' : 'none'}
                      stroke={isWishlisted ? '#C42049' : '#444'}
                      strokeWidth="2"
                    >
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  </button>

                  <img
                    src={productService.getResizedImageUrl(product.img, 'card')}
                    alt={product.name}
                    className="best-seller-img"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = product.img || '/src/assets/cart/bangle1.webp';
                    }}
                  />
                </div>

                <div className="best-seller-info">
                  {product.category && (
                    <span className="best-seller-category">{product.category}</span>
                  )}
                  <h3 className="best-seller-name">{product.name}</h3>
                  <div className="best-seller-price-row">
                    <span className="best-seller-price">{product.price}</span>
                    {product.original && (
                      <span className="best-seller-original">{product.original}</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
