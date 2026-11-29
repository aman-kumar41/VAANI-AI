/**
 * Vaani AI Frontend API Service
 * Connects to the Express backend foundation with credentials and user authentication.
 */

const rawApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const API_BASE = rawApiUrl.replace(/\/+$/, '');

/**
 * Helper to build auth headers using token from localStorage if available
 * @param {object} [extraHeaders]
 * @returns {object}
 */
function getAuthHeaders(extraHeaders = {}) {
  let token = null;
  try {
    token = localStorage.getItem('vaani_token');
  } catch {
    // Safe ignore
  }

  return {
    ...extraHeaders,
    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
  };
}

/**
 * Register a new user account
 * @param {object} params
 * @param {string} params.name
 * @param {string} params.email
 * @param {string} params.password
 */
export async function registerUser({ name, email, password }) {
  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ name, email, password })
    });

    const json = await res.json();
    if (json.success && json.data?.token) {
      try {
        localStorage.setItem('vaani_token', json.data.token);
      } catch {
        // Safe ignore
      }
    }
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Registration request failed' }
    };
  }
}

/**
 * Log in with email and password
 * @param {object} params
 * @param {string} params.email
 * @param {string} params.password
 */
export async function loginUser({ email, password }) {
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });

    const json = await res.json();
    if (json.success && json.data?.token) {
      try {
        localStorage.setItem('vaani_token', json.data.token);
      } catch {
        // Safe ignore
      }
    }
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Login request failed' }
    };
  }
}

/**
 * Log out user
 */
export async function logoutUser() {
  try {
    try {
      localStorage.removeItem('vaani_token');
    } catch {
      // Safe ignore
    }

    const res = await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Logout request failed' }
    };
  }
}

/**
 * Fetch current authenticated user session
 */
export async function getCurrentUser() {
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    if (res.status === 401) {
      return { success: false, unauthenticated: true };
    }

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message }
    };
  }
}

/**
 * Send user message to Gemini AI backend for real-time generative reply
 * @param {object} params
 * @param {string} params.language - 'en' | 'hi' | 'gu'
 * @param {string} params.message - user prompt text
 * @param {string} [params.conversationId] - thread session id
 */
export async function sendAiChat({ language, message, conversationId }) {
  try {
    const res = await fetch(`${API_BASE}/ai/chat`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ language, message, conversationId })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: {
        message: err.message || 'Network error connecting to Gemini AI service',
        code: 'NETWORK_ERROR'
      }
    };
  }
}

/**
 * Query Gemini AI backend configuration and status
 */
export async function getAiStatus() {
  try {
    const res = await fetch(`${API_BASE}/ai/status`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to check Gemini AI status' }
    };
  }
}

/**
 * Clear in-memory conversation context for a session
 * @param {string} conversationId
 */
export async function clearAiContext(conversationId) {
  try {
    const res = await fetch(`${API_BASE}/ai/context/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to clear conversation context' }
    };
  }
}

/**
 * Fetch AI Executive Voice Briefing for an authenticated conversation
 * @param {object} params
 * @param {string} params.conversationId
 * @param {string} [params.language]
 */
export async function fetchAiBriefing({ conversationId, language }) {
  try {
    const res = await fetch(`${API_BASE}/ai/briefing`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ conversationId, language })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: {
        message: err.message || 'Failed to generate AI voice briefing',
        code: 'NETWORK_ERROR'
      }
    };
  }
}

/**
 * Translate Indic text between en, hi, and gu using Gemini
 * @param {object} params
 * @param {string} params.text
 * @param {string} params.sourceLanguage
 * @param {string} params.targetLanguage
 */
export async function translateText({ text, sourceLanguage, targetLanguage }) {
  try {
    const res = await fetch(`${API_BASE}/ai/translate`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ text, sourceLanguage, targetLanguage })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: {
        message: err.message || 'Translation request failed',
        code: 'NETWORK_ERROR'
      }
    };
  }
}

/**
 * Extract structured form fields from natural language speech using Gemini
 * @param {object} params
 * @param {string} params.formType
 * @param {string} params.speechText
 * @param {string} [params.language]
 */
export async function extractFormFields({ formType, speechText, language }) {
  try {
    const res = await fetch(`${API_BASE}/ai/forms/extract`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ formType, speechText, language })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: {
        message: err.message || 'Form extraction request failed',
        code: 'NETWORK_ERROR'
      }
    };
  }
}

/**
 * Fetch list of persistent conversations from SQLite backend
 */
export async function fetchConversations({ page = 1, limit = 20, language, search } = {}) {
  try {
    const params = new URLSearchParams();
    if (page) params.append('page', page);
    if (limit) params.append('limit', limit);
    if (language) params.append('language', language);
    if (search) params.append('search', search);

    const res = await fetch(`${API_BASE}/conversations?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch conversations' }
    };
  }
}

