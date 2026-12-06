import {Router} from 'express';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import {authenticate,issueSession,clearSession,publicUser} from '../middleware/auth.js';
import {createNotification} from '../services/notifications.js';

const router=Router();
const authLimit=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false,message:{error:'Too many sign-in attempts. Wait a little and try again.'}});
const hashToken=token=>crypto.createHash('sha256').update(String(token)).digest('hex');

async function sendVerification(user){
  const rawToken=crypto.randomBytes(24).toString('hex');
  user.verificationTokenHash=hashToken(rawToken);
  user.verificationExpiresAt=new Date(Date.now()+24*60*60*1000);
  await user.save();
  await createNotification(user,'system','Verify your email',`Confirm your Nexora email address to secure your account.`, `/verify-email?token=${rawToken}`);
  if(process.env.NODE_ENV==='development'&&!process.env.RESEND_API_KEY){
    console.log(`[Nexora dev] Email verification link for ${user.email}: /verify-email?token=${rawToken}`);
  }
}

router.post('/register',authLimit,async(req,res)=>{
  const body=req.body||{};
  const name=String(body.name||'').trim(),email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');
  if(name.length<2||name.length>80||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10)return res.status(400).json({error:'Enter your name and a valid email. Passwords must be at least 10 characters.'});
  const existing=await User.findOne({email});
  if(existing)return res.status(409).json({error:'An account with this email already exists.'});
  const user=await User.create({name,email,password});
  await sendVerification(user);
  issueSession(res,user);
  res.status(201).json({user:publicUser(user)});
});
router.post('/login',authLimit,async(req,res)=>{
  const body=req.body||{};
  const email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');
  const user=await User.findOne({email}).select('+password');
  if(!user||user.disabled||!await user.comparePassword(password))return res.status(401).json({error:'Email or password is incorrect.'});
  issueSession(res,user);
  res.json({user:publicUser(user)});
});
router.post('/logout',(req,res)=>{clearSession(res);res.json({ok:true})});
router.get('/session',authenticate,(req,res)=>res.json({user:publicUser(req.user)}));

router.post('/auth/request-verification',authLimit,authenticate,async(req,res)=>{
  if(req.user.emailVerifiedAt)return res.json({ok:true,alreadyVerified:true});
  await sendVerification(req.user);
  res.json({ok:true});
});

router.post('/auth/verify-email',authLimit,async(req,res)=>{
  const token=String((req.body||{}).token||'').trim();
  if(!token)return res.status(400).json({error:'Verification token is required.'});
  const user=await User.findOne({verificationTokenHash:hashToken(token),verificationExpiresAt:{$gt:new Date()}});
  if(!user)return res.status(400).json({error:'Verification link is invalid or has expired.'});
  user.emailVerifiedAt=new Date();
  user.verificationTokenHash=undefined;
  user.verificationExpiresAt=undefined;
  await user.save();
  res.json({ok:true,user:publicUser(user)});
});

router.post('/auth/forgot-password',authLimit,async(req,res)=>{
  const email=String((req.body||{}).email||'').trim().toLowerCase();
  if(!email)return res.status(400).json({error:'Enter your account email address.'});
  const user=await User.findOne({email});
  if(user&&!user.disabled){
    const rawToken=crypto.randomBytes(24).toString('hex');
    user.resetTokenHash=hashToken(rawToken);
    user.resetExpiresAt=new Date(Date.now()+60*60*1000);
    await user.save();
    await createNotification(user,'system','Reset your Nexora password','Use this link within 1 hour to choose a new password.',`/reset-password?token=${rawToken}`);
    if(process.env.NODE_ENV==='development'&&!process.env.RESEND_API_KEY){
      console.log(`[Nexora dev] Password reset link for ${user.email}: /reset-password?token=${rawToken}`);
    }
  }
  res.json({ok:true,message:'If an account exists for that email, a password reset link has been sent.'});
});

router.post('/auth/reset-password',authLimit,async(req,res)=>{
  const body=req.body||{};
  const token=String(body.token||'').trim(),newPassword=String(body.newPassword||'');
  if(!token||newPassword.length<10)return res.status(400).json({error:'Provide a valid reset token and a password of at least 10 characters.'});
  const user=await User.findOne({resetTokenHash:hashToken(token),resetExpiresAt:{$gt:new Date()}});
  if(!user||user.disabled)return res.status(400).json({error:'Password reset link is invalid or has expired.'});
  user.password=newPassword;
  user.resetTokenHash=undefined;
  user.resetExpiresAt=undefined;
  await user.save();
  issueSession(res,user);
  res.json({ok:true,user:publicUser(user)});
});

router.patch('/profile',authenticate,async(req,res)=>{
  const body=req.body||{};
  if(body.name!==undefined){
    const name=String(body.name).trim();
    if(name.length<2||name.length>80)return res.status(400).json({error:'Name must be between 2 and 80 characters.'});
    req.user.name=name;
  }
  if(body.avatarUrl!==undefined){
    const url=String(body.avatarUrl).trim();
    if(url&&!/^https?:\/\/\S+$/i.test(url))return res.status(400).json({error:'Enter a valid http or https avatar URL.'});
    req.user.avatarUrl=url;
  }
  if(body.bio!==undefined){
    req.user.bio=String(body.bio).trim().slice(0,400);
  }
  await req.user.save();
  res.json({user:publicUser(req.user)});
});

router.patch('/profile/password',authenticate,async(req,res)=>{
  const body=req.body||{};
  const currentPassword=String(body.currentPassword||''),newPassword=String(body.newPassword||'');
  if(newPassword.length<10)return res.status(400).json({error:'New password must be at least 10 characters.'});
  const user=await User.findById(req.user._id).select('+password');
  if(!user||!await user.comparePassword(currentPassword))return res.status(401).json({error:'Current password is incorrect.'});
  user.password=newPassword;
  await user.save();
  issueSession(res,user);
  res.json({ok:true});
});
export default router;
