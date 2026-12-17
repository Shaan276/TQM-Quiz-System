const assert = require('assert');
const http = require('http');
const express = require('express');
const sqlite3 = require('sqlite3');

process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'true';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-oa';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-oa';

const { setDatabaseInstance, dbGet, dbRun } = require('../src/database');
const { runMigrations } = require('../src/database/migrations');
const { seedDemoAccounts } = require('../src/database/seeds');

const authRoutes = require('../src/routes/auth');
const institutionRoutes = require('../src/routes/institutions');
const superAdminRoutes = require('../src/routes/superAdmin');
const orgAdminRoutes = require('../src/routes/orgAdmin');

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/institutions', institutionRoutes);
  app.use('/api/v1/super-admin', superAdminRoutes);
  app.use('/api/v1/org-admin', orgAdminRoutes);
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
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : {} });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  const db = new sqlite3.Database(':memory:');
  setDatabaseInstance(db);
  await runMigrations();
  await seedDemoAccounts();

  const app = createTestApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    // Login as ORG_ADMIN
    const oaLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'orgadmin@qubeix.com',
      password: 'Password123!'
    });
    assert.strictEqual(oaLogin.status, 200, 'ORG_ADMIN login should succeed');
    const oaToken = oaLogin.body.data.accessToken;
    const oaOrgId = oaLogin.body.data.user.organizationId;
    assert(oaOrgId, 'ORG_ADMIN must have organizationId');

    // 1. Own organization dashboard & profile access
    const dashRes = await request(server, 'GET', '/api/v1/org-admin/dashboard', null, oaToken);
    assert.strictEqual(dashRes.status, 200);
    assert.strictEqual(dashRes.body.data.organization.id, oaOrgId);

    const instRes = await request(server, 'GET', '/api/v1/org-admin/institution', null, oaToken);
    assert.strictEqual(instRes.status, 200);

    // 2. Cross-organization isolation
    await dbRun(`INSERT INTO organizations (id, name, code, type, status) VALUES ('org-other', 'Other University', 'OTHER-01', 'COLLEGE', 'ACTIVE')`);
    const crossOrgRes = await request(server, 'GET', '/api/v1/org-admin/dashboard?orgId=org-other', null, oaToken);
    assert.strictEqual(crossOrgRes.status, 403);
    assert.strictEqual(crossOrgRes.body?.error?.code, 'ERR_ORG_ISOLATION');

    // 3. Super Admin routes blocked for ORG_ADMIN
    const saRes = await request(server, 'GET', '/api/v1/super-admin/dashboard', null, oaToken);
    assert.strictEqual(saRes.status, 403);

    // 4. Student invitation creation + duplicate membership conflict prevention
    const invRes = await request(server, 'POST', '/api/v1/org-admin/students/invite', {
      email: 'newstudent@qubeix.com',
      fullName: 'New Invited Student',
      studentCode: 'STU-999'
    }, oaToken);
    assert.strictEqual(invRes.status, 201);
    const invId = invRes.body.data.id;

    // Existing student conflict
    const dupInvRes = await request(server, 'POST', '/api/v1/org-admin/students/invite', {
      email: 'student1@qubeix.com',
      fullName: 'Already Enrolled Student'
    }, oaToken);
    assert.strictEqual(dupInvRes.status, 409);
    assert.strictEqual(dupInvRes.body?.error?.code, 'ERR_MEMBERSHIP_CONFLICT');

    const cancelInvRes = await request(server, 'PATCH', `/api/v1/org-admin/students/invitations/${invId}`, { status: 'CANCELLED' }, oaToken);
    assert.strictEqual(cancelInvRes.status, 200);

    // 5. Teacher & Institutional Admin onboarding approval gate
    const teacherReq = await request(server, 'POST', '/api/v1/org-admin/onboarding/request', {
      targetRole: 'TEACHER',
      email: 'prospective.teacher@qubeix.com',
      fullName: 'Prospective Teacher'
    }, oaToken);
    assert.strictEqual(teacherReq.status, 201);
    assert.strictEqual(teacherReq.body.data.status, 'PENDING_APPROVAL');

    const approveTeacher = await request(server, 'POST', `/api/v1/org-admin/onboarding/${teacherReq.body.data.id}/decision`, {
      decision: 'APPROVED'
    }, oaToken);
    assert.strictEqual(approveTeacher.status, 200);
    assert.strictEqual(approveTeacher.body.data.status, 'APPROVED');

    const adminReq = await request(server, 'POST', '/api/v1/org-admin/onboarding/request', {
      targetRole: 'ORG_ADMIN',
      email: 'prospective.admin@qubeix.com',
      fullName: 'Prospective Admin'
    }, oaToken);
    assert.strictEqual(adminReq.status, 201);

    const selfApproveAdmin = await request(server, 'POST', `/api/v1/org-admin/onboarding/${adminReq.body.data.id}/decision`, {
      decision: 'APPROVED'
    }, oaToken);
    assert.strictEqual(selfApproveAdmin.status, 403);
    assert.strictEqual(selfApproveAdmin.body?.error?.code, 'ERR_SUPER_ADMIN_APPROVAL_REQUIRED');

    // 6. Academic structure creation & dependency-protected deletion
    const deptCreate = await request(server, 'POST', '/api/v1/institutions/departments', {
      name: 'Quality Engineering',
      code: 'QE-101',
      organizationId: oaOrgId
    }, oaToken);
    assert.strictEqual(deptCreate.status, 201);

    const existingDept = await dbGet('SELECT id FROM departments WHERE organization_id = ? LIMIT 1', [oaOrgId]);
    if (existingDept) {
      const hasEnroll = await dbGet('SELECT id FROM users WHERE department_id = ? LIMIT 1', [existingDept.id]);
      if (hasEnroll) {
        const delDept = await request(server, 'DELETE', `/api/v1/org-admin/academic/department/${existingDept.id}`, null, oaToken);
        assert.strictEqual(delDept.status, 409);
        assert.strictEqual(delDept.body?.error?.code, 'ERR_STRUCTURE_IN_USE');
      }
    }

    // 7. Assessment lifecycle management + cross-org assessment blocked
    const teacherUser = await dbGet("SELECT id FROM users WHERE email = 'teacher1@qubeix.com'");
    await dbRun(
      `INSERT INTO quizzes (id, title, creator_id, organization_id, status, result_visibility)
       VALUES ('quiz-oa-1', 'Org Admin Lifecycle Quiz', ?, ?, 'PUBLISHED', 'MANUAL')`,
      [teacherUser.id, oaOrgId]
    );
    await dbRun(
      `INSERT INTO quizzes (id, title, creator_id, organization_id, status)
       VALUES ('quiz-other-org', 'Other Org Quiz', ?, 'org-other', 'PUBLISHED')`,
      [teacherUser.id]
    );

    const pauseRes = await request(server, 'PATCH', '/api/v1/org-admin/assessments/quiz-oa-1/lifecycle', { status: 'DRAFT' }, oaToken);
    assert.strictEqual(pauseRes.status, 200);
    assert.strictEqual(pauseRes.body.data.status, 'DRAFT');

    const resumeRes = await request(server, 'PATCH', '/api/v1/org-admin/assessments/quiz-oa-1/lifecycle', { status: 'PUBLISHED' }, oaToken);
    assert.strictEqual(resumeRes.status, 200);
    assert.strictEqual(resumeRes.body.data.status, 'PUBLISHED');

    const otherQuizLifecycle = await request(server, 'PATCH', '/api/v1/org-admin/assessments/quiz-other-org/lifecycle', { status: 'DRAFT' }, oaToken);
    assert.strictEqual(otherQuizLifecycle.status, 403);
    assert.strictEqual(otherQuizLifecycle.body?.error?.code, 'ERR_ORG_ISOLATION');

    // 8. Read-only student submission inspection + audit log
    const studentUser = await dbGet("SELECT id FROM users WHERE email = 'student1@qubeix.com'");
    await dbRun(
      `INSERT INTO quiz_attempts (id, quiz_id, user_id, status, score, max_score, submitted_at)
       VALUES ('att-oa-1', 'quiz-oa-1', ?, 'COMPLETED', 14, 20, CURRENT_TIMESTAMP)`,
      [studentUser.id]
    );

    const subInspect = await request(server, 'GET', '/api/v1/org-admin/submissions/quiz-oa-1/att-oa-1', null, oaToken);
    assert.strictEqual(subInspect.status, 200);
    const inspectLog = await dbGet("SELECT * FROM audit_logs WHERE action = 'SUBMISSION_INSPECTED' AND target_id = 'att-oa-1'");
    assert(inspectLog, 'Submission inspection must be recorded in audit_logs');

    // 9. Submission modification blocked
    const subEditAttempt = await request(server, 'PUT', '/api/v1/org-admin/submissions/quiz-oa-1/att-oa-1', { score: 20 }, oaToken);
    assert.strictEqual(subEditAttempt.status, 403);
    assert.strictEqual(subEditAttempt.body?.error?.code, 'ERR_READ_ONLY_SUBMISSIONS');

    // 10. Result modification blocked without explicit permission
    const modDenied = await request(server, 'POST', '/api/v1/org-admin/results/att-oa-1/modify', {
      newScore: 18,
      reason: 'Re-evaluation approved'
    }, oaToken);
    assert.strictEqual(modDenied.status, 403);
    assert.strictEqual(modDenied.body?.error?.code, 'ERR_RESULT_MOD_FORBIDDEN');

    // 11. Result modification allowed with explicit permission + mandatory reason + audit trail + notification
    await dbRun(`UPDATE users SET permissions = ? WHERE email = 'orgadmin@qubeix.com'`, [JSON.stringify(['org:results:modify_unpublished'])]);
    const oaLogin2 = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'orgadmin@qubeix.com',
      password: 'Password123!'
    });
    const oaTokenWithMod = oaLogin2.body.data.accessToken;

    const missingReason = await request(server, 'POST', '/api/v1/org-admin/results/att-oa-1/modify', { newScore: 18, reason: '   ' }, oaTokenWithMod);
    assert.strictEqual(missingReason.status, 400);

    const modSuccess = await request(server, 'POST', '/api/v1/org-admin/results/att-oa-1/modify', {
      newScore: 18,
      reason: 'Manual re-check of descriptive answer'
    }, oaTokenWithMod);
    assert.strictEqual(modSuccess.status, 200);
    assert.strictEqual(modSuccess.body.data.newScore, 18);

    const modRecord = await dbGet("SELECT * FROM result_modifications WHERE attempt_id = 'att-oa-1'");
    assert(modRecord && modRecord.previous_score === 14 && modRecord.new_score === 18, 'Result modification history must be persisted');

    // 12. Analytics access without submission inspection permission
    await dbRun(`UPDATE users SET permissions = ? WHERE email = 'orgadmin@qubeix.com'`, [JSON.stringify(['org:analytics:view'])]);
    const anRes = await request(server, 'GET', '/api/v1/org-admin/analytics', null, oaToken);
    assert.strictEqual(anRes.status, 200);
    assert(Array.isArray(anRes.body.data.deptStats));

    // 13. Org settings respecting mandatory Super Admin security lock
    const settingsPut = await request(server, 'PUT', '/api/v1/org-admin/settings', {
      orgSettings: {
        fullscreen_anticheat: false,
        allowStudentSelfRegistration: false
      }
    }, oaToken);
    assert.strictEqual(settingsPut.status, 200);
    assert.strictEqual(settingsPut.body.data.orgSettings.fullscreen_anticheat, true, 'Mandatory security policy cannot be disabled');

    // 14. Security & governance history (without Support)
    const secHist = await request(server, 'GET', '/api/v1/org-admin/security-history', null, oaToken);
    assert.strictEqual(secHist.status, 200);
    assert(Array.isArray(secHist.body.data.auditLogs));

    // 15. Calendar Event CRUD & Conflict Detection
    const badDate = await request(server, 'POST', '/api/v1/org-admin/calendar/events', {
      title: 'Invalid Range',
      category: 'EXAMINATION',
      startAt: '2026-12-20T12:00:00Z',
      endAt: '2026-12-20T10:00:00Z'
    }, oaToken);
    assert.strictEqual(badDate.status, 400);
    assert.strictEqual(badDate.body?.error?.code, 'ERR_INVALID_DATE_RANGE');

    const ev1 = await request(server, 'POST', '/api/v1/org-admin/calendar/events', {
      title: 'End-Sem TQM Exam',
      category: 'EXAMINATION',
      startAt: '2026-12-21T09:00:00Z',
      endAt: '2026-12-21T12:00:00Z'
    }, oaToken);
    assert.strictEqual(ev1.status, 201);
    const ev1Id = ev1.body.data.id;

    const evConflict = await request(server, 'POST', '/api/v1/org-admin/calendar/events', {
      title: 'Overlapping Exam',
      category: 'EXAMINATION',
      startAt: '2026-12-21T10:00:00Z',
      endAt: '2026-12-21T11:30:00Z'
    }, oaToken);
    assert.strictEqual(evConflict.status, 409);
    assert.strictEqual(evConflict.body?.error?.code, 'ERR_SCHEDULE_CONFLICT');

    const evUpdate = await request(server, 'PUT', `/api/v1/org-admin/calendar/events/${ev1Id}`, {
      title: 'End-Sem TQM Exam (Updated)'
    }, oaToken);
    assert.strictEqual(evUpdate.status, 200);

    const calGet = await request(server, 'GET', '/api/v1/org-admin/calendar', null, oaToken);
    assert.strictEqual(calGet.status, 200);
    assert(calGet.body.data.events.some(e => e.id === ev1Id));

    const evCancel = await request(server, 'PATCH', `/api/v1/org-admin/calendar/events/${ev1Id}/cancel`, null, oaToken);
    assert.strictEqual(evCancel.status, 200);

    // 16. Assessment 7-Tab Detail & Announcements Lifecycle
    const qDetail = await request(server, 'GET', '/api/v1/org-admin/assessments/quiz-oa-1/detail', null, oaToken);
    assert.strictEqual(qDetail.status, 200);
    assert.strictEqual(qDetail.body.data.quiz.id, 'quiz-oa-1');

    const annDraft = await request(server, 'POST', '/api/v1/org-admin/announcements', {
      title: 'Draft Notice',
      body: 'Draft body',
      status: 'DRAFT'
    }, oaToken);
    assert.strictEqual(annDraft.status, 201);
    const annArch = await request(server, 'PATCH', `/api/v1/org-admin/announcements/${annDraft.body.data.id}/status`, {
      status: 'ARCHIVED'
    }, oaToken);
    assert.strictEqual(annArch.status, 200);

    // 17. Suspended organization write-blocking
    await dbRun(`UPDATE organizations SET status = 'SUSPENDED' WHERE id = ?`, [oaOrgId]);
    const suspendedWrite = await request(server, 'POST', '/api/v1/org-admin/announcements', {
      title: 'Blocked',
      body: 'Should fail while suspended'
    }, oaToken);
    assert.strictEqual(suspendedWrite.status, 403);
    assert.strictEqual(suspendedWrite.body?.error?.code, 'ERR_ORG_SUSPENDED');

    console.log('✅ All 17 Organizational Admin Console & Calendar backend tests PASSED!');
  } finally {
    server.close();
    db.close();
  }
}

runTests().catch((err) => {
  console.error('❌ Organizational Admin Console tests FAILED:', err);
  process.exit(1);
});
