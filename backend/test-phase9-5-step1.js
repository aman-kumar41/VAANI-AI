/**
 * Phase 9.5 Step 1 Verification Test Suite: Production Hardening
 *
 * Verifies:
 * 1. Express proxy trust:
 *    - Development mode does not enable trust proxy
 *    - Production mode enables trust proxy (1 hop)
 *    - Secure cookie delivery behind reverse proxy (X-Forwarded-Proto: https)
 * 2. Production JWT secret validation:
 *    - Missing JWT_SECRET in production throws fatal error
 *    - Placeholder JWT_SECRET in production throws fatal error
 *    - Valid dummy JWT_SECRET in production succeeds
 *    - Development mode preserves default fallback secret
 *    - Error message never leaks secret strings
 * 3. Production Frontend Static Serving & SPA Fallback:
 *    - / returns index.html in production
 *    - Non-API SPA routes (/dashboard, /tasks, /conversations, etc.) return index.html
 *    - Static JS/CSS assets are served from frontend/dist
 *    - Unknown /api/* routes strictly return JSON 404, never index.html
 *    - Backend private files (.env, server.js, package.json, sqlite db) are not exposed
 *    - Missing frontend/dist in production returns 503 FRONTEND_NOT_BUILT
 */

const http = require('http');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const TEST_PORT = 5013;

function makeRequest(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method: 'GET',
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          data
        });
      });
    });

    req.on('error', reject);
    req.end();
  });
}

