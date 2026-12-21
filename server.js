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

const app = express()
const port = process.env.PORT || 3001
const projectDir = path.dirname(fileURLToPath(import.meta.url))
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(projectDir, 'data')
const uploadDir = path.join(dataDir, 'uploads')
const distDir = path.join(projectDir, 'dist')
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/campusmind'
const departmentResponseIntervalHours = Number(process.env.DEPARTMENT_RESPONSE_INTERVAL_HOURS || 24)

if (!Number.isFinite(departmentResponseIntervalHours) || departmentResponseIntervalHours <= 0) {
  throw new Error('DEPARTMENT_RESPONSE_INTERVAL_HOURS must be a positive number')
}

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production')
}
if (process.env.NODE_ENV === 'production' && !process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI must be set in production')
}

const jwtSecret = process.env.JWT_SECRET || 'campusmind-local-development-secret'
fs.mkdirSync(uploadDir, { recursive: true })

const upload = multer({ dest: uploadDir, limits: { fileSize: 10 * 1024 * 1024, files: 5 } })
const { Schema } = mongoose

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, required: true, enum: ['student', 'faculty', 'department', 'admin'] },
  department: String,
  organizationId: { type: String, required: true, index: true },
}, { timestamps: true })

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
  category: { type: String, default: 'General' },
  department: { type: String, default: 'Unassigned', index: true },
  requestedDepartment: String,
  priority: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'Medium' },
  status: { type: String, default: 'Submitted', index: true },
  departmentResponseDueAt: Date,
  departmentFirstResponseAt: Date,
  departmentReminderSentAt: Date,
  reporterId: { type: Schema.Types.ObjectId, ref: 'CampusUser', required: true, index: true },
  organizationId: { type: String, required: true, index: true },
  evidence: [String],
  timeline: [timelineSchema],
  agentResults: { type: Schema.Types.Mixed, default: {} },
  studentConfirmation: { type: Schema.Types.Mixed, default: null },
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
  title: { type: String, required: true },
  message: { type: String, required: true },
  read: { type: Boolean, default: false },
}, { timestamps: true })

const User = mongoose.models.CampusUser || mongoose.model('CampusUser', userSchema)
const Complaint = mongoose.models.CampusComplaint || mongoose.model('CampusComplaint', complaintSchema)
const AgentExecution = mongoose.models.AgentExecution || mongoose.model('AgentExecution', agentExecutionSchema)
const Notification = mongoose.models.CampusNotification || mongoose.model('CampusNotification', notificationSchema)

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
  void connectMongo()
})
void connectMongo()

const DEPARTMENTS = ['CSE', 'CSE (AI & ML)', 'ECE', 'EEE', 'Data Science']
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

function broadcastDepartmentAlert(complaint, notification) {
  for (const client of sseClients) {
    const { user } = client
    if (user.organizationId === complaint.organizationId && user.role === 'department' && user.department === complaint.department) {
      client.res.write(`event: department-alert\ndata: ${JSON.stringify({ complaintId: complaint.complaintId, notification })}\n\n`)
    }
  }
}

async function sendDepartmentReminders() {
  if (mongoose.connection.readyState !== 1) return
  const now = new Date()
  const overdueComplaints = await Complaint.find({
    department: { $ne: 'Unassigned' },
    departmentResponseDueAt: { $lte: now },
    departmentFirstResponseAt: null,
    departmentReminderSentAt: null,
    status: { $ne: 'Closed' },
  }).limit(100)

  for (const complaint of overdueComplaints) {
    const departmentUsers = await User.find({
      organizationId: complaint.organizationId,
      role: 'department',
      department: complaint.department,
    }).select('_id')
    if (!departmentUsers.length) continue

    const claimedComplaint = await Complaint.findOneAndUpdate(
      {
        _id: complaint._id,
        departmentFirstResponseAt: null,
        departmentReminderSentAt: null,
        status: { $ne: 'Closed' },
      },
      { departmentReminderSentAt: now },
      { new: true },
    )
    if (!claimedComplaint) continue

    const notification = {
      title: 'Department response overdue',
      message: `${complaint.complaintId} has not received a department update within ${departmentResponseIntervalHours} hour${departmentResponseIntervalHours === 1 ? '' : 's'}. Please review it.`,
    }
    try {
      await Notification.insertMany(departmentUsers.map(user => ({
        ...notification,
        userId: user._id,
        organizationId: complaint.organizationId,
      })))
    } catch (error) {
      await Complaint.updateOne(
        { _id: complaint._id, departmentReminderSentAt: now },
        { $unset: { departmentReminderSentAt: 1 } },
      )
      throw error
    }
    broadcastDepartmentAlert(complaint, notification)
  }
}

