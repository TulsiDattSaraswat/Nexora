import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  key: {type: String, required: true, unique: true, default: 'platform'},
  gstRate: {type: Number, default: null, min: 0, max: 0.5},
  commissionRate: {type: Number, default: null, min: 0, max: 0.5},
  demoCheckoutEnabled: {type: Boolean, default: null},
  razorpayKeyId: {type: String, default: ''},
  razorpayKeySecret: {type: String, default: '', select: false},
  razorpayWebhookSecret: {type: String, default: '', select: false}
}, {timestamps: true});

export default mongoose.model('Setting', schema);
