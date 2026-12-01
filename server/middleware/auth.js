import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export function issueSession(res,user){
  const token=jwt.sign({sub:user.id},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||'7d'});
  res.cookie('nexora_session',token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:7*24*60*60*1000,path:'/'});
}
export function clearSession(res){res.clearCookie('nexora_session',{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'})}
export async function authenticate(req,res,next){
  try{const token=req.cookies?.nexora_session||req.get('authorization')?.replace(/^Bearer\s+/i,'');if(!token)return res.status(401).json({error:'Please sign in to continue.'});const payload=jwt.verify(token,process.env.JWT_SECRET);const user=await User.findById(payload.sub);if(!user||user.disabled)return res.status(401).json({error:'This account is unavailable.'});req.user=user;next()}catch{return res.status(401).json({error:'Your sign-in has expired. Please sign in again.'})}
}
export function optionalAuth(req,res,next){const token=req.cookies?.nexora_session; if(!token)return next();try{const p=jwt.verify(token,process.env.JWT_SECRET);User.findById(p.sub).then(u=>{if(u&&!u.disabled)req.user=u;next()}).catch(next)}catch{next()}}
export function requireRole(...roles){return(req,res,next)=>{if(!req.user)return res.status(401).json({error:'Please sign in to continue.'});if(!roles.includes(req.user.role))return res.status(403).json({error:'Your account does not have access to this action.'});next()}}
export function publicUser(user){return {id:user.id,name:user.name,email:user.email,role:user.role,avatarUrl:user.avatarUrl||'',createdAt:user.createdAt}}
