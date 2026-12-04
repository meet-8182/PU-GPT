import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { normalizeDepartment, normalizeSemester } from '../utils/documentScope.js';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['student', 'teacher', 'admin'], required: true },
  department: { type: String, trim: true, set: normalizeDepartment },
  subjects: [{ type: String, trim: true }],
  // Student personalization fields
  college: { type: String, trim: true },
  program: { type: String, enum: ['diploma', 'btech', 'mtech'], trim: true },
  fieldCategory: { type: String, trim: true },
  field: { type: String, trim: true },
  semester: { type: String, trim: true, set: normalizeSemester },
  // Memory settings
  memoryEnabled: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

userSchema.pre('save', async function () {
  if (!this.isModified('passwordHash')) return;
  this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

export const User = mongoose.model('User', userSchema);