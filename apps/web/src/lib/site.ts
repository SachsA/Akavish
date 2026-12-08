// Central site config. The canonical/public base URL is read from env so it can
// differ between dev (localhost) and production (akavish.gg).

function normalize(url: string): string {
  return url.replace(/\/+$/, '') // strip trailing slashes
}

export const SITE_URL = normalize(
  process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    'http://localhost:3000'
)

export const SITE_NAME = 'Akavish'
export const SITE_DESCRIPTION =
  'Breaking gaming news, exclusive leaks, in-depth reviews and conference recaps.'
export const SITE_TWITTER = '@akavishgg'

/**
 * Official social profiles. Defined once here because they're rendered in
 * several places (footer, /contact) — duplicating the URLs is how one of them
 * ends up stale.
 *
 * ⚠️ The Discord URL is an **invite code**, not a stable profile URL. Discord
 * invites can be set to expire; make sure this one is created with "Never
 * expire" and unlimited uses, or the link silently dies.
 */
export const SITE_SOCIALS = {
  x: 'https://x.com/akavishgg',
  instagram: 'https://www.instagram.com/akavish.gg/',
  tiktok: 'https://www.tiktok.com/@akavish.gg',
  facebook: 'https://www.facebook.com/profile.php?id=61597226884783',
  discord: 'https://discord.gg/4E2zJefGCX',
  youtube: 'https://www.youtube.com/@akavishgg',
} as const

/** In the order the footer and /contact list them. */
export const SOCIAL_LINKS: Array<{ label: string; href: string }> = [
  { label: 'X', href: SITE_SOCIALS.x },
  { label: 'Instagram', href: SITE_SOCIALS.instagram },
  { label: 'TikTok', href: SITE_SOCIALS.tiktok },
  { label: 'Facebook', href: SITE_SOCIALS.facebook },
  { label: 'Discord', href: SITE_SOCIALS.discord },
  { label: 'YouTube', href: SITE_SOCIALS.youtube },
]

/** The profiles that are Akavish itself (schema.org `sameAs`): not the Discord invite. */
export const SAME_AS = [
  SITE_SOCIALS.x,
  SITE_SOCIALS.instagram,
  SITE_SOCIALS.tiktok,
  SITE_SOCIALS.facebook,
  SITE_SOCIALS.youtube,
]

// Build an absolute URL from a path.
export function absoluteUrl(path = ''): string {
  if (!path) return SITE_URL
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`
}
