import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  Loader2,
  Users,
  UserPlus,
  Trash2,
  X,
  Shield,
  GraduationCap,
  Briefcase,
  BookOpen,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { adminApi } from '@/utils/api';
import { parseApiError } from '@/utils/apiErrors';
import { formatDistanceToNow } from 'date-fns';

const ROLE_ICONS = {
  student: GraduationCap,
  teacher: Briefcase,
  admin: Shield,
};

const ROLE_COLORS = {
  student: 'text-sage bg-sage/10',
  teacher: 'text-amber-chalk bg-amber-chalk/10',
  admin: 'text-rust bg-rust/10',
};

<<<<<<< HEAD
const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  admin: 'Admin',
=======
const ROLES = [
  { value: 'student', label: 'Student' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'admin', label: 'Admin' },
];

const EMPTY_TEACHER_FORM = {
  name: '',
  email: '',
  password: '',
  department: '',
  subjectIds: [],
>>>>>>> f7f14cea70d36897cfb78cb4af6a075c638b06f6
};

function renderRoleIcon(role) {
  const Icon = ROLE_ICONS[role];
  return <Icon className="w-3 h-3 inline mr-1" />;
}

function UserRow({
  u,
  formatDistanceToNow,
  handleRoleChange,
  handleDelete,
  onManageSubjects,
  user,
  roleSavingId,
}) {
  const subjects = Array.isArray(u.subjects) ? u.subjects : [];
  const maxVisible = 3;
  const visible = subjects.slice(0, maxVisible);
  const remaining = subjects.length - maxVisible;
  const isSelf = String(u._id) === String(user._id);

  let subjectChips = null;
  if (subjects.length > 0) {
    subjectChips = (
      <div className="flex-shrink-0 min-w-0" title={subjects.join(', ')}>
        <div>
          <div className="flex flex-wrap items-center gap-1">
            {visible.map((s, i) => (
              <span key={i} className="px-2 py-0.5 text-xs bg-rule-line/50 rounded text-chalk/70 whitespace-nowrap">{s}</span>
            ))}
            {remaining > 0 && (
              <span
                className="px-2 py-0.5 text-xs bg-amber-chalk/10 text-amber-chalk rounded cursor-help whitespace-nowrap"
                title={subjects.join(', ')}
              >
                +{remaining} more
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div key={u._id} className="p-4 grid grid-cols-[auto_1fr_auto] gap-4 items-start sm:items-center min-w-0 hover:bg-rule-line/20 transition-colors">
      <div className="flex items-center gap-3 min-w-0 col-span-1 sm:col-span-auto">
        <div className="w-10 h-10 rounded-full bg-amber-chalk/20 flex items-center justify-center flex-shrink-0">
          <span className="text-amber-chalk font-medium">{u.name?.charAt(0).toUpperCase()}</span>
        </div>
        <div className="min-w-0">
          <p className="font-medium text-chalk truncate">{u.name}</p>
          <p className="text-sm text-chalk/50 truncate">{u.email}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1 col-span-2 sm:col-span-auto">
        <span className={`px-2 py-1 text-xs font-medium rounded flex-shrink-0 ${ROLE_COLORS[u.role]}`}>
          {renderRoleIcon(u.role)}
          {u.role}
        </span>
        {u.department && (
          <span className="px-2 py-1 text-xs text-chalk/60 rounded bg-rule-line/30 truncate flex-shrink-0" title={u.department}>
            {u.department}
          </span>
        )}
        {subjectChips}
        <span className="text-xs text-chalk/40 whitespace-nowrap flex-shrink-0">Joined {formatDistanceToNow(new Date(u.createdAt), { addSuffix: true })}</span>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0 col-span-1 sm:col-span-auto justify-self-end">
        {isSelf ? (
          <span
            className="px-2 py-1 text-xs text-chalk/50 border border-rule-line rounded whitespace-nowrap"
            title="You cannot change your own role"
          >
            Your role
          </span>
        ) : (
          <select
            value={u.role}
            onChange={(e) => handleRoleChange(u, e.target.value, e)}
            disabled={roleSavingId === u._id}
            aria-label={`Role for ${u.name}`}
            className="px-2 py-1 text-sm bg-rule-line/30 border border-rule-line rounded text-chalk focus:outline-none focus:border-amber-chalk flex-shrink-0 disabled:opacity-60"
          >
            {ROLES.map((role) => (
              <option key={role.value} value={role.value}>{role.label}</option>
            ))}
          </select>
        )}
        {u.role === 'teacher' && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onManageSubjects(u)}
            title={`Manage subjects for ${u.name}`}
            aria-label={`Manage subjects for ${u.name}`}
          >
            <BookOpen className="w-4 h-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => handleDelete(u._id)}
          className="text-rust hover:bg-rust/10 flex-shrink-0"
          disabled={isSelf}
          aria-label={`Delete ${u.name}`}
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

function UserList({
  users,
  loading,
  formatDistanceToNow,
  handleRoleChange,
  handleDelete,
  onManageSubjects,
  user,
  roleSavingId,
}) {
  if (loading) {
    return (
      <div className="p-8 text-center min-w-0">
        <Loader2 className="w-8 h-8 animate-spin text-amber-chalk mx-auto mb-2" />
        <p className="text-chalk/60">Loading users...</p>
      </div>
    );
  }
  if (users.length === 0) {
    return (
      <div className="p-12 text-center min-w-0">
        <Users className="w-16 h-16 text-chalk/30 mx-auto mb-4" />
        <h3 className="font-display font-medium text-lg text-chalk mb-2">No users found</h3>
        <p className="text-chalk/60">Add your first user to get started</p>
      </div>
    );
  }
  return (
    <div className="divide-y divide-rule-line min-w-0">
      {users.map((u) => (
        <UserRow
          key={u._id}
          u={u}
          formatDistanceToNow={formatDistanceToNow}
          handleRoleChange={handleRoleChange}
          handleDelete={handleDelete}
          onManageSubjects={onManageSubjects}
          user={user}
          roleSavingId={roleSavingId}
        />
      ))}
    </div>
  );
}

export function AdminUsersPage() {
  const { user, isAuthenticated, isAdmin } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 0 });
  const [roleFilter, setRoleFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formData, setFormData] = useState(EMPTY_TEACHER_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [departments, setDepartments] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [referenceLoading, setReferenceLoading] = useState(true);
  const [roleSavingId, setRoleSavingId] = useState(null);

  // Teacher subject assignment modal
  const [subjectModalTeacher, setSubjectModalTeacher] = useState(null);
  const [teacherSubjects, setTeacherSubjects] = useState({ subjects: [], legacySubjects: [] });
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);
  const [legacySubjects, setLegacySubjects] = useState([]);
  const [subjectToAdd, setSubjectToAdd] = useState('');
  const [subjectModalLoading, setSubjectModalLoading] = useState(false);
  const [subjectModalSaving, setSubjectModalSaving] = useState(false);
  const [subjectModalError, setSubjectModalError] = useState('');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.users({ page: pagination.page, limit: pagination.limit, role: roleFilter });
      setUsers(res.data.users);
      setPagination((prev) => ({ ...prev, ...res.data.pagination }));
    } catch (err) {
      const { message } = parseApiError(err, 'Failed to load users');
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, roleFilter]);

  const fetchReferenceData = useCallback(async () => {
    setReferenceLoading(true);
    try {
      const [departmentsRes, subjectsRes] = await Promise.all([
        adminApi.departments(),
        adminApi.subjects(),
      ]);

      setDepartments((departmentsRes.data.departments || []).map((department) => (
        typeof department === 'string' ? { name: department, code: '' } : department
      )));
      setSubjects(subjectsRes.data.subjects || []);
    } catch (err) {
      const { message } = parseApiError(err, 'Failed to load departments and subjects');
      setError(message);
    } finally {
      setReferenceLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !isAdmin) return;
    fetchUsers();
  }, [isAuthenticated, isAdmin, fetchUsers]);

  useEffect(() => {
    if (!isAuthenticated || !isAdmin) return;
    fetchReferenceData();
  }, [isAuthenticated, isAdmin, fetchReferenceData]);

  const validateCreateForm = () => {
    const errors = {};

    if (formData.name.trim().length < 2) {
      errors.name = 'Full name must be at least 2 characters';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errors.email = 'Enter a valid email address';
    }
    if (formData.password.length < 8) {
      errors.password = 'Password must be at least 8 characters';
    }
    if (!formData.department) {
      errors.department = 'Department is required';
    }
    if (formData.subjectIds.length === 0) {
      errors.subjects = 'Select at least one subject';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!validateCreateForm()) return;

    setSubmitting(true);
    try {
<<<<<<< HEAD
      const res = await adminApi.createUser({
        name: formData.name,
        email: formData.email,
=======
      const res = await adminApi.createTeacher({
        name: formData.name.trim(),
        email: formData.email.trim(),
>>>>>>> f7f14cea70d36897cfb78cb4af6a075c638b06f6
        password: formData.password,
        role: formData.role,
        department: formData.department,
        subjectIds: formData.subjectIds,
      });
      setShowCreateModal(false);
<<<<<<< HEAD
      setSuccess(`${ROLE_LABELS[formData.role] || 'User'} ${res.data?.user?.email || formData.email.trim()} created successfully`);
      setFormData({ name: '', email: '', password: '', role: 'teacher', department: '', subjects: '' });
=======
      setSuccess(`User ${res.data?.teacher?.email || formData.email.trim()} created successfully`);
      setFormData(EMPTY_TEACHER_FORM);
      setFieldErrors({});
>>>>>>> f7f14cea70d36897cfb78cb4af6a075c638b06f6
      fetchUsers();
    } catch (err) {
      const { message, fields } = parseApiError(err, 'Failed to create teacher');
      const nextFieldErrors = { ...fields };

      // Backend validation uses the subjectIds field name; the form labels it
      // "Subjects".
      if (nextFieldErrors.subjectIds) nextFieldErrors.subjects = nextFieldErrors.subjectIds;

      if (err.response?.status === 409 && /email/i.test(message)) {
        nextFieldErrors.email = message;
      }

      if (Object.keys(nextFieldErrors).length > 0) {
        setFieldErrors(nextFieldErrors);
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (target, newRole, event) => {
    setError('');
    setSuccess('');

    if (String(target._id) === String(user._id)) {
      if (event) event.target.value = target.role;
      setError('You cannot change your own role');
      return;
    }

    if (newRole === target.role) return;

    if (!confirm(`Change ${target.name}'s role from ${target.role} to ${newRole}?`)) {
      if (event) event.target.value = target.role;
      return;
    }

    setRoleSavingId(target._id);
    try {
      await adminApi.updateUserRole(target._id, newRole);
      setSuccess(`${target.name}'s role was updated to ${newRole}`);
      fetchUsers();
    } catch (err) {
      const { message, fields } = parseApiError(err, 'Failed to update role');
      setError(fields.role || message);
      fetchUsers();
    } finally {
      setRoleSavingId(null);
    }
  };

  const handleDelete = async (userId) => {
    if (!confirm('Delete this user?')) return;
    setError('');
    setSuccess('');
    try {
      await adminApi.deleteUser(userId);
      fetchUsers();
    } catch (err) {
      const { message } = parseApiError(err, 'Failed to delete user');
      setError(message);
    }
  };

  const openCreate = () => {
    setFormData(EMPTY_TEACHER_FORM);
    setFieldErrors({});
    setError('');
    setSuccess('');
    setShowCreateModal(true);
    // Refresh departments/subjects so a subject created moments ago shows up
    // in the subject checklist without a page reload.
    fetchReferenceData();
  };

  const closeCreate = () => {
    if (submitting) return;
    setShowCreateModal(false);
    setFieldErrors({});
  };

  const handleDepartmentChange = (department) => {
    setFormData((prev) => ({
      ...prev,
      department,
      subjectIds: prev.subjectIds.filter((id) => {
        const subject = subjects.find((item) => String(item._id || item.id) === String(id));
        return !subject
          || String(subject.department || '').toLowerCase() === department.toLowerCase();
      }),
    }));
    setFieldErrors((prev) => ({ ...prev, department: undefined, subjects: undefined }));
  };

  const availableSubjects = formData.department
    ? subjects.filter((subject) => (
      String(subject.department || '').toLowerCase() === formData.department.toLowerCase()
    ))
    : [];

  const toggleSubject = (subjectId) => {
    setFormData((prev) => ({
      ...prev,
      subjectIds: prev.subjectIds.includes(subjectId)
        ? prev.subjectIds.filter((id) => id !== subjectId)
        : [...prev.subjectIds, subjectId],
    }));
    setFieldErrors((prev) => ({ ...prev, subjects: undefined }));
  };

  const openManageSubjects = async (teacher) => {
    setSubjectModalTeacher(teacher);
    setSubjectModalError('');
    setSubjectToAdd('');
    setTeacherSubjects({ subjects: [], legacySubjects: [] });
    setSelectedSubjectIds([]);
    setLegacySubjects([]);
    setSubjectModalLoading(true);
    // Refresh the available subject list too: a subject created since the page
    // loaded must be assignable without a reload.
    fetchReferenceData();

    try {
      const res = await adminApi.teacherSubjects(teacher._id);
      const assigned = res.data.subjects || [];
      setTeacherSubjects({ subjects: assigned, legacySubjects: res.data.legacySubjects || [] });
      setSelectedSubjectIds(assigned.map((subject) => String(subject._id || subject.id)));
      setLegacySubjects(res.data.legacySubjects || []);
    } catch (err) {
      const { message } = parseApiError(err, 'Failed to load teacher subjects');
      setSubjectModalError(message);
    } finally {
      setSubjectModalLoading(false);
    }
  };

  const closeManageSubjects = () => {
    if (subjectModalSaving) return;
    setSubjectModalTeacher(null);
    setSubjectModalError('');
  };

  const availableSubjectsForTeacher = subjectModalTeacher
    ? subjects.filter((subject) => {
      const id = String(subject._id || subject.id);
      if (selectedSubjectIds.includes(id)) return false;
      return !subjectModalTeacher.department
        || String(subject.department || '').toLowerCase() === String(subjectModalTeacher.department).toLowerCase();
    })
    : [];

  const addSubjectToTeacher = () => {
    if (!subjectToAdd) return;
    setSelectedSubjectIds((prev) => (
      prev.includes(subjectToAdd) ? prev : [...prev, subjectToAdd]
    ));
    setSubjectToAdd('');
  };

  const saveTeacherSubjects = async () => {
    if (!subjectModalTeacher) return;

    setSubjectModalSaving(true);
    setSubjectModalError('');
    try {
      await adminApi.setTeacherSubjects(subjectModalTeacher._id, {
        subjectIds: selectedSubjectIds,
        legacySubjects,
      });
      setSuccess(`Subjects updated for ${subjectModalTeacher.name}`);
      setSubjectModalTeacher(null);
      fetchUsers();
    } catch (err) {
      const { message, fields } = parseApiError(err, 'Failed to update teacher subjects');
      setSubjectModalError(fields.subjectIds || fields.legacySubjects || message);
    } finally {
      setSubjectModalSaving(false);
    }
  };

  const selectedSubjects = selectedSubjectIds
    .map((id) => (
      teacherSubjects.subjects.find((subject) => String(subject._id || subject.id) === String(id))
      || subjects.find((subject) => String(subject._id || subject.id) === String(id))
    ))
    .filter(Boolean);

  if (!isAdmin) {
    return (
      <div className="p-12 text-center">
        <h3 className="font-display font-medium text-lg text-chalk mb-2">Access Denied</h3>
        <p className="text-chalk/60">Admin access required</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display font-medium text-2xl text-chalk truncate">User Management</h1>
          <p className="text-chalk/60 truncate">Provision and manage user accounts</p>
        </div>
        <Button onClick={openCreate} className="flex-shrink-0">
          <UserPlus className="w-4 h-4" />
          Add User
        </Button>
      </div>

      {success && (
        <div className="p-3 bg-sage/10 border border-sage/30 rounded-lg text-sage text-sm" role="status">
          {success}
        </div>
      )}
      {error && (
        <div className="p-3 bg-rust/10 border border-rust/30 rounded-lg text-rust text-sm" role="alert">
          {error}
        </div>
      )}

      <Card className="min-w-0">
        <CardHeader className="border-b border-rule-line">
          <Select
            value={roleFilter}
            onChange={(e) => { setRoleFilter(e.target.value); setPagination((prev) => ({ ...prev, page: 1 })); }}
            options={[
              { value: '', label: 'All roles' },
              ...ROLES.map((role) => ({ value: role.value, label: `${role.label}s` })),
            ]}
            className="w-full sm:w-48"
            aria-label="Filter users by role"
          />
        </CardHeader>
        <CardContent className="p-0 min-w-0">
          <UserList
            users={users}
            loading={loading}
            formatDistanceToNow={formatDistanceToNow}
            handleRoleChange={handleRoleChange}
            handleDelete={handleDelete}
            onManageSubjects={openManageSubjects}
            user={user}
            roleSavingId={roleSavingId}
          />
        </CardContent>
      </Card>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in">
          <div className="w-full max-w-lg bg-chalkboard border border-rule-line rounded-xl p-6 animate-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
<<<<<<< HEAD
              <h2 className="font-display font-medium text-xl text-chalk">
                Create {ROLE_LABELS[formData.role] || 'User'} Account
              </h2>
              <button onClick={() => { setShowCreateModal(false); setError(''); }} className="p-1 text-chalk/50 hover:text-chalk">
=======
              <h2 className="font-display font-medium text-xl text-chalk">Create Teacher Account</h2>
              <button onClick={closeCreate} className="p-1 text-chalk/50 hover:text-chalk" aria-label="Close">
>>>>>>> f7f14cea70d36897cfb78cb4af6a075c638b06f6
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && (
              <div className="mb-4 p-3 bg-rust/10 border border-rust/30 rounded-lg text-rust text-sm" role="alert">
                {error}
              </div>
            )}
<<<<<<< HEAD
            <form onSubmit={handleCreate} className="space-y-4">
              <Select
                label="Role"
                value={formData.role}
                onChange={(e) => {
                  const role = e.target.value;
                  // Drop values for fields the selected role no longer shows so
                  // stale text from a previous choice is not submitted.
                  setFormData(prev => ({
                    ...prev,
                    role,
                    department: role === 'admin' ? '' : prev.department,
                    subjects: role === 'teacher' ? prev.subjects : '',
                  }));
                }}
                options={[
                  { value: 'student', label: 'Student' },
                  { value: 'teacher', label: 'Teacher' },
                  { value: 'admin', label: 'Admin' },
                ]}
              />
              <Input label="Full Name" value={formData.name} onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))} placeholder="Jane Smith" required />
              <Input label="Email" type="email" value={formData.email} onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))} placeholder="user@paruluniversity.ac.in" required />
              <Input label="Password" type="password" value={formData.password} onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))} placeholder="Min 8 characters" required />
              {formData.role !== 'admin' && (
                <Input label="Department" value={formData.department} onChange={(e) => setFormData(prev => ({ ...prev, department: e.target.value }))} placeholder="Computer Science Engineering" />
              )}
              {formData.role === 'teacher' && (
                <Input label="Subjects (comma-separated)" value={formData.subjects} onChange={(e) => setFormData(prev => ({ ...prev, subjects: e.target.value }))} placeholder="Data Structures, Algorithms, Database Systems" />
              )}
              <div className="flex gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => { setShowCreateModal(false); setError(''); }} className="flex-1">Cancel</Button>
                <Button type="submit" loading={submitting} className="flex-1">
                  Create {ROLE_LABELS[formData.role] || 'User'}
