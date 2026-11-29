import React, { useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import AuthView from './views/AuthView';
import DashboardView from './views/DashboardView';
import VoiceAssistantView from './views/VoiceAssistantView';
import TranslatorView from './views/TranslatorView';
import FormAssistantView from './views/FormAssistantView';
import PhoneAgentView from './views/PhoneAgentView';
import ConversationsView from './views/ConversationsView';
import TasksView from './views/TasksView';
import AnalyticsView from './views/AnalyticsView';
import SettingsView from './views/SettingsView';
import { getCurrentUser, logoutUser } from './services/api';
import './App.css';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  const [activePage, setActivePage] = useState('dashboard');
  const [currentLanguage, setCurrentLanguage] = useState('en');
  const [voiceState, setVoiceState] = useState('idle');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Restore authenticated session on mount
  useEffect(() => {
    let isMounted = true;

    async function checkAuth() {
      try {
        const res = await getCurrentUser();
        if (isMounted) {
          if (res && res.success && res.data?.user) {
            setCurrentUser(res.data.user);
          } else {
            setCurrentUser(null);
          }
        }
      } catch {
        if (isMounted) {
          setCurrentUser(null);
        }
      } finally {
        if (isMounted) {
          setIsAuthChecking(false);
        }
      }
    }

    checkAuth();
    return () => { isMounted = false; };
  }, []);

  const handleLogout = async () => {
    await logoutUser();
    setCurrentUser(null);
  };

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed(prev => !prev);
  };

  const handleOpenMobileSidebar = () => {
    setIsMobileSidebarOpen(true);
  };

  const handleCloseMobileSidebar = () => {
    setIsMobileSidebarOpen(false);
  };

  // Authentication Loading State
  if (isAuthChecking) {
    return (
      <div className="auth-page-container">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
          <Loader2 size={38} className="spin-icon" color="#8B5CF6" />
          <span style={{ color: '#E2E8F0', fontSize: '13px', fontWeight: 600, letterSpacing: '0.3px' }}>
            Restoring secure session...
          </span>
        </div>
      </div>
    );
  }

  // Protected Route Guard: If not authenticated, render AuthView
  if (!currentUser) {
    return <AuthView onAuthSuccess={(user) => setCurrentUser(user)} />;
  }

  return (
    <div className="app-container">
      {/* 1. Responsive Collapsible Sidebar */}
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={handleCloseMobileSidebar}
        currentLanguage={currentLanguage}
      />

      {/* Main Content Area */}
      <div className="main-content-wrapper">
        {/* 2. Top Bar with User Identity, Language Selector & Greeting */}
        <TopBar
          currentLanguage={currentLanguage}
          onLanguageChange={setCurrentLanguage}
          onOpenMobileSidebar={handleOpenMobileSidebar}
          activePage={activePage}
          onNavigate={setActivePage}
          currentUser={currentUser}
          onLogout={handleLogout}
        />

        {/* 3. Page Content with Framer Motion Page Entrance Transition */}
        <main className="page-container-scrollable">
          <AnimatePresence mode="wait">
            {activePage === 'dashboard' && (
              <DashboardView
                key="dashboard"
                currentLanguage={currentLanguage}
                voiceState={voiceState}
                onVoiceStateChange={setVoiceState}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'assistant' && (
              <VoiceAssistantView
                key="assistant"
                currentLanguage={currentLanguage}
                voiceState={voiceState}
                onVoiceStateChange={setVoiceState}
              />
            )}

            {activePage === 'translator' && (
              <TranslatorView
                key="translator"
                currentLanguage={currentLanguage}
              />
            )}

            {activePage === 'forms' && (
              <FormAssistantView
                key="forms"
                currentLanguage={currentLanguage}
              />
            )}

            {activePage === 'phone' && (
              <PhoneAgentView
                key="phone"
                currentLanguage={currentLanguage}
              />
            )}

            {activePage === 'conversations' && (
              <ConversationsView
                key="conversations"
                currentLanguage={currentLanguage}
              />
            )}

            {activePage === 'tasks' && (
              <TasksView
                key="tasks"
                currentLanguage={currentLanguage}
              />
            )}

            {activePage === 'analytics' && (
              <AnalyticsView
                key="analytics"
                currentLanguage={currentLanguage}
              />
            )}

            {activePage === 'settings' && (
              <SettingsView
                key="settings"
                currentLanguage={currentLanguage}
                onLanguageChange={setCurrentLanguage}
                currentUser={currentUser}
                onLogout={handleLogout}
              />
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
