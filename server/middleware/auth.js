import jwt from 'jsonwebtoken';
import User from '../models/User.js';

function cookieOptions() {
  const isLocalHttp = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(process.env.APP_URL || '');
  const secure = process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === 'true'
    : (process.env.NODE_ENV === 'production' && !isLocalHttp);
  return {httpOnly: true, sameSite: 'lax', secure, path: '/'};
}

function extractToken(req) {
  return req.cookies?.nexora_session || req.get('authorization')?.replace(/^Bearer\s+/i, '');
}

export function issueSession(res, user) {
  const token = jwt.sign({sub: user.id}, process.env.JWT_SECRET, {expiresIn: process.env.JWT_EXPIRES_IN || '7d'});
  res.cookie('nexora_session', token, {...cookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000});
}

export function clearSession(res) {
  res.clearCookie('nexora_session', cookieOptions());
}

export async function authenticate(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({error: 'Please sign in to continue.'});
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user || user.disabled) return res.status(401).json({error: 'This account is unavailable.'});
    req.user = user;
    next();
  } catch {
    return res.status(401).json({error: 'Your sign-in has expired. Please sign in again.'});
  }
}

export async function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (user && !user.disabled) req.user = user;
  } catch {
    // Ignore invalid/expired tokens on public routes.
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({error: 'Please sign in to continue.'});
    if (!roles.includes(req.user.role)) return res.status(403).json({error: 'Your account does not have access to this action.'});
    next();
  };
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    bio: user.bio || '',
    disabled: Boolean(user.disabled),
    emailVerified: Boolean(user.emailVerifiedAt),
    avatarUrl: user.avatarUrl || '',
    savedEvents: (user.savedEvents || []).map(String),
    following: (user.following || []).map(String),
    createdAt: user.createdAt
  };
}
