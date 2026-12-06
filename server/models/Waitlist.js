import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  event: {type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true},
  user: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true},
  quantity: {type: Number, default: 1, min: 1, max: 8},
  tierName: {type: String, default: ''},
  status: {type: String, enum: ['waiting', 'notified', 'converted'], default: 'waiting', index: true},
  notifiedAt: {type: Date, default: null}
}, {timestamps: true});

schema.index({event: 1, user: 1}, {unique: true});

export default mongoose.model('Waitlist', schema);
