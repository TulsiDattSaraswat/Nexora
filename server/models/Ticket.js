import mongoose from 'mongoose';
const schema=new mongoose.Schema({
  code:{type:String,required:true,unique:true,index:true},booking:{type:mongoose.Schema.Types.ObjectId,ref:'Booking',required:true,index:true},seat:{type:String,default:'',trim:true,uppercase:true},
  event:{type:mongoose.Schema.Types.ObjectId,ref:'Event',required:true,index:true},attendee:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  checkedInAt:{type:Date,default:null},checkedInBy:{type:mongoose.Schema.Types.ObjectId,ref:'User',default:null},
  transferredFrom:{type:mongoose.Schema.Types.ObjectId,ref:'User',default:null},
  transferredTo:{type:mongoose.Schema.Types.ObjectId,ref:'User',default:null},
  status:{type:String,enum:['valid','used','cancelled','refunded','transferred'],default:'valid',index:true}
},{timestamps:true});
export default mongoose.model('Ticket',schema);
