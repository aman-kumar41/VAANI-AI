import React, { useState, useEffect, useCallback } from 'react';
import {
  Package,
  Truck,
  MapPin,
  Clock,
  Search,
  CheckCircle2,
  Circle,
  Sparkles,
  AlertCircle
} from 'lucide-react';
import { trackOrder } from '../services/api';
import './OrderTrackingWidget.css';

const TEXTS = {
  en: {
    title: 'Order & Service Tracking',
    subtitle: 'Live delivery milestones & status',
    placeholder: 'Enter tracking # (e.g. VN-4091-EXP)',
    trackBtn: 'Track',
    tracking: 'Tracking...',
    quickPills: 'Demo Orders:',
    location: 'Current Location',
    carrier: 'Carrier',
    eta: 'Estimated Delivery',
    step_order_placed: 'Order Placed',
    step_processing: 'Processing',
    step_dispatched: 'Dispatched',
    step_out_for_delivery: 'Out for Delivery',
    step_delivered: 'Delivered',
    notFound: 'No package found with that tracking code or ID'
  },
  hi: {
    title: 'ऑर्डर और सेवा ट्रैकिंग',
    subtitle: 'लाइव डिलीवरी माइलस्टोन और स्थिति',
    placeholder: 'ट्रैकिंग नंबर डालें (उदा. VN-4091-EXP)',
    trackBtn: 'ट्रैक करें',
    tracking: 'ट्रैक हो रहा है...',
    quickPills: 'डेमो ऑर्डर्स:',
    location: 'वर्तमान स्थान',
    carrier: 'कूरियर',
    eta: 'अनुमानित डिलीवरी',
    step_order_placed: 'ऑर्डर स्वीकृत',
    step_processing: 'प्रसंस्करण',
    step_dispatched: 'भेज दिया गया',
    step_out_for_delivery: 'डिलीवरी के लिए रवाना',
    step_delivered: 'डिलीवर किया गया',
    notFound: 'इस ट्रैकिंग कोड के साथ कोई पार्सल नहीं मिला'
  },
  gu: {
    title: 'ઓર્ડર અને સર્વિસ ટ્રેકિંગ',
    subtitle: 'લાઇવ ડિલિવરી માઇલસ્ટોન અને સ્થિતિ',
    placeholder: 'ટ્રેકિંગ નંબર લખો (દા.ત. VN-4091-EXP)',
    trackBtn: 'ટ્રેક કરો',
    tracking: 'ટ્રેક થઈ રહ્યું છે...',
    quickPills: 'ડેમો ઓર્ડર:',
    location: 'હાલનું સ્થળ',
    carrier: 'કુરિયર',
    eta: 'અંદાજિત ડિલિવરી',
    step_order_placed: 'ઓર્ડર સ્વીકારાયો',
    step_processing: 'પ્રોસેસિંગ',
    step_dispatched: 'મોકલી દેવાયું',
    step_out_for_delivery: 'ડિલિવરી માટે નીકળ્યું',
    step_delivered: 'ડિલિવર થયું',
    notFound: 'આ ટ્રેકિંગ કોડ સાથે કોઈ પાર્સલ મળ્યું નથી'
  }
};

