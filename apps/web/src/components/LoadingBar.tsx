// The thin bar at the top of the page while a navigation waits for the server
// (app/[locale]/loading.tsx and (home)/loading.tsx). Decorative: the skeleton
// under it is what shows the page is coming.

export function LoadingBar() {
  return (
    <div aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-emerald-950">
      <div className="akv-loading h-full w-1/3 bg-emerald-400" />
    </div>
  )
}
