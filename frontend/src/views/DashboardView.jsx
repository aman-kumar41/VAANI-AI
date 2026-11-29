import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import VoiceOrb from '../components/VoiceOrb';
import RecentConversations from '../components/RecentConversations';
import TaskSummary from '../components/TaskSummary';
import UpcomingAppointments from '../components/UpcomingAppointments';
import OrderTrackingWidget from '../components/OrderTrackingWidget';
import SupportTicketsWidget from '../components/SupportTicketsWidget';
import UsageOverview from '../components/UsageOverview';
import { greetings } from '../data/mockData';
import '../styles/Dashboard.css';

export default function DashboardView({
  currentLanguage = 'en',
  voiceState = 'idle',
  onVoiceStateChange,
  onNavigate
}) {
  const currentGreeting = greetings[currentLanguage] || greetings.en;

  return (
    <motion.div
      className="dashboard-view-container"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* 1. Large Animated AI Voice Orb Centerpiece */}
      <section className="glass-panel dashboard-hero-card" aria-label="Voice Assistant Centerpiece">
        <div className="hero-bg-glow" aria-hidden="true" />

        <div className="hero-header-row">
          <div className="hero-badge-wrap">
            <span className="indic-tagline-pill">
              <Sparkles size={12} className="inline-icon" aria-hidden="true" /> {currentGreeting.tagline}
            </span>
          </div>
          <span className="latency-micro-badge" title="Local demo simulated benchmark">
            Simulated Benchmark • 24ms
          </span>
        </div>

        <VoiceOrb
          currentState={voiceState}
          onStateChange={onVoiceStateChange}
          currentLanguage={currentLanguage}
          labels={currentGreeting}
          isLarge={false}
        />
      </section>

      {/* 2. Middle Row: Recent Conversations + Tasks & Reminders */}
      <section className="dashboard-grid-mid">
        <RecentConversations
          currentLanguage={currentLanguage}
          onOpenAll={() => onNavigate('conversations')}
        />
        <TaskSummary
          currentLanguage={currentLanguage}
          onOpenAll={() => onNavigate('tasks')}
        />
      </section>

      {/* 3. Services Row: Feature 2 (Appointments) + Feature 6 (Order Tracking) */}
      <section className="dashboard-grid-mid dashboard-services-row">
        <UpcomingAppointments
          currentLanguage={currentLanguage}
          onNavigateToVoice={() => onNavigate('voice')}
        />
        <OrderTrackingWidget
          currentLanguage={currentLanguage}
        />
      </section>

      {/* 4. Support & Telephony Row: Feature 3 (Customer Support Tickets) + Usage */}
      <section className="dashboard-grid-mid dashboard-services-row">
        <SupportTicketsWidget
          currentLanguage={currentLanguage}
        />
        <UsageOverview />
      </section>
    </motion.div>
  );
}
