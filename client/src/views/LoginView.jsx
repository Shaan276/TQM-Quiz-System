import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  LogIn, 
  AlertCircle, 
  Eye, 
  EyeOff, 
  GraduationCap, 
  FolderKanban, 
  ShieldCheck, 
  Building2, 
  Zap, 
  CheckCircle2, 
  ArrowRight,
  Sparkles,
  Lock,
  User,
  ShieldAlert,
  FileEdit,
  Send,
  X,
  Users
} from 'lucide-react';

const ROLE_CONFIGS = {
  STUDENT: {
    key: 'STUDENT',
    title: 'Student / Learner',
    badge: 'Learner Arena',
    email: 'student1@qubeix.com',
    password: 'Password123!',
    icon: GraduationCap,
    color: '#10B981',
    bgColor: 'bg-[#10B981]/15',
    borderColor: 'border-[#10B981]',
    textColor: 'text-[#34D399]',
    primaryRoute: 'learner-dashboard',
    description: 'Attempt self-paced quizzes, review auto-graded score reports, and practice failed items in Mistake Notebook.',
    features: ['Take Published Assessments', 'Instant Server-Side Grading', 'Mistake Notebook Revision', 'Past Attempt History'],
    restricted: ['Quiz Studio Editor', 'Question Bank Management', 'Super Admin Console']
  },
  TEACHER: {
    key: 'TEACHER',
    title: 'Teacher / Instructor',
    badge: 'Creator Studio',
    email: 'teacher1@qubeix.com',
    password: 'Password123!',
    icon: FolderKanban,
    color: '#8B5CF6',
    bgColor: 'bg-[#8B5CF6]/15',
    borderColor: 'border-[#8B5CF6]',
    textColor: 'text-[#A78BFA]',
    primaryRoute: 'creator-dashboard',
    description: 'Design interactive quizzes with 6 question types, manage reusable Question Bank, and track learner performance.',
    features: ['Quiz Studio (6 Question Types)', 'Question Bank & Import/Export', 'Publishing & Version Snapshots', 'Student Attempt Tracking'],
    restricted: ['Super Admin User Directory', 'Platform Role Promotion']
  },
  SUPER_ADMIN: {
    key: 'SUPER_ADMIN',
    title: 'Super Admin',
    badge: 'Command Center',
    email: 'admin@qubeix.com',
    password: 'Password123!',
    icon: ShieldCheck,
    color: '#F59E0B',
    bgColor: 'bg-[#F59E0B]/15',
    borderColor: 'border-[#F59E0B]',
    textColor: 'text-[#FBBF24]',
    primaryRoute: 'admin-dashboard',
    description: 'Full platform governance, user directory management, role promotions, and platform-wide attempt analytics.',
    features: ['Global User Management', 'Role Assignment & Promotion', 'Platform Performance Analytics', 'Full Administrative Visibility'],
    restricted: ['None (Universal Access)']
  },
  ORG_ADMIN: {
    key: 'ORG_ADMIN',
    title: 'Organization Admin',
    badge: 'Enterprise Hub',
    email: 'orgadmin@qubeix.com',
    password: 'Password123!',
    icon: Building2,
    color: '#38BDF8',
    bgColor: 'bg-[#38BDF8]/15',
    borderColor: 'border-[#38BDF8]',
    textColor: 'text-[#38BDF8]',
    primaryRoute: 'admin-dashboard',
    description: 'Oversee organization curriculum, manage instructor groups, and inspect cohort test metrics.',
    features: ['Organization Account Overview', 'Curriculum Access Control', 'Teacher & Student Auditing', 'Audit Logs Access'],
    restricted: ['Global Platform Infrastructure Settings']
  },
  SUPPORT: {
    key: 'SUPPORT',
    title: 'Support',
    badge: 'Helpdesk',
    email: 'support@qubeix.com',
    password: 'Password123!',
    icon: Zap,
    color: '#14B8A6',
    bgColor: 'bg-[#14B8A6]/15',
    borderColor: 'border-[#14B8A6]',
    textColor: 'text-[#2DD4BF]',
    primaryRoute: 'support-dashboard',
    description: 'Technical and account helpdesk for registration, login, PIN joining, submission recovery, and ticket escalations.',
    features: ['Ticket Inbox & Escalations', 'User & Institution Lookup', 'Technical Issue Tracking', 'Knowledge Base & History'],
    restricted: ['Modify Assessment Marks', 'View Confidential Quiz Keys']
  },
  EVALUATOR: {
    key: 'EVALUATOR',
    title: 'Evaluator / Examiner',
    badge: 'Grading & Insights',
    email: 'evaluator@qubeix.com',
    password: 'Password123!',
    icon: CheckCircle2,
    color: '#EC4899',
    bgColor: 'bg-[#EC4899]/15',
    borderColor: 'border-[#EC4899]',
    textColor: 'text-[#F472B6]',
    primaryRoute: 'teacher-insights',
    description: 'Evaluate descriptive & short-answer submissions, resolve answer-key challenges, and inspect question-level analytics.',
    features: ['Descriptive Grading Queue', 'Answer-Key Challenge Resolution', '7-Tab Question & Class Insights', 'Student Clarification Replies'],
    restricted: ['Delete Quizzes', 'Platform Infrastructure Settings']
  }
};

