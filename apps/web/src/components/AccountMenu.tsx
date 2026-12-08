'use client'

import { UserButton } from '@clerk/nextjs'
import { BookmarkIcon } from './BookmarkIcon'
import { CommentIcon } from './CommentIcon'
import { SlidersIcon } from './SlidersIcon'
import { BellIcon } from './esport/EsportFollowButton'
import { StarIcon } from './StarIcon'
import { useI18n } from './I18nProvider'

/** Clerk's avatar menu, plus links to the reader's own page (preferences, followed games, saved articles, comments). */
export function AccountMenu() {
  const { t, href } = useI18n()
  return (
    <UserButton afterSignOutUrl={href('/')}>
      <UserButton.MenuItems>
        <UserButton.Link
          label={t.account.preferencesMenu}
          labelIcon={<SlidersIcon />}
          href={`${href('/account')}#preferences`}
        />
        <UserButton.Link label={t.account.esportMenu} labelIcon={<BellIcon />} href={`${href('/account')}#esport`} />
        <UserButton.Link label={t.account.gamesMenu} labelIcon={<StarIcon />} href={`${href('/account')}#games`} />
        <UserButton.Link label={t.account.savedMenu} labelIcon={<BookmarkIcon />} href={`${href('/account')}#saved`} />
        <UserButton.Link label={t.account.commentsMenu} labelIcon={<CommentIcon />} href={href('/account/comments')} />
      </UserButton.MenuItems>
    </UserButton>
  )
}
