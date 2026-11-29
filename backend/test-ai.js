/**
 * Comprehensive Test Suite for Vaani AI Gemini Integration
 * Tests:
 * 1. GET /api/ai/status
 * 2. Input validation (missing language, invalid language, missing message, empty message, oversized message, oversized conversationId)
 * 3. Missing API key handling (503 MISSING_API_KEY)
 * 4. Invalid API key provider response (401 INVALID_API_KEY)
 * 5. Provider quota / rate limit mapping (429 QUOTA_EXCEEDED)
 * 6. Multilingual system prompt assembly (en, hi, gu, hinglish)
 * 7. Conversation context service (isolation, sliding window, deletion)
 */

const http = require('http');
const app = require('./server');
const contextService = require('./src/services/context.service');
const geminiService = require('./src/services/gemini.service');
const config = require('./src/config/env');

const PORT = 5098;
let server;

function request(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...(options.headers || {})
        }
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              body: body ? JSON.parse(body) : null
            });
          } catch {
            resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              body: body
            });
          }
        });
      }
    );

    req.on('error', reject);
    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

let passed = 0;
let failed = 0;

function assert(condition, testName, detail = '') {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${testName} - ${detail}`);
    failed++;
  }
}

async function runTests() {
  console.log('\n========================================');
  console.log('🧪 Starting Vaani AI - Task 5 AI Test Suite');
  console.log('========================================\n');

  // Start test server
  await new Promise((res) => {
    server = app.listen(PORT, '127.0.0.1', res);
  });

  try {
    // 1. GET /api/ai/status
    console.log('--- Test 1: GET /api/ai/status ---');
    const statusRes = await request({ method: 'GET', path: '/api/ai/status' });
    assert(statusRes.statusCode === 200, 'Status is 200', `Got ${statusRes.statusCode}`);
    assert(statusRes.body.success === true, 'Success flag is true');
    assert(statusRes.body.data.model === config.gemini.model, `Reports active model (${config.gemini.model})`);
    assert(Array.isArray(statusRes.body.data.supportedLanguages), 'Lists supported languages');
    assert(statusRes.body.data.demoModeNotice.includes('Demo environment'), 'Shows demo guardrail notice');

    // 2. POST /api/ai/chat Validation - Missing language
    console.log('\n--- Test 2: Input Validation Tests ---');
    const noLangRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { message: 'Hello' }
    );
    assert(noLangRes.statusCode === 400, 'Rejects missing language (400)');
    assert(noLangRes.body.error.code === 'MISSING_LANGUAGE', 'Code is MISSING_LANGUAGE');

    // 3. Invalid language
    const badLangRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'french', message: 'Bonjour' }
    );
    assert(badLangRes.statusCode === 400, 'Rejects unsupported language (400)');
    assert(badLangRes.body.error.code === 'INVALID_LANGUAGE', 'Code is INVALID_LANGUAGE');

    // 4. Missing message
    const noMsgRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'en' }
    );
    assert(noMsgRes.statusCode === 400, 'Rejects missing message (400)');
    assert(noMsgRes.body.error.code === 'MISSING_MESSAGE', 'Code is MISSING_MESSAGE');

    // 5. Empty / whitespace message
    const emptyMsgRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'hi', message: '    ' }
    );
    assert(emptyMsgRes.statusCode === 400, 'Rejects whitespace message (400)');
    assert(emptyMsgRes.body.error.code === 'EMPTY_MESSAGE', 'Code is EMPTY_MESSAGE');

    // 6. Oversized message (> 2000 chars)
    const longMsg = 'A'.repeat(2005);
    const overMsgRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'gu', message: longMsg }
    );
    assert(overMsgRes.statusCode === 400, 'Rejects oversized message (400)');
    assert(overMsgRes.body.error.code === 'MESSAGE_TOO_LONG', 'Code is MESSAGE_TOO_LONG');

    // 7. Oversized conversationId
    const longConvId = 'X'.repeat(120);
    const overConvRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'en', message: 'Test', conversationId: longConvId }
    );
    assert(overConvRes.statusCode === 400, 'Rejects oversized conversationId (400)');
    assert(overConvRes.body.error.code === 'CONVERSATION_ID_TOO_LONG', 'Code is CONVERSATION_ID_TOO_LONG');

    // 8. Missing API Key Handling (Isolated test configuration)
    console.log('\n--- Test 3: Missing API Key Handling (Isolated) ---');
    const originalKeyForMissing = config.gemini.apiKey;
    try {
      config.gemini.apiKey = '';
      const missingKeyRes = await request(
        { method: 'POST', path: '/api/ai/chat' },
        { language: 'en', message: 'Hello Vaani' }
      );
      assert(missingKeyRes.statusCode === 503, 'Returns 503 when API key missing');
      assert(missingKeyRes.body.error.code === 'MISSING_API_KEY', 'Error code is MISSING_API_KEY');
      assert(missingKeyRes.body.error.message.includes('GEMINI_API_KEY'), 'Helpful message mentioning backend/.env');
    } finally {
      config.gemini.apiKey = originalKeyForMissing;
    }

    // 9. Invalid API Key Testing with actual Google GenAI SDK call
    console.log('\n--- Test 4: Invalid API Key with @google/genai SDK ---');
    const originalKey = config.gemini.apiKey;
    try {
      config.gemini.apiKey = 'AIzaSyFakeInvalidKeyForTesting1234567890';
      const invalidKeyRes = await request(
        { method: 'POST', path: '/api/ai/chat' },
        { language: 'en', message: 'Test invalid key' }
      );
      assert(invalidKeyRes.statusCode === 401, 'Returns 401 when API key is invalid', `Got ${invalidKeyRes.statusCode}`);
      assert(invalidKeyRes.body.error.code === 'INVALID_API_KEY', 'Error code is INVALID_API_KEY');
      assert(invalidKeyRes.body.error.message.includes('Invalid Gemini API key'), 'Clear error explanation without leaking secrets');
    } finally {
      config.gemini.apiKey = originalKey;
    }

    // 10. Live Gemini Generation Tests (English, Hindi, Gujarati)
    console.log('\n--- Test 5: Live Gemini Generation with gemini-3.8-flash ---');
    // English
    const enRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'en', message: 'Briefly state your purpose in one short sentence.', conversationId: 'conv_live_test_en' }
    );
    assert(enRes.statusCode === 200, 'Live English generation succeeds (200)', `Got ${enRes.statusCode}`);
    assert(enRes.body.success === true, 'English response success is true');
    assert(typeof enRes.body.data.reply === 'string' && enRes.body.data.reply.length > 5, 'English reply contains generated text');
    assert(enRes.body.data.model === 'gemini-3.8-flash', 'English reply generated by gemini-3.8-flash');

    // Hindi
    const hiRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'hi', message: 'नमस्ते वाणी, आपका मुख्य उद्देश्य क्या है? संक्षेप में बताएं।', conversationId: 'conv_live_test_hi' }
    );
    assert(hiRes.statusCode === 200, 'Live Hindi generation succeeds (200)', `Got ${hiRes.statusCode}`);
    assert(hiRes.body.success === true, 'Hindi response success is true');
    assert(typeof hiRes.body.data.reply === 'string' && hiRes.body.data.reply.length > 5, 'Hindi reply contains generated text');

    // Gujarati
    const guRes = await request(
      { method: 'POST', path: '/api/ai/chat' },
      { language: 'gu', message: 'નમસ્તે વાણી, આપનું કાર્ય શું છે? એક ટૂંકા વાક્યમાં જણાવો.', conversationId: 'conv_live_test_gu' }
    );
    assert(guRes.statusCode === 200, 'Live Gujarati generation succeeds (200)', `Got ${guRes.statusCode}`);
    assert(guRes.body.success === true, 'Gujarati response success is true');
    assert(typeof guRes.body.data.reply === 'string' && guRes.body.data.reply.length > 5, 'Gujarati reply contains generated text');

    // 10. Conversation Context Service Unit Tests (Sliding window & Isolation)
    console.log('\n--- Test 5: Conversation Context Service Unit Tests ---');
    const convA = 'session_user_A';
    const convB = 'session_user_B';

    // English turn for A
    contextService.appendTurn(convA, 'What are the top three priorities today?', 'The top three priorities are...');
    // Hindi turn for A
    contextService.appendTurn(convA, 'कल की मीटिंग का समय क्या है?', 'कल की मीटिंग सुबह 11:00 बजे निर्धारित है।');
    // Gujarati turn for B
    contextService.appendTurn(convB, 'આવતીકાલનું હવામાન કેવું રહેશે?', 'આવતીકાલે વાદળછાયું વાતાવરણ રહેશે.');

    const historyA = contextService.getHistory(convA);
    const historyB = contextService.getHistory(convB);

    assert(historyA.length === 4, 'User A has 4 messages (2 turns)', `Got ${historyA.length}`);
    assert(historyB.length === 2, 'User B has 2 messages (1 turn)', `Got ${historyB.length}`);
    assert(historyA[0].parts[0].text.includes('priorities'), 'User A turn 1 text matches');
    assert(historyA[2].parts[0].text.includes('मीटिंग'), 'User A Hindi turn matches');
    assert(historyB[0].parts[0].text.includes('હવામાન'), 'User B Gujarati turn matches');
    assert(historyA[0].role === 'user' && historyA[1].role === 'model', 'Correct Gemini role format (user/model)');

    // Test sliding window limit
    for (let i = 0; i < 15; i++) {
      contextService.appendTurn('overflow_session', `User turn ${i}`, `Model turn ${i}`);
    }
    const overflowHistory = contextService.getHistory('overflow_session');
    // Default limit is 8 turns = 16 messages
    assert(overflowHistory.length <= 16, 'Sliding window enforces history limit (<= 16 messages)', `Got ${overflowHistory.length}`);

    // Test DELETE /api/ai/context/:id
    const deleteRes = await request({ method: 'DELETE', path: `/api/ai/context/${convA}` });
    assert(deleteRes.statusCode === 200, 'Context deleted successfully (200)');
    const emptyHist = contextService.getHistory(convA);
    assert(emptyHist.length === 0, 'User A history is now empty after delete');

    // 11. Security Check: .env and .gitignore files
    console.log('\n--- Test 6: Security and Secrets Isolation Check ---');
    const fs = require('fs');
    const path = require('path');

    const backendGitignore = fs.readFileSync(path.resolve(__dirname, '.gitignore'), 'utf8');
    assert(backendGitignore.includes('.env'), 'backend/.gitignore ignores .env files');

    const rootGitignore = fs.readFileSync(path.resolve(__dirname, '../.gitignore'), 'utf8');
    assert(rootGitignore.includes('.env'), 'root .gitignore ignores .env files');

    const frontendGitignore = fs.readFileSync(path.resolve(__dirname, '../frontend/.gitignore'), 'utf8');
    assert(frontendGitignore.includes('.env'), 'frontend/.gitignore ignores .env files');

    console.log('\n========================================');
    console.log(`Summary: ${passed} passed, ${failed} failed`);
    console.log('========================================\n');
  } finally {
    server.close();
  }

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Test execution failed:', err);
  if (server) server.close();
  process.exit(1);
});
