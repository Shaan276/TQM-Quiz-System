import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  ShieldCheck, 
  Users, 
  BookOpen, 
  Award, 
  Search, 
  Trash2, 
  UserCheck, 
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Building,
  GraduationCap,
  Layers,
  FolderPlus,
  ArrowRightLeft,
  Plus,
  FolderKanban,
  X
} from 'lucide-react';

export default function SuperAdminView({ setActiveRoute }) {
  const { accessToken, user } = useAuth();
  const isSuperAdmin = ['SUPER_ADMIN', 'ADMIN'].includes((user?.role || '').toUpperCase());
  const [adminTab, setAdminTab] = useState('users'); // 'users' | 'institution' | 'approvals'
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [actionMessage, setActionMessage] = useState('');
  const [permModalUser, setPermModalUser] = useState(null);
  const [permDraft, setPermDraft] = useState([]);
  const [permSaving, setPermSaving] = useState(false);

  const DELEGATABLE_PERMS = [
    { key: 'enrollment:approve', label: 'Approve Enrollments (HOD / Coordinator)' },
    { key: 'challenge:resolve', label: 'Resolve Question Challenges (TA / Support)' },
    { key: 'live:host', label: 'Host & Proctor Live Sessions (Proctor / TA)' },
    { key: 'analytics:org_view', label: 'View Org / Dept Analytics (HOD / Lead)' },
    { key: 'quiz:create', label: 'Create Quizzes' },
    { key: 'quiz:edit', label: 'Edit Quizzes' },
    { key: 'quiz:publish', label: 'Publish Quizzes' },
    { key: 'question_bank:manage', label: 'Manage Question Bank' },
    { key: 'assignment:create', label: 'Create Assignments' }
  ];

  const handleSavePermissions = async () => {
    if (!permModalUser) return;
    setPermSaving(true);
    try {
      const res = await fetch(`/api/v1/users/${permModalUser.id}/permissions`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: permDraft })
      });
      const json = await res.json();
      if (json.success) {
        setActionMessage(`Updated delegated permissions for ${permModalUser.name}.`);
        setTimeout(() => setActionMessage(''), 3500);
        setPermModalUser(null);
        fetchAdminData();
      } else {
        alert(json.error?.message || 'Failed to update permissions');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setPermSaving(false);
    }
  };

  // Approvals State (Teachers, Students, and Faculty Transfers)
  const [pendingTeachers, setPendingTeachers] = useState([]);
  const [pendingEnrollments, setPendingEnrollments] = useState([]);
  const [teacherTransfers, setTeacherTransfers] = useState([]);
  const [approvalsSubTab, setApprovalsSubTab] = useState('teachers'); // 'teachers' | 'enrollments' | 'transfers'
  const [approvalsLoading, setApprovalsLoading] = useState(false);

  // Phase P6 Institutional State
  const [instStructure, setInstStructure] = useState({
    organization: null,
    academicYears: [],
    departments: [],
    classes: [],
    sections: [],
    subjects: []
  });
  const [enrolledStudents, setEnrolledStudents] = useState([]);
  const [teacherAllocations, setTeacherAllocations] = useState([]);
  const [transferModalStudent, setTransferModalStudent] = useState(null);
  const [targetSectionId, setTargetSectionId] = useState('');

  // Quick entity creation modals
  const [showAddDept, setShowAddDept] = useState(false);
  const [deptForm, setDeptForm] = useState({ name: '', code: '', description: '' });
  // Phase P8 College / University Management
  const [colleges, setColleges] = useState([]);
  const [collegeRequests, setCollegeRequests] = useState([]);
  const [collegesLoading, setCollegesLoading] = useState(false);
  const [showAddCollegeModal, setShowAddCollegeModal] = useState(false);
  const [collegeSearch, setCollegeSearch] = useState('');
  const [collegeForm, setCollegeForm] = useState({
    name: '',
    code: '',
    type: 'COLLEGE',
    dept_term: 'Department',
    class_term: 'Program / Branch'
  });

  const fetchColleges = async () => {
    try {
      setCollegesLoading(true);
      const headers = { 'Authorization': `Bearer ${accessToken}` };
      const [cRes, rRes] = await Promise.all([
        fetch('/api/v1/institutions/colleges', { headers }),
        isSuperAdmin ? fetch('/api/v1/institutions/college-requests', { headers }).catch(() => null) : Promise.resolve(null)
      ]);
      const data = await cRes.json();
      if (data.success) {
        setColleges(data.data.colleges || []);
      }
      if (rRes) {
        const rData = await rRes.json().catch(() => null);
        if (rData?.success) {
          setCollegeRequests(rData.data.requests || []);
        }
      }
    } catch (e) {
      console.error('Failed to load colleges', e);
    } finally {
      setCollegesLoading(false);
    }
  };

  const handleApproveCollegeRequest = async (reqId) => {
    try {
      const res = await fetch(`/api/v1/institutions/college-requests/${reqId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(data.data?.message || 'College approved and onboarded!');
        fetchColleges();
        fetchInstitutionData();
      } else {
        alert(data.error?.message || 'Failed to approve college request');
      }
    } catch (e) {
      alert('Network error approving college request');
    }
  };

  const handleRejectCollegeRequest = async (reqId) => {
    try {
      const res = await fetch(`/api/v1/institutions/college-requests/${reqId}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ adminNotes: 'Rejected by Super Admin' })
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(data.data?.message || 'College request rejected.');
        fetchColleges();
      } else {
        alert(data.error?.message || 'Failed to reject college request');
      }
    } catch (e) {
      alert('Network error rejecting college request');
    }
  };

  const handleCreateCollege = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/v1/institutions/colleges', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify(collegeForm)
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Institution "${collegeForm.name}" registered successfully!`);
        setShowAddCollegeModal(false);
        setCollegeForm({
          name: '',
          code: '',
          type: 'COLLEGE',
          dept_term: 'Department',
          class_term: 'Program / Branch'
        });
        fetchColleges();
        fetchInstitutionData();
      } else {
        alert(data.message || 'Failed to create college');
      }
    } catch (e) {
      console.error('Error creating college', e);
      alert('Error registering college');
    }
  };


  const [showAddClass, setShowAddClass] = useState(false);
  const [classForm, setClassForm] = useState({ department_id: '', name: '', code: '' });

  const [showAddSection, setShowAddSection] = useState(false);
  const [sectionForm, setSectionForm] = useState({ class_id: '', academic_year_id: '', semester: 1, name: '', capacity: 60 });

  const [showAddSubject, setShowAddSubject] = useState(false);
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '', department_id: '', description: '' });

  const fetchInstitutionData = async () => {
    try {
      const [sRes, stRes, tRes] = await Promise.all([
        fetch('/api/v1/institutions/structure', { headers: { 'Authorization': `Bearer ${accessToken}` } }),
        fetch('/api/v1/institutions/students', { headers: { 'Authorization': `Bearer ${accessToken}` } }),
        fetch('/api/v1/institutions/my-assignments', { headers: { 'Authorization': `Bearer ${accessToken}` } })
      ]);

      const [sData, stData, tData] = await Promise.all([sRes.json(), stRes.json(), tRes.json()]);

      if (sData.success) setInstStructure(sData.data);
      if (stData.success) setEnrolledStudents(stData.data.students || []);
      if (tData.success) setTeacherAllocations(tData.data.allocations || []);
    } catch (e) {
      console.error('Failed to load institution data', e);
    }
  };

  const fetchAdminData = async () => {
    setLoading(true);
    try {
      // 1. Fetch platform analytics (SUPER_ADMIN only)
      if (isSuperAdmin) {
        const statsRes = await fetch('/api/v1/analytics/admin', {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        const statsData = await statsRes.json();
        if (statsData.success) {
          setStats(statsData.data);
        }
      }

      // 2. Fetch users list
      let url = `/api/v1/users?page=${page}&limit=15&search=${encodeURIComponent(search)}`;
      if (roleFilter) url += `&role=${roleFilter}`;

      const usersRes = await fetch(url, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const usersData = await usersRes.json();
      if (usersData.success) {
        setUsers(usersData.data.users || []);
        setPagination(usersData.data.pagination || { total: 0, totalPages: 1 });
      }
    } catch (err) {
      console.error('Failed to load super admin data:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchPendingApprovals = async () => {
    if (!accessToken) return;
    setApprovalsLoading(true);
    try {
      const [tRes, eRes, trRes] = await Promise.all([
        fetch('/api/v1/institutions/teachers/pending', { headers: { 'Authorization': `Bearer ${accessToken}` } }),
        fetch('/api/v1/institutions/enrollments/pending', { headers: { 'Authorization': `Bearer ${accessToken}` } }),
        fetch('/api/v1/institutions/teachers/transfer-requests', { headers: { 'Authorization': `Bearer ${accessToken}` } })
      ]);
      const [tData, eData, trData] = await Promise.all([tRes.json(), eRes.json(), trRes.json()]);
      if (tData.success) setPendingTeachers(tData.data.teachers || []);
      if (eData.success) setPendingEnrollments(eData.data.pendingEnrollments || []);
      if (trData.success) setTeacherTransfers(trData.data.requests || []);
    } catch (err) {
      console.error('Failed to load pending approvals:', err);
    } finally {
      setApprovalsLoading(false);
    }
  };

  const handleApproveTransfer = async (transferId, teacherName, toOrgName) => {
    try {
      const res = await fetch(`/api/v1/institutions/teachers/transfer-requests/${transferId}/approve`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Transfer for ${teacherName} to ${toOrgName} approved.`);
        setTimeout(() => setActionMessage(''), 3500);
        fetchPendingApprovals();
        fetchAdminData();
      } else {
        alert(data.error?.message || 'Error approving transfer');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRejectTransfer = async (transferId, teacherName) => {
    if (!confirm(`Decline transfer request for ${teacherName}?`)) return;
    try {
      const res = await fetch(`/api/v1/institutions/teachers/transfer-requests/${transferId}/reject`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Transfer request for ${teacherName} declined.`);
        setTimeout(() => setActionMessage(''), 3500);
        fetchPendingApprovals();
      } else {
        alert(data.error?.message || 'Error declining transfer');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleApproveTeacher = async (teacherId, teacherName) => {
    try {
      const res = await fetch(`/api/v1/institutions/teachers/${teacherId}/approve`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Teacher ${teacherName} approved successfully.`);
        setTimeout(() => setActionMessage(''), 3500);
        fetchPendingApprovals();
        fetchAdminData();
      } else {
        alert(data.error?.message || 'Error approving teacher');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRejectTeacher = async (teacherId, teacherName) => {
    if (!confirm(`Are you sure you want to decline registration for ${teacherName}?`)) return;
    try {
      const res = await fetch(`/api/v1/institutions/teachers/${teacherId}/reject`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Teacher ${teacherName} registration declined.`);
        setTimeout(() => setActionMessage(''), 3500);
        fetchPendingApprovals();
      } else {
        alert(data.error?.message || 'Error declining teacher');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleApproveEnrollment = async (enrollmentId, studentName) => {
    try {
      const res = await fetch(`/api/v1/institutions/enrollments/${enrollmentId}/approve`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Student ${studentName} enrollment approved.`);
        setTimeout(() => setActionMessage(''), 3500);
        fetchPendingApprovals();
        fetchInstitutionData();
      } else {
        alert(data.error?.message || 'Error approving enrollment');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRejectEnrollment = async (enrollmentId, studentName) => {
    if (!confirm(`Decline enrollment request for ${studentName}?`)) return;
    try {
      const res = await fetch(`/api/v1/institutions/enrollments/${enrollmentId}/reject`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Student enrollment request declined.`);
        setTimeout(() => setActionMessage(''), 3500);
        fetchPendingApprovals();
      } else {
        alert(data.error?.message || 'Error declining enrollment');
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (accessToken) {
      fetchAdminData();
      fetchInstitutionData();
      fetchPendingApprovals();
      if (isSuperAdmin) fetchColleges();
    }
  }, [accessToken, search, roleFilter, page, isSuperAdmin]);

  const handleTransferStudent = async (e) => {
    e.preventDefault();
    if (!transferModalStudent || !targetSectionId) return;

    try {
      const res = await fetch(`/api/v1/institutions/students/${transferModalStudent.id}/transfer`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ target_section_id: targetSectionId })
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Student ${transferModalStudent.name} transferred successfully.`);
        setTimeout(() => setActionMessage(''), 3500);
        setTransferModalStudent(null);
        setTargetSectionId('');
        fetchInstitutionData();
      } else {
        alert(data.error?.message || 'Error transferring student');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateDept = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/v1/institutions/departments', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(deptForm)
      });
      const data = await res.json();
      if (data.success) {
        setShowAddDept(false);
        setDeptForm({ name: '', code: '', description: '' });
        fetchInstitutionData();
      } else {
        alert(data.error?.message || 'Error creating department');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/v1/institutions/classes', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(classForm)
      });
      const data = await res.json();
      if (data.success) {
        setShowAddClass(false);
        setClassForm({ department_id: '', name: '', code: '' });
        fetchInstitutionData();
      } else {
        alert(data.error?.message || 'Error creating class');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateSection = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/v1/institutions/sections', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(sectionForm)
      });
      const data = await res.json();
      if (data.success) {
        setShowAddSection(false);
        setSectionForm({ class_id: '', academic_year_id: '', name: '', capacity: 60 });
        fetchInstitutionData();
      } else {
        alert(data.error?.message || 'Error creating section');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateSubject = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/v1/institutions/subjects', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(subjectForm)
      });
      const data = await res.json();
      if (data.success) {
        setShowAddSubject(false);
        setSubjectForm({ name: '', code: '', department_id: '', description: '' });
        fetchInstitutionData();
      } else {
        alert(data.error?.message || 'Error creating subject');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateRole = async (userId, targetRole) => {
    try {
      const res = await fetch(`/api/v1/users/${userId}/role`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ role: targetRole })
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Role updated to ${targetRole} successfully.`);
        setTimeout(() => setActionMessage(''), 3500);
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: targetRole } : u));
      } else {
        alert(data.error?.message || 'Error updating role');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteUser = async (userId, userEmail) => {
    if (!window.confirm(`Are you sure you want to permanently delete user '${userEmail}'?`)) return;

    try {
      const res = await fetch(`/api/v1/users/${userId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`User '${userEmail}' deleted.`);
        setTimeout(() => setActionMessage(''), 3500);
        setUsers(prev => prev.filter(u => u.id !== userId));
      } else {
        alert(data.error?.message || 'Error deleting user');
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-8 pb-16">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-6 border-b border-[#1E2D4A]">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
            <ShieldCheck className="text-[#F59E0B]" size={28} />
            {isSuperAdmin ? 'Superadmin Command Center' : 'Organization Admin Console'}
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1.5">
            {isSuperAdmin
              ? 'Global administrative controls, role promotion, user management, and system metrics.'
              : 'Manage your organization users, delegated permissions, academic hierarchy, and approvals.'}
          </p>
        </div>

        <button
          onClick={fetchAdminData}
          className="btn-secondary text-xs py-2.5 px-4 gap-2 font-semibold"
        >
          <RefreshCw size={15} />
          Refresh Metrics
        </button>
      </div>

      {actionMessage && (
        <div className="p-4 rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 text-[#34D399] text-xs font-semibold flex items-center gap-2.5 animate-in fade-in">
          <CheckCircle2 size={16} />
          {actionMessage}
        </div>
      )}

      {/* Platform Summary Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          <div className="dashboard-card p-5 border border-[#1E2D4A] space-y-1">
            <p className="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Total Accounts</p>
            <p className="text-2xl font-black text-white font-mono mt-1">{stats.users?.total || 0}</p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {stats.users?.students} Students &bull; {stats.users?.teachers} Teachers
            </p>
          </div>

          <div className="dashboard-card p-4 border border-[#1B2A44]">
            <p className="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Quizzes Published</p>
            <p className="text-2xl font-black text-[#34D399] font-mono mt-1">{stats.quizzes?.published || 0}</p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {stats.quizzes?.drafts} Drafts &bull; {stats.quizzes?.total} Total
            </p>
          </div>

          <div className="dashboard-card p-4 border border-[#1B2A44]">
            <p className="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Total Quiz Attempts</p>
            <p className="text-2xl font-black text-[#38BDF8] font-mono mt-1">{stats.attempts?.total || 0}</p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {stats.attempts?.completed} Completed
            </p>
          </div>

          <div className="dashboard-card p-4 border border-[#1B2A44]">
            <p className="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Average Platform Score</p>
            <p className="text-2xl font-black text-[#F59E0B] font-mono mt-1">{stats.attempts?.averageScore || 0}%</p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              Across all self-paced sessions
            </p>
          </div>
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <div className="flex border-b border-[#1B2A44] gap-2 pt-2">
        <button
          onClick={() => setAdminTab('users')}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 ${
            adminTab === 'users'
              ? 'border-[#38BDF8] text-[#38BDF8] bg-[#38BDF8]/10'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <Users size={16} />
          {isSuperAdmin ? 'User Accounts & Global Roles' : 'Organization Users'}
        </button>
        {isSuperAdmin && (
          <button
            onClick={() => {
              setAdminTab('colleges');
              fetchColleges();
            }}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 ${
              adminTab === 'colleges'
                ? 'border-[#38BDF8] text-[#38BDF8] bg-[#38BDF8]/10'
                : 'border-transparent text-[#94A3B8] hover:text-white'
            }`}
          >
            <Building size={16} />
            Colleges &amp; Universities ({colleges.length})
          </button>
        )}
        <button
          onClick={() => setAdminTab('institution')}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 ${
            adminTab === 'institution'
              ? 'border-[#F59E0B] text-[#F59E0B] bg-[#F59E0B]/10'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <Building size={16} />
          Academic Hierarchy & Cohorts
        </button>
        <button
          onClick={() => {
            setAdminTab('approvals');
            fetchPendingApprovals();
          }}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 ${
            adminTab === 'approvals'
              ? 'border-[#10B981] text-[#34D399] bg-[#10B981]/10'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <ShieldCheck size={16} />
          Security Approvals Gate
          {(pendingTeachers.length + pendingEnrollments.length) > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-[#EF4444]/20 text-[#EF4444] border border-[#EF4444]/30 animate-pulse">
              {pendingTeachers.length + pendingEnrollments.length}
            </span>
          )}
        </button>
      </div>

      
      {/* COLLEGES & UNIVERSITIES MANAGEMENT TAB */}
      {isSuperAdmin && adminTab === 'colleges' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Top Banner & Quick Metrics */}
          <div className="dashboard-card p-6 bg-gradient-to-r from-[#0F172A] via-[#111F36] to-[#0D1B2A] border border-[#1E2E4A] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white flex items-center gap-2.5">
                <Building size={20} className="text-[#38BDF8]" />
                Affiliated Colleges &amp; Universities Management
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Configure higher education institutions, engineering colleges, polytechnics, and multi-campus autonomous units.
              </p>
            </div>
            <button
              onClick={() => setShowAddCollegeModal(true)}
              className="btn-emerald-primary text-xs py-2.5 px-4 font-bold flex items-center gap-2 shadow-lg shadow-[#10B981]/20 shrink-0"
            >
              <Plus size={15} />
              Register New College
            </button>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="dashboard-card p-4 text-center">
              <p className="text-[11px] font-mono uppercase text-[#94A3B8]">Total Institutions</p>
              <p className="text-2xl font-bold text-white mt-1">{colleges.length}</p>
            </div>
            <div className="dashboard-card p-4 text-center">
              <p className="text-[11px] font-mono uppercase text-[#94A3B8]">Departments Across Campuses</p>
              <p className="text-2xl font-bold text-[#38BDF8] mt-1">
                {colleges.reduce((acc, c) => acc + (c.departments_count ?? c.dept_count ?? 0), 0)}
              </p>
            </div>
            <div className="dashboard-card p-4 text-center">
              <p className="text-[11px] font-mono uppercase text-[#94A3B8]">Classes &amp; Programs</p>
              <p className="text-2xl font-bold text-[#F59E0B] mt-1">
                {colleges.reduce((acc, c) => acc + (c.classes_count ?? c.class_count ?? 0), 0)}
              </p>
            </div>
            <div className="dashboard-card p-4 text-center">
              <p className="text-[11px] font-mono uppercase text-[#94A3B8]">Total Students Enrolled</p>
              <p className="text-2xl font-bold text-[#10B981] mt-1">
                {colleges.reduce((acc, c) => acc + (c.students_count ?? c.student_count ?? 0), 0)}
              </p>
            </div>
          </div>

          {/* Pending / Submitted College Registration Requests */}
          {collegeRequests.length > 0 && (
            <div className="dashboard-card p-5 border border-[#F59E0B]/30 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>College Registration Requests</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                    {collegeRequests.filter(r => r.status === 'PENDING').length} Pending / {collegeRequests.length} Total
                  </span>
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {collegeRequests.map((reqItem) => (
                  <div key={reqItem.id} className="p-4 rounded-xl bg-[#0B111D] border border-[#1F304E] flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-white truncate">{reqItem.college_name}</p>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          reqItem.status === 'APPROVED'
                            ? 'bg-[#10B981]/15 text-[#34D399]'
                            : reqItem.status === 'REJECTED'
                            ? 'bg-[#F43F5E]/15 text-[#FB7185]'
                            : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                        }`}>
                          {reqItem.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#94A3B8]">
                        Requester: <strong className="text-[#CBD5E1]">{reqItem.requester_name}</strong> ({reqItem.requester_email})
                        {reqItem.city ? ` • ${reqItem.city}` : ''}
                      </p>
                      {reqItem.notes && (
                        <p className="text-[11px] text-[#64748B] line-clamp-2">{reqItem.notes}</p>
                      )}
                    </div>
                    {reqItem.status === 'PENDING' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleApproveCollegeRequest(reqItem.id)}
                          className="btn-emerald-primary text-xs py-1.5 px-3 font-bold"
                        >
                          Approve &amp; Onboard
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectCollegeRequest(reqItem.id)}
                          className="btn-secondary text-xs py-1.5 px-3 text-[#FB7185] border-[#F43F5E]/30"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="dashboard-card p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#38BDF8]" />
              <input
                type="text"
                placeholder="Search colleges by name or code..."
                value={collegeSearch}
                onChange={(e) => setCollegeSearch(e.target.value)}
                className="input-field pl-10 text-xs w-full py-2"
              />
              {collegeSearch && (
                <button onClick={() => setCollegeSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#94A3B8] hover:text-white">✕</button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={fetchColleges}
                className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                title="Refresh list"
              >
                <RefreshCw size={13} className={collegesLoading ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>
          </div>

          {/* Colleges Grid */}
          {collegesLoading ? (
            <div className="p-12 text-center text-xs text-[#94A3B8] flex flex-col items-center gap-2">
              <div className="w-6 h-6 border-2 border-[#38BDF8] border-t-transparent rounded-full animate-spin" />
              <span>Loading registered institutions...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {colleges
                .filter(c => !collegeSearch || c.name.toLowerCase().includes(collegeSearch.toLowerCase()) || c.code.toLowerCase().includes(collegeSearch.toLowerCase()))
                .map((college) => (
                  <div
                    key={college.id}
                    className="dashboard-card p-5 border border-[#1E2E4A] hover:border-[#38BDF8]/60 transition-all flex flex-col justify-between space-y-4 shadow-lg group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center text-xl shrink-0">
                          🏛️
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30">
                            {college.code}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30">
                            {college.type || 'COLLEGE'}
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="text-base font-bold text-white group-hover:text-[#38BDF8] transition-colors line-clamp-1">
                          {college.name}
                        </h3>
                        <p className="text-[11px] text-[#94A3B8] font-mono mt-0.5">
                          ID: {college.id.substring(0, 8)}... &bull; Status: <span className="text-[#10B981] font-semibold">{college.status || 'ACTIVE'}</span>
                        </p>
                      </div>

                      {/* Institution Metrics Matrix */}
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#1B2A44] text-center text-[11px]">
                        <div className="p-2 rounded-lg bg-[#0F172A] border border-[#1E2E4A]">
                          <span className="block text-[#64748B] text-[10px] uppercase font-mono">{college.dept_term || 'Dept'}s</span>
                          <strong className="text-white text-xs">{college.departments_count ?? college.dept_count ?? 0}</strong>
                        </div>
                        <div className="p-2 rounded-lg bg-[#0F172A] border border-[#1E2E4A]">
                          <span className="block text-[#64748B] text-[10px] uppercase font-mono">{college.class_term || 'Class'}es</span>
                          <strong className="text-white text-xs">{college.classes_count ?? college.class_count ?? 0}</strong>
                        </div>
                        <div className="p-2 rounded-lg bg-[#0F172A] border border-[#1E2E4A]">
                          <span className="block text-[#64748B] text-[10px] uppercase font-mono">Sections</span>
                          <strong className="text-white text-xs">{college.sections_count ?? college.section_count ?? 0}</strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-1">
                        <span>🎓 Enrolled Students: <strong className="text-[#38BDF8]">{college.students_count ?? college.student_count ?? 0}</strong></span>
                        <span>👨‍🏫 Faculty: <strong className="text-[#10B981]">{college.teachers_count ?? college.teacher_count ?? 0}</strong></span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#1B2A44]">
                      <button
                        onClick={() => {
                          setAdminTab('institution');
                          fetchInstitutionData();
                        }}
                        className="w-full btn-secondary text-xs py-2 font-bold justify-center gap-1.5 text-[#38BDF8] border-[#38BDF8]/40 hover:border-[#38BDF8]"
                      >
                        <FolderKanban size={13} />
                        Manage Academic Units
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {adminTab === 'users' && (
        /* User Management Section */
        <div className="dashboard-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Users size={18} className="text-[#38BDF8]" />
              User Directory & Access Control
            </h2>

            <div className="flex items-center gap-3">
              {/* Search */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  placeholder="Search name or email..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="input-field pl-9 text-xs py-1.5 w-56"
                />
              </div>

              {/* Role Filter */}
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="input-field text-xs py-1.5 px-3"
              >
                <option value="">All Roles</option>
                <option value="STUDENT">Student</option>
                <option value="TEACHER">Teacher</option>
                <option value="ORG_ADMIN">Org Admin</option>
                <option value="SUPER_ADMIN">Super Admin</option>
              </select>
            </div>
          </div>

          {/* Users Table */}
          <div className="overflow-x-auto rounded-xl border border-[#1B2A44]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B111D] text-[#94A3B8] font-mono uppercase text-[10px] tracking-wider border-b border-[#1B2A44]">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Current Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Registered</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1B2A44] bg-[#0E1626]">
                {users.map(u => {
                  const isSelf = u.id === user?.id;

                  return (
                    <tr key={u.id} className="hover:bg-[#121D32] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{u.name}</div>
                        <div className="text-[11px] text-[#64748B] font-mono">{u.email}</div>
                      </td>

                      <td className="py-3 px-4">
                        <select
                          value={u.role}
                          disabled={isSelf || !isSuperAdmin}
                          onChange={(e) => handleUpdateRole(u.id, e.target.value)}
                          className={`text-xs font-bold py-1 px-2.5 rounded-lg border bg-[#121D32] cursor-pointer ${
                            u.role === 'SUPER_ADMIN' || u.role === 'ADMIN'
                              ? 'text-[#F59E0B] border-[#F59E0B]/40'
                              : u.role === 'TEACHER' || u.role === 'CREATOR'
                              ? 'text-[#8B5CF6] border-[#8B5CF6]/40'
                              : 'text-[#34D399] border-[#34D399]/40'
                          } disabled:opacity-60 disabled:cursor-not-allowed`}
                        >
                          <option value="STUDENT">STUDENT</option>
                          <option value="TEACHER">TEACHER</option>
                          <option value="ORG_ADMIN">ORG_ADMIN</option>
                          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                        </select>
                      </td>

                      <td className="py-3 px-4">
                        {u.is_verified ? (
                          <span className="text-[10px] font-bold text-[#34D399] bg-[#10B981]/15 px-2 py-0.5 rounded-full border border-[#10B981]/30">
                            Verified
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-[#F59E0B] bg-[#F59E0B]/15 px-2 py-0.5 rounded-full border border-[#F59E0B]/30">
                            Pending
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-[#64748B] font-mono">
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {['STUDENT', 'TEACHER'].includes((u.role || '').toUpperCase()) && (
                            <button
                              onClick={() => {
                                setPermModalUser(u);
                                setPermDraft(Array.isArray(u.permissions) ? u.permissions : []);
                              }}
                              className="px-2 py-1 rounded-lg bg-[#121D32] hover:bg-[#38BDF8]/20 text-[#94A3B8] hover:text-[#38BDF8] text-[11px] font-semibold transition-colors"
                              title="Delegate HOD / TA / Proctor permissions"
                            >
                              Permissions
                            </button>
                          )}
                          {!isSelf && isSuperAdmin && (
                            <button
                              onClick={() => handleDeleteUser(u.id, u.email)}
                              className="p-1.5 rounded-lg bg-[#121D32] hover:bg-[#F43F5E]/20 text-[#64748B] hover:text-[#F43F5E] transition-colors"
                              title="Delete user account"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-3">
              <span className="text-xs text-[#64748B] font-mono">
                Total {pagination.total} accounts
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page === 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="btn-secondary text-xs py-1 px-3 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-xs text-[#94A3B8] font-mono">
                  {page} / {pagination.totalPages}
                </span>
                <button
                  disabled={page === pagination.totalPages}
                  onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
                  className="btn-secondary text-xs py-1 px-3 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {adminTab === 'institution' && (
        <div className="space-y-6">
          {/* Institution Header Card */}
          <div className="dashboard-card p-6 border-l-4 border-l-[#F59E0B]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-mono font-bold tracking-wider text-[#F59E0B] uppercase bg-[#F59E0B]/10 px-2 py-0.5 rounded border border-[#F59E0B]/30">
                  Active Organization
                </span>
                <h2 className="text-xl font-bold text-white mt-1">
                  {instStructure.organization?.name || 'Apex Institute of Technology & Management'}
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5 font-mono">
                  Code: <span className="text-[#38BDF8]">{instStructure.organization?.code || 'AITM-DELHI'}</span> &bull; Academic Year: <span className="text-[#34D399]">{instStructure.academicYears[0]?.name || '2025-2026'}</span>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowAddDept(true)}
                  className="btn-secondary text-xs py-1.5 px-3 gap-1 font-bold"
                >
                  <Plus size={14} /> Dept
                </button>
                <button
                  onClick={() => setShowAddClass(true)}
                  className="btn-secondary text-xs py-1.5 px-3 gap-1 font-bold"
                >
                  <Plus size={14} /> Class
                </button>
                <button
                  onClick={() => setShowAddSection(true)}
                  className="btn-secondary text-xs py-1.5 px-3 gap-1 font-bold"
                >
                  <Plus size={14} /> Section
                </button>
                <button
                  onClick={() => setShowAddSubject(true)}
                  className="btn-secondary text-xs py-1.5 px-3 gap-1 font-bold"
                >
                  <Plus size={14} /> Subject
                </button>
              </div>
            </div>

            {/* Academic Structure Breakdown Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
              <div className="p-4 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#94A3B8] font-bold">Departments</span>
                  <FolderPlus size={16} className="text-[#38BDF8]" />
                </div>
                <div className="text-2xl font-black text-white font-mono mt-1">
                  {instStructure.departments.length}
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 truncate">
                  {instStructure.departments.map(d => d.code).join(', ') || 'None'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#94A3B8] font-bold">Classes / Grades</span>
                  <GraduationCap size={16} className="text-[#8B5CF6]" />
                </div>
                <div className="text-2xl font-black text-white font-mono mt-1">
                  {instStructure.classes.length}
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 truncate">
                  {instStructure.classes.map(c => c.code).join(', ') || 'None'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#94A3B8] font-bold">Sections</span>
                  <Layers size={16} className="text-[#34D399]" />
                </div>
                <div className="text-2xl font-black text-white font-mono mt-1">
                  {instStructure.sections.length}
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 truncate">
                  {instStructure.sections.map(s => s.name).join(', ') || 'None'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#94A3B8] font-bold">Curriculum Subjects</span>
                  <BookOpen size={16} className="text-[#F59E0B]" />
                </div>
                <div className="text-2xl font-black text-white font-mono mt-1">
                  {instStructure.subjects.length}
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 truncate">
                  {instStructure.subjects.map(s => s.code).join(', ') || 'None'}
                </div>
              </div>
            </div>
          </div>

          {/* Enrolled Students Cohort Management */}
          <div className="dashboard-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <GraduationCap size={18} className="text-[#34D399]" />
                  Enrolled Students & Cohort Allocations
                </h3>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Manage student section allocations with immutable historical assignment snapshots.
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-[#64748B] bg-[#121D32] px-3 py-1 rounded-full border border-[#1B2A44]">
                {enrolledStudents.length} Students Enrolled
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#1B2A44]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B111D] text-[#94A3B8] font-mono uppercase text-[10px] tracking-wider border-b border-[#1B2A44]">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Roll Number</th>
                    <th className="py-3 px-4">Department & Class</th>
                    <th className="py-3 px-4">Current Section</th>
                    <th className="py-3 px-4 text-right">Cohort Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1B2A44] bg-[#0E1626]">
                  {enrolledStudents.map(st => (
                    <tr key={st.id} className="hover:bg-[#121D32] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{st.name}</div>
                        <div className="text-[11px] text-[#64748B] font-mono">{st.email}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#38BDF8]">
                        {st.roll_number || 'N/A'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-white font-medium">{st.class_name || 'Class'}</div>
                        <div className="text-[11px] text-[#64748B]">{st.department_name || 'Dept'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-[11px] font-bold font-mono text-[#34D399] bg-[#10B981]/15 px-2.5 py-1 rounded-md border border-[#10B981]/30">
                          {st.section_name || 'Unassigned'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => {
                            setTransferModalStudent(st);
                            setTargetSectionId('');
                          }}
                          className="btn-secondary text-[11px] py-1 px-2.5 font-bold gap-1 inline-flex items-center text-[#F59E0B] hover:text-white"
                        >
                          <ArrowRightLeft size={12} /> Transfer Section
                        </button>
                      </td>
                    </tr>
                  ))}
                  {enrolledStudents.length === 0 && (
                    <tr>
                      <td colSpan="5" className="py-8 text-center text-[#64748B]">
                        No students enrolled in this organization yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Teacher Teaching Allocations */}
          <div className="dashboard-card p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <BookOpen size={18} className="text-[#8B5CF6]" />
              Authorized Teacher Allocations
            </h3>
            <p className="text-xs text-[#94A3B8]">
              Teachers can only author and publish assessments to the sections and subjects assigned here.
            </p>

            <div className="overflow-x-auto rounded-xl border border-[#1B2A44]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B111D] text-[#94A3B8] font-mono uppercase text-[10px] tracking-wider border-b border-[#1B2A44]">
                  <tr>
                    <th className="py-3 px-4">Teacher</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Authorized Section</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1B2A44] bg-[#0E1626]">
                  {teacherAllocations.map(al => (
                    <tr key={al.id} className="hover:bg-[#121D32] transition-colors">
                      <td className="py-3 px-4 font-bold text-white">
                        {al.teacher_name}
                      </td>
                      <td className="py-3 px-4 text-[#94A3B8]">
                        {al.department_name}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-[#38BDF8]">{al.subject_name}</span>
                        <span className="text-[10px] text-[#64748B] ml-1 font-mono">({al.subject_code})</span>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#34D399]">
                        {al.section_name} ({al.class_name})
                      </td>
                    </tr>
                  ))}
                  {teacherAllocations.length === 0 && (
                    <tr>
                      <td colSpan="4" className="py-8 text-center text-[#64748B]">
                        No teacher allocations found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* APPROVALS GATE TAB */}
      {adminTab === 'approvals' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Header Banner */}
          <div className="dashboard-card p-6 bg-gradient-to-r from-[#0E1B2E] via-[#0E1626] to-[#0A1220] border border-[#10B981]/30">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <ShieldCheck size={22} className="text-[#34D399]" />
                  Institutional Security Approvals Gate
                </h2>
                <p className="text-xs text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
                  For platform safety and institutional integrity, new teacher registrations and student section enrollments require administrative verification before permissions or scoped assessments become accessible.
                </p>
              </div>

              <button
                onClick={fetchPendingApprovals}
                disabled={approvalsLoading}
                className="btn-secondary text-xs py-2 px-3 self-start md:self-auto flex items-center gap-2"
              >
                <RefreshCw size={13} className={approvalsLoading ? 'animate-spin' : ''} />
                Refresh Requests
              </button>
            </div>

            {/* Approval Sub-Tabs */}
            <div className="flex items-center gap-3 mt-6 pt-4 border-t border-[#1B2A44]">
              <button
                onClick={() => setApprovalsSubTab('teachers')}
                className={`px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 ${
                  approvalsSubTab === 'teachers'
                    ? 'bg-[#8B5CF6]/20 text-[#A78BFA] border border-[#8B5CF6]/40'
                    : 'bg-[#121D32] text-[#94A3B8] hover:text-white border border-transparent'
                }`}
              >
                <FolderKanban size={15} />
                Teacher Registrations
                {pendingTeachers.length > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-[#8B5CF6] text-white">
                    {pendingTeachers.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setApprovalsSubTab('enrollments')}
                className={`px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 ${
                  approvalsSubTab === 'enrollments'
                    ? 'bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/40'
                    : 'bg-[#121D32] text-[#94A3B8] hover:text-white border border-transparent'
                }`}
              >
                <GraduationCap size={15} />
                Student Section Enrollments
                {pendingEnrollments.length > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-[#10B981] text-white">
                    {pendingEnrollments.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setApprovalsSubTab('transfers')}
                className={`px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 ${
                  approvalsSubTab === 'transfers'
                    ? 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40'
                    : 'bg-[#121D32] text-[#94A3B8] hover:text-white border border-transparent'
                }`}
              >
                <ArrowRightLeft size={15} />
                Faculty Transfers
                {teacherTransfers.filter(t => t.status === 'PENDING').length > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-[#38BDF8] text-black">
                    {teacherTransfers.filter(t => t.status === 'PENDING').length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* SUB-PANEL 1: PENDING TEACHERS */}
          {approvalsSubTab === 'teachers' && (
            <div className="dashboard-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FolderKanban size={16} className="text-[#8B5CF6]" />
                  Awaiting Teacher Verification ({pendingTeachers.length})
                </h3>
                <span className="text-xs text-[#94A3B8]">
                  Teachers must be approved to publish assignments or launch live games
                </span>
              </div>

              {pendingTeachers.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-full bg-[#10B981]/10 text-[#34D399] flex items-center justify-center">
                    <CheckCircle2 size={24} />
                  </div>
                  <p className="text-sm font-bold text-white">No Pending Teachers</p>
                  <p className="text-xs text-[#64748B]">All registered instructors have been approved or reviewed.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#1B2A44] text-[#64748B] uppercase tracking-wider text-[10px]">
                        <th className="py-3 px-4">Instructor Name</th>
                        <th className="py-3 px-4">Email</th>
                        <th className="py-3 px-4">Registered At</th>
                        <th className="py-3 px-4">Verification Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1B2A44]">
                      {pendingTeachers.map((t) => (
                        <tr key={t.id} className="hover:bg-[#121E36]/40 transition-colors">
                          <td className="py-3 px-4 font-bold text-white flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-[#8B5CF6]/20 border border-[#8B5CF6]/30 flex items-center justify-center text-[#A78BFA] font-bold">
                              {t.name?.charAt(0) || 'T'}
                            </div>
                            {t.name}
                          </td>
                          <td className="py-3 px-4 text-[#94A3B8] font-mono">{t.email}</td>
                          <td className="py-3 px-4 text-[#64748B]">
                            {new Date(t.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2.5 py-1 text-[10px] font-bold rounded-full bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30 flex items-center gap-1.5 w-fit">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] animate-pulse" />
                              AWAITING APPROVAL
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-2">
                            <button
                              onClick={() => handleRejectTeacher(t.id, t.name)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#F43F5E] bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/30 transition-all"
                            >
                              Decline
                            </button>
                            <button
                              onClick={() => handleApproveTeacher(t.id, t.name)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#10B981] bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 transition-all shadow-sm shadow-[#10B981]/10"
                            >
                              Approve Teacher
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SUB-PANEL 2: PENDING STUDENT ENROLLMENTS */}
          {approvalsSubTab === 'enrollments' && (
            <div className="dashboard-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <GraduationCap size={16} className="text-[#34D399]" />
                  Student Section Enrollment Requests ({pendingEnrollments.length})
                </h3>
                <span className="text-xs text-[#94A3B8]">
                  Both Organization Admins and Assigned Teachers can approve section students
                </span>
              </div>

              {pendingEnrollments.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-full bg-[#10B981]/10 text-[#34D399] flex items-center justify-center">
                    <CheckCircle2 size={24} />
                  </div>
                  <p className="text-sm font-bold text-white">No Pending Enrollment Requests</p>
                  <p className="text-xs text-[#64748B]">All student applicants have been processed.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#1B2A44] text-[#64748B] uppercase tracking-wider text-[10px]">
                        <th className="py-3 px-4">Student</th>
                        <th className="py-3 px-4">Target Section &amp; Class</th>
                        <th className="py-3 px-4">Department</th>
                        <th className="py-3 px-4">Requested At</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1B2A44]">
                      {pendingEnrollments.map((e) => (
                        <tr key={e.id} className="hover:bg-[#121E36]/40 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-white">{e.student_name}</p>
                            <p className="text-[11px] text-[#64748B] font-mono">{e.student_email}</p>
                            {e.roll_number && (
                              <span className="text-[10px] text-[#38BDF8]">Roll: {e.roll_number}</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-[#34D399]">{e.section_name}</p>
                            <p className="text-[11px] text-[#94A3B8]">{e.class_name} ({e.academic_year_name})</p>
                          </td>
                          <td className="py-3 px-4 text-[#94A3B8]">{e.department_name}</td>
                          <td className="py-3 px-4 text-[#64748B]">
                            {new Date(e.enrolled_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4 text-right space-x-2">
                            <button
                              onClick={() => handleRejectEnrollment(e.id, e.student_name)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#F43F5E] bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/30 transition-all"
                            >
                              Decline
                            </button>
                            <button
                              onClick={() => handleApproveEnrollment(e.id, e.student_name)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#10B981] bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 transition-all shadow-sm shadow-[#10B981]/10"
                            >
                              Approve Enrollment
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SUB-PANEL 3: FACULTY TRANSFERS */}
          {approvalsSubTab === 'transfers' && (
            <div className="dashboard-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ArrowRightLeft size={16} className="text-[#38BDF8]" />
                  Faculty Institutional Transfer Requests ({teacherTransfers.length})
                </h3>
                <span className="text-xs text-[#94A3B8]">
                  Review faculty transfer requests between registered colleges and departments
                </span>
              </div>

              {teacherTransfers.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-full bg-[#38BDF8]/10 text-[#38BDF8] flex items-center justify-center">
                    <CheckCircle2 size={24} />
                  </div>
                  <p className="text-sm font-bold text-white">No Transfer Requests</p>
                  <p className="text-xs text-[#64748B]">All faculty campus transfers are up to date.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#1B2A44] text-[#64748B] uppercase tracking-wider text-[10px]">
                        <th className="py-3 px-4">Instructor</th>
                        <th className="py-3 px-4">Current Institution</th>
                        <th className="py-3 px-4">Target Campus &amp; Dept</th>
                        <th className="py-3 px-4">Justification &amp; Notes</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1B2A44]">
                      {teacherTransfers.map((t) => (
                        <tr key={t.id} className="hover:bg-[#121E36]/40 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-white">{t.teacher_name}</p>
                            <p className="text-[11px] text-[#64748B] font-mono">{t.teacher_email}</p>
                            {t.current_teacher_id && (
                              <span className="text-[10px] text-[#A78BFA] font-mono">ID: {t.current_teacher_id}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[#94A3B8]">
                            <p className="font-semibold text-white">{t.from_organization_name || 'Apex Institute of Technology & Management'}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-[#38BDF8]">{t.to_organization_name}</p>
                            {t.to_department_name && (
                              <p className="text-[11px] text-[#A78BFA]">{t.to_department_name}</p>
                            )}
                            {t.new_teacher_id && (
                              <p className="text-[10px] text-[#94A3B8] font-mono">New ID: {t.new_teacher_id}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[#CBD5E1] max-w-xs">
                            <p className="truncate text-xs">{t.reason || 'No justification attached'}</p>
                            <span className="text-[10px] text-[#64748B]">
                              {new Date(t.created_at).toLocaleDateString()}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              t.status === 'PENDING'
                                ? 'bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30'
                                : t.status === 'APPROVED'
                                ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30'
                                : 'bg-[#F43F5E]/15 text-[#F43F5E] border border-[#F43F5E]/30'
                            }`}>
                              {t.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-2">
                            {t.status === 'PENDING' ? (
                              <>
                                <button
                                  onClick={() => handleRejectTransfer(t.id, t.teacher_name)}
                                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#F43F5E] bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/30 transition-all"
                                >
                                  Decline
                                </button>
                                <button
                                  onClick={() => handleApproveTransfer(t.id, t.teacher_name, t.to_organization_name)}
                                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#38BDF8] bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/40 transition-all shadow-sm shadow-[#38BDF8]/10"
                                >
                                  Approve Transfer
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-[#64748B]">
                                Reviewed {t.reviewer_name ? `by ${t.reviewer_name}` : ''}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* Transfer Section Modal */}
      {transferModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-[#0E1626] border border-[#1B2A44] rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ArrowRightLeft size={18} className="text-[#F59E0B]" />
                Transfer Student Section
              </h3>
              <button
                onClick={() => setTransferModalStudent(null)}
                className="text-[#64748B] hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 bg-[#0B111D] rounded-xl border border-[#1B2A44] text-xs space-y-1">
              <p className="text-white font-bold">{transferModalStudent.name}</p>
              <p className="text-[#64748B] font-mono">{transferModalStudent.email}</p>
              <p className="text-[#38BDF8] text-[11px] pt-1">
                Current Section: <span className="font-bold">{transferModalStudent.section_name}</span>
              </p>
            </div>

            <form onSubmit={handleTransferStudent} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1.5 uppercase font-mono">
                  Select New Target Section
                </label>
                <select
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  required
                  className="input-field text-xs py-2 w-full"
                >
                  <option value="">-- Choose New Section --</option>
                  {instStructure.sections
                    .filter(s => s.id !== transferModalStudent.section_id)
                    .map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.class_name} - {s.academic_year_name})
                      </option>
                    ))}
                </select>
              </div>

              <div className="p-3 rounded-lg bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-[#38BDF8] text-[11px]">
                <p className="font-bold mb-0.5">Immutable Historical Snapshot:</p>
                <p>Transferring the student will associate them with the new section for future assessments. All historical assignments, test attempts, and scores in their prior section remain preserved.</p>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalStudent(null)}
                  className="btn-secondary text-xs py-2 px-4"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!targetSectionId}
                  className="btn-primary text-xs py-2 px-5 font-bold disabled:opacity-50"
                >
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Department Modal */}
      {showAddDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0E1626] border border-[#1B2A44] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <h3 className="text-base font-bold text-white">Create Department</h3>
              <button onClick={() => setShowAddDept(false)} className="text-[#64748B] hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateDept} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Department Name</label>
                <input
                  type="text"
                  required
                  value={deptForm.name}
                  onChange={e => setDeptForm({ ...deptForm, name: e.target.value })}
                  placeholder="e.g. Total Quality Management"
                  className="input-field text-xs py-2 w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Code</label>
                <input
                  type="text"
                  required
                  value={deptForm.code}
                  onChange={e => setDeptForm({ ...deptForm, code: e.target.value })}
                  placeholder="e.g. TQM"
                  className="input-field text-xs py-2 w-full"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowAddDept(false)} className="btn-secondary text-xs py-2 px-4">Cancel</button>
                <button type="submit" className="btn-primary text-xs py-2 px-5 font-bold">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Class Modal */}
      {showAddClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0E1626] border border-[#1B2A44] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <h3 className="text-base font-bold text-white">Create Class / Program</h3>
              <button onClick={() => setShowAddClass(false)} className="text-[#64748B] hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateClass} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Department</label>
                <select
                  required
                  value={classForm.department_id}
                  onChange={e => setClassForm({ ...classForm, department_id: e.target.value })}
                  className="input-field text-xs py-2 w-full"
                >
                  <option value="">-- Select Department --</option>
                  {instStructure.departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Class / Program Name</label>
                <input
                  type="text"
                  required
                  value={classForm.name}
                  onChange={e => setClassForm({ ...classForm, name: e.target.value })}
                  placeholder="e.g. B.Tech Operations"
                  className="input-field text-xs py-2 w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Code</label>
                <input
                  type="text"
                  required
                  value={classForm.code}
                  onChange={e => setClassForm({ ...classForm, code: e.target.value })}
                  placeholder="e.g. BTECH-OPS"
                  className="input-field text-xs py-2 w-full"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowAddClass(false)} className="btn-secondary text-xs py-2 px-4">Cancel</button>
                <button type="submit" className="btn-primary text-xs py-2 px-5 font-bold">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Section Modal */}
      {showAddSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0E1626] border border-[#1B2A44] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <h3 className="text-base font-bold text-white">Create Section</h3>
              <button onClick={() => setShowAddSection(false)} className="text-[#64748B] hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateSection} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Class / Program</label>
                <select
                  required
                  value={sectionForm.class_id}
                  onChange={e => setSectionForm({ ...sectionForm, class_id: e.target.value })}
                  className="input-field text-xs py-2 w-full"
                >
                  <option value="">-- Select Class --</option>
                  {instStructure.classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Academic Year</label>
                <select
                  required
                  value={sectionForm.academic_year_id}
                  onChange={e => setSectionForm({ ...sectionForm, academic_year_id: e.target.value })}
                  className="input-field text-xs py-2 w-full"
                >
                  <option value="">-- Select Academic Year --</option>
                  {instStructure.academicYears.map(y => (
                    <option key={y.id} value={y.id}>{y.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Semester</label>
                <select
                  required
                  value={sectionForm.semester}
                  onChange={e => setSectionForm({ ...sectionForm, semester: parseInt(e.target.value, 10) })}
                  className="input-field text-xs py-2 w-full"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map(s => (
                    <option key={s} value={s}>Semester {s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Section Name</label>
                <input
                  type="text"
                  required
                  value={sectionForm.name}
                  onChange={e => setSectionForm({ ...sectionForm, name: e.target.value })}
                  placeholder="e.g. Section C"
                  className="input-field text-xs py-2 w-full"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowAddSection(false)} className="btn-secondary text-xs py-2 px-4">Cancel</button>
                <button type="submit" className="btn-primary text-xs py-2 px-5 font-bold">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      
      {/* Super Admin Register New College Modal */}
      {showAddCollegeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#0E1626] border border-[#1B2A44] rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Building size={18} className="text-[#38BDF8]" />
                Register New College / University
              </h3>
              <button onClick={() => setShowAddCollegeModal(false)} className="text-[#64748B] hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateCollege} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1 font-mono uppercase">
                  College / Institution Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Indian Institute of Technology (IIT) Delhi"
                  value={collegeForm.name}
                  onChange={(e) => setCollegeForm({ ...collegeForm, name: e.target.value })}
                  className="input-field text-xs py-2 w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#94A3B8] mb-1 font-mono uppercase">
                    Institution Code / Acronym *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. IITD"
                    value={collegeForm.code}
                    onChange={(e) => setCollegeForm({ ...collegeForm, code: e.target.value.toUpperCase() })}
                    className="input-field text-xs py-2 w-full font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#94A3B8] mb-1 font-mono uppercase">
                    Institution Type *
                  </label>
                  <select
                    value={collegeForm.type}
                    onChange={(e) => setCollegeForm({ ...collegeForm, type: e.target.value })}
                    className="input-field text-xs py-2 w-full"
                  >
                    <option value="COLLEGE">College (Undergraduate/PG)</option>
                    <option value="UNIVERSITY">University / Campus</option>
                    <option value="INSTITUTE">Autonomous Institute</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#94A3B8] mb-1 font-mono uppercase">
                    Department Naming Term
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Department / School"
                    value={collegeForm.dept_term}
                    onChange={(e) => setCollegeForm({ ...collegeForm, dept_term: e.target.value })}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#94A3B8] mb-1 font-mono uppercase">
                    Class / Branch Naming Term
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Degree / Program / Course"
                    value={collegeForm.class_term}
                    onChange={(e) => setCollegeForm({ ...collegeForm, class_term: e.target.value })}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/25 text-[11px] text-[#94A3B8] space-y-1">
                <p className="font-semibold text-[#38BDF8] flex items-center gap-1">
                  <CheckCircle2 size={13} />
                  Automatic Multi-Campus Provisioning
                </p>
                <p>
                  Registering this college will automatically provision academic year 2026-2027 and allow assigning department heads, faculty, and student cohorts.
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCollegeModal(false)}
                  className="btn-secondary text-xs py-2 px-4"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-emerald-primary text-xs py-2 px-5 font-bold"
                >
                  Register College
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Subject Modal */}
      {showAddSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0E1626] border border-[#1B2A44] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <h3 className="text-base font-bold text-white">Create Subject</h3>
              <button onClick={() => setShowAddSubject(false)} className="text-[#64748B] hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateSubject} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Department</label>
                <select
                  required
                  value={subjectForm.department_id}
                  onChange={e => setSubjectForm({ ...subjectForm, department_id: e.target.value })}
                  className="input-field text-xs py-2 w-full"
                >
                  <option value="">-- Select Department --</option>
                  {instStructure.departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Subject Name</label>
                <input
                  type="text"
                  required
                  value={subjectForm.name}
                  onChange={e => setSubjectForm({ ...subjectForm, name: e.target.value })}
                  placeholder="e.g. Six Sigma & Lean"
                  className="input-field text-xs py-2 w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#94A3B8] mb-1">Subject Code</label>
                <input
                  type="text"
                  required
                  value={subjectForm.code}
                  onChange={e => setSubjectForm({ ...subjectForm, code: e.target.value })}
                  placeholder="e.g. TQM-401"
                  className="input-field text-xs py-2 w-full"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowAddSubject(false)} className="btn-secondary text-xs py-2 px-4">Cancel</button>
                <button type="submit" className="btn-primary text-xs py-2 px-5 font-bold">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELEGATED PERMISSIONS MODAL */}
      {permModalUser && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#0E1626] border border-[#1B2A44] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Delegate Capabilities</h3>
                <p className="text-xs text-[#94A3B8]">{permModalUser.name} ({permModalUser.role})</p>
              </div>
              <button onClick={() => setPermModalUser(null)} className="text-[#64748B] hover:text-white">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {DELEGATABLE_PERMS.map(p => {
                const checked = permDraft.includes(p.key);
                return (
                  <label key={p.key} className="flex items-center gap-2.5 p-2 rounded-lg bg-[#0B111D] border border-[#1B2A44] cursor-pointer text-xs text-white">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setPermDraft(prev => e.target.checked ? [...prev, p.key] : prev.filter(x => x !== p.key));
                      }}
                      className="rounded bg-[#121D32]"
                    />
                    <span>{p.label}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPermModalUser(null)} className="btn-secondary text-xs py-2 px-4">Cancel</button>
              <button type="button" disabled={permSaving} onClick={handleSavePermissions} className="btn-emerald-primary text-xs py-2 px-4 font-bold">
                {permSaving ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}