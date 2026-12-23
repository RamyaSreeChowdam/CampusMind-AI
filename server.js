import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import mongoose from 'mongoose'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import {
  DEPARTMENTS,
  configuredAccessKeys,
  hashAccessKey,
  hashRegistrationAccessKey,
  matchesRegistrationAccessKey,
  matchesDepartmentId,
} from './auth-access-keys.js'

const app = express()
if (process.env.RENDER) app.set('trust proxy', 1)
const port = process.env.PORT || 3001
const projectDir = path.dirname(fileURLToPath(import.meta.url))
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(projectDir, 'data')
const uploadDir = path.join(dataDir, 'uploads')
const distDir = path.join(projectDir, 'dist')
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/campusmind'
const departmentResponseIntervalHours = Number(process.env.DEPARTMENT_RESPONSE_INTERVAL_HOURS || 24)
const departmentEscalationIntervalHours = Number(process.env.DEPARTMENT_ESCALATION_INTERVAL_HOURS || 48)
const retryIntervalMs = 30 * 1000
const facultyInviteLifetimeMs = 7 * 24 * 60 * 60 * 1000
const isAdminSetupCommand = process.argv.includes('--setup-admin')

for (const [name, value] of [
  ['DEPARTMENT_RESPONSE_INTERVAL_HOURS', departmentResponseIntervalHours],
  ['DEPARTMENT_ESCALATION_INTERVAL_HOURS', departmentEscalationIntervalHours],
]) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number`)
}

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production')
}
if (process.env.NODE_ENV === 'production' && !process.env.ACCESS_KEY_HASH_SECRET) {
  throw new Error('ACCESS_KEY_HASH_SECRET must be set in production')
}
if (process.env.NODE_ENV === 'production' && !process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI must be set in production')
}

const jwtSecret = process.env.JWT_SECRET || 'campusmind-local-development-secret'
fs.mkdirSync(uploadDir, { recursive: true })

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 10 * 1024 * 1024, files: 5, fields: 20, fieldSize: 16 * 1024 },
  fileFilter(req, file, callback) {
    if (!allowedImageTypes.has(file.mimetype)) {
      const error = new Error('Evidence must be a JPEG, PNG, or WebP image')
      error.status = 400
      return callback(error)
    }
    callback(null, true)
  },
})
const { Schema } = mongoose

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  resetTokenHash: String,
  resetTokenExpiresAt: Date,
  role: { type: String, required: true, enum: ['student', 'faculty', 'department', 'admin'] },
  staffId: { type: String, trim: true },
  rollNumber: { type: String, trim: true, uppercase: true },
  department: String,
  phone: String,
  isActive: { type: Boolean, default: true },
  notificationPreferences: {
    pushEnabled: { type: Boolean, default: true },
    smsEnabled: { type: Boolean, default: false },
    emailEnabled: { type: Boolean, default: false },
  },
  pushTokens: [{
    token: { type: String, required: true },
    updatedAt: { type: Date, default: Date.now },
  }],
  organizationId: { type: String, required: true, index: true },
}, { timestamps: true })
userSchema.index({ organizationId: 1, staffId: 1 }, {
  unique: true,
  partialFilterExpression: { staffId: { $type: 'string' } },
})
userSchema.index({ organizationId: 1, rollNumber: 1 }, {
  unique: true,
  partialFilterExpression: { rollNumber: { $type: 'string' } },
})

const registrationAccessKeySchema = new Schema({
  keyId: { type: String, required: true },
  keyHash: { type: String, required: true, select: false },
  role: { type: String, required: true, enum: ['admin', 'faculty', 'department'] },
  department: { type: String, required() { return this.role !== 'admin' }, default: '' },
  organizationId: { type: String, required: true, index: true },
  active: { type: Boolean, default: true },
  oneTime: { type: Boolean, default: false },
  usedAt: Date,
  usedBy: String,
  source: { type: String, enum: ['environment', 'admin'], required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'CampusUser' },
}, { timestamps: true })
registrationAccessKeySchema.index({ organizationId: 1, keyId: 1 }, { unique: true })
registrationAccessKeySchema.index({ organizationId: 1, keyHash: 1 }, { unique: true })
registrationAccessKeySchema.index({ organizationId: 1, role: 1, department: 1, active: 1 })

const authSessionSchema = new Schema({
  sessionHash: { type: String, required: true, unique: true },
  userId: { type: Schema.Types.ObjectId, ref: 'CampusUser', required: true, index: true },
  organizationId: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true },
  revokedAt: Date,
}, { timestamps: true })
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const facultyInviteSchema = new Schema({
  keyHash: { type: String, required: true, unique: true },
  registrationKeyId: String,
  name: { type: String, required: true, trim: true },
  nameKey: { type: String, required: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  staffId: { type: String, required: true, trim: true },
  department: { type: String, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'CampusUser', required: true },
  expiresAt: { type: Date, required: true },
  organizationId: { type: String, required: true, index: true },
}, { timestamps: true })
facultyInviteSchema.index({ organizationId: 1, email: 1 }, { unique: true })
facultyInviteSchema.index({ organizationId: 1, staffId: 1 }, { unique: true })
facultyInviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const facultyAccessKeyUseSchema = new Schema({
  keyHash: { type: String, required: true },
  keyName: { type: String, required: true },
  department: { type: String, required: true },
  organizationId: { type: String, required: true },
}, { timestamps: true })
facultyAccessKeyUseSchema.index({ organizationId: 1, keyHash: 1 }, { unique: true })

const timelineSchema = new Schema({
  status: { type: String, required: true },
  at: { type: Date, default: Date.now },
  note: { type: String, default: '' },
  actorId: String,
  actorName: String,
  evidence: [String],
}, { _id: false })

const complaintSchema = new Schema({
  complaintId: { type: String, required: true, unique: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  location: { type: String, required: true, trim: true },
  area: { type: String, trim: true, default: '' },
  category: { type: String, default: 'General' },
  department: { type: String, default: 'Unassigned', index: true },
  requestedDepartment: String,
  priority: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'Medium' },
  status: { type: String, default: 'Submitted', index: true },
  departmentResponseDueAt: Date,
  departmentFirstResponseAt: Date,
  departmentReminderSentAt: Date,
  departmentAcknowledgedAt: Date,
  departmentAcknowledgedBy: String,
  assignedStaffId: { type: Schema.Types.ObjectId, ref: 'CampusUser', default: null },
  assignedStaffName: { type: String, default: '' },
  relatedComplaintIds: { type: [String], default: [] },
  escalationHistory: [{
    level: { type: String, required: true },
    at: { type: Date, default: Date.now },
    note: { type: String, default: '' },
  }],
  escalationLevels: { type: [String], default: [] },
  reporterId: { type: Schema.Types.ObjectId, ref: 'CampusUser', required: true, index: true },
  organizationId: { type: String, required: true, index: true },
  evidence: [String],
  timeline: [timelineSchema],
  agentResults: { type: Schema.Types.Mixed, default: {} },
  studentConfirmation: { type: Schema.Types.Mixed, default: null },
  feedback: {
    rating: { type: Number, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000 },
    submittedAt: Date,
    userId: { type: Schema.Types.ObjectId, ref: 'CampusUser' },
  },
}, { timestamps: true })

const agentExecutionSchema = new Schema({
  executionId: { type: String, required: true, index: true },
  workflowId: { type: String, required: true, index: true },
  agentName: { type: String, required: true, index: true },
  complaintId: { type: String, required: true, index: true },
  organizationId: { type: String, required: true, index: true },
  department: { type: String, default: 'Unassigned' },
  input: { type: Schema.Types.Mixed, default: {} },
  output: { type: Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ['running', 'completed', 'failed'], required: true },
  timestamp: { type: Date, default: Date.now },
  durationMs: Number,
  confidence: Number,
  errorDetails: String,
}, { timestamps: true })

const notificationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'CampusUser', required: true, index: true },
  organizationId: { type: String, required: true, index: true },
  department: String,
  complaintId: String,
  type: { type: String, default: 'general', index: true },
  priority: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'Medium' },
  dedupeKey: { type: String, unique: true, sparse: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  read: { type: Boolean, default: false },
  acknowledgedAt: Date,
  deliveredAt: Date,
  readAt: Date,
  deliveryStatus: { type: String, enum: ['Pending', 'Sent', 'Delivered', 'Read', 'Acknowledged'], default: 'Pending', index: true },
  deliveryAttempts: { type: Number, default: 0 },
  lastAttemptAt: Date,
  nextAttemptAt: Date,
  channels: { type: Schema.Types.Mixed, default: () => ({}) },
}, { timestamps: true })
notificationSchema.index({ userId: 1, organizationId: 1, createdAt: -1 })

const User = mongoose.models.CampusUser || mongoose.model('CampusUser', userSchema)
const RegistrationAccessKey = mongoose.models.RegistrationAccessKey
  || mongoose.model('RegistrationAccessKey', registrationAccessKeySchema)
const AuthSession = mongoose.models.AuthSession || mongoose.model('AuthSession', authSessionSchema)
const FacultyInvite = mongoose.models.FacultyInvite || mongoose.model('FacultyInvite', facultyInviteSchema)
const FacultyAccessKeyUse = mongoose.models.FacultyAccessKeyUse
  || mongoose.model('FacultyAccessKeyUse', facultyAccessKeyUseSchema)
const Complaint = mongoose.models.CampusComplaint || mongoose.model('CampusComplaint', complaintSchema)
const AgentExecution = mongoose.models.AgentExecution || mongoose.model('AgentExecution', agentExecutionSchema)
const Notification = mongoose.models.CampusNotification || mongoose.model('CampusNotification', notificationSchema)

async function createAuthSession(user) {
  const sessionId = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000)
  await AuthSession.create({
    sessionHash: hashAccessKey(sessionId),
    userId: user._id,
    organizationId: user.organizationId,
    expiresAt,
  })
  const token = jwt.sign({
    sub: String(user._id),
    role: user.role,
    name: user.name,
    organizationId: user.organizationId,
    department: user.department,
  }, jwtSecret, { expiresIn: '12h', jwtid: sessionId })
  return { token, user: userView(user) }
}

async function revokeUserSessions(userId, organizationId) {
  await AuthSession.updateMany({
    userId,
    organizationId,
    revokedAt: { $exists: false },
  }, { $set: { revokedAt: new Date() } })
}

let registrationAccessKeySync
async function syncRegistrationAccessKeys() {
  if (!registrationAccessKeySync) {
    registrationAccessKeySync = (async () => {
      for (const definition of configuredAccessKeys()) {
        const keyHash = hashRegistrationAccessKey(definition.value)
        const organizationId = 'north-campus'
        const existing = await RegistrationAccessKey.findOne({ keyId: definition.keyId, organizationId })
          .select('+keyHash source').lean()
        if (existing?.source === 'admin') continue
        if (existing && existing.keyHash === keyHash) continue
        if (existing) {
          await RegistrationAccessKey.updateOne({ _id: existing._id }, {
            $set: {
              keyHash,
              role: definition.role,
              department: definition.department,
              oneTime: definition.oneTime,
              source: 'environment',
            },
            $unset: { usedAt: 1, usedBy: 1 },
          })
        } else {
          try {
            await RegistrationAccessKey.create({
              keyId: definition.keyId,
              keyHash,
              role: definition.role,
              department: definition.department,
              organizationId,
              oneTime: definition.oneTime,
              source: 'environment',
            })
          } catch (error) {
            if (error.code !== 11000) throw error
            const concurrentRecord = await RegistrationAccessKey.findOne({ keyId: definition.keyId, organizationId })
              .select('source').lean()
            if (!concurrentRecord) throw error
          }
        }
      }
    })().catch(error => {
      registrationAccessKeySync = null
      throw error
    })
  }
  await registrationAccessKeySync
}

async function matchRegistrationAccessKey(candidate, role, department) {
  await syncRegistrationAccessKeys()
  const keys = await RegistrationAccessKey.find({ organizationId: 'north-campus', role, active: true })
    .select('+keyHash').lean()
  if (!keys.length) return { status: 'unconfigured' }
  const matchingKeys = keys.filter(key => matchesRegistrationAccessKey(candidate, key.keyHash))
  if (!matchingKeys.length) return { status: 'invalid' }
  if (matchingKeys.length > 1) return { status: 'misconfigured' }
  const [key] = matchingKeys
  if (key.department !== department) return { status: 'wrong-department' }
  if (key.oneTime && key.usedAt) return { status: 'used' }
  if (role === 'faculty' && key.oneTime) {
    const legacyUse = await FacultyAccessKeyUse.exists({
      organizationId: 'north-campus',
      keyHash: hashAccessKey(candidate),
    })
    if (legacyUse) {
      await RegistrationAccessKey.updateOne({ _id: key._id }, { $set: { usedAt: legacyUse.createdAt || new Date() } })
      return { status: 'used' }
    }
  }
  return { status: 'matched', key }
}

async function consumeRegistrationAccessKey(key, email) {
  if (!key.oneTime) return null
  const updated = await RegistrationAccessKey.findOneAndUpdate({
    _id: key._id,
    active: true,
    usedAt: { $exists: false },
  }, {
    $set: { usedAt: new Date(), usedBy: email },
  }, { new: true }).select('_id').lean()
  return updated?._id || null
}

async function setupInitialAdmin() {
  const name = typeof process.env.ADMIN_SETUP_NAME === 'string' ? process.env.ADMIN_SETUP_NAME.trim() : ''
  const email = typeof process.env.ADMIN_SETUP_EMAIL === 'string' ? process.env.ADMIN_SETUP_EMAIL.trim().toLowerCase() : ''
  const password = typeof process.env.ADMIN_SETUP_PASSWORD === 'string' ? process.env.ADMIN_SETUP_PASSWORD : ''
  const setupAccessKey = typeof process.env.ADMIN_SETUP_ACCESS_KEY === 'string' ? process.env.ADMIN_SETUP_ACCESS_KEY : ''
  if (!name || name.length > 100) throw new Error('Provide an administrator name (up to 100 characters).')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('Provide a valid administrator email address.')
  if (password.length < 8 || password.length > 72 || Buffer.byteLength(password, 'utf8') > 72
    || !/[a-z]/.test(password)
    || !/[A-Z]/.test(password)
    || !/\d/.test(password)
    || !/[^A-Za-z0-9]/.test(password)) {
    throw new Error('Password must be 8–72 characters and include uppercase, lowercase, a number, and a symbol.')
  }

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 })
  await syncRegistrationAccessKeys()
  const adminAccessKey = await RegistrationAccessKey.findOne({
    organizationId: 'north-campus',
    keyId: 'ADMIN_MASTER_ACCESS_KEY',
    role: 'admin',
    active: true,
  }).select('+keyHash').lean()
  if (!adminAccessKey || !matchesRegistrationAccessKey(setupAccessKey, adminAccessKey.keyHash)) {
    throw new Error('Provide the configured administrator setup access key.')
  }
  if (await User.exists({ role: 'admin' })) {
    throw new Error('An administrator already exists. Initial setup is one-time only.')
  }
  await User.create({
    name,
    email,
    passwordHash: await bcrypt.hash(password, 10),
    role: 'admin',
    organizationId: 'north-campus',
    isActive: true,
  })
}

let firebaseMessaging
let firebaseAdminReady = false
if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  try {
    const { initializeApp, cert, getApps } = await import('firebase-admin/app')
    const { getMessaging } = await import('firebase-admin/messaging')
    const credential = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
    if (!credential.project_id || !credential.client_email || !credential.private_key) {
      throw new Error('Firebase service account is missing required fields')
    }
    const app = getApps()[0] || initializeApp({ credential: cert(credential) })
    firebaseMessaging = getMessaging(app)
    firebaseAdminReady = true
  } catch (error) {
    throw new Error(`Firebase Admin configuration is invalid: ${error.message}`)
  }
}

let reconnecting = false
async function connectMongo() {
  if (reconnecting || mongoose.connection.readyState === 1) return
  reconnecting = true
  while (mongoose.connection.readyState !== 1) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 })
      console.log('Connected to MongoDB')
    } catch (error) {
      console.error(`MongoDB connection unavailable: ${error.message}. Retrying in 5 seconds.`)
      await new Promise(resolve => setTimeout(resolve, 5000))
    }
  }
  reconnecting = false
}

mongoose.connection.on('disconnected', () => {
  console.error('MongoDB disconnected; reconnecting.')
  if (!isAdminSetupCommand) void connectMongo()
})
if (!isAdminSetupCommand) void connectMongo()

const CATEGORIES = [
  'Electrical issues',
  'Water supply',
  'Internet and Wi-Fi',
  'Classroom equipment',
  'Laboratory equipment',
  'Cleanliness',
  'Infrastructure',
  'Other maintenance issues',
]
const LEGACY_CATEGORIES = [
  'General campus issue',
  'Network connectivity',
  'Water and sanitation',
  'Classroom technology',
  'Electronics and lab equipment',
  'Electrical equipment',
  'Campus facilities',
]
const AGENT_NAMES = [
  'Complaint Analysis Agent',
  'Verification Agent',
  'Department Routing Agent',
  'Action Agent',
  'Follow-up Agent',
  'Analytics Agent',
]

app.use(cors({ origin: true, credentials: true }))
app.use(express.json({ limit: '10mb' }))
app.use(express.static(distDir))

app.get('/api/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'waiting-for-mongodb',
    database: connected ? 'connected' : 'disconnected',
    time: new Date().toISOString(),
  })
})

app.use('/api', (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'MongoDB is unavailable. Check MONGODB_URI and database network access.' })
  }
  next()
})

const sseClients = new Set()
function broadcast(event, complaint) {
  for (const client of sseClients) {
    const { user } = client
    const permitted = user.organizationId === complaint.organizationId && (
      user.role === 'admin'
      || (user.role === 'department' && user.department === complaint.department)
      || (['student', 'faculty'].includes(user.role) && user.sub === String(complaint.reporterId))
    )
    if (permitted) client.res.write(`event: ${event}\ndata: ${JSON.stringify({ complaint })}\n\n`)
  }
}

function broadcastUserNotification(user, notification) {
  for (const client of sseClients) {
    if (client.user.organizationId === user.organizationId && client.user.sub === String(user._id)) {
      client.res.write(`event: notification\ndata: ${JSON.stringify({ notification })}\n\n`)
    }
  }
}

function closeUserEventStreams(userId) {
  for (const client of sseClients) {
    if (client.user.sub === String(userId)) {
      sseClients.delete(client)
      client.res.end()
    }
  }
}

async function createNotification(user, complaint, details) {
  const dedupeKey = `${complaint.complaintId}:${details.type}:${details.dedupeId || ''}:${user._id}`
  try {
    const result = await Notification.updateOne(
      { dedupeKey },
      {
        $setOnInsert: {
          userId: user._id,
          organizationId: complaint.organizationId,
          department: complaint.department,
          complaintId: complaint.complaintId,
          type: details.type,
          priority: complaint.priority,
          dedupeKey,
          title: details.title,
          message: details.message,
          channels: { push: { status: 'Pending' }, sms: { status: 'Pending' }, email: { status: 'Pending' } },
        },
      },
      { upsert: true },
    )
    const notification = await Notification.findOne({ dedupeKey }).lean()
    const view = notification ? { ...notification, id: String(notification._id), at: notification.createdAt } : null
    if (result.upsertedCount && view) broadcastUserNotification(user, view)
    return view
  } catch (error) {
    if (error.code !== 11000) throw error
    return Notification.findOne({ dedupeKey }).lean()
  }
}

function firebaseWebConfig() {
  if (!process.env.FIREBASE_WEB_CONFIG) return null
  const config = JSON.parse(process.env.FIREBASE_WEB_CONFIG)
  const required = ['apiKey', 'projectId', 'messagingSenderId', 'appId']
  return required.every(key => typeof config[key] === 'string' && config[key]) ? config : null
}

async function sendSmsFallback(user, notification) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER } = process.env
  if (!user.phone || !TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_NUMBER || user.notificationPreferences?.smsEnabled !== true) {
    return { attempted: false }
  }
  const body = new URLSearchParams({
    To: user.phone,
    From: TWILIO_FROM_NUMBER,
    Body: `${notification.title}: ${notification.message}`,
  })
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.message || `Twilio SMS failed with status ${response.status}`)
  return { attempted: true, sid: result.sid }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

async function sendEmailNotification(user, notification) {
  const { RESEND_API_KEY, EMAIL_FROM } = process.env
  if (!user.email || !RESEND_API_KEY || !EMAIL_FROM || user.notificationPreferences?.emailEnabled !== true) {
    return { attempted: false }
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [user.email],
      subject: notification.title,
      text: `${notification.title}\n\n${notification.message}`,
      html: `<main><h1>${escapeHtml(notification.title)}</h1><p>${escapeHtml(notification.message)}</p></main>`,
    }),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.message || `Resend email failed with status ${response.status}`)
  return { attempted: true, id: result.id }
}

async function sendPasswordResetEmail(user, resetUrl) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [user.email],
      subject: 'Reset your CampusMind password',
      text: `Hello ${user.name},\n\nUse this one-time link to reset your CampusMind password. It expires in 30 minutes:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      html: `<main><p>Hello ${escapeHtml(user.name)},</p><p>Use this one-time link to reset your CampusMind password. It expires in 30 minutes.</p><p><a href="${escapeHtml(resetUrl)}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p></main>`,
    }),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.message || `Resend email failed with status ${response.status}`)
}

