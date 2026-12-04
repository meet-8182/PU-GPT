import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

import { Subject, User } from '../src/models/index.js';
import {
  removeSubjectNameFromTeachers,
  renameSubjectForTeachers,
  syncTeacherSubjects,
} from '../src/services/subjectAssignments.js';
import {
  SUPPORTED_SEMESTERS,
  checkRoleChangeAllowed,
  createTeacherSchema,
  departmentsMatch,
  isSupportedSemester,
  mergeTeacherSubjectNames,
  roleUpdateSchema,
  subjectSchema,
  subjectUpdateSchema,
  teacherAssignmentSchema,
} from '../src/utils/adminValidation.js';
import { authorize } from '../src/middleware/auth.js';

const VALID_TEACHER = {
  name: 'Dr. Jane Smith',
  email: 'jane@example.com',
  password: 'Password123',
  department: 'Computer Science',
  subjectIds: ['64b000000000000000000001'],
};

test('subjectSchema requires a valid semester and stores it canonically', () => {
  const parsed = subjectSchema.parse({
    name: 'Algorithms',
    code: 'algo',
    department: 'Computer Science',
    semester: 'Semester 02',
  });

  assert.equal(parsed.semester, '2');
  assert.equal(parsed.code, 'algo');

  const missing = subjectSchema.safeParse({
    name: 'Algorithms',
    department: 'Computer Science',
  });
  assert.equal(missing.success, false);
  assert.ok(missing.error.issues.some((issue) => issue.path.join('.') === 'semester'));

  const unsupported = subjectSchema.safeParse({
    name: 'Algorithms',
    department: 'Computer Science',
    semester: '9',
  });
  assert.equal(unsupported.success, false);
  assert.ok(unsupported.error.issues.some((issue) => /semester/i.test(issue.message)));
});

test('all supported semesters are accepted and normalized', () => {
  for (const semester of SUPPORTED_SEMESTERS) {
    assert.equal(isSupportedSemester(semester), true);
    const parsed = subjectSchema.parse({
      name: `Subject ${semester}`,
      department: 'Computer Science',
      semester,
    });
    assert.equal(parsed.semester, semester);
  }

  assert.equal(isSupportedSemester(' 3 '), true);
  assert.equal(isSupportedSemester('10'), false);
  assert.equal(isSupportedSemester(''), false);
});

test('editing a subject can change its semester', () => {
  const parsed = subjectUpdateSchema.parse({ semester: '4' });
  assert.equal(parsed.semester, '4');
});

test('teacher creation reports field-specific validation messages', () => {
  const result = createTeacherSchema.safeParse({
    name: 'A',
    email: 'not-an-email',
    password: 'short',
  });

  assert.equal(result.success, false);
  const fields = result.error.issues.map((issue) => issue.path.join('.'));
  assert.ok(fields.includes('name'));
  assert.ok(fields.includes('email'));
  assert.ok(fields.includes('password'));
  assert.ok(fields.includes('department'));

  const missingSubjects = createTeacherSchema.safeParse({
    name: 'Dr. Jane Smith',
    email: 'jane@example.com',
    password: 'Password123',
    department: 'Computer Science',
  });
  assert.equal(missingSubjects.success, false);
  assert.ok(
    missingSubjects.error.issues.some((issue) => issue.path.join('.') === 'subjects')
  );
});

test('teacher creation accepts subject IDs and does not mutate the payload', () => {
  const parsed = createTeacherSchema.parse(VALID_TEACHER);
  assert.deepEqual(parsed.subjectIds, VALID_TEACHER.subjectIds);
  assert.equal(parsed.department, 'Computer Science');
});

test('teacher assignment schema defaults to an empty assignment list', () => {
  assert.deepEqual(teacherAssignmentSchema.parse({}), { subjectIds: [] });
  assert.deepEqual(
    teacherAssignmentSchema.parse({ subjectIds: ['64b000000000000000000001'] }).subjectIds,
    ['64b000000000000000000001']
  );
});

test('role updates only accept the three supported roles', () => {
  assert.equal(roleUpdateSchema.safeParse({ role: 'teacher' }).success, true);
  assert.equal(roleUpdateSchema.safeParse({ role: 'superadmin' }).success, false);
  assert.equal(roleUpdateSchema.safeParse({ role: 'admin', extra: true }).success, false);
});

