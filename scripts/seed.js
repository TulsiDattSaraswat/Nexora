import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../server/models/User.js';
import Event from '../server/models/Event.js';
import Booking from '../server/models/Booking.js';
import Ticket from '../server/models/Ticket.js';
import Payment from '../server/models/Payment.js';
import Review from '../server/models/Review.js';
import Notification from '../server/models/Notification.js';
import PromoCode from '../server/models/PromoCode.js';
import {inZone} from '../server/routes/events.js';

if(!process.env.MONGODB_URI){console.error('Set MONGODB_URI in .env before seeding.');process.exit(1)}
await mongoose.connect(process.env.MONGODB_URI);
const demoPassword=process.env.SEED_DEMO_PASSWORD||'NexoraDemo2026!';
const accounts=[
  {name:'Nexora Admin',email:process.env.SEED_ADMIN_EMAIL||'admin@nexora.demo',role:'admin'},
  {name:'Aarav Mehta',email:'host@nexora.demo',role:'organizer'},
  {name:'Jamie Dawson',email:'attendee@nexora.demo',role:'attendee'}
];
const users={};for(const item of accounts){let user=await User.findOne({email:item.email});if(!user){user=new User({...item,password:demoPassword});await user.save()}users[item.role]=user}
let seededEvents=[];
if(await Event.countDocuments()===0){
  const tz=process.env.APP_TIMEZONE||'Asia/Kolkata';
  const after=(days,hour)=>{
    const d=new Date(Date.now()+days*86400000);
    const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
    const localTime=`${String(hour).padStart(2,'0')}:00`;
    return {startsAt:inZone(localDate,localTime,tz),localDate,localTime,timeZone:tz};
  };
  const rows=[
    {title:'The Sunday Market',slug:'the-sunday-market',category:'Community',...after(4,10),venue:'Greenwood Courtyard',city:'Bengaluru',location:{lat:12.9716,lng:77.5946},image:{url:'/covers/community-market.jpg',publicId:''},price:0,capacity:180,sold:0,description:'A slow Sunday of local makers, fresh flowers, delicious bites and good company.',status:'published',tags:['markets','local','weekend']},
    {title:'Designing Tomorrow',slug:'designing-tomorrow',category:'Technology',...after(10,9),venue:'The Studio Hall',city:'Bengaluru',location:{lat:12.9784,lng:77.6408},image:{url:'/covers/technology-summit.jpg',publicId:''},price:799,capacity:250,sold:0,tiers:[{name:'General Pass',price:799,capacity:200,sold:0},{name:'VIP Workshop',price:1499,capacity:50,sold:0}],description:'A full day of ideas, talks and hands-on workshops for people shaping what comes next.',status:'published',tags:['design','tech','conference']},
    {title:'Little Plates, Big Flavours',slug:'little-plates-big-flavours',category:'Food & drink',...after(16,18),venue:'Olive & Oak',city:'Bengaluru',location:{lat:12.9611,lng:77.6387},image:{url:'/covers/food-dining.jpg',publicId:''},price:1200,capacity:60,sold:0,description:'Meet the chefs, share a table and explore a five-course seasonal menu.',status:'published',tags:['tasting','dining','chefs']},
    {title:'Sunset Sounds',slug:'sunset-sounds',category:'Music',...after(20,17),venue:'Lakeside Amphitheatre',city:'Bengaluru',location:{lat:12.9279,lng:77.6271},image:{url:'/covers/music-sunset.jpg',publicId:''},price:499,capacity:32,sold:0,seatMap:{enabled:true,rows:4,cols:8,stageLabel:'LAKESIDE STAGE'},description:'Golden hour, live indie sets and a lakeside picnic with your favourite people.',status:'published',tags:['indie','live','outdoor']},
    {title:'Clay & Calm Workshop',slug:'clay-calm-workshop',category:'Wellness',...after(24,11),venue:'Mitti Art House',city:'Bengaluru',location:{lat:12.9352,lng:77.6245},image:{url:'/covers/wellness-clay.jpg',publicId:''},price:650,capacity:24,sold:0,description:'A relaxed beginner-friendly ceramics session. All materials and chai included.',status:'published',tags:['ceramics','mindfulness']}
  ];
  seededEvents=await Event.insertMany(rows.map(e=>({...e,organizer:users.organizer._id,currency:'INR'})));
}else{
  const coverBySlug={
    'the-sunday-market':'/covers/community-market.jpg',
    'designing-tomorrow':'/covers/technology-summit.jpg',
    'little-plates-big-flavours':'/covers/food-dining.jpg',
    'sunset-sounds':'/covers/music-sunset.jpg',
    'clay-calm-workshop':'/covers/wellness-clay.jpg'
  };
  for(const [slug,url] of Object.entries(coverBySlug)){
    await Event.updateOne({slug,$or:[{'image.url':''},{'image.url':{$exists:false}},{image:{$exists:false}}]},{$set:{image:{url,publicId:''}}});
  }
  await Event.updateOne({slug:'sunset-sounds','seatMap.enabled':{$ne:true}},{$set:{capacity:32,seatMap:{enabled:true,rows:4,cols:8,stageLabel:'LAKESIDE STAGE'}}});
  seededEvents=await Event.find().sort({startsAt:1}).limit(5);
}

