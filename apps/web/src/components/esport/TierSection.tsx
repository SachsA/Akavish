// One level of the Teams and Players tabs: a titled section, or folded
// (tier C, since 2026-11-30) until the reader opens it or searches.

const TITLE = 'mb-4 pb-2 border-b border-zinc-800 text-sm font-semibold uppercase tracking-wider text-zinc-400'

export function TierSection({
  id,
  title,
  folded,
  children,
}: {
  id: string
  title: string
  folded: boolean
  children: React.ReactNode
}) {
  if (folded)
    return (
      <details className="mb-10">
        <summary className={`${TITLE} cursor-pointer hover:text-white`}>{title}</summary>
        {children}
      </details>
    )
  return (
    <section aria-labelledby={id} className="mb-10">
      <h2 id={id} className={TITLE}>
        {title}
      </h2>
      {children}
    </section>
  )
}
