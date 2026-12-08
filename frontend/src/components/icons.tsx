/** Iconos de línea propios (trazo uniforme), sin librerías. */
const PATHS = {
  search: 'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm10 2-4.3-4.3',
  sound: 'M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12',
  muted: 'M11 5 6 9H3v6h3l5 4V5Zm5 4 5 6m0-6-5 6',
  clock: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Zm0-13v4l3 2',
  check: 'm5 13 4 4L19 7',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm7 10 5 5 5-5',
  back: 'M19 12H5m6-6-6 6 6 6',
  shield: 'M12 3 4 6v6c0 4.5 3.4 7.8 8 9 4.6-1.2 8-4.5 8-9V6l-8-3Zm-3.5 9 2.5 2.5 4.5-5',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.8A8 8 0 1 1 21 12Z',
  send: 'M21 3 10 14m11-11-7 18-4-7-7-4 18-7Z',
  drop: 'M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.600 6-11 6-11Z',
  bolt: 'M13 3 5 14h6l-1 7 9-12h-6l0-6Z',
  key: 'M8 19a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm3-7 9-9m-4 4 3 3m-6 0 2 2',
  hammer: 'm13 8-9 9a2 2 0 0 0 3 3l9-9m-6-6 3-2 8 8-3 3-8-9Z',
  roller: 'M4 4h13v5H4V4Zm13 2h3v6h-8v3m-1.5 0h3v6h-3v-6Z',
  appliance: 'M5 3h14v18H5V3Zm0 5h14M12 18a3.500 3.500 0 1 1 0-7 3.500 3.500 0 0 1 0 7ZM8 5.500h.01',
  wrench: 'M14.5 6.5a4 4 0 0 0 5 5L11 20a2.100 2.100 0 0 1-3-3l8.500-8.500m-2-2a4 4 0 0 1 5-3.500l-3 3 .5 2.500 2.500.5 3-3',
}

export type IconName = keyof typeof PATHS

export function Icon({ name, className = 'h-4 w-4' }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

const CATEGORY_ICONS: Record<string, IconName> = {
  Plomería: 'drop',
  Electricidad: 'bolt',
  Cerrajería: 'key',
  Carpintería: 'hammer',
  Pintura: 'roller',
  Electrodomésticos: 'appliance',
}

export function categoryIcon(category: string | null | undefined): IconName {
  return CATEGORY_ICONS[category ?? ''] ?? 'wrench'
}

export function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={`shrink-0 ${className}`}>
      <rect width="32" height="32" rx="8" className="fill-brand-600" />
      <path
        d="M20.500 9.500a6.500 6.500 0 1 0 0 13"
        fill="none"
        stroke="white"
        strokeWidth="3.500"
        strokeLinecap="round"
      />
      <circle cx="22" cy="16" r="2.500" fill="#fbbf24" />
    </svg>
  )
}
