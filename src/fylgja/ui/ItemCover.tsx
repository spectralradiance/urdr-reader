import { useLiveQuery } from 'dexie-react-hooks'
import { useCoverSrc } from '../../books/hosted.ts'
import { db } from '../../db/db.ts'
import type { ItemRow } from '../library/sqlIndex.ts'
import { Cover } from './Cover.tsx'

type Covered = Pick<ItemRow, 'title' | 'type' | 'coverUrl' | 'readerId'>

/** An item's cover, or the one its file in the reader came with when it has none of its own. */
export function ItemCover({ item, size }: { item: Covered; size?: string }) {
  if (!item.coverUrl && item.readerId)
    return <ReaderCover id={item.readerId} item={item} size={size} />
  return <Cover url={item.coverUrl} title={item.title} type={item.type} size={size} />
}

function ReaderCover({ id, item, size }: { id: string; item: Covered; size?: string }) {
  const book = useLiveQuery(() => db.shelf.get(id), [id])
  const src = useCoverSrc(id, book?.cover)
  return <Cover url={src} title={item.title} type={item.type} size={size} />
}
