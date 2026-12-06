import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  event: {type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true},
  author: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true},
  question: {type: String, required: true, trim: true, maxlength: 500},
  answer: {type: String, trim: true, maxlength: 1000, default: ''},
  answeredBy: {type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null},
  answeredAt: {type: Date, default: null},
  pinned: {type: Boolean, default: false}
}, {timestamps: true});

export default mongoose.model('EventQuestion', schema);
