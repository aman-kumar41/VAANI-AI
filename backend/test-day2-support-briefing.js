const assert = require('assert');
const http = require('http');
const express = require('express');
const { getDb } = require('./src/db/database');
const routes = require('./src/routes');
const { SupportService } = require('./src/services/support.service');
const { AiTaskAssistantService } = require('./src/services/aiTaskAssistant.service');
const { AuthService } = require('./src/services/auth.service');

// Standalone test server
const app = express();
app.use(express.json());
app.use('/api', routes);

let server;
const TEST_PORT = 5093;

function request(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          resolve({ statusCode: res.statusCode, headers: res.headers, body: parsed });
        } catch {
          resolve({ statusCode: res.statusCode, headers: res.headers, body: data });
        }
      });
    });

    req.on('error', reject);
    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('===========================================================');
  console.log('🧪 Starting Vaani AI Day 2: Customer Support & Briefing Tests');
  console.log('===========================================================');

  try {
    server = app.listen(TEST_PORT);
    console.log(`Test server running on port ${TEST_PORT}\n`);

    const db = getDb();

    // Create 2 distinct test users for isolation testing
    const userA = { id: `usr_d2_a_${Date.now()}`, name: 'Alice Day2', email: `day2_a_${Date.now()}@example.com` };
    const userB = { id: `usr_d2_b_${Date.now()}`, name: 'Bob Day2', email: `day2_b_${Date.now()}@example.com` };

    db.prepare('INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userA.id, userA.name, userA.email, 'hash', new Date().toISOString(), new Date().toISOString());
    db.prepare('INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userB.id, userB.name, userB.email, 'hash', new Date().toISOString(), new Date().toISOString());

    const tokenA = AuthService.generateToken(userA);
    const tokenB = AuthService.generateToken(userB);

    // ----------------------------------------------------
    // TEST 1: Create valid support ticket via POST /api/support/tickets
    // ----------------------------------------------------
    console.log('[Test 1] Create valid support ticket via POST /api/support/tickets');
    const tktRes1 = await request({
      method: 'POST',
      path: '/api/support/tickets',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      issue: 'Payment debited but order confirmation email not received',
      category: 'billing',
      priority: 'high',
      contactPreference: 'in_app'
    });

    assert.strictEqual(tktRes1.statusCode, 201, 'Should return 201 Created');
    assert.strictEqual(tktRes1.body?.success, true);
    const tkt1 = tktRes1.body.data;
    assert.ok(tkt1.ticketId.startsWith('tkt_'), 'Should have valid ticket ID prefix');
    assert.strictEqual(tkt1.category, 'billing');
    assert.strictEqual(tkt1.priority, 'high');
    assert.strictEqual(tkt1.status, 'open');
    assert.strictEqual(tkt1.escalatedToHuman, false);
    console.log('  ✅ PASS: Ticket created successfully (ID:', tkt1.ticketId, ')');

    // ----------------------------------------------------
    // TEST 2: Missing or short issue rejected with 400
    // ----------------------------------------------------
    console.log('\n[Test 2] Missing/short issue rejected with 400');
    const tktRes2 = await request({
      method: 'POST',
      path: '/api/support/tickets',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      issue: 'Hi', // < 5 chars
      category: 'general'
    });
    assert.strictEqual(tktRes2.statusCode, 400);
    assert.strictEqual(tktRes2.body?.error?.code, 'INVALID_ISSUE');
    console.log('  ✅ PASS: Too short issue string correctly rejected with 400 INVALID_ISSUE');

    // ----------------------------------------------------
    // TEST 3: List user tickets with status filter
    // ----------------------------------------------------
    console.log('\n[Test 3] List user tickets with status filter');
    const listRes = await request({
      method: 'GET',
      path: '/api/support/tickets?status=open',
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.strictEqual(listRes.statusCode, 200);
    assert.strictEqual(listRes.body?.success, true);
    assert.ok(Array.isArray(listRes.body.data));
    assert.ok(listRes.body.data.some(t => t.id === tkt1.id));
    console.log('  ✅ PASS: Open tickets listed correctly for authenticated user');

    // ----------------------------------------------------
    // TEST 4: Update ticket status
    // ----------------------------------------------------
    console.log('\n[Test 4] Update ticket status via PATCH /api/support/tickets/:id');
    const patchRes = await request({
      method: 'PATCH',
      path: `/api/support/tickets/${tkt1.id}`,
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      status: 'in_progress',
      resolutionNotes: 'Assigned to billing support specialist.'
    });
    assert.strictEqual(patchRes.statusCode, 200);
    assert.strictEqual(patchRes.body?.data?.status, 'in_progress');
    assert.strictEqual(patchRes.body?.data?.resolutionNotes, 'Assigned to billing support specialist.');
    console.log('  ✅ PASS: Ticket status and resolution notes updated');

    // ----------------------------------------------------
    // TEST 5: Escalate ticket to human representative (simulation disclosure)
    // ----------------------------------------------------
    console.log('\n[Test 5] Escalate ticket with explicit simulation disclosure');
    const escRes = await request({
      method: 'POST',
      path: `/api/support/tickets/${tkt1.id}/escalate`,
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      language: 'en'
    });
    assert.strictEqual(escRes.statusCode, 200);
    assert.strictEqual(escRes.body?.data?.escalatedToHuman, true);
    assert.strictEqual(escRes.body?.isSimulated, true);
    assert.ok(escRes.body?.disclaimer.includes('simulated'));
    assert.ok(escRes.body?.spokenMessage.includes('Senior Customer Support Team'));
    console.log('  ✅ PASS: Escalation logged with honest simulation disclosure');

    // ----------------------------------------------------
    // TEST 6: Public FAQ query
    // ----------------------------------------------------
    console.log('\n[Test 6] Query support FAQ knowledge base');
    const faqRes = await request({
      method: 'POST',
      path: '/api/support/faq'
    }, {
      question: 'What is your return policy?',
      language: 'en'
    });
    assert.strictEqual(faqRes.statusCode, 200);
    assert.strictEqual(faqRes.body?.data?.category, 'billing');
    assert.ok(faqRes.body?.data?.answer.includes('7 days'));
    console.log('  ✅ PASS: FAQ correctly returned return and refund policy');

    // ----------------------------------------------------
    // TEST 7: Cross-user data isolation (User B cannot access or update User A ticket)
    // ----------------------------------------------------
    console.log('\n[Test 7] Cross-user ticket data isolation');
    const isoGetRes = await request({
      method: 'GET',
      path: `/api/support/tickets/${tkt1.id}`,
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.strictEqual(isoGetRes.statusCode, 403, 'Should return 403 Forbidden');

    const isoPatchRes = await request({
      method: 'PATCH',
      path: `/api/support/tickets/${tkt1.id}`,
      headers: { Authorization: `Bearer ${tokenB}` }
    }, {
      status: 'resolved'
    });
    assert.strictEqual(isoPatchRes.statusCode, 403, 'User B must not be able to modify User A ticket');
    console.log('  ✅ PASS: User B blocked from accessing or modifying User A ticket');

    // ----------------------------------------------------
    // TEST 8: AI CREATE_TICKET two-phase preview and confirmation
    // ----------------------------------------------------
    console.log('\n[Test 8] AI CREATE_TICKET two-phase preview and confirmation');

    // Stub Gemini parse for deterministic testing
    const originalParse = AiTaskAssistantService.parseUserIntentWithGemini;
    AiTaskAssistantService.parseUserIntentWithGemini = async () => ({
      intent: 'CREATE_TICKET',
      ticketIssue: 'Urgent: Package delivered damaged and soaked in water',
      ticketCategory: 'delivery',
      ticketPriority: 'urgent',
      spokenMessage: 'I have prepared an urgent support ticket for your damaged package delivery issue. Please confirm to file this ticket.'
    });

    const processRes = await request({
      method: 'POST',
      path: '/api/tasks/ai/process',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      message: 'My package arrived completely damaged and soaked in water, please file an urgent complaint',
      language: 'en'
    });

    assert.strictEqual(processRes.statusCode, 200);
    assert.strictEqual(processRes.body?.data?.requiresConfirmation, true);
    assert.strictEqual(processRes.body?.data?.actionType, 'CREATE_TICKET');
    assert.strictEqual(processRes.body?.data?.preview?.category, 'delivery');
    assert.strictEqual(processRes.body?.data?.preview?.priority, 'urgent');
    const actionId = processRes.body?.data?.actionId;
    assert.ok(actionId, 'Should return actionId');
    console.log('  ✅ PASS: AI returned CREATE_TICKET preview with actionId:', actionId);

    // Confirm ticket creation
    const confirmRes = await request({
      method: 'POST',
      path: '/api/tasks/ai/confirm',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      actionId,
      confirmed: true
    });

    assert.strictEqual(confirmRes.statusCode, 200);
    assert.strictEqual(confirmRes.body?.data?.executed, true);
    assert.strictEqual(confirmRes.body?.data?.actionType, 'CREATE_TICKET');
    const createdTicketId = confirmRes.body?.data?.ticket?.ticketId;
    assert.ok(createdTicketId, 'Should return created ticket ID');

    // Verify in database
    const dbCheck = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(createdTicketId);
    assert.ok(dbCheck, 'Ticket must exist in database');
    assert.strictEqual(dbCheck.user_id, userA.id);
    assert.strictEqual(dbCheck.priority, 'urgent');
    console.log('  ✅ PASS: Support ticket confirmed and saved to SQLite (ID:', createdTicketId, ')');

    // Restore original method
    AiTaskAssistantService.parseUserIntentWithGemini = originalParse;

    // ----------------------------------------------------
    // TEST 9: Multilingual support ticket creation in Gujarati
    // ----------------------------------------------------
    console.log('\n[Test 9] AI CREATE_TICKET multilingual flow in Gujarati');
    AiTaskAssistantService.parseUserIntentWithGemini = async () => ({
      intent: 'CREATE_TICKET',
      ticketIssue: 'ડિલિવરી પાર્સલ ક્ષતિગ્રસ્ત મળ્યું છે',
      ticketCategory: 'delivery',
      ticketPriority: 'high',
      spokenMessage: 'મેં ક્ષતિગ્રસ્ત ડિલિવરી માટે સપોર્ટ ટિકિટ તૈયાર કરી છે. શું હું આ ફરિયાદ નોંધું?'
    });

    const guProcessRes = await request({
      method: 'POST',
      path: '/api/tasks/ai/process',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      message: 'મારું ડિલિવરી પાર્સલ તૂટી ગયું છે, ફરિયાદ નોંધો',
      language: 'gu'
    });

    assert.strictEqual(guProcessRes.statusCode, 200);
    assert.strictEqual(guProcessRes.body?.data?.actionType, 'CREATE_TICKET');
    assert.ok(guProcessRes.body?.data?.spokenMessage.includes('સપોર્ટ ટિકિટ'));

    const guConfirmRes = await request({
      method: 'POST',
      path: '/api/tasks/ai/confirm',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      actionId: guProcessRes.body?.data?.actionId,
      confirmed: true
    });

    assert.strictEqual(guConfirmRes.statusCode, 200);
    assert.ok(guConfirmRes.body?.data?.spokenMessage.includes('સફળતાપૂર્વક'));
    console.log('  ✅ PASS: Gujarati CREATE_TICKET preview and confirmation succeeded');

    // Restore original method
    AiTaskAssistantService.parseUserIntentWithGemini = originalParse;

    console.log('\n===========================================================');
    console.log('🎉 ALL 9 DAY 2 SUPPORT & BRIEFING TESTS PASSED (100%)!');
    console.log('===========================================================');
  } finally {
    if (server) {
      server.close();
    }
  }
}

runTests().catch(err => {
  console.error('\n❌ Test Suite Failed:', err);
  if (server) server.close();
  process.exit(1);
});
