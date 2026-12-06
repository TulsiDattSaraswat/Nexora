import {Router} from 'express';
import {authenticate} from '../middleware/auth.js';
import {realtime} from '../services/realtime.js';

const router = Router();

router.get('/', authenticate, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: ready\ndata: ${JSON.stringify({ok: true})}\n\n`);

  const onMessage = msg => {
    if (msg.channel === 'notifications' && msg.payload?.userId && msg.payload.userId !== String(req.user._id)) return;
    res.write(`event: ${msg.channel}\ndata: ${JSON.stringify(msg.payload)}\n\n`);
  };

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);
  heartbeat.unref?.();

  realtime.on('message', onMessage);
  req.on('close', () => {
    clearInterval(heartbeat);
    realtime.off('message', onMessage);
  });
});

export default router;
