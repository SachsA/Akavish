// The short description under an esport page's title (lib/esport-description.ts).
import { descriptionIn, type EsportDescription } from '@/lib/esport-description'

export function EsportDescriptionText({ d, locale }: { d: EsportDescription | null | undefined; locale: string }) {
  const text = descriptionIn(d, locale)
  return text ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">{text}</p> : null
}
