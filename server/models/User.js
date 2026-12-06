import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const schema=new mongoose.Schema({
  name:{type:String,required:true,trim:true,minlength:2,maxlength:80},
  email:{type:String,required:true,unique:true,lowercase:true,trim:true,index:true},
  password:{type:String,required:true,minlength:10,select:false},
  role:{type:String,enum:['attendee','organizer','admin'],default:'attendee',index:true},
  avatarUrl:{type:String,default:''},bio:{type:String,default:'',maxlength:400},disabled:{type:Boolean,default:false},emailVerifiedAt:{type:Date,default:null},
  verificationTokenHash:{type:String,select:false},verificationExpiresAt:Date,
  resetTokenHash:{type:String,select:false},resetExpiresAt:Date,
  savedEvents:[{type:mongoose.Schema.Types.ObjectId,ref:'Event'}],
  following:[{type:mongoose.Schema.Types.ObjectId,ref:'User'}]
},{timestamps:true,toJSON:{transform(_doc,ret){delete ret.password;delete ret.__v;return ret}}});
schema.pre('save',async function(){if(this.isModified('password'))this.password=await bcrypt.hash(this.password,12)});
schema.methods.comparePassword=function(candidate){return bcrypt.compare(candidate,this.password)};
export default mongoose.model('User',schema);
