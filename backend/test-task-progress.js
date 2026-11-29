/**
 * Comprehensive verification test suite for Phase 11.0: Smart Task Progress Tracking
 * Tests:
 * 1. Zero tasks handling (0% without division by zero or NaN)
 * 2. Accurate percentage calculation
 * 3. Overdue task detection using datetime(due_at) < datetime('now')
 * 4. Completed tasks with past due dates are NOT marked overdue
 * 5. Strict user isolation in stats queries
 * 6. AI Assistant TASK_STATS intent with progress queries in English, Hindi, and Gujarati
 */

const assert = require('assert');
const { TaskService } = require('./src/services/task.service');
const { AiTaskAssistantService } = require('./src/services/aiTaskAssistant.service');
const { initDatabase, getDb } = require('./src/db/database');

async function runTests() {
  console.log('=== STARTING PHASE 11.0 SMART TASK PROGRESS TEST SUITE ===\n');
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

  // Ensure DB initialized
  initDatabase();
  const db = getDb();

  const userA = `usr_test_progress_a_${Date.now()}`;
  const userB = `usr_test_progress_b_${Date.now()}`;
  const now = new Date().toISOString();

  // Seed user records to respect foreign keys
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)
  `).run(
    userA, 'User Progress A', `${userA}@test.com`, 'hash', now, now,
    userB, 'User Progress B', `${userB}@test.com`, 'hash', now, now
  );

  // Test 1: Zero tasks returns 0% without division errors
  test('1. Zero tasks returns 0% completion without NaN or division errors', () => {
    const stats = TaskService.getTaskStats(userA);
    assert.strictEqual(stats.total, 0);
    assert.strictEqual(stats.completed, 0);
    assert.strictEqual(stats.pending, 0);
    assert.strictEqual(stats.inProgress, 0);
    assert.strictEqual(stats.overdue, 0);
    assert.strictEqual(stats.completionPercentage, 0);
    assert.strictEqual(Number.isNaN(stats.completionPercentage), false);
  });

  // Test 2: Accurate completion percentage calculation
  test('2. Calculates completion percentage accurately based on actual task statuses', () => {
    // Add 4 tasks for user A: 2 completed, 1 in_progress, 1 pending (50% completion)
    TaskService.createTask({ userId: userA, title: 'Task 1', status: 'completed' });
    TaskService.createTask({ userId: userA, title: 'Task 2', status: 'completed' });
    TaskService.createTask({ userId: userA, title: 'Task 3', status: 'in_progress' });
    TaskService.createTask({ userId: userA, title: 'Task 4', status: 'pending' });

    const stats = TaskService.getTaskStats(userA);
    assert.strictEqual(stats.total, 4);
    assert.strictEqual(stats.completed, 2);
    assert.strictEqual(stats.inProgress, 1);
    assert.strictEqual(stats.pending, 1);
    assert.strictEqual(stats.completionPercentage, 50);
  });

  // Test 3: Overdue task detection using past due_at
  test('3. Detects overdue tasks using datetime(due_at) < datetime("now")', () => {
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(); // 1 day ago
    TaskService.createTask({
      userId: userA,
      title: 'Overdue Pending Task',
      status: 'pending',
      dueAt: pastDate
    });

    const stats = TaskService.getTaskStats(userA);
    assert.strictEqual(stats.total, 5);
    assert.strictEqual(stats.overdue, 1);
  });

  // Test 4: Completed tasks with past due dates are NOT counted as overdue
  test('4. Completed tasks with past due dates are excluded from overdue count', () => {
    const pastDate = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(); // 2 days ago
    TaskService.createTask({
      userId: userA,
      title: 'Old Completed Task',
      status: 'completed',
      dueAt: pastDate
    });

    const stats = TaskService.getTaskStats(userA);
    assert.strictEqual(stats.total, 6);
    assert.strictEqual(stats.completed, 3);
    assert.strictEqual(stats.overdue, 1); // Only the pending one is overdue
    assert.strictEqual(stats.completionPercentage, 50); // 3 of 6 = 50%
  });

  // Test 5: Future due dates are NOT counted as overdue
  test('5. Future due dates are not counted as overdue', () => {
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(); // Tomorrow
    TaskService.createTask({
      userId: userA,
      title: 'Future Task',
      status: 'pending',
      dueAt: futureDate
    });

    const stats = TaskService.getTaskStats(userA);
    assert.strictEqual(stats.total, 7);
    assert.strictEqual(stats.overdue, 1); // Still only 1 overdue
  });

  // Test 6: Strict user isolation
  test('6. User isolation is strictly enforced for task statistics', () => {
    // User B has 1 completed task
    TaskService.createTask({ userId: userB, title: 'User B Task', status: 'completed' });

    const statsB = TaskService.getTaskStats(userB);
    assert.strictEqual(statsB.total, 1);
    assert.strictEqual(statsB.completed, 1);
    assert.strictEqual(statsB.completionPercentage, 100);
    assert.strictEqual(statsB.overdue, 0);

    // User A stats are unchanged
    const statsA = TaskService.getTaskStats(userA);
    assert.strictEqual(statsA.total, 7);
    assert.strictEqual(statsA.completed, 3);
  });

  // Test 7: AI Assistant TASK_STATS handles progress question in English
  await testAsync('7. AI Task Assistant answers progress question deterministically in English', async () => {
    const res = await AiTaskAssistantService.processTaskCommand({
      userId: userA,
      message: 'How much of my task is complete?',
      language: 'en'
    });

    assert.strictEqual(res.intent, 'TASK_STATS');
    assert.ok(res.spokenMessage.includes('completion is 43%') || res.spokenMessage.includes('3 of 7 completed'));
    assert.strictEqual(res.data.stats.total, 7);
    assert.strictEqual(res.data.stats.completionPercentage, 43);
  });

  // Test 8: AI Assistant TASK_STATS handles progress question in Hindi
  await testAsync('8. AI Task Assistant answers progress question deterministically in Hindi', async () => {
    const res = await AiTaskAssistantService.processTaskCommand({
      userId: userA,
      message: 'मेरा कितना काम पूरा हुआ है?',
      language: 'hi'
    });

    assert.strictEqual(res.intent, 'TASK_STATS');
    assert.ok(res.spokenMessage.includes('43%') && res.spokenMessage.includes('पूरा'));
    assert.strictEqual(res.data.stats.total, 7);
  });

  // Test 9: AI Assistant TASK_STATS handles progress question in Gujarati
  await testAsync('9. AI Task Assistant answers progress question deterministically in Gujarati', async () => {
    const res = await AiTaskAssistantService.processTaskCommand({
      userId: userA,
      message: 'મારું કેટલું કામ પૂરું થયું છે?',
      language: 'gu'
    });

    assert.strictEqual(res.intent, 'TASK_STATS');
    assert.ok(res.spokenMessage.includes('43%') && res.spokenMessage.includes('પૂર્ણ'));
    assert.strictEqual(res.data.stats.total, 7);
  });

  console.log(`\n=== ALL TESTS COMPLETED: ${passed}/${total} PASSED ===\n`);
}

runTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
