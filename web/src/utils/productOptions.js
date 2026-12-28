const clean = value => String(value ?? '').trim();

// Older listings used the required size field for jewellery types. Compare
// without spaces or case so those labels never become selectable sizes.
const nonSizeLabels = new Set([
  '2nd/nosepin', '2ndstud/nosepin', '2nd/nose', '2nsd/nosepin', '2nd/noseoin',
  'earcuff', 'bugadi', 'n/a', 'none', '-', 'onesize', 'freesize',
]);

export function productSize(value) {
  const size = clean(value);
  return nonSizeLabels.has(size.toLowerCase().replace(/\s+/g, '')) ? '' : size;
}

function options(values, normalize = clean) {
  const list = Array.isArray(values) ? values : clean(values).split(',');
  return [...new Set(list.map(normalize).filter(Boolean))];
}

export function getProductOptions(product, variants = product?.product_variants) {
  if (!product?.has_variants) {
    return { sizes: options(product?.sizes, productSize), colors: options(product?.colors) };
  }

  // Variant rows take precedence over any old product-level options.
  const rows = (variants || []).filter(row => row.is_active !== false);
  const sizes = options(rows.map(row => row.size), productSize);
  const colors = options(rows.map(row => row.color));

  // A value shared by every row isn't a choice when only the other option varies.
  return {
    sizes: colors.length > 1 && sizes.length === 1 && rows.every(row => productSize(row.size)) ? [] : sizes,
    colors: sizes.length > 1 && colors.length === 1 && rows.every(row => clean(row.color)) ? [] : colors,
  };
}

export function resolveSelection(product, variants = [], requestedSize, requestedColor) {
  const { sizes, colors } = getProductOptions(product, variants);
  const selectedSize = sizes.includes(requestedSize) ? requestedSize : '';
  const matchingRows = product?.has_variants
    ? variants.filter(row => row.is_active !== false && (!selectedSize || productSize(row.size) === selectedSize))
    : [];
  const availableColors = product?.has_variants && selectedSize && colors.length
    ? options(matchingRows.map(row => row.color))
    : colors;
  const selectedColor = availableColors.includes(requestedColor) ? requestedColor : availableColors[0] || '';
  const selectedVariant = sizes.length && !selectedSize
    ? null
    : matchingRows.find(row => !selectedColor || clean(row.color) === selectedColor) || null;

  return { sizes, availableColors, selectedSize, selectedColor, selectedVariant };
}

export function wishlistOptionLabel(item) {
  if (item.sizes?.length && item.colors?.length) return 'Select Size & Colour';
  if (item.sizes?.length) return 'Select Size';
  if (item.colors?.length) return 'Select Colour';
  // Older guest wishlists and some home page cards lack option data.
  if (!item.sizes || !item.colors) return 'View Product';
  return null;
}