/**
 * Check backend health status
 */
export async function checkBackendHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Health check failed' }
    };
  }
}

/**
 * Save new conversation turn to persistent SQLite backend
 */
export async function createConversation({ language, message }) {
  try {
    const res = await fetch(`${API_BASE}/conversations`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ language, message })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to save conversation' }
    };
  }
}

/**
 * Alias for createConversation used by ConversationsView
 */
export const postConversation = createConversation;

/**
 * Fetch detailed conversation with all messages from SQLite backend
 */
export async function fetchConversationById(id) {
  try {
    const res = await fetch(`${API_BASE}/conversations/${encodeURIComponent(id)}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch conversation details' }
    };
  }
}

/**
 * Delete a conversation and all its messages
 */
export async function deleteConversation(id) {
  try {
    const res = await fetch(`${API_BASE}/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to delete conversation' }
    };
  }
}

/**
 * Fetch user's tasks with filters
 */
export async function fetchTasks({ status = 'ALL', priority = 'ALL', search = '', limit = 100 } = {}) {
  try {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.append('status', status.toLowerCase());
    if (priority && priority !== 'ALL') params.append('priority', priority.toLowerCase());
    if (search && search.trim()) params.append('search', search.trim());
    if (limit) params.append('limit', limit);

    const res = await fetch(`${API_BASE}/tasks?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch tasks' }
    };
  }
}

/**
 * Fetch user's dynamic task statistics
 */
export async function fetchTaskStats() {
  try {
    const res = await fetch(`${API_BASE}/tasks/stats`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch task stats' }
    };
  }
}

/**
 * Fetch single task details
 */
export async function fetchTaskById(id) {
  try {
    const res = await fetch(`${API_BASE}/tasks/${encodeURIComponent(id)}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch task details' }
    };
  }
}

/**
 * Create a new task
 */
export async function createTask(data) {
  try {
    const res = await fetch(`${API_BASE}/tasks`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify(data)
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to create task' }
    };
  }
}

/**
 * Update task fields
 */
export async function updateTask(id, data) {
  try {
    const res = await fetch(`${API_BASE}/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify(data)
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to update task' }
    };
  }
}

/**
 * Delete a task
 */
export async function deleteTask(id) {
  try {
    const res = await fetch(`${API_BASE}/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to delete task' }
    };
  }
}

let isAiTaskInProgress = false;

/**
 * Process natural-language task command via AI with in-flight duplicate guard and 18s client timeout
 * @param {object} params
 * @param {string} params.message
 * @param {string} params.language
 * @param {string} [params.conversationId]
 */
