import React, { useState, useEffect } from 'react';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Cpu,
  Zap,
  Clock,
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  Info
} from 'lucide-react';
import { getAiUsageSummary, getAiUsageHistory } from '../services/api';
import './AiUsageMonitor.css';

const STATUS_CONFIG = {
  AVAILABLE: {
    label: 'Available',
    color: '#10B981',
    bgColor: 'rgba(16, 185, 129, 0.15)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
    icon: CheckCircle2,
    desc: 'AI service is operational and responding to requests.'
  },
  QUOTA_LIMIT_REACHED: {
    label: 'Quota Reached',
    color: '#F59E0B',
    bgColor: 'rgba(245, 158, 11, 0.15)',
    borderColor: 'rgba(245, 158, 11, 0.35)',
    icon: AlertTriangle,
    desc: 'Daily Gemini free-tier quota has been exhausted. Resets tomorrow.'
  },
  API_KEY_ERROR: {
    label: 'API Key Error',
    color: '#EF4444',
    bgColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: 'rgba(239, 68, 68, 0.35)',
    icon: XCircle,
    desc: 'Gemini API key is invalid or not configured on server.'
  },
  MODEL_ERROR: {
    label: 'Model Error',
    color: '#F97316',
    bgColor: 'rgba(249, 115, 22, 0.15)',
    borderColor: 'rgba(249, 115, 22, 0.35)',
    icon: AlertOctagon,
    desc: 'Configured model not found or unavailable.'
  },
  SERVICE_ERROR: {
    label: 'Service Error',
    color: '#A855F7',
    bgColor: 'rgba(168, 85, 247, 0.15)',
    borderColor: 'rgba(168, 85, 247, 0.35)',
    icon: AlertTriangle,
    desc: 'Upstream Gemini service is temporarily unavailable.'
  },
  UNKNOWN: {
    label: 'Unknown',
    color: '#94A3B8',
    bgColor: 'rgba(148, 163, 184, 0.15)',
    borderColor: 'rgba(148, 163, 184, 0.35)',
    icon: Info,
    desc: 'AI service status is unverified.'
  }
};

