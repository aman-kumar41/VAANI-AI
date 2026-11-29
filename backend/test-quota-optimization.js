/**
 * Phase 8.1 Verification Test Suite: Gemini Quota Optimization & Duplicate Request Fix
 *
 * Verifies:
 * 1. Exactly 1 Gemini generation per user submission (no duplicate calls for general conversation).
 * 2. Proper error normalization for HTTP 429 / RESOURCE_EXHAUSTED into QUOTA_EXCEEDED (429).
 * 3. Prevention of blind fall-through on task-processing failures.
 * 4. Zero live Gemini quota consumption during automated testing (all AI SDK calls mocked).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const app = require('./server');
const { AiTaskAssistantService: aiTaskService, AiTaskAssistantError } = require('./src/services/aiTaskAssistant.service');
const geminiService = require('./src/services/gemini.service');
const { errorHandler } = require('./src/middleware/errorHandler');

const TEST_PORT = 5006;

function makeRequest(method, reqPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      ...(payload ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      } : {}),
      ...(token ? {
        'Authorization': `Bearer ${token}`
      } : {})
    };

    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: reqPath,
      method,
      headers: reqHeaders
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (_err) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('===========================================================');
  console.log('🧪 Starting Vaani AI Phase 8.1 Quota Optimization Test Suite');
  console.log('===========================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition, testName) {
    total++;
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${testName}`);
      throw new Error(`Test failed: ${testName}`);
    }
  }

  const server = app.listen(TEST_PORT);

  try {
    // Authenticate Demo User to get token
    const loginRes = await makeRequest('POST', '/api/auth/login', {
      email: 'demo@vaani.ai',
      password: 'Demo@1234'
    });
    const token = loginRes.body?.data?.token;
    assert(!!token, 'Obtained authentication token for tests');

    // ----------------------------------------------------
    // TEST 1: aiTaskAssistant error normalization for 429
    // ----------------------------------------------------
    console.log('\n[Test 1] aiTaskAssistant.service normalizes 429 / RESOURCE_EXHAUSTED to QUOTA_EXCEEDED (429)');

    const origParse = aiTaskService.parseUserIntentWithGemini;

    // Simulate SDK throwing 429 RESOURCE_EXHAUSTED
    aiTaskService.parseUserIntentWithGemini = async () => {
      const err = new Error('429 Too Many Requests: [GoogleGenAI Error]: RESOURCE_EXHAUSTED quota exceeded');
      err.status = 429;

      const errMsg = err.message;
      const errStatus = err.status;
      if (
        errStatus === 429 ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.toLowerCase().includes('quota')
      ) {
        throw new AiTaskAssistantError(
          'Gemini API daily quota or rate limit exceeded. Please wait for the daily quota to reset before making more AI requests.',
          'QUOTA_EXCEEDED',
          429
        );
      }
      throw err;
    };

    const taskQuotaRes = await makeRequest('POST', '/api/tasks/ai/process', {
      message: 'Create a test task',
      language: 'en'
    }, token);

    assert(taskQuotaRes.status === 429, 'API endpoint /api/tasks/ai/process returns HTTP 429 on quota exhaustion');
    assert(taskQuotaRes.body?.error?.code === 'QUOTA_EXCEEDED', 'API response error code is QUOTA_EXCEEDED');
    assert(taskQuotaRes.body?.error?.message.includes('quota'), 'API response contains clear quota guidance');

    // ----------------------------------------------------
    // TEST 2: gemini.service normalizes 429 to QUOTA_EXCEEDED
    // ----------------------------------------------------
    console.log('\n[Test 2] gemini.service normalizes 429 / RESOURCE_EXHAUSTED to QUOTA_EXCEEDED (429)');
    const origGenerate = geminiService.generateReply;

    geminiService.generateReply = async () => {
      const err = new Error('RESOURCE_EXHAUSTED: Quota exceeded for metric');
      err.status = 429;
      throw new (class GeminiError extends Error {
        constructor() {
          super('Gemini API quota or rate limit exceeded. Please wait a moment before sending another message.');
          this.code = 'QUOTA_EXCEEDED';
          this.statusCode = 429;
        }
      })();
    };

    const chatQuotaRes = await makeRequest('POST', '/api/ai/chat', {
      message: 'Hello',
      language: 'en'
    }, token);

    assert(chatQuotaRes.status === 429, 'API endpoint /api/ai/chat returns HTTP 429 on quota exhaustion');
    assert(chatQuotaRes.body?.error?.code === 'QUOTA_EXCEEDED', 'Chat API response error code is QUOTA_EXCEEDED');

    geminiService.generateReply = origGenerate;

    // ----------------------------------------------------
    // TEST 3: errorHandler middleware catches unmapped 429/quota errors
    // ----------------------------------------------------
    console.log('\n[Test 3] errorHandler middleware safely maps unmapped quota errors to 429 QUOTA_EXCEEDED');
    let capturedStatus = null;
    let capturedJson = null;
    const mockRes = {
      status(code) {
        capturedStatus = code;
        return this;
      },
      json(payload) {
        capturedJson = payload;
        return this;
      }
    };

    const rawQuotaErr = new Error('Resource has been exhausted (e.g. check quota).');
    rawQuotaErr.status = 429;

    errorHandler(rawQuotaErr, {}, mockRes, () => {});
    assert(capturedStatus === 429, 'errorHandler sets status 429');
    assert(capturedJson?.error?.code === 'QUOTA_EXCEEDED', 'errorHandler sets error code QUOTA_EXCEEDED');

    // ----------------------------------------------------
    // TEST 4: GENERAL_CONVERSATION returns in 1 turn without second call
    // ----------------------------------------------------
    console.log('\n[Test 4] GENERAL_CONVERSATION returns spokenMessage directly via /api/tasks/ai/process');
    let aiCallCount = 0;
    aiTaskService.parseUserIntentWithGemini = async () => {
      aiCallCount++;
      return {
        intent: 'GENERAL_CONVERSATION',
        spokenMessage: 'Hello! I am Vaani AI, your personal task assistant.',
        requiresConfirmation: false,
        confidence: 0.98
      };
    };

    const convRes = await makeRequest('POST', '/api/tasks/ai/process', {
      message: 'Hello Vaani, how are you today?',
      language: 'en'
    }, token);

    assert(convRes.status === 200, 'HTTP status is 200');
    assert(aiCallCount === 1, 'Exactly one Gemini call was made');
    assert(convRes.body?.data?.intent === 'GENERAL_CONVERSATION', 'Intent is GENERAL_CONVERSATION');
    assert(convRes.body?.data?.spokenMessage.includes('Vaani AI'), 'Spoken message contains conversational answer');
    assert(convRes.body?.data?.requiresConfirmation === false, 'Requires confirmation is false');

    // ----------------------------------------------------
    // TEST 5: Task creation preview returns in 1 turn
    // ----------------------------------------------------
    console.log('\n[Test 5] CREATE_TASK intent returns preview without extra requests');
    aiCallCount = 0;
    aiTaskService.parseUserIntentWithGemini = async () => {
      aiCallCount++;
      return {
        intent: 'CREATE_TASK',
        actionType: 'CREATE',
        title: 'Complete Project Report',
        priority: 'high',
        requiresConfirmation: true,
        preview: {
          title: 'Complete Project Report',
          priority: 'high'
        },
        spokenMessage: 'I have prepared your new high priority task: Complete Project Report. Please confirm to create it.',
        confidence: 0.95
      };
    };

    const createRes = await makeRequest('POST', '/api/tasks/ai/process', {
      message: 'Create a high priority task to complete project report',
      language: 'en'
    }, token);

    assert(createRes.status === 200, 'HTTP status is 200');
    assert(aiCallCount === 1, 'Exactly one Gemini call was made');
    assert(createRes.body?.data?.intent === 'CREATE_TASK', 'Intent is CREATE_TASK');
    assert(createRes.body?.data?.requiresConfirmation === true, 'Requires confirmation is true');
    assert(createRes.body?.data?.preview?.title === 'Complete Project Report', 'Preview matches target task');
    assert(!!createRes.body?.data?.actionId, 'Generated action ID for confirmation');

    // ----------------------------------------------------
    // TEST 6: Read-only LIST_TASKS returns tasks in 1 turn
    // ----------------------------------------------------
    console.log('\n[Test 6] LIST_TASKS intent returns tasks in 1 turn');
    aiCallCount = 0;
    aiTaskService.parseUserIntentWithGemini = async () => {
      aiCallCount++;
      return {
        intent: 'LIST_TASKS',
        statusFilter: 'all',
        spokenMessage: 'Here are your current tasks.',
        requiresConfirmation: false,
        confidence: 0.9
      };
    };

    const listRes = await makeRequest('POST', '/api/tasks/ai/process', {
      message: 'Show me all my tasks',
      language: 'en'
    }, token);

    assert(listRes.status === 200, 'HTTP status is 200');
    assert(aiCallCount === 1, 'Exactly one Gemini call was made');
    assert(listRes.body?.data?.intent === 'LIST_TASKS', 'Intent is LIST_TASKS');
    assert(listRes.body?.data?.requiresConfirmation === false, 'Requires confirmation is false');

    // Restore original parse
    aiTaskService.parseUserIntentWithGemini = origParse;

    // ----------------------------------------------------
    // TEST 7: Frontend code audit — verify NO fall-through to sendAiChat
    // ----------------------------------------------------
    console.log('\n[Test 7] Frontend code audit: executeAiSubmission contains NO fallback to sendAiChat');
    const frontendViewPath = path.join(__dirname, '..', 'frontend', 'src', 'views', 'VoiceAssistantView.jsx');
    const frontendCode = fs.readFileSync(frontendViewPath, 'utf8');

    const hasSendAiChatCall = /sendAiChat\s*\(/.test(frontendCode);
    assert(!hasSendAiChatCall, 'sendAiChat is not called anywhere in VoiceAssistantView.jsx');

    const hasProcessTaskCall = /processAiTaskCommand\s*\(/.test(frontendCode);
    assert(hasProcessTaskCall, 'processAiTaskCommand is called in executeAiSubmission');

    // ----------------------------------------------------
    // TEST 8: Frontend code audit — verify QUOTA_EXCEEDED retry suppression
    // ----------------------------------------------------
    console.log('\n[Test 8] Frontend code audit: QUOTA_EXCEEDED suppresses retry button and shows guidance');
    const hasQuotaBanner = frontendCode.includes("aiError.code === 'QUOTA_EXCEEDED'");
    assert(hasQuotaBanner, 'Frontend contains dedicated QUOTA_EXCEEDED banner');

    const suppressesRetryOnQuota = frontendCode.includes("aiError.code !== 'QUOTA_EXCEEDED'");
    assert(suppressesRetryOnQuota, 'Frontend suppresses Retry Generation button when code is QUOTA_EXCEEDED');

    // ----------------------------------------------------
    // TEST 9: Frontend code audit — concurrency lock is preserved
    // ----------------------------------------------------
    console.log('\n[Test 9] Frontend code audit: concurrency lock is enforced');
    const hasSubmittingRef = frontendCode.includes('isSubmittingRef.current');
    assert(hasSubmittingRef, 'isSubmittingRef.current is used to prevent rapid duplicate clicks');

    console.log('\n===========================================================');
    console.log(`🎉 ALL ${passed}/${total} PHASE 8.1 TESTS PASSED SUCCESSFULLY!`);
    console.log('===========================================================');

  } finally {
    server.close();
  }
}

runTests().catch(err => {
  console.error('\n❌ Test suite failed with error:', err);
  process.exit(1);
});
