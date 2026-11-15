import type { FeedItem } from '../../feeds/types.ts'
import { timeAgo } from '../../lib/format.ts'

/** An article from a feed: title, subtitle and cover image, linking to the original. */
export function ArticleCard({ item }: { item: FeedItem }) {
  return (
    <article className="rounded-lg border border-border bg-surface p-4 text-sm">
      <header className="flex items-center gap-2">
        {item.author.avatar ? (
          <img src={item.author.avatar} alt="" className="size-8 rounded" loading="lazy" />
        ) : (
          <div className="size-8 rounded bg-surface-2" />
        )}
        <a
          href={item.author.url}
          target="_blank"
          rel="noreferrer"
          className="min-w-0 flex-1 truncate font-medium hover:underline"
        >
          {item.author.name}
        </a>
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-muted hover:underline"
        >
          {timeAgo(item.createdAt)}
        </a>
      </header>

      <a href={item.url} target="_blank" rel="noreferrer" className="mt-3 flex gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-serif text-lg leading-snug font-semibold hover:underline">
            {item.title}
          </h3>
          {item.text && <p className="mt-1 line-clamp-3 text-muted">{item.text}</p>}
        </div>
        {item.cover && (
          <img
            src={item.cover}
            alt=""
            loading="lazy"
            className="h-20 w-28 shrink-0 rounded object-cover"
          />
        )}
      </a>
    </article>
  )
}
