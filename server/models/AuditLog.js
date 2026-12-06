import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  actor: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true},
  action: {type: String, required: true, index: true},
  targetType: {type: String, required: true},
  targetId: {type: String, required: true},
  details: {type: mongoose.Schema.Types.Mixed, default: {}}
}, {timestamps: true});

schema.index({createdAt: -1});

export default mongoose.model('AuditLog', schema);
