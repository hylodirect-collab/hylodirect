'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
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
  const { config } = usePublicConfig();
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
  const creditCopy = (config.footerCreditCopy || 'Crafted with ❤️').trim();
  const copy = isKn
    ? {
        regionLabel: 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಪ್ರಾರಂಭ ಪರದೆ',
        statusAnnouncement: 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
        tagline: 'ನಿಮ್ಮ ಊರಿನ ಮಾರುಕಟ್ಟೆ, ಈಗ ನಿಮ್ಮ ಕೈಯಲ್ಲಿ',
        skip: 'ಮುಂದುವರಿಸಿ',
      }
    : {
        regionLabel: 'HyloDirect launch screen',
        statusAnnouncement: 'Loading HyloDirect...',
        tagline: "Your Town's Market, Now in Your Hands",
        skip: 'Skip intro',
      };

  const overlayClasses = [
    'hd-launch-overlay',
    'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100',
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
        <div className="hd-launch-icon-wrap">
          <HyloDirectLogo className="hd-launch-icon" preload ariaHidden />
        </div>

        <div className="hd-launch-text-group">
          <div className="hd-launch-wordmark">
            <span className="hd-launch-mask">
              <span className="hd-launch-word-hylo text-slate-900 dark:text-white">Hylo</span>
            </span>
            <span className="hd-launch-mask">
              <span className="hd-launch-word-direct text-amber-500 dark:text-amber-400">Direct</span>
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
        <p aria-hidden="true">{creditCopy}</p>
      </div>
    </div>
  );
}
