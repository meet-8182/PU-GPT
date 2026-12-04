import { z } from 'zod';
import express from 'express';
import { User, Document, Department, Subject } from '../models/index.js';
import {
  requireAuth,
  authorize,
  validate,
  validateQuery,
  validateParams,
  AppError,
} from '../middleware/index.js';
import { config } from '../config/index.js';
import { chroma } from '../services/ingestion.js';
import {
  departmentMatcher,
  normalizeDepartment,
  semesterMatcher,
} from '../utils/documentScope.js';
import {
  checkRoleChangeAllowed,
  createTeacherSchema,
  departmentsMatch,
  mergeTeacherSubjectNames,
  normalizeSubjectName,
  objectIdSchema,
  roleUpdateSchema,
  subjectSchema,
  subjectUpdateSchema,
  teacherAssignmentSchema,
} from '../utils/adminValidation.js';
import {
  removeSubjectNameFromTeachers,
  renameSubjectForTeachers,
  syncTeacherSubjects,
} from '../services/subjectAssignments.js';

const router = express.Router();

// Every route in this router requires an authenticated administrator.
router.use(requireAuth, authorize('admin'));

// Debug endpoint
router.get('/debug/health', async (req, res, next) => {
  try {
    console.log('=== DEBUG HEALTH CHECK ===');

    // Test chroma import
    console.log('Testing chroma import...');
    const {ChromaClient} = await import('chromadb');
    const testChroma = new ChromaClient({path: config.chromaUrl});
    const collections = await testChroma.listCollections();
    console.log('Direct Chroma test:', collections.length);

    // Test ingestion service chroma
    console.log('Testing ingestion chroma...');
    const ingestionChroma = (await import('../services/ingestion.js')).chroma;
    const collections2 = await ingestionChroma.listCollections();
    console.log('Ingestion Chroma test:', collections2.length);

    // Test ollama
    console.log('Testing Ollama...');
    const ollamaRes = await fetch(config.ollamaHost + '/api/tags');
    const ollamaData = await ollamaRes.json();
    console.log('Ollama models:', ollamaData.models?.map(m => m.name) || []);

    res.json({status: 'ok'});
  } catch (err) {
    console.error('Debug health error:', err);
    // Do not expose stack traces or internal error details.
    next(new AppError('Health check failed', 500));
  }
});

const departmentSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(10).toUpperCase(),
});

const departmentNameSchema = z.object({
  name: z.string().min(1).max(100),
});

const userIdSchema = z.object({
  id: objectIdSchema,
});

const subjectIdSchema = z.object({
  id: objectIdSchema,
});

const teacherSubjectParamsSchema = z.object({
  id: objectIdSchema,
  subjectId: objectIdSchema,
});

async function getKnownDepartmentNames() {
  const [stored, assigned] = await Promise.all([
    Department.find().select('name').lean(),
    User.distinct('department', { department: { $nin: [null, ''] } }),
  ]);

  return [...new Set([
    ...stored.map((department) => department.name),
    ...assigned,
  ].filter(Boolean))];
}

/**
 * Department names must come from the existing department structure. When no
 * departments exist yet we allow the first one to be created, which keeps a
 * fresh install usable.
 */
async function assertKnownDepartment(name) {
  const normalized = normalizeDepartment(name);
  const known = await getKnownDepartmentNames();

  const match = known.find(
    (department) => normalizeDepartment(department).toLowerCase() === normalized.toLowerCase()
  );

  if (known.length > 0 && !match) {
    throw new AppError(`Department "${normalized}" was not found`, 400);
  }

  return match ? normalizeDepartment(match) : normalized;
}

function toSubjectDto(subject) {
  return {
    _id: subject._id,
    id: subject._id,
    name: subject.name,
    code: subject.code || '',
    department: subject.department,
    semester: subject.semester,
    teachers: (subject.teachers || []).map((teacher) => ({
      _id: teacher._id || teacher,
      id: teacher._id || teacher,
      name: teacher.name,
      email: teacher.email,
    })),
  };
}

async function findTeacherOrThrow(id) {
  const teacher = await User.findOne({ _id: id, role: 'teacher' })
    .select('name email department subjects')
    .lean();

  if (!teacher) throw new AppError('Teacher not found', 404);
  return teacher;
}

