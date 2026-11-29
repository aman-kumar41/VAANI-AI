import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  Mic,
  Languages,
  FileText,
  PhoneCall,
  MessageSquare,
  CheckSquare,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Zap,
  X
} from 'lucide-react';
import './Sidebar.css';

export default function Sidebar({
  activePage = 'dashboard',
  onNavigate,
  isCollapsed = false,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
  currentLanguage = 'en'
}) {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', labelHi: 'डैशबोर्ड', labelGu: 'ડેશબોર્ડ', icon: LayoutDashboard },
    { id: 'assistant', label: 'Voice Assistant', labelHi: 'वॉइस असिस्टेंट', labelGu: 'વૉઇસ આસિસ્ટન્ટ', icon: Mic, badge: 'Demo' },
    { id: 'translator', label: 'Translator', labelHi: 'लाइव अनुवादक', labelGu: 'લાઇવ અનુવાદક', icon: Languages, badge: 'Live' },
    { id: 'forms', label: 'Form Assistant', labelHi: 'फॉर्म असिस्टेंट', labelGu: 'ફોર્મ આસિસ્ટન્ટ', icon: FileText, badge: 'Voice' },
    { id: 'phone', label: 'AI Phone Agent', labelHi: 'एआई फ़ोन एजेंट', labelGu: 'એઆઈ ફોન એજન્ટ', icon: PhoneCall, badge: 'Voice' },
    { id: 'conversations', label: 'Conversations', labelHi: 'संवाद इतिहास', labelGu: 'સંવાદો', icon: MessageSquare, count: '14' },
    { id: 'tasks', label: 'Tasks & Reminders', labelHi: 'टास्क व रिमाइंडर्स', labelGu: 'કાર્યો અને રિમાઇન્ડર્સ', icon: CheckSquare, count: '4' },
    { id: 'analytics', label: 'Analytics', labelHi: 'एनालिटिक्स', labelGu: 'એનાલિટિક્સ', icon: BarChart3 },
    { id: 'settings', label: 'Settings', labelHi: 'सेटिंग्स', labelGu: 'સેટિંગ્સ', icon: Settings },
  ];

  // Close mobile drawer on Escape key press
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isMobileOpen && onCloseMobile) {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const getNavLabel = (item) => {
    if (currentLanguage === 'hi') return item.labelHi;
    if (currentLanguage === 'gu') return item.labelGu;
    return item.label;
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`vaani-sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}
        aria-label="Main Navigation"
      >
        {/* Header / Brand */}
        <div className="sidebar-brand-container">
          <div className="brand-logo-area">
            <div className="brand-icon-wrapper" title="Vaani AI">
              <Sparkles className="brand-sparkle" size={20} />
              <div className="icon-glow" />
            </div>
            {(!isCollapsed || isMobileOpen) && (
              <div className="brand-text-block">
                <div className="brand-title-row">
                  <span className="brand-title">VAANI</span>
                  <span className="brand-ai-badge">DEMO</span>
                </div>
                <span className="brand-tagline">
                  {currentLanguage === 'hi'
                    ? 'बहुभाषी इंडिक वॉइस एआई (डेमो)'
                    : currentLanguage === 'gu'
                    ? 'બહુભાષી ભારતીય વૉઇસ એઆઈ (ડેમો)'
                    : 'Multilingual Indic Voice AI'}
                </span>
              </div>
            )}
          </div>

          {/* Mobile Close Button */}
          <button
            type="button"
            className="mobile-close-btn"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation List */}
        <nav className="sidebar-nav">
          <div className="nav-section-title">
            {(!isCollapsed || isMobileOpen) && <span>NAVIGATION</span>}
          </div>

          <ul className="nav-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              const label = getNavLabel(item);

              return (
                <li key={item.id} className="nav-item">
                  <button
                    type="button"
                    className={`nav-link ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      onNavigate(item.id);
                      if (onCloseMobile) onCloseMobile();
                    }}
                    data-tooltip={label}
                    title={isCollapsed && !isMobileOpen ? label : undefined}
                    aria-label={label}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className="nav-icon-box">
                      <Icon size={19} />
                    </span>

                    {(!isCollapsed || isMobileOpen) && (
                      <span className="nav-text">{label}</span>
                    )}

                    {(!isCollapsed || isMobileOpen) && item.badge && (
                      <span className="nav-badge-pill">{item.badge}</span>
                    )}

                    {(!isCollapsed || isMobileOpen) && item.count && (
                      <span className="nav-count-pill">{item.count}</span>
                    )}

                    {isActive && <span className="active-indicator" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* System Simulation Health Card (shown when expanded) */}
        {(!isCollapsed || isMobileOpen) && (
          <div className="sidebar-engine-card">
            <div className="engine-card-header">
              <div className="engine-status-indicator">
                <span className="ping-dot" />
                <span className="engine-name">Demo Engine v2.4</span>
              </div>
              <span className="engine-latency">Sim. 24ms</span>
            </div>
            <p className="engine-desc">
              Client-side mock pipeline • Hindi, Gujarati & English
            </p>
          </div>
        )}

        {/* User Profile & Collapse Toggle Footer */}
        <div className="sidebar-footer">
          <div className="user-profile-widget" title="Vikram Sharma (Demo User)">
            <div className="user-avatar">
              <span>VS</span>
              <span className="avatar-status-dot" />
            </div>
            {(!isCollapsed || isMobileOpen) && (
              <div className="user-info">
                <span className="user-name">Vikram Sharma</span>
                <span className="user-tier">
                  <Zap size={11} className="tier-icon" /> Demo Enterprise
                </span>
              </div>
            )}
          </div>

          {/* Desktop Collapse Button */}
          <button
            type="button"
            className="collapse-toggle-btn"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>
      </aside>
    </>
  );
}
