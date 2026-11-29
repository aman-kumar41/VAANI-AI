import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  X,
  Check,
  Compass,
  Sliders,
  Eye
} from 'lucide-react';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import './AccessibilityToolbar.css';

const COMMAND_MAP = [
  {
    targetPage: 'dashboard',
    label: 'Dashboard',
    keywords: ['dashboard', 'home', 'main', 'डैशबोर्ड', 'ડેશબોર્ડ']
  },
  {
    targetPage: 'assistant',
    label: 'Voice Assistant',
    keywords: ['assistant', 'voice', 'studio', 'ai', 'सहायक', 'वॉइस', 'આસિસ્ટન્ટ', 'વૉઇસ']
  },
  {
    targetPage: 'translator',
    label: 'Translator',
    keywords: ['translator', 'translate', 'translation', 'अनुवादक', 'અનુવાદક']
  },
  {
    targetPage: 'forms',
    label: 'Form Assistant',
    keywords: ['form', 'forms', 'form assistant', 'फॉर्म', 'ફોર્મ']
  },
  {
    targetPage: 'tasks',
    label: 'Tasks & Reminders',
    keywords: ['task', 'tasks', 'reminder', 'reminders', 'टास्क', 'કાર્યો']
  },
  {
    targetPage: 'conversations',
    label: 'Conversations',
    keywords: ['conversation', 'conversations', 'history', 'संवाद', 'સંવાદો']
  },
  {
    targetPage: 'analytics',
    label: 'Analytics',
    keywords: ['analytics', 'metrics', 'stats', 'एनालिटिक्स', 'એનાલિટિક્સ']
  },
  {
    targetPage: 'settings',
    label: 'Settings',
    keywords: ['setting', 'settings', 'config', 'सेटिंग्स', 'સેટિંગ્સ']
  }
];

