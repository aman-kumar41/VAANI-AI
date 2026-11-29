import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Pause,
  Clock,
  RotateCcw,
  Trash2,
  Plus,
  MessageSquare,
  X,
  AlertCircle,
  Volume2,
  Check,
  Loader2
} from 'lucide-react';
import {
  fetchConversations,
  fetchConversationById,
  postConversation,
  deleteConversation
} from '../services/api';
import useSpeechSynthesis from '../hooks/useSpeechSynthesis';
import '../styles/Pages.css';

/**
 * Helper to format date cleanly
 */
function formatTimestamp(isoString) {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;

    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;

    return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return isoString;
  }
}

export default function ConversationsView({ currentLanguage = 'en' }) {
  const [conversations, setConversations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL');

  // Detail view state
  const [selectedConv, setSelectedConv] = useState(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);

  // Delete confirmation state
  const [convToDelete, setConvToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Create conversation modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newLang, setNewLang] = useState(currentLanguage || 'en');
  const [newMessage, setNewMessage] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState(null);

  // Audio / TTS state
  const { speak: speakTts, cancel: cancelTts, isSpeaking: isTtsPlaying } = useSpeechSynthesis();
  const [activeAudioMsgId, setActiveAudioMsgId] = useState(null);

  /**
   * Load conversations from backend
   */
  const loadConversations = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchConversations(activeFilter);
      if (res && res.success && Array.isArray(res.data)) {
        setConversations(res.data);
      } else {
        const errMsg = res?.error?.message || 'Failed to load conversations from server';
        setError(errMsg);
      }
    } catch (err) {
      setError(err.message || 'Network error loading conversations');
    } finally {
      setIsLoading(false);
    }
  }, [activeFilter]);

  useEffect(() => {
    let ignore = false;
    async function loadData() {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchConversations(activeFilter);
        if (!ignore) {
          if (res && res.success && Array.isArray(res.data)) {
            setConversations(res.data);
          } else {
            setError(res?.error?.message || 'Failed to load conversations from server');
          }
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message || 'Network error loading conversations');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }
    loadData();
    return () => { ignore = true; };
  }, [activeFilter]);

  /**
   * Open single conversation details
   */
  const handleOpenConversation = async (conv) => {
    cancelTts();
    setActiveAudioMsgId(null);
    setIsLoadingDetail(true);
    setDetailError(null);
    setSelectedConv(conv);

    try {
      const res = await fetchConversationById(conv.id);
      if (res && res.success && res.data) {
        setSelectedConv(res.data);
      } else {
        setDetailError(res?.error?.message || 'Failed to fetch conversation history');
      }
    } catch (err) {
      setDetailError(err.message || 'Error loading conversation messages');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  /**
   * Confirm and execute deletion
   */
  const handleConfirmDelete = async () => {
    if (!convToDelete) return;
    setIsDeleting(true);
    cancelTts();

    try {
      const res = await deleteConversation(convToDelete.id);
      if (res && res.success) {
        setConversations(prev => prev.filter(c => c.id !== convToDelete.id));
        if (selectedConv && selectedConv.id === convToDelete.id) {
          setSelectedConv(null);
        }
        setConvToDelete(null);
      } else {
        alert(res?.error?.message || 'Failed to delete conversation');
      }
    } catch (err) {
      alert(err.message || 'Error during deletion');
    } finally {
      setIsDeleting(false);
    }
  };

  /**
   * Submit new conversation
   */
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) {
      setCreateError('Initial message is required');
      return;
    }

    setIsCreating(true);
    setCreateError(null);

    try {
      const res = await postConversation(newLang, newMessage.trim(), newTitle.trim() || undefined);
      if (res && res.success && res.data) {
        setShowCreateModal(false);
        setNewTitle('');
        setNewMessage('');
        await loadConversations();
        // Automatically open the new conversation details
        handleOpenConversation(res.data);
      } else {
        setCreateError(res?.error?.message || 'Failed to create conversation');
      }
    } catch (err) {
      setCreateError(err.message || 'Error creating conversation');
    } finally {
      setIsCreating(false);
    }
  };

  /**
   * Play or stop TTS for a specific message
   */
  const handleToggleSpeak = (msgId, text, lang) => {
    if (activeAudioMsgId === msgId && isTtsPlaying) {
      cancelTts();
      setActiveAudioMsgId(null);
    } else {
      cancelTts();
      setActiveAudioMsgId(msgId);
      speakTts(text, { language: lang || currentLanguage });
    }
  };

  // Filter conversations by search term
  const filteredConversations = conversations.filter(c => {
    const search = searchTerm.toLowerCase();
    const titleMatch = (c.title || '').toLowerCase().includes(search);
    const snippetMatch = (c.message || '').toLowerCase().includes(search);
    const idMatch = (c.id || '').toLowerCase().includes(search);
    return titleMatch || snippetMatch || idMatch;
  });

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
          <h2 className="page-main-heading">Voice Conversations & Database History</h2>
          <p className="page-description">
            Persistent conversation archives and message history stored in SQLite database.
          </p>
        </div>

        <div className="page-actions-wrap">
          <button
            type="button"
            className="btn-new-conv"
            onClick={() => setShowCreateModal(true)}
            aria-label="Create new conversation"
          >
            <Plus size={16} /> New Conversation
          </button>

          <div className="search-input-box">
            <Search size={16} aria-hidden="true" />
            <input
              type="text"
              placeholder="Search dialogues, topics or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search conversations"
            />
          </div>

          <div className="lang-filter-pills" role="tablist" aria-label="Filter conversations by language">
            {['ALL', 'EN', 'HI', 'GU'].map(lang => (
              <button
                key={lang}
                type="button"
                role="tab"
                aria-selected={activeFilter === lang}
                className={`filter-pill ${activeFilter === lang ? 'active' : ''}`}
                onClick={() => setActiveFilter(lang)}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Conversations Panel */}
      <div className="glass-panel" style={{ padding: '24px' }}>
        {error ? (
          <div className="ai-error-banner" style={{ margin: '12px 0' }}>
            <div className="ai-error-header">
              <AlertCircle size={16} color="#EF4444" />
              <strong style={{ color: '#F87171' }}>Database Connection Error</strong>
            </div>
            <div className="ai-error-body">{error}</div>
            <button
              type="button"
              className="btn-retry-ai"
              onClick={loadConversations}
            >
              <RotateCcw size={13} /> Retry Loading
            </button>
          </div>
        ) : isLoading ? (
          <div className="conv-list" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {[1, 2, 3].map(n => (
              <div key={n} className="skeleton-conv-card" />
            ))}
          </div>
        ) : filteredConversations.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--text-muted)' }}>
            <MessageSquare size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <h4 style={{ color: '#E2E8F0', marginBottom: '6px', fontSize: '15px' }}>
              {searchTerm ? 'No matching conversations' : 'No conversation records yet'}
            </h4>
            <p style={{ marginBottom: '16px', fontSize: '13px' }}>
              {searchTerm
                ? `No conversations match "${searchTerm}". Try a different search keyword.`
                : 'Start a new conversation or speak to Vaani to create your first session.'}
            </p>
            <div style={{ display: 'inline-flex', gap: '10px' }}>
              {searchTerm && (
                <button
                  type="button"
                  className="btn-state-chip"
                  onClick={() => { setSearchTerm(''); setActiveFilter('ALL'); }}
                >
                  <RotateCcw size={12} /> Clear Filter
                </button>
              )}
              <button
                type="button"
                className="btn-new-conv"
                onClick={() => setShowCreateModal(true)}
              >
                <Plus size={14} /> Start Conversation
              </button>
            </div>
          </div>
        ) : (
          <div className="conv-list">
            {filteredConversations.map(conv => {
              const langCode = (conv.language || 'en').toUpperCase();
              const langLabel = langCode === 'HI' ? 'Hindi' : langCode === 'GU' ? 'Gujarati' : 'English';
              const timeDisplay = formatTimestamp(conv.updatedAt || conv.createdAt);

              return (
                <div
                  key={conv.id}
                  className="conv-card conv-card-clickable"
                  onClick={() => handleOpenConversation(conv)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleOpenConversation(conv); }}
                  aria-label={`Open conversation: ${conv.title}`}
                >
                  <div className="conv-details" style={{ flex: 1, minWidth: 0 }}>
                    <div className="conv-meta-row">
                      <span className={`conv-lang-pill lang-${conv.language?.toLowerCase() || 'en'}`}>
                        {langLabel}
                      </span>
                      <span className="conv-time">
                        <Clock size={12} aria-hidden="true" /> {timeDisplay}
                      </span>
                      {conv.messageCount !== undefined && (
                        <span className="conv-category-pill">
                          {conv.messageCount} {conv.messageCount === 1 ? 'msg' : 'msgs'}
                        </span>
                      )}
                    </div>

                    <h4 className="conv-title" style={{ marginTop: '4px' }}>{conv.title}</h4>
                    <p className="conv-snippet" style={{ marginTop: '2px' }}>
                      {conv.message || conv.snippet || 'No message preview'}
                    </p>
                  </div>

                  <div className="conv-card-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="btn-delete-conv"
                      title="Delete conversation"
                      aria-label={`Delete conversation ${conv.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConvToDelete(conv);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Conversation Detail Slide-over / Modal */}
      <AnimatePresence>
        {selectedConv && (
          <div className="conv-detail-overlay" onClick={() => setSelectedConv(null)}>
            <motion.div
              className="conv-detail-card"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="conv-detail-header">
                <div className="conv-detail-title-wrap">
                  <h3 className="conv-detail-title">{selectedConv.title}</h3>
                  <div className="conv-detail-sub">
                    <span className={`conv-lang-pill lang-${selectedConv.language?.toLowerCase() || 'en'}`}>
                      {(selectedConv.language || 'en').toUpperCase()}
                    </span>
                    <span>• ID: <code>{selectedConv.id}</code></span>
                    <span>• {formatTimestamp(selectedConv.updatedAt || selectedConv.createdAt)}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn-delete-conv"
                    title="Delete this conversation"
                    onClick={() => setConvToDelete(selectedConv)}
                  >
                    <Trash2 size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn-delete-conv"
                    style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)' }}
                    title="Close"
                    onClick={() => {
                      cancelTts();
                      setSelectedConv(null);
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="conv-detail-body">
                {isLoadingDetail ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    <Loader2 size={24} className="spin-icon" style={{ margin: '0 auto 8px' }} />
                    <p style={{ fontSize: '13px' }}>Loading conversation history from database...</p>
                  </div>
                ) : detailError ? (
                  <div className="ai-error-banner">
                    <div className="ai-error-header">
                      <AlertCircle size={15} />
                      <strong>Error loading messages</strong>
                    </div>
                    <div className="ai-error-body">{detailError}</div>
                  </div>
                ) : !selectedConv.messages || selectedConv.messages.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                    <p style={{ fontSize: '13px' }}>No messages recorded in this conversation.</p>
                  </div>
                ) : (
                  selectedConv.messages.map((m) => {
                    const isUser = m.role === 'user';
                    const isPlayingThis = activeAudioMsgId === m.id && isTtsPlaying;

                    return (
                      <div
                        key={m.id}
                        className={`conv-msg-bubble ${isUser ? 'conv-msg-user' : 'conv-msg-model'}`}
                      >
                        <div className="conv-msg-header">
                          <span className="conv-msg-role">
                            {isUser ? 'User' : 'Vaani Assistant'}
                            {m.model && <span style={{ opacity: 0.6, fontSize: '10px', marginLeft: '6px' }}>({m.model})</span>}
                          </span>
                          <span className="conv-msg-time">{formatTimestamp(m.createdAt)}</span>
                        </div>

                        <div className="conv-msg-content">{m.content}</div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                          <button
                            type="button"
                            className={`btn-tts-action ${isPlayingThis ? 'btn-tts-stop' : 'btn-tts-play'}`}
                            onClick={() => handleToggleSpeak(m.id, m.content, m.language || selectedConv.language)}
                            title={isPlayingThis ? 'Stop voice playback' : 'Listen with browser TTS'}
                          >
                            {isPlayingThis ? <Pause size={12} /> : <Volume2 size={12} />}
                            <span>{isPlayingThis ? 'Stop' : 'Listen'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="conv-detail-footer">
                <button
                  type="button"
                  className="btn-confirm-cancel"
                  onClick={() => {
                    cancelTts();
                    setSelectedConv(null);
                  }}
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {convToDelete && (
          <div className="conv-detail-overlay" onClick={() => setConvToDelete(null)}>
            <motion.div
              className="conv-detail-card"
              style={{ maxWidth: '440px' }}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="conv-detail-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={18} color="#EF4444" />
                  <h3 className="conv-detail-title">Delete Conversation</h3>
                </div>
                <button
                  type="button"
                  className="btn-delete-conv"
                  style={{ background: 'transparent', border: 'none' }}
                  onClick={() => setConvToDelete(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="conv-detail-body" style={{ padding: '20px 24px' }}>
                <p style={{ fontSize: '13px', color: '#E2E8F0', lineHeight: 1.5 }}>
                  Are you sure you want to permanently delete <strong>&ldquo;{convToDelete.title}&rdquo;</strong>?
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  This will remove the conversation record and all associated message turns from the persistent database. This action cannot be undone.
                </p>
              </div>

              <div className="conv-detail-footer">
                <button
                  type="button"
                  className="btn-confirm-cancel"
                  disabled={isDeleting}
                  onClick={() => setConvToDelete(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-confirm-delete"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                >
                  {isDeleting ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* New Conversation Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="conv-detail-overlay" onClick={() => setShowCreateModal(false)}>
            <motion.div
              className="conv-detail-card"
              style={{ maxWidth: '520px' }}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            >
              <form onSubmit={handleCreateSubmit}>
                <div className="conv-detail-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Plus size={18} color="#8B5CF6" />
                    <h3 className="conv-detail-title">New Conversation</h3>
                  </div>
                  <button
                    type="button"
                    className="btn-delete-conv"
                    style={{ background: 'transparent', border: 'none' }}
                    onClick={() => setShowCreateModal(false)}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="conv-detail-body" style={{ padding: '20px 24px', gap: '14px' }}>
                  {createError && (
                    <div className="ai-error-banner" style={{ padding: '8px 12px' }}>
                      <span style={{ fontSize: '12px', color: '#FECACA' }}>{createError}</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: '#E2E8F0' }}>
                      Conversation Title (Optional)
                    </label>
                    <input
                      type="text"
                      className="ai-text-input"
                      placeholder="e.g., Weekly Team Sync or Client Review"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: '#E2E8F0' }}>
                      Language
                    </label>
                    <div className="lang-filter-pills" style={{ alignSelf: 'flex-start' }}>
                      {[
                        { code: 'en', label: 'English' },
                        { code: 'hi', label: 'Hindi' },
                        { code: 'gu', label: 'Gujarati' }
                      ].map(item => (
                        <button
                          key={item.code}
                          type="button"
                          className={`filter-pill ${newLang === item.code ? 'active' : ''}`}
                          onClick={() => setNewLang(item.code)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: '#E2E8F0' }}>
                      Initial Message *
                    </label>
                    <textarea
                      className="ai-text-input"
                      rows={4}
                      placeholder={
                        newLang === 'hi'
                          ? 'नमस्ते वाणी, आज के मुख्य कार्य क्या हैं?'
                          : newLang === 'gu'
                          ? 'નમસ્તે વાણી, પ્રોજેક્ટ સ્ટેટસ વિશે જણાવો.'
                          : 'Hello Vaani, schedule a briefing call for tomorrow morning.'
                      }
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      required
                      style={{ resize: 'vertical' }}
                    />
                  </div>
                </div>

                <div className="conv-detail-footer">
                  <button
                    type="button"
                    className="btn-confirm-cancel"
                    disabled={isCreating}
                    onClick={() => setShowCreateModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-new-conv"
                    disabled={isCreating}
                  >
                    {isCreating ? (
                      <>
                        <Loader2 size={14} className="spin-icon" /> Creating...
                      </>
                    ) : (
                      <>
                        <Check size={14} /> Create Record
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
