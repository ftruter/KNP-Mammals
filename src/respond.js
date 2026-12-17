import { NO_STORE } from './cache.js'
import { ARD_LINK, linkHeader } from './head.js'
import { alternates } from './route.js'

const SECURITY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-language': 'en',
}

/**
 * Photographs and recordings may still load from HTTPS sources. The scripts
 * are this site's own, with one exception: Cloudflare Web Analytics is on for
 * the zone, so Cloudflare adds its beacon script to each page. The script
 * loads from static.cloudflareinsights.com and reports to
 * cloudflareinsights.com. `manifest-src` loads the web app manifest.
 * `connect-src` is otherwise the installed app reading /offline.json and
 * saving files from this origin.
 */
const PAGE_CSP =
  "default-src 'none'; style-src 'self'; img-src 'self' https:; media-src 'self' https:; manifest-src 'self'; connect-src 'self' https://cloudflareinsights.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; script-src 'self' https://static.cloudflareinsights.com"

/**
 * /identify/photo and /identify/sound only. The recogniser is WebAssembly in
 * a Web Worker. The worker script is sent with the same policy, because a
 * worker is governed by the policy on its own response, not the page's. It
 * fetches its model under `connect-src`. Photos are drawn on a canvas, so
 * `img-src` need not allow `blob:`. PAGE_CSP ends with script-src, so the
 * first addition extends that directive.
 */
export const IDENTIFY_CSP = `${PAGE_CSP} 'wasm-unsafe-eval'; worker-src 'self'`

/** /identify/sound only: it records from the microphone. */
export const MICROPHONE_PERMISSIONS =
  'camera=(), microphone=(self), geolocation=()'

/**
 * /sw.js only. A service worker is governed by the policy on its own
 * response. It fetches pages and files, and only from this origin.
 */
export const SERVICE_WORKER_CSP = "default-src 'self'"

const OBJECT_CSP =
  "default-src 'none'; style-src 'none'; script-src 'none'; sandbox"

export const CONTENT_TYPES = {
  html: 'text/html; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  json: 'application/json; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
}

export const jsonBody = (value) => `${JSON.stringify(value, null, 2)}\n`

const baseHeaders = (format, cache) => {
  const headers = new Headers(SECURITY)
  headers.set('content-type', CONTENT_TYPES[format] || CONTENT_TYPES.html)
  headers.set('content-security-policy', PAGE_CSP)
  headers.set('cache-control', cache)
  headers.set('access-control-allow-origin', '*')
  return headers
}

/** `path` and `origin` add canonical and alternate Link headers. */
export const pageResponse = ({
  body,
  status = 200,
  format,
  cache,
  path,
  origin,
  contentType,
  serviceWorker = false,
  identify = false,
  microphone = false,
  search = '',
}) => {
  const headers = baseHeaders(format, cache)
  if (contentType) headers.set('content-type', contentType)
  if (serviceWorker) headers.set('content-security-policy', SERVICE_WORKER_CSP)
  else if (identify) headers.set('content-security-policy', IDENTIFY_CSP)
  if (microphone) headers.set('permissions-policy', MICROPHONE_PERMISSIONS)
  if (format === 'html' || format === 'md' || format === 'json') {
    const alts = path && origin ? alternates(path, search) : null
    const pageLinks = alts
      ? [
          `<${origin}${alts.html}>; rel="canonical"`,
          `<${origin}${alts.md}>; rel="alternate"; type="text/markdown"`,
          `<${origin}${alts.json}>; rel="alternate"; type="application/json"`,
        ]
      : []
    headers.set('link', linkHeader(pageLinks))
  }
  return new Response(body, { status, headers })
}

/** A picture: nothing in it may run, even if it is opened as a page. */
export const iconResponse = (icon, cache) => {
  const headers = new Headers(SECURITY)
  headers.set('content-type', icon.contentType)
  headers.set(
    'content-security-policy',
    "default-src 'none'; style-src 'none'; script-src 'none'; sandbox",
  )
  headers.set('cache-control', cache)
  headers.set('content-length', String(icon.body.length))
  headers.set('access-control-allow-origin', '*')
  return new Response(icon.body, { headers })
}

/** A photograph or recording: nothing in it may run, even if it is opened as a page. */
export const objectResponse = ({
  body,
  status = 200,
  contentType,
  cache,
  etag,
  size,
  disposition,
  range = null,
  ranges = false,
  script = false,
}) => {
  const headers = new Headers(SECURITY)
  headers.set('content-type', contentType)
  // A script fetched by importScripts() or import() runs under its caller's
  // policy. `sandbox` here would only matter if the file were opened as a page.
  headers.set('content-security-policy', OBJECT_CSP)
  if (script) headers.set('cross-origin-resource-policy', 'same-origin')
  headers.set('cache-control', cache)
  headers.set('access-control-allow-origin', '*')
  if (etag) headers.set('etag', etag)
  if (ranges) headers.set('accept-ranges', 'bytes')
  if (range) {
    headers.set(
      'content-range',
      `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`,
    )
    headers.set('content-length', String(range.length))
  } else if (Number.isFinite(size)) headers.set('content-length', String(size))
  if (disposition) headers.set('content-disposition', disposition)
  return new Response(body, { status: range ? 206 : status, headers })
}

export const plainResponse = ({ body, status = 200, cache }) => {
  const headers = new Headers(SECURITY)
  headers.set('content-type', 'text/plain; charset=utf-8')
  headers.set('content-security-policy', PAGE_CSP)
  headers.set('cache-control', cache)
  headers.set('access-control-allow-origin', '*')
  return new Response(body, { status, headers })
}

export const redirectResponse = (location, cache) => {
  const headers = baseHeaders('html', cache)
  headers.delete('content-type')
  headers.set('location', location)
  headers.set('link', linkHeader())
  return new Response(null, { status: 301, headers })
}

const plainError = (format, status, error, title, message) => {
  if (format === 'json') return jsonBody({ error, status, message })
  if (format === 'md') return `# ${title}\n\n${message}\n`
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">${ARD_LINK}<title>${title} · KNP Mammals</title></head>
<body><h1>${title}</h1><p>${message}</p><p><a href="/">Home</a></p></body></html>\n`
}

export const methodNotAllowed = (format, _origin) => {
  const headers = baseHeaders(format, NO_STORE)
  headers.set('allow', 'GET, HEAD')
  headers.set('link', linkHeader())
  return new Response(
    plainError(
      format,
      405,
      'method_not_allowed',
      'Method not allowed',
      'Use GET.',
    ),
    { status: 405, headers },
  )
}

export const serverError = (format, _origin) => {
  const headers = baseHeaders(format, NO_STORE)
  headers.set('link', linkHeader())
  return new Response(
    plainError(
      format,
      500,
      'server_error',
      'Something went wrong',
      'This page could not be rendered.',
    ),
    { status: 500, headers },
  )
}
