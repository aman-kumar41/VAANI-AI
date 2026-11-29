import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Square, RotateCcw, Sparkles, Volume2, Mic, Cpu, Trash2, AlertCircle } from 'lucide-react';
import './VoiceOrb.css';

// Multilingual sample dialogues for interactive simulation mode
const SIMULATION_DIALOGUES = {
  en: [
    {
      user: "Vaani, analyze our regional customer inquiries from Gujarat and Delhi.",
      ai: "Analyzing 142 inquiries... 68% requested Hindi voice documentation, while 32% preferred Gujarati notifications. Summary added to your dashboard.",
    },
    {
      user: "Schedule a high-priority product sync with the engineering team for 4 PM.",
      ai: "Done Vikram! 'Engineering Sync' is locked for 4:00 PM today. Voice briefing generated for the leads.",
    }
  ],
  hi: [
    {
      user: "वाणी, क्या आप कल के क्लाइंट प्रेजेंटेशन का सारांश हिंदी में तैयार कर सकती हैं?",
      ai: "अवश्य विक्रम जी! मैंने क्लाइंट प्रेजेंटेशन के मुख्य 4 बिंदु हिंदी में तैयार कर लिए हैं और टास्क बोर्ड में अपडेट कर दिया है।",
    },
    {
      user: "आज की वॉइस एनालिटिक्स और मॉडल लेटेंसी रिपोर्ट दिखाएं।",
      ai: "आज की औसत लेटेंसी केवल 210ms रही है और इंडिक स्पीच रिकग्निशन शुद्धता 99.6% दर्ज की गई है।",
    }
  ],
  gu: [
    {
      user: "વાણી, આજના બાકી રહેલા તમામ પ્રોજેક્ટ કાર્યોની યાદી આપો.",
      ai: "ચોક્કસ! આજના 3 મહત્વના કાર્યો છે: વેન્ડર એગ્રીમેન્ટ વેરિફિકેશન, એઆઈ પાઇપલાઇન ટેસ્ટિંગ અને સાંજની ટીમ મીટિંગ.",
    },
    {
      user: "આવતીકાલ માટે સવારે 10 વાગ્યે રિમાઇન્ડર ગોઠવો.",
      ai: "મેં આવતીકાલે સવારે 10:00 વાગ્યે આપના માટે 'ક્લાયન્ટ કૉલ' રિમાઇન્ડર ગોઠવી દીધું છે.",
    }
  ]
};

/**
 * Animated AI Voice Orb with support for:
 * 1. Real Browser Microphone Web Speech Recognition mode
 * 2. Visual inspection & simulated demo mode
 *
 * States:
 * - idle: gentle breathing, soft ambient glow
 * - listening: rapid rhythmic frequency waves, electric cyan pulse
 * - thinking: orbital vortex, dual counter-rotating energy rings
 * - speaking: harmonic speech waves, vibrant purple/blue glow
 */