async function deliverPendingNotifications() {
  if (mongoose.connection.readyState !== 1) return
  const now = new Date()
  const pending = await Notification.find({
    $or: [
      {
        deliveryStatus: 'Pending',
        $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }],
      },
      {
        deliveryStatus: 'Sent',
        nextAttemptAt: { $lte: now },
      },
    ],
  }).sort({ createdAt: 1 }).limit(50).lean()

  for (const notification of pending) {
    const user = await User.findOne({
      _id: notification.userId,
      organizationId: notification.organizationId,
      isActive: { $ne: false },
    }).select('email phone notificationPreferences pushTokens').lean()
    if (!user) continue

    let pushSuccessCount = 0
    let pushError
    const alreadyPushed = notification.channels?.push?.status === 'Sent'
    const canPush = firebaseMessaging && user.notificationPreferences?.pushEnabled !== false
      && user.pushTokens?.length && !alreadyPushed
    const canSms = user.phone && user.notificationPreferences?.smsEnabled === true
      && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER
      && !alreadyPushed && notification.channels?.sms?.status !== 'Sent'
    const canEmail = user.email && user.notificationPreferences?.emailEnabled === true
      && process.env.RESEND_API_KEY && process.env.EMAIL_FROM && notification.channels?.email?.status !== 'Sent'
    if (!canPush && !canSms && !canEmail) continue
    if (canPush) {
      const tokens = user.pushTokens.map(item => item.token)
      try {
        const result = await firebaseMessaging.sendEachForMulticast({
          tokens,
          data: {
            title: notification.title,
            body: notification.message,
            complaintId: notification.complaintId || '',
            notificationId: String(notification._id),
            priority: notification.priority || 'Medium',
          },
          webpush: { headers: { Urgency: notification.priority === 'Critical' || notification.priority === 'High' ? 'high' : 'normal' } },
        })
        pushSuccessCount = result.successCount
        const invalidTokens = result.responses.flatMap((item, index) => (
          !item.success && ['messaging/invalid-registration-token', 'messaging/registration-token-not-registered'].includes(item.error?.code)
            ? [tokens[index]]
            : []
        ))
        if (invalidTokens.length) await User.updateOne({ _id: user._id }, { $pull: { pushTokens: { token: { $in: invalidTokens } } } })
        if (result.failureCount) pushError = `${result.failureCount} push token(s) failed`
      } catch (error) {
        pushError = error.message
      }
    }

    let smsResult = { attempted: false }
    let smsError
    if (!pushSuccessCount && !alreadyPushed && canSms) {
      try {
        smsResult = await sendSmsFallback(user, notification)
      } catch (error) {
        smsError = error.message
      }
    }

    let emailResult = { attempted: false }
    let emailError
    if (canEmail) {
      try {
        emailResult = await sendEmailNotification(user, notification)
      } catch (error) {
        emailError = error.message
      }
    }

    const deliveredToProvider = pushSuccessCount > 0 || smsResult.attempted || emailResult.attempted
    const needsRetry = (canPush && !pushSuccessCount)
      || (canSms && !pushSuccessCount && !smsResult.attempted)
      || (canEmail && !emailResult.attempted)
    const attempts = (notification.deliveryAttempts || 0) + 1
    const nextAttemptAt = needsRetry
      ? new Date(now.getTime() + Math.min(60, 2 ** Math.min(attempts, 6)) * 60 * 1000)
      : null
    const channelUpdates = {}
    if (canPush) {
      channelUpdates['channels.push.status'] = pushSuccessCount ? 'Sent' : (pushError ? 'Failed' : 'Pending')
      channelUpdates['channels.push.error'] = pushError || ''
    }
    if (canSms && !pushSuccessCount && !alreadyPushed) {
      channelUpdates['channels.sms.status'] = smsResult.attempted ? 'Sent' : (smsError ? 'Failed' : 'Pending')
      channelUpdates['channels.sms.error'] = smsError || ''
      if (smsResult.sid) channelUpdates['channels.sms.providerId'] = smsResult.sid
    }
    if (canEmail) {
      channelUpdates['channels.email.status'] = emailResult.attempted ? 'Sent' : (emailError ? 'Failed' : 'Pending')
      channelUpdates['channels.email.error'] = emailError || ''
      if (emailResult.id) channelUpdates['channels.email.providerId'] = emailResult.id
    }
    await Notification.updateOne(
      { _id: notification._id, deliveryStatus: { $in: ['Pending', 'Sent'] } },
      {
        $set: {
          deliveryStatus: deliveredToProvider ? 'Sent' : 'Pending',
          lastAttemptAt: now,
          nextAttemptAt,
          ...channelUpdates,
        },
        $inc: { deliveryAttempts: 1 },
      },
    )
  }
}

async function sendDepartmentReminders() {
  if (mongoose.connection.readyState !== 1) return
  const now = new Date()
  const overdueComplaints = await Complaint.find({
    department: { $ne: 'Unassigned' },
    departmentResponseDueAt: { $lte: now },
    departmentAcknowledgedAt: null,
    departmentFirstResponseAt: null,
    departmentReminderSentAt: null,
    status: { $nin: ['Closed', 'Rejected'] },
  }).limit(100)

  for (const complaint of overdueComplaints) {
    const departmentUsers = await User.find({
      organizationId: complaint.organizationId,
      role: 'department',
      department: complaint.department,
      isActive: { $ne: false },
    }).select('_id')
    if (!departmentUsers.length) continue

    const claimedComplaint = await Complaint.findOneAndUpdate(
      {
        _id: complaint._id,
        departmentAcknowledgedAt: null,
        departmentFirstResponseAt: null,
        departmentReminderSentAt: null,
        status: { $nin: ['Closed', 'Rejected'] },
      },
      { departmentReminderSentAt: now },
      { new: true },
    )
    if (!claimedComplaint) continue

    const reminder = {
      type: 'department_reminder',
      title: 'Department response overdue',
      message: `${complaint.complaintId} has not received a department update within ${departmentResponseIntervalHours} hour${departmentResponseIntervalHours === 1 ? '' : 's'}. Please review it.`,
    }
    try {
      for (const user of departmentUsers) await createNotification(user, complaint, reminder)
    } catch (error) {
      await Complaint.updateOne(
        { _id: complaint._id, departmentReminderSentAt: now },
        { $unset: { departmentReminderSentAt: 1 } },
      )
      throw error
    }
  }

  const escalationCutoff = new Date(now.getTime() - departmentEscalationIntervalHours * 60 * 60 * 1000)
  const escalatedComplaints = await Complaint.find({
    department: { $ne: 'Unassigned' },
    departmentResponseDueAt: { $lte: escalationCutoff },
    departmentAcknowledgedAt: null,
    departmentFirstResponseAt: null,
    escalationLevels: { $ne: 'admin' },
    status: { $nin: ['Closed', 'Rejected'] },
  }).limit(100)
  for (const complaint of escalatedComplaints) {
    const admins = await User.find({ organizationId: complaint.organizationId, role: 'admin', isActive: { $ne: false } }).select('_id organizationId').lean()
    if (!admins.length) continue
    for (const admin of admins) {
      await createNotification(admin, complaint, {
        type: 'complaint_escalation',
        title: 'Complaint escalated',
        message: `${complaint.complaintId} has not been acknowledged by ${complaint.department} within the configured SLA.`,
      })
    }
    await Complaint.updateOne(
      { _id: complaint._id, departmentAcknowledgedAt: null, escalationLevels: { $ne: 'admin' } },
      {
        $addToSet: { escalationLevels: 'admin' },
        $push: { escalationHistory: { level: 'admin', at: now, note: 'No department acknowledgment within the escalation SLA.' } },
      },
    )
  }
}

