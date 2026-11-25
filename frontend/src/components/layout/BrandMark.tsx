export function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className="h-8 w-8 shrink-0">
      <defs>
        <linearGradient id="dca-mark" x1="8" y1="8" x2="21" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5EEAD4" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="7" fill="#0F766E" />
      <rect
        x="6"
        y="6"
        width="20"
        height="20"
        rx="3"
        stroke="#FFF"
        strokeOpacity="0.92"
        strokeWidth="1.8"
      />
      <line
        x1="6.5"
        y1="11.2"
        x2="25.5"
        y2="11.2"
        stroke="#FFF"
        strokeOpacity="0.35"
        strokeWidth="1.2"
      />
      <rect x="8.5" y="7.8" width="10" height="1.8" rx="0.9" fill="url(#dca-mark)" />
      <circle cx="22.4" cy="8.7" r="1.2" fill="#F59E0B" />
      <rect x="9.5" y="18.2" width="3" height="4.8" rx="1" fill="#99F6E4" />
      <rect x="14.5" y="15.5" width="3" height="7.5" rx="1" fill="#FFF" />
      <rect x="19.5" y="13" width="3" height="10" rx="1" fill="#FBBF24" />
    </svg>
  );
}
