# CampusMind AI

## Run locally

Install dependencies once with `npm install`, then start both the API and frontend with:

```sh
npm run dev
```
Deployed Link:https://campusmind-ai-3q90.onrender.com/
Copy `.env.example` to `.env` and set `MONGODB_URI` to your local MongoDB or MongoDB Atlas connection string. The API retries the connection while MongoDB is unavailable; database-backed requests return an explicit unavailable response until it connects. Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The frontend proxies `/api` requests to Express on port `3001`. Stop both services together with **Ctrl+C**.

## Production

Build the frontend and start the combined web/API server:

```sh
npm run build
npm start
```

The combined server listens on `PORT` (default `3001`) and serves the built frontend and API from the same origin. Set a strong `JWT_SECRET` and a production `MONGODB_URI`. Uploaded evidence is kept under `DATA_DIR` (defaults to `data/uploads`).

For continuous public access, deploy to an always-on host with persistent storage. A local development server is available only while the host computer and terminal process remain running.

## Accounts and roles

Users can register as students, faculty, department staff, or campus administrators. Faculty and department staff select one of CSE, CSE (AI & ML), ECE, EEE, or Data Science during registration.

Complaint submissions run the six logged specialist agents. Their analysis uses transparent rule-based classification and live MongoDB records; an external LLM provider is not configured.

Department staff receive a live notification and an optional sound alert when a complaint is assigned to their department. If nobody posts a department update within `DEPARTMENT_RESPONSE_INTERVAL_HOURS` (24 hours by default), the server sends one reminder to that department. Set this variable in `.env` to a positive number of hours. Sound alerts are enabled by default and can be turned off in the notifications panel; the department account must be signed in with CampusMind open to hear live alerts.
