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
- **Notification Layer:** In-app and email notifications.

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | React.js, TypeScript |
| UI Styling | Tailwind CSS |
| Backend | Python, FastAPI |
| Database | MongoDB |
| AI | LLM-based Agent Reasoning |
| Agent Orchestration | LangGraph / Equivalent |
| Authentication | JWT |
| Notifications | Email and In-App Notifications |
| Visualization | Charts and Analytics |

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