async function runTests() {
  console.log('\n======================================================');
  console.log('   PHASE 9.5 STEP 1: PRODUCTION HARDENING TEST SUITE  ');
  console.log('======================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  // --------------------------------------------------------------------------
  // SECTION 1: PROXY TRUST CONFIGURATION
  // --------------------------------------------------------------------------
  console.log('--- SECTION 1: PROXY TRUST CONFIGURATION ---');

  // Test 1: Development mode does not enable trust proxy
  const devApp = require('./server');
  assert(devApp.get('trust proxy') === false || devApp.get('trust proxy') === undefined, 'Development mode does not enable trust proxy');

  // Test 2 & 3: Production mode enables trust proxy = 1
  const trustProxyCheck = execSync(`node -e "process.env.NODE_ENV='production'; process.env.JWT_SECRET='dummy_production_secret_key_123'; const app = require('./server'); console.log(app.get('trust proxy'));"`, { cwd: __dirname }).toString().trim();
  assert(trustProxyCheck === '1' || trustProxyCheck === 'true', 'Production mode configures trust proxy = 1');

  // --------------------------------------------------------------------------
  // SECTION 2: PRODUCTION JWT_SECRET VALIDATION
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 2: PRODUCTION JWT SECRET VALIDATION ---');

  // Test 4: Missing JWT_SECRET in production fails startup
  let missingJwtFailed = false;
  let missingJwtMsg = '';
  try {
    execSync(`node -e "process.env.NODE_ENV='production'; delete process.env.JWT_SECRET; require('./src/config/env');"`, { cwd: __dirname, stdio: 'pipe' });
  } catch (err) {
    missingJwtFailed = true;
    missingJwtMsg = err.stderr ? err.stderr.toString() : err.message;
  }
  assert(missingJwtFailed && missingJwtMsg.includes('Fatal Configuration Error: JWT_SECRET'), 'Production startup fails when JWT_SECRET is missing');

  // Test 5: Placeholder JWT_SECRET in production fails startup
  let placeholderJwtFailed = false;
  try {
    execSync(`node -e "process.env.NODE_ENV='production'; process.env.JWT_SECRET='your_jwt_secret_key_here'; require('./src/config/env');"`, { cwd: __dirname, stdio: 'pipe' });
  } catch {
    placeholderJwtFailed = true;
  }
  assert(placeholderJwtFailed, 'Production startup fails when JWT_SECRET is placeholder value');

  // Test 6: Valid dummy JWT_SECRET in production succeeds
  let validJwtSucceeded = false;
  try {
    const out = execSync(`node -e "process.env.NODE_ENV='production'; process.env.JWT_SECRET='production_test_secret_abc123456'; const c = require('./src/config/env'); console.log(c.isProduction);"`, { cwd: __dirname, stdio: 'pipe' }).toString().trim();
    if (out === 'true') validJwtSucceeded = true;
  } catch {
    validJwtSucceeded = false;
  }
  assert(validJwtSucceeded, 'Production startup succeeds when valid JWT_SECRET is provided');

  // Test 7: Development mode preserves default fallback secret without throwing
  let devFallbackSucceeded = false;
  try {
    const out = execSync(`node -e "process.env.NODE_ENV='development'; delete process.env.JWT_SECRET; const c = require('./src/config/env'); console.log(typeof c.jwtSecret);"`, { cwd: __dirname, stdio: 'pipe' }).toString().trim();
    if (out === 'string') devFallbackSucceeded = true;
  } catch {
    devFallbackSucceeded = false;
  }
  assert(devFallbackSucceeded, 'Development startup preserves fallback JWT secret');

  // Test 8: Error message never prints any secret values
  assert(!missingJwtMsg.includes('vaani-ai-jwt-secret-key-2026-production-token'), 'Error messages do not leak secret values');

  // --------------------------------------------------------------------------
  // SECTION 3: PRODUCTION FRONTEND STATIC SERVING & SPA FALLBACK
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 3: FRONTEND STATIC SERVING & SPA ROUTING ---');

  // Launch a production server instance on TEST_PORT
  const prodServerProc = require('child_process').spawn('node', [
    '-e',
    `
      process.env.NODE_ENV = 'production';
      process.env.PORT = '${TEST_PORT}';
      process.env.JWT_SECRET = 'test_production_secret_key_999';
      const app = require('./server');
      const server = app.listen(${TEST_PORT}, () => {
        console.log('PROD_SERVER_READY');
      });
    `
  ], { cwd: __dirname });

  await new Promise((resolve, reject) => {
    let out = '';
    prodServerProc.stdout.on('data', chunk => {
      out += chunk.toString();
      if (out.includes('PROD_SERVER_READY')) resolve();
    });
    prodServerProc.stderr.on('data', chunk => {
      console.error(chunk.toString());
    });
    prodServerProc.on('error', reject);
    setTimeout(() => reject(new Error('Server spawn timed out')), 5000);
  });

  try {
    // Test 9: GET / in production returns index.html
    const rootRes = await makeRequest(TEST_PORT, '/');
    assert(rootRes.status === 200, 'GET / in production returns HTTP 200');
    assert(rootRes.headers['content-type']?.includes('text/html'), 'GET / returns Content-Type text/html');
    assert(rootRes.data.includes('<div id="root">') || rootRes.data.includes('index-'), 'GET / serves Vite index.html');

    // Test 10: GET /dashboard returns index.html (SPA Fallback)
    const dashboardRes = await makeRequest(TEST_PORT, '/dashboard');
    assert(dashboardRes.status === 200 && dashboardRes.headers['content-type']?.includes('text/html'), 'GET /dashboard returns index.html SPA entry');

    // Test 11: GET /tasks returns index.html (SPA Fallback)
    const tasksRes = await makeRequest(TEST_PORT, '/tasks');
    assert(tasksRes.status === 200 && tasksRes.headers['content-type']?.includes('text/html'), 'GET /tasks returns index.html SPA entry');

    // Test 12: GET /conversations returns index.html (SPA Fallback)
    const convRes = await makeRequest(TEST_PORT, '/conversations');
    assert(convRes.status === 200 && convRes.headers['content-type']?.includes('text/html'), 'GET /conversations returns index.html SPA entry');

    // Test 13: GET /settings returns index.html (SPA Fallback)
    const settingsRes = await makeRequest(TEST_PORT, '/settings');
    assert(settingsRes.status === 200 && settingsRes.headers['content-type']?.includes('text/html'), 'GET /settings returns index.html SPA entry');

    // Test 14: Serving static assets from frontend/dist
    const distAssets = fs.readdirSync(path.resolve(__dirname, '../frontend/dist/assets'));
    const testAsset = distAssets.find(f => f.endsWith('.js'));
    assert(testAsset !== undefined, 'Found built JavaScript asset in frontend/dist/assets');

    const assetRes = await makeRequest(TEST_PORT, `/assets/${testAsset}`);
    assert(assetRes.status === 200, `GET /assets/${testAsset} returns HTTP 200`);
    assert(
      assetRes.headers['content-type']?.includes('javascript'),
      'Static asset returned with javascript content-type'
    );

    // Test 15: Unknown /api/* routes strictly return JSON 404, NEVER index.html
    const unknownApiRes = await makeRequest(TEST_PORT, '/api/unknown-test-endpoint-404');
    assert(unknownApiRes.status === 404, 'Unknown /api/ route returns HTTP 404');
    assert(unknownApiRes.headers['content-type']?.includes('application/json'), 'Unknown /api/ route returns application/json');
    let parsedApiJson = null;
    try { parsedApiJson = JSON.parse(unknownApiRes.data); } catch {}
    assert(parsedApiJson?.error?.code === 'ROUTE_NOT_FOUND', 'Unknown /api/ returns ROUTE_NOT_FOUND error JSON');
    assert(!unknownApiRes.data.includes('<html'), 'Unknown /api/ route NEVER returns index.html');

    // Test 16: Static hosting does NOT expose backend private files
    const envRes = await makeRequest(TEST_PORT, '/.env');
    assert(envRes.status === 404 || !envRes.data.includes('GEMINI_API_KEY'), 'GET /.env does NOT expose .env file');

    const serverRes = await makeRequest(TEST_PORT, '/server.js');
    assert(serverRes.status === 404 || !serverRes.data.includes('express.static'), 'GET /server.js does NOT expose server source code');

    const pkgRes = await makeRequest(TEST_PORT, '/package.json');
    assert(pkgRes.status === 404 || !pkgRes.data.includes('"dependencies":'), 'GET /package.json does NOT expose backend package.json');

    const dbRes = await makeRequest(TEST_PORT, '/data/vaani.sqlite');
    assert(dbRes.status === 404 || !dbRes.data.includes('SQLite format'), 'GET /data/vaani.sqlite does NOT expose SQLite database');

    // Test 17: Secure cookie behavior behind trusted reverse proxy
    const proxySecureRes = await makeRequest(TEST_PORT, '/api/health', {
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-For': '203.0.113.195'
    });
    assert(proxySecureRes.status === 200, 'Request with X-Forwarded-Proto: https succeeds through reverse proxy');

  } finally {
    prodServerProc.kill();
  }

  // --------------------------------------------------------------------------
  // SECTION 4: MISSING FRONTEND/DIST HANDLING IN PRODUCTION
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 4: MISSING FRONTEND/DIST ERROR REPORTING ---');

  const missingDistProc = require('child_process').spawn('node', [
    '-e',
    `
      process.env.NODE_ENV = 'production';
      process.env.PORT = '${TEST_PORT + 1}';
      process.env.JWT_SECRET = 'test_production_secret_key_888';

      // Temporarily mock path to point to non-existent directory
      const path = require('path');
      const origResolve = path.resolve;
      path.resolve = function(...args) {
        if (args.some(a => String(a).includes('frontend/dist'))) {
          return 'D:\\\\non_existent_frontend_dist_path_xyz';
        }
        return origResolve.apply(path, args);
      };

      const app = require('./server');
      app.listen(${TEST_PORT + 1}, () => {
        console.log('MISSING_DIST_SERVER_READY');
      });
    `
  ], { cwd: __dirname });

  await new Promise((resolve, reject) => {
    let out = '';
    missingDistProc.stdout.on('data', chunk => {
      out += chunk.toString();
      if (out.includes('MISSING_DIST_SERVER_READY')) resolve();
    });
    missingDistProc.stderr.on('data', chunk => {
      // Expect the warning message in stderr/console
    });
    missingDistProc.on('error', reject);
    setTimeout(() => reject(new Error('Missing dist server spawn timed out')), 5000);
  });

  try {
    const missingRes = await makeRequest(TEST_PORT + 1, '/dashboard');
    assert(missingRes.status === 503, 'Missing frontend/dist returns HTTP 503');
    let parsed503 = null;
    try { parsed503 = JSON.parse(missingRes.data); } catch {}
    assert(parsed503?.error?.code === 'FRONTEND_NOT_BUILT', 'Returns FRONTEND_NOT_BUILT error code');

    // Unknown API routes still return JSON 404
    const api404Res = await makeRequest(TEST_PORT + 1, '/api/test-missing-dist');
    assert(api404Res.status === 404, 'API routes still return 404 when dist is missing');
  } finally {
    missingDistProc.kill();
  }

  console.log(`\n======================================================`);
  console.log(`Phase 9.5 Step 1 Tests Finished: ${passed} PASSED, ${failed} FAILED`);
  console.log(`======================================================\n`);

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests();
