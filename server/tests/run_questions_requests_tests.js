const assert = require('assert');
const http = require('http');
const express = require('express');
const sqlite3 = require('sqlite3');

process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'true';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-req';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-req';

const { setDatabaseInstance, dbGet, dbRun } = require('../src/database');
const { runMigrations } = require('../src/database/migrations');
const { seedDemoAccounts } = require('../src/database/seeds');

const authRoutes = require('../src/routes/auth');
const userRoutes = require('../src/routes/users');
const notificationRoutes = require('../src/routes/notifications');
const requestRoutes = require('../src/routes/requests');

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/requests', requestRoutes);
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

    const req = http.request({ hostname: '127.0.0.1', port: addr.port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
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

    // Login student1, student2, teacher1, hod (now TEACHER with isHOD)
    const s1Login = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'student1@qubeix.com', password: 'Password123!', workspaceType: 'INSTITUTIONAL', organizationId: 'demo-org-uuid'
    });
    const s1Token = s1Login.body.data.accessToken;
    const s1User = s1Login.body.data.user;

    const s2Login = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'student2@qubeix.com', password: 'Password123!', workspaceType: 'INSTITUTIONAL'
    });
    const s2Token = s2Login.body.data.accessToken;

    const t1Login = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'teacher1@qubeix.com', password: 'Password123!', workspaceType: 'INSTITUTIONAL', organizationId: 'demo-org-uuid'
    });
    const t1Token = t1Login.body.data.accessToken;

    const hodLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'hod@qubeix.com', password: 'Password123!', workspaceType: 'INSTITUTIONAL', organizationId: 'demo-org-uuid'
    });
    const hodToken = hodLogin.body.data.accessToken;
    const hodUser = hodLogin.body.data.user;

    // 1. Student profile lock (name & studentId locked; avatarUrl allowed)
    const blockName = await request(server, 'PUT', '/api/v1/users/profile', {
      name: 'Hacked Student Name', avatarUrl: 'https://example.com/pic.png'
    }, s1Token);
    assert.strictEqual(blockName.status, 403, 'Student must not be able to change name');

    const blockSid = await request(server, 'PUT', '/api/v1/users/profile', {
      name: s1User.name, studentId: 'FAKE-ID-999'
    }, s1Token);
    assert.strictEqual(blockSid.status, 403, 'Student must not be able to change institutional studentId');

    const allowAvatar = await request(server, 'PUT', '/api/v1/users/profile', {
      name: s1User.name, avatarUrl: 'https://example.com/new-avatar.png'
    }, s1Token);
    assert.strictEqual(allowAvatar.status, 200);
    assert.strictEqual(allowAvatar.body.data.profile.avatarUrl, 'https://example.com/new-avatar.png');
    console.log('✓ Test 1/7 PASS: Student name & studentId locked; avatar update allowed');
    passed++;

    // 2. Unified Notifications (announcements merged + broadcast)
    const notifRes = await request(server, 'GET', '/api/v1/notifications', null, s1Token);
    assert.strictEqual(notifRes.status, 200);
    assert(notifRes.body.data.notifications.some(n => n.isAnnouncement && n.title.includes('Midterm Assessment Schedule')),
      'Merged announcements must appear in notifications');
    const bRes = await request(server, 'POST', '/api/v1/notifications/broadcast', {
      title: 'Exam Hall Update', message: 'Room 204 assigned.', audienceRole: 'STUDENT'
    }, hodToken);
    assert.strictEqual(bRes.status, 201);
    console.log('✓ Test 2/7 PASS: Unified notifications include merged announcements & HOD broadcast');
    passed++;

    // 3. Meta endpoint never exposes answer keys + 4 Request Types submission
    const metaInit = await request(server, 'GET', '/api/v1/requests/meta', null, s1Token);
    assert.strictEqual(metaInit.status, 200);
    assert(metaInit.body.data.assessments.length > 0);
    const demoQuizId = metaInit.body.data.assessments[0].id;
    const metaRes = await request(server, 'GET', `/api/v1/requests/meta?quizId=${encodeURIComponent(demoQuizId)}`, null, s1Token);
    assert.strictEqual(metaRes.status, 200);
    assert(metaRes.body.data.questions.length > 0);
    assert.strictEqual(metaRes.body.data.questions[0].options[0].is_correct, undefined, 'Answer keys must never be exposed');

    const qId = metaRes.body.data.questions[0].id;
    const reqClar = await request(server, 'POST', '/api/v1/requests', {
      requestType: 'QUESTION_CLARIFICATION',
      quizId: demoQuizId,
      questionId: qId,
      description: 'Why is option A preferred over B?'
    }, s1Token);
    assert.strictEqual(reqClar.status, 201);
    const clarId = reqClar.body.data.id;

    const reqOther = await request(server, 'POST', '/api/v1/requests', {
      requestType: 'OTHER_ACADEMIC',
      title: 'Re-evaluation request for Q5',
      issueCategory: 'Re-evaluation request',
      description: 'Please re-check short answer grading.'
    }, s1Token);
    assert.strictEqual(reqOther.status, 201);
    console.log('✓ Test 3/7 PASS: Safe meta & Clarification + Other Academic requests created');
    passed++;

    // 4. Duplicate Question Reports grouped cleanly
    const rep1 = await request(server, 'POST', '/api/v1/requests', {
      requestType: 'REPORT_QUESTION',
      quizId: demoQuizId,
      questionId: qId,
      issueCategory: 'Ambiguous wording',
      description: 'Question phrasing is unclear.'
    }, s1Token);
    const rep2 = await request(server, 'POST', '/api/v1/requests', {
      requestType: 'REPORT_QUESTION',
      quizId: demoQuizId,
      questionId: qId,
      issueCategory: 'Ambiguous wording',
      description: 'Second student also finds wording ambiguous.'
    }, s2Token);
    assert.strictEqual(rep1.status, 201);
    assert.strictEqual(rep2.status, 201);

    const tDash = await request(server, 'GET', '/api/v1/requests/teacher', null, t1Token);
    assert.strictEqual(tDash.status, 200);
    const grp = tDash.body.data.reportedQuestionGroups.find(g => g.question_id === qId);
    assert(grp && grp.reportCount === 2, 'Duplicate reports on same question + category must group with count 2');
    console.log('✓ Test 4/7 PASS: Duplicate question reports grouped with reportCount=2');
    passed++;

    // 5. Aggregated Topic Explanation Requests + Common Clarification Publish
    const top1 = await request(server, 'POST', '/api/v1/requests', {
      requestType: 'TOPIC_EXPLANATION',
      subject: 'Total Quality Management',
      topic: 'Six Sigma DMAIC',
      quizId: demoQuizId,
      description: 'Need practical examples of DMAIC stages.'
    }, s1Token);
    const top2 = await request(server, 'POST', '/api/v1/requests', {
      requestType: 'TOPIC_EXPLANATION',
      subject: 'Total Quality Management',
      topic: 'Six Sigma DMAIC',
      quizId: demoQuizId,
      description: 'Struggling with Measure vs Analyze.'
    }, s2Token);
    assert.strictEqual(top1.status, 201);
    assert.strictEqual(top2.status, 201);

    const pubRes = await request(server, 'POST', '/api/v1/requests/topics/publish-clarification', {
      subject: 'Total Quality Management',
      topic: 'Six Sigma DMAIC',
      explanation: 'Define -> Measure -> Analyze -> Improve -> Control walkthrough posted.',
      markAddressed: true
    }, t1Token);
    assert.strictEqual(pubRes.status, 200);
    assert(pubRes.body.data.updatedCount >= 1);
    console.log('✓ Test 5/7 PASS: Topic explanation aggregation & common clarification published');
    passed++;

    // 6. Full 6-status lifecycle, conversation, reopen & cross-student isolation
    const rRev = await request(server, 'PATCH', `/api/v1/requests/${clarId}/status`, { status: 'UNDER_REVIEW' }, t1Token);
    assert.strictEqual(rRev.status, 200);
    const tReply = await request(server, 'POST', `/api/v1/requests/${clarId}/messages`, { message: 'Option A aligns with Deming Point 1.' }, t1Token);
    assert.strictEqual(tReply.status, 201);
    assert.strictEqual(tReply.body.data.status, 'RESPONDED');
    const rRes = await request(server, 'PATCH', `/api/v1/requests/${clarId}/status`, { status: 'RESOLVED' }, t1Token);
    assert.strictEqual(rRes.status, 200);

    // Cross-student isolation: student2 cannot read student1's request
    const s2Read = await request(server, 'GET', `/api/v1/requests/${clarId}`, null, s2Token);
    assert.strictEqual(s2Read.status, 403, 'Student must not access another student private request');
    console.log('✓ Test 6/7 PASS: Status lifecycle, teacher reply, resolve & cross-student isolation');
    passed++;

    // 7. HOD privileges inside Teacher role
    assert.strictEqual(hodUser.role, 'TEACHER', 'HOD authentication role must remain TEACHER');
    assert.strictEqual(hodUser.isHOD, true, 'HOD user must have isHOD=true');
    const hodDash = await request(server, 'GET', '/api/v1/requests/teacher?departmentScope=true', null, hodToken);
    assert.strictEqual(hodDash.status, 200);
    assert(hodDash.body.data.requests.length > 0, 'HOD teacher with departmentScope=true must see department requests');
    console.log('✓ Test 7/7 PASS: HOD privileges inside Teacher role & department-scoped oversight');
    passed++;

    console.log(`\nALL QUESTIONS & REQUESTS TESTS PASSED (${passed}/${total})`);
    process.exit(0);
  } catch (err) {
    console.error('❌ Test failure:', err);
    process.exit(1);
  } finally {
    if (server) server.close();
  }
}

run();
