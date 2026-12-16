const assert = require('assert');
const http = require('http');
const sqlite3 = require('sqlite3');

process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'true';
process.env.JWT_ACCESS_SECRET = 'test-access-dual-ws';
process.env.JWT_REFRESH_SECRET = 'test-refresh-dual-ws';

const { setDatabaseInstance } = require('../src/database');
const { runMigrations } = require('../src/database/migrations');
const { seedDemoAccounts } = require('../src/database/seeds');
const { createApp } = require('../src/server');

function request(server, method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);

    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path,
      method,
      headers
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data || '{}') });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  let server;
  let passed = 0;
  const total = 7;

  try {
    const db = new sqlite3.Database(':memory:');
    setDatabaseInstance(db);
    await runMigrations(db);
    await seedDemoAccounts(db);

    const app = createApp(db);
    server = app.listen(0);

    // 1. Same email in Individual & Institutional workspaces (seeded alex.dual@qubeix.com)
    const indLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'alex.dual@qubeix.com',
      password: 'Password123!',
      loginMode: 'INDIVIDUAL'
    });
    assert.strictEqual(indLogin.status, 200, 'Individual login must succeed');
    assert.strictEqual(indLogin.body.data.user.workspaceType, 'INDIVIDUAL');
    const indToken = indLogin.body.data.accessToken;

    const indProf = await request(server, 'GET', '/api/v1/users/profile', null, indToken);
    assert.strictEqual(indProf.status, 200);
    assert.strictEqual(indProf.body.data.profile.workspaceType, 'INDIVIDUAL', 'GET /users/profile must preserve INDIVIDUAL workspaceType');

    const wsRes = await request(server, 'GET', '/api/v1/auth/workspaces', null, indToken);
    assert.strictEqual(wsRes.status, 200);
    assert.strictEqual(wsRes.body.data.workspaces.length, 2, 'alex.dual must have 2 authorized workspaces');
    const instWs = wsRes.body.data.workspaces.find(w => w.workspaceType === 'INSTITUTIONAL');
    assert(instWs, 'Institutional workspace must be listed');

    const swRes = await request(server, 'POST', '/api/v1/auth/switch-workspace', {
      workspaceUserId: instWs.id
    }, indToken);
    assert.strictEqual(swRes.status, 200);
    assert.strictEqual(swRes.body.data.user.workspaceType, 'INSTITUTIONAL');
    const instToken = swRes.body.data.accessToken;
    console.log('✓ Test 1/7 PASS: Dual account same-email login & workspace switching');
    passed++;

    // 2. Individual registration creates INDIVIDUAL workspace only (never institutional)
    const regInd = await request(server, 'POST', '/api/v1/auth/register', {
      name: 'Sam Solo',
      email: 'sam.solo@example.com',
      password: 'Password123!',
      passwordConfirmation: 'Password123!',
      accountType: 'INDIVIDUAL',
      organizationId: 'demo-org-uuid'
    });
    assert.strictEqual(regInd.status, 201);
    assert.strictEqual(regInd.body.data.user.workspaceType, 'INDIVIDUAL');
    console.log('✓ Test 2/7 PASS: Individual registration ignores institutional orgId');
    passed++;

    // 3. Cross-workspace Quiz & Saved Question isolation
    const createIndQuiz = await request(server, 'POST', '/api/v1/quizzes', {
      title: 'Personal Individual Quiz',
      category: 'General',
      difficulty: 'EASY'
    }, indToken);
    assert.strictEqual(createIndQuiz.status, 201);
    const indQuizId = createIndQuiz.body.data.quiz.id;
    await request(server, 'POST', `/api/v1/quizzes/${indQuizId}/questions`, {
      question_text: 'Sample personal Q?',
      question_type: 'TRUE_FALSE',
      options: [{ option_text: 'True', is_correct: true }, { option_text: 'False', is_correct: false }]
    }, indToken);
    await request(server, 'POST', `/api/v1/quizzes/${indQuizId}/publish`, {}, indToken);

    const discInd = await request(server, 'GET', '/api/v1/quizzes/discover', null, indToken);
    assert(!discInd.body.data.quizzes.some(q => q.title === 'TQM Quality Standards & Six Sigma'), 'Individual workspace must NOT see institutional quizzes');

    const startCross = await request(server, 'POST', '/api/v1/attempts/start', { quizId: indQuizId }, instToken);
    assert.strictEqual(startCross.status, 403, 'Institutional workspace must be blocked from starting Individual quiz');

    // Saved questions separation
    await request(server, 'POST', '/api/v1/saved-questions', {
      questionText: 'Personal Bookmark Q',
      subject: 'Personal'
    }, indToken);
    const savedInst = await request(server, 'GET', '/api/v1/saved-questions', null, instToken);
    assert.strictEqual(savedInst.body.data.savedQuestions.length, 0, 'Personal bookmarks must not appear in Institutional workspace');
    console.log('✓ Test 3/7 PASS: Cross-workspace Quiz & Saved Questions strict isolation');
    passed++;

    // 4. HOD Role: Dedicated monitoring allowed, Quiz Creation blocked
    const hodLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'hod@qubeix.com',
      password: 'Password123!',
      loginMode: 'INSTITUTIONAL'
    });
    assert.strictEqual(hodLogin.status, 200);
    assert.strictEqual(hodLogin.body.data.user.role, 'HOD');
    const hodToken = hodLogin.body.data.accessToken;

    const hodOverview = await request(server, 'GET', '/api/v1/monitoring/hod-overview', null, hodToken);
    assert.strictEqual(hodOverview.status, 200);
    const hodCreateQuiz = await request(server, 'POST', '/api/v1/quizzes', { title: 'Blocked' }, hodToken);
    assert.strictEqual(hodCreateQuiz.status, 403, 'HOD must not create quizzes');
    console.log('✓ Test 4/7 PASS: HOD monitoring access & quiz-creation boundary');
    passed++;

    // 5. SUPPORT Role: Tickets & User Lookup allowed, Quiz/Marks/Platform-Health blocked
    const supLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'support@qubeix.com',
      password: 'Password123!',
      loginMode: 'INSTITUTIONAL'
    });
    assert.strictEqual(supLogin.status, 200);
    assert.strictEqual(supLogin.body.data.user.role, 'SUPPORT');
    const supToken = supLogin.body.data.accessToken;

    const ticketsRes = await request(server, 'GET', '/api/v1/support-tickets', null, supToken);
    assert.strictEqual(ticketsRes.status, 200);
    assert(ticketsRes.body.data.tickets.length >= 1);
    const supCreateQuiz = await request(server, 'POST', '/api/v1/quizzes', { title: 'Blocked' }, supToken);
    assert.strictEqual(supCreateQuiz.status, 403, 'Support must not create quizzes');
    const supHealth = await request(server, 'GET', '/api/v1/monitoring/platform-health', null, supToken);
    assert.strictEqual(supHealth.status, 403, 'Support must not access Super Admin platform health');
    console.log('✓ Test 5/7 PASS: Support helpdesk & strict grading/quiz boundary');
    passed++;

    // 6. Announcements scoping (Individual only sees global, Institutional sees college + global)
    const annInd = await request(server, 'GET', '/api/v1/announcements', null, indToken);
    assert.strictEqual(annInd.status, 200);
    assert(!annInd.body.data.announcements.some(a => a.id === 'ann-welcome-aitm'), 'Individual must not see college announcements');

    const annInst = await request(server, 'GET', '/api/v1/announcements', null, instToken);
    assert.strictEqual(annInst.status, 200);
    assert(annInst.body.data.announcements.some(a => a.id === 'ann-welcome-aitm'), 'Institutional student must see college announcement');
    console.log('✓ Test 6/7 PASS: Announcements scoped by workspace & institution');
    passed++;

    // 7. Super Admin Platform Health
    const adminLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'admin@qubeix.com',
      password: 'Password123!',
      loginMode: 'INSTITUTIONAL'
    });
    const healthRes = await request(server, 'GET', '/api/v1/monitoring/platform-health', null, adminLogin.body.data.accessToken);
    assert.strictEqual(healthRes.status, 200);
    assert(healthRes.body.data.counts.organizations >= 1);
    console.log(`✓ Test 7/7 PASS: Super Admin platform health (${healthRes.body.data.dbLatencyMs}ms)`);
    passed++;

    console.log(`\nALL DUAL WORKSPACE & ROLE TESTS PASSED (${passed}/${total})`);
    process.exit(0);
  } catch (err) {
    console.error('❌ Test failure:', err);
    process.exit(1);
  } finally {
    if (server) server.close();
  }
}

run();
