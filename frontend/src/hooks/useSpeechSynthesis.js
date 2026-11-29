import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Maps application language codes to BCP-47 speech synthesis locale tags
 */
const LANGUAGE_LOCALE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN'
};

const checkTtsSupport = () => {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
};

/**
 * Custom React hook for Browser Web Speech API SpeechSynthesis (TTS).
 * Supports English, Hindi, and Gujarati with voice selection, rate/pitch customization,
 * lifecycle event synchronization (onstart, onend, onerror), and unmount cleanup.
 */
export function useSpeechSynthesis() {
  const [isSupported] = useState(checkTtsSupport);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [voices, setVoices] = useState([]);
  const [error, setError] = useState(null);

  const utteranceRef = useRef(null);

  // Load available browser voices and handle voiceschanged
  useEffect(() => {
    if (!checkTtsSupport()) return;

    const updateVoices = () => {
      try {
        const available = window.speechSynthesis.getVoices() || [];
        setVoices(available);
      } catch {
        // Safe fallback
      }
    };

    updateVoices();

    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }

    return () => {
      if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  // Cleanup on unmount - cancel any active speech when navigating away
  useEffect(() => {
    return () => {
      if (checkTtsSupport()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Safe ignore
        }
      }
    };
  }, []);

  /**
   * Find the most appropriate browser voice for a given language code.
   * Strictly avoids forcing English/default voices for non-English languages like Gujarati.
   */
  const getVoiceForLanguage = useCallback((langCode) => {
    if (!voices || voices.length === 0) return null;

    const rawLang = (langCode || 'en').toLowerCase().trim();
    const baseLang = rawLang.split(/[-_]/)[0];
    const targetLocale = (LANGUAGE_LOCALE_MAP[baseLang] || LANGUAGE_LOCALE_MAP[rawLang] || 'en-IN').toLowerCase();

    // 1. Exact locale match (e.g. 'hi-in', 'gu-in', 'en-in')
    let matched = voices.find(v => v.lang && v.lang.toLowerCase() === targetLocale);
    if (matched) return matched;

    // 2. Prefix language match on voice lang (e.g. 'gu', 'hi', 'en')
    matched = voices.find(v => v.lang && v.lang.toLowerCase().split(/[-_]/)[0] === baseLang);
    if (matched) return matched;

    // 3. Name match for target language
    if (baseLang === 'hi') {
      matched = voices.find(v => (v.name && (v.name.toLowerCase().includes('hindi') || v.name.includes('हिन्दी'))));
      if (matched) return matched;
    } else if (baseLang === 'gu') {
      matched = voices.find(v => (v.name && (v.name.toLowerCase().includes('gujarati') || v.name.includes('ગુજરાતી'))));
      if (matched) return matched;
    } else if (baseLang === 'en') {
      matched = voices.find(v => (v.name && (v.name.toLowerCase().includes('india') || (v.lang && v.lang.toLowerCase().includes('en-in')))));
      if (matched) return matched;
      // General English match
      matched = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en'));
      if (matched) return matched;
    }

    // 4. Safe Fallback:
    // Only English falls back to default voice.
    // For Gujarati or Hindi, NEVER force an English voice.
    if (baseLang === 'en') {
      return voices.find(v => v.default) || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en')) || voices[0] || null;
    }

    return null;
  }, [voices]);

  /**
   * Check whether a compatible voice is available in the browser for a given language code
   */
  const hasVoiceForLanguage = useCallback((langCode) => {
    return getVoiceForLanguage(langCode) !== null;
  }, [getVoiceForLanguage]);

  /**
   * Stop and cancel any active speech synthesis
   */
  const cancel = useCallback(() => {
    if (!checkTtsSupport()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Safe ignore
    }
    setIsSpeaking(false);
    setIsPaused(false);
  }, []);

  /**
   * Speak the provided text in the target language
   * @param {string} text - message to speak
   * @param {object} [options] - language, rate, pitch, onStart, onEnd, onError
   */
  const speak = useCallback((text, options = {}) => {
    if (!checkTtsSupport()) {
      const err = { message: 'Speech synthesis is not supported in this browser' };
      setError(err);
      if (options.onError) options.onError(err);
      return false;
    }

    if (!text || !text.trim()) return false;

    // Cancel prior speech first to prevent overlapping playback
    cancel();

    const langCode = options.language || 'en';
    const baseLang = (langCode || 'en').toLowerCase().split(/[-_]/)[0];
    const targetLocale = LANGUAGE_LOCALE_MAP[baseLang] || LANGUAGE_LOCALE_MAP[langCode] || 'en-IN';
    const matchedVoice = options.voice || getVoiceForLanguage(langCode);

    // If target language is non-English and no compatible voice is found, do NOT attempt silent playback
    if (baseLang !== 'en' && !matchedVoice) {
      const err = {
        type: 'voice-unavailable',
        language: langCode,
        message: langCode === 'gu'
          ? 'Gujarati voice playback is unavailable on this device/browser. English and Hindi voice playback are still available.'
          : `Speech synthesis voice for ${langCode} is unavailable on this device/browser.`
      };
      setError(err);
      setIsSpeaking(false);
      setIsPaused(false);
      if (options.onError) options.onError(err);
      return false;
    }

    // Read stored preferences from localStorage if not explicitly passed
    let rate = options.rate;
    if (rate === undefined && typeof window !== 'undefined') {
      try {
        const storedRate = localStorage.getItem('vaani_speech_rate');
        rate = storedRate ? parseFloat(storedRate) : 1.0;
      } catch {
        rate = 1.0;
      }
    }

    let pitch = options.pitch;
    if (pitch === undefined && typeof window !== 'undefined') {
      try {
        const storedPitch = localStorage.getItem('vaani_speech_pitch');
        pitch = storedPitch ? parseFloat(storedPitch) : 1.0;
      } catch {
        pitch = 1.0;
      }
    }

    // Clean up text: remove basic markdown symbols (*, _, `, #) for natural pronunciation
    const cleanText = text
      .replace(/[*_`#]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    try {
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = targetLocale;
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
      utterance.rate = Math.min(Math.max(rate || 1.0, 0.5), 2.0);
      utterance.pitch = Math.min(Math.max(pitch || 1.0, 0.5), 1.5);

      utterance.onstart = () => {
        setIsSpeaking(true);
        setIsPaused(false);
        setError(null);
        if (options.onStart) options.onStart();
      };

      utterance.onend = () => {
        setIsSpeaking(false);
        setIsPaused(false);
        if (options.onEnd) options.onEnd();
      };

      utterance.onerror = (e) => {
        // Ignore user cancellation errors ('canceled' / 'interrupted')
        if (e.error !== 'canceled' && e.error !== 'interrupted') {
          setError({ type: e.error, message: `TTS playback error: ${e.error}` });
        }
        setIsSpeaking(false);
        setIsPaused(false);
        if (options.onError) options.onError(e);
      };

      utterance.onpause = () => setIsPaused(true);
      utterance.onresume = () => setIsPaused(false);

      utteranceRef.current = utterance;

      window.speechSynthesis.speak(utterance);
      return true;
    } catch (err) {
      const errObj = { message: err.message };
      setError(errObj);
      setIsSpeaking(false);
      if (options.onError) options.onError(errObj);
      return false;
    }
  }, [cancel, getVoiceForLanguage]);

  /**
   * Pause active speech synthesis
   */
  const pause = useCallback(() => {
    if (!checkTtsSupport()) return;
    try {
      window.speechSynthesis.pause();
      setIsPaused(true);
    } catch {
      // Safe ignore
    }
  }, []);

  /**
   * Resume paused speech synthesis
   */
  const resume = useCallback(() => {
    if (!checkTtsSupport()) return;
    try {
      window.speechSynthesis.resume();
      setIsPaused(false);
    } catch {
      // Safe ignore
    }
  }, []);

  return {
    isSupported,
    isSpeaking,
    isPaused,
    voices,
    error,
    speak,
    cancel,
    pause,
    resume,
    getVoiceForLanguage,
    hasVoiceForLanguage
  };
}

export default useSpeechSynthesis;
