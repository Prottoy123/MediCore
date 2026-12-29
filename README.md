# MediCore — Multi-Branch Healthcare & Diagnostic Management Platform

> A full-stack multi-branch hospital, clinic queue, diagnostic laboratory, and counter-billing platform engineered with **PostgreSQL row-level locking (`SELECT ... FOR UPDATE`)**, **optimistic concurrency control (`version`)**, **strict state-machine transitions**, **Socket.io real-time waiting rooms**, and **immutable audit trails**.

---

## Live Deployment

| Service | Platform | Live Link | Purpose |
| --- | --- | --- | --- |
| **Live Application (Frontend)** | Vercel (React + Vite SPA) | **[https://medicore-nu-ten.vercel.app/](https://medicore-nu-ten.vercel.app/)** | Full multi-role hospital, queue, lab & billing web app |
| **API Documentation (Swagger UI)** | Render (Node.js + Express) | **[https://medicore-c81s.onrender.com/api-docs/](https://medicore-c81s.onrender.com/api-docs/)** | Interactive OpenAPI 3.0.3 API explorer |
| **Raw OpenAPI JSON** | Render (OpenAPI 3.0.3) | **[https://medicore-c81s.onrender.com/api-docs.json](https://medicore-c81s.onrender.com/api-docs.json)** | Direct JSON URL for Postman / Insomnia import |
| **Server Health Check** | Render (`GET /health`) | **[https://medicore-c81s.onrender.com/health](https://medicore-c81s.onrender.com/health)** | Live API status, environment & uptime check |

> **Note (Render Free Tier Cold Start):** If the Backend service has been idle, the first request to `medicore-c81s.onrender.com` may take 30–50 seconds to wake up. Clicking the **Server Health Check** link above first warms up both the REST API and real-time Socket.io connections.

---

## Key Engineering Highlights

- **Unified Cross-Branch Identity (`MC-PT-XXXX`)**: Patients register once globally (`role: PATIENT` enforced; non-patient self-registration blocked with `403`) and carry their consultations, prescriptions, invoices, and lab reports seamlessly across Uttara, Dhanmondi, and Rajshahi centers.
- **Double-Booking Prevention**: Slot booking runs inside a database transaction using PostgreSQL `SELECT ... FOR UPDATE` row locking combined with unique slot constraints (`@@unique([doctorId, branchId, slotDate, startTime])`).
- **Optimistic Concurrency Control (`version`)**: Appointments, diagnostic orders, and invoices enforce integer version matching to prevent silent lost updates (`409 Conflict` on stale mutations).
- **Strict Role & Department Firewall (`restrictTo`)**: Middleware verifies both `req.user.role` (`ADMIN`, `DOCTOR`, `STAFF`, `PATIENT`) and `req.user.staffDepartment` (`FRONT_DESK`, `LAB`, `FINANCE`, `OPERATIONS`), plus `doctorProfile.canApproveReports` for pathology report sign-off.
- **Diagnostic Sample-to-Report Pipeline**: Strictly guarded workflow (`ORDERED -> SAMPLE_COLLECTED -> IN_LAB -> PENDING_APPROVAL -> PUBLISHED`) ensuring patients only view/print reports after authorized doctor approval.
- **Gateway-Ready BD Counter Billing Ledger**: Supports itemized BDT invoices, partial payments, controlled discounts/refunds (`FINANCE` / `OPERATIONS` / `ADMIN` only), `diagnosticOrderId` double-billing locks, and serialized `idempotencyKey` replay safety.
- **Live Waiting Rooms & Notifications**: Real-time `socket.io` queue broadcasts (`queue:${branchId}:${doctorId}:${YYYY-MM-DD}`), emergency cascade delay updates, report publication alerts, and persistent notifications.
- **Immutable Audit Logs**: Append-only `AuditLog` tracking `beforeData`, `afterData`, actor role, branch, reason, and IP address.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite 6, Redux Toolkit + Redux Persist, React Router v6, Tailwind CSS, Lucide Icons, Axios, Socket.io Client, React Hot Toast |
| **Backend** | Node.js (ESM `"type": "module"`), Express v5, Prisma ORM v6, PostgreSQL (Neon compatible), JWT (`accessToken` + SHA-256 `refreshToken` rotation), bcryptjs, Helmet, CORS, Express Rate Limit, Socket.io, Swagger UI Express |
| **Testing** | Jest + Supertest (Backend API & Concurrency), Node Load/Stress Scripts, Vitest + React Testing Library + JSDOM (Frontend Unit/Integration), Playwright Core + Headless Edge (Full-Stack E2E) |
| **Deployment** | Frontend on Vercel ([`Frontend/vercel.json`](./Frontend/vercel.json)), Backend on Render (Persistent Node.js + Socket.io Web Service) |

---

## Repository Structure

```text
MediCore/
├── Backend/
│   ├── prisma/
│   │   ├── schema.prisma            # 14 PostgreSQL models & 13 enums
│   │   ├── migrations/              # Prisma SQL migrations
│   │   └── seed.js                  # Deterministic Dhaka/Rajshahi demo seed data
│   ├── scripts/
│   │   ├── stress-test.js           # Concurrent slot-booking contention stress test
│   │   └── comprehensive-stress-test.js # 7-wave full-system HTTP/race stress suite
│   ├── src/
│   │   ├── config/                  # Prisma singleton, Socket.io & OpenAPI Swagger spec
│   │   ├── controllers/             # Auth, Admin, Appointment, Diagnostic, Billing, Notification
│   │   ├── middlewares/             # JWT auth, RBAC + department guard, rate limiter, error handler
│   │   ├── routes/                  # /api/v1/{auth,admin,appointments,diagnostics,billing,notifications}
│   │   ├── service/                 # Appointment queue/slots, diagnostics, billing, audit helpers
│   │   ├── utils/                   # ApiError, ApiResponse, asyncHandler, JWT/cookie helpers
│   │   ├── app.js                   # Express app, Helmet, CORS, Swagger, routes, error handler
│   │   └── index.js                 # HTTP + Socket.io Render/Node server entrypoint
│   ├── tests/                       # 7 Jest + Supertest integration & security suites
│   ├── .env.example
│   └── package.json
└── Frontend/
    ├── public/favicon.svg
    ├── src/
    │   ├── components/              # Navbar, Sidebar, NotificationBell, UserMenu, Guards, UI primitives
    │   ├── features/                # Public Landing, Auth, Patient, Doctor, Staff, Admin portals
    │   ├── hooks/useSocket.js       # Authenticated Socket.io connection & live room hooks
    │   ├── routes/AppRoutes.jsx     # Lazy-loaded role & department guarded routes
    │   ├── services/api.js          # Axios client with single-flight JWT refresh rotation
    │   ├── store/                   # Redux store + persisted auth slice
    │   └── utils/formatters.js      # BDT currency, Asia/Dhaka dates, schedule grouping
    ├── tests/
    │   ├── formattersAndSlices.test.js
    │   ├── guardsAndNavigation.test.jsx
    │   ├── keyWorkspaces.test.jsx
    │   └── e2e/run-e2e.mjs          # Ephemeral Backend + Vite + Headless Edge full-stack E2E
    ├── .env.example
    ├── package.json
    ├── tailwind.config.js
    ├── vite.config.js
    └── vercel.json
```

---

## Local Setup & Run Instructions

### Prerequisites

- **Node.js** `v18.18+` or `v20+`
- **npm** `v9+`
- **PostgreSQL** `v14+` (local PostgreSQL or cloud Neon Serverless PostgreSQL)
- **Microsoft Edge or Google Chrome** (only required for running the automated browser E2E test suite)

### 1. Clone the Repository

```bash
git clone https://github.com/Prottoy123/MediCore.git
cd MediCore
```

### 2. Backend Setup (`Backend/`)

```bash
cd Backend
npm install
```

Create `Backend/.env` from [`Backend/.env.example`](./Backend/.env.example):

```env
PORT=5000
NODE_ENV=development

# Pooled PostgreSQL runtime URL & Direct CLI migration URL
DATABASE_URL="postgresql://postgres:password@localhost:5432/medicore?pgbouncer=true"
DIRECT_URL="postgresql://postgres:password@localhost:5432/medicore"

# Strong random secrets for JWT signing
ACCESS_TOKEN_SECRET="replace-with-strong-access-token-secret"
ACCESS_TOKEN_EXPIRY="15m"
REFRESH_TOKEN_SECRET="replace-with-strong-refresh-token-secret"
REFRESH_TOKEN_EXPIRY="7d"

# Frontend URL allowed by CORS & Socket.io
CORS_ORIGIN="http://localhost:5173"
FRONTEND_URL="http://localhost:5173"

# SMTP credentials for staff & doctor onboarding emails (e.g., Gmail App Password)
SMTP_MAIL="your-smtp-email@gmail.com"
SMTP_PASSWORD="your-smtp-app-password"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT=465
```

Generate the Prisma client, apply database migrations, and seed demo branches/users/schedules/tests:

```bash
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
```

Start the Backend server:

```bash
npm run dev
```

Verify the server is live at `http://localhost:5000/health` and Swagger Docs at `http://localhost:5000/api-docs`.

### 3. Frontend Setup (`Frontend/`)

Open a second terminal from the repository root:

```bash
cd Frontend
npm install
```

Create `Frontend/.env` from [`Frontend/.env.example`](./Frontend/.env.example):

```env
VITE_API_BASE_URL=http://localhost:5000/api/v1
VITE_SOCKET_URL=http://localhost:5000
```

Start the Frontend Vite development server:

```bash
npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

## Production Deployment Architecture (Render + Vercel)

MediCore separates the **persistent Node.js + Socket.io Backend** on **Render** from the **Vite React SPA Frontend** on **Vercel**:

### 1. Backend on Render (`Root Directory: Backend`)
- Hosted at: **`https://medicore-c81s.onrender.com`**
- **Build Command**: `npm install && npx prisma generate && npx prisma migrate deploy` (plus `"postinstall": "prisma generate"` in [`Backend/package.json`](./Backend/package.json))
- **Start Command**: `npm start` (`node src/index.js` — persistent HTTP server with **live WebSocket / Socket.io** queue & notification support)
- **Environment Variables**:
  - `DATABASE_URL` (pooled PostgreSQL connection string)
  - `DIRECT_URL` (direct PostgreSQL URL for migrations)
  - `NODE_ENV=production`
  - `ACCESS_TOKEN_SECRET`
  - `ACCESS_TOKEN_EXPIRY=15m`
  - `REFRESH_TOKEN_SECRET`
  - `REFRESH_TOKEN_EXPIRY=7d`
  - `CORS_ORIGIN=https://medicore-nu-ten.vercel.app`
  - `FRONTEND_URL=https://medicore-nu-ten.vercel.app`
  - `SMTP_MAIL` & `SMTP_PASSWORD` (plus `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`) for automated staff/doctor welcome emails
  - `SWAGGER_SERVER_URL=https://medicore-c81s.onrender.com` *(optional — Swagger UI also resolves dynamically via relative `/` origin)*

### 2. Frontend on Vercel (`Root Directory: Frontend`)
- Hosted at: **`https://medicore-nu-ten.vercel.app/`**
- Built cleanly using `npm run build` (`dist/`) with SPA history fallback rewrites configured in [`Frontend/vercel.json`](./Frontend/vercel.json).
- **Environment Variables**:
  - `VITE_API_BASE_URL=https://medicore-c81s.onrender.com/api/v1`
  - `VITE_SOCKET_URL=https://medicore-c81s.onrender.com`

---

## Demo Credentials (All Roles)

All seeded accounts share the demo password: **`Password@123`**

You can sign in either manually on **`/login`** or with the one-click **Evaluator Demo** buttons on `/login`.

| Role | Department / Specialty | Branch / Scope | Full Name | Email | Phone | Extra Identifier / Portal Path |
| --- | --- | --- | --- | --- | --- | --- |
| **ADMIN** | HQ Administrator | All Branches (Global) | Tariqul Islam (HQ Admin) | `admin@medicore.com` | `+8801710000001` | `/admin/dashboard` |
| **DOCTOR** | Cardiology (`canApproveReports: false`) | Multi-Branch (Uttara) | Dr. Farhana Rahman | `doctor.farhana@medicore.com` | `+8801710000021` | `BMDC-A-45210` · `/doctor/queue` |
| **DOCTOR** | Internal Medicine (`canApproveReports: true`) | Uttara & Rajshahi | Dr. Mahmudul Hasan | `doctor.mahmud@medicore.com` | `+8801710000022` | `BMDC-A-38904` · `/doctor/queue` & `/doctor/approvals` |
| **DOCTOR** | Pathology & Diagnostics (`canApproveReports: true`) | Dhanmondi Center | Dr. Nusrat Jahan | `doctor.nusrat@medicore.com` | `+8801710000023` | `BMDC-A-51120` · `/doctor/approvals` |
| **STAFF** | `FRONT_DESK` | Medicore Uttara Flagship | Nadia Akter (Front Desk) | `frontdesk.uttara@medicore.com` | `+8801710000011` | `/staff/front-desk` |
| **STAFF** | `LAB` | Medicore Uttara Flagship | Sajidul Haque (Lab Technologist) | `lab.uttara@medicore.com` | `+8801710000012` | `/staff/lab` |
| **STAFF** | `FINANCE` | Medicore Uttara Flagship | Rezaul Karim (Billing Officer) | `finance.uttara@medicore.com` | `+8801710000013` | `/staff/billing` |
| **STAFF** | `OPERATIONS` | Medicore Dhanmondi Center | Sharmin Sultana (Operations Lead) | `ops.dhanmondi@medicore.com` | `+8801710000014` | `/staff/front-desk` (All Staff Desks) |
| **PATIENT** | Patient Portal | Cross-Branch (Global) | Rafiqul Alam | `patient.rafiq@medicore.com` | `+8801710000031` | `MC-PT-1001` · `/patient/dashboard` |
| **PATIENT** | Patient Portal | Cross-Branch (Global) | Tasnim Tabassum | `patient.tasnim@medicore.com` | `+8801710000032` | `MC-PT-1002` · `/patient/dashboard` |
| **PATIENT** | Patient Portal | Cross-Branch (Global) | Kamrul Hasan | `patient.kamrul@medicore.com` | `+8801710000033` | `MC-PT-1003` · `/patient/dashboard` |

---

## API Documentation (Swagger & Postman)

### Accessing Interactive Documentation
- **Live Swagger UI (Production)**: Open **[https://medicore-c81s.onrender.com/api-docs/](https://medicore-c81s.onrender.com/api-docs/)** (or **`http://localhost:5000/api-docs`** locally) to browse schemas, try requests live, and authorize with Bearer JWT (`POST /api/v1/auth/login`).
- **Import into Postman**:
  1. Open Postman and click **Import**.
  2. Paste **`https://medicore-c81s.onrender.com/api-docs.json`** (or **`http://localhost:5000/api-docs.json`** locally).
  3. Set an Environment/Collection variable for `accessToken` using `POST /api/v1/auth/login` (`identifier` + `password`), or authorize requests via `Authorization: Bearer <accessToken>` (HTTP-only `accessToken` and `refreshToken` cookies are also issued automatically).

### Complete Endpoint Reference

#### Health & Auth (`/api/v1/auth`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Server health, environment, uptime & timestamp check |
| `POST` | `/api/v1/auth/register` | Public | Unified patient registration (`PATIENT` role enforced; non-patient blocked with `403`) |
| `POST` | `/api/v1/auth/login` | Public | Email/phone + password login returning JWT pair & HTTP-only cookies |
| `POST` | `/api/v1/auth/refresh-token` | Public | Token rotation with automatic reuse detection revocation |
| `POST` | `/api/v1/auth/logout` | Authenticated | Revokes stored refresh token hash, clears cookies, logs `USER_LOGOUT` |
| `PATCH` | `/api/v1/auth/change-password` | Authenticated | Updates password, clears `mustChangePassword` quarantine, rotates tokens |
| `GET` | `/api/v1/auth/me` | Authenticated | Returns hydrated profile (`patientProfile`, `doctorProfile`, `branch`) |
| `PATCH` | `/api/v1/auth/profile` | Authenticated | Allowlisted self-profile update for patients & doctors |

#### Admin & Governance (`/api/v1/admin`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/admin/branches` | `ADMIN` | List branches with operational counts |
| `POST` | `/api/v1/admin/branches` | `ADMIN` (HQ) | Create new hospital/diagnostic branch |
| `PATCH` | `/api/v1/admin/branches/:branchId` | `ADMIN` | Update branch details or toggle `isActive` |
| `POST` | `/api/v1/admin/staff` | `ADMIN` | Provision internal `STAFF` / `ADMIN` with one-time temporary password |
| `POST` | `/api/v1/admin/doctors` | `ADMIN` | Onboard BM&DC-verified doctor & set `canApproveReports` |
| `GET` | `/api/v1/admin/users` | `ADMIN` | Search & paginate user directory |
| `PATCH` | `/api/v1/admin/users/:userId/status` | `ADMIN` | Account access kill-switch (`ACTIVE` / `PENDING` / `SUSPENDED`) |
| `GET` | `/api/v1/admin/analytics` | `ADMIN` | Multi-branch clinical, lab & financial analytics overview |
| `GET` | `/api/v1/admin/audit-logs` | `ADMIN` | Filterable immutable audit log explorer |

#### Appointments, Scheduling & Live Queues (`/api/v1/appointments`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/appointments/branches` | Public | Active center discovery |
| `GET` | `/api/v1/appointments/doctors` | Public | Paginated BM&DC-verified specialist directory with schedules |
| `GET` | `/api/v1/appointments/slots` | Public | Fetch slot availability by doctor, branch & date |
| `POST` | `/api/v1/appointments/schedules` | `ADMIN`, `STAFF (OPERATIONS)` | Create recurring weekly doctor chamber shifts |
| `POST` | `/api/v1/appointments/slots/generate` | `ADMIN`, `STAFF (FRONT_DESK, OPERATIONS)` | Generate time slots from doctor schedules for a target date |
| `POST` | `/api/v1/appointments/book` | `PATIENT`, `STAFF (FRONT_DESK, OPERATIONS)` | Row-locked (`FOR UPDATE`) slot booking + auto consultation invoice |
| `GET` | `/api/v1/appointments/queue` | `ADMIN`, `DOCTOR`, `PATIENT`, `STAFF (FRONT_DESK, OPERATIONS)` | Live serial queue snapshot (masked PII for patient viewers) |
| `GET` | `/api/v1/appointments/my` | `ADMIN`, `DOCTOR`, `PATIENT`, `STAFF (FRONT_DESK, OPERATIONS)` | User/role-scoped appointments list |
| `POST` | `/api/v1/appointments/emergency-cascade` | `DOCTOR`, `ADMIN`, `STAFF (FRONT_DESK, OPERATIONS)` | Propagate doctor delay/shift disruption & notify waiting patients |
| `GET` | `/api/v1/appointments/patients/search` | `ADMIN`, `DOCTOR`, `STAFF` | Autocomplete patient search by code, name, or phone |
| `GET` | `/api/v1/appointments/patients/:identifier/clinical-summary` | `DOCTOR`, `ADMIN`, `STAFF (FRONT_DESK, OPERATIONS)` | Cross-branch unified patient medical history |
| `PATCH` | `/api/v1/appointments/:appointmentId/cancel` | `PATIENT`, `ADMIN`, `STAFF (FRONT_DESK, OPERATIONS)` | Cancel booking and reopen available slot atomically |
| `PATCH` | `/api/v1/appointments/:appointmentId/status` | `DOCTOR`, `ADMIN`, `STAFF (FRONT_DESK, OPERATIONS)` | Progress consultation lifecycle (`CHECKED_IN`, `IN_CONSULTATION`, `COMPLETED`, `NO_SHOW`) |

#### Diagnostics & Lab Pipeline (`/api/v1/diagnostics`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/diagnostics/tests` | Public | Public diagnostic catalog with sample types, turnaround hours & BDT fees |
| `POST` | `/api/v1/diagnostics/tests` | `ADMIN` | Add master diagnostic test definition |
| `PATCH` | `/api/v1/diagnostics/tests/:testId` | `ADMIN` | Update test price, turnaround, ranges, or active state |
| `POST` | `/api/v1/diagnostics/orders` | `DOCTOR`, `ADMIN`, `STAFF (FRONT_DESK, OPERATIONS)` | Order diagnostic panel for a patient |
| `GET` | `/api/v1/diagnostics/orders` | Authenticated | Role-scoped orders list (draft results masked for patients prior to `PUBLISHED`) |
| `GET` | `/api/v1/diagnostics/orders/:orderId` | Authenticated | Single order / printable report detail |
| `PATCH` | `/api/v1/diagnostics/orders/:orderId/status` | `ADMIN`, `STAFF (LAB, OPERATIONS)` | Advance sample collection, lab results & `PENDING_APPROVAL` (`version` locked) |
| `PATCH` | `/api/v1/diagnostics/orders/:orderId/review` | `DOCTOR` (`canApproveReports: true`) | Approve (`PUBLISHED`) or reject (`IN_LAB`) lab report |
| `PATCH` | `/api/v1/diagnostics/orders/:orderId/cancel` | `ADMIN`, `DOCTOR`, `STAFF (FRONT_DESK, OPERATIONS)` | Cancel order prior to lab processing |

#### Billing & Transactions (`/api/v1/billing`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/billing/summary` | `ADMIN`, `STAFF (FINANCE, OPERATIONS)` | Branch/network revenue, collections & refund KPIs |
| `POST` | `/api/v1/billing/invoices` | `ADMIN`, `STAFF (FRONT_DESK, FINANCE, OPERATIONS)` | Generate itemized BDT invoice (prevents duplicate billing per lab order) |
| `GET` | `/api/v1/billing/invoices` | `ADMIN`, `PATIENT`, `STAFF (FRONT_DESK, FINANCE, OPERATIONS)` | Filter & paginate invoices (`DOCTOR` & `LAB` blocked) |
| `GET` | `/api/v1/billing/invoices/:invoiceId` | `ADMIN`, `PATIENT`, `STAFF (FRONT_DESK, FINANCE, OPERATIONS)` | Invoice line items & payment/refund transaction ledger |
| `POST` | `/api/v1/billing/invoices/:invoiceId/pay` | `ADMIN`, `STAFF (FRONT_DESK, FINANCE, OPERATIONS)` | Full/partial counter settlement with serialized `idempotencyKey` replay protection |
| `PATCH` | `/api/v1/billing/invoices/:invoiceId/discount` | `ADMIN`, `STAFF (FINANCE, OPERATIONS)` | Apply audited discount on non-settled invoices |
| `POST` | `/api/v1/billing/invoices/:invoiceId/refund` | `ADMIN`, `STAFF (FINANCE, OPERATIONS)` | Atomic refund within refundable collected balance |

#### Notifications (`/api/v1/notifications`)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/notifications` | Authenticated | Fetch user notifications & `unreadCount` |
| `PATCH` | `/api/v1/notifications/read-all` | Authenticated | Mark all notifications read |
| `PATCH` | `/api/v1/notifications/:notificationId/read` | Authenticated | Mark single alert read (ownership enforced) |

#### Real-Time Socket.io Events
- **Client Emit**: `join_queue_room` / `leave_queue_room` with `{ branchId, doctorId, date }` (room key `queue:${branchId}:${doctorId}:${YYYY-MM-DD}`)
- **Server Emit**: `queue_updated`, `notification`, `report_published`, `schedule_alert`

---

## Database Schema & Entity Relationship Diagram (ERD)

MediCore uses PostgreSQL managed via **Prisma ORM v6** across **14 normalized relational models** ([`Backend/prisma/schema.prisma`](./Backend/prisma/schema.prisma)).

### Entity Relationship Diagram

```mermaid
erDiagram
    Branch ||--o{ User : hosts_staff
    Branch ||--o{ DoctorSchedule : hosts_shift
    Branch ||--o{ AppointmentSlot : owns_slot
    Branch ||--o{ Appointment : hosts_visit
    Branch ||--o{ DiagnosticOrder : processes_lab
    Branch ||--o{ Invoice : issues_bill
    Branch ||--o{ PaymentTransaction : records_txn
    Branch ||--o{ AuditLog : scopes_audit

    User ||--o| PatientProfile : has_patient_profile
    User ||--o| DoctorProfile : has_doctor_profile
    User ||--o{ DiagnosticOrder : orders_processes_approves
    User ||--o{ Invoice : creates_invoice
    User ||--o{ PaymentTransaction : records_payment
    User ||--o{ Notification : receives_alert
    User ||--o{ AuditLog : performs_action

    DoctorProfile ||--o{ DoctorSchedule : defines_weekly_hours
    DoctorProfile ||--o{ AppointmentSlot : owns_time_slot
    DoctorProfile ||--o{ Appointment : consults_patient

    PatientProfile ||--o{ Appointment : books_visit
    PatientProfile ||--o{ DiagnosticOrder : undergoes_test
    PatientProfile ||--o{ Invoice : billed_to

    AppointmentSlot ||--o{ Appointment : allocates_serial
    Appointment ||--o{ DiagnosticOrder : requests_lab
    Appointment ||--o{ Invoice : generates_bill

    DiagnosticTest ||--o{ DiagnosticOrder : instantiates
    DiagnosticOrder ||--o| InvoiceItem : billed_once_via

    Invoice ||--o{ InvoiceItem : contains_items
    Invoice ||--o{ PaymentTransaction : settled_by
```

### Models & Integrity Constraints Summary

| Domain | Models | Key Integrity & Concurrency Controls |
| --- | --- | --- |
| **Identity & Multi-Branch** | `Branch`, `User`, `PatientProfile`, `DoctorProfile` | Unique `branch.code`, `user.email`, `user.phone`, `patientCode` (`MC-PT-*`), `bmdcRegistration`; SHA-256 `refreshTokenHash` |
| **Scheduling & Queueing** | `DoctorSchedule`, `AppointmentSlot`, `Appointment` | Unique shift & slot keys; `SELECT ... FOR UPDATE` booking lock; `Appointment.version` optimistic lock; emergency `delayMinutes` |
| **Diagnostics Pipeline** | `DiagnosticTest`, `DiagnosticOrder` | Unique `orderCode` & `sampleCode`; strict state transitions; `DiagnosticOrder.version` optimistic lock; JSON `resultData` & `referenceRanges` |
| **Billing Ledger** | `Invoice`, `InvoiceItem`, `PaymentTransaction` | `Decimal(10, 2)` precision; `InvoiceItem.diagnosticOrderId @unique` double-bill guard; `PaymentTransaction.idempotencyKey @unique`; `Invoice.version` lock |
| **Governance & Alerts** | `Notification`, `AuditLog` | Per-user indexed notifications; append-only `AuditLog` (`createdAt` only, no `updatedAt`, stores `beforeData` / `afterData` / `reason` / `ipAddress`) |

---

## Running Automated Tests

Ensure PostgreSQL (`Backend/.env`) is configured and seeded before running integration or E2E suites:

```bash
cd Backend
npx prisma migrate deploy
npx prisma db seed
```

### 1. Backend API, Security & Concurrency Tests (Jest + Supertest)

Runs all **7 test suites** (`authAndAdmin.test.js`, `appointmentsAndNotifications.test.js`, `billing.test.js`, `concurrency.test.js`, `diagnostic.test.js`, `edgeCasesAndAudit.test.js`, `security.test.js`):

```bash
cd Backend
npm test
```

### 2. Backend Contention & Multi-Wave Load/Stress Tests

Runs real HTTP/PostgreSQL concurrency contention tests (`scripts/stress-test.js` and `scripts/comprehensive-stress-test.js`):

```bash
cd Backend
# Parallel slot-booking contention stress test (requires Backend running on localhost:5000)
npm run stress-test

# Full self-contained 7-wave API, race-condition, billing & state-machine stress test
node scripts/comprehensive-stress-test.js
```

### 3. Frontend Unit & Component Integration Tests (Vitest + React Testing Library)

Runs formatter/Redux slice tests (`formattersAndSlices.test.js`), guard/logout/RBAC UI tests (`guardsAndNavigation.test.jsx`), and workspace/Landing regression tests (`keyWorkspaces.test.jsx`):

```bash
cd Frontend
npm test
```

### 4. Full-Stack Headless Browser E2E Suite (Playwright Core)

Automatically boots an isolated Express + Socket.io backend and Vite frontend server, walks through Patient, Front Desk, Finance Billing, Lab Pipeline, Pathologist Report Approvals, and HQ Admin flows + mobile overflow checks in headless browser (`0` console errors, `0` HTTP >= 400 errors):

```bash
cd Frontend
npm run test:e2e
```

> Note: `Frontend/tests/e2e/run-e2e.mjs` targets Microsoft Edge (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`) by default; update `EDGE_PATH` if running on Linux/macOS with Chromium or Chrome.

### 5. Frontend Production Build Check

```bash
cd Frontend
npm run build
```
