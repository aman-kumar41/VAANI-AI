/**
 * Live verification script for Phase 11.1
 * Verifies:
 * - Empty / zero-task state (0%)
 * - Create task -> stats update
 * - Complete task -> percentage update
 * - Edit task -> stats refresh
 * - Delete task -> stats refresh
 * - Overdue task detection
 * - Overdue completed task exclusion
 * - AI Assistant progress queries with exact overdue parity across EN, HI, GU
 */

const assert = require('assert');
const { TaskService } = require('./src/services/task.service');
const { AiTaskAssistantService } = require('./src/services/aiTaskAssistant.service');
const { initDatabase, getDb } = require('./src/db/database');

async function runLiveVerification() {
  console.log('=== STARTING PHASE 11.1 LIVE PROGRESS VERIFICATION ===\n');

  initDatabase();
  const db = getDb();
  const testUser = `usr_live_verify_${Date.now()}`;
  const now = new Date().toISOString();

  // Create isolated test user
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(testUser, 'Live Verify User', `${testUser}@example.com`, 'hash', now, now);

  console.log(`[Step 1 & 6] Testing Zero-Task State for ${testUser}:`);
  const initialStats = TaskService.getTaskStats(testUser);
  console.log('  Initial Stats:', initialStats);
  assert.strictEqual(initialStats.total, 0);
  assert.strictEqual(initialStats.completed, 0);
  assert.strictEqual(initialStats.pending, 0);
  assert.strictEqual(initialStats.inProgress, 0);
  assert.strictEqual(initialStats.overdue, 0);
  assert.strictEqual(initialStats.completionPercentage, 0);
  console.log('  ✅ Zero-task state verified.\n');

  console.log('[Step 3] Creating 3 Tasks (2 normal, 1 with past due date):');
  const pastDue = new Date(Date.now() - 3600000).toISOString(); // 1 hour ago
  const futureDue = new Date(Date.now() + 86400000).toISOString(); // 1 day future

  const t1 = TaskService.createTask({ userId: testUser, title: 'Task 1', priority: 'high', dueAt: futureDue });
  const t2 = TaskService.createTask({ userId: testUser, title: 'Task 2', priority: 'medium' });
  const t3 = TaskService.createTask({ userId: testUser, title: 'Overdue Task 3', priority: 'high', dueAt: pastDue });

  const statsAfterCreate = TaskService.getTaskStats(testUser);
  console.log('  Stats after creation:', statsAfterCreate);
  assert.strictEqual(statsAfterCreate.total, 3);
  assert.strictEqual(statsAfterCreate.pending, 3);
  assert.strictEqual(statsAfterCreate.completed, 0);
  assert.strictEqual(statsAfterCreate.overdue, 1);
  assert.strictEqual(statsAfterCreate.completionPercentage, 0);
  console.log('  ✅ Creation and overdue detection verified.\n');

  console.log('[Step 4] Completing Task 1 and checking percentage update:');
  TaskService.updateTask(t1.id, testUser, { status: 'completed' });
  const statsAfterComplete = TaskService.getTaskStats(testUser);
  console.log('  Stats after completing 1 of 3 tasks:', statsAfterComplete);
  assert.strictEqual(statsAfterComplete.completed, 1);
  assert.strictEqual(statsAfterComplete.completionPercentage, 33); // 1 / 3 = 33%
  console.log('  ✅ Completion percentage calculation (33%) verified.\n');

  console.log('[Step 5a] Editing Task 2 (move to in_progress):');
  TaskService.updateTask(t2.id, testUser, { status: 'in_progress', title: 'Task 2 In Progress' });
  const statsAfterEdit = TaskService.getTaskStats(testUser);
  console.log('  Stats after edit:', statsAfterEdit);
  assert.strictEqual(statsAfterEdit.inProgress, 1);
  assert.strictEqual(statsAfterEdit.pending, 1);
  console.log('  ✅ In-progress status update verified.\n');

  console.log('[Step 5b] Completing the Overdue Task (Overdue count should decrease to 0):');
  TaskService.updateTask(t3.id, testUser, { status: 'completed' });
  const statsAfterCompletingOverdue = TaskService.getTaskStats(testUser);
  console.log('  Stats after completing overdue task:', statsAfterCompletingOverdue);
  assert.strictEqual(statsAfterCompletingOverdue.completed, 2);
  assert.strictEqual(statsAfterCompletingOverdue.overdue, 0); // Must be excluded now!
  assert.strictEqual(statsAfterCompletingOverdue.completionPercentage, 67); // 2 of 3 = 67%
  console.log('  ✅ Overdue task completion exclusion verified.\n');

  console.log('[Step 5c] Deleting Task 2 (Total decreases to 2, 2 completed = 100%):');
  TaskService.deleteTask(t2.id, testUser);
  const statsAfterDelete = TaskService.getTaskStats(testUser);
  console.log('  Stats after deleting task:', statsAfterDelete);
  assert.strictEqual(statsAfterDelete.total, 2);
  assert.strictEqual(statsAfterDelete.completed, 2);
  assert.strictEqual(statsAfterDelete.completionPercentage, 100);
  console.log('  ✅ Delete and 100% completion verified.\n');

  console.log('[Step 7 & 8] Verifying AI Assistant Natural Language Responses across 3 Languages:');
  // Add 1 pending overdue task so we test overdue phrase parity in all 3 languages
  TaskService.createTask({ userId: testUser, title: 'Urgent Overdue Task', status: 'pending', dueAt: pastDue });
  const currentStats = TaskService.getTaskStats(testUser);
  console.log('  Current stats for AI tests (Total: 3, Completed: 2, Pending: 1, Overdue: 1):', currentStats);

  // English
  const resEn = await AiTaskAssistantService.processTaskCommand({
    userId: testUser,
    message: 'How much of my task is complete?',
    language: 'en'
  });
  console.log('\n  [English Query]: "How much of my task is complete?"');
  console.log('  Response:', resEn.spokenMessage);
  assert.ok(resEn.spokenMessage.includes('67%'));
  assert.ok(resEn.spokenMessage.includes('2 of 3 completed'));
  assert.ok(resEn.spokenMessage.includes('1 overdue'));

  // Hindi
  const resHi = await AiTaskAssistantService.processTaskCommand({
    userId: testUser,
    message: 'मेरा कितना काम पूरा हुआ है?',
    language: 'hi'
  });
  console.log('\n  [Hindi Query]: "मेरा कितना काम पूरा हुआ है?"');
  console.log('  Response:', resHi.spokenMessage);
  assert.ok(resHi.spokenMessage.includes('67%'));
  assert.ok(resHi.spokenMessage.includes('3 में से 2 पूर्ण'));
  assert.ok(resHi.spokenMessage.includes('1 ओवरड्यू हैं'));

  // Gujarati
  const resGu = await AiTaskAssistantService.processTaskCommand({
    userId: testUser,
    message: 'મારું કેટલું કામ પૂરું થયું છે?',
    language: 'gu'
  });
  console.log('\n  [Gujarati Query]: "મારું કેટલું કામ પૂરું થયું છે?"');
  console.log('  Response:', resGu.spokenMessage);
  assert.ok(resGu.spokenMessage.includes('67%'));
  assert.ok(resGu.spokenMessage.includes('3 માંથી 2 પૂર્ણ'));
  assert.ok(resGu.spokenMessage.includes('1 વિલંબિત છે'));

  console.log('\n=== ALL PHASE 11.1 VERIFICATION STEPS PASSED CLEANLY! ===\n');
}

runLiveVerification().catch(err => {
  console.error('Live verification failed:', err);
  process.exit(1);
});
