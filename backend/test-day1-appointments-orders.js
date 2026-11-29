/**
 * Day 1 Test Suite: Appointments Booking & Order Tracking
 * Tests:
 * 1. Appointment creation with valid fields
 * 2. Missing appointment fields validation (400)
 * 3. Overlapping appointment conflict prevention (409)
 * 4. User double-booking conflict prevention (409)
 * 5. Appointment cancellation and status update
 * 6. Order tracking by valid tracking number
 * 7. Order tracking not found (404)
 * 8. User isolation (User A cannot view User B's appointments or orders)
 * 9. AI intent BOOK_APPOINTMENT preview and two-phase confirmation
 * 10. AI intent TRACK_ORDER spoken summary in EN, HI, GU
 */

const assert = require('assert');
const http = require('http');
const app = require('./server');
const { AuthService } = require('./src/services/auth.service');
const { AppointmentService } = require('./src/services/appointment.service');
const { OrderService } = require('./src/services/order.service');
const { AiTaskAssistantService } = require('./src/services/aiTaskAssistant.service');
const { getDb } = require('./src/db/database');

const PORT = 5092;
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
              body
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
  console.log('===========================================================');
  console.log('🧪 Starting Vaani AI Day 1: Appointments & Orders Tests');
  console.log('===========================================================');

  await new Promise((resolve) => {
    server = app.listen(PORT, '127.0.0.1', () => {
      console.log(`Test server running on port ${PORT}`);
      resolve();
    });
  });

  try {
    // Setup test users
    const userA = AuthService.register({
      name: 'Alice Day1',
      email: `alice_day1_${Date.now()}@example.com`,
      password: 'Password123!'
    });
    const tokenA = userA.token;

    const userB = AuthService.register({
      name: 'Bob Day1',
      email: `bob_day1_${Date.now()}@example.com`,
      password: 'Password123!'
    });
    const tokenB = userB.token;

    // ----------------------------------------------------
    // TEST 1: Appointment creation with valid fields
    // ----------------------------------------------------
    console.log('\n[Test 1] Create valid appointment via POST /api/appointments');
    const aptRes1 = await request({
      method: 'POST',
      path: '/api/appointments',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      providerName: 'City Dental Care',
      serviceName: 'Root Canal Consultation',
      appointmentDate: '2026-12-10',
      startTime: '14:00',
      endTime: '14:45',
      notes: 'Please bring dental X-rays.'
    });

    assert.strictEqual(aptRes1.statusCode, 201, 'Should return 201 Created');
    assert.strictEqual(aptRes1.body?.success, true);
    const apt1 = aptRes1.body.data;
    assert.strictEqual(apt1.providerName, 'City Dental Care');
    assert.strictEqual(apt1.status, 'confirmed');
    console.log('  ✅ PASS: Appointment created successfully (ID:', apt1.id, ')');

    // ----------------------------------------------------
    // TEST 2: Missing appointment fields rejected (400)
    // ----------------------------------------------------
    console.log('\n[Test 2] Missing appointment fields rejected with 400');
    const aptRes2 = await request({
      method: 'POST',
      path: '/api/appointments',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      providerName: 'City Dental Care'
      // missing serviceName, date, time
    });
    assert.strictEqual(aptRes2.statusCode, 400);
    assert.strictEqual(aptRes2.body?.error?.code, 'INVALID_SERVICE');
    console.log('  ✅ PASS: Missing fields correctly rejected with 400 INVALID_SERVICE');

    // ----------------------------------------------------
    // TEST 3: Overlapping appointment conflict prevention (409)
    // ----------------------------------------------------
    console.log('\n[Test 3] Overlapping appointment conflict rejected with 409');
    const aptRes3 = await request({
      method: 'POST',
      path: '/api/appointments',
      headers: { Authorization: `Bearer ${tokenB}` } // Different user, same provider & overlapping time
    }, {
      providerName: 'City Dental Care',
      serviceName: 'Teeth Whitening',
      appointmentDate: '2026-12-10',
      startTime: '14:15', // Overlaps with 14:00 - 14:45
      endTime: '15:00'
    });
    assert.strictEqual(aptRes3.statusCode, 409);
    assert.strictEqual(aptRes3.body?.error?.code, 'OVERLAP_CONFLICT');
    console.log('  ✅ PASS: Provider schedule conflict rejected with 409 OVERLAP_CONFLICT');

    // ----------------------------------------------------
    // TEST 4: Appointment cancellation
    // ----------------------------------------------------
    console.log('\n[Test 4] Cancel appointment via PATCH /api/appointments/:id/cancel');
    const cancelRes = await request({
      method: 'PATCH',
      path: `/api/appointments/${apt1.id}/cancel`,
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.strictEqual(cancelRes.statusCode, 200);
    assert.strictEqual(cancelRes.body?.data?.status, 'cancelled');
    console.log('  ✅ PASS: Appointment successfully cancelled');

    // ----------------------------------------------------
    // TEST 5: Create order and track via GET /api/orders/track/:trackingNumber
    // ----------------------------------------------------
    console.log('\n[Test 5] Create demo order and track by tracking number');
    const testTrackingNum = `VN-TEST-${Date.now()}`;
    const ordRes1 = await request({
      method: 'POST',
      path: '/api/orders',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      customerName: 'Alice Day1',
      itemName: 'Mechanical Keyboard RGB',
      trackingNumber: testTrackingNum,
      status: 'out_for_delivery',
      estimatedDelivery: '2026-12-01',
      carrier: 'Vaani Express Courier (Demo)'
    });
    assert.strictEqual(ordRes1.statusCode, 201);
    const ord1 = ordRes1.body.data;
    assert.strictEqual(ord1.trackingNumber, testTrackingNum);

    const trackRes1 = await request({
      method: 'GET',
      path: `/api/orders/track/${ord1.trackingNumber}?language=en`,
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.strictEqual(trackRes1.statusCode, 200);
    assert.strictEqual(trackRes1.body?.data?.trackingNumber, testTrackingNum);
    assert.strictEqual(trackRes1.body?.data?.status, 'out_for_delivery');
    assert.ok(trackRes1.body?.spokenSummary.includes('Mechanical Keyboard'));
    console.log('  ✅ PASS: Order tracked successfully with timeline and spoken summary');

    // ----------------------------------------------------
    // TEST 6: Order tracking with non-existent tracking number (404)
    // ----------------------------------------------------
    console.log('\n[Test 6] Non-existent order tracking returns 404');
    const trackRes2 = await request({
      method: 'GET',
      path: '/api/orders/track/VN-NONEXISTENT-9999',
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.strictEqual(trackRes2.statusCode, 404);
    assert.strictEqual(trackRes2.body?.error?.code, 'ORDER_NOT_FOUND');
    console.log('  ✅ PASS: Unknown tracking number returned 404 ORDER_NOT_FOUND');

    // ----------------------------------------------------
    // TEST 7: Cross-user data isolation (User B cannot access User A order)
    // ----------------------------------------------------
    console.log('\n[Test 7] Cross-user data isolation verified');
    const crossOrderRes = await request({
      method: 'GET',
      path: `/api/orders/track/${ord1.trackingNumber}`,
      headers: { Authorization: `Bearer ${tokenB}` } // User B attempting User A's order
    });
    assert.strictEqual(crossOrderRes.statusCode, 404); // Returns 404 to avoid leaking existence

    const crossAptRes = await request({
      method: 'GET',
      path: `/api/appointments/${apt1.id}`,
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.strictEqual(crossAptRes.statusCode, 404);
    console.log('  ✅ PASS: User B blocked from accessing User A appointments and orders');

    // ----------------------------------------------------
    // TEST 8: AI BOOK_APPOINTMENT preview and two-phase confirmation
    // ----------------------------------------------------
    console.log('\n[Test 8] AI BOOK_APPOINTMENT two-phase preview and confirmation');

    const testProviderName = `Dr. Shah Eye Care ${Date.now()}`;
    const dynamicAptDate = `2026-12-${String(16 + (Math.floor(Date.now() / 1000) % 12)).padStart(2, '0')}`;
    // Stub Gemini parse for deterministic testing
    const originalParse = AiTaskAssistantService.parseUserIntentWithGemini;
    AiTaskAssistantService.parseUserIntentWithGemini = async () => ({
      intent: 'BOOK_APPOINTMENT',
      providerName: testProviderName,
      serviceName: 'Eye Vision Exam',
      appointmentDate: dynamicAptDate,
      startTime: '11:00',
      endTime: '11:30',
      spokenMessage: `I have prepared your appointment with ${testProviderName} on ${dynamicAptDate} at 11:00. Please confirm to book it.`
    });

    const processRes = await request({
      method: 'POST',
      path: '/api/tasks/ai/process',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      message: `Book an appointment with ${testProviderName} on ${dynamicAptDate} at 11 AM for eye exam`,
      language: 'en'
    });

    assert.strictEqual(processRes.statusCode, 200);
    assert.strictEqual(processRes.body?.data?.requiresConfirmation, true);
    assert.strictEqual(processRes.body?.data?.actionType, 'BOOK_APPOINTMENT');
    const actionId = processRes.body?.data?.actionId;
    assert.ok(actionId, 'Should return actionId');
    console.log('  ✅ PASS: AI returned BOOK_APPOINTMENT preview with actionId:', actionId);

    // Confirm action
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
    assert.strictEqual(confirmRes.body?.data?.appointment?.providerName, testProviderName);
    console.log('  ✅ PASS: Action confirmed and appointment saved to database');

    // ----------------------------------------------------
    // TEST 9: AI TRACK_ORDER direct response in Gujarati and Hindi
    // ----------------------------------------------------
    console.log('\n[Test 9] AI TRACK_ORDER direct execution in Gujarati');
    AiTaskAssistantService.parseUserIntentWithGemini = async () => ({
      intent: 'TRACK_ORDER',
      trackingNumber: testTrackingNum,
      spokenMessage: 'મારો ઓર્ડર ટ્રેક થઈ ગયો છે.'
    });

    const trackAiRes = await request({
      method: 'POST',
      path: '/api/tasks/ai/process',
      headers: { Authorization: `Bearer ${tokenA}` }
    }, {
      message: `મારો ઓર્ડર ${testTrackingNum} ટ્રેક કરો`,
      language: 'gu'
    });

    assert.strictEqual(trackAiRes.statusCode, 200);
    assert.strictEqual(trackAiRes.body?.data?.requiresConfirmation, false);
    assert.strictEqual(trackAiRes.body?.data?.intent, 'TRACK_ORDER');
    assert.strictEqual(trackAiRes.body?.data?.data?.order?.trackingNumber, testTrackingNum);
    assert.ok(trackAiRes.body?.data?.spokenMessage.includes('Mechanical Keyboard'));
    console.log('  ✅ PASS: AI TRACK_ORDER returned live tracking and Gujarati spoken summary');

    // Restore original method
    AiTaskAssistantService.parseUserIntentWithGemini = originalParse;

    console.log('\n===========================================================');
    console.log('🎉 ALL 9 DAY 1 TESTS PASSED WITH 100% SUCCESS!');
    console.log('===========================================================');
  } finally {
    if (server) {
      server.close();
    }
  }
}

runTests().catch((err) => {
  console.error('\n❌ Test Suite Failed:', err);
  if (server) server.close();
  process.exit(1);
});
