import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApi } from './useApi'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('useApi', () => {
  it('reintenta aunque falle la primera consulta', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('caído')).mockResolvedValue('listo')
    const { result } = renderHook(() => useApi(load, 'k', () => 1000))
    await tick()
    expect(result.current.error).toBe('caído')
    await tick(5000)
    expect(result.current.data).toBe('listo')
  })

  it('deja de consultar cuando los datos lo indican', async () => {
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValue(2)
    renderHook(() => useApi(load, 'k', (value: number) => (value === 1 ? 1000 : null)))
    await tick()
    await tick(1000)
    await tick(10_000)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('conserva los datos si falla una actualización', async () => {
    const load = vi.fn().mockResolvedValueOnce('bueno').mockRejectedValue(new Error('caído'))
    const { result } = renderHook(() => useApi(load, 'k', () => 1000))
    await tick()
    await tick(1000)
    expect(result.current.data).toBe('bueno')
    expect(result.current.error).toBe('caído')
  })
})
