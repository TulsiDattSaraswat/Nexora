import {Router} from 'express';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Event from '../models/Event.js';
import Review from '../models/Review.js';
import Booking from '../models/Booking.js';
import Ticket from '../models/Ticket.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import Waitlist from '../models/Waitlist.js';
import EventQuestion from '../models/EventQuestion.js';
import SeatLock from '../models/SeatLock.js';
import multer from 'multer';
import {authenticate,optionalAuth,requireRole} from '../middleware/auth.js';
import {uploadImage} from '../services/uploads.js';
import {getRazorpayCredentials,paymentClient} from '../services/payments.js';
import {createNotification} from '../services/notifications.js';
import {logAudit,publishEvent} from '../services/realtime.js';

const router=Router();
const imageUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024},fileFilter(_req,file,done){if(['image/jpeg','image/png','image/webp'].includes(file.mimetype))return done(null,true);done(Object.assign(new Error('Choose a JPG, PNG or WebP image.'),{status:400}))}});
const categories=['Community','Technology','Food & drink','Music','Wellness'];
const currencies=['INR','USD','EUR','GBP'];
const emojis={'Community':'🌿','Technology':'✦','Food & drink':'🍋','Music':'♫','Wellness':'◌'};
const categoryCovers={
  'Community':'/covers/community-market.jpg',
  'Technology':'/covers/technology-summit.jpg',
  'Food & drink':'/covers/food-dining.jpg',
  'Music':'/covers/music-sunset.jpg',
  'Wellness':'/covers/wellness-clay.jpg'
};
function validCoverUrl(raw){
  const s=String(raw||'').trim();
  if(!s)return '';
  if(s.startsWith('/covers/')||/^https?:\/\/\S+$/i.test(s))return s;
  return null;
}

export function inZone(date,time,timeZone){
  const [y,m,d]=date.split('-').map(Number),[hh,mm]=time.split(':').map(Number);
  const target=Date.UTC(y,m-1,d,hh,mm);
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  let guess=target;
  for(let i=0;i<3;i++){
    const parts=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(x=>[x.type,x.value]));
    const shown=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));
    guess+=target-shown;
  }
  return new Date(guess);
}

function zoneParts(dateValue,timeZone){
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const parts=Object.fromEntries(fmt.formatToParts(new Date(dateValue)).map(x=>[x.type,x.value]));
  return {date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
}

function parseTags(raw){
  if(Array.isArray(raw))return raw.map(t=>String(t).trim()).filter(Boolean).slice(0,8);
  return String(raw||'').split(',').map(t=>t.trim()).filter(Boolean).slice(0,8);
}

function parseTiers(raw){
  if(!Array.isArray(raw)||raw.length===0)return [];
  return raw.map(t=>({
    name:String(t?.name||'').trim().slice(0,40),
    price:Math.round(Number(t?.price||0)),
    capacity:Math.floor(Number(t?.capacity||0)),
    sold:Math.max(0,Math.floor(Number(t?.sold||0)))
  })).filter(t=>t.name&&Number.isFinite(t.price)&&t.price>=0&&Number.isInteger(t.capacity)&&t.capacity>=1);
}

function parseLocation(b){
  if(b.lat===undefined&&b.lng===undefined&&!b.location)return undefined;
  const latRaw=b.location?.lat??b.lat,lngRaw=b.location?.lng??b.lng;
  if(latRaw===''||lngRaw===''||latRaw===null||lngRaw===null)return {lat:undefined,lng:undefined};
  const lat=Number(latRaw),lng=Number(lngRaw);
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180)return null;
  return {lat,lng};
}

function parseQuestions(raw){
  if(!Array.isArray(raw))return [];
  return raw.map(q=>({label:String(q?.label||'').trim().slice(0,120),required:Boolean(q?.required)})).filter(q=>q.label).slice(0,5);
}

function parseSeatMap(raw){
  if(!raw||typeof raw!=='object')return {enabled:false,rows:4,cols:8,stageLabel:'MAIN STAGE'};
  const enabled=Boolean(raw.enabled);
  const rows=Math.max(1,Math.min(12,Math.floor(Number(raw.rows)||4)));
  const cols=Math.max(2,Math.min(14,Math.floor(Number(raw.cols)||8)));
  const stageLabel=String(raw.stageLabel||'MAIN STAGE').trim().slice(0,40)||'MAIN STAGE';
  return {enabled,rows,cols,stageLabel};
}

