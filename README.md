# 🎓 CampusMind AI – Autonomous Campus Intelligence & Issue Resolution Platform

## 📌 Project Overview

**CampusMind AI** is an AI-powered autonomous campus intelligence system designed to transform traditional campus complaint management into an intelligent issue identification, verification, assignment, and resolution process.

The platform connects students, faculty, department staff, and administrators through a centralized system powered by multiple specialized AI agents.

It intelligently analyzes reported campus issues, identifies duplicate complaints, recommends responsible departments, coordinates resolution tasks, monitors progress, and provides actionable campus insights.

**Core Workflow:**

`REPORT → UNDERSTAND → VERIFY → ASSIGN → ACT → TRACK → RESOLVE`

Deployed Link:https://campusmind-ai-3q90.onrender.com/

## 🎯 Problem Statement

Traditional campus complaint management systems often depend on manual reporting, communication, and department coordination.

This can result in:
- Delayed complaint processing.
- Difficulty identifying duplicate complaints.
- Incorrect department assignments.
- Lack of real-time complaint tracking.
- Poor coordination between departments.
- Limited visibility into recurring campus problems.
- Delayed resolution and accountability.

CampusMind AI addresses these challenges through AI-driven automation and multi-agent coordination.
Students can self-register with a unique roll number and department. Faculty can register using a one-time department-scoped authorization key or a one-time invitation issued by an administrator. Invitations are bound to the faculty email, employee ID, and department and expire after seven days. Faculty, department, and administrator access-key HMAC hashes are synchronized from server environment configuration into MongoDB; plaintext keys are never stored. Set a persistent, high-entropy `ACCESS_KEY_HASH_SECRET` in every deployment so database key hashes remain valid when the JWT signing secret is rotated. If it is omitted, the server uses `JWT_SECRET` as the access-key HMAC pepper. Additional faculty keys use `FACULTY_ACCESS_KEY_<ID>` with a matching `FACULTY_ACCESS_DEPARTMENT_<ID>` set to a supported department name. Administrators can create, activate, disable, and rotate registration keys in **Manage users**; a newly generated key is revealed once. Administrators may provision users directly from **Manage users**.
Administrator accounts cannot self-register. Create the initial administrator with the protected `npm run admin:setup` command and a separately configured `ADMIN_MASTER_ACCESS_KEY`; only an authenticated administrator can provision additional administrator accounts. Configure one distinct key for each department (`DEPARTMENT_ACCESS_KEY_CSE`, `DEPARTMENT_ACCESS_KEY_CSE_AI_ML`, `DEPARTMENT_ACCESS_KEY_ECE`, `DEPARTMENT_ACCESS_KEY_EEE`, and `DEPARTMENT_ACCESS_KEY_DATA_SCIENCE`) and the initial faculty keys (`FACULTY_ACCESS_KEY_CSE01`, `FACULTY_ACCESS_KEY_CSE02`, `FACULTY_ACCESS_KEY_AIML01`, `FACULTY_ACCESS_KEY_ECE01`, `FACULTY_ACCESS_KEY_EEE01`, and `FACULTY_ACCESS_KEY_DS01`) in the local environment or deployment secret manager. Set Render values in the service's **Environment** settings; `render.yaml` declares them as private, unsynchronized variables. The demo starter keys are easy to guess; replace them with high-entropy values before enabling public registration. Never put access keys in frontend code or commit them. Department and faculty registration fail closed when a key is missing, invalid, assigned to another department, or already used where one-time use applies. Login and registration attempts are rate-limited per client IP.
The administrator dashboard summarizes students, faculty, HODs, and all five departments. From **Manage users**, administrators can provision Faculty and Department / HOD accounts, issue faculty registration keys, search existing accounts, and update account details or active status. Email addresses and staff IDs are unique, and passwords are stored using bcrypt. HOD and Faculty accounts require a department assignment, and HOD complaint, map, and analytics data is restricted to that department.
The sign-in screen provides Student, Faculty, Department / HOD, and Administrator portals. Faculty and administrators enter their registered full name; department users enter their registered Department ID and select their branch. The server verifies both against the account. Login sessions expire after 12 hours and are revoked on logout, password reset, or administrator account changes. Student registration requires a confirmed password of 8–72 characters with uppercase, lowercase, a number, and a symbol.

### First administrator setup on Render

To create the first administrator, use a trusted local PowerShell terminal and the one-time setup command. The command verifies `ADMIN_SETUP_ACCESS_KEY` against `ADMIN_MASTER_ACCESS_KEY`; administrator registration is not available on the public signup form. Department registration requires its department-specific key. In the Render Dashboard, open the service's **Environment** settings and copy `MONGODB_URI` without sharing or committing it. Configure the access keys in that same private environment settings page. From the project directory, enter:

