/** One article from a followed feed. */
export type FeedItem = {
  id: string
  title: string
  /** The subtitle, or an excerpt of the article. */
  text: string
  url: string
  createdAt: string
  author: { name: string; avatar?: string; url: string }
  cover?: string
}