function isEventStaff(event,user){
  return user&&(user.role==='admin'||event.organizer?._id?.equals?.(user._id)||event.organizer?.equals?.(user._id)||(event.scanners||[]).some(s=>(s._id||s).equals(user._id)));
}

function view(e,ratingInfo){
  const tz=e.timeZone||process.env.APP_TIMEZONE||'Asia/Kolkata';
  const fallback=zoneParts(e.startsAt,tz);
  const endParts=e.endsAt?zoneParts(e.endsAt,tz):null;
  const hasLoc=Number.isFinite(e.location?.lat)&&Number.isFinite(e.location?.lng);
  return {
    id:String(e._id),
    slug:e.slug,
    title:e.title,
    category:e.category,
    date:e.localDate||fallback.date,
    time:e.localTime||fallback.time,
    endTime:endParts?endParts.time:'',
    venue:e.venue,
    city:e.city,
    location:hasLoc?{lat:e.location.lat,lng:e.location.lng}:null,
    currency:e.currency||'INR',
    price:e.price,
    capacity:e.capacity,
    sold:e.sold,
    seatMap:{enabled:Boolean(e.seatMap?.enabled),rows:e.seatMap?.rows||4,cols:e.seatMap?.cols||8,stageLabel:e.seatMap?.stageLabel||'MAIN STAGE'},
    tiers:(e.tiers||[]).map(t=>({name:t.name,price:t.price,capacity:t.capacity,sold:t.sold})),
    questions:(e.questions||[]).map(q=>({label:q.label,required:Boolean(q.required)})),
    scanners:(e.scanners||[]).map(s=>({id:String(s._id||s),name:s.name||'',email:s.email||''})),
    seriesId:e.seriesId||'',
    emoji:emojis[e.category]||'✳',
    description:e.description,
    status:e.status,
    rejectionReason:e.rejectionReason||'',
    tags:e.tags||[],
    avgRating:typeof ratingInfo?.avg==='number'?Number(ratingInfo.avg.toFixed(1)):null,
    reviewCount:typeof ratingInfo?.count==='number'?ratingInfo.count:0,
    organizerId:String(e.organizer?._id||e.organizer),
    organizer:e.organizer?.name||'Nexora organizer',
    image:e.image?.url||categoryCovers[e.category]||''
  };
}

function slugify(s){return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90)}

export async function notifyWaitlist(eventId){
  const event=await Event.findById(eventId);
  if(!event||event.status!=='published'||event.sold>=event.capacity)return;
  const waiting=await Waitlist.find({event:event._id,status:'waiting'}).sort({createdAt:1}).limit(5);
  if(!waiting.length)return;
  const userIds=waiting.map(w=>w.user);
  const users=await User.find({_id:{$in:userIds},disabled:false});
  const userMap=new Map(users.map(u=>[String(u._id),u]));
  for(const entry of waiting){
    entry.status='notified';
    entry.notifiedAt=new Date();
    await entry.save();
    const u=userMap.get(String(entry.user));
    if(u)await createNotification(u,'event_update','Spot available!',`A spot opened up for ${event.title}. Reserve before it fills up.`, `/events/${event.slug}`);
  }
}

export async function sweepEvents(){
  const now=new Date();
  const fallbackCutoff=new Date(now.getTime()-2*60*60*1000);
  await Event.updateMany(
    {status:'published',$or:[{endsAt:{$ne:null,$lt:now}},{endsAt:null,startsAt:{$lt:fallbackCutoff}}]},
    {$set:{status:'completed'}}
  );
  const soon=new Date(now.getTime()+24*60*60*1000);
  const upcoming=await Event.find({status:'published',reminderSentAt:null,startsAt:{$gt:now,$lte:soon}}).limit(20);
  for(const ev of upcoming){
    const claimed=await Event.findOneAndUpdate({_id:ev._id,reminderSentAt:null},{$set:{reminderSentAt:now}},{new:true});
    if(!claimed)continue;
    const bookings=await Booking.find({event:ev._id,status:'confirmed'}).populate('attendee');
    const seen=new Set();
    for(const b of bookings){
      if(!b.attendee||seen.has(String(b.attendee._id)))continue;
      seen.add(String(b.attendee._id));
      await createNotification(b.attendee,'event_update','Event reminder',`${ev.title} starts within 24 hours at ${ev.venue}, ${ev.city}.`,'/bookings');
    }
  }
}

