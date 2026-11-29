const { DatabaseSync } = require('node:sqlite');
const config = require('./src/config/env');
const { DEMO_USER } = require('./src/db/database');
const { TaskService } = require('./src/services/task.service');

const db = new DatabaseSync(config.databasePath);
db.exec('PRAGMA foreign_keys = ON;');

const otherUsersBefore = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE user_id != ?').get(DEMO_USER.id).c;
const demoBefore = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE user_id = ?').get(DEMO_USER.id).c;

const now = new Date();
const yesterdayIso = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
const tomorrowIso = new Date(now.getTime() + 24 * 3600 * 1000).toISOString();
const nextWeekIso = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString();
const nowIso = now.toISOString();

db.exec('BEGIN TRANSACTION;');
try {
  db.prepare('DELETE FROM tasks WHERE user_id = ?').run(DEMO_USER.id);

  const insert = db.prepare(`
    INSERT INTO tasks (id, user_id, title, description, status, priority, due_at, created_at, updated_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insert.run('tsk_demo_1', DEMO_USER.id, 'Finalize Multilingual Model Architecture', 'Evaluate Indic model accuracy across Hindi and Gujarati phonemes.', 'completed', 'high', yesterdayIso, yesterdayIso, nowIso, nowIso);
  insert.run('tsk_demo_2', DEMO_USER.id, 'Prepare Hackathon Demo Slide Deck', 'Structure 3-minute presentation emphasizing voice-first task execution.', 'in_progress', 'high', tomorrowIso, yesterdayIso, nowIso, null);
  insert.run('tsk_demo_3', DEMO_USER.id, 'Submit Initial Project Abstract', 'Complete hackathon registration submission form.', 'pending', 'medium', yesterdayIso, yesterdayIso, nowIso, null);
  insert.run('tsk_demo_4', DEMO_USER.id, 'ગુજરાતી મોડેલ રિવ્યુ', 'ચકાસો કે સ્પીચ સિન્થેસિસ અને ટાસ્ક એક્ઝિક્યુશન બરાબર કામ કરે છે.', 'pending', 'medium', nextWeekIso, nowIso, nowIso, null);

  db.exec('COMMIT;');
  console.log('TRANSACTION_COMMITTED');
} catch (e) {
  db.exec('ROLLBACK;');
  console.error('TRANSACTION_FAILED:', e.message);
  process.exit(1);
}

const otherUsersAfter = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE user_id != ?').get(DEMO_USER.id).c;
const demoTasks = TaskService.getTasks({ userId: DEMO_USER.id });
const stats = TaskService.getTaskStats(DEMO_USER.id);

console.log('RESULTS_START');
console.log(JSON.stringify({
  otherUsersBefore,
  otherUsersAfter,
  demoBefore,
  demoAfterCount: demoTasks.length,
  tasks: demoTasks,
  stats: stats
}, null, 2));
console.log('RESULTS_END');
process.exit(0);