let notificationWorkerRunning = false
const notificationWorkerTimer = setInterval(async () => {
  if (notificationWorkerRunning || mongoose.connection.readyState !== 1) return
  notificationWorkerRunning = true
  try {
    await Promise.all([deliverPendingNotifications(), sendDepartmentReminders()])
  } catch (error) {
    console.error(`Notification processing failed: ${error.message}`)
  } finally {
    notificationWorkerRunning = false
  }
}, retryIntervalMs)
notificationWorkerTimer.unref()

async function auth(req, res, next) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Authentication required' })
  try {
    const claims = jwt.verify(header.slice(7), jwtSecret)
    if (typeof claims.jti !== 'string' || !claims.jti) {
      return res.status(401).json({ error: 'Session is invalid. Sign in again.' })
    }
    const [account, session] = await Promise.all([
      User.findOne({
        _id: claims.sub,
        organizationId: claims.organizationId,
      }).select('name role department staffId rollNumber isActive').lean(),
      AuthSession.findOne({
        sessionHash: hashAccessKey(claims.jti),
        userId: claims.sub,
        organizationId: claims.organizationId,
        expiresAt: { $gt: new Date() },
        revokedAt: { $exists: false },
      }).select('_id').lean(),
    ])
    if (!account || account.isActive === false || !session) {
      return res.status(401).json({ error: 'This account is unavailable or has been disabled' })
    }
    req.user = {
      ...claims,
      name: account.name,
      role: account.role,
      department: account.department,
      staffId: account.staffId,
      rollNumber: account.rollNumber,
    }
    return next()
  } catch (error) {
    if (error.name !== 'JsonWebTokenError' && error.name !== 'TokenExpiredError') return next(error)
    res.status(401).json({ error: 'Invalid or expired session' })
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Your role is not permitted to perform this action' })
    next()
  }
}

function userView(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    staffId: user.staffId || '',
    rollNumber: user.rollNumber || '',
    department: user.department,
    phone: user.phone || '',
    isActive: user.isActive !== false,
    notificationPreferences: user.notificationPreferences,
  }
}

const authAttemptBuckets = new Map()
const authAttemptWindowMs = 15 * 60 * 1000
const authAttemptLimit = 10
const authAttemptCleanupTimer = setInterval(() => {
  const now = Date.now()
  for (const [key, bucket] of authAttemptBuckets) {
    if (bucket.expiresAt <= now) authAttemptBuckets.delete(key)
  }
}, authAttemptWindowMs)
authAttemptCleanupTimer.unref()

function allowAuthAttempt(req, res, action) {
  const now = Date.now()
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  const key = `${action}:${ip}`
  let bucket = authAttemptBuckets.get(key)
  if (!bucket || bucket.expiresAt <= now) {
    bucket = { count: 0, expiresAt: now + authAttemptWindowMs }
  }
  if (bucket.count >= authAttemptLimit) {
    res.set('Retry-After', String(Math.ceil((bucket.expiresAt - now) / 1000)))
    res.status(429).json({ error: 'Too many authentication attempts. Try again later.' })
    return false
  }
  bucket.count += 1
  authAttemptBuckets.set(key, bucket)
  return true
}

app.post('/api/auth/register', async (req, res, next) => {
  if (!allowAuthAttempt(req, res, 'register')) return
  let consumedAccessKeyId
  let accountCreated = false
  try {
    const submittedName = typeof req.body.name === 'string' ? req.body.name.trim() : ''
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : ''
    const role = req.body.role || 'student'
    const department = typeof req.body.department === 'string' ? req.body.department.trim() : ''
    const staffId = typeof req.body.facultyId === 'string' ? req.body.facultyId.trim().toUpperCase() : ''
    const rollNumber = typeof req.body.rollNumber === 'string' ? req.body.rollNumber.trim().toUpperCase() : ''
    const accessKey = typeof req.body.accessKey === 'string' ? req.body.accessKey : ''
    if (!['student', 'faculty', 'department', 'admin'].includes(role)) {
      return res.status(403).json({ error: 'This account role is not permitted' })
    }
    if (role === 'admin') {
      return res.status(403).json({ error: 'Administrator accounts must be created through secure setup or by an existing administrator' })
    }
    if (!submittedName || submittedName.length > 100) {
      return res.status(400).json({ error: 'Enter your name (up to 100 characters)' })
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Enter a valid email address' })
    }
    if (!DEPARTMENTS.includes(department)) {
      return res.status(400).json({ error: 'Select a valid department' })
    }
    if (['faculty', 'department'].includes(role) && (!staffId || staffId.length > 50)) {
      return res.status(400).json({ error: role === 'department'
        ? 'Enter a valid HOD / Department ID (up to 50 characters)'
        : 'Enter a valid Faculty / Employee ID (up to 50 characters)' })
    }
    if (role === 'student' && (!rollNumber || rollNumber.length > 50)) {
      return res.status(400).json({ error: 'Enter a valid roll number (up to 50 characters)' })
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' })
    }
    if (password.length < 8 || password.length > 72 || Buffer.byteLength(password, 'utf8') > 72
      || !/[a-z]/.test(password)
      || !/[A-Z]/.test(password)
      || !/\d/.test(password)
      || !/[^A-Za-z0-9]/.test(password)) {
      return res.status(400).json({ error: 'Password must be 8–72 characters with an uppercase letter, lowercase letter, number, and symbol' })
    }
    let registrationName = submittedName
    let facultyInviteId
    let registrationKey
    if (role === 'faculty') {
      if (!accessKey || accessKey.length > 256) return res.status(403).json({ error: 'Invalid, expired, or mismatched faculty access key' })
      const nameKey = submittedName.replace(/\s+/g, ' ').toLocaleLowerCase()
      const keyHash = hashAccessKey(accessKey)
      const keyMatch = await matchRegistrationAccessKey(accessKey, role, department)
      const activeInvite = await FacultyInvite.findOne({
        keyHash,
        organizationId: 'north-campus',
        expiresAt: { $gt: new Date() },
      }).select('_id nameKey email staffId department').lean()
      if (activeInvite) {
        if (keyMatch.status === 'used' || keyMatch.status === 'wrong-department') {
          return res.status(403).json({ error: 'Invalid, expired, or mismatched faculty access key' })
        }
        if (activeInvite.nameKey !== nameKey || activeInvite.email !== email
          || activeInvite.staffId !== staffId || activeInvite.department !== department) {
          return res.status(403).json({ error: 'Invalid, expired, or mismatched faculty access key' })
        }
        facultyInviteId = activeInvite._id
        if (keyMatch.status === 'matched') registrationKey = keyMatch.key
      } else {
        if (keyMatch.status === 'unconfigured') {
          return res.status(503).json({ error: 'Faculty access keys are not configured correctly' })
        }
        if (keyMatch.status !== 'matched') {
          return res.status(403).json({ error: 'Invalid, expired, or mismatched faculty access key' })
        }
      }
      const emailOrIdExists = await User.exists({
        organizationId: 'north-campus',
        $or: [{ email }, { staffId }],
      })
      if (emailOrIdExists) return res.status(409).json({ error: 'An account already exists for this email or Faculty / Employee ID' })
      if (keyMatch.status === 'matched') registrationKey = keyMatch.key
    }
    if (role === 'department') {
      const keyMatch = await matchRegistrationAccessKey(accessKey, role, department)
      if (keyMatch.status === 'unconfigured') {
        return res.status(503).json({ error: 'Department access keys are not configured' })
      }
      if (keyMatch.status !== 'matched') {
        return res.status(403).json({ error: 'Invalid department access key for the selected department' })
      }
    }

    const passwordHash = await bcrypt.hash(password, 10)
    if (facultyInviteId) {
      const invite = await FacultyInvite.findOneAndDelete({
        _id: facultyInviteId,
        expiresAt: { $gt: new Date() },
      })
      if (!invite) return res.status(403).json({ error: 'Invalid, expired, or mismatched faculty access key' })
      registrationName = invite.name
    }
    if (registrationKey) {
      consumedAccessKeyId = await consumeRegistrationAccessKey(registrationKey, email)
      if (!consumedAccessKeyId) {
        return res.status(409).json({ error: 'This faculty access key has already been used' })
      }
    }
    const user = await User.create({
      name: registrationName,
      email,
      passwordHash,
      role,
      ...(['faculty', 'department'].includes(role) ? { staffId, department } : {}),
      ...(role === 'student' ? { rollNumber, department } : {}),
      organizationId: 'north-campus',
    })
    accountCreated = true
    res.status(201).json({ user: userView(user) })
  } catch (error) {
    if (consumedAccessKeyId && !accountCreated) {
      await RegistrationAccessKey.updateOne({ _id: consumedAccessKeyId }, {
        $unset: { usedAt: 1, usedBy: 1 },
      })
    }
    if (error.code === 11000) {
      return res.status(409).json({
        error: error.keyPattern?.staffId || error.keyPattern?.rollNumber
          ? 'An account already exists for this email or ID'
          : 'An account already exists for this email',
      })
    }
    next(error)
  }
})

const passwordResetRequests = new Map()
const passwordResetWindowMs = 15 * 60 * 1000
const passwordResetLimit = 5

function isPasswordResetRateLimited(ip) {
  const now = Date.now()
  for (const [key, request] of passwordResetRequests) {
    if (request.expiresAt <= now) passwordResetRequests.delete(key)
  }
  const current = passwordResetRequests.get(ip)
  if (current && current.count >= passwordResetLimit) return true
  passwordResetRequests.set(ip, {
    count: (current?.count || 0) + 1,
    expiresAt: current?.expiresAt || now + passwordResetWindowMs,
  })
  return false
}

