import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Clock,
  XCircle,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import { fetchAppointments, cancelAppointment } from '../services/api';
import './UpcomingAppointments.css';

const TEXTS = {
  en: {
    title: 'Upcoming Appointments',
    subtitle: 'Doctor, clinic & service bookings',
    noAppointments: 'No upcoming appointments scheduled',
    cancel: 'Cancel',
    cancelling: 'Cancelling...',
    scheduled: 'Confirmed',
    cancelled: 'Cancelled',
    completed: 'Completed',
    provider: 'Provider',
    service: 'Service',
    voiceHint: 'Tip: Say "Book appointment with Dr. Mehta tomorrow at 11 AM" in Voice Studio'
  },
  hi: {
    title: 'आगामी अपॉइंटमेंट्स',
    subtitle: 'डॉक्टर, क्लिनिक और सेवा बुकिंग',
    noAppointments: 'कोई आगामी अपॉइंटमेंट निर्धारित नहीं है',
    cancel: 'रद्द करें',
    cancelling: 'रद्द हो रहा है...',
    scheduled: 'पुष्टित',
    cancelled: 'रद्द',
    completed: 'पूर्ण',
    provider: 'प्रदाता',
    service: 'सेवा',
    voiceHint: 'सुझाव: वॉइस स्टूडियो में बोलें "कल सुबह 11 बजे डॉक्टर मेहता से अपॉइंटमेंट बुक करो"'
  },
  gu: {
    title: 'આગામી એપોઇન્ટમેન્ટ્સ',
    subtitle: 'ડૉક્ટર, ક્લિનિક અને સર્વિસ બુકિંગ',
    noAppointments: 'કોઈ આગામી એપોઇન્ટમેન્ટ નિર્ધારિત નથી',
    cancel: 'રદ કરો',
    cancelling: 'રદ થઈ રહ્યું છે...',
    scheduled: 'પુષ્ટિ થયેલ',
    cancelled: 'રદ થયેલ',
    completed: 'પૂર્ણ',
    provider: 'પ્રદાતા',
    service: 'સેવા',
    voiceHint: 'સલાહ: વોઇસ સ્ટુડિયોમાં કહો "કાલે સવારે 11 વાગ્યે ડોક્ટર મહેતા સાથે એપોઇન્ટમેન્ટ બુક કરો"'
  }
};

export default function UpcomingAppointments({ currentLanguage = 'en', onNavigateToVoice }) {
  const [appointments, setAppointments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

  const t = TEXTS[currentLanguage] || TEXTS.en;

  const loadAppointments = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchAppointments();
      if (res && res.success && Array.isArray(res.data)) {
        setAppointments(res.data);
      }
    } catch {
      // Handled
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const handleCancel = async (id) => {
    setCancellingId(id);
    try {
      const res = await cancelAppointment(id);
      if (res && res.success) {
        setAppointments(prev => prev.map(a => a.id === id ? { ...a, status: 'cancelled' } : a));
      }
    } catch (err) {
      // Safe fallback
    } finally {
      setCancellingId(null);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'confirmed':
      case 'scheduled':
        return <span className="app-status-badge scheduled"><CheckCircle size={12} /> {t.scheduled}</span>;
      case 'cancelled':
        return <span className="app-status-badge cancelled"><XCircle size={12} /> {t.cancelled}</span>;
      case 'completed':
        return <span className="app-status-badge completed"><CheckCircle size={12} /> {t.completed}</span>;
      default:
        return <span className="app-status-badge">{status}</span>;
    }
  };

  return (
    <div className="upcoming-appointments-card glass-panel" id="upcoming-appointments-section">
      <div className="app-header-row">
        <div className="app-title-wrap">
          <div className="app-icon-badge">
            <Calendar size={18} className="text-primary-accent" />
          </div>
          <div>
            <h3 className="app-title">{t.title}</h3>
            <p className="app-subtitle">{t.subtitle}</p>
          </div>
        </div>
        <button
          className="app-refresh-btn"
          onClick={loadAppointments}
          title="Refresh appointments"
          disabled={isLoading}
        >
          <RefreshCw size={14} className={isLoading ? 'spin' : ''} />
        </button>
      </div>

      <div className="app-content-area">
        {isLoading && appointments.length === 0 ? (
          <div className="app-loading-state">
            <RefreshCw size={20} className="spin text-muted" />
          </div>
        ) : appointments.length === 0 ? (
          <div className="app-empty-state">
            <AlertCircle size={24} className="text-muted mb-2" />
            <p>{t.noAppointments}</p>
          </div>
        ) : (
          <div className="app-list">
            {appointments.map((app) => {
              const provider = app.providerName || app.provider_name || 'Medical Clinic';
              const service = app.serviceName || app.service_name || 'General Consultation';
              const date = app.appointmentDate || app.appointment_date || '';
              const start = app.startTime || app.start_time || '';
              const end = app.endTime || app.end_time || '';
              const isCancelled = app.status === 'cancelled';

              return (
                <div key={app.id} className={`app-item-card ${isCancelled ? 'cancelled-card' : ''}`}>
                  <div className="app-item-main">
                    <div className="app-item-header">
                      <span className="app-provider-name">{provider}</span>
                      {getStatusBadge(app.status)}
                    </div>
                    <div className="app-service-name">
                      <span>{service}</span>
                    </div>
                    <div className="app-time-slot">
                      <Clock size={13} className="text-muted inline-icon" />
                      <span>{date} • {start}{end ? ` - ${end}` : ''}</span>
                    </div>
                    {app.notes && (
                      <div className="app-notes-snippet">
                        <span>"{app.notes}"</span>
                      </div>
                    )}
                  </div>

                  <div className="app-item-actions">
                    {!isCancelled && (
                      <button
                        className="app-cancel-btn"
                        onClick={() => handleCancel(app.id)}
                        disabled={cancellingId === app.id}
                        title="Cancel appointment"
                      >
                        {cancellingId === app.id ? t.cancelling : t.cancel}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="app-footer-hint" onClick={onNavigateToVoice} style={{ cursor: onNavigateToVoice ? 'pointer' : 'default' }}>
        <Sparkles size={13} className="text-secondary-accent" />
        <span>{t.voiceHint}</span>
      </div>
    </div>
  );
}
