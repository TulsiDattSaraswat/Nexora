import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../server/models/User.js';
import Event from '../server/models/Event.js';

if(!process.env.MONGODB_URI){console.error('Set MONGODB_URI in .env before seeding.');process.exit(1)}
await mongoose.connect(process.env.MONGODB_URI);
const demoPassword=process.env.SEED_DEMO_PASSWORD||'NexoraDemo2026!';
const accounts=[
  {name:'Nexora Admin',email:process.env.SEED_ADMIN_EMAIL||'admin@nexora.demo',role:'admin'},
  {name:'Aarav Mehta',email:'host@nexora.demo',role:'organizer'},
  {name:'Jamie Dawson',email:'attendee@nexora.demo',role:'attendee'}
];
const users={};for(const item of accounts){let user=await User.findOne({email:item.email});if(!user){user=new User({...item,password:demoPassword});await user.save()}users[item.role]=user}
if(await Event.countDocuments()===0){const after=(days,hour)=>{const d=new Date(Date.now()+days*86400000);d.setHours(hour,0,0,0);return d};const rows=[
  {title:'The Sunday Market',slug:'the-sunday-market',category:'Community',startsAt:after(4,10),venue:'Greenwood Courtyard',city:'Bengaluru',price:0,capacity:180,sold:0,description:'A slow Sunday of local makers, fresh flowers, delicious bites and good company.',status:'published'},
  {title:'Designing Tomorrow',slug:'designing-tomorrow',category:'Technology',startsAt:after(10,9),venue:'The Studio Hall',city:'Bengaluru',price:799,capacity:250,sold:0,description:'A full day of ideas, talks and hands-on workshops for people shaping what comes next.',status:'published'},
  {title:'Little Plates, Big Flavours',slug:'little-plates-big-flavours',category:'Food & drink',startsAt:after(16,18),venue:'Olive & Oak',city:'Bengaluru',price:1200,capacity:60,sold:0,description:'Meet the chefs, share a table and explore a five-course seasonal menu.',status:'published'},
  {title:'Sunset Sounds',slug:'sunset-sounds',category:'Music',startsAt:after(20,17),venue:'Lakeside Amphitheatre',city:'Bengaluru',price:499,capacity:400,sold:0,description:'Golden hour, live indie sets and a lakeside picnic with your favourite people.',status:'published'},
  {title:'Clay & Calm Workshop',slug:'clay-calm-workshop',category:'Wellness',startsAt:after(24,11),venue:'Mitti Art House',city:'Bengaluru',price:650,capacity:24,sold:0,description:'A relaxed beginner-friendly ceramics session. All materials and chai included.',status:'published'}
 ];await Event.insertMany(rows.map(e=>({...e,organizer:users.organizer,currency:'INR'})))}
console.log('Nexora sample data is ready. Demo password:',demoPassword);await mongoose.disconnect();
