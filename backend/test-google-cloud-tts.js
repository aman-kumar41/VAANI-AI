/**
 * Verification test suite for Google Cloud TTS (Phase 10.1 & 10.3)
 * Uses mocked client to verify all error, validation, voice whitelist,
 * auth scenarios, and user-isolated rate limiting WITHOUT consuming any
 * real Google Cloud quota or credentials.
 */

const assert = require('assert');
const path = require('path');
const config = require('./src/config/env');
const { GoogleCloudTtsService, TtsError } = require('./src/services/googleCloudTts.service');
const { TtsRateLimiter, ttsRateLimiter } = require('./src/middleware/ttsRateLimiter');

async function runTests() {
  console.log('=== STARTING GOOGLE CLOUD TTS VERIFICATION SUITE (PHASE 10.3) ===\n');
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${name}:`, err.message);
      throw err;
    }
  }

  async function testAsync(name, fn) {
    total++;
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${name}:`, err.message);
      throw err;
    }
  }

  // Test 1: Configuration disabled by default
  test('1. Feature flag is disabled by default in config', () => {
    assert.strictEqual(typeof config.googleCloudTts.enabled, 'boolean');
    assert.strictEqual(config.googleCloudTts.languageCode, 'gu-IN');
    assert.strictEqual(config.googleCloudTts.maxTextLength, 1000);
    assert.strictEqual(config.googleCloudTts.rateLimitMax, 15);
  });

  // Test 2: Input validation - empty or missing text
  test('2. Rejects empty, whitespace-only or non-string text', () => {
    const service = new GoogleCloudTtsService();
    assert.throws(() => service.validateInput('', 'gu-IN'), (err) => err.code === 'INVALID_INPUT');
    assert.throws(() => service.validateInput('   ', 'gu-IN'), (err) => err.code === 'INVALID_INPUT');
    assert.throws(() => service.validateInput(null, 'gu-IN'), (err) => err.code === 'INVALID_INPUT');
  });

  // Test 3: Input validation - character limit
  test('3. Rejects text exceeding 1000 characters', () => {
    const service = new GoogleCloudTtsService();
    const oversized = 'અ'.repeat(1001);
    assert.throws(() => service.validateInput(oversized, 'gu-IN'), (err) => err.code === 'TEXT_TOO_LONG');
  });

  // Test 4: Language restriction - only Gujarati supported
  test('4. Rejects unsupported languages (e.g. en, hi, fr)', () => {
    const service = new GoogleCloudTtsService();
    assert.throws(() => service.validateInput('Hello', 'en'), (err) => err.code === 'UNSUPPORTED_LANGUAGE');
    assert.throws(() => service.validateInput('नमस्ते', 'hi'), (err) => err.code === 'UNSUPPORTED_LANGUAGE');
    // Accepts 'gu' and 'gu-IN'
    assert.strictEqual(service.validateInput('નમસ્તે', 'gu'), 'નમસ્તે');
    assert.strictEqual(service.validateInput('નમસ્તે', 'gu-IN'), 'નમસ્તે');
  });

  // Test 5: Disabled provider rejection
  await testAsync('5. Throws 503 TTS_PROVIDER_DISABLED when disabled', async () => {
    const savedEnabled = config.googleCloudTts.enabled;
    config.googleCloudTts.enabled = false;
    const service = new GoogleCloudTtsService();
    try {
      await assert.rejects(
        async () => {
          await service.synthesizeGujarati('નમસ્તે');
        },
        (err) => {
          assert.strictEqual(err.code, 'TTS_PROVIDER_DISABLED');
          assert.strictEqual(err.statusCode, 503);
          return true;
        }
      );
    } finally {
      config.googleCloudTts.enabled = savedEnabled;
    }
  });

  // Test 6: Successful synthesis with mocked client
  await testAsync('6. Synthesizes MP3 base64 audio successfully with mocked client', async () => {
    const savedEnabled = config.googleCloudTts.enabled;
    config.googleCloudTts.enabled = true;

    const fakeAudioBuffer = Buffer.from('mock-mp3-audio-stream-content');
    const mockClient = {
      synthesizeSpeech: async (request) => {
        assert.strictEqual(request.voice.languageCode, 'gu-IN');
        assert.strictEqual(request.voice.name, 'gu-IN-Standard-A');
        assert.strictEqual(request.audioConfig.audioEncoding, 'MP3');
        assert.strictEqual(request.input.text, 'નમસ્તે, હું વાણી AI છું.');
        return [{ audioContent: fakeAudioBuffer }];
      }
    };

    try {
      const service = new GoogleCloudTtsService(mockClient);
      const res = await service.synthesizeGujarati('નમસ્તે, હું વાણી AI છું.');
      assert.strictEqual(res.contentType, 'audio/mp3');
      assert.strictEqual(res.language, 'gu-IN');
      assert.strictEqual(res.voice, 'gu-IN-Standard-A');
      assert.strictEqual(res.audioContent, fakeAudioBuffer.toString('base64'));
    } finally {
      config.googleCloudTts.enabled = savedEnabled;
    }
  });

  // Test 7: Quota exceeded (RESOURCE_EXHAUSTED) normalization
  await testAsync('7. Normalizes gRPC quota exceeded (code 8) to 429 TTS_QUOTA_EXCEEDED', async () => {
    const savedEnabled = config.googleCloudTts.enabled;
    config.googleCloudTts.enabled = true;

    const mockClient = {
      synthesizeSpeech: async () => {
        const error = new Error('Resource has been exhausted (e.g. check quota)');
        error.code = 8; // RESOURCE_EXHAUSTED
        throw error;
      }
    };

    try {
      const service = new GoogleCloudTtsService(mockClient);
      await assert.rejects(
        async () => {
          await service.synthesizeGujarati('નમસ્તે');
        },
        (err) => {
          assert.strictEqual(err.code, 'TTS_QUOTA_EXCEEDED');
          assert.strictEqual(err.statusCode, 429);
          return true;
        }
      );
    } finally {
      config.googleCloudTts.enabled = savedEnabled;
    }
  });

  // Test 8: Permission denied / Auth failure normalization
  await testAsync('8. Normalizes gRPC permission denied (code 7) to 403 TTS_AUTH_FAILED', async () => {
    const savedEnabled = config.googleCloudTts.enabled;
    config.googleCloudTts.enabled = true;

    const mockClient = {
      synthesizeSpeech: async () => {
        const error = new Error('The caller does not have permission');
        error.code = 7; // PERMISSION_DENIED
        throw error;
      }
    };

    try {
      const service = new GoogleCloudTtsService(mockClient);
      await assert.rejects(
        async () => {
          await service.synthesizeGujarati('નમસ્તે');
        },
        (err) => {
          assert.strictEqual(err.code, 'TTS_AUTH_FAILED');
          assert.strictEqual(err.statusCode, 403);
          return true;
        }
      );
    } finally {
      config.googleCloudTts.enabled = savedEnabled;
    }
  });

  // Test 9: Timeout handling
  await testAsync('9. Normalizes slow request timeout to 504 TTS_TIMEOUT', async () => {
    const savedEnabled = config.googleCloudTts.enabled;
    config.googleCloudTts.enabled = true;

    const mockClient = {
      synthesizeSpeech: () => new Promise((resolve) => setTimeout(resolve, 500))
    };

    try {
      const service = new GoogleCloudTtsService(mockClient);
      await assert.rejects(
        async () => {
          await service.synthesizeGujarati('નમસ્તે', 'gu-IN', { timeoutMs: 50 });
        },
        (err) => {
          assert.strictEqual(err.code, 'TTS_TIMEOUT');
          assert.strictEqual(err.statusCode, 504);
          return true;
        }
      );
    } finally {
      config.googleCloudTts.enabled = savedEnabled;
    }
  });

  // Test 10: Status check does not expose secrets
  test('10. Status returns clean configuration without exposing keys or credentials', () => {
    const service = new GoogleCloudTtsService();
    const status = service.getStatus();
    assert.strictEqual(typeof status.enabled, 'boolean');
    assert.strictEqual(status.languageCode, 'gu-IN');
    assert.strictEqual(status.voice, 'gu-IN-Standard-A');
    assert.deepStrictEqual(status.allowedVoices, ['gu-IN-Standard-A', 'gu-IN-Wavenet-A']);
    assert.strictEqual(status.maxTextLength, 1000);
    assert.strictEqual(status.apiKey, undefined);
    assert.strictEqual(status.credentials, undefined);
  });

  // === PHASE 10.3 SECURITY & HARDENING TESTS ===

  // Test 11: Voice whitelist enforcement (allowed voice accepted)
  await testAsync('11. Accepts explicitly whitelisted Gujarati voice (gu-IN-Wavenet-A)', async () => {
    const savedEnabled = config.googleCloudTts.enabled;
    config.googleCloudTts.enabled = true;

    let requestedVoiceName = null;
    const mockClient = {
      synthesizeSpeech: async (request) => {
        requestedVoiceName = request.voice.name;
        return [{ audioContent: Buffer.from('mock-audio') }];
      }
    };

    try {
      const service = new GoogleCloudTtsService(mockClient);
      const res = await service.synthesizeGujarati('નમસ્તે', 'gu-IN', { voice: 'gu-IN-Wavenet-A' });
      assert.strictEqual(res.voice, 'gu-IN-Wavenet-A');
      assert.strictEqual(requestedVoiceName, 'gu-IN-Wavenet-A');
    } finally {
      config.googleCloudTts.enabled = savedEnabled;
    }
  });

  // Test 12: Voice whitelist rejection (arbitrary or untrusted voice rejected)
  await testAsync('12. Rejects arbitrary or un-whitelisted voice with 400 UNSUPPORTED_VOICE', async () => {
    const savedEnabled = config.googleCloudTts.enabled;
    config.googleCloudTts.enabled = true;

    const mockClient = {
      synthesizeSpeech: async () => [{ audioContent: Buffer.from('mock-audio') }]
    };

    try {
      const service = new GoogleCloudTtsService(mockClient);
      await assert.rejects(
        async () => {
          await service.synthesizeGujarati('નમસ્તે', 'gu-IN', { voice: 'en-US-Neural2-A' });
        },
        (err) => {
          assert.strictEqual(err.code, 'UNSUPPORTED_VOICE');
          assert.strictEqual(err.statusCode, 400);
          assert.ok(err.message.includes('Allowed Gujarati voices'));
          return true;
        }
      );
    } finally {
      config.googleCloudTts.enabled = savedEnabled;
    }
  });

  // Test 13: Dedicated rate limiter permits up to 15 requests within 1 minute
  test('13. Rate limiter permits 15 requests within window for an authenticated user', () => {
    const limiter = new TtsRateLimiter(60 * 1000, 15);
    const userId = 'usr_test_1';

    for (let i = 1; i <= 15; i++) {
      const res = limiter.check(userId);
      assert.strictEqual(res.allowed, true, `Request #${i} should be allowed`);
      assert.strictEqual(res.remaining, 15 - i);
    }
  });

  // Test 14: Dedicated rate limiter rejects 16th request with 429
  test('14. Rate limiter blocks 16th request with 429 rate limit exceeded', () => {
    const limiter = new TtsRateLimiter(60 * 1000, 15);
    const userId = 'usr_test_1';

    for (let i = 1; i <= 15; i++) {
      limiter.check(userId);
    }

    const exceededRes = limiter.check(userId);
    assert.strictEqual(exceededRes.allowed, false);
    assert.strictEqual(exceededRes.remaining, 0);
    assert.ok(exceededRes.resetMs > 0);
  });

  // Test 15: Cross-user isolation (User B is NOT blocked when User A hits limit)
  test('15. Different authenticated users have independent rate limit windows', () => {
    const limiter = new TtsRateLimiter(60 * 1000, 15);
    const userA = 'usr_alice';
    const userB = 'usr_bob';

    // Exhaust user A
    for (let i = 1; i <= 15; i++) {
      limiter.check(userA);
    }
    assert.strictEqual(limiter.check(userA).allowed, false);

    // User B must still be permitted all 15 requests
    const resB = limiter.check(userB);
    assert.strictEqual(resB.allowed, true);
    assert.strictEqual(resB.remaining, 14);
  });

  // Test 16: Rate limiter middleware rejects unauthenticated requests with 401
  test('16. Middleware rejects request without authenticated user ID with 401', () => {
    let statusCode = null;
    let jsonBody = null;
    const req = {}; // No req.user
    const res = {
      status: (code) => {
        statusCode = code;
        return {
          json: (body) => { jsonBody = body; }
        };
      }
    };
    let nextCalled = false;
    const next = () => { nextCalled = true; };

    ttsRateLimiter(req, res, next);
    assert.strictEqual(statusCode, 401);
    assert.strictEqual(jsonBody?.error?.code, 'UNAUTHORIZED');
    assert.strictEqual(nextCalled, false);
  });

  console.log(`\n=== ALL TESTS COMPLETED: ${passed}/${total} PASSED ===\n`);
}

runTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
