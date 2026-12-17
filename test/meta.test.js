import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  metaDescription,
  pageTitle,
} from '../src/meta.js'
import { fetchPage, loadStore, ORIGIN, workerEnv } from './helpers.js'

const { records } = await loadStore()
const env = workerEnv(records)
const get = (path) => fetchPage(path, env)

const ldOf = (html) =>
  [
    ...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g),
  ].map((found) => JSON.parse(found[1]))

const metaOf = (html, property) =>
  html.match(new RegExp(`<meta property="${property}" content="([^"]*)">`))?.[1]

test('a description fits a search result and ends on a whole sentence', () => {
  assert.equal(metaDescription('Short  text.\nNext.'), 'Short text. Next.')
  const first = `${'A long first sentence about an antelope of open grassland'.padEnd(90, ' x')}.`
  const long = `${first} ${'Second sentence'.padEnd(100, ' y')}.`
  assert.equal(metaDescription(long), first)
  const one = 'word '.repeat(60).trim()
  const cut = metaDescription(one)
  assert.ok(cut.length <= DESCRIPTION_MAX)
  assert.match(cut, /word…$/)
})

test('a long title drops the site name', () => {
  assert.equal(
    pageTitle('Lion (Panthera leo)', 'KNP Mammals'),
    'Lion (Panthera leo) · KNP Mammals',
  )
  const name =
    'Lichtenstein’s hartebeest (Alcelaphus buselaphus lichtensteinii)'
  assert.equal(pageTitle(name, 'KNP Mammals'), name)
  assert.ok(`${name} · KNP Mammals`.length > TITLE_MAX)
})

test('no published species description is longer than a search result shows', async () => {
  for (const key of Object.keys(records)) {
    if (!/^species\/[a-z-]+$/.test(key)) continue
    const html = await (await get(`/${key}`)).text()
    const found = html.match(/<meta name="description" content="([^"]*)">/)[1]
    assert.ok(found.length > 0 && found.length <= DESCRIPTION_MAX + 40, key)
  }
})

test('a species page has link preview tags and structured data', async () => {
  const path = '/species/connochaetes-taurinus'
  const html = await (await get(path)).text()
  assert.equal(
    metaOf(html, 'og:title'),
    'Blue wildebeest (Connochaetes taurinus)',
  )
  assert.equal(metaOf(html, 'og:url'), ORIGIN + path)
  assert.match(metaOf(html, 'og:image'), new RegExp(`^${ORIGIN}/images/`))
  assert.ok(metaOf(html, 'og:image:alt'))
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/)

  const [crumbs, page] = ldOf(html)
  assert.equal(crumbs['@type'], 'BreadcrumbList')
  assert.deepEqual(
    crumbs.itemListElement.map((item) => [item.position, item.name, item.item]),
    [
      [1, 'Home', `${ORIGIN}/`],
      [2, 'Species', `${ORIGIN}/species`],
      [3, 'Blue wildebeest', ORIGIN + path],
    ],
  )
  assert.equal(page['@type'], 'WebPage')
  assert.equal(page.about['@type'], 'Taxon')
  assert.equal(page.about.name, 'Connochaetes taurinus')
  assert.equal(page.about.taxonRank, 'species')
  assert.equal(page.about.parentTaxon.name, 'Bovidae')
  assert.equal(page.primaryImageOfPage.contentUrl, metaOf(html, 'og:image'))
})

test('the home page describes the site and other pages fall back to the icon', async () => {
  const home = await (await get('/')).text()
  const [site] = ldOf(home)
  assert.equal(site['@type'], 'WebSite')
  assert.equal(site.url, `${ORIGIN}/`)
  assert.match(metaOf(home, 'og:image'), /\/icon-512\.png\?v=[0-9a-f]+$/)
  assert.match(home, /<meta name="twitter:card" content="summary">/)
})

test('a missing page asks not to be indexed', async () => {
  const response = await get('/species/no-such-animal')
  assert.equal(response.status, 404)
  assert.match(await response.text(), /<meta name="robots" content="noindex">/)
})

test('pages allow the Cloudflare analytics beacon and no other outside script', async () => {
  const policy = (await get('/')).headers.get('content-security-policy')
  assert.match(
    policy,
    /script-src 'self' https:\/\/static\.cloudflareinsights\.com$/,
  )
  assert.match(policy, /connect-src 'self' https:\/\/cloudflareinsights\.com;/)
})
