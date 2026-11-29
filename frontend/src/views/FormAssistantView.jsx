import React, { useState, useEffect } from 'react';
import {
  FileText,
  Mic,
  MicOff,
  Sparkles,
  Check,
  AlertCircle,
  Calendar,
  LifeBuoy,
  CheckSquare,
  ArrowRight,
  Loader2,
  Edit3,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import {
  extractFormFields,
  createAppointment,
  createSupportTicket,
  createTask
} from '../services/api';
import './FormAssistantView.css';

const FORM_TYPES = [
  {
    id: 'appointment',
    label: 'Appointment Booking',
    labelHi: 'अपॉइंटमेंट बुकिंग',
    labelGu: 'એપોઇન્ટમેન્ટ બુકિંગ',
    icon: Calendar,
    description: 'Doctors, specialists, clinic visits or service consultations'
  },
  {
    id: 'support_ticket',
    label: 'Support Complaint Ticket',
    labelHi: 'सहायता टिकट',
    labelGu: 'સહાયતા ટિકિટ',
    icon: LifeBuoy,
    description: 'Deliveries, order damage, billing queries or technical issues'
  },
  {
    id: 'task',
    label: 'Task & Reminder',
    labelHi: 'टास्क व रिमाइंडर',
    labelGu: 'કાર્ય અને રિમાઇન્ડર',
    icon: CheckSquare,
    description: 'Work assignments, deadlines, daily reminders or action items'
  }
];

const SAMPLE_VOICE_PROMPTS = {
  appointment: {
    en: 'Book an appointment with Dr. Patel for Eye Vision Exam tomorrow at 11 AM.',
    hi: 'कल सुबह 10:30 बजे सिटी डेंटल में दांतों की जांच का समय तय करें।',
    gu: 'આવતીકાલે બપોરે ૩ વાગ્યે ડૉક્ટર શાહ સાથે જનરલ કન્સલ્ટેશન બુક કરો.'
  },
  support_ticket: {
    en: 'My express package arrived completely damaged and wet, please file an urgent complaint.',
    hi: 'पार्सल की डिलीवरी में 3 दिन की देरी हो चुकी है, तत्काल सहायता प्रदान करें।',
    gu: 'મારા ઓર્ડરમાં ખોટો સામાન આવ્યો છે, કૃપા કરીને રીફંડ માટે ટિકિટ બનાવો.'
  },
  task: {
    en: 'Prepare quarterly financial audit report with high priority due by Friday at 5 PM.',
    hi: 'उच्च प्राथमिकता के साथ शुक्रवार शाम 5 बजे तक प्रोजेक्ट रिपोर्ट पूरी करें।',
    gu: 'આવતા સોમવારે સવારે ૧૦ વાગ્યે નવી ટીમ સાથે સમીક્ષા બેઠક યોજો.'
  }
};

export default function FormAssistantView({ currentLanguage = 'en' }) {
  const [formType, setFormType] = useState('appointment');
  const [speechLanguage, setSpeechLanguage] = useState(currentLanguage || 'en');

  // Extraction states
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionSummary, setExtractionSummary] = useState(null);
  const [extractionConfidence, setExtractionConfidence] = useState(null);
  const [missingFields, setMissingFields] = useState([]);
  const [errorMessage, setErrorMessage] = useState(null);

  // Manual speech/text input
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const [manualText, setManualText] = useState('');

  // Editable Form Data
  const [formData, setFormData] = useState({
    // Appointment fields
    providerName: '',
    serviceName: '',
    appointmentDate: '',
    startTime: '',
    endTime: '',
    notes: '',
    // Support ticket fields
    issue: '',
    category: 'general',
    priority: 'medium',
    contactPreference: 'in_app',
    // Task fields
    title: '',
    description: '',
    taskPriority: 'medium',
    dueAt: ''
  });

  // Review & Confirmation Modal state
  const [stage, setStage] = useState('input'); // 'input' | 'review' | 'success'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState(null);

  // Speech Recognition hook
  const {
    isListening,
    startListening,
    stopListening,
    interimTranscript,
    finalTranscript
  } = useSpeechRecognition(speechLanguage);

  // Keep manual text or final transcript synchronized
  useEffect(() => {
    if (finalTranscript) {
      setSpokenTranscript(finalTranscript);
      setManualText(finalTranscript);
    }
  }, [finalTranscript]);

  // Reset form when form type changes
  const handleFormTypeChange = (newType) => {
    setFormType(newType);
    setStage('input');
    setExtractionSummary(null);
    setExtractionConfidence(null);
    setMissingFields([]);
    setErrorMessage(null);
    setSubmittedRecord(null);
    setSpokenTranscript('');
    setManualText('');
  };

  /**
   * Process Natural Language text with Gemini Form Extractor
   */
  const handleExtractWithAi = async (textToProcess) => {
    const text = (textToProcess || manualText || spokenTranscript || '').trim();
    if (!text) {
      setErrorMessage('Please speak or type form details before extracting.');
      return;
    }

    setIsExtracting(true);
    setErrorMessage(null);
    try {
      const res = await extractFormFields({
        formType,
        speechText: text,
        language: speechLanguage
      });

      if (!res || !res.success || !res.data) {
        throw new Error(res?.error?.message || 'Form extraction failed');
      }

      const { extractedFields, missingFields: missing, summary, confidence } = res.data;
      setExtractionSummary(summary);
      setExtractionConfidence(confidence);
      setMissingFields(missing || []);

      // Populate form fields while preserving manual user inputs if not present in AI
      setFormData(prev => {
        const updated = { ...prev };
        if (formType === 'appointment') {
          if (extractedFields.providerName) updated.providerName = extractedFields.providerName;
          if (extractedFields.serviceName) updated.serviceName = extractedFields.serviceName;
          if (extractedFields.appointmentDate) updated.appointmentDate = extractedFields.appointmentDate;
          if (extractedFields.startTime) updated.startTime = extractedFields.startTime;
          if (extractedFields.endTime) updated.endTime = extractedFields.endTime;
          if (extractedFields.notes) updated.notes = extractedFields.notes;
        } else if (formType === 'support_ticket') {
          if (extractedFields.issue) updated.issue = extractedFields.issue;
          if (extractedFields.category) updated.category = extractedFields.category;
          if (extractedFields.priority) updated.priority = extractedFields.priority;
          if (extractedFields.contactPreference) updated.contactPreference = extractedFields.contactPreference;
        } else if (formType === 'task') {
          if (extractedFields.title) updated.title = extractedFields.title;
          if (extractedFields.description) updated.description = extractedFields.description;
          if (extractedFields.priority) updated.taskPriority = extractedFields.priority;
          if (extractedFields.dueAt) updated.dueAt = extractedFields.dueAt;
        }
        return updated;
      });
    } catch (err) {
      console.error('[Form Assistant] Extraction Error:', err);
      setErrorMessage(err.message || 'AI extraction failed. You can fill the fields manually below.');
    } finally {
      setIsExtracting(false);
    }
  };

  /**
   * Validate required fields before moving to Review stage
   */
  const handleProceedToReview = (e) => {
    e?.preventDefault();
    setErrorMessage(null);

    const missing = [];
    if (formType === 'appointment') {
      if (!formData.providerName.trim()) missing.push('providerName');
      if (!formData.serviceName.trim()) missing.push('serviceName');
      if (!formData.appointmentDate.trim()) missing.push('appointmentDate');
      if (!formData.startTime.trim()) missing.push('startTime');
    } else if (formType === 'support_ticket') {
      if (!formData.issue.trim() || formData.issue.trim().length < 5) missing.push('issue');
      if (!formData.category) missing.push('category');
      if (!formData.priority) missing.push('priority');
    } else if (formType === 'task') {
      if (!formData.title.trim()) missing.push('title');
    }

    if (missing.length > 0) {
      setMissingFields(missing);
      setErrorMessage('Please complete all highlighted required fields before reviewing.');
      return;
    }

    setMissingFields([]);
    setStage('review');
  };

  /**
   * Final Confirm and Save to SQLite Backend (Enforces duplicate latching)
   */
  const handleConfirmAndSave = async () => {
    if (isSubmitting) return; // Prevent duplicate submission
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      let result;
      if (formType === 'appointment') {
        result = await createAppointment({
          providerName: formData.providerName.trim(),
          serviceName: formData.serviceName.trim(),
          appointmentDate: formData.appointmentDate.trim(),
          startTime: formData.startTime.trim(),
          endTime: formData.endTime.trim() || null,
          notes: formData.notes.trim() || null
        });
      } else if (formType === 'support_ticket') {
        result = await createSupportTicket({
          issue: formData.issue.trim(),
          category: formData.category,
          priority: formData.priority,
          contactPreference: formData.contactPreference,
          language: speechLanguage
        });
      } else if (formType === 'task') {
        result = await createTask({
          title: formData.title.trim(),
          description: formData.description.trim() || null,
          priority: formData.taskPriority || 'medium',
          dueAt: formData.dueAt ? new Date(formData.dueAt).toISOString() : null
        });
      }

      if (!result || !result.success) {
        throw new Error(result?.error?.message || 'Failed to save form record.');
      }

      setSubmittedRecord(result.data);
      setStage('success');
    } catch (saveErr) {
      console.error('[Form Assistant] Save Error:', saveErr);
      setErrorMessage(saveErr.message || 'Failed to save record to database.');
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Reset form for a new entry
   */
  const handleResetForm = () => {
    setStage('input');
    setSubmittedRecord(null);
    setExtractionSummary(null);
    setExtractionConfidence(null);
    setMissingFields([]);
    setErrorMessage(null);
    setSpokenTranscript('');
    setManualText('');
    setFormData({
      providerName: '',
      serviceName: '',
      appointmentDate: '',
      startTime: '',
      endTime: '',
      notes: '',
      issue: '',
      category: 'general',
      priority: 'medium',
      contactPreference: 'in_app',
      title: '',
      description: '',
      taskPriority: 'medium',
      dueAt: ''
    });
  };

  return (
    <div className="form-assistant-container" role="main" aria-label="Voice Form Assistant">
      {/* 1. Header */}
      <div className="form-header-card">
        <div className="form-header-top">
          <div className="form-icon-badge">
            <FileText size={26} />
          </div>
          <div>
            <div className="form-title-row">
              <h1 className="form-title">Voice-Based Form Assistant</h1>
              <span className="form-ai-tag">
                <Sparkles size={12} /> AI-POWERED
              </span>
            </div>
            <p className="form-subtitle">
              Speak naturally in English, Hindi, or Gujarati to automatically populate, validate, and submit forms.
            </p>
          </div>
        </div>

        {/* Form Type Selector Pills */}
        <div className="form-type-pills" role="tablist" aria-label="Form Types">
          {FORM_TYPES.map(ft => {
            const Icon = ft.icon;
            const isSelected = formType === ft.id;
            return (
              <button
                key={ft.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`form-type-pill ${isSelected ? 'active-pill' : ''}`}
                onClick={() => handleFormTypeChange(ft.id)}
              >
                <Icon size={16} />
                <span>
                  {currentLanguage === 'hi' ? ft.labelHi : currentLanguage === 'gu' ? ft.labelGu : ft.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Voice Input Stage */}
      {stage === 'input' && (
        <div className="form-content-grid">
          {/* Left Column: Voice & Speech Input Panel */}
          <div className="voice-input-panel">
            <div className="panel-header-row">
              <div className="panel-title-wrap">
                <span className="panel-step-badge">STEP 1</span>
                <h2 className="panel-heading">Speak or Describe Details</h2>
              </div>
              <div className="language-select-mini">
                <label htmlFor="form-speech-lang" className="sr-only">Speech Language</label>
                <select
                  id="form-speech-lang"
                  className="lang-select-sm"
                  value={speechLanguage}
                  onChange={(e) => setSpeechLanguage(e.target.value)}
                  disabled={isListening || isExtracting}
                >
                  <option value="en">English (India)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                  <option value="gu">Gujarati (ગુજરાતી)</option>
                </select>
              </div>
            </div>

            {/* Live Mic Action Box */}
            <div className={`speech-mic-card ${isListening ? 'listening-active' : ''}`}>
              <button
                type="button"
                className={`large-mic-circle ${isListening ? 'recording' : ''}`}
                onClick={isListening ? stopListening : startListening}
                aria-label={isListening ? 'Stop recording microphone' : 'Start microphone speech input'}
                title={isListening ? 'Click to stop listening' : 'Click to speak form details'}
              >
                {isListening ? <MicOff size={28} /> : <Mic size={28} />}
              </button>
              <div className="mic-instructions">
                <span className="mic-status-label">
                  {isListening ? 'Listening to speech...' : 'Click to Speak Naturally'}
                </span>
                <span className="mic-hint-text">
                  Mention names, dates, priorities, or issues. Gemini AI will extract all supported fields.
                </span>
              </div>
            </div>

            {/* Live Interim Transcript Display */}
            {isListening && (
              <div className="interim-speech-bubble" aria-live="polite">
                <span className="bubble-label">Live Capturing:</span>
                <p className="bubble-text">{interimTranscript || 'Listening...'}</p>
              </div>
            )}

            {/* Manual Text Fallback & Quick Example Chips */}
            <div className="manual-fallback-area">
              <label htmlFor="manual-voice-input" className="fallback-label">
                Or Type / Review Speech Transcript:
              </label>
              <textarea
                id="manual-voice-input"
                className="manual-textarea"
                rows={3}
                placeholder="E.g. Book an appointment with Dr. Patel for Eye Vision Exam tomorrow at 11 AM..."
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                disabled={isExtracting}
              />

              <div className="quick-prompt-chips">
                <span className="chip-header">Sample Phrase:</span>
                <button
                  type="button"
                  className="quick-chip-btn"
                  onClick={() => {
                    const sample = SAMPLE_VOICE_PROMPTS[formType]?.[speechLanguage] || SAMPLE_VOICE_PROMPTS[formType]?.en;
                    setManualText(sample);
                    handleExtractWithAi(sample);
                  }}
                >
                  "{SAMPLE_VOICE_PROMPTS[formType]?.[speechLanguage]?.substring(0, 40) || 'Load sample'}..."
                </button>
              </div>

              <button
                type="button"
                className="extract-ai-btn"
                onClick={() => handleExtractWithAi(manualText)}
                disabled={!manualText.trim() || isExtracting}
              >
                {isExtracting ? (
                  <>
                    <Loader2 size={16} className="spin-icon" />
                    <span>Extracting Fields with Gemini...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    <span>Auto-Extract Fields with AI</span>
                  </>
                )}
              </button>
            </div>

            {/* Extraction Summary Banner */}
            {extractionSummary && (
              <div className="extraction-summary-card">
                <div className="summary-header">
                  <ShieldCheck size={16} className="summary-icon" />
                  <span className="summary-title">AI Extraction Result</span>
                  <span className={`confidence-pill confidence-${extractionConfidence}`}>
                    {extractionConfidence ? `${extractionConfidence.toUpperCase()} CONFIDENCE` : 'PARSED'}
                  </span>
                </div>
                <p className="summary-body">{extractionSummary}</p>
              </div>
            )}
          </div>

          {/* Right Column: Editable Form Fields & Review */}
          <div className="form-fields-panel">
            <div className="panel-header-row">
              <div className="panel-title-wrap">
                <span className="panel-step-badge">STEP 2</span>
                <h2 className="panel-heading">Verify & Edit Form Fields</h2>
              </div>
              <button
                type="button"
                className="clear-form-btn"
                onClick={() => {
                  setFormData({
                    providerName: '',
                    serviceName: '',
                    appointmentDate: '',
                    startTime: '',
                    endTime: '',
                    notes: '',
                    issue: '',
                    category: 'general',
                    priority: 'medium',
                    contactPreference: 'in_app',
                    title: '',
                    description: '',
                    taskPriority: 'medium',
                    dueAt: ''
                  });
                  setMissingFields([]);
                  setErrorMessage(null);
                }}
              >
                Clear Fields
              </button>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div className="form-error-banner" role="alert">
                <AlertCircle size={18} className="error-icon" />
                <span className="error-text">{errorMessage}</span>
              </div>
            )}

            <form className="editable-fields-form" onSubmit={handleProceedToReview}>
              {/* APPOINTMENT FORM FIELDS */}
              {formType === 'appointment' && (
                <>
                  <div className="form-row-2col">
                    <div className="form-field-group">
                      <label htmlFor="field-provider" className="field-label">
                        Provider / Clinic / Doctor Name *
                      </label>
                      <input
                        id="field-provider"
                        type="text"
                        className={`form-input ${missingFields.includes('providerName') ? 'input-error' : ''}`}
                        placeholder="E.g. Dr. Shah, City Dental Clinic"
                        value={formData.providerName}
                        onChange={(e) => setFormData({ ...formData, providerName: e.target.value })}
                        required
                      />
                      {missingFields.includes('providerName') && (
                        <span className="field-error-hint">Required field missing</span>
                      )}
                    </div>

                    <div className="form-field-group">
                      <label htmlFor="field-service" className="field-label">
                        Requested Service *
                      </label>
                      <input
                        id="field-service"
                        type="text"
                        className={`form-input ${missingFields.includes('serviceName') ? 'input-error' : ''}`}
                        placeholder="E.g. Eye Vision Exam, Dental Cleaning"
                        value={formData.serviceName}
                        onChange={(e) => setFormData({ ...formData, serviceName: e.target.value })}
                        required
                      />
                      {missingFields.includes('serviceName') && (
                        <span className="field-error-hint">Required field missing</span>
                      )}
                    </div>
                  </div>

                  <div className="form-row-3col">
                    <div className="form-field-group">
                      <label htmlFor="field-date" className="field-label">
                        Date *
                      </label>
                      <input
                        id="field-date"
                        type="date"
                        className={`form-input ${missingFields.includes('appointmentDate') ? 'input-error' : ''}`}
                        value={formData.appointmentDate}
                        onChange={(e) => setFormData({ ...formData, appointmentDate: e.target.value })}
                        required
                      />
                      {missingFields.includes('appointmentDate') && (
                        <span className="field-error-hint">Required field missing</span>
                      )}
                    </div>

                    <div className="form-field-group">
                      <label htmlFor="field-starttime" className="field-label">
                        Start Time *
                      </label>
                      <input
                        id="field-starttime"
                        type="time"
                        className={`form-input ${missingFields.includes('startTime') ? 'input-error' : ''}`}
                        value={formData.startTime}
                        onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                        required
                      />
                      {missingFields.includes('startTime') && (
                        <span className="field-error-hint">Required field missing</span>
                      )}
                    </div>

                    <div className="form-field-group">
                      <label htmlFor="field-endtime" className="field-label">
                        End Time
                      </label>
                      <input
                        id="field-endtime"
                        type="time"
                        className="form-input"
                        value={formData.endTime}
                        onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="form-field-group">
                    <label htmlFor="field-notes" className="field-label">
                      Special Notes / Instructions
                    </label>
                    <textarea
                      id="field-notes"
                      className="form-input form-textarea"
                      rows={2}
                      placeholder="Symptoms, wheelchair access, or any special requests..."
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    />
                  </div>
                </>
              )}

              {/* SUPPORT TICKET FORM FIELDS */}
              {formType === 'support_ticket' && (
                <>
                  <div className="form-field-group">
                    <label htmlFor="field-issue" className="field-label">
                      Issue / Complaint Description *
                    </label>
                    <textarea
                      id="field-issue"
                      className={`form-input form-textarea ${missingFields.includes('issue') ? 'input-error' : ''}`}
                      rows={3}
                      placeholder="Describe the complaint, damaged parcel, payment issue, or technical problem..."
                      value={formData.issue}
                      onChange={(e) => setFormData({ ...formData, issue: e.target.value })}
                      required
                    />
                    {missingFields.includes('issue') && (
                      <span className="field-error-hint">Required field (min 5 characters)</span>
                    )}
                  </div>

                  <div className="form-row-3col">
                    <div className="form-field-group">
                      <label htmlFor="field-category" className="field-label">
                        Category *
                      </label>
                      <select
                        id="field-category"
                        className="form-input"
                        value={formData.category}
                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      >
                        <option value="delivery">Delivery & Shipping</option>
                        <option value="billing">Billing & Payment</option>
                        <option value="technical">Technical Support</option>
                        <option value="account">Account Access</option>
                        <option value="general">General Inquiry</option>
                      </select>
                    </div>

                    <div className="form-field-group">
                      <label htmlFor="field-priority" className="field-label">
                        Priority Level *
                      </label>
                      <select
                        id="field-priority"
                        className="form-input"
                        value={formData.priority}
                        onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                      >
                        <option value="low">Low Priority</option>
                        <option value="medium">Medium Priority</option>
                        <option value="high">High Priority</option>
                        <option value="urgent">Urgent Escalation</option>
                      </select>
                    </div>

                    <div className="form-field-group">
                      <label htmlFor="field-contact" className="field-label">
                        Contact Preference
                      </label>
                      <select
                        id="field-contact"
                        className="form-input"
                        value={formData.contactPreference}
                        onChange={(e) => setFormData({ ...formData, contactPreference: e.target.value })}
                      >
                        <option value="in_app">In-App Notification</option>
                        <option value="phone">Phone Callback</option>
                        <option value="email">Email</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* TASK FORM FIELDS */}
              {formType === 'task' && (
                <>
                  <div className="form-field-group">
                    <label htmlFor="field-title" className="field-label">
                      Task Title *
                    </label>
                    <input
                      id="field-title"
                      type="text"
                      className={`form-input ${missingFields.includes('title') ? 'input-error' : ''}`}
                      placeholder="E.g. Finalize financial report"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      required
                    />
                    {missingFields.includes('title') && (
                      <span className="field-error-hint">Task title is required</span>
                    )}
                  </div>

                  <div className="form-field-group">
                    <label htmlFor="field-desc" className="field-label">
                      Description / Subtasks
                    </label>
                    <textarea
                      id="field-desc"
                      className="form-input form-textarea"
                      rows={2}
                      placeholder="Optional notes or instructions..."
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    />
                  </div>

                  <div className="form-row-2col">
                    <div className="form-field-group">
                      <label htmlFor="field-taskpriority" className="field-label">
                        Priority
                      </label>
                      <select
                        id="field-taskpriority"
                        className="form-input"
                        value={formData.taskPriority}
                        onChange={(e) => setFormData({ ...formData, taskPriority: e.target.value })}
                      >
                        <option value="low">Low Priority</option>
                        <option value="medium">Medium Priority</option>
                        <option value="high">High Priority</option>
                      </select>
                    </div>

                    <div className="form-field-group">
                      <label htmlFor="field-dueat" className="field-label">
                        Due Date & Time
                      </label>
                      <input
                        id="field-dueat"
                        type="datetime-local"
                        className="form-input"
                        value={formData.dueAt}
                        onChange={(e) => setFormData({ ...formData, dueAt: e.target.value })}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Proceed to Review Button */}
              <div className="form-submit-row">
                <button type="submit" className="proceed-review-btn">
                  <span>Review & Confirm Details</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Review & Confirmation Screen */}
      {stage === 'review' && (
        <div className="review-stage-container" aria-live="assertive">
          <div className="review-card">
            <div className="review-header">
              <ShieldCheck size={24} className="review-shield-icon" />
              <div>
                <h2 className="review-title">Review & Explicit Confirmation</h2>
                <p className="review-subtitle">
                  Please verify the extracted information below before saving to the system. No data is stored until you confirm.
                </p>
              </div>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div className="form-error-banner" role="alert">
                <AlertCircle size={18} className="error-icon" />
                <span className="error-text">{errorMessage}</span>
              </div>
            )}

            {/* Structured Summary Table */}
            <div className="review-details-grid">
              {formType === 'appointment' && (
                <>
                  <div className="review-item">
                    <span className="review-key">Form Type</span>
                    <span className="review-val">Appointment Booking</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Provider / Clinic</span>
                    <span className="review-val font-semibold">{formData.providerName}</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Service</span>
                    <span className="review-val">{formData.serviceName}</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Appointment Date</span>
                    <span className="review-val">{formData.appointmentDate}</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Time Slot</span>
                    <span className="review-val">
                      {formData.startTime} {formData.endTime ? `to ${formData.endTime}` : ''}
                    </span>
                  </div>
                  {formData.notes && (
                    <div className="review-item col-span-2">
                      <span className="review-key">Notes</span>
                      <span className="review-val">{formData.notes}</span>
                    </div>
                  )}
                </>
              )}

              {formType === 'support_ticket' && (
                <>
                  <div className="review-item">
                    <span className="review-key">Form Type</span>
                    <span className="review-val">Support Complaint Ticket</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Category</span>
                    <span className="review-val uppercase font-semibold">{formData.category}</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Priority</span>
                    <span className="review-val uppercase font-semibold">{formData.priority}</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Contact Method</span>
                    <span className="review-val">{formData.contactPreference}</span>
                  </div>
                  <div className="review-item col-span-2">
                    <span className="review-key">Issue Description</span>
                    <span className="review-val">{formData.issue}</span>
                  </div>
                </>
              )}

              {formType === 'task' && (
                <>
                  <div className="review-item">
                    <span className="review-key">Form Type</span>
                    <span className="review-val">Task & Reminder</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Title</span>
                    <span className="review-val font-semibold">{formData.title}</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Priority</span>
                    <span className="review-val uppercase">{formData.taskPriority}</span>
                  </div>
                  <div className="review-item">
                    <span className="review-key">Deadline</span>
                    <span className="review-val">{formData.dueAt || 'No deadline specified'}</span>
                  </div>
                  {formData.description && (
                    <div className="review-item col-span-2">
                      <span className="review-key">Description</span>
                      <span className="review-val">{formData.description}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Action Buttons */}
            <div className="review-actions-bar">
              <button
                type="button"
                className="back-edit-btn"
                onClick={() => setStage('input')}
                disabled={isSubmitting}
              >
                <Edit3 size={16} />
                <span>Make Corrections</span>
              </button>
              <button
                type="button"
                className="confirm-save-btn"
                onClick={handleConfirmAndSave}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="spin-icon" />
                    <span>Saving to SQLite Database...</span>
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    <span>Confirm & Save to System</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Success State Screen */}
      {stage === 'success' && (
        <div className="success-stage-container" aria-live="polite">
          <div className="success-card">
            <div className="success-icon-badge">
              <Check size={36} />
            </div>
            <h2 className="success-title">Record Successfully Saved!</h2>
            <p className="success-subtitle">
              Your {formType.replace('_', ' ')} has been validated and persisted to the local SQLite database.
            </p>

            {submittedRecord && (
              <div className="record-details-box">
                <span className="record-id-pill">
                  ID: {submittedRecord.id || submittedRecord.ticket?.id || submittedRecord.appointment?.id || 'SAVED'}
                </span>
                <span className="record-status-pill">STATUS: PERSISTED</span>
              </div>
            )}

            <div className="success-actions-row">
              <button
                type="button"
                className="new-form-btn"
                onClick={handleResetForm}
              >
                <RefreshCw size={16} />
                <span>Fill Another Form</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
