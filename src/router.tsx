import { createBrowserRouter, Navigate } from 'react-router'
import { BookPage } from './features/discover/BookPage.tsx'
import { DiscoverPage } from './features/discover/DiscoverPage.tsx'
import { ArticlePage } from './features/feeds/ArticlePage.tsx'
import { FeedsPage } from './features/feeds/FeedsPage.tsx'
import { ManagePage } from './features/feeds/ManagePage.tsx'
import { LibraryPage } from './features/library/LibraryPage.tsx'
import { QuotesPage } from './features/quotes/QuotesPage.tsx'
import { ReaderPage } from './features/reader/ReaderPage.tsx'
import { AppShell, NotFound, RootLayout } from './ui/AppShell.tsx'

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DiscoverPage /> },
          { path: 'book/:id', element: <BookPage /> },
          { path: 'library', element: <LibraryPage /> },
          { path: 'quotes', element: <QuotesPage /> },
          { path: 'feeds', element: <FeedsPage /> },
          { path: 'feeds/manage', element: <ManagePage /> },
          { path: 'feeds/:articleId', element: <ArticlePage /> },
          { path: 'room', element: <Navigate to="/feeds" replace /> },
          { path: '*', element: <NotFound /> },
        ],
      },
      // The reader has its own full-screen chrome.
      { path: 'read/:id/:chapter?', element: <ReaderPage /> },
    ],
  },
])
