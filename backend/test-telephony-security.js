/**
 * Phase 9.1 Verification Test Suite: Twilio Telephony Webhook Security
 *
 * Verifies:
 * 1. Valid X-Twilio-Signature accepted with 200 OK.
 * 2. Invalid signature rejected with 403 Forbidden.
 * 3. Missing X-Twilio-Signature rejected with 403 Forbidden.
 * 4. Missing Twilio credentials fail closed with 403 Forbidden.
 * 5. Missing public webhook URL configuration fails closed with 403 Forbidden.
 * 6. Form-urlencoded parameters are validated (tampered body rejected).
 * 7. Wrong webhook URL rejected (signature bound to specific URL).
 * 8. Existing non-telephony APIs remain unaffected.
 * 9. No secrets or tokens appear in error response bodies.
 * 10. Startup succeeds gracefully when Twilio is unconfigured.
 */

const http = require('http');
const querystring = require('querystring');
const twilio = require('twilio');
const app = require('./server');
const config = require('./src/config/env');

const TEST_PORT = 5009;

// Mock configuration parameters for security validation
const TEST_AUTH_TOKEN = 'test_twilio_secret_token_1234567890abcdef';
const TEST_ACCOUNT_SID = 'ACtest0000000000000000000000000000';
const TEST_BASE_URL = 'https://telephony.vaani.ai';

function makeFormRequest(path, formBody = {}, signature = null) {
  return new Promise((resolve, reject) => {
    const payload = querystring.stringify(formBody);
    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(payload)
    };

    if (signature) {
      headers['X-Twilio-Signature'] = signature;
    }

    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method: 'POST',
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), raw: data });
        } catch (_err) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function makeGetRequest(path) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method: 'GET'
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), raw: data });
        } catch (_err) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    req.end();
  });
}

