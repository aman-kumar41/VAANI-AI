const crypto = require('crypto');
const { GoogleGenAI } = require('@google/genai');
const config = require('../config/env');
const { TaskService: taskService } = require('./task.service');
const { AiUsageService } = require('./aiUsage.service');
const { AppointmentService } = require('./appointment.service');
const { OrderService } = require('./order.service');
const { SupportService } = require('./support.service');

const VALID_INTENTS = [
  'CREATE_TASK',
  'LIST_TASKS',
  'SEARCH_TASKS',
  'UPDATE_TASK',
  'DELETE_TASK',
  'TASK_STATS',
  'BOOK_APPOINTMENT',
  'TRACK_ORDER',
  'CREATE_TICKET',
  'GENERAL_CONVERSATION',
  'CLARIFICATION_REQUIRED'
];

const ACTION_TTL_MS = 5 * 60 * 1000; // 5 minutes

class AiTaskAssistantError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'AiTaskAssistantError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Builds the system prompt for Gemini task understanding and structured output
 */
function buildTaskAssistantPrompt(language, userTasksSummary = '') {
  const currentIso = new Date().toISOString();
  const langInstructions = {
    en: 'Respond in Indian English. Keep phrasing clear, polite, natural, and concise.',
    hi: 'Respond strictly in standard Hindi using Devanagari script (हिन्दी). Do NOT use Latin/Roman script for Hindi.',
    gu: 'Respond strictly in standard Gujarati using Gujarati script (ગુજરાતી). Do NOT use Latin/Roman script for Gujarati.'
  };

  const selectedLangRule = langInstructions[language] || langInstructions.en;

  return `You are Vaani AI (वाणी AI), an intelligent personal task assistant for India.
You understand English, Hindi, and Gujarati (including Hinglish and Gujlish).
Current Reference ISO Timestamp: ${currentIso}

LANGUAGE RULE:
- ${selectedLangRule}
- Always write the "spokenMessage" field in the target language (${language}).

CURRENT USER EXISTING TASKS CONTEXT (Read-only summary):
${userTasksSummary || 'No existing tasks found.'}

YOUR TASK:
Analyze the user's natural language input and determine their intent.
Produce a single valid JSON object strictly matching this schema:
{
  "intent": "CREATE_TASK" | "LIST_TASKS" | "SEARCH_TASKS" | "UPDATE_TASK" | "DELETE_TASK" | "TASK_STATS" | "BOOK_APPOINTMENT" | "TRACK_ORDER" | "CREATE_TICKET" | "GENERAL_CONVERSATION" | "CLARIFICATION_REQUIRED",
  "title": string or null,
  "description": string or null,
  "priority": "low" | "medium" | "high" or null,
  "status": "pending" | "in_progress" | "completed" or null,
  "dueAt": "ISO-8601 string" or null,
  "searchQuery": string or null,
  "targetTaskId": string or null,
  "providerName": string or null,
  "serviceName": string or null,
  "appointmentDate": "YYYY-MM-DD string" or null,
  "startTime": "HH:MM 24h string" or null,
  "endTime": "HH:MM 24h string" or null,
  "trackingNumber": string or null,
  "ticketIssue": string or null,
  "ticketCategory": "billing" | "technical" | "delivery" | "general" | "account" or null,
  "ticketPriority": "low" | "medium" | "high" | "urgent" or null,
  "clarificationQuestion": string or null,
  "spokenMessage": string (A concise, natural, polite message for the user in ${language} to be read aloud via voice TTS)
}

INTENT RULES:
1. CREATE_TASK:
   - When the user asks to create, add, or set a reminder/task (e.g. "Remind me to submit assignment tomorrow", "Kal subah 10 baje meeting ka task banao", "નવું કાર્ય ઉમેરો").
   - Extract title, description (if any), priority (default "medium" if unspecified), and dueAt computed from the current timestamp (${currentIso}).
   - In "spokenMessage", describe the proposed task and ask the user to confirm.

2. LIST_TASKS:
   - When the user asks to view or show their tasks (e.g. "Show my pending tasks", "Mere tasks dikhao", "મારા કાર્યો બતાવો").
   - If filtering by status is mentioned, extract status ("pending", "in_progress", "completed").

3. SEARCH_TASKS:
   - When user searches for a specific task by topic or keyword (e.g. "Find my DBMS task", "Assignment wala task dhundho").

4. UPDATE_TASK:
   - When the user asks to update, modify, complete, or change an existing task (e.g. "Mark assignment as completed", "Change priority of meeting task to high").
   - Extract targetTaskId from existing tasks context if a clear match is found. If no clear match or multiple matches exist, use CLARIFICATION_REQUIRED.

5. DELETE_TASK:
   - When user asks to delete or remove a task (e.g. "Delete presentation task", "Meeting task hata do").
   - Extract targetTaskId from existing tasks context if matched.

6. TASK_STATS:
   - When user asks for task count, overview, or statistics (e.g. "How many tasks do I have?", "Mere kitne task baki hain?").

7. BOOK_APPOINTMENT:
   - When user asks to book or schedule an appointment, consultation, doctor visit, or checkup (e.g. "Book a dental checkup with Dr. Mehta tomorrow at 10 AM", "ડોક્ટર સાથે એપોઇન્ટમેન્ટ બુક કરો", "डॉक्टर के साथ अपॉइंटमेंट बुक करो").
   - Extract providerName, serviceName, appointmentDate (YYYY-MM-DD), startTime (HH:MM 24h), endTime (HH:MM 24h, default 30 mins after start).
   - If providerName, date, or time is missing, return CLARIFICATION_REQUIRED asking for the missing field.

8. TRACK_ORDER:
   - When user asks to track an order, package, shipment, or delivery (e.g. "Track my order VN-4091-EXP", "Mera parcel track karo", "મારો ઓર્ડર ટ્રેક કરો").
   - Extract trackingNumber (e.g. "VN-4091-EXP") or search term.

9. CREATE_TICKET:
   - When the user asks to file a complaint, report an issue/problem, contact customer support, or open a support ticket (e.g. "File a complaint about damaged package", "Mera app login nahi ho raha complaint raise karo", "મારી ફરિયાદ નોંધો", "Raise a ticket for billing issue").
   - Extract ticketIssue (summary of complaint), ticketCategory ("billing" | "technical" | "delivery" | "general" | "account"), and ticketPriority ("low" | "medium" | "high" | "urgent").
   - In "spokenMessage", describe the proposed ticket and ask the user to confirm before creating it.

10. CLARIFICATION_REQUIRED:
   - When user's intent is ambiguous or missing crucial details (e.g. "update it", "delete the task" when multiple exist, or booking without date/time).

11. GENERAL_CONVERSATION:
   - When the user's message is a greeting or general inquiry not related to tasks, appointments, orders, or support.

CRITICAL: Return ONLY raw JSON without markdown code fences (\`\`\`json).`;
}

