import { createBrowserRouter, Navigate, useLocation } from 'react-router'
import { BookPage } from './features/discover/BookPage.tsx'
import { SoundsPage } from './features/ambient/SoundsPage.tsx'
import { ArticlePage } from './features/feeds/ArticlePage.tsx'
import { FeedsPage } from './features/feeds/FeedsPage.tsx'
import { ManagePage } from './features/feeds/ManagePage.tsx'
import { FilesPage } from './features/files/FilesPage.tsx'
import { AddBooksPage } from './fylgja/features/add/AddBooksPage.tsx'
import { AddByHandPage } from './fylgja/features/add/AddByHandPage.tsx'
import { ImportPage } from './fylgja/features/import/ImportPage.tsx'
import { ItemPage } from './fylgja/features/item/ItemPage.tsx'
import { LibraryPage } from './fylgja/features/library/LibraryPage.tsx'
import { ListsPage, WasElsewhere } from './fylgja/features/lists/ListsPage.tsx'
import { ReadingPage } from './fylgja/features/lists/ReadingPage.tsx'
import { PeoplePage, PersonPage } from './fylgja/features/people/PeoplePages.tsx'
import { FindQuotesPage } from './fylgja/features/quotes/FindQuotesPage.tsx'
import { QuotePage } from './fylgja/features/quotes/QuotePage.tsx'
import { QuotesPage } from './fylgja/features/quotes/QuotesPage.tsx'
import { SettingsPage } from './fylgja/features/settings/SettingsPage.tsx'
import { SortPage } from './fylgja/features/sort/SortPage.tsx'
import { SuggestPage } from './fylgja/features/suggest/SuggestPage.tsx'
import { StatsPage } from './fylgja/features/stats/StatsPage.tsx'
import { LibraryShell } from './fylgja/ui/LibraryShell.tsx'
import { ReaderPage } from './features/reader/ReaderPage.tsx'
import { MusicPage } from './features/music/MusicPage.tsx'
import { AppShell, NotFound, RootLayout } from './ui/AppShell.tsx'
import { restoreTab } from './ui/tabs.ts'

// Before the router reads the address.
restoreTab()

/** A search opened from an old tab or bookmark. */
function WasSearch() {
  return <Navigate to={`/add${useLocation().search}`} replace />
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/library" replace /> },
          { path: 'book/:id', element: <BookPage /> },
          {
            element: <LibraryShell />,
            children: [
              { path: 'library', element: <LibraryPage /> },
              { path: 'files', element: <FilesPage /> },
              { path: 'people', element: <PeoplePage /> },
              { path: 'suggest', element: <SuggestPage /> },
              { path: 'sort', element: <SortPage /> },
              { path: 'stats', element: <StatsPage /> },
              { path: 'lists', element: <ListsPage /> },
              { path: 'topics', element: <WasElsewhere /> },
              { path: 'writing', element: <WasElsewhere /> },
              { path: 'search', element: <WasSearch /> },
              { path: 'item/:id', element: <ItemPage /> },
              { path: 'reading/:id', element: <ReadingPage /> },
              { path: 'person/:id', element: <PersonPage /> },
              { path: 'add', element: <AddBooksPage /> },
              { path: 'add/by-hand', element: <AddByHandPage /> },
              { path: 'import', element: <ImportPage /> },
              { path: 'quotes', element: <QuotesPage /> },
              { path: 'quotes/find', element: <FindQuotesPage /> },
              { path: 'quotes/:id', element: <QuotePage /> },
              { path: 'settings', element: <SettingsPage /> },
            ],
          },
          { path: 'feeds', element: <FeedsPage key="feeds" /> },
          { path: 'feeds/manage', element: <ManagePage /> },
          { path: 'feeds/:articleId', element: <ArticlePage /> },
          { path: 'podcasts', element: <FeedsPage key="podcasts" podcasts /> },
          { path: 'podcasts/:articleId', element: <ArticlePage /> },
          { path: 'music', element: <MusicPage /> },
          { path: 'sounds', element: <SoundsPage /> },
          // Without the header and footer once it's in the reader view.
          { path: 'read/:id/:chapter?', element: <ReaderPage /> },
          { path: 'room', element: <Navigate to="/feeds" replace /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])
