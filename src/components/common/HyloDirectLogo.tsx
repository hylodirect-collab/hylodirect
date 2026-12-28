'use client';

import Image from 'next/image';

interface HyloDirectLogoProps {
  className?: string;
  alt?: string;
  preload?: boolean;
  ariaHidden?: boolean;
}

export function HyloDirectLogo({
  className = 'h-10 w-10 shrink-0',
  alt = 'HyloDirect Logo',
  preload = false,
  ariaHidden = false,
}: HyloDirectLogoProps) {
  return (
    <Image
      src="/assets/branding/logo/hylodirect-mark.svg"
      alt={ariaHidden ? '' : alt}
      aria-hidden={ariaHidden || undefined}
      width={64}
      height={64}
      preload={preload || undefined}
      fetchPriority={preload ? 'high' : undefined}
      loading={preload ? undefined : 'eager'}
      unoptimized
      className={className}
    />
  );
}
