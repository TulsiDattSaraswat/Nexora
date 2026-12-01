import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import {authenticate,issueSession,clearSession,publicUser} from '../middleware/auth.js';

const router=Router();
const authLimit=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false,message:{error:'Too many sign-in attempts. Wait a little and try again.'}});
router.post('/register',authLimit,async(req,res)=>{const name=String(req.body.name||'').trim(),email=String(req.body.email||'').trim().toLowerCase(),password=String(req.body.password||'');if(name.length<2||name.length>80||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10)return res.status(400).json({error:'Enter your name and a valid email. Passwords must be at least 10 characters.'});const user=await User.create({name,email,password});issueSession(res,user);res.status(201).json({user:publicUser(user)})});
router.post('/login',authLimit,async(req,res)=>{const email=String(req.body.email||'').trim().toLowerCase(),password=String(req.body.password||'');const user=await User.findOne({email}).select('+password');if(!user||user.disabled||!await user.comparePassword(password))return res.status(401).json({error:'Email or password is incorrect.'});issueSession(res,user);res.json({user:publicUser(user)})});
router.post('/logout',(req,res)=>{clearSession(res);res.json({ok:true})});
router.get('/session',authenticate,(req,res)=>res.json({user:publicUser(req.user)}));
export default router;