router.get('/',optionalAuth,async(req,res)=>{
  const q=String(req.query.q||'').trim(),category=req.query.category;
  const filter={};
  if(req.query.all==='1'&&req.user){
    if(req.user.role==='organizer')filter.$or=[{status:'published'},{organizer:req.user._id},{scanners:req.user._id}];
    else if(req.user.role!=='admin')filter.$or=[{status:'published'},{scanners:req.user._id}];
  }else{
    filter.status='published';
  }
  if(category&&category!=='All events')filter.category=category;
  if(q)filter.$text={$search:q};
  const sort=req.query.sort==='price'?{price:1,startsAt:1}:{startsAt:1};
  const rows=await Event.find(filter).populate('organizer','name').populate('scanners','name email').sort(sort).limit(100);
  const ids=rows.map(r=>r._id);
  const ratings=ids.length
    ?await Review.aggregate([{$match:{event:{$in:ids},status:'visible'}},{$group:{_id:'$event',avg:{$avg:'$rating'},count:{$sum:1}}}])
    :[];
  const ratingMap=new Map(ratings.map(r=>[String(r._id),r]));
  res.json({events:rows.map(e=>view(e,ratingMap.get(String(e._id))))});
});

router.get('/:idOrSlug/seats',optionalAuth,async(req,res)=>{
  const key=String(req.params.idOrSlug||'').trim();
  const query=mongoose.isValidObjectId(key)?{$or:[{_id:key},{slug:key}]}:{slug:key};
  const event=await Event.findOne(query);
  if(!event)return res.status(404).json({error:'Event not found.'});
  const canSeePrivate=isEventStaff(event,req.user);
  if(event.status!=='published'&&!canSeePrivate)return res.status(404).json({error:'Event not found.'});
  const now=new Date();
  await SeatLock.deleteMany({event:event._id,status:'held',expiresAt:{$lte:now}}).catch(()=>{});
  const locks=await SeatLock.find({event:event._id});
  const bookedSeats=locks.filter(l=>l.status==='booked').map(l=>l.seat);
  const heldSeats=locks.filter(l=>l.status==='held'&&l.expiresAt&&l.expiresAt>now).map(l=>({seat:l.seat,expiresAt:l.expiresAt,mine:Boolean(req.user&&l.attendee.equals(req.user._id))}));
  res.json({
    seatMap:{enabled:Boolean(event.seatMap?.enabled),rows:event.seatMap?.rows||4,cols:event.seatMap?.cols||8,stageLabel:event.seatMap?.stageLabel||'MAIN STAGE'},
    bookedSeats,
    heldSeats
  });
});

router.get('/:idOrSlug',optionalAuth,async(req,res)=>{
  const key=String(req.params.idOrSlug||'').trim();
  const query=mongoose.isValidObjectId(key)?{$or:[{_id:key},{slug:key}]}:{slug:key};
  const event=await Event.findOne(query).populate('organizer','name').populate('scanners','name email');
  if(!event)return res.status(404).json({error:'Event not found.'});
  const canSeePrivate=isEventStaff(event,req.user);
  if(event.status!=='published'&&!canSeePrivate)return res.status(404).json({error:'Event not found.'});
  const [rating]=await Review.aggregate([{$match:{event:event._id,status:'visible'}},{$group:{_id:'$event',avg:{$avg:'$rating'},count:{$sum:1}}}]);
  res.json({event:view(event,rating)});
});