app.post('/api/auth/forgot-password', async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Enter a valid email address' })
    }
    if (isPasswordResetRateLimited(req.ip || 'unknown')) {
      return res.status(429).json({ error: 'Too many recovery requests. Please wait 15 minutes and try again.' })
    }
    const appUrl = process.env.PUBLIC_APP_URL || process.env.RENDER_EXTERNAL_URL
    if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !appUrl) {
      return res.status(503).json({ error: 'Password recovery is not configured. Please contact your campus administrator.' })
    }
    let publicAppUrl
    try {
      publicAppUrl = new URL(appUrl)
    } catch {
      return res.status(503).json({ error: 'Password recovery is not configured. Please contact your campus administrator.' })
    }
    if (process.env.NODE_ENV === 'production' && publicAppUrl.protocol !== 'https:') {
      return res.status(503).json({ error: 'Password recovery is not configured. Please contact your campus administrator.' })
    }
    const user = await User.findOne({ email, isActive: { $ne: false } }).select('_id name email')
    if (user) {
      const token = crypto.randomBytes(32).toString('hex')
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
      user.resetTokenHash = tokenHash
      user.resetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000)
      await user.save()
      publicAppUrl.search = ''
      publicAppUrl.hash = ''
      publicAppUrl.searchParams.set('reset', token)
      try {
        await sendPasswordResetEmail(user, publicAppUrl.toString())
      } catch (error) {
        await User.updateOne(
          { _id: user._id, resetTokenHash: tokenHash },
          { $unset: { resetTokenHash: 1, resetTokenExpiresAt: 1 } },
        )
        console.error(`Password recovery email could not be sent: ${error.message}`)
        return res.status(503).json({ error: 'Password reset email could not be sent. Please contact your campus administrator.' })
      }
    }
    res.json({ message: 'If an active account uses this email, password reset instructions will be sent.' })
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/reset-password', async (req, res, next) => {
  try {
    const token = typeof req.body.token === 'string' ? req.body.token : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : ''
    if (!/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ error: 'This password reset link is invalid or has expired. Request a new link.' })
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' })
    }
    if (password.length < 8 || password.length > 72 || Buffer.byteLength(password, 'utf8') > 72
      || !/[a-z]/.test(password)
      || !/[A-Z]/.test(password)
      || !/\d/.test(password)
      || !/[^A-Za-z0-9]/.test(password)) {
      return res.status(400).json({ error: 'Password must be 8–72 characters with an uppercase letter, lowercase letter, number, and symbol' })
    }
    const passwordHash = await bcrypt.hash(password, 10)
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const user = await User.findOneAndUpdate({
      resetTokenHash: tokenHash,
      resetTokenExpiresAt: { $gt: new Date() },
      isActive: { $ne: false },
    }, {
      $set: { passwordHash },
      $unset: { resetTokenHash: 1, resetTokenExpiresAt: 1 },
    })
    if (!user) {
      return res.status(400).json({ error: 'This password reset link is invalid or has expired. Request a new link.' })
    }
    await revokeUserSessions(user._id, user.organizationId)
    res.json({ message: 'Password reset successfully. You can now sign in.' })
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/login', async (req, res, next) => {
  if (!allowAuthAttempt(req, res, 'login')) return
  try {
    const portalRoles = { student: 'student', faculty: 'faculty', department: 'department', admin: 'admin' }
    const portalLabels = { student: 'student', faculty: 'faculty', department: 'Department / HOD', admin: 'administrator' }
    const loginName = typeof req.body.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : ''
    const departmentId = typeof req.body.departmentId === 'string' ? req.body.departmentId : ''
    const loginIdentifier = typeof req.body.identifier === 'string'
      ? req.body.identifier.trim()
      : typeof req.body.email === 'string' ? req.body.email.trim() : ''
    if (!Object.prototype.hasOwnProperty.call(portalRoles, req.body.portal)) {
      return res.status(400).json({ error: 'Select a valid login portal' })
    }
    if (['faculty', 'admin'].includes(req.body.portal) && (!loginName || loginName.length > 100)) {
      return res.status(400).json({ error: 'Enter the full name registered to this account' })
    }
    if (['faculty', 'department'].includes(req.body.portal) && !DEPARTMENTS.includes(req.body.department)) {
      return res.status(400).json({ error: 'Select a valid branch' })
    }
    if (req.body.portal === 'department' && (!departmentId.trim() || departmentId.trim().length > 50)) {
      return res.status(400).json({ error: 'Enter a valid Department ID' })
    }
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginIdentifier)
    if (!loginIdentifier || loginIdentifier.length > 254) {
      return res.status(400).json({ error: 'Enter your email address or account ID' })
    }
    const userQuery = req.body.portal === 'student' && !isEmail
      ? { rollNumber: loginIdentifier.toUpperCase() }
      : req.body.portal === 'faculty' && !isEmail
        ? { staffId: loginIdentifier.toUpperCase() }
        : { email: loginIdentifier.toLowerCase() }
    const loginPassword = typeof req.body.password === 'string' ? req.body.password : ''
    const user = await User.findOne(userQuery)
    if (!user || user.isActive === false || !(await bcrypt.compare(loginPassword, user.passwordHash))) {
      return res.status(401).json({ error: 'Incorrect email or password' })
    }
    if (['faculty', 'admin'].includes(req.body.portal) && loginName.toLowerCase() !== user.name.trim().replace(/\s+/g, ' ').toLowerCase()) {
      return res.status(401).json({ error: 'Incorrect name, email, or password' })
    }
    if (req.body.portal && user.role !== portalRoles[req.body.portal]) {
      return res.status(403).json({ error: `This account uses the ${portalLabels[user.role] || 'campus'} portal. Select it to sign in.` })
    }
    if (user.role === 'department' && !matchesDepartmentId(departmentId, user.staffId || '')) {
      return res.status(401).json({ error: 'Incorrect Department ID, email, or password' })
    }
    if (['faculty', 'department'].includes(req.body.portal) && user.department !== req.body.department) {
      return res.status(403).json({ error: 'This account is not assigned to the selected branch. Contact your administrator.' })
    }
    res.json(await createAuthSession(user))
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/logout', auth, async (req, res, next) => {
  try {
    await AuthSession.updateOne({
      sessionHash: hashAccessKey(req.user.jti),
      userId: req.user.sub,
      organizationId: req.user.organizationId,
      revokedAt: { $exists: false },
    }, { $set: { revokedAt: new Date() } })
    closeUserEventStreams(req.user.sub)
    res.json({ loggedOut: true })
  } catch (error) {
    next(error)
  }
})

app.get('/api/events', async (req, res) => {
  const token = req.query.token
  if (typeof token !== 'string' || !token) return res.status(401).end()
  try {
    const claims = jwt.verify(token, jwtSecret)
    if (typeof claims.jti !== 'string' || !claims.jti) return res.status(401).end()
    const session = await AuthSession.exists({
      sessionHash: hashAccessKey(claims.jti),
      userId: claims.sub,
      organizationId: claims.organizationId,
      expiresAt: { $gt: new Date() },
      revokedAt: { $exists: false },
    })
    if (!session) return res.status(401).end()
    const account = await User.findOne({
      _id: claims.sub,
      organizationId: claims.organizationId,
      isActive: { $ne: false },
    }).select('name role department').lean()
    if (!account) return res.status(401).end()
    const user = { ...claims, name: account.name, role: account.role, department: account.department }
    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders()
    res.write(`event: connected\ndata: ${JSON.stringify({ connected: true })}\n\n`)
    const client = { user, res }
    sseClients.add(client)
    req.on('close', () => sseClients.delete(client))
  } catch (error) {
    if (error.name !== 'JsonWebTokenError' && error.name !== 'TokenExpiredError') {
      console.error(`Event stream authentication failed: ${error.message}`)
      return res.status(500).end()
    }
    return res.status(401).end()
  }
})

app.get('/api/departments', auth, (req, res) => {
  res.json({ departments: DEPARTMENTS })
})

app.get('/api/admin/users', auth, requireRole('admin'), async (req, res, next) => {
  try {
    const users = await User.find({ organizationId: req.user.organizationId })
      .select('name email role staffId rollNumber department phone isActive notificationPreferences')
      .sort({ name: 1 })
      .limit(500)
      .lean()
    res.json({ users: users.map(user => userView(user)) })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/access-keys', auth, requireRole('admin'), async (req, res, next) => {
  try {
    await syncRegistrationAccessKeys()
    const keys = await RegistrationAccessKey.find({ organizationId: req.user.organizationId })
      .select('keyId role department active oneTime usedAt source updatedAt')
      .sort({ role: 1, department: 1, keyId: 1 })
      .lean()
    res.set('Cache-Control', 'no-store, private')
    res.json({
      keys: keys.map(key => ({
        id: key.keyId,
        role: key.role,
        department: key.department,
        active: key.active,
        oneTime: key.oneTime,
        used: Boolean(key.usedAt),
        source: key.source,
        updatedAt: key.updatedAt,
      })),
    })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/access-keys/faculty', auth, requireRole('admin'), async (req, res, next) => {
  try {
    const department = typeof req.body.department === 'string' ? req.body.department.trim() : ''
    if (!DEPARTMENTS.includes(department)) return res.status(400).json({ error: 'Select a valid department' })
    const registrationKey = crypto.randomBytes(32).toString('hex')
    const keyId = `FACULTY_ADMIN_${new mongoose.Types.ObjectId()}`
    await RegistrationAccessKey.create({
      keyId,
      keyHash: hashRegistrationAccessKey(registrationKey),
      role: 'faculty',
      department,
      organizationId: req.user.organizationId,
      active: true,
      oneTime: true,
      source: 'admin',
      createdBy: req.user.sub,
    })
    res.set('Cache-Control', 'no-store, private')
    res.status(201).json({ key: { id: keyId, role: 'faculty', department, accessKey: registrationKey } })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/access-keys/:keyId/rotate', auth, requireRole('admin'), async (req, res, next) => {
  try {
    const key = await RegistrationAccessKey.findOne({
      organizationId: req.user.organizationId,
      keyId: req.params.keyId,
    }).select('+keyHash')
    if (!key) return res.status(404).json({ error: 'Access key not found' })
    const accessKey = crypto.randomBytes(32).toString('hex')
    key.keyHash = hashRegistrationAccessKey(accessKey)
    key.active = true
    key.source = 'admin'
    key.usedAt = undefined
    key.usedBy = undefined
    key.createdBy = req.user.sub
    await key.save()
    if (key.role === 'faculty') {
      await FacultyInvite.deleteMany({
        organizationId: req.user.organizationId,
        registrationKeyId: key.keyId,
      })
    }
    res.set('Cache-Control', 'no-store, private')
    res.json({ key: { id: key.keyId, role: key.role, department: key.department, accessKey } })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/admin/access-keys/:keyId', auth, requireRole('admin'), async (req, res, next) => {
  try {
    if (typeof req.body.active !== 'boolean') {
      return res.status(400).json({ error: 'Access-key status must be active or disabled' })
    }
    const key = await RegistrationAccessKey.findOneAndUpdate({
      organizationId: req.user.organizationId,
      keyId: req.params.keyId,
    }, { $set: { active: req.body.active } }, { new: true })
      .select('keyId role department active oneTime usedAt source updatedAt').lean()
    if (!key) return res.status(404).json({ error: 'Access key not found' })
    res.json({
      key: {
        id: key.keyId,
        role: key.role,
        department: key.department,
        active: key.active,
        oneTime: key.oneTime,
        used: Boolean(key.usedAt),
        source: key.source,
        updatedAt: key.updatedAt,
      },
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/faculty-invites', auth, requireRole('admin'), async (req, res, next) => {
  try {
    await FacultyInvite.deleteMany({
      organizationId: req.user.organizationId,
      expiresAt: { $lte: new Date() },
    })
    const invites = await FacultyInvite.find({ organizationId: req.user.organizationId })
      .select('_id name email staffId department expiresAt')
      .sort({ createdAt: -1 })
      .lean()
    res.set('Cache-Control', 'no-store, private')
    res.json({
      invites: invites.map(invite => ({
        id: String(invite._id),
        name: invite.name,
        email: invite.email,
        staffId: invite.staffId,
        department: invite.department,
        expiresAt: invite.expiresAt,
      })),
    })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/faculty-invites', auth, requireRole('admin'), async (req, res, next) => {
  if (!allowAuthAttempt(req, res, 'faculty-invite')) return
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : ''
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const staffId = typeof req.body.staffId === 'string' ? req.body.staffId.trim().toUpperCase() : ''
    const department = typeof req.body.department === 'string' ? req.body.department.trim() : ''
    const requestedAccessKey = typeof req.body.accessKey === 'string' ? req.body.accessKey.trim() : ''
    if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Enter a name and a valid email address' })
    }
    if (!staffId || staffId.length > 50) {
      return res.status(400).json({ error: 'Enter a Faculty / Employee ID (up to 50 characters)' })
    }
    if (!DEPARTMENTS.includes(department)) return res.status(400).json({ error: 'Select a valid department' })

    const now = new Date()
    await FacultyInvite.deleteMany({ organizationId: req.user.organizationId, expiresAt: { $lte: now } })
    const existingAccount = await User.exists({
      organizationId: req.user.organizationId,
      $or: [{ email }, { staffId }],
    })
    if (existingAccount) return res.status(409).json({ error: 'An account already exists for this email or Faculty / Employee ID' })

    await FacultyInvite.deleteMany({
      organizationId: req.user.organizationId,
      $or: [{ email }, { staffId }],
    })
    let accessKey = crypto.randomBytes(32).toString('hex')
    let registrationKeyId
    if (requestedAccessKey) {
      if (requestedAccessKey.length > 256) {
        return res.status(400).json({ error: 'Invalid faculty access key' })
      }
      const keyMatch = await matchRegistrationAccessKey(requestedAccessKey, 'faculty', department)
      if (keyMatch.status === 'unconfigured') {
        return res.status(503).json({ error: 'Faculty access keys are not configured correctly' })
      }
      if (keyMatch.status !== 'matched') {
        return res.status(403).json({ error: 'This faculty access key is invalid or belongs to another department' })
      }
      accessKey = requestedAccessKey
      const keyHash = hashAccessKey(accessKey)
      if (keyMatch.key.usedAt || await FacultyAccessKeyUse.exists({ organizationId: req.user.organizationId, keyHash })) {
        return res.status(409).json({ error: 'This faculty access key has already been used' })
      }
      registrationKeyId = keyMatch.key.keyId
    }
    const keyHash = hashAccessKey(accessKey)
    const keyAlreadyAssigned = await FacultyInvite.exists({
      organizationId: req.user.organizationId,
      keyHash,
      registrationKeyId,
    })
    if (keyAlreadyAssigned) {
      return res.status(409).json({ error: 'This faculty access key is already assigned to another invitation' })
    }
    const invite = await FacultyInvite.create({
      keyHash,
      name,
      nameKey: name.replace(/\s+/g, ' ').toLocaleLowerCase(),
      email,
      staffId,
      department,
      createdBy: req.user.sub,
      expiresAt: new Date(now.getTime() + facultyInviteLifetimeMs),
      organizationId: req.user.organizationId,
    })
    res.set('Cache-Control', 'no-store, private')
    res.status(201).json({
      invite: {
        id: String(invite._id),
        name: invite.name,
        email: invite.email,
        staffId: invite.staffId,
        department: invite.department,
        expiresAt: invite.expiresAt,
        accessKey,
      },
    })
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'A pending faculty registration already exists for this email or ID' })
    }
    next(error)
  }
})

app.delete('/api/admin/faculty-invites/:id', auth, requireRole('admin'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid faculty invitation ID' })
    }
    const invite = await FacultyInvite.findOneAndDelete({
      _id: req.params.id,
      organizationId: req.user.organizationId,
    })
    if (!invite) return res.status(404).json({ error: 'Faculty invitation not found' })
    res.set('Cache-Control', 'no-store, private')
    res.json({ revoked: true })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/summary', auth, requireRole('admin'), async (req, res, next) => {
  try {
    const [roleCounts, departmentCounts] = await Promise.all([
      User.aggregate([
        { $match: { organizationId: req.user.organizationId } },
        { $group: { _id: '$role', total: { $sum: 1 } } },
      ]),
      User.aggregate([
        { $match: { organizationId: req.user.organizationId, department: { $in: DEPARTMENTS }, role: { $in: ['department', 'faculty'] } } },
        { $group: { _id: { department: '$department', role: '$role' }, total: { $sum: 1 } } },
      ]),
    ])
    const countsByRole = Object.fromEntries(roleCounts.map(item => [item._id, item.total]))
    const countsByDepartment = new Map()
    for (const item of departmentCounts) {
      const counts = countsByDepartment.get(item._id.department) || { hods: 0, faculty: 0 }
      if (item._id.role === 'department') counts.hods = item.total
      if (item._id.role === 'faculty') counts.faculty = item.total
      countsByDepartment.set(item._id.department, counts)
    }
    res.json({
      totalStudents: countsByRole.student || 0,
      totalFaculty: countsByRole.faculty || 0,
      totalHods: countsByRole.department || 0,
      totalDepartments: DEPARTMENTS.length,
      departments: DEPARTMENTS.map(name => ({ name, ...(countsByDepartment.get(name) || { hods: 0, faculty: 0 }) })),
    })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/users', auth, requireRole('admin'), async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : ''
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    const role = req.body.role
    const department = typeof req.body.department === 'string' ? req.body.department.trim() : ''
    const staffId = typeof req.body.staffId === 'string' ? req.body.staffId.trim().toUpperCase() : ''
    const rollNumber = typeof req.body.rollNumber === 'string' ? req.body.rollNumber.trim().toUpperCase() : ''
    if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Enter a name (up to 100 characters) and a valid email address' })
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Set a temporary password between 8 and 128 characters' })
    }
    if (Buffer.byteLength(password, 'utf8') > 72
      || !/[a-z]/.test(password)
      || !/[A-Z]/.test(password)
      || !/\d/.test(password)
      || !/[^A-Za-z0-9]/.test(password)) {
      return res.status(400).json({ error: 'Password must be 8–72 characters with an uppercase letter, lowercase letter, number, and symbol' })
    }
    if (!['student', 'faculty', 'department', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Select a valid account role' })
    }
    if (['department', 'faculty'].includes(role) && !DEPARTMENTS.includes(department)) {
      return res.status(400).json({ error: 'HOD and faculty accounts must be assigned to a valid department' })
    }
    if (['department', 'faculty'].includes(role) && (!staffId || staffId.length > 50)) {
      return res.status(400).json({ error: 'Enter an HOD / Department ID or Faculty / Employee ID (up to 50 characters)' })
    }
    if (role === 'student' && (!rollNumber || rollNumber.length > 50 || !DEPARTMENTS.includes(department))) {
      return res.status(400).json({ error: 'Students require a valid roll number and department' })
    }
    if (role === 'admin' && department) {
      return res.status(400).json({ error: 'Administrator accounts cannot be assigned to a department' })
    }
    const user = await User.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role,
      staffId: ['department', 'faculty'].includes(role) ? staffId : undefined,
      rollNumber: role === 'student' ? rollNumber : undefined,
      department: ['student', 'department', 'faculty'].includes(role) ? department : undefined,
      organizationId: req.user.organizationId,
      isActive: true,
    })
    res.status(201).json({ user: userView(user) })
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        error: error.keyPattern?.staffId || error.keyPattern?.rollNumber
          ? 'An account already exists with this faculty, HOD, or student ID'
          : 'An account already exists for this email',
      })
    }
    next(error)
  }
})

