'use client'

// In the admin's side menu: the site's audience page (AnalyticsView.tsx).

import { useConfig } from '@payloadcms/ui'
import Link from 'next/link'

export function AnalyticsNavLink() {
  const { config } = useConfig()
  return (
    <Link
      href={`${config.routes.admin}/analytics`}
      style={{
        display: 'block',
        padding: '6px 0',
        fontWeight: 600,
        color: 'var(--theme-text)',
        textDecoration: 'none',
      }}
    >
      📈 Audience
    </Link>
  )
}
