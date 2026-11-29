const http = require('http');
const app = require('./server');

const TEST_PORT = 5001;

function makeRequest(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      ...headers,
      ...(payload ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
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
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        } catch (_err) {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('--- Starting Vaani AI Backend Tests ---');
  const server = app.listen(TEST_PORT);

  try {
    // 1. GET /api/health
    console.log('\n[TEST 1] GET /api/health');
    const healthRes = await makeRequest('GET', '/api/health');
    console.log(`Status: ${healthRes.status}`);
    console.log('Response:', JSON.stringify(healthRes.body, null, 2));
    if (healthRes.status !== 200 || !healthRes.body.success) {
      throw new Error('Health check failed');
    }

    // Authenticate demo user for conversation routes
    const loginRes = await makeRequest('POST', '/api/auth/login', {
      email: 'demo@vaani.ai',
      password: 'Demo@1234'
    });
    const authHeaders = loginRes.body?.data?.token ? { 'Authorization': `Bearer ${loginRes.body.data.token}` } : {};

    // 2. GET /api/conversations (initial list)
    console.log('\n[TEST 2] GET /api/conversations');
    const listRes = await makeRequest('GET', '/api/conversations', null, authHeaders);
    console.log(`Status: ${listRes.status}`);
    console.log(`Count: ${listRes.body.count}, Total: ${listRes.body.total}`);
    if (listRes.status !== 200 || !listRes.body.success) {
      throw new Error('Get conversations failed');
    }

    // 3. POST /api/conversations (Valid English)
    console.log('\n[TEST 3] POST /api/conversations (Valid English)');
    const postEn = await makeRequest('POST', '/api/conversations', {
      language: 'en',
      message: 'Hello Vaani, schedule an investor review meeting next Tuesday.'
    }, authHeaders);
    console.log(`Status: ${postEn.status}`);
    console.log('Response:', JSON.stringify(postEn.body, null, 2));
    if (postEn.status !== 201 || !postEn.body.success) {
      throw new Error('Valid POST English failed');
    }

    // 4. POST /api/conversations (Valid Hindi)
    console.log('\n[TEST 4] POST /api/conversations (Valid Hindi)');
    const postHi = await makeRequest('POST', '/api/conversations', {
      language: 'hi',
      message: 'नमस्ते वाणी, आज के मुख्य कार्य क्या हैं?'
    }, authHeaders);
    console.log(`Status: ${postHi.status}`);
    console.log('Response:', JSON.stringify(postHi.body, null, 2));
    if (postHi.status !== 201 || !postHi.body.success) {
      throw new Error('Valid POST Hindi failed');
    }

    // 5. POST /api/conversations (Valid Gujarati)
    console.log('\n[TEST 5] POST /api/conversations (Valid Gujarati)');
    const postGu = await makeRequest('POST', '/api/conversations', {
      language: 'gu',
      message: 'નમસ્તે વાણી, આવતીકાલનો હવામાન અહેવાલ આપો.'
    }, authHeaders);
    console.log(`Status: ${postGu.status}`);
    console.log('Response:', JSON.stringify(postGu.body, null, 2));
    if (postGu.status !== 201 || !postGu.body.success) {
      throw new Error('Valid POST Gujarati failed');
    }

    // 6. POST /api/conversations (Validation Error: Invalid language)
    console.log('\n[TEST 6] POST /api/conversations (Invalid Language: "fr")');
    const postBadLang = await makeRequest('POST', '/api/conversations', {
      language: 'fr',
      message: 'Bonjour le monde'
    }, authHeaders);
    console.log(`Status: ${postBadLang.status} (Expected 400)`);
    console.log('Response:', JSON.stringify(postBadLang.body, null, 2));
    if (postBadLang.status !== 400 || postBadLang.body.success !== false) {
      throw new Error('Invalid language validation should return 400');
    }

    // 7. POST /api/conversations (Validation Error: Empty message)
    console.log('\n[TEST 7] POST /api/conversations (Empty Message: "   ")');
    const postEmpty = await makeRequest('POST', '/api/conversations', {
      language: 'en',
      message: '     '
    }, authHeaders);
    console.log(`Status: ${postEmpty.status} (Expected 400)`);
    console.log('Response:', JSON.stringify(postEmpty.body, null, 2));
    if (postEmpty.status !== 400 || postEmpty.body.success !== false) {
      throw new Error('Empty message validation should return 400');
    }

    // 8. POST /api/conversations (Validation Error: Oversized message)
    console.log('\n[TEST 8] POST /api/conversations (Oversized Message: >2000 chars)');
    const postOversized = await makeRequest('POST', '/api/conversations', {
      language: 'en',
      message: 'A'.repeat(2500)
    }, authHeaders);
    console.log(`Status: ${postOversized.status} (Expected 400)`);
    console.log('Response:', JSON.stringify(postOversized.body, null, 2));
    if (postOversized.status !== 400 || postOversized.body.success !== false) {
      throw new Error('Oversized message validation should return 400');
    }

    // 9. GET /api/conversations?language=hi (Filtering)
    console.log('\n[TEST 9] GET /api/conversations?language=hi');
    const filteredRes = await makeRequest('GET', '/api/conversations?language=hi', null, authHeaders);
    console.log(`Status: ${filteredRes.status}`);
    console.log(`Filtered Count: ${filteredRes.body.count}`);
    console.log('Items:', filteredRes.body.data.map(d => ({ id: d.id, lang: d.language })));

    // 10. 404 Route Not Found
    console.log('\n[TEST 10] GET /api/unknown-endpoint');
    const notFoundRes = await makeRequest('GET', '/api/unknown-endpoint');
    console.log(`Status: ${notFoundRes.status} (Expected 404)`);
    console.log('Response:', JSON.stringify(notFoundRes.body, null, 2));
    if (notFoundRes.status !== 404 || notFoundRes.body.success !== false) {
      throw new Error('Unknown route should return 404');
    }

    console.log('\n=======================================');
    console.log('🎉 ALL 10 BACKEND TESTS PASSED CLEANLY!');
    console.log('=======================================');
  } finally {
    server.close();
  }
}

runTests().catch(err => {
  console.error('\n❌ Test Error:', err);
  process.exit(1);
});
