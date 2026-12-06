import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import {expireHolds} from './routes/bookings.js';
import {sweepEvents} from './routes/events.js';

const port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1';
if(!process.env.MONGODB_URI||!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32||process.env.JWT_SECRET.includes('replace-with')){console.error('Set MONGODB_URI and replace JWT_SECRET with a private value of at least 32 characters before starting Nexora.');process.exit(1)}
try{await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});const expiryTimer=setInterval(()=>{expireHolds().catch(error=>console.error('Booking expiry sweep failed:',error.message));sweepEvents().catch(error=>console.error('Event sweep failed:',error.message))},60*1000);expiryTimer.unref();app.listen(port,host,()=>console.log(`Nexora API and web app listening at http://${host}:${port}`))}catch(error){console.error('Nexora could not connect to MongoDB:',error.message);process.exit(1)}
