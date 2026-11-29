/**
 * Phase 13.2 Test Suite: Secure AI Voice Briefing API
 * Tests:
 * 1. Missing authentication (401 UNAUTHORIZED)
 * 2. Missing conversationId (400 MISSING_CONVERSATION_ID)
 * 3. Invalid language (400 INVALID_LANGUAGE)
 * 4. Nonexistent conversation (404 CONVERSATION_NOT_FOUND)
 * 5. Another user's conversation ID (404 CONVERSATION_NOT_FOUND - cross-user leak prevention)
 * 6. Insufficient conversation history (<2 turns, 400 INSUFFICIENT_CONVERSATION_HISTORY)
 * 7. Successful briefing generation with mock/stubbed Gemini response
 * 8. Verification that NO task is created in the database
 */

const http = require('http');
const app = require('./server');
const conversationService = require('./src/services/conversation.service');
const { AuthService } = require('./src/services/auth.service');
const { TaskService } = require('./src/services/task.service');
const { AiBriefingService } = require('./src/services/aiBriefing.service');
const { getDb } = require('./src/db/database');

const PORT = 5087;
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

async function runTests() {
  console.log('--- Starting Vaani AI Phase 13.2 AI Briefing API Tests ---');

  await new Promise((resolve) => {
    server = app.listen(PORT, '127.0.0.1', () => {
      console.log(`Test server running on port ${PORT}`);
      resolve();
    });
  });

  try {
    // Setup test users
    const userA = AuthService.register({
      name: 'Alice Briefing',
      email: `alice_${Date.now()}@example.com`,
      password: 'Password123!',
      preferredLanguage: 'en'
    });
    const tokenA = userA.token;

    const userB = AuthService.register({
      name: 'Bob Briefing',
      email: `bob_${Date.now()}@example.com`,
      password: 'Password123!',
      preferredLanguage: 'en'
    });
    const tokenB = userB.token;

    // Test 1: Missing authentication
    console.log('\n[1] Verify unauthenticated request returns 401');
    const res1 = await request({
      method: 'POST',
      path: '/api/ai/briefing'
    }, { conversationId: 'conv_any' });
    if (res1.statusCode !== 401 || res1.body?.error?.code !== 'UNAUTHORIZED') {
      throw new Error(`Expected 401 UNAUTHORIZED, got ${res1.statusCode} ${JSON.stringify(res1.body)}`);
    }
    console.log('✅ PASS: Missing auth returns 401 UNAUTHORIZED');

    // Test 2: Missing conversationId
    console.log('\n[2] Verify missing conversationId returns 400');
    const res2 = await request({
      method: 'POST',
      path: '/api/ai/briefing',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {});
    if (res2.statusCode !== 400 || res2.body?.error?.code !== 'MISSING_CONVERSATION_ID') {
      throw new Error(`Expected 400 MISSING_CONVERSATION_ID, got ${res2.statusCode} ${JSON.stringify(res2.body)}`);
    }
    console.log('✅ PASS: Missing conversationId returns 400 MISSING_CONVERSATION_ID');

    // Test 3: Invalid language
    console.log('\n[3] Verify invalid language returns 400');
    const res3 = await request({
      method: 'POST',
      path: '/api/ai/briefing',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, { conversationId: 'conv_123', language: 'klingon' });
    if (res3.statusCode !== 400 || res3.body?.error?.code !== 'INVALID_LANGUAGE') {
      throw new Error(`Expected 400 INVALID_LANGUAGE, got ${res3.statusCode} ${JSON.stringify(res3.body)}`);
    }
    console.log('✅ PASS: Invalid language returns 400 INVALID_LANGUAGE');

    // Test 4: Nonexistent conversation
    console.log('\n[4] Verify nonexistent conversation returns 404');
    const res4 = await request({
      method: 'POST',
      path: '/api/ai/briefing',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, { conversationId: 'conv_nonexistent_9999' });
    if (res4.statusCode !== 404 || res4.body?.error?.code !== 'CONVERSATION_NOT_FOUND') {
      throw new Error(`Expected 404 CONVERSATION_NOT_FOUND, got ${res4.statusCode} ${JSON.stringify(res4.body)}`);
    }
    console.log('✅ PASS: Nonexistent conversation returns 404 CONVERSATION_NOT_FOUND');

    // Setup conversation owned by User B
    const convB = conversationService.createConversation({
      userId: userB.user.id,
      title: 'Bob Secret Discussion',
      language: 'en',
      message: 'Hello Bob',
      response: 'Hello Assistant'
    });

    // Test 5: User A attempts to access User B's conversation (Cross-user isolation)
    console.log('\n[5] Verify cross-user conversation access is blocked with 404');
    const res5 = await request({
      method: 'POST',
      path: '/api/ai/briefing',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, { conversationId: convB.id });
    if (res5.statusCode !== 404 || res5.body?.error?.code !== 'CONVERSATION_NOT_FOUND') {
      throw new Error(`Expected 404 CONVERSATION_NOT_FOUND for cross-user attempt, got ${res5.statusCode}`);
    }
    console.log('✅ PASS: Cross-user conversation access blocked with 404');

    // Setup conversation for User A with only 1 turn (insufficient history)
    const convA1 = conversationService.createConversation({
      userId: userA.user.id,
      title: 'Alice Single Turn',
      language: 'en'
    });
    // Add only 1 user message
    conversationService.addMessage({
      conversationId: convA1.id,
      userId: userA.user.id,
      role: 'user',
      content: 'Just one lone message'
    });

    // Test 6: Insufficient conversation history (< 2 turns)
    console.log('\n[6] Verify insufficient history returns 400');
    const res6 = await request({
      method: 'POST',
      path: '/api/ai/briefing',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, { conversationId: convA1.id });
    if (res6.statusCode !== 400 || res6.body?.error?.code !== 'INSUFFICIENT_CONVERSATION_HISTORY') {
      throw new Error(`Expected 400 INSUFFICIENT_CONVERSATION_HISTORY, got ${res6.statusCode} ${JSON.stringify(res6.body)}`);
    }
    console.log('✅ PASS: Insufficient history rejected with 400 INSUFFICIENT_CONVERSATION_HISTORY');

    // Setup full multi-turn conversation for User A
    const convA2 = conversationService.createConversation({
      userId: userA.user.id,
      title: 'Sprint Planning Meeting',
      language: 'en',
      message: 'We need to finish the API documentation by Friday 5 PM.',
      response: 'Understood. Should we also schedule a team review on Monday?'
    });
    conversationService.addMessage({
      conversationId: convA2.id,
      userId: userA.user.id,
      role: 'user',
      content: 'Yes, schedule the team review for Monday morning at 10 AM.'
    });
    conversationService.addMessage({
      conversationId: convA2.id,
      userId: userA.user.id,
      role: 'model',
      content: 'I have noted the documentation deadline and the Monday review meeting.'
    });

    // Record initial task count for User A
    const initialTasksA = TaskService.getTasks({ userId: userA.user.id });
    const initialTaskCount = initialTasksA.length;

    // Test 7: Successful briefing generation
    console.log('\n[7] Verify successful briefing generation');

    // Save original generateBriefing method
    const originalGenerateBriefing = AiBriefingService.generateBriefing;

    // Temporarily spy/stub to test controller contract deterministically without external API quota consumption
    AiBriefingService.generateBriefing = async ({ userId, messages, language }) => {
      return {
        summary: 'Discussion centered on completing the API documentation and team review scheduling.',
        language: language || 'en',
        key_decisions: ['Agreed to hold team review on Monday at 10 AM'],
        action_items: [
          {
            title: 'Complete API documentation',
            description: 'Deadline set for Friday 5 PM',
            priority: 'high',
            due_date: '2026-12-05T17:00:00.000Z',
            confidence: 0.95
          }
        ]
      };
    };

    const res7 = await request({
      method: 'POST',
      path: '/api/ai/briefing',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, { conversationId: convA2.id, language: 'en' });

    if (res7.statusCode !== 200 || !res7.body?.success) {
      throw new Error(`Expected 200 success, got ${res7.statusCode} ${JSON.stringify(res7.body)}`);
    }
    const data = res7.body.data;
    if (data.conversationId !== convA2.id) throw new Error('Mismatched conversationId');
    if (data.language !== 'en') throw new Error('Mismatched language');
    if (data.key_decisions.length !== 1) throw new Error('Key decisions count error');
    if (data.action_items.length !== 1 || data.action_items[0].title !== 'Complete API documentation') {
      throw new Error('Action item extraction error');
    }
    console.log('✅ PASS: Successfully returned structured voice briefing');

    // Test 8: Confirm NO task was created in database
    console.log('\n[8] Verify zero task mutations occurred during briefing');
    const finalTasksA = TaskService.getTasks({ userId: userA.user.id });
    if (finalTasksA.length !== initialTaskCount) {
      throw new Error(`Task count changed! Expected ${initialTaskCount}, found ${finalTasksA.length}`);
    }
    console.log('✅ PASS: Confirmed zero task mutations occurred. Database tasks intact.');

    // Test 9: Gemini Service failure mapping
    console.log('\n[9] Verify AI provider failure mapping');
    AiBriefingService.generateBriefing = async () => {
      const { AiBriefingError } = require('./src/services/aiBriefing.service');
      throw new AiBriefingError('Gemini API rate limit exceeded', 'QUOTA_EXCEEDED', 429);
    };

    const res9 = await request({
      method: 'POST',
      path: '/api/ai/briefing',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, { conversationId: convA2.id });
    if (res9.statusCode !== 429 || res9.body?.error?.code !== 'QUOTA_EXCEEDED') {
      throw new Error(`Expected 429 QUOTA_EXCEEDED, got ${res9.statusCode} ${JSON.stringify(res9.body)}`);
    }
    console.log('✅ PASS: AI provider failure mapped accurately to 429 QUOTA_EXCEEDED');

    // Restore original method
    AiBriefingService.generateBriefing = originalGenerateBriefing;

    console.log('\n======================================================');
    console.log('🎉 ALL PHASE 13.2 SECURE AI BRIEFING API TESTS PASSED!');
    console.log('======================================================');

  } finally {
    if (server) {
      server.close();
    }
  }
}

runTests().catch((err) => {
  console.error('❌ PHASE 13.2 TEST FAILED:', err.message);
  if (server) server.close();
  process.exit(1);
});