const departmentReminderTimer = setInterval(() => {
  sendDepartmentReminders().catch(error => console.error(`Unable to send department response reminders: ${error.message}`))
}, 60 * 1000)
departmentReminderTimer.unref()

function auth(req, res, next) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Authentication required' })
  try {
    req.user = jwt.verify(header.slice(7), jwtSecret)
    next()
  } catch {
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
  return { id: String(user._id), name: user.name, email: user.email, role: user.role, department: user.department }
}

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { name, email, password, role = 'student', department } = req.body
    if (!name?.trim() || !email || !password || password.length < 6) {
      return res.status(400).json({ error: 'Name, valid email, and a 6-character password are required' })
    }
    if (!['student', 'faculty', 'department', 'admin'].includes(role)) return res.status(400).json({ error: 'Invalid role' })
    if (['faculty', 'department'].includes(role) && !DEPARTMENTS.includes(department)) {
      return res.status(400).json({ error: 'Faculty and department staff must select one of the five departments' })
    }
    const passwordHash = await bcrypt.hash(password, 10)
    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      role,
      organizationId: 'north-campus',
      ...(['faculty', 'department'].includes(role) ? { department } : {}),
    })
    const token = jwt.sign({
      sub: String(user._id),
      role: user.role,
      name: user.name,
      organizationId: user.organizationId,
      department: user.department,
    }, jwtSecret, { expiresIn: '12h' })
    res.status(201).json({ token, user: userView(user) })
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'An account already exists for this email' })
    next(error)
  }
})

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const user = await User.findOne({ email: String(req.body.email || '').toLowerCase().trim() })
    if (!user || !(await bcrypt.compare(req.body.password || '', user.passwordHash))) {
      return res.status(401).json({ error: 'Incorrect email or password' })
    }
    const token = jwt.sign({
      sub: String(user._id),
      role: user.role,
      name: user.name,
      organizationId: user.organizationId,
      department: user.department,
    }, jwtSecret, { expiresIn: '12h' })
    res.json({ token, user: userView(user) })
  } catch (error) {
    next(error)
  }
})

app.get('/api/events', (req, res) => {
  const token = req.query.token
  if (!token) return res.status(401).end()
  let user
  try {
    user = jwt.verify(token, jwtSecret)
  } catch {
    return res.status(401).end()
  }
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()
  res.write(`event: connected\ndata: ${JSON.stringify({ connected: true })}\n\n`)
  const client = { user, res }
  sseClients.add(client)
  req.on('close', () => sseClients.delete(client))
})

