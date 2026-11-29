/**
 * Phase 8.2 Verification Test Suite: AI Usage & Quota Monitor
 *
 * Verifies:
 * 1. Tracking of successful and failed AI generation events in SQLite.
 * 2. Proper detection of status: AVAILABLE, QUOTA_LIMIT_REACHED, API_KEY_ERROR, etc.
 * 3. Prevention of duplicate tracking records (Phase 8.1 single-request guarantee preserved).
 * 4. User isolation: user A cannot access user B's usage summary or history.
 * 5. Pagination and status filtering on /api/ai/usage/history.
 * 6. Non-intrusive logging: database errors during tracking never interrupt AI generation.
 * 7. Zero live Gemini quota consumed during testing (all AI SDK calls mocked).
 */

const http = require('http');
const path = require('path');
const app = require('./server');
const { getDb } = require('./src/db/database');
const { AiUsageService, AI_STATUSES } = require('./src/services/aiUsage.service');
const { AiTaskAssistantService: aiTaskService } = require('./src/services/aiTaskAssistant.service');
const geminiService = require('./src/services/gemini.service');

const TEST_PORT = 5008;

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
  console.log('🧪 Starting Vaani AI Phase 8.2 AI Usage & Quota Monitor Tests');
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
    const db = getDb();

    // 1. Authenticate Demo User (User A)
    const loginA = await makeRequest('POST', '/api/auth/login', {
      email: 'demo@vaani.ai',
      password: 'Demo@1234'
    });
    const tokenA = loginA.body?.data?.token;
    const userA = loginA.body?.data?.user;
    assert(!!tokenA && !!userA, 'Authenticated User A (demo@vaani.ai)');

    // 2. Register/Login User B for user isolation testing
    const emailB = `test_phase82_${Date.now()}@vaani.ai`;
    const regB = await makeRequest('POST', '/api/auth/register', {
      name: 'User B Verifier',
      email: emailB,
      password: 'Password@123'
    });
    const tokenB = regB.body?.data?.token;
    const userB = regB.body?.data?.user;
    assert(!!tokenB && !!userB, 'Registered and authenticated User B');

    // ----------------------------------------------------
    // TEST 1: Unauthenticated requests return 401
    // ----------------------------------------------------
    console.log('\n[Test 1] Usage endpoints strictly require authentication');
    const unauthSummary = await makeRequest('GET', '/api/ai/usage/summary');
    assert(unauthSummary.status === 401, 'GET /api/ai/usage/summary returns 401 without token');

    const unauthHistory = await makeRequest('GET', '/api/ai/usage/history');
    assert(unauthHistory.status === 401, 'GET /api/ai/usage/history returns 401 without token');

    const unauthStatus = await makeRequest('GET', '/api/ai/usage/status');
    assert(unauthStatus.status === 401, 'GET /api/ai/usage/status returns 401 without token');

    // ----------------------------------------------------
    // TEST 2: Direct tracking service unit test
    // ----------------------------------------------------
    console.log('\n[Test 2] AiUsageService.recordUsage inserts sanitized records');
    const directRec = AiUsageService.recordUsage({
      userId: userA.id,
      model: 'gemini-3.8-flash',
      source: 'task_assistant',
      status: 'success',
      durationMs: 145
    });
    assert(directRec.recorded === true, 'Usage event recorded successfully');

    // Verify sanitized error message (redacts API key patterns if passed)
    const directErrRec = AiUsageService.recordUsage({
      userId: userA.id,
      model: 'gemini-3.8-flash',
      source: 'chat',
      status: 'error',
      errorCode: 'INVALID_API_KEY',
      errorMessage: 'Key AIzaSyABC123456789012345678901234567890 was rejected',
      durationMs: 80
    });
    assert(directErrRec.recorded === true, 'Error usage event recorded');

    // Verify in database that key was redacted
    const checkStmt = db.prepare('SELECT error_message FROM ai_usage WHERE id = ?');
    const row = checkStmt.get(directErrRec.id);
    assert(!row.error_message.includes('AIzaSyABC'), 'Raw API key pattern was sanitized and redacted');

    // ----------------------------------------------------
    // TEST 3: Successful Task Assistant Request logs exactly 1 record
    // ----------------------------------------------------
    console.log('\n[Test 3] Task Assistant command triggers exactly 1 usage record');
    const origParse = aiTaskService.parseUserIntentWithGemini;
    const initialSummary = await makeRequest('GET', '/api/ai/usage/summary', null, tokenA);
    const initialTotal = initialSummary.body?.data?.totalRequests || 0;

    // Mock successful intent
    aiTaskService.parseUserIntentWithGemini = async () => {
      return {
        intent: 'GENERAL_CONVERSATION',
        spokenMessage: 'Hello, I am Vaani AI.',
        requiresConfirmation: false
      };
    };

    const taskRes = await makeRequest('POST', '/api/tasks/ai/process', {
      message: 'Hello Vaani',
      language: 'en'
    }, tokenA);
    assert(taskRes.status === 200, 'Task process endpoint returned 200');

    const afterTaskSummary = await makeRequest('GET', '/api/ai/usage/summary', null, tokenA);
    const afterTaskTotal = afterTaskSummary.body?.data?.totalRequests || 0;
    assert(afterTaskTotal === initialTotal + 1, 'Exactly one usage record was created (no duplicates)');

    // ----------------------------------------------------
    // TEST 4: Failed Request with 429 logs QUOTA_EXCEEDED and updates status
    // ----------------------------------------------------
    console.log('\n[Test 4] 429 Error logs QUOTA_EXCEEDED and reflects in status');
    aiTaskService.parseUserIntentWithGemini = async () => {
      const err = new Error('RESOURCE_EXHAUSTED quota exceeded');
      err.status = 429;
      throw new (class AiTaskAssistantError extends Error {
        constructor() {
          super('Gemini API daily quota exceeded.');
          this.code = 'QUOTA_EXCEEDED';
          this.statusCode = 429;
        }
      })();
    };

    const quotaRes = await makeRequest('POST', '/api/tasks/ai/process', {
      message: 'Create task',
      language: 'en'
    }, tokenA);
    assert(quotaRes.status === 429, 'Returns 429 on quota exhaustion');

    const quotaSummary = await makeRequest('GET', '/api/ai/usage/summary', null, tokenA);
    assert(quotaSummary.body?.data?.quotaErrors >= 1, 'Quota error counter incremented');
    assert(quotaSummary.body?.data?.currentStatus === AI_STATUSES.QUOTA_LIMIT_REACHED, 'Service status reflects QUOTA_LIMIT_REACHED');

    // ----------------------------------------------------
    // TEST 5: GET /api/ai/usage/status endpoint
    // ----------------------------------------------------
    console.log('\n[Test 5] GET /api/ai/usage/status provides clear state and quota disclaimer');
    const statusRes = await makeRequest('GET', '/api/ai/usage/status', null, tokenA);
    assert(statusRes.status === 200, 'GET /api/ai/usage/status returned 200');
    assert(statusRes.body?.data?.status === AI_STATUSES.QUOTA_LIMIT_REACHED, 'Status matches QUOTA_LIMIT_REACHED');
    assert(statusRes.body?.data?.quotaNotice.includes('not Google official project quotas'), 'Contains quota notice distinguishing local counts');

    // Restore origParse
    aiTaskService.parseUserIntentWithGemini = origParse;

    // ----------------------------------------------------
    // TEST 6: User Isolation — User B sees only User B telemetry
    // ----------------------------------------------------
    console.log('\n[Test 6] User-isolated telemetry: User B cannot access User A records');
    const summaryB = await makeRequest('GET', '/api/ai/usage/summary', null, tokenB);
    assert(summaryB.body?.data?.totalRequests === 0, 'User B starts with 0 total requests');

    const historyB = await makeRequest('GET', '/api/ai/usage/history', null, tokenB);
    assert(historyB.body?.data?.total === 0, 'User B history contains 0 records');
    assert(historyB.body?.data?.items?.length === 0, 'User B items list is empty');

    // ----------------------------------------------------
    // TEST 7: History Pagination and Status Filtering for User A
    // ----------------------------------------------------
    console.log('\n[Test 7] History pagination and filter validation');
    const histAll = await makeRequest('GET', '/api/ai/usage/history?page=1&limit=2', null, tokenA);
    assert(histAll.status === 200, 'History request returned 200');
    assert(histAll.body?.data?.items.length <= 2, 'Respects pagination limit');
    assert(histAll.body?.data?.total >= 3, 'Total count reflects all User A records');

    const histQuota = await makeRequest('GET', '/api/ai/usage/history?status=quota', null, tokenA);
    assert(histQuota.body?.data?.items.every(i => i.errorCode === 'QUOTA_EXCEEDED'), 'Quota filter returns only QUOTA_EXCEEDED records');

    const histSuccess = await makeRequest('GET', '/api/ai/usage/history?status=success', null, tokenA);
    assert(histSuccess.body?.data?.items.every(i => i.status === 'success'), 'Success filter returns only success records');

    // ----------------------------------------------------
    // TEST 8: Tracking Failure Resilience
    // ----------------------------------------------------
    console.log('\n[Test 8] Telemetry tracking failure never crashes AI generation');
    // Save original recordUsage
    const origRecord = AiUsageService.recordUsage;
    AiUsageService.recordUsage = () => {
      throw new Error('Simulated SQLite failure in telemetry');
    };

    // Parse intent mock
    aiTaskService.parseUserIntentWithGemini = async () => ({
      intent: 'GENERAL_CONVERSATION',
      spokenMessage: 'Resilience test passed.',
      requiresConfirmation: false
    });

    const resilientRes = await makeRequest('POST', '/api/tasks/ai/process', {
      message: 'Hello test resilience',
      language: 'en'
    }, tokenA);

    assert(resilientRes.status === 200, 'API call succeeds despite telemetry failure');
    assert(resilientRes.body?.data?.spokenMessage === 'Resilience test passed.', 'Spoken response returned intact');

    // Restore methods
    AiUsageService.recordUsage = origRecord;
    aiTaskService.parseUserIntentWithGemini = origParse;

    // Clean up User B
    db.prepare('DELETE FROM users WHERE id = ?').run(userB.id);

    console.log('\n===========================================================');
    console.log(`🎉 ALL ${passed}/${total} PHASE 8.2 TESTS PASSED SUCCESSFULLY!`);
    console.log('===========================================================');

  } finally {
    server.close();
  }
}

runTests().catch(err => {
  console.error('\n❌ Test suite failed with error:', err);
  process.exit(1);
});
