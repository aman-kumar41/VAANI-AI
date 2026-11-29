import React from 'react';
import {
  Zap,
  ShieldCheck,
  TrendingUp
} from 'lucide-react';
import { usageMetrics } from '../data/mockData';
import './UsageOverview.css';

export default function UsageOverview() {
  const { voiceMinutes, languagesDistribution, performance, weeklyUsage } = usageMetrics;

  const maxWeekly = Math.max(...weeklyUsage.map(w => w.mins));

  return (
    <div className="usage-overview-grid" role="region" aria-label="Usage overview metrics">
      {/* Card 1: Voice Minutes & Monthly Quota */}
      <div className="glass-panel usage-card quota-card">
        <div className="usage-card-top">
          <div className="card-badge-row">
            <span className="card-tag">SIMULATED QUOTA</span>
            <span className="card-percent">{voiceMinutes.percentage}%</span>
          </div>
          <h4 className="card-main-stat">
            {voiceMinutes.used} <span className="stat-unit">/ {voiceMinutes.total} mins</span>
          </h4>
          <p className="card-stat-desc">Monthly Voice AI synthesis & recognition preview</p>
        </div>

        {/* Progress bar */}
        <div className="progress-track" aria-label={`Voice quota used: ${voiceMinutes.percentage}%`}>
          <div
            className="progress-fill"
            style={{ width: `${voiceMinutes.percentage}%` }}
          />
        </div>

        <div className="quota-footer">
          <span className="quota-renew">Renews in 12 days</span>
          <span className="quota-plan">Demo Enterprise Pool</span>
        </div>
      </div>

      {/* Card 2: Indic Multilingual Breakdown */}
      <div className="glass-panel usage-card language-card">
        <div className="card-badge-row">
          <span className="card-tag">INDIC DISTRIBUTION</span>
          <span className="card-accent-pill">Demo Telemetry</span>
        </div>
        <h4 className="card-subtitle-head">Voice Interactions by Language</h4>

        {/* Multi-color stacked distribution bar */}
        <div className="lang-stacked-bar" aria-label="Language distribution bar">
          {languagesDistribution.map(item => (
            <div
              key={item.name}
              className="lang-segment"
              style={{
                width: `${item.percentage}%`,
                backgroundColor: item.color
              }}
              title={`${item.name}: ${item.percentage}%`}
            />
          ))}
        </div>

        {/* Legend */}
        <div className="lang-legend-list">
          {languagesDistribution.map(item => (
            <div key={item.name} className="legend-item">
              <span className="legend-dot" style={{ backgroundColor: item.color }} aria-hidden="true" />
              <span className="legend-label">{item.name}</span>
              <span className="legend-val">{item.percentage}%</span>
            </div>
          ))}
        </div>
      </div>

      {/* Card 3: Engine Accuracy & Latency Performance */}
      <div className="glass-panel usage-card perf-card">
        <div className="card-badge-row">
          <span className="card-tag">DEMO ENGINE HEALTH</span>
          <span className="badge-emerald badge-tiny">Benchmark</span>
        </div>

        <div className="perf-stats-grid">
          <div className="perf-stat-block">
            <span className="perf-label">Simulated Latency</span>
            <div className="perf-val-row">
              <Zap size={16} className="perf-icon-bolt" aria-hidden="true" />
              <span className="perf-value">{performance.avgLatency}</span>
            </div>
            <span className="perf-sub">End-to-end voice turnaround</span>
          </div>

          <div className="perf-stat-block">
            <span className="perf-label">Indic Accuracy</span>
            <div className="perf-val-row">
              <ShieldCheck size={16} className="perf-icon-shield" aria-hidden="true" />
              <span className="perf-value">{performance.accuracy}</span>
            </div>
            <span className="perf-sub">Phonetic test benchmark</span>
          </div>
        </div>
      </div>

      {/* Card 4: Weekly Activity Chart */}
      <div className="glass-panel usage-card chart-card">
        <div className="card-badge-row">
          <span className="card-tag">WEEKLY SESSIONS (DEMO)</span>
          <span className="card-trend" aria-label="18.4 percent weekly increase">
            <TrendingUp size={13} aria-hidden="true" /> +18.4%
          </span>
        </div>

        {/* CSS Bar Chart */}
        <div className="weekly-bars-container" aria-label="Weekly session bar chart">
          {weeklyUsage.map((w) => {
            const heightPercent = (w.mins / maxWeekly) * 100;
            const isHighest = w.mins === maxWeekly;

            return (
              <div key={w.day} className="bar-column">
                <div className="bar-wrapper">
                  <div
                    className={`bar-fill ${isHighest ? 'highest' : ''}`}
                    style={{ height: `${heightPercent}%` }}
                    title={`${w.day}: ${w.mins} mins`}
                    tabIndex={0}
                    role="img"
                    aria-label={`${w.day}: ${w.mins} minutes`}
                  >
                    <span className="bar-tooltip" aria-hidden="true">{w.mins}m</span>
                  </div>
                </div>
                <span className="bar-label">{w.day}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
