import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  event: {type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true},
  seat: {type: String, required: true, trim: true, uppercase: true},
  booking: {type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true},
  attendee: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true},
  status: {type: String, enum: ['held', 'booked'], default: 'held'},
  expiresAt: {type: Date, default: null}
}, {timestamps: true});

schema.index({event: 1, seat: 1}, {unique: true});

export default mongoose.model('SeatLock', schema);
