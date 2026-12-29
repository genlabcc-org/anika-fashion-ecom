export const ALL_PRODUCTS = 'All products';

// Normalize both sides so "chain" and "chains" produce the same ranking.
function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

function words(value) {
  return normalize(value)
    .replace(/\bnose\s*(?:pins?|studs?|oin)\b/g, 'nosepin')
    .replace(/\b(?:2nd|2nsd) (?:stud )?nose\b/g, 'nosepin')
    .replace(/\b(?:mookuthi|mookutthi|mukkuthi)\b/g, 'nosepin')
    .replace(/\bjh?um(?:k|kh)[ai]s?\b/g, 'jhumka')
    .replace(/\bhaarams?\b/g, 'haram')
    .replace(/\bear rings?\b/g, 'earring')
    .replace(/\b(ear|hip|waist|neck)(studs?|chains?)\b/g, '$1 $2')
    .replace(/\btoerings?\b/g, 'toe ring')
    .replace(/\b([a-z]{3,})ies\b/g, '$1y')
    .replace(/\b([a-z]+(?:ch|sh|ss|x))es\b/g, '$1')
    .replace(/\b[a-z]{3,}s\b/g, word => /(?:ss|us|is)$/.test(word) ? word : word.slice(0, -1));
}

const compact = value => normalize(value).replace(/ /g, '');

// Prefixes support live typing without finding "ring" inside "earring".
const matches = (text, term) => text.startsWith(term) || text.includes(' ' + term);

export function productSearchFields(product, categories = []) {
  const variants = (product.product_variants || []).filter(v => v.is_active !== false);
  const ids = new Set([product.category_id, ...(product.category_ids || [])].map(String));
  const names = categories
    .filter(c => c.is_active !== false && ids.has(String(c.category_id)))
    .map(c => c.name);
  const labels = [
    product.tags, product.keywords, product.search_keywords, product.material,
    // Legacy earrings have labels like "2nd/nosepin" in the size column.
    product.sizes, ...variants.map(v => v.size),
  ];
  return {
    name: words(product.name),
    skus: [product.sku, ...variants.map(v => v.sku)].map(compact).filter(Boolean),
    labels: words(labels.join(' ')),
    category: words([product.category, product.categories?.name, ...names].join(' ')),
    subcategory: words(product.subcategories?.name || product.subcategory),
    description: words(product.description || product.desc),
  };
}

// Some dual-purpose studs are listed only as "Baby Earstud". Explain the
// match without changing the product name used for checkout.
export function searchResultLabel(product, query) {
  const fields = product.searchFields;
  if (fields?.labels.includes('nosepin') && words(query).includes('nosepin') && !fields.name.includes('nosepin')) {
    return 'Nose pin';
  }
  return '';
}

export function rankProducts(products, query) {
  const phrase = words(query);
  if (!phrase) return [];
  const sku = compact(query);
  const terms = [...new Set(phrase.split(' '))];

  function score(product) {
    const { name, skus, labels, category, subcategory, description } = product.searchFields || productSearchFields(product);
    if (skus.includes(sku)) return 100;
    if (name === phrase) return 95;
    if (matches(name, phrase)) return 80;
    if (skus.some(code => code.includes(sku))) return 75;

    // Require every word, but allow them to appear in different fields.
    let total = 0;
    for (const term of terms) {
      if (matches(name, term)) total += 70;
      else if (matches(labels, term)) total += 60;
      else if (matches(subcategory, term)) total += 50;
      else if (matches(category, term)) total += 40;
      else if (matches(description, term)) total += 20;
      else return 0;
    }
    return total / terms.length;
  }

  return products
    .filter(product => product.is_active !== false)
    .map(product => ({ product, score: score(product) }))
    .filter(match => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(match => match.product);
}
