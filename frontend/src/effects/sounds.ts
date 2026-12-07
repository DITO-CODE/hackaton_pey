// Sonidos generados con Web Audio: sin archivos ni librerías.
export type SoundName = 'pop' | 'send' | 'accept' | 'qr' | 'paid' | 'star' | 'error'

type Note = [frequency: number, delay: number, duration: number, type?: OscillatorType]

export const SOUNDS: Record<SoundName, Note[]> = {
  pop: [[520, 0, 0.09]],
  send: [
    [440, 0, 0.1],
    [660, 0.07, 0.1],
    [990, 0.14, 0.16],
  ],
  accept: [
    [784, 0, 0.18],
    [1175, 0.14, 0.4],
  ],
  qr: [[659, 0, 0.25, 'triangle']],
  paid: [
    [659, 0, 0.14],
    [880, 0.12, 0.14],
    [1319, 0.24, 0.6],
  ],
  star: [[880, 0, 0.12, 'triangle']],
  error: [[180, 0, 0.25, 'square']],
}

const VIBRATION: Partial<Record<SoundName, number[]>> = {
  accept: [40, 60, 40],
  paid: [60, 50, 60, 50, 120],
  error: [150],
}

const MUTE_KEY = 'chambitas.muted'
let context: AudioContext | null = null

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    // Sin almacenamiento no se recuerda la preferencia.
  }
}

/** Los navegadores solo permiten audio tras un gesto del usuario. */
export function unlockAudio() {
  if (typeof AudioContext === 'undefined') return
  context ??= new AudioContext()
  if (context.state === 'suspended') void context.resume()
}

/** `step` sube el tono, para que cada estrella suene distinta. */
export function play(name: SoundName, step = 0) {
  if (isMuted()) return
  navigator.vibrate?.(VIBRATION[name] ?? [])
  if (!context) return
  const start = context.currentTime
  for (const [frequency, delay, duration, type = 'sine'] of SOUNDS[name]) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.value = frequency * 2 ** (step / 12)
    gain.gain.setValueAtTime(0.0001, start + delay)
    gain.gain.exponentialRampToValueAtTime(type === 'square' ? 0.08 : 0.2, start + delay + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + delay + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start + delay)
    oscillator.stop(start + delay + duration + 0.05)
  }
}
