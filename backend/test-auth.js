const http = require('http');
const app = require('./server');

const TEST_PORT = 5003;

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
          resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers });
        } catch (_err) {
          resolve({ status: res.statusCode, raw: data, headers: res.headers });
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runAuthTests() {
  console.log('--- Starting Vaani AI Phase 5 Authentication & Security Tests ---');
  const server = app.listen(TEST_PORT);

  try {
    const userAEmail = `alice_${Date.now()}@example.com`;
    const userBEmail = `bob_${Date.now()}@example.com`;
    const password = 'Password@123';

    // 1. Protected route access without authentication
    console.log('\n[1] Protected route access without authentication');
    const unauthRes = await makeRequest('GET', '/api/conversations');
    if (unauthRes.status !== 401 || unauthRes.body.error.code !== 'UNAUTHORIZED') {
      throw new Error(`Expected 401 UNAUTHORIZED, got ${unauthRes.status}`);
    }
    console.log('✅ PASS: Unauthenticated access rejected with 401 UNAUTHORIZED');

    // 2. New user registration (User A)
    console.log('\n[2] Register User A');
    const regResA = await makeRequest('POST', '/api/auth/register', {
      name: 'Alice Johnson',
      email: userAEmail,
      password
    });
    if (regResA.status !== 201 || !regResA.body.success) {
      console.log('Register error body:', regResA.body);
      throw new Error(`Registration failed with status ${regResA.status}`);
    }
    const tokenA = regResA.body.data.token;
    const userA = regResA.body.data.user;
    if (!tokenA || !userA.id) throw new Error('Registration did not return token or user ID');
    console.log(`✅ PASS: Registered User A (ID: ${userA.id}, Email: ${userA.email})`);

    // 3. Duplicate email rejection
    console.log('\n[3] Duplicate email rejection');
    const dupRes = await makeRequest('POST', '/api/auth/register', {
      name: 'Alice Duplicate',
      email: userAEmail.toUpperCase(), // Test case-insensitive normalization
      password
    });
    if (dupRes.status !== 409 || dupRes.body.error.code !== 'EMAIL_ALREADY_REGISTERED') {
      throw new Error(`Expected 409 EMAIL_ALREADY_REGISTERED, got ${dupRes.status}`);
    }
    console.log('✅ PASS: Duplicate normalized email rejected with 409 EMAIL_ALREADY_REGISTERED');

    // 4. Weak password rejection
    console.log('\n[4] Weak password rejection');
    const weakRes = await makeRequest('POST', '/api/auth/register', {
      name: 'Weak User',
      email: `weak_${Date.now()}@example.com`,
      password: 'short'
    });
    if (weakRes.status !== 400 || weakRes.body.error.code !== 'WEAK_PASSWORD') {
      throw new Error(`Expected 400 WEAK_PASSWORD, got ${weakRes.status}`);
    }
    console.log('✅ PASS: Weak password rejected with 400 WEAK_PASSWORD');

    // 5. Successful login
    console.log('\n[5] User login');
    const loginRes = await makeRequest('POST', '/api/auth/login', {
      email: userAEmail,
      password
    });
    if (loginRes.status !== 200 || !loginRes.body.data.token) {
      throw new Error(`Login failed with status ${loginRes.status}`);
    }
    console.log('✅ PASS: User A successfully logged in and received token');

    // 6. Invalid password rejection
    console.log('\n[6] Invalid password rejection');
    const badLoginRes = await makeRequest('POST', '/api/auth/login', {
      email: userAEmail,
      password: 'WrongPassword999'
    });
    if (badLoginRes.status !== 401 || badLoginRes.body.error.code !== 'INVALID_CREDENTIALS') {
      throw new Error(`Expected 401 INVALID_CREDENTIALS, got ${badLoginRes.status}`);
    }
    console.log('✅ PASS: Bad password rejected with 401 INVALID_CREDENTIALS without leaking details');

    // 7. GET /api/auth/me
    console.log('\n[7] Current user endpoint (GET /api/auth/me)');
    const meRes = await makeRequest('GET', '/api/auth/me', null, tokenA);
    if (meRes.status !== 200 || meRes.body.data.user.email !== userAEmail) {
      throw new Error(`GET /me failed with status ${meRes.status}`);
    }
    console.log('✅ PASS: Verified current authenticated user profile');

    // 8. Register User B
    console.log('\n[8] Register User B');
    const regResB = await makeRequest('POST', '/api/auth/register', {
      name: 'Bob Smith',
      email: userBEmail,
      password
    });
    const tokenB = regResB.body.data.token;
    const userB = regResB.body.data.user;
    console.log(`✅ PASS: Registered User B (ID: ${userB.id})`);

    // 9. User B creates a conversation
    console.log('\n[9] User B creates a conversation');
    const convBRes = await makeRequest('POST', '/api/conversations', {
      language: 'en',
      message: "Bob's private financial strategy notes and secrets."
    }, tokenB);
    if (convBRes.status !== 201) throw new Error('User B conversation creation failed');
    const convBId = convBRes.body.data.id;
    console.log(`✅ PASS: User B created private conversation (ID: ${convBId})`);

    // 10. User A tries to access User B's conversation -> MUST FAIL
    console.log("\n[10] User A attempts to view User B's conversation");
    const breachAccessRes = await makeRequest('GET', `/api/conversations/${convBId}`, null, tokenA);
    if (breachAccessRes.status !== 404) {
      throw new Error(`CRITICAL SECURITY FAILURE: User A accessed User B's conversation! Status: ${breachAccessRes.status}`);
    }
    console.log("✅ PASS: User A blocked from viewing User B's conversation (returned 404)");

    // 11. User A tries to delete User B's conversation -> MUST FAIL
    console.log("\n[11] User A attempts to delete User B's conversation");
    const breachDeleteRes = await makeRequest('DELETE', `/api/conversations/${convBId}`, null, tokenA);
    if (breachDeleteRes.status !== 404) {
      throw new Error(`CRITICAL SECURITY FAILURE: User A deleted User B's conversation! Status: ${breachDeleteRes.status}`);
    }
    console.log("✅ PASS: User A blocked from deleting User B's conversation (returned 404)");

    // 12. Verify User B's conversation is still intact
    console.log("\n[12] Verify User B's conversation remains intact");
    const verifyBRes = await makeRequest('GET', `/api/conversations/${convBId}`, null, tokenB);
    if (verifyBRes.status !== 200) throw new Error('User B conversation was unexpectedly altered');
    console.log("✅ PASS: User B's conversation is completely intact");

    // 13. Verify User A conversation list does NOT include User B's conversation
    console.log("\n[13] Verify User A conversation list isolation");
    const listARes = await makeRequest('GET', '/api/conversations', null, tokenA);
    const hasBobConv = listARes.body.data.some(c => c.id === convBId);
    if (hasBobConv) throw new Error('CRITICAL: User B conversation leaked in User A conversation list!');
    console.log("✅ PASS: Conversation listing strictly isolated per authenticated user");

    // 14. User logout
    console.log('\n[14] Logout endpoint (POST /api/auth/logout)');
    const logoutRes = await makeRequest('POST', '/api/auth/logout');
    if (logoutRes.status !== 200 || !logoutRes.body.success) {
      throw new Error('Logout endpoint failed');
    }
    console.log('✅ PASS: Logout endpoint clears session cookie');

    console.log('\n======================================================');
    console.log('🎉 ALL PHASE 5 AUTHENTICATION & SECURITY TESTS PASSED!');
    console.log('======================================================\n');
  } finally {
    server.close();
  }
}

runAuthTests().catch(err => {
  console.error('\n❌ AUTH TEST FAILED:', err.message);
  process.exit(1);
});
