// Feeds to start from, offered until they're followed. Every address is the feed's own final one
// (no redirects), so following it is recognised. Prefer feeds that carry whole articles.

export type Suggestion = { title: string; feedUrl: string; about: string }

export const SUGGESTED_FEEDS: Suggestion[] = [
  {
    title: 'The Marginalian',
    feedUrl: 'https://www.themarginalian.org/feed/',
    about: 'Maria Popova on books, science, poetry and how to live.',
  },
  {
    title: 'Make Me Good Soil',
    feedUrl: 'https://sophiestrand.substack.com/feed',
    about: 'Sophie Strand on myth, ecology and the body.',
  },
  {
    title: 'Dark Mountain',
    feedUrl: 'https://dark-mountain.net/feed/',
    about: 'Essays, stories and art for a time of ecological unravelling.',
  },
  {
    title: 'bioGraphic',
    feedUrl: 'https://biographic.com/feed/',
    about: 'Long stories and photographs of nature and conservation.',
  },
  {
    title: 'Grist',
    feedUrl: 'https://grist.org/feed/',
    about: 'Independent reporting on climate and justice.',
  },
  {
    title: 'Low-tech Magazine',
    feedUrl: 'https://solar.lowtechmagazine.com/posts/index.xml',
    about: 'Old and overlooked technology, from a solar-powered site.',
  },
  {
    title: 'Noema',
    feedUrl: 'https://www.noemamag.com/?feed=noemarss',
    about: 'Long essays on philosophy, technology, politics and the planet.',
  },
  {
    title: 'JSTOR Daily',
    feedUrl: 'https://daily.jstor.org/feed/',
    about: 'The scholarship behind the news and the curious.',
  },
  {
    title: 'The Paris Review',
    feedUrl: 'https://www.theparisreview.org/blog/feed/',
    about: 'The Daily: essays, interviews and writing on writing.',
  },
  {
    title: 'Literary Hub',
    feedUrl: 'https://lithub.com/feed/',
    about: 'Essays, excerpts and news from the world of books.',
  },
  {
    title: 'Aeon',
    feedUrl: 'https://aeon.co/feed.rss',
    about: 'Essays on ideas. The feed gives each one’s opening; the rest is on the site.',
  },
  {
    title: 'Edge Effects',
    feedUrl: 'https://edgeeffects.net/feed/',
    about: 'Environment, culture and history. The feed gives openings; the rest is on the site.',
  },
]

export const SUGGESTED_PODCASTS: Suggestion[] = [
  {
    title: 'The Emerald',
    feedUrl: 'https://rss.buzzsprout.com/317042.rss',
    about: 'Joshua Schrei on myth, imagination and the animate world.',
  },
  {
    title: 'For The Wild',
    feedUrl: 'https://rss.buzzsprout.com/2076542.rss',
    about: 'Conversations on land, ecology and liberation.',
  },
  {
    title: 'Emergence Magazine Podcast',
    feedUrl: 'https://feeds.captivate.fm/emergence-magazine/',
    about: 'Essays read aloud and interviews on ecology, culture and spirituality.',
  },
  {
    title: 'Green Dreamer',
    feedUrl: 'https://feeds.transistor.fm/greendreamerpodcast',
    about: 'Kaméa Chayne on collective healing and regeneration.',
  },
  {
    title: 'All My Relations',
    feedUrl: 'https://rss.buzzsprout.com/262196.rss',
    about: 'Matika Wilbur and guests on what it means to be Native today.',
  },
  {
    title: 'Indigenous Insights',
    feedUrl: 'https://feed.podbean.com/IndigenousInsights/feed.xml',
    about: 'Gladys Rowe on Indigenous evaluation, story and research.',
  },
  {
    title: 'Edge Effects',
    feedUrl: 'https://edgeeffects.net/feed/podcast/',
    about: 'Scholars and writers on environmental and cultural change.',
  },
  {
    title: 'The Holy Wild',
    feedUrl: 'https://feeds.transistor.fm/the-holy-wild',
    about: 'Victoria Loorz on the sacred in the living world.',
  },
  {
    title: 'All That We Are',
    feedUrl: 'https://rss.libsyn.com/shows/110327/destinations/605510.xml',
    about: 'Amisha Tala Oak on inner life, creativity and change.',
  },
  {
    title: 'Missing Witches',
    feedUrl: 'https://feeds.simplecast.com/Sruwun5J',
    about: 'Risa Dickens and Amy Torok on witches, past and present.',
  },
  {
    title: 'On Being',
    feedUrl: 'https://feeds.simplecast.com/AuAxH_Bf',
    about: 'Krista Tippett on meaning, faith, science and poetry.',
  },
  {
    title: 'Poetry Unbound',
    feedUrl: 'https://feeds.simplecast.com/p9JRgDEG',
    about: 'Pádraig Ó Tuama reads one poem and stays with it.',
  },
  {
    title: 'Between the Covers',
    feedUrl: 'https://feeds.podcastmirror.com/between-the-covers',
    about: 'David Naimon’s long conversations with writers.',
  },
  {
    title: 'In Our Time',
    feedUrl: 'https://podcasts.files.bbci.co.uk/b006qykl.rss',
    about: 'BBC Radio 4 on the history of ideas, with three scholars each week.',
  },
  {
    title: 'History of Philosophy Without Any Gaps',
    feedUrl: 'https://feed.podbean.com/hopwag/feed.xml',
    about: 'Peter Adamson goes through it all, in order.',
  },
]

const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')

/** The suggestions that aren't followed yet. */
export function notFollowed(list: Suggestion[], followed: { feedUrl: string }[]): Suggestion[] {
  const have = new Set(followed.map((s) => bare(s.feedUrl)))
  return list.filter((s) => !have.has(bare(s.feedUrl)))
}
