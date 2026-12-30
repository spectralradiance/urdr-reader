import { expect, it } from 'vitest'
import { logSync, syncLog } from './syncLog.ts'

it('keeps the newest lines first, and a repeated line once', () => {
  logSync('Checked')
  logSync('Sent A')
  logSync('Checked')
  logSync('Checked')
  expect(syncLog.getSnapshot().map((e) => e.text)).toEqual(['Checked', 'Sent A', 'Checked'])
  for (let i = 0; i < 300; i++) logSync(`Sent ${i}`)
  expect(syncLog.getSnapshot()).toHaveLength(200)
  expect(syncLog.getSnapshot()[0].text).toBe('Sent 299')
})
