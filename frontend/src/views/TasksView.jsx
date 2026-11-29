import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Check,
  Plus,
  Clock,
  RotateCcw,
  Trash2,
  Edit3,
  Search,
  AlertCircle,
  Calendar,
  X,
  Loader2,
  CheckCircle2,
  Circle,
  PlayCircle,
  Sparkles,
  TrendingUp,
  AlertTriangle,
  ListTodo
} from 'lucide-react';
import {
  fetchTasks,
  fetchTaskStats,
  createTask,
  updateTask,
  deleteTask,
  processAiTaskCommand,
  confirmAiTaskAction
} from '../services/api';
import '../styles/Pages.css';

/**
 * Format due date for friendly display
 */
function formatDueDate(dueString) {
  if (!dueString) return null;
  try {
    const d = new Date(dueString);
    if (isNaN(d.getTime())) return dueString;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return dueString;
  }
}

export default function TasksView() {
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Quick Add State
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState('medium');
  const [newDueAt, setNewDueAt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAdvancedAdd, setShowAdvancedAdd] = useState(false);
  const [newDesc, setNewDesc] = useState('');

  // Edit State
  const [editingTask, setEditingTask] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStatus, setEditStatus] = useState('pending');
  const [editPriority, setEditPriority] = useState('medium');
  const [editDueAt, setEditDueAt] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete Confirmation State
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // AI Task Assistant State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLanguage, setAiLanguage] = useState('en');
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [aiPendingAction, setAiPendingAction] = useState(null);
  const [aiResponseMsg, setAiResponseMsg] = useState(null);
  const [isConfirmingAi, setIsConfirmingAi] = useState(false);

  // Task Statistics State
  const [taskStats, setTaskStats] = useState({
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    overdue: 0,
    completionPercentage: 0
  });

  /**
   * Load tasks and dynamic statistics concurrently from backend
   */
  const loadTasks = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [tasksRes, statsRes] = await Promise.all([
        fetchTasks({
          status: statusFilter,
          priority: priorityFilter,
          search: searchTerm
        }),
        fetchTaskStats()
      ]);

      if (tasksRes && tasksRes.success && Array.isArray(tasksRes.data)) {
        setTasks(tasksRes.data);
      } else {
        setError(tasksRes?.error?.message || 'Failed to load tasks');
      }

      if (statsRes && statsRes.success && statsRes.data) {
        setTaskStats(statsRes.data);
      }
    } catch (err) {
      setError(err.message || 'Error connecting to task service');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, priorityFilter, searchTerm]);

  useEffect(() => {
    let ignore = false;
    async function fetchList() {
      setIsLoading(true);
      setError(null);
      try {
        const [tasksRes, statsRes] = await Promise.all([
          fetchTasks({
            status: statusFilter,
            priority: priorityFilter,
            search: searchTerm
          }),
          fetchTaskStats()
        ]);
        if (!ignore) {
          if (tasksRes && tasksRes.success && Array.isArray(tasksRes.data)) {
            setTasks(tasksRes.data);
          } else {
            setError(tasksRes?.error?.message || 'Failed to load tasks');
          }
          if (statsRes && statsRes.success && statsRes.data) {
            setTaskStats(statsRes.data);
          }
        }
      } catch (err) {
        if (!ignore) setError(err.message || 'Error loading tasks');
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    fetchList();
    return () => { ignore = true; };
  }, [statusFilter, priorityFilter, searchTerm]);

  /**
   * Quick Add Task
   */
  const handleAddTask = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await createTask({
        title: newTitle.trim(),
        description: newDesc.trim() || undefined,
        priority: newPriority,
        dueAt: newDueAt ? new Date(newDueAt).toISOString() : undefined
      });

      if (res && res.success && res.data) {
        setNewTitle('');
        setNewDesc('');
        setNewDueAt('');
        setShowAdvancedAdd(false);
        loadTasks();
      } else {
        alert(res?.error?.message || 'Failed to create task');
      }
    } catch (err) {
      alert(err.message || 'Error adding task');
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Cycle Status: pending -> in_progress -> completed -> pending
   */
  const handleCycleStatus = async (task) => {
    let nextStatus = 'pending';
    if (task.status === 'pending') nextStatus = 'in_progress';
    else if (task.status === 'in_progress') nextStatus = 'completed';
    else nextStatus = 'pending';

    // Optimistic UI update
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: nextStatus } : t));

    try {
      const res = await updateTask(task.id, { status: nextStatus });
      if (!res || !res.success) {
        loadTasks(); // rollback on failure
      }
    } catch {
      loadTasks();
    }
  };

  /**
   * Open Edit Modal
   */
  const handleOpenEdit = (task) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDesc(task.description || '');
    setEditStatus(task.status);
    setEditPriority(task.priority);
    setEditDueAt(task.dueAt ? task.dueAt.substring(0, 16) : '');
  };

  /**
   * Save Edited Task
   */
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingTask || !editTitle.trim()) return;

    setIsSavingEdit(true);
    try {
      const res = await updateTask(editingTask.id, {
        title: editTitle.trim(),
        description: editDesc.trim() || null,
        status: editStatus,
        priority: editPriority,
        dueAt: editDueAt ? new Date(editDueAt).toISOString() : null
      });

      if (res && res.success) {
        setEditingTask(null);
        loadTasks();
      } else {
        alert(res?.error?.message || 'Failed to save changes');
      }
    } catch (err) {
      alert(err.message || 'Error updating task');
    } finally {
      setIsSavingEdit(false);
    }
  };

  /**
   * Confirm and Delete Task
   */
  const handleConfirmDelete = async () => {
    if (!taskToDelete) return;
    setIsDeleting(true);

    try {
      const res = await deleteTask(taskToDelete.id);
      if (res && res.success) {
        setTasks(prev => prev.filter(t => t.id !== taskToDelete.id));
        setTaskToDelete(null);
        // Synchronize dashboard progress statistics immediately after deletion
        const statsRes = await fetchTaskStats();
        if (statsRes && statsRes.success && statsRes.data) {
          setTaskStats(statsRes.data);
        }
      } else {
        alert(res?.error?.message || 'Failed to delete task');
      }
    } catch (err) {
      alert(err.message || 'Error deleting task');
    } finally {
      setIsDeleting(false);
    }
  };

  /**
   * Submit prompt to AI Task Assistant
   */
  const handleAiPromptSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanMsg = (aiPrompt || '').trim();
    if (!cleanMsg) return;

    setIsAiProcessing(true);
    setAiResponseMsg(null);
    setAiPendingAction(null);

    try {
      const res = await processAiTaskCommand({
        message: cleanMsg,
        language: aiLanguage
      });

      setIsAiProcessing(false);

      if (res && res.success && res.data) {
        const data = res.data;
        if (data.requiresConfirmation && data.preview) {
          setAiPendingAction({
            actionId: data.actionId,
            actionType: data.actionType,
            preview: data.preview,
            spokenMessage: data.spokenMessage
          });
          setAiResponseMsg(data.spokenMessage || 'Action prepared. Please review and confirm below.');
        } else {
          setAiResponseMsg(data.spokenMessage || 'Command processed.');
          // If tasks might have been affected or list requested
          loadTasks();
        }
      } else {
        setAiResponseMsg(res?.error?.message || 'Failed to process AI command');
      }
    } catch (err) {
      setIsAiProcessing(false);
      setAiResponseMsg(err.message || 'Error processing AI command');
    }
  };

  /**
   * Confirm or Cancel AI proposed task action
   */
  const handleConfirmAiAction = async (confirmed) => {
    if (!aiPendingAction || isConfirmingAi) return;

    setIsConfirmingAi(true);

    try {
      const res = await confirmAiTaskAction({
        actionId: aiPendingAction.actionId,
        confirmed
      });

      setIsConfirmingAi(false);

      if (res && res.success && res.data) {
        setAiResponseMsg(res.data.spokenMessage || (confirmed ? 'Action executed successfully!' : 'Action cancelled.'));
        setAiPendingAction(null);
        setAiPrompt('');
        // Reload task list to reflect changes immediately
        loadTasks();
      } else {
        alert(res?.error?.message || 'Failed to execute confirmation');
      }
    } catch (err) {
      setIsConfirmingAi(false);
      alert(err.message || 'Error confirming action');
    }
  };

  return (
    <motion.div
      className="page-view-container"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* Header Row */}
      <div className="page-header-row">
        <div className="page-title-wrap">
          <h2 className="page-main-heading">Task Management & Action Items</h2>
          <p className="page-description">
            Organize, prioritize, and track your tasks with real-time SQLite database persistence.
          </p>
        </div>

        <div className="page-actions-wrap">
          <div className="search-input-box" style={{ width: '220px' }}>
            <Search size={15} aria-hidden="true" />
            <input
              type="text"
              placeholder="Search tasks..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search tasks"
            />
          </div>

          {/* Status Filter Tabs */}
          <div className="lang-filter-pills" role="tablist" aria-label="Filter tasks by status">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'PENDING', label: 'Pending' },
              { id: 'IN_PROGRESS', label: 'In Progress' },
              { id: 'COMPLETED', label: 'Completed' }
            ].map(s => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === s.id}
                className={`filter-pill ${statusFilter === s.id ? 'active' : ''}`}
                onClick={() => setStatusFilter(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Priority Filter */}
          <div className="lang-filter-pills" role="tablist" aria-label="Filter tasks by priority">
            {['ALL', 'HIGH', 'MEDIUM', 'LOW'].map(p => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={priorityFilter === p}
                className={`filter-pill ${priorityFilter === p ? 'active' : ''}`}
                onClick={() => setPriorityFilter(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Smart Task Progress Card */}
      <div
        className="glass-panel"
        style={{
          padding: '16px 20px',
          marginBottom: '20px',
          border: '1px solid rgba(99, 102, 241, 0.3)',
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.75) 0%, rgba(15, 23, 42, 0.85) 100%)',
          borderRadius: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <TrendingUp size={18} color="#818CF8" />
            <span style={{ fontWeight: 600, fontSize: '0.95rem', color: '#F1F5F9' }}>
              Task Progress & Productivity
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: taskStats.completionPercentage === 100 ? '#34D399' : '#818CF8' }}>
              {taskStats.completionPercentage}% Completed
            </span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              ({taskStats.completed} of {taskStats.total} done)
            </span>
          </div>
        </div>

        {/* Animated Progress Bar */}
        <div
          style={{
            width: '100%',
            height: '8px',
            borderRadius: '999px',
            background: 'rgba(255, 255, 255, 0.08)',
            overflow: 'hidden',
            marginBottom: '14px',
            position: 'relative'
          }}
          role="progressbar"
          aria-valuenow={taskStats.completionPercentage}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-label="Overall task completion progress"
        >
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${taskStats.completionPercentage}%` }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            style={{
              height: '100%',
              borderRadius: '999px',
              background: taskStats.completionPercentage === 100
                ? 'linear-gradient(90deg, #10B981 0%, #34D399 100%)'
                : 'linear-gradient(90deg, #6366F1 0%, #10B981 100%)',
              boxShadow: '0 0 12px rgba(99, 102, 241, 0.5)'
            }}
          />
        </div>

        {/* Metric Badges Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '10px' }}>
          <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.04)', border: '1px solid rgba(255, 255, 255, 0.06)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ListTodo size={15} color="#94A3B8" />
            <div>
              <div style={{ fontSize: '0.72rem', color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#F8FAFC' }}>{taskStats.total}</div>
            </div>
          </div>

          <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(234, 179, 8, 0.06)', border: '1px solid rgba(234, 179, 8, 0.2)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={15} color="#FDE047" />
            <div>
              <div style={{ fontSize: '0.72rem', color: '#FDE047', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Pending</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#FEF08A' }}>{taskStats.pending}</div>
            </div>
          </div>

          <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.06)', border: '1px solid rgba(59, 130, 246, 0.2)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PlayCircle size={15} color="#93C5FD" />
            <div>
              <div style={{ fontSize: '0.72rem', color: '#93C5FD', textTransform: 'uppercase', letterSpacing: '0.04em' }}>In Progress</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#BFDBFE' }}>{taskStats.inProgress}</div>
            </div>
          </div>

          <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.2)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={15} color="#86EFAC" />
            <div>
              <div style={{ fontSize: '0.72rem', color: '#86EFAC', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Completed</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#BBF7D0' }}>{taskStats.completed}</div>
            </div>
          </div>

          <div style={{ padding: '8px 12px', borderRadius: '8px', background: taskStats.overdue > 0 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(255, 255, 255, 0.04)', border: taskStats.overdue > 0 ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(255, 255, 255, 0.06)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={15} color={taskStats.overdue > 0 ? '#F87171' : '#94A3B8'} />
            <div>
              <div style={{ fontSize: '0.72rem', color: taskStats.overdue > 0 ? '#FCA5A5' : '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Overdue</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: taskStats.overdue > 0 ? '#F87171' : '#F8FAFC' }}>{taskStats.overdue}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact AI Task Assistant Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '16px 20px',
          marginBottom: '20px',
          border: '1px solid rgba(139, 92, 246, 0.3)',
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.8) 100%)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={18} color="#A78BFA" />
            <span style={{ fontWeight: 600, fontSize: '0.95rem', color: '#F1F5F9' }}>
              Vaani AI Task Assistant
            </span>
            <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.2)', color: '#C4B5FD' }}>
              English • हिन्दी • ગુજરાતી
            </span>
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            {[
              { id: 'en', label: 'English' },
              { id: 'hi', label: 'हिन्दी' },
              { id: 'gu', label: 'ગુજરાતી' }
            ].map(lang => (
              <button
                key={lang.id}
                type="button"
                className={`filter-pill ${aiLanguage === lang.id ? 'active' : ''}`}
                style={{ fontSize: '0.75rem', padding: '4px 10px' }}
                onClick={() => setAiLanguage(lang.id)}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleAiPromptSubmit} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <div className="search-input-box" style={{ flex: 1 }}>
            <Sparkles size={16} color="#8B5CF6" aria-hidden="true" />
            <input
              type="text"
              placeholder={
                aiLanguage === 'hi'
                  ? 'प्राकृतिक भाषा में टास्क लिखें (उदा. "कल सुबह 10 बजे मीटिंग का टास्क बनाओ")...'
                  : aiLanguage === 'gu'
                  ? 'કુદરતી ભાષામાં કાર્ય લખો (દા.ત. "આવતીકાલે પ્રેઝન્ટેશનનું કાર્ય ઉમેરો")...'
                  : 'Ask Vaani AI in natural language (e.g. "Remind me to submit assignment tomorrow")...'
              }
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              disabled={isAiProcessing}
              aria-label="AI Task Prompt"
            />
          </div>

          <button
            type="submit"
            className="btn-primary-gradient"
            disabled={isAiProcessing || !aiPrompt.trim()}
            style={{ padding: '8px 18px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            {isAiProcessing ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            <span>{isAiProcessing ? 'Thinking...' : 'Ask AI'}</span>
          </button>
        </form>

        {/* AI Response / Status Message */}
        {aiResponseMsg && !aiPendingAction && (
          <div
            style={{
              marginTop: '10px',
              padding: '10px 14px',
              borderRadius: '8px',
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(139, 92, 246, 0.25)',
              fontSize: '0.88rem',
              color: '#E2E8F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={16} color="#86EFAC" />
              <span>{aiResponseMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiResponseMsg(null)}
              style={{ background: 'transparent', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '2px' }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* AI Action Confirmation Preview Card */}
        <AnimatePresence>
          {aiPendingAction && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              style={{
                marginTop: '14px',
                padding: '14px 18px',
                borderRadius: '10px',
                background: 'rgba(15, 23, 42, 0.9)',
                border: '1px solid rgba(139, 92, 246, 0.4)',
                boxShadow: '0 4px 16px rgba(0, 0, 0, 0.3)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontWeight: 600, color: '#C4B5FD', fontSize: '0.9rem' }}>
                  Action Confirmation Required: {aiPendingAction.actionType.replace('_', ' ')}
                </span>
                <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(234, 179, 8, 0.2)', color: '#FDE047' }}>
                  Pending Approval
                </span>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontWeight: 600, color: '#F8FAFC', fontSize: '1rem' }}>
                  {aiPendingAction.preview.title || aiPendingAction.preview.proposedTitle}
                </div>
                {aiPendingAction.preview.description && (
                  <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#94A3B8' }}>
                    {aiPendingAction.preview.description}
                  </p>
                )}
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                  {aiPendingAction.preview.priority && (
                    <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(234, 179, 8, 0.2)', color: '#FDE047' }}>
                      Priority: {aiPendingAction.preview.priority.toUpperCase()}
                    </span>
                  )}
                  {aiPendingAction.preview.dueAt && (
                    <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.2)', color: '#93C5FD' }}>
                      Due: {new Date(aiPendingAction.preview.dueAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                  {aiPendingAction.preview.proposedStatus && (
                    <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(34, 197, 94, 0.2)', color: '#86EFAC' }}>
                      Status: {aiPendingAction.preview.proposedStatus}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  disabled={isConfirmingAi}
                  onClick={() => handleConfirmAiAction(false)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    background: 'transparent',
                    color: '#CBD5E1',
                    cursor: 'pointer',
                    fontWeight: 500,
                    fontSize: '0.85rem'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isConfirmingAi}
                  onClick={() => handleConfirmAiAction(true)}
                  style={{
                    padding: '6px 16px',
                    borderRadius: '6px',
                    border: 'none',
                    background: aiPendingAction.actionType === 'DELETE_TASK'
                      ? 'linear-gradient(135deg, #EF4444, #DC2626)'
                      : 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                    color: '#FFFFFF',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  {isConfirmingAi ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                  <span>
                    {aiPendingAction.actionType === 'CREATE_TASK' && 'Confirm & Create'}
                    {aiPendingAction.actionType === 'UPDATE_TASK' && 'Confirm Changes'}
                    {aiPendingAction.actionType === 'DELETE_TASK' && 'Confirm Delete'}
                  </span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Quick Add Form Panel */}
      <div className="glass-panel" style={{ padding: '16px 20px', marginBottom: '20px' }}>
        <form onSubmit={handleAddTask} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="search-input-box" style={{ flex: 1, minWidth: '240px' }}>
              <Plus size={18} color="#8B5CF6" aria-hidden="true" />
              <input
                type="text"
                placeholder="What needs to be done? Type a task title..."
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                required
                aria-label="Task title"
              />
            </div>

            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value)}
              aria-label="Priority"
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                color: '#FFFFFF',
                border: '1px solid var(--glass-border)',
                borderRadius: '10px',
                padding: '9px 12px',
                fontSize: '12px',
                outline: 'none',
                cursor: 'pointer'
              }}
            >
              <option value="high" style={{ background: '#0D1122' }}>High Priority</option>
              <option value="medium" style={{ background: '#0D1122' }}>Medium Priority</option>
              <option value="low" style={{ background: '#0D1122' }}>Low Priority</option>
            </select>

            <button
              type="button"
              className="btn-state-chip"
              onClick={() => setShowAdvancedAdd(!showAdvancedAdd)}
            >
              <Calendar size={13} /> {newDueAt ? 'Due Set' : 'Add Due Date'}
            </button>

            <button
              type="submit"
              className="btn-new-conv"
              disabled={isSubmitting || !newTitle.trim()}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="spin-icon" /> Adding...
                </>
              ) : (
                <>
                  <Plus size={14} /> Add Task
                </>
              )}
            </button>
          </div>

          {showAdvancedAdd && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', paddingTop: '6px' }}
            >
              <input
                type="text"
                className="ai-text-input"
                placeholder="Optional description / details..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                style={{ flex: 1, minWidth: '200px' }}
              />
              <input
                type="datetime-local"
                className="ai-text-input"
                value={newDueAt}
                onChange={(e) => setNewDueAt(e.target.value)}
                style={{ width: '220px', colorScheme: 'dark' }}
              />
            </motion.div>
          )}
        </form>
      </div>

      {/* Task List Panel */}
      <div className="glass-panel" style={{ padding: '24px' }}>
        {error ? (
          <div className="ai-error-banner">
            <div className="ai-error-header">
              <AlertCircle size={16} color="#EF4444" />
              <strong>Error loading tasks</strong>
            </div>
            <div className="ai-error-body">{error}</div>
            <button type="button" className="btn-retry-ai" onClick={loadTasks}>
              <RotateCcw size={12} /> Retry
            </button>
          </div>
        ) : isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {[1, 2, 3].map(n => (
              <div key={n} className="skeleton-conv-card" style={{ height: '56px' }} />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
            <CheckCircle2 size={36} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <h4 style={{ color: '#E2E8F0', marginBottom: '6px', fontSize: '15px' }}>
              {searchTerm ? 'No tasks match your search' : 'No tasks in this view'}
            </h4>
            <p style={{ fontSize: '13px', marginBottom: '14px' }}>
              {searchTerm
                ? `No tasks matching "${searchTerm}" were found.`
                : 'Create a new task above to stay on top of your schedule.'}
            </p>
            {(statusFilter !== 'ALL' || priorityFilter !== 'ALL' || searchTerm) && (
              <button
                type="button"
                className="btn-state-chip"
                onClick={() => { setStatusFilter('ALL'); setPriorityFilter('ALL'); setSearchTerm(''); }}
              >
                <RotateCcw size={12} /> Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="tasks-container">
            {tasks.map(task => {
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
                    title={`Current: ${task.status.replace('_', ' ')}. Click to advance status.`}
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
                      style={{
                        textDecoration: isCompleted ? 'line-through' : 'none',
                        color: isCompleted ? 'var(--text-muted)' : '#F8FAFC'
                      }}
                    >
                      {task.title}
                    </span>

                    {task.description && (
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {task.description}
                      </span>
                    )}

                    <div className="task-metadata" style={{ marginTop: '4px' }}>
                      {task.dueAt && (
                        <span className="task-due">
                          <Clock size={11} aria-hidden="true" /> {formatDueDate(task.dueAt)}
                        </span>
                      )}

                      {/* Dynamic Overdue Indicator */}
                      {!isCompleted && task.dueAt && new Date(task.dueAt) < new Date() && (
                        <span
                          className="status-pill"
                          style={{
                            fontSize: '10px',
                            padding: '1px 7px',
                            borderRadius: '4px',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            background: 'rgba(239, 68, 68, 0.18)',
                            color: '#FCA5A5',
                            border: '1px solid rgba(239, 68, 68, 0.4)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                        >
                          <AlertTriangle size={10} color="#F87171" /> Overdue
                        </span>
                      )}

                      <span
                        className="status-pill"
                        style={{
                          fontSize: '10px',
                          padding: '1px 7px',
                          borderRadius: '4px',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          background: isCompleted ? 'rgba(16, 185, 129, 0.15)' : isInProgress ? 'rgba(6, 182, 212, 0.15)' : 'rgba(139, 92, 246, 0.15)',
                          color: isCompleted ? '#6EE7B7' : isInProgress ? '#67E8F9' : '#C4B5FD',
                          border: `1px solid ${isCompleted ? 'rgba(16, 185, 129, 0.3)' : isInProgress ? 'rgba(6, 182, 212, 0.3)' : 'rgba(139, 92, 246, 0.3)'}`
                        }}
                      >
                        {task.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  {/* Priority Tag */}
                  <div className="task-priority-box">
                    <span className={`priority-tag priority-${task.priority.toLowerCase()}`}>
                      {task.priority}
                    </span>
                  </div>

                  {/* Action Controls */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn-delete-conv"
                      style={{ width: '28px', height: '28px', color: 'var(--text-secondary)' }}
                      onClick={() => handleOpenEdit(task)}
                      title="Edit Task"
                      aria-label={`Edit task ${task.title}`}
                    >
                      <Edit3 size={13} />
                    </button>

                    <button
                      type="button"
                      className="btn-delete-conv"
                      style={{ width: '28px', height: '28px' }}
                      onClick={() => setTaskToDelete(task)}
                      title="Delete Task"
                      aria-label={`Delete task ${task.title}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Task Modal */}
      <AnimatePresence>
        {editingTask && (
          <div className="conv-detail-overlay" onClick={() => setEditingTask(null)}>
            <motion.div
              className="conv-detail-card"
              style={{ maxWidth: '500px' }}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <form onSubmit={handleSaveEdit}>
                <div className="conv-detail-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Edit3 size={16} color="#8B5CF6" />
                    <h3 className="conv-detail-title">Edit Task</h3>
                  </div>
                  <button
                    type="button"
                    className="btn-delete-conv"
                    style={{ background: 'transparent', border: 'none' }}
                    onClick={() => setEditingTask(null)}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="conv-detail-body" style={{ padding: '20px 24px', gap: '14px' }}>
                  <div className="auth-field-group">
                    <label className="auth-label">Title *</label>
                    <input
                      type="text"
                      className="ai-text-input"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="auth-field-group">
                    <label className="auth-label">Description</label>
                    <textarea
                      className="ai-text-input"
                      rows={3}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="Optional notes or details..."
                      style={{ resize: 'vertical' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="auth-field-group">
                      <label className="auth-label">Status</label>
                      <select
                        className="ai-text-input"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value)}
                      >
                        <option value="pending" style={{ background: '#0D1122' }}>Pending</option>
                        <option value="in_progress" style={{ background: '#0D1122' }}>In Progress</option>
                        <option value="completed" style={{ background: '#0D1122' }}>Completed</option>
                      </select>
                    </div>

                    <div className="auth-field-group">
                      <label className="auth-label">Priority</label>
                      <select
                        className="ai-text-input"
                        value={editPriority}
                        onChange={(e) => setEditPriority(e.target.value)}
                      >
                        <option value="low" style={{ background: '#0D1122' }}>Low</option>
                        <option value="medium" style={{ background: '#0D1122' }}>Medium</option>
                        <option value="high" style={{ background: '#0D1122' }}>High</option>
                      </select>
                    </div>
                  </div>

                  <div className="auth-field-group">
                    <label className="auth-label">Due Date & Time</label>
                    <input
                      type="datetime-local"
                      className="ai-text-input"
                      value={editDueAt}
                      onChange={(e) => setEditDueAt(e.target.value)}
                      style={{ colorScheme: 'dark' }}
                    />
                  </div>
                </div>

                <div className="conv-detail-footer">
                  <button
                    type="button"
                    className="btn-confirm-cancel"
                    disabled={isSavingEdit}
                    onClick={() => setEditingTask(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-new-conv"
                    disabled={isSavingEdit}
                  >
                    {isSavingEdit ? (
                      <>
                        <Loader2 size={14} className="spin-icon" /> Saving...
                      </>
                    ) : (
                      'Save Changes'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {taskToDelete && (
          <div className="conv-detail-overlay" onClick={() => setTaskToDelete(null)}>
            <motion.div
              className="conv-detail-card"
              style={{ maxWidth: '420px' }}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="conv-detail-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={18} color="#EF4444" />
                  <h3 className="conv-detail-title">Delete Task</h3>
                </div>
                <button
                  type="button"
                  className="btn-delete-conv"
                  style={{ background: 'transparent', border: 'none' }}
                  onClick={() => setTaskToDelete(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="conv-detail-body" style={{ padding: '20px 24px' }}>
                <p style={{ fontSize: '13px', color: '#E2E8F0', lineHeight: 1.5 }}>
                  Are you sure you want to delete <strong>&ldquo;{taskToDelete.title}&rdquo;</strong>?
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  This task will be permanently removed from your account.
                </p>
              </div>

              <div className="conv-detail-footer">
                <button
                  type="button"
                  className="btn-confirm-cancel"
                  disabled={isDeleting}
                  onClick={() => setTaskToDelete(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-confirm-delete"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                >
                  {isDeleting ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
