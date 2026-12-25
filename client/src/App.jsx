import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from './context/AuthContext';
import { User, Key, LogOut, ChevronDown, Command, Menu } from 'lucide-react';
import Sidebar from './components/Sidebar';
import QuickNavPalette from './components/QuickNavPalette';
import NotificationBell from './components/NotificationBell';
import ErrorBoundary from './components/ErrorBoundary';
import LandingView from './views/LandingView';
import RegisterView from './views/RegisterView';
import LoginView from './views/LoginView';
import ForgotPasswordView from './views/ForgotPasswordView';
import ResetPasswordView from './views/ResetPasswordView';
import VerifyEmailView from './views/VerifyEmailView';
import ProfileView from './views/ProfileView';
import CreatorDashboardView from './views/CreatorDashboardView';
import LearnerDashboardView from './views/LearnerDashboardView';
import QuizStudioView from './views/QuizStudioView';
import QuizStudioLauncherView from './views/QuizStudioLauncherView';
import QuestionBankView from './views/QuestionBankView';
import QuizPreviewModal from './views/QuizPreviewModal';
import QuizAttemptView from './views/QuizAttemptView';
import QuizResultView from './views/QuizResultView';
import MistakeNotebookView from './views/MistakeNotebookView';
import AttemptHistoryView from './views/AttemptHistoryView';
import SavedQuestionsView from './views/SavedQuestionsView';
import AssessmentCalendarView from './views/AssessmentCalendarView';
import QuestionsRequestsView from './views/QuestionsRequestsView';
import NotificationsView from './views/NotificationsView';
import HodDashboardView from './views/HodDashboardView';
import SupportDashboardView from './views/SupportDashboardView';
import SuperAdminView from './views/SuperAdminView';
import SuperAdminConsoleView from './views/SuperAdminConsoleView';
import OrgAdminConsoleView from './views/OrgAdminConsoleView';
import LiveHostView from './views/LiveHostView';
import LiveSessionView from './views/LiveSessionView';
import TeacherInsightsView from './views/TeacherInsightsView';

