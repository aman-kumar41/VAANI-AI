import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Languages,
  Mic,
  MicOff,
  Volume2,
  ArrowLeftRight,
  Copy,
  Check,
  Trash2,
  Send,
  Info,
  AlertCircle,
  Sparkles,
  Loader2,
  User,
  Users
} from 'lucide-react';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { translateText } from '../services/api';
import './TranslatorView.css';

const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English (India)', locale: 'en-IN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', locale: 'hi-IN' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', locale: 'gu-IN' }
];

const SAMPLE_PHRASES = {
  en: [
    'Hello, how can I assist you with your booking?',
    'What is the status of my order?',
    'Could you please confirm the appointment time for tomorrow?'
  ],
  hi: [
    'नमस्ते, मुझे अपने पार्सल की डिलीवरी के बारे में जानना है।',
    'क्या आप कल सुबह डॉक्टर के साथ समय तय कर सकते हैं?',
    'कृपया मेरे खाते का विवरण जांचें।'
  ],
  gu: [
    'નમસ્તે, મારો ઓર્ડર ક્યારે ડિલિવર થશે?',
    'શું તમે આવતીકાલે બપોરે મીટિંગ ગોઠવી શકો છો?',
    'મને આ સેવા વિશે વધુ વિગતો આપો.'
  ]
};

