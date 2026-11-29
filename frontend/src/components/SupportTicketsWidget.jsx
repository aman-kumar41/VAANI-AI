import React, { useState, useEffect, useCallback } from 'react';
import {
  LifeBuoy,
  AlertCircle,
  CheckCircle,
  Clock,
  UserCheck,
  RefreshCw,
  Sparkles,
  MessageSquare
} from 'lucide-react';
import { fetchSupportTickets, escalateSupportTicket, fetchSupportFaq } from '../services/api';
import './SupportTicketsWidget.css';

const TEXTS = {
  en: {
    title: 'Customer Support & Tickets',
    subtitle: 'AI assistance, grievance tracking & escalation',
    noTickets: 'No support tickets found',
    open: 'Open',
    inProgress: 'In Progress',
    resolved: 'Resolved',
    closed: 'Closed',
    escalateBtn: 'Escalate to Human',
    escalating: 'Escalating...',
    escalatedBadge: 'Escalated to Tier-2',
    faqTitle: 'Common Inquiries (FAQs)',
    askVoiceHint: 'Tip: Say "File a complaint about delivery" in Voice Studio to open a ticket',
    simulationNotice: 'Real-time human telephony connection is simulated in development environment.',
    qDelivery: 'Delivery Timelines',
    qReturns: 'Return & Refund Policy',
    qAppointments: 'Appointment Rescheduling'
  },
  hi: {
    title: 'ग्राहक सहायता एवं टिकट',
    subtitle: 'एआई सहायता, शिकायत ट्रैकिंग एवं एस्केलेशन',
    noTickets: 'कोई सहायता टिकट नहीं मिला',
    open: 'खुला है',
    inProgress: 'प्रगति पर',
    resolved: 'समाधान हुआ',
    closed: 'बंद',
    escalateBtn: 'मानव सहायता मांगें',
    escalating: 'भेजा जा रहा है...',
    escalatedBadge: 'वरिष्ठ सहायता को प्रेषित',
    faqTitle: 'सामान्य प्रश्न (FAQs)',
    askVoiceHint: 'सुझाव: वॉइस स्टूडियो में बोलें "डिलीवरी के बारे में शिकायत दर्ज करो"',
    simulationNotice: 'विकास परिवेश में वास्तविक मानव टेलीफोनी कनेक्शन सिम्युलेटेड है।',
    qDelivery: 'डिलीवरी समय सीमा',
    qReturns: 'वापसी और रिफंड नीति',
    qAppointments: 'अपॉइंटमेंट पुनर्निर्धारण'
  },
  gu: {
    title: 'ગ્રાહક સહાય અને ટિકિટો',
    subtitle: 'એઆઈ સહાય, ફરિયાદ ટ્રેકિંગ અને એસ્કેલેશન',
    noTickets: 'કોઈ સહાયતા ટિકિટ મળી નથી',
    open: 'ખુલ્લી છે',
    inProgress: 'પ્રગતિમાં',
    resolved: 'ઉકેલાઈ ગયું',
    closed: 'બંધ',
    escalateBtn: 'માનવ સહાય મેળવો',
    escalating: 'મોકલાઈ રહ્યું છે...',
    escalatedBadge: 'વરિષ્ઠ સહાયતાને મોકલેલ',
    faqTitle: 'વારંવાર પૂછાતા પ્રશ્નો (FAQs)',
    askVoiceHint: 'સલાહ: વોઇસ સ્ટુડિયોમાં કહો "ડિલિવરી અંગે ફરિયાદ નોંધો"',
    simulationNotice: 'ડેવલપમેન્ટ વાતાવરણમાં વાસ્તવિક માનવ ટેલિફોની કનેક્શન સિમ્યુલેટેડ છે.',
    qDelivery: 'ડિલિવરી સમય મર્યાદા',
    qReturns: 'રીટર્ન અને રિફંડ નીતિ',
    qAppointments: 'એપોઇન્ટમેન્ટ પુનર્નિર્ધારણ'
  }
};

