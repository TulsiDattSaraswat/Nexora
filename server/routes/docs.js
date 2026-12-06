import {Router} from 'express';

const router = Router();

const spec = {
  openapi: '3.0.3',
  info: {
    title: 'Nexora Event Management API',
    version: '2.0.0',
    description: 'REST API for event discovery, ticketing, tiers, promos, payouts, Q&A, transfers, and administration.'
  },
  paths: {
    '/api/health': {get: {summary: 'Health check'}},
    '/api/register': {post: {summary: 'Register attendee account'}},
    '/api/login': {post: {summary: 'Sign in with email and password'}},
    '/api/auth/verify-email': {post: {summary: 'Verify account email token'}},
    '/api/auth/forgot-password': {post: {summary: 'Request password reset link'}},
    '/api/auth/reset-password': {post: {summary: 'Reset password using token'}},
    '/api/profile': {patch: {summary: 'Update display name, avatar URL, and bio'}},
    '/api/events': {get: {summary: 'List events'}, post: {summary: 'Create event or recurring series'}},
    '/api/events/{idOrSlug}': {get: {summary: 'Get event details by ID or slug'}, patch: {summary: 'Edit, submit draft, or cancel/refund event'}},
    '/api/events/{id}/calendar.ics': {get: {summary: 'Download event iCalendar (.ics) file'}},
    '/api/events/{id}/waitlist': {get: {summary: 'Check waitlist status'}, post: {summary: 'Join event waitlist'}, delete: {summary: 'Leave event waitlist'}},
    '/api/events/{id}/questions': {get: {summary: 'List event Q&A'}, post: {summary: 'Ask a pre-booking question'}},
    '/api/events/{id}/scanners': {post: {summary: 'Assign door check-in staff by email'}},
    '/api/events/{id}/clone': {post: {summary: 'Clone event into a new draft'}},
    '/api/events/{id}/announce': {post: {summary: 'Send announcement to confirmed attendees'}},
    '/api/organizers/{id}': {get: {summary: 'Public organizer profile and events'}},
    '/api/organizers/{id}/follow': {post: {summary: 'Follow or unfollow an organizer'}},
    '/api/bookings': {get: {summary: 'List user bookings'}, post: {summary: 'Create booking with optional tier, promo, and answers'}},
    '/api/bookings/{id}/cancel': {post: {summary: 'Cancel booking (full or partial) and refund'}},
    '/api/tickets/{code}/check-in': {post: {summary: 'Check in ticket QR code'}},
    '/api/tickets/{code}/transfer': {post: {summary: 'Transfer valid ticket to another registered user'}},
    '/api/payments/transactions': {get: {summary: 'Scoped transactions ledger and summary'}},
    '/api/payments/payouts': {get: {summary: 'Organizer payout summary and history'}, post: {summary: 'Request organizer payout'}},
    '/api/payments/payouts/{id}': {patch: {summary: 'Admin settle payout request'}},
    '/api/promos': {get: {summary: 'List promo codes'}, post: {summary: 'Create promo code'}},
    '/api/promos/validate': {post: {summary: 'Validate promo code and calculate order quote'}},
    '/api/admin/audit-logs': {get: {summary: 'View admin/organizer audit log'}},
    '/api/stream': {get: {summary: 'Server-Sent Events realtime updates'}}
  }
};

router.get('/', (_req, res) => res.json(spec));

router.get('/ui', (_req, res) => {
  const rows = Object.entries(spec.paths).map(([path, methods]) =>
    Object.entries(methods).map(([method, info]) =>
      `<tr><td><span class="m ${method}">${method.toUpperCase()}</span></td><td><code>${path}</code></td><td>${info.summary || ''}</td></tr>`
    ).join('')
  ).join('');
  res.type('text/html').send(`<!doctype html><html><head><meta charset="utf-8"><title>Nexora API Explorer</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:32px auto;padding:0 16px;background:#f7f7f3;color:#20251f}h1{margin:0 0 6px}p{color:#687067}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e9e9e3;border-radius:12px;overflow:hidden}th,td{padding:11px 14px;border-bottom:1px solid #f0f1ec;text-align:left;font-size:13px}th{font-size:11px;color:#7e837b;text-transform:uppercase}.m{display:inline-block;padding:3px 8px;border-radius:6px;font-weight:700;font-size:11px}.get{background:#eaf1e8;color:#426a4d}.post{background:#fff1e8;color:#bb683c}.patch{background:#eef1fb;color:#3d5399}.delete{background:#fdecea;color:#a33}</style></head><body><h1>Nexora API Explorer</h1><p>${spec.info.description} · <a href="/api/docs">Raw OpenAPI JSON</a></p><table><thead><tr><th>Method</th><th>Endpoint</th><th>Summary</th></tr></thead><tbody>${rows}</tbody></table></body></html>`);
});

export default router;
