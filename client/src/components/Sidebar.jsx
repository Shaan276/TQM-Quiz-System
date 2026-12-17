import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Zap,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  GraduationCap,
  Database,
  FolderKanban,
  BookMarked,
  History,
  Radio,
  BarChart3,
  Calendar,
  Bookmark,
  MessageSquare,
  LifeBuoy,
  Building2,
  Activity,
  ChevronDown,
  ChevronRight,
  PlusCircle,
  ClipboardCheck,
  Sliders,
  Server,
  ShieldAlert,
  Megaphone,
  Users,
  X
} from 'lucide-react';

export default function Sidebar({ activeRoute, setActiveRoute, mobileOpen = false, onClose }) {
  const { user, logout } = useAuth();
  const [openGroups, setOpenGroups] = useState({ primary: true, insights: true, admin: true });

  const toggleGroup = (key) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const wsType = (user?.workspaceType || user?.accountType || 'INSTITUTIONAL').toUpperCase();
  const isIndividual = wsType === 'INDIVIDUAL';
  const role = (user?.role || '').toUpperCase();
  const isSuperAdmin = !isIndividual && (role === 'SUPER_ADMIN' || role === 'ADMIN');
  const isOrgAdmin = !isIndividual && role === 'ORG_ADMIN';
  const isSupport = !isIndividual && role === 'SUPPORT';
  const isTeacher = !isIndividual && (role === 'TEACHER' || role === 'CREATOR' || role === 'HOD');
  const isHodTeacher = isTeacher && Boolean(user?.isHOD || role === 'HOD');
  const isStudent = !isIndividual && (role === 'STUDENT' || role === 'LEARNER');

  const handleLogout = async () => {
    await logout();
    setActiveRoute('login');
  };

  const navBtn = (route, label, Icon, accent = 'emerald') => {
    const active = activeRoute === route;
    const activeClass =
      accent === 'purple'
        ? 'bg-[#8B5CF6]/15 text-[#A78BFA] border border-[#8B5CF6]/40'
        : accent === 'amber'
        ? 'bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/40'
        : accent === 'cyan'
        ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40'
        : 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/40';

    return (
      <button
        key={`${route}-${label}`}
        type="button"
        onClick={() => {
          setActiveRoute(route);
          if (onClose) onClose();
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
          active ? activeClass : 'text-[#94A3B8] hover:text-white hover:bg-[#0E1626]'
        }`}
      >
        <Icon size={14} className="shrink-0" />
        <span className="truncate">{label}</span>
      </button>
    );
  };

  const groupHeader = (key, title, colorClass = 'text-[#34D399]') => (
    <button
      type="button"
      onClick={() => toggleGroup(key)}
      className={`w-full flex items-center justify-between text-[10px] font-bold tracking-wider uppercase px-3 py-1 ${colorClass} hover:opacity-80`}
    >
      <span>{title}</span>
      {openGroups[key] ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
    </button>
  );

  const asideContent = (
    <aside className="w-64 bg-[#0B111D] border-r border-[#1B2A44] flex flex-col justify-between shrink-0 select-none h-screen sticky top-0 overflow-y-auto z-30">
      <div>
        {/* Brand Header */}
        <div className="h-16 px-5 border-b border-[#1B2A44] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#10B981] to-[#34D399] flex items-center justify-center text-[#042F2E] font-extrabold shadow-lg shadow-[#10B981]/20 shrink-0">
              <Zap size={18} className="fill-current" />
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-white block leading-none">
                QUBEIX
              </span>
              <span className="text-[10px] font-mono text-[#34D399] tracking-widest uppercase">
                {isIndividual ? 'INDIVIDUAL' : 'ASSESSMENT OS'}
              </span>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#132238]"
              aria-label="Close navigation menu"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Workspace Identity Pill */}
        {user && (
          <div className="p-4 border-b border-[#1B2A44]">
            <div className="p-3 rounded-xl bg-[#0F172A] border border-[#1E2E4A] flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#10B981]/20 text-[#34D399] flex items-center justify-center font-bold text-xs shrink-0">
                {user.name ? user.name[0].toUpperCase() : 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">{user.name}</p>
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#38BDF8] truncate">
                  {isIndividual ? 'Personal Workspace' : isHodTeacher ? 'TEACHER • HOD' : user.role}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="p-3 space-y-4">
          {!user ? (
            <div className="space-y-1">
              {navBtn('landing', 'Platform Home', LayoutDashboard)}
            </div>
          ) : (
            <>
              {/* 1. INDIVIDUAL WORKSPACE */}
              {isIndividual && (
                <>
                  <div className="space-y-1">
                    {groupHeader('primary', 'Individual Workspace', 'text-[#34D399]')}
                    {openGroups.primary && (
                      <div className="space-y-1">
                        {navBtn('creator-dashboard', 'Dashboard & My Quizzes', LayoutDashboard)}
                        {navBtn('quiz-studio', 'Create Quiz', PlusCircle)}
                        {navBtn('question-bank', 'Question Bank', Database)}
                        {navBtn('live-session', 'Join Quiz (PIN)', Radio)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1 pt-2 border-t border-[#1B2A44]">
                    {groupHeader('insights', 'Records & Planning', 'text-[#38BDF8]')}
                    {openGroups.insights && (
                      <div className="space-y-1">
                        {navBtn('saved-questions', 'Saved Questions', Bookmark, 'cyan')}
                        {navBtn('attempt-history', 'Past Attempts & Scores', History, 'cyan')}
                        {navBtn('teacher-insights', 'Performance Analytics', BarChart3, 'cyan')}
                        {navBtn('assessment-calendar', 'Assessment Calendar', Calendar, 'cyan')}
                        {navBtn('questions-requests', 'Questions & Requests', MessageSquare, 'cyan')}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* 2. STUDENT (INSTITUTIONAL) */}
              {isStudent && (
                <>
                  <div className="space-y-1">
                    {groupHeader('primary', 'Learner Platform', 'text-[#34D399]')}
                    {openGroups.primary && (
                      <div className="space-y-1">
                        {navBtn('learner-dashboard', 'Dashboard & Hub', GraduationCap)}
                        {navBtn('assessment-calendar', 'Assessment Calendar', Calendar)}
                        {navBtn('live-session', 'Join Live Game (PIN)', Radio)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1 pt-2 border-t border-[#1B2A44]">
                    {groupHeader('insights', 'Review & Analytics', 'text-[#38BDF8]')}
                    {openGroups.insights && (
                      <div className="space-y-1">
                        {navBtn('mistake-notebook', 'Mistake Notebook', BookMarked, 'cyan')}
                        {navBtn('saved-questions', 'Saved Questions', Bookmark, 'cyan')}
                        {navBtn('attempt-history', 'Past Attempts & Analytics', History, 'cyan')}
                        {navBtn('questions-requests', 'Questions & Requests', MessageSquare, 'cyan')}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* 3. TEACHER (INSTITUTIONAL — includes HOD privileges when isHOD) */}
              {isTeacher && (
                <>
                  <div className="space-y-1">
                    {groupHeader('primary', 'Teacher Studio', 'text-[#A78BFA]')}
                    {openGroups.primary && (
                      <div className="space-y-1">
                        {navBtn('creator-dashboard', 'Dashboard & Quizzes', FolderKanban, 'purple')}
                        {navBtn('quiz-studio', 'Quiz Studio', PlusCircle, 'purple')}
                        {navBtn('question-bank', 'Question Bank', Database, 'purple')}
                        {navBtn('assessment-calendar', 'Assessment Calendar', Calendar, 'purple')}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1 pt-2 border-t border-[#1B2A44]">
                    {groupHeader('insights', 'Insights & Requests', 'text-[#38BDF8]')}
                    {openGroups.insights && (
                      <div className="space-y-1">
                        {navBtn('teacher-insights', 'Question & Class Insights', BarChart3, 'cyan')}
                        {navBtn('questions-requests', 'Student Requests', MessageSquare, 'cyan')}
                        {isHodTeacher && navBtn('hod-dashboard', 'HOD Dept Oversight', ClipboardCheck, 'purple')}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* 4. SUPPORT */}
              {isSupport && (
                <div className="space-y-1">
                  {groupHeader('primary', 'Support Helpdesk', 'text-[#2DD4BF]')}
                  {openGroups.primary && (
                    <div className="space-y-1">
                      {navBtn('support-dashboard', 'Tickets & Lookup', LifeBuoy)}
                    </div>
                  )}
                </div>
              )}

              {/* 5. SUPER ADMIN (8 Primary Groups + Announcements) */}
              {isSuperAdmin && (
                <div className="space-y-2">
                  {navBtn('sa-dashboard', '1. Dashboard', LayoutDashboard, 'amber')}
                  {navBtn('sa-orgs', '2. Organizations', Building2, 'amber')}
                  {navBtn('sa-users', '3. Global Users', Users, 'cyan')}
                  {navBtn('sa-admins', '3b. Admins & Perms', ShieldCheck, 'amber')}
                  {navBtn('sa-interventions', '3c. Academic Intervene', ClipboardCheck, 'amber')}
                  {navBtn('sa-impersonation', '3d. Consent Access', Activity, 'cyan')}
                  {navBtn('sa-insights', '4. Platform Insights', BarChart3, 'cyan')}
                  {navBtn('sa-config', '5. Configuration', Sliders, 'cyan')}
                  {navBtn('sa-support', '6. Support Operations', LifeBuoy, 'cyan')}
                  {navBtn('sa-infra', '7. Infrastructure', Server, 'amber')}
                  {navBtn('sa-security', '8. Security & Audit', ShieldAlert, 'amber')}
                  {navBtn('sa-announcements', 'Announcements', Megaphone, 'cyan')}
                </div>
              )}

              {/* 6. ORG ADMIN — 9-GROUP ORGANIZATIONAL CONSOLE */}
              {isOrgAdmin && (
                <>
                  <div className="space-y-1">
                    {groupHeader('admin', 'Organization Admin', 'text-[#FBBF24]')}
                    {openGroups.admin && (
                      <div className="space-y-1">
                        {navBtn('oa-dashboard', '1. Dashboard', LayoutDashboard, 'amber')}
                        {navBtn('oa-institution', '2. Institution Profile', Building2, 'amber')}
                        {navBtn('oa-structure', '2b. Academic Structure', FolderKanban, 'cyan')}
                        {navBtn('oa-students', '3. Student Directory', Users, 'emerald')}
                        {navBtn('oa-teachers', '3b. Teacher Management', GraduationCap, 'sky')}
                        {navBtn('oa-admins', '3c. Admin Directory', ShieldCheck, 'purple')}
                        {navBtn('oa-academic', '4. Academic Admin', BookMarked, 'cyan')}
                        {navBtn('oa-assessments', '5. Assessments Control', ClipboardCheck, 'emerald')}
                        {navBtn('oa-submissions', '5b. Inspect Submissions', History, 'amber')}
                        {navBtn('oa-results', '5c. Results Governance', BarChart3, 'purple')}
                        {navBtn('oa-analytics', '6. Analytics & Reports', BarChart3, 'sky')}
                        {navBtn('oa-announcements', '7. Announcements', Megaphone, 'amber')}
                        {navBtn('oa-settings', '8. Org Settings', Sliders, 'cyan')}
                        {navBtn('oa-support-audit', '9. Support & Audit', ShieldAlert, 'rose')}
                        {navBtn('assessment-calendar', 'Assessment Calendar', Calendar, 'cyan')}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Auth CTA (Only when signed out; Logout lives in top-right Profile Dropdown) */}
      {!user && (
        <div className="p-4 border-t border-[#1B2A44] bg-[#0A101A]">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setActiveRoute('login')} className="btn-secondary py-2 text-xs">
              Sign In
            </button>
            <button onClick={() => setActiveRoute('register')} className="btn-emerald-primary py-2 text-xs">
              Join Now
            </button>
          </div>
        </div>
      )}
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:flex shrink-0 sticky top-0 h-screen">{asideContent}</div>

      {/* Mobile / tablet slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{asideContent}</div>
        </div>
      )}
    </>
  );
}
