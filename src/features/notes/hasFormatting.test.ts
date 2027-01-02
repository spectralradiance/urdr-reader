import { describe, expect, it } from 'vitest'
import { hasFormatting } from './hasFormatting.ts'

describe('whether a note is only words', () => {
  it.each([
    'Loved it, mostly.',
    'Two lines\n\nand a third (p. 42) – well-made; 5 stars!',
    'In 1984. Or #2 of the series.',
  ])('is for %j', (text) => expect(hasFormatting(text)).toBe(false))

  it.each([
    'so **good**',
    '_slow_ start',
    '# Plot',
    '- one\n- two',
    'First:\n1. this',
    '- [ ] look up',
    'He says\n> a line',
    'see [this](https://example.com)',
    'https://example.com',
    'Title\n---',
    '| a | b |',
  ])('isn’t for %j', (text) => expect(hasFormatting(text)).toBe(true))
})