async function buildTeacherSubjectsPayload(teacher) {
  const subjects = await Subject.find({ teachers: teacher._id })
    .select('name code department semester')
    .sort({ name: 1 })
    .lean();

  const assignedNames = new Set(subjects.map((subject) => String(subject.name).toLowerCase()));
  const legacySubjects = (teacher.subjects || []).filter(
    (name) => !assignedNames.has(String(name).toLowerCase())
  );

  return {
    teacher: {
      id: teacher._id,
      name: teacher.name,
      email: teacher.email,
      department: teacher.department,
    },
    subjects: subjects.map((subject) => ({
      id: subject._id,
      _id: subject._id,
      name: subject.name,
      code: subject.code || '',
      department: subject.department,
      semester: subject.semester,
    })),
    legacySubjects,
  };
}

router.get('/departments', async (req, res, next) => {
  try {
    const [stored, userDepartments] = await Promise.all([
      Department.find().select('name code').lean(),
      User.distinct('department', { role: { $in: ['teacher', 'student'] } }),
    ]);

    // Departments created from the admin page live in their own collection,
    // while departments assigned to users are still discovered from user
    // records. Merge both sources and de-duplicate case-insensitively, keeping
    // the stored entry (which carries the code) when a name appears in both.
    const byName = new Map();
    for (const dept of stored) {
      if (dept.name) {
        byName.set(dept.name.toLowerCase(), { name: dept.name, code: dept.code || '' });
      }
    }
    for (const name of userDepartments) {
      if (name && !byName.has(name.toLowerCase())) {
        byName.set(name.toLowerCase(), { name, code: '' });
      }
    }

    const departments = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
    res.json({ departments });
  } catch (error) {
    next(error);
  }
});

router.post('/departments', validate(departmentSchema), async (req, res, next) => {
  try {
    const { name, code } = req.body;

    const existing = await Department.findOne({ name })
      .collation({ locale: 'en', strength: 2 });
    if (existing) {
      throw new AppError('A department with this name already exists', 409);
    }

    const department = await Department.create({ name, code });
    res.status(201).json({ department });
  } catch (error) {
    if (error.code === 11000) {
      return next(new AppError('A department with this name already exists', 409));
    }
    next(error);
  }
});

router.patch('/departments/:name', validateParams(departmentNameSchema), validate(departmentSchema), async (req, res, next) => {
  try {
    const originalName = req.params.name;
    const { name, code } = req.body;

    const department = await Department.findOne({ name: originalName })
      .collation({ locale: 'en', strength: 2 });

    // Departments that only exist on user records are not in the collection
    // yet; register them on first edit instead of failing.
    if (!department) {
      const created = await Department.create({ name, code });
      if (originalName !== name) {
        await User.updateMany({ department: originalName }, { $set: { department: name } });
      }
      return res.status(201).json({ department: created });
    }

    const conflict = await Department.findOne({
      _id: { $ne: department._id },
      name,
    }).collation({ locale: 'en', strength: 2 });
    if (conflict) {
      throw new AppError('A department with this name already exists', 409);
    }

    department.name = name;
    department.code = code;
    department.updatedAt = Date.now();
    await department.save();

    if (originalName !== name) {
      await User.updateMany({ department: originalName }, { $set: { department: name } });
    }

    res.json({ department });
  } catch (error) {
    if (error.code === 11000) {
      return next(new AppError('A department with this name already exists', 409));
    }
    next(error);
  }
});

router.get('/subjects', validateQuery(z.object({
  department: z.string().max(100).optional().or(z.literal('')),
  semester: z.string().max(50).optional().or(z.literal('')),
}).transform((data) => ({
  department: data.department || undefined,
  semester: data.semester || undefined,
}))), async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.department) {
      const matcher = departmentMatcher(req.query.department);
      if (!matcher) {
        throw new AppError('Invalid department filter', 400);
      }
      filter.department = matcher;
    }
    if (req.query.semester) {
      const matcher = semesterMatcher(req.query.semester);
      if (!matcher) {
        throw new AppError('Invalid semester filter', 400);
      }
      filter.semester = matcher;
    }

    const subjects = await Subject.find(filter)
      .populate('teachers', 'name email')
      .sort({ department: 1, semester: 1, name: 1 })
      .lean();

    res.json({ subjects: subjects.map(toSubjectDto) });
  } catch (error) {
    next(error);
  }
});

