'use client'

import { UserButton } from '@clerk/nextjs'
import { BookmarkIcon } from './BookmarkIcon'
import { CommentIcon } from './CommentIcon'
import { SlidersIcon } from './SlidersIcon'
import { BellIcon } from './esport/EsportFollowButton'
import { StarIcon } from './StarIcon'
import { useI18n } from './I18nProvider'

/** Clerk's avatar menu, plus links to the reader's own pages (preferences, game list, profile, year, find readers, followed games, saved articles, comments). */
export function AccountMenu() {
  const { t, href } = useI18n()
  return (
    <UserButton afterSignOutUrl={href('/')}>
      <UserButton.MenuItems>
        {/* You, your games, what you follow and wrote, other readers, settings (Alex, 12-21). */}
        <UserButton.Link label={t.readers.menuProfile} labelIcon={<PersonIcon />} href={href('/account/profile')} />
        <UserButton.Link label={t.gameList.menu} labelIcon={<ListIcon />} href={href('/account/game-list')} />
        <UserButton.Link label={t.readers.menuYear} labelIcon={<ChartIcon />} href={href('/account/year')} />
        <UserButton.Link label={t.account.gamesMenu} labelIcon={<StarIcon />} href={`${href('/account')}#games`} />
        <UserButton.Link label={t.account.esportMenu} labelIcon={<BellIcon />} href={`${href('/account')}#esport`} />
        <UserButton.Link label={t.account.savedMenu} labelIcon={<BookmarkIcon />} href={`${href('/account')}#saved`} />
        <UserButton.Link label={t.account.commentsMenu} labelIcon={<CommentIcon />} href={href('/account/comments')} />
        <UserButton.Link label={t.readers.findReaders} labelIcon={<SearchIcon />} href={href('/u')} />
        <UserButton.Link
          label={t.account.preferencesMenu}
          labelIcon={<SlidersIcon />}
          href={`${href('/account')}#preferences`}
        />
      </UserButton.MenuItems>
    </UserButton>
  )
}

function PersonIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="10" cy="7" r="3.2" />
      <path d="M3.5 17c1.2-3 3.6-4.5 6.5-4.5s5.3 1.5 6.5 4.5" strokeLinecap="round" />
    </svg>
  )
}

function ChartIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 16V9M10 16V4M16 16v-5" strokeLinecap="round" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="8.5" cy="8.5" r="5" />
      <path d="m12.5 12.5 4 4" strokeLinecap="round" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M7 5h10M7 10h10M7 15h10" strokeLinecap="round" />
      <circle cx="3.5" cy="5" r="1" fill="currentColor" stroke="none" />
      <circle cx="3.5" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="3.5" cy="15" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}