export async function processAiTaskCommand({ message, language = 'en', conversationId } = {}) {
  if (isAiTaskInProgress) {
    return {
      success: false,
      error: {
        code: 'DUPLICATE_REQUEST',
        message: 'An AI task request is already in progress. Please wait for it to complete.'
      }
    };
  }

  isAiTaskInProgress = true;
  const abortController = new AbortController();
  const timeoutId = setTimeout(() => {
    abortController.abort(new Error('CLIENT_TIMEOUT'));
  }, 18000);

  try {
    const payload = { message, language };
    if (conversationId) {
      payload.conversationId = conversationId;
    }
    const res = await fetch(`${API_BASE}/tasks/ai/process`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      signal: abortController.signal,
      body: JSON.stringify(payload)
    });

    const json = await res.json();
    return json;
  } catch (err) {
    if (abortController.signal.aborted) {
      return {
        success: false,
        error: {
          code: 'CLIENT_TIMEOUT',
          message: 'AI task processing took longer than 18 seconds. Please try again with a shorter request.'
        }
      };
    }
    return {
      success: false,
      error: { message: err.message || 'Failed to process AI task command' }
    };
  } finally {
    clearTimeout(timeoutId);
    isAiTaskInProgress = false;
  }
}

/**
 * Confirm or cancel a pending AI task action
 * @param {object} params
 * @param {string} params.actionId
 * @param {boolean} params.confirmed
 */
export async function confirmAiTaskAction({ actionId, confirmed }) {
  try {
    const res = await fetch(`${API_BASE}/tasks/ai/confirm`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ actionId, confirmed })
    });

    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to execute confirmation' }
    };
  }
}

/**
 * Fetch AI usage summary for authenticated user
 */
export async function getAiUsageSummary() {
  try {
    const res = await fetch(`${API_BASE}/ai/usage/summary`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch AI usage summary' }
    };
  }
}

/**
 * Fetch paginated AI usage records for authenticated user
 * @param {object} [params]
 * @param {number} [params.page=1]
 * @param {number} [params.limit=20]
 * @param {string} [params.status='all']
 * @param {string} [params.startDate]
 * @param {string} [params.endDate]
 */
export async function getAiUsageHistory({ page = 1, limit = 20, status = 'all', startDate, endDate } = {}) {
  try {
    const query = new URLSearchParams({ page: page.toString(), limit: limit.toString(), status });
    if (startDate) query.append('startDate', startDate);
    if (endDate) query.append('endDate', endDate);

    const res = await fetch(`${API_BASE}/ai/usage/history?${query.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch AI usage history' }
    };
  }
}

/**
 * Fetch operational status and quota detection
 */
export async function getAiUsageStatus() {
  try {
    const res = await fetch(`${API_BASE}/ai/usage/status`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch AI usage status' }
    };
  }
}

/**
 * Check Google Cloud Text-to-Speech status
 */
export async function getTtsStatus() {
  try {
    const res = await fetch(`${API_BASE}/tts/status`, {
      method: 'GET',
      credentials: 'include',
      headers: { 'Accept': 'application/json' }
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch TTS status' }
    };
  }
}

/**
 * Synthesize speech via backend Google Cloud TTS (gu-IN)
 * @param {object} params
 * @param {string} params.text
 * @param {string} [params.language='gu-IN']
 * @param {string} [params.voice]
 */
export async function synthesizeSpeech({ text, language = 'gu-IN', voice }) {
  try {
    const res = await fetch(`${API_BASE}/tts/synthesize`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ text, language, voice })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'TTS synthesis request failed' }
    };
  }
}

/**
 * Fetch appointments for the authenticated user (Day 1 Feature 2)
 */
export async function fetchAppointments({ status, limit = 50 } = {}) {
  try {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (limit) params.append('limit', limit);

    const res = await fetch(`${API_BASE}/appointments?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch appointments' }
    };
  }
}

/**
 * Create a new appointment
 */
export async function createAppointment({ providerName, serviceName, appointmentDate, startTime, endTime, notes }) {
  try {
    const res = await fetch(`${API_BASE}/appointments`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ providerName, serviceName, appointmentDate, startTime, endTime, notes })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to book appointment' }
    };
  }
}

/**
 * Cancel an appointment
 */
