import { defineMiddleware } from "astro:middleware";

export const onRequest = defineMiddleware(async (context, next) => {
  // Cache API responses have immutable headers, so copy before adding site headers.
  const original = await next();
  const response = new Response(original.body, original);
  // APIs opt into browser caching explicitly. Never retain a failed request.
  if (response.status >= 400 || (context.url?.pathname.startsWith("/api/") && !response.headers.has("Cache-Control"))) {
    response.headers.set("Cache-Control", "no-store");
  }
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  return response;
});
