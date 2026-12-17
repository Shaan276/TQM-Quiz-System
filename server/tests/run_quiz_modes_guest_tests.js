const assert = require('assert');
const http = require('http');
const express = require('express');
const sqlite3 = require('sqlite3');

process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'true';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-modes';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-modes';

const { setDatabaseInstance } = require('../src/database');
const { runMigrations } = require('../src/database/migrations');
const { seedDemoAccounts } = require('../src/database/seeds');

const authRoutes = require('../src/routes/auth');
const quizRoutes = require('../src/routes/quizzes');
const attemptRoutes = require('../src/routes/attempts');
const liveSessionRoutes = require('../src/routes/liveSessions');

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/quizzes', quizRoutes);
  app.use('/api/v1/attempts', attemptRoutes);
  app.use('/api/v1/live-sessions', liveSessionRoutes);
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
  const total = 4;

  try {
    const db = new sqlite3.Database(':memory:');
    setDatabaseInstance(db);
    await runMigrations(db);
    await seedDemoAccounts(db);

    const app = createTestApp();
    server = app.listen(0);

    // Login teacher1 (INDIVIDUAL or INSTITUTIONAL) & individual student
    const tLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'individual@qubeix.com', password: 'Password123!', workspaceType: 'INDIVIDUAL'
    });
    const tToken = tLogin.body.data.accessToken;

    // 1. Create quiz with delivery_mode, media_url, and 3 SHORT_ANSWER grading modes
    const createRes = await request(server, 'POST', '/api/v1/quizzes', {
      title: 'Modes & Images Test Quiz',
      category: 'Quality',
      delivery_mode: 'TIMED_TEACHER_PACED',
      questions: [
        {
          question_text: 'Explain PDCA in your own words.',
          question_type: 'SHORT_ANSWER',
          marks: 4,
          media_url: 'https://example.com/pdca-diagram.png',
          settings: { short_answer_mode: 'MANUAL' },
          answers: [{ expected_answer: 'Plan Do Check Act cycle' }]
        },
        {
          question_text: 'Abbreviation for Total Quality Management?',
          question_type: 'SHORT_ANSWER',
          marks: 2,
          settings: { short_answer_mode: 'VARIANTS' },
          answers: [{ expected_answer: 'TQM | Total Quality Management' }]
        },
        {
          question_text: 'List both Deming and Kaizen.',
          question_type: 'SHORT_ANSWER',
          marks: 2,
          settings: { short_answer_mode: 'KEYWORDS' },
          answers: [{ expected_answer: 'Deming, Kaizen' }]
        }
      ]
    }, tToken);
    assert.strictEqual(createRes.status, 201);
    const quizId = createRes.body.data.quiz?.id || createRes.body.data.quizId || createRes.body.data.id;

    const getRes = await request(server, 'GET', `/api/v1/quizzes/${quizId}`, null, tToken);
    assert.strictEqual(getRes.status, 200);
    assert.strictEqual(getRes.body.data.quiz.delivery_mode, 'TIMED_TEACHER_PACED');
    const fetchedQs = getRes.body.data.questions || getRes.body.data.quiz.questions || [];
    assert.strictEqual(fetchedQs[0].media_url, 'https://example.com/pdca-diagram.png');
    console.log('✓ Test 1/4 PASS: delivery_mode & question media_url persist on quizzes');
    passed++;

    // Publish quiz
    const pubRes = await request(server, 'POST', `/api/v1/quizzes/${quizId}/publish`, {}, tToken);
    assert.strictEqual(pubRes.status, 200);

    // 2. Test delivery_mode update to TIMED_SELF_PACED
    const updRes = await request(server, 'PUT', `/api/v1/quizzes/${quizId}`, {
      delivery_mode: 'TIMED_SELF_PACED'
    }, tToken);
    assert.strictEqual(updRes.status, 200);
    const getUpdated = await request(server, 'GET', `/api/v1/quizzes/${quizId}`, null, tToken);
    assert.strictEqual(getUpdated.body.data.quiz.delivery_mode, 'TIMED_SELF_PACED');
    console.log('✓ Test 2/4 PASS: Quiz delivery_mode updates cleanly');
    passed++;

    // 3. Test SHORT_ANSWER modes (MANUAL -> PENDING_REVIEW, VARIANTS -> auto-graded, KEYWORDS -> auto-graded)
    const sLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'alex.dual@qubeix.com', password: 'Password123!', workspaceType: 'INDIVIDUAL'
    });
    const sToken = sLogin.body.data.accessToken;

    const startRes = await request(server, 'POST', '/api/v1/attempts/start', { quizId }, sToken);
    assert.strictEqual(startRes.status, 201);
    const attemptId = startRes.body.data.attemptId;
    const qManual = startRes.body.data.questions.find(q => q.question_text.includes('Explain PDCA'));
    const qVar = startRes.body.data.questions.find(q => q.question_text.includes('Abbreviation'));
    const qKw = startRes.body.data.questions.find(q => q.question_text.includes('List both'));
    assert.strictEqual(qManual.media_url, 'https://example.com/pdca-diagram.png');

    await request(server, 'PUT', `/api/v1/attempts/${attemptId}/answers`, {
      quizId,
      answers: [
        { questionId: qManual.id, answer: 'It is a continuous loop for process improvement' },
        { questionId: qVar.id, answer: 'tqm' },
        { questionId: qKw.id, answer: 'We apply Kaizen together with Deming principles' }
      ]
    }, sToken);

    const subRes = await request(server, 'POST', `/api/v1/attempts/${attemptId}/submit`, { quizId }, sToken);
    assert.strictEqual(subRes.status, 200);
    assert.strictEqual(subRes.body.data.score, 4, 'VARIANTS (2) + KEYWORDS (2) = 4, while MANUAL awaits teacher');
    const sumRes = await request(server, 'GET', `/api/v1/attempts/${attemptId}/summary`, null, sToken);
    assert.strictEqual(sumRes.status, 200);
    assert.strictEqual(sumRes.body.data.attempt.score, 4);
    console.log('✓ Test 3/4 PASS: SHORT_ANSWER MANUAL/VARIANTS/KEYWORDS grading verified');
    passed++;

    // 4. Guest Multiplayer Join without login
    const hostRes = await request(server, 'POST', '/api/v1/live-sessions', { quizId }, tToken);
    assert.strictEqual(hostRes.status, 201);
    const joinCode = hostRes.body.data.joinCode;

    const guestRes = await request(server, 'POST', '/api/v1/live-sessions/guest-join', {
      joinCode,
      displayName: 'Guest Player 1'
    });
    assert.strictEqual(guestRes.status, 201);
    assert(guestRes.body.data.accessToken, 'Guest join must issue a guest token');
    assert.strictEqual(guestRes.body.data.user.isGuest, true);

    const codeCheck = await request(
      server,
      'GET',
      `/api/v1/live-sessions/code/${joinCode}`,
      null,
      guestRes.body.data.accessToken
    );
    assert.strictEqual(codeCheck.status, 200);
    console.log('✓ Test 4/4 PASS: Guest multiplayer join without login verified');
    passed++;

    console.log(`\nALL QUIZ MODES & GUEST TESTS PASSED (${passed}/${total})`);
    process.exit(0);
  } catch (err) {
    console.error('❌ Test failure:', err);
    process.exit(1);
  } finally {
    if (server) server.close();
  }
}

run();
