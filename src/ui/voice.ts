import type { Locale } from '../core/types';

export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal?: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

export interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

export interface SpeechRecognitionEventLike {
  readonly results: SpeechRecognitionResultListLike;
  readonly resultIndex?: number;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionLike;

interface SpeechCapableWindow {
  speechSynthesis?: SpeechSynthesis;
  SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
  SpeechRecognition?: SpeechRecognitionConstructorLike;
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
}

interface LocaleSpeechConfig {
  bcp47: string;
  exactLower: string;
  prefix: string;
}

const LOCALE_SPEECH_CONFIG: Record<Locale, LocaleSpeechConfig> = {
  en: { bcp47: 'en-IN', exactLower: 'en-in', prefix: 'en' },
  hi: { bcp47: 'hi-IN', exactLower: 'hi-in', prefix: 'hi' },
  gu: { bcp47: 'gu-IN', exactLower: 'gu-in', prefix: 'gu' },
};

function selectLocalVoice(
  voices: readonly SpeechSynthesisVoice[],
  locale: Locale,
): SpeechSynthesisVoice | null {
  const { exactLower, prefix } = LOCALE_SPEECH_CONFIG[locale];
  // Exclude non-local TTS voices so audio guidance never initiates external network requests.
  const localVoices = voices.filter((voice) => voice.localService !== false);

  const exactMatches = localVoices.filter(
    (voice) => voice.lang.trim().toLowerCase().replace(/_/g, '-') === exactLower,
  );
  if (exactMatches.length > 0) {
    return exactMatches.find((voice) => voice.default) ?? exactMatches[0];
  }

  const prefixMatches = localVoices.filter((voice) => {
    const normalized = voice.lang.trim().toLowerCase().replace(/_/g, '-');
    return normalized === prefix || normalized.startsWith(`${prefix}-`);
  });
  if (prefixMatches.length > 0) {
    return prefixMatches.find((voice) => voice.default) ?? prefixMatches[0];
  }

  return null;
}

function extractTranscript(event: SpeechRecognitionEventLike): string {
  const startIndex = event.resultIndex ?? 0;
  const parts: string[] = [];

  for (let i = startIndex; i < event.results.length; i += 1) {
    const result = event.results[i];
    const alternative = result?.[0];
    if (alternative && alternative.transcript.trim().length > 0) {
      parts.push(alternative.transcript.trim());
    }
  }

  return parts.join(' ').trim();
}

export class VoiceController {
  private readonly win: Window | null;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private recognition: SpeechRecognitionLike | null = null;

  constructor(win?: Window) {
    this.win = win ?? (typeof window !== 'undefined' ? window : null);
  }

  public speak(text: string, locale: Locale, onUnavailable?: () => void): boolean {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return false;
    }

    const speechWin = this.getSpeechWindow();
    const synth = speechWin?.speechSynthesis;
    const UtteranceCtor =
      speechWin?.SpeechSynthesisUtterance ??
      (typeof SpeechSynthesisUtterance !== 'undefined' ? SpeechSynthesisUtterance : undefined);

    if (!synth || typeof synth.speak !== 'function' || typeof UtteranceCtor !== 'function') {
      onUnavailable?.();
      return false;
    }

    this.cancelSpeech();

    let voices: SpeechSynthesisVoice[] = [];
    try {
      voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    } catch {
      voices = [];
    }

    const matchedVoice = selectLocalVoice(voices, locale);
    if (!matchedVoice) {
      onUnavailable?.();
      return false;
    }

    try {
      const utterance = new UtteranceCtor(trimmed);
      utterance.voice = matchedVoice;
      utterance.lang = matchedVoice.lang || LOCALE_SPEECH_CONFIG[locale].bcp47;

      utterance.onend = (): void => {
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
      };

      utterance.onerror = (event: SpeechSynthesisErrorEvent): void => {
        if (this.activeUtterance !== utterance) {
          return;
        }
        this.activeUtterance = null;
        // Canceling an active utterance fires 'interrupted' or 'canceled'; not an OS outage.
        if (event.error === 'interrupted' || event.error === 'canceled') {
          return;
        }
        onUnavailable?.();
      };

      this.activeUtterance = utterance;
      synth.speak(utterance);
      return true;
    } catch {
      this.activeUtterance = null;
      onUnavailable?.();
      return false;
    }
  }

  public cancelSpeech(): void {
    if (this.activeUtterance) {
      this.activeUtterance.onend = null;
      this.activeUtterance.onerror = null;
      this.activeUtterance = null;
    }

    const synth = this.getSpeechWindow()?.speechSynthesis;
    if (!synth || typeof synth.cancel !== 'function') {
      return;
    }

    try {
      synth.cancel();
    } catch {
      // Guarded against browser/mock SpeechSynthesis implementations throwing on cancel.
    }
  }

  public startRecognition(
    locale: Locale,
    onResult: (transcript: string) => void,
    onError: (errorCode: string) => void,
    onEnd?: () => void,
  ): boolean {
    this.stopRecognition();

    const speechWin = this.getSpeechWindow();
    const RecognitionCtor = speechWin?.SpeechRecognition ?? speechWin?.webkitSpeechRecognition;

    if (typeof RecognitionCtor !== 'function') {
      onError('not-supported');
      return false;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = LOCALE_SPEECH_CONFIG[locale].bcp47;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onresult = (event: SpeechRecognitionEventLike): void => {
        if (this.recognition !== recognition) {
          return;
        }
        const transcript = extractTranscript(event);
        if (transcript.length > 0) {
          onResult(transcript);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike): void => {
        if (this.recognition !== recognition) {
          return;
        }
        this.recognition = null;
        onError(event.error || 'unknown');
      };

      recognition.onend = (): void => {
        if (this.recognition !== recognition) {
          return;
        }
        this.recognition = null;
        onEnd?.();
      };

      this.recognition = recognition;
      recognition.start();
      return true;
    } catch (err: unknown) {
      this.recognition = null;
      const isNotAllowed =
        typeof err === 'object' &&
        err !== null &&
        'name' in err &&
        (err as { name?: unknown }).name === 'NotAllowedError';
      onError(isNotAllowed ? 'not-allowed' : 'aborted');
      return false;
    }
  }

  public stopRecognition(): void {
    const current = this.recognition;
    if (!current) {
      return;
    }
    this.recognition = null;
    current.onresult = null;
    current.onerror = null;
    current.onend = null;

    try {
      current.stop();
    } catch {
      // Guarded against recognition sessions already in stopped/aborted state.
    }
  }

  public isRecognizing(): boolean {
    return this.recognition !== null;
  }

  public destroy(): void {
    this.cancelSpeech();
    this.stopRecognition();
  }

  private getSpeechWindow(): SpeechCapableWindow | null {
    if (!this.win) {
      return null;
    }
    return this.win as unknown as SpeechCapableWindow;
  }
}
