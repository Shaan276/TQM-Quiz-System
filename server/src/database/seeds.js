const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { dbGet, dbRun, dbAll, getDatabase } = require('./index');

function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Ensures demo accounts for Student, Teacher, Super Admin, and Org Admin exist
 * along with rich sample assessments and mistake notebook data.
 */
async function seedDemoAccounts(customDb = null) {
  const db = customDb || getDatabase();

  const password = 'Password123!';
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);

  const demoAccounts = [
    // Primary Qubeix Platform Accounts
    {
      id: 'qubeix-admin-uuid',
      email: 'admin@qubeix.com',
      name: 'Piyush SuperAdmin',
      role: 'SUPER_ADMIN',
      is_master_admin: 1
    },
    {
      id: 'qubeix-orgadmin-uuid',
      email: 'orgadmin@qubeix.com',
      name: 'Jordan Taylor',
      role: 'ORG_ADMIN'
    },
    {
      id: 'qubeix-teacher1-uuid',
      email: 'teacher1@qubeix.com',
      name: 'Prof. Sarah Jenkins',
      role: 'TEACHER'
    },
    {
      id: 'qubeix-teacher2-uuid',
      email: 'teacher2@qubeix.com',
      name: 'Prof. Alan Turing',
      role: 'TEACHER'
    },
    {
      id: 'qubeix-student1-uuid',
      email: 'student1@qubeix.com',
      name: 'Alex Rivera',
      role: 'STUDENT'
    },
    {
      id: 'qubeix-student2-uuid',
      email: 'student2@qubeix.com',
      name: 'Grace Hopper',
      role: 'STUDENT'
    },
    {
      id: 'qubeix-student3-uuid',
      email: 'student3@qubeix.com',
      name: 'Leonardo Euler',
      role: 'STUDENT'
    },
    // Compatibility aliases for automated test suites
    {
      id: 'demo-student-uuid',
      email: 'student@quizsystem.com',
      name: 'Alex Rivera',
      role: 'STUDENT'
    },
    {
      id: 'demo-teacher-uuid',
      email: 'teacher@quizsystem.com',
      name: 'Prof. Sarah Jenkins',
      role: 'TEACHER'
    },
    {
      id: 'demo-admin-uuid',
      email: 'admin@quizsystem.com',
      name: 'Piyush SuperAdmin',
      role: 'SUPER_ADMIN'
    },
    {
      id: 'demo-orgadmin-uuid',
      email: 'orgadmin@quizsystem.com',
      name: 'Jordan Taylor',
      role: 'ORG_ADMIN'
    },
    {
      id: 'qubeix-hod-uuid',
      email: 'hod@qubeix.com',
      name: 'Dr. Elena Vance (HOD)',
      role: 'TEACHER',
      is_hod: 1,
      hod_department_id: 'demo-dept-tqm',
      account_type: 'INSTITUTIONAL',
      organization_id: 'demo-org-uuid',
      permissions: ['enrollment:approve', 'analytics:org_view', 'analytics:dept_view', 'oversight:view']
    },
    {
      id: 'qubeix-support-uuid',
      email: 'support@qubeix.com',
      name: 'Samira Patel (Support)',
      role: 'SUPPORT',
      account_type: 'INSTITUTIONAL',
      organization_id: 'demo-org-uuid',
      permissions: []
    },
    {
      id: 'qubeix-evaluator-uuid',
      email: 'evaluator@qubeix.com',
      name: 'Dr. Meera Joshi (Evaluator)',
      role: 'EVALUATOR',
      account_type: 'INSTITUTIONAL',
      organization_id: 'demo-org-uuid',
      permissions: ['evaluation:grade', 'challenge:resolve', 'analytics:teacher_view', 'requests:resolve']
    },
    {
      id: 'qubeix-individual-uuid',
      email: 'individual@qubeix.com',
      name: 'Maya Lin (Individual)',
      role: 'TEACHER',
      account_type: 'INDIVIDUAL',
      organization_id: null,
      permissions: []
    },
    {
      id: 'qubeix-dual-ind-uuid',
      email: 'alex.dual@qubeix.com',
      name: 'Alex Rivera (Personal)',
      role: 'TEACHER',
      account_type: 'INDIVIDUAL',
      organization_id: null,
      permissions: []
    },
    {
      id: 'qubeix-dual-inst-uuid',
      email: 'alex.dual@qubeix.com',
      name: 'Alex Rivera (AITM Student)',
      role: 'STUDENT',
      account_type: 'INSTITUTIONAL',
      organization_id: 'demo-org-uuid',
      permissions: []
    }
  ];

  for (const acc of demoAccounts) {
    const permsJson = JSON.stringify(acc.permissions || []);
    const accType = acc.account_type || 'INSTITUTIONAL';
    const orgId = acc.organization_id !== undefined ? acc.organization_id : 'demo-org-uuid';
    const existing = await dbGet(
      `SELECT id FROM users WHERE LOWER(email) = ? AND account_type = ? AND COALESCE(organization_id, '') = COALESCE(?, '')`,
      [acc.email, accType, orgId || ''],
      db
    );
    if (!existing) {
      await dbRun(
        `INSERT INTO users (id, email, password_hash, name, role, account_type, permissions, is_verified, approval_status, organization_id, is_hod, hod_department_id, is_master_admin) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'APPROVED', ?, ?, ?, ?)`,
        [acc.id, acc.email, passwordHash, acc.name, acc.role, accType, permsJson, orgId, acc.is_hod ? 1 : 0, acc.hod_department_id || null, acc.is_master_admin ? 1 : 0],
        db
      );
      console.log(`[Seeds] Created Qubeix account: ${acc.email} (${accType}:${acc.role})`);
    } else {
      await dbRun(
        `UPDATE users SET name = ?, role = ?, account_type = ?, permissions = ?, is_verified = 1, approval_status = 'APPROVED', organization_id = ?, is_hod = ?, hod_department_id = ?, is_master_admin = ? WHERE id = ?`,
        [acc.name, acc.role, accType, permsJson, orgId, acc.is_hod ? 1 : 0, acc.hod_department_id || null, acc.is_master_admin ? 1 : 0, existing.id],
        db
      );
    }
  }

  // Check if sample published quiz exists
  const existingQuiz = await dbGet(`SELECT id FROM quizzes WHERE title = 'TQM Quality Standards & Six Sigma'`, [], db);
  if (!existingQuiz) {
    const quizId = 'qubeix-demo-quiz-tqm-0001';
    const teacher = await dbGet(`SELECT id FROM users WHERE email = 'teacher1@qubeix.com'`, [], db);
    const teacherId = teacher?.id || 'qubeix-teacher1-uuid';

    await dbRun(
      `INSERT INTO quizzes (
        id, creator_id, title, description, category, difficulty, tags,
        status, visibility, time_limit_sec, passing_percentage, show_explanations, version, published_version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', 'PUBLIC', 600, 60, 'AFTER_SUBMIT', 1, 1)`,
      [
        quizId,
        teacherId,
        'TQM Quality Standards & Six Sigma',
        'Official assessment covering Deming 14 points, Kaizen principles, Pareto 80/20 rule, and control limit calculations.',
        'TQM (Total Quality Management)',
        'MEDIUM',
        '["TQM", "Quality", "SixSigma"]'
      ],
      db
    );

    // Add 6 Questions
    const questionsData = [
      {
        text: 'Who developed the 14 Points for Management for Total Quality Management?',
        type: 'MCQ_SINGLE',
        marks: 2,
        explanation: 'W. Edwards Deming developed the 14 points for quality management.',
        options: [
          { key: 'A', text: 'Philip Crosby', isCorrect: 0 },
          { key: 'B', text: 'W. Edwards Deming', isCorrect: 1 },
          { key: 'C', text: 'Kaoru Ishikawa', isCorrect: 0 },
          { key: 'D', text: 'Joseph Juran', isCorrect: 0 }
        ]
      },
      {
        text: 'Which tools belong to the classical 7 QC Tools? (Select all that apply)',
        type: 'MCQ_MULTI',
        marks: 2,
        explanation: 'Pareto Charts, Fishbone Diagrams, and Check Sheets are part of the 7 QC tools.',
        options: [
          { key: 'A', text: 'Pareto Chart', isCorrect: 1 },
          { key: 'B', text: 'Fishbone (Ishikawa) Diagram', isCorrect: 1 },
          { key: 'C', text: 'Check Sheet', isCorrect: 1 },
          { key: 'D', text: 'Blockchain Ledger', isCorrect: 0 }
        ]
      },
      {
        text: 'In Lean and TQM, Kaizen refers to rapid discontinuous revolutionary change.',
        type: 'TRUE_FALSE',
        marks: 1,
        explanation: 'False. Kaizen means continuous incremental improvement, whereas Kaikaku represents radical transformation.',
        options: [
          { key: 'T', text: 'True', isCorrect: 0 },
          { key: 'F', text: 'False', isCorrect: 1 }
        ]
      },
      {
        text: 'The statistical 80/20 rule in defect analysis is named the ______ Principle.',
        type: 'FILL_BLANK',
        marks: 2,
        explanation: 'The Pareto Principle states that roughly 80% of consequences come from 20% of causes.',
        answer: 'Pareto'
      },
      {
        text: 'What does the abbreviation DMAIC stand for in Six Sigma methodologies?',
        type: 'SHORT_ANSWER',
        marks: 2,
        explanation: 'DMAIC stands for Define Measure Analyze Improve Control.',
        answer: 'Define Measure Analyze Improve Control'
      },
      {
        text: 'For a normal distribution with mean 50.0 and sigma 2.0, calculate the Upper Control Limit (UCL = mean + 3*sigma):',
        type: 'NUMERICAL',
        marks: 2,
        explanation: 'UCL = 50.0 + 3 * 2.0 = 56.0',
        answer: '56.0',
        tolerance: 0.1
      }
    ];

    const populatedForSnapshot = [];

    for (let i = 0; i < questionsData.length; i++) {
      const qd = questionsData[i];
      const qId = `qubeix-demo-q-${i + 1}`;

      await dbRun(
        `INSERT INTO questions (
          id, quiz_id, question_text, question_type, marks, time_limit_sec, explanation, sort_order, settings
        ) VALUES (?, ?, ?, ?, ?, 60, ?, ?, '{}')`,
        [qId, quizId, qd.text, qd.type, qd.marks, qd.explanation, i],
        db
      );

      const currentQObj = {
        id: qId,
        question_text: qd.text,
        question_type: qd.type,
        marks: qd.marks,
        time_limit_sec: 60,
        explanation: qd.explanation,
        sort_order: i,
        options: [],
        answers: []
      };

      if (qd.options) {
        for (let j = 0; j < qd.options.length; j++) {
          const opt = qd.options[j];
          const optId = `qubeix-demo-opt-${i + 1}-${j + 1}`;
          await dbRun(
            `INSERT INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [optId, qId, opt.key, opt.text, opt.isCorrect, j],
            db
          );
          currentQObj.options.push({
            id: optId,
            option_key: opt.key,
            option_text: opt.text,
            is_correct: opt.isCorrect
          });
        }
      } else {
        await dbRun(
          `INSERT INTO question_answers (id, question_id, expected_answer, is_case_sensitive, numeric_tolerance)
           VALUES (?, ?, ?, 0, ?)`,
          [generateUUID(), qId, qd.answer, qd.tolerance || 0.0],
          db
        );
        currentQObj.answers.push({
          expected_answer: qd.answer,
          is_case_sensitive: 0,
          numeric_tolerance: qd.tolerance || 0.0
        });
      }

      populatedForSnapshot.push(currentQObj);
    }

    // Version snapshot
    const snapshot = JSON.stringify({
      quiz: { id: quizId, title: 'TQM Quality Standards & Six Sigma' },
      questions: populatedForSnapshot,
      snapshotTimestamp: new Date().toISOString()
    });

    await dbRun(
      `INSERT INTO quiz_versions (id, quiz_id, version, title, snapshot_data, published_by)
       VALUES (?, ?, 1, 'TQM Quality Standards & Six Sigma', ?, ?)`,
      [generateUUID(), quizId, snapshot, teacherId],
      db
    );

    // Seed student sample attempt & mistake
    const student = await dbGet(`SELECT id FROM users WHERE email = 'student@quizsystem.com'`, [], db);
    if (student) {
      const attemptId = generateUUID();
      await dbRun(
        `INSERT INTO quiz_attempts (
          id, quiz_id, quiz_version, user_id, status, score, max_score, score_percentage,
          is_passed, total_questions, correct_answers, incorrect_answers, unanswered_count,
          time_limit_sec, started_at, submitted_at, time_taken_sec
        ) VALUES (?, ?, 1, ?, 'COMPLETED', 9.0, 11.0, 81.82, 1, 6, 5, 1, 0, 600,
          DATETIME('now', '-2 hours'), DATETIME('now', '-1 hours'), 245)`,
        [attemptId, quizId, student.id],
        db
      );

      // Seed mistake notebook entry for question 3 (Kaizen)
      const q3 = populatedForSnapshot.find(q => q.question_type === 'TRUE_FALSE');
      if (q3) {
        await dbRun(
          `INSERT INTO mistake_notebook (
            id, user_id, attempt_id, quiz_id, question_id, quiz_title, question_text,
            question_type, subject, user_answer, correct_answer, explanation, is_resolved, mistake_count
          ) VALUES (?, ?, ?, ?, ?, 'TQM Quality Standards & Six Sigma', ?, 'TRUE_FALSE',
            'TQM (Total Quality Management)', 'True', 'False', ?, 0, 1)`,
          [
            generateUUID(),
            student.id,
            attemptId,
            quizId,
            q3.id,
            q3.question_text,
            q3.explanation
          ],
          db
        );
      }
    }

    console.log('[Seeds] Seeded sample published quiz and student attempt.');
  }

  // -------------------------------------------------------------
  // Seed Phase P6 Institutional Structure, Enrollments & Assignments
  // -------------------------------------------------------------
  const existingOrg = await dbGet(`SELECT id FROM organizations WHERE id = 'demo-org-uuid'`, [], db);
  if (!existingOrg) {
    // 1. Organization
    await dbRun(`
      INSERT INTO organizations (id, name, code, type, dept_term, class_term)
      VALUES ('demo-org-uuid', 'Apex Institute of Technology & Management', 'AITM-TECH', 'COLLEGE', 'Department', 'Program')
    `, [], db);
  }

  // Update demo accounts to have organization_id
  await dbRun(`UPDATE users SET organization_id = 'demo-org-uuid' WHERE id IN ('demo-student-uuid', 'demo-teacher-uuid', 'demo-orgadmin-uuid', 'qubeix-student1-uuid', 'qubeix-teacher1-uuid', 'qubeix-orgadmin-uuid')`, [], db);

  const existingSec = await dbGet(`SELECT id FROM sections WHERE id = 'demo-sec-a'`, [], db);
  if (!existingSec) {
    // 2. Academic Year
    let ay = await dbGet(`SELECT id FROM academic_years WHERE organization_id = 'demo-org-uuid' LIMIT 1`, [], db);
    let ayId = ay ? ay.id : 'demo-ay-2025-2026';
    if (!ay) {
      await dbRun(`
        INSERT OR IGNORE INTO academic_years (id, organization_id, name, start_date, end_date, is_current)
        VALUES ('demo-ay-2025-2026', 'demo-org-uuid', '2025-2026', '2025-08-01', '2026-06-30', 1)
      `, [], db);
    }

    // 3. Departments
    await dbRun(`
      INSERT OR IGNORE INTO departments (id, organization_id, name, code, description)
      VALUES 
        ('demo-dept-tqm', 'demo-org-uuid', 'Total Quality & Operations', 'TQM-OPS', 'Industrial Engineering and Quality Assurance'),
        ('demo-dept-cse', 'demo-org-uuid', 'Computer Science & Engineering', 'CSE', 'Software Systems and Data Science')
    `, [], db);

    // 4. Classes (Programs)
    await dbRun(`
      INSERT OR IGNORE INTO classes (id, organization_id, department_id, name, code)
      VALUES 
        ('demo-class-btech', 'demo-org-uuid', 'demo-dept-tqm', 'B.Tech Operations & Quality', 'BTECH-OQ-Y3'),
        ('demo-class-mba', 'demo-org-uuid', 'demo-dept-tqm', 'MBA Quality Management', 'MBA-QM-Y1')
    `, [], db);

    // 5. Sections
    await dbRun(`
      INSERT OR IGNORE INTO sections (id, class_id, academic_year_id, name, capacity)
      VALUES 
        ('demo-sec-a', 'demo-class-btech', ?, 'Section A', 60),
        ('demo-sec-b', 'demo-class-btech', ?, 'Section B', 60)
    `, [ayId, ayId], db);

    // 6. Subjects
    await dbRun(`
      INSERT OR IGNORE INTO subjects (id, organization_id, department_id, name, code, description)
      VALUES 
        ('demo-sub-tqm', 'demo-org-uuid', 'demo-dept-tqm', 'Total Quality Management', 'TQM-301', 'Deming 14 principles, Kaizen, Six Sigma, Pareto charts'),
        ('demo-sub-sqc', 'demo-org-uuid', 'demo-dept-tqm', 'Statistical Quality Control', 'SQC-302', 'Control charts, acceptance sampling, process capability')
    `, [], db);

    // 7. Student Enrollment (Alex Rivera in Section A)
    await dbRun(`
      INSERT OR IGNORE INTO student_enrollments (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, roll_number, status, batch, admission_year, degree, stream)
      VALUES 
        ('demo-enroll-student', 'demo-student-uuid', 'demo-org-uuid', ?, 'demo-dept-tqm', 'demo-class-btech', 'demo-sec-a', '2410301049', 'ACTIVE', '2024-2028', 2024, 'B.Tech', 'Computer Science & Quality Engineering'),
        ('qubeix-enroll-student1', 'qubeix-student1-uuid', 'demo-org-uuid', ?, 'demo-dept-tqm', 'demo-class-btech', 'demo-sec-a', 'QUB-2026-001', 'ACTIVE', '2026-2030', 2026, 'B.Tech', 'Computer Science & Quality Engineering')
    `, [ayId, ayId], db);

    await dbRun(`
      UPDATE users SET department_id = 'demo-dept-tqm', faculty_school = 'School of Engineering & Technology', designation = 'Associate Professor'
      WHERE id IN ('demo-teacher-uuid', 'qubeix-teacher1-uuid') AND department_id IS NULL
    `, [], db);

    await dbRun(`
      UPDATE users SET department_id = 'demo-dept-tqm', faculty_school = 'School of Engineering & Technology', designation = 'Head of Department'
      WHERE id = 'qubeix-hod-uuid'
    `, [], db);

    await dbRun(`
      UPDATE users SET designation = 'Technical & Account Support Specialist'
      WHERE id = 'qubeix-support-uuid'
    `, [], db);

    await dbRun(`
      INSERT OR IGNORE INTO announcements (id, organization_id, author_id, title, body, audience_role, is_global)
      VALUES ('ann-welcome-aitm', 'demo-org-uuid', 'qubeix-orgadmin-uuid', 'Midterm Assessment Schedule Published', 'TQM Module 1 Midterm Assessment is open for Section A students. Please check your Assessment Calendar for submission windows.', 'ALL', 0)
    `, [], db);

    await dbRun(`
      INSERT OR IGNORE INTO support_tickets (id, requester_id, organization_id, workspace_scope, category, priority, status, subject, description)
      VALUES ('ticket-demo-1', 'qubeix-student1-uuid', 'demo-org-uuid', 'INSTITUTIONAL', 'PIN_JOIN', 'MEDIUM', 'OPEN', 'Unable to verify session PIN on mobile', 'Requesting help verifying live session PIN join flow on campus Wi-Fi.')
    `, [], db);

    // 8. Teacher Allocation (Prof. Sarah Jenkins teaches TQM-301 to Section A)
    await dbRun(`
      INSERT OR IGNORE INTO teacher_assignments (id, teacher_id, organization_id, academic_year_id, department_id, subject_id, class_id, section_id, is_active)
      VALUES 
        ('demo-alloc-teacher', 'demo-teacher-uuid', 'demo-org-uuid', ?, 'demo-dept-tqm', 'demo-sub-tqm', 'demo-class-btech', 'demo-sec-a', 1),
        ('qubeix-alloc-teacher1', 'qubeix-teacher1-uuid', 'demo-org-uuid', ?, 'demo-dept-tqm', 'demo-sub-tqm', 'demo-class-btech', 'demo-sec-a', 1)
    `, [ayId, ayId], db);

    // 9. Initial Assignment for Alex Rivera & student1: Assign the sample TQM quiz to Section A
    const sampleQuiz = await dbGet(`SELECT id FROM quizzes WHERE title = 'TQM Quality Standards & Six Sigma'`, [], db);
    if (sampleQuiz) {
      await dbRun(`
        INSERT OR IGNORE INTO academic_requests (
          id, request_code, request_type, workspace_scope, organization_id, department_id, class_id, section_id,
          student_id, assigned_teacher_id, quiz_id, question_id, subject, title, description, priority, status
        ) VALUES (
          'req-demo-clar-1', 'REQ-1001', 'QUESTION_CLARIFICATION', 'INSTITUTIONAL', 'demo-org-uuid', 'demo-dept-tqm', 'demo-class-btech', 'demo-sec-a',
          'qubeix-student1-uuid', 'qubeix-teacher1-uuid', ?, 'qubeix-demo-q-1', 'Total Quality Management',
          'Clarification: TQM Quality Standards & Six Sigma',
          'Could you clarify why Plan-Do-Check-Act (PDCA) is attributed to Deming/Shewhart in Q1?',
          'MEDIUM', 'PENDING'
        )
      `, [sampleQuiz.id], db);
      await dbRun(`
        INSERT OR IGNORE INTO request_status_history (id, request_id, from_status, to_status, actor_id, note)
        VALUES ('req-hist-demo-1', 'req-demo-clar-1', NULL, 'PENDING', 'qubeix-student1-uuid', 'Request submitted by student')
      `, [], db);

      const assignmentId = 'demo-assignment-tqm';
      await dbRun(`
        INSERT OR IGNORE INTO assignments (
          id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions,
          scope_type, target_sections, target_students, due_date, time_limit_sec, max_attempts, status
        ) VALUES (
          ?, 'demo-org-uuid', ?, 1, 'qubeix-teacher1-uuid', 'TQM Module 1 Midterm Assessment',
          'Please complete this comprehensive TQM evaluation within 10 minutes. Ensure full screen is maintained.',
          'SECTION', '["demo-sec-a"]', '[]', DATETIME('now', '+7 days'), 600, 2, 'PUBLISHED'
        )
      `, [assignmentId, sampleQuiz.id], db);

      // Snapshot recipients
      await dbRun(`
        INSERT OR IGNORE INTO assignment_recipients (
          id, assignment_id, student_id, section_id, source, status
        ) VALUES 
          ('demo-recip-student', ?, 'demo-student-uuid', 'demo-sec-a', 'SECTION', 'ASSIGNED'),
          ('qubeix-recip-student1', ?, 'qubeix-student1-uuid', 'demo-sec-a', 'SECTION', 'ASSIGNED')
      `, [assignmentId, assignmentId], db);
    }

    console.log('[Seeds] Seeded Phase P6 Institutional hierarchy, student enrollment, teacher allocation, and scoped assignment.');
  }

  // 10. Seed Real-World Demo Institutions (Amrapali University, IIT Delhi, MIET Haldwani, MBPG Haldwani)
  const realInstitutions = [
    {
      orgId: 'org-amrapali-haldwani',
      name: 'Amrapali University',
      code: 'AMRU-HLD',
      type: 'COLLEGE',
      website: 'https://amrapali.ac.in',
      address: 'Shiksha Nagar, Lamachaur, Kaladhungi Road, Haldwani - 263139, Uttarakhand',
      contactEmail: 'admin@amrapali.ac.in',
      ayId: 'ay-amrapali-2627',
      deptId: 'dept-amrapali-cs',
      deptName: 'Faculty of Technology & Computer Applications',
      deptCode: 'FTCA',
      classId: 'cls-amrapali-btech',
      className: 'B.Tech CSE',
      classCode: 'BT-CSE',
      secId: 'sec-amrapali-a',
      adminId: 'usr-amrapali-admin',
      adminEmail: 'orgadmin@amrapali.ac.in',
      adminName: 'Dr. Rakesh Joshi',
      teacherId: 'usr-amrapali-teacher',
      teacherEmail: 'teacher@amrapali.ac.in',
      teacherName: 'Prof. Neha Bisht',
      studentId: 'usr-amrapali-student',
      studentEmail: 'student@amrapali.ac.in',
      studentName: 'Aarav Pant',
      roll: 'AMRU-2026-014',
      eventId: 'ev-amrapali-1',
      eventTitle: 'Amrapali End-Semester Examination',
      eventCat: 'EXAMINATION'
    },
    {
      orgId: 'org-iit-delhi',
      name: 'Indian Institute of Technology Delhi (IIT Delhi)',
      code: 'IITD-DEL',
      type: 'COLLEGE',
      website: 'https://home.iitd.ac.in',
      address: 'Hauz Khas, New Delhi - 110016, India',
      contactEmail: 'admin@iitd.ac.in',
      ayId: 'ay-iitd-2627',
      deptId: 'dept-iitd-cse',
      deptName: 'Computer Science & Engineering',
      deptCode: 'CSE',
      classId: 'cls-iitd-btech',
      className: 'B.Tech Computer Science',
      classCode: 'CS1',
      secId: 'sec-iitd-a',
      adminId: 'usr-iitd-admin',
      adminEmail: 'orgadmin@iitd.ac.in',
      adminName: 'Prof. Vikramaditya Rao',
      teacherId: 'usr-iitd-teacher',
      teacherEmail: 'teacher@iitd.ac.in',
      teacherName: 'Prof. Ananya Sharma',
      studentId: 'usr-iitd-student',
      studentEmail: 'student@iitd.ac.in',
      studentName: 'Kabir Verma',
      roll: '2026CS10421',
      eventId: 'ev-iitd-1',
      eventTitle: 'IIT Delhi Minor-II Examination',
      eventCat: 'EXAMINATION'
    },
    {
      orgId: 'org-miet-haldwani',
      name: 'MIET Kumaon, Haldwani',
      code: 'MIET-HLD',
      type: 'COLLEGE',
      website: 'https://mietkumaon.ac.in',
      address: 'Kaladhungi Road, Haldwani - 263139, Nainital, Uttarakhand',
      contactEmail: 'admin@mietkumaon.ac.in',
      ayId: 'ay-miet-2627',
      deptId: 'dept-miet-cs',
      deptName: 'Department of Computer Science',
      deptCode: 'CS',
      classId: 'cls-miet-bca',
      className: 'BCA / B.Sc IT',
      classCode: 'BCA',
      secId: 'sec-miet-a',
      adminId: 'usr-miet-admin',
      adminEmail: 'orgadmin@mietkumaon.ac.in',
      adminName: 'Dr. Manoj Tiwari',
      teacherId: 'usr-miet-teacher',
      teacherEmail: 'teacher@mietkumaon.ac.in',
      teacherName: 'Prof. Priya Negi',
      studentId: 'usr-miet-student',
      studentEmail: 'student@mietkumaon.ac.in',
      studentName: 'Rohan Mehra',
      roll: 'MIET-2026-088',
      eventId: 'ev-miet-1',
      eventTitle: 'MIET Internal Assessment Week',
      eventCat: 'ASSESSMENT'
    },
    {
      orgId: 'org-mbpg-haldwani',
      name: 'MBPG College Haldwani',
      code: 'MBPG-HLD',
      type: 'COLLEGE',
      website: 'https://mbgpgcollege.org',
      address: 'Nainital Road, Haldwani - 263139, Nainital, Uttarakhand',
      contactEmail: 'admin@mbgpgcollege.org',
      ayId: 'ay-mbpg-2627',
      deptId: 'dept-mbpg-sci',
      deptName: 'Department of Sciences & Commerce',
      deptCode: 'DSC',
      classId: 'cls-mbpg-bsc',
      className: 'B.Sc / M.Sc',
      classCode: 'BSC',
      secId: 'sec-mbpg-a',
      adminId: 'usr-mbpg-admin',
      adminEmail: 'orgadmin@mbpg.ac.in',
      adminName: 'Dr. Suresh Chandra',
      teacherId: 'usr-mbpg-teacher',
      teacherEmail: 'teacher@mbpg.ac.in',
      teacherName: 'Prof. Kavita Rawat',
      studentId: 'usr-mbpg-student',
      studentEmail: 'student@mbpg.ac.in',
      studentName: 'Diya Kandpal',
      roll: 'MBPG-2026-205',
      eventId: 'ev-mbpg-1',
      eventTitle: 'MBPG Semester Practical Schedule',
      eventCat: 'INSTITUTIONAL_EVENT'
    }
  ];

  for (const inst of realInstitutions) {
    await dbRun(
      `INSERT OR IGNORE INTO organizations (id, name, code, type, status, contact_email, address, website, is_archived)
       VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?, 0)`,
      [inst.orgId, inst.name, inst.code, inst.type, inst.contactEmail, inst.address, inst.website],
      db
    );
    await dbRun(
      `INSERT OR IGNORE INTO academic_years (id, organization_id, name, start_date, end_date, is_current, is_archived)
       VALUES (?, ?, '2026-2027', '2026-07-01', '2027-06-30', 1, 0)`,
      [inst.ayId, inst.orgId],
      db
    );
    await dbRun(
      `INSERT OR IGNORE INTO departments (id, organization_id, name, code) VALUES (?, ?, ?, ?)`,
      [inst.deptId, inst.orgId, inst.deptName, inst.deptCode],
      db
    );
    await dbRun(
      `INSERT OR IGNORE INTO classes (id, organization_id, department_id, name, code) VALUES (?, ?, ?, ?, ?)`,
      [inst.classId, inst.orgId, inst.deptId, inst.className, inst.classCode],
      db
    );
    await dbRun(
      `INSERT OR IGNORE INTO sections (id, class_id, academic_year_id, name, capacity, semester) VALUES (?, ?, ?, 'A', 60, 1)`,
      [inst.secId, inst.classId, inst.ayId],
      db
    );

    const instUsers = [
      { id: inst.adminId, email: inst.adminEmail, name: inst.adminName, role: 'ORG_ADMIN' },
      { id: inst.teacherId, email: inst.teacherEmail, name: inst.teacherName, role: 'TEACHER' },
      { id: inst.studentId, email: inst.studentEmail, name: inst.studentName, role: 'STUDENT' }
    ];
    for (const u of instUsers) {
      await dbRun(
        `INSERT OR IGNORE INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, organization_id, department_id, account_status)
         VALUES (?, ?, ?, ?, ?, 'INSTITUTIONAL', 1, 'APPROVED', ?, ?, 'ACTIVE')`,
        [u.id, u.email, passwordHash, u.name, u.role, inst.orgId, inst.deptId],
        db
      );
    }

    await dbRun(
      `UPDATE organizations SET primary_admin_id = ? WHERE id = ? AND primary_admin_id IS NULL`,
      [inst.adminId, inst.orgId],
      db
    );

    await dbRun(
      `INSERT OR IGNORE INTO student_enrollments (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, roll_number, status, batch, admission_year)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', '2026-2030', 2026)`,
      [`enr-${inst.orgId}`, inst.studentId, inst.orgId, inst.ayId, inst.deptId, inst.classId, inst.secId, inst.roll],
      db
    );

    const subId = `sub-${inst.orgId}-1`;
    await dbRun(
      `INSERT OR IGNORE INTO subjects (id, organization_id, department_id, name, code) VALUES (?, ?, ?, ?, ?)`,
      [subId, inst.orgId, inst.deptId, `${inst.deptCode} Core & India Studies`, `${inst.deptCode}-101`],
      db
    );

    await dbRun(
      `INSERT OR IGNORE INTO teacher_assignments (id, teacher_id, organization_id, academic_year_id, department_id, subject_id, class_id, section_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [`ta-${inst.orgId}`, inst.teacherId, inst.orgId, inst.ayId, inst.deptId, subId, inst.classId, inst.secId],
      db
    );

    await dbRun(
      `INSERT OR IGNORE INTO calendar_events (id, organization_id, title, category, start_at, end_at, description, department_id, class_id, section_id, audience, status, created_by)
       VALUES (?, ?, ?, ?, DATETIME('now', '+2 days'), DATETIME('now', '+2 days', '+3 hours'), ?, ?, ?, ?, 'ALL', 'SCHEDULED', ?)`,
      [inst.eventId, inst.orgId, inst.eventTitle, inst.eventCat, `${inst.name} scheduled academic event`, inst.deptId, inst.classId, inst.secId, inst.adminId],
      db
    );
  }

  // 11. Massive Realistic Dataset (Additional Departments, Faculty, Students, Individual Users, Quizzes & Attempts)
  const massiveMarker = await dbGet(`SELECT id FROM users WHERE id = 'usr-mass-amru-s1'`, [], db);
  if (!massiveMarker) {
    const extraUsers = [
      // Amrapali University (Haldwani)
      { id: 'usr-mass-amru-hod', email: 'hod.cse@amrapali.ac.in', name: 'Dr. Hemant Joshi', role: 'TEACHER', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'EMP-AMRU-101' },
      { id: 'usr-mass-amru-t2', email: 'anita.rawat@amrapali.ac.in', name: 'Prof. Anita Rawat', role: 'TEACHER', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'EMP-AMRU-102' },
      { id: 'usr-mass-amru-t3', email: 'deepak.bhatt@amrapali.ac.in', name: 'Prof. Deepak Bhatt', role: 'TEACHER', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'EMP-AMRU-103' },
      { id: 'usr-mass-amru-s1', email: 'kunal.bisht@amrapali.ac.in', name: 'Kunal Bisht', role: 'STUDENT', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'AMRU-2026-101' },
      { id: 'usr-mass-amru-s2', email: 'ishita.pandey@amrapali.ac.in', name: 'Ishita Pandey', role: 'STUDENT', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'AMRU-2026-102' },
      { id: 'usr-mass-amru-s3', email: 'yash.upadhyay@amrapali.ac.in', name: 'Yash Upadhyay', role: 'STUDENT', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'AMRU-2026-103' },
      { id: 'usr-mass-amru-s4', email: 'sakshi.negi@amrapali.ac.in', name: 'Sakshi Negi', role: 'STUDENT', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'AMRU-2026-104' },
      { id: 'usr-mass-amru-s5', email: 'harsh.tiwari@amrapali.ac.in', name: 'Harsh Tiwari', role: 'STUDENT', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'AMRU-2026-105' },
      { id: 'usr-mass-amru-s6', email: 'tanvi.melkani@amrapali.ac.in', name: 'Tanvi Melkani', role: 'STUDENT', orgId: 'org-amrapali-haldwani', deptId: 'dept-amrapali-cs', classId: 'cls-amrapali-btech', secId: 'sec-amrapali-a', ayId: 'ay-amrapali-2627', roll: 'AMRU-2026-106' },

      // IIT Delhi
      { id: 'usr-mass-iitd-hod', email: 'hod.cse@iitd.ac.in', name: 'Prof. Subhashis Banerjee', role: 'TEACHER', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: 'FAC-IITD-201' },
      { id: 'usr-mass-iitd-t2', email: 'mausam.ai@iitd.ac.in', name: 'Prof. Mausam Kulkarni', role: 'TEACHER', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: 'FAC-IITD-202' },
      { id: 'usr-mass-iitd-t3', email: 'srikanta.b@iitd.ac.in', name: 'Prof. Srikanta Bedathur', role: 'TEACHER', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: 'FAC-IITD-203' },
      { id: 'usr-mass-iitd-s1', email: 'aarush.mehta@iitd.ac.in', name: 'Aarush Mehta', role: 'STUDENT', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: '2026CS10422' },
      { id: 'usr-mass-iitd-s2', email: 'naina.kapoor@iitd.ac.in', name: 'Naina Kapoor', role: 'STUDENT', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: '2026CS10423' },
      { id: 'usr-mass-iitd-s3', email: 'devansh.gupta@iitd.ac.in', name: 'Devansh Gupta', role: 'STUDENT', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: '2026CS10424' },
      { id: 'usr-mass-iitd-s4', email: 'riya.bansal@iitd.ac.in', name: 'Riya Bansal', role: 'STUDENT', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: '2026CS10425' },
      { id: 'usr-mass-iitd-s5', email: 'siddharth.jain@iitd.ac.in', name: 'Siddharth Jain', role: 'STUDENT', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: '2026CS10426' },
      { id: 'usr-mass-iitd-s6', email: 'anya.singhania@iitd.ac.in', name: 'Anya Singhania', role: 'STUDENT', orgId: 'org-iit-delhi', deptId: 'dept-iitd-cse', classId: 'cls-iitd-btech', secId: 'sec-iitd-a', ayId: 'ay-iitd-2627', roll: '2026CS10427' },

      // MIET Kumaon, Haldwani
      { id: 'usr-mass-miet-t2', email: 'sanjay.pant@mietkumaon.ac.in', name: 'Prof. Sanjay Pant', role: 'TEACHER', orgId: 'org-miet-haldwani', deptId: 'dept-miet-cs', classId: 'cls-miet-bca', secId: 'sec-miet-a', ayId: 'ay-miet-2627', roll: 'EMP-MIET-301' },
      { id: 'usr-mass-miet-t3', email: 'meenu.kapoor@mietkumaon.ac.in', name: 'Prof. Meenu Kapoor', role: 'TEACHER', orgId: 'org-miet-haldwani', deptId: 'dept-miet-cs', classId: 'cls-miet-bca', secId: 'sec-miet-a', ayId: 'ay-miet-2627', roll: 'EMP-MIET-302' },
      { id: 'usr-mass-miet-s1', email: 'aditya.karki@mietkumaon.ac.in', name: 'Aditya Karki', role: 'STUDENT', orgId: 'org-miet-haldwani', deptId: 'dept-miet-cs', classId: 'cls-miet-bca', secId: 'sec-miet-a', ayId: 'ay-miet-2627', roll: 'MIET-2026-089' },
      { id: 'usr-mass-miet-s2', email: 'pooja.bora@mietkumaon.ac.in', name: 'Pooja Bora', role: 'STUDENT', orgId: 'org-miet-haldwani', deptId: 'dept-miet-cs', classId: 'cls-miet-bca', secId: 'sec-miet-a', ayId: 'ay-miet-2627', roll: 'MIET-2026-090' },
      { id: 'usr-mass-miet-s3', email: 'nitin.dhami@mietkumaon.ac.in', name: 'Nitin Dhami', role: 'STUDENT', orgId: 'org-miet-haldwani', deptId: 'dept-miet-cs', classId: 'cls-miet-bca', secId: 'sec-miet-a', ayId: 'ay-miet-2627', roll: 'MIET-2026-091' },
      { id: 'usr-mass-miet-s4', email: 'simran.chauhan@mietkumaon.ac.in', name: 'Simran Chauhan', role: 'STUDENT', orgId: 'org-miet-haldwani', deptId: 'dept-miet-cs', classId: 'cls-miet-bca', secId: 'sec-miet-a', ayId: 'ay-miet-2627', roll: 'MIET-2026-092' },
      { id: 'usr-mass-miet-s5', email: 'rahul.belwal@mietkumaon.ac.in', name: 'Rahul Belwal', role: 'STUDENT', orgId: 'org-miet-haldwani', deptId: 'dept-miet-cs', classId: 'cls-miet-bca', secId: 'sec-miet-a', ayId: 'ay-miet-2627', roll: 'MIET-2026-093' },

      // MBPG College Haldwani
      { id: 'usr-mass-mbpg-t2', email: 'pankaj.sah@mbpg.ac.in', name: 'Dr. Pankaj Sah', role: 'TEACHER', orgId: 'org-mbpg-haldwani', deptId: 'dept-mbpg-sci', classId: 'cls-mbpg-bsc', secId: 'sec-mbpg-a', ayId: 'ay-mbpg-2627', roll: 'EMP-MBPG-401' },
      { id: 'usr-mass-mbpg-t3', email: 'sunita.upreti@mbpg.ac.in', name: 'Dr. Sunita Upreti', role: 'TEACHER', orgId: 'org-mbpg-haldwani', deptId: 'dept-mbpg-sci', classId: 'cls-mbpg-bsc', secId: 'sec-mbpg-a', ayId: 'ay-mbpg-2627', roll: 'EMP-MBPG-402' },
      { id: 'usr-mass-mbpg-s1', email: 'bhavna.lohani@mbpg.ac.in', name: 'Bhavna Lohani', role: 'STUDENT', orgId: 'org-mbpg-haldwani', deptId: 'dept-mbpg-sci', classId: 'cls-mbpg-bsc', secId: 'sec-mbpg-a', ayId: 'ay-mbpg-2627', roll: 'MBPG-2026-206' },
      { id: 'usr-mass-mbpg-s2', email: 'gaurav.pande@mbpg.ac.in', name: 'Gaurav Pande', role: 'STUDENT', orgId: 'org-mbpg-haldwani', deptId: 'dept-mbpg-sci', classId: 'cls-mbpg-bsc', secId: 'sec-mbpg-a', ayId: 'ay-mbpg-2627', roll: 'MBPG-2026-207' },
      { id: 'usr-mass-mbpg-s3', email: 'nikita.joshi@mbpg.ac.in', name: 'Nikita Joshi', role: 'STUDENT', orgId: 'org-mbpg-haldwani', deptId: 'dept-mbpg-sci', classId: 'cls-mbpg-bsc', secId: 'sec-mbpg-a', ayId: 'ay-mbpg-2627', roll: 'MBPG-2026-208' },
      { id: 'usr-mass-mbpg-s4', email: 'ankit.koranga@mbpg.ac.in', name: 'Ankit Koranga', role: 'STUDENT', orgId: 'org-mbpg-haldwani', deptId: 'dept-mbpg-sci', classId: 'cls-mbpg-bsc', secId: 'sec-mbpg-a', ayId: 'ay-mbpg-2627', roll: 'MBPG-2026-209' },
      { id: 'usr-mass-mbpg-s5', email: 'kajal.arya@mbpg.ac.in', name: 'Kajal Arya', role: 'STUDENT', orgId: 'org-mbpg-haldwani', deptId: 'dept-mbpg-sci', classId: 'cls-mbpg-bsc', secId: 'sec-mbpg-a', ayId: 'ay-mbpg-2627', roll: 'MBPG-2026-210' }
    ];

    for (const u of extraUsers) {
      await dbRun(
        `INSERT OR IGNORE INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, organization_id, department_id, account_status)
         VALUES (?, ?, ?, ?, ?, 'INSTITUTIONAL', 1, 'APPROVED', ?, ?, 'ACTIVE')`,
        [u.id, u.email, passwordHash, u.name, u.role, u.orgId, u.deptId],
        db
      );
      if (u.role === 'STUDENT') {
        await dbRun(
          `INSERT OR IGNORE INTO student_enrollments (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, roll_number, status, batch, admission_year)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', '2026-2030', 2026)`,
          [`enr-${u.id}`, u.id, u.orgId, u.ayId, u.deptId, u.classId, u.secId, u.roll],
          db
        );
      }
    }

    const individualUsers = [
      { id: 'usr-mass-ind-1', email: 'priya.ind@qubeix.com', name: 'Priya Malhotra' },
      { id: 'usr-mass-ind-2', email: 'rohan.ind@qubeix.com', name: 'Rohan Deshmukh' },
      { id: 'usr-mass-ind-3', email: 'meera.ind@qubeix.com', name: 'Meera Nair' },
      { id: 'usr-mass-ind-4', email: 'arjun.ind@qubeix.com', name: 'Arjun Sengupta' },
      { id: 'usr-mass-ind-5', email: 'sneha.ind@qubeix.com', name: 'Sneha Kulkarni' }
    ];
    for (const iu of individualUsers) {
      await dbRun(
        `INSERT OR IGNORE INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, account_status)
         VALUES (?, ?, ?, ?, 'TEACHER', 'INDIVIDUAL', 1, 'APPROVED', 'ACTIVE')`,
        [iu.id, iu.email, passwordHash, iu.name],
        db
      );
    }

    // Seed additional institutional quizzes with real India + College/Semester questions & attempts
    const extraQuizzes = [
      {
        id: 'quiz-mass-amru-1',
        title: 'India General Knowledge, Polity & B.Tech CSE Sem 1 Assessment',
        subject: 'India & Computer Science',
        orgId: 'org-amrapali-haldwani',
        creatorId: 'usr-amrapali-teacher',
        secId: 'sec-amrapali-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which constitutional body conducts elections to the Parliament and State Legislatures in India?', opts: ['Election Commission of India', 'NITI Aayog', 'UPSC', 'Finance Commission'], ans: 'Election Commission of India', exp: 'Article 324 vests superintendence of elections in the Election Commission of India.' },
          { type: 'MCQ_SINGLE', text: 'Which Indian space mission successfully soft-landed near the lunar south pole in August 2023?', opts: ['Chandrayaan-3', 'Mangalyaan', 'Aditya-L1', 'Gaganyaan'], ans: 'Chandrayaan-3', exp: 'Vikram lander of Chandrayaan-3 touched down near the lunar south pole on 23 August 2023.' },
          { type: 'TRUE_FALSE', text: 'In C programming, an array index starts at 0.', opts: ['True', 'False'], ans: 'True', exp: 'C uses zero-based indexing for arrays.' },
          { type: 'MCQ_SINGLE', text: 'Which city is widely known as the Silicon Valley of India?', opts: ['Bengaluru', 'Hyderabad', 'Pune', 'Chennai'], ans: 'Bengaluru', exp: 'Bengaluru is India’s primary IT and startup hub.' }
        ]
      },
      {
        id: 'quiz-mass-iitd-1',
        title: 'India Science, Space & Machine Learning Quiz (Sem 1)',
        subject: 'India Science & ML',
        orgId: 'org-iit-delhi',
        creatorId: 'usr-iitd-teacher',
        secId: 'sec-iitd-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Where is the headquarters of ISRO (Indian Space Research Organisation) located?', opts: ['Bengaluru', 'Sriharikota', 'Thiruvananthapuram', 'Ahmedabad'], ans: 'Bengaluru', exp: 'ISRO headquarters is at Antariksh Bhavan in Bengaluru.' },
          { type: 'MCQ_SINGLE', text: 'Which supervised learning algorithm separates classes using a hyperplane with maximum margin?', opts: ['Support Vector Machine', 'K-Means', 'Apriori', 'DBSCAN'], ans: 'Support Vector Machine', exp: 'SVMs find the maximum-margin hyperplane.' },
          { type: 'TRUE_FALSE', text: 'New Delhi is the capital of India and houses the Supreme Court of India.', opts: ['True', 'False'], ans: 'True', exp: 'The Supreme Court of India sits in New Delhi.' },
          { type: 'MCQ_SINGLE', text: 'What is India’s indigenous satellite navigation system called?', opts: ['NavIC', 'Galileo', 'GLONASS', 'BeiDou'], ans: 'NavIC', exp: 'Navigation with Indian Constellation (NavIC) is India’s regional navigation system.' }
        ]
      },
      {
        id: 'quiz-mass-miet-1',
        title: 'Digital India, Geography & DBMS Fundamentals (Sem 1)',
        subject: 'Digital India & DBMS',
        orgId: 'org-miet-haldwani',
        creatorId: 'usr-miet-teacher',
        secId: 'sec-miet-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which state in India is Haldwani located in?', opts: ['Uttarakhand', 'Himachal Pradesh', 'Uttar Pradesh', 'Bihar'], ans: 'Uttarakhand', exp: 'Haldwani is in Nainital district, Uttarakhand.' },
          { type: 'MCQ_SINGLE', text: 'In SQL, which command is used to remove all rows from a table without logging individual row deletions?', opts: ['TRUNCATE', 'SELECT', 'ALTER', 'GRANT'], ans: 'TRUNCATE', exp: 'TRUNCATE removes all rows quickly.' },
          { type: 'MCQ_SINGLE', text: 'UPI (Unified Payments Interface) in India was developed by which organization?', opts: ['NPCI', 'SEBI', 'TRAI', 'NABARD'], ans: 'NPCI', exp: 'National Payments Corporation of India (NPCI) developed UPI.' }
        ]
      },
      {
        id: 'quiz-mass-mbpg-1',
        title: 'Indian Constitution, Economy & Research Methods (Sem 1)',
        subject: 'Indian Polity & Research',
        orgId: 'org-mbpg-haldwani',
        creatorId: 'usr-mbpg-teacher',
        secId: 'sec-mbpg-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Who was the Chairman of the Drafting Committee of the Indian Constitution?', opts: ['Dr. B. R. Ambedkar', 'Dr. Rajendra Prasad', 'Jawaharlal Nehru', 'Sardar Patel'], ans: 'Dr. B. R. Ambedkar', exp: 'Dr. B. R. Ambedkar chaired the Drafting Committee.' },
          { type: 'MCQ_SINGLE', text: 'Which institution serves as the central bank of India?', opts: ['Reserve Bank of India', 'State Bank of India', 'NITI Aayog', 'SEBI'], ans: 'Reserve Bank of India', exp: 'RBI is India’s central bank.' },
          { type: 'TRUE_FALSE', text: 'A null hypothesis (H0) typically assumes there is no significant difference or relationship.', opts: ['True', 'False'], ans: 'True', exp: 'H0 represents the default no-effect assumption.' }
        ]
      }
    ];
    for (const qz of extraQuizzes) {
      await dbRun(
        `INSERT OR IGNORE INTO quizzes (id, title, category, description, creator_id, organization_id, status, visibility, time_limit_sec, passing_percentage, shuffle_questions, shuffle_options, version, published_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'PUBLIC', ?, 60, 1, 1, 1, 1)`,
        [qz.id, qz.title, qz.subject, `${qz.subject} — randomized college & semester assessment`, qz.creatorId, qz.orgId, qz.status, qz.timeLimit],
        db
      );

      const snapshotQuestions = [];
      for (let i = 0; i < qz.questions.length; i++) {
        const qq = qz.questions[i];
        const qId = `${qz.id}-q-${i + 1}`;
        await dbRun(
          `INSERT OR IGNORE INTO questions (id, quiz_id, question_text, question_type, marks, time_limit_sec, explanation, sort_order, settings)
           VALUES (?, ?, ?, ?, 1, 60, ?, ?, '{}')`,
          [qId, qz.id, qq.text, qq.type, qq.exp, i],
          db
        );

        const qOpts = [];
        for (let j = 0; j < qq.opts.length; j++) {
          const optText = qq.opts[j];
          const optId = `${qId}-opt-${j + 1}`;
          const optKey = String.fromCharCode(65 + j);
          const isCorrect = optText === qq.ans ? 1 : 0;
          await dbRun(
            `INSERT OR IGNORE INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [optId, qId, optKey, optText, isCorrect, j],
            db
          );
          qOpts.push({ id: optId, option_key: optKey, option_text: optText, is_correct: isCorrect });
        }

        snapshotQuestions.push({
          id: qId,
          question_text: qq.text,
          question_type: qq.type,
          marks: 1,
          time_limit_sec: 60,
          explanation: qq.exp,
          sort_order: i,
          options: qOpts,
          answers: []
        });
      }

      await dbRun(
        `INSERT OR IGNORE INTO quiz_versions (id, quiz_id, version, title, snapshot_data, published_by)
         VALUES (?, ?, 1, ?, ?, ?)`,
        [`qv-${qz.id}`, qz.id, qz.title, JSON.stringify({ quiz: { id: qz.id, title: qz.title }, questions: snapshotQuestions }), qz.creatorId],
        db
      );

      await dbRun(
        `INSERT OR IGNORE INTO assignments (id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions, scope_type, target_sections, target_students, due_date, time_limit_sec, max_attempts, status)
         VALUES (?, ?, ?, 1, ?, ?, 'Randomized India & College Sem 1 Assessment. Shuffled questions and options enabled.', 'SECTION', ?, '[]', DATETIME('now', '+7 days'), ?, 3, 'PUBLISHED')`,
        [`asgn-${qz.id}`, qz.orgId, qz.id, qz.creatorId, qz.title, JSON.stringify([qz.secId]), qz.timeLimit],
        db
      );
    }

    const extraAttempts = [
      { id: 'att-mass-1', quizId: 'quiz-mass-amru-1', userId: 'usr-amrapali-student', score: 17, max: 20, pct: 85.0 },
      { id: 'att-mass-2', quizId: 'quiz-mass-amru-1', userId: 'usr-mass-amru-s1', score: 15, max: 20, pct: 75.0 },
      { id: 'att-mass-3', quizId: 'quiz-mass-amru-1', userId: 'usr-mass-amru-s2', score: 19, max: 20, pct: 95.0 },
      { id: 'att-mass-4', quizId: 'quiz-mass-iitd-1', userId: 'usr-iitd-student', score: 27, max: 30, pct: 90.0 },
      { id: 'att-mass-5', quizId: 'quiz-mass-iitd-1', userId: 'usr-mass-iitd-s1', score: 24, max: 30, pct: 80.0 },
      { id: 'att-mass-6', quizId: 'quiz-mass-miet-1', userId: 'usr-miet-student', score: 13, max: 15, pct: 86.67 },
      { id: 'att-mass-7', quizId: 'quiz-mass-mbpg-1', userId: 'usr-mbpg-student', score: 16, max: 20, pct: 80.0 }
    ];
    for (const att of extraAttempts) {
      await dbRun(
        `INSERT OR IGNORE INTO quiz_attempts (id, quiz_id, quiz_version, user_id, status, score, max_score, score_percentage, is_passed, total_questions, correct_answers, incorrect_answers, unanswered_count, time_limit_sec, started_at, submitted_at, time_taken_sec)
         VALUES (?, ?, 1, ?, 'COMPLETED', ?, ?, ?, 1, 10, 8, 2, 0, 1200, DATETIME('now', '-3 hours'), DATETIME('now', '-2 hours'), 540)`,
        [att.id, att.quizId, att.userId, att.score, att.max, att.pct],
        db
      );
    }

    console.log('[Seeds] Seeded massive realistic dataset (37+ institutional/individual accounts, quizzes, and attempts).');
  }

  // 12. Ensure 4 additional quizzes for Prof. Neha Bisht (Amrapali) exist even on already-seeded DBs
  const nehaQuizzesMarker = await dbGet(`SELECT id FROM quizzes WHERE id = 'quiz-mass-amru-5'`, [], db);
  if (!nehaQuizzesMarker) {
    const nehaExtraQuizzes = [
      {
        id: 'quiz-mass-amru-2',
        title: 'Data Structures & Algorithms (B.Tech CSE Sem 3)',
        subject: 'Data Structures & Algorithms',
        orgId: 'org-amrapali-haldwani',
        creatorId: 'usr-amrapali-teacher',
        secId: 'sec-amrapali-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'What is the worst-case time complexity of binary search on a sorted array of size n?', opts: ['O(log n)', 'O(n)', 'O(n log n)', 'O(1)'], ans: 'O(log n)', exp: 'Binary search halves the search space at each step.' },
          { type: 'MCQ_SINGLE', text: 'Which data structure follows the FIFO (First-In, First-Out) principle?', opts: ['Queue', 'Stack', 'Binary Tree', 'Hash Table'], ans: 'Queue', exp: 'A queue processes elements in the order they arrive.' },
          { type: 'TRUE_FALSE', text: 'A stack can be used to evaluate postfix (Reverse Polish) expressions.', opts: ['True', 'False'], ans: 'True', exp: 'Postfix evaluation pushes operands onto a stack and pops them when encountering operators.' },
          { type: 'MCQ_SINGLE', text: 'Which traversal of a Binary Search Tree yields elements in sorted ascending order?', opts: ['Inorder', 'Preorder', 'Postorder', 'Level-order'], ans: 'Inorder', exp: 'Inorder traversal (Left, Root, Right) visits BST keys in non-decreasing order.' },
          { type: 'MCQ_SINGLE', text: 'Which algorithm finds the shortest path from a single source in a graph with non-negative edge weights?', opts: ['Dijkstra’s Algorithm', 'Kruskal’s Algorithm', 'Prim’s Algorithm', 'Floyd-Warshall'], ans: 'Dijkstra’s Algorithm', exp: 'Dijkstra’s greedy algorithm computes single-source shortest paths for non-negative weights.' }
        ]
      },
      {
        id: 'quiz-mass-amru-3',
        title: 'Database Management Systems & SQL (B.Tech CSE Sem 4)',
        subject: 'Database Management Systems',
        orgId: 'org-amrapali-haldwani',
        creatorId: 'usr-amrapali-teacher',
        secId: 'sec-amrapali-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'In ACID properties of database transactions, what does the letter I stand for?', opts: ['Isolation', 'Integrity', 'Indexing', 'Inheritance'], ans: 'Isolation', exp: 'ACID stands for Atomicity, Consistency, Isolation, Durability.' },
          { type: 'MCQ_SINGLE', text: 'Which normal form eliminates transitive functional dependencies?', opts: ['3NF (Third Normal Form)', '1NF', '2NF', 'UNF'], ans: '3NF (Third Normal Form)', exp: '3NF requires 2NF and no transitive dependency of non-prime attributes on a candidate key.' },
          { type: 'TRUE_FALSE', text: 'A PRIMARY KEY column in SQL can contain NULL values.', opts: ['True', 'False'], ans: 'False', exp: 'Primary keys enforce both uniqueness and NOT NULL.' },
          { type: 'MCQ_SINGLE', text: 'Which SQL clause is used to filter grouped rows after GROUP BY?', opts: ['HAVING', 'WHERE', 'ORDER BY', 'DISTINCT'], ans: 'HAVING', exp: 'WHERE filters individual rows before grouping; HAVING filters groups.' },
          { type: 'MCQ_SINGLE', text: 'Which SQL JOIN returns all rows from the left table and matched rows from the right table?', opts: ['LEFT JOIN', 'INNER JOIN', 'CROSS JOIN', 'RIGHT JOIN'], ans: 'LEFT JOIN', exp: 'LEFT OUTER JOIN preserves all rows from the left table.' }
        ]
      },
      {
        id: 'quiz-mass-amru-4',
        title: 'Operating Systems & Computer Networks (B.Tech CSE Sem 5)',
        subject: 'Operating Systems & Networks',
        orgId: 'org-amrapali-haldwani',
        creatorId: 'usr-amrapali-teacher',
        secId: 'sec-amrapali-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which CPU scheduling algorithm allocates the CPU to the process with the smallest next CPU burst?', opts: ['Shortest Job First (SJF)', 'First-Come, First-Served', 'Round Robin', 'Priority Aging'], ans: 'Shortest Job First (SJF)', exp: 'SJF minimizes average waiting time by running the shortest burst first.' },
          { type: 'MCQ_SINGLE', text: 'Which layer of the OSI model is responsible for end-to-end reliability and flow control (e.g., TCP)?', opts: ['Transport Layer', 'Network Layer', 'Data Link Layer', 'Session Layer'], ans: 'Transport Layer', exp: 'Layer 4 (Transport) provides TCP/UDP end-to-end delivery.' },
          { type: 'TRUE_FALSE', text: 'Thrashing occurs when a system spends more time paging than executing instructions.', opts: ['True', 'False'], ans: 'True', exp: 'Excessive page faults degrade CPU utilization.' },
          { type: 'MCQ_SINGLE', text: 'What is the default port number for HTTPS traffic?', opts: ['443', '80', '22', '53'], ans: '443', exp: 'HTTPS uses TCP port 443.' },
          { type: 'MCQ_SINGLE', text: 'Which condition is NOT one of Coffman’s four necessary conditions for deadlock?', opts: ['Preemption', 'Mutual Exclusion', 'Hold and Wait', 'Circular Wait'], ans: 'Preemption', exp: 'Deadlock requires No Preemption (alongside Mutual Exclusion, Hold and Wait, and Circular Wait).' }
        ]
      },
      {
        id: 'quiz-mass-amru-5',
        title: 'Total Quality Management & Six Sigma (B.Tech / MBA)',
        subject: 'Total Quality Management',
        orgId: 'org-amrapali-haldwani',
        creatorId: 'usr-amrapali-teacher',
        secId: 'sec-amrapali-a',
        status: 'PUBLISHED',
        timeLimit: 900,
        questions: [
          { type: 'MCQ_SINGLE', text: 'What does DMAIC stand for in Six Sigma quality improvement?', opts: ['Define, Measure, Analyze, Improve, Control', 'Design, Manage, Assess, Inspect, Correct', 'Develop, Monitor, Audit, Implement, Check', 'Define, Model, Align, Integrate, Certify'], ans: 'Define, Measure, Analyze, Improve, Control', exp: 'DMAIC is the core data-driven Six Sigma improvement cycle.' },
          { type: 'MCQ_SINGLE', text: 'Which Japanese TQM philosophy means continuous incremental improvement?', opts: ['Kaizen', 'Kanban', 'Poka-Yoke', 'Gemba'], ans: 'Kaizen', exp: 'Kaizen refers to continuous improvement involving all employees.' },
          { type: 'TRUE_FALSE', text: 'Poka-Yoke refers to mistake-proofing mechanisms that prevent human errors before they occur.', opts: ['True', 'False'], ans: 'True', exp: 'Poka-Yoke designs out defects at the source.' },
          { type: 'MCQ_SINGLE', text: 'Who popularized the PDCA (Plan-Do-Check-Act) continuous improvement cycle?', opts: ['W. Edwards Deming', 'Frederick Taylor', 'Henry Gantt', 'Vilfredo Pareto'], ans: 'W. Edwards Deming', exp: 'Deming popularized the Shewhart/PDCA cycle in Japan and globally.' },
          { type: 'MCQ_SINGLE', text: 'Which quality tool uses a 80/20 bar-and-line chart to prioritize the vital few causes of defects?', opts: ['Pareto Chart', 'Fishbone Diagram', 'Control Chart', 'Scatter Diagram'], ans: 'Pareto Chart', exp: 'Pareto charts rank defect categories by frequency/impact.' }
        ]
      }
    ];
    for (const qz of nehaExtraQuizzes) {
      await dbRun(
        `INSERT OR IGNORE INTO quizzes (id, title, category, description, creator_id, organization_id, status, visibility, time_limit_sec, passing_percentage, shuffle_questions, shuffle_options, version, published_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'PUBLIC', ?, 60, 1, 1, 1, 1)`,
        [qz.id, qz.title, qz.subject, `${qz.subject} — randomized college & semester assessment`, qz.creatorId, qz.orgId, qz.status, qz.timeLimit],
        db
      );
      const snapshotQuestions = [];
      for (let i = 0; i < qz.questions.length; i++) {
        const qq = qz.questions[i];
        const qId = `${qz.id}-q-${i + 1}`;
        await dbRun(
          `INSERT OR IGNORE INTO questions (id, quiz_id, question_text, question_type, marks, time_limit_sec, explanation, sort_order, settings)
           VALUES (?, ?, ?, ?, 1, 60, ?, ?, '{}')`,
          [qId, qz.id, qq.text, qq.type, qq.exp, i],
          db
        );
        const qOpts = [];
        for (let j = 0; j < qq.opts.length; j++) {
          const optText = qq.opts[j];
          const optId = `${qId}-opt-${j + 1}`;
          const optKey = String.fromCharCode(65 + j);
          const isCorrect = optText === qq.ans ? 1 : 0;
          await dbRun(
            `INSERT OR IGNORE INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [optId, qId, optKey, optText, isCorrect, j],
            db
          );
          qOpts.push({ id: optId, option_key: optKey, option_text: optText, is_correct: isCorrect });
        }
        snapshotQuestions.push({
          id: qId,
          question_text: qq.text,
          question_type: qq.type,
          marks: 1,
          time_limit_sec: 60,
          explanation: qq.exp,
          sort_order: i,
          options: qOpts,
          answers: []
        });
      }
      await dbRun(
        `INSERT OR IGNORE INTO quiz_versions (id, quiz_id, version, title, snapshot_data, published_by)
         VALUES (?, ?, 1, ?, ?, ?)`,
        [`qv-${qz.id}`, qz.id, qz.title, JSON.stringify({ quiz: { id: qz.id, title: qz.title }, questions: snapshotQuestions }), qz.creatorId],
        db
      );
    }
    console.log('[Seeds] Seeded 4 additional quizzes for Prof. Neha Bisht.');
  }

  // 13. Seed 7 more quizzes for Prof. Neha Bisht (1 Live, 1 Student-Paced, 5 Formal Assessments with past & pending due dates)
  const nehaSevenMarker = await dbGet(`SELECT id FROM quizzes WHERE id = 'quiz-mass-amru-12'`, [], db);
  if (!nehaSevenMarker) {
    const nehaSevenQuizzes = [
      {
        id: 'quiz-mass-amru-6',
        title: 'Artificial Intelligence & Machine Learning Live Challenge (Sem 6)',
        subject: 'Artificial Intelligence & ML',
        deliveryMode: 'TIMED_TEACHER_PACED',
        dueOffset: '+5 days',
        dueSql: "DATETIME('now', '+5 days')",
        isPastDue: false,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which activation function outputs values strictly between 0 and 1?', opts: ['Sigmoid', 'ReLU', 'Leaky ReLU', 'Linear'], ans: 'Sigmoid', exp: 'The logistic sigmoid maps real numbers into (0, 1).' },
          { type: 'MCQ_SINGLE', text: 'Which algorithm is an unsupervised clustering method?', opts: ['K-Means', 'Logistic Regression', 'Decision Tree Classifier', 'Naive Bayes'], ans: 'K-Means', exp: 'K-Means partitions unlabeled data into K clusters.' },
          { type: 'TRUE_FALSE', text: 'Overfitting occurs when a model performs well on training data but poorly on unseen test data.', opts: ['True', 'False'], ans: 'True', exp: 'Overfitting memorizes noise in the training set.' },
          { type: 'MCQ_SINGLE', text: 'Which technique is commonly used to prevent overfitting in neural networks by randomly zeroing activations?', opts: ['Dropout', 'Gradient Explosion', 'One-Hot Encoding', 'Batch Normalization Only'], ans: 'Dropout', exp: 'Dropout randomly drops units during training to improve generalization.' }
        ]
      },
      {
        id: 'quiz-mass-amru-7',
        title: 'Web Technologies & React Full-Stack Exam (Sem 5)',
        subject: 'Web Technologies & React',
        deliveryMode: 'TIMED_SELF_PACED',
        dueOffset: '+4 days',
        dueSql: "DATETIME('now', '+4 days')",
        isPastDue: false,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which React hook is used to manage local component state in a functional component?', opts: ['useState', 'useRefOnly', 'useMemoize', 'useRoute'], ans: 'useState', exp: 'useState returns a stateful value and a setter function.' },
          { type: 'MCQ_SINGLE', text: 'Which HTTP status code indicates that a new resource was successfully created?', opts: ['201 Created', '200 OK', '204 No Content', '400 Bad Request'], ans: '201 Created', exp: '201 Created is returned after successful resource creation.' },
          { type: 'TRUE_FALSE', text: 'CORS headers are enforced by web browsers to control cross-origin HTTP requests.', opts: ['True', 'False'], ans: 'True', exp: 'Browsers enforce the Same-Origin Policy and CORS.' },
          { type: 'MCQ_SINGLE', text: 'In REST APIs, which HTTP method is idempotent and used to replace a resource?', opts: ['PUT', 'POST', 'CONNECT', 'TRACE'], ans: 'PUT', exp: 'PUT replaces the target resource idempotently.' }
        ]
      },
      {
        id: 'quiz-mass-amru-8',
        title: 'Computer Architecture & Microprocessors (Sem 3)',
        subject: 'Computer Architecture',
        deliveryMode: 'ASSESSMENT',
        dueOffset: '-5 days',
        dueSql: "DATETIME('now', '-5 days')",
        isPastDue: true,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which small, ultra-fast memory inside the CPU holds the address of the next instruction to execute?', opts: ['Program Counter (PC)', 'Accumulator', 'Cache L3', 'Virtual Page Table'], ans: 'Program Counter (PC)', exp: 'The Program Counter tracks the next instruction address.' },
          { type: 'MCQ_SINGLE', text: 'In pipelining, a hazard caused by an instruction depending on the result of a previous instruction is called?', opts: ['Data Hazard', 'Structural Hazard', 'Control Hazard', 'Bus Contention'], ans: 'Data Hazard', exp: 'RAW/WAR/WAW dependencies create data hazards.' },
          { type: 'TRUE_FALSE', text: 'RISC architectures typically use fixed-length instructions and a load/store memory model.', opts: ['True', 'False'], ans: 'True', exp: 'RISC emphasizes uniform instruction decoding and register-to-register ALU ops.' }
        ]
      },
      {
        id: 'quiz-mass-amru-9',
        title: 'Software Engineering & Agile Practices (Sem 6)',
        subject: 'Software Engineering',
        deliveryMode: 'ASSESSMENT',
        dueOffset: '-2 days',
        dueSql: "DATETIME('now', '-2 days')",
        isPastDue: true,
        questions: [
          { type: 'MCQ_SINGLE', text: 'In Scrum, what is the typical duration of a Sprint?', opts: ['1 to 4 weeks', '6 months', '1 year', '24 hours'], ans: '1 to 4 weeks', exp: 'Scrum sprints are time-boxed iterations of 1–4 weeks.' },
          { type: 'MCQ_SINGLE', text: 'Which testing level verifies the interaction between integrated modules or services?', opts: ['Integration Testing', 'Unit Testing', 'Alpha Testing', 'Smoke Testing'], ans: 'Integration Testing', exp: 'Integration testing checks interfaces and data flow across modules.' },
          { type: 'TRUE_FALSE', text: 'Regression testing ensures that recent code changes have not broken existing functionality.', opts: ['True', 'False'], ans: 'True', exp: 'Regression suites re-verify previously working features.' }
        ]
      },
      {
        id: 'quiz-mass-amru-10',
        title: 'Cloud Computing & DevOps Essentials (Sem 7)',
        subject: 'Cloud Computing & DevOps',
        deliveryMode: 'ASSESSMENT',
        dueOffset: '+3 days',
        dueSql: "DATETIME('now', '+3 days')",
        isPastDue: false,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which cloud service model provides virtualized computing resources over the internet (e.g., EC2)?', opts: ['IaaS', 'SaaS', 'PaaS', 'FaaS'], ans: 'IaaS', exp: 'Infrastructure as a Service (IaaS) supplies VMs, storage, and networking.' },
          { type: 'MCQ_SINGLE', text: 'Which tool is widely used for containerizing applications into portable images?', opts: ['Docker', 'Jenkins', 'Ansible', 'Prometheus'], ans: 'Docker', exp: 'Docker packages apps and dependencies into OCI containers.' },
          { type: 'TRUE_FALSE', text: 'CI/CD stands for Continuous Integration and Continuous Delivery/Deployment.', opts: ['True', 'False'], ans: 'True', exp: 'CI/CD automates building, testing, and deploying code.' }
        ]
      },
      {
        id: 'quiz-mass-amru-11',
        title: 'Cyber Security & Cryptography Fundamentals (Sem 7)',
        subject: 'Cyber Security',
        deliveryMode: 'ASSESSMENT',
        dueOffset: '+6 days',
        dueSql: "DATETIME('now', '+6 days')",
        isPastDue: false,
        questions: [
          { type: 'MCQ_SINGLE', text: 'Which cryptographic algorithm uses a public key for encryption and a private key for decryption?', opts: ['RSA (Asymmetric)', 'AES-256', 'SHA-256', 'ChaCha20'], ans: 'RSA (Asymmetric)', exp: 'RSA is an asymmetric public-key cryptosystem.' },
          { type: 'MCQ_SINGLE', text: 'What does SQL Injection exploit?', opts: ['Unsanitized user input in database queries', 'Weak Wi-Fi passwords', 'ARP spoofing', 'Buffer overflow in BIOS'], ans: 'Unsanitized user input in database queries', exp: 'Parameterized queries prevent SQL injection.' },
          { type: 'TRUE_FALSE', text: 'Hashing algorithms like SHA-256 are one-way functions designed not to be reversed.', opts: ['True', 'False'], ans: 'True', exp: 'Cryptographic hashes are preimage-resistant one-way digests.' }
        ]
      },
      {
        id: 'quiz-mass-amru-12',
        title: 'Discrete Mathematics & Graph Theory (Sem 2)',
        subject: 'Discrete Mathematics',
        deliveryMode: 'ASSESSMENT',
        dueOffset: '-8 days',
        dueSql: "DATETIME('now', '-8 days')",
        isPastDue: true,
        questions: [
          { type: 'MCQ_SINGLE', text: 'In any undirected graph, the sum of degrees of all vertices equals?', opts: ['2 × Number of Edges', 'Number of Edges', 'Number of Vertices squared', '0'], ans: '2 × Number of Edges', exp: 'By the Handshaking Lemma, sum(deg) = 2|E|.' },
          { type: 'MCQ_SINGLE', text: 'How many edges does a connected tree with n vertices have?', opts: ['n - 1', 'n', 'n + 1', 'n(n - 1)/2'], ans: 'n - 1', exp: 'Every tree on n vertices has exactly n - 1 edges.' },
          { type: 'TRUE_FALSE', text: 'A complete graph K_n with n vertices has n(n - 1)/2 edges.', opts: ['True', 'False'], ans: 'True', exp: 'Each pair of distinct vertices is connected by one edge.' }
        ]
      }
    ];

    const amruOrgId = 'org-amrapali-haldwani';
    const amruTeacherId = 'usr-amrapali-teacher';
    const amruSecId = 'sec-amrapali-a';
    const amruStudentIds = ['usr-amrapali-student', 'usr-mass-amru-s1', 'usr-mass-amru-s2'];

    for (const qz of nehaSevenQuizzes) {
      await dbRun(
        `INSERT OR IGNORE INTO quizzes (id, title, category, description, creator_id, organization_id, status, visibility, delivery_mode, time_limit_sec, passing_percentage, shuffle_questions, shuffle_options, version, published_version)
         VALUES (?, ?, ?, ?, ?, ?, 'PUBLISHED', 'PUBLIC', ?, 900, 60, 1, 1, 1, 1)`,
        [qz.id, qz.title, qz.subject, `${qz.subject} — Amrapali University assessment`, amruTeacherId, amruOrgId, qz.deliveryMode],
        db
      );

      const snapshotQuestions = [];
      for (let i = 0; i < qz.questions.length; i++) {
        const qq = qz.questions[i];
        const qId = `${qz.id}-q-${i + 1}`;
        await dbRun(
          `INSERT OR IGNORE INTO questions (id, quiz_id, question_text, question_type, marks, time_limit_sec, explanation, sort_order, settings)
           VALUES (?, ?, ?, ?, 1, 60, ?, ?, '{}')`,
          [qId, qz.id, qq.text, qq.type, qq.exp, i],
          db
        );
        const qOpts = [];
        for (let j = 0; j < qq.opts.length; j++) {
          const optText = qq.opts[j];
          const optId = `${qId}-opt-${j + 1}`;
          const optKey = String.fromCharCode(65 + j);
          const isCorrect = optText === qq.ans ? 1 : 0;
          await dbRun(
            `INSERT OR IGNORE INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [optId, qId, optKey, optText, isCorrect, j],
            db
          );
          qOpts.push({ id: optId, option_key: optKey, option_text: optText, is_correct: isCorrect });
        }
        snapshotQuestions.push({
          id: qId,
          question_text: qq.text,
          question_type: qq.type,
          marks: 1,
          time_limit_sec: 60,
          explanation: qq.exp,
          sort_order: i,
          options: qOpts,
          answers: []
        });
      }

      await dbRun(
        `INSERT OR IGNORE INTO quiz_versions (id, quiz_id, version, title, snapshot_data, published_by)
         VALUES (?, ?, 1, ?, ?, ?)`,
        [`qv-${qz.id}`, qz.id, qz.title, JSON.stringify({ quiz: { id: qz.id, title: qz.title }, questions: snapshotQuestions }), amruTeacherId],
        db
      );

      // Create assignment with past or pending due_date + recipients
      const asgnId = `asgn-${qz.id}`;
      await dbRun(
        `INSERT OR IGNORE INTO assignments (id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions, scope_type, target_sections, target_students, due_date, time_limit_sec, max_attempts, status)
         VALUES (?, ?, ?, 1, ?, ?, ?, 'SECTION', ?, '[]', ${qz.dueSql}, 900, 2, 'PUBLISHED')`,
        [asgnId, amruOrgId, qz.id, amruTeacherId, `${qz.title} (${qz.isPastDue ? 'Closed' : 'Upcoming'})`, `${qz.subject} scheduled assessment`, JSON.stringify([amruSecId])],
        db
      );

      for (let sIdx = 0; sIdx < amruStudentIds.length; sIdx++) {
        const sId = amruStudentIds[sIdx];
        const recipStatus = qz.isPastDue ? (sIdx === 0 ? 'OVERDUE' : 'SUBMITTED') : 'ASSIGNED';
        const scoreVal = recipStatus === 'SUBMITTED' ? 80 : null;
        const passedVal = recipStatus === 'SUBMITTED' ? 1 : null;
        await dbRun(
          `INSERT OR IGNORE INTO assignment_recipients (id, assignment_id, student_id, section_id, source, status, score, is_passed)
           VALUES (?, ?, ?, ?, 'SECTION', ?, ?, ?)`,
          [`recip-${qz.id}-${sIdx + 1}`, asgnId, sId, amruSecId, recipStatus, scoreVal, passedVal],
          db
        );
      }
    }
    console.log('[Seeds] Seeded 7 additional quizzes for Prof. Neha Bisht (1 Live, 1 Student-Paced, 5 Formal with past & pending due dates).');
  }

  // 11. Ensure Prof. Neha Bisht is assigned B.Tech CSE Sec A with 10+ students,
  //     a Short Answer & Mixed Assessment, self-paced attempts, and live-hosted history.
  const nehaSecAMarker = await dbGet(`SELECT id FROM quiz_sessions WHERE id = 'sess-amru-neha-hist-1'`, [], db);
  if (!nehaSecAMarker) {
    const amruOrgId = 'org-amrapali-haldwani';
    const amruTeacherId = 'usr-amrapali-teacher';
    const amruSecId = 'sec-amrapali-a';
    const extraAmruStudents = [
      { id: 'usr-mass-amru-s7', email: 'rohit.bisht@amrapali.ac.in', name: 'Rohit Bisht', roll: 'AMRU-2026-107' },
      { id: 'usr-mass-amru-s8', email: 'divya.pant@amrapali.ac.in', name: 'Divya Pant', roll: 'AMRU-2026-108' },
      { id: 'usr-mass-amru-s9', email: 'manish.joshi@amrapali.ac.in', name: 'Manish Joshi', roll: 'AMRU-2026-109' },
      { id: 'usr-mass-amru-s10', email: 'pooja.rawat@amrapali.ac.in', name: 'Pooja Rawat', roll: 'AMRU-2026-110' }
    ];
    for (const s of extraAmruStudents) {
      await dbRun(
        `INSERT OR IGNORE INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, organization_id, department_id, account_status)
         VALUES (?, ?, ?, ?, 'STUDENT', 'INSTITUTIONAL', 1, 'APPROVED', ?, 'dept-amrapali-cs', 'ACTIVE')`,
        [s.id, s.email, passwordHash, s.name, amruOrgId],
        db
      );
      await dbRun(
        `INSERT OR IGNORE INTO student_enrollments (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, roll_number, status, batch, admission_year)
         VALUES (?, ?, ?, 'ay-amrapali-2627', 'dept-amrapali-cs', 'cls-amrapali-btech', ?, ?, 'ACTIVE', '2026-2030', 2026)`,
        [`enr-${s.id}`, s.id, amruOrgId, amruSecId, s.roll],
        db
      );
    }

    const allAmruStudents = [
      { id: 'usr-amrapali-student', name: 'Aarav Pant' },
      { id: 'usr-mass-amru-s1', name: 'Kunal Bisht' },
      { id: 'usr-mass-amru-s2', name: 'Ishita Pandey' },
      { id: 'usr-mass-amru-s3', name: 'Yash Upadhyay' },
      { id: 'usr-mass-amru-s4', name: 'Sakshi Negi' },
      { id: 'usr-mass-amru-s5', name: 'Harsh Tiwari' },
      { id: 'usr-mass-amru-s6', name: 'Tanvi Melkani' },
      ...extraAmruStudents
    ];

    // Ensure subject & teacher allocation for Prof. Neha Bisht -> B.Tech CSE Sec A
    await dbRun(
      `INSERT OR IGNORE INTO subjects (id, organization_id, department_id, name, code, description, is_archived)
       VALUES ('sub-amrapali-tqm', ?, 'dept-amrapali-cs', 'Total Quality Management', 'TQM-401', 'Total Quality Management & Software Quality', 0)`,
      [amruOrgId],
      db
    );
    await dbRun(
      `INSERT OR IGNORE INTO teacher_assignments (id, teacher_id, organization_id, academic_year_id, department_id, subject_id, class_id, section_id, is_active)
       VALUES ('ta-amru-neha-tqm-a', ?, ?, 'ay-amrapali-2627', 'dept-amrapali-cs', 'sub-amrapali-tqm', 'cls-amrapali-btech', ?, 1)`,
      [amruTeacherId, amruOrgId, amruSecId],
      db
    );

    // Seed Short Answer & Mixed Assessment Quiz for Prof. Neha Bisht
    const saQuizId = 'quiz-mass-amru-sa';
    await dbRun(
      `INSERT OR IGNORE INTO quizzes (id, title, category, description, creator_id, organization_id, status, visibility, delivery_mode, time_limit_sec, passing_percentage, shuffle_questions, shuffle_options, version, published_version, require_evaluator_review)
       VALUES (?, 'TQM & Software Quality — Short Answer Mixed Assessment', 'TQM (Total Quality Management)', 'Includes MCQ, True/False, and Short Answer (exact variants, keyword matching, and manual review) questions.', ?, ?, 'PUBLISHED', 'PUBLIC', 'ASSESSMENT', 1200, 50, 0, 0, 1, 1, 1)`,
      [saQuizId, amruTeacherId, amruOrgId],
      db
    );

    const saQuestions = [
      {
        id: `${saQuizId}-q-1`,
        type: 'MCQ_SINGLE',
        text: 'Which continuous improvement cycle stands for Plan-Do-Check-Act?',
        marks: 1,
        exp: 'The PDCA (Deming) cycle structures iterative quality improvement.',
        settings: '{}',
        opts: ['PDCA Cycle', 'SDLC Waterfall', 'Critical Path Method', 'PERT Chart'],
        ans: 'PDCA Cycle',
        expectedText: null
      },
      {
        id: `${saQuizId}-q-2`,
        type: 'TRUE_FALSE',
        text: 'Statistical Process Control (SPC) helps differentiate common cause variation from special cause variation.',
        marks: 1,
        exp: 'Control charts separate inherent process noise from assignable causes.',
        settings: '{}',
        opts: ['True', 'False'],
        ans: 'True',
        expectedText: null
      },
      {
        id: `${saQuizId}-q-3`,
        type: 'SHORT_ANSWER',
        text: 'Expand the acronym DMAIC used in Six Sigma quality improvement.',
        marks: 2,
        exp: 'DMAIC stands for Define, Measure, Analyze, Improve, and Control.',
        settings: JSON.stringify({ evaluationMode: 'VARIANTS', acceptableVariants: ['Define Measure Analyze Improve Control', 'Define, Measure, Analyze, Improve, Control'] }),
        opts: [],
        ans: null,
        expectedText: 'Define, Measure, Analyze, Improve, Control'
      },
      {
        id: `${saQuizId}-q-4`,
        type: 'SHORT_ANSWER',
        text: 'Briefly define Total Quality Management (TQM) in one sentence.',
        marks: 2,
        exp: 'A good answer mentions organization-wide focus on quality, continuous improvement, and customer satisfaction.',
        settings: JSON.stringify({ evaluationMode: 'KEYWORDS', keywords: ['quality', 'customer', 'continuous', 'improvement'], minKeywordMatches: 2 }),
        opts: [],
        ans: null,
        expectedText: 'Organization-wide approach to continuous quality improvement focused on customer satisfaction.'
      },
      {
        id: `${saQuizId}-q-5`,
        type: 'SHORT_ANSWER',
        text: 'Explain one real-world example of Kaizen in a software engineering team.',
        marks: 4,
        exp: 'Manual grading question: look for small incremental improvements such as sprint retrospectives, automated linting, or reducing PR review time.',
        settings: JSON.stringify({ evaluationMode: 'MANUAL' }),
        opts: [],
        ans: null,
        expectedText: 'Small continuous improvements like regular sprint retrospectives or incremental CI/CD refinements.'
      }
    ];

    const saSnapshot = [];
    for (let i = 0; i < saQuestions.length; i++) {
      const qq = saQuestions[i];
      await dbRun(
        `INSERT OR IGNORE INTO questions (id, quiz_id, question_text, question_type, marks, time_limit_sec, explanation, sort_order, settings)
         VALUES (?, ?, ?, ?, ?, 120, ?, ?, ?)`,
        [qq.id, saQuizId, qq.text, qq.type, qq.marks, qq.exp, i, qq.settings],
        db
      );
      const qOpts = [];
      for (let j = 0; j < qq.opts.length; j++) {
        const optId = `${qq.id}-opt-${j + 1}`;
        const optKey = String.fromCharCode(65 + j);
        const isCorrect = qq.opts[j] === qq.ans ? 1 : 0;
        await dbRun(
          `INSERT OR IGNORE INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [optId, qq.id, optKey, qq.opts[j], isCorrect, j],
          db
        );
        qOpts.push({ id: optId, option_key: optKey, option_text: qq.opts[j], is_correct: isCorrect });
      }
      const qAns = [];
      if (qq.expectedText) {
        const ansId = `${qq.id}-ans-1`;
        await dbRun(
          `INSERT OR IGNORE INTO question_answers (id, question_id, expected_answer, is_case_sensitive, numeric_tolerance)
           VALUES (?, ?, ?, 0, 0.0)`,
          [ansId, qq.id, qq.expectedText],
          db
        );
        qAns.push({ id: ansId, expected_answer: qq.expectedText, is_case_sensitive: 0, numeric_tolerance: 0.0 });
      }
      saSnapshot.push({
        id: qq.id,
        question_text: qq.text,
        question_type: qq.type,
        marks: qq.marks,
        time_limit_sec: 120,
        explanation: qq.exp,
        sort_order: i,
        settings: JSON.parse(qq.settings),
        options: qOpts,
        answers: qAns
      });
    }

    await dbRun(
      `INSERT OR IGNORE INTO quiz_versions (id, quiz_id, version, title, snapshot_data, published_by)
       VALUES ('qv-quiz-mass-amru-sa', ?, 1, 'TQM & Software Quality — Short Answer Mixed Assessment', ?, ?)`,
      [saQuizId, JSON.stringify({ quiz: { id: saQuizId, title: 'TQM & Software Quality — Short Answer Mixed Assessment' }, questions: saSnapshot }), amruTeacherId],
      db
    );

    // Assign Short Answer Quiz to all 11 students in B.Tech CSE Sec A
    await dbRun(
      `INSERT OR IGNORE INTO assignments (id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions, scope_type, target_sections, target_students, due_date, time_limit_sec, max_attempts, status)
       VALUES ('asgn-quiz-mass-amru-sa', ?, ?, 1, ?, 'TQM Short Answer Mixed Assessment (B.Tech CSE Sec A)', 'Complete all MCQ, True/False, and Short Answer questions. Short answers are reviewed by your teacher.', 'SECTION', ?, '[]', DATETIME('now', '+7 days'), 1200, 2, 'PUBLISHED')`,
      [amruOrgId, saQuizId, amruTeacherId, JSON.stringify([amruSecId])],
      db
    );

    for (let i = 0; i < allAmruStudents.length; i++) {
      const stu = allAmruStudents[i];
      await dbRun(
        `INSERT OR IGNORE INTO assignment_recipients (id, assignment_id, student_id, section_id, source, status)
         VALUES (?, 'asgn-quiz-mass-amru-sa', ?, ?, 'SECTION', 'ASSIGNED')`,
        [`recip-amru-sa-${i + 1}`, stu.id, amruSecId],
        db
      );
    }

    // Seed completed self-paced attempts for B.Tech CSE Sec A students (so Assessment Results & Attempts has real data)
    for (let i = 0; i < Math.min(allAmruStudents.length, 8); i++) {
      const stu = allAmruStudents[i];
      const attId = `att-amru-sp-${i + 1}`;
      const score = 2 + (i % 2); // 2 or 3 out of 3
      const pct = Math.round((score / 3) * 100);
      await dbRun(
        `INSERT OR IGNORE INTO quiz_attempts (id, quiz_id, quiz_version, user_id, status, score, max_score, score_percentage, is_passed, total_questions, correct_answers, incorrect_answers, unanswered_count, time_limit_sec, submitted_at, time_taken_sec, idempotency_key)
         VALUES (?, 'quiz-mass-amru-7', 1, ?, 'COMPLETED', ?, 3, ?, ?, 3, ?, ?, 0, 900, DATETIME('now', '-1 days'), ?, ?)`,
        [attId, stu.id, score, pct, pct >= 60 ? 1 : 0, score, 3 - score, 180 + i * 25, `idem-amru-sp-${i + 1}`],
        db
      );
    }

    // Seed a completed live-hosted session for Prof. Neha Bisht
    const liveSessId = 'sess-amru-neha-hist-1';
    await dbRun(
      `INSERT OR IGNORE INTO quiz_sessions (id, quiz_id, quiz_version, host_id, join_code, status, current_question_index, total_questions, settings, ended_at)
       VALUES (?, 'quiz-mass-amru-1', 1, ?, 'NEHA-01', 'COMPLETED', 3, 4, ?, DATETIME('now', '-2 days'))`,
      [liveSessId, amruTeacherId, JSON.stringify({ deliveryMode: 'TIMED_TEACHER_PACED', shuffleQuestions: true, shuffleOptions: true, allowLateJoin: false })],
      db
    );
    for (let i = 0; i < allAmruStudents.length; i++) {
      const stu = allAmruStudents[i];
      const correctCount = 2 + (i % 3); // 2..4
      const pts = correctCount * 100 - i * 7;
      await dbRun(
        `INSERT OR IGNORE INTO session_participants (id, session_id, user_id, display_name, score, correct_count, rank, is_connected)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        [`sp-amru-hist-${i + 1}`, liveSessId, stu.id, stu.name, pts, correctCount, i + 1],
        db
      );
    }
    console.log('[Seeds] Ensured Prof. Neha Bisht has B.Tech CSE Sec A (11 students), Short Answer quiz, self-paced attempts, and live-hosted history.');
  }

  // 12. Seed Manual Descriptive Grading Quiz with submitted attempts awaiting teacher review
  const descEvalMarker = await dbGet(`SELECT id FROM quiz_attempts WHERE id = 'att-amru-desc-eval-1'`, [], db);
  if (!descEvalMarker) {
    const descQuizId = 'quiz-mass-amru-desc-eval';
    const amruOrgId = 'org-amrapali-haldwani';
    const amruTeacherId = 'usr-amrapali-teacher';
    const amruSecId = 'sec-amrapali-a';

    await dbRun(
      `INSERT OR IGNORE INTO quizzes (id, title, category, description, creator_id, organization_id, status, visibility, delivery_mode, time_limit_sec, passing_percentage, shuffle_questions, shuffle_options, version, published_version, require_evaluator_review)
       VALUES (?, 'Software Quality — Manual Descriptive Grading Lab', 'Total Quality Management', 'Mixed objective (MCQ) + descriptive short-answer assessment with student submissions awaiting manual grading.', ?, ?, 'PUBLISHED', 'PUBLIC', 'ASSESSMENT', 600, 50, 0, 0, 1, 1, 1)`,
      [descQuizId, amruTeacherId, amruOrgId],
      db
    );

    const descQuestions = [
      { id: `${descQuizId}-q1`, type: 'MCQ_SINGLE', text: 'Which quality principle emphasizes defect prevention over inspection?', marks: 100, opts: ['Total Quality Management', 'Post-release patching', 'Ad-hoc testing', 'Manual rework'], ans: 'Total Quality Management', settings: '{}' },
      { id: `${descQuizId}-q2`, type: 'TRUE_FALSE', text: 'Continuous feedback loops reduce software defect leakage into production.', marks: 100, opts: ['True', 'False'], ans: 'True', settings: '{}' },
      { id: `${descQuizId}-q3`, type: 'SHORT_ANSWER', text: 'Describe one practical way your team can reduce regression bugs before release.', marks: 100, opts: [], ans: null, settings: JSON.stringify({ short_answer_mode: 'MANUAL', evaluationMode: 'MANUAL' }) },
      { id: `${descQuizId}-q4`, type: 'SHORT_ANSWER', text: 'Explain how a Pareto chart helps prioritize software quality improvements.', marks: 100, opts: [], ans: null, settings: JSON.stringify({ short_answer_mode: 'MANUAL', evaluationMode: 'MANUAL' }) }
    ];

    for (let i = 0; i < descQuestions.length; i++) {
      const dq = descQuestions[i];
      await dbRun(
        `INSERT OR IGNORE INTO questions (id, quiz_id, question_text, question_type, marks, time_limit_sec, explanation, sort_order, settings)
         VALUES (?, ?, ?, ?, ?, 150, 'Manual grading evaluation reference.', ?, ?)`,
        [dq.id, descQuizId, dq.text, dq.type, dq.marks, i, dq.settings],
        db
      );
      for (let j = 0; j < dq.opts.length; j++) {
        await dbRun(
          `INSERT OR IGNORE INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [`${dq.id}-opt-${j + 1}`, dq.id, String.fromCharCode(65 + j), dq.opts[j], dq.opts[j] === dq.ans ? 1 : 0, j],
          db
        );
      }
    }

    await dbRun(
      `INSERT OR IGNORE INTO assignments (id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions, scope_type, target_sections, target_students, due_date, time_limit_sec, max_attempts, status)
       VALUES ('asgn-quiz-mass-amru-desc-eval', ?, ?, 1, ?, 'Manual Descriptive Grading Lab (B.Tech CSE Sec A)', 'MCQ items auto-grade immediately; descriptive items await teacher evaluation.', 'SECTION', ?, '[]', DATETIME('now', '+10 days'), 600, 2, 'PUBLISHED')`,
      [amruOrgId, descQuizId, amruTeacherId, JSON.stringify([amruSecId])],
      db
    );

    const submittedStudents = [
      { id: 'usr-amrapali-student', a1: 'Total Quality Management', a2: 'True', a3: 'Run automated CI regression suites and enforce PR code reviews before every merge.', a4: 'A Pareto chart uses the 80/20 rule to highlight the few defect categories causing most failures.' },
      { id: 'usr-mass-amru-s1', a1: 'Total Quality Management', a2: 'True', a3: 'Write unit and integration tests for critical paths and gate deployments with smoke tests.', a4: 'By sorting defect types by frequency, teams fix the highest-impact issues first.' },
      { id: 'usr-mass-amru-s2', a1: 'Total Quality Management', a2: 'True', a3: 'Use staging environments mirroring production and track flaky tests closely.', a4: 'It visually ranks problems from largest to smallest so resources focus on the vital few.' }
    ];

    for (let s = 0; s < submittedStudents.length; s++) {
      const stu = submittedStudents[s];
      const attId = `att-amru-desc-eval-${s + 1}`;
      await dbRun(
        `INSERT OR IGNORE INTO quiz_attempts (id, quiz_id, quiz_version, user_id, status, score, max_score, score_percentage, is_passed, total_questions, correct_answers, incorrect_answers, unanswered_count, time_limit_sec, submitted_at, time_taken_sec, idempotency_key)
         VALUES (?, ?, 1, ?, 'COMPLETED', 200, 200, 100, 1, 4, 2, 0, 0, 600, DATETIME('now', '-2 hours'), ?, ?)`,
        [attId, descQuizId, stu.id, 310 + s * 40, `idem-desc-eval-${s + 1}`],
        db
      );
      await dbRun(
        `INSERT OR IGNORE INTO assignment_recipients (id, assignment_id, student_id, section_id, source, status, attempt_id, score, is_passed)
         VALUES (?, 'asgn-quiz-mass-amru-desc-eval', ?, ?, 'SECTION', 'SUBMITTED', ?, 200, 1)`,
        [`recip-desc-eval-${s + 1}`, stu.id, amruSecId, attId],
        db
      );
      const ansRows = [
        { q: descQuestions[0], val: stu.a1, ok: 1, pts: 100, evald: 1, st: 'AUTO_GRADED', note: 'Correct MCQ answer' },
        { q: descQuestions[1], val: stu.a2, ok: 1, pts: 100, evald: 1, st: 'AUTO_GRADED', note: 'Correct True/False answer' },
        { q: descQuestions[2], val: stu.a3, ok: 0, pts: 0, evald: 0, st: 'PENDING_REVIEW', note: 'Will be evaluated soon (pending manual review)' },
        { q: descQuestions[3], val: stu.a4, ok: 0, pts: 0, evald: 0, st: 'PENDING_REVIEW', note: 'Will be evaluated soon (pending manual review)' }
      ];
      for (const r of ansRows) {
        await dbRun(
          `INSERT OR IGNORE INTO attempt_answers (id, attempt_id, question_id, question_type, user_answer, is_correct, earned_score, max_marks, is_evaluated, evaluation_status, evaluation_notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`aa-${attId}-${r.q.id}`, attId, r.q.id, r.q.type, r.val, r.ok, r.pts, r.q.marks, r.evald, r.st, r.note],
          db
        );
      }
    }
    console.log('[Seeds] Seeded Manual Descriptive Grading Lab with 3 submitted attempts awaiting teacher review.');
  }

  // 13. Seed realistic Support Tickets across statuses & categories
  const supportSeedMarker = await dbGet(`SELECT id FROM support_tickets WHERE id = 'tkt-seed-006'`, [], db);
  if (!supportSeedMarker) {
    const supportAgent = await dbGet(`SELECT id FROM users WHERE LOWER(email) = 'support@qubeix.com' LIMIT 1`, [], db);
    const supportAgentId = supportAgent?.id || null;
    const seedTickets = [
      {
        id: 'tkt-seed-001',
        requesterId: 'usr-amrapali-student',
        orgId: 'org-amrapali-haldwani',
        category: 'PIN_JOIN',
        priority: 'HIGH',
        status: 'OPEN',
        assignedTo: null,
        escalated: 0,
        subject: 'Unable to join live quiz room with PIN after refresh',
        description: 'I refreshed my browser during the DBMS live session and now my PIN entry says the lobby is closed. Can support check if late join can be enabled?',
        notes: ''
      },
      {
        id: 'tkt-seed-002',
        requesterId: 'usr-mass-amru-s1',
        orgId: 'org-amrapali-haldwani',
        category: 'LOGIN',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        assignedTo: supportAgentId,
        escalated: 0,
        subject: 'Verification link expired for college email login',
        description: 'My institutional verification link expired before I could click it. Please advise how to request a fresh verification token.',
        notes: 'Checked account metadata — student is enrolled in B.Tech CSE Sec A. Sent reset/verification instructions.'
      },
      {
        id: 'tkt-seed-003',
        requesterId: 'usr-mass-amru-s2',
        orgId: 'org-amrapali-haldwani',
        category: 'SUBMISSION',
        priority: 'URGENT',
        status: 'ESCALATED',
        assignedTo: supportAgentId,
        escalated: 1,
        subject: 'Accidental fullscreen exit auto-submitted assessment',
        description: 'A Windows battery popup pulled focus away from Chrome during my TQM assessment and triggered the 3-exit auto-submit rule. Requesting review.',
        notes: 'Escalated to course instructor & Org Admin — Support cannot alter exam submissions or marks.'
      },
      {
        id: 'tkt-seed-004',
        requesterId: 'usr-amrapali-teacher',
        orgId: 'org-amrapali-haldwani',
        category: 'BUG',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        assignedTo: supportAgentId,
        escalated: 0,
        subject: 'Slow cold-start load when opening Analytics after idle',
        description: 'After leaving the dashboard idle for ~5 minutes, the first refresh takes several seconds before metrics appear.',
        notes: 'Engineering deployed Postgres fast-path check and keep-alive pooling. Monitoring latency.'
      },
      {
        id: 'tkt-seed-005',
        requesterId: 'usr-mass-amru-s3',
        orgId: 'org-amrapali-haldwani',
        category: 'ACCOUNT_LINK',
        priority: 'LOW',
        status: 'RESOLVED',
        assignedTo: supportAgentId,
        escalated: 0,
        subject: 'How to keep Individual quizzes separate from College login?',
        description: 'I created an Individual account for self-study and want to make sure it does not mix with my Amrapali University grades.',
        notes: 'Confirmed workspace isolation via Individual vs Institutional tabs. User acknowledged and closed.'
      },
      {
        id: 'tkt-seed-006',
        requesterId: 'usr-mass-amru-s4',
        orgId: 'org-amrapali-haldwani',
        category: 'REGISTRATION',
        priority: 'MEDIUM',
        status: 'OPEN',
        assignedTo: null,
        escalated: 0,
        subject: 'Section enrollment showing pending approval for 2 days',
        description: 'I submitted my enrollment request for B.Tech CSE Section A with roll number AMRU-2026-104 and it is still awaiting approval.',
        notes: ''
      }
    ];
    for (const tk of seedTickets) {
      await dbRun(
        `INSERT OR IGNORE INTO support_tickets (id, requester_id, organization_id, workspace_scope, category, priority, status, assigned_to, escalated_to_admin, subject, description, resolution_notes)
         VALUES (?, ?, ?, 'INSTITUTIONAL', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [tk.id, tk.requesterId, tk.orgId, tk.category, tk.priority, tk.status, tk.assignedTo, tk.escalated, tk.subject, tk.description, tk.notes],
        db
      );
    }
    console.log('[Seeds] Seeded 6 realistic support tickets across OPEN, IN_PROGRESS, ESCALATED, and RESOLVED.');
  }

  // 14. Seed Evaluator for Amrapali University & grant Dr. Hemant Joshi HOD privileges
  const amruEvalMarker = await dbGet(`SELECT id FROM users WHERE id = 'usr-amrapali-evaluator'`, [], db);
  if (!amruEvalMarker) {
    await dbRun(
      `INSERT OR IGNORE INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, organization_id, department_id, account_status)
       VALUES ('usr-amrapali-evaluator', 'evaluator@amrapali.ac.in', ?, 'Dr. Kavita Rawat (Evaluator)', 'EVALUATOR', 'INSTITUTIONAL', 1, 'APPROVED', 'org-amrapali-haldwani', 'dept-amrapali-cs', 'ACTIVE')`,
      [passwordHash],
      db
    );
    await dbRun(
      `UPDATE users SET is_hod = 1, hod_department_id = 'dept-amrapali-cs' WHERE id = 'usr-mass-amru-hod' OR LOWER(email) = 'hod.cse@amrapali.ac.in'`,
      [],
      db
    );
    console.log('[Seeds] Seeded Amrapali University Evaluator (evaluator@amrapali.ac.in) and granted Dr. Hemant Joshi HOD privileges.');
  }
}

module.exports = {
  seedDemoAccounts
};