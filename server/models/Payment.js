import mongoose from 'mongoose';
const schema=new mongoose.Schema({
  booking:{type:mongoose.Schema.Types.ObjectId,ref:'Booking',required:true,index:true},provider:{type:String,enum:['razorpay','demo'],default:'razorpay'},
  method:{type:String,default:''},methodDetail:{type:String,default:''},
  orderId:{type:String,index:true},paymentId:{type:String,index:true},amount:{type:Number,required:true},currency:{type:String,default:'INR'},
  status:{type:String,enum:['created','authorized','captured','failed','refunded'],default:'created',index:true},
  rawEvent:{type:mongoose.Schema.Types.Mixed,select:false},capturedAt:Date,refundedAt:Date
},{timestamps:true});
export default mongoose.model('Payment',schema);
