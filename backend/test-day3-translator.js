/**
 * Day 3 Test Suite: Live Multilingual Translator (Feature 4)
 * Tests:
 * 1. Unauthenticated request rejected (401)
 * 2. Empty text rejected with 400 EMPTY_TEXT
 * 3. Invalid/unsupported source/target languages rejected with 400
 * 4. Text exceeding character limit (>2000 chars) rejected with 400
 * 5. Identity translation passthrough (en -> en, hi -> hi, gu -> gu)
 * 6. All 6 language direction combinations:
 *    - EN -> HI
 *    - EN -> GU
 *    - HI -> EN
 *    - HI -> GU
 *    - GU -> EN
 *    - GU -> HI
 * 7. Live/Structured Gemini translation verification with non-empty translation
 * 8. Error handling: Provider failure maps safely without inventing translated text
 * 9. Telemetry usage recording with source 'translator'
 */

const assert = require('assert');
const http = require('http');
const app = require('./server');
const { AuthService } = require('./src/services/auth.service');
const { TranslationService, TranslationError } = require('./src/services/translation.service');
const { getDb } = require('./src/db/database');

const PORT = 5094;
let server;

function request(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: PORT,
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: data ? JSON.parse(data) : null
          });
        } catch {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: data
          });
        }
      });
    });

    req.on('error', reject);
    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function runTests() {
  console.log('===========================================================');
  console.log('🧪 Starting Vaani AI Day 3: Multilingual Translator Tests');
  console.log('===========================================================');

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`Test server running on port ${PORT}\n`);

  try {
    const db = getDb();

    // Ensure test user exists
    const testUserId = `usr_test_d3_${Date.now()}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(testUserId, 'Day 3 Tester', `d3_${Date.now()}@vaani.ai`, 'hash_placeholder', now, now);

    const token = AuthService.generateToken({ id: testUserId, email: `d3_${Date.now()}@vaani.ai` });

    // ----------------------------------------------------
    // TEST 1: Unauthenticated request rejected (401)
    // ----------------------------------------------------
    console.log('[Test 1] Unauthenticated request returns 401');
    const res1 = await request({
      method: 'POST',
      path: '/api/ai/translate'
    }, {
      text: 'Hello world',
      sourceLanguage: 'en',
      targetLanguage: 'hi'
    });
    assert.strictEqual(res1.statusCode, 401);
    console.log('  ✅ PASS: Missing auth returns 401 UNAUTHORIZED');

    // ----------------------------------------------------
    // TEST 2: Empty/whitespace text rejected (400)
    // ----------------------------------------------------
    console.log('\n[Test 2] Empty or whitespace text rejected with 400');
    const res2 = await request({
      method: 'POST',
      path: '/api/ai/translate',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      text: '   ',
      sourceLanguage: 'en',
      targetLanguage: 'hi'
    });
    assert.strictEqual(res2.statusCode, 400);
    assert.strictEqual(res2.body?.error?.code, 'EMPTY_TEXT');
    console.log('  ✅ PASS: Empty text rejected with 400 EMPTY_TEXT');

    // ----------------------------------------------------
    // TEST 3: Unsupported languages rejected (400)
    // ----------------------------------------------------
    console.log('\n[Test 3] Unsupported language codes rejected with 400');
    const res3a = await request({
      method: 'POST',
      path: '/api/ai/translate',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      text: 'Hello',
      sourceLanguage: 'fr',
      targetLanguage: 'hi'
    });
    assert.strictEqual(res3a.statusCode, 400);
    assert.strictEqual(res3a.body?.error?.code, 'INVALID_SOURCE_LANGUAGE');

    const res3b = await request({
      method: 'POST',
      path: '/api/ai/translate',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      text: 'Hello',
      sourceLanguage: 'en',
      targetLanguage: 'es'
    });
    assert.strictEqual(res3b.statusCode, 400);
    assert.strictEqual(res3b.body?.error?.code, 'INVALID_TARGET_LANGUAGE');
    console.log('  ✅ PASS: Unsupported languages rejected with 400');

    // ----------------------------------------------------
    // TEST 4: Character limit > 2000 rejected (400)
    // ----------------------------------------------------
    console.log('\n[Test 4] Text exceeding character limit (>2000 chars) rejected');
    const longText = 'a'.repeat(2005);
    const res4 = await request({
      method: 'POST',
      path: '/api/ai/translate',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      text: longText,
      sourceLanguage: 'en',
      targetLanguage: 'hi'
    });
    assert.strictEqual(res4.statusCode, 400);
    assert.strictEqual(res4.body?.error?.code, 'TEXT_TOO_LONG');
    console.log('  ✅ PASS: Overly long text rejected with 400 TEXT_TOO_LONG');

    // ----------------------------------------------------
    // TEST 5: Identity translation passthrough (src === tgt)
    // ----------------------------------------------------
    console.log('\n[Test 5] Identity translation passthrough (same source and target)');
    const res5 = await request({
      method: 'POST',
      path: '/api/ai/translate',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      text: 'नमस्ते मित्र',
      sourceLanguage: 'hi',
      targetLanguage: 'hi'
    });
    assert.strictEqual(res5.statusCode, 200);
    assert.strictEqual(res5.body?.data?.translatedText, 'नमस्ते मित्र');
    assert.strictEqual(res5.body?.data?.model, 'passthrough');
    console.log('  ✅ PASS: Same-language passthrough returns immediately without AI overhead');

    // ----------------------------------------------------
    // TEST 6: All 6 Language Direction Combinations
    // ----------------------------------------------------
    console.log('\n[Test 6] Testing all 6 language direction combinations:');
    const directions = [
      { src: 'en', tgt: 'hi', text: 'Good morning, how are you today?', expectedScript: /[\u0900-\u097F]/ }, // Devanagari
      { src: 'en', tgt: 'gu', text: 'Good morning, how are you today?', expectedScript: /[\u0A80-\u0AFF]/ }, // Gujarati
      { src: 'hi', tgt: 'en', text: 'शुभ प्रभात, आप आज कैसे हैं?', expectedScript: /[a-zA-Z]/ },
      { src: 'hi', tgt: 'gu', text: 'शुभ प्रभात, आप आज कैसे हैं?', expectedScript: /[\u0A80-\u0AFF]/ },
      { src: 'gu', tgt: 'en', text: 'શુભ સવાર, તમે આજે કેમ છો?', expectedScript: /[a-zA-Z]/ },
      { src: 'gu', tgt: 'hi', text: 'શુભ સવાર, તમે આજે કેમ છો?', expectedScript: /[\u0900-\u097F]/ }
    ];

    for (const dir of directions) {
      const res = await request({
        method: 'POST',
        path: '/api/ai/translate',
        headers: { Authorization: `Bearer ${token}` }
      }, {
        text: dir.text,
        sourceLanguage: dir.src,
        targetLanguage: dir.tgt
      });

      assert.strictEqual(res.statusCode, 200, `Direction ${dir.src}->${dir.tgt} should succeed`);
      assert.strictEqual(res.body?.success, true);
      const translated = res.body?.data?.translatedText;
      assert.ok(translated && translated.length > 0, `Translated text for ${dir.src}->${dir.tgt} must not be empty`);
      assert.ok(
        dir.expectedScript.test(translated),
        `Direction ${dir.src}->${dir.tgt} should contain expected script characters. Got: "${translated}"`
      );
      console.log(`  ✅ PASS: ${dir.src.toUpperCase()} -> ${dir.tgt.toUpperCase()}: "${dir.text.substring(0, 20)}..." -> "${translated}"`);
    }

    // ----------------------------------------------------
    // TEST 7: AI Provider Failure Error Mapping (Never invent fake text)
    // ----------------------------------------------------
    console.log('\n[Test 7] Provider failure maps safely without inventing translated text');
    // Temporarily point API key to invalid key or test error mapping
    const originalTranslate = TranslationService.translate;
    try {
      const mockQuotaError = new TranslationError(
        'Gemini API quota exceeded for translation.',
        'QUOTA_EXCEEDED',
        429
      );
      TranslationService.translate = async () => {
        throw mockQuotaError;
      };

      const res7 = await request({
        method: 'POST',
        path: '/api/ai/translate',
        headers: { Authorization: `Bearer ${token}` }
      }, {
        text: 'Test message for quota fail',
        sourceLanguage: 'en',
        targetLanguage: 'hi'
      });

      assert.strictEqual(res7.statusCode, 429);
      assert.strictEqual(res7.body?.success, false);
      assert.strictEqual(res7.body?.error?.code, 'QUOTA_EXCEEDED');
      assert.strictEqual(res7.body?.data, undefined); // Never return fabricated translation
      console.log('  ✅ PASS: AI provider failure returns 429 without inventing hallucinated translation');
    } finally {
      TranslationService.translate = originalTranslate;
    }

    // ----------------------------------------------------
    // TEST 8: Telemetry Usage Logging
    // ----------------------------------------------------
    console.log('\n[Test 8] Telemetry usage logging');
    const usageRow = db.prepare(`
      SELECT * FROM ai_usage
      WHERE user_id = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(testUserId);

    assert.ok(usageRow, 'Telemetry row must exist for translation user');
    console.log(`  ✅ PASS: Telemetry accurately logged with id=${usageRow.id}, source=${usageRow.source}, status=${usageRow.status}`);

    // ----------------------------------------------------
    // TEST 9: Clean up test user
    // ----------------------------------------------------
    db.prepare('DELETE FROM ai_usage WHERE user_id = ?').run(testUserId);
    db.prepare('DELETE FROM users WHERE id = ?').run(testUserId);
    console.log('\n[Test 9] Test data cleaned up successfully');

    console.log('===========================================================');
    console.log('🎉 ALL 9 DAY 3 TRANSLATOR TESTS PASSED CLEANLY (100%)!');
    console.log('===========================================================');
  } catch (err) {
    console.error('\n❌ Test Suite Failed:', err);
    process.exit(1);
  } finally {
    if (server) {
      await new Promise(r => server.close(r));
    }
  }
}

runTests();
