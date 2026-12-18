'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LaunchAnimationMode } from '@/types/platform';
import {
  readLaunchEnvironmentSignals,
  resolveEffectiveLaunchMode,
} from '@/lib/launch/policy';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface AppLaunchAnimationProps {
  onComplete?: () => void;
  minDuration?: number;
  maxDuration?: number;
  mode?: LaunchAnimationMode;
  bootstrapReady?: boolean;
  locale?: 'en' | 'kn';
}

type LaunchPhase = 'entering' | 'settled' | 'holding' | 'exiting';

const EXIT_TRANSITION_MS = 280;
const CHOREOGRAPHY_SETTLE_MS = 1450;

export function AppLaunchAnimation({
  onComplete,
  minDuration = 1200,
  maxDuration = 3200,
  mode = 'auto',
  bootstrapReady = true,
  locale = 'en',
}: AppLaunchAnimationProps) {
  const [effectiveMode, setEffectiveMode] = useState<'full' | 'reduced' | 'instant'>(() =>
    mode === 'instant' || mode === 'reduced' ? mode : 'full'
  );
  const [phase, setPhase] = useState<LaunchPhase>('entering');
  const [showSkip, setShowSkip] = useState(false);

  const completedRef = useRef(false);
  const exitStartedRef = useRef(false);
  const minElapsedRef = useRef(false);
  const bootstrapReadyRef = useRef(bootstrapReady);
  const onCompleteRef = useRef(onComplete);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    bootstrapReadyRef.current = bootstrapReady;
  }, [bootstrapReady]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const finishImmediately = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current?.();
  }, []);

  const triggerExit = useCallback(() => {
    if (exitStartedRef.current || completedRef.current) return;
    exitStartedRef.current = true;
    setPhase('exiting');
    const exitDelay = effectiveMode === 'reduced' ? 160 : EXIT_TRANSITION_MS;
    exitTimerRef.current = window.setTimeout(() => {
      finishImmediately();
    }, exitDelay);
  }, [effectiveMode, finishImmediately]);

  // Synchronously apply reduced/instant fallback before first paint when detected
  useIsomorphicLayoutEffect(() => {
    const resolved = resolveEffectiveLaunchMode(mode, readLaunchEnvironmentSignals());
    setEffectiveMode(resolved);
    if (resolved === 'instant') {
      finishImmediately();
    }
  }, [mode, finishImmediately]);

  useEffect(() => {
    if (effectiveMode === 'instant') {
      finishImmediately();
      return;
    }

    const boundedMin =
      effectiveMode === 'reduced' ? Math.min(Math.max(250, minDuration), 650) : Math.max(0, minDuration);
    const boundedMax = Math.max(boundedMin + 200, maxDuration);

    const settleTimer = window.setTimeout(() => {
      if (!exitStartedRef.current) {
        setPhase(bootstrapReadyRef.current ? 'settled' : 'holding');
      }
    }, Math.min(CHOREOGRAPHY_SETTLE_MS, boundedMin));

    const minTimer = window.setTimeout(() => {
      minElapsedRef.current = true;
      if (bootstrapReadyRef.current) {
        triggerExit();
      } else if (!exitStartedRef.current) {
        setPhase('holding');
      }
    }, boundedMin);

    const maxTimer = window.setTimeout(() => {
      triggerExit();
    }, boundedMax);

    const skipTimer = window.setTimeout(() => {
      if (!exitStartedRef.current) {
        setShowSkip(true);
      }
    }, 650);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      window.clearTimeout(skipTimer);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [effectiveMode, minDuration, maxDuration, finishImmediately, triggerExit]);

  // If bootstrap finishes after minDuration already elapsed, exit smoothly
  useEffect(() => {
    if (bootstrapReady && minElapsedRef.current && !exitStartedRef.current) {
      triggerExit();
    }
  }, [bootstrapReady, triggerExit]);

  if (effectiveMode === 'instant') return null;

  const isKn = locale === 'kn';
  const copy = isKn
    ? {
        regionLabel: 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಪ್ರಾರಂಭ ಪರದೆ',
        statusAnnouncement: 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
        tagline: 'ನಿಮ್ಮ ಊರಿನ ಮಾರುಕಟ್ಟೆ, ಈಗ ನಿಮ್ಮ ಕೈಯಲ್ಲಿ',
        footer: 'ಶಿಗ್ಗಾಂವಿಯಲ್ಲಿ ಪ್ರೀತಿಯಿಂದ ನಿರ್ಮಿಸಲಾಗಿದೆ',
        skip: 'ಮುಂದುವರಿಸಿ',
      }
    : {
        regionLabel: 'HyloDirect launch screen',
        statusAnnouncement: 'Loading HyloDirect...',
        tagline: "Your Town's Market, Now in Your Hands",
        footer: 'Crafted with care in Shiggaon',
        skip: 'Skip intro',
      };

  const overlayClasses = [
    'hd-launch-overlay',
    effectiveMode === 'reduced' ? 'hd-launch-overlay--reduced' : '',
    phase === 'settled' || phase === 'holding' || phase === 'exiting' ? 'hd-launch-overlay--settled' : '',
    phase === 'holding' ? 'hd-launch-overlay--holding' : '',
    phase === 'exiting' ? 'hd-launch-overlay--exiting' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      role="region"
      aria-label={copy.regionLabel}
      aria-busy="true"
      data-launch-mode={effectiveMode}
      data-launch-phase={phase}
      className={overlayClasses}
      onClick={() => {
        if (showSkip) triggerExit();
      }}
    >
      <span className="sr-only" aria-live="polite">
        {copy.statusAnnouncement}
      </span>

      <div className="hd-launch-container" aria-hidden="true">
        <svg className="hd-launch-icon" viewBox="0 0 96 112" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path
            className="hd-launch-pin-bg"
            d="M48 4C24.8 4 6 22.8 6 46C6 73.5 48 106 48 106C48 106 90 73.5 90 46C90 22.8 71.2 4 48 4Z"
            fill="#16367d"
          />
          <circle className="hd-launch-pin-core" cx="48" cy="45" r="27" fill="#ffffff" />
          <g className="hd-launch-store" fill="#16367d">
            <path d="M32 34H64L67 42C67 44.2 65.2 46 63 46C60.8 46 59 44.2 59 42C59 44.2 57.2 46 55 46C52.8 46 51 44.2 51 42C51 44.2 49.2 46 47 46C44.8 46 43 44.2 43 42C43 44.2 41.2 46 39 46C36.8 46 35 44.2 35 42C35 44.2 33.2 46 31 46C29.8 46 29 44.2 29 42L32 34Z" />
            <path d="M33 48H63V61H33V48ZM38 52V57H47V52H38ZM51 52V61H58V52H51Z" />
          </g>
          <path
            className="hd-launch-swoosh-curve"
            d="M12 76C22 92 64 93 83 74"
            stroke="#f49f1c"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="hd-launch-swoosh-head"
            d="M74 73L83 74L81 83"
            stroke="#f49f1c"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div className="hd-launch-text-group">
          <div className="hd-launch-wordmark">
            <span className="hd-launch-mask">
              <span className="hd-launch-word-hylo">Hylo</span>
            </span>
            <span className="hd-launch-mask">
              <span className="hd-launch-word-direct">Direct</span>
            </span>
          </div>
          <div className="hd-launch-mask">
            <span className="hd-launch-tagline">{copy.tagline}</span>
          </div>
        </div>
      </div>

      <div className="hd-launch-footer">
        {showSkip && (
          <button
            type="button"
            className="hd-launch-skip"
            onClick={(e) => {
              e.stopPropagation();
              triggerExit();
            }}
          >
            {copy.skip}
          </button>
        )}
        <p aria-hidden="true">
          Crafted with <span role="img" aria-label="love">❤️</span> in Shiggaon{isKn ? ` · ${copy.footer}` : ''}
        </p>
      </div>
    </div>
  );
}