export default function LoginView({ setActiveRoute, initialMode = 'INDIVIDUAL' }) {
  const { setSession } = useAuth();
  
  const isDevLoginsEnabled = import.meta.env.VITE_DISABLE_DEV_LOGINS !== 'true';

  // Login Mode: 'INDIVIDUAL' | 'INSTITUTIONAL' | 'PLATFORM_ADMIN'
  const [loginMode, setLoginMode] = useState(initialMode);

  // Selected role tab for quick presets in Institutional mode
  const [selectedRole, setSelectedRole] = useState('STUDENT');
  
  const [email, setEmail] = useState(isDevLoginsEnabled ? ROLE_CONFIGS.STUDENT.email : '');
  const [password, setPassword] = useState(isDevLoginsEnabled ? ROLE_CONFIGS.STUDENT.password : '');
  const [showPassword, setShowPassword] = useState(false);
  
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [quickLoadingRole, setQuickLoadingRole] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [approvalNotice, setApprovalNotice] = useState(null);

  // Appeal Modal State
  const [showAppealModal, setShowAppealModal] = useState(false);
  const [appealName, setAppealName] = useState('');
  const [appealId, setAppealId] = useState('');
  const [appealNotes, setAppealNotes] = useState('');
  const [appealPassword, setAppealPassword] = useState('');
  const [appealLoading, setAppealLoading] = useState(false);
  const [appealError, setAppealError] = useState('');

  // All Seeded Accounts & IDs Modal
  const [showAllAccountsModal, setShowAllAccountsModal] = useState(false);
  const [accountGroupFilter, setAccountGroupFilter] = useState('ALL');

  const ALL_DEMO_ACCOUNTS = [
    // Qubeix Default (Apex Institute)
    { group: 'Qubeix Default', name: 'Student 1 (Alex)', role: 'STUDENT', email: 'student1@qubeix.com', idLabel: 'STU-DEFAULT-1', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    { group: 'Qubeix Default', name: 'Teacher 1 (Prof. Sarah)', role: 'TEACHER', email: 'teacher1@qubeix.com', idLabel: 'TCH-DEFAULT-1', mode: 'INSTITUTIONAL', route: 'creator-dashboard' },
    { group: 'Qubeix Default', name: 'Master Super Admin', role: 'SUPER_ADMIN', email: 'admin@qubeix.com', idLabel: 'SA-MASTER-01', mode: 'PLATFORM_ADMIN', route: 'sa-dashboard' },
    { group: 'Qubeix Default', name: 'Apex Org Admin', role: 'ORG_ADMIN', email: 'orgadmin@qubeix.com', idLabel: 'OA-APEX-01', mode: 'INSTITUTIONAL', route: 'admin-dashboard' },
    { group: 'Qubeix Default', name: 'Dr. Meera Joshi (Evaluator)', role: 'EVALUATOR', email: 'evaluator@qubeix.com', idLabel: 'EVAL-APEX-01', mode: 'INSTITUTIONAL', route: 'teacher-insights' },
    { group: 'Qubeix Default', name: 'Support Agent', role: 'SUPPORT', email: 'support@qubeix.com', idLabel: 'SUP-01', mode: 'INSTITUTIONAL', route: 'support-dashboard' },
    // Amrapali University
    { group: 'Amrapali University', name: 'Dr. Rakesh Joshi', role: 'ORG_ADMIN', email: 'orgadmin@amrapali.ac.in', idLabel: 'usr-amrapali-admin', mode: 'INSTITUTIONAL', route: 'admin-dashboard' },
    { group: 'Amrapali University', name: 'Prof. Neha Bisht', role: 'TEACHER', email: 'teacher@amrapali.ac.in', idLabel: 'usr-amrapali-teacher', mode: 'INSTITUTIONAL', route: 'creator-dashboard' },
    { group: 'Amrapali University', name: 'Dr. Hemant Joshi', role: 'TEACHER', email: 'hod.cse@amrapali.ac.in', idLabel: 'EMP-AMRU-101', mode: 'INSTITUTIONAL', route: 'creator-dashboard' },
    { group: 'Amrapali University', name: 'Aarav Pant', role: 'STUDENT', email: 'student@amrapali.ac.in', idLabel: 'AMRU-2026-014', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    { group: 'Amrapali University', name: 'Kunal Bisht', role: 'STUDENT', email: 'kunal.bisht@amrapali.ac.in', idLabel: 'AMRU-2026-101', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    // IIT Delhi
    { group: 'IIT Delhi', name: 'Prof. Vikramaditya Rao', role: 'ORG_ADMIN', email: 'orgadmin@iitd.ac.in', idLabel: 'usr-iitd-admin', mode: 'INSTITUTIONAL', route: 'admin-dashboard' },
    { group: 'IIT Delhi', name: 'Prof. Ananya Sharma', role: 'TEACHER', email: 'teacher@iitd.ac.in', idLabel: 'usr-iitd-teacher', mode: 'INSTITUTIONAL', route: 'creator-dashboard' },
    { group: 'IIT Delhi', name: 'Prof. Subhashis Banerjee', role: 'TEACHER', email: 'hod.cse@iitd.ac.in', idLabel: 'FAC-IITD-201', mode: 'INSTITUTIONAL', route: 'creator-dashboard' },
    { group: 'IIT Delhi', name: 'Kabir Verma', role: 'STUDENT', email: 'student@iitd.ac.in', idLabel: '2026CS10421', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    { group: 'IIT Delhi', name: 'Aarush Mehta', role: 'STUDENT', email: 'aarush.mehta@iitd.ac.in', idLabel: '2026CS10422', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    // MIET Haldwani
    { group: 'MIET Haldwani', name: 'Dr. Manoj Tiwari', role: 'ORG_ADMIN', email: 'orgadmin@mietkumaon.ac.in', idLabel: 'usr-miet-admin', mode: 'INSTITUTIONAL', route: 'admin-dashboard' },
    { group: 'MIET Haldwani', name: 'Prof. Priya Negi', role: 'TEACHER', email: 'teacher@mietkumaon.ac.in', idLabel: 'usr-miet-teacher', mode: 'INSTITUTIONAL', route: 'creator-dashboard' },
    { group: 'MIET Haldwani', name: 'Rohan Mehra', role: 'STUDENT', email: 'student@mietkumaon.ac.in', idLabel: 'MIET-2026-088', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    { group: 'MIET Haldwani', name: 'Aditya Karki', role: 'STUDENT', email: 'aditya.karki@mietkumaon.ac.in', idLabel: 'MIET-2026-089', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    // MBPG Haldwani
    { group: 'MBPG Haldwani', name: 'Dr. Suresh Chandra', role: 'ORG_ADMIN', email: 'orgadmin@mbpg.ac.in', idLabel: 'usr-mbpg-admin', mode: 'INSTITUTIONAL', route: 'admin-dashboard' },
    { group: 'MBPG Haldwani', name: 'Prof. Kavita Rawat', role: 'TEACHER', email: 'teacher@mbpg.ac.in', idLabel: 'usr-mbpg-teacher', mode: 'INSTITUTIONAL', route: 'creator-dashboard' },
    { group: 'MBPG Haldwani', name: 'Diya Kandpal', role: 'STUDENT', email: 'student@mbpg.ac.in', idLabel: 'MBPG-2026-205', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    { group: 'MBPG Haldwani', name: 'Bhavna Lohani', role: 'STUDENT', email: 'bhavna.lohani@mbpg.ac.in', idLabel: 'MBPG-2026-206', mode: 'INSTITUTIONAL', route: 'learner-dashboard' },
    // Individual Workspace
    { group: 'Individual', name: 'Individual Creator', role: 'INDIVIDUAL', email: 'individual@qubeix.com', idLabel: 'IND-DEFAULT-01', mode: 'INDIVIDUAL', route: 'creator-dashboard' },
    { group: 'Individual', name: 'Priya Malhotra', role: 'INDIVIDUAL', email: 'priya.ind@qubeix.com', idLabel: 'usr-mass-ind-1', mode: 'INDIVIDUAL', route: 'creator-dashboard' },
    { group: 'Individual', name: 'Rohan Deshmukh', role: 'INDIVIDUAL', email: 'rohan.ind@qubeix.com', idLabel: 'usr-mass-ind-2', mode: 'INDIVIDUAL', route: 'creator-dashboard' }
  ];

  // Switch active role tab & preset credentials
  const handleSelectRoleTab = (roleKey) => {
    setSelectedRole(roleKey);
    const config = ROLE_CONFIGS[roleKey];
    if (config) {
      if (isDevLoginsEnabled) {
        setEmail(config.email);
        setPassword(config.password);
      }
      setFieldErrors({});
      setErrorMsg('');
      setApprovalNotice(null);
    }
  };

  const validate = () => {
    const errs = {};
    if (!email.trim()) {
      errs.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = 'Please enter a valid email address.';
    }

    if (!password) {
      errs.password = 'Password is required.';
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const executeLogin = async (targetEmail, targetPassword, overrideRoute = null, forcedMode = null) => {
    setErrorMsg('');
    setApprovalNotice(null);
    setLoading(true);
    const activeMode = forcedMode || loginMode;

    try {
      const endpoint = activeMode === 'PLATFORM_ADMIN' ? '/api/v1/auth/platform-admin-login' : '/api/v1/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail.trim(),
          password: targetPassword,
          ...(activeMode !== 'PLATFORM_ADMIN' ? { loginMode: activeMode } : {})
        })
      });
      const data = await res.json();

      if (data.success) {
        setSession(data.data.accessToken, data.data.refreshToken, data.data.user);
        
        // Target landing page based on workspace & normalized role or override
        if (overrideRoute) {
          setActiveRoute(overrideRoute);
        } else if ((data.data.user.workspaceType || '').toUpperCase() === 'INDIVIDUAL') {
          setActiveRoute('creator-dashboard');
        } else {
          const userRole = (data.data.user.role || '').toUpperCase();
          if (userRole === 'SUPER_ADMIN' || userRole === 'ADMIN') {
            setActiveRoute('sa-dashboard');
          } else if (userRole === 'ORG_ADMIN') {
            setActiveRoute('admin-dashboard');
          } else if (userRole === 'HOD') {
            setActiveRoute('hod-dashboard');
          } else if (userRole === 'SUPPORT') {
            setActiveRoute('support-dashboard');
          } else if (userRole === 'EVALUATOR') {
            setActiveRoute('teacher-insights');
          } else if (userRole === 'TEACHER' || userRole === 'CREATOR') {
            setActiveRoute('creator-dashboard');
          } else {
            setActiveRoute('learner-dashboard');
          }
        }
      } else {
        if (data.error?.code === 'ERR_APPROVAL_PENDING') {
          setApprovalNotice({
            type: 'PENDING',
            message: data.error.message,
            institutionName: data.error.institutionName || 'your registered college'
          });
        } else if (data.error?.code === 'ERR_APPROVAL_REJECTED') {
          setApprovalNotice({
            type: 'REJECTED',
            message: data.error.message,
            institutionName: data.error.institutionName || 'your registered college',
            userRole: data.error.userRole,
            userName: data.error.userName,
            userEmail: data.error.userEmail || targetEmail,
            teacherId: data.error.teacherId,
            studentId: data.error.studentId,
            organizationId: data.error.organizationId
          });
        } else {
          setErrorMsg(data.error?.message || 'Invalid email or password');
        }
      }
    } catch (err) {
      setErrorMsg('Network error: Failed to connect to server');
    } finally {
      setLoading(false);
      setQuickLoadingRole(null);
    }
  };

  const handleOpenAppealModal = () => {
    setAppealName(approvalNotice?.userName || '');
    setAppealId(approvalNotice?.teacherId || approvalNotice?.studentId || '');
    setAppealNotes('');
    setAppealPassword(password || '');
    setAppealError('');
    setShowAppealModal(true);
  };

  const handleSubmitAppeal = async (e) => {
    e.preventDefault();
    setAppealError('');

    if (!appealPassword) {
      setAppealError('Please enter your account password to confirm identity.');
      return;
    }

    setAppealLoading(true);

    try {
      const isTeacherRole = approvalNotice?.userRole === 'TEACHER';
      const payload = {
        email: approvalNotice?.userEmail || email,
        password: appealPassword,
        updatedData: {
          name: appealName.trim(),
          teacherId: isTeacherRole ? appealId.trim() : undefined,
          studentId: !isTeacherRole ? appealId.trim() : undefined,
          notes: appealNotes.trim()
        }
      };

      const res = await fetch('/api/v1/auth/appeal-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (data.success) {
        setShowAppealModal(false);
        setApprovalNotice({
          type: 'PENDING',
          message: 'Appeal submitted successfully! Your updated registration information has been sent to administration. Your status is now PENDING verification.',
          institutionName: approvalNotice?.institutionName || 'your institution'
        });
      } else {
        setAppealError(data.error?.message || 'Failed to submit appeal');
      }
    } catch (err) {
      setAppealError('Network error: Failed to reach server');
    } finally {
      setAppealLoading(false);
    }
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    await executeLogin(email, password);
  };

  // 1-Click Quick Login
  const handleQuickLogin = async (roleKey) => {
    const config = ROLE_CONFIGS[roleKey];
    if (!config) return;
    setQuickLoadingRole(roleKey);
    setSelectedRole(roleKey);
    setEmail(config.email);
    setPassword(config.password);
    await executeLogin(config.email, config.password, config.primaryRoute);
  };

  const INSTITUTION_QUICK_LOGINS = [
    { key: 'amrapali', label: 'Amrapali Univ.', email: 'orgadmin@amrapali.ac.in', password: 'Password123!' },
    { key: 'iitd', label: 'IIT Delhi', email: 'orgadmin@iitd.ac.in', password: 'Password123!' },
    { key: 'miet', label: 'MIET Haldwani', email: 'orgadmin@mietkumaon.ac.in', password: 'Password123!' },
    { key: 'mbpg', label: 'MBPG Haldwani', email: 'orgadmin@mbpg.ac.in', password: 'Password123!' }
  ];

  const handleInstitutionQuickLogin = async (inst) => {
    setQuickLoadingRole(inst.key);
    setSelectedRole('ORG_ADMIN');
    setEmail(inst.email);
    setPassword(inst.password);
    await executeLogin(inst.email, inst.password, 'admin-dashboard');
  };

  const activeRoleConfig = ROLE_CONFIGS[selectedRole] || ROLE_CONFIGS.STUDENT;
  const ActiveIcon = activeRoleConfig.icon;

  return (
    <div className="max-w-4xl mx-auto py-8 space-y-7">
      
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#121D32] border border-[#1F304E] text-xs font-mono text-[#34D399]">
          <Zap size={14} className="fill-current" />
          Qubeix Dual Authentication Gateway
        </div>
        <h1 className="text-3xl font-extrabold text-white tracking-wide">
          Sign In to Qubeix
        </h1>
        <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
          Choose between Individual self-paced access or your verified School / College portal.
        </p>
      </div>

      {/* Mode Selector Tabs: Individual vs School/College */}
      <div className="grid grid-cols-2 gap-3 p-1.5 bg-[#0D1524] border border-[#1E2D4A] rounded-2xl max-w-md mx-auto">
        <button
          type="button"
          onClick={() => {
            setLoginMode('INDIVIDUAL');
            if (isDevLoginsEnabled) {
              setEmail('individual@qubeix.com');
              setPassword('Password123!');
            }
            setErrorMsg('');
            setApprovalNotice(null);
          }}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
            loginMode === 'INDIVIDUAL'
              ? 'bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/40 shadow-lg shadow-[#10B981]/10'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <User size={15} />
          <span>Individual Login</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setLoginMode('INSTITUTIONAL');
            setErrorMsg('');
            setApprovalNotice(null);
          }}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
            loginMode === 'INSTITUTIONAL'
              ? 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40 shadow-lg shadow-[#38BDF8]/10'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Building2 size={15} />
          <span>School / College Login</span>
        </button>
      </div>

      {/* Dedicated Platform Admin Login Switch (Separated from Individual & School/College) */}
      <div className="text-center">
        <button
          type="button"
          onClick={() => {
            setLoginMode('PLATFORM_ADMIN');
            if (isDevLoginsEnabled) {
              setEmail(ROLE_CONFIGS.SUPER_ADMIN.email);
              setPassword(ROLE_CONFIGS.SUPER_ADMIN.password);
            }
            setErrorMsg('');
            setApprovalNotice(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-bold border transition-all ${
            loginMode === 'PLATFORM_ADMIN'
              ? 'bg-[#F59E0B]/20 text-[#FBBF24] border-[#F59E0B]/40'
              : 'bg-[#0D1524] text-[#94A3B8] border-[#1E2D4A] hover:text-[#FBBF24]'
          }`}
        >
          <ShieldCheck size={13} />
          <span>Platform Admin Portal</span>
        </button>
      </div>

      {/* Global Error Banner */}
      {errorMsg && (
        <div className="dashboard-card p-4 border-l-4 border-l-[#F43F5E] flex items-center gap-3 text-xs text-[#F43F5E] max-w-2xl mx-auto animate-in fade-in">
          <AlertCircle size={18} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Institutional Approval Notice Gate */}
      {approvalNotice && (
        <div className={`dashboard-card p-5 border-l-4 max-w-2xl mx-auto space-y-3 animate-in fade-in ${
          approvalNotice.type === 'PENDING'
            ? 'border-l-[#F59E0B] bg-[#F59E0B]/10'
            : 'border-l-[#F43F5E] bg-[#F43F5E]/10'
        }`}>
          <div className="flex items-start gap-3">
            <ShieldAlert size={22} className={`shrink-0 mt-0.5 ${
              approvalNotice.type === 'PENDING' ? 'text-[#FBBF24]' : 'text-[#F43F5E]'
            }`} />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">
                {approvalNotice.type === 'PENDING' ? 'Institutional Approval Required' : 'Institutional Registration Declined'}
              </h3>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                {approvalNotice.message}
              </p>
              {approvalNotice.type === 'PENDING' && (
                <p className="text-[11px] text-[#94A3B8] pt-1">
                  Security Rule: To protect academic integrity, no user can access institutional sections until approved by an administrator or instructor.
                </p>
              )}
            </div>
          </div>

          {approvalNotice.type === 'REJECTED' && (
            <div className="pt-2.5 pb-1 border-t border-[#F43F5E]/20 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-white">Need to correct your information or appeal this decision?</p>
                <p className="text-[11px] text-[#94A3B8]">You can update your ID, name, or submit clarification to administrators.</p>
              </div>
              <button
                type="button"
                onClick={handleOpenAppealModal}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-[#38BDF8] hover:bg-[#0284C7] transition-all flex items-center gap-1.5 shadow-md shadow-[#38BDF8]/20"
              >
                <FileEdit size={14} />
                Appeal with Updated Data
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
            <span className="text-[11px] text-[#94A3B8]">Want to practice self-paced quizzes in the meantime?</span>
            <button
              onClick={() => {
                setLoginMode('INDIVIDUAL');
                setSelectedRole('STUDENT');
                if (isDevLoginsEnabled) {
                  setEmail(ROLE_CONFIGS.STUDENT.email);
                  setPassword(ROLE_CONFIGS.STUDENT.password);
                }
                setApprovalNotice(null);
                setErrorMsg('');
              }}
              className="text-xs font-bold text-[#34D399] hover:underline"
            >
              Use Individual Mode &rarr;
            </button>
          </div>
        </div>
      )}

      {/* Institutional Role Selector Tabs (Only in Institutional Mode) */}
      {loginMode === 'INSTITUTIONAL' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 animate-in fade-in">
          {Object.values(ROLE_CONFIGS).map(role => {
            const Icon = role.icon;
            const isSelected = selectedRole === role.key;

            return (
              <button
                key={role.key}
                type="button"
                onClick={() => handleSelectRoleTab(role.key)}
                className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 relative ${
                  isSelected
                    ? `${role.bgColor} ${role.borderColor} shadow-lg shadow-${role.color}/10 scale-[1.02]`
                    : 'bg-[#0E1626] border-[#1B2A44] hover:bg-[#142036] hover:border-[#2C3F63] opacity-80 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold ${
                    isSelected ? 'bg-white/10 text-white' : 'bg-[#121D32] text-[#94A3B8]'
                  }`}>
                    <Icon size={18} />
                  </div>
                  {isSelected && (
                    <span className="w-2 h-2 rounded-full bg-[#10B981] animate-ping" />
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-bold text-white truncate">{role.title}</h3>
                  <span className={`text-[10px] font-mono font-semibold ${role.textColor}`}>
                    {role.badge}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Login Area */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Explainer / Matrix (5 Columns) */}
        <div className="md:col-span-5 space-y-4">
          
          {loginMode === 'INDIVIDUAL' ? (
            <div className="dashboard-card p-6 border border-[#10B981]/30 space-y-4 bg-gradient-to-br from-[#0F1E2A] to-[#0A1220]">
              <div className="flex items-center gap-3 pb-3 border-b border-[#1B2A44]">
                <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 text-[#34D399] flex items-center justify-center">
                  <User size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Individual Learner</h3>
                  <p className="text-[10px] text-[#34D399] font-mono">Open & Unaffiliated</p>
                </div>
              </div>

              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Enjoy open access to practice quizzes, custom difficulty filters, Quizlet-style flashcards, and your personal Mistake Notebook.
              </p>

              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#34D399] block">
                  Individual Workspace Capabilities:
                </span>
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <CheckCircle2 size={13} className="text-[#34D399] shrink-0" />
                  <span>Create &amp; Manage Personal Quizzes</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <CheckCircle2 size={13} className="text-[#34D399] shrink-0" />
                  <span>Personal Question Bank &amp; Saved Questions</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <CheckCircle2 size={13} className="text-[#34D399] shrink-0" />
                  <span>Host &amp; Join Quizzes via PIN or Link</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <CheckCircle2 size={13} className="text-[#34D399] shrink-0" />
                  <span>Personal Analytics &amp; Assessment Calendar</span>
                </div>
              </div>

              {isDevLoginsEnabled && loginMode === 'INSTITUTIONAL' && (
                <div className="pt-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setEmail('individual@qubeix.com');
                      setPassword('Password123!');
                      executeLogin('individual@qubeix.com', 'Password123!', 'creator-dashboard', 'INDIVIDUAL');
                    }}
                    className="btn-emerald-primary w-full py-2.5 text-xs font-bold gap-2 shadow-lg shadow-[#10B981]/20"
                  >
                    <Sparkles size={14} />
                    1-Click Individual Login
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className={`dashboard-card p-6 border ${activeRoleConfig.borderColor} space-y-4 relative overflow-hidden`}>
              {/* Institutional Role Header */}
              <div className="flex items-center gap-3 pb-3 border-b border-[#1B2A44]">
                <div className={`w-10 h-10 rounded-xl ${activeRoleConfig.bgColor} flex items-center justify-center ${activeRoleConfig.textColor}`}>
                  <ActiveIcon size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{activeRoleConfig.title}</h3>
                  <p className="text-[10px] text-[#64748B] font-mono">Institutional Role</p>
                </div>
              </div>

              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                {activeRoleConfig.description}
              </p>

              {/* Allowed Features */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#34D399] block">
                  Institutional Scope:
                </span>
                {activeRoleConfig.features.map(f => (
                  <div key={f} className="flex items-center gap-2 text-xs text-[#94A3B8]">
                    <CheckCircle2 size={13} className="text-[#34D399] shrink-0" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>

              {/* 1-Click Instant Login Button */}
              {isDevLoginsEnabled ? (
                <div className="pt-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickLogin(selectedRole)}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg ${
                      selectedRole === 'STUDENT'
                        ? 'bg-[#10B981] hover:bg-[#059669] text-[#042F2E] shadow-[#10B981]/20'
                        : selectedRole === 'TEACHER'
                        ? 'bg-[#8B5CF6] hover:bg-[#7C3AED] text-white shadow-[#8B5CF6]/20'
                        : selectedRole === 'SUPER_ADMIN'
                        ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#042F2E] shadow-[#F59E0B]/20'
                        : 'bg-[#38BDF8] hover:bg-[#0284C7] text-[#042F2E] shadow-[#38BDF8]/20'
                    }`}
                  >
                    {quickLoadingRole === selectedRole ? (
                      <div className="flex items-center gap-2">
                        <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        Signing in as {activeRoleConfig.title}...
                      </div>
                    ) : (
                      <>
                        <Sparkles size={14} />
                        1-Click Login as {activeRoleConfig.title}
                        <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="pt-3">
                  <div className="p-3 bg-[#0B111D] rounded-xl border border-[#1B2A44] text-center text-xs text-[#64748B] flex items-center justify-center gap-2 font-mono">
                    <Lock size={14} className="text-[#38BDF8]" />
                    <span>Institutional Security Enforced</span>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>

        {/* Right Column: Standard Credentials Form (7 Columns) */}
        <div className="md:col-span-7">
          <div className="dashboard-card p-6 md:p-8 space-y-5 border border-[#1B2A44]">
            
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <div>
                <h2 className="text-base font-bold text-white">
                  {loginMode === 'INDIVIDUAL' ? 'Individual Sign In' : 'Institutional Sign In'}
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  {loginMode === 'INDIVIDUAL' 
                    ? 'Enter your individual credentials to access your personal dashboard.'
                    : 'Enter your verified college email and password.'}
                </p>
              </div>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                loginMode === 'INDIVIDUAL' 
                  ? 'bg-[#10B981]/20 text-[#34D399]'
                  : `${activeRoleConfig.bgColor} ${activeRoleConfig.textColor}`
              }`}>
                {loginMode === 'INDIVIDUAL' ? 'Mode: Individual' : `Role: ${selectedRole}`}
              </span>
            </div>

            <form onSubmit={handleManualSubmit} noValidate className="space-y-4">
              
              {/* Email field */}
              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Email Address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="username email"
                  autoCapitalize="none"
                  spellCheck="false"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors(prev => ({ ...prev, email: null }));
                  }}
                  className={`input-field text-xs ${fieldErrors.email ? 'border-[#F43F5E] focus:border-[#F43F5E] focus:ring-[#F43F5E]/20' : ''}`}
                />
                {fieldErrors.email && (
                  <p className="text-xs text-[#F43F5E] mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle size={13} className="shrink-0" />
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              {/* Password field */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="text-xs font-semibold text-[#94A3B8]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setActiveRoute('forgot-password')}
                    className="text-[11px] text-[#34D399] hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) setFieldErrors(prev => ({ ...prev, password: null }));
                    }}
                    className={`input-field pr-10 text-xs ${fieldErrors.password ? 'border-[#F43F5E] focus:border-[#F43F5E] focus:ring-[#F43F5E]/20' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {fieldErrors.password && (
                  <p className="text-xs text-[#F43F5E] mt-1.5 flex items-center gap-1 font-semibold">
                    <AlertCircle size={13} className="shrink-0" />
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="btn-emerald-primary w-full py-2.5 text-xs font-bold gap-2 mt-2 shadow-lg shadow-[#10B981]/15"
              >
                {loading && !quickLoadingRole ? (
                  <div className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Verifying Credentials...
                  </div>
                ) : (
                  <>
                    <LogIn size={15} />
                    {loginMode === 'INDIVIDUAL' ? 'Sign In (Individual Account)' : 'Sign In (Institutional Portal)'}
                  </>
                )}
              </button>
            </form>

            <div className="pt-3 border-t border-[#1B2A44] flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Don't have an account?</span>
              <button
                onClick={() => setActiveRoute('register')}
                className="text-[#34D399] font-bold hover:underline"
              >
                Create an Account &rarr;
              </button>
            </div>

            {isDevLoginsEnabled && loginMode === 'INSTITUTIONAL' && (
              <div className="pt-4 border-t border-[#1B2A44] space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
                  <Sparkles size={13} className="text-[#34D399]" />
                  1-Click Quick Stakeholder Login
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.values(ROLE_CONFIGS).map(role => {
                    const Icon = role.icon;
                    const isBusy = quickLoadingRole === role.key;
                    return (
                      <button
                        key={role.key}
                        type="button"
                        disabled={loading}
                        onClick={() => handleQuickLogin(role.key)}
                        className={`px-2.5 py-2 rounded-xl border text-left transition-all flex items-center gap-2 text-[11px] font-bold ${role.bgColor} ${role.borderColor}/50 hover:${role.borderColor} text-white disabled:opacity-50`}
                      >
                        {isBusy ? (
                          <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                        ) : (
                          <Icon size={14} className={`${role.textColor} shrink-0`} />
                        )}
                        <span className="truncate">{role.title.split('/')[0].trim()}</span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5 pt-2">
                  <Building2 size={13} className="text-[#38BDF8]" />
                  1-Step Institution Org Admin Login
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {INSTITUTION_QUICK_LOGINS.map(inst => {
                    const isBusy = quickLoadingRole === inst.key;
                    return (
                      <button
                        key={inst.key}
                        type="button"
                        disabled={loading}
                        onClick={() => handleInstitutionQuickLogin(inst)}
                        className="px-2.5 py-2 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 hover:border-[#38BDF8] text-left transition-all flex items-center gap-2 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        {isBusy ? (
                          <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                        ) : (
                          <Building2 size={13} className="text-[#38BDF8] shrink-0" />
                        )}
                        <span className="truncate">{inst.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllAccountsModal(true)}
                  className="w-full mt-2 py-2 px-3 rounded-xl border border-[#1E304D] bg-[#0B1628] hover:border-[#34D399]/60 text-xs font-bold text-[#34D399] flex items-center justify-center gap-2 transition-all"
                >
                  <Users size={14} />
                  Browse All Seeded Usernames & IDs (1-Click Login)
                </button>
              </div>
            )}

            {isDevLoginsEnabled && loginMode === 'INDIVIDUAL' && (
              <div className="pt-4 border-t border-[#1B2A44]">
                <button
                  type="button"
                  onClick={() => { setAccountGroupFilter('Individual'); setShowAllAccountsModal(true); }}
                  className="w-full py-2 px-3 rounded-xl border border-[#1E304D] bg-[#0B1628] hover:border-[#34D399]/60 text-xs font-bold text-[#34D399] flex items-center justify-center gap-2 transition-all"
                >
                  <Users size={14} />
                  Browse All Seeded Usernames & IDs (1-Click Login)
                </button>
              </div>
            )}

          </div>
        </div>

      </div>

      {/* Appeal Declined Registration Modal */}
      {showAppealModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg rounded-2xl bg-[#0D1524] border border-white/[0.12] shadow-2xl p-6 space-y-4 text-left">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-[#1E293B]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#38BDF8]/15 text-[#38BDF8] flex items-center justify-center">
                  <FileEdit size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Appeal Registration Request</h3>
                  <p className="text-[11px] text-[#94A3B8]">
                    Resubmit corrected institutional details for {approvalNotice?.institutionName || 'your institution'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAppealModal(false)}
                className="p-1 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.05] transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Error Banner */}
            {appealError && (
              <div className="p-3 rounded-xl bg-[#F43F5E]/15 border border-[#F43F5E]/30 text-xs text-[#F43F5E] flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{appealError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmitAppeal} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Registered Email (Verified)
                </label>
                <input
                  type="email"
                  disabled
                  value={approvalNotice?.userEmail || email}
                  className="w-full py-2 px-3 rounded-xl bg-[#080D18] border border-[#1E293B] text-xs text-[#64748B] font-mono cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={appealName}
                  onChange={(e) => setAppealName(e.target.value)}
                  placeholder="Your full legal or academic name"
                  className="w-full py-2 px-3 rounded-xl bg-[#121D32] border border-[#1E293B] text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  {approvalNotice?.userRole === 'TEACHER' ? 'Teacher ID / Faculty ID' : 'Student ID / Roll Number'}
                </label>
                <input
                  type="text"
                  required
                  value={appealId}
                  onChange={(e) => setAppealId(e.target.value)}
                  placeholder={approvalNotice?.userRole === 'TEACHER' ? 'e.g., FAC-2026-081' : 'e.g., 2410301049'}
                  className="w-full py-2 px-3 rounded-xl bg-[#121D32] border border-[#1E293B] text-xs text-white font-mono focus:outline-none focus:border-[#38BDF8]"
                />
                <p className="text-[10px] text-[#64748B] mt-0.5">
                  Ensure this matches your official institutional faculty or student ID card.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Appeal Explanation / Correction Notes
                </label>
                <textarea
                  rows={3}
                  required
                  value={appealNotes}
                  onChange={(e) => setAppealNotes(e.target.value)}
                  placeholder="Explain why your application was previously rejected and what details have been corrected (e.g. corrected faculty ID, transferred department, verification order number)..."
                  className="w-full py-2 px-3 rounded-xl bg-[#121D32] border border-[#1E293B] text-xs text-white focus:outline-none focus:border-[#38BDF8] resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Confirm Account Password
                </label>
                <input
                  type="password"
                  required
                  value={appealPassword}
                  onChange={(e) => setAppealPassword(e.target.value)}
                  placeholder="Enter your account password to verify identity"
                  className="w-full py-2 px-3 rounded-xl bg-[#121D32] border border-[#1E293B] text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-[#1E293B] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAppealModal(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-[#94A3B8] hover:text-white hover:bg-white/[0.05] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={appealLoading}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#38BDF8] hover:bg-[#0284C7] transition-all flex items-center gap-1.5 shadow-lg shadow-[#38BDF8]/20 disabled:opacity-50"
                >
                  {appealLoading ? (
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  Submit Appeal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* All Seeded Usernames & IDs Modal */}
      {showAllAccountsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="relative w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl bg-[#0D1524] border border-[#1E304D] shadow-2xl overflow-hidden text-left">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E304D] bg-[#0B1628]">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Users size={16} className="text-[#34D399]" />
                  Seeded Demo Accounts & Institutional IDs
                </h3>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  All demo accounts share password <span className="font-mono text-[#34D399]">Password123!</span> — click Login to sign in immediately.
                </p>
              </div>
              <button type="button" onClick={() => setShowAllAccountsModal(false)} className="text-[#94A3B8] hover:text-white p-1">
                <X size={18} />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-[#1E304D] flex flex-wrap gap-1.5 bg-[#07101D]">
              {['ALL', 'Qubeix Default', 'Amrapali University', 'IIT Delhi', 'MIET Haldwani', 'MBPG Haldwani', 'Individual'].map((grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setAccountGroupFilter(grp)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    accountGroupFilter === grp
                      ? 'bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/40'
                      : 'bg-[#0B1628] text-[#94A3B8] border border-[#1E304D] hover:text-white'
                  }`}
                >
                  {grp}
                </button>
              ))}
            </div>

            <div className="p-5 overflow-y-auto space-y-2">
              {ALL_DEMO_ACCOUNTS.filter(a => accountGroupFilter === 'ALL' || a.group === accountGroupFilter).map((acc) => (
                <div key={acc.email} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#0B1628] border border-[#1E304D] hover:border-[#34D399]/40">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-white">{acc.name}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#182842] text-[#38BDF8]">{acc.role}</span>
                      <span className="text-[10px] font-mono text-[#94A3B8]">{acc.group}</span>
                    </div>
                    <div className="text-[11px] text-[#CBD5E1] mt-1 flex flex-wrap gap-3 font-mono">
                      <span>{acc.email}</span>
                      <span className="text-[#64748B]">ID: {acc.idLabel}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMode(acc.mode === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'INSTITUTIONAL');
                        setEmail(acc.email);
                        setPassword('Password123!');
                        setShowAllAccountsModal(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#101E34] border border-[#1E304D] text-[11px] font-bold text-[#CBD5E1] hover:text-white"
                    >
                      Fill
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={async () => {
                        setShowAllAccountsModal(false);
                        setLoginMode(acc.mode === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'INSTITUTIONAL');
                        setEmail(acc.email);
                        setPassword('Password123!');
                        await executeLogin(acc.email, 'Password123!', acc.route, acc.mode);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#34D399] text-[#022C22] text-[11px] font-bold hover:bg-[#10B981] disabled:opacity-50"
                    >
                      1-Click Login
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
