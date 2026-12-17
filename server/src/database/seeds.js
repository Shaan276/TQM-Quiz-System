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

    await dbRun(
      `INSERT OR IGNORE INTO calendar_events (id, organization_id, title, category, start_at, end_at, description, department_id, class_id, section_id, audience, status, created_by)
       VALUES (?, ?, ?, ?, DATETIME('now', '+2 days'), DATETIME('now', '+2 days', '+3 hours'), ?, ?, ?, ?, 'ALL', 'SCHEDULED', ?)`,
      [inst.eventId, inst.orgId, inst.eventTitle, inst.eventCat, `${inst.name} scheduled academic event`, inst.deptId, inst.classId, inst.secId, inst.adminId],
      db
    );
  }
}

module.exports = {
  seedDemoAccounts
};