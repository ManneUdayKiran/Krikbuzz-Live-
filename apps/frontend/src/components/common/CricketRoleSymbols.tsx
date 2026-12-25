interface SymbolProps {
  size?: number;
  label?: string;
}

export function CricketBatSymbol({ size = 15, label = 'Batting' }: SymbolProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
      data-testid="cricket-bat-symbol"
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
    >
      <title>{label}</title>
      {/* Bat grip/handle */}
      <path
        d="M17.2 3.2L20.8 6.8L18.4 9.2L14.8 5.6L17.2 3.2Z"
        fill="#22C55E"
        stroke="#4ADE80"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Bat blade */}
      <path
        d="M14.3 6.1L17.9 9.7L8.2 19.4C7.2 20.4 5.6 20.4 4.6 19.4L4.6 19.4C3.6 18.4 3.6 16.8 4.6 15.8L14.3 6.1Z"
        fill="#F1F5F9"
        stroke="#CBD5E1"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {/* Center splice spine */}
      <path d="M15.4 8.6L7.4 16.6" stroke="#94A3B8" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

export function CricketBallSymbol({ size = 14, label = 'Bowling' }: SymbolProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
      data-testid="cricket-ball-symbol"
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
    >
      <title>{label}</title>
      <circle cx="12" cy="12" r="9.5" fill="#EF4444" stroke="#FCA5A5" strokeWidth="1.2" />
      {/* Stitched leather seam */}
      <path
        d="M6.8 5.6C10.5 9.2 13.5 14.8 17.2 18.4"
        stroke="#FEF2F2"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M8.6 4.4C12.2 8 15.2 13.6 18.8 17.2"
        stroke="#FEF2F2"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeDasharray="1.8 1.8"
      />
    </svg>
  );
}
