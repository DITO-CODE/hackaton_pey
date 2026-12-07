export function SuccessCheck() {
  return (
    <div className="relative mx-auto h-28 w-28">
      <span className="absolute inset-0 animate-ring rounded-full border-4 border-emerald-400" />
      <svg viewBox="0 0 100 100" className="relative animate-pop">
        <circle cx="50" cy="50" r="46" className="fill-emerald-500" />
        <path
          d="M28 52 L44 68 L74 36"
          fill="none"
          stroke="white"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="80"
          strokeDashoffset="80"
          className="animate-draw"
        />
      </svg>
    </div>
  )
}
