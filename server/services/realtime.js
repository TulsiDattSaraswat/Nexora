import {EventEmitter} from 'node:events';
import AuditLog from '../models/AuditLog.js';

export const realtime = new EventEmitter();
realtime.setMaxListeners(200);

export function publishEvent(channel, payload = {}) {
  realtime.emit('message', {channel, payload, at: Date.now()});
}

export async function logAudit(actorId, action, targetType, targetId, details = {}) {
  try {
    await AuditLog.create({actor: actorId, action, targetType, targetId: String(targetId), details});
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}
