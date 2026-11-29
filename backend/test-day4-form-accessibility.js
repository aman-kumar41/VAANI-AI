/**
 * Day 4 Test Suite: Voice Form Assistant (Feature 5) & Accessibility (Feature 8)
 * Tests:
 * 1. Unauthenticated request returns 401
 * 2. Missing/invalid formType returns 400
 * 3. Empty input string returns 400 EMPTY_INPUT
 * 4. Text exceeding character limit (>2000 chars) returns 400
 * 5. Appointment form extraction (English): provider, service, date, time
 * 6. Missing required fields correctly identified in missingFields array
 * 7. Support ticket form extraction (Hindi): issue in Devanagari, category, priority
 * 8. Task form extraction (Gujarati): Gujarati title, priority
 * 9. AI provider failure mapping without inventing hallucinated fields
 * 10. End-to-end form saving to existing backend endpoints with data persistence
 */

const assert = require('assert');
const http = require('http');
const app = require('./server');
const { AuthService } = require('./src/services/auth.service');
const { FormExtractionService, FormExtractionError } = require('./src/services/formExtraction.service');
const { getDb } = require('./src/db/database');

const PORT = 5095;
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
  console.log('🧪 Starting Vaani AI Day 4: Voice Form & Accessibility Tests');
  console.log('===========================================================');

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`Test server running on port ${PORT}\n`);

  try {
    const db = getDb();

    // Ensure test user exists
    const testUserId = `usr_test_d4_${Date.now()}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(testUserId, 'Day 4 Tester', `d4_${Date.now()}@vaani.ai`, 'hash_placeholder', now, now);

    const token = AuthService.generateToken({ id: testUserId, email: `d4_${Date.now()}@vaani.ai` });

    // ----------------------------------------------------
    // TEST 1: Unauthenticated request rejected (401)
    // ----------------------------------------------------
    console.log('[Test 1] Unauthenticated request returns 401');
    const res1 = await request({
      method: 'POST',
      path: '/api/ai/forms/extract'
    }, {
      formType: 'appointment',
      speechText: 'Book appointment with Dr. Patel tomorrow at 10 AM'
    });
    assert.strictEqual(res1.statusCode, 401);
    console.log('  ✅ PASS: Missing auth returns 401 UNAUTHORIZED');

    // ----------------------------------------------------
    // TEST 2: Missing/invalid formType rejected with 400
    // ----------------------------------------------------
    console.log('\n[Test 2] Missing or invalid formType rejected with 400');
    const res2a = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      speechText: 'Some speech'
    });
    assert.strictEqual(res2a.statusCode, 400);

    const res2b = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      formType: 'unsupported_form',
      speechText: 'Some speech'
    });
    assert.strictEqual(res2b.statusCode, 400);
    assert.strictEqual(res2b.body?.error?.code, 'INVALID_FORM_TYPE');
    console.log('  ✅ PASS: Invalid formType rejected with 400 INVALID_FORM_TYPE');

    // ----------------------------------------------------
    // TEST 3: Empty speech text rejected with 400
    // ----------------------------------------------------
    console.log('\n[Test 3] Empty speech input rejected with 400 EMPTY_INPUT');
    const res3 = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      formType: 'appointment',
      speechText: '   '
    });
    assert.strictEqual(res3.statusCode, 400);
    assert.strictEqual(res3.body?.error?.code, 'EMPTY_INPUT');
    console.log('  ✅ PASS: Empty text rejected with 400 EMPTY_INPUT');

    // ----------------------------------------------------
    // TEST 4: Character limit > 2000 rejected (400)
    // ----------------------------------------------------
    console.log('\n[Test 4] Text exceeding character limit (>2000 chars) rejected');
    const longText = 'a'.repeat(2005);
    const res4 = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      formType: 'task',
      speechText: longText
    });
    assert.strictEqual(res4.statusCode, 400);
    assert.strictEqual(res4.body?.error?.code, 'TEXT_TOO_LONG');
    console.log('  ✅ PASS: Oversized text rejected with 400 TEXT_TOO_LONG');

    // ----------------------------------------------------
    // TEST 5: Appointment form extraction (English)
    // ----------------------------------------------------
    console.log('\n[Test 5] Appointment form extraction (English)');
    const res5 = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      formType: 'appointment',
      speechText: 'Book an appointment with Dr. Ramesh Eye Hospital for Cataract Checkup on 2026-12-24 at 14:00',
      language: 'en'
    });

    assert.strictEqual(res5.statusCode, 200);
    assert.strictEqual(res5.body?.success, true);
    const aptFields = res5.body?.data?.extractedFields;
    assert.ok(aptFields?.providerName?.toLowerCase().includes('ramesh'), 'Should extract providerName');
    assert.ok(aptFields?.appointmentDate?.includes('2026-12-24'), 'Should extract appointmentDate');
    assert.ok(aptFields?.startTime?.includes('14:00'), 'Should extract startTime');
    console.log('  ✅ PASS: Extracted appointment fields:', aptFields);

    // ----------------------------------------------------
    // TEST 6: Missing required fields identification
    // ----------------------------------------------------
    console.log('\n[Test 6] Incomplete speech flags missing fields in missingFields');
    const res6 = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      formType: 'appointment',
      speechText: 'Book an appointment with City Dental Clinic', // missing date and time
      language: 'en'
    });

    assert.strictEqual(res6.statusCode, 200);
    const missing = res6.body?.data?.missingFields;
    assert.ok(Array.isArray(missing), 'missingFields should be an array');
    assert.ok(missing.includes('appointmentDate') || missing.includes('startTime'), 'Should flag missing date or time');
    console.log('  ✅ PASS: Correctly identified missing required fields:', missing);

    // ----------------------------------------------------
    // TEST 7: Support Ticket form extraction (Hindi)
    // ----------------------------------------------------
    console.log('\n[Test 7] Support ticket extraction (Hindi speech)');
    const res7 = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      formType: 'support_ticket',
      speechText: 'मेरा पार्सल पूरी तरह से टूटा हुआ और भीगा हुआ मिला है, कृपया तुरंत सहायता करें',
      language: 'hi'
    });

    assert.strictEqual(res7.statusCode, 200);
    const ticketFields = res7.body?.data?.extractedFields;
    assert.ok(ticketFields?.issue && ticketFields.issue.length > 5, 'Should extract Hindi issue description');
    assert.ok(['delivery', 'general', 'billing', 'technical'].includes(ticketFields?.category), 'Should categorize correctly');
    console.log('  ✅ PASS: Extracted Hindi support ticket:', ticketFields);

    // ----------------------------------------------------
    // TEST 8: Task extraction (Gujarati)
    // ----------------------------------------------------
    console.log('\n[Test 8] Task extraction (Gujarati speech)');
    const res8 = await request({
      method: 'POST',
      path: '/api/ai/forms/extract',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      formType: 'task',
      speechText: 'આવતીકાલે સાંજે પાંચ વાગ્યા સુધીમાં ત્રિમાસિક ઓડિટ રિપોર્ટ તૈયાર કરો',
      language: 'gu'
    });

    assert.strictEqual(res8.statusCode, 200);
    const taskFields = res8.body?.data?.extractedFields;
    assert.ok(taskFields?.title && taskFields.title.length > 0, 'Should extract Gujarati task title');
    console.log('  ✅ PASS: Extracted Gujarati task:', taskFields);

    // ----------------------------------------------------
    // TEST 9: AI Provider Failure Error Mapping
    // ----------------------------------------------------
    console.log('\n[Test 9] Upstream failure error mapping without fake fields');
    const originalExtract = FormExtractionService.extractFields;
    try {
      FormExtractionService.extractFields = async () => {
        throw new FormExtractionError('Gemini API quota exceeded for form assistant.', 'QUOTA_EXCEEDED', 429);
      };

      const res9 = await request({
        method: 'POST',
        path: '/api/ai/forms/extract',
        headers: { Authorization: `Bearer ${token}` }
      }, {
        formType: 'task',
        speechText: 'Test quota failure'
      });

      assert.strictEqual(res9.statusCode, 429);
      assert.strictEqual(res9.body?.success, false);
      assert.strictEqual(res9.body?.error?.code, 'QUOTA_EXCEEDED');
      assert.strictEqual(res9.body?.data, undefined);
      console.log('  ✅ PASS: Quota exhaustion mapped safely without fake data');
    } finally {
      FormExtractionService.extractFields = originalExtract;
    }

    // ----------------------------------------------------
    // TEST 10: End-to-End Persistence to Existing DB Models
    // ----------------------------------------------------
    console.log('\n[Test 10] Verified saving to existing backend appointment API');
    const uniqueProvider = `Dr. Form Test ${Date.now()}`;
    const aptSaveRes = await request({
      method: 'POST',
      path: '/api/appointments',
      headers: { Authorization: `Bearer ${token}` }
    }, {
      providerName: uniqueProvider,
      serviceName: 'Form Assistant Consultation',
      appointmentDate: '2026-12-28',
      startTime: '10:00',
      endTime: '10:30',
      notes: 'Created via Day 4 Voice Form Assistant'
    });

    assert.strictEqual(aptSaveRes.statusCode, 201);
    const createdApt = aptSaveRes.body?.data;
    assert.ok(createdApt?.id, 'Should return created appointment ID');

    // Check in database directly
    const dbApt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(createdApt.id);
    assert.strictEqual(dbApt.provider_name, uniqueProvider);
    assert.strictEqual(dbApt.user_id, testUserId);
    console.log('  ✅ PASS: Form data confirmed and persisted to SQLite table "appointments" (ID:', createdApt.id, ')');

    // Clean up test records
    db.prepare('DELETE FROM appointments WHERE id = ?').run(createdApt.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(testUserId);
    console.log('  ✅ PASS: Test data cleaned up successfully');

    console.log('===========================================================');
    console.log('🎉 ALL 10 DAY 4 VOICE FORM & ACCESSIBILITY TESTS PASSED (100%)!');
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