export default function SupportTicketsWidget({ currentLanguage = 'en' }) {
  const [tickets, setTickets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [escalatingId, setEscalatingId] = useState(null);
  const [activeFaq, setActiveFaq] = useState(null);
  const [faqAnswer, setFaqAnswer] = useState(null);
  const [isFaqLoading, setIsFaqLoading] = useState(false);

  const t = TEXTS[currentLanguage] || TEXTS.en;

  const loadTickets = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchSupportTickets();
      if (res && res.success && Array.isArray(res.data)) {
        setTickets(res.data);
      }
    } catch {
      // Safe fallback
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  // Auto-refresh active FAQ answer when language changes
  useEffect(() => {
    if (!activeFaq) return;
    const queries = {
      delivery: 'How long does delivery take?',
      returns: 'What is your return policy?',
      appointments: 'Can I reschedule my appointment?'
    };
    if (queries[activeFaq]) {
      fetchSupportFaq({ question: queries[activeFaq], language: currentLanguage })
        .then(res => {
          if (res && res.success && res.data) setFaqAnswer(res.data.answer);
        })
        .catch(() => {});
    }
  }, [currentLanguage, activeFaq]);

  const handleEscalate = async (ticketId) => {
    setEscalatingId(ticketId);
    try {
      const res = await escalateSupportTicket(ticketId, { language: currentLanguage });
      if (res && res.success && res.data) {
        setTickets(prev => prev.map(tkt => tkt.id === ticketId ? res.data : tkt));
      }
    } catch {
      // Safe fallback
    } finally {
      setEscalatingId(null);
    }
  };

  const handleQueryFaq = async (queryKey, sampleQuery) => {
    if (activeFaq === queryKey) {
      setActiveFaq(null);
      setFaqAnswer(null);
      return;
    }
    setActiveFaq(queryKey);
    setIsFaqLoading(true);
    try {
      const res = await fetchSupportFaq({ question: sampleQuery, language: currentLanguage });
      if (res && res.success && res.data) {
        setFaqAnswer(res.data.answer);
      }
    } catch {
      // Safe fallback
    } finally {
      setIsFaqLoading(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'open':
        return <span className="tkt-badge status-open"><AlertCircle size={11} /> {t.open}</span>;
      case 'in_progress':
        return <span className="tkt-badge status-progress"><Clock size={11} /> {t.inProgress}</span>;
      case 'resolved':
      case 'closed':
        return <span className="tkt-badge status-resolved"><CheckCircle size={11} /> {t.resolved}</span>;
      default:
        return <span className="tkt-badge">{status}</span>;
    }
  };

  return (
    <div className="support-tickets-card glass-panel" id="support-tickets-section">
      <div className="tkt-header-row">
        <div className="tkt-title-wrap">
          <div className="tkt-icon-badge">
            <LifeBuoy size={18} className="text-secondary-accent" />
          </div>
          <div>
            <h3 className="tkt-title">{t.title}</h3>
            <p className="tkt-subtitle">{t.subtitle}</p>
          </div>
        </div>
        <button
          className="tkt-refresh-btn"
          onClick={loadTickets}
          title="Refresh tickets"
          disabled={isLoading}
        >
          <RefreshCw size={14} className={isLoading ? 'spin' : ''} />
        </button>
      </div>

      <div className="tkt-content-area">
        {isLoading && tickets.length === 0 ? (
          <div className="tkt-loading-state">
            <RefreshCw size={20} className="spin text-muted" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="tkt-empty-state">
            <MessageSquare size={24} className="text-muted mb-2" />
            <p>{t.noTickets}</p>
          </div>
        ) : (
          <div className="tkt-list">
            {tickets.map((tkt) => {
              const ticketId = tkt.ticketId || tkt.id;
              const isEscalated = tkt.escalatedToHuman || tkt.escalated_to_human;
              const isResolved = tkt.status === 'resolved' || tkt.status === 'closed';

              return (
                <div key={ticketId} className="tkt-item-card">
                  <div className="tkt-item-top">
                    <div className="tkt-id-group">
                      <span className="tkt-id-code">{ticketId}</span>
                      <span className="tkt-category-pill">{tkt.category}</span>
                      <span className={`tkt-priority-pill priority-${tkt.priority}`}>{tkt.priority}</span>
                    </div>
                    {getStatusBadge(tkt.status)}
                  </div>

                  <div className="tkt-issue-text">
                    {tkt.issue}
                  </div>

                  {tkt.resolutionNotes && (
                    <div className="tkt-notes-box">
                      <span className="notes-lbl">Note:</span> {tkt.resolutionNotes}
                    </div>
                  )}

                  <div className="tkt-item-footer">
                    <span className="tkt-date">{new Date(tkt.createdAt || tkt.created_at).toLocaleDateString()}</span>

                    {isEscalated ? (
                      <span className="tkt-escalated-pill">
                        <UserCheck size={12} /> {t.escalatedBadge}
                      </span>
                    ) : !isResolved ? (
                      <button
                        className="tkt-escalate-btn"
                        onClick={() => handleEscalate(ticketId)}
                        disabled={escalatingId === ticketId}
                      >
                        {escalatingId === ticketId ? t.escalating : t.escalateBtn}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick FAQ Accordion */}
      <div className="tkt-faq-section">
        <span className="faq-section-title">{t.faqTitle}</span>
        <div className="faq-pills-row">
          <button
            type="button"
            className={`faq-pill-btn ${activeFaq === 'delivery' ? 'active' : ''}`}
            onClick={() => handleQueryFaq('delivery', 'How long does delivery take?')}
          >
            {t.qDelivery}
          </button>
          <button
            type="button"
            className={`faq-pill-btn ${activeFaq === 'returns' ? 'active' : ''}`}
            onClick={() => handleQueryFaq('returns', 'What is your return policy?')}
          >
            {t.qReturns}
          </button>
          <button
            type="button"
            className={`faq-pill-btn ${activeFaq === 'appointments' ? 'active' : ''}`}
            onClick={() => handleQueryFaq('appointments', 'Can I reschedule my appointment?')}
          >
            {t.qAppointments}
          </button>
        </div>

        {activeFaq && (
          <div className="faq-answer-panel">
            {isFaqLoading ? (
              <span className="text-muted"><RefreshCw size={12} className="spin" /> Loading answer...</span>
            ) : (
              <p className="faq-answer-text">{faqAnswer}</p>
            )}
          </div>
        )}
      </div>

      <div className="tkt-disclaimer-row">
        <Sparkles size={12} className="text-muted" />
        <span>{t.simulationNotice}</span>
      </div>
    </div>
  );
}
