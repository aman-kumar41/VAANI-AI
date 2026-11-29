const http = require('http');
const app = require('./server');

const TEST_PORT = 5004;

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

async function runTaskTests() {
  console.log('--- Starting Vaani AI Phase 6 Task Management System Tests ---');
  const server = app.listen(TEST_PORT);

  try {
    const userAEmail = `task_alice_${Date.now()}@example.com`;
    const userBEmail = `task_bob_${Date.now()}@example.com`;
    const password = 'Password@123';

    // 1. Unauthenticated requests return 401
    console.log('\n[1] Verify unauthenticated request returns 401');
    const unauthRes = await makeRequest('GET', '/api/tasks');
    if (unauthRes.status !== 401 || unauthRes.body.error.code !== 'UNAUTHORIZED') {
      throw new Error(`Expected 401 UNAUTHORIZED, got ${unauthRes.status}`);
    }
    console.log('✅ PASS: Unauthenticated access rejected with 401');

    // Register User A
    const regARes = await makeRequest('POST', '/api/auth/register', { name: 'Alice TaskUser', email: userAEmail, password });
    const tokenA = regARes.body.data.token;

    // Register User B
    const regBRes = await makeRequest('POST', '/api/auth/register', { name: 'Bob TaskUser', email: userBEmail, password });
    const tokenB = regBRes.body.data.token;

    // 2. Validate invalid task input (empty title)
    console.log('\n[2] Validate invalid task input (empty title)');
    const emptyTitleRes = await makeRequest('POST', '/api/tasks', { title: '   ', priority: 'medium' }, tokenA);
    if (emptyTitleRes.status !== 400 || emptyTitleRes.body.error.code !== 'EMPTY_TITLE') {
      throw new Error(`Expected 400 EMPTY_TITLE, got ${emptyTitleRes.status}`);
    }
    console.log('✅ PASS: Empty title rejected with 400 EMPTY_TITLE');

    // 3. Validate invalid priority
    console.log('\n[3] Validate invalid priority');
    const badPriorityRes = await makeRequest('POST', '/api/tasks', { title: 'Valid Title', priority: 'super-urgent' }, tokenA);
    if (badPriorityRes.status !== 400 || badPriorityRes.body.error.code !== 'INVALID_PRIORITY') {
      throw new Error(`Expected 400 INVALID_PRIORITY, got ${badPriorityRes.status}`);
    }
    console.log('✅ PASS: Invalid priority rejected with 400 INVALID_PRIORITY');

    // 4. Create task successfully for User A
    console.log('\n[4] Create tasks for User A');
    const taskA1 = await makeRequest('POST', '/api/tasks', {
      title: 'Review Indic Voice Models',
      description: 'Test Hindi and Gujarati ASR model latency benchmarks',
      priority: 'high',
      status: 'pending',
      dueAt: '2026-12-01T17:00:00Z'
    }, tokenA);
    if (taskA1.status !== 201 || !taskA1.body.success) throw new Error(`Task creation failed: ${taskA1.status}`);
    const taskA1Id = taskA1.body.data.id;
    console.log(`✅ PASS: Created User A task 1 (ID: ${taskA1Id}, Priority: ${taskA1.body.data.priority})`);

    const taskA2 = await makeRequest('POST', '/api/tasks', {
      title: 'Setup Customer Briefing Call',
      description: 'Prepare slide deck in English and Hindi',
      priority: 'medium',
      status: 'in_progress'
    }, tokenA);
    const taskA2Id = taskA2.body.data.id;
    console.log(`✅ PASS: Created User A task 2 (ID: ${taskA2Id}, Status: ${taskA2.body.data.status})`);

    // 5. Create task for User B
    console.log('\n[5] Create task for User B');
    const taskB1 = await makeRequest('POST', '/api/tasks', {
      title: 'Bob Private Internal Audit',
      description: 'Audit database tables and encryption',
      priority: 'low',
      status: 'pending'
    }, tokenB);
    const taskB1Id = taskB1.body.data.id;
    console.log(`✅ PASS: Created User B task (ID: ${taskB1Id})`);

    // 6. Verify User A only retrieves their own tasks
    console.log('\n[6] Retrieve only logged-in user tasks');
    const listARes = await makeRequest('GET', '/api/tasks', null, tokenA);
    if (listARes.status !== 200) throw new Error('List tasks failed');
    const userATasks = listARes.body.data;
    if (userATasks.length !== 2) throw new Error(`Expected 2 tasks for User A, got ${userATasks.length}`);
    const hasBobTask = userATasks.some(t => t.id === taskB1Id);
    if (hasBobTask) throw new Error('CRITICAL: User B task leaked into User A task list!');
    console.log('✅ PASS: User A retrieves strictly their own tasks (User B tasks excluded)');

    // 7. Verify User A cannot access User B task details
    console.log('\n[7] User A attempts to view User B task details');
    const breachAccessRes = await makeRequest('GET', `/api/tasks/${taskB1Id}`, null, tokenA);
    if (breachAccessRes.status !== 404) {
      throw new Error(`CRITICAL: User A accessed User B task details! Got status ${breachAccessRes.status}`);
    }
    console.log('✅ PASS: Cross-user task lookup blocked with 404 TASK_NOT_FOUND');

    // 8. Verify User A cannot update User B task
    console.log('\n[8] User A attempts to update User B task');
    const breachUpdateRes = await makeRequest('PATCH', `/api/tasks/${taskB1Id}`, { title: 'Hacked Title' }, tokenA);
    if (breachUpdateRes.status !== 404) {
      throw new Error(`CRITICAL: User A updated User B task! Got status ${breachUpdateRes.status}`);
    }
    console.log('✅ PASS: Cross-user task update blocked with 404');

    // 9. Update task successfully (User A updates task A1)
    console.log('\n[9] User A updates task A1 (status to completed)');
    const updateRes = await makeRequest('PATCH', `/api/tasks/${taskA1Id}`, {
      status: 'completed',
      priority: 'medium'
    }, tokenA);
    if (updateRes.status !== 200 || updateRes.body.data.status !== 'completed' || !updateRes.body.data.completedAt) {
      throw new Error('Task update failed or completedAt timestamp not set');
    }
    console.log(`✅ PASS: Successfully updated task A1 status to completed (completedAt: ${updateRes.body.data.completedAt})`);

    // 10. Verify task statistics endpoint (/api/tasks/stats)
    console.log('\n[10] Verify task statistics endpoint (/api/tasks/stats)');
    const statsRes = await makeRequest('GET', '/api/tasks/stats', null, tokenA);
    if (statsRes.status !== 200) throw new Error('Failed to get task stats');
    const stats = statsRes.body.data;
    if (stats.total !== 2 || stats.completed !== 1 || stats.inProgress !== 1 || stats.pending !== 0) {
      throw new Error(`Stats mismatch: expected total 2, completed 1, in_progress 1, got ${JSON.stringify(stats)}`);
    }
    console.log(`✅ PASS: User A stats match database counts: total=${stats.total}, completed=${stats.completed}, inProgress=${stats.inProgress}, pending=${stats.pending}`);

    // 11. User A attempts to delete User B task -> MUST FAIL
    console.log('\n[11] User A attempts to delete User B task');
    const breachDeleteRes = await makeRequest('DELETE', `/api/tasks/${taskB1Id}`, null, tokenA);
    if (breachDeleteRes.status !== 404) {
      throw new Error(`CRITICAL: User A deleted User B task! Got status ${breachDeleteRes.status}`);
    }
    console.log('✅ PASS: Cross-user task deletion blocked with 404');

    // 12. Verify User B task is still intact
    console.log('\n[12] Verify User B task remains intact');
    const verifyBRes = await makeRequest('GET', `/api/tasks/${taskB1Id}`, null, tokenB);
    if (verifyBRes.status !== 200 || verifyBRes.body.data.id !== taskB1Id) {
      throw new Error('User B task was affected or deleted');
    }
    console.log('✅ PASS: User B task is completely intact');

    // 13. Delete task successfully (User A deletes task A1)
    console.log('\n[13] User A deletes task A1');
    const deleteRes = await makeRequest('DELETE', `/api/tasks/${taskA1Id}`, null, tokenA);
    if (deleteRes.status !== 200 || !deleteRes.body.success) throw new Error('Task deletion failed');
    console.log('✅ PASS: Successfully deleted User A task A1');

    // 14. Verify deleted task returns 404
    console.log('\n[14] Verify deleted task returns 404');
    const verifyDel = await makeRequest('GET', `/api/tasks/${taskA1Id}`, null, tokenA);
    if (verifyDel.status !== 404) throw new Error('Deleted task still accessible');
    console.log('✅ PASS: Deleted task correctly returns 404 TASK_NOT_FOUND');

    console.log('\n======================================================');
    console.log('🎉 ALL PHASE 6 TASK MANAGEMENT TESTS PASSED CLEANLY!');
    console.log('======================================================\n');
  } finally {
    server.close();
  }
}

runTaskTests().catch(err => {
  console.error('\n❌ TASK TEST FAILED:', err.message);
  process.exit(1);
});