if(await PromoCode.countDocuments()===0&&users.admin){
  await PromoCode.create({code:'WELCOME10',discountType:'percent',discountValue:10,maxUses:0,active:true,createdBy:users.admin._id});
}

if(await Booking.countDocuments()===0&&seededEvents.length>=3){
  const freeEvent=seededEvents.find(e=>e.price===0)||seededEvents[0];
  const paidEvent=seededEvents.find(e=>e.price>0)||seededEvents[1];
  const thirdEvent=seededEvents[2];

  const b1=await Booking.create({reference:'NX-DEMO1001',attendee:users.attendee._id,event:freeEvent._id,quantity:2,unitPrice:freeEvent.price,total:0,currency:'INR',status:'confirmed',confirmedAt:new Date(Date.now()-2*86400000)});
  await Ticket.insertMany([
    {code:'NX-DEMO1001-1',booking:b1._id,event:freeEvent._id,attendee:users.attendee._id,status:'valid'},
    {code:'NX-DEMO1001-2',booking:b1._id,event:freeEvent._id,attendee:users.attendee._id,status:'valid'}
  ]);
  await Event.findByIdAndUpdate(freeEvent._id,{$inc:{sold:2}});

  const tierName=paidEvent.tiers?.[0]?.name||'';
  const b2=await Booking.create({reference:'NX-DEMO1002',attendee:users.attendee._id,event:paidEvent._id,quantity:2,tierName,unitPrice:paidEvent.price,subtotal:paidEvent.price*2,discount:0,tax:0,total:paidEvent.price*2,currency:'INR',status:'confirmed',paymentOrderId:'order_demo_1002',confirmedAt:new Date(Date.now()-86400000)});
  await Payment.create({booking:b2._id,provider:'demo',orderId:'order_demo_1002',paymentId:'pay_demo_1002',amount:b2.total,currency:'INR',status:'captured',capturedAt:b2.confirmedAt});
  await Ticket.insertMany([
    {code:'NX-DEMO1002-1',booking:b2._id,event:paidEvent._id,attendee:users.attendee._id,status:'valid'},
    {code:'NX-DEMO1002-2',booking:b2._id,event:paidEvent._id,attendee:users.attendee._id,status:'valid'}
  ]);
  if(tierName)await Event.updateOne({_id:paidEvent._id},{$inc:{sold:2,'tiers.$[tier].sold':2}},{arrayFilters:[{'tier.name':tierName}]});
  else await Event.findByIdAndUpdate(paidEvent._id,{$inc:{sold:2}});

  const b3=await Booking.create({reference:'NX-DEMO1003',attendee:users.attendee._id,event:thirdEvent._id,quantity:1,unitPrice:thirdEvent.price,total:thirdEvent.price,currency:'INR',status:'refunded',paymentOrderId:'order_demo_1003',confirmedAt:new Date(Date.now()-4*86400000),cancelledAt:new Date(Date.now()-3*86400000)});
  await Payment.create({booking:b3._id,orderId:'order_demo_1003',paymentId:'pay_demo_1003',amount:b3.total,currency:'INR',status:'refunded',capturedAt:b3.confirmedAt,refundedAt:b3.cancelledAt});
  await Ticket.create({code:'NX-DEMO1003-1',booking:b3._id,event:thirdEvent._id,attendee:users.attendee._id,status:'refunded'});

  await Review.create({event:paidEvent._id,attendee:users.attendee._id,booking:b2._id,rating:5,comment:'Great speaker lineup and smooth digital check-in!'});
  await Notification.create({user:users.attendee._id,type:'booking_confirmed',title:'Booking confirmed',message:`Your reservation for ${paidEvent.title} is confirmed.`,link:'/transactions'});
}
console.log('Nexora sample data is ready. Demo password:',demoPassword);await mongoose.disconnect();
