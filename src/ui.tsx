import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { plainMeat, VERIFICATION, type Verification, kr } from '../supabase/functions/_shared/catalog.ts'
import { Cloth, kindFor } from './art.tsx'
import { type AppError, date, imageUrl, type RestaurantImage } from './lib.ts'

export const Price = ({ value, note, estimated }: { value: number | null; note?: string | null; estimated?: boolean }) =>
  value === null ? <span className="price none">Pris saknas</span> : <span className="price">{estimated && <span title="Uppskattat pris">≈ </span>}{note ? 'från ' : ''}{kr(value)}</span>

export const Marks = (d: { vegetarian: boolean | null; vegan: boolean | null; name?: string; description?: string | null }) => plainMeat(d) ? null : d.vegan ? <span className="mark">Vegansk</span> : d.vegetarian ? <span className="mark">Vegetarisk</span> : null

export const Provenance = ({ verification, updated, source }: { verification: Verification; updated: string; source?: string | null }) => (
  <p className={`provenance ${verification}`}><span>{VERIFICATION[verification]}</span> <span>Uppdaterad {date(updated)}</span>{source && <a href={source} target="_blank" rel="noreferrer">Källa</a>}</p>
)
/** Restaurangens bild, eller en tecknad tallrik för köket när vi inte har någon bild vi får använda. */
export function Cover({ name, images, cuisines, big }: { name: string; images: RestaurantImage[]; cuisines: string[]; big?: boolean }) {
  const first = [...images].sort((a, b) => a.sort - b.sort)[0]
  return first ? <img className={big ? 'cover big' : 'cover'} src={imageUrl(first.path)} alt={first.alt ?? name} loading={big ? 'eager' : 'lazy'} />
    : <Cloth kind={kindFor(cuisines)} big={big} />
}
export const Waiting = ({ children = 'Dukar fram' }: { children?: ReactNode }) => <p className="waiting" role="status">{children}</p>
export const Failed = ({ error, retry }: { error: AppError; retry?: () => void }) => <div className="failed" role="alert"><p>{error.message}</p>{retry && <button className="line-button" onClick={retry}>Försök igen</button>}</div>

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="sheet" aria-label={title} onClose={close} onClick={(e) => e.target === ref.current && close()}>
    <div><header><h2>{title}</h2><button className="text-button" onClick={close}>Stäng</button></header>{children}</div>
  </dialog>
}