router.get('/:id/calendar.ics',async(req,res)=>{
  const key=String(req.params.id||'').trim();
  const query=mongoose.isValidObjectId(key)?{$or:[{_id:key},{slug:key}]}:{slug:key};
  const event=await Event.findOne(query);
  if(!event)return res.status(404).json({error:'Event not found.'});
  const fmt=d=>new Date(d).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const end=event.endsAt||new Date(new Date(event.startsAt).getTime()+2*60*60*1000);
  const escIcs=s=>String(s||'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
  const ics=[
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nexora//Events//EN',
    'BEGIN:VEVENT',
    `UID:${event._id}@nexora`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(event.startsAt)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${escIcs(event.title)}`,
    `LOCATION:${escIcs(`${event.venue}, ${event.city}`)}`,
    `DESCRIPTION:${escIcs(event.description)}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
  res.type('text/calendar; charset=utf-8').set('content-disposition',`attachment; filename="${event.slug||'event'}.ics"`).send(ics);
});

router.get('/:id/waitlist',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const [entry,count]=await Promise.all([
    Waitlist.findOne({event:req.params.id,user:req.user._id,status:{$in:['waiting','notified']}}),
    Waitlist.countDocuments({event:req.params.id,status:'waiting'})
  ]);
  res.json({waiting:Boolean(entry),status:entry?.status||'',count});
});

router.post('/:id/waitlist',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findOne({_id:req.params.id,status:'published'});
  if(!event)return res.status(404).json({error:'Event not found.'});
  const quantity=Math.max(1,Math.min(8,Math.floor(Number((req.body||{}).quantity)||1)));
  const tierName=String((req.body||{}).tierName||'').trim();
  const entry=await Waitlist.findOneAndUpdate(
    {event:event._id,user:req.user._id},
    {$set:{quantity,tierName,status:'waiting',notifiedAt:null}},
    {upsert:true,new:true}
  );
  const count=await Waitlist.countDocuments({event:event._id,status:'waiting'});
  res.status(201).json({waiting:true,status:entry.status,count});
});

router.delete('/:id/waitlist',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  await Waitlist.deleteOne({event:req.params.id,user:req.user._id});
  const count=await Waitlist.countDocuments({event:req.params.id,status:'waiting'});
  res.json({waiting:false,count});
});

router.post('/:id/save',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  const saved=(req.user.savedEvents||[]).some(id=>id.equals(event._id));
  const update=saved?{$pull:{savedEvents:event._id}}:{$addToSet:{savedEvents:event._id}};
  const updated=await User.findByIdAndUpdate(req.user._id,update,{new:true});
  res.json({saved:!saved,savedEvents:(updated.savedEvents||[]).map(String)});
});

router.get('/:id/reviews',async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const reviews=await Review.find({event:req.params.id,status:'visible'}).populate('attendee','name avatarUrl').sort({createdAt:-1}).limit(100);
  res.json({reviews:reviews.map(r=>({id:r.id,rating:r.rating,comment:r.comment,createdAt:r.createdAt,attendee:r.attendee}))});
});

router.get('/:id/questions',async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const rows=await EventQuestion.find({event:req.params.id}).populate('author','name').populate('answeredBy','name').sort({pinned:-1,createdAt:-1}).limit(100);
  res.json({questions:rows.map(q=>({id:String(q._id),question:q.question,answer:q.answer,pinned:q.pinned,author:q.author?.name||'Member',answeredBy:q.answeredBy?.name||'',answeredAt:q.answeredAt,createdAt:q.createdAt}))});
});

router.post('/:id/questions',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findOne({_id:req.params.id,status:'published'});
  if(!event)return res.status(404).json({error:'Event not found.'});
  const text=String((req.body||{}).question||'').trim();
  if(text.length<3||text.length>500)return res.status(400).json({error:'Question must be between 3 and 500 characters.'});
  const created=await EventQuestion.create({event:event._id,author:req.user._id,question:text});
  res.status(201).json({question:{id:String(created._id),question:created.question,answer:'',pinned:false,author:req.user.name,createdAt:created.createdAt}});
});

