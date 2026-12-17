import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  User, 
  Shield, 
  Calendar, 
  Key, 
  CheckCircle2, 
  AlertCircle, 
  Eye, 
  EyeOff, 
  Camera, 
  Upload, 
  Image as ImageIcon,
  GraduationCap,
  FolderKanban,
  Building2,
  ArrowRightLeft,
  X,
  Send
} from 'lucide-react';
import PasswordStrengthMeter from '../components/PasswordStrengthMeter';
import SearchableSelect from '../components/SearchableSelect';

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80'
];

export default function ProfileView({ initialSection = 'identity' }) {
  const { user, accessToken, setUser } = useAuth();
  
  const fileInputRef = useRef(null);
  const passwordSectionRef = useRef(null);
  const [institutionalProfile, setInstitutionalProfile] = useState(null);
  const [consentRequests, setConsentRequests] = useState([]);
  const [name, setName] = useState(user?.name || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [teacherId, setTeacherId] = useState(user?.teacherId || '');
  const [studentId, setStudentId] = useState(user?.studentId || '');
  
  const [nameError, setNameError] = useState('');
  const [profileMsg, setProfileMsg] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordMsg, setPasswordMsg] = useState(null);
  const [passwordLoading, setPasswordLoading] = useState(false);

  const role = (user?.role || '').toUpperCase();
  const isTeacher = role === 'TEACHER' || role === 'CREATOR';
  const isStudent = role === 'STUDENT' || role === 'LEARNER';

  // Teacher Institutional Affiliation & Transfer State
  const [currentOrgName, setCurrentOrgName] = useState('');
  const [transfersList, setTransfersList] = useState([]);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferColleges, setTransferColleges] = useState([]);
  const [targetCollegeId, setTargetCollegeId] = useState('');
  const [targetDepartments, setTargetDepartments] = useState([]);
  const [targetDeptId, setTargetDeptId] = useState('');
  const [newFacultyId, setNewFacultyId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [transferSuccess, setTransferSuccess] = useState('');

  const loadTeacherTransfers = async () => {
    try {
      const res = await fetch('/api/v1/institutions/teachers/my-transfers', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success && data.data?.transfers) {
        setTransfersList(data.data.transfers);
      }
    } catch (err) {
      console.error('Failed to load teacher transfers:', err);
    }
  };

  const loadCollegesForTransfer = async () => {
    try {
      const res = await fetch('/api/v1/institutions/colleges');
      const data = await res.json();
      if (data.success && data.data?.colleges) {
        setTransferColleges(data.data.colleges);
        if (user?.organizationId) {
          const match = data.data.colleges.find(c => c.id === user.organizationId);
          if (match) setCurrentOrgName(match.name);
        }
      }
    } catch (err) {
      console.error('Failed to load colleges for transfer:', err);
    }
  };

  useEffect(() => {
    if (!accessToken) return;
    fetch('/api/v1/users/profile', {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data?.profile) {
          setInstitutionalProfile(d.data.profile);
        }
      })
      .catch(() => {});
    fetch('/api/v1/super-admin/my-impersonation-requests', {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) setConsentRequests(d.data.requests || []);
      })
      .catch(() => {});
  }, [accessToken]);

  useEffect(() => {
    if (initialSection === 'password' && passwordSectionRef.current) {
      passwordSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [initialSection]);

  useEffect(() => {
    if (user && isTeacher) {
      loadTeacherTransfers();
      loadCollegesForTransfer();
    }
  }, [user, isTeacher]);

  const handleTargetCollegeChange = async (collegeId) => {
    setTargetCollegeId(collegeId);
    setTargetDeptId('');
    setTargetDepartments([]);
    if (!collegeId) return;

    try {
      const res = await fetch(`/api/v1/institutions/colleges/${collegeId}/structure`);
      const data = await res.json();
      if (data.success && data.data?.departments) {
        setTargetDepartments(data.data.departments);
      }
    } catch (err) {
      console.error('Failed to load target departments:', err);
    }
  };

  const handleOpenTransferModal = () => {
    setTargetCollegeId('');
    setTargetDeptId('');
    setTargetDepartments([]);
    setNewFacultyId(user?.teacherId || '');
    setTransferReason('');
    setTransferError('');
    setTransferSuccess('');
    setShowTransferModal(true);
  };

  const handleSubmitTransfer = async (e) => {
    e.preventDefault();
    setTransferError('');
    setTransferSuccess('');

    if (!targetCollegeId) {
      setTransferError('Please select the target institution / college.');
      return;
    }

    setTransferSubmitting(true);

    try {
      const payload = {
        toOrganizationId: targetCollegeId,
        toDepartmentId: targetDeptId || null,
        newTeacherId: newFacultyId.trim() || null,
        reason: transferReason.trim() || null
      };

      const res = await fetch('/api/v1/institutions/teachers/request-transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (data.success) {
        setTransferSuccess(data.data?.message || 'Transfer request submitted successfully.');
        setTimeout(() => {
          setShowTransferModal(false);
          setTransferSuccess('');
        }, 1500);
        loadTeacherTransfers();
      } else {
        setTransferError(data.error?.message || 'Failed to submit transfer request.');
      }
    } catch (err) {
      setTransferError('Network error: Unable to contact server.');
    } finally {
      setTransferSubmitting(false);
    }
  };

  useEffect(() => {
    if (user) {
      if (user.name) setName(user.name);
      if (user.avatarUrl) setAvatarUrl(user.avatarUrl);
      if (user.teacherId) setTeacherId(user.teacherId);
      if (user.studentId) setStudentId(user.studentId);
    }
  }, [user]);

  // Handle local image file upload
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setProfileMsg({ type: 'error', text: 'Image size should be less than 2MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const result = uploadEvent.target?.result;
      if (result) {
        setAvatarUrl(result);
        setProfileMsg({ type: 'info', text: 'Photo selected! Click "Save Profile Changes" below to apply.' });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setNameError('');
    setProfileMsg(null);

    if (!name.trim()) {
      setNameError('Full name is required.');
      return;
    }

    setProfileLoading(true);

    try {
      const res = await fetch('/api/v1/users/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ 
          name: name.trim(),
          avatarUrl: avatarUrl ? avatarUrl.trim() : null,
          teacherId: isTeacher ? (teacherId ? teacherId.trim() : null) : undefined,
          studentId: isStudent ? (studentId ? studentId.trim() : null) : undefined
        })
      });
      const data = await res.json();
      if (data.success) {
        setUser(data.data.profile);
        setProfileMsg({ type: 'success', text: 'Profile information updated successfully!' });
      } else {
        setProfileMsg({ type: 'error', text: data.error?.message || 'Update failed' });
      }
    } catch {
      setProfileMsg({ type: 'error', text: 'Network communication failure' });
    } finally {
      setProfileLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg(null);
    const errs = {};

    if (!currentPassword) {
      errs.currentPassword = 'Current password is required.';
    }
    if (!newPassword) {
      errs.newPassword = 'New password is required.';
    } else if (newPassword.length < 8) {
      errs.newPassword = 'New password must be at least 8 characters long.';
    }
    if (!newPasswordConfirmation) {
      errs.newPasswordConfirmation = 'Please confirm your new password.';
    } else if (newPassword !== newPasswordConfirmation) {
      errs.newPasswordConfirmation = 'New passwords do not match.';
    }

    setPasswordErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setPasswordLoading(true);

    try {
      const res = await fetch('/api/v1/users/change-password', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ currentPassword, newPassword, newPasswordConfirmation })
      });
      const data = await res.json();

      if (data.success) {
        setPasswordMsg({ type: 'success', text: data.data.message });
        setCurrentPassword('');
        setNewPassword('');
        setNewPasswordConfirmation('');
      } else {
        setPasswordMsg({ type: 'error', text: data.error?.message || 'Password update failed' });
      }
    } catch {
      setPasswordMsg({ type: 'error', text: 'Network communication failure' });
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      
      {/* Header */}
      <div className="pb-4 border-b border-[#1E293B]">
        <h1 className="text-2xl font-black text-white tracking-wide">
          Account Profile &amp; Settings
        </h1>
        <p className="text-xs text-[#94A3B8] mt-1 font-medium">
          Manage your personal details, profile photo, verified IDs, and credentials.
        </p>
      </div>

      {/* Account Overview Cards (Clean Glassmorphism) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-[#0D1524]/80 border border-white/[0.08] backdrop-blur-md shadow-sm space-y-1">
          <p className="text-[10px] uppercase font-bold text-[#64748B]">Assigned Role</p>
          <p className="text-lg font-extrabold text-white flex items-center gap-2">
            <Shield size={18} className="text-[#34D399]" />
            {user?.role}
          </p>
          <span className="text-[10px] text-[#94A3B8]">Strictly isolated by RBAC</span>
        </div>

        <div className="p-4 rounded-2xl bg-[#0D1524]/80 border border-white/[0.08] backdrop-blur-md shadow-sm space-y-1">
          <p className="text-[10px] uppercase font-bold text-[#64748B]">Email Status</p>
          <p className="text-lg font-extrabold text-white flex items-center gap-2">
            <CheckCircle2 size={18} className={user?.isVerified ? "text-[#34D399]" : "text-[#F59E0B]"} />
            {user?.isVerified ? 'Verified' : 'Direct Login Active'}
          </p>
          <span className="text-[10px] text-[#94A3B8] truncate block">{user?.email}</span>
        </div>

        <div className="p-4 rounded-2xl bg-[#0D1524]/80 border border-white/[0.08] backdrop-blur-md shadow-sm space-y-1">
          <p className="text-[10px] uppercase font-bold text-[#64748B]">
            {isTeacher ? 'Faculty Identifier' : isStudent ? 'Student ID' : 'Affiliation'}
          </p>
          <p className="text-lg font-extrabold text-white flex items-center gap-2 font-mono">
            {isTeacher ? <FolderKanban size={18} className="text-[#A78BFA]" /> : <GraduationCap size={18} className="text-[#38BDF8]" />}
            {isTeacher ? (user?.teacherId || 'Not Set') : isStudent ? (user?.studentId || 'Not Set') : 'Platform Staff'}
          </p>
          <span className="text-[10px] text-[#94A3B8]">Institutional Record</span>
        </div>
      </div>

      {/* User-Consent Assisted Access Requests */}
      {consentRequests.length > 0 && (
        <div className="p-5 rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 space-y-3">
          <h3 className="text-sm font-bold text-[#FBBF24]">Assisted Access Consent Requests</h3>
          {consentRequests.map(cr => (
            <div key={cr.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-white">{cr.admin_name} ({cr.admin_email}) requested assisted access</div>
                <div className="text-[#94A3B8]">Reason: {cr.reason} &bull; Status: {cr.status}</div>
              </div>
              {cr.status === 'PENDING' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/v1/super-admin/impersonation/${cr.id}/respond`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ decision: 'APPROVED' })
                      });
                      if (res.ok) setConsentRequests(prev => prev.map(x => x.id === cr.id ? { ...x, status: 'APPROVED' } : x));
                    }}
                    className="px-3 py-1 rounded-lg bg-[#10B981]/15 text-[#34D399] font-bold"
                  >
                    Approve Consent
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/v1/super-admin/impersonation/${cr.id}/respond`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ decision: 'REJECTED' })
                      });
                      if (res.ok) setConsentRequests(prev => prev.map(x => x.id === cr.id ? { ...x, status: 'REJECTED' } : x));
                    }}
                    className="px-3 py-1 rounded-lg bg-[#F43F5E]/15 text-[#F43F5E] font-bold"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Role-Specific Verified Institutional Identity */}
      {institutionalProfile && (
        <div className="p-6 rounded-2xl bg-[#0D1524]/80 border border-[#1E2D4A] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1E293B]">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Building2 size={16} className="text-[#38BDF8]" />
              Verified Institutional Identity
            </h3>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
              institutionalProfile.approvalStatus === 'APPROVED'
                ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30'
                : 'bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30'
            }`}>
              Account Status: {institutionalProfile.approvalStatus || 'APPROVED'}
            </span>
          </div>

          {isStudent && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">College / Institution</span>
                <span className="font-bold text-white mt-0.5 block">{institutionalProfile.organizationName || 'Unassigned'}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Department</span>
                <span className="font-bold text-white mt-0.5 block">{institutionalProfile.departmentName || 'Unassigned'}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Degree / Programme</span>
                <span className="font-bold text-white mt-0.5 block">
                  {[institutionalProfile.degree, institutionalProfile.enrollment?.class_name].filter(Boolean).join(' • ') || 'Not Assigned'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Stream / Specialization</span>
                <span className="font-bold text-white mt-0.5 block">{institutionalProfile.stream || 'General'}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Academic Year &amp; Semester</span>
                <span className="font-bold text-white mt-0.5 block">
                  {institutionalProfile.enrollment?.academic_year_name || 'Current'} {institutionalProfile.enrollment?.semester ? `• Sem ${institutionalProfile.enrollment.semester}` : ''}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Section / Class</span>
                <span className="font-bold text-[#34D399] mt-0.5 block">{institutionalProfile.enrollment?.section_name || 'Unassigned'}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Batch / Admission Year</span>
                <span className="font-bold text-white mt-0.5 block">
                  {institutionalProfile.batch || institutionalProfile.admissionYear || '—'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Enrollment / Roll No.</span>
                <span className="font-bold font-mono text-[#38BDF8] mt-0.5 block">{institutionalProfile.studentId || 'Not Assigned'}</span>
              </div>
            </div>
          )}

          {isTeacher && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">College / Institution</span>
                <span className="font-bold text-white mt-0.5 block">{institutionalProfile.organizationName || 'Unassigned'}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Department &amp; Faculty</span>
                <span className="font-bold text-white mt-0.5 block">
                  {[institutionalProfile.departmentName, institutionalProfile.facultySchool].filter(Boolean).join(' • ') || 'Unassigned'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Designation &amp; Employee ID</span>
                <span className="font-bold text-white mt-0.5 block">
                  {institutionalProfile.designation || 'Faculty'} ({institutionalProfile.teacherId || 'No ID'})
                </span>
              </div>
              {institutionalProfile.teacherAllocations?.length > 0 && (
                <div className="col-span-full p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                  <span className="text-[10px] text-[#64748B] uppercase block mb-1.5">Assigned Subjects &amp; Sections</span>
                  <div className="flex flex-wrap gap-2">
                    {institutionalProfile.teacherAllocations.map((ta) => (
                      <span key={ta.id} className="px-2.5 py-1 rounded-lg bg-[#132238] text-[#CBD5E1] border border-[#1F304E]">
                        {ta.subject_name || 'Subject'} — {ta.class_name} ({ta.section_name})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!isStudent && !isTeacher && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Scope</span>
                <span className="font-bold text-white mt-0.5 block">
                  {role === 'SUPER_ADMIN' || role === 'ADMIN' ? 'Global System Administration' : (institutionalProfile.organizationName || 'Organization Administration')}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                <span className="text-[10px] text-[#64748B] uppercase block">Designation</span>
                <span className="font-bold text-white mt-0.5 block">{institutionalProfile.designation || institutionalProfile.role}</span>
              </div>
              {institutionalProfile.organizationCode && (
                <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1B2A44]">
                  <span className="text-[10px] text-[#64748B] uppercase block">Institution ID / Code</span>
                  <span className="font-bold font-mono text-[#38BDF8] mt-0.5 block">{institutionalProfile.organizationCode}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Profile Edit Forms */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Personal Details & Avatar Form */}
        <div className="p-6 rounded-2xl bg-[#0D1524]/80 border border-white/[0.08] backdrop-blur-md shadow-sm space-y-5">
          <h3 className="text-sm font-bold text-white flex items-center gap-2 pb-3 border-b border-[#1E293B]">
            <User size={16} className="text-[#34D399]" />
            Personal Profile &amp; Photo
          </h3>

          {profileMsg && (
            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 animate-in fade-in ${
              profileMsg.type === 'success' 
                ? 'bg-[#10B981]/15 border-[#10B981]/30 text-[#34D399]' 
                : profileMsg.type === 'info'
                ? 'bg-[#38BDF8]/15 border-[#38BDF8]/30 text-[#38BDF8]'
                : 'bg-[#F43F5E]/15 border-[#F43F5E]/30 text-[#F43F5E]'
            }`}>
              {profileMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>{profileMsg.text}</span>
            </div>
          )}

          {/* Profile Photo / Avatar Picker */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-[#94A3B8]">
              Profile Photo
            </label>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#142036] border-2 border-[#243656] overflow-hidden flex items-center justify-center shrink-0 shadow-inner">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-bold text-xl text-[#38BDF8] bg-[#38BDF8]/15">
                    {name ? name[0].toUpperCase() : 'U'}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  accept="image/*" 
                  onChange={handleFileChange} 
                  className="hidden" 
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-2 font-bold"
                >
                  <Upload size={13} />
                  <span>Upload Local Photo</span>
                </button>
                <p className="text-[10px] text-[#64748B]">PNG, JPG, or WebP up to 2MB</p>
              </div>
            </div>

            {/* Quick Avatar Presets */}
            <div>
              <p className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider mb-1.5">Or Pick a Default Avatar:</p>
              <div className="flex items-center gap-2.5">
                {PRESET_AVATARS.map((url, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setAvatarUrl(url)}
                    className={`w-9 h-9 rounded-xl overflow-hidden border-2 transition-all ${
                      avatarUrl === url ? 'border-[#34D399] scale-110 shadow-md shadow-[#34D399]/20' : 'border-[#1E293B] hover:border-[#38BDF8]'
                    }`}
                  >
                    <img src={url} alt={`Preset ${i}`} className="w-full h-full object-cover" />
                  </button>
                ))}
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="text-[10px] text-[#64748B] hover:text-[#F43F5E] ml-2 font-bold"
                  >
                    Clear Photo
                  </button>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            
            {/* Full Name (Read-only for Students) */}
            <div>
              <label htmlFor="profile-name" className="block text-xs font-semibold text-[#94A3B8] mb-1">
                Full Display Name {isStudent && <span className="text-[10px] text-[#38BDF8] ml-1">(Institution Managed)</span>}
              </label>
              <input
                id="profile-name"
                type="text"
                disabled={isStudent}
                value={name}
                onChange={(e) => {
                  if (isStudent) return;
                  setName(e.target.value);
                  if (nameError) setNameError('');
                }}
                className={`input-field text-xs py-2 w-full ${isStudent ? 'opacity-60 cursor-not-allowed bg-[#090F1A]' : ''} ${nameError ? 'border-[#F43F5E]' : ''}`}
                placeholder="Your full name"
              />
              {isStudent && (
                <p className="text-[10px] text-[#64748B] mt-0.5">Your official name is locked by your institution. You can update your profile photo and password.</p>
              )}
              {nameError && (
                <p className="text-xs text-[#F43F5E] mt-1 flex items-center gap-1">
                  <AlertCircle size={13} />
                  {nameError}
                </p>
              )}
            </div>

            {/* Teacher ID (Visible & Editable for Teachers) */}
            {isTeacher && (
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Teacher ID / Faculty ID
                </label>
                <input
                  type="text"
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  placeholder="e.g. FAC-2024-019"
                  className="input-field text-xs py-2 w-full font-mono"
                />
                <p className="text-[10px] text-[#64748B] mt-0.5">Assigned institutional teacher identifier.</p>
              </div>
            )}

            {/* Student ID (Read-only for Students) */}
            {isStudent && (
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Student ID <span className="text-[10px] text-[#38BDF8] ml-1">(Institution Assigned)</span>
                </label>
                <input
                  type="text"
                  disabled
                  value={studentId || institutionalProfile?.studentId || 'Assigned by Institution'}
                  className="input-field text-xs py-2 w-full font-mono opacity-60 cursor-not-allowed bg-[#090F1A]"
                />
                <p className="text-[10px] text-[#64748B] mt-0.5">Your official institutional Student ID cannot be modified.</p>
              </div>
            )}

            {/* Email (Read-only) */}
            <div>
              <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                Email Address
              </label>
              <input
                type="email"
                disabled
                value={user?.email || ''}
                className="input-field text-xs py-2 w-full opacity-60 cursor-not-allowed bg-[#090F1A]"
              />
              <span className="text-[10px] text-[#64748B] mt-1 block">
                Contact administrator to modify primary email.
              </span>
            </div>

            <button
              type="submit"
              disabled={profileLoading}
              className="btn-emerald-primary text-xs py-2 px-5 font-bold gap-2 mt-2"
            >
              {profileLoading ? 'Saving Changes...' : 'Save Profile Changes'}
            </button>
          </form>
        </div>

        {/* Change Password Form */}
        <div ref={passwordSectionRef} className={`p-6 rounded-2xl bg-[#0D1524]/80 border backdrop-blur-md shadow-sm space-y-5 ${initialSection === 'password' ? 'border-[#38BDF8]/60 ring-1 ring-[#38BDF8]/30' : 'border-white/[0.08]'}`}>
          <h3 className="text-sm font-bold text-white flex items-center gap-2 pb-3 border-b border-[#1E293B]">
            <Key size={16} className="text-[#38BDF8]" />
            Security &amp; Password
          </h3>

          {passwordMsg && (
            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 animate-in fade-in ${
              passwordMsg.type === 'success' 
                ? 'bg-[#10B981]/15 border-[#10B981]/30 text-[#34D399]' 
                : 'bg-[#F43F5E]/15 border-[#F43F5E]/30 text-[#F43F5E]'
            }`}>
              {passwordMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>{passwordMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            
            {/* Current Password */}
            <div>
              <label htmlFor="current-password" className="block text-xs font-semibold text-[#94A3B8] mb-1">
                Current Password
              </label>
              <input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={`input-field text-xs py-2 w-full ${passwordErrors.currentPassword ? 'border-[#F43F5E]' : ''}`}
                placeholder="Enter current password"
              />
              {passwordErrors.currentPassword && (
                <p className="text-xs text-[#F43F5E] mt-1 flex items-center gap-1">
                  <AlertCircle size={13} />
                  {passwordErrors.currentPassword}
                </p>
              )}
            </div>

            {/* New Password */}
            <div>
              <label htmlFor="new-password" className="block text-xs font-semibold text-[#94A3B8] mb-1">
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={`input-field text-xs py-2 w-full pr-10 ${passwordErrors.newPassword ? 'border-[#F43F5E]' : ''}`}
                  placeholder="Min 8 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <PasswordStrengthMeter password={newPassword} />

              {passwordErrors.newPassword && (
                <p className="text-xs text-[#F43F5E] mt-1 flex items-center gap-1">
                  <AlertCircle size={13} />
                  {passwordErrors.newPassword}
                </p>
              )}
            </div>

            {/* Confirm New Password */}
            <div>
              <label htmlFor="confirm-password" className="block text-xs font-semibold text-[#94A3B8] mb-1">
                Confirm New Password
              </label>
              <input
                id="confirm-password"
                type="password"
                value={newPasswordConfirmation}
                onChange={(e) => setNewPasswordConfirmation(e.target.value)}
                className={`input-field text-xs py-2 w-full ${passwordErrors.newPasswordConfirmation ? 'border-[#F43F5E]' : ''}`}
                placeholder="Re-enter new password"
              />
              {passwordErrors.newPasswordConfirmation && (
                <p className="text-xs text-[#F43F5E] mt-1 flex items-center gap-1">
                  <AlertCircle size={13} />
                  {passwordErrors.newPasswordConfirmation}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={passwordLoading}
              className="btn-secondary text-xs py-2 px-5 font-bold gap-2 mt-2"
            >
              {passwordLoading ? 'Updating Credentials...' : 'Update Password'}
            </button>
          </form>
        </div>

      </div>

      {/* Institutional Affiliation & Faculty Transfer (For Teachers) */}
      {isTeacher && (
        <div className="p-6 rounded-2xl bg-[#0D1524]/80 border border-white/[0.08] backdrop-blur-md shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E293B]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#8B5CF6]/15 text-[#A78BFA] flex items-center justify-center">
                <Building2 size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Institutional Affiliation &amp; Faculty Transfer</h3>
                <p className="text-xs text-[#94A3B8]">
                  Manage institutional association and request transfer to another school or university
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenTransferModal}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#8B5CF6] hover:bg-[#7C3AED] transition-all flex items-center gap-2 shadow-lg shadow-[#8B5CF6]/20"
            >
              <ArrowRightLeft size={14} />
              Request Transfer to Another Institution
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div className="p-4 rounded-xl bg-[#121D32] border border-[#1E293B] space-y-1">
              <span className="text-[10px] uppercase font-bold text-[#64748B]">Current Institution</span>
              <p className="text-sm font-extrabold text-white flex items-center gap-2">
                <Building2 size={15} className="text-[#38BDF8]" />
                {currentOrgName || 'Apex Institute of Technology & Management'}
              </p>
              <p className="text-[11px] text-[#94A3B8]">Primary verified academic campus</p>
            </div>

            <div className="p-4 rounded-xl bg-[#121D32] border border-[#1E293B] space-y-1">
              <span className="text-[10px] uppercase font-bold text-[#64748B]">Assigned Faculty Identifier</span>
              <p className="text-sm font-extrabold text-white font-mono flex items-center gap-2">
                <FolderKanban size={15} className="text-[#A78BFA]" />
                {user?.teacherId || 'Not Set'}
              </p>
              <p className="text-[11px] text-[#94A3B8]">Unique instructor identification number</p>
            </div>
          </div>

          {/* Transfer History / Active Requests */}
          <div className="pt-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
              Transfer Requests &amp; Status ({transfersList.length})
            </h4>

            {transfersList.length === 0 ? (
              <div className="py-6 px-4 rounded-xl bg-[#121D32]/50 border border-dashed border-[#1E293B] text-center space-y-1">
                <p className="text-xs font-semibold text-[#94A3B8]">No Transfer Requests</p>
                <p className="text-[11px] text-[#64748B]">
                  If you have been reassigned or transferred to another institution, use the button above to notify the new campus administration.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {transfersList.map((t) => (
                  <div
                    key={t.id}
                    className="p-4 rounded-xl bg-[#121D32] border border-[#1E293B] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Building2 size={13} className="text-[#38BDF8]" />
                          {t.to_organization_name}
                        </span>
                        {t.to_department_name && (
                          <span className="text-[11px] text-[#A78BFA] px-2 py-0.5 rounded-full bg-[#8B5CF6]/15">
                            {t.to_department_name}
                          </span>
                        )}
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                          t.status === 'PENDING'
                            ? 'bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30'
                            : t.status === 'APPROVED'
                            ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30'
                            : 'bg-[#F43F5E]/15 text-[#F43F5E] border border-[#F43F5E]/30'
                        }`}>
                          {t.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#94A3B8]">
                        Proposed ID: <span className="font-mono text-white">{t.new_teacher_id || 'Keep Current'}</span>
                        {t.reason && ` • Reason: "${t.reason}"`}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        Requested on {new Date(t.created_at).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="text-right">
                      {t.status === 'PENDING' && (
                        <span className="text-xs text-[#FBBF24] font-medium flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#FBBF24] animate-ping" />
                          Awaiting Target Admin Approval
                        </span>
                      )}
                      {t.status === 'APPROVED' && (
                        <span className="text-xs text-[#34D399] font-medium flex items-center gap-1">
                          <CheckCircle2 size={14} />
                          Transfer Completed
                        </span>
                      )}
                      {t.status === 'REJECTED' && (
                        <span className="text-xs text-[#F43F5E] font-medium flex items-center gap-1">
                          <AlertCircle size={14} />
                          Request Declined
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Transfer Request Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg rounded-2xl bg-[#0D1524] border border-white/[0.12] shadow-2xl p-6 space-y-4 text-left">
            <div className="flex items-center justify-between pb-3 border-b border-[#1E293B]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#8B5CF6]/15 text-[#A78BFA] flex items-center justify-center">
                  <ArrowRightLeft size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Faculty Transfer Request</h3>
                  <p className="text-[11px] text-[#94A3B8]">
                    Send your transfer request and credentials to the new institution
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="p-1 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.05] transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {transferError && (
              <div className="p-3 rounded-xl bg-[#F43F5E]/15 border border-[#F43F5E]/30 text-xs text-[#F43F5E] flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{transferError}</span>
              </div>
            )}

            {transferSuccess && (
              <div className="p-3 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-xs text-[#34D399] flex items-center gap-2">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{transferSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSubmitTransfer} className="space-y-4">
              {/* Target College Dropdown (Searchable) */}
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Target School / College / University <span className="text-[#F43F5E]">*</span>
                </label>
                <SearchableSelect
                  options={transferColleges
                    .filter(c => c.id !== user?.organizationId)
                    .map(c => ({
                      value: c.id,
                      label: c.name,
                      sublabel: c.code ? `Code: ${c.code}` : ''
                    }))}
                  value={targetCollegeId}
                  onChange={handleTargetCollegeChange}
                  placeholder="-- Select Target Institution --"
                  searchPlaceholder="Search colleges..."
                />
              </div>

              {/* Target Department Dropdown (Searchable, Cascaded) */}
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Target Department (Optional)
                </label>
                <SearchableSelect
                  options={targetDepartments.map(d => ({
                    value: d.id,
                    label: d.name,
                    sublabel: d.code ? `Dept Code: ${d.code}` : ''
                  }))}
                  value={targetDeptId}
                  onChange={setTargetDeptId}
                  disabled={!targetCollegeId}
                  disabledText="Select Target Institution first"
                  placeholder="-- Select Target Department --"
                  searchPlaceholder="Search departments..."
                />
              </div>

              {/* Proposed Faculty / Teacher ID */}
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  New Faculty / Teacher ID at Target Institution
                </label>
                <input
                  type="text"
                  value={newFacultyId}
                  onChange={(e) => setNewFacultyId(e.target.value)}
                  placeholder="e.g. FAC-2026-99 (or leave blank to retain current)"
                  className="w-full py-2 px-3 rounded-xl bg-[#121D32] border border-[#1E293B] text-xs text-white font-mono focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>

              {/* Transfer Reason */}
              <div>
                <label className="block text-xs font-semibold text-[#94A3B8] mb-1">
                  Reason for Transfer / Reassignment Order
                </label>
                <textarea
                  rows={3}
                  required
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="e.g. Transferred under university rotation order #2026/88, or campus relocation..."
                  className="w-full py-2 px-3 rounded-xl bg-[#121D32] border border-[#1E293B] text-xs text-white focus:outline-none focus:border-[#8B5CF6] resize-none"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-[#1E293B] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-[#94A3B8] hover:text-white hover:bg-white/[0.05] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#8B5CF6] hover:bg-[#7C3AED] transition-all flex items-center gap-1.5 shadow-lg shadow-[#8B5CF6]/20 disabled:opacity-50"
                >
                  {transferSubmitting ? (
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  Submit Transfer Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
