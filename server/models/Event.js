import mongoose from 'mongoose';
const schema=new mongoose.Schema({
  title:{type:String,required:true,trim:true,minlength:3,maxlength:120},slug:{type:String,required:true,unique:true,index:true},
  category:{type:String,enum:['Community','Technology','Food & drink','Music','Wellness'],required:true,index:true},
  description:{type:String,required:true,maxlength:5000},startsAt:{type:Date,required:true,index:true},localDate:{type:String,default:''},localTime:{type:String,default:''},timeZone:{type:String,default:'Asia/Kolkata'},endsAt:{type:Date,default:null},
  venue:{type:String,required:true,trim:true,maxlength:180},city:{type:String,required:true,trim:true,maxlength:100},location:{lat:Number,lng:Number},
  image:{url:String,publicId:String},price:{type:Number,required:true,min:0},currency:{type:String,default:'INR',uppercase:true},
  capacity:{type:Number,required:true,min:1},sold:{type:Number,default:0,min:0},
  seatMap:{enabled:{type:Boolean,default:false},rows:{type:Number,default:4,min:1,max:12},cols:{type:Number,default:8,min:2,max:14},stageLabel:{type:String,default:'MAIN STAGE',trim:true,maxlength:40}},
  tiers:[{name:{type:String,required:true,trim:true,maxlength:40},price:{type:Number,required:true,min:0},capacity:{type:Number,required:true,min:1},sold:{type:Number,default:0,min:0}}],
  questions:[{label:{type:String,required:true,trim:true,maxlength:120},required:{type:Boolean,default:false}}],
  scanners:[{type:mongoose.Schema.Types.ObjectId,ref:'User'}],
  seriesId:{type:String,default:''},
  organizer:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  status:{type:String,enum:['draft','pending','published','rejected','cancelled','completed'],default:'pending',index:true},
  reviewedBy:{type:mongoose.Schema.Types.ObjectId,ref:'User',default:null},reviewedAt:Date,rejectionReason:String,tags:[{type:String,trim:true,maxlength:30}],
  reminderSentAt:{type:Date,default:null}
},{timestamps:true});
schema.index({title:'text',description:'text',venue:'text',city:'text'});
export default mongoose.model('Event',schema);
