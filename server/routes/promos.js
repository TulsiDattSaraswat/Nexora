import {Router} from 'express';
import mongoose from 'mongoose';
import PromoCode from '../models/PromoCode.js';
import Event from '../models/Event.js';
import {authenticate,requireRole} from '../middleware/auth.js';
import {calculateOrderPricing,getRuntimeConfig} from '../services/payments.js';
import {logAudit} from '../services/realtime.js';

const router=Router();

export async function findValidPromo(rawCode,eventId){
  const code=String(rawCode||'').trim().toUpperCase();
  if(!code)return {error:'Enter a promo code.'};
  const promo=await PromoCode.findOne({code,active:true});
  if(!promo)return {error:'Promo code not found or inactive.'};
  if(promo.expiresAt&&promo.expiresAt<=new Date())return {error:'This promo code has expired.'};
  if(promo.maxUses>0&&promo.usedCount>=promo.maxUses)return {error:'This promo code has reached its usage limit.'};
  if(promo.event&&String(promo.event)!==String(eventId))return {error:'This promo code does not apply to this event.'};
  return {promo};
}

router.get('/',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  let filter={};
  if(req.user.role!=='admin'){
    const ownEvents=await Event.find({organizer:req.user._id}).select('_id');
    filter={$or:[{createdBy:req.user._id},{event:{$in:ownEvents.map(e=>e._id)}}]};
  }
  const rows=await PromoCode.find(filter).populate('event','title').sort({createdAt:-1}).limit(100);
  res.json({promos:rows.map(p=>({
    id:String(p._id),
    code:p.code,
    discountType:p.discountType,
    discountValue:p.discountValue,
    eventId:p.event?String(p.event._id):'',
    eventTitle:p.event?.title||'All events',
    maxUses:p.maxUses,
    usedCount:p.usedCount,
    expiresAt:p.expiresAt,
    active:p.active
  }))});
});

router.post('/',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  const b=req.body||{};
  const code=String(b.code||'').trim().toUpperCase();
  const discountType=String(b.discountType||'percent');
  const discountValue=Number(b.discountValue);
  const maxUses=Math.max(0,Math.floor(Number(b.maxUses||0)));
  if(!/^[A-Z0-9_-]{3,32}$/.test(code)||!['percent','fixed'].includes(discountType)||!Number.isFinite(discountValue)||discountValue<1||(discountType==='percent'&&discountValue>100)){
    return res.status(400).json({error:'Enter a 3–32 character alphanumeric promo code and valid discount.'});
  }
  let eventId=null;
  if(b.eventId){
    if(!mongoose.isValidObjectId(b.eventId))return res.status(404).json({error:'Event not found.'});
    const ev=await Event.findById(b.eventId);
    if(!ev)return res.status(404).json({error:'Event not found.'});
    if(req.user.role!=='admin'&&!ev.organizer.equals(req.user._id))return res.status(403).json({error:'You can only create promos for your own events.'});
    eventId=ev._id;
  }else if(req.user.role!=='admin'){
    return res.status(403).json({error:'Organizers must select one of their events for a promo code.'});
  }
  const expiresAt=b.expiresAt?new Date(b.expiresAt):null;
  if(expiresAt&&Number.isNaN(expiresAt.valueOf()))return res.status(400).json({error:'Invalid expiry date.'});
  const promo=await PromoCode.create({code,discountType,discountValue:Math.round(discountValue),event:eventId,maxUses,expiresAt,createdBy:req.user._id});
  await logAudit(req.user._id,'promo.create','PromoCode',promo._id,{code:promo.code,discountType:promo.discountType,discountValue:promo.discountValue});
  res.status(201).json({promo:{id:String(promo._id),code:promo.code,discountType:promo.discountType,discountValue:promo.discountValue,maxUses:promo.maxUses,usedCount:promo.usedCount,active:promo.active}});
});

router.patch('/:id',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Promo code not found.'});
  const promo=await PromoCode.findById(req.params.id);
  if(!promo)return res.status(404).json({error:'Promo code not found.'});
  if(req.user.role!=='admin'&&!promo.createdBy.equals(req.user._id))return res.status(403).json({error:'You can only update your own promo codes.'});
  if(req.body?.active!==undefined)promo.active=Boolean(req.body.active);
  await promo.save();
  res.json({ok:true,active:promo.active});
});

router.post('/validate',authenticate,async(req,res)=>{
  const b=req.body||{};
  if(!mongoose.isValidObjectId(b.eventId))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findById(b.eventId);
  if(!event)return res.status(404).json({error:'Event not found.'});
  const quantity=Math.max(1,Math.min(8,Math.floor(Number(b.quantity)||1)));
  let unitPrice=event.price;
  if(event.tiers?.length){
    const tier=b.tierName?event.tiers.find(t=>t.name===b.tierName):event.tiers[0];
    if(tier)unitPrice=tier.price;
  }
  const {promo,error}=await findValidPromo(b.code,event._id);
  if(error)return res.status(400).json({error});
  const cfg=await getRuntimeConfig();
  const pricing=calculateOrderPricing(unitPrice,quantity,promo,cfg.gstRate);
  res.json({valid:true,code:promo.code,discountType:promo.discountType,discountValue:promo.discountValue,...pricing});
});

export default router;