app.patch('/api/admin/users/:id', auth, requireRole('admin'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid account ID' })
    const user = await User.findOne({ _id: req.params.id, organizationId: req.user.organizationId })
    if (!user) return res.status(404).json({ error: 'User not found' })

    const { name, role, department, isActive } = req.body
    const staffId = req.body.staffId === undefined
      ? user.staffId || ''
      : typeof req.body.staffId === 'string' ? req.body.staffId.trim().toUpperCase() : ''
    const rollNumber = req.body.rollNumber === undefined
      ? user.rollNumber || ''
      : typeof req.body.rollNumber === 'string' ? req.body.rollNumber.trim().toUpperCase() : ''
    const nextName = name === undefined ? user.name : (typeof name === 'string' ? name.trim() : '')
    const nextRole = role === undefined ? user.role : role
    const nextDepartment = department === undefined ? user.department : (typeof department === 'string' ? department.trim() : '')
    const nextIsActive = isActive === undefined ? user.isActive !== false : isActive
    if (!nextName || nextName.length > 100) return res.status(400).json({ error: 'Name must be between 1 and 100 characters' })
    if (!['student', 'faculty', 'department', 'admin'].includes(nextRole)) return res.status(400).json({ error: 'Select a valid account role' })
    if (typeof nextIsActive !== 'boolean') return res.status(400).json({ error: 'Account status must be active or disabled' })
    if (['department', 'faculty'].includes(nextRole) && !DEPARTMENTS.includes(nextDepartment)) {
      return res.status(400).json({ error: 'HOD and faculty accounts must be assigned to a valid department' })
    }
    const existingStaffWithoutId = ['department', 'faculty'].includes(user.role)
      && !user.staffId
      && ['department', 'faculty'].includes(nextRole)
    if (['department', 'faculty'].includes(nextRole) && ((!staffId && !existingStaffWithoutId) || staffId.length > 50)) {
      return res.status(400).json({ error: 'Enter an HOD / Department ID or Faculty / Employee ID (up to 50 characters)' })
    }
    const studentDetailsChanged = user.role !== 'student' && nextRole === 'student'
      || req.body.rollNumber !== undefined
      || department !== undefined
    if (nextRole === 'student' && studentDetailsChanged
      && (!rollNumber || rollNumber.length > 50 || !DEPARTMENTS.includes(nextDepartment))) {
      return res.status(400).json({ error: 'Students require a valid roll number and department' })
    }
    if (nextRole === 'admin' && nextDepartment) {
      return res.status(400).json({ error: 'Administrator accounts cannot be assigned to a department' })
    }
    const isSelf = String(user._id) === req.user.sub
    if (isSelf && (!nextIsActive || nextRole !== 'admin')) {
      return res.status(409).json({ error: 'You cannot disable or demote your own administrator account' })
    }
    if (user.role === 'admin' && user.isActive !== false && (nextRole !== 'admin' || !nextIsActive)) {
      const activeAdmins = await User.countDocuments({
        organizationId: req.user.organizationId,
        role: 'admin',
        isActive: { $ne: false },
      })
      if (activeAdmins <= 1) return res.status(409).json({ error: 'At least one active administrator must remain' })
    }

    user.name = nextName
    user.role = nextRole
    user.staffId = ['department', 'faculty'].includes(nextRole) ? staffId : undefined
    user.rollNumber = nextRole === 'student' ? rollNumber || undefined : undefined
    user.department = ['student', 'department', 'faculty'].includes(nextRole) ? (nextDepartment || undefined) : undefined
    user.isActive = nextIsActive
    await user.save()
    await revokeUserSessions(user._id, user.organizationId)
    closeUserEventStreams(user._id)
    res.json({ user: userView(user) })
  } catch (error) {
    if (error.code === 11000 && (error.keyPattern?.staffId || error.keyPattern?.rollNumber)) {
      return res.status(409).json({ error: 'An account already exists with this faculty, HOD, or student ID' })
    }
    next(error)
  }
})

function complaintScope(user) {
  const scope = { organizationId: user.organizationId }
  if (['student', 'faculty'].includes(user.role)) scope.reporterId = new mongoose.Types.ObjectId(user.sub)
  if (user.role === 'department') scope.department = user.department
  return scope
}

function complaintView(complaint) {
  return { ...complaint.toObject(), id: complaint.complaintId }
}

async function recordDepartmentAcknowledgement(complaint, user) {
  if (complaint.departmentAcknowledgedAt) return false
  const now = new Date()
  complaint.departmentAcknowledgedAt = now
  complaint.departmentAcknowledgedBy = user.sub
  complaint.departmentFirstResponseAt ||= now
  complaint.timeline.push({
    status: 'Accepted by Department',
    at: now,
    note: 'The department accepted responsibility for this complaint.',
    actorId: user.sub,
    actorName: user.name,
  })
  await complaint.save()
  const reporter = await User.findById(complaint.reporterId).select('_id organizationId').lean()
  if (reporter) await createNotification(reporter, complaint, {
    type: 'complaint_accepted',
    dedupeId: String(now.getTime()),
    title: 'Department accepted your complaint',
    message: `${complaint.complaintId} was accepted by ${complaint.department}.`,
  })
  broadcast('complaint-updated', complaint)
  return true
}

async function validateImageUploads(files) {
  const invalidFiles = []
  for (const file of files) {
    const handle = await fs.promises.open(file.path, 'r')
    const header = Buffer.alloc(12)
    try {
      await handle.read(header, 0, header.length, 0)
    } finally {
      await handle.close()
    }
    const valid = file.mimetype === 'image/png'
      ? header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : file.mimetype === 'image/jpeg'
        ? header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
        : file.mimetype === 'image/webp'
          ? header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP'
          : false
    if (!valid) invalidFiles.push(file)
  }
  if (invalidFiles.length) {
    await Promise.all(files.map(file => fs.promises.unlink(file.path).catch(error => {
      console.error(`Unable to remove invalid uploaded image: ${error.message}`)
    })))
    return false
  }
  return true
}

