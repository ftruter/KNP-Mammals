import { escapeHtml } from './escape.js'

/** Search results show about this many characters of a description. */
export const DESCRIPTION_MAX = 160

/** A sentence cut is kept only when it leaves at least this much. */
const DESCRIPTION_MIN = 70

/**
 * A description that fits a search result. Text within the limit is returned
 * as it is. Longer text keeps its leading whole sentences. When the first
 * sentence alone is too long, it is cut at a word and ends with an ellipsis.
 */
export const metaDescription = (value, max = DESCRIPTION_MAX) => {
  const text = String(value ?? '')
    .replaceAll(/\s+/g, ' ')
    .trim()
  if (text.length <= max) return text
  let kept = ''
  for (const part of text.split(/(?<=[.!?])\s+/)) {
    const next = kept ? `${kept} ${part}` : part
    if (next.length > max) break
    kept = next
  }
  if (kept.length >= DESCRIPTION_MIN) return kept
  const cut = text.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, '')}…`
}

/** Titles longer than this are cut short in search results. */
export const TITLE_MAX = 60

/** `name · site`, or the name alone when the site name would not fit. */
export const pageTitle = (name, site) => {
  const full = `${name} · ${site}`
  return full.length <= TITLE_MAX ? full : name
}

/**
 * schema.org BreadcrumbList for the same trail the page shows. The current
 * page is the last item and takes the page's own address.
 */
export const breadcrumbLd = (origin, pageUrl, items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [{ href: '/', label: 'Home' }, ...items].map(
    (item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      item: item.current || !item.href ? pageUrl : origin + item.href,
    }),
  ),
})

/**
 * A JSON-LD data block. It is data, not a script that runs, so the page's
 * `script-src` does not apply to it. `<` is escaped so that stored text
 * cannot close the element.
 */
export const jsonLdHtml = (value) =>
  `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`

/**
 * Open Graph and Twitter card tags, read by chat and social apps when a link
 * is shared. `image.src` is an absolute URL.
 */
export const socialHtml = ({ siteName, title, description, url, image }) =>
  [
    ['og:site_name', siteName],
    ['og:type', 'website'],
    ['og:title', title],
    ['og:description', description],
    ['og:url', url],
    ['og:image', image?.src],
    ['og:image:alt', image?.src ? image.alt : ''],
  ]
    .filter(([, content]) => content)
    .map(
      ([property, content]) =>
        `<meta property="${property}" content="${escapeHtml(content)}">`,
    )
    .concat(
      `<meta name="twitter:card" content="${image?.large ? 'summary_large_image' : 'summary'}">`,
    )
    .join('\n')
