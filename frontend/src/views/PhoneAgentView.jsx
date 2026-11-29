import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Phone,
  PhoneCall,
  PhoneOff,
  Mic,
  MicOff,
  Send,
  Code,
  Clock,
  ShieldCheck,
  Sparkles,
  CheckCircle,
  Copy,
  Volume2,
  VolumeX,
  RefreshCw,
  Info,
  Calendar,
  Package,
  Headphones,
  CheckSquare
} from 'lucide-react';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import {
  simulateStartCall,
  simulateInteract,
  simulateHangup
} from '../services/api';
import './PhoneAgentView.css';

const DIALPAD_KEYS = [
  { digit: '1', letters: '' },
  { digit: '2', letters: 'ABC' },
  { digit: '3', letters: 'DEF' },
  { digit: '4', letters: 'GHI' },
  { digit: '5', letters: 'JKL' },
  { digit: '6', letters: 'MNO' },
  { digit: '7', letters: 'PQRS' },
  { digit: '8', letters: 'TUV' },
  { digit: '9', letters: 'WXYZ' },
  { digit: '*', letters: '' },
  { digit: '0', letters: '+' },
  { digit: '#', letters: '' }
];

export default function PhoneAgentView({ currentLanguage = 'en' }) {
  // Call session state
  const [callMode, setCallMode] = useState('incoming'); // 'incoming' | 'outgoing'
  const [phoneNumber, setPhoneNumber] = useState('+919876543210');
  const [selectedLang, setSelectedLang] = useState(currentLanguage || 'en');
  const [callStatus, setCallStatus] = useState('idle'); // 'idle' | 'dialing' | 'connected' | 'ended'
  const [callSid, setCallSid] = useState(null);
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);

  // Transcript & TwiML
  const [transcript, setTranscript] = useState([]);
  const [currentTwiml, setCurrentTwiml] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
  const [manualInput, setManualInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [copiedTwiml, setCopiedTwiml] = useState(false);
  const [notice, setNotice] = useState(null);

  const transcriptEndRef = useRef(null);
  const timerRef = useRef(null);

  // Speech recognition hook
  const {
    isListening,
    interimTranscript,
    finalTranscript,
    startListening,
    stopListening
  } = useSpeechRecognition(selectedLang);

  // Send interaction (Speech or DTMF)
  const handleSendInteraction = useCallback(async ({ inputType = 'speech', digits = null, speechResult = null }) => {
    if (!callSid || callStatus !== 'connected' || isProcessing) return;

    setIsProcessing(true);
    try {
      const res = await simulateInteract({
        callSid,
        inputType,
        digits,
        speechResult,
        confidence: 0.95
      });

      if (res && res.success && res.data) {
        if (res.data.callState === 'completed') {
          setCallStatus('ended');
        }
        setCurrentTwiml(res.data.twiml || currentTwiml);
        setTranscript(res.data.transcript || []);
        setPendingAction(res.data.actionPending || null);
        if (res.data.language) setSelectedLang(res.data.language);
      } else {
        setNotice({ type: 'error', text: res?.error?.message || 'Interaction failed' });
      }
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Transmission error' });
    } finally {
      setIsProcessing(false);
      setManualInput('');
    }
  }, [callSid, callStatus, isProcessing, currentTwiml]);

  // Auto-scroll transcript to bottom
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  // Duration timer
  useEffect(() => {
    if (callStatus === 'connected') {
      timerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callStatus]);

  // Handle final speech transcript from mic
  useEffect(() => {
    if (finalTranscript && callStatus === 'connected' && !isProcessing) {
      handleSendInteraction({ inputType: 'speech', speechResult: finalTranscript });
    }
  }, [finalTranscript, callStatus, isProcessing, handleSendInteraction]);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Start Call
  const handleStartCall = async () => {
    setIsProcessing(true);
    setNotice(null);
    setCallDuration(0);
    setCallStatus('dialing');

    try {
      const res = await simulateStartCall({
        mode: callMode,
        callerPhone: phoneNumber,
        recipientPhone: phoneNumber,
        language: selectedLang
      });

      if (res && res.success && res.data) {
        setCallSid(res.data.callSid);
        setCallStatus('connected');
        setCurrentTwiml(res.data.twiml || '');
        setTranscript(res.data.transcript || []);
        setPendingAction(null);
      } else {
        setCallStatus('idle');
        setNotice({ type: 'error', text: res?.error?.message || 'Failed to initiate simulated call' });
      }
    } catch (err) {
      setCallStatus('idle');
      setNotice({ type: 'error', text: err.message || 'Call connection error' });
    } finally {
      setIsProcessing(false);
    }
  };

  // End Call / Hangup
  const handleHangup = async () => {
    if (isListening) stopListening();
    if (!callSid) {
      setCallStatus('idle');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await simulateHangup({ callSid });
      if (res && res.success && res.data) {
        setCallStatus('ended');
        setCurrentTwiml(res.data.twiml || currentTwiml);
        if (res.data.transcript) setTranscript(res.data.transcript);
      } else {
        setCallStatus('ended');
      }
    } catch {
      setCallStatus('ended');
    } finally {
      setIsProcessing(false);
      setPendingAction(null);
    }
  };

  // Dialpad Key Click
  const handleKeypadPress = (digit) => {
    if (callStatus === 'connected') {
      handleSendInteraction({ inputType: 'dtmf', digits: digit });
    } else {
      setPhoneNumber(prev => prev + digit);
    }
  };

  // Quick Action Sample Prompt
  const handleQuickPrompt = (promptText) => {
    if (callStatus !== 'connected') {
      setNotice({ type: 'info', text: 'Please start the call first to speak with the AI assistant.' });
      return;
    }
    handleSendInteraction({ inputType: 'speech', speechResult: promptText });
  };

  // Copy TwiML
  const handleCopyTwiml = () => {
    if (!currentTwiml) return;
    navigator.clipboard.writeText(currentTwiml);
    setCopiedTwiml(true);
    setTimeout(() => setCopiedTwiml(false), 2000);
  };

  // Reset simulator
  const handleResetSession = () => {
    setCallStatus('idle');
    setCallSid(null);
    setTranscript([]);
    setCurrentTwiml('');
    setPendingAction(null);
    setCallDuration(0);
    setNotice(null);
  };

  return (
    <div className="phone-agent-view">
      {/* View Header */}
      <div className="phone-header">
        <div className="phone-header-info">
          <div className="phone-title-row">
            <div className="phone-badge">
              <PhoneCall size={16} />
              <span>Feature 1</span>
            </div>
            <h1 className="phone-title">AI Phone Call Agent</h1>
            <span className="carrier-badge">
              <ShieldCheck size={14} />
              Simulated Carrier Environment
            </span>
          </div>
          <p className="phone-subtitle">
            Simulate and evaluate real-time telephone interactions with Vaani AI. Supports speech, DTMF keypad commands, multilingual routing, two-phase task execution, and real-time TwiML XML inspection.
          </p>
        </div>

        {/* Top Controls & Language Selector */}
        <div className="phone-top-actions">
          <div className="lang-selector-group">
            <span className="lang-label">Call Language:</span>
            <div className="lang-pills">
              <button
                type="button"
                className={`lang-pill ${selectedLang === 'en' ? 'active' : ''}`}
                onClick={() => setSelectedLang('en')}
                disabled={callStatus === 'connected'}
              >
                English
              </button>
              <button
                type="button"
                className={`lang-pill ${selectedLang === 'hi' ? 'active' : ''}`}
                onClick={() => setSelectedLang('hi')}
                disabled={callStatus === 'connected'}
              >
                हिंदी
              </button>
              <button
                type="button"
                className={`lang-pill ${selectedLang === 'gu' ? 'active' : ''}`}
                onClick={() => setSelectedLang('gu')}
                disabled={callStatus === 'connected'}
              >
                ગુજરાતી
              </button>
            </div>
          </div>
        </div>
      </div>

      {notice && (
        <div className={`phone-alert ${notice.type}`}>
          <Info size={16} />
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="alert-close">×</button>
        </div>
      )}

      {/* Main Grid: Virtual Phone + Telephony Inspector */}
      <div className="phone-layout-grid">
        {/* Left Column: Virtual Smartphone Device */}
        <div className="phone-device-container">
          <div className="smartphone-shell">
            {/* Speaker & Dynamic Notch */}
            <div className="phone-notch">
              <div className="phone-speaker-slot"></div>
              <div className="phone-camera-lens"></div>
            </div>

            {/* In-Call Status Bar */}
            <div className="phone-status-bar">
              <span className="network-carrier">Vaani 5G</span>
              <span className="call-timer-badge">
                {callStatus === 'connected' ? (
                  <><Clock size={12} className="timer-icon" /> {formatTimer(callDuration)}</>
                ) : callStatus === 'ended' ? (
                  <><Clock size={12} className="timer-icon" /> {formatTimer(callDuration)} (ENDED)</>
                ) : (
                  callStatus.toUpperCase()
                )}
              </span>
              <div className="network-icons">
                <span>●●●●</span>
                <span>100%</span>
              </div>
            </div>

            {/* Caller Identification Display */}
            <div className="caller-info-card">
              <div className="caller-avatar">
                <Sparkles size={24} className="avatar-sparkle" />
              </div>
              <h2 className="caller-name">Vaani AI Agent</h2>
              <div className="caller-number-row">
                {callStatus === 'idle' ? (
                  <input
                    type="text"
                    className="phone-number-input"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+919876543210"
                  />
                ) : (
                  <span className="caller-number-display">{phoneNumber}</span>
                )}
              </div>
              <div className={`call-state-pill ${callStatus}`}>
                <span className="pulse-dot"></span>
                <span>
                  {callStatus === 'idle' && 'READY TO CALL'}
                  {callStatus === 'dialing' && 'CONNECTING...'}
                  {callStatus === 'connected' && 'CALL IN PROGRESS'}
                  {callStatus === 'ended' && 'CALL TERMINATED'}
                </span>
              </div>
            </div>

            {/* Mode Switcher (When Idle) */}
            {callStatus === 'idle' && (
              <div className="call-mode-tabs">
                <button
                  type="button"
                  className={`mode-tab ${callMode === 'incoming' ? 'active' : ''}`}
                  onClick={() => setCallMode('incoming')}
                >
                  Inbound Call
                </button>
                <button
                  type="button"
                  className={`mode-tab ${callMode === 'outgoing' ? 'active' : ''}`}
                  onClick={() => setCallMode('outgoing')}
                >
                  Outbound Call
                </button>
              </div>
            )}

            {/* Pending Action Confirmation Card (Two-Phase Guard) */}
            {pendingAction && callStatus === 'connected' && (
              <div className="pending-action-banner">
                <div className="action-banner-header">
                  <CheckCircle size={16} className="action-icon" />
                  <span>Confirmation Required</span>
                </div>
                <p className="action-banner-text">{pendingAction.spokenMessage}</p>
                <div className="action-banner-buttons">
                  <button
                    type="button"
                    className="action-confirm-btn"
                    onClick={() => handleSendInteraction({ inputType: 'dtmf', digits: '1' })}
                    disabled={isProcessing}
                  >
                    Confirm (Press 1)
                  </button>
                  <button
                    type="button"
                    className="action-cancel-btn"
                    onClick={() => handleSendInteraction({ inputType: 'dtmf', digits: '2' })}
                    disabled={isProcessing}
                  >
                    Cancel (Press 2)
                  </button>
                </div>
              </div>
            )}

            {/* DTMF Keypad */}
            <div className="dialpad-grid">
              {DIALPAD_KEYS.map((k) => (
                <button
                  key={k.digit}
                  type="button"
                  className="dialpad-key"
                  onClick={() => handleKeypadPress(k.digit)}
                  disabled={isProcessing}
                >
                  <span className="key-digit">{k.digit}</span>
                  {k.letters && <span className="key-letters">{k.letters}</span>}
                </button>
              ))}
            </div>

            {/* In-Call Controls */}
            <div className="phone-bottom-controls">
              {callStatus === 'connected' ? (
                <>
                  <button
                    type="button"
                    className={`control-circle-btn ${isMuted ? 'active' : ''}`}
                    onClick={() => setIsMuted(!isMuted)}
                    title={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                  </button>

                  <button
                    type="button"
                    className="hangup-call-btn"
                    onClick={handleHangup}
                    disabled={isProcessing}
                    title="End Call"
                  >
                    <PhoneOff size={24} />
                  </button>

                  <button
                    type="button"
                    className={`control-circle-btn ${isSpeakerOn ? 'active' : ''}`}
                    onClick={() => setIsSpeakerOn(!isSpeakerOn)}
                    title={isSpeakerOn ? 'Mute Audio' : 'Speaker On'}
                  >
                    {isSpeakerOn ? <Volume2 size={20} /> : <VolumeX size={20} />}
                  </button>
                </>
              ) : callStatus === 'ended' ? (
                <button
                  type="button"
                  className="reset-call-btn"
                  onClick={handleResetSession}
                >
                  <RefreshCw size={18} />
                  <span>Start New Call</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="start-call-btn"
                  onClick={handleStartCall}
                  disabled={isProcessing}
                >
                  <Phone size={24} />
                  <span>{callMode === 'incoming' ? 'Answer Call' : 'Dial Out'}</span>
                </button>
              )}
            </div>

            {/* Voice Mic & Manual Speech Input (While In Call) */}
            {callStatus === 'connected' && (
              <div className="in-call-speech-tray">
                <button
                  type="button"
                  className={`mic-toggle-btn ${isListening ? 'listening' : ''}`}
                  onClick={isListening ? stopListening : startListening}
                  disabled={isProcessing}
                  title={isListening ? 'Stop Mic' : 'Push to Talk'}
                >
                  <Mic size={18} />
                  <span>{isListening ? 'Listening...' : 'Push to Talk'}</span>
                </button>

                <div className="manual-text-input-row">
                  <input
                    type="text"
                    className="manual-speech-input"
                    placeholder="Or type speech input here..."
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && manualInput.trim()) {
                        handleSendInteraction({ inputType: 'speech', speechResult: manualInput.trim() });
                      }
                    }}
                    disabled={isProcessing}
                  />
                  <button
                    type="button"
                    className="send-speech-btn"
                    onClick={() => {
                      if (manualInput.trim()) {
                        handleSendInteraction({ inputType: 'speech', speechResult: manualInput.trim() });
                      }
                    }}
                    disabled={!manualInput.trim() || isProcessing}
                  >
                    <Send size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Transcript, TwiML Inspector & Domain Triggers */}
        <div className="phone-telephony-panel">
          {/* Domain Quick Triggers (Judge Testing Cards) */}
          <div className="inspector-card quick-triggers-card">
            <div className="card-header-row">
              <div className="header-title-flex">
                <Sparkles size={16} className="section-icon" />
                <h3 className="card-title">Cross-Domain Evaluation Scenarios</h3>
              </div>
              <span className="trigger-hint">Click any prompt to simulate caller speech</span>
            </div>
            <div className="triggers-grid">
              <button
                type="button"
                className="trigger-pill"
                onClick={() => handleQuickPrompt('Add an urgent task to submit quarterly report tomorrow')}
              >
                <CheckSquare size={14} />
                <span>Task: "Add urgent report task"</span>
              </button>
              <button
                type="button"
                className="trigger-pill"
                onClick={() => handleQuickPrompt('Book an appointment with Dr. Mehta tomorrow at 10 AM')}
              >
                <Calendar size={14} />
                <span>Appointment: "Book Dr. Mehta 10 AM"</span>
              </button>
              <button
                type="button"
                className="trigger-pill"
                onClick={() => handleQuickPrompt('Track my order VN-4091-EXP')}
              >
                <Package size={14} />
                <span>Order: "Track VN-4091-EXP"</span>
              </button>
              <button
                type="button"
                className="trigger-pill"
                onClick={() => handleQuickPrompt('File a complaint that my delivery box was soaked and damaged')}
              >
                <Headphones size={14} />
                <span>Support: "File damaged parcel ticket"</span>
              </button>
              <button
                type="button"
                className="trigger-pill multilingual"
                onClick={() => handleQuickPrompt('મારો ઓર્ડર VN-4091-EXP ટ્રેક કરો')}
              >
                <span>ગુજરાતી: "ઓર્ડર ટ્રેક કરો"</span>
              </button>
              <button
                type="button"
                className="trigger-pill multilingual"
                onClick={() => handleQuickPrompt('डॉक्टर के साथ अपॉइंटमेंट बुक करो')}
              >
                <span>हिंदी: "अपॉइंटमेंट बुक करो"</span>
              </button>
            </div>
          </div>

          {/* Live Conversation Transcript */}
          <div className="inspector-card transcript-card">
            <div className="card-header-row">
              <div className="header-title-flex">
                <Volume2 size={16} className="section-icon" />
                <h3 className="card-title">Live Call Audio Transcript</h3>
              </div>
              <span className="transcript-count">{transcript.length} turns</span>
            </div>

            <div className="transcript-stream-container">
              {transcript.length === 0 ? (
                <div className="empty-transcript-state">
                  <PhoneCall size={32} className="empty-icon" />
                  <p>No active call in progress.</p>
                  <span>Click "Answer Call" or "Dial Out" to begin voice simulation.</span>
                </div>
              ) : (
                <div className="transcript-messages-list">
                  {transcript.map((t, idx) => (
                    <div key={idx} className={`transcript-bubble ${t.speaker}`}>
                      <div className="bubble-meta">
                        <span className="bubble-speaker">
                          {t.speaker === 'agent' ? 'Vaani AI Voice' : 'Caller'}
                        </span>
                        {t.inputType && <span className="bubble-input-type">({t.inputType})</span>}
                      </div>
                      <p className="bubble-text">{t.text}</p>
                    </div>
                  ))}
                  {isListening && interimTranscript && (
                    <div className="transcript-bubble caller interim">
                      <div className="bubble-meta">
                        <span className="bubble-speaker">Caller (Listening...)</span>
                      </div>
                      <p className="bubble-text">{interimTranscript}</p>
                    </div>
                  )}
                  <div ref={transcriptEndRef} />
                </div>
              )}
            </div>
          </div>

          {/* TwiML XML Live Inspector */}
          <div className="inspector-card twiml-card">
            <div className="card-header-row">
              <div className="header-title-flex">
                <Code size={16} className="section-icon" />
                <h3 className="card-title">Generated TwiML VoiceResponse</h3>
              </div>
              {currentTwiml && (
                <button
                  type="button"
                  className="copy-twiml-btn"
                  onClick={handleCopyTwiml}
                >
                  <Copy size={14} />
                  <span>{copiedTwiml ? 'Copied XML' : 'Copy TwiML'}</span>
                </button>
              )}
            </div>

            <div className="twiml-code-block">
              {currentTwiml ? (
                <pre><code>{currentTwiml}</code></pre>
              ) : (
                <span className="twiml-placeholder">
                  TwiML XML response stream will appear here when call is active.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
