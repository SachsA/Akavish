// A reader's initial in a circle (no photo on public profiles).

export function Initial({ name, big = false }: { name: string; big?: boolean }) {
  return (
    <span
      aria-hidden
      className={`${big ? 'w-16 h-16 text-2xl' : 'w-9 h-9 text-sm'} shrink-0 rounded-full bg-zinc-800 flex items-center justify-center font-black text-zinc-300`}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  )
}