export default function AiUsageMonitor() {
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    let isMounted = true;

    async function loadTelemetry() {
      try {
        const [sumRes, histRes] = await Promise.all([
          getAiUsageSummary(),
          getAiUsageHistory({ page: historyPage, limit: 10, status: statusFilter })
        ]);

        if (!isMounted) return;

        if (sumRes && sumRes.success && sumRes.data) {
          setSummary(sumRes.data);
        } else if (sumRes?.error) {
          setLoadError(sumRes.error.message || 'Failed to fetch AI usage summary');
        }

        if (histRes && histRes.success && histRes.data) {
          setHistory(histRes.data.items || []);
          setHistoryTotal(histRes.data.total || 0);
          setTotalPages(histRes.data.totalPages || 1);
        }
      } catch (err) {
        if (!isMounted) return;
        setLoadError(err.message || 'Network error fetching AI telemetry');
      } finally {
        if (isMounted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    loadTelemetry();

    return () => {
      isMounted = false;
    };
  }, [historyPage, statusFilter, refreshTrigger]);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    setRefreshTrigger(t => t + 1);
  };

  const currentStatusKey = summary?.currentStatus || 'UNKNOWN';
  const statusCfg = STATUS_CONFIG[currentStatusKey] || STATUS_CONFIG.UNKNOWN;
  const StatusIcon = statusCfg.icon;

  return (
    <div className="glass-panel ai-usage-container" role="region" aria-label="AI Usage and Quota Monitor">
      {/* Header & Status Banner */}
      <div className="ai-usage-header">
        <div className="ai-usage-title-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Activity size={18} className="gradient-text" aria-hidden="true" />
            <h3 className="settings-group-title" style={{ margin: 0 }}>
              AI Telemetry & Quota Monitor
            </h3>
          </div>
          <button
            type="button"
            className="btn-refresh-usage"
            onClick={handleManualRefresh}
            disabled={isLoading || isRefreshing}
            title="Refresh AI usage statistics"
            aria-label="Refresh AI usage statistics"
          >
            <RefreshCw size={13} className={isRefreshing ? 'spin-icon' : ''} />
            <span>{isRefreshing ? 'Updating...' : 'Refresh'}</span>
          </button>
        </div>
        <p className="page-description" style={{ margin: '4px 0 12px' }}>
          Live request monitoring, failure telemetry, and Google Gemini quota status detection.
        </p>

        {/* Live Service Status Banner */}
        <div
          className="ai-status-card"
          style={{
            background: statusCfg.bgColor,
            borderColor: statusCfg.borderColor
          }}
        >
          <div className="ai-status-main">
            <StatusIcon size={20} color={statusCfg.color} />
            <div>
              <div className="ai-status-badge-row">
                <span className="ai-status-label" style={{ color: statusCfg.color }}>
                  {statusCfg.label}
                </span>
                <span className="ai-status-model-pill">
                  <Cpu size={11} style={{ marginRight: 4, display: 'inline' }} />
                  {summary?.model || 'gemini-3.5-flash-lite'}
                </span>
              </div>
              <p className="ai-status-desc">
                {summary?.statusMessage || statusCfg.desc}
              </p>
            </div>
          </div>
        </div>

        {/* Important Quota Notice */}
        <div className="ai-quota-notice">
          <Info size={13} color="#94A3B8" />
          <span>
            {summary?.quotaNotice || 'App request counts reflect local user interactions and are not Google official project quotas.'}
          </span>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="ai-stats-grid">
        <div className="ai-stat-card">
          <span className="ai-stat-label">Total Requests</span>
          <div className="ai-stat-value-row">
            <span className="ai-stat-num">{summary?.totalRequests ?? 0}</span>
          </div>
          <span className="ai-stat-sub">Lifetime sessions</span>
        </div>

        <div className="ai-stat-card">
          <span className="ai-stat-label">Successful</span>
          <div className="ai-stat-value-row">
            <span className="ai-stat-num" style={{ color: '#6EE7B7' }}>
              {summary?.successfulRequests ?? 0}
            </span>
          </div>
          <span className="ai-stat-sub">Completed turns</span>
        </div>

        <div className="ai-stat-card">
          <span className="ai-stat-label">Quota Errors (429)</span>
          <div className="ai-stat-value-row">
            <span className="ai-stat-num" style={{ color: summary?.quotaErrors > 0 ? '#FBBF24' : '#CBD5E1' }}>
              {summary?.quotaErrors ?? 0}
            </span>
          </div>
          <span className="ai-stat-sub">Limit reached</span>
        </div>

        <div className="ai-stat-card">
          <span className="ai-stat-label">Other Errors</span>
          <div className="ai-stat-value-row">
            <span className="ai-stat-num" style={{ color: summary?.otherErrors > 0 ? '#F87171' : '#CBD5E1' }}>
              {summary?.otherErrors ?? 0}
            </span>
          </div>
          <span className="ai-stat-sub">Provider / network</span>
        </div>

        <div className="ai-stat-card">
          <span className="ai-stat-label">Success Rate</span>
          <div className="ai-stat-value-row">
            <span className="ai-stat-num" style={{ color: '#A78BFA' }}>
              {summary ? `${summary.successRate}%` : '100%'}
            </span>
          </div>
          <span className="ai-stat-sub">Reliability index</span>
        </div>
      </div>

      {/* Recent History Section */}
      <div className="ai-history-section">
        <div className="ai-history-header">
          <h4 className="ai-history-title">
            <Clock size={15} style={{ marginRight: 6, display: 'inline' }} />
            Recent Request Log ({historyTotal})
          </h4>

          {/* Filter Pills */}
          <div className="ai-filter-pills" role="tablist" aria-label="Filter usage logs">
            {[
              { id: 'all', label: 'All' },
              { id: 'success', label: 'Success' },
              { id: 'quota', label: 'Quota (429)' },
              { id: 'error', label: 'Errors' }
            ].map(f => (
              <button
                key={f.id}
                type="button"
                className={`filter-pill ${statusFilter === f.id ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter(f.id);
                  setHistoryPage(1);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* History Table / Items */}
        {isLoading ? (
          <div className="ai-empty-state">
            <RefreshCw size={24} className="spin-icon" color="#8B5CF6" />
            <p>Loading AI telemetry records...</p>
          </div>
        ) : loadError ? (
          <div className="ai-error-notice">
            <AlertTriangle size={16} color="#F87171" />
            <span>{loadError}</span>
          </div>
        ) : history.length === 0 ? (
          <div className="ai-empty-state">
            <Zap size={24} color="#64748B" />
            <p>No AI request records found for the selected filter.</p>
          </div>
        ) : (
          <div className="ai-history-list">
            {history.map(item => {
              const isOk = item.status === 'success';
              const isQuota = item.errorCode === 'QUOTA_EXCEEDED';
              return (
                <div key={item.id} className="ai-history-row">
                  <div className="ai-history-cell-status">
                    <span
                      className={`ai-badge ${isOk ? 'badge-ok' : isQuota ? 'badge-quota' : 'badge-err'}`}
                    >
                      {isOk ? 'SUCCESS' : isQuota ? 'QUOTA 429' : (item.errorCode || 'ERROR')}
                    </span>
                  </div>

                  <div className="ai-history-cell-source">
                    <span className="ai-source-pill">
                      {item.source === 'task_assistant' ? 'Task Assistant' : 'Chat'}
                    </span>
                    <span className="ai-model-name">{item.model}</span>
                  </div>

                  <div className="ai-history-cell-error">
                    {item.errorMessage ? (
                      <span className="ai-error-snippet" title={item.errorMessage}>
                        {item.errorMessage}
                      </span>
                    ) : (
                      <span className="ai-duration-snippet">
                        <Zap size={11} style={{ marginRight: 3, display: 'inline' }} />
                        {item.durationMs}ms
                      </span>
                    )}
                  </div>

                  <div className="ai-history-cell-time">
                    {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="ai-pagination-bar">
            <button
              type="button"
              className="btn-page-nav"
              onClick={() => setHistoryPage(p => Math.max(1, p - 1))}
              disabled={historyPage <= 1}
              aria-label="Previous Page"
            >
              <ChevronLeft size={14} />
              <span>Prev</span>
            </button>

            <span className="ai-page-indicator">
              Page {historyPage} of {totalPages}
            </span>

            <button
              type="button"
              className="btn-page-nav"
              onClick={() => setHistoryPage(p => Math.min(totalPages, p + 1))}
              disabled={historyPage >= totalPages}
              aria-label="Next Page"
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