router.post('/subjects', validate(subjectSchema), async (req, res, next) => {
  try {
    const { name, code, department, semester, teacherIds } = req.body;
    const normalizedDepartment = await assertKnownDepartment(department);
    const normalizedName = normalizeSubjectName(name);

    const existing = await Subject.findOne({
      name: normalizedName,
      department: normalizedDepartment,
      semester,
    }).collation({ locale: 'en', strength: 2 });

    if (existing) {
      throw new AppError('A subject with this name already exists for this department and semester', 409);
    }

    let teachers = [];
    if (teacherIds?.length) {
      teachers = await User.find({ _id: { $in: teacherIds }, role: 'teacher' })
        .select('_id name department')
        .lean();

      if (teachers.length !== new Set(teacherIds).size) {
        throw new AppError('One or more selected teachers were not found', 400);
      }

      const mismatch = teachers.find((teacher) => (
        teacher.department
        && !departmentsMatch(teacher.department, normalizedDepartment)
      ));
      if (mismatch) {
        throw new AppError(
          `${mismatch.name} belongs to ${mismatch.department}, not ${normalizedDepartment}`,
          400
        );
      }
    }

    const subject = await Subject.create({
      name: normalizedName,
      code: code || '',
      department: normalizedDepartment,
      semester,
      teachers: teachers.map((teacher) => teacher._id),
    });

    for (const teacher of teachers) {
      await syncTeacherSubjects(teacher._id);
    }

    await subject.populate('teachers', 'name email');
    res.status(201).json({ subject: toSubjectDto(subject) });
  } catch (error) {
    if (error.code === 11000) {
      return next(new AppError('A subject with this name already exists for this department and semester', 409));
    }
    next(error);
  }
});

router.patch('/subjects/:id', validateParams(subjectIdSchema), validate(subjectUpdateSchema), async (req, res, next) => {
  try {
    const subject = await Subject.findById(req.params.id);
    if (!subject) throw new AppError('Subject not found', 404);

    const updates = { ...req.body };
    if (updates.name !== undefined) updates.name = normalizeSubjectName(updates.name);
    if (updates.code !== undefined) updates.code = updates.code.trim().toUpperCase();
    if (updates.department !== undefined) {
      updates.department = await assertKnownDepartment(updates.department);
    }

    const nextName = updates.name ?? subject.name;
    const nextDepartment = updates.department ?? subject.department;
    const nextSemester = updates.semester ?? subject.semester;

    const conflict = await Subject.findOne({
      _id: { $ne: subject._id },
      name: nextName,
      department: nextDepartment,
      semester: nextSemester,
    }).collation({ locale: 'en', strength: 2 });

    if (conflict) {
      throw new AppError('A subject with this name already exists for this department and semester', 409);
    }

    if (updates.department && !departmentsMatch(updates.department, subject.department)) {
      const assigned = await User.find({ _id: { $in: subject.teachers } })
        .select('name department')
        .lean();
      const mismatch = assigned.find(
        (teacher) => teacher.department && !departmentsMatch(teacher.department, updates.department)
      );
      if (mismatch) {
        throw new AppError(
          `Remove ${mismatch.name} from this subject before changing its department`,
          400
        );
      }
    }

    const previousName = subject.name;
    Object.assign(subject, updates, { updatedAt: new Date() });
    await subject.save();

    if (previousName !== subject.name) {
      await renameSubjectForTeachers(subject.teachers, previousName, subject.name);
    }
    for (const teacherId of subject.teachers) {
      await syncTeacherSubjects(teacherId);
    }

    await subject.populate('teachers', 'name email');
    res.json({ subject: toSubjectDto(subject) });
  } catch (error) {
    if (error.code === 11000) {
      return next(new AppError('A subject with this name already exists for this department and semester', 409));
    }
    next(error);
  }
});

router.delete('/subjects/:id', validateParams(subjectIdSchema), async (req, res, next) => {
  try {
    const subject = await Subject.findById(req.params.id);
    if (!subject) throw new AppError('Subject not found', 404);

    await removeSubjectNameFromTeachers(subject.teachers, subject.name);
    await subject.deleteOne();

    for (const teacherId of subject.teachers) {
      await syncTeacherSubjects(teacherId);
    }

    res.json({ message: 'Subject deleted' });
  } catch (error) {
    next(error);
  }
});

