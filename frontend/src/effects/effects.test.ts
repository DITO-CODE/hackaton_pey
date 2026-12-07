import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { celebrate, onCelebration, resetCelebrations } from './celebrate'
import { isMuted, play, setMuted, unlockAudio } from './sounds'

const oscillators: unknown[] = []

class FakeAudioContext {
  state = 'running'
  currentTime = 0
  destination = {}
  resume = vi.fn()
  createOscillator() {
    const node = { type: 'sine', frequency: { value: 0 }, connect: (next: unknown) => next, start: vi.fn(), stop: vi.fn() }
    oscillators.push(node)
    return node
  }
  createGain() {
    return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() }
  }
}

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext)
  unlockAudio()
  oscillators.length = 0
  resetCelebrations()
  setMuted(false)
})
afterEach(() => vi.unstubAllGlobals())

describe('efectos', () => {
  it('cada hecho se celebra una sola vez', () => {
    const listener = vi.fn()
    const stop = onCelebration(listener)
    const paid = { key: 'paid-1', kind: 'paid' as const, title: 'Pago confirmado' }
    expect(celebrate(paid)).toBe(true)
    expect(celebrate(paid)).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(oscillators).toHaveLength(3)
    stop()
  })

  it('respeta el silencio', () => {
    setMuted(true)
    expect(isMuted()).toBe(true)
    play('accept')
    expect(oscillators).toHaveLength(0)
  })
})
