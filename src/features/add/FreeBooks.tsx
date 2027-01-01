import { Link, useLocation } from 'react-router'
import { useCatalog } from '../../books/hosted.ts'
import type { CatalogEntry } from '../../books/types.ts'
import { useEditions } from '../../fylgja/library/editions.ts'
import { authorName, readingTime, shortTitle } from '../../lib/format.ts'
import { Cover } from '../../ui/Cover.tsx'

/** The free books Urdr comes with: those a search finds, or all of them by collection. */
export function FreeBooks({ query }: { query: string }) {
  const { data } = useCatalog()
  // Without a connection there's still the rest of the page.
  if (!data) return null
  // Word by word, as an author is kept surname first.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length) {
    const found = data.books.filter((b) => {
      const about = [b.title, ...b.authors, ...b.subjects].join(' ').toLowerCase()
      return words.every((w) => about.includes(w))
    })
    if (!found.length) return null
    return (
      <section className="mt-8">
        <h2 className="mb-4 font-serif text-2xl">Free to read in Urdr ({found.length})</h2>
        <BookGrid books={found} />
      </section>
    )
  }
  return (
    <section className="mt-10">
      <h2 className="font-serif text-2xl">Free to read in Urdr</h2>
      <p className="mt-1 text-sm text-muted">
        Public-domain books from Project Gutenberg. One joins your catalogue when you open it.
      </p>
      {data.collections.map((c) => {
        const books = data.books.filter((b) => b.collections.includes(c.id))
        if (!books.length) return null
        return (
          <section key={c.id} className="mt-8">
            <h3 className="font-serif text-xl">{c.title}</h3>
            <p className="mt-1 mb-5 max-w-2xl text-sm text-muted">{c.description}</p>
            <BookGrid books={books} />
          </section>
        )
      })}
    </section>
  )
}

function BookGrid({ books }: { books: CatalogEntry[] }) {
  const { pageOf, othersOf } = useEditions()
  const { pathname, search } = useLocation()
  return (
    <ul className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {books.map((book) => (
        <li key={book.id}>
          <Link to={`/book/${book.id}`} state={{ from: pathname + search }} className="group block">
            <Cover
              book={book}
              className="transition-transform duration-300 group-hover:-translate-y-1"
            />
            <p className="mt-3 line-clamp-2 text-sm leading-snug font-medium text-fg">
              {shortTitle(book.title)}
            </p>
            <p className="mt-0.5 line-clamp-1 text-xs text-muted">
              {book.authors.map(authorName).join(', ') || 'Anonymous'} ·{' '}
              {readingTime(book.totalWords)}
            </p>
            {(pageOf.has(book.id) || othersOf.has(book.id)) && (
              <p className="mt-0.5 text-xs text-accent">
                {pageOf.has(book.id) ? 'In your catalogue' : 'You have another edition'}
              </p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}