router.patch('/:id/questions/:qid',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id)||!mongoose.isValidObjectId(req.params.qid))return res.status(404).json({error:'Question not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(req.user.role!=='admin'&&!event.organizer.equals(req.user._id))return res.status(403).json({error:'Only the event organizer can answer questions.'});
  const q=await EventQuestion.findOne({_id:req.params.qid,event:event._id});
  if(!q)return res.status(404).json({error:'Question not found.'});
  const b=req.body||{};
  if(b.answer!==undefined){
    q.answer=String(b.answer).trim().slice(0,1000);
    q.answeredBy=q.answer?req.user._id:null;
    q.answeredAt=q.answer?new Date():null;
  }
  if(b.pinned!==undefined)q.pinned=Boolean(b.pinned);
  await q.save();
  res.json({ok:true,question:{id:String(q._id),question:q.question,answer:q.answer,pinned:q.pinned,answeredAt:q.answeredAt}});
});

router.post('/:id/scanners',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(req.user.role!=='admin'&&!event.organizer.equals(req.user._id))return res.status(403).json({error:'You can only assign door staff for your own events.'});
  const email=String((req.body||{}).email||'').trim().toLowerCase();
  const staff=await User.findOne({email,disabled:false});
  if(!staff)return res.status(404).json({error:'No active Nexora user found with that email.'});
  await Event.findByIdAndUpdate(event._id,{$addToSet:{scanners:staff._id}});
  const updated=await Event.findById(event._id).populate('organizer','name').populate('scanners','name email');
  res.json({event:view(updated)});
});

router.delete('/:id/scanners/:userId',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id)||!mongoose.isValidObjectId(req.params.userId))return res.status(404).json({error:'Not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(req.user.role!=='admin'&&!event.organizer.equals(req.user._id))return res.status(403).json({error:'You can only manage door staff for your own events.'});
  await Event.findByIdAndUpdate(event._id,{$pull:{scanners:req.params.userId}});
  const updated=await Event.findById(event._id).populate('organizer','name').populate('scanners','name email');
  res.json({event:view(updated)});
});

router.get('/:id/attendees',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(!isEventStaff(event,req.user))return res.status(403).json({error:'You can only manage your own event registrations.'});
  const bookings=await Booking.find({event:event._id,status:'confirmed'}).populate('attendee','name email').sort({createdAt:-1});
  const tickets=await Ticket.find({event:event._id});
  res.json({attendees:bookings.map(b=>({bookingId:String(b._id),name:b.attendee?.name||'Deleted attendee',email:b.attendee?.email||'',quantity:b.quantity,tierName:b.tierName||'',seats:b.seats||[],answers:b.answers||[],status:b.status,bookedAt:b.createdAt,tickets:tickets.filter(t=>t.booking.equals(b._id)).map(t=>({code:t.code,seat:t.seat||'',status:t.status,checkedInAt:t.checkedInAt}))}))});
});

