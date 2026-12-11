const assert = require('assert');
const crypto = require('crypto');
const sqlite3 = require('sqlite3');
const { createApp } = require('../src/server');
const { runMigrations } = require('../src/database/migrations');
const { setDatabaseInstance, dbRun } = require('../src/database');
const { signAccessToken } = require('../src/middleware/auth');

(async () => {
  console.log('\n🔐 Starting RBAC, Tenant Isolation & Delegated Capabilities Test Suite...');

  const db = new sqlite3.Database(':memory:');
  setDatabaseInstance(db);
  await runMigrations(db);
  await dbRun('PRAGMA foreign_keys = ON;', [], db);

  const app = createApp(db);
  const server = app.listen(5098);
  const BASE = 'http://127.0.0.1:5098/api/v1';

  const orgA = `org-a-${Date.now()}`;
  const orgB = `org-b-${Date.now()}`;
  const instStudentId = crypto.randomUUID();
  const indStudentId = crypto.randomUUID();
  const orgAdminAId = crypto.randomUUID();
  const unboundAdminId = crypto.randomUUID();
  const superAdminId = crypto.randomUUID();
  const teacherAId = crypto.randomUUID();
  const teacherBId = crypto.randomUUID();
  const quizAId = crypto.randomUUID();
  const quizBId = crypto.randomUUID();

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ ${name}:`, err.message);
      failed++;
    }
  }

  try {
    await dbRun(`INSERT INTO organizations (id, name, code, type) VALUES (?, 'Org A', ?, 'COLLEGE')`, [orgA, `OA-${Date.now()}`]);
    await dbRun(`INSERT INTO organizations (id, name, code, type) VALUES (?, 'Org B', ?, 'COLLEGE')`, [orgB, `OB-${Date.now()}`]);

    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, ?, 'hash', 'Inst Student', 'STUDENT', ?, 1, 'APPROVED')`, [instStudentId, `inst_s_${Date.now()}@test.com`, orgA]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, ?, 'hash', 'Ind Student', 'STUDENT', NULL, 1, 'APPROVED')`, [indStudentId, `ind_s_${Date.now()}@test.com`]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, ?, 'hash', 'OrgAdmin A', 'ORG_ADMIN', ?, 1, 'APPROVED')`, [orgAdminAId, `oa_${Date.now()}@test.com`, orgA]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, ?, 'hash', 'Unbound Admin', 'ORG_ADMIN', NULL, 1, 'APPROVED')`, [unboundAdminId, `ua_${Date.now()}@test.com`]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, ?, 'hash', 'Super Admin', 'SUPER_ADMIN', NULL, 1, 'APPROVED')`, [superAdminId, `sa_${Date.now()}@test.com`]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, ?, 'hash', 'Teacher A', 'TEACHER', ?, 1, 'APPROVED')`, [teacherAId, `ta_${Date.now()}@test.com`, orgA]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, ?, 'hash', 'Teacher B', 'TEACHER', ?, 1, 'APPROVED')`, [teacherBId, `tb_${Date.now()}@test.com`, orgB]);

    await dbRun(`INSERT INTO quizzes (id, creator_id, title, status) VALUES (?, ?, 'Quiz Org A', 'PUBLISHED')`, [quizAId, teacherAId]);
    await dbRun(`INSERT INTO quizzes (id, creator_id, title, status) VALUES (?, ?, 'Quiz Org B', 'PUBLISHED')`, [quizBId, teacherBId]);

    const instStudentTok = signAccessToken({ id: instStudentId, email: 'inst@test.com', role: 'STUDENT', name: 'Inst Student' });
    const indStudentTok = signAccessToken({ id: indStudentId, email: 'ind@test.com', role: 'STUDENT', name: 'Ind Student' });
    const orgAdminATok = signAccessToken({ id: orgAdminAId, email: 'oa@test.com', role: 'ORG_ADMIN', name: 'OrgAdmin A' });
    const unboundAdminTok = signAccessToken({ id: unboundAdminId, email: 'ua@test.com', role: 'ORG_ADMIN', name: 'Unbound Admin' });
    const superAdminTok = signAccessToken({ id: superAdminId, email: 'sa@test.com', role: 'SUPER_ADMIN', name: 'Super Admin' });

    await test('Institutional student blocked from /upgrade-to-teacher and /upgrade-to-creator (403)', async () => {
      const r1 = await fetch(`${BASE}/users/upgrade-to-teacher`, { method: 'POST', headers: { Authorization: `Bearer ${instStudentTok}` } });
      assert.strictEqual(r1.status, 403);
      const r2 = await fetch(`${BASE}/users/upgrade-to-creator`, { method: 'POST', headers: { Authorization: `Bearer ${instStudentTok}` } });
      assert.strictEqual(r2.status, 403);
    });

    await test('Production mode blocks self-service /upgrade-to-teacher (403)', async () => {
      const prev = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      const r = await fetch(`${BASE}/users/upgrade-to-teacher`, { method: 'POST', headers: { Authorization: `Bearer ${indStudentTok}` } });
      process.env.NODE_ENV = prev;
      assert.strictEqual(r.status, 403);
    });

    await test('Unbound ORG_ADMIN blocked from cross-tenant fallback (403)', async () => {
      const r1 = await fetch(`${BASE}/users`, { headers: { Authorization: `Bearer ${unboundAdminTok}` } });
      assert.strictEqual(r1.status, 403);
      const r2 = await fetch(`${BASE}/institutions/structure`, { headers: { Authorization: `Bearer ${unboundAdminTok}` } });
      assert.strictEqual(r2.status, 403);
      const r3 = await fetch(`${BASE}/analytics/teacher/insights/overview`, { headers: { Authorization: `Bearer ${unboundAdminTok}` } });
      assert.strictEqual(r3.status, 403);
    });

    await test('GET /users strictly isolates ORG_ADMIN to own organization', async () => {
      const r = await fetch(`${BASE}/users?limit=100`, { headers: { Authorization: `Bearer ${orgAdminATok}` } });
      assert.strictEqual(r.status, 200);
      const body = await r.json();
      const ids = body.data.users.map(u => u.id);
      assert.ok(ids.includes(instStudentId));
      assert.ok(!ids.includes(teacherBId));
      assert.ok(!ids.includes(indStudentId));
    });

    await test('Analytics insights strictly isolates ORG_ADMIN to own organization', async () => {
      const r = await fetch(`${BASE}/analytics/teacher/insights/overview`, { headers: { Authorization: `Bearer ${orgAdminATok}` } });
      assert.strictEqual(r.status, 200);
      const body = await r.json();
      const titles = (body.data.filterOptions?.quizzes || []).map(q => q.title);
      assert.ok(titles.includes('Quiz Org A'));
      assert.ok(!titles.includes('Quiz Org B'));
    });

    await test('ORG_ADMIN can delegate live:host & challenge:resolve to same-org user without role change', async () => {
      // Before delegation, student is blocked from /live-sessions/my
      const before = await fetch(`${BASE}/live-sessions/my`, { headers: { Authorization: `Bearer ${instStudentTok}` } });
      assert.strictEqual(before.status, 403);

      // Delegate permissions
      const patch = await fetch(`${BASE}/users/${instStudentId}/permissions`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${orgAdminATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: ['live:host', 'challenge:resolve'] })
      });
      assert.strictEqual(patch.status, 200);
      const patchBody = await patch.json();
      assert.ok(patchBody.data.effectivePermissions.includes('live:host'));

      // After delegation, same student can access /live-sessions/my
      const after = await fetch(`${BASE}/live-sessions/my`, { headers: { Authorization: `Bearer ${instStudentTok}` } });
      assert.strictEqual(after.status, 200);

      // Profile reflects effectivePermissions
      const prof = await fetch(`${BASE}/users/profile`, { headers: { Authorization: `Bearer ${instStudentTok}` } });
      const profBody = await prof.json();
      assert.ok(profBody.data.profile.permissions.includes('challenge:resolve'));
    });

    await test('ORG_ADMIN blocked from delegating disallowed permissions or cross-org users (403)', async () => {
      const r1 = await fetch(`${BASE}/users/${instStudentId}/permissions`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${orgAdminATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: ['users:role_manage'] })
      });
      assert.strictEqual(r1.status, 403);

      const r2 = await fetch(`${BASE}/users/${teacherBId}/permissions`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${orgAdminATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: ['live:host'] })
      });
      assert.strictEqual(r2.status, 403);
    });

    await test('SUPER_ADMIN can manage permissions across organizations', async () => {
      const r = await fetch(`${BASE}/users/${teacherBId}/permissions`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${superAdminTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: ['analytics:org_view'] })
      });
      assert.strictEqual(r.status, 200);
    });

    console.log(`\n=================================================`);
    console.log(`RBAC & CAPABILITIES SUMMARY: ${passed} PASSED | ${failed} FAILED (Total ${passed + failed})`);
    console.log(`=================================================\n`);
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    server.close();
  }
})();
