import {Router} from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import Ticket from '../models/Ticket.js';
import Booking from '../models/Booking.js';
import User from '../models/User.js';
import {authenticate} from '../middleware/auth.js';
import {eventView} from './events.js';
import {createNotification} from '../services/notifications.js';
import {publishEvent} from '../services/realtime.js';

const router=Router();

function isEventStaff(event,user){
  return user.role==='admin'||event.organizer?._id?.equals(user._id)||event.organizer?.equals?.(user._id)||(event.scanners||[]).some(id=>id.equals(user._id));
}

router.get('/:code/qr',authenticate,async(req,res)=>{
  const ticket=await Ticket.findOne({code:req.params.code}).populate({path:'event',populate:{path:'organizer',select:'name'}}).populate('attendee','name');
  if(!ticket||!ticket.event)return res.status(404).json({error:'Ticket not found.'});
  if(!ticket.attendee?._id?.equals(req.user._id)&&!isEventStaff(ticket.event,req.user))return res.status(403).json({error:'This ticket is private.'});
  const svg=await QRCode.toString(ticket.code,{type:'svg',width:190,margin:1,errorCorrectionLevel:'M'});
  res.type('image/svg+xml').set('cache-control','private, max-age=300').send(svg);
});

router.post('/:code/check-in',authenticate,async(req,res)=>{
  const ticket=await Ticket.findOne({code:req.params.code}).populate({path:'event',populate:{path:'organizer',select:'name'}}).populate('attendee','name email');
  if(!ticket||!ticket.event)return res.status(404).json({error:'Ticket code not found.'});
  if(!isEventStaff(ticket.event,req.user))return res.status(403).json({error:'Only this event’s organizer or assigned door staff can check in its tickets.'});
  if(['cancelled','refunded','transferred'].includes(ticket.status))return res.status(409).json({error:`This ticket is ${ticket.status} and cannot be checked in.`,ticket:{code:ticket.code,status:ticket.status},event:eventView(ticket.event)});
  if(ticket.status!=='valid'||ticket.checkedInAt)return res.status(409).json({error:'This ticket has already been checked in.',ticket:{code:ticket.code,status:ticket.status},event:eventView(ticket.event)});
  ticket.status='used';
  ticket.checkedInAt=new Date();
  ticket.checkedInBy=req.user._id;
  await ticket.save();
  publishEvent('checkin',{eventId:String(ticket.event._id),code:ticket.code});
  res.json({ok:true,ticket:{code:ticket.code,status:ticket.status,checkedInAt:ticket.checkedInAt},event:eventView(ticket.event),attendee:{name:ticket.attendee?.name||'Attendee',email:ticket.attendee?.email||''}});
});

router.post('/:code/transfer',authenticate,async(req,res)=>{
  const email=String((req.body||{}).recipientEmail||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({error:'Enter a valid recipient email address.'});
  const recipient=await User.findOne({email,disabled:false});
  if(!recipient)return res.status(404).json({error:'No active Nexora account found for that email.'});
  if(recipient._id.equals(req.user._id))return res.status(400).json({error:'You already own this ticket.'});
  const existing=await Ticket.findOne({code:req.params.code,attendee:req.user._id}).populate('event');
  if(!existing||!existing.event)return res.status(404).json({error:'Ticket not found.'});
  if(existing.event.status!=='published'||existing.event.startsAt<=new Date())return res.status(409).json({error:'Only upcoming published event tickets can be transferred.'});
  const locked=await Ticket.findOneAndUpdate(
    {_id:existing._id,attendee:req.user._id,status:'valid',checkedInAt:null},
    {$set:{status:'transferred',transferredTo:recipient._id}},
    {new:true}
  );
  if(!locked)return res.status(409).json({error:'Only valid, unchecked-in tickets can be transferred.'});

  const reference=`NX-TR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const booking=await Booking.create({
    reference,
    attendee:recipient._id,
    event:existing.event._id,
    quantity:1,
    promoCode:'TRANSFER',
    unitPrice:0,
    subtotal:0,
    discount:0,
    tax:0,
    total:0,
    currency:existing.event.currency||'INR',
    status:'confirmed',
    confirmedAt:new Date()
  });
  const newTicket=await Ticket.create({
    code:`${reference}-1`,
    seat:existing.seat||'',
    booking:booking._id,
    event:existing.event._id,
    attendee:recipient._id,
    transferredFrom:req.user._id,
    status:'valid'
  });
  await createNotification(req.user,'system','Ticket transferred',`You transferred ticket ${locked.code} for ${existing.event.title} to ${recipient.name}.`,'/bookings');
  await createNotification(recipient,'booking_confirmed','Ticket received',`${req.user.name} transferred a ticket for ${existing.event.title} to you.`,'/bookings');
  res.status(201).json({ok:true,oldCode:locked.code,newTicket:{id:String(newTicket._id),code:newTicket.code,status:newTicket.status},recipient:{name:recipient.name,email:recipient.email}});
});

export default router;
