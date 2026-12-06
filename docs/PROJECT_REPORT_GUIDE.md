# Nexora Event Management — Project Documentation & Architecture Guide

This document contains system architecture diagrams, the database Entity-Relationship (ER) diagram, booking/payment sequence diagrams, test coverage notes, deployment steps, and a 5-minute viva demonstration script.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
  U["Web / PWA Client (React 19 + Vite)"] -->|"HTTPS / Cookie JWT"| API["Express 5 REST API & SSE Stream"]
  U -->|"Service Worker"| SW["sw.js + manifest.json"]
  API -->|"Mongoose ODM"| DB[("MongoDB")]
  API -->|"Real-time events / holds"| SSE["SSE Broadcast (/api/stream)"]
  API -->|"Razorpay SDK & HMAC Webhooks"| RZP["Razorpay Gateway"]
  API -->|"Interactive Test Gateway"| DEMO["Built-in Checkout (UPI/Card/NetBanking/Wallet)"]
  API -->|"Optional Media Upload"| CLD["Cloudinary"]
  API -->|"Optional Transactional Email"| MAIL["Resend Email API"]
```

---

## 2. Database Entity-Relationship (ER) Diagram

```mermaid
erDiagram
  USER {
    ObjectId _id PK
    string name
    string email UK
    string role "attendee | organizer | admin"
    boolean disabled
    date emailVerifiedAt
  }
  EVENT {
    ObjectId _id PK
    string slug UK
    string title
    string category
    date startsAt
    string venue
    string city
    number price
    number capacity
    number sold
    object seatMap "enabled, rows, cols, stageLabel"
    array tiers "name, price, capacity, sold"
    string status "draft | pending | published | rejected | cancelled | completed"
    ObjectId organizer FK
  }
  BOOKING {
    ObjectId _id PK
    string reference UK
    ObjectId attendee FK
    ObjectId event FK
    number quantity
    string tierName
    string promoCode
    array seats
    number subtotal
    number discount
    number tax
    number total
    string status "pending_payment | confirmed | cancelling | cancelled | expired | refunded | failed"
    string paymentOrderId
    date expiresAt
  }
  TICKET {
    ObjectId _id PK
    string code UK
    ObjectId booking FK
    ObjectId event FK
    ObjectId attendee FK
    string seat
    string status "valid | used | cancelled | refunded | transferred"
    date checkedInAt
    ObjectId checkedInBy FK
  }
  SEATLOCK {
    ObjectId _id PK
    ObjectId event FK
    string seat
    ObjectId booking FK
    ObjectId attendee FK
    string status "held | booked"
    date expiresAt
  }
  PAYMENT {
    ObjectId _id PK
    ObjectId booking FK
    string provider "razorpay | demo"
    string method
    string methodDetail
    string orderId
    string paymentId
    number amount
    string status "created | authorized | captured | failed | refunded"
  }
  PAYOUT {
    ObjectId _id PK
    ObjectId organizer FK
    number grossAmount
    number commission
    number netAmount
    string status "requested | settled"
    string reference
    ObjectId settledBy FK
  }
  PROMOCODE {
    ObjectId _id PK
    string code UK
    string discountType "percent | flat"
    number discountValue
    number maxUses
    number usedCount
    ObjectId event FK
  }
  REVIEW {
    ObjectId _id PK
    ObjectId event FK
    ObjectId attendee FK
    ObjectId booking FK
    number rating
    string comment
  }
  EVENTQUESTION {
    ObjectId _id PK
    ObjectId event FK
    ObjectId author FK
    string question
    string answer
    boolean pinned
  }
  WAITLIST {
    ObjectId _id PK
    ObjectId event FK
    ObjectId user FK
    number quantity
    string status "waiting | notified | converted"
  }
  NOTIFICATION {
    ObjectId _id PK
    ObjectId user FK
    string type
    string title
    date readAt
  }
  AUDITLOG {
    ObjectId _id PK
    ObjectId actor FK
    string action
    string targetType
    string targetId
  }

  USER ||--o{ EVENT : "organizes"
  USER ||--o{ BOOKING : "places"
  USER ||--o{ TICKET : "holds"
  USER ||--o{ PAYOUT : "requests"
  USER ||--o{ AUDITLOG : "triggers"
  USER ||--o{ NOTIFICATION : "receives"
  EVENT ||--o{ BOOKING : "receives"
  EVENT ||--o{ TICKET : "issues"
  EVENT ||--o{ SEATLOCK : "locks (event+seat unique)"
  EVENT ||--o{ PROMOCODE : "applies"
  EVENT ||--o{ REVIEW : "collects"
  EVENT ||--o{ EVENTQUESTION : "hosts"
  EVENT ||--o{ WAITLIST : "queues"
  BOOKING ||--|{ TICKET : "generates"
  BOOKING ||--o{ SEATLOCK : "acquires"
  BOOKING ||--o| PAYMENT : "settled by"
```

---

## 3. Payment, Seat Lock & Booking Sequence Diagrams

### 3.1 Interactive Visual Seat Map & Checkout Hold Sequence

```mermaid
sequenceDiagram
  autonumber
  actor A as Attendee
  participant UI as React Frontend
  participant API as Express API
  participant DB as MongoDB (Event / Booking / SeatLock)
  participant SSE as SSE Stream

  A->>UI: Opens Seated Event & selects B3, B4
  UI->>API: GET /api/events/:id/seats
  API->>DB: Delete expired holds & query SeatLocks
  DB-->>API: bookedSeats + heldSeats
  API-->>UI: Live Seat Map state
  A->>UI: Clicks "Reserve 2 seats"
  UI->>API: POST /api/bookings { eventId, seats: ["B3","B4"], promoCode }
  API->>DB: Atomic $inc sold where (capacity - sold >= 2)
  API->>DB: Create Booking (status: pending_payment, expiresAt: +20m)
  API->>DB: Insert SeatLocks (unique index event+seat, status: held)
  alt Seat already locked (E11000)
    DB-->>API: DuplicateKeyError
    API->>DB: Rollback Booking + release Event inventory
    API-->>UI: 409 Conflict ("Seats already reserved or held")
  else Seat lock acquired
    API->>SSE: Publish "events" update
    API-->>UI: 201 Created + Order / Demo Checkout payload
  end
```

### 3.2 Dual Payment Gateway (Built-in & Razorpay) + GST Settlement Sequence

```mermaid
sequenceDiagram
  autonumber
  actor A as Attendee
  participant UI as Gateway Checkout Modal
  participant API as /api/payments
  participant GW as Built-in / Razorpay API
  participant DB as MongoDB (Booking / Payment / Ticket / SeatLock)

  UI->>API: POST /api/payments/quote { eventId, quantity, promoCode }
  API-->>UI: Base subtotal - discount + GST (%) = Total payable
  alt Built-in Interactive Gateway
    A->>UI: Picks UPI / Card / NetBanking / Wallet -> Pay
    UI->>API: POST /api/payments/demo-complete { bookingId, outcome: "success", method }
  else Live Razorpay Gateway
    A->>UI: Completes Razorpay Checkout popup
    UI->>API: POST /api/payments/verify { bookingId, orderId, paymentId, signature }
    API->>GW: Verify HMAC-SHA256 & fetch payment status
  end
  API->>DB: Update Booking -> confirmed
  API->>DB: Update Payment -> captured (record methodDetail)
  API->>DB: Insert QR Tickets with assigned seat codes
  API->>DB: Promote SeatLocks from "held" -> "booked"
  API-->>UI: 200 OK -> QR Pass ready (Seat B3, Seat B4)
```

---

## 4. Captured Visual Documentation Screenshots

Generated automatically by the Playwright end-to-end test suite (`npm run test:e2e`):

| Screen | Screenshot File |
| :--- | :--- |
| Visual Venue Seat Map & Live GST Breakdown | [seat-map.png](screenshots/seat-map.png) |
| Built-in Interactive Payment Gateway (UPI / Card / NetBanking / Wallet) | [payment-gateway.png](screenshots/payment-gateway.png) |
| Digital QR Ticket Pass with Assigned Seats | [ticket-pass.png](screenshots/ticket-pass.png) |
| Admin Gateway & GST Configuration Panel | [admin-gateway.png](screenshots/admin-gateway.png) |
| OpenAPI 3.0.3 Interactive API Explorer (`/api/docs/ui`) | [api-docs-ui.png](screenshots/api-docs-ui.png) |

---

## 5. Verification & Deployment Commands

### Automated Test Suites
```powershell
# 1. Unit + MongoDB Integration + React Component Tests (Vitest)
npm test

# 2. Production Frontend Build (Vite)
npm run build

# 3. Full Browser End-to-End Tests + Screenshot Capture (Playwright)
npm run test:e2e
```

### Containerized Local Startup (Docker Compose)
```powershell
docker compose up --build -d
docker compose exec app node scripts/seed.js
# Open http://localhost:3000
```

### Cloud Deployment (Render + MongoDB Atlas)
1. Provision a free cluster in **MongoDB Atlas** and copy your SRV connection string.
2. Connect the repository to **Render** using the included `render.yaml` blueprint.
3. Set `MONGODB_URI` in Render environment variables and deploy (`/api/docs` serves as the automated health check).

---

## 6. 5-Minute Live Viva Demo Script

1. **Public Discovery & Spotlight (30s):** Show Nexora unauthenticated on `/`, search/filter categories, and point out cover art and availability progress bars.
2. **Interactive Venue Seat Map (90s):** Sign in as `attendee@nexora.demo`, open **Sunset Sounds**, pick 2 seats (`B3`, `B4`) on the visual stage seat map, apply promo code `WELCOME10`, and point out live Base + Discount + GST breakdown.
3. **Interactive Payment Gateway & QR Pass (60s):** Click **Reserve**, complete UPI payment in the modal gateway, then open **View pass** to display QR codes tagged with `Seat B3` and `Seat B4`. Re-open **Sunset Sounds** to show `B3` and `B4` permanently marked **Booked**.
4. **Organizer Studio & Door Check-In (60s):** Sign in as `host@nexora.demo`, show **Organizer Studio** seat-fill analytics, **Transactions** ledger & downloadable receipt, and QR ticket check-in.
5. **Admin Governance & API Explorer (60s):** Sign in as `admin@nexora.demo`, show runtime **Payment Gateway & GST Settings** + **Audit Logs**, then open **`/api/docs/ui`** to showcase all OpenAPI-documented REST endpoints.