router.post('/',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  const b=req.body||{};
  const title=String(b.title||'').trim(),venue=String(b.venue||'').trim(),city=String(b.city||'').trim(),category=String(b.category||'');
  const currency=String(b.currency||'INR').toUpperCase();
  if(!currencies.includes(currency))return res.status(400).json({error:'Choose INR, USD, EUR or GBP currency.'});
  const tiers=parseTiers(b.tiers);
  const seatMap=parseSeatMap(b.seatMap);
  const price=tiers.length?Math.min(...tiers.map(t=>t.price)):Number(b.price);
  const capacity=tiers.length?tiers.reduce((s,t)=>s+t.capacity,0):(seatMap.enabled?(seatMap.rows*seatMap.cols):Number(b.capacity));
  if(title.length<3||title.length>120||venue.length<2||!city||!categories.includes(category)||!Number.isFinite(price)||price<0||!Number.isInteger(capacity)||capacity<1)return res.status(400).json({error:'Check the event name, category, venue, city, price and capacity.'});
  const date=String(b.date||''),time=String(b.time||'10:00'),timeZone=String(b.timeZone||process.env.APP_TIMEZONE||'Asia/Kolkata');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return res.status(400).json({error:'Enter a valid event date and time.'});
  let startsAt,endsAt=null;
  try{startsAt=inZone(date,time,timeZone)}catch{return res.status(400).json({error:'Choose a valid time zone.'})}
  if(Number.isNaN(startsAt.valueOf()))return res.status(400).json({error:'Enter a valid event date and time.'});
  if(b.endTime){
    const endTime=String(b.endTime).trim();
    if(!/^\d{2}:\d{2}$/.test(endTime))return res.status(400).json({error:'Enter a valid end time.'});
    endsAt=inZone(date,endTime,timeZone);
    if(endsAt<=startsAt)return res.status(400).json({error:'End time must be after start time.'});
  }
  const loc=parseLocation(b);
  if(loc===null)return res.status(400).json({error:'Enter valid latitude (-90..90) and longitude (-180..180) coordinates.'});
  const questions=parseQuestions(b.questions);
  const coverUrl=b.imageUrl!==undefined?validCoverUrl(b.imageUrl):(categoryCovers[category]||'');
  if(coverUrl===null)return res.status(400).json({error:'Enter a valid cover image URL.'});
  const status=b.draft?'draft':(req.user.role==='admin'?'published':'pending');
  const repeatWeeks=Math.max(0,Math.min(8,Math.floor(Number(b.repeatWeeks||0))));
  const seriesId=repeatWeeks>0?crypto.randomBytes(6).toString('hex'):'';
  const baseDoc={title,category,description:String(b.description||'').trim(),timeZone,venue,city,location:loc,image:{url:coverUrl||categoryCovers[category]||'',publicId:''},currency,price:Math.round(price),capacity,seatMap,tiers,questions,tags:parseTags(b.tags),organizer:req.user._id,status,seriesId};
  const event=await Event.create({...baseDoc,slug:`${slugify(title)}-${Math.random().toString(36).slice(2,7)}`,startsAt,endsAt,localDate:date,localTime:time});
  for(let w=1;w<=repeatWeeks;w++){
    const nextStart=new Date(startsAt.getTime()+w*7*86400000);
    const nextEnd=endsAt?new Date(endsAt.getTime()+w*7*86400000):null;
    const parts=zoneParts(nextStart,timeZone);
    await Event.create({...baseDoc,slug:`${slugify(title)}-${Math.random().toString(36).slice(2,7)}`,startsAt:nextStart,endsAt:nextEnd,localDate:parts.date,localTime:parts.time});
  }
  publishEvent('events',{eventId:String(event._id)});
  res.status(201).json({event:view(await event.populate('organizer','name'))});
});

router.post('/:id/clone',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const source=await Event.findById(req.params.id);
  if(!source)return res.status(404).json({error:'Event not found.'});
  if(req.user.role!=='admin'&&!source.organizer.equals(req.user._id))return res.status(403).json({error:'You can only clone your own events.'});
  const title=`${source.title} (Copy)`.slice(0,120);
  const clone=await Event.create({
    title,
    slug:`${slugify(title)}-${Math.random().toString(36).slice(2,7)}`,
    category:source.category,
    description:source.description,
    startsAt:source.startsAt,
    endsAt:source.endsAt,
    localDate:source.localDate,
    localTime:source.localTime,
    timeZone:source.timeZone,
    venue:source.venue,
    city:source.city,
    location:source.location,
    image:source.image,
    price:source.price,
    currency:source.currency,
    capacity:source.capacity,
    sold:0,
    seatMap:source.seatMap,
    tiers:(source.tiers||[]).map(t=>({name:t.name,price:t.price,capacity:t.capacity,sold:0})),
    tags:source.tags||[],
    organizer:req.user._id,
    status:'draft'
  });
  res.status(201).json({event:view(await clone.populate('organizer','name'))});
});

router.post('/:id/announce',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(req.user.role!=='admin'&&!event.organizer.equals(req.user._id))return res.status(403).json({error:'You can only send updates for your own events.'});
  const b=req.body||{};
  const title=String(b.title||'Event update').trim().slice(0,140),message=String(b.message||'').trim().slice(0,1000);
  if(message.length<3)return res.status(400).json({error:'Enter an announcement message for attendees.'});
  const bookings=await Booking.find({event:event._id,status:'confirmed'}).populate('attendee');
  const seen=new Set();
  let notified=0;
  for(const booking of bookings){
    if(!booking.attendee||seen.has(String(booking.attendee._id)))continue;
    seen.add(String(booking.attendee._id));
    await createNotification(booking.attendee,'event_update',`${event.title}: ${title}`.slice(0,140),message,`/events/${event.slug}`);
    notified+=1;
  }
  res.json({ok:true,notified});
});