export default function App() {
  const { user, accessToken, loading, logout, workspaces, switchWorkspace, setSession } = useAuth();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [quickNavOpen, setQuickNavOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [profileSection, setProfileSection] = useState('identity');
  const profileMenuRef = useRef(null);
  const [activeStudioQuizId, setActiveStudioQuizId] = useState(() => sessionStorage.getItem('quiz_active_studio_id') || null);
  const [previewQuizId, setPreviewQuizId] = useState(null);
  
  // Phase P3 Taking & Result State
  const extractTakeQuizIdFromUrl = () => {
    try {
      const h = (window.location.hash || '').replace(/^#/, '').trim();
      const p = (window.location.pathname || '').replace(/^\/|\/$/g, '').trim();
      const target = h.toLowerCase().startsWith('take-quiz/') ? h : (p.toLowerCase().startsWith('take-quiz/') ? p : '');
      if (target) return target.slice(10).trim();
    } catch {}
    return null;
  };
  const urlTakeQuizId = extractTakeQuizIdFromUrl();
  const [activeAttemptId, setActiveAttemptId] = useState(() => (urlTakeQuizId ? null : (sessionStorage.getItem('quiz_active_attempt_id') || null)));
  const [activeAttemptQuizId, setActiveAttemptQuizId] = useState(() => urlTakeQuizId || sessionStorage.getItem('quiz_active_attempt_quiz_id') || null);
  const [resultAttemptId, setResultAttemptId] = useState(() => sessionStorage.getItem('quiz_result_attempt_id') || null);

  // Phase P4 Live Session State
  const [activeLiveSessionId, setActiveLiveSessionId] = useState(() => sessionStorage.getItem('quiz_active_live_session_id') || null);
  const [activeLivePin, setActiveLivePin] = useState(() => sessionStorage.getItem('quiz_active_live_pin') || '');
  
  // Valid routes supported in Qubeix
  const VALID_ROUTES = [
    'landing', 'register', 'login', 'platform-admin-login', 'forgot-password', 'reset-password',
    'verify-email', 'profile', 'creator-dashboard', 'quiz-studio',
    'question-bank', 'teacher-insights', 'learner-dashboard', 'quiz-attempt', 'quiz-result',
    'mistake-notebook', 'attempt-history', 'assessment-calendar',
    'questions-requests', 'notifications', 'announcements', 'hod-dashboard', 'support-dashboard',
    'admin-dashboard', 'oa-dashboard', 'oa-institution', 'oa-users', 'oa-academics',
    'oa-assessments', 'oa-calendar', 'oa-analytics', 'oa-invitations', 'oa-announcements', 'oa-settings',
    'sa-dashboard', 'sa-orgs', 'sa-org-approvals', 'sa-org-manual', 'sa-org-archived',
    'sa-users', 'sa-academics', 'sa-quizzes', 'sa-admins', 'sa-insights',
    'sa-config', 'sa-support', 'sa-infra', 'sa-security', 'sa-announcements',
    'live-host', 'live-session'
  ];

  function resolvePathToRoute(pathname, currentUser = null) {
    const clean = (pathname || '').replace(/^\/|\/$/g, '').trim().toLowerCase();
    if (!clean || clean === 'landing') return 'landing';

    // Handle /take-quiz/:quizId direct & QR links
    if (clean.startsWith('take-quiz/')) {
      const qId = clean.slice(10).trim();
      if (qId) {
        try {
          sessionStorage.setItem('quiz_active_attempt_quiz_id', qId);
          sessionStorage.removeItem('quiz_active_attempt_id');
        } catch (e) {}
      }
      const activeUser = currentUser || user;
      if (!activeUser && !localStorage.getItem('quiz_access_token')) {
        try { sessionStorage.setItem('quiz_pending_take_id', qId); } catch (e) {}
        return 'login';
      }
      return 'quiz-attempt';
    }

    // Handle /join/:inviteCode assignment invitation links
    if (clean.startsWith('join/')) {
      const code = clean.slice(5).trim().toUpperCase();
      if (code) {
        try { sessionStorage.setItem('quiz_pending_invite_code', code); } catch (e) {}
      }
      const activeUser = currentUser || user;
      if (!activeUser && !localStorage.getItem('quiz_access_token')) {
        return 'login';
      }
      return 'learner-dashboard';
    }

    // Handle generic /dashboard alias mapping to role-specific dashboard
    if (clean === 'dashboard') {
      const activeUser = currentUser || user;
      if (!activeUser) {
        const hasToken = !!localStorage.getItem('quiz_access_token');
        if (hasToken) {
          const saved = sessionStorage.getItem('quiz_active_route');
          if (saved && saved.includes('dashboard')) return saved;
          return 'learner-dashboard';
        }
        return 'login';
      }
      const wsType = (activeUser.workspaceType || activeUser.accountType || 'INSTITUTIONAL').toUpperCase();
      if (wsType === 'INDIVIDUAL') return 'creator-dashboard';
      const role = (activeUser.role || '').toUpperCase();
      if (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'ORG_ADMIN') return 'admin-dashboard';
      if (role === 'HOD') return 'hod-dashboard';
      if (role === 'SUPPORT') return 'support-dashboard';
      if (role === 'EVALUATOR') return 'teacher-insights';
      if (role === 'TEACHER' || role === 'CREATOR') return 'creator-dashboard';
      return 'learner-dashboard';
    }

    if (VALID_ROUTES.includes(clean)) return clean;
    return null;
  }

  // URL check for initial query parameters or persisted route
  const [activeRoute, setActiveRouteState] = useState(() => {
    const path = window.location.pathname;
    if (path.includes('verify-email') || window.location.search.includes('verify-email')) return 'verify-email';
    if (path.includes('reset-password') || window.location.search.includes('reset-password')) return 'reset-password';
    
    // Check URL hash first (e.g. #take-quiz/quiz-id or #creator-dashboard)
    const hash = (window.location.hash || '').replace('#', '').trim();
    if (hash) {
      const fromHash = resolvePathToRoute(hash);
      if (fromHash) return fromHash;
      if (VALID_ROUTES.includes(hash)) return hash;
    }

    // Check real URL pathname (e.g. /profile, /dashboard, /take-quiz/quiz-id)
    const fromPath = resolvePathToRoute(path);
    if (fromPath) return fromPath;

    // Check sessionStorage
    const saved = sessionStorage.getItem('quiz_active_route');
    if (saved && VALID_ROUTES.includes(saved)) return saved;

    return 'landing';
  });

  const setActiveRoute = useCallback((route) => {
    setActiveRouteState(route);
    setProfileMenuOpen(false);
    try {
      sessionStorage.setItem('quiz_active_route', route);
      const targetPath = route === 'landing' ? '/' : `/${route}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ route }, '', targetPath);
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch (e) {}
  }, []);

  // Ensure browser scroll restoration does not override top-of-page navigation on login/route switches
  useEffect(() => {
    try {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
      }
    } catch (e) {}
  }, []);

  useEffect(() => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch (e) {
      window.scrollTo(0, 0);
    }
  }, [activeRoute, user?.id]);

  // Close profile dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Listen for browser Back / Forward (popstate) navigation
  useEffect(() => {
    const handlePopState = (e) => {
      const fromPath = resolvePathToRoute(window.location.pathname, user);
      if (fromPath && fromPath !== activeRoute) {
        setActiveRouteState(fromPath);
        sessionStorage.setItem('quiz_active_route', fromPath);
      } else if (e.state?.route && e.state.route !== activeRoute) {
        setActiveRouteState(e.state.route);
        sessionStorage.setItem('quiz_active_route', e.state.route);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeRoute, user]);

  // Requirement: If on any protected/authenticated page and user logs out, return to landing page
  // CRITICAL: Wait until AuthContext finishes loading on refresh before evaluating
  useEffect(() => {
    if (loading) return;
    if (!user && !['landing', 'login', 'platform-admin-login', 'register', 'forgot-password', 'reset-password', 'verify-email', 'live-session'].includes(activeRoute)) {
      setActiveRoute('landing');
    }
  }, [user, loading, activeRoute, setActiveRoute]);

  // Resolve /dashboard to specific role dashboard once user profile finishes loading
  useEffect(() => {
    if (!loading && user && window.location.pathname.replace(/^\/|\/$/g, '') === 'dashboard') {
      const target = resolvePathToRoute('dashboard', user);
      if (target && target !== activeRoute) {
        setActiveRoute(target);
      }
    }
  }, [loading, user, activeRoute, setActiveRoute]);

  // Strict Role-Based & Workspace-Based View Guard
  useEffect(() => {
    if (!user) return;
    const wsType = (user.workspaceType || user.accountType || 'INSTITUTIONAL').toUpperCase();
    const role = (user.role || '').toUpperCase();
    const isSuperAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN';
    const isOrgAdmin = role === 'ORG_ADMIN';
    const isHod = role === 'HOD' || Boolean(user?.isHOD);
    const isSupport = role === 'SUPPORT';
    const isEvaluator = role === 'EVALUATOR';
    const isTeacher = role === 'TEACHER' || role === 'CREATOR';
    const isStudent = role === 'STUDENT' || role === 'LEARNER';

    if (wsType === 'INDIVIDUAL' && ['admin-dashboard', 'hod-dashboard', 'support-dashboard', 'learner-dashboard'].includes(activeRoute)) {
      setActiveRoute('creator-dashboard');
      return;
    }

    if (isEvaluator && ['creator-dashboard', 'quiz-studio', 'question-bank', 'admin-dashboard', 'learner-dashboard', 'support-dashboard', 'hod-dashboard'].includes(activeRoute)) {
      setActiveRoute('teacher-insights');
      return;
    }

    if (isHod && !isTeacher && ['creator-dashboard', 'quiz-studio', 'question-bank', 'admin-dashboard', 'learner-dashboard', 'support-dashboard'].includes(activeRoute)) {
      setActiveRoute('hod-dashboard');
      return;
    }

    if (isSupport && ['creator-dashboard', 'quiz-studio', 'question-bank', 'teacher-insights', 'admin-dashboard', 'learner-dashboard', 'hod-dashboard'].includes(activeRoute)) {
      setActiveRoute('support-dashboard');
      return;
    }

    // Student blocked from Teacher Studio and Admin Console
    if (isStudent && ['creator-dashboard', 'quiz-studio', 'question-bank', 'teacher-insights', 'admin-dashboard', 'hod-dashboard', 'support-dashboard'].includes(activeRoute)) {
      setActiveRoute('learner-dashboard');
    }

    // Teacher blocked from Admin Console and Student platform
    if (isTeacher && !isSuperAdmin && !isOrgAdmin && !isHod && ['admin-dashboard', 'learner-dashboard', 'hod-dashboard', 'support-dashboard'].includes(activeRoute)) {
      setActiveRoute('creator-dashboard');
    }

    // Org Admin blocked from Student platform
    if (isOrgAdmin && !isSuperAdmin && ['learner-dashboard'].includes(activeRoute)) {
      setActiveRoute('admin-dashboard');
    }

    // Handle pending #take-quiz/:quizId redirect after login
    if (user) {
      try {
        const pendingTakeId = sessionStorage.getItem('quiz_pending_take_id');
        if (pendingTakeId) {
          sessionStorage.removeItem('quiz_pending_take_id');
          setActiveAttemptQuizId(pendingTakeId);
          sessionStorage.setItem('quiz_active_attempt_quiz_id', pendingTakeId);
          setActiveAttemptId(null);
          sessionStorage.removeItem('quiz_active_attempt_id');
          setActiveRoute('quiz-attempt');
        }
      } catch (e) {}
    }
  }, [user, activeRoute, setActiveRoute]);

  const handleOpenStudio = (quizId) => {
    setActiveStudioQuizId(quizId);
    try {
      if (quizId) sessionStorage.setItem('quiz_active_studio_id', quizId);
      else sessionStorage.removeItem('quiz_active_studio_id');
    } catch {}
    setActiveRoute('quiz-studio');
  };

  // Clear previously edited quiz whenever user navigates away from Quiz Studio
  useEffect(() => {
    if (activeRoute !== 'quiz-studio' && activeStudioQuizId) {
      setActiveStudioQuizId(null);
      try { sessionStorage.removeItem('quiz_active_studio_id'); } catch {}
    }
  }, [activeRoute, activeStudioQuizId]);

  const handleOpenPreview = (quizId) => {
    setPreviewQuizId(quizId);
  };

  // Taking flows
  const handleStartAttempt = (quizId) => {
    setActiveAttemptQuizId(quizId);
    sessionStorage.setItem('quiz_active_attempt_quiz_id', quizId);
    setActiveAttemptId(null);
    sessionStorage.removeItem('quiz_active_attempt_id');
    setActiveRoute('quiz-attempt');
  };

  const handleResumeAttempt = (attemptId) => {
    setActiveAttemptId(attemptId);
    sessionStorage.setItem('quiz_active_attempt_id', attemptId);
    setActiveAttemptQuizId(null);
    sessionStorage.removeItem('quiz_active_attempt_quiz_id');
    setActiveRoute('quiz-attempt');
  };

  const handleCompleteAttempt = (attemptId) => {
    setResultAttemptId(attemptId);
    sessionStorage.setItem('quiz_result_attempt_id', attemptId);
    setActiveRoute('quiz-result');
  };

  const handleViewResult = (attemptId) => {
    setResultAttemptId(attemptId);
    sessionStorage.setItem('quiz_result_attempt_id', attemptId);
    setActiveRoute('quiz-result');
  };

  const handleRetake = (quizId) => {
    setActiveAttemptQuizId(quizId);
    sessionStorage.setItem('quiz_active_attempt_quiz_id', quizId);
    setActiveAttemptId(null);
    sessionStorage.removeItem('quiz_active_attempt_id');
    setActiveRoute('quiz-attempt');
  };

  // Phase P4 Live Multiplayer Handlers
  const handleHostLive = (sessionId) => {
    setActiveLiveSessionId(sessionId);
    sessionStorage.setItem('quiz_active_live_session_id', sessionId);
    setActiveRoute('live-host');
  };

  const handleJoinLive = (pinCode) => {
    setActiveLivePin(pinCode || '');
    sessionStorage.setItem('quiz_active_live_pin', pinCode || '');
    setActiveRoute('live-session');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#080D14] flex items-center justify-center text-white text-xs font-mono">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-ping" />
          Initializing Quiz System Foundation...
        </div>
      </div>
    );
  }

  const showSidebar = activeRoute !== 'landing';

  return (
    <div className="min-h-screen flex bg-[#080D14] text-white selection:bg-[#10B981] selection:text-[#042F2E] overflow-x-clip">
      
      {/* Sidebar Navigation (Hidden on Landing Page) */}
      {showSidebar && (
        <Sidebar
          activeRoute={activeRoute}
          setActiveRoute={setActiveRoute}
          mobileOpen={mobileSidebarOpen}
          onClose={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top-Right Notification & Status Bar (Logged-in Pages) */}
        {user && activeRoute !== 'landing' && (
          <header className="h-16 border-b border-[#1E2D4A] bg-[#0A101D]/90 backdrop-blur-md px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-3 sticky top-0 z-30">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B] min-w-0">
              {showSidebar && (
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  className="lg:hidden p-2 rounded-lg bg-[#121D32] border border-[#1F304E] text-[#94A3B8] hover:text-white shrink-0"
                  aria-label="Open navigation menu"
                >
                  <Menu size={16} />
                </button>
              )}
              <span className="text-[#38BDF8] font-bold uppercase tracking-wider shrink-0">{user.role}</span>
              <span className="shrink-0">/</span>
              <span className="text-white capitalize truncate">
                {({
                  'sa-dashboard': 'Overview',
                  'sa-orgs': 'Organizations',
                  'sa-org-approvals': 'Pending Registrations',
                  'sa-org-manual': 'Organization Creation',
                  'sa-org-archived': 'Organization Archive',
                  'sa-users': 'User Management',
                  'sa-academics': 'Academic Management',
                  'sa-quizzes': 'Quiz & Content Oversight',
                  'sa-admins': 'Roles & Permissions',
                  'sa-insights': 'Platform Insights',
                  'sa-config': 'Platform Settings',
                  'sa-support': 'Support Operations',
                  'sa-infra': 'Infrastructure',
                  'sa-security': 'Audit Logs',
                  'sa-announcements': 'Announcements',
                  'admin-dashboard': 'Overview',
                  'oa-dashboard': 'Overview',
                  'oa-institution': 'Institution',
                  'oa-users': 'People Management',
                  'oa-academics': 'Academic Structure',
                  'oa-assessments': 'Quiz Management',
                  'oa-calendar': 'Academic Calendar',
                  'oa-analytics': 'Insights & Reports',
                  'oa-invitations': 'Invitations & Approvals',
                  'oa-announcements': 'Announcements',
                  'oa-settings': 'Organization Settings'
                })[activeRoute] || activeRoute.replace(/^(sa|oa)-/, '').replace(/-/g, ' ')}
              </span>
            </div>
            <div className="flex items-center gap-3 sm:gap-4">
              {activeRoute !== 'quiz-attempt' && (
                <button
                  type="button"
                  onClick={() => setQuickNavOpen(true)}
                  className="hidden sm:flex items-center gap-2 py-1.5 px-3 rounded-xl bg-[#0D1524] border border-[#1F304E] hover:border-[#34D399]/50 text-xs text-[#94A3B8] hover:text-white transition-all"
                  title="Quick Navigation (Ctrl+K or Alt+1..9)"
                >
                  <Command size={13} className="text-[#34D399]" />
                  <span>Quick Jump</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[#080D14] border border-[#1F304E] text-[10px] font-mono text-[#CBD5E1]">
                    Ctrl+K
                  </kbd>
                </button>
              )}

              {/* Notification Bell positioned in top right */}
              <NotificationBell setActiveRoute={setActiveRoute} />
              
              {/* Profile & Account Dropdown */}
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  className="flex items-center gap-2.5 py-1.5 px-3 rounded-xl bg-[#121D32] border border-[#1F304E] hover:border-[#38BDF8]/40 cursor-pointer transition-all"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  title="Account & Profile Menu"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#38BDF8]/20 text-[#38BDF8] flex items-center justify-center font-bold text-xs overflow-hidden">
                    {user.avatarUrl ? (
                      <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
                    ) : (
                      user.name ? user.name[0].toUpperCase() : 'U'
                    )}
                  </div>
                  <span className="text-xs font-bold text-white max-w-[140px] truncate hidden sm:inline">{user.name}</span>
                  <ChevronDown size={14} className={`text-[#94A3B8] transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 rounded-2xl bg-[#0E1626] border border-[#1F304E] shadow-2xl py-2 z-50 animate-fadeIn"
                  >
                    <div className="px-4 py-2.5 border-b border-[#1B2A44]">
                      <p className="text-xs font-bold text-white truncate">{user.name}</p>
                      <p className="text-[11px] text-[#94A3B8] truncate">{user.email}</p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileSection('identity');
                        setProfileMenuOpen(false);
                        setActiveRoute('profile');
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-[#E2E8F0] hover:bg-[#132238] hover:text-[#34D399] transition-colors"
                    >
                      <User size={14} />
                      My Profile & Institutional ID
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileSection('password');
                        setProfileMenuOpen(false);
                        setActiveRoute('profile');
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-[#E2E8F0] hover:bg-[#132238] hover:text-[#38BDF8] transition-colors"
                    >
                      <Key size={14} />
                      Change Password
                    </button>
                    {workspaces && workspaces.length > 1 && (
                      <div className="my-1 border-t border-[#1B2A44] pt-1.5 px-3 pb-1.5 space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] px-1">
                          Switch Workspace
                        </p>
                        {workspaces.map((ws) => (
                          <button
                            key={ws.id}
                            type="button"
                            disabled={ws.isCurrent}
                            onClick={async () => {
                              setProfileMenuOpen(false);
                              const res = await switchWorkspace(ws.id);
                              if (res.success && res.user) {
                                if ((res.user.workspaceType || '').toUpperCase() === 'INDIVIDUAL') {
                                  setActiveRoute('creator-dashboard');
                                } else {
                                  const r = (res.user.role || '').toUpperCase();
                                  setActiveRoute(
                                    r === 'HOD' ? 'hod-dashboard' :
                                    r === 'SUPPORT' ? 'support-dashboard' :
                                    ['SUPER_ADMIN', 'ADMIN', 'ORG_ADMIN'].includes(r) ? 'admin-dashboard' :
                                    ['TEACHER', 'CREATOR'].includes(r) ? 'creator-dashboard' : 'learner-dashboard'
                                  );
                                }
                              }
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                              ws.isCurrent
                                ? 'bg-[#10B981]/15 text-[#34D399] cursor-default'
                                : 'text-[#CBD5E1] hover:bg-[#132238] hover:text-white'
                            }`}
                          >
                            {ws.label} {ws.isCurrent ? '(Active)' : ''}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="my-1 border-t border-[#1B2A44]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        setProfileMenuOpen(false);
                        await logout();
                        setActiveRoute('login');
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-[#FB7185] hover:bg-[#F43F5E]/10 transition-colors"
                    >
                      <LogOut size={14} />
                      Log Out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>
        )}

        {/* Persistent Impersonation Indicator */}
        {user?.impersonationSessionId && (
          <div className="bg-[#F59E0B]/15 border-b border-[#F59E0B]/40 px-4 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#FBBF24]">
            <span className="font-bold">
              Assisted Access Session Active — Acting as {user.name} ({user.role})
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await fetch(`/api/v1/super-admin/impersonation/${user.impersonationSessionId}/end`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${accessToken}` }
                  });
                } catch {}
                const restoreTok = localStorage.getItem('qubeix_admin_restore_token');
                const restoreUsr = localStorage.getItem('qubeix_admin_restore_user');
                if (restoreTok && restoreUsr) {
                  setSession(restoreTok, null, JSON.parse(restoreUsr));
                  localStorage.removeItem('qubeix_admin_restore_token');
                  localStorage.removeItem('qubeix_admin_restore_user');
                  setActiveRoute('sa-dashboard');
                } else {
                  await logout();
                  setActiveRoute('platform-admin-login');
                }
              }}
              className="px-3 py-1 rounded-lg bg-[#F59E0B] text-black font-bold text-[11px]"
            >
              End Assisted Session
            </button>
          </div>
        )}

        {/* Viewport protected by Isolated ErrorBoundary per Route */}
        <main className={`flex-1 min-w-0 ${activeRoute === 'landing' ? 'p-0' : 'p-6 lg:p-10 xl:p-12'}`}>
          <ErrorBoundary key={activeRoute} route={activeRoute} onReset={() => window.location.reload()}>
          {activeRoute === 'landing' && <LandingView setActiveRoute={setActiveRoute} />}
          {activeRoute === 'register' && <RegisterView setActiveRoute={setActiveRoute} />}
          {activeRoute === 'login' && <LoginView setActiveRoute={setActiveRoute} />}
          {activeRoute === 'platform-admin-login' && <LoginView setActiveRoute={setActiveRoute} initialMode="PLATFORM_ADMIN" />}
          {activeRoute === 'forgot-password' && <ForgotPasswordView setActiveRoute={setActiveRoute} />}
          {activeRoute === 'reset-password' && <ResetPasswordView setActiveRoute={setActiveRoute} />}
          {activeRoute === 'verify-email' && <VerifyEmailView setActiveRoute={setActiveRoute} />}
          {activeRoute === 'profile' && <ProfileView initialSection={profileSection} />}
          
          {/* Creator Studio */}
          {activeRoute === 'creator-dashboard' && (
            <CreatorDashboardView
              setActiveRoute={setActiveRoute}
              onOpenStudio={handleOpenStudio}
              onOpenPreview={handleOpenPreview}
              onHostLive={handleHostLive}
            />
          )}

          {activeRoute === 'teacher-insights' && (
            <TeacherInsightsView onNavigateToQuizStudio={handleOpenStudio} />
          )}

          {activeRoute === 'quiz-studio' && (
            activeStudioQuizId ? (
              <QuizStudioView
                quizId={activeStudioQuizId}
                onBack={() => {
                  setActiveStudioQuizId(null);
                  try { sessionStorage.removeItem('quiz_active_studio_id'); } catch {}
                  setActiveRoute('creator-dashboard');
                }}
                onOpenPreview={handleOpenPreview}
              />
            ) : (
              <QuizStudioLauncherView
                onOpenStudio={handleOpenStudio}
                onBack={() => setActiveRoute('creator-dashboard')}
              />
            )
          )}

          {activeRoute === 'question-bank' && (
            <QuestionBankView
              setActiveRoute={setActiveRoute}
            />
          )}

          {/* Learner Arena & Discovery */}
          {activeRoute === 'learner-dashboard' && (
            <LearnerDashboardView
              onStartAttempt={handleStartAttempt}
              onJoinLive={handleJoinLive}
              setActiveRoute={setActiveRoute}
            />
          )}

          {/* Phase P4 Live Multiplayer Views */}
          {activeRoute === 'live-host' && (
            <LiveHostView
              sessionId={activeLiveSessionId}
              onBack={() => setActiveRoute('creator-dashboard')}
            />
          )}

          {activeRoute === 'live-session' && (
            <LiveSessionView
              initialPin={activeLivePin}
              onBack={() => setActiveRoute('learner-dashboard')}
            />
          )}

          {/* Interactive Taking Runner (P3) */}
          {activeRoute === 'quiz-attempt' && (
            <QuizAttemptView
              attemptId={activeAttemptId}
              quizId={activeAttemptQuizId}
              onComplete={handleCompleteAttempt}
              onExit={() => setActiveRoute('learner-dashboard')}
            />
          )}

          {/* Result & Evaluation Review (P3) */}
          {activeRoute === 'quiz-result' && (
            resultAttemptId ? (
              <QuizResultView
                attemptId={resultAttemptId}
                onRetake={handleRetake}
                onReviewMistakes={() => setActiveRoute('mistake-notebook')}
                onBackToQuizzes={() => setActiveRoute('learner-dashboard')}
              />
            ) : (
              <LearnerDashboardView
                onStartAttempt={handleStartAttempt}
                setActiveRoute={setActiveRoute}
              />
            )
          )}

          {/* Mistake Notebook (P3) */}
          {activeRoute === 'mistake-notebook' && (
            <MistakeNotebookView
              setActiveRoute={setActiveRoute}
            />
          )}

          {/* Attempt History (P3) */}
          {activeRoute === 'attempt-history' && (
            <AttemptHistoryView
              onViewResult={handleViewResult}
              onResumeAttempt={handleResumeAttempt}
              setActiveRoute={setActiveRoute}
            />
          )}

          {activeRoute === 'assessment-calendar' && <AssessmentCalendarView onStartAttempt={handleStartAttempt} />}
          {activeRoute === 'questions-requests' && <QuestionsRequestsView setActiveRoute={setActiveRoute} />}
          {(activeRoute === 'notifications' || activeRoute === 'announcements') && <NotificationsView setActiveRoute={setActiveRoute} />}
          {activeRoute === 'hod-dashboard' && <HodDashboardView />}
          {activeRoute === 'support-dashboard' && <SupportDashboardView />}

          {/* Superadmin Console & Org Admin Console */}
          {(activeRoute === 'admin-dashboard' || activeRoute.startsWith('sa-') || activeRoute.startsWith('oa-')) && (
            ['SUPER_ADMIN', 'ADMIN'].includes((user?.role || '').toUpperCase()) ? (
              <SuperAdminConsoleView activeRoute={activeRoute} setActiveRoute={setActiveRoute} />
            ) : (user?.role || '').toUpperCase() === 'ORG_ADMIN' ? (
              <OrgAdminConsoleView activeRoute={activeRoute} setActiveRoute={setActiveRoute} />
            ) : (
              <SuperAdminView setActiveRoute={setActiveRoute} />
            )
          )}
        </ErrorBoundary>
      </main>
      </div>

      {/* Global Quick Navigation Command Palette (Ctrl+K / Alt+1..9) */}
      <QuickNavPalette
        user={user}
        activeRoute={activeRoute}
        setActiveRoute={setActiveRoute}
        isOpen={quickNavOpen}
        setIsOpen={setQuickNavOpen}
      />

      {/* Global Interactive Quiz Preview Modal */}
      {previewQuizId && (
        <QuizPreviewModal
          quizId={previewQuizId}
          onClose={() => setPreviewQuizId(null)}
        />
      )}

    </div>
  );
}