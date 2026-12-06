import mongoose from 'mongoose';
const schema=new mongoose.Schema({
  reference:{type:String,required:true,unique:true,index:true},attendee:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  event:{type:mongoose.Schema.Types.ObjectId,ref:'Event',required:true,index:true},quantity:{type:Number,required:true,min:1,max:8},
  tierName:{type:String,default:''},promoCode:{type:String,default:''},seats:[{type:String,trim:true,uppercase:true}],
  answers:[{label:{type:String,trim:true,maxlength:120},value:{type:String,trim:true,maxlength:400}}],
  unitPrice:{type:Number,required:true,min:0},subtotal:{type:Number,default:0,min:0},discount:{type:Number,default:0,min:0},tax:{type:Number,default:0,min:0},total:{type:Number,required:true,min:0},currency:{type:String,default:'INR'},
  status:{type:String,enum:['pending_payment','confirmed','cancelling','cancelled','expired','refunded','failed'],default:'pending_payment',index:true},
  paymentOrderId:String,expiresAt:Date,confirmedAt:Date,cancelledAt:Date
},{timestamps:true});
schema.index({attendee:1,createdAt:-1});
export default mongoose.model('Booking',schema);
