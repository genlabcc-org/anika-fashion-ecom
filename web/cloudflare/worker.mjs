import { productPreview, isCrawler } from './preview.mjs';
import { sitemap } from './sitemap.mjs';

async function routeRequest(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const { pathname, searchParams, origin } = url;
  if (pathname === '/sitemap.xml' || pathname === '/api/sitemap') {
    return sitemap(origin, env);
  }

  const product = pathname.match(/^\/product\/([^/]+)\/?$/);
  if (product || pathname === '/api/og') {
    if (searchParams.get('from') !== 'preview' && isCrawler(request.headers.get('user-agent'))) {
      let id = searchParams.get('productId') || searchParams.get('id');
      if (product) {
        try {
          id = decodeURIComponent(product[1]);
        } catch {
          return new Response('Invalid product ID', { status: 400 });
        }
      }
      if (id) return productPreview(id, origin, env);
    }

    // Serve the storefront in place so React Router retains the product URL.
    const page = await env.ASSETS.fetch(new URL('/', origin).href);
    const response = new Response(page.body, page);
    response.headers.append('Vary', 'User-Agent');
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
  if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const response = await routeRequest(request, env, url);
    const result = new Response(request.method === 'HEAD' ? null : response.body, response);
    if (url.hostname.endsWith('.workers.dev')) result.headers.set('X-Robots-Tag', 'noindex');
    return result;
  },
};
