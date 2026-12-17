const assert = require('assert');
const http = require('http');
const express = require('express');
const sqlite3 = require('sqlite3');

process.env.NODE_ENV = 'test';
process.env.AUTO_VERIFY = 'true';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-sa';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-sa';

const { setDatabaseInstance, dbGet, dbAll } = require('../src/database');
const { runMigrations } = require('../src/database/migrations');
const { seedDemoAccounts } = require('../src/database/seeds');

const authRoutes = require('../src/routes/auth');
const quizRoutes = require('../src/routes/quizzes');
const attemptRoutes = require('../src/routes/attempts');
const superAdminRoutes = require('../src/routes/superAdmin');
const institutionRoutes = require('../src/routes/institutions');

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/quizzes', quizRoutes);
  app.use('/api/v1/attempts', attemptRoutes);
  app.use('/api/v1/super-admin', superAdminRoutes);
  app.use('/api/v1/institutions', institutionRoutes);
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
  const total = 10;

  try {
    const db = new sqlite3.Database(':memory:');
    setDatabaseInstance(db);
    await runMigrations(db);
    await seedDemoAccounts(db);

    const app = createTestApp();
    server = app.listen(0);

    // 1. Dedicated Platform Admin Login & Master vs Non-Admin separation
    const stuReject = await request(server, 'POST', '/api/v1/auth/platform-admin-login', {
      email: 'student1@qubeix.com', password: 'Password123!'
    });
    assert.strictEqual(stuReject.status, 401, 'Student must be rejected on Platform Admin Login');

    const masterLogin = await request(server, 'POST', '/api/v1/auth/platform-admin-login', {
      email: 'admin@qubeix.com', password: 'Password123!'
    });
    assert.strictEqual(masterLogin.status, 200);
    assert.strictEqual(masterLogin.body.data.user.isMasterAdmin, true);
    const masterToken = masterLogin.body.data.accessToken;
    const masterId = masterLogin.body.data.user.id;
    console.log('✓ Test 1/8 PASS: Dedicated Platform Admin Login & Master Super Admin auth');
    passed++;

    // 2. Master-only Delegated Admin creation & negative privilege boundaries
    const delCreate = await request(server, 'POST', '/api/v1/super-admin/admins', {
      name: 'Delegated Ops',
      email: 'delegated@qubeix.com',
      password: 'Password123!',
      permissions: ['sa:dashboard:view', 'sa:orgs:view']
    }, masterToken);
    assert.strictEqual(delCreate.status, 201);
    const delId = delCreate.body.data.id;

    const delLogin = await request(server, 'POST', '/api/v1/auth/platform-admin-login', {
      email: 'delegated@qubeix.com', password: 'Password123!'
    });
    assert.strictEqual(delLogin.status, 200);
    assert.strictEqual(delLogin.body.data.user.isMasterAdmin, false);
    const delToken = delLogin.body.data.accessToken;

    const delCreateBlocked = await request(server, 'POST', '/api/v1/super-admin/admins', {
      name: 'Illegal Admin', email: 'illegal@qubeix.com'
    }, delToken);
    assert.strictEqual(delCreateBlocked.status, 403, 'Delegated admin cannot create another Super Admin');

    const delEscalateBlocked = await request(server, 'PATCH', `/api/v1/super-admin/admins/${delId}/permissions`, {
      permissions: ['sa:intervene:marks']
    }, delToken);
    assert.strictEqual(delEscalateBlocked.status, 403, 'Delegated admin cannot self-escalate permissions');

    const delModifyMaster = await request(server, 'PATCH', `/api/v1/super-admin/users/${masterId}/status`, {
      action: 'SUSPEND', reason: 'Attempted takeover'
    }, delToken);
    assert.strictEqual(delModifyMaster.status, 403, 'Delegated admin cannot suspend Master Super Admin');
    console.log('✓ Test 2/8 PASS: Master-only delegated creation, no self-escalation, Master protected');
    passed++;

    // 3. Organization Manual Registration, Suspension (enforced), Reactivation, Archival & Restore
    const orgCreate = await request(server, 'POST', '/api/v1/super-admin/organizations/manual', {
      name: 'Beta Institute', code: 'BETA-01', adminName: 'Beta Admin', adminEmail: 'betaadmin@qubeix.com'
    }, masterToken);
    assert.strictEqual(orgCreate.status, 201);
    const orgId = orgCreate.body.data.organizationId;

    const suspRes = await request(server, 'PATCH', `/api/v1/super-admin/organizations/${orgId}/status`, {
      status: 'SUSPENDED', reason: 'Compliance audit'
    }, masterToken);
    assert.strictEqual(suspRes.status, 200);

    // Suspended org blocks quiz creation
    const betaLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'betaadmin@qubeix.com', password: 'Password123!', loginMode: 'INSTITUTIONAL'
    });
    const betaToken = betaLogin.body.data.accessToken;
    const blockedQuiz = await request(server, 'POST', '/api/v1/quizzes', { title: 'Blocked Quiz' }, betaToken);
    assert.strictEqual(blockedQuiz.status, 403, 'Suspended org must block new quiz creation');

    const reactRes = await request(server, 'PATCH', `/api/v1/super-admin/organizations/${orgId}/status`, { status: 'ACTIVE' }, masterToken);
    assert.strictEqual(reactRes.status, 200);
    const archRes = await request(server, 'PATCH', `/api/v1/super-admin/organizations/${orgId}/status`, { status: 'ARCHIVED' }, masterToken);
    assert.strictEqual(archRes.status, 200);
    const restRes = await request(server, 'PATCH', `/api/v1/super-admin/organizations/${orgId}/status`, { status: 'ACTIVE' }, masterToken);
    assert.strictEqual(restRes.status, 200);
    console.log('✓ Test 3/8 PASS: Organization manual registration, suspension enforcement, archival & restore');
    passed++;

    // 4. Unified Global User Directory & User Suspension
    const dirRes = await request(server, 'GET', '/api/v1/super-admin/users', null, masterToken);
    assert.strictEqual(dirRes.status, 200);
    assert(dirRes.body.data.users.some(u => u.account_type === 'INDIVIDUAL'));
    assert(dirRes.body.data.users.some(u => u.account_type === 'INSTITUTIONAL'));

    const s2Row = await dbGet(`SELECT id FROM users WHERE email = 'student2@qubeix.com'`);
    const uSusp = await request(server, 'PATCH', `/api/v1/super-admin/users/${s2Row.id}/status`, {
      action: 'SUSPEND', reason: 'Policy violation'
    }, masterToken);
    assert.strictEqual(uSusp.status, 200);
    const s2BlockedLogin = await request(server, 'POST', '/api/v1/auth/login', {
      email: 'student2@qubeix.com', password: 'Password123!', loginMode: 'INSTITUTIONAL'
    });
    assert.strictEqual(s2BlockedLogin.status, 403, 'Suspended user must be blocked from login');
    console.log('✓ Test 4/8 PASS: Unified Global User Directory & user suspension');
    passed++;

    // 5. Feature Configuration & Mandatory Security Override Block
    const secOverrideBlocked = await request(server, 'PUT', `/api/v1/super-admin/config/overrides/${orgId}`, {
      featureKey: 'fullscreen_anticheat', enabled: false
    }, masterToken);
    assert.strictEqual(secOverrideBlocked.status, 403, 'Mandatory security feature cannot be disabled by org override');

    const okOverride = await request(server, 'PUT', `/api/v1/super-admin/config/overrides/${orgId}`, {
      featureKey: 'guest_live_join', enabled: false
    }, masterToken);
    assert.strictEqual(okOverride.status, 200);
    console.log('✓ Test 5/8 PASS: Feature overrides & mandatory security restriction protection');
    passed++;

    // 6. Infrastructure Backups, Master-only Restore & Security Incidents
    const bkRes = await request(server, 'POST', '/api/v1/super-admin/infrastructure/backups', { notes: 'Test backup' }, masterToken);
    assert.strictEqual(bkRes.status, 201);
    const bkId = bkRes.body.data.id;

    const delRestoreBlocked = await request(server, 'POST', `/api/v1/super-admin/infrastructure/backups/${bkId}/restore`, {
      confirm: 'CONFIRM_RESTORE'
    }, delToken);
    assert.strictEqual(delRestoreBlocked.status, 403, 'Delegated admin cannot restore database');

    const masterRestore = await request(server, 'POST', `/api/v1/super-admin/infrastructure/backups/${bkId}/restore`, {
      confirm: 'CONFIRM_RESTORE'
    }, masterToken);
    assert.strictEqual(masterRestore.status, 200);

    const incRes = await request(server, 'POST', '/api/v1/super-admin/security/incidents', {
      title: 'Brute force attempt', severity: 'HIGH', description: 'Multiple failed logins detected'
    }, masterToken);
    assert.strictEqual(incRes.status, 201);
    console.log('✓ Test 6/8 PASS: Infrastructure backups, Master-only restore, and security incidents');
    passed++;

    // 7. Removed modules return 404 & Audit logs are immutable
    const remInt = await request(server, 'GET', '/api/v1/super-admin/interventions', null, masterToken);
    assert.strictEqual(remInt.status, 404, 'Removed Academic Intervention route must return 404');
    const remImp = await request(server, 'GET', '/api/v1/super-admin/impersonation', null, masterToken);
    assert.strictEqual(remImp.status, 404, 'Removed Consent Access route must return 404');
    const auditDel = await request(server, 'DELETE', '/api/v1/super-admin/security/audit', null, masterToken);
    assert.strictEqual(auditDel.status, 403, 'Audit logs must be immutable');
    assert.strictEqual(auditDel.body?.error?.code, 'ERR_AUDIT_IMMUTABLE');
    console.log('✓ Test 7/10 PASS: Removed modules have no active routes & audit logs are immutable');
    passed++;

    // 8. Org Registration Role Restriction, Request Info (no 500), Idempotent Double-Click Prevention & Primary Org Admin Assignment
    const stuReg = await request(server, 'POST', '/api/v1/institutions/request-college-registration', {
      collegeName: 'Blocked Student Univ', requesterName: 'Stu', requesterEmail: 'stu@univ.edu', requesterRole: 'STUDENT'
    });
    assert.strictEqual(stuReg.status, 403, 'Student must not be allowed to register an organization');
    const tchReg = await request(server, 'POST', '/api/v1/institutions/request-college-registration', {
      collegeName: 'Blocked Teacher Univ', requesterName: 'Tch', requesterEmail: 'tch@univ.edu', requesterRole: 'TEACHER'
    });
    assert.strictEqual(tchReg.status, 403, 'Teacher must not be allowed to register an organization');

    const headReg = await request(server, 'POST', '/api/v1/institutions/request-college-registration', {
      collegeName: 'Amrapali University',
      collegeCode: 'AMRA',
      collegeType: 'UNIVERSITY',
      city: 'Haldwani',
      requesterName: 'Dr. Head Admin',
      requesterEmail: 'head@amrapali.edu',
      requesterRole: 'INSTITUTION_HEAD'
    });
    assert.strictEqual(headReg.status, 201);
    const reqId = headReg.body.data.requestId;

    // Request Info without message -> 400 validation
    const reqInfoBlank = await request(server, 'POST', `/api/v1/super-admin/organizations/requests/${reqId}/decision`, {
      decision: 'REQUEST_INFO', notes: '   '
    }, masterToken);
    assert.strictEqual(reqInfoBlank.status, 400);

    // Request Info with message -> 200 INFO_REQUESTED (no 500!)
    const reqInfoOk = await request(server, 'POST', `/api/v1/super-admin/organizations/requests/${reqId}/decision`, {
      decision: 'REQUEST_INFO', notes: 'Please provide AICTE affiliation letter.'
    }, masterToken);
    assert.strictEqual(reqInfoOk.status, 200);
    assert.strictEqual(reqInfoOk.body.data.status, 'INFO_REQUESTED');

    // Applicant responds -> back to PENDING
    const respOk = await request(server, 'POST', `/api/v1/super-admin/organizations/requests/${reqId}/respond`, {
      responseNotes: 'AICTE Ref #2026-991 attached.'
    });
    assert.strictEqual(respOk.status, 200);
    assert.strictEqual(respOk.body.data.status, 'PENDING');

    // Double-click / concurrent approval test
    const [app1, app2] = await Promise.all([
      request(server, 'POST', `/api/v1/super-admin/organizations/requests/${reqId}/decision`, { decision: 'APPROVE', notes: 'Verified' }, masterToken),
      request(server, 'POST', `/api/v1/super-admin/organizations/requests/${reqId}/decision`, { decision: 'APPROVE', notes: 'Verified' }, masterToken)
    ]);
    const statuses = [app1.status, app2.status].sort();
    assert.deepStrictEqual(statuses, [200, 409], 'Double-click approval must succeed once and reject duplicate with 409');

    const orgsFromReq = await dbAll(`SELECT * FROM organizations WHERE source_request_id = ?`, [reqId]);
    assert.strictEqual(orgsFromReq.length, 1, 'Exactly one organization must be created from a registration request');
    const firstOrgAdmin = await dbGet(`SELECT * FROM users WHERE id = ?`, [orgsFromReq[0].primary_admin_id]);
    assert.strictEqual(firstOrgAdmin.email, 'head@amrapali.edu', 'Supplied primary email must become Primary Organizational Admin');
    assert.strictEqual(firstOrgAdmin.role, 'ORG_ADMIN');
    console.log('✓ Test 8/10 PASS: Org registration role guard, Request Info workflow, double-click duplicate prevention & Primary Org Admin assignment');
    passed++;

    // 9. Passwordless Delegated Admin Invitation + Status Management
    const invAdmin = await request(server, 'POST', '/api/v1/super-admin/admins', {
      name: 'Invited Delegated Admin',
      email: 'invited.sa@qubeix.com',
      permissions: ['sa:dashboard:view', 'sa:insights:view']
    }, masterToken);
    assert.strictEqual(invAdmin.status, 201);
    assert(invAdmin.body.data.setupToken, 'Secure setup token must be generated when no password is provided');
    const suspAdmin = await request(server, 'PATCH', `/api/v1/super-admin/admins/${invAdmin.body.data.id}/status`, { action: 'SUSPEND' }, masterToken);
    assert.strictEqual(suspAdmin.status, 200);
    console.log('✓ Test 9/10 PASS: Secure passwordless delegated admin invite & suspension');
    passed++;

    // 10. Platform Insights privacy (aggregated metadata only)
    const insRes = await request(server, 'GET', '/api/v1/super-admin/insights', null, masterToken);
    assert.strictEqual(insRes.status, 200);
    assert(insRes.body.data.userAnalytics && insRes.body.data.assessmentAgg);
    assert(!JSON.stringify(insRes.body.data).includes('user_answer'), 'Insights must never expose raw student answers');
    console.log('✓ Test 10/10 PASS: Platform Insights exposes aggregated metadata only');
    passed++;

    console.log(`\nALL SUPER ADMIN CONSOLE TESTS PASSED (${passed}/${total})`);
    process.exit(0);
  } catch (err) {
    console.error('❌ Test failure:', err);
    process.exit(1);
  } finally {
    if (server) server.close();
  }
}

run();
