import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  MessageSquare,
  HelpCircle,
  Flag,
  Lightbulb,
  ClipboardList,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Send,
  Search,
  Paperclip,
  X,
  Eye,
  ChevronRight,
  RotateCcw,
  Building2,
  Users,
  Sparkles,
  FileText
} from 'lucide-react';

const STATUS_BADGE = {
  PENDING: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/30',
  UNDER_REVIEW: 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/30',
  AWAITING_STUDENT: 'bg-[#8B5CF6]/15 text-[#A78BFA] border-[#8B5CF6]/30',
  RESPONDED: 'bg-[#06B6D4]/15 text-[#22D3EE] border-[#06B6D4]/30',
  RESOLVED: 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/30',
  REJECTED: 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/30'
};

const PRIORITY_BADGE = {
  LOW: 'text-[#94A3B8]',
  MEDIUM: 'text-[#38BDF8]',
  HIGH: 'text-[#FBBF24]',
  URGENT: 'text-[#F43F5E]'
};

const ISSUE_CATEGORIES = [
  'Incorrect question',
  'Incorrect answer/key',
  'Ambiguous wording',
  'Missing information',
  'Multiple correct answers',
  'Incorrect options',
  'Formatting or display issue',
  'Other'
];

const OTHER_CATEGORIES = [
  'Re-evaluation request',
  'Assessment instruction clarification',
  'Assessment-related information',
  'Other academic concern'
];

const TYPE_LABELS = {
  QUESTION_CLARIFICATION: 'Ask a Question',
  REPORT_QUESTION: 'Report a Question',
  TOPIC_EXPLANATION: 'Topic Explanation',
  OTHER_ACADEMIC: 'Other Academic'
};