async function runTests() {
  console.log('===========================================================');
  console.log('🧪 Starting Vaani AI Phase 9.1 Telephony Security Tests');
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

  // Preserve original config
  const originalTwilioConfig = { ...config.twilio };

  try {
    const targetPath = '/api/telephony/webhook';
    const fullExpectedUrl = `${TEST_BASE_URL}${targetPath}`;
    const standardParams = {
      CallSid: 'CA1234567890abcdef1234567890abcdef',
      From: '+919876543210',
      To: '+18005550199',
      Direction: 'inbound'
    };

    // Configure test environment variables on config object
    config.twilio.authToken = TEST_AUTH_TOKEN;
    config.twilio.accountSid = TEST_ACCOUNT_SID;
    config.twilio.webhookBaseUrl = TEST_BASE_URL;
    config.twilio.isConfigured = true;

    // ----------------------------------------------------
    // TEST 1: Valid signature accepted (200 OK)
    // ----------------------------------------------------
    console.log('[Test 1] Valid X-Twilio-Signature is verified and accepted');
    const validSignature = twilio.getExpectedTwilioSignature(
      TEST_AUTH_TOKEN,
      fullExpectedUrl,
      standardParams
    );

    const validRes = await makeFormRequest(targetPath, standardParams, validSignature);
    assert(validRes.status === 200, 'Valid signature returns HTTP 200');
    assert(validRes.body?.success === true, 'Response payload contains success: true');

    // ----------------------------------------------------
    // TEST 2: Invalid signature rejected with 403
    // ----------------------------------------------------
    console.log('\n[Test 2] Tampered signature rejected with 403');
    const invalidSignature = 'invalid_tampered_signature_hex_1234567890';
    const invalidRes = await makeFormRequest(targetPath, standardParams, invalidSignature);
    assert(invalidRes.status === 403, 'Tampered signature returns HTTP 403');
    assert(invalidRes.body?.error?.code === 'INVALID_TWILIO_SIGNATURE', 'Error code is INVALID_TWILIO_SIGNATURE');

    // ----------------------------------------------------
    // TEST 3: Missing signature rejected with 403
    // ----------------------------------------------------
    console.log('\n[Test 3] Missing X-Twilio-Signature rejected with 403');
    const missingSigRes = await makeFormRequest(targetPath, standardParams, null);
    assert(missingSigRes.status === 403, 'Missing signature returns HTTP 403');
    assert(missingSigRes.body?.error?.code === 'MISSING_TWILIO_SIGNATURE', 'Error code is MISSING_TWILIO_SIGNATURE');

    // ----------------------------------------------------
    // TEST 4: Missing Twilio credentials fail closed
    // ----------------------------------------------------
    console.log('\n[Test 4] Missing auth token / credentials fails closed with 403');
    config.twilio.authToken = '';
    config.twilio.isConfigured = false;
    const noCredsRes = await makeFormRequest(targetPath, standardParams, validSignature);
    assert(noCredsRes.status === 403, 'Missing credentials returns HTTP 403');
    assert(noCredsRes.body?.error?.code === 'TELEPHONY_NOT_CONFIGURED', 'Error code is TELEPHONY_NOT_CONFIGURED');

    // Restore credentials for subsequent tests
    config.twilio.authToken = TEST_AUTH_TOKEN;
    config.twilio.isConfigured = true;

    // ----------------------------------------------------
    // TEST 5: Missing public webhook URL fails closed
    // ----------------------------------------------------
    console.log('\n[Test 5] Missing TWILIO_WEBHOOK_BASE_URL fails closed with 403');
    config.twilio.webhookBaseUrl = '';
    const noUrlRes = await makeFormRequest(targetPath, standardParams, validSignature);
    assert(noUrlRes.status === 403, 'Missing webhook base URL returns HTTP 403');
    assert(noUrlRes.body?.error?.code === 'TELEPHONY_NOT_CONFIGURED', 'Error code is TELEPHONY_NOT_CONFIGURED');

    // Restore webhookBaseUrl
    config.twilio.webhookBaseUrl = TEST_BASE_URL;

    // ----------------------------------------------------
    // TEST 6: Form-urlencoded parameters are validated
    // ----------------------------------------------------
    console.log('\n[Test 6] Tampered form-urlencoded parameter payload rejected');
    // Generate signature for original parameters
    const paramSignature = twilio.getExpectedTwilioSignature(
      TEST_AUTH_TOKEN,
      fullExpectedUrl,
      standardParams
    );

    // Tamper with the POST body (e.g. caller ID spoofing attempt)
    const tamperedParams = {
      ...standardParams,
      From: '+910000000000'
    };

    const tamperedRes = await makeFormRequest(targetPath, tamperedParams, paramSignature);
    assert(tamperedRes.status === 403, 'Tampered parameters payload returns HTTP 403');
    assert(tamperedRes.body?.error?.code === 'INVALID_TWILIO_SIGNATURE', 'Error code is INVALID_TWILIO_SIGNATURE');

    // ----------------------------------------------------
    // TEST 7: Wrong webhook URL rejected
    // ----------------------------------------------------
    console.log('\n[Test 7] Signature created for wrong URL rejected');
    const wrongUrl = 'https://telephony.vaani.ai/api/telephony/other-endpoint';
    const wrongUrlSignature = twilio.getExpectedTwilioSignature(
      TEST_AUTH_TOKEN,
      wrongUrl,
      standardParams
    );

    const wrongUrlRes = await makeFormRequest(targetPath, standardParams, wrongUrlSignature);
    assert(wrongUrlRes.status === 403, 'Signature created for different URL is rejected');
    assert(wrongUrlRes.body?.error?.code === 'INVALID_TWILIO_SIGNATURE', 'Error code is INVALID_TWILIO_SIGNATURE');

    // ----------------------------------------------------
    // TEST 8: Existing non-telephony APIs remain unaffected
    // ----------------------------------------------------
    console.log('\n[Test 8] Existing non-telephony routes continue working without signature');
    const healthRes = await makeGetRequest('/api/health');
    assert(healthRes.status === 200, 'GET /api/health succeeds with 200');
    assert(healthRes.body?.success === true, 'Health check returns success: true');

    // ----------------------------------------------------
    // TEST 9: No secret appears in error responses
    // ----------------------------------------------------
    console.log('\n[Test 9] No secret or token leaks in response payloads');
    const testResponses = [invalidRes.raw, missingSigRes.raw, noCredsRes.raw, noUrlRes.raw, tamperedRes.raw];
    const containsSecret = testResponses.some(r =>
      r.includes(TEST_AUTH_TOKEN) ||
      r.includes(TEST_ACCOUNT_SID) ||
      r.includes('test_twilio_secret')
    );
    assert(!containsSecret, 'Zero secrets or auth tokens appear in any error response');

    // ----------------------------------------------------
    // TEST 10: Startup succeeds when Twilio integration is unconfigured
    // ----------------------------------------------------
    console.log('\n[Test 10] Default unconfigured state is safe and disabled');
    config.twilio = { ...originalTwilioConfig };
    assert(typeof config.twilio.isConfigured === 'boolean', 'config.twilio.isConfigured is boolean');
    assert(config.twilio.isConfigured === false, 'Default config has isConfigured = false');

    console.log('\n===========================================================');
    console.log(`🎉 ALL ${passed}/${total} PHASE 9.1 TESTS PASSED SUCCESSFULLY!`);
    console.log('===========================================================');

  } finally {
    // Restore original configuration
    config.twilio = originalTwilioConfig;
    server.close();
  }
}

runTests().catch(err => {
  console.error('\n❌ Test suite failed with error:', err);
  process.exit(1);
});
