const http = require('http');
const app = require('./server');
const { AuthService } = require('./src/services/auth.service');
const { DEMO_USER } = require('./src/db/database');

const PORT = 5088;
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
              body: body ? JSON.parse(body) : null
            });
          } catch {
            resolve({
              statusCode: res.statusCode,
              body: body
            });
          }
        });
      }
    );
    req.on('error', reject);
    if (postData) req.write(JSON.stringify(postData));
    req.end();
  });
}

async function verifyDashboard() {
  await new Promise((resolve) => {
    server = app.listen(PORT, '127.0.0.1', resolve);
  });

  try {
    // 1. Authenticate demo user
    const authRes = await request({
      method: 'POST',
      path: '/api/auth/login'
    }, { email: DEMO_USER.email, password: 'Demo@1234' });

    if (authRes.statusCode !== 200 || !authRes.body?.data?.token) {
      throw new Error('Demo login failed: ' + JSON.stringify(authRes.body));
    }

    const token = authRes.body.data.token;

    // 2. Fetch Tasks Stats via HTTP API
    const statsRes = await request({
      method: 'GET',
      path: '/api/tasks/stats',
      headers: { Authorization: `Bearer ${token}` }
    });

    // 3. Fetch Tasks List via HTTP API
    const tasksRes = await request({
      method: 'GET',
      path: '/api/tasks',
      headers: { Authorization: `Bearer ${token}` }
    });

    console.log('HTTP_STATS_STATUS:', statsRes.statusCode);
    console.log('HTTP_STATS_DATA:', JSON.stringify(statsRes.body.data, null, 2));
    console.log('HTTP_TASKS_STATUS:', tasksRes.statusCode);
    console.log('HTTP_TASKS_COUNT:', tasksRes.body.data.length);
    tasksRes.body.data.forEach((t, i) => {
      console.log(` Task ${i + 1}: "${t.title}" | Status: ${t.status} | Priority: ${t.priority} | Due: ${t.dueAt} | Completed: ${t.completedAt}`);
    });
  } finally {
    if (server) server.close();
  }
}

verifyDashboard().catch((err) => {
  console.error('VERIFICATION_FAILED:', err);
  if (server) server.close();
  process.exit(1);
});
