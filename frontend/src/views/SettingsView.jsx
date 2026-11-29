import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Volume2,
  VolumeX,
  Sliders,
  Sparkles,
  Check,
  Play,
  ShieldCheck
} from 'lucide-react';
import { voiceProfiles } from '../data/mockData';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import AiUsageMonitor from '../components/AiUsageMonitor';
import '../styles/Pages.css';

const SAMPLE_PREVIEWS = {
  en: "Hello! This is a real audio preview of Vaani AI speech synthesis in English.",
  hi: "नमस्ते! यह वाणी एआई के वॉइस सिंथेसिस का हिंदी ऑडियो परीक्षण है।",
  gu: "નમસ્તે! આ વાણી એઆઈ વૉઇસ સિન્થેસિસનું ગુજરાતી ઑડિયો પરીક્ષણ છે."
};

export default function SettingsView({
  currentLanguage = 'en',
  onLanguageChange,
  currentUser,
  onLogout
}) {
  const [selectedVoice, setSelectedVoice] = useState(() => {
    try {
      return localStorage.getItem('vaani_selected_voice') || 'priya';
    } catch {
      return 'priya';
    }
  });

  const [speechRate, setSpeechRate] = useState(() => {
    try {
      const stored = localStorage.getItem('vaani_speech_rate');
      return stored ? parseFloat(stored) : 1.0;
    } catch {
      return 1.0;
    }
  });

  const [autoListen, setAutoListen] = useState(true);
  const [hapticSounds, setHapticSounds] = useState(true);

  const {
    isSupported,
    isSpeaking,
    speak,
    cancel
  } = useSpeechSynthesis();

  const handleVoiceSelect = (id) => {
    setSelectedVoice(id);
    try {
      localStorage.setItem('vaani_selected_voice', id);
    } catch {
      // Safe ignore
    }
  };

  const handleRateChange = (val) => {
    const rateVal = parseFloat(val);
    setSpeechRate(rateVal);
    try {
      localStorage.setItem('vaani_speech_rate', rateVal.toString());
    } catch {
      // Safe ignore
    }
  };

  const handlePreviewVoice = () => {
    if (isSpeaking) {
      cancel();
      return;
    }

    const text = SAMPLE_PREVIEWS[currentLanguage] || SAMPLE_PREVIEWS.en;
    speak(text, { language: currentLanguage, rate: speechRate });
  };

  return (
    <motion.div
      className="page-view-container"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="page-header-row">
        <div className="page-title-wrap">
          <h2 className="page-main-heading">Settings & Voice Configuration</h2>
          <p className="page-description">
            Customize voice output speed, neural personas, and interface preferences.
          </p>
        </div>
        <div className="page-actions-wrap">
          <span className="badge badge-purple">
            <Sparkles size={12} aria-hidden="true" /> Indic AI v2.4 (Live TTS Active)
          </span>
        </div>
      </div>

      {/* Notice Banner */}
      <div className="demo-banner-strip">
        <span>⚡ <strong>Live Speech Output Active:</strong> Speech synthesis is powered by browser Web Speech API. Adjusting the speed slider dynamically controls spoken response cadence.</span>
      </div>

      <div className="settings-grid">
        {/* Voice Model Profiles & Speaking Rate */}
        <div className="glass-panel settings-card" role="region" aria-label="Voice persona selector">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <h3 className="settings-group-title" style={{ margin: 0 }}>
              <Volume2 size={18} className="gradient-text" aria-hidden="true" /> AI Voice Persona & Speed
            </h3>
            <button
              type="button"
              className={`btn-preview-voice ${isSpeaking ? 'active' : ''}`}
              onClick={handlePreviewVoice}
              disabled={!isSupported}
              title="Test audio playback with current settings"
              aria-label="Test audio playback with current settings"
            >
              {isSpeaking ? <VolumeX size={13} color="#F87171" /> : <Play size={13} fill="currentColor" />}
              <span>{isSpeaking ? 'Stop Test' : 'Preview Voice'}</span>
            </button>
          </div>
          <p className="page-description">
            Select the voice persona style and calibrate speech rate for {currentLanguage.toUpperCase()} audio responses.
          </p>

          <div className="voice-profiles-grid" role="radiogroup" aria-label="Available voice personas">
            {voiceProfiles.map(v => (
              <div
                key={v.id}
                role="radio"
                tabIndex={0}
                aria-checked={selectedVoice === v.id}
                className={`voice-card ${selectedVoice === v.id ? 'selected' : ''}`}
                onClick={() => handleVoiceSelect(v.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleVoiceSelect(v.id);
                  }
                }}
                aria-label={`${v.name}, ${v.language}, ${v.tone}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="voice-name">{v.name}</span>
                  {selectedVoice === v.id && <Check size={14} color="#C4B5FD" aria-hidden="true" />}
                </div>
                <span className="voice-sub">{v.language}</span>
                <span className="voice-tag">{v.tone}</span>
              </div>
            ))}
          </div>

          {/* Speech Rate Slider */}
          <div style={{ marginTop: '14px', padding: '12px', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '10px', border: '1px solid var(--glass-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '8px' }}>
              <label htmlFor="speech-rate-slider" style={{ color: '#FFFFFF', fontWeight: 600 }}>
                Speech Rate (Cadence):
              </label>
              <span style={{ color: '#C4B5FD', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{speechRate.toFixed(2)}x</span>
            </div>
            <input
              id="speech-rate-slider"
              type="range"
              min="0.75"
              max="1.50"
              step="0.05"
              value={speechRate}
              onChange={(e) => handleRateChange(e.target.value)}
              style={{ width: '100%', accentColor: '#8B5CF6' }}
              aria-label="Speech Rate Slider"
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
              <span>0.75x (Slower)</span>
              <span>1.0x (Normal)</span>
              <span>1.50x (Faster)</span>
            </div>
          </div>
        </div>

        {/* Audio & Interaction Preferences */}
        <div className="glass-panel settings-card" role="region" aria-label="Interface options">
          <h3 className="settings-group-title">
            <Sliders size={18} className="gradient-text" aria-hidden="true" /> Interface & Audio Preferences
          </h3>
          <p className="page-description">
            Configure behavior of continuous microphone listening and default Indic profiles.
          </p>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">Continuous Listening</span>
              <span className="setting-desc">Keep speech recognition active during extended speaking sessions</span>
            </div>
            <label className="switch" aria-label="Toggle continuous listening">
              <input
                type="checkbox"
                checked={autoListen}
                onChange={() => setAutoListen(!autoListen)}
              />
              <span className="slider-round" />
            </label>
          </div>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">Acoustic Audio Chimes</span>
              <span className="setting-desc">Play synthesized chime notifications on state changes</span>
            </div>
            <label className="switch" aria-label="Toggle acoustic audio chimes">
              <input
                type="checkbox"
                checked={hapticSounds}
                onChange={() => setHapticSounds(!hapticSounds)}
              />
              <span className="slider-round" />
            </label>
          </div>

          <div className="setting-row">
            <div className="setting-info">
              <label htmlFor="lang-default-select" className="setting-title">
                Default Indic Language
              </label>
              <span className="setting-desc">Primary Indic acoustic model profile</span>
            </div>
            <select
              id="lang-default-select"
              value={currentLanguage}
              onChange={(e) => onLanguageChange && onLanguageChange(e.target.value)}
              aria-label="Select default Indic language"
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#FFFFFF',
                border: '1px solid var(--glass-border)',
                borderRadius: '8px',
                padding: '6px 12px',
                outline: 'none',
                fontFamily: 'inherit',
                fontSize: '13px'
              }}
            >
              <option value="en" style={{ background: '#0D1122' }}>English</option>
              <option value="hi" style={{ background: '#0D1122' }}>Hindi (हिन्दी)</option>
              <option value="gu" style={{ background: '#0D1122' }}>Gujarati (ગુજરાતી)</option>
            </select>
          </div>
        </div>

        {/* AI Usage & Quota Monitor Card */}
        <AiUsageMonitor />

        {/* Account & Security Card */}
        {currentUser && (
          <div className="glass-panel settings-card" style={{ gridColumn: 'span 2' }}>
            <div className="settings-group-title">
              <ShieldCheck size={18} color="#8B5CF6" /> Account & Security
            </div>
            <div className="setting-row">
              <div className="setting-info">
                <span className="setting-title">{currentUser.name}</span>
                <span className="setting-desc">{currentUser.email} • ID: {currentUser.id}</span>
              </div>
              <button
                type="button"
                className="btn-confirm-delete"
                onClick={onLogout}
                style={{ padding: '6px 14px', fontSize: '12px' }}
              >
                Sign Out
              </button>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
