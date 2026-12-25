interface CricketLogoProps {
  size?: number;
}

export function CricketLogo({ size = 34 }: CricketLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Krikbuzz Live logo"
      role="img"
    >
      <title>Krikbuzz Live</title>
      {/* Dynamic motion trails left of the cricket ball */}
      <path
        d="M4 17.5H13.5"
        stroke="#22C55E"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      <path
        d="M2.5 22.5H14.5"
        stroke="#4ADE80"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeOpacity="0.95"
      />
      <path
        d="M6.5 27.5H15.5"
        stroke="#22C55E"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />
      {/* Bright emerald cricket ball */}
      <circle cx="25" cy="20" r="11.5" fill="url(#krikbuzzBallGrad)" />
      {/* Classic stitched seam */}
      <path
        d="M17.8 11.8C22 15.8 25.4 20.5 29.8 28.4"
        stroke="#06121E"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M20.2 10.6C24.2 14.4 27.8 19.4 31.8 26.8"
        stroke="#06121E"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeDasharray="2 2.2"
      />
      <defs>
        <radialGradient
          id="krikbuzzBallGrad"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(21 15) rotate(45) scale(18)"
        >
          <stop stopColor="#4ADE80" />
          <stop offset="0.65" stopColor="#22C55E" />
          <stop offset="1" stopColor="#15803D" />
        </radialGradient>
      </defs>
    </svg>
  );
}
