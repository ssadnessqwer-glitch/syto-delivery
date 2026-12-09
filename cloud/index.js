import assets from 'site-assets';
import { authRoute } from './auth.js';
import { catalogRoute } from './catalog.js';
import { ordersRoute } from './orders.js';
import { importRoute } from './import.js';
import { HttpError, errorResponse } from './http.js';

function serveAsset(request, pathname) {
  const name = pathname === '/' ? '/index.html' : pathname;
  const asset = Object.hasOwn(assets, name) ? assets[name] : undefined;
  if (!asset || !['GET', 'HEAD'].includes(request.method)) {
    throw new HttpError(404, 'Маршрут не найден.');
  }
  const [contentType, content] = asset;
  const bytes = Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
  return new Response(request.method === 'HEAD' ? null : bytes, {
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': contentType.startsWith('image/') ? 'private, max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default {
  async fetch(request, env) {
    try {
      const { pathname } = new URL(request.url);
      if (pathname === '/api/internal/import') return await importRoute(request, env);
      if (pathname.startsWith('/api/')) {
        const response = await authRoute(request, env, pathname)
          ?? await catalogRoute(request, env, pathname)
          ?? await ordersRoute(request, env, pathname);
        if (response) return response;
        throw new HttpError(404, 'Маршрут не найден.');
      }
      return serveAsset(request, pathname);
    } catch (error) {
      return errorResponse(error);
    }
  },
};
