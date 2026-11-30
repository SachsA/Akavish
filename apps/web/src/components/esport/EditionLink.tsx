// An edition's full name ("IEM Cologne 2026"), linked to that edition's page
// (/esport/competitions/cs2-iem/cologne-2026), else to its competition's
// while the sync hasn't given it one (2026-11-30, Alex: a precise edition
// leads to it, the competition alone to every edition).
import Link from '../LocaleLink'
import { editionHref, editionTitle, type Edition } from '@/lib/esport-competitions'

export function EditionLink({
  e,
  className = 'font-semibold text-white hover:text-emerald-400',
}: {
  e: Edition
  className?: string
}) {
  const c = e.competition
  const title = c ? editionTitle(c.name, e.name) : e.name
  const href = editionHref(e)
  return href ? (
    <Link href={href} className={className}>
      {title}
    </Link>
  ) : (
    <span className="font-semibold text-white">{title}</span>
  )
}
