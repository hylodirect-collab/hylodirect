'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
  isFinal?: boolean;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

interface VoiceSearchButtonProps {
  locale: 'en' | 'kn';
  onTranscript: (text: string) => void;
  className?: string;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/**
 * Accessible Web Speech API voice search trigger with graceful fallback messaging.
 */
export function VoiceSearchButton({
  locale,
  onTranscript,
  className = '',
}: VoiceSearchButtonProps) {
  const isKn = locale === 'kn';
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSupported(Boolean(getSpeechRecognitionCtor()));
    });
    return () => {
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore abort cleanup error
      }
      recognitionRef.current = null;
    };
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3200);
  }, []);

  const toggleVoiceSearch = useCallback(() => {
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop error
      }
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSupported(false);
      showNotice(
        isKn
          ? 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಹುಡುಕಾಟ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಟೈಪ್ ಮಾಡಿ.'
          : 'Voice search is not supported on this browser. Please type to search.'
      );
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = isKn ? 'kn-IN' : 'en-IN';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onresult = (event) => {
        const results = event.results;
        if (!results || results.length === 0) return;
        let combined = '';
        for (let i = 0; i < results.length; i += 1) {
          const piece = results[i]?.[0]?.transcript || '';
          combined += `${piece} `;
        }
        const cleaned = combined.trim();
        if (cleaned) {
          onTranscript(cleaned);
        }
      };

      recognition.onerror = (event) => {
        setListening(false);
        const code = String(event?.error || '');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          showNotice(
            isKn
              ? 'ಮೈಕ್ರೋಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಅನುಮತಿಸಿ.'
              : 'Microphone permission denied. Allow mic access or type to search.'
          );
        } else if (code !== 'aborted' && code !== 'no-speech') {
          showNotice(
            isKn
              ? 'ಧ್ವನಿ ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
              : 'Could not hear clearly. Please try again or type.'
          );
        }
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setNotice(null);
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      showNotice(
        isKn
          ? 'ಧ್ವನಿ ಹುಡುಕಾಟ ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
          : 'Could not start voice search. Please type instead.'
      );
    }
  }, [isKn, listening, onTranscript, showNotice]);

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={toggleVoiceSearch}
        aria-pressed={listening}
        aria-label={
          listening
            ? isKn
              ? 'ಧ್ವನಿ ಹುಡುಕಾಟ ನಿಲ್ಲಿಸಿ'
              : 'Stop voice search'
            : isKn
              ? 'ಧ್ವನಿ ಮೂಲಕ ಹುಡುಕಿ'
              : 'Search by voice'
        }
        title={
          !supported
            ? isKn
              ? 'ಧ್ವನಿ ಹುಡುಕಾಟ ಲಭ್ಯವಿಲ್ಲ'
              : 'Voice search unavailable in this browser'
            : listening
              ? isKn
                ? 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ... ನಿಲ್ಲಿಸಲು ಟ್ಯಾಪ್ ಮಾಡಿ'
                : 'Listening... tap to stop'
              : isKn
                ? 'ಧ್ವನಿ ಹುಡುಕಾಟ'
                : 'Voice search'
        }
        className={`flex h-11 w-11 min-h-11 min-w-11 items-center justify-center rounded-xl transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
          listening
            ? 'bg-rose-600 text-white shadow-xs motion-safe:animate-pulse focus-visible:outline-white'
            : supported
              ? 'text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-200/70 focus-visible:outline-[#1E3A8A]'
              : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 focus-visible:outline-[#1E3A8A]'
        }`}
      >
        {supported ? <Mic className="h-4 w-4" aria-hidden="true" /> : <MicOff className="h-4 w-4" aria-hidden="true" />}
      </button>

      {listening && (
        <span
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-full right-0 z-50 mt-1.5 whitespace-nowrap rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-xs font-bold text-white shadow-md"
        >
          {isKn ? 'ಕೇಳುತ್ತಿದೆ... ಮಾತನಾಡಿ' : 'Listening... speak now'}
        </span>
      )}

      {notice && !listening && (
        <span
          role="status"
          aria-live="polite"
          className="absolute top-full right-0 z-50 mt-1.5 w-56 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-950 dark:text-amber-200 shadow-lg"
        >
          {notice}
        </span>
      )}
    </div>
  );
}
