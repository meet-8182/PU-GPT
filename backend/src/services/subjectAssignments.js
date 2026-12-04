import { Subject, User } from '../models/index.js';
import { mergeTeacherSubjectNames, normalizeSubjectName } from '../utils/adminValidation.js';

/**
 * Rebuilds the denormalized User.subjects list from the Subject collection.
 *
 * Subject records are authoritative for assigned subjects. Names that do not
 * correspond to any Subject record are treated as legacy free-text subjects
 * and preserved, so upgrading does not silently drop existing assignments.
 */
export async function syncTeacherSubjects(teacherId) {
  const [assigned, knownNames, teacher] = await Promise.all([
    Subject.find({ teachers: teacherId }).select('name').lean(),
    Subject.distinct('name'),
    User.findById(teacherId).select('subjects').lean(),
  ]);

  if (!teacher) return [];

  const known = new Set(knownNames.map((name) => String(name).toLowerCase()));
  const legacyNames = (teacher.subjects || []).filter(
    (name) => !known.has(String(name).toLowerCase())
  );

  const names = mergeTeacherSubjectNames({
    assignedNames: assigned.map((subject) => subject.name),
    legacyNames,
  });

  await User.updateOne({ _id: teacherId }, { $set: { subjects: names } });
  return names;
}

/** Removes a subject name from teachers that were assigned to it. */
export async function removeSubjectNameFromTeachers(teacherIds, name) {
  const normalized = normalizeSubjectName(name);
  if (!normalized || !teacherIds?.length) return;

  await User.updateMany(
    { _id: { $in: teacherIds } },
    { $pull: { subjects: normalized } }
  );
}

/** Renames the cached subject string for teachers assigned to a subject. */
export async function renameSubjectForTeachers(teacherIds, oldName, newName) {
  const previous = normalizeSubjectName(oldName);
  const next = normalizeSubjectName(newName);
  if (!teacherIds?.length || !next) return;

  if (previous && previous !== next) {
    await User.updateMany(
      { _id: { $in: teacherIds } },
      { $pull: { subjects: previous } }
    );
  }

  await User.updateMany(
    { _id: { $in: teacherIds } },
    { $addToSet: { subjects: next } }
  );
}
