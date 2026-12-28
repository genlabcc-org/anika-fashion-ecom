function amount(value) {
  // Product cards can pass a formatted price while the details are loading.
  const number = Number(typeof value === 'string' ? value.replace(/[₹,\s]/g, '') : value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

export function getProductPrice({ base, card, variants = [], selectedVariant, selectedColor }) {
  let source = selectedVariant;
  let isStartingPrice = false;

  if (base?.has_variants && !selectedVariant) {
    const priced = variants.filter(row =>
      row.is_active !== false && amount(row.price) &&
      (!selectedColor || row.color?.trim() === selectedColor)
    );
    const available = priced.filter(row => Number(row.stock) > 0);
    const choices = available.length ? available : priced;
    for (const row of choices) {
      if (!source || amount(row.price) < amount(source.price)) source = row;
    }
    isStartingPrice = choices.some(row => amount(row.price) !== amount(source.price));
  }

  // Keep the MRP paired with its selling price, including after selection.
  source ??= amount(base?.price) ? base : card;
  return {
    payPrice: amount(source?.price),
    strikePrice: amount(source?.compare_price),
    isStartingPrice,
  };
}
