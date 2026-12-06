import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  organizer: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true},
  grossAmount: {type: Number, required: true, min: 1},
  commission: {type: Number, required: true, min: 0},
  netAmount: {type: Number, required: true, min: 0},
  currency: {type: String, default: 'INR'},
  status: {type: String, enum: ['requested', 'settled'], default: 'requested', index: true},
  reference: {type: String, default: ''},
  note: {type: String, default: '', maxlength: 300},
  settledBy: {type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null},
  settledAt: {type: Date, default: null}
}, {timestamps: true});

export default mongoose.model('Payout', schema);