export async function cancelAppointment(id) {
  try {
    const res = await fetch(`${API_BASE}/appointments/${encodeURIComponent(id)}/cancel`, {
      method: 'PATCH',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to cancel appointment' }
    };
  }
}

/**
 * List orders for the authenticated user (Day 1 Feature 6)
 */
export async function fetchOrders({ limit = 50, language = 'en' } = {}) {
  try {
    const params = new URLSearchParams();
    if (limit) params.append('limit', limit);
    if (language) params.append('language', language);

    const res = await fetch(`${API_BASE}/orders?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch orders' }
    };
  }
}

/**
 * Track an order by tracking number
 */
export async function trackOrder(trackingNumber, language = 'en') {
  try {
    const res = await fetch(`${API_BASE}/orders/track/${encodeURIComponent(trackingNumber)}?language=${encodeURIComponent(language)}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to track order' }
    };
  }
}

/**
 * Fetch support tickets for authenticated user (Day 2 Feature 3)
 */
export async function fetchSupportTickets({ status, limit = 20 } = {}) {
  try {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (limit) params.append('limit', limit);

    const res = await fetch(`${API_BASE}/support/tickets?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders({ 'Accept': 'application/json' })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to fetch support tickets' }
    };
  }
}

/**
 * Create a new support ticket (Day 2 Feature 3)
 */
export async function createSupportTicket({ issue, category, priority, language = 'en' }) {
  try {
    const res = await fetch(`${API_BASE}/support/tickets`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ issue, category, priority, language })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to create support ticket' }
    };
  }
}

/**
 * Update support ticket status or resolution
 */
export async function updateSupportTicket(ticketId, { status, resolutionNotes, escalatedToHuman }) {
  try {
    const res = await fetch(`${API_BASE}/support/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ status, resolutionNotes, escalatedToHuman })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to update support ticket' }
    };
  }
}

/**
 * Escalate support ticket to human agent (with simulation notice)
 */
export async function escalateSupportTicket(ticketId, { language = 'en' } = {}) {
  try {
    const res = await fetch(`${API_BASE}/support/tickets/${encodeURIComponent(ticketId)}/escalate`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ language })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to escalate support ticket' }
    };
  }
}

/**
 * Query customer support FAQs
 */
export async function fetchSupportFaq({ question, language = 'en' }) {
  try {
    const res = await fetch(`${API_BASE}/support/faq`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ question, language })
    });
    const json = await res.json();
    return json;
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to query FAQ' }
    };
  }
}

/**
 * Start simulated phone call (Feature 1: AI Phone Call Agent)
 */
export async function simulateStartCall({ mode = 'incoming', callerPhone, recipientPhone, language = 'en' }) {
  try {
    const res = await fetch(`${API_BASE}/telephony/simulate/call`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ mode, callerPhone, recipientPhone, language })
    });
    return await res.json();
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to start call simulation' }
    };
  }
}

/**
 * Interact with active simulated phone call
 */
export async function simulateInteract({ callSid, inputType = 'speech', digits = null, speechResult = null, confidence = 0.95 }) {
  try {
    const res = await fetch(`${API_BASE}/telephony/simulate/interact`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ callSid, inputType, digits, speechResult, confidence })
    });
    return await res.json();
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to process interaction' }
    };
  }
}

/**
 * Terminate simulated phone call
 */
export async function simulateHangup({ callSid }) {
  try {
    const res = await fetch(`${API_BASE}/telephony/simulate/hangup`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ callSid })
    });
    return await res.json();
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to hang up call' }
    };
  }
}

/**
 * Initiate outbound call (simulated by default)
 */
export async function initiateOutboundCall({ to, purpose, contextId }) {
  try {
    const res = await fetch(`${API_BASE}/telephony/outbound/initiate`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }),
      body: JSON.stringify({ to, purpose, contextId })
    });
    return await res.json();
  } catch (err) {
    return {
      success: false,
      error: { message: err.message || 'Failed to dispatch outbound call' }
    };
  }
}
