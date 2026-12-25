const { dbRun, dbGet, dbAll, getDatabase } = require('./index');

const MIGRATIONS = [
  {
    version: 1,
    name: '001_initial_auth_and_users',
    up: async (db) => {
      // 1. Users Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'LEARNER' CHECK (role IN ('CREATOR', 'LEARNER', 'ADMIN')),
          is_verified INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 2. Email Verification Tokens Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS email_verification_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT UNIQUE NOT NULL,
          expires_at DATETIME NOT NULL,
          used_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 3. Password Reset Tokens Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT UNIQUE NOT NULL,
          expires_at DATETIME NOT NULL,
          used_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 4. Refresh Tokens Table (Session Invalidation)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS refresh_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT UNIQUE NOT NULL,
          expires_at DATETIME NOT NULL,
          revoked_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 5. Audit Log Table (TQM & Security Traceability)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          details TEXT NOT NULL,
          ip_address TEXT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // Indexes for high performance
      await dbRun(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_email_tokens_user ON email_verification_tokens(user_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens(user_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);`, [], db);
    }
  },
  {
    version: 2,
    name: '002_quiz_studio_and_question_bank',
    up: async (db) => {
      // 1. Quizzes Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS quizzes (
          id TEXT PRIMARY KEY,
          creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'General',
          difficulty TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
          tags TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
          visibility TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC', 'PRIVATE')),
          cover_image_url TEXT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          published_version INTEGER NOT NULL DEFAULT 0,
          time_limit_sec INTEGER NOT NULL DEFAULT 0,
          passing_percentage INTEGER NOT NULL DEFAULT 60 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
          shuffle_questions INTEGER NOT NULL DEFAULT 0,
          shuffle_options INTEGER NOT NULL DEFAULT 0,
          negative_marking INTEGER NOT NULL DEFAULT 0,
          negative_marks_ratio REAL NOT NULL DEFAULT 0.25,
          show_explanations TEXT NOT NULL DEFAULT 'ALWAYS' CHECK (show_explanations IN ('ALWAYS', 'AFTER_SUBMIT', 'NEVER')),
          max_attempts INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 2. Quiz Versions (Snapshots on Publish for historical attempt preservation)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS quiz_versions (
          id TEXT PRIMARY KEY,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          version INTEGER NOT NULL,
          title TEXT NOT NULL,
          snapshot_data TEXT NOT NULL,
          published_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          published_by TEXT NOT NULL REFERENCES users(id),
          UNIQUE(quiz_id, version)
        );
      `, [], db);

      // 3. Questions Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS questions (
          id TEXT PRIMARY KEY,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          question_text TEXT NOT NULL,
          question_type TEXT NOT NULL CHECK (question_type IN ('MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE', 'FILL_BLANK', 'SHORT_ANSWER', 'NUMERICAL')),
          marks REAL NOT NULL DEFAULT 1.0 CHECK (marks > 0),
          time_limit_sec INTEGER NOT NULL DEFAULT 30,
          explanation TEXT NOT NULL DEFAULT '',
          sort_order INTEGER NOT NULL DEFAULT 0,
          media_url TEXT NULL,
          settings TEXT NOT NULL DEFAULT '{}',
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 4. Question Options Table (MCQ_SINGLE, MCQ_MULTI, TRUE_FALSE)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS question_options (
          id TEXT PRIMARY KEY,
          question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
          option_key TEXT NOT NULL,
          option_text TEXT NOT NULL,
          is_correct INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0
        );
      `, [], db);

      // 5. Question Text/Numeric Answers Table (FILL_BLANK, SHORT_ANSWER, NUMERICAL)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS question_answers (
          id TEXT PRIMARY KEY,
          question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
          expected_answer TEXT NOT NULL,
          is_case_sensitive INTEGER NOT NULL DEFAULT 0,
          numeric_tolerance REAL NOT NULL DEFAULT 0.0
        );
      `, [], db);

      // 6. Question Bank Table (Reusable questions library)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS question_bank (
          id TEXT PRIMARY KEY,
          creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          question_text TEXT NOT NULL,
          question_type TEXT NOT NULL CHECK (question_type IN ('MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE', 'FILL_BLANK', 'SHORT_ANSWER', 'NUMERICAL')),
          category TEXT NOT NULL DEFAULT 'General',
          difficulty TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
          tags TEXT NOT NULL DEFAULT '[]',
          marks REAL NOT NULL DEFAULT 1.0,
          explanation TEXT NOT NULL DEFAULT '',
          options_data TEXT NOT NULL DEFAULT '[]',
          settings TEXT NOT NULL DEFAULT '{}',
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // Indexes for fast lookups
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_quizzes_creator ON quizzes(creator_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_quizzes_status ON quizzes(status);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_quizzes_category ON quizzes(category);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_questions_quiz_sort ON questions(quiz_id, sort_order ASC);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_options_question ON question_options(question_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_answers_question ON question_answers(question_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_question_bank_creator ON question_bank(creator_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_question_bank_type ON question_bank(question_type);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_quiz_versions_quiz ON quiz_versions(quiz_id, version);`, [], db);
    }
  },
  {
    version: 3,
    name: '003_quiz_attempts_scoring_and_mistakes',
    up: async (db) => {
      // 1. Safe Schema Migration for Users: Expand roles and normalize existing accounts
      await dbRun(`PRAGMA foreign_keys = OFF;`, [], db);

      await dbRun(`
        CREATE TABLE IF NOT EXISTS users_v3 (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'STUDENT' CHECK (role IN ('STUDENT', 'TEACHER', 'ORG_ADMIN', 'SUPER_ADMIN', 'LEARNER', 'CREATOR', 'ADMIN')),
          organization_id TEXT NULL,
          is_verified INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // Copy users with normalized roles: LEARNER -> STUDENT, CREATOR -> TEACHER, ADMIN -> SUPER_ADMIN
      await dbRun(`
        INSERT INTO users_v3 (id, email, password_hash, name, role, is_verified, created_at, updated_at)
        SELECT id, email, password_hash, name,
          CASE 
            WHEN role = 'LEARNER' THEN 'STUDENT'
            WHEN role = 'CREATOR' THEN 'TEACHER'
            WHEN role = 'ADMIN' THEN 'SUPER_ADMIN'
            ELSE role
          END,
          is_verified, created_at, updated_at
        FROM users;
      `, [], db);

      await dbRun(`DROP TABLE users;`, [], db);
      await dbRun(`ALTER TABLE users_v3 RENAME TO users;`, [], db);
      await dbRun(`PRAGMA foreign_keys = ON;`, [], db);

      // Recreate user indexes
      await dbRun(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);`, [], db);

      // 2. Table: quiz_attempts
      await dbRun(`
        CREATE TABLE IF NOT EXISTS quiz_attempts (
          id TEXT PRIMARY KEY,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          quiz_version INTEGER NOT NULL DEFAULT 1,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'EXPIRED', 'ABANDONED')),
          score REAL NOT NULL DEFAULT 0.0,
          max_score REAL NOT NULL DEFAULT 0.0,
          score_percentage REAL NOT NULL DEFAULT 0.0,
          is_passed INTEGER NOT NULL DEFAULT 0,
          total_questions INTEGER NOT NULL DEFAULT 0,
          correct_answers INTEGER NOT NULL DEFAULT 0,
          incorrect_answers INTEGER NOT NULL DEFAULT 0,
          unanswered_count INTEGER NOT NULL DEFAULT 0,
          time_limit_sec INTEGER NOT NULL DEFAULT 0,
          started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          expires_at DATETIME NULL,
          submitted_at DATETIME NULL,
          time_taken_sec INTEGER NOT NULL DEFAULT 0,
          idempotency_key TEXT NULL UNIQUE
        );
      `, [], db);

      // 3. Table: attempt_answers
      await dbRun(`
        CREATE TABLE IF NOT EXISTS attempt_answers (
          id TEXT PRIMARY KEY,
          attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
          question_id TEXT NOT NULL,
          question_type TEXT NOT NULL,
          user_answer TEXT NOT NULL DEFAULT '',
          is_correct INTEGER NOT NULL DEFAULT 0,
          earned_score REAL NOT NULL DEFAULT 0.0,
          max_marks REAL NOT NULL DEFAULT 1.0,
          is_evaluated INTEGER NOT NULL DEFAULT 1,
          evaluation_notes TEXT DEFAULT '',
          saved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(attempt_id, question_id)
        );
      `, [], db);

      // 4. Table: mistake_notebook
      await dbRun(`
        CREATE TABLE IF NOT EXISTS mistake_notebook (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          question_id TEXT NOT NULL,
          quiz_title TEXT NOT NULL,
          question_text TEXT NOT NULL,
          question_type TEXT NOT NULL,
          subject TEXT NOT NULL DEFAULT 'General',
          user_answer TEXT NOT NULL DEFAULT '',
          correct_answer TEXT NOT NULL DEFAULT '',
          explanation TEXT NOT NULL DEFAULT '',
          is_resolved INTEGER NOT NULL DEFAULT 0,
          mistake_count INTEGER NOT NULL DEFAULT 1,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          reviewed_at DATETIME NULL,
          UNIQUE(user_id, question_id)
        );
      `, [], db);

      // Indexes for high performance
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_attempts_user ON quiz_attempts(user_id, status);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_attempts_quiz ON quiz_attempts(quiz_id, submitted_at DESC);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_attempt_answers_attempt ON attempt_answers(attempt_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_mistakes_user ON mistake_notebook(user_id, is_resolved);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_mistakes_subject ON mistake_notebook(user_id, subject);`, [], db);
    }
  },
  {
    version: 4,
    name: '004_question_code_and_structured_ids',
    up: async (db) => {
      // 1. Add question_code to questions table if not exists
      const qCols = await dbAll(`PRAGMA table_info(questions);`, [], db);
      const hasQCode = qCols.some(c => c.name === 'question_code');
      if (!hasQCode) {
        await dbRun(`ALTER TABLE questions ADD COLUMN question_code TEXT NULL;`, [], db);
      }

      // 2. Add question_code to question_bank table if not exists
      const qbCols = await dbAll(`PRAGMA table_info(question_bank);`, [], db);
      const hasQbCode = qbCols.some(c => c.name === 'question_code');
      if (!hasQbCode) {
        await dbRun(`ALTER TABLE question_bank ADD COLUMN question_code TEXT NULL;`, [], db);
      }

      // 3. Index for question_code fast search
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_questions_code ON questions(question_code);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_question_bank_code ON question_bank(question_code);`, [], db);
    }
  },
  {
    version: 5,
    name: '005_live_multiplayer_sessions',
    up: async (db) => {
      // 1. Live Quiz Sessions Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS quiz_sessions (
          id TEXT PRIMARY KEY,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          quiz_version INTEGER NOT NULL DEFAULT 1,
          host_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          join_code TEXT UNIQUE NOT NULL,
          status TEXT NOT NULL DEFAULT 'LOBBY' CHECK (status IN ('LOBBY', 'STARTING', 'QUESTION_ACTIVE', 'QUESTION_ENDED', 'LEADERBOARD', 'PAUSED', 'COMPLETED', 'CANCELLED')),
          current_question_index INTEGER NOT NULL DEFAULT 0,
          total_questions INTEGER NOT NULL DEFAULT 0,
          question_start_time DATETIME NULL,
          question_end_time DATETIME NULL,
          settings TEXT NOT NULL DEFAULT '{}',
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          ended_at DATETIME NULL
        );
      `, [], db);

      // 2. Session Participants Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS session_participants (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL REFERENCES quiz_sessions(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          display_name TEXT NOT NULL,
          score REAL NOT NULL DEFAULT 0.0,
          correct_count INTEGER NOT NULL DEFAULT 0,
          rank INTEGER NOT NULL DEFAULT 0,
          is_connected INTEGER NOT NULL DEFAULT 1,
          joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(session_id, user_id)
        );
      `, [], db);

      // 3. Session Answers Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS session_answers (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL REFERENCES quiz_sessions(id) ON DELETE CASCADE,
          participant_id TEXT NOT NULL REFERENCES session_participants(id) ON DELETE CASCADE,
          question_id TEXT NOT NULL,
          question_index INTEGER NOT NULL DEFAULT 0,
          user_answer TEXT NOT NULL,
          is_correct INTEGER NOT NULL DEFAULT 0,
          earned_score REAL NOT NULL DEFAULT 0.0,
          time_taken_ms INTEGER NOT NULL DEFAULT 0,
          submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(session_id, participant_id, question_id)
        );
      `, [], db);

      // Indexes for rapid live querying and high concurrency
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_sessions_host ON quiz_sessions(host_id, status);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_sessions_code ON quiz_sessions(join_code);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_sessions_status ON quiz_sessions(status);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_participants_session ON session_participants(session_id, score DESC);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_participants_user ON session_participants(user_id);`, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_session_answers_lookup ON session_answers(session_id, question_id);`, [], db);
    }
  },
  {
    version: 6,
    name: '006_fullscreen_anti_cheat_monitoring',
    up: async (db) => {
      // 1. Add columns to quiz_attempts
      const attCols = await dbAll(`PRAGMA table_info(quiz_attempts);`, [], db);
      if (!attCols.some(c => c.name === 'warning_count')) {
        await dbRun(`ALTER TABLE quiz_attempts ADD COLUMN warning_count INTEGER NOT NULL DEFAULT 0;`, [], db);
      }
      if (!attCols.some(c => c.name === 'is_flagged')) {
        await dbRun(`ALTER TABLE quiz_attempts ADD COLUMN is_flagged INTEGER NOT NULL DEFAULT 0;`, [], db);
      }
      if (!attCols.some(c => c.name === 'flag_reason')) {
        await dbRun(`ALTER TABLE quiz_attempts ADD COLUMN flag_reason TEXT NULL;`, [], db);
      }
      if (!attCols.some(c => c.name === 'violations_log')) {
        await dbRun(`ALTER TABLE quiz_attempts ADD COLUMN violations_log TEXT NOT NULL DEFAULT '[]';`, [], db);
      }

      // 2. Add columns to session_participants
      const partCols = await dbAll(`PRAGMA table_info(session_participants);`, [], db);
      if (!partCols.some(c => c.name === 'warning_count')) {
        await dbRun(`ALTER TABLE session_participants ADD COLUMN warning_count INTEGER NOT NULL DEFAULT 0;`, [], db);
      }
      if (!partCols.some(c => c.name === 'is_flagged')) {
        await dbRun(`ALTER TABLE session_participants ADD COLUMN is_flagged INTEGER NOT NULL DEFAULT 0;`, [], db);
      }
      if (!partCols.some(c => c.name === 'flag_reason')) {
        await dbRun(`ALTER TABLE session_participants ADD COLUMN flag_reason TEXT NULL;`, [], db);
      }
      if (!partCols.some(c => c.name === 'violations_log')) {
        await dbRun(`ALTER TABLE session_participants ADD COLUMN violations_log TEXT NOT NULL DEFAULT '[]';`, [], db);
      }
    }
  },
  {
    version: 7,
    name: '007_institutional_structure_and_scoped_assignments',
    up: async (db) => {
      // 1. Organizations
      await dbRun(`
        CREATE TABLE IF NOT EXISTS organizations (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          code TEXT UNIQUE NOT NULL,
          type TEXT NOT NULL DEFAULT 'COLLEGE' CHECK (type IN ('SCHOOL', 'COLLEGE', 'UNIVERSITY', 'TRAINING_INSTITUTE', 'ENTERPRISE')),
          dept_term TEXT NOT NULL DEFAULT 'Department',
          class_term TEXT NOT NULL DEFAULT 'Class',
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 2. Academic Years / Sessions
      await dbRun(`
        CREATE TABLE IF NOT EXISTS academic_years (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          start_date DATE NULL,
          end_date DATE NULL,
          is_current INTEGER NOT NULL DEFAULT 1,
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(organization_id, name)
        );
      `, [], db);

      // 3. Departments / Programs
      await dbRun(`
        CREATE TABLE IF NOT EXISTS departments (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          code TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(organization_id, code)
        );
      `, [], db);

      // 4. Classes / Grades
      await dbRun(`
        CREATE TABLE IF NOT EXISTS classes (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          code TEXT NOT NULL,
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(organization_id, department_id, code)
        );
      `, [], db);

      // 5. Sections
      await dbRun(`
        CREATE TABLE IF NOT EXISTS sections (
          id TEXT PRIMARY KEY,
          class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
          academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          capacity INTEGER NOT NULL DEFAULT 60,
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(class_id, academic_year_id, name)
        );
      `, [], db);

      // 6. Subjects
      await dbRun(`
        CREATE TABLE IF NOT EXISTS subjects (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          department_id TEXT NULL REFERENCES departments(id) ON DELETE SET NULL,
          name TEXT NOT NULL,
          code TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          is_archived INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(organization_id, code)
        );
      `, [], db);

      // 7. Student Enrollments
      await dbRun(`
        CREATE TABLE IF NOT EXISTS student_enrollments (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
          department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
          class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
          section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
          roll_number TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'TRANSFERRED', 'COMPLETED', 'ARCHIVED')),
          enrolled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, academic_year_id)
        );
      `, [], db);

      // 8. Teacher Allocations (Teaching assignments)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS teacher_assignments (
          id TEXT PRIMARY KEY,
          teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
          department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
          subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
          class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
          section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(teacher_id, subject_id, section_id, academic_year_id)
        );
      `, [], db);

      // 9. Assignments
      await dbRun(`
        CREATE TABLE IF NOT EXISTS assignments (
          id TEXT PRIMARY KEY,
          organization_id TEXT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          quiz_version INTEGER NOT NULL DEFAULT 1,
          teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          instructions TEXT NOT NULL DEFAULT '',
          scope_type TEXT NOT NULL DEFAULT 'SECTION' CHECK(scope_type IN ('INDIVIDUAL', 'SECTION', 'MULTI_SECTION', 'COMBINED')),
          target_sections TEXT NOT NULL DEFAULT '[]',
          target_students TEXT NOT NULL DEFAULT '[]',
          start_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          due_date DATETIME NULL,
          allow_late INTEGER NOT NULL DEFAULT 0,
          time_limit_sec INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK(status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED', 'CLOSED')),
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 10. Assignment Recipients Snapshot
      await dbRun(`
        CREATE TABLE IF NOT EXISTS assignment_recipients (
          id TEXT PRIMARY KEY,
          assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
          student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          section_id TEXT NULL REFERENCES sections(id) ON DELETE SET NULL,
          source TEXT NOT NULL DEFAULT 'SECTION' CHECK(source IN ('SECTION', 'INDIVIDUAL')),
          status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK(status IN ('ASSIGNED', 'STARTED', 'SUBMITTED', 'LATE', 'OVERDUE')),
          attempt_id TEXT NULL REFERENCES quiz_attempts(id) ON DELETE SET NULL,
          score REAL NULL,
          is_passed INTEGER NULL,
          submitted_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(assignment_id, student_id)
        );
      `, [], db);

      // 11. Add assignment_id and recipient_id to quiz_attempts if not present
      const attCols = await dbAll('PRAGMA table_info(quiz_attempts);', [], db);
      if (!attCols.some(c => c.name === 'assignment_id')) {
        await dbRun('ALTER TABLE quiz_attempts ADD COLUMN assignment_id TEXT NULL REFERENCES assignments(id) ON DELETE SET NULL;', [], db);
      }
      if (!attCols.some(c => c.name === 'recipient_id')) {
        await dbRun('ALTER TABLE quiz_attempts ADD COLUMN recipient_id TEXT NULL REFERENCES assignment_recipients(id) ON DELETE SET NULL;', [], db);
      }

      // Indexes for fast lookup
      await dbRun('CREATE INDEX IF NOT EXISTS idx_depts_org ON departments(organization_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_classes_dept ON classes(organization_id, department_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_sections_class ON sections(class_id, academic_year_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_subjects_org ON subjects(organization_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_enroll_user ON student_enrollments(user_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_enroll_sec ON student_enrollments(section_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_teach_alloc ON teacher_assignments(teacher_id, is_active);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_teach_sec ON teacher_assignments(section_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_assignments_teacher ON assignments(teacher_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_assignments_quiz ON assignments(quiz_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_assign_recip_student ON assignment_recipients(student_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_assign_recip_assign ON assignment_recipients(assignment_id, status);', [], db);

      // Default base organization and academic year
      await dbRun(`
        INSERT OR IGNORE INTO organizations (id, name, code, type) 
        VALUES ('demo-org-uuid', 'Apex Institute of Technology & Management', 'AITM-DELHI', 'COLLEGE');
      `, [], db);

      await dbRun(`
        INSERT OR IGNORE INTO academic_years (id, organization_id, name, start_date, end_date, is_current) 
        VALUES ('demo-ay-2025-2026', 'demo-org-uuid', '2025-2026', '2025-08-01', '2026-06-30', 1);
      `, [], db);
    }
  },
  {
    version: 8,
    name: '008_production_audit_logging',
    up: async (db) => {
      // Enhance audit_logs with target tracking if columns not present
      const auditCols = await dbAll('PRAGMA table_info(audit_logs);', [], db);
      if (!auditCols.some(c => c.name === 'actor_role')) {
        await dbRun('ALTER TABLE audit_logs ADD COLUMN actor_role TEXT NULL;', [], db);
      }
      if (!auditCols.some(c => c.name === 'target_id')) {
        await dbRun('ALTER TABLE audit_logs ADD COLUMN target_id TEXT NULL;', [], db);
      }
      if (!auditCols.some(c => c.name === 'target_type')) {
        await dbRun('ALTER TABLE audit_logs ADD COLUMN target_type TEXT NULL;', [], db);
      }

      await dbRun('CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);', [], db);
    }
  },
  {
    version: 9,
    name: '009_advanced_insights_and_quiz_settings',
    up: async (db) => {
      // 1. Quizzes table settings columns
      const quizCols = await dbAll('PRAGMA table_info(quizzes);', [], db);
      if (!quizCols.some(c => c.name === 'allow_flagging')) {
        await dbRun('ALTER TABLE quizzes ADD COLUMN allow_flagging INTEGER NOT NULL DEFAULT 1;', [], db);
      }
      if (!quizCols.some(c => c.name === 'allow_backtrack')) {
        await dbRun('ALTER TABLE quizzes ADD COLUMN allow_backtrack INTEGER NOT NULL DEFAULT 1;', [], db);
      }
      if (!quizCols.some(c => c.name === 'show_correct_answers')) {
        await dbRun('ALTER TABLE quizzes ADD COLUMN show_correct_answers INTEGER NOT NULL DEFAULT 1;', [], db);
      }

      // 2. Quiz Attempts presentation order and student flagging
      const attemptCols = await dbAll('PRAGMA table_info(quiz_attempts);', [], db);
      if (!attemptCols.some(c => c.name === 'displayed_question_order')) {
        await dbRun('ALTER TABLE quiz_attempts ADD COLUMN displayed_question_order TEXT NULL;', [], db);
      }
      if (!attemptCols.some(c => c.name === 'displayed_option_order')) {
        await dbRun('ALTER TABLE quiz_attempts ADD COLUMN displayed_option_order TEXT NULL;', [], db);
      }
      if (!attemptCols.some(c => c.name === 'flagged_question_ids')) {
        await dbRun('ALTER TABLE quiz_attempts ADD COLUMN flagged_question_ids TEXT NULL;', [], db);
      }

      // 3. Performance Indexes for Question-Level Analytics
      await dbRun('CREATE INDEX IF NOT EXISTS idx_attempt_answers_q_correct ON attempt_answers(question_id, is_correct);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_attempt_answers_user_ans ON attempt_answers(question_id, user_answer);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_status ON quiz_attempts(quiz_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_status ON quiz_attempts(user_id, status);', [], db);
    }
  },
  {
    version: 10,
    name: '010_notifications_and_approvals',
    up: async (db) => {
      // 1. Notifications Table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'INFO' CHECK(type IN ('INFO', 'SUCCESS', 'WARNING', 'ACTION_REQUIRED')),
          link_url TEXT NULL,
          is_read INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);`, [], db);

      // 2. Add approval_status to users (for Teacher approval gate)
      const userCols = await dbAll('PRAGMA table_info(users);', [], db);
      if (!userCols.some(c => c.name === 'approval_status')) {
        await dbRun("ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'APPROVED';", [], db);
      }
      await dbRun(`CREATE INDEX IF NOT EXISTS idx_users_approval ON users(role, approval_status);`, [], db);

      // 3. Recreate student_enrollments to support PENDING and REJECTED statuses + approval audit
      await dbRun(`PRAGMA foreign_keys = OFF;`, [], db);
      await dbRun(`
        CREATE TABLE IF NOT EXISTS student_enrollments_v10 (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
          department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
          class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
          section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
          roll_number TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'TRANSFERRED', 'COMPLETED', 'ARCHIVED', 'PENDING', 'REJECTED')),
          approved_by TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
          approved_at DATETIME NULL,
          enrolled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, academic_year_id)
        );
      `, [], db);

      // Copy existing data if table exists
      const tableCheck = await dbGet(`SELECT name FROM sqlite_master WHERE type='table' AND name='student_enrollments'`, [], db);
      if (tableCheck) {
        await dbRun(`
          INSERT OR IGNORE INTO student_enrollments_v10 (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, roll_number, status, enrolled_at, updated_at)
          SELECT id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, roll_number, status, enrolled_at, updated_at
          FROM student_enrollments;
        `, [], db);
        await dbRun(`DROP TABLE student_enrollments;`, [], db);
      }
      await dbRun(`ALTER TABLE student_enrollments_v10 RENAME TO student_enrollments;`, [], db);
      await dbRun(`PRAGMA foreign_keys = ON;`, [], db);

      // Recreate indexes
      await dbRun('CREATE INDEX IF NOT EXISTS idx_enroll_user ON student_enrollments(user_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_enroll_sec ON student_enrollments(section_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_enroll_status ON student_enrollments(status);', [], db);
    }
  },
  {
    version: 11,
    name: '011_question_challenges_and_default_attempts',
    up: async (db) => {
      // 1. Set default max_attempts = 1 on quizzes so students can only attempt once unless teacher configures otherwise
      await dbRun(`UPDATE quizzes SET max_attempts = 1 WHERE max_attempts IS NULL OR max_attempts = 0;`, [], db);

      // 2. Question Challenges table for student mistake / answer key challenges
      await dbRun(`
        CREATE TABLE IF NOT EXISTS question_challenges (
          id TEXT PRIMARY KEY,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          quiz_version INTEGER NOT NULL DEFAULT 1,
          question_id TEXT NOT NULL,
          student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          attempt_id TEXT NULL,
          student_answer TEXT,
          official_answer TEXT,
          challenge_reason TEXT NOT NULL,
          student_note TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
          teacher_feedback TEXT NULL,
          accepted_action TEXT NULL,
          new_correct_answer TEXT NULL,
          regraded_attempts_count INTEGER NOT NULL DEFAULT 0,
          resolved_by TEXT NULL REFERENCES users(id),
          resolved_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      await dbRun('CREATE INDEX IF NOT EXISTS idx_challenges_quiz ON question_challenges(quiz_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_challenges_student ON question_challenges(student_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_challenges_status ON question_challenges(status);', [], db);
    }
  },
  {
    version: 12,
    name: '012_profile_photo_teacher_id_and_college_requests',
    up: async (db) => {
      const cols = await dbAll('PRAGMA table_info(users);', [], db);
      const colNames = cols.map(c => c.name);
      if (!colNames.includes('avatar_url')) {
        await dbRun('ALTER TABLE users ADD COLUMN avatar_url TEXT NULL;', [], db);
      }
      if (!colNames.includes('teacher_id')) {
        await dbRun('ALTER TABLE users ADD COLUMN teacher_id TEXT NULL;', [], db);
      }
      if (!colNames.includes('student_id')) {
        await dbRun('ALTER TABLE users ADD COLUMN student_id TEXT NULL;', [], db);
      }

      await dbRun(`
        CREATE TABLE IF NOT EXISTS college_registration_requests (
          id TEXT PRIMARY KEY,
          college_name TEXT NOT NULL,
          city TEXT NULL,
          website TEXT NULL,
          requester_name TEXT NOT NULL,
          requester_email TEXT NOT NULL,
          requester_role TEXT NOT NULL DEFAULT 'STUDENT',
          notes TEXT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      await dbRun('CREATE INDEX IF NOT EXISTS idx_college_req_status ON college_registration_requests(status);', [], db);
    }
  },
  {
    version: 13,
    name: '013_semester_separation',
    up: async (db) => {
      // 1. Add semester column to sections
      const secCols = await dbAll('PRAGMA table_info(sections);', [], db);
      const secColNames = secCols.map(c => c.name);
      if (!secColNames.includes('semester')) {
        await dbRun('ALTER TABLE sections ADD COLUMN semester INTEGER NOT NULL DEFAULT 1;', [], db);
      }

      // 2. Add semester column to student_enrollments
      const enrCols = await dbAll('PRAGMA table_info(student_enrollments);', [], db);
      const enrColNames = enrCols.map(c => c.name);
      if (!enrColNames.includes('semester')) {
        await dbRun('ALTER TABLE student_enrollments ADD COLUMN semester INTEGER DEFAULT 1;', [], db);
      }

      // 3. Add total_semesters to classes (default 8)
      const clsCols = await dbAll('PRAGMA table_info(classes);', [], db);
      const clsColNames = clsCols.map(c => c.name);
      if (!clsColNames.includes('total_semesters')) {
        await dbRun('ALTER TABLE classes ADD COLUMN total_semesters INTEGER NOT NULL DEFAULT 8;', [], db);
      }

      // 4. Update demo sections with distinct semesters and seed additional semester sections
      await dbRun("UPDATE sections SET semester = 5 WHERE id = 'demo-sec-a' OR id = 'demo-sec-b';", [], db);

      const ay = await dbGet(`SELECT id FROM academic_years WHERE organization_id = 'demo-org-uuid' LIMIT 1`, [], db);
      const ayId = ay ? ay.id : 'demo-ay-2025-2026';

      const btechExists = await dbGet(`SELECT id FROM classes WHERE id = 'demo-class-btech'`, [], db);
      const mbaExists = await dbGet(`SELECT id FROM classes WHERE id = 'demo-class-mba'`, [], db);

      if (btechExists) {
        await dbRun(`
          INSERT OR IGNORE INTO sections (id, class_id, academic_year_id, name, capacity, semester)
          VALUES 
            ('demo-sec-sem1-a', 'demo-class-btech', ?, 'Section A', 60, 1),
            ('demo-sec-sem1-b', 'demo-class-btech', ?, 'Section B', 60, 1),
            ('demo-sec-sem3-a', 'demo-class-btech', ?, 'Section A', 60, 3),
            ('demo-sec-sem7-a', 'demo-class-btech', ?, 'Section A', 60, 7)
        `, [ayId, ayId, ayId, ayId], db);
      }

      if (mbaExists) {
        await dbRun(`
          INSERT OR IGNORE INTO sections (id, class_id, academic_year_id, name, capacity, semester)
          VALUES 
            ('demo-sec-mba-sem1-a', 'demo-class-mba', ?, 'Section A', 40, 1),
            ('demo-sec-mba-sem2-a', 'demo-class-mba', ?, 'Section A', 40, 2)
        `, [ayId, ayId], db);
      }
    }
  },
  {
    version: 14,
    name: '014_teacher_transfers_and_approval_sync',
    up: async (db) => {
      // 1. Create teacher_transfer_requests table
      await dbRun(`
        CREATE TABLE IF NOT EXISTS teacher_transfer_requests (
          id TEXT PRIMARY KEY,
          teacher_id TEXT NOT NULL,
          from_organization_id TEXT,
          to_organization_id TEXT NOT NULL,
          to_department_id TEXT,
          new_teacher_id TEXT,
          reason TEXT,
          status TEXT DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
          reviewed_by TEXT,
          reviewed_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (from_organization_id) REFERENCES organizations(id) ON DELETE SET NULL,
          FOREIGN KEY (to_organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
          FOREIGN KEY (to_department_id) REFERENCES departments(id) ON DELETE SET NULL,
          FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
        );
      `, [], db);

      // 2. Add appeal columns to users table
      const userCols = await dbAll('PRAGMA table_info(users);', [], db);
      const userColNames = userCols.map(c => c.name);
      if (!userColNames.includes('appeal_notes')) {
        await dbRun('ALTER TABLE users ADD COLUMN appeal_notes TEXT;', [], db);
      }
      if (!userColNames.includes('appealed_at')) {
        await dbRun('ALTER TABLE users ADD COLUMN appealed_at DATETIME;', [], db);
      }

      // 3. Sync users whose student enrollments were approved but user approval_status remained PENDING
      await dbRun(`
        UPDATE users
        SET approval_status = 'APPROVED'
        WHERE id IN (SELECT user_id FROM student_enrollments WHERE status = 'ACTIVE')
          AND approval_status = 'PENDING';
      `, [], db);
    }
  },
  {
    version: 15,
    name: '015_user_permissions_and_capabilities',
    up: async (db) => {
      const userCols = await dbAll('PRAGMA table_info(users);', [], db);
      const userColNames = userCols.map(c => c.name);
      if (!userColNames.includes('permissions')) {
        await dbRun(`ALTER TABLE users ADD COLUMN permissions TEXT NOT NULL DEFAULT '[]';`, [], db);
      }
    }
  },
  {
    version: 16,
    name: '016_assessment_settings_and_pools',
    up: async (db) => {
      const quizCols = await dbAll('PRAGMA table_info(quizzes);', [], db);
      const qColNames = quizCols.map(c => c.name);
      if (!qColNames.includes('start_at')) await dbRun('ALTER TABLE quizzes ADD COLUMN start_at DATETIME NULL;', [], db);
      if (!qColNames.includes('end_at')) await dbRun('ALTER TABLE quizzes ADD COLUMN end_at DATETIME NULL;', [], db);
      if (!qColNames.includes('late_due_date')) await dbRun('ALTER TABLE quizzes ADD COLUMN late_due_date DATETIME NULL;', [], db);
      if (!qColNames.includes('attempt_cooldown_sec')) await dbRun('ALTER TABLE quizzes ADD COLUMN attempt_cooldown_sec INTEGER NOT NULL DEFAULT 0;', [], db);
      if (!qColNames.includes('score_policy')) await dbRun("ALTER TABLE quizzes ADD COLUMN score_policy TEXT NOT NULL DEFAULT 'BEST';", [], db);
      if (!qColNames.includes('result_visibility')) await dbRun("ALTER TABLE quizzes ADD COLUMN result_visibility TEXT NOT NULL DEFAULT 'IMMEDIATE';", [], db);
      if (!qColNames.includes('results_published_at')) await dbRun('ALTER TABLE quizzes ADD COLUMN results_published_at DATETIME NULL;', [], db);
      if (!qColNames.includes('question_pool_rules')) await dbRun('ALTER TABLE quizzes ADD COLUMN question_pool_rules TEXT NULL;', [], db);

      const quesCols = await dbAll('PRAGMA table_info(questions);', [], db);
      const quesColNames = quesCols.map(c => c.name);
      if (!quesColNames.includes('allow_shuffle')) await dbRun('ALTER TABLE questions ADD COLUMN allow_shuffle INTEGER NOT NULL DEFAULT 1;', [], db);
      if (!quesColNames.includes('shuffle_options_override')) await dbRun('ALTER TABLE questions ADD COLUMN shuffle_options_override INTEGER NULL;', [], db);
      if (!quesColNames.includes('topic')) await dbRun('ALTER TABLE questions ADD COLUMN topic TEXT NULL;', [], db);

      const attCols = await dbAll('PRAGMA table_info(quiz_attempts);', [], db);
      const attColNames = attCols.map(c => c.name);
      if (!attColNames.includes('pool_snapshot')) await dbRun('ALTER TABLE quiz_attempts ADD COLUMN pool_snapshot TEXT NULL;', [], db);
    }
  },
  {
    version: 17,
    name: '017_assignment_targeting_invites_and_grading',
    up: async (db) => {
      // 1. Expand assignments scope_type CHECK constraint and add target_filters, invite_code, start_at
      await dbRun('PRAGMA foreign_keys = OFF;', [], db);
      await dbRun(`
        CREATE TABLE IF NOT EXISTS assignments_v17 (
          id TEXT PRIMARY KEY,
          organization_id TEXT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
          quiz_version INTEGER NOT NULL DEFAULT 1,
          teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          instructions TEXT NOT NULL DEFAULT '',
          scope_type TEXT NOT NULL DEFAULT 'SECTION' CHECK(scope_type IN ('ORG', 'DEPARTMENT', 'CLASS', 'SEMESTER', 'INDIVIDUAL', 'SECTION', 'MULTI_SECTION', 'COMBINED')),
          target_sections TEXT NOT NULL DEFAULT '[]',
          target_students TEXT NOT NULL DEFAULT '[]',
          target_filters TEXT NOT NULL DEFAULT '{}',
          invite_code TEXT NULL,
          start_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          due_date DATETIME NULL,
          allow_late INTEGER NOT NULL DEFAULT 0,
          time_limit_sec INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK(status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED', 'CLOSED')),
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      const assignCols = await dbAll('PRAGMA table_info(assignments);', [], db);
      if (assignCols.length > 0) {
        await dbRun(`
          INSERT OR IGNORE INTO assignments_v17 (
            id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions,
            scope_type, target_sections, target_students, start_date, due_date, allow_late,
            time_limit_sec, max_attempts, status, created_at, updated_at
          )
          SELECT
            id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions,
            scope_type, target_sections, target_students, start_date, due_date, allow_late,
            time_limit_sec, max_attempts, status, created_at, updated_at
          FROM assignments;
        `, [], db);
        await dbRun('DROP TABLE assignments;', [], db);
      }
      await dbRun('ALTER TABLE assignments_v17 RENAME TO assignments;', [], db);
      await dbRun('PRAGMA foreign_keys = ON;', [], db);

      await dbRun('CREATE INDEX IF NOT EXISTS idx_assignments_teacher ON assignments(teacher_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_assignments_quiz ON assignments(quiz_id);', [], db);
      await dbRun('CREATE UNIQUE INDEX IF NOT EXISTS idx_assignments_invite_code ON assignments(invite_code) WHERE invite_code IS NOT NULL;', [], db);

      // 2. Extend attempt_answers for descriptive manual evaluation & response-time tracking
      const ansCols = await dbAll('PRAGMA table_info(attempt_answers);', [], db);
      const ansColNames = ansCols.map(c => c.name);
      if (!ansColNames.includes('evaluation_status')) await dbRun("ALTER TABLE attempt_answers ADD COLUMN evaluation_status TEXT NOT NULL DEFAULT 'AUTO_GRADED';", [], db);
      if (!ansColNames.includes('manual_score')) await dbRun('ALTER TABLE attempt_answers ADD COLUMN manual_score REAL NULL;', [], db);
      if (!ansColNames.includes('evaluator_feedback')) await dbRun('ALTER TABLE attempt_answers ADD COLUMN evaluator_feedback TEXT NULL;', [], db);
      if (!ansColNames.includes('evaluated_by')) await dbRun('ALTER TABLE attempt_answers ADD COLUMN evaluated_by TEXT NULL;', [], db);
      if (!ansColNames.includes('evaluated_at')) await dbRun('ALTER TABLE attempt_answers ADD COLUMN evaluated_at DATETIME NULL;', [], db);
      if (!ansColNames.includes('time_spent_sec')) await dbRun('ALTER TABLE attempt_answers ADD COLUMN time_spent_sec INTEGER NOT NULL DEFAULT 0;', [], db);
    }
  },
  {
    version: 18,
    name: '018_institutional_identity_practice_and_perf_indexes',
    up: async (db) => {
      const userCols = (await dbAll('PRAGMA table_info(users);', [], db)).map(c => c.name);
      if (!userCols.includes('degree')) await dbRun('ALTER TABLE users ADD COLUMN degree TEXT NULL;', [], db);
      if (!userCols.includes('stream')) await dbRun('ALTER TABLE users ADD COLUMN stream TEXT NULL;', [], db);
      if (!userCols.includes('batch')) await dbRun('ALTER TABLE users ADD COLUMN batch TEXT NULL;', [], db);
      if (!userCols.includes('admission_year')) await dbRun('ALTER TABLE users ADD COLUMN admission_year INTEGER NULL;', [], db);
      if (!userCols.includes('faculty_school')) await dbRun('ALTER TABLE users ADD COLUMN faculty_school TEXT NULL;', [], db);
      if (!userCols.includes('designation')) await dbRun('ALTER TABLE users ADD COLUMN designation TEXT NULL;', [], db);
      if (!userCols.includes('department_id')) await dbRun('ALTER TABLE users ADD COLUMN department_id TEXT NULL;', [], db);

      const enrollCols = (await dbAll('PRAGMA table_info(student_enrollments);', [], db)).map(c => c.name);
      if (!enrollCols.includes('batch')) await dbRun('ALTER TABLE student_enrollments ADD COLUMN batch TEXT NULL;', [], db);
      if (!enrollCols.includes('admission_year')) await dbRun('ALTER TABLE student_enrollments ADD COLUMN admission_year INTEGER NULL;', [], db);
      if (!enrollCols.includes('degree')) await dbRun('ALTER TABLE student_enrollments ADD COLUMN degree TEXT NULL;', [], db);
      if (!enrollCols.includes('stream')) await dbRun('ALTER TABLE student_enrollments ADD COLUMN stream TEXT NULL;', [], db);

      const qbCols = (await dbAll('PRAGMA table_info(question_bank);', [], db)).map(c => c.name);
      if (!qbCols.includes('is_practice_allowed')) await dbRun('ALTER TABLE question_bank ADD COLUMN is_practice_allowed INTEGER NOT NULL DEFAULT 0;', [], db);
      if (!qbCols.includes('topic')) await dbRun('ALTER TABLE question_bank ADD COLUMN topic TEXT NULL;', [], db);

      await dbRun('CREATE INDEX IF NOT EXISTS idx_questions_quiz_id ON questions(quiz_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_quiz_status ON quiz_attempts(user_id, quiz_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_assignment_recipients_student_status ON assignment_recipients(student_id, status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_college_req_created ON college_registration_requests(status, created_at DESC);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_question_bank_practice ON question_bank(is_practice_allowed, category, difficulty);', [], db);
    }
  },
  {
    version: 19,
    name: '019_dual_workspaces_roles_and_qms_modules',
    up: async (db) => {
      // 1. Safely rebuild users table to support HOD & SUPPORT roles + dual account_type + scoped email uniqueness
      await dbRun('PRAGMA foreign_keys = OFF;', [], db);
      await dbRun(`
        CREATE TABLE IF NOT EXISTS users_v19 (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'STUDENT' CHECK (role IN ('STUDENT', 'TEACHER', 'EVALUATOR', 'HOD', 'ORG_ADMIN', 'SUPPORT', 'SUPER_ADMIN', 'LEARNER', 'CREATOR', 'ADMIN')),
          account_type TEXT NOT NULL DEFAULT 'INSTITUTIONAL' CHECK (account_type IN ('INDIVIDUAL', 'INSTITUTIONAL')),
          organization_id TEXT NULL,
          is_verified INTEGER NOT NULL DEFAULT 0,
          approval_status TEXT NOT NULL DEFAULT 'APPROVED',
          avatar_url TEXT NULL,
          teacher_id TEXT NULL,
          student_id TEXT NULL,
          appeal_notes TEXT NULL,
          appealed_at DATETIME NULL,
          permissions TEXT NOT NULL DEFAULT '[]',
          degree TEXT NULL,
          stream TEXT NULL,
          batch TEXT NULL,
          admission_year INTEGER NULL,
          faculty_school TEXT NULL,
          designation TEXT NULL,
          department_id TEXT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      await dbRun(`
        INSERT INTO users_v19 (
          id, email, password_hash, name, role, account_type, organization_id, is_verified,
          approval_status, avatar_url, teacher_id, student_id, appeal_notes, appealed_at,
          permissions, degree, stream, batch, admission_year, faculty_school, designation, department_id,
          created_at, updated_at
        )
        SELECT
          id, email, password_hash, name, role, 'INSTITUTIONAL', organization_id, is_verified,
          approval_status, avatar_url, teacher_id, student_id, appeal_notes, appealed_at,
          permissions, degree, stream, batch, admission_year, faculty_school, designation, department_id,
          created_at, updated_at
        FROM users;
      `, [], db);

      await dbRun('DROP TABLE users;', [], db);
      await dbRun('ALTER TABLE users_v19 RENAME TO users;', [], db);
      await dbRun('PRAGMA foreign_keys = ON;', [], db);

      await dbRun("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_scope ON users(LOWER(email), account_type, COALESCE(organization_id, ''));", [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_users_approval ON users(role, approval_status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_users_account_type ON users(account_type);', [], db);

      // 2. Institutional Memberships table (supports multi-institution & role identity per org)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS institutional_memberships (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK (role IN ('STUDENT', 'TEACHER', 'EVALUATOR', 'HOD', 'ORG_ADMIN', 'SUPPORT')),
          department_id TEXT NULL,
          faculty_school TEXT NULL,
          designation TEXT NULL,
          member_code TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PENDING', 'SUSPENDED')),
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun('CREATE UNIQUE INDEX IF NOT EXISTS idx_inst_member_unique ON institutional_memberships(user_id, organization_id, role);', [], db);

      // 3. Workspace Isolation columns on core QMS tables
      const quizCols = (await dbAll('PRAGMA table_info(quizzes);', [], db)).map(c => c.name);
      if (!quizCols.includes('workspace_scope')) await dbRun("ALTER TABLE quizzes ADD COLUMN workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL';", [], db);
      if (!quizCols.includes('organization_id')) await dbRun('ALTER TABLE quizzes ADD COLUMN organization_id TEXT NULL;', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_quizzes_workspace_org ON quizzes(workspace_scope, organization_id);', [], db);

      const qbCols = (await dbAll('PRAGMA table_info(question_bank);', [], db)).map(c => c.name);
      if (!qbCols.includes('workspace_scope')) await dbRun("ALTER TABLE question_bank ADD COLUMN workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL';", [], db);
      if (!qbCols.includes('organization_id')) await dbRun('ALTER TABLE question_bank ADD COLUMN organization_id TEXT NULL;', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_qb_workspace_org ON question_bank(workspace_scope, organization_id);', [], db);

      const attCols = (await dbAll('PRAGMA table_info(quiz_attempts);', [], db)).map(c => c.name);
      if (!attCols.includes('workspace_scope')) await dbRun("ALTER TABLE quiz_attempts ADD COLUMN workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL';", [], db);
      if (!attCols.includes('organization_id')) await dbRun('ALTER TABLE quiz_attempts ADD COLUMN organization_id TEXT NULL;', [], db);

      const mnCols = (await dbAll('PRAGMA table_info(mistake_notebook);', [], db)).map(c => c.name);
      if (!mnCols.includes('workspace_scope')) await dbRun("ALTER TABLE mistake_notebook ADD COLUMN workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL';", [], db);

      const notifCols = (await dbAll('PRAGMA table_info(notifications);', [], db)).map(c => c.name);
      if (!notifCols.includes('workspace_scope')) await dbRun("ALTER TABLE notifications ADD COLUMN workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL';", [], db);
      if (!notifCols.includes('organization_id')) await dbRun('ALTER TABLE notifications ADD COLUMN organization_id TEXT NULL;', [], db);

      // 4. Saved Questions (Bookmarks strictly scoped by user + workspace + org)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS saved_questions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL' CHECK (workspace_scope IN ('INDIVIDUAL', 'INSTITUTIONAL')),
          organization_id TEXT NULL,
          question_id TEXT NULL,
          quiz_id TEXT NULL,
          subject TEXT NOT NULL DEFAULT 'General',
          topic TEXT NULL,
          question_text TEXT NOT NULL,
          question_type TEXT NOT NULL DEFAULT 'MCQ_SINGLE',
          notes TEXT NOT NULL DEFAULT '',
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_saved_questions_user_ws ON saved_questions(user_id, workspace_scope, organization_id);', [], db);

      // 5. Announcements (Institution & Global System)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS announcements (
          id TEXT PRIMARY KEY,
          organization_id TEXT NULL,
          author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          audience_role TEXT NOT NULL DEFAULT 'ALL',
          is_global INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_announcements_org ON announcements(is_global, organization_id, created_at DESC);', [], db);

      // 6. Support Tickets (Technical / Account Support Role — strictly separated from grades)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS support_tickets (
          id TEXT PRIMARY KEY,
          requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          organization_id TEXT NULL,
          workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL',
          assigned_to TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
          category TEXT NOT NULL DEFAULT 'TECHNICAL' CHECK (category IN ('REGISTRATION', 'LOGIN', 'SUBMISSION', 'PIN_JOIN', 'ACCOUNT_LINK', 'COLLEGE_REQUEST', 'BUG', 'TECHNICAL')),
          priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
          status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED')),
          subject TEXT NOT NULL,
          description TEXT NOT NULL,
          resolution_notes TEXT NOT NULL DEFAULT '',
          escalated_to_admin INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, priority, created_at DESC);', [], db);

      // 7. Extend question_challenges for clarification requests & teacher responses
      const chCols = (await dbAll('PRAGMA table_info(question_challenges);', [], db)).map(c => c.name);
      if (!chCols.includes('request_type')) await dbRun("ALTER TABLE question_challenges ADD COLUMN request_type TEXT NOT NULL DEFAULT 'INCORRECT_QUESTION';", [], db);
      if (!chCols.includes('teacher_response')) await dbRun('ALTER TABLE question_challenges ADD COLUMN teacher_response TEXT NULL;', [], db);
    }
  },
  {
    version: 20,
    name: '020_questions_requests_and_hod_teacher',
    up: async (db) => {
      // 1. Add is_hod and hod_department_id to users (HOD is a privilege inside Teacher role)
      const userCols = (await dbAll('PRAGMA table_info(users);', [], db)).map(c => c.name);
      if (!userCols.includes('is_hod')) await dbRun('ALTER TABLE users ADD COLUMN is_hod INTEGER NOT NULL DEFAULT 0;', [], db);
      if (!userCols.includes('hod_department_id')) await dbRun('ALTER TABLE users ADD COLUMN hod_department_id TEXT NULL;', [], db);

      // Migrate any legacy HOD role users to TEACHER with is_hod = 1
      await dbRun(`UPDATE users SET role = 'TEACHER', is_hod = 1, hod_department_id = COALESCE(hod_department_id, department_id) WHERE UPPER(role) = 'HOD'`, [], db);

      // 2. Question Issue Groups (groups duplicate reports on same question + category)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS question_issue_groups (
          id TEXT PRIMARY KEY,
          quiz_id TEXT NOT NULL,
          question_id TEXT NOT NULL,
          issue_category TEXT NOT NULL,
          report_count INTEGER NOT NULL DEFAULT 1,
          teacher_resolution_status TEXT NOT NULL DEFAULT 'OPEN',
          clarification_note TEXT NULL,
          flagged_for_reevaluation INTEGER NOT NULL DEFAULT 0,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(quiz_id, question_id, issue_category)
        );
      `, [], db);

      // 3. Unified Academic Requests (4 request types, 6-state lifecycle)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS academic_requests (
          id TEXT PRIMARY KEY,
          request_code TEXT NOT NULL,
          request_type TEXT NOT NULL CHECK (request_type IN ('QUESTION_CLARIFICATION', 'REPORT_QUESTION', 'TOPIC_EXPLANATION', 'OTHER_ACADEMIC')),
          workspace_scope TEXT NOT NULL DEFAULT 'INSTITUTIONAL',
          organization_id TEXT NULL,
          department_id TEXT NULL,
          class_id TEXT NULL,
          section_id TEXT NULL,
          student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          assigned_teacher_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
          quiz_id TEXT NULL,
          question_id TEXT NULL,
          subject TEXT NULL,
          topic TEXT NULL,
          issue_category TEXT NULL,
          title TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL,
          priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'UNDER_REVIEW', 'AWAITING_STUDENT', 'RESPONDED', 'RESOLVED', 'REJECTED')),
          resolution_summary TEXT NULL,
          rejection_reason TEXT NULL,
          question_issue_group_id TEXT NULL REFERENCES question_issue_groups(id) ON DELETE SET NULL,
          escalated_to_hod INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_acad_req_student ON academic_requests(student_id, status, created_at DESC);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_acad_req_teacher ON academic_requests(assigned_teacher_id, status, created_at DESC);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_acad_req_dept ON academic_requests(organization_id, department_id, request_type);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_acad_req_topic ON academic_requests(subject, topic, request_type);', [], db);

      // 4. Request Messages (threaded student <-> teacher conversation + shared clarifications)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS request_messages (
          id TEXT PRIMARY KEY,
          request_id TEXT NOT NULL REFERENCES academic_requests(id) ON DELETE CASCADE,
          sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          sender_role TEXT NOT NULL,
          message TEXT NOT NULL,
          is_shared_clarification INTEGER NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_req_msgs_req ON request_messages(request_id, created_at ASC);', [], db);

      // 5. Request Attachments
      await dbRun(`
        CREATE TABLE IF NOT EXISTS request_attachments (
          id TEXT PRIMARY KEY,
          request_id TEXT NOT NULL REFERENCES academic_requests(id) ON DELETE CASCADE,
          message_id TEXT NULL REFERENCES request_messages(id) ON DELETE CASCADE,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
          data_url TEXT NOT NULL,
          uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 6. Request Status History
      await dbRun(`
        CREATE TABLE IF NOT EXISTS request_status_history (
          id TEXT PRIMARY KEY,
          request_id TEXT NOT NULL REFERENCES academic_requests(id) ON DELETE CASCADE,
          from_status TEXT NULL,
          to_status TEXT NOT NULL,
          actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          note TEXT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 7. Backfill any legacy question_challenges into academic_requests
      const legacyChallenges = await dbAll(
        `SELECT c.*, q.creator_id, q.organization_id, q.category
         FROM question_challenges c
         LEFT JOIN quizzes q ON c.quiz_id = q.id`,
        [],
        db
      );
      for (let i = 0; i < legacyChallenges.length; i++) {
        const ch = legacyChallenges[i];
        const reqType = ch.request_type === 'CLARIFICATION' ? 'QUESTION_CLARIFICATION' : 'REPORT_QUESTION';
        const statusMap = { PENDING: 'PENDING', RESOLVED: 'RESOLVED', REJECTED: 'REJECTED' };
        const mappedStatus = statusMap[ch.status] || 'PENDING';
        await dbRun(
          `INSERT OR IGNORE INTO academic_requests (
            id, request_code, request_type, workspace_scope, organization_id,
            student_id, assigned_teacher_id, quiz_id, question_id, subject,
            issue_category, title, description, status, resolution_summary, created_at, updated_at
          ) VALUES (?, ?, ?, 'INSTITUTIONAL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ch.id,
            `REQ-${1000 + i}`,
            reqType,
            ch.organization_id || null,
            ch.student_id,
            ch.creator_id || null,
            ch.quiz_id,
            ch.question_id,
            ch.category || 'General',
            reqType === 'REPORT_QUESTION' ? (ch.challenge_reason || 'Question Issue') : 'Question Clarification',
            ch.student_note || ch.challenge_reason || 'Legacy question request',
            mappedStatus,
            ch.teacher_response || null,
            ch.created_at,
            ch.updated_at || ch.created_at
          ],
          db
        );
      }
    }
  },
  {
    version: 21,
    name: '021_question_images_and_quiz_modes',
    up: async (db) => {
      const qbCols = (await dbAll('PRAGMA table_info(question_bank);', [], db)).map(c => c.name);
      if (!qbCols.includes('media_url')) {
        await dbRun('ALTER TABLE question_bank ADD COLUMN media_url TEXT NULL;', [], db);
      }
      const quizCols = (await dbAll('PRAGMA table_info(quizzes);', [], db)).map(c => c.name);
      if (!quizCols.includes('delivery_mode')) {
        await dbRun("ALTER TABLE quizzes ADD COLUMN delivery_mode TEXT NOT NULL DEFAULT 'ASSESSMENT';", [], db);
      }
    }
  },
  {
    version: 22,
    name: '022_super_admin_console',
    up: async (db) => {
      // 1. Extend users for Master vs Delegated Super Admin & Account Status
      const uCols = (await dbAll('PRAGMA table_info(users);', [], db)).map(c => c.name);
      if (!uCols.includes('is_master_admin')) await dbRun('ALTER TABLE users ADD COLUMN is_master_admin INTEGER NOT NULL DEFAULT 0;', [], db);
      if (!uCols.includes('account_status')) await dbRun("ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'ACTIVE';", [], db);
      if (!uCols.includes('force_password_reset')) await dbRun('ALTER TABLE users ADD COLUMN force_password_reset INTEGER NOT NULL DEFAULT 0;', [], db);
      if (!uCols.includes('last_login_at')) await dbRun('ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL;', [], db);

      // 2. Extend organizations for full lifecycle (ACTIVE, PENDING, SUSPENDED, ARCHIVED, REJECTED)
      const oCols = (await dbAll('PRAGMA table_info(organizations);', [], db)).map(c => c.name);
      if (!oCols.includes('status')) await dbRun("ALTER TABLE organizations ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE';", [], db);
      if (!oCols.includes('suspension_reason')) await dbRun('ALTER TABLE organizations ADD COLUMN suspension_reason TEXT NULL;', [], db);
      if (!oCols.includes('suspended_at')) await dbRun('ALTER TABLE organizations ADD COLUMN suspended_at DATETIME NULL;', [], db);
      if (!oCols.includes('archived_at')) await dbRun('ALTER TABLE organizations ADD COLUMN archived_at DATETIME NULL;', [], db);
      if (!oCols.includes('primary_admin_id')) await dbRun('ALTER TABLE organizations ADD COLUMN primary_admin_id TEXT NULL;', [], db);
      await dbRun(`UPDATE organizations SET status = 'ARCHIVED' WHERE is_archived = 1 AND status = 'ACTIVE'`, [], db);

      // 3. Extend college_registration_requests for hold / info request notes
      const crCols = (await dbAll('PRAGMA table_info(college_registration_requests);', [], db)).map(c => c.name);
      if (!crCols.includes('admin_notes')) await dbRun('ALTER TABLE college_registration_requests ADD COLUMN admin_notes TEXT NULL;', [], db);

      // 4. Extend audit_logs for structured audit events
      const aCols = (await dbAll('PRAGMA table_info(audit_logs);', [], db)).map(c => c.name);
      if (!aCols.includes('actor_role')) await dbRun('ALTER TABLE audit_logs ADD COLUMN actor_role TEXT NULL;', [], db);
      if (!aCols.includes('target_entity')) await dbRun('ALTER TABLE audit_logs ADD COLUMN target_entity TEXT NULL;', [], db);
      if (!aCols.includes('target_id')) await dbRun('ALTER TABLE audit_logs ADD COLUMN target_id TEXT NULL;', [], db);
      if (!aCols.includes('organization_id')) await dbRun('ALTER TABLE audit_logs ADD COLUMN organization_id TEXT NULL;', [], db);
      if (!aCols.includes('previous_value')) await dbRun('ALTER TABLE audit_logs ADD COLUMN previous_value TEXT NULL;', [], db);
      if (!aCols.includes('new_value')) await dbRun('ALTER TABLE audit_logs ADD COLUMN new_value TEXT NULL;', [], db);
      if (!aCols.includes('reason')) await dbRun('ALTER TABLE audit_logs ADD COLUMN reason TEXT NULL;', [], db);
      if (!aCols.includes('result')) await dbRun("ALTER TABLE audit_logs ADD COLUMN result TEXT NOT NULL DEFAULT 'SUCCESS';", [], db);

      // 5. Extend announcements for drafts, scheduling, expiry, urgent, multi-org/multi-role
      const annCols = (await dbAll('PRAGMA table_info(announcements);', [], db)).map(c => c.name);
      if (!annCols.includes('status')) await dbRun("ALTER TABLE announcements ADD COLUMN status TEXT NOT NULL DEFAULT 'PUBLISHED';", [], db);
      if (!annCols.includes('scheduled_at')) await dbRun('ALTER TABLE announcements ADD COLUMN scheduled_at DATETIME NULL;', [], db);
      if (!annCols.includes('expires_at')) await dbRun('ALTER TABLE announcements ADD COLUMN expires_at DATETIME NULL;', [], db);
      if (!annCols.includes('is_urgent')) await dbRun('ALTER TABLE announcements ADD COLUMN is_urgent INTEGER NOT NULL DEFAULT 0;', [], db);
      if (!annCols.includes('target_orgs')) await dbRun("ALTER TABLE announcements ADD COLUMN target_orgs TEXT NOT NULL DEFAULT '[]';", [], db);
      if (!annCols.includes('target_roles')) await dbRun("ALTER TABLE announcements ADD COLUMN target_roles TEXT NOT NULL DEFAULT '[]';", [], db);

      // 6. Platform Settings & Organization Feature Overrides
      await dbRun(`
        CREATE TABLE IF NOT EXISTS platform_settings (
          setting_key TEXT PRIMARY KEY,
          setting_value TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'GENERAL',
          updated_by TEXT NULL,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      await dbRun(`
        CREATE TABLE IF NOT EXISTS organization_feature_overrides (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          feature_key TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          config_json TEXT NOT NULL DEFAULT '{}',
          updated_by TEXT NULL,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(organization_id, feature_key)
        );
      `, [], db);

      // 7. Security Incidents
      await dbRun(`
        CREATE TABLE IF NOT EXISTS security_incidents (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          severity TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
          status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'INVESTIGATING', 'MITIGATED', 'RESOLVED', 'CLOSED')),
          target_type TEXT NULL,
          target_id TEXT NULL,
          organization_id TEXT NULL,
          description TEXT NOT NULL,
          resolution_notes TEXT NULL,
          created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          assigned_to TEXT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 8. Backup & Recovery Records
      await dbRun(`
        CREATE TABLE IF NOT EXISTS backup_records (
          id TEXT PRIMARY KEY,
          backup_name TEXT NOT NULL,
          environment TEXT NOT NULL DEFAULT 'PRODUCTION',
          status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'VERIFIED', 'RESTORED', 'FAILED')),
          size_bytes INTEGER NOT NULL DEFAULT 0,
          checksum TEXT NOT NULL,
          verified_at DATETIME NULL,
          restored_at DATETIME NULL,
          created_by TEXT NOT NULL,
          notes TEXT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 9. Academic Record Interventions
      await dbRun(`
        CREATE TABLE IF NOT EXISTS academic_interventions (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL,
          category TEXT NOT NULL CHECK (category IN ('IDENTITY_ENROLLMENT', 'MARKS_RESULTS', 'QUIZ_QUESTION')),
          target_table TEXT NOT NULL,
          target_id TEXT NOT NULL,
          field_name TEXT NOT NULL,
          previous_value TEXT NULL,
          new_value TEXT NULL,
          reason TEXT NOT NULL,
          admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 10. User-Consent-Based Impersonation Requests & Sessions
      await dbRun(`
        CREATE TABLE IF NOT EXISTS impersonation_requests (
          id TEXT PRIMARY KEY,
          admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          reason TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'ACTIVE', 'ENDED', 'EXPIRED')),
          duration_minutes INTEGER NOT NULL DEFAULT 30,
          expires_at DATETIME NULL,
          started_at DATETIME NULL,
          ended_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
    }
  },
  {
    version: 23,
    name: '023_org_admin_console',
    up: async (db) => {
      // 1. Extend organizations with contact & settings fields
      const oCols = (await dbAll('PRAGMA table_info(organizations);', [], db)).map(c => c.name);
      if (!oCols.includes('contact_email')) await dbRun('ALTER TABLE organizations ADD COLUMN contact_email TEXT NULL;', [], db);
      if (!oCols.includes('contact_phone')) await dbRun('ALTER TABLE organizations ADD COLUMN contact_phone TEXT NULL;', [], db);
      if (!oCols.includes('address')) await dbRun('ALTER TABLE organizations ADD COLUMN address TEXT NULL;', [], db);
      if (!oCols.includes('website')) await dbRun('ALTER TABLE organizations ADD COLUMN website TEXT NULL;', [], db);
      if (!oCols.includes('org_settings_json')) await dbRun("ALTER TABLE organizations ADD COLUMN org_settings_json TEXT NOT NULL DEFAULT '{}';", [], db);

      // 2. Student Invitations
      await dbRun(`
        CREATE TABLE IF NOT EXISTS student_invitations (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          email TEXT NOT NULL,
          name TEXT NOT NULL,
          department_id TEXT NULL,
          class_id TEXT NULL,
          section_id TEXT NULL,
          roll_number TEXT NULL,
          invite_token TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'CANCELLED', 'REJECTED')),
          invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at DATETIME NOT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 3. Teacher & Institutional Admin Onboarding Requests (Approval Required)
      await dbRun(`
        CREATE TABLE IF NOT EXISTS onboarding_requests (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          target_role TEXT NOT NULL CHECK (target_role IN ('TEACHER', 'ORG_ADMIN')),
          email TEXT NOT NULL,
          name TEXT NOT NULL,
          department_id TEXT NULL,
          proposed_responsibilities TEXT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'INVITED', 'ACTIVE')),
          requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          approved_by TEXT NULL,
          notes TEXT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 4. Result Modification Audit Records
      await dbRun(`
        CREATE TABLE IF NOT EXISTS result_modifications (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL,
          attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
          quiz_id TEXT NOT NULL,
          student_id TEXT NOT NULL,
          previous_score REAL NOT NULL,
          new_score REAL NOT NULL,
          was_published INTEGER NOT NULL DEFAULT 0,
          reason TEXT NOT NULL,
          modified_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
    }
  },
  {
    version: 24,
    name: '024_super_admin_refinement',
    up: async (db) => {
      // 1. Rebuild college_registration_requests to support INFO_REQUESTED, HOLD, updated_at, and approved_org_id
      await dbRun('PRAGMA foreign_keys = OFF;', [], db);
      await dbRun(`
        CREATE TABLE IF NOT EXISTS college_registration_requests_v24 (
          id TEXT PRIMARY KEY,
          college_name TEXT NOT NULL,
          college_code TEXT NULL,
          college_type TEXT NOT NULL DEFAULT 'COLLEGE',
          city TEXT NULL,
          website TEXT NULL,
          requester_name TEXT NOT NULL,
          requester_email TEXT NOT NULL,
          requester_role TEXT NOT NULL DEFAULT 'INSTITUTION_HEAD',
          notes TEXT NULL,
          admin_notes TEXT NULL,
          info_response_notes TEXT NULL,
          approved_org_id TEXT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'INFO_REQUESTED', 'HOLD', 'APPROVED', 'REJECTED')),
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      const crCols = (await dbAll('PRAGMA table_info(college_registration_requests);', [], db)).map(c => c.name);
      const hasAdminNotes = crCols.includes('admin_notes');
      await dbRun(`
        INSERT INTO college_registration_requests_v24
          (id, college_name, city, website, requester_name, requester_email, requester_role, notes, admin_notes, status, created_at, updated_at)
        SELECT
          id, college_name, city, website, requester_name, requester_email, requester_role, notes,
          ${hasAdminNotes ? 'admin_notes' : 'NULL'},
          CASE WHEN status IN ('PENDING', 'INFO_REQUESTED', 'HOLD', 'APPROVED', 'REJECTED') THEN status ELSE 'PENDING' END,
          created_at, created_at
        FROM college_registration_requests;
      `, [], db);
      await dbRun('DROP TABLE college_registration_requests;', [], db);
      await dbRun('ALTER TABLE college_registration_requests_v24 RENAME TO college_registration_requests;', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_college_req_status ON college_registration_requests(status);', [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_college_req_created ON college_registration_requests(status, created_at DESC);', [], db);
      await dbRun('PRAGMA foreign_keys = ON;', [], db);

      // 2. Prevent duplicate organizations from the same registration request
      const orgCols = (await dbAll('PRAGMA table_info(organizations);', [], db)).map(c => c.name);
      if (!orgCols.includes('source_request_id')) {
        await dbRun('ALTER TABLE organizations ADD COLUMN source_request_id TEXT NULL;', [], db);
      }
      await dbRun('CREATE UNIQUE INDEX IF NOT EXISTS idx_org_source_request_unique ON organizations(source_request_id) WHERE source_request_id IS NOT NULL;', [], db);

      // 3. Optional delegated admin expiry date
      const userCols = (await dbAll('PRAGMA table_info(users);', [], db)).map(c => c.name);
      if (!userCols.includes('expires_at')) {
        await dbRun('ALTER TABLE users ADD COLUMN expires_at DATETIME NULL;', [], db);
      }

      // 4. Secure admin / first org-admin setup invitations
      await dbRun(`
        CREATE TABLE IF NOT EXISTS admin_setup_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token TEXT NOT NULL UNIQUE,
          purpose TEXT NOT NULL DEFAULT 'ADMIN_INVITE',
          expires_at DATETIME NOT NULL,
          used_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);

      // 5. Extend security_incidents for full incident lifecycle
      const incCols = (await dbAll('PRAGMA table_info(security_incidents);', [], db)).map(c => c.name);
      if (!incCols.includes('category')) await dbRun("ALTER TABLE security_incidents ADD COLUMN category TEXT NOT NULL DEFAULT 'SECURITY';", [], db);
      if (!incCols.includes('affected_user_id')) await dbRun('ALTER TABLE security_incidents ADD COLUMN affected_user_id TEXT NULL;', [], db);
      if (!incCols.includes('affected_org_id')) await dbRun('ALTER TABLE security_incidents ADD COLUMN affected_org_id TEXT NULL;', [], db);
      if (!incCols.includes('evidence_ref')) await dbRun('ALTER TABLE security_incidents ADD COLUMN evidence_ref TEXT NULL;', [], db);
      if (!incCols.includes('assigned_to')) await dbRun('ALTER TABLE security_incidents ADD COLUMN assigned_to TEXT NULL;', [], db);
      if (!incCols.includes('investigation_notes')) await dbRun('ALTER TABLE security_incidents ADD COLUMN investigation_notes TEXT NULL;', [], db);
      if (!incCols.includes('resolution_notes')) await dbRun('ALTER TABLE security_incidents ADD COLUMN resolution_notes TEXT NULL;', [], db);
      if (!incCols.includes('updated_at')) await dbRun('ALTER TABLE security_incidents ADD COLUMN updated_at DATETIME NULL;', [], db);

      // 6. Extend announcements for draft, schedule, expiry, and targeting
      const annCols = (await dbAll('PRAGMA table_info(announcements);', [], db)).map(c => c.name);
      if (!annCols.includes('status')) await dbRun("ALTER TABLE announcements ADD COLUMN status TEXT NOT NULL DEFAULT 'PUBLISHED';", [], db);
      if (!annCols.includes('target_account_type')) await dbRun("ALTER TABLE announcements ADD COLUMN target_account_type TEXT NOT NULL DEFAULT 'ALL';", [], db);
      if (!annCols.includes('schedule_at')) await dbRun('ALTER TABLE announcements ADD COLUMN schedule_at DATETIME NULL;', [], db);
      if (!annCols.includes('expires_at')) await dbRun('ALTER TABLE announcements ADD COLUMN expires_at DATETIME NULL;', [], db);
    }
  },
  {
    version: 25,
    name: '025_org_admin_redesign_calendar',
    up: async (db) => {
      await dbRun(`
        CREATE TABLE IF NOT EXISTS calendar_events (
          id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'INSTITUTIONAL_EVENT' CHECK (
            category IN (
              'EXAMINATION',
              'ASSESSMENT',
              'ACADEMIC_SESSION',
              'HOLIDAY',
              'REGISTRATION_DEADLINE',
              'INSTITUTIONAL_EVENT',
              'ASSIGNMENT_DEADLINE'
            )
          ),
          start_at DATETIME NOT NULL,
          end_at DATETIME NOT NULL,
          description TEXT NULL,
          department_id TEXT NULL,
          class_id TEXT NULL,
          section_id TEXT NULL,
          audience TEXT NOT NULL DEFAULT 'ALL',
          linked_quiz_id TEXT NULL,
          reminder_minutes INTEGER NOT NULL DEFAULT 60,
          status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'CANCELLED')),
          created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `, [], db);
      await dbRun('CREATE INDEX IF NOT EXISTS idx_calendar_events_org_range ON calendar_events(organization_id, start_at, end_at);', [], db);

      const annCols = (await dbAll('PRAGMA table_info(announcements);', [], db)).map(c => c.name);
      if (!annCols.includes('target_department_id')) await dbRun('ALTER TABLE announcements ADD COLUMN target_department_id TEXT NULL;', [], db);
      if (!annCols.includes('target_class_id')) await dbRun('ALTER TABLE announcements ADD COLUMN target_class_id TEXT NULL;', [], db);
      if (!annCols.includes('target_section_id')) await dbRun('ALTER TABLE announcements ADD COLUMN target_section_id TEXT NULL;', [], db);
      if (!annCols.includes('target_user_ids')) await dbRun('ALTER TABLE announcements ADD COLUMN target_user_ids TEXT NULL;', [], db);
    }
  },
  {
    version: 26,
    name: '026_evaluator_role',
    up: async (db) => {
      // Detect PostgreSQL vs SQLite cleanly (customDb in tests is SQLite)
      let isSqlite = false;
      try {
        await dbAll(`SELECT name FROM sqlite_master LIMIT 1`, [], db);
        isSqlite = true;
      } catch {
        isSqlite = false;
      }

      if (!isSqlite) {
        // PostgreSQL: drop any existing role CHECK constraint (including users_v19_role_check) and re-add with EVALUATOR
        const cons = await dbAll(`
          SELECT c.conname, t.relname
          FROM pg_constraint c
          JOIN pg_class t ON c.conrelid = t.oid
          WHERE c.contype = 'c' AND t.relname IN ('users', 'institutional_memberships')
            AND pg_get_constraintdef(c.oid) LIKE '%role%'
        `, [], db);
        for (const row of cons) {
          await dbRun(`ALTER TABLE ${row.relname} DROP CONSTRAINT IF EXISTS "${row.conname}";`, [], db);
        }
        await dbRun(`ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('STUDENT', 'TEACHER', 'EVALUATOR', 'HOD', 'ORG_ADMIN', 'SUPPORT', 'SUPER_ADMIN', 'LEARNER', 'CREATOR', 'ADMIN'));`, [], db);
        await dbRun(`ALTER TABLE institutional_memberships ADD CONSTRAINT institutional_memberships_role_check CHECK (role IN ('STUDENT', 'TEACHER', 'EVALUATOR', 'HOD', 'ORG_ADMIN', 'SUPPORT'));`, [], db);
        return;
      }

      // SQLite: rebuild users table if EVALUATOR is not yet in CHECK constraint
      const tbl = await dbAll(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`, [], db);
      const createSql = tbl?.[0]?.sql || '';
      if (createSql && !createSql.includes('EVALUATOR')) {
        const cols = (await dbAll('PRAGMA table_info(users);', [], db)).map(c => c.name);
        const colList = cols.join(', ');
        const rebuiltSql = createSql
          .replace(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`]?users["`]?/i, 'CREATE TABLE users_v26')
          .replace(/'TEACHER',\s*'HOD'/i, "'TEACHER', 'EVALUATOR', 'HOD'");
        if (rebuiltSql.includes('EVALUATOR')) {
          await dbRun('PRAGMA foreign_keys = OFF;', [], db);
          await dbRun(rebuiltSql, [], db);
          await dbRun(`INSERT INTO users_v26 (${colList}) SELECT ${colList} FROM users;`, [], db);
          await dbRun('DROP TABLE users;', [], db);
          await dbRun('ALTER TABLE users_v26 RENAME TO users;', [], db);
          await dbRun('PRAGMA foreign_keys = ON;', [], db);
          await dbRun("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_scope ON users(LOWER(email), account_type, COALESCE(organization_id, ''));", [], db);
          await dbRun('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);', [], db);
          await dbRun('CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);', [], db);
          await dbRun('CREATE INDEX IF NOT EXISTS idx_users_approval ON users(role, approval_status);', [], db);
          await dbRun('CREATE INDEX IF NOT EXISTS idx_users_account_type ON users(account_type);', [], db);
        }
      }
    }
  },
  {
    version: 27,
    name: '027_evaluator_review_setting',
    up: async (db) => {
      let hasCol = false;
      try {
        const cols = (await dbAll('PRAGMA table_info(quizzes);', [], db)).map(c => c.name);
        if (cols.length > 0) {
          hasCol = cols.includes('require_evaluator_review');
        } else {
          const pgCol = await dbAll(`SELECT column_name FROM information_schema.columns WHERE table_name = 'quizzes' AND column_name = 'require_evaluator_review'`, [], db);
          hasCol = pgCol.length > 0;
        }
      } catch {
        try {
          const pgCol = await dbAll(`SELECT column_name FROM information_schema.columns WHERE table_name = 'quizzes' AND column_name = 'require_evaluator_review'`, [], db);
          hasCol = pgCol.length > 0;
        } catch {}
      }
      if (!hasCol) {
        await dbRun(`ALTER TABLE quizzes ADD COLUMN require_evaluator_review INTEGER NOT NULL DEFAULT 0;`, [], db);
      }
    }
  },
  {
    version: 28,
    name: '028_hod_privileges',
    up: async (db) => {
      let hasCol = false;
      try {
        const cols = (await dbAll('PRAGMA table_info(users);', [], db)).map(c => c.name);
        if (cols.length > 0) {
          hasCol = cols.includes('hod_privileges');
        } else {
          const pgCol = await dbAll(`SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'hod_privileges'`, [], db);
          hasCol = pgCol.length > 0;
        }
      } catch {
        try {
          const pgCol = await dbAll(`SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'hod_privileges'`, [], db);
          hasCol = pgCol.length > 0;
        } catch {}
      }
      if (!hasCol) {
        await dbRun(`ALTER TABLE users ADD COLUMN hod_privileges TEXT NULL;`, [], db);
      }
    }
  }
];

async function runMigrations(customDb = null) {
  const db = customDb || getDatabase();

  // Create schema_migrations tracker
  await dbRun(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `, [], db);

  const appliedRows = await dbAll(`SELECT version FROM schema_migrations`, [], db);
  const appliedSet = new Set(appliedRows.map(r => Number(r.version)));

  for (const migration of MIGRATIONS) {
    if (!appliedSet.has(Number(migration.version))) {
      console.log(`[Migrations] Applying migration v${migration.version}: ${migration.name}...`);
      await migration.up(db);
      await dbRun(
        `INSERT INTO schema_migrations (version, name) VALUES (?, ?)`,
        [migration.version, migration.name],
        db
      );
      console.log(`[Migrations] Migration v${migration.version} applied successfully.`);
    }
  }
}

module.exports = {
  runMigrations,
  MIGRATIONS
};