class AiTaskAssistantService {
  constructor() {
    this.pendingActions = new Map();

    // Periodic sweep for expired pending actions every 2 minutes
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpiredActions();
    }, 2 * 60 * 1000);
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  cleanupExpiredActions() {
    const now = Date.now();
    for (const [actionId, action] of this.pendingActions.entries()) {
      if (action.expiresAt <= now) {
        this.pendingActions.delete(actionId);
      }
    }
  }

  /**
   * Store a pending action requiring confirmation
   */
  storePendingAction({ userId, intent, payload, preview, spokenMessage, language }) {
    this.cleanupExpiredActions();
    const actionId = `act_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const expiresAt = Date.now() + ACTION_TTL_MS;

    const actionRecord = {
      actionId,
      userId,
      intent,
      payload,
      preview,
      spokenMessage,
      language,
      createdAt: Date.now(),
      expiresAt
    };

    this.pendingActions.set(actionId, actionRecord);
    return actionRecord;
  }

  /**
   * Consume a pending action (single-use validation)
   */
  consumePendingAction(actionId, userId) {
    if (!actionId) {
      throw new AiTaskAssistantError('Action ID is required', 'MISSING_ACTION_ID', 400);
    }

    const action = this.pendingActions.get(actionId);
    if (!action) {
      throw new AiTaskAssistantError('Pending action not found or already executed', 'ACTION_NOT_FOUND', 404);
    }

    // Enforce ownership
    if (action.userId !== userId) {
      throw new AiTaskAssistantError('Access denied: Action does not belong to authenticated user', 'UNAUTHORIZED_ACTION', 403);
    }

    // Check expiration
    if (action.expiresAt < Date.now()) {
      this.pendingActions.delete(actionId);
      throw new AiTaskAssistantError('Pending action has expired. Please state your request again.', 'ACTION_EXPIRED', 410);
    }

    // Single-use: remove immediately to prevent replay
    this.pendingActions.delete(actionId);
    return action;
  }

  /**
   * Cancel and discard a pending action
   */
  cancelPendingAction(actionId, userId) {
    if (!actionId) return false;
    const action = this.pendingActions.get(actionId);
    if (action && action.userId === userId) {
      this.pendingActions.delete(actionId);
      return true;
    }
    return false;
  }

  /**
   * Call Gemini with structured output parsing, reliable 15s timeout, and client cancellation support
   */
  async parseUserIntentWithGemini({ message, language, userTasksSummary, abortSignal }) {
    const apiKey = config.gemini.apiKey;
    if (!apiKey) {
      throw new AiTaskAssistantError('Gemini API key is not configured', 'MISSING_API_KEY', 503);
    }

    const REQUEST_TIMEOUT_MS = 15000; // 15 seconds strict upstream timeout
    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => {
      timeoutController.abort(new Error('UPSTREAM_TIMEOUT'));
    }, REQUEST_TIMEOUT_MS);

    // Forward premature client cancellation if provided
    if (abortSignal) {
      if (abortSignal.aborted) {
        clearTimeout(timeoutId);
        throw new AiTaskAssistantError('Request was cancelled by the client', 'CLIENT_CANCELLED', 499);
      }
      abortSignal.addEventListener('abort', () => {
        timeoutController.abort(new Error('CLIENT_DISCONNECTED'));
      }, { once: true });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: REQUEST_TIMEOUT_MS }
    });
    const systemInstruction = buildTaskAssistantPrompt(language, userTasksSummary);

    let response;
    try {
      response = await ai.models.generateContent({
        model: config.gemini.model,
        contents: [{ role: 'user', parts: [{ text: message }] }],
        config: {
          systemInstruction,
          temperature: 0.2, // Low temperature for consistent JSON schema adherence
          responseMimeType: 'application/json',
          abortSignal: timeoutController.signal,
          httpOptions: { timeout: REQUEST_TIMEOUT_MS }
        }
      });
    } catch (err) {
      if (err instanceof AiTaskAssistantError) {
        throw err;
      }

      // Check for client cancellation
      if (abortSignal && abortSignal.aborted) {
        throw new AiTaskAssistantError('Request was cancelled by the client', 'CLIENT_CANCELLED', 499);
      }

      const errMsg = (err && err.message) ? err.message : '';
      const errStatus = err && (err.status || err.statusCode);

      // Timeout check (15-second upstream timeout exceeded)
      const isTimeout =
        timeoutController.signal.aborted ||
        err.name === 'AbortError' ||
        err.code === 'ETIMEDOUT' ||
        err.code === 20 ||
        errMsg.toLowerCase().includes('timeout') ||
        errMsg.toLowerCase().includes('aborted');

      if (isTimeout) {
        throw new AiTaskAssistantError(
          'AI task processing timed out after 15 seconds. Please try again with a shorter message or retry in a moment.',
          'UPSTREAM_TIMEOUT',
          504
        );
      }

      // Quota / Rate limit check
      if (
        errStatus === 429 ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.toLowerCase().includes('quota') ||
        errMsg.toLowerCase().includes('rate limit')
      ) {
        throw new AiTaskAssistantError(
          'Gemini API daily quota or rate limit exceeded. Please wait for the daily quota to reset before making more AI requests.',
          'QUOTA_EXCEEDED',
          429
        );
      }

      // Invalid Key check
      if (
        errStatus === 400 ||
        errStatus === 401 ||
        errMsg.toLowerCase().includes('api key not valid') ||
        errMsg.toLowerCase().includes('invalid api key') ||
        errMsg.includes('API_KEY_INVALID')
      ) {
        throw new AiTaskAssistantError(
          'Invalid Gemini API key. Please verify the GEMINI_API_KEY configured in backend/.env.',
          'INVALID_API_KEY',
          401
        );
      }

      // Model not found
      if (errStatus === 404 || errMsg.toLowerCase().includes('model not found')) {
        throw new AiTaskAssistantError(
          `Configured Gemini model (${config.gemini.model}) was not found or is unavailable.`,
          'MODEL_NOT_FOUND',
          502
        );
      }

      // General service error
      throw new AiTaskAssistantError(
        'Unable to parse task command due to an upstream AI provider error. Please try again.',
        'AI_PROVIDER_ERROR',
        502
      );
    } finally {
      clearTimeout(timeoutId);
    }

    const rawText = (response && response.text) ? response.text.trim() : '';
    if (!rawText) {
      throw new AiTaskAssistantError('Gemini returned an empty response', 'EMPTY_RESPONSE', 500);
    }

    let parsed;
    try {
      // Clean potential markdown wrapper if present
      const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JSON.parse(cleanJson);
    } catch (_parseErr) {
      throw new AiTaskAssistantError('Failed to parse structured intent from Gemini', 'INVALID_AI_OUTPUT', 500);
    }

    if (!parsed || typeof parsed !== 'object' || !VALID_INTENTS.includes(parsed.intent)) {
      throw new AiTaskAssistantError('Invalid intent structure received from Gemini', 'INVALID_INTENT_SCHEMA', 500);
    }

    return parsed;
  }

  /**
   * Process a natural-language task command
   */
  async processTaskCommand({ userId, message, language = 'en', abortSignal }) {
    if (!userId) {
      throw new AiTaskAssistantError('Authenticated user ID is required', 'UNAUTHORIZED', 401);
    }
    const cleanMsg = (message || '').trim();
    if (!cleanMsg) {
      throw new AiTaskAssistantError('Message cannot be empty', 'EMPTY_MESSAGE', 400);
    }

    const targetLang = ['en', 'hi', 'gu'].includes(language) ? language : 'en';

    // 1. Fetch user's current tasks to provide lightweight context for target resolution
    const existingTasks = taskService.getTasks({ userId, limit: 30 });
    const tasksSummary = existingTasks.map(t =>
      `- ID: ${t.id} | Title: "${t.title}" | Status: ${t.status} | Priority: ${t.priority}${t.dueAt ? ` | Due: ${t.dueAt}` : ''}`
    ).join('\n');

    // 2. Parse intent via Gemini (timed and monitored)
    const startTime = Date.now();
    let aiResult;
    try {
      aiResult = await this.parseUserIntentWithGemini({
        message: cleanMsg,
        language: targetLang,
        userTasksSummary: tasksSummary,
        abortSignal
      });

      try {
        AiUsageService.recordUsage({
          userId,
          model: config.gemini.model,
          source: 'task_assistant',
          status: 'success',
          durationMs: Date.now() - startTime
        });
      } catch (logErr) {
        console.error('[AI Usage] Telemetry recording error:', logErr.message);
      }
    } catch (err) {
      try {
        AiUsageService.recordUsage({
          userId,
          model: config.gemini.model,
          source: 'task_assistant',
          status: 'error',
          errorCode: err.code || 'AI_PROVIDER_ERROR',
          errorMessage: err.message,
          durationMs: Date.now() - startTime
        });
      } catch (logErr) {
        console.error('[AI Usage] Telemetry error recording failed:', logErr.message);
      }
      throw err;
    }

    const {
      intent,
      title,
      description,
      priority,
      status,
      dueAt,
      searchQuery,
      targetTaskId,
      providerName,
      serviceName,
      appointmentDate,
      startTime: aptStartTime,
      endTime: aptEndTime,
      trackingNumber,
      ticketIssue,
      ticketCategory,
      ticketPriority,
      clarificationQuestion,
      spokenMessage
    } = aiResult;

    // ----------------------------------------------------
    // READ-ONLY INTENTS (Execute immediately, No confirmation required)
    // ----------------------------------------------------
    if (intent === 'TRACK_ORDER') {
      const term = (trackingNumber || searchQuery || cleanMsg || '').trim();
      try {
        const result = OrderService.trackOrder({
          userId,
          trackingNumber: term,
          language: targetLang
        });
        return {
          model: config.gemini.model,
          intent: 'TRACK_ORDER',
          requiresConfirmation: false,
          spokenMessage: result.spokenSummary,
          data: {
            order: result.order
          }
        };
      } catch (trackErr) {
        const userOrders = OrderService.listOrders({ userId, limit: 3, language: targetLang });
        let notFoundMsg = '';
        if (targetLang === 'hi') {
          notFoundMsg = userOrders.length
            ? `ट्रैकिंग नंबर "${term}" नहीं मिला। आपके हाल के ऑर्डर: ${userOrders.map(o => o.itemName).join(', ')}।`
            : `ट्रैकिंग नंबर "${term}" के साथ कोई ऑर्डर नहीं मिला। कृपया नंबर जांचें।`;
        } else if (targetLang === 'gu') {
          notFoundMsg = userOrders.length
            ? `ટ્રેકિંગ નંબર "${term}" મળ્યો નથી. તમારા તાજેતરના ઓર્ડર: ${userOrders.map(o => o.itemName).join(', ')}.`
            : `ટ્રેકિંગ નંબર "${term}" સાથે કોઈ ઓર્ડર મળ્યો નથી. કૃપા કરીને નંબર તપાસો.`;
        } else {
          notFoundMsg = userOrders.length
            ? `Could not find tracking number "${term}". Your recent orders: ${userOrders.map(o => `${o.itemName} (${o.trackingNumber})`).join(', ')}.`
            : `No order found matching tracking number "${term}". Please verify the tracking number.`;
        }
        return {
          model: config.gemini.model,
          intent: 'TRACK_ORDER',
          requiresConfirmation: false,
          spokenMessage: notFoundMsg,
          data: { orders: userOrders }
        };
      }
    }

    if (intent === 'LIST_TASKS') {
      const filterStatus = (status && ['pending', 'in_progress', 'completed'].includes(status.toLowerCase()))
        ? status.toLowerCase()
        : undefined;
      const tasks = taskService.getTasks({ userId, status: filterStatus, limit: 20 });

      let reply = spokenMessage;
      if (!reply || reply.length < 5) {
        if (targetLang === 'hi') {
          reply = tasks.length ? `आपके पास ${tasks.length} टास्क हैं।` : 'आपके पास कोई टास्क नहीं है।';
        } else if (targetLang === 'gu') {
          reply = tasks.length ? `તમારી પાસે ${tasks.length} કાર્યો છે.` : 'તમારી પાસે કોઈ કાર્યો નથી.';
        } else {
          reply = tasks.length ? `You have ${tasks.length} tasks.` : 'You have no tasks found.';
        }
      }

      return {
        model: config.gemini.model,
        intent: 'LIST_TASKS',
        requiresConfirmation: false,
        spokenMessage: reply,
        data: {
          tasks,
          count: tasks.length
        }
      };
    }

    if (intent === 'SEARCH_TASKS') {
      const term = searchQuery || cleanMsg;
      const tasks = taskService.getTasks({ userId, search: term, limit: 20 });
      let reply = spokenMessage;
      if (!reply || reply.length < 5) {
        if (targetLang === 'hi') {
          reply = `"${term}" के लिए ${tasks.length} टास्क मिले।`;
        } else if (targetLang === 'gu') {
          reply = `"${term}" માટે ${tasks.length} કાર્યો મળ્યા.`;
        } else {
          reply = `Found ${tasks.length} tasks matching "${term}".`;
        }
      }

      return {
        model: config.gemini.model,
        intent: 'SEARCH_TASKS',
        requiresConfirmation: false,
        spokenMessage: reply,
        data: {
          tasks,
          count: tasks.length,
          searchQuery: term
        }
      };
    }

    if (intent === 'TASK_STATS') {
      const stats = taskService.getTaskStats(userId);
      const isProgressQuery = /progress|complete|how much|कितना|पूरा|કેટલું|પૂર્ણ/i.test(cleanMsg);

      let reply;
      if (isProgressQuery) {
        if (targetLang === 'hi') {
          reply = `आपका कार्य ${stats.completionPercentage}% पूरा हो चुका है (${stats.total} में से ${stats.completed} पूर्ण)। ${stats.pending} पेंडिंग हैं${stats.overdue > 0 ? ` और ${stats.overdue} ओवरड्यू हैं` : ''}।`;
        } else if (targetLang === 'gu') {
          reply = `તમારું ${stats.completionPercentage}% કાર્ય પૂર્ણ થયું છે (${stats.total} માંથી ${stats.completed} પૂર્ણ). ${stats.pending} પેન્ડિંગ છે${stats.overdue > 0 ? ` અને ${stats.overdue} વિલંબિત છે` : ''}.`;
        } else {
          reply = `Your task completion is ${stats.completionPercentage}% (${stats.completed} of ${stats.total} completed). You have ${stats.pending} pending task${stats.pending === 1 ? '' : 's'}${stats.overdue > 0 ? ` and ${stats.overdue} overdue` : ''}.`;
        }
      } else {
        if (targetLang === 'hi') {
          reply = `कुल ${stats.total} कार्य हैं: ${stats.completed} पूर्ण (${stats.completionPercentage}%), ${stats.pending} पेंडिंग, और ${stats.inProgress} प्रगति पर।${stats.overdue > 0 ? ` ${stats.overdue} ओवरड्यू हैं।` : ''}`;
        } else if (targetLang === 'gu') {
          reply = `કુલ ${stats.total} કાર્યો છે: ${stats.completed} પૂર્ણ (${stats.completionPercentage}%), ${stats.pending} પેન્ડિંગ, અને ${stats.inProgress} ચાલુ.${stats.overdue > 0 ? ` ${stats.overdue} વિલંબિત છે.` : ''}`;
        } else {
          reply = `You have ${stats.total} total tasks: ${stats.completed} completed (${stats.completionPercentage}%), ${stats.pending} pending, and ${stats.inProgress} in progress.${stats.overdue > 0 ? ` ${stats.overdue} overdue.` : ''}`;
        }
      }

      return {
        model: config.gemini.model,
        intent: 'TASK_STATS',
        requiresConfirmation: false,
        spokenMessage: reply,
        data: { stats }
      };
    }

    if (intent === 'CLARIFICATION_REQUIRED' || intent === 'GENERAL_CONVERSATION') {
      return {
        model: config.gemini.model,
        intent,
        requiresConfirmation: false,
        spokenMessage: clarificationQuestion || spokenMessage || 'How can I assist you with your tasks?',
        data: null
      };
    }

    // ----------------------------------------------------
    // STATE-MUTATING INTENTS (Confirmation MANDATORY)
    // ----------------------------------------------------
    if (intent === 'BOOK_APPOINTMENT') {
      const cleanProvider = (providerName || title || '').trim();
      const cleanService = (serviceName || description || 'General Consultation').trim();
      const cleanDate = appointmentDate || (dueAt ? dueAt.slice(0, 10) : null);
      let cleanStartTime = aptStartTime;
      if (!cleanStartTime && dueAt) {
        const d = new Date(dueAt);
        if (!isNaN(d.getTime())) {
          cleanStartTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        }
      }

      // If missing key fields, ask clarification
      if (!cleanProvider || !cleanDate || !cleanStartTime) {
        let missingQuestion = '';
        if (targetLang === 'hi') {
          missingQuestion = !cleanProvider
            ? 'आप किस डॉक्टर, क्लिनिक या विशेषज्ञ के साथ अपॉइंटमेंट बुक करना चाहते हैं?'
            : 'अपॉइंटमेंट की तारीख और समय क्या होना चाहिए?';
        } else if (targetLang === 'gu') {
          missingQuestion = !cleanProvider
            ? 'તમે કયા ડૉક્ટર, ક્લિનિક અથવા નિષ્ણાત સાથે એપોઇન્ટમેન્ટ બુક કરવા માંગો છો?'
            : 'એપોઇન્ટમેન્ટ માટે તારીખ અને સમય શું રાખવો છે?';
        } else {
          missingQuestion = !cleanProvider
            ? 'Which doctor, clinic, or specialist would you like to book an appointment with?'
            : 'What date and time would you like to schedule your appointment for?';
        }

        return {
          model: config.gemini.model,
          intent: 'CLARIFICATION_REQUIRED',
          requiresConfirmation: false,
          spokenMessage: clarificationQuestion || missingQuestion,
          data: null
        };
      }

      // Check overlap proactively
      const conflict = AppointmentService.checkOverlap({
        providerName: cleanProvider,
        appointmentDate: cleanDate,
        startTime: cleanStartTime,
        endTime: aptEndTime || null,
        userId
      });

      if (conflict) {
        let conflictMsg = '';
        if (targetLang === 'hi') {
          conflictMsg = `समय का टकराव: ${cleanDate} को ${cleanStartTime} बजे पहले से ही अपॉइंटमेंट मौजूद है। क्या आप कोई दूसरा समय चुनना चाहेंगे?`;
        } else if (targetLang === 'gu') {
          conflictMsg = `સમયનો વિરોધાભાસ: ${cleanDate} ના રોજ ${cleanStartTime} વાગ્યે પહેલેથી જ એપોઇન્ટમેન્ટ છે. શું તમે અન્ય સમય પસંદ કરવા માંગો છો?`;
        } else {
          conflictMsg = `Scheduling conflict: An active appointment already exists at ${cleanStartTime} on ${cleanDate}. Would you like to select another time?`;
        }

        return {
          model: config.gemini.model,
          intent: 'CLARIFICATION_REQUIRED',
          requiresConfirmation: false,
          spokenMessage: conflictMsg,
          data: { conflict: conflict.conflict }
        };
      }

      // Default endTime 30 mins after start if unspecified
      let cleanEndTime = aptEndTime;
      if (!cleanEndTime) {
        const [h, m] = cleanStartTime.split(':').map(Number);
        const total = h * 60 + m + 30;
        cleanEndTime = `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
      }

      const preview = {
        type: 'appointment',
        providerName: cleanProvider,
        serviceName: cleanService,
        appointmentDate: cleanDate,
        startTime: cleanStartTime,
        endTime: cleanEndTime,
        notes: (description || '').trim()
      };

      const defaultSpoken = {
        en: `I have prepared an appointment with ${cleanProvider} for ${cleanService} on ${cleanDate} from ${cleanStartTime} to ${cleanEndTime}. Please confirm to book it.`,
        hi: `मैंने ${cleanDate} को ${cleanStartTime} से ${cleanEndTime} बजे ${cleanProvider} के साथ ${cleanService} की अपॉइंटमेंट तैयार की है। क्या मैं इसे बुक कर दूं?`,
        gu: `મેં ${cleanDate} ના રોજ ${cleanStartTime} થી ${cleanEndTime} વાગ્યે ${cleanProvider} સાથે ${cleanService} ની એપોઇન્ટમેન્ટ તૈયાર કરી છે. શું હું બુકિંગ કન્ફર્મ કરું?`
      };

      const finalSpoken = spokenMessage || defaultSpoken[targetLang] || defaultSpoken.en;

      const action = this.storePendingAction({
        userId,
        intent: 'BOOK_APPOINTMENT',
        payload: preview,
        preview,
        spokenMessage: finalSpoken,
        language: targetLang
      });

      return {
        model: config.gemini.model,
        intent: 'BOOK_APPOINTMENT',
        requiresConfirmation: true,
        actionId: action.actionId,
        actionType: 'BOOK_APPOINTMENT',
        preview,
        spokenMessage: finalSpoken
      };
    }

    if (intent === 'CREATE_TICKET') {
      const cleanIssue = (ticketIssue || title || cleanMsg || '').trim();
      const cleanCategory = (ticketCategory || 'general').toLowerCase();
      const cleanPriority = (ticketPriority || 'medium').toLowerCase();

      if (!cleanIssue || cleanIssue.length < 5) {
        let missingQ = '';
        if (targetLang === 'hi') {
          missingQ = 'कृपया अपनी समस्या या शिकायत का थोड़ा और विवरण दें ताकि मैं टिकट दर्ज कर सकूं।';
        } else if (targetLang === 'gu') {
          missingQ = 'કૃપા કરીને તમારી સમસ્યા અથવા ફરિયાદનું વધુ વિગતવાર વર્ણન કરો જેથી હું ટિકિટ નોંધી શકું.';
        } else {
          missingQ = 'Please describe your issue or complaint in more detail so I can log your support ticket.';
        }

        return {
          model: config.gemini.model,
          intent: 'CLARIFICATION_REQUIRED',
          requiresConfirmation: false,
          spokenMessage: clarificationQuestion || missingQ,
          data: null
        };
      }

      const preview = {
        type: 'support_ticket',
        issue: cleanIssue,
        category: ['billing', 'technical', 'delivery', 'general', 'account'].includes(cleanCategory) ? cleanCategory : 'general',
        priority: ['low', 'medium', 'high', 'urgent'].includes(cleanPriority) ? cleanPriority : 'medium'
      };

      const defaultSpoken = {
        en: `I have prepared a support ticket for "${cleanIssue}" with ${preview.priority} priority under ${preview.category} category. Please confirm to file this ticket.`,
        hi: `मैंने "${cleanIssue}" के लिए ${preview.category} श्रेणी में ${preview.priority} प्राथमिकता वाला सहायता टिकट तैयार किया है। क्या मैं इसे दर्ज कर दूं?`,
        gu: `મેં "${cleanIssue}" માટે ${preview.category} કેટેગરીમાં ${preview.priority} પ્રાથમિકતા સાથે સપોર્ટ ટિકિટ તૈયાર કરી છે. શું હું આ ફરિયાદ નોંધું?`
      };

      const finalSpoken = spokenMessage || defaultSpoken[targetLang] || defaultSpoken.en;

      const action = this.storePendingAction({
        userId,
        intent: 'CREATE_TICKET',
        payload: preview,
        preview,
        spokenMessage: finalSpoken,
        language: targetLang
      });

      return {
        model: config.gemini.model,
        intent: 'CREATE_TICKET',
        requiresConfirmation: true,
        actionId: action.actionId,
        actionType: 'CREATE_TICKET',
        preview,
        spokenMessage: finalSpoken
      };
    }

    if (intent === 'CREATE_TASK') {
      const cleanTitle = (title || cleanMsg.substring(0, 100)).trim();
      const cleanPriority = ['low', 'medium', 'high'].includes((priority || '').toLowerCase()) ? priority.toLowerCase() : 'medium';

      let validDueAt = null;
      if (dueAt) {
        const parsedDate = new Date(dueAt);
        if (!isNaN(parsedDate.getTime())) {
          validDueAt = parsedDate.toISOString();
        }
      }

      const preview = {
        title: cleanTitle,
        description: description || null,
        priority: cleanPriority,
        dueAt: validDueAt,
        status: 'pending'
      };

      const defaultSpoken = {
        en: `I've prepared a new ${cleanPriority} priority task: "${cleanTitle}". Please confirm to add it.`,
        hi: `मैंने नया टास्क तैयार किया है: "${cleanTitle}"। क्या मैं इसे जोड़ दूं?`,
        gu: `મેં નવું કાર્ય તૈયાર કર્યું છે: "${cleanTitle}". શું હું તેને ઉમેરી દઉં?`
      };

      const finalSpoken = spokenMessage || defaultSpoken[targetLang] || defaultSpoken.en;

      const action = this.storePendingAction({
        userId,
        intent: 'CREATE_TASK',
        payload: preview,
        preview,
        spokenMessage: finalSpoken,
        language: targetLang
      });

      return {
        model: config.gemini.model,
        intent: 'CREATE_TASK',
        requiresConfirmation: true,
        actionId: action.actionId,
        actionType: 'CREATE_TASK',
        preview,
        spokenMessage: finalSpoken
      };
    }

    if (intent === 'UPDATE_TASK') {
      // Find matching task
      let targetTask = null;
      if (targetTaskId) {
        targetTask = existingTasks.find(t => t.id === targetTaskId);
      }
      if (!targetTask && title) {
        const lowerSearch = title.toLowerCase();
        targetTask = existingTasks.find(t => t.title.toLowerCase().includes(lowerSearch));
      }

      if (!targetTask) {
        const notFoundMsg = {
          en: "I couldn't identify which task you want to update. Could you specify the exact task name?",
          hi: "मुझे वह टास्क नहीं मिला जिसे आप अपडेट करना चाहते हैं। कृपया टास्क का नाम बताएं।",
          gu: "મને તે કાર્ય મળ્યું નથી જેને તમે અપડેટ કરવા માંગો છો. કૃપા કરીને કાર્યનું નામ સ્પષ્ટ કરો."
        };
        return {
          model: config.gemini.model,
          intent: 'CLARIFICATION_REQUIRED',
          requiresConfirmation: false,
          spokenMessage: notFoundMsg[targetLang] || notFoundMsg.en,
          data: null
        };
      }

      const updates = {};
      if (status && ['pending', 'in_progress', 'completed'].includes(status.toLowerCase())) {
        updates.status = status.toLowerCase();
      }
      if (priority && ['low', 'medium', 'high'].includes(priority.toLowerCase())) {
        updates.priority = priority.toLowerCase();
      }
      if (title && title.trim() && title !== targetTask.title) {
        updates.title = title.trim();
      }
      if (description) {
        updates.description = description.trim();
      }
      if (dueAt) {
        const parsedDate = new Date(dueAt);
        if (!isNaN(parsedDate.getTime())) {
          updates.dueAt = parsedDate.toISOString();
        }
      }

      const preview = {
        taskId: targetTask.id,
        currentTitle: targetTask.title,
        proposedTitle: updates.title || targetTask.title,
        currentStatus: targetTask.status,
        proposedStatus: updates.status || targetTask.status,
        currentPriority: targetTask.priority,
        proposedPriority: updates.priority || targetTask.priority,
        currentDueAt: targetTask.dueAt,
        proposedDueAt: updates.dueAt !== undefined ? updates.dueAt : targetTask.dueAt,
        updates
      };

      const defaultSpoken = {
        en: `I found the task "${targetTask.title}". Ready to apply your updates. Please confirm to save changes.`,
        hi: `टास्क "${targetTask.title}" मिला। बदलाव सहेजने के लिए कृपया पुष्टि करें।`,
        gu: `કાર્ય "${targetTask.title}" મળ્યું. ફેરફારો સાચવવા માટે કૃપા કરીને પુષ્ટિ કરો.`
      };

      const finalSpoken = spokenMessage || defaultSpoken[targetLang] || defaultSpoken.en;

      const action = this.storePendingAction({
        userId,
        intent: 'UPDATE_TASK',
        payload: { taskId: targetTask.id, updates },
        preview,
        spokenMessage: finalSpoken,
        language: targetLang
      });

      return {
        model: config.gemini.model,
        intent: 'UPDATE_TASK',
        requiresConfirmation: true,
        actionId: action.actionId,
        actionType: 'UPDATE_TASK',
        preview,
        spokenMessage: finalSpoken
      };
    }

    if (intent === 'DELETE_TASK') {
      let targetTask = null;
      if (targetTaskId) {
        targetTask = existingTasks.find(t => t.id === targetTaskId);
      }
      if (!targetTask && title) {
        const lowerSearch = title.toLowerCase();
        targetTask = existingTasks.find(t => t.title.toLowerCase().includes(lowerSearch));
      }

      if (!targetTask) {
        const notFoundMsg = {
          en: "I couldn't find the task you want to delete. Please specify which task you'd like removed.",
          hi: "मुझे वह टास्क नहीं मिला जिसे आप हटाना चाहते हैं। कृपया टास्क का नाम बताएं।",
          gu: "તમે જે કાર્ય કાઢી નાખવા માંગો છો તે મળ્યું નથી. કૃપા કરીને સ્પષ્ટ કરો."
        };
        return {
          model: config.gemini.model,
          intent: 'CLARIFICATION_REQUIRED',
          requiresConfirmation: false,
          spokenMessage: notFoundMsg[targetLang] || notFoundMsg.en,
          data: null
        };
      }

      const preview = {
        taskId: targetTask.id,
        title: targetTask.title,
        status: targetTask.status,
        priority: targetTask.priority
      };

      const defaultSpoken = {
        en: `Are you sure you want to permanently delete "${targetTask.title}"? Please confirm.`,
        hi: `क्या आप वाकई "${targetTask.title}" को हमेशा के लिए हटाना चाहते हैं? कृपया पुष्टि करें।`,
        gu: `શું તમે ખરેખર "${targetTask.title}" ને કાઢી નાખવા માંગો છો? કૃપા કરીને પુષ્ટિ કરો.`
      };

      const finalSpoken = spokenMessage || defaultSpoken[targetLang] || defaultSpoken.en;

      const action = this.storePendingAction({
        userId,
        intent: 'DELETE_TASK',
        payload: { taskId: targetTask.id, title: targetTask.title },
        preview,
        spokenMessage: finalSpoken,
        language: targetLang
      });

      return {
        model: config.gemini.model,
        intent: 'DELETE_TASK',
        requiresConfirmation: true,
        actionId: action.actionId,
        actionType: 'DELETE_TASK',
        preview,
        spokenMessage: finalSpoken
      };
    }

    return {
      model: config.gemini.model,
      intent: 'GENERAL_CONVERSATION',
      requiresConfirmation: false,
      spokenMessage: spokenMessage || 'How can I help with your tasks today?',
      data: null
    };
  }

  /**
   * Alias for executeConfirmedAction to match telephony controller conventions
   */
  async confirmTaskAction(params) {
    return this.executeConfirmedAction(params);
  }

  /**
   * Execute or cancel confirmed action
   */
  async executeConfirmedAction({ actionId, userId, confirmed }) {
    if (!actionId) {
      throw new AiTaskAssistantError('Action ID is required', 'MISSING_ACTION_ID', 400);
    }
    if (!userId) {
      throw new AiTaskAssistantError('User ID is required', 'UNAUTHORIZED', 401);
    }

    if (confirmed !== true) {
      // User cancelled
      const action = this.pendingActions.get(actionId);
      const lang = action?.language || 'en';
      this.cancelPendingAction(actionId, userId);

      const cancelMessages = {
        en: 'Task action cancelled.',
        hi: 'कार्य रद्द कर दिया गया।',
        gu: 'કાર્ય રદ કરવામાં આવ્યું.'
      };

      return {
        model: config.gemini.model,
        success: true,
        executed: false,
        cancelled: true,
        actionId,
        spokenMessage: cancelMessages[lang] || cancelMessages.en
      };
    }

    // User confirmed: consume action (validates ownership, non-expiration, single-use)
    const action = this.consumePendingAction(actionId, userId);
    const lang = action.language || 'en';

    if (action.intent === 'CREATE_TASK') {
      const createdTask = taskService.createTask({
        userId,
        title: action.payload.title,
        description: action.payload.description,
        priority: action.payload.priority,
        dueAt: action.payload.dueAt,
        status: action.payload.status || 'pending'
      });

      const successMessages = {
        en: `Task "${createdTask.title}" created successfully.`,
        hi: `टास्क "${createdTask.title}" सफलतापूर्वक बना दिया गया है।`,
        gu: `કાર્ય "${createdTask.title}" સફળતાપૂર્વક બનાવી દેવામાં આવ્યું છે.`
      };

      return {
        model: config.gemini.model,
        success: true,
        executed: true,
        actionType: 'CREATE_TASK',
        task: createdTask,
        spokenMessage: successMessages[lang] || successMessages.en
      };
    }

    if (action.intent === 'UPDATE_TASK') {
      const updatedTask = taskService.updateTask(
        action.payload.taskId,
        userId,
        action.payload.updates
      );

      const successMessages = {
        en: `Task "${updatedTask.title}" updated successfully.`,
        hi: `टास्क "${updatedTask.title}" सफलतापूर्वक अपडेट कर दिया गया है।`,
        gu: `કાર્ય "${updatedTask.title}" સફળતાપૂર્વક અપડેટ કરવામાં આવ્યું છે.`
      };

      return {
        model: config.gemini.model,
        success: true,
        executed: true,
        actionType: 'UPDATE_TASK',
        task: updatedTask,
        spokenMessage: successMessages[lang] || successMessages.en
      };
    }

    if (action.intent === 'DELETE_TASK') {
      const result = taskService.deleteTask(action.payload.taskId, userId);

      const successMessages = {
        en: `Task "${action.payload.title}" deleted successfully.`,
        hi: `टास्क "${action.payload.title}" सफलतापूर्वक हटा दिया गया है।`,
        gu: `કાર્ય "${action.payload.title}" સફળતાપૂર્વક કાઢી નાખવામાં આવ્યું છે.`
      };

      return {
        model: config.gemini.model,
        success: true,
        executed: true,
        actionType: 'DELETE_TASK',
        deletedTaskId: action.payload.taskId,
        spokenMessage: successMessages[lang] || successMessages.en
      };
    }

    if (action.intent === 'BOOK_APPOINTMENT') {
      const createdApt = AppointmentService.createAppointment({
        userId,
        providerName: action.payload.providerName,
        serviceName: action.payload.serviceName,
        appointmentDate: action.payload.appointmentDate,
        startTime: action.payload.startTime,
        endTime: action.payload.endTime,
        notes: action.payload.notes || ''
      });

      const successMessages = {
        en: `Appointment with ${createdApt.providerName} for ${createdApt.serviceName} on ${createdApt.appointmentDate} at ${createdApt.startTime} confirmed successfully.`,
        hi: `${createdApt.appointmentDate} को ${createdApt.startTime} बजे ${createdApt.providerName} के साथ ${createdApt.serviceName} अपॉइंटमेंट सफलतापूर्वक बुक हो गई है।`,
        gu: `${createdApt.appointmentDate} ના રોજ ${createdApt.startTime} વાગ્યે ${createdApt.providerName} સાથે ${createdApt.serviceName} એપોઇન્ટમેન્ટ સફળતાપૂર્વક કન્ફર્મ થઈ ગઈ છે.`
      };

      return {
        model: config.gemini.model,
        success: true,
        executed: true,
        actionType: 'BOOK_APPOINTMENT',
        appointment: createdApt,
        data: { appointment: createdApt },
        spokenMessage: successMessages[lang] || successMessages.en
      };
    }

    if (action.intent === 'CREATE_TICKET') {
      const createdTicket = SupportService.createTicket({
        userId,
        issue: action.payload.issue,
        category: action.payload.category,
        priority: action.payload.priority,
        language: lang
      });

      const successMessages = {
        en: `Support ticket ${createdTicket.ticketId} has been created successfully. Our team has logged: "${createdTicket.issue}".`,
        hi: `सहायता टिकट ${createdTicket.ticketId} सफलतापूर्वक दर्ज कर लिया गया है। हमारा ग्राहक सेवा दल आपकी सहायता करेगा।`,
        gu: `સપોર્ટ ટિકિટ ${createdTicket.ticketId} સફળતાપૂર્વક નોંધાઈ ગઈ છે. અમારી ટીમ ટૂંક સમયમાં સહાય કરશે.`
      };

      return {
        model: config.gemini.model,
        success: true,
        executed: true,
        actionType: 'CREATE_TICKET',
        ticket: createdTicket,
        data: { ticket: createdTicket },
        spokenMessage: successMessages[lang] || successMessages.en
      };
    }

    throw new AiTaskAssistantError(`Unsupported confirmed action intent: ${action.intent}`, 'UNSUPPORTED_ACTION', 400);
  }
}

module.exports = {
  AiTaskAssistantService: new AiTaskAssistantService(),
  AiTaskAssistantError,
  buildTaskAssistantPrompt
};
