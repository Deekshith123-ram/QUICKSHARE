interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 28, className = '' }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" className="fill-[#0D6E6E] dark:fill-[#14B8A6]" />
      <path
        d="M9.5 13.5H20.5L17 10"
        stroke="white"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="dark:stroke-[#0B0E13]"
      />
      <path
        d="M22.5 18.5H11.5L15 22"
        stroke="white"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="dark:stroke-[#0B0E13]"
      />
    </svg>
  );
}