app.get('/api/departments', auth, (req, res) => {
  res.json({ departments: DEPARTMENTS })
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

app.get('/api/evidence/:filename', auth, async (req, res, next) => {
  try {
    const filename = path.basename(req.params.filename)
    if (filename !== req.params.filename) return res.status(400).json({ error: 'Invalid evidence path' })
    const complaint = await Complaint.findOne({
      evidence: `/api/evidence/${filename}`,
      ...complaintScope(req.user),
    }).select('_id')
    if (!complaint) return res.status(404).json({ error: 'Evidence not found' })
    res.sendFile(path.join(uploadDir, filename), error => {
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
  try {
    const { title, description, location, department = 'AI recommended', priority = 'AI recommended' } = req.body
    if (!title?.trim() || !description?.trim() || !location?.trim()) {
      return res.status(400).json({ error: 'Title, description, and location are required' })
    }
    if (department !== 'AI recommended' && !DEPARTMENTS.includes(department)) {
      return res.status(400).json({ error: 'Select a valid department or AI recommended routing' })
    }
    if (!['AI recommended', 'Critical', 'High', 'Medium', 'Low'].includes(priority)) {
      return res.status(400).json({ error: 'Select a valid priority' })
    }

    const now = new Date()
    const complaint = await Complaint.create({
      complaintId: `CMP-${now.getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      title: title.trim(),
      description: description.trim(),
      location: location.trim(),
      department: 'Unassigned',
      requestedDepartment: department,
      priority: priority === 'AI recommended' ? 'Medium' : priority,
      status: 'Submitted',
      reporterId: req.user.sub,
      organizationId: req.user.organizationId,
      evidence: (req.files || []).map(file => `/api/evidence/${path.basename(file.path)}`),
      timeline: [{ status: 'Complaint submitted', at: now, note: `Submitted by ${req.user.name}`, actorId: req.user.sub, actorName: req.user.name }],
    })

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
    verification = await run(AGENT_NAMES[1], { complaintId: complaint.complaintId, analysis }, () => verifyComplaint(complaint))
    routing = await run(AGENT_NAMES[2], { requestedDepartment: department, recommendation: analysis.recommendedDepartment }, async () => routeComplaint(complaint, analysis, department))

    complaint.category = analysis.category || 'General'
    complaint.priority = priority === 'AI recommended' ? (analysis.recommendedPriority || 'Medium') : priority
    complaint.department = routing.department || 'Unassigned'
    complaint.status = routing.department ? 'Assigned' : 'Needs Department Review'
    complaint.timeline.push(
      { status: 'AI analysis completed', at: new Date(), note: analysis.summary || 'Analysis complete', actorName: 'Complaint Analysis Agent' },
      { status: 'Duplicate verification completed', at: new Date(), note: verification.summary || 'Verification complete', actorName: 'Verification Agent' },
      { status: complaint.status, at: new Date(), note: routing.reason || 'Routing recommendation recorded', actorName: 'Department Routing Agent' },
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

    const notification = {
      userId: req.user.sub,
      organizationId: req.user.organizationId,
      title: 'Complaint submitted',
      message: `${complaint.complaintId} was analyzed and ${complaint.department === 'Unassigned' ? 'flagged for department review' : `routed to ${complaint.department}`}.`,
    }
    await Notification.create(notification)
    if (complaint.department !== 'Unassigned') {
      const departmentUsers = await User.find({
        organizationId: complaint.organizationId,
        role: 'department',
        department: complaint.department,
      }).select('_id')
      if (departmentUsers.length) {
        const departmentNotification = {
          title: 'Complaint assigned',
          message: `${complaint.complaintId} has been routed to ${complaint.department}.`,
        }
        await Notification.insertMany(departmentUsers.map(user => ({
          ...departmentNotification,
          userId: user._id,
          organizationId: complaint.organizationId,
        })))
        broadcastDepartmentAlert(complaint, departmentNotification)
      }
    }
    broadcast('complaint-created', complaint)
    res.status(201).json({ complaint: complaintView(complaint), agentWorkflow: { workflowId, status: workflowErrors.length ? 'partial' : 'completed', errors: workflowErrors } })
  } catch (error) {
    if (coordinatorExecution) {
      coordinatorExecution.status = 'failed'
      coordinatorExecution.errorDetails = error.message
      await coordinatorExecution.save()
    }
    next(error)
  }
})

app.patch('/api/complaints/:id/status', auth, requireRole('department', 'admin'), async (req, res, next) => {
  try {
    const { status, note = '', evidence = [] } = req.body
    const allowed = ['Assigned', 'In Progress', 'Awaiting Student Confirmation', 'Reopened', 'Needs Department Review']
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Department staff cannot close a complaint; request student confirmation instead' })
    const complaint = await Complaint.findOne({ complaintId: req.params.id, organizationId: req.user.organizationId })
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' })
    if (req.user.role === 'department' && complaint.department !== req.user.department) {
      return res.status(403).json({ error: 'You cannot update another department’s complaint' })
    }
    const now = new Date()
    complaint.status = status
    complaint.timeline.push({
      status,
      at: now,
      note: note || 'Status updated by authorized staff',
      actorId: req.user.sub,
      actorName: req.user.name,
      evidence,
    })
    complaint.departmentFirstResponseAt ||= now
    await complaint.save()
    await Notification.create({
      userId: complaint.reporterId,
      organizationId: complaint.organizationId,
      title: status === 'Awaiting Student Confirmation' ? 'Resolution confirmation needed' : 'Complaint updated',
      message: `${complaint.complaintId} is now ${status}.`,
    })
    broadcast('complaint-updated', complaint)
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.post('/api/complaints/:id/verify', auth, requireRole('student', 'faculty'), async (req, res, next) => {
  try {
    const complaint = await Complaint.findOne({
      complaintId: req.params.id,
      organizationId: req.user.organizationId,
      reporterId: req.user.sub,
    })
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' })
    if (complaint.status !== 'Awaiting Student Confirmation') {
      return res.status(409).json({ error: 'Student verification is only available after department completion' })
    }
    const resolved = req.body.resolved === true
    const now = new Date()
    complaint.status = resolved ? 'Closed' : 'Reopened'
    complaint.studentConfirmation = { resolved, comment: req.body.comment || '', at: now, userId: req.user.sub }
    complaint.timeline.push({
      status: complaint.status,
      at: now,
      note: resolved ? `Student confirmed resolution: ${req.body.comment || 'Issue resolved'}` : `Student reports issue remains: ${req.body.comment || ''}`,
      actorId: req.user.sub,
      actorName: req.user.name,
    })
    await complaint.save()
    await Notification.create({
      userId: complaint.reporterId,
      organizationId: complaint.organizationId,
      title: resolved ? 'Complaint closed' : 'Complaint reopened',
      message: resolved ? `${complaint.complaintId} was closed after your confirmation.` : `${complaint.complaintId} was reopened.`,
    })
    broadcast('complaint-updated', complaint)
    res.json({ complaint: complaintView(complaint) })
  } catch (error) {
    next(error)
  }
})

app.get('/api/stats', auth, async (req, res, next) => {
  try {
    const scope = complaintScope(req.user)
    const trendStart = new Date()
    trendStart.setUTCDate(trendStart.getUTCDate() - 6)
    trendStart.setUTCHours(0, 0, 0, 0)
    const [total, inProgress, resolved, attention, trendRows] = await Promise.all([
      Complaint.countDocuments(scope),
      Complaint.countDocuments({ ...scope, status: { $in: ['In Progress', 'Assigned', 'Submitted'] } }),
      Complaint.countDocuments({ ...scope, status: 'Closed' }),
      Complaint.countDocuments({ ...scope, $or: [{ priority: 'Critical' }, { status: { $in: ['Needs Department Review', 'Awaiting Student Confirmation', 'Reopened'] } }] }),
      Complaint.aggregate([
        { $match: { ...scope, 'timeline.at': { $gte: trendStart } } },
        { $unwind: '$timeline' },
        { $match: { 'timeline.at': { $gte: trendStart } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$timeline.at', timezone: 'UTC' } },
            new: { $sum: { $cond: [{ $eq: ['$timeline.status', 'Complaint submitted'] }, 1, 0] } },
            resolved: { $sum: { $cond: [{ $eq: ['$timeline.status', 'Closed'] }, 1, 0] } },
          },
        },
      ]),
    ])
    const trend = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(trendStart)
      day.setUTCDate(day.getUTCDate() + index)
      const key = day.toISOString().slice(0, 10)
      const row = trendRows.find(item => item._id === key)
      return { name: day.toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' }), new: row?.new || 0, resolved: row?.resolved || 0 }
    })
    res.json({ total, inProgress, resolved, attention, trend })
  } catch (error) {
    next(error)
  }
})

app.get('/api/notifications', auth, async (req, res, next) => {
  try {
    const notifications = await Notification.find({ userId: req.user.sub, organizationId: req.user.organizationId }).sort({ createdAt: -1 }).limit(100).lean()
    res.json({ notifications: notifications.map(item => ({ ...item, at: item.createdAt })) })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/notifications/:id/read', auth, async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.sub, organizationId: req.user.organizationId },
      { read: true },
      { new: true },
    )
    if (!notification) return res.status(404).json({ error: 'Notification not found' })
    res.json({ notification })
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
      Complaint.countDocuments({ ...scope, priority: 'Critical', status: { $ne: 'Closed' } }),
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
  res.status(error.status || 500).json({ error: error.message || 'Internal server error' })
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
  if (/wifi|wi-fi|internet|network/.test(text)) return 'Network connectivity'
  if (/water|leak|washroom|drain/.test(text)) return 'Water and sanitation'
  if (/projector|computer|laptop|screen|software/.test(text)) return 'Classroom technology'
  if (/circuit|sensor|signal|electronics/.test(text)) return 'Electronics and lab equipment'
  if (/power|electrical|voltage|transformer|motor/.test(text)) return 'Electrical equipment'
  if (/clean|waste|canteen|food/.test(text)) return 'Campus facilities'
  return 'General campus issue'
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
  const missingInformation = []
  if (!complaint.location) missingInformation.push('location')
  if (complaint.description.trim().length < 20) missingInformation.push('more detail about the issue')
  return {
    category: classifyCategory(text),
    recommendedDepartment: routing.department,
    recommendedPriority: requestedPriority === 'AI recommended' ? recommendPriority(text) : requestedPriority,
    summary: `${classifyCategory(text)} reported at ${complaint.location}.`,
    missingInformation,
    confidence: routing.confidence,
    method: 'Transparent keyword/rule analysis; no external LLM configured.',
  }
}

function tokenize(value) {
  return new Set(value.toLowerCase().match(/[a-z0-9]{3,}/g) || [])
}

async function verifyComplaint(complaint) {
  const recent = await Complaint.find({
    organizationId: complaint.organizationId,
    complaintId: { $ne: complaint.complaintId },
    createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    status: { $ne: 'Closed' },
  }).select('complaintId title description location category department createdAt').lean()
  const currentTokens = tokenize(`${complaint.title} ${complaint.description}`)
  const candidates = recent.map(item => {
    const otherTokens = tokenize(`${item.title} ${item.description}`)
    const intersection = [...currentTokens].filter(token => otherTokens.has(token)).length
    const union = new Set([...currentTokens, ...otherTokens]).size
    const textSimilarity = union ? intersection / union : 0
    const sameLocation = item.location.trim().toLowerCase() === complaint.location.trim().toLowerCase()
    const score = Math.min(1, textSimilarity * 0.65 + (sameLocation ? 0.35 : 0))
    return { complaintId: item.complaintId, title: item.title, location: item.location, similarity: Number(score.toFixed(2)) }
  }).filter(item => item.similarity >= 0.35).sort((a, b) => b.similarity - a.similarity).slice(0, 5)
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
    'Network connectivity': ['Check campus network status and affected access point.', 'Verify connectivity at the reported location.', 'Record the technical findings and update the reporter.'],
    'Classroom technology': ['Inspect the reported equipment and power/connection.', 'Test the equipment after any repair.', 'Record work notes and request student confirmation.'],
    'Electronics and lab equipment': ['Secure the equipment if unsafe.', 'Have authorized department staff inspect the device.', 'Document repair and test results.'],
    'Electrical equipment': ['Keep users clear if there is a safety risk.', 'Have authorized EEE staff inspect the equipment.', 'Document safe testing and completion.'],
    'Water and sanitation': ['Check the affected area and contain any immediate risk.', 'Inspect the relevant water or drainage fixture.', 'Record work performed and ask the reporter to verify.'],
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

app.listen(port, '0.0.0.0', () => console.log(`CampusMind server running at http://localhost:${port}`))
