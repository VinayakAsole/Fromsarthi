interface BrandMarkProps {
  size?: number
}

export function BrandMark({ size = 24 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="3"
        y="2.5"
        width="18"
        height="19"
        rx="5.5"
        fill="var(--brand-color)"
        fillOpacity="0.16"
        stroke="var(--brand-color)"
        strokeWidth="1.75"
      />
      <path
        d="M8.5 12.25L10.8 14.5L15.75 9.5"
        stroke="var(--brand-color)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