router.patch('/:id',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(req.user.role!=='admin'&&!event.organizer.equals(req.user._id))return res.status(403).json({error:'You can only edit your own events.'});
  const b=req.body||{};
  if(b.action==='submit'){
    if(event.status!=='draft')return res.status(409).json({error:'Only draft events can be submitted for review.'});
    event.status=req.user.role==='admin'?'published':'pending';
  }else if(b.action==='cancel'){
    if(event.sold>0&&!b.forceRefund)return res.status(409).json({error:'Events with active bookings need attendee notice and refund handling before cancellation.'});
    if(event.sold>0&&b.forceRefund){
      const activeBookings=await Booking.find({event:event._id,status:{$in:['confirmed','pending_payment']}});
      const client=paymentClient(await getRazorpayCredentials());
      for(const booking of activeBookings){
        const payment=await Payment.findOne({booking:booking._id,status:'captured'});
        if(payment){
          if(payment.provider==='razorpay'){
            if(!client)throw Object.assign(new Error('Refund service is not configured for captured Razorpay payments.'),{status:503});
            await client.payments.refund(payment.paymentId,{amount:Math.round(payment.amount*100)});
          }
          payment.status='refunded';
          payment.refundedAt=new Date();
          await payment.save();
        }
        booking.status=payment?'refunded':'cancelled';
        booking.cancelledAt=new Date();
        await booking.save();
        await Ticket.updateMany({booking:booking._id},{$set:{status:payment?'refunded':'cancelled'}});
        const attendee=await User.findById(booking.attendee);
        if(attendee)await createNotification(attendee,'event_cancelled','Event cancelled',`${event.title} was cancelled by the organizer${payment?' and your payment was refunded':''}.`,'/transactions');
      }
      event.sold=0;
      if(event.tiers?.length)event.tiers=event.tiers.map(t=>({...t.toObject(),sold:0}));
      await SeatLock.deleteMany({event:event._id});
      await logAudit(req.user._id,'event.bulk_cancel_refund','Event',event._id,{title:event.title,refundedBookings:activeBookings.length});
    }
    event.status='cancelled';
  }else{
    if(b.title!==undefined){const t=String(b.title).trim();if(t.length<3||t.length>120)return res.status(400).json({error:'Event name must be between 3 and 120 characters.'});event.title=t}
    if(b.category!==undefined){const c=String(b.category).trim();if(!categories.includes(c))return res.status(400).json({error:'Choose a valid event category.'});event.category=c}
    if(b.currency!==undefined){const cur=String(b.currency).toUpperCase();if(!currencies.includes(cur))return res.status(400).json({error:'Choose INR, USD, EUR or GBP currency.'});event.currency=cur}
    if(b.description!==undefined)event.description=String(b.description).trim();
    if(b.venue!==undefined){const v=String(b.venue).trim();if(v.length<2)return res.status(400).json({error:'Enter a valid venue.'});event.venue=v}
    if(b.city!==undefined){const city=String(b.city).trim();if(!city)return res.status(400).json({error:'Enter a valid city.'});event.city=city}
    if(b.tags!==undefined)event.tags=parseTags(b.tags);
    if(b.questions!==undefined)event.questions=parseQuestions(b.questions);
    if(b.seatMap!==undefined){
      const nextMap=parseSeatMap(b.seatMap);
      event.seatMap=nextMap;
      if(nextMap.enabled&&!event.tiers?.length){
        const minCap=nextMap.rows*nextMap.cols;
        if(minCap>=event.sold)event.capacity=minCap;
      }
    }
    if(b.imageUrl!==undefined){
      const nextUrl=validCoverUrl(b.imageUrl);
      if(nextUrl===null)return res.status(400).json({error:'Enter a valid cover image URL.'});
      event.image={url:nextUrl||categoryCovers[event.category]||'',publicId:''};
    }
    const loc=parseLocation(b);
    if(loc===null)return res.status(400).json({error:'Enter valid latitude (-90..90) and longitude (-180..180) coordinates.'});
    if(loc!==undefined)event.location=loc;
    if(b.tiers!==undefined){
      const nextTiers=parseTiers(b.tiers);
      if(nextTiers.length){
        const oldByName=new Map((event.tiers||[]).map(t=>[t.name,t.sold]));
        for(const t of nextTiers){
          const sold=oldByName.get(t.name)||0;
          if(t.capacity<sold)return res.status(400).json({error:`Tier "${t.name}" capacity cannot be lower than ${sold} already sold.`});
          t.sold=sold;
        }
        event.tiers=nextTiers;
        event.price=Math.min(...nextTiers.map(t=>t.price));
        event.capacity=nextTiers.reduce((s,t)=>s+t.capacity,0);
      }else{
        event.tiers=[];
      }
    }
    if(!event.tiers?.length){
      if(b.price!==undefined){const p=Number(b.price);if(!Number.isFinite(p)||p<0)return res.status(400).json({error:'Ticket price must be zero or more.'});event.price=Math.round(p)}
      if(b.capacity!==undefined){const n=Number(b.capacity);if(!Number.isInteger(n)||n<event.sold||n<1)return res.status(400).json({error:'Capacity cannot be lower than tickets already sold.'});event.capacity=n}
    }
    if(b.date!==undefined||b.time!==undefined||b.endTime!==undefined){
      const tz=event.timeZone||process.env.APP_TIMEZONE||'Asia/Kolkata';
      const fallback=zoneParts(event.startsAt,tz);
      const date=String(b.date!==undefined?b.date:(event.localDate||fallback.date));
      const time=String(b.time!==undefined?b.time:(event.localTime||fallback.time));
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return res.status(400).json({error:'Enter a valid event date and time.'});
      let startsAt;
      try{startsAt=inZone(date,time,tz)}catch{return res.status(400).json({error:'Choose a valid time zone.'})}
      if(Number.isNaN(startsAt.valueOf()))return res.status(400).json({error:'Enter a valid event date and time.'});
      event.startsAt=startsAt;event.localDate=date;event.localTime=time;
      if(b.endTime!==undefined){
        const endTime=String(b.endTime||'').trim();
        if(!endTime){event.endsAt=null}
        else{
          if(!/^\d{2}:\d{2}$/.test(endTime))return res.status(400).json({error:'Enter a valid end time.'});
          const endsAt=inZone(date,endTime,tz);
          if(endsAt<=startsAt)return res.status(400).json({error:'End time must be after start time.'});
          event.endsAt=endsAt;
        }
      }
    }
    if(event.status==='rejected'&&req.user.role!=='admin'){
      event.status='pending';
      event.rejectionReason='';
    }
  }
  await event.save();
  res.json({event:view(await event.populate('organizer','name'))});
});

