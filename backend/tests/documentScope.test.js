import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildStudentDocumentFilter,
  buildStudentRetrievalFilters,
  departmentMatcher,
  departmentVariants,
  getStudentScope,
  normalizeDepartment,
  normalizeSemester,
  semesterMatcher,
  semesterVariants,
} from '../src/utils/documentScope.js';
import { buildChromaWhere } from '../src/services/ingestion.js';

test('normalizeDepartment trims and collapses whitespace', () => {
  assert.equal(normalizeDepartment('  Computer   Engineering  '), 'Computer Engineering');
  assert.equal(normalizeDepartment(null), '');
  assert.equal(normalizeDepartment(undefined), '');
  assert.equal(normalizeDepartment('   '), '');
});

test('normalizeSemester accepts the forms used by profiles, uploads and legacy data', () => {
  assert.equal(normalizeSemester('2'), '2');
  assert.equal(normalizeSemester('02'), '2');
  assert.equal(normalizeSemester('Semester 2'), '2');
  assert.equal(normalizeSemester('semester 02'), '2');
  assert.equal(normalizeSemester('sem 2'), '2');
  assert.equal(normalizeSemester('sem - 3'), '3');
  assert.equal(normalizeSemester('2nd'), '2');
  assert.equal(normalizeSemester(4), '4');
  assert.equal(normalizeSemester('odd'), 'odd');
  assert.equal(normalizeSemester(null), '');
});

test('getStudentScope requires both department and semester', () => {
  assert.deepEqual(
    getStudentScope({ department: ' Computer  Engineering ', semester: 'Semester 2' }),
    { department: 'Computer Engineering', semester: '2' }
  );
  assert.equal(getStudentScope({ department: 'Computer Engineering' }), null);
  assert.equal(getStudentScope({ semester: '2' }), null);
  assert.equal(getStudentScope({ department: '   ', semester: '2' }), null);
  assert.equal(getStudentScope(null), null);
});

test('buildStudentDocumentFilter returns null instead of an unscoped query', () => {
  assert.equal(buildStudentDocumentFilter({}), null);
  assert.equal(buildStudentDocumentFilter({ department: 'Computer Engineering' }), null);
  assert.equal(buildStudentDocumentFilter({ semester: '2' }), null);
  assert.equal(buildStudentDocumentFilter(null), null);
});

test('buildStudentDocumentFilter matches department and semester, not unrelated documents', () => {
  const filter = buildStudentDocumentFilter(
    { department: 'Computer Engineering', semester: 'Semester 2' },
    { status: 'indexed' }
  );

  assert.equal(filter.status, 'indexed');
  assert.ok(filter.department instanceof RegExp);
  assert.ok(filter.semester instanceof RegExp);

  // Same department with different casing/whitespace still matches.
  assert.equal(filter.department.test('  computer   engineering '), true);
  // Different department never matches.
  assert.equal(filter.department.test('Mechanical Engineering'), false);

  // Semester spellings that mean "2" match.
  assert.equal(filter.semester.test('2'), true);
  assert.equal(filter.semester.test('02'), true);
  assert.equal(filter.semester.test('Semester 2'), true);
  assert.equal(filter.semester.test('sem 2'), true);
  assert.equal(filter.semester.test('2nd'), true);
  // A different semester never matches.
  assert.equal(filter.semester.test('3'), false);
  assert.equal(filter.semester.test('Semester 3'), false);
});

test('legacy documents with missing metadata never match a scoped filter', () => {
  const filter = buildStudentDocumentFilter({
    department: 'Computer Engineering',
    semester: '2',
  });

  const legacyDocument = { status: 'indexed' };
  assert.equal(filter.department.test(legacyDocument.department), false);
  assert.equal(filter.semester.test(legacyDocument.semester), false);
});

test('buildStudentRetrievalFilters always carries department and semester', () => {
  assert.equal(buildStudentRetrievalFilters({}, 'Data Structures', 'Parul University'), null);
  assert.equal(
    buildStudentRetrievalFilters({ department: 'Computer Engineering' }, 'Data Structures', 'Parul University'),
    null
  );

  assert.deepEqual(
    buildStudentRetrievalFilters(
      { department: 'Computer Engineering', semester: 'Semester 2' },
      'Data Structures',
      'Parul University'
    ),
    {
      college: 'Parul University',
      subject: 'Data Structures',
      department: 'Computer Engineering',
      semester: '2',
    }
  );
});

test('matchers are anchored and do not accept unrelated values', () => {
  assert.equal(departmentMatcher('Computer Engineering').test('Computer Engineering'), true);
  assert.equal(departmentMatcher('Computer Engineering').test('Computer Engineering Extra'), false);
  assert.equal(semesterMatcher('2').test('Semester 2'), true);
  assert.equal(semesterMatcher('2').test('Semester 12'), false);
  assert.equal(semesterMatcher('2').test('Semester 3'), false);
});

test('variants cover known legacy spellings without inventing new values', () => {
  assert.deepEqual(departmentVariants('Computer Engineering').sort(), [
    'COMPUTER ENGINEERING',
    'Computer Engineering',
    'computer engineering',
  ]);
  assert.ok(semesterVariants('2').includes('2'));
  assert.ok(semesterVariants('2').includes('02'));
  assert.ok(semesterVariants('2').includes('Semester 2'));
  assert.ok(semesterVariants('2').includes('2nd'));
  assert.equal(semesterVariants('2').includes('3'), false);
});

test('variants include every casing of the same department, never another one', () => {
  assert.ok(departmentVariants('computer engineering').includes('Computer Engineering'));
  assert.ok(departmentVariants('COMPUTER ENGINEERING').includes('Computer Engineering'));
  assert.ok(departmentVariants('Computer Engineering').includes('computer engineering'));
  assert.equal(departmentVariants('Computer Engineering').includes('Mechanical Engineering'), false);
});

test('buildChromaWhere composes department AND semester conditions', () => {
  assert.equal(buildChromaWhere({}), undefined);
  assert.equal(buildChromaWhere(), undefined);

  const where = buildChromaWhere({
    college: 'Parul University',
    subject: 'Data Structures',
    department: 'Computer Engineering',
    semester: '2',
  });

  assert.ok(Array.isArray(where.$and));
  const conditions = where.$and;

  assert.deepEqual(
    conditions.find((condition) => condition.college),
    { college: { $eq: 'Parul University' } }
  );
  assert.deepEqual(
    conditions.find((condition) => condition.subject),
    { subject: { $eq: 'Data Structures' } }
  );

  const departmentCondition = conditions.find((condition) => condition.department);
  const semesterCondition = conditions.find((condition) => condition.semester);
  assert.ok(departmentCondition.department.$in.includes('Computer Engineering'));
  assert.ok(departmentCondition.department.$in.includes('computer engineering'));
  assert.ok(semesterCondition.semester.$in.includes('2'));
  assert.ok(semesterCondition.semester.$in.includes('Semester 2'));
});

test('buildChromaWhere only adds the conditions it receives', () => {
  const where = buildChromaWhere({ subject: 'Data Structures' });
  assert.deepEqual(where, { subject: { $eq: 'Data Structures' } });
  assert.equal(where.department, undefined);
  assert.equal(where.semester, undefined);
});
