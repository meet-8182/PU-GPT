/**
 * Helpers for scoping course documents to a student's academic profile.
 *
 * A student may only read material that matches BOTH their department and
 * semester. These helpers are shared by the Mongo document queries and the
 * Chroma retrieval filters so the same rules are applied everywhere.
 */

const WHITESPACE_RE = /\s+/g;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function titleCase(value) {
  return value.replace(/\S+/g, (word) => (
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  ));
}

/**
 * Chroma compares metadata exactly, so include the casing forms that older
 * uploads are likely to have used. Values still describe the same department
 * or semester; this never widens the match to a different one.
 */
function casingVariants(value) {
  return [...new Set([
    value,
    value.toLowerCase(),
    value.toUpperCase(),
    titleCase(value),
  ])];
}

function ordinalSuffix(number) {
  const mod100 = number % 100;
  if (mod100 >= 11 && mod100 <= 13) return 'th';
  switch (number % 10) {
    case 1: return 'st';
    case 2: return 'nd';
    case 3: return 'rd';
    default: return 'th';
  }
}

/**
 * Canonical display form for a department name: trimmed with collapsed
 * whitespace. Case is preserved so the UI keeps the name the administrator
 * entered; Mongo queries use a case-insensitive matcher instead.
 */
export function normalizeDepartment(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim().replace(WHITESPACE_RE, ' ');
}

/**
 * Canonical form for a semester value. Handles numbers, "2", "02",
 * "Semester 2", "sem 2" and ordinals such as "2nd" so values coming from the
 * profile dropdown, older records, and document uploads compare consistently.
 */
export function normalizeSemester(value) {
  if (value === null || value === undefined) return '';
  const text = String(value).trim().replace(WHITESPACE_RE, ' ');
  if (!text) return '';

  const prefixed = text.match(/^(?:semester|sem)\s*[-:]?\s*0*(\d{1,2})$/i);
  if (prefixed) return String(Number(prefixed[1]));

  const plain = text.match(/^0*(\d{1,2})$/);
  if (plain) return String(Number(plain[1]));

  const ordinal = text.match(/^0*(\d{1,2})(?:st|nd|rd|th)$/i);
  if (ordinal) return String(Number(ordinal[1]));

  return text;
}

/**
 * Returns the normalized academic scope, or null when the profile is
 * incomplete. Callers must treat null as "no documents" instead of falling
 * back to an unscoped query.
 */
export function getStudentScope(profile) {
  const department = normalizeDepartment(profile?.department);
  const semester = normalizeSemester(profile?.semester);
  if (!department || !semester) return null;
  return { department, semester };
}

export function departmentMatcher(value) {
  const normalized = normalizeDepartment(value);
  if (!normalized) return null;
  const pattern = normalized.split(' ').map(escapeRegExp).join('\\s+');
  return new RegExp(`^\\s*${pattern}\\s*$`, 'i');
}

export function semesterMatcher(value) {
  const normalized = normalizeSemester(value);
  if (!normalized) return null;
  if (/^\d+$/.test(normalized)) {
    const number = Number(normalized);
    return new RegExp(
      `^\\s*(?:(?:semester|sem)\\s*[-:]?\\s*)?0*${number}(?:st|nd|rd|th)?\\s*$`,
      'i'
    );
  }
  return new RegExp(`^\\s*${escapeRegExp(normalized)}\\s*$`, 'i');
}

/**
 * Builds a Mongo filter that requires the student's department AND semester.
 * Returns null when the profile is incomplete so callers cannot accidentally
 * query every document.
 */
export function buildStudentDocumentFilter(profile, extra = {}) {
  const scope = getStudentScope(profile);
  if (!scope) return null;
  return {
    ...extra,
    department: departmentMatcher(scope.department),
    semester: semesterMatcher(scope.semester),
  };
}

/**
 * Builds the exact-match filter passed to Chroma. Returns null when the
 * profile is incomplete.
 */
export function buildStudentRetrievalFilters(profile, subject, college) {
  const scope = getStudentScope(profile);
  if (!scope) return null;
  return {
    ...(college ? { college: String(college).trim() } : {}),
    ...(subject ? { subject } : {}),
    department: scope.department,
    semester: scope.semester,
  };
}

/**
 * Variants used for vector-store metadata. Older documents may have stored a
 * different casing or semester format, so the query accepts the common forms
 * while still never matching an unrelated value.
 */
export function departmentVariants(value) {
  const normalized = normalizeDepartment(value);
  if (!normalized) return [];
  return casingVariants(normalized);
}

export function semesterVariants(value) {
  const normalized = normalizeSemester(value);
  if (!normalized) return [];
  if (!/^\d+$/.test(normalized)) {
    return casingVariants(normalized);
  }

  const number = Number(normalized);
  return [...new Set([
    normalized,
    String(number).padStart(2, '0'),
    `Semester ${number}`,
    `semester ${number}`,
    `Sem ${number}`,
    `sem ${number}`,
    `${number}${ordinalSuffix(number)}`,
  ])];
}
