import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckSquare,
  Check,
  Clock,
  ChevronRight,
  Plus,
  PlayCircle,
  Circle,
  Loader2,
  ListTodo
} from 'lucide-react';
import { fetchTasks, fetchTaskStats, updateTask } from '../services/api';
import './TaskSummary.css';

export default function TaskSummary({ currentLanguage = 'en', onOpenAll }) {
  const [tasks, setTasks] = useState([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, inProgress: 0, completed: 0 });
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [tasksRes, statsRes] = await Promise.all([
        fetchTasks({ limit: 4 }),
        fetchTaskStats()
      ]);

      if (tasksRes && tasksRes.success && Array.isArray(tasksRes.data)) {
        setTasks(tasksRes.data);
      }
      if (statsRes && statsRes.success && statsRes.data) {
        setStats(statsRes.data);
      }
    } catch {
      // Safe fallback
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const [tasksRes, statsRes] = await Promise.all([
          fetchTasks({ limit: 4 }),
          fetchTaskStats()
        ]);
        if (!ignore) {
          if (tasksRes && tasksRes.success && Array.isArray(tasksRes.data)) {
            setTasks(tasksRes.data);
          }
          if (statsRes && statsRes.success && statsRes.data) {
            setStats(statsRes.data);
          }
        }
      } catch {
        // Safe fallback
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    init();
    return () => { ignore = true; };
  }, []);

  const handleCycleStatus = async (task) => {
    let nextStatus = 'pending';
    if (task.status === 'pending') nextStatus = 'in_progress';
    else if (task.status === 'in_progress') nextStatus = 'completed';
    else nextStatus = 'pending';

    // Optimistic UI update
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: nextStatus } : t));

    try {
      await updateTask(task.id, { status: nextStatus });
      loadData();
    } catch {
      loadData();
    }
  };

  const panelHeading = currentLanguage === 'hi'
    ? 'टास्क और एक्शन आइटम्स'
    : currentLanguage === 'gu'
    ? 'કાર્યો અને એક્શન આઇટમ્સ'
    : 'Tasks & Action Items';

  return (
    <div className="glass-panel task-summary-panel">
      {/* Header */}
      <div className="panel-header">
        <div className="panel-title-group">
          <div className="icon-chip blue" aria-hidden="true">
            <CheckSquare size={18} />
          </div>
          <div>
            <div className="title-with-badge">
              <h3 className="panel-title">{panelHeading}</h3>
              <span className="task-count-badge" aria-label={`${stats.pending} pending tasks`}>
                {stats.pending} pending
              </span>
            </div>
            <p className="panel-subtitle">Live database action items for current user</p>
          </div>
        </div>

        {onOpenAll && (
          <button
            type="button"
            className="btn-state-chip"
            onClick={onOpenAll}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <Plus size={13} />
            <span>New Task</span>
          </button>
        )}
      </div>

      {/* Step 5: Real Task Statistics Grid */}
      <div
        className="task-stats-bar"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '8px',
          padding: '12px 16px',
          background: 'rgba(0, 0, 0, 0.25)',
          borderRadius: '10px',
          border: '1px solid rgba(255, 255, 255, 0.05)',
          margin: '0 16px 12px'
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>Total Tasks</span>
          <strong style={{ fontSize: '15px', color: '#F8FAFC' }}>{stats.total}</strong>
        </div>
        <div style={{ textAlign: 'center' }}>
          <span style={{ fontSize: '11px', color: '#C4B5FD', display: 'block' }}>Pending</span>
          <strong style={{ fontSize: '15px', color: '#A78BFA' }}>{stats.pending}</strong>
        </div>
        <div style={{ textAlign: 'center' }}>
          <span style={{ fontSize: '11px', color: '#67E8F9', display: 'block' }}>In Progress</span>
          <strong style={{ fontSize: '15px', color: '#06B6D4' }}>{stats.inProgress}</strong>
        </div>
        <div style={{ textAlign: 'center' }}>
          <span style={{ fontSize: '11px', color: '#6EE7B7', display: 'block' }}>Completed</span>
          <strong style={{ fontSize: '15px', color: '#10B981' }}>{stats.completed}</strong>
        </div>
      </div>

      {/* Task List */}
      <div className="tasks-container" style={{ padding: '0 16px 12px' }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
            <Loader2 size={20} className="spin-icon" style={{ margin: '0 auto 6px' }} />
            <span style={{ fontSize: '12px' }}>Loading tasks...</span>
          </div>
        ) : tasks.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--text-muted)' }}>
            <ListTodo size={24} style={{ margin: '0 auto 6px', opacity: 0.4 }} />
            <p style={{ fontSize: '13px', color: '#CBD5E1', marginBottom: '4px' }}>No tasks recorded yet</p>
            <p style={{ fontSize: '11px' }}>Click "New Task" or open Tasks view to create your first item.</p>
          </div>
        ) : (
          tasks.map(task => {
            const isCompleted = task.status === 'completed';
            const isInProgress = task.status === 'in_progress';

            return (
              <div
                key={task.id}
                className={`task-row ${isCompleted ? 'completed' : ''}`}
                style={{
                  borderLeft: isInProgress ? '3px solid #06B6D4' : isCompleted ? '3px solid #10B981' : '3px solid #8B5CF6'
                }}
              >
                {/* Status Toggle Button */}
                <button
                  type="button"
                  className={`task-checkbox ${isCompleted ? 'checked' : ''}`}
                  onClick={() => handleCycleStatus(task)}
                  title={`Status: ${task.status.replace('_', ' ')}. Click to advance.`}
                  aria-label={`Advance task status from ${task.status}`}
                >
                  {isCompleted ? (
                    <Check size={12} strokeWidth={3} />
                  ) : isInProgress ? (
                    <PlayCircle size={13} color="#06B6D4" />
                  ) : (
                    <Circle size={10} color="#8B5CF6" />
                  )}
                </button>

                {/* Task Content */}
                <div className="task-content">
                  <span
                    className="task-name"
                    title={task.title}
                    style={{ textDecoration: isCompleted ? 'line-through' : 'none' }}
                  >
                    {task.title}
                  </span>
                  <div className="task-metadata">
                    {task.dueAt && (
                      <span className="task-due">
                        <Clock size={11} aria-hidden="true" /> {new Date(task.dueAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: '9px',
                        padding: '1px 5px',
                        borderRadius: '3px',
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        color: isCompleted ? '#6EE7B7' : isInProgress ? '#67E8F9' : '#C4B5FD',
                        background: 'rgba(255, 255, 255, 0.05)'
                      }}
                    >
                      {task.status.replace('_', ' ')}
                    </span>
                  </div>
                </div>

                {/* Priority Badge */}
                <div className="task-priority-box">
                  <span className={`priority-tag priority-${task.priority.toLowerCase()}`}>
                    {task.priority}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Link */}
      {onOpenAll && (
        <div className="panel-footer">
          <button
            type="button"
            className="btn-view-all"
            onClick={onOpenAll}
          >
            <span>Manage All Tasks</span>
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
