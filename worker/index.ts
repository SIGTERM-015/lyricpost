import { routeApiRequest } from "./routes.ts";

export default {
  async fetch(request, _env, ctx) {
    if (request.method !== "GET") {
      return routeApiRequest(request);
    }

    const cache = typeof caches !== "undefined" ? caches.default : null;
    const cacheKey = new Request(request.url, { method: "GET" });

    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
    }

    const response = await routeApiRequest(request);

    if (cache && response.status === 200) {
      const putPromise = cache.put(cacheKey, response.clone());
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    }

    return response;
  },
} satisfies ExportedHandler;