router.delete('/departments/:name', validateParams(departmentNameSchema), async (req, res, next) => {
  try {
    // Express has already URL-decoded route params; decodeURIComponent() here
    // would double-decode attacker-controlled input.
    const name = req.params.name;
    const [result, departmentResult] = await Promise.all([
      User.updateMany(
        { department: name },
        { $unset: { department: 1 } }
      ),
      Department.deleteMany({ name }),
    ]);
    res.json({ message: 'Department removed from users', modifiedCount: result.modifiedCount, deletedCount: departmentResult.deletedCount });
  } catch (error) {
    next(error);
  }
});

// Role is optional and defaults to teacher so the legacy /teachers endpoint
// (and any existing clients) keep working exactly as before.
const createUserSchema = createTeacherSchema.extend({
  role: z.enum(['student', 'teacher', 'admin']).optional().default('teacher'),
});

async function createUser(req, res, next) {
  try {
<<<<<<< HEAD
    const { name, email, password, department, subjects, role = 'teacher' } = req.body;
=======
    const { name, email, password, department, subjectIds, subjects } = req.body;
>>>>>>> f7f14cea70d36897cfb78cb4af6a075c638b06f6
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedDepartment = await assertKnownDepartment(department);

    // Check for existing user
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      throw new AppError('A user with this email already exists', 409);
    }

    const subjectById = new Map();
    if (subjectIds?.length) {
      const uniqueIds = [...new Set(subjectIds.map((id) => String(id)))];
      const selected = await Subject.find({ _id: { $in: uniqueIds } });

      if (selected.length !== uniqueIds.length) {
        throw new AppError('One or more selected subjects were not found', 400);
      }

      const mismatch = selected.find(
        (subject) => !departmentsMatch(subject.department, normalizedDepartment)
      );
      if (mismatch) {
        throw new AppError(
          `${mismatch.name} belongs to ${mismatch.department}, not ${normalizedDepartment}`,
          400
        );
      }

      for (const subject of selected) subjectById.set(String(subject._id), subject);
    }

    // Free-text subjects are kept for backwards compatibility. When the name
    // matches a real Subject record in the same department we link it so the
    // teacher gets the subject's semester metadata instead of a stale string.
    const legacySubjects = [];
    for (const raw of subjects || []) {
      const subjectName = normalizeSubjectName(raw);
      if (!subjectName) continue;

      const match = await Subject.findOne({
        name: subjectName,
        department: normalizedDepartment,
      }).collation({ locale: 'en', strength: 2 });

      if (match) subjectById.set(String(match._id), match);
      else legacySubjects.push(subjectName);
    }

    const subjectDocs = [...subjectById.values()];
    const subjectNames = mergeTeacherSubjectNames({
      assignedNames: subjectDocs.map((subject) => subject.name),
      legacyNames: legacySubjects,
    });

    if (subjectNames.length === 0) {
      throw new AppError('Select at least one subject', 400);
    }

    const created = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: password, // pre-save hook will hash
<<<<<<< HEAD
      role,
      department: department?.trim() || undefined,
      subjects: subjectList,
=======
      role: 'teacher',
      department: normalizedDepartment,
      subjects: subjectNames,
>>>>>>> f7f14cea70d36897cfb78cb4af6a075c638b06f6
    });

    if (subjectDocs.length > 0) {
      await Subject.updateMany(
        { _id: { $in: subjectDocs.map((subject) => subject._id) } },
        { $addToSet: { teachers: teacher._id } }
      );
      await syncTeacherSubjects(teacher._id);
    }

    res.status(201).json({
      user: {
        id: created._id,
        name: created.name,
        email: created.email,
        role: created.role,
        department: created.department,
        subjects: created.subjects,
      },
      // Backwards-compatible alias for callers that read `teacher`.
      teacher: {
        id: created._id,
        name: created.name,
        email: created.email,
        department: created.department,
        subjects: created.subjects,
      },
    });
  } catch (error) {
    // Handle mongoose duplicate key errors
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      if (field === 'email') {
        return next(new AppError('A user with this email already exists', 409));
      }
      return next(new AppError(field ? `Duplicate value for ${field}` : 'Duplicate entry', 409));
    }
    // Handle validation errors
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(e => e.message);
      return next(new AppError(messages.join(', '), 400));
    }
    next(error);
  }
}

router.post('/teachers', validate(createUserSchema), createUser);
router.post('/users', validate(createUserSchema), createUser);

