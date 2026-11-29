const http = require('http');
const app = require('./server');

const TEST_PORT = 5002;

function makeRequest(method, path, body = null, token = null) {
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
      path,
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
  console.log('--- Starting Vaani AI Phase 4 Conversation Persistence Tests ---');
  const server = app.listen(TEST_PORT);

  try {
    // Authenticate demo user
    const loginRes = await makeRequest('POST', '/api/auth/login', {
      email: 'demo@vaani.ai',
      password: 'Demo@1234'
    });
    const token = loginRes.body.data.token;

    // 1. List conversations (should contain at least seed conversations)
    console.log('\n[1] GET /api/conversations');
    const listRes = await makeRequest('GET', '/api/conversations', null, token);
    if (listRes.status !== 200 || !listRes.body.success) throw new Error('Failed to list conversations');
    console.log(`✅ PASS: Retrieved ${listRes.body.count} conversations (total: ${listRes.body.total})`);

    // 2. Create a new conversation with user message
    console.log('\n[2] POST /api/conversations');
    const createRes = await makeRequest('POST', '/api/conversations', {
      language: 'en',
      message: 'Persistent meeting discussion with investor team regarding Q3 financial performance.'
    }, token);
    if (createRes.status !== 201 || !createRes.body.success) throw new Error('Failed to create conversation');
    const createdId = createRes.body.data.id;
    console.log(`✅ PASS: Created conversation ID: ${createdId}`);

    // 3. Load conversation details by ID with messages
    console.log(`\n[3] GET /api/conversations/${createdId}`);
    const getRes = await makeRequest('GET', `/api/conversations/${createdId}`, null, token);
    if (getRes.status !== 200 || !getRes.body.success) throw new Error('Failed to retrieve conversation by ID');
    if (getRes.body.data.id !== createdId) throw new Error('Returned conversation ID mismatch');
    if (!Array.isArray(getRes.body.data.messages) || getRes.body.data.messages.length < 2) {
      throw new Error('Messages array not populated with expected user and model turns');
    }
    console.log(`✅ PASS: Loaded conversation with ${getRes.body.data.messages.length} messages`);

    // 4. Verify message isolation: fetch another conversation and verify IDs do not mix
    console.log('\n[4] Verify message isolation between conversations');
    const otherRes = await makeRequest('GET', '/api/conversations/conv_seed_2', null, token);
    if (otherRes.status === 200) {
      const otherMessages = otherRes.body.data.messages;
      const hasForeignMsg = otherMessages.some(m => m.content.includes('Q3 financial performance'));
      if (hasForeignMsg) throw new Error('CRITICAL: Messages from different conversations leaked into each other!');
      console.log('✅ PASS: Conversation message isolation verified (no cross-thread message contamination)');
    }

    // 5. Delete conversation
    console.log(`\n[5] DELETE /api/conversations/${createdId}`);
    const deleteRes = await makeRequest('DELETE', `/api/conversations/${createdId}`, null, token);
    if (deleteRes.status !== 200 || !deleteRes.body.success) throw new Error('Failed to delete conversation');
    console.log(`✅ PASS: Successfully deleted conversation ${createdId}`);

    // 6. Verify deleted conversation is no longer returned
    console.log(`\n[6] Verify GET /api/conversations/${createdId} returns 404`);
    const verifyDeleteRes = await makeRequest('GET', `/api/conversations/${createdId}`, null, token);
    if (verifyDeleteRes.status !== 404) throw new Error(`Expected 404 for deleted conversation, got ${verifyDeleteRes.status}`);
    console.log('✅ PASS: Deleted conversation correctly returns 404 CONVERSATION_NOT_FOUND');

    // 7. Verify non-existent conversation returns 404
    console.log('\n[7] Verify GET /api/conversations/non_existent_id returns 404');
    const notFoundRes = await makeRequest('GET', '/api/conversations/conv_does_not_exist_999', null, token);
    if (notFoundRes.status !== 404 || notFoundRes.body.error.code !== 'CONVERSATION_NOT_FOUND') {
      throw new Error('Expected 404 with CONVERSATION_NOT_FOUND');
    }
    console.log('✅ PASS: Non-existent conversation lookup returns 404 with error code');

    console.log('\n======================================================');
    console.log('🎉 ALL PHASE 4 CONVERSATION PERSISTENCE TESTS PASSED!');
    console.log('======================================================\n');
  } finally {
    server.close();
  }
}

runTests().catch(err => {
  console.error('\n❌ TEST FAILED:', err.message);
  process.exit(1);
});
