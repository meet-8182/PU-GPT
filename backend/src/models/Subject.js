import mongoose from 'mongoose';
import { normalizeDepartment, normalizeSemester } from '../utils/documentScope.js';

/**
 * A subject belongs to exactly one department and semester. Teachers are
 * assigned through the `teachers` array, which is the source of truth for
 * assignment. User.subjects is kept in sync as a denormalized cache because
 * the existing library, insights and document-upload code reads it.
 */
const subjectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, trim: true, uppercase: true, default: '' },
  department: { type: String, required: true, trim: true, set: normalizeDepartment },
  semester: { type: String, required: true, trim: true, set: normalizeSemester },
  teachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// A subject name is unique within a department and semester, ignoring case.
subjectSchema.index(
  { department: 1, semester: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);

export const Subject = mongoose.model('Subject', subjectSchema);