router.get('/teachers/:id/subjects', validateParams(userIdSchema), async (req, res, next) => {
  try {
    const teacher = await findTeacherOrThrow(req.params.id);
    res.json(await buildTeacherSubjectsPayload(teacher));
  } catch (error) {
    next(error);
  }
});

router.put('/teachers/:id/subjects', validateParams(userIdSchema), validate(teacherAssignmentSchema), async (req, res, next) => {
  try {
    const teacher = await findTeacherOrThrow(req.params.id);
    const uniqueIds = [...new Set(req.body.subjectIds.map((id) => String(id)))];

    const subjectDocs = uniqueIds.length
      ? await Subject.find({ _id: { $in: uniqueIds } })
      : [];

    if (subjectDocs.length !== uniqueIds.length) {
      throw new AppError('One or more selected subjects were not found', 400);
    }

    const mismatch = subjectDocs.find(
      (subject) => !departmentsMatch(subject.department, teacher.department)
    );
    if (mismatch) {
      throw new AppError(
        `${mismatch.name} belongs to ${mismatch.department}, not ${teacher.department}`,
        400
      );
    }

    // Remove this teacher from subjects that are no longer selected, then add
    // the selected ones. Subject.teachers remains the source of truth.
    if (uniqueIds.length > 0) {
      await Subject.updateMany(
        { teachers: teacher._id, _id: { $nin: uniqueIds } },
        { $pull: { teachers: teacher._id } }
      );
      await Subject.updateMany(
        { _id: { $in: uniqueIds } },
        { $addToSet: { teachers: teacher._id } }
      );
    } else {
      await Subject.updateMany(
        { teachers: teacher._id },
        { $pull: { teachers: teacher._id } }
      );
    }

    const knownSubjectNames = new Set(
      (await Subject.distinct('name')).map((name) => String(name).toLowerCase())
    );
    const legacySubjects = (req.body.legacySubjects || [])
      .map((name) => normalizeSubjectName(name))
      .filter((name) => name && !knownSubjectNames.has(name.toLowerCase()));

    const subjects = mergeTeacherSubjectNames({
      assignedNames: subjectDocs.map((subject) => subject.name),
      legacyNames: legacySubjects,
    });

    await User.updateOne(
      { _id: teacher._id },
      { $set: { subjects, updatedAt: new Date() } }
    );

    const updated = await findTeacherOrThrow(teacher._id);
    res.json(await buildTeacherSubjectsPayload(updated));
  } catch (error) {
    next(error);
  }
});

router.post('/teachers/:id/subjects', validateParams(userIdSchema), validate(z.object({
  subjectId: objectIdSchema,
}).strict()), async (req, res, next) => {
  try {
    const teacher = await findTeacherOrThrow(req.params.id);
    const subject = await Subject.findById(req.body.subjectId);

    if (!subject) throw new AppError('Subject not found', 404);
    if (!departmentsMatch(subject.department, teacher.department)) {
      throw new AppError(
        `${subject.name} belongs to ${subject.department}, not ${teacher.department}`,
        400
      );
    }

    await Subject.updateOne(
      { _id: subject._id },
      { $addToSet: { teachers: teacher._id } }
    );
    await syncTeacherSubjects(teacher._id);

    const updated = await findTeacherOrThrow(teacher._id);
    res.json(await buildTeacherSubjectsPayload(updated));
  } catch (error) {
    next(error);
  }
});

router.delete('/teachers/:id/subjects/:subjectId', validateParams(teacherSubjectParamsSchema), async (req, res, next) => {
  try {
    const teacher = await findTeacherOrThrow(req.params.id);
    const subject = await Subject.findById(req.params.subjectId);

    if (!subject) throw new AppError('Subject not found', 404);

    // Only allow removing an assignment that actually belongs to this teacher.
    if (!subject.teachers.some((id) => String(id) === String(teacher._id))) {
      throw new AppError('This subject is not assigned to that teacher', 404);
    }

    await Subject.updateOne(
      { _id: subject._id },
      { $pull: { teachers: teacher._id } }
    );
    await syncTeacherSubjects(teacher._id);

    const updated = await findTeacherOrThrow(teacher._id);
    res.json(await buildTeacherSubjectsPayload(updated));
  } catch (error) {
    next(error);
  }
});

