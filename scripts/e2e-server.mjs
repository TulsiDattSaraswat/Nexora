import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {MongoMemoryServer} from 'mongodb-memory-server';
import app from '../server/app.js';
import User from '../server/models/User.js';
import Event from '../server/models/Event.js';
import PromoCode from '../server/models/PromoCode.js';
import {inZone} from '../server/routes/events.js';

export async function startE2eServer(port = Number(process.env.E2E_PORT || 4173)) {
  const host = '127.0.0.1';
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
  process.env.ENABLE_DEMO_CHECKOUT = 'true';
  process.env.PLATFORM_TAX_RATE = '0.05';
  process.env.APP_URL = `http://${host}:${port}`;

  const mongo = await MongoMemoryServer.create({
    binary: {downloadDir: path.join(process.cwd(), '.test-cache', 'mongodb-binaries')}
  });

  await mongoose.connect(mongo.getUri());

  const pw = 'NexoraDemo2026!';
  const admin = await User.create({name: 'Nexora Admin', email: 'admin@nexora.demo', password: pw, role: 'admin'});
  const hostUser = await User.create({name: 'Aarav Mehta', email: 'host@nexora.demo', password: pw, role: 'organizer'});
  await User.create({name: 'Jamie Dawson', email: 'attendee@nexora.demo', password: pw, role: 'attendee'});

  const tz = 'Asia/Kolkata';
  const day4 = new Date(Date.now() + 4 * 86400000);
  const localDate = new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(day4);
  const day10 = new Date(Date.now() + 10 * 86400000);
  const localDate2 = new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(day10);

  await Event.insertMany([
    {
      title: 'Sunset Sounds',
      slug: 'sunset-sounds',
      category: 'Music',
      description: 'Golden hour, live indie sets and assigned amphitheatre seating.',
      startsAt: inZone(localDate, '18:00', tz),
      localDate,
      localTime: '18:00',
      timeZone: tz,
      venue: 'Lakeside Amphitheatre',
      city: 'Bengaluru',
      image: {url: '/covers/music-sunset.jpg', publicId: ''},
      price: 499,
      currency: 'INR',
      capacity: 32,
      sold: 0,
      seatMap: {enabled: true, rows: 4, cols: 8, stageLabel: 'LAKESIDE STAGE'},
      organizer: hostUser._id,
      status: 'published',
      tags: ['indie', 'live', 'seated']
    },
    {
      title: 'Designing Tomorrow',
      slug: 'designing-tomorrow',
      category: 'Technology',
      description: 'Product architecture, AI workshops, and design systems.',
      startsAt: inZone(localDate2, '10:00', tz),
      localDate: localDate2,
      localTime: '10:00',
      timeZone: tz,
      venue: 'The Studio Hall',
      city: 'Bengaluru',
      image: {url: '/covers/technology-summit.jpg', publicId: ''},
      price: 799,
      currency: 'INR',
      capacity: 120,
      sold: 14,
      organizer: hostUser._id,
      status: 'published',
      tags: ['tech', 'design']
    }
  ]);

  await PromoCode.create({code: 'WELCOME10', discountType: 'percent', discountValue: 10, maxUses: 0, active: true, createdBy: admin._id});

  const server = await new Promise(resolve => {
    const s = app.listen(port, host, () => resolve(s));
  });

  return {
    baseUrl: `http://${host}:${port}`,
    async stop() {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
      await mongoose.disconnect().catch(() => {});
      await mongo.stop({doCleanup: true, force: true}).catch(() => {});
    }
  };
}