test('only admins can change roles and nobody can change their own role', () => {
  assert.deepEqual(
    checkRoleChangeAllowed({
      actorId: 'a',
      actorRole: 'admin',
      targetId: 'b',
      newRole: 'teacher',
    }),
    { allowed: true }
  );

  const self = checkRoleChangeAllowed({
    actorId: 'a',
    actorRole: 'admin',
    targetId: 'a',
    newRole: 'admin',
  });
  assert.equal(self.allowed, false);
  assert.match(self.error, /own role/i);

  const teacher = checkRoleChangeAllowed({
    actorId: 'a',
    actorRole: 'teacher',
    targetId: 'b',
    newRole: 'admin',
  });
  assert.equal(teacher.allowed, false);
  assert.equal(teacher.status, 403);
});

test('admin authorization middleware rejects non-admin roles', () => {
  const invoke = (role) => {
    let status = null;
    let nextCalled = false;
    const req = { user: role ? { role } : undefined };
    const res = {
      status(code) { status = code; return this; },
      json() { return this; },
    };

    authorize('admin')(req, res, () => { nextCalled = true; });
    return { status, nextCalled };
  };

  assert.deepEqual(invoke('admin'), { status: null, nextCalled: true });
  assert.deepEqual(invoke('teacher'), { status: 403, nextCalled: false });
  assert.deepEqual(invoke('student'), { status: 403, nextCalled: false });
  assert.deepEqual(invoke(null), { status: 401, nextCalled: false });
});

test('mergeTeacherSubjectNames de-duplicates case-insensitively', () => {
  assert.deepEqual(
    mergeTeacherSubjectNames({
      assignedNames: ['Algorithms', 'Data Structures'],
      legacyNames: ['algorithms', 'Operating Systems'],
    }),
    ['Algorithms', 'Data Structures', 'Operating Systems']
  );
});

test('departmentsMatch compares names case- and whitespace-insensitively', () => {
  assert.equal(departmentsMatch(' Computer   Science ', 'computer science'), true);
  assert.equal(departmentsMatch('Computer Science', 'Information Technology'), false);
  assert.equal(departmentsMatch('', 'Computer Science'), true);
});

test('Subject model requires name, department and semester and normalizes values', () => {
  const subject = new Subject({
    name: '  Algorithms ',
    department: '  Computer   Science ',
    semester: 'Semester 02',
  });

  assert.equal(subject.validateSync(), undefined);
  assert.equal(subject.name, 'Algorithms');
  assert.equal(subject.department, 'Computer Science');
  assert.equal(subject.semester, '2');

  const invalid = new Subject({ name: '', department: '', semester: '' });
  const error = invalid.validateSync();
  assert.ok(error);
  assert.ok(error.errors.name);
  assert.ok(error.errors.department);
  assert.ok(error.errors.semester);
});

test('syncing a teacher keeps assigned subjects and legacy names, dropping stale known names', async (t) => {
  t.after(() => mock.restoreAll());

  mock.method(Subject, 'find', () => ({
    select: () => ({
      lean: async () => [{ name: 'Algorithms' }],
    }),
  }));
  mock.method(Subject, 'distinct', async () => ['Algorithms', 'Data Structures']);
  mock.method(User, 'findById', () => ({
    select: () => ({
      lean: async () => ({
        subjects: ['Algorithms', 'Data Structures', 'Old Legacy Subject'],
      }),
    }),
  }));

  let update = null;
  mock.method(User, 'updateOne', async (filter, payload) => {
    update = { filter, payload };
    return { modifiedCount: 1 };
  });

  const names = await syncTeacherSubjects('teacher-1');

  assert.deepEqual(names, ['Algorithms', 'Old Legacy Subject']);
  assert.deepEqual(update, {
    filter: { _id: 'teacher-1' },
    payload: { $set: { subjects: ['Algorithms', 'Old Legacy Subject'] } },
  });
});

test('removing and renaming a subject updates only the assigned teachers', async (t) => {
  t.after(() => mock.restoreAll());

  const calls = [];
  mock.method(User, 'updateMany', async (filter, payload) => {
    calls.push({ filter, payload });
    return { modifiedCount: 1 };
  });

  await removeSubjectNameFromTeachers(['teacher-1', 'teacher-2'], ' Algorithms ');
  assert.deepEqual(calls[0], {
    filter: { _id: { $in: ['teacher-1', 'teacher-2'] } },
    payload: { $pull: { subjects: 'Algorithms' } },
  });

  calls.length = 0;
  await renameSubjectForTeachers(['teacher-1'], 'Algorithms', 'Advanced Algorithms');
  assert.deepEqual(calls.map((call) => call.payload), [
    { $pull: { subjects: 'Algorithms' } },
    { $addToSet: { subjects: 'Advanced Algorithms' } },
  ]);
});

