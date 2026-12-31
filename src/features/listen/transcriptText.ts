import { escapeHtml } from '../../books/textBook.ts'
import { paragraphs, type Timings } from './timings.ts'

/** A transcript to show on a page. */
export const asHtml = (timings: Timings) =>
  timings.parts
    .flatMap(paragraphs)
    .map(
      (p) =>
        `<p>${p.speaker ? `<strong>${escapeHtml(p.speaker)}:</strong> ` : ''}${escapeHtml(p.text)}</p>`,
    )
    .join('\n')

/** So that nothing said is taken for Markdown. */
const literal = (text: string) =>
  text
    .replace(/[\\`*_[\]<>#~|]/g, '\\$&')
    .replace(/^(\d+)([.)])/, '$1\\$2')
    .replace(/^[-+]/, '\\$&')

/** A transcript to keep as a file, under its title. */
export function asMarkdown(
  timings: Timings,
  about: { title: string; show?: string; date: number; url?: string },
): string {
  const day = new Date(about.date).toLocaleDateString('en-US', { dateStyle: 'long' })
  const from = [about.show, day].filter(Boolean).join(', ')
  return [
    `# ${literal(about.title)}`,
    `*${literal(from)}*${about.url ? ` ([episode page](<${about.url}>))` : ''}`,
    ...timings.parts
      .flatMap(paragraphs)
      .map((p) => `${p.speaker ? `**${literal(p.speaker)}:** ` : ''}${literal(p.text)}`),
    '',
  ].join('\n\n')
}
