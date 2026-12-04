import { z } from 'zod';
import { normalizeDepartment, normalizeSemester } from './documentScope.js';

/**
 * Semesters supported by the existing course structure (the same 1-8 range
 * used by the student settings and library filters).
 */
export const SUPPORTED_SEMESTERS = ['1', '2', '3', '4', '5', '6', '7', '8'];

const objectIdPattern = /^[a-f\d]{24}$/i;

export const objectIdSchema = z
  .string({ error: 'Invalid ID' })
  .regex(objectIdPattern, 'Invalid ID');

export function normalizeSubjectName(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim().replace(/\s+/g, ' ');
}

export function isSupportedSemester(value) {
  const normalized = normalizeSemester(value);
  return SUPPORTED_SEMESTERS.includes(normalized);
}

/** De-duplicates assigned + legacy subject names, ignoring case. */
export function mergeTeacherSubjectNames({ assignedNames = [], legacyNames = [] } = {}) {
  const seen = new Set();
  const merged = [];

  for (const value of [...assignedNames, ...legacyNames]) {
    const name = normalizeSubjectName(value);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(name);
  }

  return merged;
}

const requiredString = (label, min = 1, max = 100) => z
  .string({ error: `${label} is required` })
  .trim()
  .min(min, `${label} must be at least ${min} characters`)
  .max(max, `${label} must be at most ${max} characters`);

export const semesterSchema = z
  .string({ error: 'Semester is required' })
  .trim()
  .refine(isSupportedSemester, { message: 'Select a valid semester (1-8)' })
  .transform((value) => normalizeSemester(value));

export const createTeacherSchema = z.object({
  name: requiredString('Full name', 2, 100),
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .email('Enter a valid email address')
    .max(254, 'Email is too long'),
  password: z
    .string({ error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(100, 'Password must be at most 100 characters'),
  department: requiredString('Department', 2, 100),
  subjectIds: z
    .array(objectIdSchema, { error: 'Select at least one subject' })
    .min(1, 'Select at least one subject')
    .max(50, 'A teacher cannot have more than 50 subjects')
    .optional(),
  // Backwards-compatible free-text names. New clients should send subjectIds.
  subjects: z
    .array(z.string().trim().min(1), { error: 'Select at least one subject' })
    .min(1, 'Select at least one subject')
    .max(50, 'A teacher cannot have more than 50 subjects')
    .optional(),
}).strict().refine(
  (data) => (data.subjectIds?.length || 0) + (data.subjects?.length || 0) > 0,
  { message: 'Select at least one subject', path: ['subjects'] }
);

export const subjectSchema = z.object({
  name: requiredString('Subject name', 2, 100),
  code: z
    .string()
    .trim()
    .max(10, 'Subject code must be at most 10 characters')
    .optional()
    .default(''),
  department: requiredString('Department', 2, 100),
  semester: semesterSchema,
  teacherIds: z.array(objectIdSchema, { error: 'Invalid teacher selection' }).max(50).optional(),
}).strict();

export const subjectUpdateSchema = z.object({
  name: requiredString('Subject name', 2, 100).optional(),
  code: z
    .string()
    .trim()
    .max(10, 'Subject code must be at most 10 characters')
    .optional(),
  department: requiredString('Department', 2, 100).optional(),
  semester: semesterSchema.optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Provide at least one field to update' }
);

export const teacherAssignmentSchema = z.object({
  subjectIds: z
    .array(objectIdSchema, { error: 'Select subjects to assign' })
    .max(50, 'A teacher cannot have more than 50 subjects')
    .default([]),
  legacySubjects: z
    .array(z.string().trim().min(1).max(100))
    .max(50, 'A teacher cannot have more than 50 subjects')
    .optional(),
}).strict();

export const roleUpdateSchema = z.object({
  role: z.enum(['student', 'teacher', 'admin'], { error: 'Select a valid role' }),
}).strict();

/**
 * Central authorization rule for role changes. Only admins may change roles,
 * and nobody may change their own role (which prevents self-elevation).
 */
export function checkRoleChangeAllowed({ actorId, actorRole, targetId, newRole } = {}) {
  if (actorRole !== 'admin') {
    return { allowed: false, status: 403, error: 'Insufficient permissions' };
  }
  if (String(actorId) === String(targetId)) {
    return { allowed: false, status: 400, error: 'You cannot change your own role' };
  }
  if (!['student', 'teacher', 'admin'].includes(newRole)) {
    return { allowed: false, status: 400, error: 'Select a valid role' };
  }
  return { allowed: true };
}

/** Asserts that a subject's department and a teacher's department agree. */
export function departmentsMatch(a, b) {
  const left = normalizeDepartment(a).toLowerCase();
  const right = normalizeDepartment(b).toLowerCase();
  return !left || !right || left === right;
}
