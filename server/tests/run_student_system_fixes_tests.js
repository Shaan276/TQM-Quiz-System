const assert = require('assert');
const http = require('http');
const express = require('express');

process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'true';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-student-fixes';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-student-fixes';

const { setDatabaseInstance, dbGet, dbRun } = require('../src/database');
const { runMigrations } = require('../src/database/migrations');
const { seedDemoAccounts } = require('../src/database/seeds');
const sqlite3 = require('sqlite3');

const authRoutes = require('../src/routes/auth');
const userRoutes = require('../src/routes/users');
const institutionRoutes = require('../src/routes/institutions');
const quizRoutes = require('../src/routes/quizzes');
const attemptRoutes = require('../src/routes/attempts');
const analyticsRoutes = require('../src/routes/analytics');
const mistakeRoutes = require('../src/routes/mistakes');

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/institutions', institutionRoutes);
  app.use('/api/v1/quizzes', quizRoutes);
  app.use('/api/v1/attempts', attemptRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);
  app.use('/api/v1/mistakes', mistakeRoutes);
  app.use((err, req, res, next) => {
    res.status(err.status || 500).json({ success: false, error: { message: err.message } });
  });
  return app;
}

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

    const app = createTestApp();
    server = app.listen(0);

    // Login Super Admin & Student
    const adminLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'admin@qubeix.com',
      password: 'Password123!'
    });
    assert.strictEqual(adminLogin.status, 200, 'Super Admin login failed');
    const adminToken = adminLogin.body.data.accessToken;

    const studentLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'student1@qubeix.com',
      password: 'Password123!'
    });
    assert.strictEqual(studentLogin.status, 200, 'Student login failed');
    const studentToken = studentLogin.body.data.accessToken;

    // 1. College Registration Request -> Super Admin listing -> Approval -> Visible in Colleges
    const reqRes = await request(server, 'POST', '/api/v1/institutions/request-college-registration', {
      collegeName: 'National Institute of Quality Engineering',
      city: 'Pune',
      requesterName: 'Dr. Mehta',
      requesterEmail: 'mehta@niqe.edu',
      requesterRole: 'ADMIN',
      notes: 'Onboarding request'
    });
    assert.strictEqual(reqRes.status, 201, 'College registration request should succeed');
    const requestId = reqRes.body.data.requestId;

    const listReq = await request(server, 'GET', '/api/v1/institutions/college-requests', null, adminToken);
    assert.strictEqual(listReq.status, 200);
    const foundReq = listReq.body.data.requests.find(r => r.id === requestId);
    assert(foundReq && foundReq.status === 'PENDING', 'Newly registered college request must appear as PENDING in Super Admin');

    const approveReq = await request(server, 'POST', `/api/v1/institutions/college-requests/${requestId}/approve`, {
      code: 'NIQE01'
    }, adminToken);
    assert.strictEqual(approveReq.status, 200);

    const collegesRes = await request(server, 'GET', '/api/v1/institutions/colleges', null, adminToken);
    assert.strictEqual(collegesRes.status, 200);
    assert(collegesRes.body.data.colleges.some(c => c.code === 'NIQE01'), 'Approved college must appear in Super Admin colleges list');
    console.log('✓ Test 1/6 PASS: College registration request -> Super Admin listing -> Approval');
    passed++;

    // 2. Points system removed from /api/v1/analytics/student
    const statsRes = await request(server, 'GET', '/api/v1/analytics/student', null, studentToken);
    assert.strictEqual(statsRes.status, 200);
    assert.strictEqual(statsRes.body.data.totalPoints, undefined, 'totalPoints must not be returned');
    assert.strictEqual(statsRes.body.data.selfPacedPoints, undefined, 'selfPacedPoints must not be returned');
    assert.strictEqual(statsRes.body.data.liveBattlePoints, undefined, 'liveBattlePoints must not be returned');
    assert.notStrictEqual(statsRes.body.data.highestScore, undefined, 'highestScore must be present');
    console.log('✓ Test 2/6 PASS: Points removed from student analytics');
    passed++;

    // 3. Institutional identity + immutable studentId
    const profRes = await request(server, 'GET', '/api/v1/users/profile', null, studentToken);
    assert.strictEqual(profRes.status, 200);
    const profile = profRes.body.data.profile;
    assert(profile.organizationName, 'Student profile must include organizationName');
    assert(profile.departmentName, 'Student profile must include departmentName');
    assert.strictEqual(profile.degree, 'B.Tech');
    assert.strictEqual(profile.studentId, 'QUB-2026-001');

    const updRes = await request(server, 'PUT', '/api/v1/users/profile', {
      name: profile.name,
      studentId: 'HACKED-999'
    }, studentToken);
    assert.strictEqual(updRes.status, 403, 'Student must be blocked from overwriting verified studentId');
    const recheck = await request(server, 'GET', '/api/v1/users/profile', null, studentToken);
    assert.strictEqual(recheck.body.data.profile.studentId, 'QUB-2026-001', 'Student must not overwrite verified studentId');
    console.log('✓ Test 3/6 PASS: Institutional identity & verified ID immutability');
    passed++;

    // 4. Verify Practice Arena was removed (QMS-only)
    const pracRes = await request(server, 'GET', '/api/v1/quizzes/practice/questions', null, studentToken);
    assert.notStrictEqual(pracRes.status, 200, 'Practice Arena endpoint must be removed');
    console.log(`✓ Test 4/6 PASS: Practice Arena removed per QMS-only vision (status ${pracRes.status})`);
    passed++;

    // 5. Mistake Notebook unreleased-answer guard + quizTitle filter
    await dbRun(
      `INSERT INTO quizzes (id, creator_id, title, category, difficulty, status, result_visibility)
       VALUES ('q-hidden-res', 'qubeix-teacher1-uuid', 'Hidden Key Midterm', 'TQM', 'MEDIUM', 'PUBLISHED', 'MANUAL')`
    );
    await dbRun(
      `INSERT INTO questions (id, quiz_id, question_text, question_type, marks, sort_order)
       VALUES ('q-item-1', 'q-hidden-res', 'Sample Q', 'MCQ_SINGLE', 1, 1)`
    );
    await dbRun(
      `INSERT INTO quiz_attempts (id, quiz_id, user_id, status)
       VALUES ('att-hidden-1', 'q-hidden-res', ?, 'COMPLETED')`,
      [profile.id]
    );
    await dbRun(
      `INSERT INTO mistake_notebook (id, user_id, quiz_id, attempt_id, question_id, quiz_title, subject, question_text, question_type, user_answer, correct_answer, explanation)
       VALUES ('m-hidden-1', ?, 'q-hidden-res', 'att-hidden-1', 'q-item-1', 'Hidden Key Midterm', 'TQM', 'Sample Q', 'MCQ_SINGLE', 'Wrong', 'Right', 'Secret Explanation')`,
      [profile.id]
    );
    const mRes = await request(server, 'GET', `/api/v1/mistakes?quizTitle=${encodeURIComponent('Hidden Key Midterm')}`, null, studentToken);
    assert.strictEqual(mRes.status, 200);
    assert.strictEqual(mRes.body.data.mistakes.length, 1);
    assert.strictEqual(mRes.body.data.mistakes[0].answersReleased, false);
    assert.strictEqual(mRes.body.data.mistakes[0].correct_answer, null, 'Unreleased quiz must not leak correct_answer in Mistake Notebook');
    console.log('✓ Test 5/6 PASS: Mistake Notebook assessment filter & unreleased-answer guard');
    passed++;

    // 6. Performance measurement on GET /api/v1/quizzes/discover
    const t0 = performance.now();
    const discRes = await request(server, 'GET', '/api/v1/quizzes/discover', null, studentToken);
    const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
    assert.strictEqual(discRes.status, 200);
    assert(elapsedMs < 250, `Expected optimized discover query under 250ms, got ${elapsedMs}ms`);
    console.log(`✓ Test 6/7 PASS: Optimized /api/v1/quizzes/discover completed in ${elapsedMs}ms`);
    passed++;

    // 7. Attempt counting from start (ABANDONED/EXPIRED/IN_PROGRESS) & stateless recovery via quizId
    const teacherRow = await dbGet(`SELECT id FROM users WHERE email = 'teacher1@qubeix.com'`);
    const teacherId = teacherRow.id;
    await dbRun(
      `INSERT INTO quizzes (id, creator_id, title, category, difficulty, status, max_attempts)
       VALUES ('q-limit-1', ?, 'Single Attempt Exam', 'TQM', 'MEDIUM', 'PUBLISHED', 1)`,
      [teacherId]
    );
    await dbRun(
      `INSERT INTO questions (id, quiz_id, question_text, question_type, marks, sort_order)
       VALUES ('q-lim-item-1', 'q-limit-1', '1+1=?', 'MCQ_SINGLE', 2, 1)`
    );
    await dbRun(
      `INSERT INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
       VALUES ('opt-lim-1', 'q-lim-item-1', 'A', '2', 1, 1), ('opt-lim-2', 'q-lim-item-1', 'B', '3', 0, 2)`
    );
    // Simulate an abandoned/expired prior attempt (started, never completed)
    await dbRun(
      `INSERT INTO quiz_attempts (id, quiz_id, user_id, status)
       VALUES ('att-old-abandoned', 'q-limit-1', ?, 'EXPIRED')`,
      [profile.id]
    );
    const blockedStart = await request(server, 'POST', '/api/v1/attempts/start', { quizId: 'q-limit-1' }, studentToken);
    assert.strictEqual(blockedStart.status, 403, 'Started/expired attempt must count toward max_attempts=1');

    // Stateless recovery test: PUT /:id/answers & POST /:id/submit with unknown attemptId + quizId
    await dbRun(
      `INSERT INTO quizzes (id, creator_id, title, category, difficulty, status, max_attempts)
       VALUES ('q-stateless-1', ?, 'Stateless Recovery Quiz', 'TQM', 'EASY', 'PUBLISHED', 3)`,
      [teacherId]
    );
    await dbRun(
      `INSERT INTO questions (id, quiz_id, question_text, question_type, marks, sort_order)
       VALUES ('q-stat-item-1', 'q-stateless-1', 'Capital of TQM?', 'MCQ_SINGLE', 5, 1)`
    );
    await dbRun(
      `INSERT INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
       VALUES ('opt-stat-1', 'q-stat-item-1', 'A', 'Quality', 1, 1), ('opt-stat-2', 'q-stat-item-1', 'B', 'Chaos', 0, 2)`
    );
    const fakeAttemptId = 'att-other-instance-123';
    const putAns = await request(
      server,
      'PUT',
      `/api/v1/attempts/${fakeAttemptId}/answers`,
      { quizId: 'q-stateless-1', answers: [{ questionId: 'q-stat-item-1', answer: 'opt-stat-1', timeSpentSec: 5 }] },
      studentToken
    );
    assert.strictEqual(putAns.status, 200, 'PUT /:id/answers with quizId must auto-recover missing attempt');
    const subRes = await request(
      server,
      'POST',
      `/api/v1/attempts/${fakeAttemptId}/submit`,
      { quizId: 'q-stateless-1' },
      studentToken
    );
    assert.strictEqual(subRes.status, 200, 'POST /:id/submit with quizId must auto-recover & score missing attempt');
    assert.strictEqual(subRes.body.data.score, 5);
    console.log('✓ Test 7/7 PASS: Attempt counting from start & stateless recovery via quizId verified');
    passed++;

    console.log(`\nALL STUDENT & SYSTEM FIX TESTS PASSED (${passed}/${total})`);
    process.exit(0);
  } catch (err) {
    console.error('❌ Test failure:', err);
    process.exit(1);
  } finally {
    if (server) server.close();
  }
}

run();