export default function TranslatorView({ currentLanguage = 'en' }) {
  // Speaker A and B languages
  const [speakerALang, setSpeakerALang] = useState(() => currentLanguage || 'en');
  const [speakerBLang, setSpeakerBLang] = useState(() => currentLanguage === 'hi' ? 'en' : 'hi');

  // Active turn state
  const [activeSpeaker, setActiveSpeaker] = useState(null); // 'A' | 'B' | null
  const [translationState, setTranslationState] = useState('idle'); // 'idle' | 'listening' | 'translating' | 'speaking' | 'error'
  const [errorMessage, setErrorMessage] = useState(null);

  // Manual text input
  const [typedText, setTypedText] = useState('');
  const [inputSpeaker, setInputSpeaker] = useState('A');

  // Audio / Auto-speak settings
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [copiedTurnId, setCopiedTurnId] = useState(null);

  // Conversation turns history
  const [history, setHistory] = useState([
    {
      id: 'turn_demo_1',
      speaker: 'A',
      sourceLang: 'en',
      targetLang: 'gu',
      originalText: 'Hello, I would like to schedule a consultation with the doctor.',
      translatedText: 'નમસ્તે, હું ડૉક્ટર સાથે કન્સલ્ટેશન શેડ્યૂલ કરવા માંગુ છું.',
      timestamp: new Date(Date.now() - 120000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    },
    {
      id: 'turn_demo_2',
      speaker: 'B',
      sourceLang: 'gu',
      targetLang: 'en',
      originalText: 'ચોક્કસ, ડૉક્ટર શાહ આવતીકાલે સવારે ૧૧ વાગ્યે ઉપલબ્ધ છે.',
      translatedText: 'Certainly, Dr. Shah is available tomorrow morning at 11:00 AM.',
      timestamp: new Date(Date.now() - 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  const historyEndRef = useRef(null);
  const lastProcessedTranscriptRef = useRef('');

  // Speech Recognition hook for Speaker A
  const recognitionA = useSpeechRecognition(speakerALang);
  // Speech Recognition hook for Speaker B
  const recognitionB = useSpeechRecognition(speakerBLang);

  // Speech Synthesis hook
  const { speak, isSpeaking, cancel: cancelTts, isSupported: isTtsSupported } = useSpeechSynthesis();

  // Scroll to bottom on new turn
  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history, translationState]);

  // Keep track of TTS speaking state
  useEffect(() => {
    if (isSpeaking) {
      setTranslationState('speaking');
    } else if (translationState === 'speaking') {
      setTranslationState('idle');
    }
  }, [isSpeaking, translationState]);

  /**
   * Execute translation pipeline
   */
  const handlePerformTranslation = useCallback(async ({ text, speaker, sourceLang, targetLang }) => {
    if (!text || !text.trim()) return;

    const cleanText = text.trim();
    if (cleanText === lastProcessedTranscriptRef.current) {
      return; // Prevent duplicate translation submission
    }
    lastProcessedTranscriptRef.current = cleanText;

    setTranslationState('translating');
    setErrorMessage(null);

    try {
      const res = await translateText({
        text: cleanText,
        sourceLanguage: sourceLang,
        targetLanguage: targetLang
      });

      if (!res || !res.success || !res.data) {
        throw new Error(res?.error?.message || 'Translation failed');
      }

      const translated = res.data.translatedText;
      const newTurn = {
        id: `turn_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        speaker,
        sourceLang,
        targetLang,
        originalText: cleanText,
        translatedText: translated,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setHistory(prev => [...prev, newTurn]);
      setTranslationState('idle');
      setActiveSpeaker(null);

      // Auto-speak translated output if enabled
      if (autoSpeak && isTtsSupported && translated) {
        speak(translated, targetLang);
      }
    } catch (err) {
      console.error('[Translator] Error:', err);
      setErrorMessage(err.message || 'Translation failed. Please try again.');
      setTranslationState('error');
      setActiveSpeaker(null);
    }
  }, [autoSpeak, isTtsSupported, speak]);

  // Handle finalized transcript from Speaker A
  useEffect(() => {
    if (activeSpeaker === 'A' && recognitionA.finalTranscript) {
      const text = recognitionA.finalTranscript;
      recognitionA.cancelListening();
      handlePerformTranslation({
        text,
        speaker: 'A',
        sourceLang: speakerALang,
        targetLang: speakerBLang
      });
    }
  }, [activeSpeaker, recognitionA, speakerALang, speakerBLang, handlePerformTranslation]);

  // Handle finalized transcript from Speaker B
  useEffect(() => {
    if (activeSpeaker === 'B' && recognitionB.finalTranscript) {
      const text = recognitionB.finalTranscript;
      recognitionB.cancelListening();
      handlePerformTranslation({
        text,
        speaker: 'B',
        sourceLang: speakerBLang,
        targetLang: speakerALang
      });
    }
  }, [activeSpeaker, recognitionB, speakerALang, speakerBLang, handlePerformTranslation]);

  // Start listening for Speaker A
  const handleStartListeningA = () => {
    if (translationState === 'speaking') {
      cancelTts();
    }
    if (activeSpeaker === 'B') {
      recognitionB.cancelListening();
    }
    setActiveSpeaker('A');
    setTranslationState('listening');
    setErrorMessage(null);
    recognitionA.startListening();
  };

  // Start listening for Speaker B
  const handleStartListeningB = () => {
    if (translationState === 'speaking') {
      cancelTts();
    }
    if (activeSpeaker === 'A') {
      recognitionA.cancelListening();
    }
    setActiveSpeaker('B');
    setTranslationState('listening');
    setErrorMessage(null);
    recognitionB.startListening();
  };

  // Stop listening
  const handleStopListening = () => {
    if (activeSpeaker === 'A') {
      recognitionA.stopListening();
    } else if (activeSpeaker === 'B') {
      recognitionB.stopListening();
    }
    setActiveSpeaker(null);
    if (translationState === 'listening') {
      setTranslationState('idle');
    }
  };

  // Swap Speaker A and Speaker B languages
  const handleSwapLanguages = () => {
    handleStopListening();
    cancelTts();
    setSpeakerALang(speakerBLang);
    setSpeakerBLang(speakerALang);
  };

  // Clear conversation history
  const handleClearHistory = () => {
    handleStopListening();
    cancelTts();
    setHistory([]);
    lastProcessedTranscriptRef.current = '';
    setErrorMessage(null);
  };

  // Submit typed manual message
  const handleSendManualMessage = (e) => {
    e?.preventDefault();
    if (!typedText || !typedText.trim()) return;

    const sourceLang = inputSpeaker === 'A' ? speakerALang : speakerBLang;
    const targetLang = inputSpeaker === 'A' ? speakerBLang : speakerALang;

    handlePerformTranslation({
      text: typedText,
      speaker: inputSpeaker,
      sourceLang,
      targetLang
    });

    setTypedText('');
  };

  // Copy turn text
  const handleCopyText = (turnId, text) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedTurnId(turnId);
    setTimeout(() => setCopiedTurnId(null), 2000);
  };

  // Replay speech for a turn
  const handleReplaySpeech = (text, lang) => {
    if (!text) return;
    if (isSpeaking) {
      cancelTts();
    }
    speak(text, lang);
  };

  const getLangName = (code) => {
    const item = SUPPORTED_LANGUAGES.find(l => l.code === code);
    return item ? `${item.name} (${item.nativeName})` : code;
  };

  return (
    <div className="translator-view-wrapper">
      {/* 1. Header Section */}
      <div className="translator-header-card">
        <div className="translator-header-main">
          <div className="translator-icon-badge">
            <Languages size={24} className="translator-header-icon" />
          </div>
          <div>
            <div className="translator-title-row">
              <h1 className="translator-title">Live Multilingual Call Translator</h1>
              <span className="live-status-pill">
                <span className="pulsing-dot" /> LIVE DEMO
              </span>
            </div>
            <p className="translator-subtitle">
              Real-time conversational Indic bridge between English, Hindi, and Gujarati.
            </p>
          </div>
        </div>

        {/* Telephony Simulation Notice */}
        <div className="translator-disclaimer-banner">
          <Info size={16} className="disclaimer-icon" />
          <div className="disclaimer-content">
            <span className="disclaimer-badge">Browser-Based Sequential Translation</span>
            <span className="disclaimer-text">
              Demonstrates turn-by-turn two-party translation. Real-time cellular audio interception is simulated in this browser environment.
            </span>
          </div>
        </div>
      </div>

      {/* 2. Speaker Configuration Bar */}
      <div className="translator-config-bar">
        {/* Speaker A */}
        <div className={`speaker-config-card ${activeSpeaker === 'A' ? 'active-speaker-ring' : ''}`}>
          <div className="speaker-header">
            <div className="speaker-avatar speaker-a-color">
              <User size={16} />
            </div>
            <span className="speaker-label">Speaker A</span>
            {activeSpeaker === 'A' && <span className="listening-badge">Listening...</span>}
          </div>
          <div className="language-selector-row">
            <label htmlFor="speaker-a-lang" className="selector-label">Language:</label>
            <select
              id="speaker-a-lang"
              className="translator-lang-select"
              value={speakerALang}
              onChange={(e) => setSpeakerALang(e.target.value)}
              disabled={translationState === 'listening' || translationState === 'translating'}
            >
              {SUPPORTED_LANGUAGES.map(l => (
                <option key={`a-${l.code}`} value={l.code}>
                  {l.name} — {l.nativeName}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className={`speaker-mic-btn speaker-a-btn ${activeSpeaker === 'A' ? 'recording' : ''}`}
            onClick={activeSpeaker === 'A' ? handleStopListening : handleStartListeningA}
            disabled={translationState === 'translating'}
          >
            {activeSpeaker === 'A' ? <MicOff size={18} /> : <Mic size={18} />}
            <span>{activeSpeaker === 'A' ? 'Stop Listening' : 'Speak as Speaker A'}</span>
          </button>
        </div>

        {/* Swap Controls & Center Actions */}
        <div className="translator-swap-column">
          <button
            type="button"
            className="swap-languages-btn"
            onClick={handleSwapLanguages}
            title="Swap Speaker Languages"
            aria-label="Swap Speaker Languages"
            disabled={translationState === 'listening' || translationState === 'translating'}
          >
            <ArrowLeftRight size={18} />
          </button>
          <div className="status-pill-center">
            {translationState === 'translating' && (
              <span className="translating-indicator">
                <Loader2 size={14} className="spin-icon" /> Translating...
              </span>
            )}
            {translationState === 'speaking' && (
              <span className="speaking-indicator">
                <Volume2 size={14} className="soundwave-icon" /> Speaking...
              </span>
            )}
            {translationState === 'listening' && (
              <span className="listening-indicator">
                <Mic size={14} className="pulse-icon" /> Capturing Audio...
              </span>
            )}
            {translationState === 'idle' && (
              <span className="idle-indicator">Ready for Speech</span>
            )}
          </div>
        </div>

        {/* Speaker B */}
        <div className={`speaker-config-card ${activeSpeaker === 'B' ? 'active-speaker-ring' : ''}`}>
          <div className="speaker-header">
            <div className="speaker-avatar speaker-b-color">
              <Users size={16} />
            </div>
            <span className="speaker-label">Speaker B</span>
            {activeSpeaker === 'B' && <span className="listening-badge">Listening...</span>}
          </div>
          <div className="language-selector-row">
            <label htmlFor="speaker-b-lang" className="selector-label">Language:</label>
            <select
              id="speaker-b-lang"
              className="translator-lang-select"
              value={speakerBLang}
              onChange={(e) => setSpeakerBLang(e.target.value)}
              disabled={translationState === 'listening' || translationState === 'translating'}
            >
              {SUPPORTED_LANGUAGES.map(l => (
                <option key={`b-${l.code}`} value={l.code}>
                  {l.name} — {l.nativeName}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className={`speaker-mic-btn speaker-b-btn ${activeSpeaker === 'B' ? 'recording' : ''}`}
            onClick={activeSpeaker === 'B' ? handleStopListening : handleStartListeningB}
            disabled={translationState === 'translating'}
          >
            {activeSpeaker === 'B' ? <MicOff size={18} /> : <Mic size={18} />}
            <span>{activeSpeaker === 'B' ? 'Stop Listening' : 'Speak as Speaker B'}</span>
          </button>
        </div>
      </div>

      {/* 3. Live Audio / Interim Transcript Preview */}
      {translationState === 'listening' && (
        <div className="live-transcript-card">
          <div className="live-transcript-header">
            <span className="pulse-red-dot" />
            <span className="live-capturing-text">
              Listening to {activeSpeaker === 'A' ? 'Speaker A' : 'Speaker B'} in{' '}
              {getLangName(activeSpeaker === 'A' ? speakerALang : speakerBLang)}...
            </span>
          </div>
          <div className="live-transcript-body">
            {activeSpeaker === 'A'
              ? (recognitionA.interimTranscript || recognitionA.finalTranscript || 'Speak into your microphone...')
              : (recognitionB.interimTranscript || recognitionB.finalTranscript || 'Speak into your microphone...')}
          </div>
        </div>
      )}

      {/* Error Banner */}
      {errorMessage && (
        <div className="translator-error-banner" role="alert">
          <AlertCircle size={18} className="error-icon" />
          <span className="error-text">{errorMessage}</span>
          <button
            type="button"
            className="dismiss-error-btn"
            onClick={() => setErrorMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4. Conversation History Transcript */}
      <div className="translator-history-panel">
        <div className="history-panel-header">
          <div className="panel-title-group">
            <h2 className="history-title">Live Conversation Stream</h2>
            <span className="turn-count-badge">{history.length} turns</span>
          </div>
          <div className="history-actions-row">
            <label className="auto-speak-toggle">
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => setAutoSpeak(e.target.checked)}
              />
              <span className="toggle-label">Auto-speak translations</span>
            </label>
            <button
              type="button"
              className="clear-history-btn"
              onClick={handleClearHistory}
              disabled={history.length === 0}
              title="Clear transcript history"
            >
              <Trash2 size={15} />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="history-scroll-container">
          {history.length === 0 ? (
            <div className="empty-history-state">
              <Languages size={42} className="empty-state-icon" />
              <h3>No translation turns yet</h3>
              <p>Click "Speak as Speaker A" or choose a quick sample phrase below to start the live translation stream.</p>
            </div>
          ) : (
            <div className="turns-list">
              {history.map((turn) => {
                const isSpeakerA = turn.speaker === 'A';
                return (
                  <div
                    key={turn.id}
                    className={`translation-turn-card ${isSpeakerA ? 'turn-speaker-a' : 'turn-speaker-b'}`}
                  >
                    <div className="turn-card-header">
                      <div className="turn-speaker-meta">
                        <span className={`turn-speaker-badge ${isSpeakerA ? 'badge-a' : 'badge-b'}`}>
                          {isSpeakerA ? 'Speaker A' : 'Speaker B'}
                        </span>
                        <span className="turn-lang-pair">
                          {turn.sourceLang.toUpperCase()} → {turn.targetLang.toUpperCase()}
                        </span>
                      </div>
                      <span className="turn-time">{turn.timestamp}</span>
                    </div>

                    <div className="turn-content-grid">
                      {/* Original Speech */}
                      <div className="turn-side-box original-box">
                        <div className="side-box-label">
                          <span>Original ({turn.sourceLang.toUpperCase()})</span>
                          <button
                            type="button"
                            className="turn-icon-btn"
                            onClick={() => handleCopyText(`orig-${turn.id}`, turn.originalText)}
                            title="Copy original"
                          >
                            {copiedTurnId === `orig-${turn.id}` ? <Check size={14} className="copied-check" /> : <Copy size={14} />}
                          </button>
                        </div>
                        <p className="side-box-text original-text">{turn.originalText}</p>
                      </div>

                      {/* Translated Speech */}
                      <div className="turn-side-box translated-box">
                        <div className="side-box-label">
                          <span className="target-lang-highlight">Translated ({turn.targetLang.toUpperCase()})</span>
                          <div className="turn-actions-mini">
                            <button
                              type="button"
                              className="turn-icon-btn speak-btn"
                              onClick={() => handleReplaySpeech(turn.translatedText, turn.targetLang)}
                              title="Listen to translation"
                            >
                              <Volume2 size={14} />
                            </button>
                            <button
                              type="button"
                              className="turn-icon-btn"
                              onClick={() => handleCopyText(`trans-${turn.id}`, turn.translatedText)}
                              title="Copy translation"
                            >
                              {copiedTurnId === `trans-${turn.id}` ? <Check size={14} className="copied-check" /> : <Copy size={14} />}
                            </button>
                          </div>
                        </div>
                        <p className="side-box-text translated-text">{turn.translatedText}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={historyEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* 5. Quick Test Phrases & Manual Typed Input */}
      <div className="translator-footer-panel">
        <div className="quick-phrases-area">
          <span className="quick-phrases-label">
            <Sparkles size={14} /> Quick Demo Phrases:
          </span>
          <div className="chips-row">
            {SAMPLE_PHRASES[speakerALang]?.slice(0, 2).map((phrase, idx) => (
              <button
                key={`sample-a-${idx}`}
                type="button"
                className="phrase-chip chip-speaker-a"
                onClick={() => {
                  handlePerformTranslation({
                    text: phrase,
                    speaker: 'A',
                    sourceLang: speakerALang,
                    targetLang: speakerBLang
                  });
                }}
              >
                [A → B] "{phrase.substring(0, 32)}..."
              </button>
            ))}
            {SAMPLE_PHRASES[speakerBLang]?.slice(0, 1).map((phrase, idx) => (
              <button
                key={`sample-b-${idx}`}
                type="button"
                className="phrase-chip chip-speaker-b"
                onClick={() => {
                  handlePerformTranslation({
                    text: phrase,
                    speaker: 'B',
                    sourceLang: speakerBLang,
                    targetLang: speakerALang
                  });
                }}
              >
                [B → A] "{phrase.substring(0, 32)}..."
              </button>
            ))}
          </div>
        </div>

        {/* Manual Input Form */}
        <form className="manual-input-form" onSubmit={handleSendManualMessage}>
          <div className="input-speaker-select-wrap">
            <select
              className="input-speaker-select"
              value={inputSpeaker}
              onChange={(e) => setInputSpeaker(e.target.value)}
              title="Select which speaker you are typing for"
            >
              <option value="A">As Speaker A ({speakerALang.toUpperCase()})</option>
              <option value="B">As Speaker B ({speakerBLang.toUpperCase()})</option>
            </select>
          </div>
          <input
            type="text"
            className="manual-text-input"
            placeholder={
              inputSpeaker === 'A'
                ? `Type message in ${SUPPORTED_LANGUAGES.find(l => l.code === speakerALang)?.name || 'Speaker A'}...`
                : `Type message in ${SUPPORTED_LANGUAGES.find(l => l.code === speakerBLang)?.name || 'Speaker B'}...`
            }
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            disabled={translationState === 'translating'}
          />
          <button
            type="submit"
            className="send-manual-btn"
            disabled={!typedText.trim() || translationState === 'translating'}
          >
            {translationState === 'translating' ? (
              <Loader2 size={16} className="spin-icon" />
            ) : (
              <Send size={16} />
            )}
            <span>Translate</span>
          </button>
        </form>
      </div>
    </div>
  );
}
