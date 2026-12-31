/**
 * The public site, end to end, on the sample content from `pnpm seed`.
 * Titles and slugs below come from apps/cms/src/scripts/seed.ts.
 */
import { CMS_URL, SEED_ADMIN, expect, test } from './fixtures'

test('home: the featured article is the lead story', async ({ page }) => {
  await page.goto('/')
  const main = page.locator('main')
  // The seed features the Northlight recap even though it isn't the newest.
  await expect(main.getByRole('heading', { level: 2 }).first()).toHaveText(
    'Everything shown at the Northlight Showcase',
  )
  await expect(main.getByRole('heading', { name: 'Top stories' })).toBeVisible()
})

test('a category page lists its articles; past the last page is a 404', async ({ page }) => {
  await page.goto('/reviews')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reviews')
  await expect(page.getByRole('link', { name: /Neon Drift review/ }).first()).toBeVisible()
  // One page of results only: no pagination, and ?page=2 doesn't exist.
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toHaveCount(0)
  expect((await page.goto('/reviews?page=2'))?.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  expect((await page.goto('/reviews?page=abc'))?.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

test('article page: content, editor alt text, breadcrumbs, read next', async ({ page }) => {
  await page.goto('/article/neon-drift-review')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Neon Drift review: a gorgeous arcade racer that runs out of road',
  )
  // The hero uses the media's alt text from the CMS, not the title.
  await expect(page.locator('article img').first()).toHaveAttribute(
    'alt',
    /^Illustration for "Neon Drift review/,
  )
  // One script per object, each with its @context (components/JsonLd.tsx).
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
  expect(blocks.some((b) => b.includes('"NewsArticle"'))).toBe(true)
  expect(blocks.some((b) => b.includes('"BreadcrumbList"'))).toBe(true)
  expect(blocks.every((b) => JSON.parse(b)['@context'] === 'https://schema.org')).toBe(true)
  await expect(page.getByRole('heading', { name: 'Read next' })).toBeVisible()
})

test("the cover's credit shows under it, in each language", async ({ page, request }, testInfo) => {
  // It edits a shared media doc: once is enough, and two projects at once would race.
  test.skip(testInfo.project.name === 'mobile', 'desktop only')
  test.setTimeout(150_000)
  const login = await request.post(`${CMS_URL}/api/users/login`, { data: SEED_ADMIN })
  const auth = { Authorization: `JWT ${(await login.json()).token}` }
  const article = (
    await (await request.get(`${CMS_URL}/api/articles?where[slug][equals]=neon-drift-review&depth=1`)).json()
  ).docs[0]
  const media = article.coverImage.id
  const credit = `E2E Studio ${Date.now().toString(36)}`
  expect((await request.patch(`${CMS_URL}/api/media/${media}`, { headers: auth, data: { credit } })).ok()).toBeTruthy()
  try {
    // The media edit pings the site, which drops the articles using it.
    for (const [path, text] of [
      ['/article/neon-drift-review', `Photo: ${credit}`],
      ['/fr/article/neon-drift-review', `Photo : ${credit}`],
    ]) {
      await expect(async () => {
        await page.goto(path)
        await expect(page.locator('article figcaption')).toHaveText(text, { timeout: 1000 })
      }).toPass({ timeout: 60_000 })
    }
  } finally {
    await request.patch(`${CMS_URL}/api/media/${media}`, { headers: auth, data: { credit: null } })
  }
})

test('an unknown article is a real 404', async ({ page }) => {
  const res = await page.goto('/article/this-does-not-exist')
  expect(res?.status()).toBe(404) // no loading.tsx on article pages, so the status is right
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

test('search from the header finds an article', async ({ page, request }) => {
  await page.goto('/')
  const box = page.getByRole('combobox', { name: 'Search articles' })
  await box.fill('neon')
  await box.press('Enter')
  await expect(page).toHaveURL(/\/search\?q=neon/)
  await expect(page.getByRole('link', { name: /Neon Drift/ }).first()).toBeVisible()

  const api = await (await request.get('/api/search?q=neon')).json()
  expect(api.engine).toBe('cms') // no Meilisearch and no passages indexed in CI (no Voyage key): the Postgres fallback answered
  expect(api.hits.length).toBeGreaterThan(0)
})

test('the header suggests games and articles as you type', async ({ page }) => {
  await page.goto('/')
  const box = page.getByRole('combobox', { name: 'Search articles' })
  await box.click()
  await box.pressSequentially('hollow', { delay: 30 })
  const list = page.getByRole('listbox', { name: 'Suggestions' })
  await expect(list.getByRole('option', { name: /Game\s*Hollow Crown/ })).toBeVisible()
  await expect(list.getByRole('option', { name: /ratings board/ })).toBeVisible()
  await expect(list.getByRole('option', { name: 'See all results for “hollow”' })).toBeVisible()
  // The games come first, newest release first. How many games match "hollow"
  // depends on the database (the seed has one; a copy of production has
  // Silksong too), so arrow down until Hollow Crown is the active option.
  const game = list.getByRole('option', { name: /Game\s*Hollow Crown/ })
  for (let i = 0; i < 5 && (await game.getAttribute('aria-selected')) !== 'true'; i++) await box.press('ArrowDown')
  await expect(game).toHaveAttribute('aria-selected', 'true')
  await box.press('Enter')
  await expect(page).toHaveURL(/\/game\/hollow-crown$/)
})

test('search page: section chips with counts, game filter, highlighting', async ({ page, request }) => {
  await page.goto('/search?q=neon')
  const chips = page.getByRole('navigation', { name: 'Filter by section' })
  await expect(chips.getByRole('link', { name: /^All\s*2$/ })).toBeVisible()
  await expect(chips.getByRole('link', { name: /^Reviews\s*1$/ })).toBeVisible()
  // Sections without a match are hidden once the counts are in.
  await expect(chips.getByRole('link', { name: /^Esport/ })).toHaveCount(0)
  await expect(page.locator('main mark').first()).toHaveText(/neon/i)

  await chips.getByRole('link', { name: /^Reviews/ }).click()
  await expect(page).toHaveURL(/\/search\?q=neon&category=review/)
  await expect(page.locator('main li h3')).toHaveCount(1)

  // A game name matches too, and the game filter keeps only its articles.
  const byGame = await (await request.get('/api/search?q=drift&game=neon-drift&facets=1')).json()
  expect(byGame.gameName).toBe('Neon Drift')
  expect(byGame.hits.every((h: { gameSlug?: string }) => h.gameSlug === 'neon-drift')).toBe(true)
  expect(byGame.facets.review).toBe(1)
})

test('Save on an article is for signed-in readers', async ({ page, request }) => {
  await page.goto('/article/neon-drift-review')
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible()
  // The API never takes the reader from the request: signed out, nothing.
  expect((await request.get('/api/bookmarks?article=1')).status()).toBe(401)
  expect((await request.post('/api/bookmarks', { data: { articleId: '1' } })).status()).toBe(401)
})

test('comments: listed under the article, posting is for signed-in readers', async ({ page, request }) => {
  await page.goto('/article/neon-drift-review')
  const section = page.getByRole('region', { name: /Comments/ })
  await expect(section.getByRole('heading', { name: /^Comments/ })).toBeVisible()
  await expect(section.getByRole('button', { name: 'Sign in to comment' })).toBeVisible()
  const list = await request.get('/api/comments?article=1')
  expect(list.status()).toBe(200)
  expect((await list.json()).enabled).toBe(true)
  const post = await request.post('/api/comments', { data: { articleId: '1', body: 'Hi' } })
  expect(post.status()).toBe(401)
  expect((await post.json()).code).toBe('signed-out')
})

test('renaming a published article redirects the old URL (308)', async ({ request }) => {
  // A throwaway article with a never-visited slug, so no cached page can answer
  // for the old URL. Deleted at the end.
  const login = await request.post(`${CMS_URL}/api/users/login`, { data: SEED_ADMIN })
  expect(login.ok()).toBeTruthy()
  const auth = { Authorization: `JWT ${(await login.json()).token}` }
  const author = (await (await request.get(`${CMS_URL}/api/authors?limit=1&depth=0`)).json()).docs[0]

  const run = Date.now().toString(36)
  const oldSlug = `e2e-rename-${run}`
  const newSlug = `${oldSlug}-renamed`
  const text = { type: 'text', text: 'Body', format: 0, style: '', mode: 'normal', detail: 0, version: 1 }
  const paragraph = { type: 'paragraph', format: '', indent: 0, version: 1, direction: 'ltr', children: [text] }
  const created = await request.post(`${CMS_URL}/api/articles`, {
    headers: auth,
    data: {
      title: `E2E rename ${run}`,
      slug: oldSlug,
      excerpt: 'Created by the web e2e tests.',
      content: { root: { type: 'root', format: '', indent: 0, version: 1, direction: 'ltr', children: [paragraph] } },
      category: 'news',
      status: 'published',
      _status: 'published',
      author: author.id,
    },
  })
  expect(created.ok()).toBeTruthy()
  const id = (await created.json()).doc.id

  try {
    const renamed = await request.patch(`${CMS_URL}/api/articles/${id}`, { headers: auth, data: { slug: newSlug } })
    expect(renamed.ok()).toBeTruthy()

    const res = await request.get(`/article/${oldSlug}`, { maxRedirects: 0 })
    expect(res.status()).toBe(308) // a real permanent redirect, not a client-side hop
    expect(res.headers()['location']).toContain(`/article/${newSlug}`)
  } finally {
    await request.delete(`${CMS_URL}/api/articles/${id}`, { headers: auth })
  }
})

test('sitemap and RSS feed list the articles', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text()
  expect(sitemap).toContain('/article/neon-drift-review')
  const feed = await (await request.get('/feed.xml')).text()
  expect(feed).toContain('<item>')
  expect(feed).toContain('Neon Drift')
})

test('the theme toggle switches to light and remembers it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible()
})

/**
 * Each newsletter test posts from its own fake client IP: the sign-up route
 * allows 5 requests a minute per IP, and desktop + mobile + CI retries (or two
 * local runs back to back) would otherwise hit it. Vercel overwrites
 * `x-real-ip` in production, so this only works against a local server.
 */
async function freshIp(page: import('@playwright/test').Page) {
  await page.setExtraHTTPHeaders({ 'x-real-ip': `e2e-${Date.now()}-${Math.random()}` })
}

test('newsletter: signing up from the footer creates a pending subscriber', async ({ page, request }) => {
  await freshIp(page)
  const email = `e2e-${Date.now().toString(36)}@example.com`
  await page.goto('/about')
  const form = page.locator('footer')
  await form.getByLabel('Email address').fill(email)
  await form.getByLabel(/I agree to receive the Akavish newsletter/).check()
  await form.getByRole('button', { name: 'Subscribe' }).click()
  await expect(form.getByRole('status')).toContainText('Check your inbox')

  // Pending until the emailed link is clicked (double opt-in).
  const login = await request.post(`${CMS_URL}/api/users/login`, { data: SEED_ADMIN })
  const auth = { Authorization: `JWT ${(await login.json()).token}` }
  const list = await request.get(
    `${CMS_URL}/api/subscribers?where[email][equals]=${encodeURIComponent(email)}`,
    { headers: auth }
  )
  const sub = (await list.json()).docs[0]
  try {
    expect(sub).toMatchObject({ email, status: 'pending', source: 'footer' })
    expect(sub.tokenHash).toBeUndefined() // hidden field, never in the API
  } finally {
    if (sub) await request.delete(`${CMS_URL}/api/subscribers/${sub.id}`, { headers: auth })
  }
})

test('newsletter: no consent, no sign-up', async ({ page }) => {
  await freshIp(page)
  await page.goto('/about')
  const form = page.locator('footer')
  await form.getByLabel('Email address').fill('e2e-noconsent@example.com')
  await form.getByRole('button', { name: 'Subscribe' }).click()
  await expect(form.getByRole('alert')).toContainText('Tick the box')
})

test('newsletter: dead confirm and unsubscribe links say so', async ({ page }) => {
  await page.goto('/newsletter/confirm?token=not-a-real-token-at-all-0000')
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible()

  await page.goto('/newsletter/unsubscribe?token=1.forged')
  await page.getByRole('button', { name: 'Unsubscribe' }).click()
  await expect(page.getByRole('heading', { name: 'Already unsubscribed' })).toBeVisible()
  expect(page.url()).not.toContain('token=') // the result page doesn't carry the token
})

test('games: the A-Z page, and the search shows games first', async ({ page }) => {
  await page.goto('/games')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Games')
  await page.locator('main').getByRole('link', { name: /Hollow Crown/ }).first().click()
  await expect(page).toHaveURL(/\/game\/hollow-crown$/)

  await page.goto('/search?q=hollow')
  const games = page.getByRole('region', { name: 'Games' })
  await expect(games.getByRole('link', { name: /Hollow Crown/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Articles' })).toBeVisible()

  await page.goto('/fr/games')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jeux')
})

test('release calendar: upcoming by period, console filter; events calendar next to the recaps', async ({ page }) => {
  // Seed: Ironclad Arena comes out on PC in 2028 (year only).
  await page.goto('/games/releases')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Release calendar')
  await expect(page.getByRole('heading', { name: '2028' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Ironclad Arena/ })).toContainText('PC')
  await page.getByRole('combobox', { name: 'Console' }).selectOption('pc')
  await expect(page).toHaveURL(/\/games\/releases\?platform=pc$/)
  await expect(page.getByRole('link', { name: /Ironclad Arena/ })).toBeVisible()
  await page.getByRole('navigation', { name: 'Games' }).getByRole('link', { name: 'Library' }).click()
  await expect(page).toHaveURL(/\/games$/)

  await page.goto('/conferences')
  await page.getByRole('navigation', { name: 'Conferences' }).getByRole('link', { name: 'Schedule' }).click()
  await expect(page).toHaveURL(/\/conferences\/calendar$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Events schedule')
  await expect(page.getByRole('heading', { name: 'Coming up' })).toBeVisible()
  // Only these two sections have a calendar.
  expect((await page.goto('/reviews/calendar'))?.status()).toBe(404)
})

test('games library: console + year in the URL, upcoming, game and company pages', async ({ page }) => {
  // Seed: Neon Drift is out on PC in 2024 and on Switch / Switch 2 in
  // November 2025; Ironclad Arena comes out in 2028 (year only).
  await page.goto('/games?platform=switch&year=2025')
  const grid = page.locator('main ul:not(nav ul)')
  await expect(grid.getByRole('link')).toHaveCount(1)
  await expect(grid.getByRole('link', { name: /Neon Drift/ })).toContainText('November 2025 · Switch 2, Switch')

  // The Switch release isn't 2024: changing the year in the menu empties the list.
  await page.getByRole('combobox', { name: 'Year' }).selectOption('2024')
  await expect(page).toHaveURL(/\/games\?platform=switch&year=2024$/)
  await expect(page.getByText('No game matches these filters.')).toBeVisible()

  await page.goto('/games?status=upcoming')
  await expect(page.locator('main ul:not(nav ul)').getByRole('link')).toHaveCount(1)
  await expect(page.locator('main ul:not(nav ul)').getByRole('link', { name: /Ironclad Arena/ })).toContainText('2028 · PC')

  await page.goto('/fr/games?company=halfpipe-studio')
  await expect(page.locator('main ul:not(nav ul)').getByRole('link', { name: /Neon Drift/ })).toContainText('20 juin 2024 · PC')

  await page.goto('/game/neon-drift')
  await expect(page.getByText('November 2025')).toBeVisible()
  // Follow is for signed-in readers: here it's the button that opens sign-in.
  await expect(page.getByRole('button', { name: 'Follow' })).toBeVisible()
  await page.getByRole('link', { name: 'Halfpipe Studio' }).first().click()
  await expect(page).toHaveURL(/\/company\/halfpipe-studio$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Halfpipe Studio')
  await expect(page.getByRole('link', { name: /Neon Drift/ }).first()).toContainText('Developer and publisher')

  // A console's page, from the game page's console chips.
  await page.goto('/game/neon-drift')
  // The chips under the title (the release line links to it too).
  await page.getByRole('link', { name: 'Switch 2', exact: true }).first().click()
  await expect(page).toHaveURL(/\/platform\/switch-2$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nintendo Switch 2')
  await expect(page.getByRole('link', { name: /Neon Drift/ }).first()).toContainText('November 2025')
  // And from the library's console list, and the search.
  await page.goto('/games')
  await page.getByRole('navigation', { name: 'Consoles' }).getByRole('link', { name: 'Switch 2', exact: true }).click()
  await expect(page).toHaveURL(/\/platform\/switch-2$/)
  const suggest = await page.request.get('/api/search?q=switch&games=1&limit=1')
  expect((await suggest.json()).entities?.[0]).toMatchObject({ kind: 'platform', path: '/platform/switch' })
  await page.goto('/platform/ps9')
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('PlayStation 9')
})

test('esport: tabs for news, results, transfers and calendar; only under /esport', async ({ page }) => {
  await page.goto('/esport')
  const tabs = page.getByRole('navigation', { name: 'Esport sections' })
  await expect(tabs.getByRole('link', { name: 'News' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('link', { name: 'Results' }).click()
  await expect(page).toHaveURL(/\/esport\/results$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esport results')
  await expect(page.getByText('Match data: PandaScore.').or(page.getByText('No matches to show right now.'))).toBeVisible()
  await page.goto('/fr/esport/calendar')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Programme esport')
  await page.goto('/fr/esport/transfers')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mercato esport')
  expect((await page.goto('/news/results'))?.status()).toBe(404)
})

test('esport: the anti-spoil switch hides scores, is remembered, and what it hides can be chosen', async ({ page }) => {
  await page.goto('/esport/results')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-spoilers', 'show')
  const toggle = page.getByRole('switch', { name: /Hide scores/ })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(html).toHaveAttribute('data-spoilers', 'hide')
  // A played match shows "Show" instead of its score, and reveals on click.
  const masks = page.locator('.akv-mask:visible')
  if ((await masks.count()) > 0) {
    await expect(page.locator('.akv-score:visible')).toHaveCount(0)
    await masks.first().click()
    await expect(page.locator('.akv-score:visible')).toHaveCount(1)
  }
  // A visitor's choice stays on this device, before the first paint.
  await page.goto('/fr/esport')
  await expect(html).toHaveAttribute('data-spoilers', 'hide')
  await expect(page.getByRole('switch', { name: /Masquer les scores/ })).toHaveAttribute('aria-checked', 'true')
  // What to hide: the settings open under the switch, kept on this device,
  // on <html> before the first paint (the default link is for signed-in readers).
  await page.getByRole('button', { name: 'Choisir ce qui est masqué', exact: true }).click()
  await page.getByRole('switch', { name: 'Scores finaux' }).click()
  await expect(html).toHaveAttribute('data-sp-off', 'scores')
  await page.getByRole('radio', { name: 'Cacher' }).click()
  await expect(html).toHaveAttribute('data-sp-hide', 'articles')
  await page.reload()
  await expect(html).toHaveAttribute('data-sp-off', 'scores')
  await expect(html).toHaveAttribute('data-sp-hide', 'articles')
})

test('the push service worker is served from the root, as JavaScript', async ({ request }) => {
  const res = await request.get('/sw.js')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toContain('javascript')
  expect(await res.text()).toContain("addEventListener('push'")
})

test('esport: the Competitions tab (Tournaments merged in), a wrong one is a 404', async ({ page }) => {
  await page.goto('/esport')
  const tabs = page.getByRole('navigation', { name: 'Esport sections' })
  await expect(tabs.getByRole('link', { name: 'Tournaments' })).toHaveCount(0)
  await tabs.getByRole('link', { name: 'Competitions' }).click()
  await expect(page).toHaveURL(/\/esport\/competitions$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esport competitions')
  await page.goto('/fr/esport/competitions/cs2')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Compétitions esport : CS2')
  expect((await page.goto('/esport/competitions/not-a-real-competition'))?.status()).toBe(404)
  expect((await page.goto('/news/competitions'))?.status()).toBe(404)
  // The old Tournaments tab: its lists redirect, a stage page stays (404 if unknown).
  await page.goto('/fr/esport/tournaments/cs2')
  await expect(page).toHaveURL(/\/fr\/esport\/competitions\/cs2$/)
  await page.goto('/esport/tournaments')
  await expect(page).toHaveURL(/\/esport\/competitions$/)
  expect((await page.goto('/esport/tournaments/not-a-real-tournament'))?.status()).toBe(404)
  expect((await page.goto('/news/tournaments'))?.status()).toBe(404)
  // Team pages: under /esport only.
  expect((await page.goto('/esport/teams/not-a-real-team'))?.status()).toBe(404)
  expect((await page.goto('/news/teams/cs2-vitality'))?.status()).toBe(404)
  expect((await page.goto('/esport/players/not-a-real-player'))?.status()).toBe(404)
  expect((await page.goto('/news/players/zywoo'))?.status()).toBe(404)
})

test('esport: news and Mercato by game, the game kept across tabs', async ({ page }) => {
  await page.goto('/esport')
  const games = page.getByRole('navigation', { name: 'Filter by game' })
  await expect(games.getByRole('link', { name: 'All games' })).toHaveAttribute('aria-current', 'page')
  await games.getByRole('link', { name: 'Valorant' }).click()
  await expect(page).toHaveURL(/\/esport\/valorant$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esport: Valorant')
  await page.getByRole('navigation', { name: 'Esport sections' }).getByRole('link', { name: 'Transfers' }).click()
  await expect(page).toHaveURL(/\/esport\/transfers\/valorant$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esport transfers: Valorant')
  await page.goto('/fr/esport/cs2')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esport : CS2')
  expect((await page.goto('/esport/fifa'))?.status()).toBe(404)
  expect((await page.goto('/news/cs2'))?.status()).toBe(404)
})

test('a visit is counted from the first gesture, never for a robot', async ({ page, isMobile }) => {
  // Playwright is an automated browser, never counted: pass for a person's.
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }),
  )
  const sent: Array<{ t: string; path?: string }> = []
  await page.route('**/api/e', (route) => {
    sent.push(...(route.request().postDataJSON() as { events: typeof sent }).events)
    return route.fulfill({ json: { staff: false } })
  })
  const counted = page.locator('script[src*="/_vercel/insights/"]')

  await page.goto('/privacy')
  await page.waitForLoadState('load')
  await page.waitForTimeout(1500) // hydrated, the view waiting
  // What a robot does: a script's scroll, a made-up event.
  await page.evaluate(() => {
    window.scrollTo(0, 600)
    window.dispatchEvent(new Event('pointermove'))
  })
  await page.waitForTimeout(500)
  expect(sent).toHaveLength(0)
  await expect(counted).toHaveCount(0)

  // A reader's.
  if (isMobile) await page.touchscreen.tap(5, 300)
  else await page.mouse.move(200, 300)
  await expect.poll(() => sent.map((e) => `${e.t} ${e.path}`)).toEqual(['view /privacy'])
  await expect(counted).toHaveCount(1)
})
