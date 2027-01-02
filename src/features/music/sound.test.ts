import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANDS, curve, filterGains, parseFeq, PRESETS, response } from './equalizer.ts'
import { AS_RECORDED, changesSound, readSettings } from './sound.ts'

describe('equalizer', () => {
  it.each([
    ['every slider up', BANDS.map(() => 6)],
    ['one slider', BANDS.map((_, i) => (i === 8 ? 12 : 0))],
    ...Object.entries(PRESETS),
  ])('gives each band what its slider says: %s', (_, wanted) => {
    for (const rate of [44100, 48000]) {
      const gains = filterGains(wanted, rate)
      wanted.forEach((db, i) =>
        expect(response(gains, Math.min(BANDS[i], rate * 0.45), rate)).toBeCloseTo(db, 0),
      )
    }
  })

  it('draws a curve through a few points', () => {
    const bands = curve([110, 6], [440, 0])
    expect(bands.slice(0, 8)).toEqual([6, 6, 6, 4, 3, 2, 0, 0])
  })

  it('reads foobar2000’s presets and nothing else', () => {
    const values = BANDS.map((_, i) => i - 9)
    expect(parseFeq(values.join('\r\n') + '\r\n')).toEqual(values)
    expect(() => parseFeq('1\n2\n3')).toThrow(/foobar2000/)
    expect(() => parseFeq(BANDS.map(() => 'x').join('\n'))).toThrow(/foobar2000/)
  })
})

describe('settings', () => {
  it('come back as they were stored', () => {
    const s = { ...AS_RECORDED, speed: 1.25, presets: [{ name: 'Mine', bands: PRESETS.Rock }] }
    expect(readSettings(JSON.stringify(s))).toEqual(s)
  })

  it('are as recorded where nothing sensible is stored', () => {
    for (const odd of [null, 'x', 'null', '[]', '{"bands":[1],"speed":"2","presets":[null]}'])
      expect(readSettings(odd)).toEqual(AS_RECORDED)
    expect(readSettings('{"speed":90}').speed).toBe(2)
  })

  it('leave the files alone until something is changed', () => {
    expect(changesSound(AS_RECORDED)).toBe(false)
    expect(changesSound({ ...AS_RECORDED, width: 0 })).toBe(true)
    expect(changesSound({ ...AS_RECORDED, width: 0, on: false })).toBe(false)
  })
})

describe('on a touch screen', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** How the music gets to the loudspeakers, as far as the browser is told. */
  const set = async ({ touch = true, copies = true, stored = {} } = {}) => {
    const through = vi.fn()
    const copied = vi.fn()
    class Node {
      gain = { setTargetAtTime: () => {} }
      frequency = this.gain
      connect = (to: unknown) => to
      disconnect = () => {}
    }
    const nodes = ['Gain', 'BiquadFilter', 'ChannelSplitter', 'ChannelMerger', 'Delay', 'Analyser']
    for (const name of [...nodes, 'DynamicsCompressor']) vi.stubGlobal(`${name}Node`, Node)
    vi.stubGlobal(
      'MediaElementAudioSourceNode',
      class extends Node {
        constructor() {
          super()
          through()
        }
      },
    )
    vi.stubGlobal(
      'MediaStreamAudioSourceNode',
      class extends Node {
        constructor() {
          super()
          copied()
        }
      },
    )
    vi.stubGlobal(
      'AudioContext',
      class {
        sampleRate = 48000
        currentTime = 0
        resume = async () => {}
        suspend = async () => {}
      },
    )
    vi.stubGlobal('window', { matchMedia: () => ({ matches: touch }) })
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(stored), setItem: () => {} })
    const stream = Object.assign(new EventTarget(), { getAudioTracks: () => [{}] })
    const audio = Object.assign(new EventTarget(), {
      paused: false,
      volume: 1,
      ...(copies && { captureStream: () => stream }),
    }) as unknown as HTMLAudioElement
    vi.resetModules()
    const { sound } = await import('./sound.ts')
    sound.use(audio, 1)
    return { sound, audio, through, copied }
  }

  it('draws the playing row from a copy, leaving the song to the browser', async () => {
    const { sound, through, copied } = await set()
    expect(sound.watch(false).scopes).not.toBeNull()
    expect(copied).toHaveBeenCalled()
    expect(through).not.toHaveBeenCalled()
  })

  it('leaves the row without its line where no copy can be had', async () => {
    const { sound, through } = await set({ copies: false })
    expect(sound.watch(false).scopes).toBeNull()
    expect(through).not.toHaveBeenCalled()
    // One that was asked for is drawn all the same.
    expect(sound.watch(true).scopes).not.toBeNull()
    expect(through).toHaveBeenCalledOnce()
  })

  it('lets the element go once the effects are off', async () => {
    const { sound, through } = await set({ stored: { preamp: -3 } })
    expect(through).toHaveBeenCalledOnce()
    expect(sound.release()).toBe(false)
    sound.change({ on: false })
    expect(sound.release()).toBe(true)
    expect(sound.release()).toBe(false)
  })

  it('goes on as it did with a mouse', async () => {
    const { sound, through, copied } = await set({ touch: false })
    expect(sound.watch(false).scopes).not.toBeNull()
    expect(through).toHaveBeenCalledOnce()
    expect(copied).not.toHaveBeenCalled()
    expect(sound.release()).toBe(false)
  })
})
