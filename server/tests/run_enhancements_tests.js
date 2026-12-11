const assert = require('assert');
const crypto = require('crypto');
const sqlite3 = require('sqlite3');
const { createApp } = require('../src/server');
const { runMigrations } = require('../src/database/migrations');
const { setDatabaseInstance, dbRun, dbGet } = require('../src/database');
const { signAccessToken } = require('../src/middleware/auth');

(async () => {
  console.log('\n🚀 Starting Stages 1-4 Enhancements Automated Test Suite...');

  const db = new sqlite3.Database(':memory:');
  setDatabaseInstance(db);
  await runMigrations(db);
  await dbRun('PRAGMA foreign_keys = ON;', [], db);

  const app = createApp(db);
  const server = app.listen(5097);
  const BASE = 'http://127.0.0.1:5097/api/v1';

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
    // Seed organizations, hierarchy, teacher, students
    const orgA = 'org-enh-a';
    const orgB = 'org-enh-b';
    const ayId = 'ay-enh-1';
    const deptId = 'dept-enh-1';
    const clsId = 'cls-enh-1';
    const secId = 'sec-enh-1';
    const subId = 'sub-enh-1';

    await dbRun(`INSERT INTO organizations (id, name, code, type) VALUES (?, 'Enh College A', 'ECA', 'COLLEGE')`, [orgA]);
    await dbRun(`INSERT INTO organizations (id, name, code, type) VALUES (?, 'Enh College B', 'ECB', 'COLLEGE')`, [orgB]);
    await dbRun(`INSERT INTO academic_years (id, organization_id, name, is_current) VALUES (?, ?, '2026-2027', 1)`, [ayId, orgA]);
    await dbRun(`INSERT INTO departments (id, organization_id, name, code) VALUES (?, ?, 'Computer Science', 'CSE')`, [deptId, orgA]);
    await dbRun(`INSERT INTO classes (id, organization_id, department_id, name, code) VALUES (?, ?, ?, 'B.Tech', 'BT')`, [clsId, orgA, deptId]);
    await dbRun(`INSERT INTO sections (id, class_id, academic_year_id, name, semester) VALUES (?, ?, ?, 'Section A', 3)`, [secId, clsId, ayId]);
    await dbRun(`INSERT INTO subjects (id, organization_id, department_id, name, code) VALUES (?, ?, ?, 'TQM', 'TQM101')`, [subId, orgA, deptId]);

    const teacherId = crypto.randomUUID();
    const studentAId = crypto.randomUUID();
    const studentBId = crypto.randomUUID();

    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, 't_enh@test.com', 'h', 'Prof Enh', 'TEACHER', ?, 1, 'APPROVED')`, [teacherId, orgA]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, 'sa_enh@test.com', 'h', 'Student A', 'STUDENT', ?, 1, 'APPROVED')`, [studentAId, orgA]);
    await dbRun(`INSERT INTO users (id, email, password_hash, name, role, organization_id, is_verified, approval_status) VALUES (?, 'sb_enh@test.com', 'h', 'Student B', 'STUDENT', ?, 1, 'APPROVED')`, [studentBId, orgB]);

    await dbRun(`INSERT INTO student_enrollments (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, status, semester) VALUES ('enr-a', ?, ?, ?, ?, ?, ?, 'ACTIVE', 3)`, [studentAId, orgA, ayId, deptId, clsId, secId]);
    await dbRun(`INSERT INTO teacher_assignments (id, teacher_id, organization_id, academic_year_id, department_id, subject_id, class_id, section_id) VALUES ('ta-1', ?, ?, ?, ?, ?, ?, ?)`, [teacherId, orgA, ayId, deptId, subId, clsId, secId]);

    const teacherTok = signAccessToken({ id: teacherId, email: 't_enh@test.com', role: 'TEACHER', name: 'Prof Enh' });
    const studentATok = signAccessToken({ id: studentAId, email: 'sa_enh@test.com', role: 'STUDENT', name: 'Student A' });
    const studentBTok = signAccessToken({ id: studentBId, email: 'sb_enh@test.com', role: 'STUDENT', name: 'Student B' });

    // ---------------------------------------------------------
    // Stage 1 Tests
    // ---------------------------------------------------------
    let quizId;
    await test('Stage 1: Create & publish quiz with pinned question, anchor option, and MANUAL_PUBLISH visibility', async () => {
      const createRes = await fetch(`${BASE}/quizzes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Stage 1 Assessment',
          category: 'TQM',
          shuffleQuestions: true,
          shuffleOptions: true,
          resultVisibility: 'MANUAL_PUBLISH',
          visibility: 'PUBLIC',
          questions: [
            {
              question_text: 'Pinned Intro Question',
              question_type: 'MCQ_SINGLE',
              marks: 2,
              allow_shuffle: 0,
              topic: 'Foundations',
              options: [
                { option_key: 'A', option_text: 'Quality Focus', is_correct: true },
                { option_key: 'B', option_text: 'None of the above', is_correct: false }
              ]
            },
            {
              question_text: 'Explain Deming Cycle in your own words',
              question_type: 'SHORT_ANSWER',
              marks: 5,
              topic: 'PDCA'
            }
          ]
        })
      });
      assert.strictEqual(createRes.status, 201);
      const createBody = await createRes.json();
      quizId = createBody.data.quiz.id;

      const pubRes = await fetch(`${BASE}/quizzes/${quizId}/publish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}` }
      });
      assert.strictEqual(pubRes.status, 200);
    });

    await test('Stage 1: Availability window blocks future start_at and past end_at', async () => {
      const future = new Date(Date.now() + 3600 * 1000).toISOString();
      await dbRun(`UPDATE quizzes SET start_at = ? WHERE id = ?`, [future, quizId]);
      const r1 = await fetch(`${BASE}/attempts/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId })
      });
      assert.strictEqual(r1.status, 403);

      const past = new Date(Date.now() - 3600 * 1000).toISOString();
      await dbRun(`UPDATE quizzes SET start_at = NULL, end_at = ? WHERE id = ?`, [past, quizId]);
      const r2 = await fetch(`${BASE}/attempts/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId })
      });
      assert.strictEqual(r2.status, 403);

      await dbRun(`UPDATE quizzes SET end_at = NULL WHERE id = ?`, [quizId]);
    });

    // ---------------------------------------------------------
    // Stage 2 Tests: Academic Targeting, Invite Links & PIN Security
    // ---------------------------------------------------------
    let inviteCode;
    await test('Stage 2: Preview & create DEPARTMENT/ORG assignment with invite_code and enforce cross-org isolation', async () => {
      const prevRes = await fetch(`${BASE}/assignments/preview-recipients`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ scopeType: 'DEPARTMENT', targetFilters: { departmentId: deptId } })
      });
      assert.strictEqual(prevRes.status, 200);
      const prevBody = await prevRes.json();
      assert.strictEqual(prevBody.data.totalEligible, 1);

      const assignRes = await fetch(`${BASE}/assignments`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId, title: 'CSE Dept Assignment', scopeType: 'ORG' })
      });
      assert.strictEqual(assignRes.status, 201);
      const assignBody = await assignRes.json();
      inviteCode = assignBody.data.assignment.invite_code;
      assert.ok(inviteCode);

      // Eligible student A allowed
      const invA = await fetch(`${BASE}/assignments/invite/${inviteCode}`, { headers: { Authorization: `Bearer ${studentATok}` } });
      assert.strictEqual(invA.status, 200);

      // Cross-org student B blocked
      const invB = await fetch(`${BASE}/assignments/invite/${inviteCode}`, { headers: { Authorization: `Bearer ${studentBTok}` } });
      assert.strictEqual(invB.status, 403);
    });

    await test('Stage 2: Live session PIN blocks cross-organization student (403)', async () => {
      const hostRes = await fetch(`${BASE}/live-sessions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId })
      });
      assert.strictEqual(hostRes.status, 201);
      const { joinCode } = (await hostRes.json()).data;

      const joinA = await fetch(`${BASE}/live-sessions/code/${joinCode}`, { headers: { Authorization: `Bearer ${studentATok}` } });
      assert.strictEqual(joinA.status, 200);

      const joinB = await fetch(`${BASE}/live-sessions/code/${joinCode}`, { headers: { Authorization: `Bearer ${studentBTok}` } });
      assert.strictEqual(joinB.status, 403);
    });

    // ---------------------------------------------------------
    // Stage 1 + Stage 3 Tests: Attempt, Safe Shuffle, Manual Publish, Grading, Matrix
    // ---------------------------------------------------------
    let attemptId;
    await test('Stage 1 & 3: Attempt preserves pinned Q1 & anchor option order, gates MANUAL_PUBLISH, and queues descriptive answer', async () => {
      const startRes = await fetch(`${BASE}/attempts/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId })
      });
      assert.strictEqual(startRes.status, 201);
      const startBody = await startRes.json();
      attemptId = startBody.data.attemptId;
      const qs = startBody.data.questions;

      // Pinned Q1 must be at index 0, and anchor option "None of the above" stays at index 1
      assert.strictEqual(qs[0].question_text, 'Pinned Intro Question');
      assert.strictEqual(qs[0].options[1].option_text, 'None of the above');

      // Submit answers (MCQ + open descriptive)
      const subRes = await fetch(`${BASE}/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: [
            { questionId: qs[0].id, answer: qs[0].options[0].id },
            { questionId: qs[1].id, answer: 'Plan Do Check Act continuous loop' }
          ]
        })
      });
      assert.strictEqual(subRes.status, 200);

      // Before publish-results, summary hides score
      const sumBefore = await fetch(`${BASE}/attempts/${attemptId}/summary`, { headers: { Authorization: `Bearer ${studentATok}` } });
      const sumBeforeBody = await sumBefore.json();
      assert.strictEqual(sumBeforeBody.data.resultsPublished, false);
      assert.strictEqual(sumBeforeBody.data.attempt.score, null);

      // Publish results
      const pubRes = await fetch(`${BASE}/quizzes/${quizId}/publish-results`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}` }
      });
      assert.strictEqual(pubRes.status, 200);

      const sumAfter = await fetch(`${BASE}/attempts/${attemptId}/summary`, { headers: { Authorization: `Bearer ${studentATok}` } });
      const sumAfterBody = await sumAfter.json();
      assert.strictEqual(sumAfterBody.data.resultsPublished, true);
      assert.strictEqual(sumAfterBody.data.attempt.score, 2);
    });

    await test('Stage 3: Pending descriptive evaluation queue, manual grading, and Student x Question Matrix', async () => {
      const qRes = await fetch(`${BASE}/attempts/pending-evaluations`, { headers: { Authorization: `Bearer ${teacherTok}` } });
      assert.strictEqual(qRes.status, 200);
      const pending = (await qRes.json()).data.pendingEvaluations;
      assert.strictEqual(pending.length, 1);

      const evalRes = await fetch(`${BASE}/attempts/${attemptId}/answers/${pending[0].answer_id}/evaluate`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${teacherTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ manualScore: 4, feedback: 'Good explanation of PDCA' })
      });
      assert.strictEqual(evalRes.status, 200);
      const evalBody = await evalRes.json();
      assert.strictEqual(evalBody.data.attemptScore, 6);

      const matRes = await fetch(`${BASE}/analytics/teacher/insights/matrix?quizId=${quizId}`, {
        headers: { Authorization: `Bearer ${teacherTok}` }
      });
      assert.strictEqual(matRes.status, 200);
      const matBody = await matRes.json();
      assert.strictEqual(matBody.data.matrix.length, 1);
      assert.strictEqual(matBody.data.matrix[0].cells[0].status, 'CORRECT');
      assert.strictEqual(matBody.data.matrix[0].cells[1].status, 'CORRECT');
    });

    // ---------------------------------------------------------
    // Stage 4 Tests: Question Bank Pool, Topic Breakdown & Dept Comparison
    // ---------------------------------------------------------
    await test('Stage 4: Balanced Question Bank pool selection & topic/department analytics', async () => {
      await dbRun(
        `INSERT INTO question_bank (id, creator_id, category, title, question_text, question_type, difficulty, marks, options_data)
         VALUES ('qb-e1', ?, 'TQM', 'Easy Bank Q', 'Easy Bank Q', 'MCQ_SINGLE', 'EASY', 1, ?)`,
        [teacherId, JSON.stringify([{ id: 'o1', option_key: 'A', option_text: 'Yes', is_correct: true }, { id: 'o2', option_key: 'B', option_text: 'No', is_correct: false }])]
      );
      await dbRun(
        `INSERT INTO question_bank (id, creator_id, category, title, question_text, question_type, difficulty, marks, options_data)
         VALUES ('qb-m1', ?, 'TQM', 'Medium Bank Q', 'Medium Bank Q', 'MCQ_SINGLE', 'MEDIUM', 2, ?)`,
        [teacherId, JSON.stringify([{ id: 'o3', option_key: 'A', option_text: 'Right', is_correct: true }, { id: 'o4', option_key: 'B', option_text: 'Wrong', is_correct: false }])]
      );

      const poolQuizRes = await fetch(`${BASE}/quizzes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Balanced Pool Quiz',
          category: 'TQM',
          visibility: 'PUBLIC',
          questionPoolRules: { category: 'TQM', easy: 1, medium: 1, hard: 0 },
          questions: [{ question_text: 'Placeholder', question_type: 'TRUE_FALSE', marks: 1, options: [{ option_key: 'A', option_text: 'True', is_correct: true }, { option_key: 'B', option_text: 'False', is_correct: false }] }]
        })
      });
      const poolQuizId = (await poolQuizRes.json()).data.quiz.id;
      await fetch(`${BASE}/quizzes/${poolQuizId}/publish`, { method: 'POST', headers: { Authorization: `Bearer ${teacherTok}` } });

      // Assign to student A and start
      await fetch(`${BASE}/assignments`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherTok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId: poolQuizId, title: 'Pool Assign', scopeType: 'INDIVIDUAL', targetStudents: [studentAId] })
      });

      const startPool = await fetch(`${BASE}/attempts/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentATok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId: poolQuizId })
      });
      assert.strictEqual(startPool.status, 201);
      const poolQs = (await startPool.json()).data.questions;
      assert.strictEqual(poolQs.length, 2);

      // Topic breakdown & department comparison
      const qIns = await fetch(`${BASE}/analytics/teacher/insights/questions`, { headers: { Authorization: `Bearer ${teacherTok}` } });
      const qInsBody = await qIns.json();
      assert.ok(Array.isArray(qInsBody.data.topicBreakdown) && qInsBody.data.topicBreakdown.length >= 1);

      const deptComp = await fetch(`${BASE}/analytics/teacher/insights/sections?groupBy=department`, { headers: { Authorization: `Bearer ${teacherTok}` } });
      assert.strictEqual(deptComp.status, 200);
      const deptBody = await deptComp.json();
      assert.strictEqual(deptBody.data.groupBy, 'department');
      assert.strictEqual(deptBody.data.comparisons.length, 1);
    });

    console.log(`\n=================================================`);
    console.log(`ENHANCEMENTS SUMMARY: ${passed} PASSED | ${failed} FAILED (Total ${passed + failed})`);
    console.log(`=================================================\n`);
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    server.close();
  }
})();
