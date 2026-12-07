# Nexora Event Management

Nexora is a full-stack event management project with a React frontend, Express REST API, and MongoDB persistence. It includes attendee, organizer and admin flows for event discovery, bookings, digital tickets, reviews, payment status and reports.

## Windows quick start

With Node.js 20 or newer installed, double-click `run-nexora.cmd`. It creates a local `.env` if needed, starts MongoDB from the local `.test-cache` folder (or uses `mongod` on PATH), installs packages if required, seeds demo data, and starts the app. Keep the command window open and visit `http://localhost:3000`. If it reports MongoDB missing, install MongoDB Community Server or start MongoDB separately first.

## Quick start with Docker

1. Install Docker Desktop with Docker Compose.
2. Copy `.env.example` to `.env`. Replace `JWT_SECRET` with a private random value of at least 32 characters. Keep `.env` private.
3. From this folder, start the app and database: `docker compose up --build -d`.
4. Seed demo accounts and events: `docker compose exec app node scripts/seed.js`.
5. Open [http://localhost:3000](http://localhost:3000).

## Run in development mode

Install Node.js 20 or newer, MongoDB Community or Docker Desktop, then:

1. Run `npm install`.
2. Copy `.env.example` to `.env`; set `MONGODB_URI` and replace `JWT_SECRET` with a private random value.
3. Start a local MongoDB instance. For Docker, run `docker compose up -d mongo`.
4. Create demo data with `npm run seed`.
5. Start the React dev server and API with `npm run dev`.

Vite serves the React app at `http://localhost:5173`; Express serves the API at `http://localhost:3000`. For a single built app, run `npm run build` and then `npm start`; Express serves the built client and API together on port 3000.

The seeded demo accounts share `SEED_DEMO_PASSWORD` (default `NexoraDemo2026!`):

- Attendee: `attendee@nexora.demo`
- Organizer: `host@nexora.demo`
- Admin: `admin@nexora.demo`

New registrations receive the attendee role. Admins can promote users to organizer. Organizer event submissions go through admin review.

## Run the test suite

Run `npm test` for React component tests, payment-signature unit tests, and MongoDB-backed API integration tests (including atomic seat locking, capacity concurrency, GST, payouts, and OpenAPI docs). Re-run `npm run build` to build the production frontend bundle, and run `npm run test:e2e` to execute headless Playwright browser end-to-end tests and refresh screenshots under `docs/screenshots/`.

## Cloud Deployment & Project Documentation

- **Vercel + MongoDB Atlas:** Configured with [vercel.json](vercel.json) and serverless API handler [api/index.js](api/index.js). Import your GitHub repo in Vercel, add `MONGODB_URI`, `JWT_SECRET`, `ENABLE_DEMO_CHECKOUT=true`, `PLATFORM_TAX_RATE=0.05`, and `APP_URL` in Vercel Environment Variables, and seed your Atlas DB from local terminal (`$env:MONGODB_URI="mongodb+srv://..."; npm run seed`).
- **Render + MongoDB Atlas:** Use the included [render.yaml](render.yaml) blueprint (`npm ci && npm run build`, `npm start`, health check `/api/docs`) and supply your `MONGODB_URI`.
- **Architecture, ER & Sequence Diagrams:** See [docs/PROJECT_REPORT_GUIDE.md](docs/PROJECT_REPORT_GUIDE.md) for Mermaid ER diagrams, payment/seat-hold sequence diagrams, and a 5-minute live demo walkthrough.

## Features

- Password hashing, JWT sessions in HTTP-only cookies, role checks and sign-in rate limits
- Event discovery, search, categories, sorting, capacity tracking and organizer event editing
- Admin moderation, member/role management, booking management and revenue reports
- Free reservations and configurable Razorpay orders, payment verification, webhooks and refunds
- Unique QR ticket generation, printable passes, organizer registration lists and duplicate check-in prevention
- Cloudinary cover-image uploads, attendee reviews, in-app notifications and optional Resend email
- MongoDB schemas, indexes, sample data, local development and Docker deployment files

## External services

Razorpay, Cloudinary and Resend are optional. Add credentials to your local `.env` to enable paid checkout, image uploads and confirmation emails. Razorpay test keys enable test payments. Configure the Razorpay webhook URL as `/api/payments/webhook` with the matching webhook secret. Never place secrets in frontend code, chat, or source control.

## Project layout

- `client/` — React application and responsive styles
- `server/index.js` — Express setup, security middleware and MongoDB connection
- `server/models/` — User, Event, Booking, Ticket, Payment, Review and Notification schemas
- `server/routes/` — Auth, events, bookings, payments, tickets, notifications and admin APIs
- `server/services/` — Razorpay, Cloudinary and email integrations
- `scripts/seed.js` — sample accounts and event data
- `Dockerfile`, `docker-compose.yml` — app and local MongoDB setup

## Before public launch

Use a managed MongoDB database with backups, replace all sample credentials, use HTTPS and secure cookies, configure trusted proxy settings and provider webhooks, and add monitoring and account recovery. The project source cannot create cloud accounts or supply provider credentials. Do not deploy the shared demo password.
