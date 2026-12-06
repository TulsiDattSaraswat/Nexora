import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  code: {type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 32, index: true},
  discountType: {type: String, enum: ['percent', 'fixed'], required: true},
  discountValue: {type: Number, required: true, min: 1},
  event: {type: mongoose.Schema.Types.ObjectId, ref: 'Event', default: null, index: true},
  maxUses: {type: Number, default: 0, min: 0},
  usedCount: {type: Number, default: 0, min: 0},
  expiresAt: {type: Date, default: null},
  active: {type: Boolean, default: true},
  createdBy: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true}
}, {timestamps: true});

export default mongoose.model('PromoCode', schema);
