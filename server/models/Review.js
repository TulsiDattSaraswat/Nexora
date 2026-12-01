import mongoose from 'mongoose';
const schema=new mongoose.Schema({
  event:{type:mongoose.Schema.Types.ObjectId,ref:'Event',required:true,index:true},attendee:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
  booking:{type:mongoose.Schema.Types.ObjectId,ref:'Booking',required:true},rating:{type:Number,required:true,min:1,max:5},
  comment:{type:String,trim:true,maxlength:1200,default:''},status:{type:String,enum:['visible','hidden'],default:'visible'}
},{timestamps:true});
schema.index({event:1,attendee:1},{unique:true});
export default mongoose.model('Review',schema);
