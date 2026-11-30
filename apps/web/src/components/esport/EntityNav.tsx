// ─── The bar of a team, player, competition or edition page (2026-11-30) ─────
// On those pages the Esport tabs (News, Transfers, Results…) pointed at the
// whole game, not at what the page is about (Alex: "si je clique sur zywoo la
// barre concerne ce qui est lié a zywoo"). Here: where the page sits
// (Esport › CS2 › Compétitions › IEM › Cologne 2026, each a link), then the
// page's own sections as tabs (Effectif, Matchs, Actus, Palmarès…), then the
// anti-spoil switch as on every esport page.

import Link from '../LocaleLink'
import { getMessages } from '@/lib/i18n/server'
import { SpoilerToggle } from '../SpoilerToggle'

export type Crumb = { name: string; href?: string }
export type SectionTab = { id: string; label: string }

/** Where the page sits; the last crumb is the page (no link). */
export function EsportCrumbs({ crumbs }: { crumbs: Crumb[] }) {
  const t = getMessages()
  return (
    <nav aria-label={t.esport.crumbs} className="mb-4 text-xs text-zinc-400">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {crumbs.map((c, i) => (
          <li key={`${c.name}-${i}`} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <span aria-hidden="true">›</span>}
            {c.href && i < crumbs.length - 1 ? (
              <Link href={c.href} className="truncate hover:text-white">
                {c.name}
              </Link>
            ) : (
              <span
                className="truncate text-zinc-300"
                aria-current={i === crumbs.length - 1 ? 'page' : undefined}
              >
                {c.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** The page's sections (only the ones it shows), then the anti-spoil switch. */
export function EntityNav({ tabs }: { tabs: SectionTab[] }) {
  const t = getMessages()
  return (
    <>
      {tabs.length > 1 && (
        <nav aria-label={t.esport.onThisPage} className="mb-4 -mt-4 border-b border-zinc-800">
          <ul className="flex gap-1 overflow-x-auto text-sm scrollbar-none [&::-webkit-scrollbar]:hidden">
            {tabs.map((tab) => (
              <li key={tab.id}>
                <a
                  href={`#${tab.id}`}
                  className="inline-block px-3 py-2 -mb-px border-b-2 border-transparent whitespace-nowrap font-semibold text-zinc-400 transition-colors hover:border-zinc-600 hover:text-white"
                >
                  {tab.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <SpoilerToggle />
    </>
  )
}