export default function AccessibilityToolbar({
  activePage = 'dashboard',
  onNavigate,
  currentLanguage = 'en'
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [announcement, setAnnouncement] = useState('');
  const [lastDetectedCommand, setLastDetectedCommand] = useState(null);
  const [highContrastMode, setHighContrastMode] = useState(false);

  // Speech Recognition for Voice Navigation
  const {
    isListening,
    startListening,
    stopListening,
    interimTranscript,
    finalTranscript
  } = useSpeechRecognition(currentLanguage);

  // Speech Synthesis for Read-Aloud
  const {
    speak,
    cancel: cancelTts,
    isSpeaking,
    isSupported: isTtsSupported
  } = useSpeechSynthesis();

  const lastProcessedTranscriptRef = useRef('');

  // Handle Voice Command Navigation
  const handleProcessVoiceCommand = useCallback((transcript) => {
    if (!transcript || !transcript.trim()) return;
    const clean = transcript.toLowerCase().trim();

    if (clean === lastProcessedTranscriptRef.current) return;
    lastProcessedTranscriptRef.current = clean;

    let matched = null;
    for (const cmd of COMMAND_MAP) {
      if (cmd.keywords.some(k => clean.includes(k))) {
        matched = cmd;
        break;
      }
    }

    if (matched && onNavigate) {
      setLastDetectedCommand(matched.label);
      const announceText = `Navigating to ${matched.label}`;
      setAnnouncement(announceText);
      if (isTtsSupported) {
        speak(announceText, currentLanguage, { rate: speechRate });
      }
      onNavigate(matched.targetPage);
    } else {
      const unrecText = `Command not recognized: "${clean.substring(0, 30)}"`;
      setAnnouncement(unrecText);
    }
  }, [currentLanguage, isTtsSupported, onNavigate, speak, speechRate]);

  // Listen to final transcript changes
  useEffect(() => {
    if (finalTranscript) {
      handleProcessVoiceCommand(finalTranscript);
    }
  }, [finalTranscript, handleProcessVoiceCommand]);

  // Read Aloud active screen summary
  const handleReadAloudCurrentScreen = () => {
    if (isSpeaking) {
      cancelTts();
      setAnnouncement('Speech playback paused.');
      return;
    }

    let summaryText = '';
    if (activePage === 'dashboard') {
      summaryText = currentLanguage === 'hi'
        ? 'आप मुख्य डैशबोर्ड पर हैं। कुल 4 कार्य हैं, प्रगति 25 प्रतिशत है, और 3 अपॉइंटमेंट निर्धारित हैं।'
        : currentLanguage === 'gu'
        ? 'તમે મુખ્ય ડેશબોર્ડ પર છો. કુલ ૪ કાર્યો છે, ૨૫ ટકા પૂર્ણ થયું છે, અને ૩ એપોઇન્ટમેન્ટ્સ છે.'
        : 'You are on the Main Dashboard. You have 4 total tasks with 25 percent completion, 3 scheduled appointments, and 3 customer support tickets.';
    } else if (activePage === 'forms') {
      summaryText = currentLanguage === 'hi'
        ? 'आप वॉइस फॉर्म असिस्टेंट में हैं। अपॉइंटमेंट, सहायता टिकट, या टास्क फॉर्म को बोलकर या लिखकर भर सकते हैं।'
        : currentLanguage === 'gu'
        ? 'તમે વૉઇસ ફોર્મ આસિસ્ટન્ટમાં છો. એપોઇન્ટમેન્ટ, સપોર્ટ ટિકિટ અથવા કાર્ય ફોર્મ સરળતાથી ભરી શકો છો.'
        : 'You are in the Voice Form Assistant. You can speak or type to populate appointment, support ticket, or task forms.';
    } else if (activePage === 'translator') {
      summaryText = currentLanguage === 'hi'
        ? 'आप लाइव बहुभाषी अनुवादक में हैं। अंग्रेजी, हिन्दी, और गुजराती के बीच अनुवाद करें।'
        : currentLanguage === 'gu'
        ? 'તમે લાઇવ બહુભાષી અનુવાદકમાં છો. અંગ્રેજી, હિન્દી અને ગુજરાતી વચ્ચે સરળતાથી અનુવાદ કરો.'
        : 'You are in the Live Multilingual Translator. Translate conversational turns between English, Hindi, and Gujarati.';
    } else if (activePage === 'assistant') {
      summaryText = 'You are in the Voice Studio. Speak with Vaani AI in English, Hindi, or Gujarati.';
    } else if (activePage === 'tasks') {
      summaryText = 'You are in Tasks and Reminders view. You have 4 active tasks.';
    } else {
      summaryText = `You are on the ${activePage} screen.`;
    }

    setAnnouncement(`Reading page summary: ${summaryText}`);
    speak(summaryText, currentLanguage, { rate: speechRate });
  };

  // Toggle High-Contrast / Focus Aid
  const handleToggleHighContrast = () => {
    const nextVal = !highContrastMode;
    setHighContrastMode(nextVal);
    if (nextVal) {
      document.body.classList.add('accessibility-high-contrast');
      setAnnouncement('High-contrast focus aid enabled.');
    } else {
      document.body.classList.remove('accessibility-high-contrast');
      setAnnouncement('High-contrast focus aid disabled.');
    }
  };

  return (
    <div className="accessibility-toolbar-wrapper">
      {/* Hidden live region for screen readers */}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </div>

      {/* Main Accessibility Trigger Button in TopBar */}
      <button
        type="button"
        className={`accessibility-toggle-btn ${isOpen ? 'active-open' : ''}`}
        onClick={() => setIsOpen(prev => !prev)}
        aria-expanded={isOpen}
        aria-label="Open voice accessibility and navigation controls"
        title="Voice Accessibility & Navigation Assistant"
      >
        <Eye size={16} className="access-icon" />
        <span className="access-btn-text">Accessibility</span>
      </button>

      {/* Expandable Accessibility Panel */}
      {isOpen && (
        <div
          className="accessibility-panel-card"
          role="region"
          aria-label="Voice Accessibility Controls"
        >
          <div className="access-panel-header">
            <div className="access-panel-title-wrap">
              <Compass size={16} className="compass-icon" />
              <span className="access-panel-title">Voice Accessibility Assistant</span>
            </div>
            <button
              type="button"
              className="access-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Close accessibility controls"
            >
              <X size={16} />
            </button>
          </div>

          <div className="access-panel-body">
            {/* 1. Read Page Aloud */}
            <div className="access-feature-row">
              <div className="feature-label-group">
                <span className="feature-name">Screen Reader Voice</span>
                <span className="feature-desc">Read summary of active page</span>
              </div>
              <button
                type="button"
                className={`access-action-btn ${isSpeaking ? 'active-speaking' : ''}`}
                onClick={handleReadAloudCurrentScreen}
                aria-label={isSpeaking ? 'Stop reading page aloud' : 'Read current page aloud'}
              >
                {isSpeaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
                <span>{isSpeaking ? 'Stop Reading' : 'Read Page'}</span>
              </button>
            </div>

            {/* 2. Voice Command Navigation */}
            <div className="access-feature-row">
              <div className="feature-label-group">
                <span className="feature-name">Voice Command Nav</span>
                <span className="feature-desc">Say "Go to Translator", "Open Forms"</span>
              </div>
              <button
                type="button"
                className={`access-action-btn ${isListening ? 'active-recording' : ''}`}
                onClick={isListening ? stopListening : startListening}
                aria-label={isListening ? 'Stop listening for voice navigation commands' : 'Start voice navigation commands'}
              >
                {isListening ? <MicOff size={15} /> : <Mic size={15} />}
                <span>{isListening ? 'Listening...' : 'Voice Nav'}</span>
              </button>
            </div>

            {/* Interim Transcript feedback */}
            {isListening && (
              <div className="access-interim-box" aria-live="polite">
                <span className="interim-label">Voice Command:</span>
                <span className="interim-text">
                  {interimTranscript || 'Say e.g. "Go to Dashboard" or "Open Forms"...'}
                </span>
              </div>
            )}

            {lastDetectedCommand && (
              <div className="detected-cmd-pill">
                <Check size={12} />
                <span>Command: {lastDetectedCommand}</span>
              </div>
            )}

            {/* 3. Speech Rate Controls */}
            <div className="access-feature-row">
              <div className="feature-label-group">
                <span className="feature-name">Speech Speed</span>
                <span className="feature-desc">{speechRate}x rate</span>
              </div>
              <div className="speech-rate-selector" role="group" aria-label="Speech Speed Options">
                {[0.8, 1.0, 1.2].map(rate => (
                  <button
                    key={`rate-${rate}`}
                    type="button"
                    className={`rate-btn ${speechRate === rate ? 'active-rate' : ''}`}
                    onClick={() => {
                      setSpeechRate(rate);
                      setAnnouncement(`Speech rate set to ${rate}x`);
                    }}
                    aria-label={`Set speech speed to ${rate}x`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            {/* 4. High-Contrast Focus Ring Aid */}
            <div className="access-feature-row">
              <div className="feature-label-group">
                <span className="feature-name">High-Contrast Focus</span>
                <span className="feature-desc">Enhances visible focus rings</span>
              </div>
              <button
                type="button"
                className={`access-action-btn ${highContrastMode ? 'active-contrast' : ''}`}
                onClick={handleToggleHighContrast}
                aria-pressed={highContrastMode}
                aria-label="Toggle high contrast focus indicators"
              >
                <Sliders size={15} />
                <span>{highContrastMode ? 'Enabled' : 'Disabled'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
