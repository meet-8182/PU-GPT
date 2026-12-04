import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  Plus,
  Loader2,
  BookOpen,
  Edit2,
  Trash2,
  X,
  GraduationCap,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Card, CardContent } from '@/components/ui/Card';
import { adminApi } from '@/utils/api';
import { parseApiError } from '@/utils/apiErrors';

// Matches the semester range used by the student settings and library filters.
const SEMESTERS = ['1', '2', '3', '4', '5', '6', '7', '8'];
const EMPTY_FORM = { name: '', code: '', department: '', semester: '' };

export function AdminSubjectsPage() {
  const { isAuthenticated, isAdmin } = useAuth();
  const [subjects, setSubjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  // Departments load separately from the table so the modal can explain why
  // the dropdown is temporarily empty instead of showing "No departments".
  const [referenceLoading, setReferenceLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setReferenceLoading(true);
    try {
      const [subjectsRes, departmentsRes] = await Promise.all([
        adminApi.subjects(),
        adminApi.departments(),
      ]);

      setSubjects(subjectsRes.data.subjects || []);
      setDepartments((departmentsRes.data.departments || []).map((department) => (
        typeof department === 'string'
          ? { name: department, code: '' }
          : department
      )));
    } catch (err) {
      const { message } = parseApiError(err, 'Failed to load subjects');
      setError(message);
    } finally {
      setLoading(false);
      setReferenceLoading(false);
    }
  }, []);

  // Re-read departments when the form opens so a department created moments
  // ago (in another tab or on the Departments page) is immediately available.
  const refreshDepartments = useCallback(async () => {
    setReferenceLoading(true);
    try {
      const res = await adminApi.departments();
      setDepartments((res.data.departments || []).map((department) => (
        typeof department === 'string'
          ? { name: department, code: '' }
          : department
      )));
    } catch (err) {
      const { message } = parseApiError(err, 'Failed to load departments');
      setError(message);
    } finally {
      setReferenceLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !isAdmin) return;
    fetchData();
  }, [isAuthenticated, isAdmin, fetchData]);

  const openCreate = () => {
    setEditingSubject(null);
    setFormData(EMPTY_FORM);
    setFieldErrors({});
    setError('');
    setSuccessMessage('');
    setShowModal(true);
    refreshDepartments();
  };

  const openEdit = (subject) => {
    setEditingSubject(subject);
    setFormData({
      name: subject.name || '',
      code: subject.code || '',
      department: subject.department || '',
      semester: subject.semester || '',
    });
    setFieldErrors({});
    setError('');
    setSuccessMessage('');
    setShowModal(true);
    refreshDepartments();
  };

  const closeModal = () => {
    if (submitting) return;
    setShowModal(false);
    setEditingSubject(null);
    setFormData(EMPTY_FORM);
    setFieldErrors({});
  };

  const validate = () => {
    const errors = {};
    if (formData.name.trim().length < 2) {
      errors.name = 'Subject name must be at least 2 characters';
    }
    if (!formData.department) {
      errors.department = 'Department is required';
    }
    if (!formData.semester) {
      errors.semester = 'Semester is required';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Keep the current department selectable even if it was removed from the
  // Departments page after this subject was created.
  const departmentOptions = departments.map((department) => ({
    value: department.name,
    label: department.code ? `${department.name} (${department.code})` : department.name,
  }));
  if (
    formData.department
    && !departments.some((department) => (
      String(department.name).toLowerCase() === formData.department.toLowerCase()
    ))
  ) {
    departmentOptions.unshift({
      value: formData.department,
      label: `${formData.department} (current)`,
    });
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !validate()) return;

    setSubmitting(true);
    setError('');
    setSuccessMessage('');

    const payload = {
      name: formData.name.trim(),
      code: formData.code.trim(),
      department: formData.department,
      semester: formData.semester,
    };

    try {
      if (editingSubject) {
        await adminApi.updateSubject(editingSubject._id || editingSubject.id, payload);
      } else {
        await adminApi.createSubject(payload);
      }

      setShowModal(false);
      setEditingSubject(null);
      setFormData(EMPTY_FORM);
      setFieldErrors({});
      setSuccessMessage(editingSubject ? 'Subject updated' : 'Subject created');
      fetchData();
    } catch (err) {
      const { message, fields } = parseApiError(err, 'Failed to save subject');
      if (Object.keys(fields).length > 0) {
        setFieldErrors(fields);
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (subject) => {
    if (!confirm(`Delete subject "${subject.name}"?`)) return;

    setError('');
    setSuccessMessage('');
    try {
      await adminApi.deleteSubject(subject._id || subject.id);
      setSuccessMessage('Subject deleted');
      fetchData();
    } catch (err) {
      const { message } = parseApiError(err, 'Failed to delete subject');
      setError(message);
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-12 text-center">
        <h3 className="font-display font-medium text-lg text-chalk mb-2">Access Denied</h3>
        <p className="text-chalk/60">Admin access required</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display font-medium text-2xl text-chalk">Subjects</h1>
          <p className="text-chalk/60">Manage subjects, semesters and teacher assignments</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4" />
          Add Subject
        </Button>
      </div>

      {successMessage && (
        <p className="text-sm text-sage" role="status">{successMessage}</p>
      )}
      {error && (
        <div className="p-3 bg-rust/10 border border-rust/30 rounded-lg text-rust text-sm" role="alert">
          {error}
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-amber-chalk mx-auto mb-2" />
              <p className="text-chalk/60">Loading subjects...</p>
            </div>
          ) : subjects.length === 0 ? (
            <div className="p-12 text-center">
              <BookOpen className="w-16 h-16 text-chalk/30 mx-auto mb-4" />
              <h3 className="font-display font-medium text-lg text-chalk mb-2">No subjects yet</h3>
              <p className="text-chalk/60 mb-6">Add a subject with its department and semester.</p>
              <Button onClick={openCreate}>
                <Plus className="w-4 h-4" />
                Add Subject
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-rule-line">
              {subjects.map((subject) => (
                <div
                  key={subject._id || subject.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-rule-line/20 transition-colors"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-10 h-10 bg-amber-chalk/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <BookOpen className="w-5 h-5 text-amber-chalk" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-chalk">{subject.name}</p>
                        {subject.code && (
                          <span className="px-2 py-0.5 text-xs text-chalk/60 bg-rule-line/40 rounded font-mono">
                            {subject.code}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-chalk/50">
                        {subject.department} · Semester {subject.semester}
                      </p>
                      <p className="text-xs text-chalk/40 mt-1">
                        {subject.teachers?.length
                          ? `Teachers: ${subject.teachers.map((teacher) => teacher.name).join(', ')}`
                          : 'No teachers assigned'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-auto">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(subject)} aria-label={`Edit ${subject.name}`}>
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(subject)}
                      className="text-rust hover:bg-rust/10"
                      aria-label={`Delete ${subject.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in">
          <div className="w-full max-w-md bg-chalkboard border border-rule-line rounded-xl p-6 animate-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display font-medium text-xl text-chalk">
                {editingSubject ? 'Edit Subject' : 'Add Subject'}
              </h2>
              <button onClick={closeModal} className="p-1 text-chalk/50 hover:text-chalk" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Subject Name"
                value={formData.name}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, name: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="e.g., Algorithms"
                error={fieldErrors.name}
                maxLength={100}
                required
              />
              <Input
                label="Subject Code"
                value={formData.code}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, code: e.target.value.toUpperCase() }));
                  setFieldErrors((prev) => ({ ...prev, code: undefined }));
                }}
                placeholder="e.g., ALGO"
                error={fieldErrors.code}
                maxLength={10}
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
                // A fresh install may have no Department records yet. The API
                // accepts the first department name so the administrator is
                // never blocked from adding the first subject.
                <Input
                  label="Department"
                  value={formData.department}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, department: e.target.value }));
                    setFieldErrors((prev) => ({ ...prev, department: undefined }));
                  }}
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
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, department: e.target.value }));
                    setFieldErrors((prev) => ({ ...prev, department: undefined }));
                  }}
                  placeholder="Select department"
                  options={departmentOptions}
                  error={fieldErrors.department}
                  disabled={submitting}
                  required
                />
              )}
              <Select
                label="Semester"
                value={formData.semester}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, semester: e.target.value }));
                  setFieldErrors((prev) => ({ ...prev, semester: undefined }));
                }}
                placeholder="Select semester"
                options={SEMESTERS.map((semester) => ({
                  value: semester,
                  label: `Semester ${semester}`,
                }))}
                error={fieldErrors.semester}
                disabled={submitting}
                required
              />

              {!referenceLoading && departments.length === 0 && (
                <p className="text-sm text-chalk/50 flex items-center gap-2">
                  <GraduationCap className="w-4 h-4" />
                  Tip: add this department on the Departments page so it appears in dropdowns.
                </p>
              )}

              <div className="flex gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={closeModal} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" loading={submitting} disabled={referenceLoading} className="flex-1">
                  {editingSubject ? 'Save Changes' : 'Create Subject'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
