'use client';

interface HyloDirectLogoProps {
  className?: string;
}

export function HyloDirectLogo({ className = 'h-10 w-10 shrink-0' }: HyloDirectLogoProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="HyloDirect Logo"
    >
      {/* Navy Location Pin */}
      <path
        d="M32 6C19.85 6 10 15.65 10 27.55C10 38.2 21.8 49.4 29.9 56.6C31.1 57.65 32.9 57.65 34.1 56.6C42.2 49.4 54 38.2 54 27.55C54 15.65 44.15 6 32 6Z"
        fill="#1E3A8A"
      />
      {/* White Inner Circle Cutout */}
      <circle cx="32" cy="27" r="14.5" fill="#FFFFFF" />
      {/* Striped Storefront Awning */}
      <path
        d="M21 25.5L23.5 19.5H40.5L43 25.5C43 27.4 41.5 28.8 39.7 28.8C38.4 28.8 37.3 28 36.8 26.9C36.3 28 35.2 28.8 33.9 28.8C32.9 28.8 32.3 28.3 32 27.7C31.7 28.3 31.1 28.8 30.1 28.8C28.8 28.8 27.7 28 27.2 26.9C26.7 28 25.6 28.8 24.3 28.8C22.5 28.8 21 27.4 21 25.5Z"
        fill="#1E3A8A"
      />
      {/* Awning White Stripes */}
      <path d="M27.3 19.5L26.2 25.5H29.4L29.9 19.5H27.3Z" fill="#FFFFFF" />
      <path d="M34.1 19.5L34.6 25.5H37.8L36.7 19.5H34.1Z" fill="#FFFFFF" />
      {/* Storefront Base Frame */}
      <path
        d="M23.5 28.8V36.5H40.5V28.8H38V34.2H26V28.8H23.5Z"
        fill="#1E3A8A"
      />
      {/* Sweeping Warm Orange Delivery Arrow */}
      <path
        d="M17.5 41.5C12.2 44.8 14.5 52.8 28.5 51.6C37.8 50.8 46.2 46.5 51.5 41.2"
        stroke="#F59E0B"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M46.2 38.2L55.2 37.4L52.6 46.2L46.2 38.2Z"
        fill="#F59E0B"
      />
    </svg>
  );
}
