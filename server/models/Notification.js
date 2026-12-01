import mongoose from 'mongoose';
const schema=new mongoose.Schema({
  user:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  type:{type:String,enum:['booking_confirmed','event_update','event_cancelled','organizer_review','system'],default:'system'},
  title:{type:String,required:true,maxlength:140},message:{type:String,required:true,maxlength:1000},link:{type:String,default:''},readAt:{type:Date,default:null}
},{timestamps:true});
export default mongoose.model('Notification',schema);
