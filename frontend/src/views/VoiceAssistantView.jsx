import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic,
  Square,
  Trash2,
  Sparkles,
  Radio,
  Sliders,
  Copy,
  Check,
  AlertTriangle,
  RotateCcw,
  Bot,
  MessageSquare,
  RefreshCw,
  Info,
  Volume2,
  VolumeX,
  Download,
  X
} from 'lucide-react';
import VoiceOrb from '../components/VoiceOrb';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import {
  getAiStatus,
  clearAiContext,
  processAiTaskCommand,
  confirmAiTaskAction,
  getTtsStatus,
  synthesizeSpeech,
  fetchAiBriefing,
  fetchConversations,
  createTask
} from '../services/api';
import { greetings } from '../data/mockData';
import '../styles/Pages.css';

/**
 * Format model string to clean display badge without duplicate prefixes
 * e.g., 'gemini-3.5-flash-lite' -> 'Gemini 3.5-flash-lite'
 */
const formatModelBadge = (modelStr) => {
  if (!modelStr) return 'Gemini';
  const clean = modelStr.replace(/^models\//i, '').trim();
  if (/^gemini-/i.test(clean)) {
    return 'Gemini ' + clean.slice(7);
  }
  if (/^gemini\s*/i.test(clean)) {
    return clean;
  }
  return `Gemini ${clean}`;
};

export default function VoiceAssistantView({
  currentLanguage = 'en',
  voiceState = 'idle',
  onVoiceStateChange
}) {
  const [selectedLanguage, setSelectedLanguage] = useState(null);
  const activeLanguage = selectedLanguage || currentLanguage;
  const [activeMode, setActiveMode] = useState('live'); // 'live' | 'simulation'
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [micSensitivity, setMicSensitivity] = useState(85);

  // Gemini AI Chat State
  const [conversationId, setConversationId] = useState(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState(null);
  const [aiError, setAiError] = useState(null);
  const [chatHistory, setChatHistory] = useState([]);
  const [typedMessage, setTypedMessage] = useState('');
  const [aiStatus, setAiStatus] = useState(null);
  const [lastSubmittedText, setLastSubmittedText] = useState('');

  // Google Cloud TTS State for Gujarati audio
  const [cloudTtsStatus, setCloudTtsStatus] = useState(null);
  const [isCloudTtsLoading, setIsCloudTtsLoading] = useState(false);
  const [isCloudTtsPlaying, setIsCloudTtsPlaying] = useState(false);
  const cloudAudioRef = useRef(null);

  // AI Task Assistant State
  const [pendingAction, setPendingAction] = useState(null);
  const [isConfirmingAction, setIsConfirmingAction] = useState(false);
  const [actionSuccessNotice, setActionSuccessNotice] = useState(null);

  // AI Voice Briefing State (Phase 13.4A & 13.6 Audio)
  const [isBriefingOpen, setIsBriefingOpen] = useState(false);
  const [isBriefingLoading, setIsBriefingLoading] = useState(false);
  const [briefingData, setBriefingData] = useState(null);
  const [briefingError, setBriefingError] = useState(null);
  const [addingTaskIndices, setAddingTaskIndices] = useState({}); // { [index]: boolean }
  const [addedTaskIndices, setAddedTaskIndices] = useState({}); // { [index]: boolean }
  const [taskAddError, setTaskAddError] = useState(null);
  const [taskAddSuccess, setTaskAddSuccess] = useState(null);
  const isBriefingRequestRef = useRef(false);

  // Briefing Audio State (Phase 13.6)
  const [isBriefingAudioPlaying, setIsBriefingAudioPlaying] = useState(false);
  const [isBriefingAudioLoading, setIsBriefingAudioLoading] = useState(false);
  const [briefingAudioError, setBriefingAudioError] = useState(null);
  const [isBriefingCopied, setIsBriefingCopied] = useState(false);
  const briefingCloudAudioRef = useRef(null);

  // Guard to prevent duplicate rapid submissions
  const isSubmittingRef = useRef(false);

  const currentGreeting = greetings[activeLanguage] || greetings.en;

  // Real browser SpeechRecognition hook (STT) with active language and retry/cancel
  const {
    isSupported: isSttSupported,
    isListening,
    recognitionState,
    interimTranscript,
    finalTranscript,
    error: speechError,
    permissionStatus,
    targetLocale,
    startListening,
    stopListening,
    cancelListening,
    retryListening,
    clearTranscript
  } = useSpeechRecognition(activeLanguage);

  // Real browser SpeechSynthesis hook (TTS)
  const {
    isSupported: isTtsSupported,
    isSpeaking: isTtsSpeaking,
    speak: speakTts,
    cancel: cancelTts,
    hasVoiceForLanguage
  } = useSpeechSynthesis();

  // Fetch AI backend status on mount
  useEffect(() => {
    let isMounted = true;
    async function loadStatus() {
      const [aiRes, ttsRes, convRes] = await Promise.all([
        getAiStatus(),
        getTtsStatus(),
        fetchConversations({ limit: 1 })
      ]);
      if (isMounted) {
        if (aiRes && aiRes.success) {
          setAiStatus(aiRes.data);
        }
        if (ttsRes && ttsRes.success) {
          setCloudTtsStatus(ttsRes.data);
        }
        if (convRes && convRes.success && convRes.data && convRes.data.length > 0) {
          setConversationId(convRes.data[0].id);
        }
      }
    }
    loadStatus();
    return () => { isMounted = false; };
  }, []);

  // Cleanup audio playback on unmount
  useEffect(() => {
    return () => {
      if (cloudAudioRef.current) {
        cloudAudioRef.current.pause();
        cloudAudioRef.current = null;
      }
      if (briefingCloudAudioRef.current) {
        briefingCloudAudioRef.current.pause();
        briefingCloudAudioRef.current = null;
      }
    };
  }, []);

  const stopAllAudio = () => {
    cancelTts();
    if (cloudAudioRef.current) {
      cloudAudioRef.current.pause();
      cloudAudioRef.current = null;
    }
    if (briefingCloudAudioRef.current) {
      briefingCloudAudioRef.current.pause();
      briefingCloudAudioRef.current = null;
    }
    setIsCloudTtsPlaying(false);
    setIsCloudTtsLoading(false);
    setIsBriefingAudioPlaying(false);
    setIsBriefingAudioLoading(false);
  };

  const playGujaratiCloudAudio = async (text) => {
    if (!text || isCloudTtsLoading) return;
    stopAllAudio();
    setIsCloudTtsLoading(true);

    try {
      const res = await synthesizeSpeech({ text, language: 'gu-IN' });
      if (res && res.success && res.data?.audioContent) {
        const audio = new Audio(`data:${res.data.contentType || 'audio/mp3'};base64,${res.data.audioContent}`);
        cloudAudioRef.current = audio;
        audio.onended = () => {
          setIsCloudTtsPlaying(false);
          cloudAudioRef.current = null;
        };
        audio.onerror = () => {
          setIsCloudTtsPlaying(false);
          cloudAudioRef.current = null;
        };
        await audio.play();
        setIsCloudTtsPlaying(true);
      } else {
        console.warn('Gujarati Cloud TTS audio synthesis unavailable:', res?.error?.message);
      }
    } catch (err) {
      console.warn('Gujarati Cloud TTS playback error:', err);
    } finally {
      setIsCloudTtsLoading(false);
    }
  };

  // Determine whether audio playback is available for a given response language
  const isAudioAvailableForResponse = (lang) => {
    if (lang === 'gu') {
      return !!(cloudTtsStatus?.enabled || hasVoiceForLanguage('gu'));
    }
    return hasVoiceForLanguage(lang);
  };

  const isAudioPlaying = isTtsSpeaking || isCloudTtsPlaying || isBriefingAudioPlaying;

  // Compute actual visual orb state
  // Prioritizes: mic listening > AI thinking > TTS speaking > recognition idle
  const computedOrbState = (() => {
    if (activeMode !== 'live') return voiceState;
    if (isListening) return 'listening';
    if (isAiLoading) return 'thinking';
    if (isAudioPlaying) return 'speaking';
    return recognitionState || 'idle';
  })();

  const handleCopyText = (text) => {
    if (text) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  /**
   * Submit text to Gemini AI backend (Task Assistant or General Chat) and speak generated response
   */
  const executeAiSubmission = async (textToSubmit) => {
    const cleanText = (textToSubmit || '').trim();
    if (!cleanText || isSubmittingRef.current || isAiLoading) return;

    isSubmittingRef.current = true;

    // Interrupt any existing speech synthesis before new request
    cancelTts();

    setIsAiLoading(true);
    setAiError(null);
    setShowConfirmModal(false);
    setPendingAction(null);
    setActionSuccessNotice(null);
    setLastSubmittedText(cleanText);

    // Add user turn to local chat history
    const userTurn = {
      role: 'user',
      text: cleanText,
      language: activeLanguage,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    setChatHistory(prev => [...prev, userTurn]);

    try {
      // 1. Process via AI Task Assistant endpoint (handles both tasks & general conversation)
      let taskRes;
      try {
        taskRes = await processAiTaskCommand({
          message: cleanText,
          language: activeLanguage,
          conversationId: conversationId || undefined
        });
      } catch (networkErr) {
        setIsAiLoading(false);
        setAiError({
          code: 'NETWORK_ERROR',
          message: networkErr.message || 'Failed to reach AI service. Please check your network connection.'
        });
        return;
      }

      setIsAiLoading(false);

      if (taskRes && taskRes.success && taskRes.data) {
        const taskData = taskRes.data;
        if (taskData.conversationId) {
          setConversationId(taskData.conversationId);
        }
        const returnedModel = taskData.model || aiStatus?.model || 'gemini-3.5-flash-lite';

        // If the task action requires confirmation (Create, Update, Delete)
        if (taskData.requiresConfirmation && taskData.preview) {
          setPendingAction({
            actionId: taskData.actionId,
            actionType: taskData.actionType,
            preview: taskData.preview,
            spokenMessage: taskData.spokenMessage
          });

          const replyText = taskData.spokenMessage || 'Action preview generated. Please confirm to proceed.';
          setAiResponse({
            reply: replyText,
            language: activeLanguage,
            model: returnedModel,
            isTaskAction: true,
            intent: taskData.intent
          });

          setChatHistory(prev => [...prev, {
            role: 'model',
            text: replyText,
            language: activeLanguage,
            model: returnedModel,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }]);

          clearTranscript();
          setTypedMessage('');
          if (activeLanguage === 'gu') {
            if (cloudTtsStatus?.enabled) {
              playGujaratiCloudAudio(replyText);
            } else if (hasVoiceForLanguage('gu')) {
              speakTts(replyText, { language: 'gu' });
            }
          } else if (hasVoiceForLanguage(activeLanguage)) {
            speakTts(replyText, { language: activeLanguage });
          }
          return;
        }

        // Both GENERAL_CONVERSATION and read-only intents are answered directly by taskData.spokenMessage
        const replyText = taskData.spokenMessage || 'Request processed.';
        setAiResponse({
          reply: replyText,
          language: activeLanguage,
          model: returnedModel,
          intent: taskData.intent,
          taskItems: taskData.data?.tasks || null,
          taskStats: taskData.data?.stats || null,
          orderData: taskData.data?.order || null
        });

        setChatHistory(prev => [...prev, {
          role: 'model',
          text: replyText,
          language: activeLanguage,
          model: returnedModel,
          intent: taskData.intent,
          orderData: taskData.data?.order || null,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }]);

        clearTranscript();
        setTypedMessage('');
        if (activeLanguage === 'gu') {
          if (cloudTtsStatus?.enabled) {
            playGujaratiCloudAudio(replyText);
          } else if (hasVoiceForLanguage('gu')) {
            speakTts(replyText, { language: 'gu' });
          }
        } else if (hasVoiceForLanguage(activeLanguage)) {
          speakTts(replyText, { language: activeLanguage });
        }
        return;
      }

      // If taskRes returned an error (e.g. QUOTA_EXCEEDED 429, unauthorized, etc.)
      if (taskRes && !taskRes.success) {
        const err = taskRes.error || {
          code: 'AI_ERROR',
          message: 'An error occurred while processing your AI request.'
        };
        setAiError(err);
        return;
      }

      // Unexpected empty response
      setAiError({
        code: 'EMPTY_RESPONSE',
        message: 'No response received from the AI service.'
      });
    } finally {
      isSubmittingRef.current = false;
    }
  };

  /**
   * Handle confirmation or cancellation of pending task action
   */
  const handleConfirmAction = async (confirmed) => {
    if (!pendingAction || isConfirmingAction) return;

    cancelTts();
    setIsConfirmingAction(true);

    try {
      const res = await confirmAiTaskAction({
        actionId: pendingAction.actionId,
        confirmed
      });

      setIsConfirmingAction(false);

      if (res && res.success && res.data) {
        const spoken = res.data.spokenMessage || (confirmed ? 'Action executed successfully.' : 'Action cancelled.');
        setActionSuccessNotice({
          executed: res.data.executed,
          message: spoken
        });

        setChatHistory(prev => [...prev, {
          role: 'model',
          text: spoken,
          language: currentLanguage,
          model: res.data?.model || aiStatus?.model || 'gemini-3.5-flash-lite',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }]);

        setPendingAction(null);
        if (currentLanguage === 'gu') {
          if (cloudTtsStatus?.enabled) {
            playGujaratiCloudAudio(spoken);
          } else if (hasVoiceForLanguage('gu')) {
            speakTts(spoken, { language: 'gu' });
          }
        } else if (hasVoiceForLanguage(currentLanguage)) {
          speakTts(spoken, { language: currentLanguage });
        }
      } else {
        const errMsg = res?.error?.message || 'Failed to complete action.';
        alert(errMsg);
      }
    } catch (err) {
      setIsConfirmingAction(false);
      alert(err.message || 'Error processing confirmation');
    }
  };

  /**
   * Reset the current conversation session
   */
  const handleResetSession = async () => {
    stopAllAudio();
    if (conversationId) {
      await clearAiContext(conversationId);
    }
    setConversationId(null);
    setChatHistory([]);
    setAiResponse(null);
    setAiError(null);
    setBriefingData(null);
    setBriefingError(null);
    setIsBriefingOpen(false);
    setAddingTaskIndices({});
    setAddedTaskIndices({});
    setTaskAddError(null);
    setTaskAddSuccess(null);
    clearTranscript();
    setTypedMessage('');
  };

  /**
   * Request AI Executive Briefing from persisted conversation history (Phase 13.4A)
   */
  const handleGenerateBriefing = async () => {
    if (isBriefingRequestRef.current || isBriefingLoading) return;

    isBriefingRequestRef.current = true;
    setIsBriefingLoading(true);
    setBriefingError(null);
    setIsBriefingOpen(true);
    setTaskAddError(null);
    setTaskAddSuccess(null);

    try {
      const res = await fetchAiBriefing({
        conversationId: conversationId || undefined,
        language: activeLanguage
      });

      if (res && res.success && res.data) {
        setBriefingData(res.data);
        if (res.data.conversationId) {
          setConversationId(res.data.conversationId);
        }
      } else {
        const errCode = res?.error?.code || 'BRIEFING_ERROR';
        let userMsg = res?.error?.message || 'Failed to generate voice briefing.';

        if (errCode === 'INSUFFICIENT_CONVERSATION_HISTORY') {
          userMsg = activeLanguage === 'hi'
            ? 'संक्षिप्त विवरण बनाने के लिए पर्याप्त बातचीत इतिहास नहीं है। कृपया कम से कम 2 संदेश भेजें।'
            : activeLanguage === 'gu'
            ? 'સંક્ષિપ્ત સારાંશ માટે પૂરતો વાતચીત ઇતિહાસ નથી. કૃપા કરીને ઓછામાં ઓછા 2 સંદેશાઓ આપો.'
            : 'Insufficient conversation history. At least 2 turns are required to extract a briefing.';
        } else if (errCode === 'QUOTA_EXCEEDED') {
          userMsg = activeLanguage === 'hi'
            ? 'दैनिक कोटा समाप्त हो गया है। कृपया कुछ समय बाद पुनः प्रयास करें।'
            : activeLanguage === 'gu'
            ? 'દૈનિક ક્વોટા પૂર્ણ થઈ ગયો છે. કૃપા કરીને થોડીવાર પછી ફરી પ્રયાસ કરો.'
            : 'Gemini daily quota exceeded. Please wait for the quota to reset.';
        }

        setBriefingError({
          code: errCode,
          message: userMsg
        });
      }
    } catch (err) {
      setBriefingError({
        code: 'NETWORK_ERROR',
        message: err.message || 'Network error while generating briefing.'
      });
    } finally {
      setIsBriefingLoading(false);
      isBriefingRequestRef.current = false;
    }
  };

  /**
   * Add a proposed action item to the user's tasks database with user confirmation
   */
  const handleAddActionItem = async (item, itemIndex) => {
    if (!item || addingTaskIndices[itemIndex] || addedTaskIndices[itemIndex]) return;

    setAddingTaskIndices(prev => ({ ...prev, [itemIndex]: true }));
    setTaskAddError(null);
    setTaskAddSuccess(null);

    try {
      const res = await createTask({
        title: item.title,
        description: item.description || '',
        priority: item.priority || 'medium',
        status: 'pending',
        dueAt: item.due_date || null
      });

      if (res && res.success) {
        setAddedTaskIndices(prev => ({ ...prev, [itemIndex]: true }));
        setTaskAddSuccess(
          activeLanguage === 'hi'
            ? `कार्य "${item.title.substring(0, 30)}" सफलतापूर्वक जोड़ा गया!`
            : activeLanguage === 'gu'
            ? `કાર્ય "${item.title.substring(0, 30)}" સફળતાપૂર્વક ઉમેરાયું!`
            : `Task "${item.title.substring(0, 30)}" added successfully!`
        );
        // Dispatch window event so TasksView or any listener can refresh if open
        try {
          window.dispatchEvent(new CustomEvent('vaani-task-created', { detail: res.data }));
        } catch {}
      } else {
        const msg = res?.error?.message || 'Failed to create task';
        setTaskAddError(msg);
      }
    } catch (err) {
      setTaskAddError(err.message || 'Error creating task');
    } finally {
      setAddingTaskIndices(prev => ({ ...prev, [itemIndex]: false }));
    }
  };

  /**
   * Build clean, natural speech script for reading AI Briefing aloud
   * Strictly avoids JSON, markdown symbols, or raw confidence percentages
   */
  const buildBriefingSpeechScript = (data, language) => {
    if (!data || typeof data !== 'object') return '';
    const parts = [];

    // 1. Summary
    if (data.summary && typeof data.summary === 'string' && data.summary.trim()) {
      const cleanSummary = data.summary.replace(/[*_`#]/g, '').trim();
      parts.push(cleanSummary);
    }

    // 2. Key Decisions
    if (Array.isArray(data.key_decisions) && data.key_decisions.length > 0) {
      const decisionIntro = language === 'hi'
        ? 'मुख्य निर्णय:'
        : language === 'gu'
        ? 'મુખ્ય નિર્ણયો:'
        : 'Key decisions:';
      const cleanDecisions = data.key_decisions
        .filter(d => typeof d === 'string' && d.trim())
        .map(d => d.replace(/[*_`#]/g, '').trim())
        .join('. ');
      if (cleanDecisions) {
        parts.push(`${decisionIntro} ${cleanDecisions}`);
      }
    }

    // 3. Short Action Items Overview
    if (Array.isArray(data.action_items) && data.action_items.length > 0) {
      const validItems = data.action_items.filter(i => i && typeof i.title === 'string' && i.title.trim());
      if (validItems.length > 0) {
        const actionIntro = language === 'hi'
          ? `सुझाए गए कार्य: ${validItems.length} कार्य पहचाने गए।`
          : language === 'gu'
          ? `સૂચવેલા કાર્યો: ${validItems.length} કાર્યો ઓળખાયા.`
          : `Action items: ${validItems.length} tasks identified.`;
        const taskTitles = validItems.map(i => i.title.replace(/[*_`#]/g, '').trim()).join(', ');
        parts.push(`${actionIntro} ${taskTitles}`);
      }
    }

    return parts.join('\n\n');
  };

  /**
   * Stop Briefing Audio playback
   */
  const handleStopBriefingAudio = () => {
    cancelTts();
    if (briefingCloudAudioRef.current) {
      briefingCloudAudioRef.current.pause();
      briefingCloudAudioRef.current = null;
    }
    setIsBriefingAudioPlaying(false);
    setIsBriefingAudioLoading(false);
  };

  /**
   * Play Briefing Audio with multilingual routing (EN/HI -> Web Speech, GU -> Cloud TTS / browser fallback)
   */
  const handlePlayBriefingAudio = async () => {
    if (!briefingData || isBriefingAudioLoading) return;

    // If already playing, stop
    if (isBriefingAudioPlaying) {
      handleStopBriefingAudio();
      return;
    }

    // Mutual exclusion: stop all existing audio & cancel microphone listening
    stopAllAudio();
    if (isListening) {
      cancelListening();
    }
    setBriefingAudioError(null);

    const script = buildBriefingSpeechScript(briefingData, activeLanguage);
    if (!script.trim()) return;

    // Routing for Gujarati
    if (activeLanguage === 'gu') {
      if (cloudTtsStatus?.enabled) {
        setIsBriefingAudioLoading(true);
        try {
          const res = await synthesizeSpeech({ text: script, language: 'gu-IN' });
          if (res && res.success && res.data?.audioContent) {
            const audio = new Audio(`data:${res.data.contentType || 'audio/mp3'};base64,${res.data.audioContent}`);
            briefingCloudAudioRef.current = audio;
            audio.onended = () => {
              setIsBriefingAudioPlaying(false);
              briefingCloudAudioRef.current = null;
            };
            audio.onerror = () => {
              setIsBriefingAudioPlaying(false);
              briefingCloudAudioRef.current = null;
              setBriefingAudioError('Gujarati audio playback failed.');
            };
            await audio.play();
            setIsBriefingAudioPlaying(true);
          } else {
            // Check browser voice fallback
            if (hasVoiceForLanguage('gu')) {
              speakTts(script, {
                language: 'gu',
                onStart: () => setIsBriefingAudioPlaying(true),
                onEnd: () => setIsBriefingAudioPlaying(false),
                onError: () => {
                  setIsBriefingAudioPlaying(false);
                  setBriefingAudioError('Audio playback failed.');
                }
              });
            } else {
              setBriefingAudioError(
                'Gujarati voice playback is unavailable on this device/browser. The written briefing remains fully accessible.'
              );
            }
          }
        } catch (err) {
          if (hasVoiceForLanguage('gu')) {
            speakTts(script, {
              language: 'gu',
              onStart: () => setIsBriefingAudioPlaying(true),
              onEnd: () => setIsBriefingAudioPlaying(false),
              onError: () => {
                setIsBriefingAudioPlaying(false);
                setBriefingAudioError('Audio playback failed.');
              }
            });
          } else {
            setBriefingAudioError(err.message || 'Gujarati audio synthesis failed.');
          }
        } finally {
          setIsBriefingAudioLoading(false);
        }
      } else if (hasVoiceForLanguage('gu')) {
        speakTts(script, {
          language: 'gu',
          onStart: () => setIsBriefingAudioPlaying(true),
          onEnd: () => setIsBriefingAudioPlaying(false),
          onError: () => {
            setIsBriefingAudioPlaying(false);
            setBriefingAudioError('Audio playback failed.');
          }
        });
      } else {
        setBriefingAudioError(
          'Gujarati voice playback is unavailable on this device/browser. The written briefing remains fully accessible.'
        );
      }
      return;
    }

    // Routing for English and Hindi (Web Speech API)
    if (!hasVoiceForLanguage(activeLanguage) && activeLanguage !== 'en') {
      setBriefingAudioError(`Voice playback unavailable for ${activeLanguage.toUpperCase()} on this device/browser.`);
      return;
    }

    speakTts(script, {
      language: activeLanguage,
      onStart: () => setIsBriefingAudioPlaying(true),
      onEnd: () => setIsBriefingAudioPlaying(false),
      onError: () => {
        setIsBriefingAudioPlaying(false);
        setBriefingAudioError('Audio playback failed.');
      }
    });
  };

  /**
   * Copy Executive Briefing text to clipboard
   */
  const handleCopyBriefingText = () => {
    if (!briefingData) return;
    const lines = [
      '=== VAANI AI SMART CALL & CONVERSATION SUMMARY ===',
      `Language: ${(activeLanguage || 'en').toUpperCase()}`,
      `Date: ${new Date().toLocaleString()}`,
      'Source: Session Conversation Transcript (Simulated Telephony Integration)',
      '',
      'SUMMARY:',
      briefingData.summary || 'No summary available.',
      ''
    ];

    if (briefingData.key_decisions && briefingData.key_decisions.length > 0) {
      lines.push('KEY DECISIONS:');
      briefingData.key_decisions.forEach((dec, idx) => {
        lines.push(`${idx + 1}. ${dec}`);
      });
      lines.push('');
    }

    if (briefingData.action_items && briefingData.action_items.length > 0) {
      lines.push('SUGGESTED ACTION ITEMS:');
      briefingData.action_items.forEach((item, idx) => {
        lines.push(`${idx + 1}. ${item.title} [Priority: ${item.priority}]`);
        if (item.description) lines.push(`   Context: ${item.description}`);
      });
      lines.push('');
    }

    lines.push('Disclaimer: Generated from session transcripts. Real-world external telephony calls are simulated.');

    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setIsBriefingCopied(true);
      setTimeout(() => setIsBriefingCopied(false), 2500);
    }).catch(() => {});
  };

  /**
   * Download Executive Briefing as .txt file
   */
  const handleDownloadBriefingTxt = () => {
    if (!briefingData) return;
    const lines = [
      '=== VAANI AI SMART CALL & CONVERSATION SUMMARY ===',
      `Language: ${(activeLanguage || 'en').toUpperCase()}`,
      `Date: ${new Date().toLocaleString()}`,
      'Source: Session Conversation Transcript (Simulated Telephony Integration)',
      '',
      'SUMMARY:',
      briefingData.summary || 'No summary available.',
      ''
    ];

    if (briefingData.key_decisions && briefingData.key_decisions.length > 0) {
      lines.push('KEY DECISIONS:');
      briefingData.key_decisions.forEach((dec, idx) => {
        lines.push(`${idx + 1}. ${dec}`);
      });
      lines.push('');
    }

    if (briefingData.action_items && briefingData.action_items.length > 0) {
      lines.push('SUGGESTED ACTION ITEMS:');
      briefingData.action_items.forEach((item, idx) => {
        lines.push(`${idx + 1}. ${item.title} [Priority: ${item.priority}]`);
        if (item.description) lines.push(`   Context: ${item.description}`);
      });
      lines.push('');
    }

    lines.push('Disclaimer: Generated from session transcripts. Real-world external telephony calls are simulated.');

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Vaani_Briefing_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Trilingual dictionary for Voice Briefing Card
  const briefingLabels = {
    en: {
      btnGenerate: 'Generate Briefing',
      title: 'Executive Voice Briefing',
      summary: 'Conversation Summary',
      decisions: 'Key Decisions',
      suggestedTasks: 'Suggested Action Items',
      btnAddTask: 'Add to Tasks',
      btnAdded: 'Added',
      btnRetry: 'Retry Briefing',
      btnCopy: 'Copy Text',
      btnCopied: 'Copied!',
      btnDownloadTxt: 'Download TXT',
      noActionItems: 'No actionable commitments identified in this conversation.',
      confidence: 'Confidence',
      btnListen: 'Listen to Briefing',
      btnStopAudio: 'Stop Audio',
      btnPause: 'Pause',
      btnResume: 'Resume',
      audioUnavailable: 'Audio unavailable on this device',
      audioFailed: 'Audio playback failed'
    },
    hi: {
      btnGenerate: 'संक्षिप्त विवरण बनाएं',
      title: 'कार्यकारी आवाज ब्रीफिंग',
      summary: 'बातचीत का सारांश',
      decisions: 'प्रमुख निर्णय',
      suggestedTasks: 'सुझाए गए कार्य',
      btnAddTask: 'कार्य जोड़ें',
      btnAdded: 'जोड़ा गया',
      btnRetry: 'पुनः प्रयास करें',
      btnCopy: 'कॉपी करें',
      btnCopied: 'कॉपी हुआ!',
      btnDownloadTxt: 'डाउनलोड TXT',
      noActionItems: 'इस बातचीत में कोई कार्रवाई योग्य प्रतिबद्धता नहीं मिली।',
      confidence: 'सटीकता',
      btnListen: 'ब्रीफिंग सुनें',
      btnStopAudio: 'आवाज रोकें',
      btnPause: 'रोकें',
      btnResume: 'जारी रखें',
      audioUnavailable: 'इस डिवाइस पर ऑडियो उपलब्ध नहीं है',
      audioFailed: 'ऑडियो प्लेबैक विफल रहा'
    },
    gu: {
      btnGenerate: 'સારાંશ બનાવો',
      title: 'એક્ઝિક્યુટિવ વૉઇસ બ્રીફિંગ',
      summary: 'વાતચીતનો સારાંશ',
      decisions: 'મુખ્ય નિર્ણયો',
      suggestedTasks: 'સૂચવેલા કાર્યો',
      btnAddTask: 'કાર્ય ઉમેરો',
      btnAdded: 'ઉમેરાયું',
      btnRetry: 'ફરી પ્રયાસ કરો',
      btnCopy: 'કોપી કરો',
      btnCopied: 'કોપી થઈ ગયું!',
      btnDownloadTxt: 'ડાઉનલોડ TXT',
      noActionItems: 'આ વાતચીતમાં કોઈ કાર્યક્ષમ પ્રતિબદ્ધતા મળી નથી.',
      confidence: 'વિશ્વાસ',
      btnListen: 'બ્રીફિંગ સાંભળો',
      btnStopAudio: 'અવાજ બંધ કરો',
      btnPause: 'અટકાવો',
      btnResume: 'ચાલુ રાખો',
      audioUnavailable: 'આ ઉપકરણ પર ઑડિઓ અનુપલબ્ધ છે',
      audioFailed: 'ઑડિઓ પ્લેબેક નિષ્ફળ ગયું'
    }
  }[activeLanguage] || {
    btnGenerate: 'Generate Briefing',
    title: 'Executive Voice Briefing',
    summary: 'Conversation Summary',
    decisions: 'Key Decisions',
    suggestedTasks: 'Suggested Action Items',
    btnAddTask: 'Add to Tasks',
    btnAdded: 'Added',
    btnRetry: 'Retry Briefing',
    btnCopy: 'Copy Text',
    btnCopied: 'Copied!',
    btnDownloadTxt: 'Download TXT',
    noActionItems: 'No actionable commitments identified in this conversation.',
    confidence: 'Confidence',
    btnListen: 'Listen to Briefing',
    btnStopAudio: 'Stop Audio',
    btnPause: 'Pause',
    btnResume: 'Resume',
    audioUnavailable: 'Audio unavailable on this device',
    audioFailed: 'Audio playback failed'
  };

  const starterPrompts = [
    { text: "Remind me to complete my DBMS assignment tomorrow", lang: "EN", trigger: "listening" },
    { text: "कल सुबह 10 बजे प्रेजेंटेशन का हाई प्रायोरिटी टास्क बनाओ", lang: "HI", trigger: "listening" },
    { text: "બધા પેન્ડિંગ કાર્યો બતાવો અને સારાંશ આપો", lang: "GU", trigger: "listening" },
    { text: "Show my task statistics and completed items", lang: "EN", trigger: "listening" }
  ];

  const hasVoiceForAiResponse = Boolean(aiResponse && hasVoiceForLanguage && hasVoiceForLanguage(aiResponse.language));

  return (
    <motion.div
      className="page-view-container"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* Header with Mode Toggle & Gemini Status */}
      <div className="page-header-row">
        <div className="page-title-wrap">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 className="page-main-heading">Voice Assistant Studio</h2>
            {activeMode === 'live' && (
              <span
                className={`ai-engine-badge ${aiStatus?.configured ? 'engine-active' : 'engine-warning'}`}
                title={aiStatus?.configured ? `Gemini API Active (${aiStatus.model})` : 'Set GEMINI_API_KEY in backend/.env'}
              >
                <Sparkles size={11} />
                <span>{aiStatus?.configured ? `Gemini Active (${aiStatus.model})` : 'Gemini Key Needed'}</span>
              </span>
            )}
          </div>
          <p className="page-description">
            Bi-directional Voice AI: Live microphone input & spoken neural TTS responses in Indic languages.
          </p>
        </div>

        <div className="page-actions-wrap">
          <div className="mode-toggle-pill-group" role="tablist" aria-label="Speech Studio Mode">
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'live'}
              className={`mode-toggle-btn ${activeMode === 'live' ? 'active' : ''}`}
              onClick={() => {
                cancelTts();
                setActiveMode('live');
              }}
            >
              <Mic size={13} style={{ display: 'inline', marginRight: 4 }} />
              Live AI & Microphone
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'simulation'}
              className={`mode-toggle-btn ${activeMode === 'simulation' ? 'active' : ''}`}
              onClick={() => {
                cancelTts();
                if (isListening) stopListening();
                setActiveMode('simulation');
              }}
            >
              <Radio size={13} style={{ display: 'inline', marginRight: 4 }} />
              Simulation Studio
            </button>
          </div>
        </div>
      </div>

      {/* Notice Banner */}
      <div className="demo-banner-strip">
        <span>
          ⚡ <strong>{activeMode === 'live' ? 'Real Gemini AI & Live Voice Synthesis:' : 'Simulation Studio Mode:'}</strong>{' '}
          {activeMode === 'live'
            ? `Microphone recognition (${targetLocale}) sends verified text to ${formatModelBadge(aiStatus?.model || 'gemini-3.5-flash-lite')} and speaks replies via Web Speech API. Real-world actions and carrier calls are simulated demo boundaries.`
            : 'Pre-scripted acoustic pipeline demonstration. No microphone recording or external AI API calls.'
          }
        </span>
      </div>

      {/* Main Studio 2-Column Layout */}
      <div className="assistant-studio-layout">
        {/* Left Column: Voice Orb Stage */}
        <div className="glass-panel assistant-stage-card">
          <div className="hero-bg-glow" aria-hidden="true" />

          <VoiceOrb
            currentState={computedOrbState}
            onStateChange={onVoiceStateChange}
            currentLanguage={activeLanguage}
            labels={currentGreeting}
            isLarge={true}
            isRealMicMode={activeMode === 'live'}
            isActuallyListening={isListening}
            isActuallySpeaking={isTtsSpeaking}
            onStartListening={() => {
              cancelTts();
              startListening();
            }}
            onStopListening={stopListening}
            onStopSpeaking={cancelTts}
            onClearTranscript={() => {
              cancelTts();
              clearTranscript();
            }}
            realInterimText={interimTranscript}
            realFinalText={finalTranscript || typedMessage}
            realMicError={speechError}
          />
        </div>

        {/* Right Column: Live Gemini Interaction / Transcript Inspector */}
        <div className="glass-panel studio-side-card">
          {activeMode === 'live' ? (
            <div className="transcript-section">
              <div className="stt-card-header">
                <div>
                  <h3 className="settings-group-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Bot size={18} className="gradient-text" aria-hidden="true" /> Gemini Voice Hub
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Language:
                    </span>
                    <div className="lang-filter-pills" role="tablist" aria-label="Select voice language">
                      {[
                        { id: 'en', label: 'English (en-IN)' },
                        { id: 'hi', label: 'हिन्दी (hi-IN)' },
                        { id: 'gu', label: 'ગુજરાતી (gu-IN)' }
                      ].map(l => (
                        <button
                          key={l.id}
                          type="button"
                          className={`filter-pill ${activeLanguage === l.id ? 'active' : ''}`}
                          style={{ fontSize: '11px', padding: '2px 8px' }}
                          onClick={() => {
                            cancelTts();
                            if (isListening) cancelListening();
                            setSelectedLanguage(l.id);
                          }}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="stt-badges-row">
                  <span className="locale-badge" title="Active Recognition BCP-47 Locale">
                    {targetLocale}
                  </span>
                  <span className={`perm-pill perm-${permissionStatus}`} title="Microphone permission state">
                    Mic: {permissionStatus}
                  </span>
                  {chatHistory.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="btn-tiny"
                        onClick={handleGenerateBriefing}
                        disabled={isBriefingLoading}
                        title={briefingLabels.btnGenerate}
                        aria-label={briefingLabels.btnGenerate}
                        style={{
                          background: isBriefingLoading ? 'rgba(99, 102, 241, 0.2)' : 'rgba(99, 102, 241, 0.12)',
                          border: '1px solid rgba(99, 102, 241, 0.35)',
                          color: '#A5B4FC',
                          borderRadius: '20px',
                          padding: '4px 12px',
                          cursor: isBriefingLoading ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '0.75rem',
                          fontWeight: 500,
                          lineHeight: 1,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {isBriefingLoading ? (
                          <RefreshCw size={12} className="spin-icon" />
                        ) : (
                          <Sparkles size={12} color="#818CF8" />
                        )}
                        <span>
                          {isBriefingLoading ? 'Briefing...' : briefingLabels.btnGenerate}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="btn-tiny"
                        onClick={handleResetSession}
                        title="Reset conversation context"
                        aria-label="Reset conversation context"
                        style={{
                          background: 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          color: 'var(--text-secondary, #94A3B8)',
                          borderRadius: '20px',
                          padding: '4px 12px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '0.75rem',
                          fontWeight: 500,
                          lineHeight: 1,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <RotateCcw size={12} />
                        <span>New Chat</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Speech Controls Bar */}
              <div className="stt-controls-bar">
                {!isListening ? (
                  <button
                    type="button"
                    className="btn-stt-control btn-stt-start"
                    onClick={() => {
                      cancelTts();
                      startListening();
                    }}
                    disabled={!isSttSupported || isAiLoading}
                    aria-label="Start Listening through microphone"
                  >
                    <Mic size={15} />
                    <span>Start Listening</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn-stt-control btn-stt-stop"
                      onClick={stopListening}
                      aria-label="Stop Listening"
                    >
                      <Square size={14} fill="currentColor" />
                      <span>Stop Listening</span>
                    </button>

                    <button
                      type="button"
                      className="btn-stt-control"
                      onClick={cancelListening}
                      title="Cancel recognition without submitting"
                      aria-label="Cancel recognition without submitting"
                      style={{ borderColor: 'rgba(239, 68, 68, 0.4)', color: '#F87171' }}
                    >
                      <X size={14} />
                      <span>Cancel</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className="btn-stt-control btn-stt-clear"
                  onClick={() => {
                    cancelTts();
                    clearTranscript();
                    setTypedMessage('');
                  }}
                  disabled={!interimTranscript && !finalTranscript && !typedMessage}
                  aria-label="Clear Transcript"
                >
                  <Trash2 size={14} />
                  <span>Clear</span>
                </button>

                {finalTranscript && (
                  <button
                    type="button"
                    className="btn-stt-control btn-stt-clear"
                    onClick={() => handleCopyText(finalTranscript)}
                    aria-label="Copy recognized transcript to clipboard"
                  >
                    {copied ? <Check size={14} color="#6EE7B7" /> : <Copy size={14} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                )}

                {isTtsSpeaking && (
                  <button
                    type="button"
                    className="btn-stt-control btn-stt-stop"
                    onClick={cancelTts}
                    title="Stop speaking audio response"
                    aria-label="Stop speaking audio response"
                  >
                    <VolumeX size={14} />
                    <span>Stop Voice</span>
                  </button>
                )}
              </div>

              {/* Microphone Error Notification & Retry Action */}
              {speechError && (
                <div
                  className="ai-error-banner"
                  style={{ margin: '8px 0', padding: '10px 14px', borderRadius: '8px' }}
                >
                  <div className="ai-error-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <AlertTriangle size={15} color="#F87171" />
                      <span style={{ fontWeight: 600, fontSize: '0.85rem', color: '#F87171' }}>
                        Microphone: {speechError.type || 'Error'}
                      </span>
                    </div>
                    {speechError.canRetry && (
                      <button
                        type="button"
                        onClick={retryListening}
                        style={{
                          background: 'rgba(239, 68, 68, 0.2)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          color: '#FECACA',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '0.75rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <RefreshCw size={11} />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                  <p className="ai-error-body" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>
                    {speechError.message}
                  </p>
                </div>
              )}

              {/* Transcripts Display */}
              {/* 1. Confirmed Speech or Typed Input */}
              <div className="transcript-box">
                <div className="transcript-box-header">
                  <span>CONFIRMED INPUT (READY FOR GEMINI)</span>
                  {(finalTranscript || typedMessage) && <span>{(finalTranscript || typedMessage).length} chars</span>}
                </div>
                <div className="transcript-text">
                  {finalTranscript ? (
                    finalTranscript
                  ) : typedMessage ? (
                    typedMessage
                  ) : (
                    <span className="transcript-empty-placeholder">
                      {isListening
                        ? `Listening in ${targetLocale}... Speak clearly into your mic.`
                        : 'Speak with "Start Listening" above, or type in the input bar below.'}
                    </span>
                  )}
                </div>
              </div>

              {/* 2. Interim Stream Transcript */}
              {isListening && (
                <div className="transcript-box" style={{ background: 'rgba(6, 182, 212, 0.05)', borderColor: 'rgba(6, 182, 212, 0.2)' }}>
                  <div className="transcript-box-header">
                    <span style={{ color: '#67E8F9' }}>LIVE INTERIM STREAM</span>
                    <span className="badge-cyan badge-tiny">Live</span>
                  </div>
                  <div className="transcript-interim-text">
                    {interimTranscript || 'Streaming live phonemes...'}
                  </div>
                </div>
              )}

              {/* Manual Typed Input Bar for Testing */}
              <div className="ai-text-input-wrap">
                <input
                  type="text"
                  className="ai-text-input"
                  placeholder={`Type in ${currentLanguage.toUpperCase()}, Hinglish or Gujarati to test without mic...`}
                  value={typedMessage}
                  onChange={(e) => {
                    cancelTts();
                    setTypedMessage(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && (typedMessage.trim() || finalTranscript.trim()) && !isAiLoading) {
                      setShowConfirmModal(true);
                    }
                  }}
                  disabled={isAiLoading}
                />
              </div>

              {/* 3. Gemini Submission & Action Bar */}
              <div className="stt-submit-box">
                {!showConfirmModal ? (
                  <button
                    type="button"
                    className="btn-submit-backend btn-submit-gemini"
                    disabled={(!finalTranscript.trim() && !typedMessage.trim()) || isAiLoading}
                    onClick={() => {
                      cancelTts();
                      setShowConfirmModal(true);
                    }}
                    aria-label="Review and send speech or prompt to Gemini AI"
                  >
                    {isAiLoading ? (
                      <>
                        <RefreshCw size={15} className="spin-icon" />
                        <span>Gemini AI is Thinking...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={15} />
                        <span>Ask Vaani AI ({formatModelBadge(aiStatus?.model || 'gemini-3.5-flash-lite')})</span>
                      </>
                    )}
                  </button>
                ) : (
                  /* Confirmation Card before submission */
                  <div className="stt-confirm-dialog" role="dialog" aria-label="Confirm Gemini AI submission">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#FCD34D', fontSize: '13px', fontWeight: 700 }}>
                      <AlertTriangle size={16} /> Review Transcript Before AI Generation
                    </div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Submit this prompt to Gemini in <strong>{currentLanguage.toUpperCase()} ({targetLocale})</strong>?
                    </p>
                    <div className="confirm-text-preview">
                      "{finalTranscript || typedMessage}"
                    </div>
                    <div className="confirm-btn-row">
                      <button
                        type="button"
                        className="btn-confirm-yes"
                        onClick={() => executeAiSubmission(finalTranscript || typedMessage)}
                        disabled={isAiLoading}
                      >
                        {isAiLoading ? 'Sending...' : 'Confirm & Generate Response'}
                      </button>
                      <button
                        type="button"
                        className="btn-confirm-cancel"
                        onClick={() => setShowConfirmModal(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Gemini AI Error Card with Setup Guide */}
                <AnimatePresence>
                  {aiError && (
                    <motion.div
                      className="ai-error-banner"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                    >
                      <div className="ai-error-header">
                        <AlertTriangle size={16} color="#F87171" />
                        <span style={{ fontWeight: 700, color: '#F87171' }}>
                          AI Generation Error ({aiError.code || 'ERROR'})
                        </span>
                      </div>
                      <p className="ai-error-body">{aiError.message}</p>

                      {aiError.code === 'MISSING_API_KEY' && (
                        <div className="ai-setup-instruction">
                          <Info size={14} color="#60A5FA" />
                          <span>
                            To activate real Gemini generation: open <code>backend/.env</code> and add:
                            <br />
                            <strong>GEMINI_API_KEY=AIzaSy...</strong>
                          </span>
                        </div>
                      )}

                      {aiError.code === 'QUOTA_EXCEEDED' && (
                        <div className="ai-setup-instruction" style={{ borderColor: 'rgba(245, 158, 11, 0.4)', background: 'rgba(245, 158, 11, 0.1)' }}>
                          <Info size={14} color="#FBBF24" />
                          <span>
                            <strong>Daily Quota Limit Reached:</strong> The free tier daily request limit for Google Gemini has been reached. Please wait for the daily quota to reset before making more requests.
                          </span>
                        </div>
                      )}

                      {lastSubmittedText && aiError.code !== 'QUOTA_EXCEEDED' && (
                        <button
                          type="button"
                          className="btn-retry-ai"
                          onClick={() => executeAiSubmission(lastSubmittedText)}
                          disabled={isAiLoading}
                        >
                          <RefreshCw size={13} />
                          <span>Retry Generation</span>
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Action Success Notification */}
                <AnimatePresence>
                  {actionSuccessNotice && (
                    <motion.div
                      className="ai-success-banner"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      style={{
                        padding: '12px 16px',
                        borderRadius: '10px',
                        background: actionSuccessNotice.executed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(148, 163, 184, 0.15)',
                        border: actionSuccessNotice.executed ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(148, 163, 184, 0.3)',
                        color: actionSuccessNotice.executed ? '#6EE7B7' : '#CBD5E1',
                        marginBottom: '12px',
                        fontSize: '0.9rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}
                    >
                      <Check size={16} color={actionSuccessNotice.executed ? '#10B981' : '#94A3B8'} />
                      <span>{actionSuccessNotice.message}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* AI Task Assistant Action Confirmation Card */}
                <AnimatePresence>
                  {pendingAction && (
                    <motion.div
                      className="ai-action-confirm-card"
                      initial={{ opacity: 0, scale: 0.98, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.98, y: -8 }}
                      style={{
                        background: 'rgba(30, 41, 59, 0.95)',
                        border: '1px solid rgba(99, 102, 241, 0.4)',
                        borderRadius: '12px',
                        padding: '16px',
                        marginBottom: '14px',
                        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Sparkles size={16} color="#818CF8" />
                          <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#F1F5F9' }}>
                            {pendingAction.actionType === 'CREATE_TASK' && 'Task Creation Preview'}
                            {pendingAction.actionType === 'UPDATE_TASK' && 'Task Update Preview'}
                            {pendingAction.actionType === 'DELETE_TASK' && 'Task Deletion Confirmation'}
                            {pendingAction.actionType === 'BOOK_APPOINTMENT' && 'Appointment Booking Confirmation'}
                            {pendingAction.actionType === 'CREATE_TICKET' && 'Support Ticket Preview'}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.2)', color: '#A5B4FC' }}>
                          Confirmation Required
                        </span>
                      </div>

                      <div style={{ background: 'rgba(15, 23, 42, 0.6)', padding: '12px', borderRadius: '8px', marginBottom: '14px' }}>
                        {pendingAction.actionType === 'CREATE_TICKET' || pendingAction.preview?.type === 'support_ticket' ? (
                          <div>
                            <div style={{ fontWeight: 600, color: '#F8FAFC', fontSize: '1rem', marginBottom: '6px' }}>
                              🎫 {pendingAction.preview.issue}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem', marginBottom: '6px' }}>
                              <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(236, 72, 153, 0.2)', color: '#F472B6' }}>
                                Category: {(pendingAction.preview.category || 'general').toUpperCase()}
                              </span>
                              <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(234, 179, 8, 0.2)', color: '#FDE047' }}>
                                Priority: {(pendingAction.preview.priority || 'medium').toUpperCase()}
                              </span>
                            </div>
                          </div>
                        ) : pendingAction.actionType === 'BOOK_APPOINTMENT' || pendingAction.preview?.type === 'appointment' ? (
                          <div>
                            <div style={{ fontWeight: 600, color: '#F8FAFC', fontSize: '1rem', marginBottom: '6px' }}>
                              {pendingAction.preview.providerName || pendingAction.preview.provider_name || 'Medical Clinic'}
                            </div>
                            <div style={{ fontSize: '0.85rem', color: '#CBD5E1', marginBottom: '8px' }}>
                              Service: <strong>{pendingAction.preview.serviceName || pendingAction.preview.service_name || 'General Consultation'}</strong>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem', marginBottom: '6px' }}>
                              <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: '#93C5FD' }}>
                                📅 {pendingAction.preview.appointmentDate || pendingAction.preview.appointment_date}
                              </span>
                              <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(34, 197, 94, 0.2)', color: '#86EFAC' }}>
                                ⏰ {pendingAction.preview.startTime || pendingAction.preview.start_time} - {pendingAction.preview.endTime || pendingAction.preview.end_time}
                              </span>
                            </div>
                            {pendingAction.preview.notes && (
                              <div style={{ fontSize: '0.78rem', color: '#94A3B8', fontStyle: 'italic' }}>
                                Notes: {pendingAction.preview.notes}
                              </div>
                            )}
                          </div>
                        ) : (
                          <>
                            <div style={{ fontWeight: 600, color: '#F8FAFC', fontSize: '1rem', marginBottom: '6px' }}>
                              {pendingAction.preview.title || pendingAction.preview.proposedTitle}
                            </div>
                            {pendingAction.preview.description && (
                              <div style={{ fontSize: '0.85rem', color: '#94A3B8', marginBottom: '8px' }}>
                                {pendingAction.preview.description}
                              </div>
                            )}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem' }}>
                              {pendingAction.preview.priority && (
                                <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(234, 179, 8, 0.2)', color: '#FDE047' }}>
                                  Priority: {pendingAction.preview.priority.toUpperCase()}
                                </span>
                              )}
                              {pendingAction.preview.dueAt && (
                                <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: '#93C5FD' }}>
                                  Due: {new Date(pendingAction.preview.dueAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                              {pendingAction.preview.proposedStatus && (
                                <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(34, 197, 94, 0.2)', color: '#86EFAC' }}>
                                  Status: {pendingAction.preview.proposedStatus}
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          disabled={isConfirmingAction}
                          onClick={() => handleConfirmAction(false)}
                          style={{
                            padding: '8px 16px',
                            borderRadius: '8px',
                            border: '1px solid rgba(148, 163, 184, 0.3)',
                            background: 'transparent',
                            color: '#CBD5E1',
                            cursor: 'pointer',
                            fontWeight: 500
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isConfirmingAction}
                          onClick={() => handleConfirmAction(true)}
                          style={{
                            padding: '8px 18px',
                            borderRadius: '8px',
                            border: 'none',
                            background: pendingAction.actionType === 'DELETE_TASK'
                              ? 'linear-gradient(135deg, #EF4444, #DC2626)'
                              : 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                            color: '#FFFFFF',
                            cursor: 'pointer',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          {isConfirmingAction ? <RefreshCw size={14} className="spin" /> : <Check size={14} />}
                          <span>
                            {pendingAction.actionType === 'CREATE_TASK' && 'Confirm & Create'}
                            {pendingAction.actionType === 'UPDATE_TASK' && 'Confirm Changes'}
                            {pendingAction.actionType === 'DELETE_TASK' && 'Confirm Delete'}
                            {pendingAction.actionType === 'BOOK_APPOINTMENT' && 'Confirm & Book'}
                            {pendingAction.actionType === 'CREATE_TICKET' && 'Confirm & File Ticket'}
                          </span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Latest Gemini Response Display with Speech Playback Controls */}
                <AnimatePresence>
                  {aiResponse && (
                    <motion.div
                      className="ai-response-card"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.2 }}
                    >
                      <div className="ai-response-header">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Bot size={16} className="gradient-text" />
                          <span className="ai-model-tag">{formatModelBadge(aiResponse.model || aiStatus?.model || 'gemini-3.5-flash-lite')}</span>
                          <span className="ai-lang-pill">{aiResponse.language?.toUpperCase()}</span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {/* Live Speech Synthesis Play/Stop Button */}
                          {isAudioPlaying ? (
                            <button
                              type="button"
                              className="btn-tts-action btn-tts-stop"
                              onClick={stopAllAudio}
                              title="Stop reading response aloud"
                              aria-label="Stop reading response aloud"
                            >
                              <VolumeX size={13} color="#F87171" />
                              <span>Stop Voice</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`btn-tts-action ${isAudioAvailableForResponse(aiResponse.language) ? 'btn-tts-play' : 'btn-tts-disabled'}`}
                              onClick={() => {
                                if (aiResponse.language === 'gu') {
                                  if (cloudTtsStatus?.enabled) {
                                    playGujaratiCloudAudio(aiResponse.reply);
                                  } else if (hasVoiceForLanguage('gu')) {
                                    speakTts(aiResponse.reply, { language: 'gu' });
                                  }
                                } else if (hasVoiceForLanguage(aiResponse.language)) {
                                  speakTts(aiResponse.reply, { language: aiResponse.language });
                                }
                              }}
                              disabled={isCloudTtsLoading || !isAudioAvailableForResponse(aiResponse.language)}
                              title={
                                !isAudioAvailableForResponse(aiResponse.language)
                                  ? (aiResponse.language === 'gu'
                                      ? 'Gujarati voice playback is unavailable on this device/browser. English and Hindi voice playback are still available.'
                                      : `Voice playback unavailable for ${aiResponse.language?.toUpperCase()} on this device/browser.`)
                                  : (isCloudTtsLoading ? 'Loading audio...' : 'Listen to response aloud')
                              }
                              aria-label={
                                !isAudioAvailableForResponse(aiResponse.language)
                                  ? (aiResponse.language === 'gu'
                                      ? 'Gujarati voice playback is unavailable on this device/browser. English and Hindi voice playback are still available.'
                                      : `Voice playback unavailable for ${aiResponse.language?.toUpperCase()} on this device/browser.`)
                                  : (isCloudTtsLoading ? 'Loading audio...' : 'Listen to response aloud')
                              }
                              style={!isAudioAvailableForResponse(aiResponse.language) ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}
                            >
                              {isCloudTtsLoading ? (
                                <>
                                  <RefreshCw size={13} className="spin-icon" color="#6EE7B7" />
                                  <span>Synthesizing...</span>
                                </>
                              ) : isAudioAvailableForResponse(aiResponse.language) ? (
                                <>
                                  <Volume2 size={13} color="#6EE7B7" />
                                  <span>Listen</span>
                                </>
                              ) : (
                                <>
                                  <VolumeX size={13} color="var(--text-muted)" />
                                  <span>Audio Unavailable</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn-copy-reply"
                            onClick={() => handleCopyText(aiResponse.reply)}
                            title="Copy reply to clipboard"
                          >
                            {copied ? <Check size={13} color="#6EE7B7" /> : <Copy size={13} />}
                            <span>{copied ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Non-blocking notification if voice is unavailable for current response language */}
                      {!isAudioAvailableForResponse(aiResponse.language) && (
                        <div
                          className="tts-unavailable-banner"
                          role="note"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 12px',
                            margin: '8px 0',
                            borderRadius: '8px',
                            background: 'rgba(239, 68, 68, 0.08)',
                            border: '1px solid rgba(239, 68, 68, 0.22)',
                            fontSize: '12px',
                            color: '#FCA5A5',
                            lineHeight: 1.4
                          }}
                        >
                          <Info size={14} style={{ flexShrink: 0, color: '#F87171' }} />
                          <span>
                            {aiResponse.language === 'gu'
                              ? 'Gujarati voice playback is unavailable on this device/browser. English and Hindi voice playback are still available.'
                              : `Voice playback is unavailable for ${aiResponse.language?.toUpperCase()} on this device/browser.`}
                          </span>
                        </div>
                      )}

                      {/* Speaking Status Pill */}
                      {isAudioPlaying && (
                        <div className="tts-active-indicator" role="status" aria-live="polite">
                          <Volume2 size={13} className="tts-pulse-icon" />
                          <span>Speaking aloud in {aiResponse.language?.toUpperCase()} ({isCloudTtsPlaying ? 'Google Cloud TTS' : 'Web Speech Synthesis'})...</span>
                        </div>
                      )}

                      <div className="ai-response-text">
                        {aiResponse.reply}
                      </div>

                      {/* Display task items if returned by list/search */}
                      {aiResponse.taskItems && aiResponse.taskItems.length > 0 && (
                        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {aiResponse.taskItems.slice(0, 5).map(task => (
                            <div
                              key={task.id}
                              style={{
                                background: 'rgba(15, 23, 42, 0.6)',
                                border: '1px solid rgba(148, 163, 184, 0.2)',
                                borderRadius: '8px',
                                padding: '10px 14px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between'
                              }}
                            >
                              <div>
                                <span style={{ fontWeight: 600, color: '#F8FAFC', fontSize: '0.9rem' }}>{task.title}</span>
                                {task.description && (
                                  <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94A3B8' }}>{task.description}</p>
                                )}
                              </div>
                              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.75rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(99, 102, 241, 0.2)', color: '#A5B4FC' }}>
                                  {task.priority}
                                </span>
                                <span style={{ fontSize: '0.75rem', padding: '2px 6px', borderRadius: '4px', background: task.status === 'completed' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(234, 179, 8, 0.2)', color: task.status === 'completed' ? '#86EFAC' : '#FDE047' }}>
                                  {task.status}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Display order tracking info if returned by TRACK_ORDER */}
                      {aiResponse.orderData && (
                        <div style={{
                          marginTop: '12px',
                          background: 'rgba(15, 23, 42, 0.7)',
                          border: '1px solid rgba(139, 92, 246, 0.3)',
                          borderRadius: '10px',
                          padding: '12px 14px'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                            <span style={{ fontWeight: 600, color: '#F1F5F9', fontSize: '0.9rem' }}>
                              📦 {aiResponse.orderData.itemName || aiResponse.orderData.item_name || 'Package Item'}
                            </span>
                            <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(99, 102, 241, 0.2)', color: '#A5B4FC' }}>
                              {aiResponse.orderData.trackingNumber || aiResponse.orderData.tracking_number}
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '0.8rem', color: '#CBD5E1' }}>
                            <span>📍 <strong>Location:</strong> {aiResponse.orderData.currentLocation || aiResponse.orderData.current_location || 'Local Hub'}</span>
                            <span>🚚 <strong>Carrier:</strong> {aiResponse.orderData.carrier || 'Logistics'}</span>
                            <span>⏰ <strong>Status:</strong> {aiResponse.orderData.status}</span>
                            <span>📅 <strong>ETA:</strong> {aiResponse.orderData.estimatedDelivery || aiResponse.orderData.estimated_delivery || 'Scheduled'}</span>
                          </div>
                        </div>
                      )}

                      <div className="ai-response-footer">
                        <span className="ai-guardrail-notice">
                          ⚡ Spoken via Web Speech API. Real-world actions and external phone calls are simulated.
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* AI Executive Voice Briefing Card (Phase 13.4A) */}
                <AnimatePresence>
                  {isBriefingOpen && (
                    <motion.div
                      className="ai-briefing-card"
                      initial={{ opacity: 0, y: 8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      style={{
                        background: 'rgba(30, 41, 59, 0.9)',
                        border: '1px solid rgba(129, 140, 248, 0.35)',
                        borderRadius: '12px',
                        padding: '16px',
                        marginBottom: '14px',
                        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)'
                      }}
                    >
                      {/* Briefing Card Header */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Sparkles size={16} color="#818CF8" />
                          <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#F1F5F9' }}>
                            {briefingLabels.title}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {/* Audio Playback Controls (Phase 13.6) */}
                          {briefingData && !isBriefingLoading && (
                            <>
                              {isBriefingAudioPlaying ? (
                                <button
                                  type="button"
                                  className="btn-tts-action btn-tts-stop"
                                  onClick={handleStopBriefingAudio}
                                  title={briefingLabels.btnStopAudio}
                                  aria-label={briefingLabels.btnStopAudio}
                                  style={{ padding: '3px 8px', fontSize: '11px', height: '24px' }}
                                >
                                  <VolumeX size={12} color="#F87171" />
                                  <span>{briefingLabels.btnStopAudio}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn-tts-action btn-tts-play"
                                  onClick={handlePlayBriefingAudio}
                                  disabled={isBriefingAudioLoading}
                                  title={briefingLabels.btnListen}
                                  aria-label={briefingLabels.btnListen}
                                  style={{ padding: '3px 8px', fontSize: '11px', height: '24px' }}
                                >
                                  {isBriefingAudioLoading ? (
                                    <>
                                      <RefreshCw size={12} className="spin-icon" color="#6EE7B7" />
                                      <span>Loading...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Volume2 size={12} color="#6EE7B7" />
                                      <span>{briefingLabels.btnListen}</span>
                                    </>
                                  )}
                                </button>
                              )}

                              {/* Copy Briefing Text Button (Feature 7) */}
                              <button
                                type="button"
                                className="btn-tiny"
                                onClick={handleCopyBriefingText}
                                title={briefingLabels.btnCopy}
                                aria-label={briefingLabels.btnCopy}
                                style={{
                                  background: isBriefingCopied ? 'rgba(34, 197, 94, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                                  border: isBriefingCopied ? '1px solid rgba(34, 197, 94, 0.4)' : '1px solid rgba(255, 255, 255, 0.15)',
                                  color: isBriefingCopied ? '#86EFAC' : 'var(--text-secondary, #94A3B8)',
                                  borderRadius: '20px',
                                  padding: '3px 10px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '11px',
                                  height: '24px',
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {isBriefingCopied ? <Check size={11} color="#86EFAC" /> : <Copy size={11} />}
                                <span>{isBriefingCopied ? briefingLabels.btnCopied : briefingLabels.btnCopy}</span>
                              </button>

                              {/* Download Summary as TXT Button (Feature 7) */}
                              <button
                                type="button"
                                className="btn-tiny"
                                onClick={handleDownloadBriefingTxt}
                                title={briefingLabels.btnDownloadTxt}
                                aria-label={briefingLabels.btnDownloadTxt}
                                style={{
                                  background: 'rgba(255, 255, 255, 0.05)',
                                  border: '1px solid rgba(255, 255, 255, 0.15)',
                                  color: 'var(--text-secondary, #94A3B8)',
                                  borderRadius: '20px',
                                  padding: '3px 10px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '11px',
                                  height: '24px',
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                <Download size={11} />
                                <span>{briefingLabels.btnDownloadTxt}</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            className="btn-tiny"
                            onClick={handleGenerateBriefing}
                            disabled={isBriefingLoading}
                            title={briefingLabels.btnRetry}
                            aria-label={briefingLabels.btnRetry}
                            style={{
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid rgba(255, 255, 255, 0.15)',
                              color: 'var(--text-secondary, #94A3B8)',
                              borderRadius: '20px',
                              padding: '3px 10px',
                              cursor: isBriefingLoading ? 'not-allowed' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '11px',
                              height: '24px',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            <RefreshCw size={11} className={isBriefingLoading ? 'spin-icon' : ''} />
                            <span>
                              {isBriefingLoading ? 'Loading...' : briefingLabels.btnRetry}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="btn-glass-icon"
                            onClick={() => {
                              handleStopBriefingAudio();
                              setIsBriefingOpen(false);
                            }}
                            title="Close Briefing"
                            aria-label="Close Briefing"
                            style={{ width: '24px', height: '24px', minWidth: '24px' }}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>

                      {/* Briefing Loading Indicator */}
                      {isBriefingLoading && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '16px', justifyContent: 'center', color: '#A5B4FC' }}>
                          <RefreshCw size={16} className="spin-icon" />
                          <span style={{ fontSize: '0.9rem' }}>Extracting conversation summary and action items...</span>
                        </div>
                      )}

                      {/* Briefing Error Banner */}
                      {!isBriefingLoading && briefingError && (
                        <div
                          className="ai-error-banner"
                          style={{ margin: '8px 0', padding: '10px 14px', borderRadius: '8px' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <AlertTriangle size={15} color="#F87171" />
                              <span style={{ fontWeight: 600, fontSize: '0.85rem', color: '#F87171' }}>
                                Briefing Error ({briefingError.code})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={handleGenerateBriefing}
                              style={{
                                background: 'rgba(239, 68, 68, 0.2)',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                color: '#FECACA',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '0.75rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <RefreshCw size={11} />
                              <span>{briefingLabels.btnRetry}</span>
                            </button>
                          </div>
                          <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: '#FCA5A5' }}>
                            {briefingError.message}
                          </p>
                        </div>
                      )}

                      {/* Briefing Audio Error Notice */}
                      {briefingAudioError && (
                        <div
                          className="tts-unavailable-banner"
                          role="note"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '8px 12px',
                            marginBottom: '10px',
                            borderRadius: '8px',
                            background: 'rgba(239, 68, 68, 0.08)',
                            border: '1px solid rgba(239, 68, 68, 0.22)',
                            fontSize: '12px',
                            color: '#FCA5A5',
                            lineHeight: 1.4
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Info size={14} style={{ flexShrink: 0, color: '#F87171' }} />
                            <span>{briefingAudioError}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setBriefingAudioError(null)}
                            style={{ background: 'transparent', border: 'none', color: '#FCA5A5', cursor: 'pointer' }}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      )}

                      {/* Briefing Audio Playing Indicator */}
                      {isBriefingAudioPlaying && (
                        <div
                          className="tts-active-indicator"
                          role="status"
                          aria-live="polite"
                          style={{ marginBottom: '10px' }}
                        >
                          <Volume2 size={13} className="tts-pulse-icon" />
                          <span>Speaking briefing aloud in {activeLanguage.toUpperCase()}...</span>
                        </div>
                      )}

                      {/* Feedback notices for Task additions */}
                      {taskAddSuccess && (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: 'rgba(16, 185, 129, 0.15)',
                          border: '1px solid rgba(16, 185, 129, 0.4)',
                          color: '#6EE7B7',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          marginBottom: '10px',
                          fontSize: '0.8rem'
                        }}>
                          <Check size={13} color="#10B981" />
                          <span>{taskAddSuccess}</span>
                        </div>
                      )}

                      {taskAddError && (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          color: '#FCA5A5',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          marginBottom: '10px',
                          fontSize: '0.8rem'
                        }}>
                          <AlertTriangle size={13} color="#EF4444" />
                          <span>{taskAddError}</span>
                        </div>
                      )}

                      {/* Briefing Data Content */}
                      {!isBriefingLoading && briefingData && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          {/* 1. Summary */}
                          <div style={{ background: 'rgba(15, 23, 42, 0.6)', padding: '12px', borderRadius: '8px' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', marginBottom: '4px' }}>
                              {briefingLabels.summary}
                            </div>
                            <div style={{ fontSize: '0.9rem', color: '#F1F5F9', lineHeight: 1.45 }}>
                              {briefingData.summary}
                            </div>
                          </div>

                          {/* 2. Key Decisions */}
                          {briefingData.key_decisions && briefingData.key_decisions.length > 0 && (
                            <div style={{ background: 'rgba(15, 23, 42, 0.6)', padding: '12px', borderRadius: '8px' }}>
                              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', marginBottom: '6px' }}>
                                {briefingLabels.decisions}
                              </div>
                              <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                {briefingData.key_decisions.map((dec, idx) => (
                                  <li key={`dec_${idx}`} style={{ fontSize: '0.85rem', color: '#CBD5E1' }}>
                                    {dec}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* 3. Suggested Action Items */}
                          <div style={{ background: 'rgba(15, 23, 42, 0.6)', padding: '12px', borderRadius: '8px' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', marginBottom: '8px' }}>
                              {briefingLabels.suggestedTasks}
                            </div>

                            {(!briefingData.action_items || briefingData.action_items.length === 0) ? (
                              <div style={{ fontSize: '0.85rem', color: '#64748B', fontStyle: 'italic' }}>
                                {briefingLabels.noActionItems}
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {briefingData.action_items.map((item, idx) => {
                                  const isAdding = addingTaskIndices[idx];
                                  const isAdded = addedTaskIndices[idx];

                                  return (
                                    <div
                                      key={`item_${idx}`}
                                      style={{
                                        background: 'rgba(30, 41, 59, 0.8)',
                                        border: '1px solid rgba(148, 163, 184, 0.2)',
                                        borderRadius: '8px',
                                        padding: '10px 12px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '10px'
                                      }}
                                    >
                                      <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontWeight: 600, color: '#F8FAFC', fontSize: '0.88rem', wordBreak: 'break-word' }}>
                                          {item.title}
                                        </div>
                                        {item.description && (
                                          <div style={{ fontSize: '0.8rem', color: '#94A3B8', marginTop: '2px', wordBreak: 'break-word' }}>
                                            {item.description}
                                          </div>
                                        )}
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px', alignItems: 'center' }}>
                                          <span style={{
                                            fontSize: '0.7rem',
                                            padding: '1px 6px',
                                            borderRadius: '4px',
                                            background: item.priority === 'high' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(234, 179, 8, 0.2)',
                                            color: item.priority === 'high' ? '#FCA5A5' : '#FDE047'
                                          }}>
                                            {item.priority?.toUpperCase()}
                                          </span>

                                          {item.due_date && (
                                            <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: '#93C5FD' }}>
                                              {new Date(item.due_date).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                          )}

                                          {typeof item.confidence === 'number' && (
                                            <span style={{ fontSize: '0.7rem', color: '#64748B' }}>
                                              {briefingLabels.confidence}: {Math.round(item.confidence * 100)}%
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <button
                                        type="button"
                                        disabled={isAdding || isAdded}
                                        onClick={() => handleAddActionItem(item, idx)}
                                        style={{
                                          padding: '6px 12px',
                                          borderRadius: '6px',
                                          border: isAdded ? '1px solid rgba(16, 185, 129, 0.4)' : 'none',
                                          background: isAdded
                                            ? 'rgba(16, 185, 129, 0.2)'
                                            : 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                                          color: isAdded ? '#6EE7B7' : '#FFFFFF',
                                          cursor: (isAdding || isAdded) ? 'default' : 'pointer',
                                          fontWeight: 600,
                                          fontSize: '0.78rem',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '4px',
                                          flexShrink: 0
                                        }}
                                      >
                                        {isAdding ? (
                                          <RefreshCw size={11} className="spin-icon" />
                                        ) : isAdded ? (
                                          <Check size={11} color="#10B981" />
                                        ) : (
                                          <Sparkles size={11} />
                                        )}
                                        <span>{isAdded ? briefingLabels.btnAdded : briefingLabels.btnAddTask}</span>
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Telephony Transparency Disclaimer (Feature 7) */}
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            background: 'rgba(255, 255, 255, 0.03)',
                            borderRadius: '8px',
                            border: '1px solid rgba(255, 255, 255, 0.06)',
                            fontSize: '0.74rem',
                            color: '#94A3B8',
                            marginTop: '4px'
                          }}>
                            <span>⚡ Source: Session Conversation Transcript (Simulated Telephony Integration)</span>
                            <span style={{ color: '#818CF8', fontWeight: 600 }}>Gemini 3.5-flash-lite</span>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Conversation History Snippet (Multi-Turn) */}
                {chatHistory.length > 2 && (
                  <div className="chat-thread-container">
                    <div className="chat-thread-header">
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <MessageSquare size={13} /> Recent Session Context ({Math.floor(chatHistory.length / 2)} turns)
                      </span>
                      <button
                        type="button"
                        className="btn-reset-thread"
                        onClick={handleResetSession}
                        title="Clear session context"
                      >
                        Reset
                      </button>
                    </div>
                    <div className="chat-thread-list">
                      {chatHistory.slice(-4).map((msg, idx) => (
                        <div key={idx} className={`chat-bubble-row ${msg.role === 'user' ? 'bubble-user' : 'bubble-assistant'}`}>
                          <span className="bubble-role">{msg.role === 'user' ? 'You' : 'Vaani'}:</span>
                          <span className="bubble-text">{msg.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Simulation Studio View (Preserved from Task 1-4) */
            <>
              <h3 className="settings-group-title">
                <Sparkles size={18} className="gradient-text" aria-hidden="true" /> Suggested Voice Prompts
              </h3>
              <p className="page-description">
                Click any prompt to trigger simulated acoustic processing in Indic languages.
              </p>

              <div className="prompt-chips-grid">
                {starterPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="prompt-chip"
                    onClick={() => onVoiceStateChange && onVoiceStateChange(prompt.trigger)}
                    aria-label={`Trigger prompt: ${prompt.text}`}
                  >
                    <span>{prompt.text}</span>
                    <span className="chip-lang-badge">{prompt.lang}</span>
                  </button>
                ))}
              </div>

              {/* Interactive Mock Mic Slider */}
              <div className="mic-meter-box">
                <div className="meter-header">
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Sliders size={13} aria-hidden="true" /> Mock Mic Input Gain
                  </span>
                  <span className="perf-val-row">{micSensitivity}%</span>
                </div>
                <div className="meter-track" style={{ marginBottom: '8px' }}>
                  <div
                    className="meter-fill"
                    style={{ width: `${micSensitivity}%` }}
                  />
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={micSensitivity}
                  onChange={(e) => setMicSensitivity(parseInt(e.target.value, 10))}
                  style={{ width: '100%', accentColor: '#8B5CF6' }}
                  aria-label="Simulated Mic Input Gain Slider"
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Adjust slider to preview gain visualizer (Client simulation only).
                </span>
              </div>

              <div className="sidebar-engine-card" style={{ margin: 0 }}>
                <div className="engine-card-header">
                  <span className="engine-name">Mock Acoustic Pipeline</span>
                  <span className="engine-latency">Demo Ready</span>
                </div>
                <p className="engine-desc">
                  Tri-lingual mock dictionary loaded locally for zero-latency instant feedback.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}