export default function OrderTrackingWidget({ currentLanguage = 'en', initialTrackingNumber = '' }) {
  const [query, setQuery] = useState(initialTrackingNumber || 'VN-4091-EXP');
  const [orderData, setOrderData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const t = TEXTS[currentLanguage] || TEXTS.en;

  const handleTrack = useCallback(async (trackingCode) => {
    const code = (trackingCode || query).trim();
    if (!code) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await trackOrder(code, currentLanguage);
      if (res && res.success && res.data) {
        setOrderData(res.data);
      } else {
        setErrorMsg(res?.error?.message || t.notFound);
        setOrderData(null);
      }
    } catch {
      setErrorMsg(t.notFound);
      setOrderData(null);
    } finally {
      setIsLoading(false);
    }
  }, [query, currentLanguage, t.notFound]);

  useEffect(() => {
    // Initial auto-track for the default demo package
    handleTrack('VN-4091-EXP');
  }, [handleTrack]);

  const getStepLabel = (stepKey) => {
    return t[`step_${stepKey}`] || stepKey;
  };

  return (
    <div className="order-tracking-card glass-panel" id="order-tracking-section">
      <div className="track-header-row">
        <div className="track-title-wrap">
          <div className="track-icon-badge">
            <Package size={18} className="text-secondary-accent" />
          </div>
          <div>
            <h3 className="track-title">{t.title}</h3>
            <p className="track-subtitle">{t.subtitle}</p>
          </div>
        </div>
      </div>

      <div className="track-search-bar">
        <div className="track-input-wrap">
          <Search size={15} className="track-search-icon" />
          <input
            type="text"
            className="track-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.placeholder}
            onKeyDown={(e) => e.key === 'Enter' && handleTrack(query)}
          />
        </div>
        <button
          className="track-action-btn"
          onClick={() => handleTrack(query)}
          disabled={isLoading || !query.trim()}
        >
          {isLoading ? t.tracking : t.trackBtn}
        </button>
      </div>

      <div className="track-quick-pills">
        <span className="pills-label">{t.quickPills}</span>
        <button
          type="button"
          className={`pill-btn ${query === 'VN-4091-EXP' ? 'active' : ''}`}
          onClick={() => { setQuery('VN-4091-EXP'); handleTrack('VN-4091-EXP'); }}
        >
          VN-4091-EXP (Express)
        </button>
        <button
          type="button"
          className={`pill-btn ${query === 'VN-8820-IND' ? 'active' : ''}`}
          onClick={() => { setQuery('VN-8820-IND'); handleTrack('VN-8820-IND'); }}
        >
          VN-8820-IND (Pharma)
        </button>
      </div>

      {errorMsg && (
        <div className="track-error-state">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {orderData && (
        <div className="track-result-panel">
          <div className="track-result-header">
            <div>
              <span className="track-item-name">{orderData.itemName || orderData.item_name || 'Package Item'}</span>
              <span className="track-code-badge">{orderData.trackingNumber || orderData.tracking_number}</span>
            </div>
            <div className="track-carrier-badge">
              <Truck size={13} />
              <span>{orderData.carrier || 'Logistics'}</span>
            </div>
          </div>

          <div className="track-meta-grid">
            <div className="meta-box">
              <span className="meta-lbl">{t.location}</span>
              <span className="meta-val highlight">
                <MapPin size={12} className="inline-icon" /> {orderData.currentLocation || orderData.current_location || 'Local Hub'}
              </span>
            </div>
            <div className="meta-box">
              <span className="meta-lbl">{t.eta}</span>
              <span className="meta-val">
                <Clock size={12} className="inline-icon" /> {orderData.estimatedDelivery || orderData.estimated_delivery || 'Scheduled'}
              </span>
            </div>
          </div>

          {/* 5-Step Visual Timeline */}
          <div className="track-timeline">
            {orderData.timeline && orderData.timeline.map((step, idx) => {
              const stepKey = step.key || step.step || `step-${idx}`;
              const isDone = step.isCompleted || step.completed;
              const isCurrent = step.isCurrent || step.current;
              const stepTitle = step.title || getStepLabel(stepKey);

              return (
                <div
                  key={stepKey}
                  className={`timeline-step ${isDone ? 'completed' : ''} ${isCurrent ? 'current' : ''}`}
                >
                  <div className="step-indicator">
                    {isDone ? (
                      <CheckCircle2 size={16} className="step-icon done" />
                    ) : isCurrent ? (
                      <div className="step-pulse-ring"><Circle size={14} className="step-icon active" /></div>
                    ) : (
                      <Circle size={14} className="step-icon pending" />
                    )}
                    {idx < orderData.timeline.length - 1 && <div className="step-line" />}
                  </div>
                  <div className="step-details">
                    <span className="step-name">{stepTitle}</span>
                    {step.date && <span className="step-timestamp">{step.date}</span>}
                  </div>
                </div>
              );
            })}
          </div>

          {(orderData.spokenSummary || orderData.spoken_summary) && (
            <div className="track-spoken-card">
              <Sparkles size={13} className="text-secondary-accent" />
              <span className="spoken-text">
                {typeof (orderData.spokenSummary || orderData.spoken_summary) === 'string'
                  ? (orderData.spokenSummary || orderData.spoken_summary)
                  : currentLanguage === 'gu' && (orderData.spokenSummary || orderData.spoken_summary).gu
                  ? (orderData.spokenSummary || orderData.spoken_summary).gu
                  : currentLanguage === 'hi' && (orderData.spokenSummary || orderData.spoken_summary).hi
                  ? (orderData.spokenSummary || orderData.spoken_summary).hi
                  : (orderData.spokenSummary || orderData.spoken_summary).en}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