async function removeUnattachedUploads(files) {
  await Promise.all(files.map(async file => {
    try {
      await fs.promises.unlink(file.path)
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Unable to remove unattached evidence file: ${error.message}`)
    }
  }))
}

app.get('/api/evidence/:filename', auth, async (req, res, next) => {
  try {
    const filename = path.basename(req.params.filename)
    if (filename !== req.params.filename) return res.status(400).json({ error: 'Invalid evidence path' })
    const complaint = await Complaint.findOne({
      $or: [
        { evidence: `/api/evidence/${filename}` },
        { 'timeline.evidence': `/api/evidence/${filename}` },
      ],
      ...complaintScope(req.user),
    }).select('_id')
    if (!complaint) return res.status(404).json({ error: 'Evidence not found' })
    const imagePath = path.join(uploadDir, filename)
    const handle = await fs.promises.open(imagePath, 'r')
    const header = Buffer.alloc(12)
    try {
      await handle.read(header, 0, header.length, 0)
    } finally {
      await handle.close()
    }
    const mimeType = header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? 'image/png'
      : header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
        ? 'image/jpeg'
        : header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP'
          ? 'image/webp'
          : null
    if (!mimeType) return res.status(404).json({ error: 'Evidence not found' })
    res.setHeader('Content-Type', mimeType)
    res.setHeader('Content-Disposition', 'inline')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.sendFile(imagePath, error => {
      if (error) next(error)
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/complaints', auth, async (req, res, next) => {
  try {
    const complaints = await Complaint.find(complaintScope(req.user)).sort({ createdAt: -1 }).limit(200)
    res.json({ complaints: complaints.map(complaintView) })
  } catch (error) {
    next(error)
  }
})

app.get('/api/map', auth, async (req, res, next) => {
  try {
    const scope = req.user.role === 'department'
      ? complaintScope(req.user)
      : { organizationId: req.user.organizationId }
    const [data] = await Complaint.aggregate([
      { $match: scope },
      {
        $facet: {
          totals: [
            { $group: { _id: '$location', total: { $sum: 1 }, active: { $sum: { $cond: [{ $in: ['$status', ['Closed', 'Rejected']] }, 0, 1] } } } },
          ],
          statuses: [
            { $group: { _id: { location: '$location', status: '$status' }, count: { $sum: 1 } } },
          ],
          categories: [
            { $group: { _id: { location: '$location', category: '$category' }, count: { $sum: 1 } } },
          ],
          categoryStatuses: [
            { $group: { _id: { location: '$location', category: '$category', status: '$status' }, count: { $sum: 1 } } },
          ],
        },
      },
    ])
    const locationsByName = new Map((data?.totals || []).map(item => [item._id, {
      location: item._id,
      total: item.total,
      active: item.active,
      statuses: {},
      categories: {},
      categoryStatuses: {},
    }]))
    for (const item of data?.statuses || []) {
      const location = locationsByName.get(item._id.location)
      if (location) location.statuses[item._id.status] = item.count
    }
    for (const item of data?.categories || []) {
      const location = locationsByName.get(item._id.location)
      if (location) location.categories[item._id.category] = item.count
    }
    for (const item of data?.categoryStatuses || []) {
      const location = locationsByName.get(item._id.location)
      if (location) location.categoryStatuses[`${item._id.category}|${item._id.status}`] = item.count
    }
    res.json({
      locations: [...locationsByName.values()].sort((a, b) => a.location.localeCompare(b.location)),
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/complaints/:id', auth, async (req, res, next) => {
  try {
    const complaint = await Complaint.findOne({ complaintId: req.params.id, ...complaintScope(req.user) })
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' })
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/complaints', auth, upload.array('evidence', 5), async (req, res, next) => {
  let coordinatorExecution
  let evidenceAttached = false
  try {
    if (!await validateImageUploads(req.files || [])) return res.status(400).json({ error: 'One or more evidence files are not valid images' })
    const { title, description, location, area = '', department = 'AI recommended', priority = 'AI recommended', category = 'AI recommended' } = req.body
    if (!title?.trim() || !description?.trim() || !location?.trim()) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: 'Title, description, and location are required' })
    }
    if (title.trim().length > 120 || description.trim().length > 5000 || location.trim().length > 120 || String(area).trim().length > 120) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: 'Title, description, location, or room details exceed the allowed length' })
    }
    if (department !== 'AI recommended' && !DEPARTMENTS.includes(department)) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: 'Select a valid department or AI recommended routing' })
    }
    if (!['AI recommended', 'Critical', 'High', 'Medium', 'Low'].includes(priority)) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: 'Select a valid priority' })
    }
    if (category !== 'AI recommended' && !CATEGORIES.includes(category) && !LEGACY_CATEGORIES.includes(category)) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: 'Select a valid complaint category' })
    }

    const now = new Date()
    const complaint = await Complaint.create({
      complaintId: `CMP-${now.getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      title: title.trim(),
      description: description.trim(),
      location: location.trim(),
      area: String(area).trim(),
      department: 'Unassigned',
      requestedDepartment: department,
      priority: priority === 'AI recommended' ? 'Medium' : priority,
      status: 'Submitted',
      reporterId: req.user.sub,
      organizationId: req.user.organizationId,
      evidence: (req.files || []).map(file => `/api/evidence/${path.basename(file.path)}`),
      timeline: [{ status: 'Submitted', at: now, note: `Submitted by ${req.user.name}`, actorId: req.user.sub, actorName: req.user.name }],
    })
    evidenceAttached = true

    const workflowId = crypto.randomUUID()
    const workflowErrors = []
    const coordinatorStarted = Date.now()
    coordinatorExecution = await AgentExecution.create({
      executionId: crypto.randomUUID(),
      workflowId,
      agentName: 'Central Coordinator Agent',
      complaintId: complaint.complaintId,
      organizationId: complaint.organizationId,
      department: complaint.department,
      input: { complaintId: complaint.complaintId, submittedBy: req.user.sub },
      output: {},
      status: 'running',
      timestamp: new Date(),
    })
    let analysis = {}
    let verification = {}
    let routing = {}
    let action = {}
    let followUp = {}
    let analytics = {}
    const run = async (agentName, input, task) => {
      const execution = new AgentExecution({
        executionId: crypto.randomUUID(),
        workflowId,
        agentName,
        complaintId: complaint.complaintId,
        organizationId: complaint.organizationId,
        department: complaint.department,
        input,
        output: {},
        status: 'running',
        timestamp: new Date(),
      })
      const started = Date.now()
      await execution.save()
      try {
        const output = await task()
        execution.output = output
        execution.status = 'completed'
        execution.durationMs = Date.now() - started
        execution.confidence = output.confidence
        await execution.save()
        return output
      } catch (error) {
        execution.status = 'failed'
        execution.errorDetails = error.message
        execution.durationMs = Date.now() - started
        await execution.save()
        workflowErrors.push({ agent: agentName, error: error.message })
        return { error: error.message }
      }
    }

    analysis = await run(AGENT_NAMES[0], { title: complaint.title, description: complaint.description, location: complaint.location }, () => analyzeComplaint(complaint, priority))
    complaint.category = category === 'AI recommended' ? (analysis.category || 'Other maintenance issues') : category
    verification = await run(AGENT_NAMES[1], { complaintId: complaint.complaintId, analysis }, () => verifyComplaint(complaint, { ...analysis, category: complaint.category }))
    routing = await run(AGENT_NAMES[2], { requestedDepartment: department, recommendation: analysis.recommendedDepartment }, async () => routeComplaint(complaint, analysis, department))

    complaint.priority = priority === 'AI recommended' ? (analysis.recommendedPriority || 'Medium') : priority
    complaint.department = routing.department || 'Unassigned'
    complaint.status = routing.department ? 'Assigned' : 'Needs Department Review'
    complaint.timeline.push(
      { status: 'AI Analysis', at: new Date(), note: analysis.summary || 'Analysis complete', actorName: 'Complaint Analysis Agent' },
      { status: 'Verified', at: new Date(), note: verification.summary || 'Duplicate review complete', actorName: 'Verification Agent' },
      { status: complaint.department === 'Unassigned' ? complaint.status : 'Assigned to Department', at: new Date(), note: routing.reason || 'Routing recommendation recorded', actorName: 'Department Routing Agent' },
    )
    if (complaint.department !== 'Unassigned') {
      complaint.departmentResponseDueAt = new Date(Date.now() + departmentResponseIntervalHours * 60 * 60 * 1000)
    }
    await complaint.save()
    await AgentExecution.updateMany({ workflowId }, { department: complaint.department })

    action = await run(AGENT_NAMES[3], { complaintId: complaint.complaintId, category: complaint.category, department: complaint.department }, () => suggestActions(complaint))
    followUp = await run(AGENT_NAMES[4], { complaintId: complaint.complaintId, status: complaint.status }, () => recommendFollowUp(complaint))
    analytics = await run(AGENT_NAMES[5], { complaintId: complaint.complaintId, organizationId: complaint.organizationId }, () => generateAnalytics(complaint))

    complaint.agentResults = { analysis, verification, routing, action, followUp, analytics, workflowErrors }
    await complaint.save()
    coordinatorExecution.department = complaint.department
    coordinatorExecution.output = {
      orderedAgents: AGENT_NAMES,
      result: workflowErrors.length ? 'partial' : 'completed',
      errors: workflowErrors,
    }
    coordinatorExecution.status = workflowErrors.length ? 'failed' : 'completed'
    coordinatorExecution.durationMs = Date.now() - coordinatorStarted
    await coordinatorExecution.save()

    const reporterNotification = {
      type: 'complaint_submitted',
      title: 'Complaint submitted',
      message: `${complaint.complaintId} was analyzed and ${complaint.department === 'Unassigned' ? 'flagged for department review' : `routed to ${complaint.department}`}.`,
    }
    const reporter = await User.findById(req.user.sub).select('_id organizationId').lean()
    if (reporter) await createNotification(reporter, complaint, reporterNotification)
    if (complaint.department !== 'Unassigned') {
      const departmentUsers = await User.find({
        organizationId: complaint.organizationId,
        role: 'department',
        department: complaint.department,
        isActive: { $ne: false },
      }).select('_id organizationId')
      if (departmentUsers.length) {
        const departmentNotification = {
          type: 'complaint_assigned',
          title: 'Complaint assigned',
          message: `${complaint.complaintId} · ${complaint.category} · ${complaint.location} · ${complaint.priority} · submitted ${complaint.createdAt.toISOString()}.`,
        }
        for (const user of departmentUsers) await createNotification(user, complaint, departmentNotification)
      }
    }
    broadcast('complaint-created', complaint)
    res.status(201).json({ complaint: complaintView(complaint), agentWorkflow: { workflowId, status: workflowErrors.length ? 'partial' : 'completed', errors: workflowErrors } })
  } catch (error) {
    if (!evidenceAttached) await removeUnattachedUploads(req.files || [])
    if (coordinatorExecution) {
      coordinatorExecution.status = 'failed'
      coordinatorExecution.errorDetails = error.message
      await coordinatorExecution.save()
    }
    next(error)
  }
})

app.patch('/api/complaints/:id/status', auth, requireRole('department', 'admin'), upload.array('evidence', 5), async (req, res, next) => {
  let evidenceAttached = false
  try {
    if (!await validateImageUploads(req.files || [])) return res.status(400).json({ error: 'One or more evidence files are not valid images' })
    const { status, note = '' } = req.body
    const updateNote = typeof note === 'string' ? note.trim() : ''
    const allowed = ['Assigned', 'In Progress', 'Awaiting Student Confirmation', 'Awaiting Reporter Information', 'Reopened', 'Needs Department Review']
    if (req.user.role === 'admin') allowed.push('Rejected')
    if (!allowed.includes(status)) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: 'Department staff cannot close a complaint; request student confirmation instead' })
    }
    if (!updateNote) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: status === 'Awaiting Reporter Information'
        ? 'Explain what additional information is needed from the reporter'
        : 'Add a progress or resolution note for the reporter' })
    }
    if (updateNote.length > 1000) {
      await removeUnattachedUploads(req.files || [])
      return res.status(400).json({ error: 'Status notes must be 1,000 characters or fewer' })
    }
    const complaint = await Complaint.findOne({ complaintId: req.params.id, organizationId: req.user.organizationId })
    if (!complaint) {
      await removeUnattachedUploads(req.files || [])
      return res.status(404).json({ error: 'Complaint not found' })
    }
    if (req.user.role === 'department' && complaint.department !== req.user.department) {
      await removeUnattachedUploads(req.files || [])
      return res.status(403).json({ error: 'You cannot update another department’s complaint' })
    }
    if (['Awaiting Student Confirmation', 'Closed', 'Rejected'].includes(complaint.status)) {
      await removeUnattachedUploads(req.files || [])
      return res.status(409).json({ error: 'This complaint is awaiting reporter verification or has reached a final status' })
    }
    const now = new Date()
    if (status !== 'Rejected' && !complaint.departmentAcknowledgedAt) await recordDepartmentAcknowledgement(complaint, req.user)
    complaint.status = status
    complaint.timeline.push({
      status,
      at: now,
      note: updateNote,
      actorId: req.user.sub,
      actorName: req.user.name,
      evidence: (req.files || []).map(file => `/api/evidence/${path.basename(file.path)}`),
    })
    await complaint.save()
    evidenceAttached = true
    const reporter = await User.findById(complaint.reporterId).select('_id organizationId').lean()
    if (reporter) await createNotification(reporter, complaint, {
      type: status === 'Awaiting Reporter Information' ? 'additional_information_requested' : `complaint_status_${status.replaceAll(' ', '_').toLowerCase()}`,
      dedupeId: String(now.getTime()),
      title: status === 'Rejected'
        ? 'Complaint rejected'
        : status === 'Awaiting Student Confirmation'
          ? 'Resolution confirmation needed'
          : status === 'Awaiting Reporter Information'
            ? 'Additional information requested'
            : 'Complaint updated',
      message: status === 'Rejected'
        ? `${complaint.complaintId} was rejected. Reason: ${updateNote}`
        : status === 'Awaiting Reporter Information'
          ? `${complaint.complaintId}: ${updateNote}`
          : `${complaint.complaintId} is now ${status}.`,
    })
    broadcast('complaint-updated', complaint)
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    if (!evidenceAttached) await removeUnattachedUploads(req.files || [])
    next(error)
  }
})

