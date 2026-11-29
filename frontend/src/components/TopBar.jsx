import React, { useState, useEffect } from 'react';
import {
  Menu,
  Globe,
  Bell,
  Calendar,
  ChevronDown,
  Check,
  LogOut
} from 'lucide-react';
import { languages, greetings } from '../data/mockData';
import { checkBackendHealth } from '../services/api';
import AccessibilityToolbar from './AccessibilityToolbar';
import './TopBar.css';

export default function TopBar({
  currentLanguage = 'en',
  onLanguageChange,
  onOpenMobileSidebar,
  activePage = 'dashboard',
  onNavigate,
  currentUser,
  onLogout
}) {
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [backendHealth, setBackendHealth] = useState({
    checked: false,
    connected: false,
    latencyMs: null
  });

  const [formattedDate] = useState(() => {
    const today = new Date();
    const dateOptions = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' };
    return today.toLocaleDateString('en-US', dateOptions);
  });

  // Probe backend health status on mount
  useEffect(() => {
    let isMounted = true;

    async function probeBackend() {
      const result = await checkBackendHealth();
      if (isMounted) {
        setBackendHealth({
          checked: true,
          connected: result.connected,
          latencyMs: result.latencyMs
        });
      }
    }

    probeBackend();
    return () => { isMounted = false; };
  }, []);

  const currentGreeting = greetings[currentLanguage] || greetings.en;
  const currentLangObj = languages.find(l => l.id === currentLanguage) || languages[0];

  return (
    <header className="vaani-topbar" role="banner">
      {/* Left Area: Mobile Menu + Welcome Title */}
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-hamburger-btn"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
        >
          <Menu size={22} />
        </button>

        <div className="greeting-wrapper">
          <div className="greeting-row">
            <h1 className="greeting-heading">
              {currentGreeting.hello}, <span className="greeting-username">{currentUser?.name ? currentUser.name.split(' ')[0] : 'Vikram'}</span>
            </h1>
            <span className="greeting-wave" role="img" aria-label="waving hand">👋</span>
          </div>
          <p className="greeting-subtext">
            {currentGreeting.sub}
          </p>
        </div>
      </div>

      {/* Right Area: Date + Language Switcher + Status Indicator + Notifications */}
      <div className="topbar-right">
        {/* Date Display */}
        <div className="date-badge" title="Current session date">
          <Calendar size={14} className="date-icon" />
          <span className="date-text">{formattedDate}</span>
        </div>

        {/* System Latency / Backend Health Pill */}
        <div
          className="latency-indicator"
          title={
            backendHealth.connected
              ? `Backend Connected (Node.js/Express) • Latency: ${backendHealth.latencyMs}ms`
              : "Simulated latency benchmark (Backend offline or local demo mode)"
          }
        >
          <span className="live-dot" />
          <span className="latency-text">
            {backendHealth.connected
              ? `API: ${backendHealth.latencyMs}ms`
              : 'Sim. 24ms'}
          </span>
        </div>

        {/* Voice Accessibility Assistant Toolbar */}
        <AccessibilityToolbar
          activePage={activePage}
          onNavigate={onNavigate}
          currentLanguage={currentLanguage}
        />

        {/* Language Switcher Dropdown */}
        <div className="lang-switcher-wrapper">
          <button
            type="button"
            className={`lang-btn ${isLangDropdownOpen ? 'active' : ''}`}
            onClick={() => setIsLangDropdownOpen(prev => !prev)}
            aria-expanded={isLangDropdownOpen}
            aria-haspopup="listbox"
            aria-label={`Select language, current language is ${currentLangObj.name}`}
          >
            <Globe size={16} className="lang-icon" />
            <span className="lang-active-label">
              <span className="lang-flag">{currentLangObj.flag}</span>
              <span className="lang-name">{currentLangObj.nativeName}</span>
              <span className="lang-code-pill">{currentLangObj.code}</span>
            </span>
            <ChevronDown size={14} className={`chevron-icon ${isLangDropdownOpen ? 'rotated' : ''}`} />
          </button>

          {isLangDropdownOpen && (
            <>
              <div
                className="dropdown-click-outside"
                onClick={() => setIsLangDropdownOpen(false)}
                aria-hidden="true"
              />
              <div className="lang-dropdown-menu" role="listbox" aria-label="Available languages">
                <div className="dropdown-header">
                  <span>SELECT LANGUAGE</span>
                  <span className="indic-tag">DEMO INDIC AI</span>
                </div>
                {languages.map((lang) => {
                  const isSelected = currentLanguage === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`lang-option ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        onLanguageChange(lang.id);
                        setIsLangDropdownOpen(false);
                      }}
                    >
                      <div className="option-content">
                        <span className="opt-flag">{lang.flag}</span>
                        <div className="opt-text">
                          <span className="opt-native">{lang.nativeName}</span>
                          <span className="opt-sub">{lang.name}</span>
                        </div>
                      </div>
                      {isSelected && <Check size={16} className="opt-check" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Notification Bell */}
        <div className="notif-wrapper">
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={() => setNotificationsOpen(prev => !prev)}
            aria-expanded={notificationsOpen}
            aria-haspopup="true"
            aria-label="Demo notifications menu"
          >
            <Bell size={18} />
            <span className="notif-badge">3</span>
          </button>

          {notificationsOpen && (
            <>
              <div
                className="dropdown-click-outside"
                onClick={() => setNotificationsOpen(false)}
                aria-hidden="true"
              />
              <div className="notif-dropdown-menu" role="dialog" aria-label="Demo notifications">
                <div className="notif-header">
                  <span>Simulated Notifications</span>
                  <span className="notif-count-tag">3 New</span>
                </div>
                <div className="notif-list">
                  <div className="notif-item unread">
                    <div className="notif-dot" />
                    <div className="notif-info">
                      <p className="notif-msg">New Hindi voice briefing ready for Q4 results</p>
                      <span className="notif-time">10 mins ago • Demo</span>
                    </div>
                  </div>
                  <div className="notif-item unread">
                    <div className="notif-dot" />
                    <div className="notif-info">
                      <p className="notif-msg">Task scheduled: Client briefing tomorrow 3 PM</p>
                      <span className="notif-time">1 hour ago • Demo</span>
                    </div>
                  </div>
                  <div className="notif-item">
                    <div className="notif-info">
                      <p className="notif-msg">Gujarati ASR model v2.4 calibrated successfully</p>
                      <span className="notif-time">4 hours ago • Demo</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Authenticated User Profile Badge & Logout */}
        {currentUser && (
          <div className="user-profile-topbar" title={`Signed in as ${currentUser.email}`}>
            <div className="user-avatar-initial">
              {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <span className="user-name-label">{currentUser.name}</span>
            <button
              type="button"
              className="btn-logout-icon"
              onClick={onLogout}
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut size={14} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
