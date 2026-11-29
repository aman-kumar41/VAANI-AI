import React from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Globe,
  ShieldCheck
} from 'lucide-react';
import UsageOverview from '../components/UsageOverview';
import '../styles/Pages.css';

export default function AnalyticsView() {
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
          <h2 className="page-main-heading">Voice Analytics & Benchmark Telemetry</h2>
          <p className="page-description">
            Simulated telemetry, acoustic inference duration, and Indic language distribution metrics.
          </p>
        </div>
        <div className="page-actions-wrap">
          <span className="badge badge-emerald">
            <Activity size={12} aria-hidden="true" /> Simulated Benchmark: 210ms
          </span>
        </div>
      </div>

      {/* Demo Telemetry Disclaimer */}
      <div className="demo-banner-strip">
        <span>⚡ <strong>Simulated Metrics Notice:</strong> The analytics and charts below display simulated acoustic test fixtures for dashboard review. No live server or telephony channels are connected.</span>
      </div>

      <UsageOverview />

      <div className="settings-grid">
        <div className="glass-panel settings-card">
          <h3 className="settings-group-title">
            <Globe size={18} className="gradient-text" aria-hidden="true" /> Regional Speech Insights (Demo)
          </h3>
          <p className="page-description">
            Simulated acoustic tuning metrics for regional Indian dialects and code-switching.
          </p>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">Hinglish / Code-Switching Rate</span>
              <span className="setting-desc">Simulated language-blending recognition</span>
            </div>
            <span className="perf-value">98.9%</span>
          </div>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">Gujarati Colloquial Dialects</span>
              <span className="setting-desc">Simulated model benchmark for Surati & Kathiyawadi</span>
            </div>
            <span className="perf-value">97.8%</span>
          </div>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">Background Noise Rejection</span>
              <span className="setting-desc">Simulated spectral noise filter performance</span>
            </div>
            <span className="perf-value">28 dB</span>
          </div>
        </div>

        <div className="glass-panel settings-card">
          <h3 className="settings-group-title">
            <ShieldCheck size={18} className="gradient-text" aria-hidden="true" /> System Resilience (Demo Benchmarks)
          </h3>
          <p className="page-description">
            Simulated availability and acoustic response latency benchmarks.
          </p>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">TTS Synthesis Speed</span>
              <span className="setting-desc">Simulated real-time factor (RTF) across Indic voices</span>
            </div>
            <span className="perf-value" style={{ color: '#6EE7B7' }}>0.14x</span>
          </div>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">Uptime & Reliability Target</span>
              <span className="setting-desc">Simulated 30-day operational SLA target</span>
            </div>
            <span className="perf-value">99.98%</span>
          </div>

          <div className="setting-row">
            <div className="setting-info">
              <span className="setting-title">Simulated Concurrent Channels</span>
              <span className="setting-desc">Mock multi-channel streaming simulation</span>
            </div>
            <span className="perf-value">3 / 10</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
