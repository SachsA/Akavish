// Shown at once while the next page renders (2026-12-02). Since links stopped
// prefetching (2026-11-30, the Vercel bill), a click waited for the server
// with nothing on screen, then the new page blinked in ("ça manque d'un
// loader"). A thin bar at the top and a light skeleton; the home page has its
// own ((home)/loading.tsx). Static pages still arrive whole: this only shows
// while a navigation waits.

import { LoadingBar } from '@/components/LoadingBar'

function Bar({ className }: { className: string }) {
  return <div className={`bg-zinc-800 rounded-sm animate-pulse ${className}`} />
}

export default function Loading() {
  return (
    <>
      <LoadingBar />
      <div className="max-w-7xl mx-auto px-4 py-12" aria-hidden="true">
        <Bar className="h-10 w-64 max-w-full mb-4" />
        <Bar className="h-4 w-96 max-w-full mb-10" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="space-y-3">
              <Bar className="aspect-video w-full rounded-lg" />
              <Bar className="h-5 w-5/6" />
              <Bar className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
