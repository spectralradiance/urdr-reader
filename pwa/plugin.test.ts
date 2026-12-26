import { expect, it } from 'vitest'
import { wantedOffline } from './plugin.ts'

it('wantedOffline leaves out the voices and the letters few books have', () => {
  expect(
    wantedOffline([
      'index.html',
      'assets/index-BgDDVZ1s.js',
      'assets/sql-wasm-browser-Bu87Kycj.wasm',
      'assets/pdf.worker.min-CIqJB0yW.mjs',
      'assets/inter-latin-wght-normal-CPo4TwZS.woff2',
      'assets/inter-latin-ext-wght-normal-DZcvxkTI.woff2',
      'assets/inter-greek-wght-normal-BtSaepdR.woff2',
      'assets/ort-wasm-simd-threaded.jsep-B0T3yYHD.wasm',
      'assets/worker-DgObtu2m.js',
      'kokoro-ort/ort-wasm-simd-threaded.jsep.mjs',
    ]),
  ).toEqual([
    'assets/index-BgDDVZ1s.js',
    'assets/sql-wasm-browser-Bu87Kycj.wasm',
    'assets/pdf.worker.min-CIqJB0yW.mjs',
    'assets/inter-latin-wght-normal-CPo4TwZS.woff2',
  ])
})
