import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  Zap, 
  ShieldCheck, 
  GraduationCap, 
  ArrowRight, 
  Sparkles, 
  Radio, 
  BarChart3, 
  BookOpen, 
  CheckCircle2, 
  Layers, 
  Users, 
  Clock, 
  Lock,
  Building2,
  X,
  Send,
  AlertCircle
} from 'lucide-react';

export default function LandingView({ setActiveRoute }) {
  const { user } = useAuth();

  // Request College to Register Modal State
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [collegeName, setCollegeName] = useState('');
  const [city, setCity] = useState('');
  const [website, setWebsite] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [requesterRole, setRequesterRole] = useState('STUDENT');
  const [notes, setNotes] = useState('');

  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState(false);
  const [requestError, setRequestError] = useState('');

  const [quizPin, setQuizPin] = useState('');
  const [activeStakeholder, setActiveStakeholder] = useState('institutions');

  const STAKEHOLDER_DETAILS = {
    institutions: {
      title: 'Educational Institutions',
      desc: 'Centralized assessment administration and institutional visibility across every department, academic session, and examination cycle.',
      scope: 'Department oversight · Session governance · Institutional analytics'
    },
    'org-admins': {
      title: 'Organizational Administrators',
      desc: 'Manage institutional users, academic structure, assessments, calendar, and analytics from a unified operations console.',
      scope: 'Bulk onboarding · Schedule conflict resolution · Audit history'
    },
    teachers: {
      title: 'Teachers',
      desc: 'Create assessments, manage assigned students, evaluate objective and descriptive responses, and understand cohort performance.',
      scope: 'Question authoring · Script evaluation · Cohort insights'
    },
    students: {
      title: 'Students',
      desc: 'Access assigned assessments, participate in a structured exam environment, review permitted results, and raise assessment-related queries.',
      scope: 'Scheduled exams · Permitted result review · Query tracking'
    },
    governance: {
      title: 'Platform Governance',
      desc: 'Manage organizations, users, platform settings, infrastructure, and platform-wide security with strict tenant separation. Internal controls are never exposed to ordinary users.',
      scope: 'Tenant isolation · Platform security · Infrastructure governance'
    }
  };

  const handleJoinPin = (e) => {
    e.preventDefault();
    if (quizPin.trim()) {
      try { sessionStorage.setItem('quiz_active_live_pin', quizPin.trim().toUpperCase()); } catch {}
    }
    setActiveRoute('live-session');
  };

  const handleSubmitCollegeRequest = async (e) => {
    e.preventDefault();
    setRequestError('');

    if (!collegeName.trim()) {
      setRequestError('College or University name is required.');
      return;
    }
    if (!requesterName.trim()) {
      setRequestError('Your name is required.');
      return;
    }
    if (!requesterEmail.trim()) {
      setRequestError('Your email address is required.');
      return;
    }

    setRequestSubmitting(true);

    try {
      const res = await fetch('/api/v1/institutions/request-college-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeName: collegeName.trim(),
          city: city.trim(),
          website: website.trim(),
          requesterName: requesterName.trim(),
          requesterEmail: requesterEmail.trim(),
          requesterRole,
          notes: notes.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        setRequestSuccess(true);
      } else {
        setRequestError(data.error?.message || 'Failed to submit request');
      }
    } catch {
      setRequestError('Network error connecting to server');
    } finally {
      setRequestSubmitting(false);
    }
  };

  const handleCloseModal = () => {
    setShowRequestModal(false);
    setRequestSuccess(false);
    setRequestError('');
    setCollegeName('');
    setCity('');
    setWebsite('');
    setRequesterName('');
    setRequesterEmail('');
    setNotes('');
  };

  const activeStakeholderData = STAKEHOLDER_DETAILS[activeStakeholder] || STAKEHOLDER_DETAILS.institutions;

  return (
    <div className="min-h-screen flex flex-col bg-[#07101D] text-[#F1F5F9]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 h-16 bg-[#0B1628] border-b border-[#1E304D] px-4 sm:px-6">
        <div className="max-w-[1200px] mx-auto h-full flex items-center justify-between gap-4 sm:gap-6">
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-[#34D399] flex items-center justify-center">
              <Layers size={18} className="text-[#022C22]" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="font-bold text-base text-[#F1F5F9] tracking-tight">QUBEIX</span>
              <span className="font-mono text-[11px] text-[#94A3B8]">ASSESSMENT PLATFORM</span>
            </div>
          </a>

          <nav aria-label="Public navigation" className="hidden lg:flex items-center gap-6">
            <a href="#platform" className="text-sm text-[#CBD5E1] hover:text-[#34D399] transition-colors">Platform</a>
            <a href="#solutions" className="text-sm text-[#CBD5E1] hover:text-[#34D399] transition-colors">Solutions</a>
            <a href="#features" className="text-sm text-[#CBD5E1] hover:text-[#34D399] transition-colors">Features</a>
            <a href="#institutions" className="text-sm text-[#CBD5E1] hover:text-[#34D399] transition-colors">For Institutions</a>
            <a href="#about" className="text-sm text-[#CBD5E1] hover:text-[#34D399] transition-colors">About</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button type="button" onClick={() => setActiveRoute('live-session')} className="px-3 py-2 rounded-xl text-xs font-bold text-[#34D399] hover:bg-[#101E34] transition-colors">
              Join Quiz
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  const role = (user.role || '').toUpperCase();
                  if (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'ORG_ADMIN') setActiveRoute('admin-dashboard');
                  else if (role === 'HOD') setActiveRoute('hod-dashboard');
                  else if (role === 'SUPPORT') setActiveRoute('support-dashboard');
                  else if (role === 'TEACHER' || role === 'CREATOR') setActiveRoute('creator-dashboard');
                  else setActiveRoute('learner-dashboard');
                }}
                className="px-4 py-2 rounded-xl bg-[#34D399] text-[#022C22] text-xs font-bold hover:bg-[#10B981] transition-colors"
              >
                Open Dashboard
              </button>
            ) : (
              <>
                <button type="button" onClick={() => setActiveRoute('login')} className="px-3 py-2 rounded-xl text-xs font-bold text-[#CBD5E1] hover:text-white transition-colors">
                  Log In
                </button>
                <button type="button" onClick={() => setShowRequestModal(true)} className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-[#1E304D] text-xs font-bold text-[#F1F5F9] hover:bg-[#101E34] transition-colors">
                  Register Your Institution
                </button>
                <button type="button" onClick={() => setActiveRoute('register')} className="px-4 py-2 rounded-xl bg-[#34D399] text-[#022C22] text-xs font-bold hover:bg-[#10B981] transition-colors">
                  Get Started
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="border-b border-[#1E304D] py-12 lg:py-16 px-4 sm:px-6 bg-[#07101D]">
          <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 flex flex-col gap-5">
              <span className="self-start px-2.5 py-1 rounded-xl bg-[#78350F] text-[#FDE68A] font-mono text-xs">
                Assess Better. Understand More. Improve Continuously.
              </span>
              <h1 className="text-3xl sm:text-4xl font-bold text-[#F1F5F9] leading-tight tracking-tight">
                Assessment Management, Built for Better Outcomes.
              </h1>
              <p className="text-[15px] text-[#CBD5E1] leading-relaxed">
                Create assessments, manage participation, evaluate performance, and gain meaningful academic insights—all through one institutional platform.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button type="button" onClick={() => setActiveRoute('register')} className="px-5 py-2.5 rounded-xl bg-[#34D399] text-[#022C22] font-bold text-sm hover:bg-[#10B981] transition-colors">
                  Get Started
                </button>
                <a href="#features" className="px-5 py-2.5 rounded-xl border border-[#1E304D] font-bold text-sm text-[#F1F5F9] hover:bg-[#101E34] transition-colors">
                  Explore Platform
                </a>
              </div>
              <form id="join-quiz" onSubmit={handleJoinPin} className="bg-[#0B1628] border border-[#1E304D] rounded-2xl p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="desktop-quiz-code" className="text-xs font-bold text-[#F1F5F9]">Join a Quiz Directly</label>
                  <span className="font-mono text-xs text-[#34D399]">No login required</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="desktop-quiz-code"
                    type="text"
                    value={quizPin}
                    onChange={(e) => setQuizPin(e.target.value)}
                    placeholder="Enter Quiz Code (e.g. QBX-4829)"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#1E304D] bg-[#07101D] font-mono text-xs text-[#F1F5F9] placeholder:text-[#94A3B8]"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-[#182842] border border-[#1E304D] font-bold text-xs text-[#F1F5F9] hover:border-[#34D399] transition-colors shrink-0">
                    Join Quiz
                  </button>
                </div>
              </form>
            </div>

            {/* Realistic QUBEIX Product Preview */}
            <div className="lg:col-span-7 bg-[#0B1628] border border-[#1E304D] rounded-2xl overflow-hidden">
              <div className="h-10 px-4 border-b border-[#1E304D] bg-[#101E34] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#34D399]">QUBEIX</span>
                  <span className="font-mono text-xs text-[#94A3B8]">· Institutional Assessment Command</span>
                </div>
                <span className="px-2 py-0.5 rounded-xl bg-[#064E3B] text-[#A7F3D0] font-bold text-xs">Live Term</span>
              </div>
              <div className="p-4 flex flex-col gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-[#07101D] border border-[#1E304D] rounded-xl p-3">
                    <p className="text-xs font-bold text-[#94A3B8]">Active Assessments</p>
                    <p className="font-mono text-xl font-bold text-[#F1F5F9] tabular-nums mt-1">18</p>
                  </div>
                  <div className="bg-[#07101D] border border-[#1E304D] rounded-xl p-3">
                    <p className="text-xs font-bold text-[#94A3B8]">Participation</p>
                    <p className="font-mono text-xl font-bold text-[#34D399] tabular-nums mt-1">96.4%</p>
                  </div>
                  <div className="bg-[#07101D] border border-[#1E304D] rounded-xl p-3">
                    <p className="text-xs font-bold text-[#94A3B8]">Mean Score</p>
                    <p className="font-mono text-xl font-bold text-[#F1F5F9] tabular-nums mt-1">74.8%</p>
                  </div>
                  <div className="bg-[#07101D] border border-[#1E304D] rounded-xl p-3">
                    <p className="text-xs font-bold text-[#94A3B8]">Evaluated</p>
                    <p className="font-mono text-xl font-bold text-[#FBBF24] tabular-nums mt-1">1,420</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-7 bg-[#07101D] border border-[#1E304D] rounded-xl p-3 flex flex-col gap-2">
                    <p className="text-xs font-bold text-[#CBD5E1]">Upcoming Assessments</p>
                    <div className="divide-y divide-[#1E304D]">
                      <div className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#F1F5F9]">CS-301 Data Structures</p>
                          <p className="font-mono text-xs text-[#94A3B8]">B.Tech CSE Sem 5 · 340 Students</p>
                        </div>
                        <span className="px-2 py-0.5 rounded-xl bg-[#0C4A6E] text-[#BAE6FD] font-bold text-xs">Tomorrow</span>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#F1F5F9]">EC-204 Digital Logic</p>
                          <p className="font-mono text-xs text-[#94A3B8]">B.Tech ECE Sem 3 · 124 Students</p>
                        </div>
                        <span className="px-2 py-0.5 rounded-xl bg-[#182842] text-[#CBD5E1] font-bold text-xs">22 Dec</span>
                      </div>
                    </div>
                  </div>
                  <div className="sm:col-span-5 bg-[#07101D] border border-[#1E304D] rounded-xl p-3 flex flex-col gap-2">
                    <p className="text-xs font-bold text-[#CBD5E1]">Recent Activity</p>
                    <div className="flex flex-col gap-2">
                      <div className="border-l-2 border-[#34D399] pl-2.5">
                        <p className="text-xs text-[#F1F5F9]">ME-310 results published</p>
                        <p className="font-mono text-xs text-[#94A3B8]">232 scripts · 14:00</p>
                      </div>
                      <div className="border-l-2 border-[#FBBF24] pl-2.5">
                        <p className="text-xs text-[#F1F5F9]">Schedule overlap flagged</p>
                        <p className="font-mono text-xs text-[#94A3B8]">CS-305 / CS-308</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Trust & Platform Positioning */}
        <section id="platform" className="border-b border-[#1E304D] py-12 px-4 sm:px-6 bg-[#0B1628]">
          <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#34D399]">ROLE-BASED ARCHITECTURE</p>
                <h2 className="text-2xl font-bold text-[#F1F5F9] mt-1">One institutional platform with dedicated workspaces</h2>
              </div>
              <p className="text-sm text-[#CBD5E1] max-w-md">Every stakeholder operates inside a permission-scoped workspace designed for their exact assessment responsibilities.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { title: 'Educational Institutions', desc: 'Unified academic governance & examination oversight.' },
                { title: 'Organizational Admins', desc: 'Configure structure, users, schedules, and audits.' },
                { title: 'Teachers', desc: 'Author assessments, evaluate scripts, inspect trends.' },
                { title: 'Students', desc: 'Take secure assessments & review permitted results.' },
                { title: 'Platform Admins', desc: 'Maintain tenant isolation & platform-wide security.' }
              ].map((item) => (
                <div key={item.title} className="bg-[#07101D] border border-[#1E304D] rounded-xl p-4">
                  <p className="text-xs font-bold text-[#F1F5F9]">{item.title}</p>
                  <p className="text-xs text-[#94A3B8] mt-1">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Platform Capabilities */}
        <section id="features" className="border-b border-[#1E304D] py-16 px-4 sm:px-6 bg-[#07101D]">
          <div className="max-w-[1200px] mx-auto flex flex-col gap-10">
            <div>
              <p className="font-mono text-xs text-[#34D399]">PLATFORM CAPABILITIES</p>
              <h2 className="text-2xl font-bold text-[#F1F5F9] mt-1">Built for the full institutional assessment lifecycle</h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <article className="lg:col-span-7 bg-[#0B1628] border border-[#1E304D] rounded-2xl p-6 flex flex-col justify-between gap-5">
                <div>
                  <span className="font-mono text-xs text-[#FBBF24]">AUTHORING &amp; DELIVERY</span>
                  <h3 className="text-xl font-semibold text-[#F1F5F9] mt-1">Assessment Creation &amp; Management</h3>
                  <p className="text-sm text-[#CBD5E1] mt-1">Create, configure, schedule, publish, and manage objective and descriptive assessments with strict timing windows.</p>
                </div>
                <div className="bg-[#07101D] border border-[#1E304D] rounded-xl divide-y divide-[#1E304D]">
                  <div className="px-3.5 py-2.5 flex items-center justify-between"><span className="text-xs font-bold text-[#F1F5F9]">Question Bank &amp; Weightage</span><span className="font-mono text-xs text-[#34D399]">MCQ · Descriptive</span></div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between"><span className="text-xs font-bold text-[#F1F5F9]">Window &amp; Cohort Targeting</span><span className="font-mono text-xs text-[#CBD5E1]">Section-scoped</span></div>
                </div>
              </article>

              <article className="lg:col-span-5 bg-[#0B1628] border border-[#1E304D] rounded-2xl p-6 flex flex-col justify-between gap-4">
                <div>
                  <span className="font-mono text-xs text-[#34D399]">ACADEMIC HIERARCHY</span>
                  <h3 className="text-xl font-semibold text-[#F1F5F9] mt-1">Institutional Administration</h3>
                  <p className="text-sm text-[#CBD5E1] mt-1">Manage students, teachers, departments, courses, sections, and memberships in one structured model.</p>
                </div>
                <div className="bg-[#07101D] border border-[#1E304D] rounded-xl p-3 flex flex-col gap-1.5 font-mono text-xs">
                  <span className="text-[#F1F5F9]">Institution → Department (CSE)</span>
                  <span className="text-[#CBD5E1] pl-3">→ Course (B.Tech) → Section (Sem 5-A)</span>
                  <span className="text-[#34D399] pl-6">→ Teacher &amp; Student Memberships</span>
                </div>
              </article>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <article className="bg-[#0B1628] border border-[#1E304D] rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <Clock size={22} className="text-[#34D399]" />
                  <span className="px-2 py-0.5 rounded-xl bg-[#064E3B] text-[#A7F3D0] font-bold text-xs">Focus Mode</span>
                </div>
                <h3 className="text-base font-semibold text-[#F1F5F9]">Assessment Participation</h3>
                <p className="text-xs text-[#CBD5E1]">Structured, distraction-free exam delivery with server-verified timers and session continuity.</p>
              </article>

              <article className="bg-[#0B1628] border border-[#1E304D] rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <CheckCircle2 size={22} className="text-[#FBBF24]" />
                  <span className="px-2 py-0.5 rounded-xl bg-[#78350F] text-[#FDE68A] font-bold text-xs">Audited</span>
                </div>
                <h3 className="text-base font-semibold text-[#F1F5F9]">Evaluation &amp; Results</h3>
                <p className="text-xs text-[#CBD5E1]">Objective auto-scoring, descriptive rubric grading, and authorized result modification tracking.</p>
              </article>

              <article className="bg-[#0B1628] border border-[#1E304D] rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <BarChart3 size={22} className="text-[#38BDF8]" />
                  <span className="font-mono text-xs text-[#34D399] tabular-nums">74.8% Avg</span>
                </div>
                <h3 className="text-base font-semibold text-[#F1F5F9]">Analytics &amp; Insights</h3>
                <p className="text-xs text-[#CBD5E1]">Understand participation rates, item difficulty, score distributions, and department trends.</p>
              </article>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <article className="bg-[#101E34] border border-[#1E304D] rounded-2xl p-5 flex items-start gap-4">
                <GraduationCap size={24} className="text-[#34D399] shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-[#F1F5F9]">Academic Calendar</h3>
                  <p className="text-xs text-[#CBD5E1] mt-1">Coordinate examination schedules, academic sessions, and institutional events with cohort conflict visibility.</p>
                </div>
              </article>

              <article className="bg-[#101E34] border border-[#1E304D] rounded-2xl p-5 flex items-start gap-4">
                <ShieldCheck size={24} className="text-[#FBBF24] shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-[#F1F5F9]">Governance &amp; Accountability</h3>
                  <p className="text-xs text-[#CBD5E1] mt-1">Role-based permissions, administrative history logs, and controlled institutional access at every step.</p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* How QUBEIX Works */}
        <section id="solutions" className="border-b border-[#1E304D] py-14 px-4 sm:px-6 bg-[#0B1628]">
          <div className="max-w-[1200px] mx-auto flex flex-col gap-8">
            <div>
              <p className="font-mono text-xs text-[#34D399]">WORKFLOW</p>
              <h2 className="text-2xl font-bold text-[#F1F5F9] mt-1">How QUBEIX Works</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { step: 'Step 1', text: 'Institution joins QUBEIX', warn: false },
                { step: 'Step 2', text: 'Org Admin configures structure', warn: false },
                { step: 'Step 3', text: 'Teachers create & publish', warn: false },
                { step: 'Step 4', text: 'Students participate', warn: false },
                { step: 'Step 5', text: 'Evaluators assess responses', warn: false },
                { step: 'Step 6', text: 'Admins inspect analytics', warn: false },
                { step: 'Step 7', text: 'Evidence improves quality', warn: true }
              ].map((s) => (
                <div key={s.step} className="bg-[#07101D] border border-[#1E304D] rounded-xl p-3.5 flex flex-col gap-2">
                  <span className={`font-mono text-xs ${s.warn ? 'text-[#FBBF24]' : 'text-[#34D399]'}`}>{s.step}</span>
                  <p className="text-xs font-bold text-[#F1F5F9]">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Built for Every Institutional Role */}
        <section id="institutions" className="border-b border-[#1E304D] py-14 px-4 sm:px-6 bg-[#07101D]">
          <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
            <div>
              <p className="font-mono text-xs text-[#34D399]">STAKEHOLDER WORKSPACES</p>
              <h2 className="text-2xl font-bold text-[#F1F5F9] mt-1">Built for every institutional role</h2>
            </div>

            <div role="tablist" className="flex flex-wrap items-center gap-2 border-b border-[#1E304D] pb-3">
              {[
                { id: 'institutions', label: 'Institutions' },
                { id: 'org-admins', label: 'Organizational Admins' },
                { id: 'teachers', label: 'Teachers' },
                { id: 'students', label: 'Students' },
                { id: 'governance', label: 'Platform Governance' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveStakeholder(t.id)}
                  className={`px-4 py-2 rounded-xl font-bold text-xs transition-colors ${
                    activeStakeholder === t.id
                      ? 'bg-[#34D399] text-[#022C22]'
                      : 'border border-[#1E304D] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="bg-[#0B1628] border border-[#1E304D] rounded-2xl p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-7 flex flex-col gap-2">
                <h3 className="text-xl font-semibold text-[#F1F5F9]">{activeStakeholderData.title}</h3>
                <p className="text-[15px] text-[#CBD5E1]">{activeStakeholderData.desc}</p>
              </div>
              <div className="md:col-span-5 bg-[#07101D] border border-[#1E304D] rounded-xl p-4 flex flex-col gap-2">
                <p className="font-mono text-xs text-[#34D399]">Workspace Scope</p>
                <p className="text-xs text-[#F1F5F9]">{activeStakeholderData.scope}</p>
              </div>
            </div>
          </div>
        </section>

        {/* Quality & Security */}
        <section id="about" className="border-b border-[#1E304D] py-16 px-4 sm:px-6 bg-[#0B1628]">
          <div className="max-w-[1200px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="bg-[#07101D] border border-[#1E304D] rounded-2xl p-6 flex flex-col gap-4">
              <span className="font-mono text-xs text-[#FBBF24]">QUALITY PHILOSOPHY</span>
              <h2 className="text-2xl font-bold text-[#F1F5F9]">Better Assessment Processes. Stronger Academic Quality.</h2>
              <p className="text-sm text-[#CBD5E1]">QUBEIX applies Total Quality Management principles to academic evaluation—supporting continuous improvement, stakeholder focus, evidence-based decisions, and error prevention.</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs text-[#F1F5F9]">
                <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[#34D399] shrink-0" />Reliable assessment processes</li>
                <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[#34D399] shrink-0" />Evidence-based decisions</li>
                <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[#34D399] shrink-0" />Error prevention workflows</li>
                <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[#34D399] shrink-0" />Data integrity &amp; accountability</li>
              </ul>
            </div>

            <div className="bg-[#07101D] border border-[#1E304D] rounded-2xl p-6 flex flex-col gap-4">
              <span className="font-mono text-xs text-[#34D399]">SECURITY &amp; GOVERNANCE</span>
              <h2 className="text-2xl font-bold text-[#F1F5F9]">Controlled institutional access and verifiable auditability</h2>
              <p className="text-sm text-[#CBD5E1]">Every administrative action, result modification, and examination window is governed by strict role boundaries and institutional data isolation.</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs text-[#F1F5F9]">
                <li className="flex items-center gap-2"><ShieldCheck size={15} className="text-[#34D399] shrink-0" />Role-based access control</li>
                <li className="flex items-center gap-2"><ShieldCheck size={15} className="text-[#34D399] shrink-0" />Institutional data separation</li>
                <li className="flex items-center gap-2"><ShieldCheck size={15} className="text-[#34D399] shrink-0" />Controlled result modification</li>
                <li className="flex items-center gap-2"><ShieldCheck size={15} className="text-[#34D399] shrink-0" />Administrative audit trails</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section id="final-cta" className="py-16 px-4 sm:px-6 bg-[#07101D]">
          <div className="max-w-[900px] mx-auto bg-[#0B1628] border border-[#1E304D] rounded-2xl p-8 sm:p-10 text-center flex flex-col items-center gap-4">
            <h2 className="text-2xl font-bold text-[#F1F5F9]">Bring Your Institution&#39;s Assessments Together.</h2>
            <p className="text-[15px] text-[#CBD5E1] max-w-xl">Start managing assessments, participation, and academic insights through one connected platform.</p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button type="button" onClick={() => setShowRequestModal(true)} className="px-5 py-2.5 rounded-xl bg-[#34D399] text-[#022C22] font-bold text-sm hover:bg-[#10B981] transition-colors">
                Register Your Institution
              </button>
              <button type="button" onClick={() => setActiveRoute('login')} className="px-5 py-2.5 rounded-xl border border-[#1E304D] font-bold text-sm text-[#F1F5F9] hover:bg-[#101E34] transition-colors">
                Log In
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#1E304D] bg-[#0B1628] py-8 px-4 sm:px-6">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-[#F1F5F9]">QUBEIX</span>
            <span className="font-mono text-xs text-[#94A3B8]">© 2026 QUBEIX. All rights reserved.</span>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-5 text-xs text-[#CBD5E1]">
            <a href="#about" className="hover:text-white">About QUBEIX</a>
            <a href="#platform" className="hover:text-white">Platform</a>
            <a href="#features" className="hover:text-white">Features</a>
            <button type="button" onClick={() => setShowRequestModal(true)} className="hover:text-white">Institutional Registration</button>
            <button type="button" onClick={() => setActiveRoute('login')} className="hover:text-white">Login</button>
          </nav>
        </div>
      </footer>

      {/* Modal: Request College to Register */}
      {showRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
          <div className="bg-[#0D1524] border border-white/10 rounded-2xl w-full max-w-lg p-6 sm:p-8 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Building2 size={18} className="text-[#38BDF8]" />
                Request College / University Onboarding
              </h3>
              <button
                onClick={handleCloseModal}
                className="text-[#64748B] hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {requestSuccess ? (
              <div className="p-6 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/30 text-center space-y-3 animate-in fade-in">
                <CheckCircle2 size={36} className="mx-auto text-[#10B981]" />
                <h4 className="text-base font-bold text-white">Onboarding Request Received!</h4>
                <p className="text-xs text-[#CBD5E1] leading-relaxed max-w-sm mx-auto">
                  Thank you for submitting <strong>{collegeName}</strong>. Our administrative team will review your institution and contact your campus administrators to enable access.
                </p>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="btn-emerald-primary text-xs py-2 px-6 font-bold mt-2"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitCollegeRequest} className="space-y-4">
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Is your campus not yet listed on Qubeix? Submit your college details below. We verify and onboard colleges rapidly so your department can launch quizzes.
                </p>

                {requestError && (
                  <div className="p-3 rounded-xl bg-[#F43F5E]/15 border border-[#F43F5E]/40 flex items-center gap-2 text-xs text-[#F43F5E]">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{requestError}</span>
                  </div>
                )}

                {/* College Name */}
                <div>
                  <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                    College / University Official Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. National Institute of Technology"
                    value={collegeName}
                    onChange={(e) => setCollegeName(e.target.value)}
                    className="input-field text-xs py-2 w-full bg-[#080E18]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* City / State */}
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                      Campus City / State
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. New Delhi"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="input-field text-xs py-2 w-full bg-[#080E18]"
                    />
                  </div>

                  {/* Website */}
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                      College Website / Domain
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. https://nit.edu"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      className="input-field text-xs py-2 w-full bg-[#080E18]"
                    />
                  </div>
                </div>

                {/* Requester Details */}
                <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                      Your Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Your full name"
                      value={requesterName}
                      onChange={(e) => setRequesterName(e.target.value)}
                      className="input-field text-xs py-2 w-full bg-[#080E18]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                      Your Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={requesterEmail}
                      onChange={(e) => setRequesterEmail(e.target.value)}
                      className="input-field text-xs py-2 w-full bg-[#080E18]"
                    />
                  </div>
                </div>

                {/* Requester Role */}
                <div>
                  <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                    Your Role in the Institution
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {['STUDENT', 'FACULTY', 'ADMIN'].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRequesterRole(r)}
                        className={`py-1.5 px-3 rounded-xl text-xs font-semibold border text-center transition-all ${
                          requesterRole === r
                            ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#38BDF8]'
                            : 'bg-[#080E18] border-white/10 text-[#94A3B8]'
                        }`}
                      >
                        {r === 'STUDENT' ? 'Student' : r === 'FACULTY' ? 'Teacher/Faculty' : 'Campus Admin'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                    Additional Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. We have 4 departments interested in using Qubeix for mid-term exams."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="input-field text-xs py-2 w-full bg-[#080E18] resize-none"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-3">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="btn-secondary text-xs py-2 px-4"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={requestSubmitting}
                    className="btn-emerald-primary text-xs py-2 px-5 font-bold flex items-center gap-2 shadow-lg shadow-[#10B981]/20"
                  >
                    <Send size={13} />
                    <span>{requestSubmitting ? 'Submitting Request...' : 'Submit College Request'}</span>
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

    </div>
  );
}