```powershell
$env:MONGODB_URI = Read-Host "Render MONGODB_URI"
$env:ADMIN_SETUP_NAME = Read-Host "Administrator full name"
$env:ADMIN_SETUP_EMAIL = Read-Host "Administrator email"
$env:ADMIN_MASTER_ACCESS_KEY = Read-Host "Administrator setup key"
$env:ADMIN_SETUP_ACCESS_KEY = Read-Host "Confirm administrator setup key"
$securePassword = Read-Host "Administrator password" -AsSecureString
$env:ADMIN_SETUP_PASSWORD = [System.Net.NetworkCredential]::new("", $securePassword).Password
npm run admin:setup
Remove-Item Env:ADMIN_SETUP_NAME, Env:ADMIN_SETUP_EMAIL, Env:ADMIN_SETUP_PASSWORD, Env:ADMIN_SETUP_ACCESS_KEY, Env:ADMIN_MASTER_ACCESS_KEY, Env:MONGODB_URI
$securePassword.Dispose()
```

The password prompt is hidden. Choose a password of 8–72 characters with uppercase and lowercase letters, a number, and a symbol. The command hashes the password and inserts the account into the existing MongoDB user collection; it refuses to run if an administrator already exists. It does not start the web server. After successful setup, open the app, select **Administrator**, and sign in. Use **Manage users** to provision accounts directly or issue one-time faculty registration keys. If setup fails, correct the inputs and rerun it; remove the temporary environment variables when finished.

Password recovery uses a one-time, 30-minute reset link sent through the existing Resend integration. Configure `RESEND_API_KEY` and a verified sender in `EMAIL_FROM`; Render supplies `RENDER_EXTERNAL_URL` automatically, while other deployments should set an HTTPS `PUBLIC_APP_URL`. Recovery is deliberately unavailable when email delivery is not configured.

## 💡 Key Features

- **AI-Powered Complaint Analysis:** Understands natural-language complaints and identifies issue categories, locations, and severity.
- **Smart Duplicate Detection:** Identifies similar complaints and recurring campus incidents.
- **Intelligent Department Routing:** Recommends the appropriate department based on complaint details.
- **Automated Action Planning:** Generates suggested resolution plans and department work tasks.
- **Complaint Tracking:** Allows students to monitor complaint progress.
- **SLA Monitoring:** Tracks resolution deadlines and supports escalation.
- **Smart Incident Clustering:** Groups related complaints into common campus incidents.
- **Campus Issue Heatmap:** Visualizes frequently affected campus locations using actual complaint data.
- **AI Campus Insights:** Generates insights about recurring issues and department performance.
- **Department Workload Management:** Helps administrators monitor workloads and staff assignments.
- **Resolution Evidence:** Maintains work updates, photographs, and resolution history.
- **Role-Based Dashboards:** Provides separate workspaces for students, faculty, department staff, and administrators.

## 🤖 Multi-Agent AI Architecture

CampusMind AI uses six specialized AI agents coordinated by a Central Coordinator Agent.

| AI Agent | Responsibility |
|---|---|
| Complaint Analysis Agent | Understands and classifies complaints. |
| Verification Agent | Detects duplicates and related incidents. |
| Department Routing Agent | Recommends the appropriate department. |
| Action Agent | Generates resolution plans and work tasks. |
| Follow-up Agent | Monitors progress, reminders, and escalations. |
| Analytics Agent | Analyzes campus issues and generates insights. |

### Central Coordinator Agent

The Central Coordinator Agent manages communication between all six specialized agents and controls the complete complaint processing workflow.

It coordinates agent execution, manages workflow status, handles failures, and maintains execution history.

## 👥 User Roles

**1. Student / Faculty**
- Submit campus complaints.
- Upload supporting photographs.
- Track complaint status.
- Receive notifications.
- Confirm issue resolution.
- Reopen unresolved complaints.

**2. Department Staff**
- View assigned complaints.
- Accept or reject assignments.
- Update work progress.
- Upload resolution evidence.
- Manage department tasks.

**3. Campus Administrator**
- Monitor all campus complaints.
- Manage departments and users.
- Assign and reassign complaints.
- Monitor SLA deadlines.
- Analyze department performance.
- View campus insights and reports.

**4. Super Administrator**
- Manage multiple campuses.
- Configure organization settings.
- Manage administrators and permissions.
- Monitor overall system operations.

