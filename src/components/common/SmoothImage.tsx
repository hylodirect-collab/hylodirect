'use client';

import { useEffect, useRef, useState } from 'react';

export function SmoothImage({
  src,
  alt,
  fallbackSrc,
  className = '',
  imageClassName = '',
  loading = 'lazy',
}: {
  src: string;
  alt: string;
  fallbackSrc: string;
  className?: string;
  imageClassName?: string;
  loading?: 'lazy' | 'eager';
}) {
  const [displaySrc, setDisplaySrc] = useState(src);
  const [loaded, setLoaded] = useState(false);
  const loadedSrcRef = useRef<string | null>(null);

  useEffect(() => {
    if (src === displaySrc) return;

    let active = true;
    const preload = new Image();
    const showPreloadedImage = async () => {
      try {
        if (typeof preload.decode === 'function') {
          await preload.decode();
        }
      } catch {
        // A decoded image is preferred, but load completion is sufficient.
      }
      if (active) setDisplaySrc(src);
    };

    preload.onload = () => {
      void showPreloadedImage();
    };
    preload.onerror = () => {
      if (active && loadedSrcRef.current === null && src !== fallbackSrc) {
        setDisplaySrc(fallbackSrc);
      }
    };
    preload.src = src;
    if (preload.complete && preload.naturalWidth > 0) {
      void showPreloadedImage();
    }

    return () => {
      active = false;
    };
  }, [displaySrc, fallbackSrc, src]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {!loaded && (
        <div
          aria-hidden="true"
          className="hd-skeleton-brand absolute inset-0 rounded-[inherit]"
        />
      )}
      <img
        src={displaySrc}
        alt={alt}
        loading={loading}
        decoding="async"
        onLoad={() => {
          loadedSrcRef.current = displaySrc;
          setLoaded(true);
        }}
        onError={() => {
          if (displaySrc !== fallbackSrc && loadedSrcRef.current === null) {
            setDisplaySrc(fallbackSrc);
          } else if (displaySrc === fallbackSrc) {
            setLoaded(true);
          }
        }}
        className={`h-full w-full transition-opacity duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        } ${imageClassName}`}
      />
    </div>
  );
}