export default function VoiceOrb({
  currentState = 'idle',
  onStateChange,
  currentLanguage = 'en',
  labels = {},
  isLarge = false,
  isRealMicMode = false,
  isActuallyListening = false,
  isActuallySpeaking = false,
  onStartListening,
  onStopListening,
  onStopSpeaking,
  onClearTranscript,
  realInterimText = '',
  realFinalText = '',
  realMicError = null
}) {
  const [activeSimulationText, setActiveSimulationText] = useState('');
  const [simulationIndex, setSimulationIndex] = useState(0);
  const [isAutoSimulating, setIsAutoSimulating] = useState(false);

  // Automated simulated progression ONLY when in simulation mode & "Start Conversation" was clicked
  useEffect(() => {
    if (isRealMicMode || !isAutoSimulating) {
      return;
    }

    let timer;

    if (currentState === 'listening') {
      const list = SIMULATION_DIALOGUES[currentLanguage] || SIMULATION_DIALOGUES.en;
      const currentDlg = list[simulationIndex % list.length];
      const startTimer = setTimeout(() => {
        setActiveSimulationText(`User: "${currentDlg.user}"`);
      }, 0);

      // Auto transit to thinking after 3.2s
      timer = setTimeout(() => {
        if (onStateChange) onStateChange('thinking');
      }, 3200);

      return () => {
        clearTimeout(startTimer);
        clearTimeout(timer);
      };
    } else if (currentState === 'thinking') {
      const startTimer = setTimeout(() => {
        setActiveSimulationText("Processing Indic linguistic phonemes & context...");
      }, 0);

      // Auto transit to speaking after 2.6s
      timer = setTimeout(() => {
        if (onStateChange) onStateChange('speaking');
      }, 2600);

      return () => {
        clearTimeout(startTimer);
        clearTimeout(timer);
      };
    } else if (currentState === 'speaking') {
      const list = SIMULATION_DIALOGUES[currentLanguage] || SIMULATION_DIALOGUES.en;
      const currentDlg = list[simulationIndex % list.length];
      const startTimer = setTimeout(() => {
        setActiveSimulationText(`Vaani AI: "${currentDlg.ai}"`);
      }, 0);

      // Finish speaking and return to idle after 6.5s
      timer = setTimeout(() => {
        if (onStateChange) {
          onStateChange('idle');
          setSimulationIndex(prev => prev + 1);
          setIsAutoSimulating(false);
        }
      }, 6500);

      return () => {
        clearTimeout(startTimer);
        clearTimeout(timer);
      };
    } else {
      const startTimer = setTimeout(() => {
        setActiveSimulationText('');
      }, 0);
      return () => clearTimeout(startTimer);
    }
  }, [currentState, currentLanguage, simulationIndex, isAutoSimulating, isRealMicMode, onStateChange]);

  const handleStart = () => {
    if (isRealMicMode) {
      if (onStartListening) onStartListening();
    } else {
      setIsAutoSimulating(true);
      if (onStateChange) onStateChange('listening');
    }
  };

  const handleStop = () => {
    if (isRealMicMode) {
      if (onStopListening) onStopListening();
    } else {
      setIsAutoSimulating(false);
      if (onStateChange) onStateChange('idle');
      setActiveSimulationText('');
    }
  };

  const handleReset = () => {
    if (isRealMicMode) {
      if (onStopListening) onStopListening();
      if (onClearTranscript) onClearTranscript();
    } else {
      setIsAutoSimulating(false);
      if (onStateChange) onStateChange('idle');
      setActiveSimulationText('');
      setSimulationIndex(0);
    }
  };

  const handleManualStateSelect = (stateName) => {
    setIsAutoSimulating(false);
    if (onStateChange) {
      onStateChange(stateName);
    }
    if (stateName === 'listening') {
      setActiveSimulationText('Previewing Listening state: Microphone frequency reception simulation.');
    } else if (stateName === 'thinking') {
      setActiveSimulationText('Previewing Thinking state: Neural acoustic transformer context resolution.');
    } else if (stateName === 'speaking') {
      setActiveSimulationText('Previewing Speaking state: Indic neural TTS waveform synthesis active.');
    } else {
      setActiveSimulationText('');
    }
  };

  // Determine if waveform equalizer should animate:
  // In real mic mode: while actively listening to real mic OR speaking TTS audio
  // In simulation mode: when state is not idle
  const showActiveEqualizer = isRealMicMode ? (isActuallyListening || isActuallySpeaking) : currentState !== 'idle';

  return (
    <div className={`voice-orb-wrapper ${isLarge ? 'orb-large' : ''}`}>
      {/* Orb Stage Container */}
      <div className="orb-stage" aria-label={`Voice Orb state: ${currentState}`}>
        {/* Glow ambient background aura */}
        <div className={`orb-aura aura-${currentState}`} />

        {/* Concentric pulse wave rings for listening / speaking */}
        {((isRealMicMode && (isActuallyListening || isActuallySpeaking)) || (!isRealMicMode && (currentState === 'listening' || currentState === 'speaking'))) && (
          <>
            <div className="pulse-ring ring-1" />
            <div className="pulse-ring ring-2" />
            <div className="pulse-ring ring-3" />
          </>
        )}

        {/* Dual Orbiting Rings for thinking state */}
        {currentState === 'thinking' && (
          <div className="thinking-vortex" aria-hidden="true">
            <div className="vortex-ring ring-outer" />
            <div className="vortex-ring ring-inner" />
            <div className="vortex-sparkle s-1" />
            <div className="vortex-sparkle s-2" />
            <div className="vortex-sparkle s-3" />
          </div>
        )}

        {/* The Core Orb Sphere */}
        <motion.div
          className={`core-sphere state-${currentState}`}
          role="img"
          aria-label={`AI Voice Orb in ${currentState} state`}
          animate={
            currentState === 'idle'
              ? { scale: [1, 1.04, 1], rotate: [0, 5, 0] }
              : currentState === 'listening'
              ? { scale: [1, 1.12, 1.02, 1.15, 1], rotate: [0, -5, 5, 0] }
              : currentState === 'thinking'
              ? { rotate: 360, scale: [0.98, 1.04, 0.98] }
              : { scale: [1, 1.16, 1.05, 1.18, 1], rotate: [0, 8, -6, 0] }
          }
          transition={{
            duration: currentState === 'thinking' ? 4 : currentState === 'idle' ? 4 : 2,
            repeat: Infinity,
            ease: "easeInOut"
          }}
        >
          {/* Internal fluid light mesh */}
          <div className="sphere-inner-glow" />
          <div className="sphere-center-light" />

          {/* Central state icon */}
          <div className="orb-center-icon">
            {currentState === 'idle' && <Sparkles className="icon-idle" size={26} aria-hidden="true" />}
            {currentState === 'listening' && <Mic className="icon-listening" size={28} aria-hidden="true" />}
            {currentState === 'thinking' && <Cpu className="icon-thinking" size={28} aria-hidden="true" />}
            {currentState === 'speaking' && <Volume2 className="icon-speaking" size={28} aria-hidden="true" />}
          </div>
        </motion.div>

        {/* Sound frequency visualizer bars */}
        <div className={`audio-equalizer ${showActiveEqualizer ? 'active' : ''}`} aria-hidden="true">
          {[...Array(16)].map((_, i) => (
            <span
              key={i}
              className={`eq-bar eq-bar-${currentState}`}
              style={{
                animationDelay: `${(i * 0.08)}s`,
                height: showActiveEqualizer
                  ? (currentState === 'speaking'
                    ? `${Math.sin(i) * 20 + 26}px`
                    : `${Math.cos(i) * 14 + 18}px`)
                  : '4px'
              }}
            />
          ))}
        </div>
      </div>

      {/* State Badge */}
      <div className="orb-status-row">
        <div className={`status-pill pill-${currentState}`} role="status">
          <span className="status-dot" />
          <span className="status-label">
            {isRealMicMode ? (
              currentState === 'listening'
                ? 'Recording Audio (Live Mic)...'
                : currentState === 'thinking'
                ? 'Processing Speech-to-Text...'
                : 'Microphone Standby (Click to Listen)'
            ) : (
              currentState === 'idle' ? (labels.statusReady || "Ready to listen (Demo)") :
              currentState === 'listening' ? (labels.statusListening || "Listening intently (Simulated)...") :
              currentState === 'thinking' ? (labels.statusThinking || "Analyzing voice input (Simulated)...") :
              (labels.statusSpeaking || "Speaking response (Simulated)...")
            )}
          </span>
        </div>
      </div>

      {/* Real Mic Error Alert Banner if mic error occurred */}
      {isRealMicMode && realMicError && (
        <div className="mic-error-banner" role="alert">
          <AlertCircle size={15} className="error-icon" />
          <span className="error-text">{realMicError.message || String(realMicError)}</span>
        </div>
      )}

      {/* Live Transcript Bubble (Real Mic Mode) or Simulated Dialogue Bubble */}
      <AnimatePresence mode="wait">
        {isRealMicMode ? (
          (realInterimText || realFinalText) && (
            <motion.div
              key="real-transcript-bubble"
              className="simulation-speech-bubble"
              role="region"
              aria-live="polite"
              aria-label="Live Speech Transcript"
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.2 }}
            >
              <div className="bubble-indicator">
                {realInterimText ? (
                  <span className="bubble-tag user-tag">Live Speech (Interim Stream)</span>
                ) : (
                  <span className="bubble-tag ai-tag">Recognized Final Speech</span>
                )}
              </div>
              <p className="bubble-text">
                {realFinalText && <span>{realFinalText} </span>}
                {realInterimText && <span style={{ opacity: 0.75, fontStyle: 'italic', color: '#67E8F9' }}>{realInterimText}</span>}
              </p>
            </motion.div>
          )
        ) : (
          activeSimulationText && (
            <motion.div
              key={activeSimulationText}
              className="simulation-speech-bubble"
              role="region"
              aria-live="polite"
              aria-label="Simulated Speech Stream"
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.25 }}
            >
              <div className="bubble-indicator">
                {currentState === 'listening' && <span className="bubble-tag user-tag">Simulated Voice Input</span>}
                {currentState === 'thinking' && <span className="bubble-tag ai-tag">Acoustic Parser (Mock)</span>}
                {currentState === 'speaking' && <span className="bubble-tag ai-tag">Vaani Voice (Mock)</span>}
                {currentState === 'idle' && <span className="bubble-tag preview-tag">State Preview</span>}
              </div>
              <p className="bubble-text">{activeSimulationText}</p>
            </motion.div>
          )
        )}
      </AnimatePresence>

      {/* Primary Interaction Buttons */}
      <div className="orb-actions">
        {(!isRealMicMode && currentState === 'idle') || (isRealMicMode && !isActuallyListening && !isActuallySpeaking) ? (
          <button
            type="button"
            className="btn-primary-glow btn-start"
            onClick={handleStart}
            aria-label={isRealMicMode ? "Start Browser Microphone Listening" : "Start Conversation Demo"}
          >
            <span className="btn-glow-layer" />
            <span className="btn-content">
              {isRealMicMode ? <Mic size={18} /> : <Play size={18} fill="currentColor" />}
              <span>{isRealMicMode ? "Start Listening" : (labels.startConv || "Start Conversation")}</span>
            </span>
          </button>
        ) : isRealMicMode && isActuallySpeaking ? (
          <button
            type="button"
            className="btn-danger-glass btn-stop"
            onClick={onStopSpeaking}
            aria-label="Stop Speaking Audio"
          >
            <Square size={16} fill="currentColor" />
            <span>Stop Speaking</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn-danger-glass btn-stop"
            onClick={handleStop}
            aria-label={isRealMicMode ? "Stop Microphone Listening" : "Stop Conversation Demo"}
          >
            <Square size={16} fill="currentColor" />
            <span>{isRealMicMode ? "Stop Listening" : (labels.stopConv || "Stop Conversation")}</span>
          </button>
        )}

        {isRealMicMode ? (
          <button
            type="button"
            className="btn-glass-icon btn-reset"
            onClick={onClearTranscript}
            title="Clear Speech Transcript"
            aria-label="Clear Speech Transcript"
          >
            <Trash2 size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="btn-glass-icon btn-reset"
            onClick={handleReset}
            title={labels.reset || "Reset Voice Engine Demo"}
            aria-label={labels.reset || "Reset Voice Engine Demo"}
          >
            <RotateCcw size={16} />
          </button>
        )}
      </div>

      {/* State Switcher toolbar in simulated mode only */}
      {!isRealMicMode && (
        <div className="state-switcher-toolbar" role="toolbar" aria-label="Orb visual state preview selector">
          <span className="toolbar-label">Audit Orb State:</span>
          <div className="state-toggle-group">
            {(['idle', 'listening', 'thinking', 'speaking']).map(st => (
              <button
                key={st}
                type="button"
                className={`btn-state-chip ${currentState === st ? 'active' : ''}`}
                onClick={() => handleManualStateSelect(st)}
                aria-pressed={currentState === st}
                aria-label={`Preview ${st} visual state`}
              >
                {st.charAt(0).toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Explicit Disclaimer */}
      <p className="demo-notice">
        {isRealMicMode ? (
          "⚡ Web Speech API: Real-time browser recognition in Indian locales (en-IN, hi-IN, gu-IN). Audio is not recorded or stored. Telephony is not active."
        ) : (
          `⚡ ${labels.demoNote || "Interactive Demo: Voice synthesis & recognition simulated locally. No real microphone, AI backend, or telephony connected."}`
        )}
      </p>
    </div>
  );
}
