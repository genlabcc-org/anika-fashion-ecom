const CRAWLER_REGEX = /facebookexternalhit|Facebot|meta-externalagent|WhatsApp|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Pinterest|Discordbot|Googlebot|bingbot|DuckDuckBot|YandexBot/i;

export function isCrawler(userAgent) {
  return CRAWLER_REGEX.test(userAgent || '');
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toAbsoluteImageUrl(url, defaultOrigin) {
  if (!url) return `${defaultOrigin}/meta-tag.png`;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (url.startsWith('//')) {
    return `https:${url}`;
  }
  return `${defaultOrigin}${url.startsWith('/') ? '' : '/'}${url}`;
}

export async function productPreview(productId, siteOrigin, env) {
  const defaultTitle = 'ANIKA - Handcrafted Luxury Jewellery';
  const defaultDesc = 'Discover handcrafted fashion jewellery for every occasion. Draped in elegance.';
  const defaultImage = `${siteOrigin}/meta-tag.png`;
  const canonicalUrl = productId ? `${siteOrigin}/product/${encodeURIComponent(productId)}` : siteOrigin;

  let title = defaultTitle;
  let description = defaultDesc;
  let imageUrl = defaultImage;
  let numericPrice = 0;

  const supabaseUrl = (env.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (productId && supabaseUrl && supabaseKey) {
    try {
      const restEndpoint = `${supabaseUrl}/rest/v1/products?product_id=eq.${encodeURIComponent(productId)}&is_active=eq.true&select=product_id,name,description,price,compare_price,image_url,images,product_variants(price,compare_price,stock,images)`;
      
      const response = await fetch(restEndpoint, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Accept: 'application/json',
        },
      });

      if (response.ok) {
        const rows = await response.json();
        const data = rows && rows[0];

        if (data) {
          const variants = data.product_variants || [];
          const hasVariants = variants.length > 0;
          const prices = variants.map(v => Number(v.price)).filter(Boolean);

          const sellingPrice = hasVariants && prices.length > 0 ? Math.min(...prices) : Number(data.price) || 0;
          numericPrice = sellingPrice;
          const priceStr = sellingPrice ? `₹${sellingPrice.toLocaleString('en-IN')}` : '';

          const rawImage = variants.find(v => v.images?.length > 0)?.images?.[0] || data.image_url || data.images?.[0];
          imageUrl = toAbsoluteImageUrl(rawImage, siteOrigin);

          if (data.name) {
            title = `${data.name} | ANIKA`;
          }

          const cleanDesc = (data.description || '')
            .replace(/<[^>]*>/g, '')
            .replace(/\s+/g, ' ')
            .trim();

          if (priceStr && cleanDesc) {
            description = `${priceStr} - ${cleanDesc}`;
          } else if (cleanDesc) {
            description = cleanDesc;
          } else if (priceStr) {
            description = `${priceStr} - Handcrafted luxury jewellery from Anika.`;
          }

          if (description.length > 200) {
            description = `${description.slice(0, 197)}...`;
          }
        }
      }
    } catch (err) {
      console.error('[OpenGraph] Failed to fetch product metadata:', err);
    }
  }

  const previewRedirectUrl = `/product/${productId ? encodeURIComponent(productId) : ''}?from=preview`;

  const schemaJson = JSON.stringify({
    "@context": "https://schema.org/",
    "@type": "Product",
    "name": title.replace(' | ANIKA', ''),
    "image": [imageUrl],
    "description": description,
    "sku": productId || undefined,
    "brand": {
      "@type": "Brand",
      "name": "ANIKA"
    },
    "offers": {
      "@type": "Offer",
      "url": canonicalUrl,
      "priceCurrency": "INR",
      "price": numericPrice || undefined,
      "availability": "https://schema.org/InStock",
      "seller": {
        "@type": "Organization",
        "name": "ANIKA Jewellery"
      }
    }
  }).replace(/</g, '\\u003c');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />

  <!-- Fallback for humans landing on crawler preview: immediate client-side redirect to real SPA -->
  <meta http-equiv="refresh" content="0;url=${escapeHtml(previewRedirectUrl)}" />
  <script>window.location.replace("${escapeHtml(previewRedirectUrl)}");</script>

  <!-- Open Graph / WhatsApp / Facebook / Instagram -->
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="product" />
  <meta property="og:site_name" content="Anika Jewellery" />
  ${numericPrice ? `<meta property="product:price:amount" content="${numericPrice}" />\n  <meta property="product:price:currency" content="INR" />` : ''}

  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />

  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />

  <!-- JSON-LD Structured Data for Search Engine Crawlers -->
  <script type="application/ld+json">${schemaJson}</script>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(description)}</p>
  <p><a href="${escapeHtml(previewRedirectUrl)}">View Product</a></p>
</body>
</html>`;


  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Vary': 'User-Agent',
      'Cache-Control': 'private, max-age=300',
    },
  });
}
