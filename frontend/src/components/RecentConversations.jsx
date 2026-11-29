import React, { useState } from 'react';
import {
  MessageSquare,
  Play,
  Pause,
  Clock,
  ChevronRight,
  Volume2
} from 'lucide-react';
import { recentConversations } from '../data/mockData';
import './RecentConversations.css';

export default function RecentConversations({ currentLanguage = 'en', onOpenAll }) {
  const [filterLang, setFilterLang] = useState('ALL');
  const [playingId, setPlayingId] = useState(null);

  const filtered = recentConversations.filter(c => {
    if (filterLang === 'ALL') return true;
    return c.langCode === filterLang;
  });

  const togglePlay = (id) => {
    if (playingId === id) {
      setPlayingId(null);
    } else {
      setPlayingId(id);
    }
  };

  const getTitle = (conv) => {
    if (currentLanguage === 'hi') return conv.titleHi || conv.title;
    if (currentLanguage === 'gu') return conv.titleGu || conv.title;
    return conv.title;
  };

  const getSnippet = (conv) => {
    if (currentLanguage === 'hi') return conv.snippetHi || conv.snippet;
    if (currentLanguage === 'gu') return conv.snippetGu || conv.snippet;
    return conv.snippet;
  };

  return (
    <div className="glass-panel recent-conv-panel">
      {/* Header */}
      <div className="panel-header">
        <div className="panel-title-group">
          <div className="icon-chip purple" aria-hidden="true">
            <MessageSquare size={18} />
          </div>
          <div>
            <h3 className="panel-title">
              {currentLanguage === 'hi'
                ? 'हाल के वॉयस संवाद'
                : currentLanguage === 'gu'
                ? 'તાજેતરના વૉઇસ સંવાદો'
                : 'Recent Conversations'}
            </h3>
            <p className="panel-subtitle">Simulated transcripts & dialogue summaries</p>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="lang-filter-pills" role="tablist" aria-label="Filter conversations by language">
          {['ALL', 'EN', 'HI', 'GU'].map(lang => (
            <button
              key={lang}
              type="button"
              role="tab"
              aria-selected={filterLang === lang}
              className={`filter-pill ${filterLang === lang ? 'active' : ''}`}
              onClick={() => setFilterLang(lang)}
            >
              {lang}
            </button>
          ))}
        </div>
      </div>

      {/* Conversations List */}
      <div className="conv-list">
        {filtered.map(conv => {
          const isPlaying = playingId === conv.id;
          const title = getTitle(conv);
          const snippet = getSnippet(conv);

          return (
            <div
              key={conv.id}
              className={`conv-card ${isPlaying ? 'card-playing' : ''}`}
            >
              {/* Play Audio Button Demo */}
              <button
                type="button"
                className={`btn-play-audio ${isPlaying ? 'playing' : ''}`}
                onClick={() => togglePlay(conv.id)}
                aria-label={isPlaying ? `Pause demo audio for ${title}` : `Play demo audio preview for ${title}`}
              >
                {isPlaying ? <Pause size={14} /> : <Play size={14} className="play-icon-offset" />}
              </button>

              {/* Conversation Info */}
              <div className="conv-details">
                <div className="conv-meta-row">
                  <span className={`conv-lang-pill lang-${conv.langCode.toLowerCase()}`}>
                    {conv.language}
                  </span>
                  <span className="conv-time">
                    <Clock size={12} /> {conv.duration} • {conv.timestamp}
                  </span>
                  <span className="conv-category-pill">{conv.category}</span>
                </div>

                <h4 className="conv-title">{title}</h4>
                <p className="conv-snippet">{snippet}</p>

                {/* Animated sound wave if playing */}
                {isPlaying && (
                  <div className="playback-visualizer" role="status">
                    <Volume2 size={13} className="wave-icon" />
                    <span className="playback-label">Playing simulated neural voice preview...</span>
                    <div className="mini-soundwave" aria-hidden="true">
                      {[...Array(6)].map((_, idx) => (
                        <span key={idx} className="wave-bar" />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Sentiment pill */}
              <div className="conv-sentiment-box">
                <span className={`sentiment-badge badge-${conv.sentiment.toLowerCase()}`}>
                  {conv.sentiment}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer View All Link */}
      {onOpenAll && (
        <div className="panel-footer">
          <button
            type="button"
            className="btn-view-all"
            onClick={onOpenAll}
          >
            <span>View All Conversations</span>
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
