import mongoose from 'mongoose';
import { normalizeDepartment, normalizeSemester } from '../utils/documentScope.js';

const documentSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  college: { type: String, required: true, trim: true },
  department: { type: String, required: true, trim: true, set: normalizeDepartment },
  subject: { type: String, required: true, trim: true },
  semester: { type: String, required: true, trim: true, set: normalizeSemester },
  unit: { type: String, trim: true },
  fileUrl: { type: String, required: true },
  fileType: { type: String, required: true },
  fileSize: { type: Number, required: true },
  status: {
    type: String,
    enum: ['processing', 'ocr_processing', 'indexed', 'failed', 'needs_reupload'],
    default: 'processing',
  },
  needsOCR: { type: Boolean, default: false },
  ocrPages: { type: Number },
  ocrDurationMs: { type: Number },
  chunkCount: { type: Number, default: 0 },
  errorMessage: { type: String },
  uploadedAt: { type: Date, default: Date.now },
  indexedAt: { type: Date },
});

export const Document = mongoose.model('Document', documentSchema);