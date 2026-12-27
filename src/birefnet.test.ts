import { expect, test } from 'vitest'
import { MODEL_SHA256, sha256Hex } from './birefnet'

test('sha256Hex matches a known digest, and both pinned models have a 64-hex digest', async () => {
  expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  for (const h of Object.values(MODEL_SHA256)) expect(h).toMatch(/^[0-9a-f]{64}$/)
})