## ⚙️ How It Works

1. A student or faculty member submits a campus issue.
2. The Complaint Analysis Agent identifies the complaint details.
3. The Verification Agent checks for duplicate or related complaints.
4. The Department Routing Agent recommends the responsible department.
5. The Action Agent generates a suggested resolution plan.
6. Department staff receives and accepts the assignment.
7. Staff performs the required maintenance or repair and updates progress.
8. The Follow-up Agent monitors the complaint and sends notifications.
9. The student confirms whether the issue is resolved.
10. The Analytics Agent updates campus operational insights.

## 🔄 Complaint Status Management

The platform supports the following complaint statuses:

- Submitted
- Under AI Analysis
- Verification Pending
- Awaiting Department Assignment
- Assigned
- Accepted
- In Progress
- On Hold
- Awaiting Student Confirmation
- Resolved
- Closed
- Reopened
- Escalated
- Rejected

## 🏗️ System Architecture

The application follows a modular architecture consisting of:

- **Frontend Layer:** Student, department, and administrator interfaces.
- **Backend Layer:** REST APIs, business logic, and authorization.
- **Database Layer:** Stores users, complaints, tasks, incidents, and activity records.
- **AI Layer:** Six specialized agents for intelligent complaint processing.
- **Coordination Layer:** Central Coordinator Agent for multi-agent workflow management.
- **Notification Layer:** MongoDB-backed in-app notifications, optional Firebase Web Push, and optional Twilio SMS.

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 19, JavaScript, Vite |
| UI Styling | CSS |
| Backend | Node.js, Express 5 |
| Database | MongoDB, Mongoose |
| AI | Deterministic server-side analysis and routing rules |
| Agent Orchestration | Central coordinator with six audited specialist agents |
| Authentication | JWT and bcrypt |
| Notifications | In-app/SSE; optional Firebase Web Push and Twilio SMS |
| Visualization | Recharts |

## 🗄️ Database Collections

The proposed MongoDB database structure includes:

- Users
- Organizations
- Campuses
- Departments
- Complaints
- Incidents
- Tasks
- Agent Executions
- Notifications
- Feedback
- Attachments
- Audit Logs
- SLA Policies
- Staff Assignments

## 🔐 Security Features

- Secure user authentication.
- Role-based access control.
- Password hashing.
- Protected API endpoints.
- Server-side authorization.
- Secure file uploads.
- Input validation.
- Audit logging.
- Organization and department access restrictions.

## 🚀 Future Enhancements

- Voice-based complaint reporting.
- Multilingual AI interaction.
- IoT-based campus monitoring.
- Predictive maintenance.
- Mobile application integration.
- College ERP integration.
- Multi-campus management.

## 🎯 Project Objective

To develop an intelligent campus management ecosystem that uses autonomous AI agents to improve complaint handling, strengthen department coordination, reduce delays, and ensure transparent issue resolution.

## 👩‍💻 Developer

**C. Ramya Sree**

B.Tech – Computer Science and Engineering

Gouthami Institute of Technology and Management for Women

## 📌 Project Title

**CampusMind AI – Autonomous Campus Intelligence & Issue Resolution Platform**

---

### 💡 Our Vision

*"We don't just collect complaints. We intelligently coordinate solutions."*

Department staff receive a live notification and an optional sound alert when a complaint is assigned to their department. If nobody posts a department update within `DEPARTMENT_RESPONSE_INTERVAL_HOURS` (24 hours by default), the server sends one reminder to that department. Set this variable in `.env` to a positive number of hours. Sound alerts are enabled by default and can be turned off in the notifications panel; the department account must be signed in with CampusMind open to hear live alerts.

## Mobile, push, and SMS notifications

The app includes a responsive mobile queue, installable PWA shell, and MongoDB-backed notification inbox. The service worker caches only the application shell and static assets; it never caches authenticated API responses, complaint records, or evidence. An offline complaint is not stored in browser storage and must be submitted again after reconnecting.

Firebase Cloud Messaging is optional. To enable Android Chrome and supported installed-PWA push:

1. Create a Firebase project and Web App, enable Firebase Cloud Messaging, configure the deployed app domain as an authorized domain, and generate a Web Push certificate key pair.
2. Set `FIREBASE_WEB_CONFIG` to the Firebase Web App config JSON, `FIREBASE_VAPID_KEY` to its public Web Push key, and `FIREBASE_SERVICE_ACCOUNT_JSON` to the server-side service-account JSON in Render Environment (or local `.env`). Never put the service-account JSON in frontend code or commit it.
3. Redeploy/restart the server. A signed-in user enables push on each device from Notifications; permission is requested only after that action. The service supports up to 10 registered device tokens per user and removes tokens Firebase identifies as invalid.

