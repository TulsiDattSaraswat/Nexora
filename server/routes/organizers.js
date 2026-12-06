import {Router} from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Event from '../models/Event.js';
import Review from '../models/Review.js';
import {authenticate, optionalAuth} from '../middleware/auth.js';
import {eventView} from './events.js';

const router = Router();

router.get('/:id', optionalAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({error: 'Organizer not found.'});
  const organizer = await User.findById(req.params.id);
  if (!organizer || organizer.disabled) return res.status(404).json({error: 'Organizer not found.'});
  const [events, followersCount] = await Promise.all([
    Event.find({organizer: organizer._id, status: {$in: ['published', 'completed']}}).populate('organizer', 'name').sort({startsAt: 1}).limit(50),
    User.countDocuments({following: organizer._id, disabled: false})
  ]);
  const eventIds = events.map(e => e._id);
  const ratings = eventIds.length
    ? await Review.aggregate([{$match: {event: {$in: eventIds}, status: 'visible'}}, {$group: {_id: '$event', avg: {$avg: '$rating'}, count: {$sum: 1}}}])
    : [];
  const ratingMap = new Map(ratings.map(r => [String(r._id), r]));
  const totalReviews = ratings.reduce((s, r) => s + r.count, 0);
  const avgRating = totalReviews > 0 ? Number((ratings.reduce((s, r) => s + r.avg * r.count, 0) / totalReviews).toFixed(1)) : null;
  const isFollowing = Boolean(req.user && (req.user.following || []).some(id => id.equals(organizer._id)));
  res.json({
    organizer: {
      id: organizer.id,
      name: organizer.name,
      avatarUrl: organizer.avatarUrl || '',
      bio: organizer.bio || '',
      followersCount,
      isFollowing,
      avgRating,
      totalReviews
    },
    events: events.map(e => eventView(e, ratingMap.get(String(e._id))))
  });
});

router.post('/:id/follow', authenticate, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({error: 'Organizer not found.'});
  const target = await User.findById(req.params.id);
  if (!target || target.disabled) return res.status(404).json({error: 'Organizer not found.'});
  if (target._id.equals(req.user._id)) return res.status(400).json({error: 'You cannot follow yourself.'});
  const already = (req.user.following || []).some(id => id.equals(target._id));
  await User.findByIdAndUpdate(req.user._id, already ? {$pull: {following: target._id}} : {$addToSet: {following: target._id}});
  const followersCount = await User.countDocuments({following: target._id, disabled: false});
  res.json({following: !already, followersCount});
});

export default router;
