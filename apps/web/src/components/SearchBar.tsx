'use client'

import Image from 'next/image'
import Link from '@/components/LocaleLink'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import type { EntityHit, GameHit, SearchHit, SearchResponse } from '@/lib/search'
import { searchHref, SUGGEST_MIN_CHARS } from '@/lib/search-query'
import { Highlight } from './Highlight'
import { useI18n } from './I18nProvider'

const DEBOUNCE_MS = 200
const SUGGESTED_ARTICLES = 5

type Option =
  | { kind: 'entity'; href: string; entity: EntityHit }
  | { kind: 'game'; href: string; game: GameHit }
  | { kind: 'article'; href: string; hit: SearchHit }
  | { kind: 'all'; href: string }

// Header search box, with suggestions as you type (consoles and studios, games, then articles, then
// "See all results"). Enter without a highlighted suggestion goes to /search.
//
// The input stays uncontrolled on purpose: a controlled input would be reset to
// its initial state by hydration if someone types before the JS has loaded, and
// their query would be lost. With action + name, a submit before hydration (or
// without JS) is a plain GET to /search?q=…; once hydrated, onSubmit uses client
// routing. What's typed is mirrored into `text` from onInput for the suggestions.
//
// ARIA: the combobox pattern (input + listbox, aria-activedescendant), so arrow
// keys move through the suggestions while focus stays in the box.
export function SearchBar() {
  const { t, href: localize, locale } = useI18n()
  const router = useRouter()
  const pathname = usePathname()
  const current = useSearchParams().get('q') ?? ''
  const listId = useId()

  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [result, setResult] = useState<{
    q: string
    hits: SearchHit[]
    games: GameHit[]
    entities: EntityHit[]
  } | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  const q = text.trim()
  const ready = q.length >= SUGGEST_MIN_CHARS

  // Fetch suggestions, debounced, dropping answers to an older query.
  useEffect(() => {
    if (!ready) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}&limit=${SUGGESTED_ARTICLES}&games=1&suggest=1&lang=${locale}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(r)))
        .then((data: SearchResponse) => {
          setResult({ q, hits: data.hits, games: data.games ?? [], entities: data.entities ?? [] })
          // The list just changed under the highlight: start over from the box.
          setActive(-1)
        })
        .catch(() => {
          // Aborted, rate limited or offline: keep whatever was shown; Enter still works.
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q, ready, locale])

  // Close on navigation (a suggestion was followed, or the form submitted).
  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- closing the
       dropdown when the route changes is the intent here. */
    setOpen(false)
  }, [pathname, current])

  const fresh = result && result.q === q ? result : null
  const options: Option[] = !ready
    ? []
    : [
        ...(fresh?.entities ?? []).map((entity) => ({
          kind: 'entity' as const,
          href: entity.path,
          entity,
        })),
        ...(fresh?.games ?? []).map((game) => ({
          kind: 'game' as const,
          href: `/game/${game.slug}`,
          game,
        })),
        ...(fresh?.hits ?? []).map((hit) => ({
          kind: 'article' as const,
          href: `/article/${hit.slug}`,
          hit,
        })),
        { kind: 'all' as const, href: searchHref({ q }) },
      ]
  const expanded = open && ready
  const optionId = (i: number) => `${listId}-${i}`

  function go(href: string) {
    setOpen(false)
    router.push(localize(href))
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (expanded && active >= 0 && options[active]) return go(options[active].href)
    const value = String(new FormData(e.currentTarget).get('q') ?? '').trim()
    if (value) go(searchHref({ q: value }))
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      if (expanded) e.preventDefault()
      setOpen(false)
      setActive(-1)
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    if (!ready) return
    e.preventDefault()
    setOpen(true)
    setActive((i) => {
      const n = options.length
      if (e.key === 'ArrowDown') return i + 1 >= n ? 0 : i + 1
      return i <= 0 ? n - 1 : i - 1
    })
  }

  return (
    <form
      ref={formRef}
      action={localize('/search')}
      method="get"
      role="search"
      onSubmit={onSubmit}
      onBlur={(e) => {
        if (!formRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
      className="relative"
    >
      <input
        // Re-mount when the URL's query changes, so the box shows the new one.
        key={current}
        type="search"
        name="q"
        defaultValue={current}
        placeholder={t.search.placeholder}
        aria-label={t.search.inputLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        enterKeyHint="search"
        onInput={(e) => {
          setText(e.currentTarget.value)
          setActive(-1)
          setOpen(true)
        }}
        onFocus={(e) => {
          setText(e.currentTarget.value)
          setOpen(true)
        }}
        onKeyDown={onKeyDown}
        className="w-16 min-[360px]:w-22 sm:w-44 bg-zinc-900 border border-zinc-800 rounded-md pl-3 pr-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-hidden focus:border-zinc-400 sm:focus:w-56 transition-all"
      />
      <div
        hidden={!expanded}
        className="fixed inset-x-4 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-104 z-50 rounded-lg border border-zinc-800 bg-zinc-950 shadow-xl shadow-black/40 overflow-hidden"
      >
        <ul id={listId} role="listbox" aria-label={t.search.suggestions} className="max-h-[70vh] overflow-y-auto py-1">
          {options.map((option, i) => (
            // The link itself is the option (an option's children are presentational,
            // so a link inside one would be an interactive element nobody can reach).
            <li key={option.href} role="none">
              <Link
                href={option.href}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                // Keep focus in the box until the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 text-sm ${
                  i === active ? 'bg-zinc-900' : ''
                } ${option.kind === 'all' ? 'border-t border-zinc-800 text-emerald-400 font-semibold' : ''}`}
              >
                {option.kind === 'entity' && <EntityRow entity={option.entity} q={q} />}
                {option.kind === 'game' && <GameRow game={option.game} q={q} />}
                {option.kind === 'article' && <ArticleRow hit={option.hit} q={q} />}
                {option.kind === 'all' && <span>{t.search.seeAllFor(q)}</span>}
              </Link>
            </li>
          ))}
        </ul>
        {fresh && fresh.hits.length === 0 && fresh.games.length === 0 && fresh.entities.length === 0 && (
          <p className="px-3 pb-2 -mt-1 text-xs text-zinc-400">{t.search.noQuickMatch}</p>
        )}
      </div>
    </form>
  )
}

function Thumb({ src }: { src?: string }) {
  return (
    <span className="relative shrink-0 w-14 aspect-video rounded-sm overflow-hidden bg-zinc-800">
      {src && <Image src={src} alt="" fill sizes="56px" className="object-cover" />}
    </span>
  )
}

const ENTITY_ICON: Record<EntityHit['kind'], string> = {
  platform: '🎮',
  company: '🏢',
  team: '🛡️',
  player: '👤',
  competition: '🏆',
  reader: '🙂',
}

/** "Console", "Studio", "Team", "Player", "Competition". */
export function entityLabel(t: ReturnType<typeof useI18n>['t'], kind: EntityHit['kind']): string {
  return {
    platform: t.search.console,
    company: t.search.studio,
    team: t.search.team,
    player: t.search.player,
    competition: t.search.competition,
    reader: t.search.reader,
  }[kind]
}

function EntityRow({ entity, q }: { entity: EntityHit; q: string }) {
  const { t } = useI18n()
  return (
    <>
      <span
        aria-hidden="true"
        className="shrink-0 w-14 aspect-video rounded-sm bg-zinc-800 flex items-center justify-center text-base"
      >
        {entity.image ? (
          // A team or competition logo from PandaScore's CDN: small, already sized.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={entity.image} alt="" width={24} height={24} loading="lazy" className="h-6 w-6 object-contain" />
        ) : (
          ENTITY_ICON[entity.kind]
        )}
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide font-bold text-zinc-400">
          {entityLabel(t, entity.kind)}
          {entity.detail ? <span className="ml-1 normal-case font-normal">· {entity.detail}</span> : null}
        </span>
        <span className="block truncate text-zinc-100">
          <Highlight text={entity.name} query={q} />
        </span>
      </span>
    </>
  )
}

function GameRow({ game, q }: { game: GameHit; q: string }) {
  const { t } = useI18n()
  return (
    <>
      <Thumb src={game.cover} />
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide font-bold text-zinc-400">{t.search.game}</span>
        <span className="block truncate text-zinc-100">
          <Highlight text={game.name} query={q} />
        </span>
      </span>
    </>
  )
}

function ArticleRow({ hit, q }: { hit: SearchHit; q: string }) {
  const { t } = useI18n()
  return (
    <>
      <Thumb src={hit.coverImage} />
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide font-bold text-emerald-500">
          {t.categories[hit.category as keyof typeof t.categories]?.singular ?? hit.category}
        </span>
        <span className="block truncate text-zinc-100">
          <Highlight text={hit.title} query={q} />
        </span>
      </span>
    </>
  )
}