SMS fallback uses Twilio when configured. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER` on the server. Users must enter a phone number in international format and explicitly opt in under Settings. Carrier charges may apply.

Email updates use the optional Resend API integration. Set `RESEND_API_KEY` and a verified sender address in `EMAIL_FROM` in Render (or local `.env`), then users can opt in under Settings. Email notifications are queued with other channels and are not sent until both provider variables are configured.

Notification records are queued in MongoDB when delivery providers are unavailable. `Pending` means queued, `Sent` means accepted by a delivery provider, `Delivered` is recorded only after the open web app confirms receipt, and `Read`/`Acknowledged` represent user actions. FCM acceptance alone is not reported as device delivery. Failed eligible sends retry with backoff; device-offline delivery depends on Firebase's push service and device reconnection.

Department response reminders use `DEPARTMENT_RESPONSE_INTERVAL_HOURS` (24 by default). Unacknowledged complaints are escalated to configured admin accounts after `DEPARTMENT_ESCALATION_INTERVAL_HOURS` (48 by default); each escalation is retained in the complaint's escalation history.

## Complaint analysis, evidence, map, and reporting

Complaint analysis uses transparent server-side rules (no external AI service or API key is required). It recommends a category, priority, department, extracted location details, and resolution steps; staff review the recommendations before acting. Similar open reports from the previous 30 days are ranked using description, building/area, and category. Matches are suggestions only and never reject a report. Department staff can link matching reports assigned to their department; administrators can link campus-wide reports.

Evidence uploads accept up to five JPEG, PNG, or WebP images, each no larger than 10 MB. Image previews and removal are available before submission. The API validates image signatures and requires an authorized session and complaint-level access to retrieve evidence, including resolution photographs.

Administrators can open **Campus Map** to print QR codes for configured buildings/facilities, or generate an additional room/laboratory QR by entering its area. QR links prefill the building and area in the report form; users still sign in before submitting. The current campus location list is defined in `src/App.jsx`. Map summaries, date-filtered analytics, monthly trends, workload, and resolution-time metrics are calculated from MongoDB records and do not expose reporter identities.

The complaint activity history records submission, analysis, verification, department assignment and acceptance, work updates, additional-information requests/replies, resolution submission, final verification/reopening, rejection reasons, and student satisfaction feedback. A department resolution remains pending until the reporter or an authorized administrator verifies it. Reporters can submit one 1–5 satisfaction rating and an optional comment after a complaint is closed. Progress and resolution updates require a note; administrators can reject an active complaint only with a reason. Closed, rejected, or awaiting-verification complaints cannot be changed through the status endpoint. Existing MongoDB documents remain valid; the new `area`, `assignedStaffName`, `relatedComplaintIds`, and `feedback` fields are additive.

Production requires `MONGODB_URI` and `JWT_SECRET`. Optional push requires `FIREBASE_WEB_CONFIG`, `FIREBASE_VAPID_KEY`, and `FIREBASE_SERVICE_ACCOUNT_JSON`; optional SMS requires `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER`; optional email notifications and password recovery require `RESEND_API_KEY` and `EMAIL_FROM`. Render provides `RENDER_EXTERNAL_URL` for recovery links; other deployments should configure an HTTPS `PUBLIC_APP_URL`. `DEPARTMENT_RESPONSE_INTERVAL_HOURS` and `DEPARTMENT_ESCALATION_INTERVAL_HOURS` configure reminder timing. Browser push delivery depends on Firebase setup, granted browser permission, device settings, and internet connectivity. The server queues eligible notifications and retries provider failures; push acceptance does not guarantee immediate device delivery.

## Current limitations and release checks

- Email is optional and requires a verified Resend sender and configured credentials; users must opt in.
- AI recommendations use deterministic rules; no external LLM, autonomous execution, or AI provider credentials are configured. Staff remain responsible for review and action.
- The administrator console supports account provisioning, role/department changes, and disabling accounts; disabling preserves user and complaint records. Department names remain configured in the application rather than managed as database entities.
- The project has no automated end-to-end test suite. Validate student, department, and administrator accounts, notification providers, evidence access, and the complete close-and-feedback lifecycle in a staging deployment before production sign-off.
- The installed-PWA prompt is shown only when supported by the browser. Background/device push requires Firebase configuration and explicit per-device permission; audible alerts require the app to be open.