router.post('/:id/reviews',authenticate,requireRole('attendee'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findOne({_id:req.params.id,status:'published'});
  if(!event)return res.status(404).json({error:'Event not found.'});
  const booking=await Booking.findOne({event:event._id,attendee:req.user._id,status:'confirmed'});
  if(!booking)return res.status(403).json({error:'Book this event before leaving a review.'});
  const b=req.body||{};
  const rating=Number(b.rating),comment=String(b.comment||'').trim();
  if(!Number.isInteger(rating)||rating<1||rating>5||comment.length>1200)return res.status(400).json({error:'Choose a rating from 1 to 5 and keep your review under 1,200 characters.'});
  const review=await Review.create({event:event._id,attendee:req.user._id,booking:booking._id,rating,comment});
  res.status(201).json({review:{id:review.id,rating:review.rating,comment:review.comment,createdAt:review.createdAt}});
});

router.post('/:id/image',authenticate,requireRole('organizer','admin'),imageUpload.single('image'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Event not found.'});
  const event=await Event.findById(req.params.id);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(req.user.role!=='admin'&&!event.organizer.equals(req.user._id))return res.status(403).json({error:'You can only update your own events.'});
  if(!req.file)return res.status(400).json({error:'Choose an image file.'});
  event.image=await uploadImage(req.file.buffer);
  await event.save();
  res.json({image:event.image});
});

export {view as eventView};
export default router;