app.patch('/api/complaints/:id/acknowledge', auth, requireRole('department', 'admin'), async (req, res, next) => {
  try {
    const complaint = await Complaint.findOne({ complaintId: req.params.id, organizationId: req.user.organizationId })
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' })
    if (req.user.role === 'department' && complaint.department !== req.user.department) {
      return res.status(403).json({ error: 'You cannot acknowledge another department’s complaint' })
    }
    await recordDepartmentAcknowledgement(complaint, req.user)
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.get('/api/department/staff', auth, requireRole('department', 'admin'), async (req, res, next) => {
  try {
    const department = req.user.role === 'department' ? req.user.department : req.query.department
    if (!DEPARTMENTS.includes(department)) return res.status(400).json({ error: 'Select a valid department' })
    const staff = await User.find({
      organizationId: req.user.organizationId,
      department,
      role: { $in: ['department', 'faculty'] },
      isActive: { $ne: false },
    }).select('_id name email role').sort({ name: 1 }).lean()
    res.json({ staff: staff.map(item => ({ id: String(item._id), name: item.name, email: item.email, role: item.role })) })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/complaints/:id/assignee', auth, requireRole('department', 'admin'), async (req, res, next) => {
  try {
    const complaint = await Complaint.findOne({ complaintId: req.params.id, organizationId: req.user.organizationId })
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' })
    if (req.user.role === 'department' && complaint.department !== req.user.department) {
      return res.status(403).json({ error: 'You cannot assign another department’s complaint' })
    }
    const { staffId } = req.body
    const staff = staffId ? await User.findOne({
      _id: staffId,
      organizationId: complaint.organizationId,
      department: complaint.department,
      role: { $in: ['department', 'faculty'] },
      isActive: { $ne: false },
    }).select('_id name').lean() : null
    if (staffId && !staff) return res.status(400).json({ error: 'Select a staff member in the assigned department' })
    complaint.assignedStaffId = staff?._id || null
    complaint.assignedStaffName = staff?.name || ''
    complaint.timeline.push({
      status: complaint.status,
      at: new Date(),
      note: staff ? `Assigned to ${staff.name}` : 'Staff assignment cleared',
      actorId: req.user.sub,
      actorName: req.user.name,
    })
    await complaint.save()
    if (staff) {
      await createNotification(staff, complaint, {
        type: 'complaint_staff_assigned',
        dedupeId: `${staffId}:${Date.now()}`,
        title: 'Complaint assigned to you',
        message: `${complaint.complaintId} · ${complaint.category} · ${complaint.location} · ${complaint.priority}.`,
      })
    }
    broadcast('complaint-updated', complaint)
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/complaints/:id/verify', auth, requireRole('student', 'faculty', 'admin'), async (req, res, next) => {
  try {
    const query = {
      complaintId: req.params.id,
      organizationId: req.user.organizationId,
    }
    if (req.user.role !== 'admin') query.reporterId = req.user.sub
    const complaint = await Complaint.findOne(query)

    if (!complaint) return res.status(404).json({ error: 'Complaint not found' })
    if (complaint.status !== 'Awaiting Student Confirmation') {
      return res.status(409).json({ error: 'Student verification is only available after department completion' })
    }
    const resolved = req.body.resolved === true
    const now = new Date()
    complaint.status = resolved ? 'Closed' : 'Reopened'
    const comment = String(req.body.comment || '').trim().slice(0, 1000)
    complaint.studentConfirmation = { resolved, comment, at: now, userId: req.user.sub }
    complaint.timeline.push({
      status: complaint.status,
      at: now,
      note: resolved
        ? `${req.user.role === 'admin' ? 'Administrator' : 'Reporter'} verified the resolution${comment ? `: ${comment}` : '.'}`
        : `Reporter reports the issue remains${comment ? `: ${comment}` : '.'}`,
      actorId: req.user.sub,
      actorName: req.user.name,
    })
    await complaint.save()
    const reporter = await User.findById(complaint.reporterId).select('_id organizationId').lean()
    if (reporter) await createNotification(reporter, complaint, {
      type: resolved ? 'complaint_closed' : 'complaint_reopened',
      dedupeId: String(now.getTime()),
      title: resolved ? 'Complaint closed' : 'Complaint reopened',
      message: resolved ? `${complaint.complaintId} was verified as resolved.` : `${complaint.complaintId} was reopened.`,
    })
    if (!resolved) {
      const departmentUsers = await User.find({
        organizationId: complaint.organizationId,
        role: 'department',
        department: complaint.department,
        isActive: { $ne: false },
      }).select('_id organizationId')
      for (const departmentUser of departmentUsers) await createNotification(departmentUser, complaint, {
        type: 'complaint_reopened',
        dedupeId: String(now.getTime()),
        title: 'Complaint reopened',
        message: `${complaint.complaintId} was reopened because the issue remains unresolved.`,
      })
    }
    broadcast('complaint-updated', complaint)
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/complaints/:id/feedback', auth, requireRole('student', 'faculty'), async (req, res, next) => {
  try {
    const rating = Number(req.body.rating)
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Choose a satisfaction rating from 1 to 5' })
    }
    const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : ''
    if (comment.length > 1000) return res.status(400).json({ error: 'Feedback comments must be 1,000 characters or fewer' })

    const now = new Date()
    const complaint = await Complaint.findOneAndUpdate({
      complaintId: req.params.id,
      organizationId: req.user.organizationId,
      reporterId: req.user.sub,
      status: 'Closed',
      $or: [
        { 'feedback.submittedAt': { $exists: false } },
        { 'feedback.submittedAt': null },
      ],
    }, {
      $set: {
        feedback: { rating, comment, submittedAt: now, userId: req.user.sub },
      },
      $push: {
        timeline: {
          status: 'Feedback received',
          at: now,
          note: `Reporter submitted a ${rating}/5 satisfaction rating${comment ? `: ${comment}` : '.'}`,
          actorId: req.user.sub,
          actorName: req.user.name,
        },
      },
    }, { new: true, runValidators: true })

    if (!complaint) {
      const existing = await Complaint.findOne({
        complaintId: req.params.id,
        organizationId: req.user.organizationId,
        reporterId: req.user.sub,
      }).select('status feedback.submittedAt').lean()
      if (!existing) return res.status(404).json({ error: 'Complaint not found' })
      if (existing.status !== 'Closed') return res.status(409).json({ error: 'Feedback is available after the complaint is closed' })
      return res.status(409).json({ error: 'Feedback has already been submitted for this complaint' })
    }
    broadcast('complaint-updated', complaint)
    res.status(201).json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/complaints/:id/information', auth, requireRole('student', 'faculty'), async (req, res, next) => {
  try {
    const complaint = await Complaint.findOne({
      complaintId: req.params.id,
      organizationId: req.user.organizationId,
      reporterId: req.user.sub,
    })
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' })
    if (complaint.status !== 'Awaiting Reporter Information') {
      return res.status(409).json({ error: 'Additional information is only accepted when requested by the department' })
    }
    const note = String(req.body.note || '').trim()
    if (!note || note.length > 1000) return res.status(400).json({ error: 'Reply with a note of 1 to 1,000 characters' })
    const now = new Date()
    complaint.status = complaint.departmentAcknowledgedAt ? 'In Progress' : 'Assigned'
    complaint.timeline.push({
      status: complaint.status,
      at: now,
      note: `Reporter supplied additional information: ${note}`,
      actorId: req.user.sub,
      actorName: req.user.name,
    })
    await complaint.save()
    const departmentUsers = await User.find({
      organizationId: complaint.organizationId,
      role: 'department',
      department: complaint.department,
      isActive: { $ne: false },
    }).select('_id organizationId')
    for (const departmentUser of departmentUsers) await createNotification(departmentUser, complaint, {
      type: 'additional_information_received',
      dedupeId: String(now.getTime()),
      title: 'Reporter added information',
      message: `${complaint.complaintId} has a new reporter update.`,
    })
    broadcast('complaint-updated', complaint)
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/complaints/:id/related', auth, requireRole('department', 'admin'), async (req, res, next) => {
  try {
    const relatedId = String(req.body.relatedComplaintId || '')
    if (!relatedId || relatedId === req.params.id) return res.status(400).json({ error: 'Choose a different complaint to link' })
    const [complaint, related] = await Promise.all([
      Complaint.findOne({ complaintId: req.params.id, organizationId: req.user.organizationId }),
      Complaint.findOne({ complaintId: relatedId, organizationId: req.user.organizationId }),
    ])
    if (!complaint || !related) return res.status(404).json({ error: 'Complaint not found in this campus' })
    if (req.user.role === 'department' && (complaint.department !== req.user.department || related.department !== req.user.department)) {
      return res.status(403).json({ error: 'You can only link complaints assigned to your department' })
    }
    const now = new Date()
    await Promise.all([
      Complaint.updateOne(
        { _id: complaint._id },
        {
          $addToSet: { relatedComplaintIds: related.complaintId },
          $push: { timeline: { status: complaint.status, at: now, note: `Linked to related report ${related.complaintId}`, actorId: req.user.sub, actorName: req.user.name } },
        },
      ),
      Complaint.updateOne(
        { _id: related._id },
        {
          $addToSet: { relatedComplaintIds: complaint.complaintId },
          $push: { timeline: { status: related.status, at: now, note: `Linked to related report ${complaint.complaintId}`, actorId: req.user.sub, actorName: req.user.name } },
        },
      ),
    ])
    const updated = await Complaint.findById(complaint._id)
    broadcast('complaint-updated', updated)
    res.json({ complaint: complaintView(updated) })
  } catch (error) {
    next(error)
  }
})

app.get('/api/stats', auth, async (req, res, next) => {
  try {
    const scope = complaintScope(req.user)
    const dateScope = { ...scope }
    if (req.query.from || req.query.to) {
      const from = req.query.from ? new Date(`${req.query.from}T00:00:00.000Z`) : null
      const to = req.query.to ? new Date(`${req.query.to}T23:59:59.999Z`) : null
      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())) || (from && to && from > to)) {
        return res.status(400).json({ error: 'Use a valid date range with the start date on or before the end date' })
      }
      dateScope.createdAt = {}
      if (from) dateScope.createdAt.$gte = from
      if (to) dateScope.createdAt.$lte = to
    }
    const trendStart = new Date()
    trendStart.setUTCDate(trendStart.getUTCDate() - 6)
    trendStart.setUTCHours(0, 0, 0, 0)
    const [total, inProgress, resolved, rejected, attention, overdue, trendRows, reopened, highPriority, pending, resolutionSubmitted, departmentRows, locationRows, resolutionRows, monthlyRows] = await Promise.all([
      Complaint.countDocuments(dateScope),
      Complaint.countDocuments({
        ...dateScope,
        $or: [
          { status: { $in: ['In Progress', 'On Hold'] } },
          { status: 'Assigned', departmentAcknowledgedAt: { $ne: null } },
        ],
      }),
      Complaint.countDocuments({ ...dateScope, status: 'Closed' }),
      Complaint.countDocuments({ ...dateScope, status: 'Rejected' }),
      Complaint.countDocuments({
        ...dateScope,
        status: { $nin: ['Closed', 'Rejected'] },
        $or: [{ priority: 'Critical' }, { status: { $in: ['Needs Department Review', 'Awaiting Student Confirmation', 'Reopened'] } }],
      }),
      Complaint.countDocuments({
        ...dateScope,
        departmentResponseDueAt: { $lte: new Date() },
        departmentAcknowledgedAt: null,
        departmentFirstResponseAt: null,
        status: { $nin: ['Closed', 'Rejected'] },
      }),
      Complaint.aggregate([
        { $match: { ...dateScope, 'timeline.at': { $gte: trendStart } } },
        { $unwind: '$timeline' },
        { $match: { 'timeline.at': { $gte: trendStart } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$timeline.at', timezone: 'UTC' } },
            new: { $sum: { $cond: [{ $in: ['$timeline.status', ['Complaint submitted', 'Submitted']] }, 1, 0] } },
            resolved: { $sum: { $cond: [{ $eq: ['$timeline.status', 'Closed'] }, 1, 0] } },
          },
        },
      ]),
      Complaint.countDocuments({ ...dateScope, status: 'Reopened' }),
      Complaint.countDocuments({ ...dateScope, priority: { $in: ['Critical', 'High'] }, status: { $nin: ['Closed', 'Rejected'] } }),
      Complaint.countDocuments({
        ...dateScope,
        $or: [
          { status: { $in: ['Submitted', 'Needs Department Review'] } },
          { status: 'Assigned', departmentAcknowledgedAt: null },
        ],
      }),
      Complaint.countDocuments({ ...dateScope, status: 'Awaiting Student Confirmation' }),
      Complaint.aggregate([
        { $match: dateScope },
        { $group: { _id: '$department', total: { $sum: 1 }, open: { $sum: { $cond: [{ $in: ['$status', ['Closed', 'Rejected']] }, 0, 1] } }, reopened: { $sum: { $cond: [{ $eq: ['$status', 'Reopened'] }, 1, 0] } } } },
        { $sort: { total: -1 } },
      ]),
      Complaint.aggregate([
        { $match: dateScope },
        { $group: { _id: '$location', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
      Complaint.aggregate([
        { $match: { ...dateScope, status: 'Closed' } },
        { $unwind: '$timeline' },
        { $match: { 'timeline.status': 'Closed' } },
        { $group: { _id: '$_id', createdAt: { $first: '$createdAt' }, closedAt: { $max: '$timeline.at' } } },
        { $group: { _id: null, averageMs: { $avg: { $subtract: ['$closedAt', '$createdAt'] } } } },
      ]),
      Complaint.aggregate([
        { $match: dateScope },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'UTC' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ])
    const trend = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(trendStart)
      day.setUTCDate(day.getUTCDate() + index)
      const key = day.toISOString().slice(0, 10)
      const row = trendRows.find(item => item._id === key)
      return { name: day.toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' }), new: row?.new || 0, resolved: row?.resolved || 0 }
    })
    res.json({
      total, inProgress, resolved, rejected, attention, overdue, reopened, highPriority, pending, resolutionSubmitted,
      averageResolutionHours: resolutionRows[0]?.averageMs ? Number((resolutionRows[0].averageMs / 3600000).toFixed(1)) : 0,
      departmentStats: departmentRows,
      frequentLocations: locationRows,
      monthlyTrend: monthlyRows.map(row => ({ month: row._id, complaints: row.count })),
      trend,
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/notifications', auth, async (req, res, next) => {
  try {
    const notifications = await Notification.find({ userId: req.user.sub, organizationId: req.user.organizationId }).sort({ createdAt: -1 }).limit(100).lean()
    res.json({ notifications: notifications.map(item => ({ ...item, id: String(item._id), at: item.createdAt })) })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/notifications/:id/read', auth, async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.sub, organizationId: req.user.organizationId, deliveryStatus: { $ne: 'Acknowledged' } },
      { read: true, readAt: new Date(), deliveryStatus: 'Read' },
      { new: true },
    )
    if (!notification) return res.status(404).json({ error: 'Notification not found' })
    res.json({ notification })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/notifications/:id/delivered', auth, async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.sub, organizationId: req.user.organizationId, deliveryStatus: { $in: ['Pending', 'Sent'] } },
      { deliveryStatus: 'Delivered', deliveredAt: new Date(), 'channels.web.status': 'Delivered' },
      { new: true },
    )
    if (!notification) return res.status(404).json({ error: 'Notification not found or already delivered' })
    res.json({ notification })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/notifications/:id/acknowledge', auth, async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.sub, organizationId: req.user.organizationId },
      { acknowledgedAt: new Date(), deliveryStatus: 'Acknowledged', read: true },
      { new: true },
    )
    if (!notification) return res.status(404).json({ error: 'Notification not found' })
    if (notification.complaintId && ['department', 'admin'].includes(req.user.role)) {
      const complaint = await Complaint.findOne({
        complaintId: notification.complaintId,
        organizationId: req.user.organizationId,
        ...(req.user.role === 'department' ? { department: req.user.department } : {}),
      })
      if (complaint) await recordDepartmentAcknowledgement(complaint, req.user)
    }
    res.json({ notification })
  } catch (error) {
    next(error)
  }
})

app.get('/api/notifications/push-config', auth, (req, res, next) => {
  try {
    const config = firebaseWebConfig()
    res.json({
      enabled: Boolean(firebaseAdminReady && config && process.env.FIREBASE_VAPID_KEY),
      config,
      vapidKey: process.env.FIREBASE_VAPID_KEY || null,
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/notifications/preferences', auth, async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.user.sub, organizationId: req.user.organizationId })
      .select('phone notificationPreferences')
      .lean()
    if (!user) return res.status(404).json({ error: 'User not found' })
    res.json({
      phone: user.phone || '',
      preferences: user.notificationPreferences || { pushEnabled: true, smsEnabled: false, emailEnabled: false },
    })
  } catch (error) {
    next(error)
  }
})

app.put('/api/notifications/devices', auth, async (req, res, next) => {
  try {
    const token = String(req.body.token || '')
    if (token.length < 50 || token.length > 4096) return res.status(400).json({ error: 'Invalid push token' })
    await User.updateOne(
      { _id: req.user.sub, organizationId: req.user.organizationId },
      {
        $pull: { pushTokens: { token } },
        $set: { 'notificationPreferences.pushEnabled': true },
      },
    )
    await User.updateOne(
      { _id: req.user.sub, organizationId: req.user.organizationId },
      { $push: { pushTokens: { $each: [{ token, updatedAt: new Date() }], $slice: -10 } } },
    )
    res.json({ registered: true })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/notifications/devices', auth, async (req, res, next) => {
  try {
    const token = String(req.body.token || '')
    if (!token) return res.status(400).json({ error: 'Push token is required' })
    await User.updateOne(
      { _id: req.user.sub, organizationId: req.user.organizationId },
      { $pull: { pushTokens: { token } } },
    )
    res.json({ removed: true })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/notifications/preferences', auth, async (req, res, next) => {
  try {
    const updates = {}
    const unset = {}
    if (typeof req.body.pushEnabled === 'boolean') updates['notificationPreferences.pushEnabled'] = req.body.pushEnabled
    if (typeof req.body.smsEnabled === 'boolean') updates['notificationPreferences.smsEnabled'] = req.body.smsEnabled
    if (typeof req.body.emailEnabled === 'boolean') updates['notificationPreferences.emailEnabled'] = req.body.emailEnabled
    if (req.body.phone !== undefined) {
      const phone = String(req.body.phone).trim()
      if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) return res.status(400).json({ error: 'Phone number must use international format, for example +15551234567' })
      if (phone) updates.phone = phone
      else unset.phone = ''
    }
    if (req.body.smsEnabled === true && !req.body.phone && req.user.phone == null) {
      return res.status(400).json({ error: 'Add a phone number before enabling SMS alerts' })
    }
    const user = await User.findOneAndUpdate(
      { _id: req.user.sub, organizationId: req.user.organizationId },
      { ...(Object.keys(updates).length ? { $set: updates } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      { new: true },
    ).select('phone notificationPreferences')
    res.json({ preferences: user.notificationPreferences, phone: user.phone || '' })
  } catch (error) {
    next(error)
  }
})

app.post('/api/notifications/test', auth, async (req, res, next) => {
  try {
    const notification = await Notification.create({
      userId: req.user.sub,
      organizationId: req.user.organizationId,
      type: 'test',
      priority: 'Low',
      title: 'CampusMind test alert',
      message: 'Your notification settings are working.',
      channels: { push: { status: 'Pending' }, sms: { status: 'Pending' }, email: { status: 'Pending' } },
    })
    const view = { ...notification.toObject(), id: String(notification._id), at: notification.createdAt }
    const currentUser = await User.findById(req.user.sub).select('_id organizationId').lean()
    if (currentUser) broadcastUserNotification(currentUser, view)
    res.status(201).json({ notification: view })
  } catch (error) {
    next(error)
  }
})

app.get('/api/agents', auth, async (req, res, next) => {
  try {
    let scope = { organizationId: req.user.organizationId }
    if (['student', 'faculty'].includes(req.user.role)) {
      const complaints = await Complaint.find({ reporterId: req.user.sub }).select('complaintId').lean()
      scope.complaintId = { $in: complaints.map(item => item.complaintId) }
    } else if (req.user.role === 'department') {
      scope.department = req.user.department
    }
    const executions = await AgentExecution.find(scope).sort({ timestamp: -1 }).limit(100).lean()
    res.json({ agents: AGENT_NAMES, executions })
  } catch (error) {
    next(error)
  }
})

app.post('/api/insights/ask', auth, async (req, res, next) => {
  try {
    const scope = complaintScope(req.user)
    const [total, resolved, byDepartment, byLocation, critical] = await Promise.all([
      Complaint.countDocuments(scope),
      Complaint.countDocuments({ ...scope, status: 'Closed' }),
      Complaint.aggregate([{ $match: scope }, { $group: { _id: '$department', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      Complaint.aggregate([{ $match: scope }, { $group: { _id: '$location', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 3 }]),
      Complaint.countDocuments({ ...scope, priority: 'Critical', status: { $nin: ['Closed', 'Rejected'] } }),
    ])
    const question = String(req.body.question || '').toLowerCase()
    let answer
    if (question.includes('department') || question.includes('workload')) {
      answer = byDepartment[0] ? `${byDepartment[0]._id}: ${byDepartment[0].count} complaint(s).` : 'No complaints have been recorded.'
    } else if (question.includes('building') || question.includes('location')) {
      answer = byLocation[0] ? `${byLocation[0]._id}: ${byLocation[0].count} complaint(s).` : 'No complaint locations have been recorded.'
    } else if (question.includes('overdue') || question.includes('urgent') || question.includes('critical')) {
      answer = `${critical} open critical-priority complaint(s). SLA deadlines are not configured, so overdue counts cannot be inferred.`
    } else {
      answer = `${total} total complaint(s); ${resolved} closed after verification; ${critical} open critical-priority complaint(s).`
    }
    res.json({
      answer,
      facts: { total, resolved, critical, byDepartment, byLocation },
      recommendations: critical ? ['Review the open critical-priority complaints first.'] : [],
      source: 'MongoDB complaint records',
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    next(error)
  }
})

app.use('/api', (error, req, res, next) => {
  console.error('API error:', error.message)
  if (res.headersSent) return next(error)
  res.status(error.status || (error instanceof multer.MulterError ? 400 : 500)).json({ error: error.message || 'Internal server error' })
})

app.get(/.*/, (req, res, next) => {
  if (req.path.startsWith('/api/')) return next()
  res.sendFile(path.join(distDir, 'index.html'), error => {
    if (error) next()
  })
})

function classifyDepartment(text) {
  const rules = [
    { department: 'CSE (AI & ML)', terms: ['machine learning', 'artificial intelligence', 'neural network', 'gpu', 'model training', 'deep learning'] },
    { department: 'Data Science', terms: ['data science', 'dataset', 'data analytics', 'data visualization', 'statistics', 'database query'] },
    { department: 'ECE', terms: ['circuit', 'microcontroller', 'sensor', 'signal', 'electronics', 'oscilloscope', 'ece lab'] },
    { department: 'EEE', terms: ['transformer', 'motor', 'power supply', 'electrical panel', 'voltage', 'eee lab'] },
    { department: 'CSE', terms: ['software', 'wifi', 'wi-fi', 'network', 'computer', 'laptop', 'projector', 'coding', 'server', 'internet'] },
  ]
  const scores = rules.map(rule => ({
    department: rule.department,
    score: rule.terms.filter(term => text.includes(term)).length,
  })).sort((a, b) => b.score - a.score)
  if (!scores[0]?.score) return { department: null, confidence: 0.3 }
  const confidence = Math.min(0.96, 0.58 + scores[0].score * 0.1 + (scores[0].score > (scores[1]?.score || 0) ? 0.08 : 0))
  return { department: scores[0].department, confidence }
}

function classifyCategory(text) {
  if (/wifi|wi-fi|internet|network|router|access point/.test(text)) return 'Internet and Wi-Fi'
  if (/water|leak|washroom|drain|tap|plumbing|supply/.test(text)) return 'Water supply'
  if (/projector|classroom|computer|laptop|screen|smart board|whiteboard|desk|chair/.test(text)) return 'Classroom equipment'
  if (/laboratory|lab equipment|microscope|oscilloscope|centrifuge|apparatus|sensor|circuit|electronics/.test(text)) return 'Laboratory equipment'
  if (/power|electrical|voltage|transformer|motor|exposed wire|wiring|light|fan/.test(text)) return 'Electrical issues'
  if (/clean|waste|garbage|litter|sanitation|dirty|hygiene/.test(text)) return 'Cleanliness'
  if (/building|ceiling|roof|wall|floor|door|window|pathway|road|structural|infrastructure/.test(text)) return 'Infrastructure'
  return 'Other maintenance issues'
}

function recommendPriority(text) {
  if (/fire|smoke|spark|exposed wire|electric shock|unsafe|injury|medical emergency/.test(text)) return 'Critical'
  if (/urgent|today|exam|presentation|class in progress|multiple|many students|water leak|flood/.test(text)) return 'High'
  if (/not working|broken|failure|unavailable|cannot access/.test(text)) return 'Medium'
  return 'Low'
}

async function analyzeComplaint(complaint, requestedPriority) {
  const text = `${complaint.title} ${complaint.description}`.toLowerCase()
  const routing = classifyDepartment(text)
  const category = classifyCategory(text)
  const missingInformation = []
  if (!complaint.location) missingInformation.push('location')
  if (complaint.description.trim().length < 20) missingInformation.push('more detail about the issue')
  const safetySignals = ['fire', 'smoke', 'spark', 'exposed wire', 'electric shock', 'injury', 'medical emergency']
    .filter(signal => text.includes(signal))
  const extractedDetails = [complaint.area && `Area: ${complaint.area}`, complaint.location && `Location: ${complaint.location}`]
    .filter(Boolean)
  return {
    category,
    recommendedDepartment: routing.department,
    recommendedPriority: requestedPriority === 'AI recommended' ? recommendPriority(text) : requestedPriority,
    summary: `${category} reported at ${complaint.location}${complaint.area ? `, ${complaint.area}` : ''}.`,
    extractedDetails,
    safetySignals,
    resolutionRecommendations: suggestActions({ category }),
    missingInformation,
    confidence: routing.confidence,
    method: 'Transparent rules-based analysis; recommendations require staff review.',
  }
}

function tokenize(value) {
  return new Set(value.toLowerCase().match(/[a-z0-9]{3,}/g) || [])
}

async function verifyComplaint(complaint, analysis = {}) {
  const recent = await Complaint.find({
    organizationId: complaint.organizationId,
    complaintId: { $ne: complaint.complaintId },
    createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    status: { $nin: ['Closed', 'Rejected'] },
  }).select('complaintId title description location area category department status createdAt').sort({ createdAt: -1 }).limit(500).lean()
  const currentTokens = tokenize(`${complaint.title} ${complaint.description}`)
  const candidates = recent.map(item => {
    const otherTokens = tokenize(`${item.title} ${item.description}`)
    const intersection = [...currentTokens].filter(token => otherTokens.has(token)).length
    const union = new Set([...currentTokens, ...otherTokens]).size
    const textSimilarity = union ? intersection / union : 0
    const normalizedLocation = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
    const sameLocation = normalizedLocation(item.location) === normalizedLocation(complaint.location)
    const sameArea = normalizedLocation(item.area) === normalizedLocation(complaint.area)
    const sameCategory = item.category === (analysis.category || complaint.category)
    const sameStatus = item.status === complaint.status
    const score = Math.min(1, textSimilarity * 0.5 + (sameLocation ? 0.25 : 0) + (sameArea && complaint.area ? 0.1 : 0) + (sameCategory ? 0.1 : 0) + (sameStatus ? 0.05 : 0))
    return {
      complaintId: item.complaintId,
      title: item.title,
      location: item.location,
      area: item.area,
      category: item.category,
      status: item.status,
      department: item.department,
      similarity: Number(score.toFixed(2)),
    }
  }).filter(item => item.similarity >= 0.3).sort((a, b) => b.similarity - a.similarity).slice(0, 5)
  return {
    possibleDuplicates: candidates,
    recommendIncidentReview: candidates.length > 0,
    summary: candidates.length ? `${candidates.length} potentially related report(s) found; none were discarded.` : 'No likely duplicate reports found.',
    confidence: candidates.length ? candidates[0].similarity : 0.8,
  }
}

async function routeComplaint(complaint, analysis, requestedDepartment) {
  const manual = DEPARTMENTS.includes(requestedDepartment) ? requestedDepartment : null
  const chosen = manual || (analysis.confidence >= 0.6 && DEPARTMENTS.includes(analysis.recommendedDepartment) ? analysis.recommendedDepartment : null)
  if (!chosen) {
    return { department: null, reason: 'Uncertain match; administrator department review required.', workload: null, confidence: analysis.confidence }
  }
  const workload = await Complaint.countDocuments({
    organizationId: complaint.organizationId,
    department: chosen,
    status: { $nin: ['Closed'] },
  })
  return {
    department: chosen,
    method: manual ? 'Requester-selected department, validated against institution configuration.' : 'Rule-based recommendation validated against configured departments.',
    reason: manual ? `User-selected ${chosen}; current open workload is ${workload}.` : `Matched ${chosen}; current open workload is ${workload}.`,
    workload,
    confidence: manual ? 1 : analysis.confidence,
  }
}

function suggestActions(complaint) {
  const actions = {
    'Internet and Wi-Fi': ['Check campus network status and the affected access point.', 'Verify connectivity at the reported location.', 'Record technical findings and update the reporter.'],
    'Classroom equipment': ['Inspect the reported equipment and its power or connection.', 'Test the equipment after any repair.', 'Record work notes and request reporter confirmation.'],
    'Laboratory equipment': ['Secure equipment if there is a safety risk.', 'Have authorized staff inspect and test the device.', 'Document repair findings and test results.'],
    'Electrical issues': ['Keep people clear of any immediate electrical hazard.', 'Have authorized electrical staff inspect the equipment.', 'Document safe testing and completion.'],
    'Water supply': ['Check the affected area and contain immediate water risks.', 'Inspect the relevant water supply or drainage fixture.', 'Record work performed and ask the reporter to verify.'],
    Cleanliness: ['Inspect and clean the reported area.', 'Check whether waste or sanitation services need follow-up.', 'Record completion and ask the reporter to verify.'],
    Infrastructure: ['Inspect the reported structure and restrict access if unsafe.', 'Arrange an authorized facilities assessment.', 'Record repairs and request reporter confirmation.'],
  }
  return {
    suggestedSteps: actions[complaint.category] || ['Review the reported location and description.', 'Have the assigned department inspect the issue.', 'Record progress and ask the reporter to verify completion.'],
    physicalWorkPerformed: false,
    note: 'This is a suggested plan only. The system does not perform physical maintenance.',
    confidence: 0.75,
  }
}

function recommendFollowUp(complaint) {
  const pendingStudent = complaint.status === 'Awaiting Student Confirmation'
  return {
    nextAction: pendingStudent ? 'Request student resolution confirmation.' : complaint.status === 'Needs Department Review' ? 'Request administrator routing review.' : 'Await an authorized department update.',
    requiresAttention: ['Needs Department Review', 'Reopened', 'Awaiting Student Confirmation'].includes(complaint.status),
    slaConfigured: false,
    dueAt: null,
    note: 'No institution SLA policy is configured; no deadline or overdue claim was invented.',
    confidence: 1,
  }
}

async function generateAnalytics(complaint) {
  const [total, byDepartment, byLocation] = await Promise.all([
    Complaint.countDocuments({ organizationId: complaint.organizationId }),
    Complaint.aggregate([
      { $match: { organizationId: complaint.organizationId } },
      { $group: { _id: '$department', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Complaint.aggregate([
      { $match: { organizationId: complaint.organizationId } },
      { $group: { _id: '$location', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
  ])
  return {
    facts: { totalComplaints: total, complaintsByDepartment: byDepartment, complaintsByLocation: byLocation },
    recommendations: byLocation.filter(item => item.count >= 3).map(item => `Review recurring reports at ${item._id}.`),
    confidence: 1,
    source: 'Current institution complaint records in MongoDB.',
  }
}

app.use((error, req, res, next) => {
  console.error('Request error:', error.message)
  if (res.headersSent) return next(error)
  res.status(error.status || 500).json({ error: error.message || 'Internal server error' })
})

if (isAdminSetupCommand) {
  setupInitialAdmin()
    .then(() => console.log('Initial administrator created. Sign in through the Administrator portal.'))
    .catch(error => {
      console.error(`Admin setup failed: ${error.message}`)
      process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
} else {
  app.listen(port, '0.0.0.0', () => console.log(`CampusMind server running at http://localhost:${port}`))
}
