const { GoogleGenAI } = require('@google/genai');
const config = require('../config/env');
const { AiUsageService } = require('./aiUsage.service');

const SUPPORTED_FORM_TYPES = ['appointment', 'support_ticket', 'task'];

class FormExtractionError extends Error {
  constructor(message, code, statusCode = 400, details = null) {
    super(message);
    this.name = 'FormExtractionError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Builds extraction system prompt for Gemini based on target form schema
 */
function buildFormExtractionPrompt(formType, language, todayDate) {
  const langPrompt = {
    en: 'The user may speak in English, Hinglish, or Gujlish.',
    hi: 'The user may speak in Hindi (हिन्दी) or Hinglish. Extract field values clearly.',
    gu: 'The user may speak in Gujarati (ગુજરાતી) or Gujlish. Extract field values clearly.'
  }[language] || 'The user may speak in English, Hindi, or Gujarati.';

  let schemaDetails = '';

  if (formType === 'appointment') {
    schemaDetails = `FORM TYPE: appointment
FIELDS TO EXTRACT:
- "providerName": string (Clinic, Hospital, Doctor, Specialist, or Service Provider name. E.g. "Dr. Shah", "City Dental", "Apollo Clinic")
- "serviceName": string (Service, procedure, or consultation requested. E.g. "Dental Checkup", "Eye Vision Exam", "General Consultation")
- "appointmentDate": string (ISO date YYYY-MM-DD. Today's date is ${todayDate}. If user mentions "tomorrow", "next Monday", or a specific date, compute the correct YYYY-MM-DD)
- "startTime": string (24-hour time HH:MM, e.g. "10:30", "15:00")
- "endTime": string (24-hour time HH:MM, if not stated, default to 30 minutes after startTime)
- "notes": string (Any specific symptoms, instructions, or notes mentioned)

REQUIRED FIELDS: ["providerName", "serviceName", "appointmentDate", "startTime"]`;
  } else if (formType === 'support_ticket') {
    schemaDetails = `FORM TYPE: support_ticket
FIELDS TO EXTRACT:
- "issue": string (Detailed description of the problem, complaint, or assistance needed)
- "category": enum ("delivery", "billing", "technical", "general", "account")
- "priority": enum ("low", "medium", "high", "urgent" - e.g. damaged parcel or stuck payment is "urgent" or "high")
- "contactPreference": enum ("in_app", "phone", "email")

REQUIRED FIELDS: ["issue", "category", "priority"]`;
  } else if (formType === 'task') {
    schemaDetails = `FORM TYPE: task
FIELDS TO EXTRACT:
- "title": string (Clear, actionable task summary)
- "description": string (Additional details, if any)
- "priority": enum ("low", "medium", "high")
- "dueAt": string (ISO-8601 date-time string YYYY-MM-DDTHH:mm:ss if a deadline is mentioned. Today's date is ${todayDate})

REQUIRED FIELDS: ["title", "priority"]`;
  }

  return `You are the Voice Form Extraction Assistant for Vaani AI.
Analyze the user's spoken natural language transcript and extract form fields into structured JSON.

${langPrompt}
${schemaDetails}

STRICT EXTRACTION RULES:
1. Extract whatever fields the user explicitly or implicitly stated.
2. If a required field was NOT mentioned by the user, leave its value as null or empty string, and list it in "missingFields".
3. Do NOT invent dates, names, or values that the user did not say.
4. Return strictly a JSON object with this exact schema:
{
  "formType": "${formType}",
  "extractedFields": { ... },
  "missingFields": ["field1", "field2"],
  "summary": "Short 1-sentence plain text summary of extracted form data",
  "confidence": "high" | "medium" | "low"
}`;
}

class FormExtractionService {
  isConfigured() {
    const key = config.gemini.apiKey;
    return Boolean(key && key.trim() !== '' && key !== 'your_gemini_api_key_here');
  }

  /**
   * Extract form fields from natural language text
   */
  async extractFields({ formType, speechText, language = 'en', userId }) {
    const startTime = Date.now();

    // 1. Validation
    if (!formType || !SUPPORTED_FORM_TYPES.includes(formType.toLowerCase())) {
      throw new FormExtractionError(
        `Invalid formType: "${formType}". Supported types: ${SUPPORTED_FORM_TYPES.join(', ')}.`,
        'INVALID_FORM_TYPE',
        400
      );
    }

    const cleanFormType = formType.toLowerCase();

    if (!speechText || typeof speechText !== 'string' || !speechText.trim()) {
      throw new FormExtractionError('Speech or text input cannot be empty', 'EMPTY_INPUT', 400);
    }

    const cleanText = speechText.trim();
    if (cleanText.length > 2000) {
      throw new FormExtractionError('Input text exceeds maximum limit of 2000 characters', 'TEXT_TOO_LONG', 400);
    }

    const targetLang = ['en', 'hi', 'gu'].includes(language) ? language : 'en';

    // 2. Check API key
    if (!this.isConfigured()) {
      throw new FormExtractionError(
        'Gemini API key is not configured on the server. Please check GEMINI_API_KEY in backend/.env.',
        'MISSING_API_KEY',
        503
      );
    }

    const todayDate = new Date().toISOString().slice(0, 10);
    const systemInstruction = buildFormExtractionPrompt(cleanFormType, targetLang, todayDate);

    try {
      const ai = new GoogleGenAI({ apiKey: config.gemini.apiKey });

      const response = await ai.models.generateContent({
        model: config.gemini.model,
        contents: [
          {
            role: 'user',
            parts: [{ text: cleanText }]
          }
        ],
        config: {
          systemInstruction,
          temperature: 0.1, // Deterministic extraction
          responseMimeType: 'application/json'
        }
      });

      const responseText = response?.text?.trim() || '';
      if (!responseText) {
        throw new FormExtractionError('AI returned an empty extraction result.', 'EMPTY_AI_RESPONSE', 502);
      }

      let parsed;
      try {
        parsed = JSON.parse(responseText);
      } catch {
        throw new FormExtractionError('AI returned malformed JSON extraction output.', 'MALFORMED_OUTPUT', 502);
      }

      // Compute required missing fields deterministically
      const extracted = parsed.extractedFields || {};
      let requiredFields = [];
      if (cleanFormType === 'appointment') {
        requiredFields = ['providerName', 'serviceName', 'appointmentDate', 'startTime'];
      } else if (cleanFormType === 'support_ticket') {
        requiredFields = ['issue', 'category', 'priority'];
      } else if (cleanFormType === 'task') {
        requiredFields = ['title', 'priority'];
      }

      const missingFields = requiredFields.filter(f => !extracted[f] || String(extracted[f]).trim() === '');

      const durationMs = Date.now() - startTime;

      // Telemetry recording
      try {
        AiUsageService.recordUsage({
          userId,
          model: config.gemini.model,
          source: 'task_assistant',
          status: 'success',
          durationMs
        });
      } catch (logErr) {
        console.error('[Form Usage] Telemetry recording error:', logErr.message);
      }

      return {
        formType: cleanFormType,
        extractedFields: extracted,
        missingFields,
        summary: parsed.summary || 'Extracted form information.',
        confidence: parsed.confidence || 'medium',
        language: targetLang,
        durationMs
      };
    } catch (err) {
      const durationMs = Date.now() - startTime;
      if (err instanceof FormExtractionError) {
        throw err;
      }

      const errMsg = err?.message || '';
      const errStatus = err?.status || err?.statusCode;
      let mappedError;

      if (errStatus === 429 || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.toLowerCase().includes('quota')) {
        mappedError = new FormExtractionError(
          'Gemini API quota exceeded for form assistant. Please wait a moment before trying again.',
          'QUOTA_EXCEEDED',
          429
        );
      } else {
        mappedError = new FormExtractionError(
          'Form extraction service encountered an upstream error. Please try again or fill the fields manually.',
          'AI_EXTRACTION_FAILED',
          502
        );
      }

      AiUsageService.recordUsage({
        userId,
        model: config.gemini.model,
        source: 'task_assistant',
        status: 'error',
        errorCode: mappedError.code,
        errorMessage: mappedError.message,
        durationMs
      });

      throw mappedError;
    }
  }
}

module.exports = {
  FormExtractionService: new FormExtractionService(),
  FormExtractionError,
  SUPPORTED_FORM_TYPES
};