export default function QuestionsRequestsView() {
  const { accessToken, user } = useAuth();
  const role = (user?.role || '').toUpperCase();
  const isTeacher = ['TEACHER', 'CREATOR', 'HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role);
  const isHodUser = Boolean(user?.isHOD || role === 'HOD');

  // Shared state
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [summary, setSummary] = useState({ total: 0, pending: 0, resolved: 0, underReview: 0, awaitingStudent: 0 });
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Student Meta & Active Action Form
  const [meta, setMeta] = useState({ assessments: [], subjects: [], topics: [], questions: [] });
  const [activeFormType, setActiveFormType] = useState(null); // null | QUESTION_CLARIFICATION | REPORT_QUESTION | TOPIC_EXPLANATION | OTHER_ACADEMIC
  const [formState, setFormState] = useState({
    quizId: '',
    questionId: '',
    subject: '',
    topic: '',
    customTopic: '',
    issueCategory: ISSUE_CATEGORIES[0],
    otherCategory: OTHER_CATEGORIES[0],
    title: '',
    description: '',
    attachment: null
  });

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [teacherTab, setTeacherTab] = useState('ALL'); // ALL | QUESTION_CLARIFICATION | REPORT_QUESTION | TOPIC_EXPLANATION | OTHER_ACADEMIC
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentScope, setDepartmentScope] = useState(false);

  // Teacher Grouped Views
  const [topicGroups, setTopicGroups] = useState([]);
  const [reportedGroups, setReportedGroups] = useState([]);
  const [selectedTopicGroup, setSelectedTopicGroup] = useState(null);
  const [topicClarificationText, setTopicClarificationText] = useState('');
  const [topicMarkAddressed, setTopicMarkAddressed] = useState(true);

  // Detail Modal State
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyShared, setReplyShared] = useState(false);
  const [replyAttachment, setReplyAttachment] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      if (isTeacher) {
        const qs = new URLSearchParams({
          departmentScope: departmentScope ? 'true' : 'false'
        });
        const res = await fetch(`/api/v1/requests/teacher?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        const data = await res.json();
        if (data.success) {
          setRequests(data.data.requests || []);
          setSummary(data.data.summary || {});
          setTopicGroups(data.data.topicGroups || []);
          setReportedGroups(data.data.reportedQuestionGroups || []);
        }
      } else {
        const [myRes, metaRes] = await Promise.all([
          fetch('/api/v1/requests/my', { headers: { Authorization: `Bearer ${accessToken}` } }),
          fetch('/api/v1/requests/meta', { headers: { Authorization: `Bearer ${accessToken}` } })
        ]);
        const myData = await myRes.json();
        const metaData = await metaRes.json();
        if (myData.success) {
          setRequests(myData.data.requests || []);
          setSummary(myData.data.summary || {});
        }
        if (metaData.success) {
          setMeta(prev => ({
            ...prev,
            assessments: metaData.data.assessments || [],
            subjects: metaData.data.subjects || [],
            topics: metaData.data.topics || []
          }));
        }
      }
    } catch (err) {
      console.error('Failed to load requests:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [accessToken, isTeacher, departmentScope]);

  // Fetch safe questions when assessment changes in student form
  useEffect(() => {
    if (!accessToken || isTeacher || !formState.quizId) {
      setMeta(prev => ({ ...prev, questions: [] }));
      return;
    }
    fetch(`/api/v1/requests/meta?quizId=${encodeURIComponent(formState.quizId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setMeta(prev => ({ ...prev, questions: d.data.questions || [] }));
        }
      })
      .catch(() => {});
  }, [accessToken, isTeacher, formState.quizId]);

  const handleFileUpload = (file, onDone) => {
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setErrorMsg('Attachment must be under 1.5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onDone({ fileName: file.name, mimeType: file.type || 'application/octet-stream', dataUrl: reader.result });
    };
    reader.readAsDataURL(file);
  };

  const openStudentForm = (type) => {
    setErrorMsg('');
    setFeedbackMsg('');
    setActiveFormType(type);
    const defaultQuizId = meta.assessments[0]?.id || '';
    const defaultSubject = meta.subjects[0] || '';
    setFormState({
      quizId: (type === 'QUESTION_CLARIFICATION' || type === 'REPORT_QUESTION') ? defaultQuizId : '',
      questionId: '',
      subject: defaultSubject,
      topic: '',
      customTopic: '',
      issueCategory: ISSUE_CATEGORIES[0],
      otherCategory: OTHER_CATEGORIES[0],
      title: '',
      description: '',
      attachment: null
    });
  };

  const selectedQuestionObj = useMemo(
    () => meta.questions.find(q => q.id === formState.questionId) || null,
    [meta.questions, formState.questionId]
  );

  const dropdownSubjects = useMemo(() => {
    const set = new Set([
      ...(meta.subjects || []).filter(Boolean),
      ...(meta.assessments || []).map(a => a.subject).filter(Boolean)
    ]);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [meta.subjects, meta.assessments]);

  const availableTopicsForSubject = useMemo(() => {
    return meta.topics
      .filter(t => !formState.subject || (t.subject || '').toLowerCase() === formState.subject.toLowerCase())
      .map(t => t.topic);
  }, [meta.topics, formState.subject]);

  const handleSubmitStudentRequest = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedbackMsg('');

    const resolvedTopic = formState.topic === '__CUSTOM__' ? formState.customTopic.trim() : formState.topic;
    if (activeFormType === 'TOPIC_EXPLANATION' && (!formState.subject.trim() || !resolvedTopic)) {
      setErrorMsg('Please select or enter both Subject and Topic.');
      return;
    }

    const payload = {
      requestType: activeFormType,
      quizId: formState.quizId || null,
      questionId: formState.questionId || null,
      subject: formState.subject,
      topic: resolvedTopic,
      issueCategory: activeFormType === 'REPORT_QUESTION'
        ? formState.issueCategory
        : activeFormType === 'OTHER_ACADEMIC'
        ? formState.otherCategory
        : '',
      title: formState.title,
      description: formState.description,
      attachment: formState.attachment
    };

    try {
      const res = await fetch('/api/v1/requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setFeedbackMsg(`Submitted ${data.data.requestCode} successfully.`);
        setActiveFormType(null);
        loadData();
      } else {
        setErrorMsg(data.error?.message || 'Unable to submit request.');
      }
    } catch {
      setErrorMsg('Network error while submitting request.');
    }
  };

  const openDetailModal = async (reqOrId) => {
    const reqId = typeof reqOrId === 'string' ? reqOrId : reqOrId?.id;
    const fallbackRow = typeof reqOrId === 'object' ? reqOrId : requests.find(x => x.id === reqId);
    setDetailLoading(true);
    setReplyText('');
    setReplyShared(false);
    setReplyAttachment(null);
    setRejectReason('');
    try {
      const res = await fetch(`/api/v1/requests/${reqId}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setDetailData(data.data);
      } else if (fallbackRow) {
        setDetailData({
          request: fallbackRow,
          messages: [],
          attachments: [],
          statusHistory: [],
          questionOptions: [],
          issueGroup: null
        });
      }
    } catch {
      if (fallbackRow) {
        setDetailData({
          request: fallbackRow,
          messages: [],
          attachments: [],
          statusHistory: [],
          questionOptions: [],
          issueGroup: null
        });
      }
    }
    finally { setDetailLoading(false); }
  };

  const handlePostMessage = async (e, reopen = false) => {
    if (e) e.preventDefault();
    if (!detailData?.request?.id) return;
    const text = reopen && !replyText.trim() ? 'Requesting reopen: further clarification needed.' : replyText.trim();
    if (!text) return;

    const res = await fetch(`/api/v1/requests/${detailData.request.id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        isSharedClarification: replyShared,
        reopen,
        attachment: replyAttachment
      })
    });
    const data = await res.json();
    if (data.success) {
      setReplyText('');
      setReplyAttachment(null);
      await openDetailModal(detailData.request.id);
      loadData();
    }
  };

  const handleTeacherStatusUpdate = async (status, extra = {}) => {
    if (!detailData?.request?.id) return;
    const res = await fetch(`/api/v1/requests/${detailData.request.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, ...extra })
    });
    const data = await res.json();
    if (data.success) {
      await openDetailModal(detailData.request.id);
      loadData();
    }
  };

  const handlePublishTopicClarification = async (e) => {
    e.preventDefault();
    if (!selectedTopicGroup || !topicClarificationText.trim()) return;
    const res = await fetch('/api/v1/requests/topics/publish-clarification', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: selectedTopicGroup.subject,
        topic: selectedTopicGroup.topic,
        explanation: topicClarificationText.trim(),
        markAddressed: topicMarkAddressed
      })
    });
    const data = await res.json();
    if (data.success) {
      setFeedbackMsg(`Published common clarification to ${data.data.notifiedStudents} student(s).`);
      setSelectedTopicGroup(null);
      setTopicClarificationText('');
      loadData();
    }
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (isTeacher && teacherTab !== 'ALL' && r.request_type !== teacherTab) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (isTeacher && subjectFilter !== 'ALL' && (r.subject || '') !== subjectFilter) return false;
      if (isTeacher && priorityFilter !== 'ALL' && r.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${r.request_code} ${r.title} ${r.student_name || ''} ${r.student_identifier || ''} ${r.subject || ''} ${r.topic || ''} ${r.quiz_title || ''} ${r.question_text || ''} ${r.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, isTeacher, teacherTab, statusFilter, subjectFilter, priorityFilter, searchQuery]);

  const teacherSubjects = useMemo(() => {
    return Array.from(new Set(requests.map(r => r.subject).filter(Boolean))).sort();
  }, [requests]);

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3">
            <MessageSquare className="text-[#38BDF8]" size={26} />
            {isTeacher ? 'Student Requests' : 'Questions & Requests'}
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            {isTeacher
              ? 'Review student questions, investigate reported issues and respond to academic clarification requests.'
              : 'Ask questions, report assessment issues and request clarification from your teachers.'}
          </p>
        </div>

        {isTeacher && isHodUser && (
          <div className="flex items-center gap-2 bg-[#0B111D] p-1 rounded-xl border border-[#1E2D4A]">
            <button
              type="button"
              onClick={() => setDepartmentScope(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                !departmentScope ? 'bg-[#8B5CF6]/20 text-[#A78BFA] border border-[#8B5CF6]/40' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              My Requests
            </button>
            <button
              type="button"
              onClick={() => setDepartmentScope(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                departmentScope ? 'bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/40' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Building2 size={13} /> Dept Oversight (HOD)
            </button>
          </div>
        )}
      </div>

      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#34D399] font-semibold flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button type="button" onClick={() => setFeedbackMsg('')}><X size={14} /></button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E] font-semibold flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')}><X size={14} /></button>
        </div>
      )}

      {/* Summary Metrics */}
      {isTeacher ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total Requests', val: summary.total || 0, color: 'text-white' },
            { label: 'Pending', val: summary.pending || 0, color: 'text-[#FBBF24]' },
            { label: 'Under Review', val: summary.underReview || 0, color: 'text-[#38BDF8]' },
            { label: 'Awaiting Student', val: summary.awaitingStudent || 0, color: 'text-[#A78BFA]' },
            { label: 'Resolved', val: summary.resolved || 0, color: 'text-[#34D399]' }
          ].map(m => (
            <div key={m.label} className="dashboard-card p-3.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">{m.label}</span>
              <span className={`text-2xl font-black mt-1 block ${m.color}`}>{m.val}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Total Requests', val: summary.total || 0, color: 'text-white' },
            { label: 'Pending Requests', val: summary.pending || 0, color: 'text-[#FBBF24]' },
            { label: 'Resolved Requests', val: summary.resolved || 0, color: 'text-[#34D399]' }
          ].map(m => (
            <div key={m.label} className="dashboard-card p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">{m.label}</span>
              <span className={`text-2xl font-black mt-1 block ${m.color}`}>{m.val}</span>
            </div>
          ))}
        </div>
      )}

      {/* STUDENT ACTION CARDS ("What would you like to do?") */}
      {!isTeacher && (
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider">What would you like to do?</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              {
                type: 'QUESTION_CLARIFICATION',
                title: 'Ask a Question',
                desc: 'Need clarification about a particular assessment question?',
                icon: HelpCircle,
                accent: 'text-[#38BDF8] border-[#38BDF8]/30 bg-[#38BDF8]/10'
              },
              {
                type: 'REPORT_QUESTION',
                title: 'Report a Question',
                desc: 'Report incorrect answers, ambiguous wording or other question-related issues.',
                icon: Flag,
                accent: 'text-[#F43F5E] border-[#F43F5E]/30 bg-[#F43F5E]/10'
              },
              {
                type: 'TOPIC_EXPLANATION',
                title: 'Request Topic Explanation',
                desc: 'Request your teacher to explain a topic you are struggling with.',
                icon: Lightbulb,
                accent: 'text-[#FBBF24] border-[#F59E0B]/30 bg-[#F59E0B]/10'
              },
              {
                type: 'OTHER_ACADEMIC',
                title: 'Other Academic Request',
                desc: 'Submit another assessment-related academic request.',
                icon: ClipboardList,
                accent: 'text-[#34D399] border-[#10B981]/30 bg-[#10B981]/10'
              }
            ].map(card => {
              const Icon = card.icon;
              const isSelected = activeFormType === card.type;
              return (
                <button
                  key={card.type}
                  type="button"
                  onClick={() => openStudentForm(card.type)}
                  className={`dashboard-card p-4 text-left transition-all hover:border-[#38BDF8]/50 flex flex-col justify-between gap-3 ${
                    isSelected ? 'ring-2 ring-[#38BDF8] bg-[#101C32]' : ''
                  }`}
                >
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${card.accent}`}>
                    <Icon size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center justify-between">
                      {card.title}
                      <ChevronRight size={14} className="text-[#64748B]" />
                    </h3>
                    <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">{card.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Focused Form (only one open at a time) */}
          {activeFormType && (
            <form onSubmit={handleSubmitStudentRequest} className="dashboard-card p-6 space-y-4 border border-[#38BDF8]/40 animate-fadeIn">
              <div className="flex items-center justify-between pb-3 border-b border-[#1E2D4A]">
                <h3 className="text-base font-bold text-white">{TYPE_LABELS[activeFormType]}</h3>
                <button type="button" onClick={() => setActiveFormType(null)} className="text-[#94A3B8] hover:text-white">
                  <X size={18} />
                </button>
              </div>

              {(activeFormType === 'QUESTION_CLARIFICATION' || activeFormType === 'REPORT_QUESTION') && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Assessment *</label>
                    <select
                      value={formState.quizId}
                      onChange={(e) => setFormState(p => ({ ...p, quizId: e.target.value, questionId: '' }))}
                      className="input-field text-xs w-full py-2"
                      required
                    >
                      <option value="">Select Assessment...</option>
                      {meta.assessments.map(a => (
                        <option key={a.id} value={a.id}>{a.title} ({a.subject || 'General'})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Question *</label>
                    <select
                      value={formState.questionId}
                      onChange={(e) => setFormState(p => ({ ...p, questionId: e.target.value }))}
                      className="input-field text-xs w-full py-2"
                      required
                    >
                      <option value="">Select Question...</option>
                      {meta.questions.map((q, idx) => (
                        <option key={q.id} value={q.id}>
                          Q{idx + 1}: {q.question_text?.slice(0, 75)}{q.question_text?.length > 75 ? '...' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Full selected question preview (never exposes answer keys) */}
              {selectedQuestionObj && (
                <div className="p-4 rounded-xl bg-[#0B111D] border border-[#1E2D4A] space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#38BDF8]">
                    <span>Selected Question Reference</span>
                    <span>{selectedQuestionObj.question_type} &bull; {selectedQuestionObj.marks} Marks</span>
                  </div>
                  <p className="text-xs text-white font-medium">{selectedQuestionObj.question_text}</p>
                  {selectedQuestionObj.options?.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {selectedQuestionObj.options.map(o => (
                        <div key={o.id} className="text-[11px] text-[#CBD5E1] bg-[#0E1626] px-2.5 py-1.5 rounded-lg border border-[#1F304E]">
                          <span className="font-mono font-bold text-[#38BDF8] mr-1.5">{o.option_key}.</span>
                          {o.option_text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeFormType === 'REPORT_QUESTION' && (
                <div>
                  <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Issue Category *</label>
                  <select
                    value={formState.issueCategory}
                    onChange={(e) => setFormState(p => ({ ...p, issueCategory: e.target.value }))}
                    className="input-field text-xs w-full py-2"
                    required
                  >
                    {ISSUE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              )}

              {activeFormType === 'TOPIC_EXPLANATION' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Subject *</label>
                    <select
                      value={formState.subject}
                      onChange={(e) => setFormState(p => ({ ...p, subject: e.target.value, topic: '' }))}
                      className="input-field text-xs w-full py-2"
                      required
                    >
                      <option value="">Select Subject...</option>
                      {dropdownSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Topic *</label>
                    <select
                      value={formState.topic}
                      onChange={(e) => setFormState(p => ({ ...p, topic: e.target.value }))}
                      className="input-field text-xs w-full py-2"
                      required
                    >
                      <option value="">Select Topic...</option>
                      {availableTopicsForSubject.map(t => <option key={t} value={t}>{t}</option>)}
                      <option value="__CUSTOM__">+ Enter Custom Topic</option>
                    </select>
                  </div>
                  {formState.topic === '__CUSTOM__' && (
                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Custom Topic Name *</label>
                      <input
                        type="text"
                        value={formState.customTopic}
                        onChange={(e) => setFormState(p => ({ ...p, customTopic: e.target.value }))}
                        placeholder="e.g. Six Sigma DMAIC"
                        className="input-field text-xs w-full py-2"
                        required
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Related Assessment (Optional)</label>
                    <select
                      value={formState.quizId}
                      onChange={(e) => setFormState(p => ({ ...p, quizId: e.target.value, questionId: '' }))}
                      className="input-field text-xs w-full py-2"
                    >
                      <option value="">None</option>
                      {meta.assessments.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
                    </select>
                  </div>
                  {formState.quizId && (
                    <div>
                      <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Related Question (Optional)</label>
                      <select
                        value={formState.questionId}
                        onChange={(e) => setFormState(p => ({ ...p, questionId: e.target.value }))}
                        className="input-field text-xs w-full py-2"
                      >
                        <option value="">None</option>
                        {meta.questions.map((q, idx) => (
                          <option key={q.id} value={q.id}>Q{idx + 1}: {q.question_text?.slice(0, 60)}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {activeFormType === 'OTHER_ACADEMIC' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Request Title *</label>
                    <input
                      type="text"
                      value={formState.title}
                      onChange={(e) => setFormState(p => ({ ...p, title: e.target.value }))}
                      placeholder="Short summary of your academic request"
                      className="input-field text-xs w-full py-2"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Category *</label>
                    <select
                      value={formState.otherCategory}
                      onChange={(e) => setFormState(p => ({ ...p, otherCategory: e.target.value }))}
                      className="input-field text-xs w-full py-2"
                    >
                      {OTHER_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-[#94A3B8] mb-1">Related Assessment (Optional)</label>
                    <select
                      value={formState.quizId}
                      onChange={(e) => setFormState(p => ({ ...p, quizId: e.target.value }))}
                      className="input-field text-xs w-full py-2"
                    >
                      <option value="">None</option>
                      {meta.assessments.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  {activeFormType === 'TOPIC_EXPLANATION' ? 'Explanation of Difficulty *' : 'Detailed Description *'}
                </label>
                <textarea
                  rows={3}
                  value={formState.description}
                  onChange={(e) => setFormState(p => ({ ...p, description: e.target.value }))}
                  placeholder="Describe your doubt, issue, or request clearly..."
                  className="input-field text-xs w-full py-2"
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#94A3B8] hover:text-white cursor-pointer">
                  <Paperclip size={14} className="text-[#38BDF8]" />
                  <span>{formState.attachment ? formState.attachment.fileName : 'Attach Screenshot / File (Optional)'}</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0], (att) => setFormState(p => ({ ...p, attachment: att })))}
                  />
                </label>

                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setActiveFormType(null)} className="btn-secondary text-xs py-2 px-4">
                    Cancel
                  </button>
                  <button type="submit" className="btn-emerald-primary text-xs py-2 px-5 font-bold flex items-center gap-1.5">
                    <Send size={13} /> Submit Request
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TEACHER CATEGORY TABS */}
      {isTeacher && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#1E2D4A] pb-3">
          {[
            { key: 'ALL', label: 'All Requests' },
            { key: 'QUESTION_CLARIFICATION', label: 'Question Clarifications' },
            { key: 'REPORT_QUESTION', label: `Reported Questions (${reportedGroups.length})` },
            { key: 'TOPIC_EXPLANATION', label: `Topic Explanations (${topicGroups.length})` },
            { key: 'OTHER_ACADEMIC', label: 'Other Academic' }
          ].map(t => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTeacherTab(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                teacherTab === t.key
                  ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40'
                  : 'bg-[#0B111D] text-[#94A3B8] border border-[#1E2D4A] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* TEACHER AGGREGATED TOPIC EXPLANATION VIEW */}
      {isTeacher && teacherTab === 'TOPIC_EXPLANATION' && (
        <div className="dashboard-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Lightbulb size={16} className="text-[#FBBF24]" />
                Aggregated Topic Explanation Requests
              </h2>
              <p className="text-xs text-[#94A3B8]">Grouped by Subject &amp; Topic so you can publish a common clarification to all affected students.</p>
            </div>
          </div>

          {topicGroups.length === 0 ? (
            <p className="text-xs text-[#64748B] py-4">No topic explanation requests yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1E2D4A] text-[10px] uppercase text-[#64748B]">
                    <th className="py-2 pr-4">Subject</th>
                    <th className="py-2 pr-4">Topic</th>
                    <th className="py-2 pr-4">Students Requesting</th>
                    <th className="py-2 pr-4">Open</th>
                    <th className="py-2 pr-4">Section Breakdown</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2D4A]/60">
                  {topicGroups.map(g => (
                    <tr key={g.key} className="hover:bg-[#0E1626]/60">
                      <td className="py-2.5 pr-4 font-semibold text-[#38BDF8]">{g.subject}</td>
                      <td className="py-2.5 pr-4 font-bold text-white">{g.topic}</td>
                      <td className="py-2.5 pr-4 font-mono text-white">{g.requestCount}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#FBBF24]">{g.openCount}</td>
                      <td className="py-2.5 pr-4 text-[#94A3B8]">
                        {Object.entries(g.sections).map(([sec, cnt]) => `${sec}: ${cnt}`).join(', ')}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTopicGroup(g);
                            setTopicClarificationText('');
                          }}
                          className="btn-emerald-primary text-[11px] py-1 px-3 font-bold"
                        >
                          Publish Clarification
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedTopicGroup && (
            <form onSubmit={handlePublishTopicClarification} className="p-4 rounded-xl bg-[#0B111D] border border-[#10B981]/30 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-white">
                  Common Clarification: {selectedTopicGroup.subject} — {selectedTopicGroup.topic} ({selectedTopicGroup.requestCount} students)
                </h4>
                <button type="button" onClick={() => setSelectedTopicGroup(null)}><X size={15} className="text-[#94A3B8]" /></button>
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {selectedTopicGroup.requests.map(r => (
                  <div key={r.id} className="text-[11px] text-[#CBD5E1] bg-[#0E1626] p-2 rounded-lg">
                    <span className="font-bold text-[#38BDF8]">{r.student_name} ({r.section_name}):</span> {r.description}
                  </div>
                ))}
              </div>
              <textarea
                rows={3}
                value={topicClarificationText}
                onChange={(e) => setTopicClarificationText(e.target.value)}
                placeholder="Write a clear explanation to deliver to all requesting students (private student messages remain confidential)..."
                className="input-field text-xs w-full py-2"
                required
              />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={topicMarkAddressed}
                    onChange={(e) => setTopicMarkAddressed(e.target.checked)}
                  />
                  Mark topic requests as Resolved / Addressed
                </label>
                <button type="submit" className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">
                  Send Common Clarification
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TEACHER GROUPED REPORTED QUESTIONS SUMMARY */}
      {isTeacher && teacherTab === 'REPORT_QUESTION' && reportedGroups.length > 0 && (
        <div className="dashboard-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Flag size={16} className="text-[#F43F5E]" />
            Grouped Question Reports
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reportedGroups.map((rg, idx) => (
              <div key={rg.groupId || idx} className="p-3.5 rounded-xl bg-[#0B111D] border border-[#1E2D4A] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#F43F5E]/15 text-[#F43F5E] border border-[#F43F5E]/30">
                    {rg.issue_category}
                  </span>
                  <span className="text-xs font-mono font-bold text-[#FBBF24]">
                    {rg.reportCount} report{rg.reportCount > 1 ? 's' : ''}
                  </span>
                </div>
                <p className="text-xs font-bold text-white line-clamp-2">{rg.question_text || 'Question'}</p>
                <p className="text-[11px] text-[#94A3B8]">Assessment: {rg.quiz_title || 'N/A'} &bull; Status: {rg.resolutionStatus}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FILTERS & SEARCH + REQUEST LIST TABLE */}
      <div className="dashboard-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-white">
            {isTeacher ? 'Request Queue' : 'My Requests'} ({filteredRequests.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isTeacher ? 'Search student, ID, topic...' : 'Search ID, subject, title...'}
                className="input-field text-xs pl-8 py-1.5 w-52"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field text-xs py-1.5"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="AWAITING_STUDENT">Awaiting Student</option>
              <option value="RESPONDED">Responded</option>
              <option value="RESOLVED">Resolved</option>
              <option value="REJECTED">Rejected</option>
            </select>

            {isTeacher && (
              <>
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="input-field text-xs py-1.5"
                >
                  <option value="ALL">All Subjects</option>
                  {teacherSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="input-field text-xs py-1.5"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-[#94A3B8] py-8 text-center">Loading requests...</p>
        ) : filteredRequests.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <MessageSquare size={26} className="mx-auto text-[#64748B] opacity-50" />
            <p className="text-sm font-bold text-white">No requests found</p>
            <p className="text-xs text-[#64748B]">
              {isTeacher ? 'Student requests matching your filters will appear here.' : 'Use one of the four options above to submit a question or request.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2D4A] text-[10px] uppercase text-[#64748B]">
                  <th className="py-2.5 pr-3">Request ID</th>
                  {isTeacher && <th className="py-2.5 pr-3">Student</th>}
                  <th className="py-2.5 pr-3">Type &amp; Title</th>
                  <th className="py-2.5 pr-3">Assessment / Topic</th>
                  {!isTeacher && <th className="py-2.5 pr-3">Teacher</th>}
                  {isTeacher && <th className="py-2.5 pr-3">Priority</th>}
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Updated</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2D4A]/60">
                {filteredRequests.map((r) => (
                  <tr key={r.id} className="hover:bg-[#0E1626]/60">
                    <td className="py-3 pr-3 font-mono font-bold text-[#38BDF8] whitespace-nowrap">{r.request_code}</td>
                    {isTeacher && (
                      <td className="py-3 pr-3">
                        <div className="font-bold text-white">{r.student_name}</div>
                        <div className="text-[10px] text-[#64748B] font-mono">
                          {r.student_identifier || 'Student'} {r.section_name ? `• ${r.section_name}` : ''}
                        </div>
                      </td>
                    )}
                    <td className="py-3 pr-3">
                      <div className="text-[10px] uppercase font-bold text-[#94A3B8]">{TYPE_LABELS[r.request_type] || r.request_type}</div>
                      <div className="font-semibold text-white truncate max-w-[220px]">{r.title}</div>
                    </td>
                    <td className="py-3 pr-3 text-[#CBD5E1]">
                      <div>{r.quiz_title || r.subject || 'General'}</div>
                      {r.topic && <div className="text-[10px] text-[#FBBF24]">Topic: {r.topic}</div>}
                    </td>
                    {!isTeacher && (
                      <td className="py-3 pr-3 text-[#CBD5E1]">{r.teacher_name || 'Assigned Instructor'}</td>
                    )}
                    {isTeacher && (
                      <td className={`py-3 pr-3 font-bold text-[11px] ${PRIORITY_BADGE[r.priority] || ''}`}>{r.priority}</td>
                    )}
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGE[r.status] || ''}`}>
                        {r.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-[11px] text-[#64748B] whitespace-nowrap">
                      {new Date(r.updated_at || r.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openDetailModal(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#132238] hover:bg-[#1E2E4A] text-[#38BDF8] font-bold text-[11px] border border-[#2D436B]"
                      >
                        <Eye size={12} /> View Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* REQUEST DETAIL MODAL */}
      {(detailData || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0B111D] border border-[#1E2D4A] p-6 space-y-5 shadow-2xl">
            {detailLoading && !detailData ? (
              <p className="text-xs text-[#94A3B8] py-10 text-center">Loading request details...</p>
            ) : detailData && (
              <>
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#1E2D4A]">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold text-[#38BDF8]">{detailData.request.request_code}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGE[detailData.request.status] || ''}`}>
                        {detailData.request.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] text-[#94A3B8] uppercase font-bold">
                        {TYPE_LABELS[detailData.request.request_type]}
                      </span>
                    </div>
                    <h2 className="text-lg font-extrabold text-white mt-1">{detailData.request.title}</h2>
                  </div>
                  <button type="button" onClick={() => setDetailData(null)} className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#132238]">
                    <X size={18} />
                  </button>
                </div>

                {/* Student & Context Metadata */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-[#0E1626] border border-[#1B2A44]">
                    <span className="text-[10px] text-[#64748B] block">Student</span>
                    <span className="font-bold text-white">{detailData.request.student_name}</span>
                    {detailData.request.student_identifier && (
                      <span className="text-[10px] text-[#38BDF8] block font-mono">{detailData.request.student_identifier}</span>
                    )}
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#0E1626] border border-[#1B2A44]">
                    <span className="text-[10px] text-[#64748B] block">Department / Section</span>
                    <span className="font-bold text-white">
                      {detailData.request.department_name || 'N/A'} {detailData.request.section_name ? `• ${detailData.request.section_name}` : ''}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#0E1626] border border-[#1B2A44]">
                    <span className="text-[10px] text-[#64748B] block">Assigned Teacher</span>
                    <span className="font-bold text-white">{detailData.request.teacher_name || 'Instructor'}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#0E1626] border border-[#1B2A44]">
                    <span className="text-[10px] text-[#64748B] block">Submitted On</span>
                    <span className="font-bold text-white">{new Date(detailData.request.created_at).toLocaleString()}</span>
                  </div>
                </div>

                {/* Original Description & Question Context */}
                <div className="p-4 rounded-xl bg-[#0E1626] border border-[#1F304E] space-y-3">
                  <p className="text-xs text-white whitespace-pre-wrap leading-relaxed">{detailData.request.description}</p>
                  {detailData.request.question_text && (
                    <div className="p-3 rounded-lg bg-[#0B111D] border border-[#1B2A44] space-y-1.5">
                      <span className="text-[10px] font-bold uppercase text-[#38BDF8] block">
                        Question Context ({detailData.request.quiz_title})
                      </span>
                      <p className="text-xs text-[#E2E8F0]">{detailData.request.question_text}</p>
                      {detailData.questionOptions?.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
                          {detailData.questionOptions.map(o => (
                            <div key={o.id} className={`text-[11px] px-2 py-1 rounded ${o.is_correct ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30' : 'text-[#94A3B8]'}`}>
                              <span className="font-mono font-bold mr-1">{o.option_key}.</span> {o.option_text}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {detailData.attachments?.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {detailData.attachments.map(att => (
                        <a
                          key={att.id}
                          href={att.data_url}
                          download={att.file_name}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#132238] text-[#38BDF8] text-[11px] border border-[#2D436B]"
                        >
                          <Paperclip size={11} /> {att.file_name}
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {/* Teacher Status & Investigation Controls */}
                {isTeacher && (
                  <div className="p-4 rounded-xl bg-[#0E1626] border border-[#1E2D4A] space-y-3">
                    <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Teacher Actions</span>
                    <div className="flex flex-wrap gap-2">
                      {detailData.request.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => handleTeacherStatusUpdate('UNDER_REVIEW', { note: 'Started reviewing request' })}
                          className="px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30 text-xs font-bold"
                        >
                          Start Review
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleTeacherStatusUpdate('AWAITING_STUDENT', { note: 'Requested more information from student' })}
                        className="px-3 py-1.5 rounded-lg bg-[#8B5CF6]/15 text-[#A78BFA] border border-[#8B5CF6]/30 text-xs font-bold"
                      >
                        Request More Info
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTeacherStatusUpdate('RESOLVED', { note: 'Marked resolved by teacher' })}
                        className="px-3 py-1.5 rounded-lg bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 text-xs font-bold"
                      >
                        Mark Resolved
                      </button>
                      {detailData.request.request_type === 'REPORT_QUESTION' && (
                        <button
                          type="button"
                          onClick={() => handleTeacherStatusUpdate('RESOLVED', {
                            note: 'Flagged question for re-evaluation',
                            issueResolutionStatus: 'FLAGGED_FOR_REEVALUATION',
                            flaggedForReevaluation: true
                          })}
                          className="px-3 py-1.5 rounded-lg bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30 text-xs font-bold"
                        >
                          Flag for Re-evaluation
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Rejection reason (if declining)..."
                        className="input-field text-xs py-1.5 flex-1"
                      />
                      <button
                        type="button"
                        disabled={!rejectReason.trim()}
                        onClick={() => handleTeacherStatusUpdate('REJECTED', { rejectionReason: rejectReason.trim() })}
                        className="px-3 py-1.5 rounded-lg bg-[#F43F5E]/15 text-[#F43F5E] border border-[#F43F5E]/30 text-xs font-bold disabled:opacity-40"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* Conversation Thread */}
                <div className="space-y-2.5">
                  <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Conversation History</span>
                  {detailData.messages?.length === 0 ? (
                    <p className="text-xs text-[#64748B]">No replies yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {detailData.messages.map(m => (
                        <div
                          key={m.id}
                          className={`p-3 rounded-xl border text-xs ${
                            m.sender_role === 'TEACHER'
                              ? 'bg-[#101C32] border-[#38BDF8]/30'
                              : 'bg-[#0E1626] border-[#1F304E]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-[#94A3B8] mb-1">
                            <span className="font-bold text-white">
                              {m.sender_name} ({m.sender_role})
                              {m.is_shared_clarification ? ' • Shared Clarification' : ''}
                            </span>
                            <span>{new Date(m.created_at).toLocaleString()}</span>
                          </div>
                          <p className="text-[#E2E8F0] whitespace-pre-wrap">{m.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Reply Composer */}
                  {(isTeacher || ['UNDER_REVIEW', 'AWAITING_STUDENT', 'RESPONDED'].includes(detailData.request.status)) && (
                    <form onSubmit={(e) => handlePostMessage(e, false)} className="space-y-2 pt-2">
                      <textarea
                        rows={2}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={isTeacher ? 'Write a response to the student...' : 'Reply to your teacher...'}
                        className="input-field text-xs w-full py-2"
                        required
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8] hover:text-white cursor-pointer">
                            <Paperclip size={13} className="text-[#38BDF8]" />
                            <span>{replyAttachment ? replyAttachment.fileName : 'Attach'}</span>
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) => handleFileUpload(e.target.files?.[0], setReplyAttachment)}
                            />
                          </label>
                          {isTeacher && detailData.request.quiz_id && (
                            <label className="flex items-center gap-1.5 text-[11px] text-[#CBD5E1]">
                              <input
                                type="checkbox"
                                checked={replyShared}
                                onChange={(e) => setReplyShared(e.target.checked)}
                              />
                              Publish as Shared Clarification
                            </label>
                          )}
                        </div>
                        <button type="submit" className="btn-emerald-primary text-xs py-1.5 px-4 font-bold flex items-center gap-1.5">
                          <Send size={12} /> Send Reply
                        </button>
                      </div>
                    </form>
                  )}

                  {!isTeacher && detailData.request.status === 'RESOLVED' && (
                    <button
                      type="button"
                      onClick={() => handlePostMessage(null, true)}
                      className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                    >
                      <RotateCcw size={12} /> Request Reopen
                    </button>
                  )}
                </div>

                {/* Status Timeline */}
                {detailData.statusHistory?.length > 0 && (
                  <div className="pt-2 border-t border-[#1E2D4A]">
                    <span className="text-[10px] font-bold uppercase text-[#64748B] block mb-2">Status Timeline</span>
                    <div className="space-y-1">
                      {detailData.statusHistory.map(h => (
                        <div key={h.id} className="text-[11px] text-[#94A3B8] flex items-center justify-between">
                          <span>
                            <span className="text-white font-semibold">{h.to_status.replace(/_/g, ' ')}</span>
                            {h.note ? ` — ${h.note}` : ''} ({h.actor_name})
                          </span>
                          <span className="text-[10px] text-[#64748B]">{new Date(h.created_at).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
