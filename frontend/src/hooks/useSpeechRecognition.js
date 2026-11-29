import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Maps application language codes to Indian BCP-47 speech recognition locales
 */
export const LANGUAGE_LOCALE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN'
};

export const checkSpeechSupport = () => {
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
};

/**
 * Custom React hook for Browser Web Speech API Speech-to-Text (STT).
 * Provides reliable, production-oriented microphone handling with:
 * - Start, stop, cancel, and retry capabilities
 * - Live interim and final transcript streaming
 * - Multilingual BCP-47 locale targeting (en-IN, hi-IN, gu-IN)
 * - Automatic TTS speaker-to-mic feedback loop prevention
 * - Duplicate submission prevention guards
 * - Clean lifecycle unmount abort
 *
 * @param {string} currentLanguage - 'en' | 'hi' | 'gu'
 */
export function useSpeechRecognition(currentLanguage = 'en') {
  const [isSupported] = useState(checkSpeechSupport);
  const [isListening, setIsListening] = useState(false);
  const [recognitionState, setRecognitionState] = useState('idle'); // 'idle' | 'listening' | 'thinking'
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [error, setError] = useState(() => {
    if (!checkSpeechSupport()) {
      return {
        type: 'unsupported',
        canRetry: false,
        message: 'Web Speech API is not supported in this browser. Please use Google Chrome or Microsoft Edge for live microphone input.'
      };
    }
    return null;
  });
  const [permissionStatus, setPermissionStatus] = useState(() => {
    return checkSpeechSupport() ? 'prompt' : 'unsupported';
  });

  const recognitionRef = useRef(null);
  const isStoppingRef = useRef(false);

  // Active recognition locale derived from language code
  const targetLocale = LANGUAGE_LOCALE_MAP[currentLanguage] || 'en-IN';

  /**
   * Stop listening and retain current transcripts for user review or submission
   */
  const stopListening = useCallback(() => {
    if (recognitionRef.current && isListening) {
      isStoppingRef.current = true;
      setRecognitionState('thinking');
      try {
        recognitionRef.current.stop();
      } catch {
        // Safe ignore if already stopping
      }
      setIsListening(false);
      setTimeout(() => {
        setRecognitionState('idle');
      }, 500);
    }
  }, [isListening]);

  /**
   * Cancel recognition immediately and discard any partial or interim transcript
   * Ensures no partial text is submitted to backend or AI
   */
  const cancelListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Safe ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setRecognitionState('idle');
    setInterimTranscript('');
    setFinalTranscript('');
    setError(null);
  }, []);

  /**
   * Start microphone listening session
   */
  const startListening = useCallback(() => {
    const SpeechRecognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRecognition) {
      setError({
        type: 'unsupported',
        canRetry: false,
        message: 'Speech Recognition is not supported by your current browser.'
      });
      return;
    }

    // Prevent duplicate recognition sessions
    if (isListening) {
      return;
    }

    // Automatic TTS conflict prevention: cancel any active speech synthesis before activating mic
    if (typeof window !== 'undefined' && window.speechSynthesis && window.speechSynthesis.speaking) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Safe ignore
      }
    }

    setError(null);
    setInterimTranscript('');
    isStoppingRef.current = false;

    try {
      // Abort any lingering instance
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch { /* ignore */ }
      }

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;

      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.lang = targetLocale;

      recognition.onstart = () => {
        setIsListening(true);
        setRecognitionState('listening');
        setPermissionStatus('granted');
        setError(null);
      };

      recognition.onspeechstart = () => {
        setRecognitionState('listening');
      };

      recognition.onspeechend = () => {
        setRecognitionState('thinking');
      };

      recognition.onresult = (event) => {
        let currentInterim = '';
        let newFinal = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcriptChunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            newFinal += (newFinal ? ' ' : '') + transcriptChunk;
          } else {
            currentInterim += transcriptChunk;
          }
        }

        if (newFinal) {
          // Preserve exact recognized words verbatim (including Hinglish and code-mixing)
          setFinalTranscript(prev => (prev ? `${prev} ${newFinal}` : newFinal));
        }

        setInterimTranscript(currentInterim);
        setRecognitionState('listening');
      };

      recognition.onerror = (event) => {
        console.warn('[Web Speech API error]', event.error);
        setIsListening(false);
        setRecognitionState('idle');

        switch (event.error) {
          case 'not-allowed':
          case 'permission-denied':
            setPermissionStatus('denied');
            setError({
              type: 'not-allowed',
              canRetry: false,
              message: 'Microphone permission was denied. Please allow microphone access in your browser site permissions to use speech recognition.'
            });
            break;
          case 'no-speech':
            setError({
              type: 'no-speech',
              canRetry: true,
              message: 'No speech was detected. Microphone is active, please try speaking clearly.'
            });
            break;
          case 'audio-capture':
            setError({
              type: 'audio-capture',
              canRetry: true,
              message: 'No microphone hardware found. Please verify that an audio input device is connected.'
            });
            break;
          case 'network':
            setError({
              type: 'network',
              canRetry: true,
              message: 'Network error occurred while connecting to the browser speech recognition service.'
            });
            break;
          case 'aborted':
            // Intentional aborts are handled silently
            break;
          default:
            setError({
              type: event.error,
              canRetry: true,
              message: `Speech recognition encountered an issue: ${event.error}`
            });
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setRecognitionState('idle');
        setInterimTranscript('');
        recognitionRef.current = null;
      };

      // Request microphone and start listening
      recognition.start();
    } catch (err) {
      console.error('[SpeechRecognition.start exception]', err);
      setIsListening(false);
      setRecognitionState('idle');
      setError({
        type: 'start-failure',
        canRetry: true,
        message: err.message || 'Could not start speech recognition session.'
      });
    }
  }, [isListening, targetLocale]);

  /**
   * Retry listening after a recoverable recognition failure
   */
  const retryListening = useCallback(() => {
    cancelListening();
    // Allow state to settle before restart
    setTimeout(() => {
      startListening();
    }, 100);
  }, [cancelListening, startListening]);

  /**
   * Clear accumulated transcripts
   */
  const clearTranscript = useCallback(() => {
    setInterimTranscript('');
    setFinalTranscript('');
    setError(null);
  }, []);

  // Cleanup recognition on unmount to prevent memory leaks and background listening
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Safe ignore cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    recognitionState,
    interimTranscript,
    finalTranscript,
    error,
    permissionStatus,
    targetLocale,
    startListening,
    stopListening,
    cancelListening,
    retryListening,
    clearTranscript
  };
}

export default useSpeechRecognition;