router.get('/users', validateQuery(z.object({
  role: z.enum(['student', 'teacher', 'admin']).optional().or(z.literal('')),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
}).transform(d => ({ ...d, role: d.role === '' ? undefined : d.role }))), async (req, res, next) => {
  try {
    const { role, page, limit } = req.query;

    // Build the filter only from validated, non-object primitives. Never pass
    // req.query directly to MongoDB (NoSQL injection).
    const filter = {};
    if (role) filter.role = role;

    const [users, total] = await Promise.all([
      User.find(filter).select('-passwordHash').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(filter),
    ]);

    res.json({
      users,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/users/:id/role', validateParams(userIdSchema), validate(roleUpdateSchema), async (req, res, next) => {
  try {
    // Destructure an explicit allowlist; never spread the request body into an update.
    const { role } = req.body;

    const permitted = checkRoleChangeAllowed({
      actorId: req.user._id,
      actorRole: req.user.role,
      targetId: req.params.id,
      newRole: role,
    });
    if (!permitted.allowed) {
      throw new AppError(permitted.error, permitted.status);
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { role } },
      { new: true, runValidators: true }
    ).select('-passwordHash');

    if (!user) throw new AppError('User not found', 404);

    // Keep subject assignments consistent with the user's new role.
    if (user.role !== 'teacher') {
      await Subject.updateMany(
        { teachers: user._id },
        { $pull: { teachers: user._id } }
      );
    }

    console.log(`[audit] ${req.user.email} changed role of ${user.email} to ${role}`);
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

router.delete('/users/:id', validateParams(userIdSchema), async (req, res, next) => {
  try {
    if (req.params.id === req.user._id.toString()) {
      throw new AppError('You cannot delete your own account', 400);
    }

    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) throw new AppError('User not found', 404);

    // Remove dangling teacher assignments so the subject list stays accurate.
    if (user.role === 'teacher') {
      await Subject.updateMany(
        { teachers: user._id },
        { $pull: { teachers: user._id } }
      );
    }

    console.log(`[audit] ${req.user.email} deleted user ${user.email}`);
    res.json({ message: 'User deleted' });
  } catch (error) {
    next(error);
  }
});

router.get('/status', async (req, res, next) => {
  try {
    console.log('=== STATUS CHECK START ===');

    // Debug chroma import
    console.log('typeof chroma:', typeof chroma);
    console.log('chroma.constructor.name:', chroma?.constructor?.name);
    console.log('chroma.listCollections:', typeof chroma?.listCollections);

    const userCount = await User.countDocuments();
    console.log('userCount:', userCount);

    const docCount = await Document.countDocuments();
    console.log('docCount:', docCount);

    console.log('Calling checkChromaHealth...');
    const chromaStatus = await checkChromaHealth();
    console.log('chromaStatus result:', chromaStatus);

    console.log('Calling checkOllamaHealth...');
    const ollamaStatus = await checkOllamaHealth();
    console.log('ollamaStatus result:', ollamaStatus);

    const docStatus = await Document.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    console.log('docStatus:', docStatus);

    console.log('=== STATUS CHECK END ===');

    res.json({
      system: {
        users: userCount,
        documents: docCount,
        documentStatus: docStatus,
        chroma: chromaStatus,
        ollama: ollamaStatus,
      },
    });
  } catch (error) {
    console.error('Status check error:', error);
    next(error);
  }
});

async function checkChromaHealth() {
  try {
    console.log('Checking Chroma health...');
    const collections = await chroma.listCollections();
    console.log('Chroma collections:', collections.length);
    const result = { status: 'healthy', collections: collections.length };
    console.log('checkChromaHealth returning:', result);
    return result;
  } catch (err) {
    console.error('Chroma health check failed:', err);
    return { status: 'unhealthy', error: 'Chroma unavailable' };
  }
}

async function checkOllamaHealth() {
  try {
    console.log('Checking Ollama health...');
    const response = await fetch(`${config.ollamaHost}/api/tags`);
    if (response.ok) {
      const data = await response.json();
      console.log('Ollama models:', data.models?.map(m => m.name) || []);
      const result = { status: 'healthy', models: data.models?.map(m => m.name) || [] };
      console.log('checkOllamaHealth returning:', result);
      return result;
    }
    return { status: 'unhealthy' };
  } catch (err) {
    console.error('Ollama health check failed:', err);
    return { status: 'unhealthy', error: 'Ollama unavailable' };
  }
}

export default router;