=======
            <form onSubmit={handleCreate} className="space-y-4" noValidate>
              <Input
                label="Full Name"
                value={formData.name}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, name: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="Dr. Jane Smith"
                error={fieldErrors.name}
                required
              />
              <Input
                label="Email"
                type="email"
                value={formData.email}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, email: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                placeholder="teacher@paruluniversity.ac.in"
                error={fieldErrors.email}
                required
              />
              <Input
                label="Password"
                type="password"
                value={formData.password}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, password: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                placeholder="Min 8 characters"
                error={fieldErrors.password}
                required
              />
              {referenceLoading ? (
                <Select
                  label="Department"
                  value=""
                  options={[]}
                  placeholder="Loading departments…"
                  disabled
                />
              ) : departments.length === 0 ? (
                <Input
                  label="Department"
                  value={formData.department}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                  placeholder="e.g., Computer Science Engineering"
                  error={fieldErrors.department}
                  hint="No departments exist yet. Type a name here, then add it on the Departments page."
                  maxLength={100}
                  required
                />
              ) : (
                <Select
                  label="Department"
                  value={formData.department}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                  placeholder="Select department"
                  options={departments.map((department) => ({
                    value: department.name,
                    label: department.code ? `${department.name} (${department.code})` : department.name,
                  }))}
                  error={fieldErrors.department}
                  disabled={submitting}
                  required
                />
              )}
              <div>
                <label className="block text-sm font-medium text-chalk/80 mb-1.5">Subjects</label>
                {referenceLoading ? (
                  <p className="text-sm text-chalk/50">Loading subjects...</p>
                ) : !formData.department ? (
                  <p className="text-sm text-chalk/50">Select a department to see its subjects.</p>
                ) : availableSubjects.length === 0 ? (
                  <p className="text-sm text-chalk/50">
                    No subjects exist for this department yet. Create one from the Subjects page first.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-rule-line bg-rule-line/20 divide-y divide-rule-line">
                    {availableSubjects.map((subject) => {
                      const id = String(subject._id || subject.id);
                      return (
                        <label key={id} className="flex items-center gap-3 px-3 py-2 cursor-pointer text-sm">
                          <input
                            type="checkbox"
                            checked={formData.subjectIds.includes(id)}
                            onChange={() => toggleSubject(id)}
                            className="accent-amber-chalk"
                          />
                          <span className="text-chalk flex-1">{subject.name}</span>
                          <span className="text-chalk/50 text-xs whitespace-nowrap">Semester {subject.semester}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
                {fieldErrors.subjects && (
                  <p className="mt-1.5 text-sm text-rust" role="alert">{fieldErrors.subjects}</p>
                )}
              </div>
              <div className="flex gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={closeCreate} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" loading={submitting} className="flex-1">
                  Create Teacher
>>>>>>> f7f14cea70d36897cfb78cb4af6a075c638b06f6
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {subjectModalTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in">
          <div className="w-full max-w-lg bg-chalkboard border border-rule-line rounded-xl p-6 animate-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display font-medium text-xl text-chalk">
                  Manage Subjects
                </h2>
                <p className="text-sm text-chalk/50">
                  {subjectModalTeacher.name}
                  {subjectModalTeacher.department ? ` · ${subjectModalTeacher.department}` : ''}
                </p>
              </div>
              <button onClick={closeManageSubjects} className="p-1 text-chalk/50 hover:text-chalk" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            {subjectModalError && (
              <div className="mb-4 p-3 bg-rust/10 border border-rust/30 rounded-lg text-rust text-sm" role="alert">
                {subjectModalError}
              </div>
            )}

            {subjectModalLoading ? (
              <div className="p-6 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-amber-chalk mx-auto mb-2" />
                <p className="text-sm text-chalk/60">Loading assigned subjects...</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-chalk/80 mb-2">Assigned subjects</p>
                  {selectedSubjects.length === 0 && legacySubjects.length === 0 ? (
                    <p className="text-sm text-chalk/50">No subjects assigned yet.</p>
                  ) : (
                    <div className="divide-y divide-rule-line rounded-lg border border-rule-line">
                      {selectedSubjects.map((subject) => (
                        <div key={subject._id || subject.id} className="flex items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0">
                            <p className="text-sm text-chalk truncate">{subject.name}</p>
                            <p className="text-xs text-chalk/50">
                              {subject.department} · Semester {subject.semester}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-rust hover:bg-rust/10 flex-shrink-0"
                            onClick={() => setSelectedSubjectIds((prev) => prev.filter(
                              (id) => String(id) !== String(subject._id || subject.id)
                            ))}
                            aria-label={`Remove ${subject.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                      {legacySubjects.map((name) => (
                        <div key={`legacy-${name}`} className="flex items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0">
                            <p className="text-sm text-chalk truncate">{name}</p>
                            <p className="text-xs text-amber-chalk/70">Legacy subject (no semester metadata)</p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-rust hover:bg-rust/10 flex-shrink-0"
                            onClick={() => setLegacySubjects((prev) => prev.filter((item) => item !== name))}
                            aria-label={`Remove ${name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-sm font-medium text-chalk/80 mb-2">Add a subject</p>
                  {availableSubjectsForTeacher.length === 0 ? (
                    <p className="text-sm text-chalk/50">
                      No more subjects available for this department.
                    </p>
                  ) : (
                    <div className="flex gap-2">
                      <Select
                        value={subjectToAdd}
                        onChange={(e) => setSubjectToAdd(e.target.value)}
                        placeholder="Select subject"
                        options={availableSubjectsForTeacher.map((subject) => ({
                          value: String(subject._id || subject.id),
                          label: `${subject.name} (Semester ${subject.semester})`,
                        }))}
                        className="flex-1"
                      />
                      <Button type="button" onClick={addSubjectToTeacher} disabled={!subjectToAdd} className="flex-shrink-0">
                        <Plus className="w-4 h-4" />
                        Add
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={closeManageSubjects} className="flex-1">
                    Cancel
                  </Button>
                  <Button type="button" onClick={saveTeacherSubjects} loading={subjectModalSaving} className="flex-1">
                    Save Changes
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
