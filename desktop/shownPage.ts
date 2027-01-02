const SHOW = '--show='
const PAGES = /^(?:(?:item|reading|quotes)\/[\w-]+|lists\?list=[\w-]+)$/

/**
 * The page another Norn app asks to have shown, with `--show=item/<id>`, such as a book named in an
 * answer in Gjallarhorn. Only a work, a quote or a list can be.
 */
export function shownPage(argv: readonly string[]): string | undefined {
  const page = argv.find((arg) => arg.startsWith(SHOW))?.slice(SHOW.length)
  return page && PAGES.test(page) ? `/${page}` : undefined
}
