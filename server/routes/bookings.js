import {Router} from 'express';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Event from '../models/Event.js';
import Ticket from '../models/Ticket.js';
import Payment from '../models/Payment.js';
import PromoCode from '../models/PromoCode.js';
import Waitlist from '../models/Waitlist.js';
import User from '../models/User.js';
import SeatLock from '../models/SeatLock.js';
import {authenticate} from '../middleware/auth.js';
import {calculateOrderPricing,getRazorpayCredentials,getRuntimeConfig,paymentClient} from '../services/payments.js';
import {createNotification} from '../services/notifications.js';
import {publishEvent} from '../services/realtime.js';
import {eventView,notifyWaitlist} from './events.js';
import {findValidPromo} from './promos.js';

const router=Router();

function bookingView(b,event,tickets=[]){
  return {
    id:String(b._id),
    code:b.reference,
    event:event?eventView(event):null,
    quantity:b.quantity,
    tierName:b.tierName||'',
    promoCode:b.promoCode||'',
    seats:b.seats||[],
    answers:b.answers||[],
    unitPrice:b.unitPrice,
    subtotal:b.subtotal||0,
    discount:b.discount||0,
    tax:b.tax||0,
    total:b.total,
    currency:b.currency||event?.currency||'INR',
    status:b.status,
    expiresAt:b.expiresAt||null,
    createdAt:b.createdAt,
    tickets:tickets.map(t=>({id:String(t._id),code:t.code,seat:t.seat||'',status:t.status,checkedInAt:t.checkedInAt}))
  };
}

async function releaseInventory(eventId,quantity,tierName=''){
  if(tierName){
    await Event.updateOne(
      {_id:eventId},
      {$inc:{sold:-quantity,'tiers.$[tier].sold':-quantity}},
      {arrayFilters:[{'tier.name':tierName}]}
    );
  }else{
    await Event.findByIdAndUpdate(eventId,{$inc:{sold:-quantity}});
  }
  await notifyWaitlist(eventId).catch(()=>{});
}

export async function expireHolds(){
  const rows=await Booking.find({status:'pending_payment',expiresAt:{$lte:new Date()}}).limit(100);
  for(const b of rows){
    const expired=await Booking.findOneAndUpdate({_id:b._id,status:'pending_payment'},{$set:{status:'expired'}},{new:true});
    if(expired){
      await SeatLock.deleteMany({booking:expired._id});
      await releaseInventory(expired.event,expired.quantity,expired.tierName);
      publishEvent('events',{eventId:String(expired.event)});
    }
  }
}

router.get('/',authenticate,async(req,res)=>{
  const rows=await Booking.find({attendee:req.user._id}).sort({createdAt:-1}).limit(100).populate('event');
  const ids=rows.map(x=>x._id);
  const tickets=await Ticket.find({booking:{$in:ids}});
  res.json({bookings:rows.map(b=>bookingView(b,b.event,tickets.filter(t=>t.booking.equals(b._id))))});
});

router.post('/:id/cancel',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Booking not found.'});
  const booking=await Booking.findById(req.params.id);
  if(!booking)return res.status(404).json({error:'Booking not found.'});
  if(req.user.role!=='admin'&&!booking.attendee.equals(req.user._id))return res.status(403).json({error:'You can only cancel your own booking.'});
  const event=await Event.findById(booking.event);
  if(!event)return res.status(404).json({error:'Event not found.'});
  if(event.startsAt<=new Date())return res.status(409).json({error:'This event has already started.'});
  const body=req.body||{};
  const validTickets=await Ticket.find({booking:booking._id,status:'valid'}).sort({createdAt:1});
  const requestedCodes=Array.isArray(body.ticketCodes)?body.ticketCodes.map(String):[];
  const requestedCount=body.count?Math.max(1,Math.floor(Number(body.count))):0;

  let targetTickets=[];
  if(requestedCodes.length){
    targetTickets=validTickets.filter(t=>requestedCodes.includes(t.code));
    if(targetTickets.length!==requestedCodes.length)return res.status(400).json({error:'One or more selected tickets are not eligible for cancellation.'});
  }else if(requestedCount>0&&requestedCount<validTickets.length){
    targetTickets=validTickets.slice(0,requestedCount);
  }

  const isPartial=targetTickets.length>0&&targetTickets.length<validTickets.length;
  if(!isPartial){
    const usedTicket=await Ticket.exists({booking:booking._id,status:'used'});
    if(usedTicket)return res.status(409).json({error:'Checked-in tickets cannot be cancelled.'});
  }

  const locked=await Booking.findOneAndUpdate({_id:booking._id,status:'confirmed'},{$set:{status:'cancelling'}},{new:true});
  if(!locked)return res.status(409).json({error:'This booking is no longer eligible for cancellation.'});
  let refunded=false;
  try{
    const cancelQty=isPartial?targetTickets.length:Math.max(1,validTickets.length);
    const payment=await Payment.findOne({booking:booking._id,status:'captured'});
    const activeCount=Math.max(1,validTickets.length);
    const refundAmount=payment?(isPartial?Math.round((locked.total*cancelQty)/activeCount):payment.amount):0;
    if(payment&&refundAmount>0){
      if(payment.provider==='razorpay'){
        const client=paymentClient(await getRazorpayCredentials());
        if(!client)throw Object.assign(new Error('Refund service is not configured.'),{status:503});
        await client.payments.refund(payment.paymentId,{amount:Math.round(refundAmount*100)});
      }
      refunded=true;
      if(!isPartial){
        payment.status='refunded';
        payment.refundedAt=new Date();
      }else{
        payment.amount=Math.max(0,payment.amount-refundAmount);
      }
      await payment.save();
    }
    if(isPartial){
      locked.status='confirmed';
      locked.quantity=Math.max(1,locked.quantity-cancelQty);
      locked.total=Math.max(0,locked.total-refundAmount);
      locked.subtotal=Math.max(0,(locked.subtotal||0)-locked.unitPrice*cancelQty);
      await locked.save();
      await Ticket.updateMany({_id:{$in:targetTickets.map(t=>t._id)}},{$set:{status:payment?'refunded':'cancelled'}});
      const seats=targetTickets.map(t=>t.seat).filter(Boolean);
      if(seats.length)await SeatLock.deleteMany({event:event._id,seat:{$in:seats}});
    }else{
      locked.status=payment?'refunded':'cancelled';
      locked.cancelledAt=new Date();
      await locked.save();
      await Ticket.updateMany({booking:locked._id,status:'valid'},{$set:{status:payment?'refunded':'cancelled'}});
      await SeatLock.deleteMany({booking:locked._id});
    }
    await releaseInventory(event._id,cancelQty,locked.tierName);
    publishEvent('events',{eventId:String(event._id)});
    const attendee=await User.findById(locked.attendee);
    if(attendee)await createNotification(attendee,'event_cancelled',isPartial?'Partial cancellation':'Booking cancelled',`${cancelQty} ticket(s) for ${event.title} were cancelled${payment?' and refunded':''}.`,'/transactions');
    res.json({ok:true,partial:isPartial,remainingQuantity:isPartial?locked.quantity:0,refundAmount,status:locked.status});
  }catch(error){
    if(!refunded){
      locked.status='confirmed';
      await locked.save();
    }
    throw error;
  }
});

router.post('/',authenticate,async(req,res)=>{
  await expireHolds();
  const body=req.body||{};
  const eventId=body.eventId;
  if(!mongoose.isValidObjectId(eventId))return res.status(404).json({error:'Event not found.'});
  let quantity=Math.max(1,Math.min(8,Math.floor(Number(body.quantity)||1)));
  const preview=await Event.findOne({_id:eventId,status:'published'});
  if(!preview)return res.status(409).json({error:'This event is unavailable or does not have enough tickets left.'});

  let selectedSeats=[];
  if(preview.seatMap?.enabled){
    const rawSeats=Array.isArray(body.seats)?[...new Set(body.seats.map(s=>String(s||'').trim().toUpperCase()).filter(Boolean))]:[];
    const maxRow=preview.seatMap.rows||4,maxCol=preview.seatMap.cols||8;
    const validSeat=code=>{
      const m=/^([A-L])(\d{1,2})$/.exec(code);
      if(!m)return false;
      const r=m[1].charCodeAt(0)-64,c=Number(m[2]);
      return r>=1&&r<=maxRow&&c>=1&&c<=maxCol;
    };
    if(!rawSeats.length||rawSeats.length>8||!rawSeats.every(validSeat)){
      return res.status(400).json({error:'Select between 1 and 8 valid seats from the venue seat map.'});
    }
    selectedSeats=rawSeats;
    quantity=selectedSeats.length;
  }

  let selectedTier=null;
  let unitPrice=preview.price;
  if(preview.tiers?.length){
    selectedTier=body.tierName?preview.tiers.find(t=>t.name===body.tierName):preview.tiers[0];
    if(!selectedTier)return res.status(400).json({error:'Selected ticket tier does not exist.'});
    unitPrice=selectedTier.price;
  }

  let promo=null;
  if(body.promoCode){
    const check=await findValidPromo(body.promoCode,preview._id);
    if(check.error)return res.status(400).json({error:check.error});
    promo=check.promo;
  }

  const rawAnswers=Array.isArray(body.answers)?body.answers:[];
  const answerMap=new Map(rawAnswers.map(a=>[String(a?.label||'').trim(),String(a?.value||'').trim().slice(0,400)]));
  const answers=(preview.questions||[]).map(q=>{
    const value=answerMap.get(q.label)||'';
    return {label:q.label,value,required:q.required};
  });
  if(answers.some(a=>a.required&&!a.value))return res.status(400).json({error:'Please answer all required registration questions.'});

  const runtime=await getRuntimeConfig();
  const pricing=calculateOrderPricing(unitPrice,quantity,promo,runtime.gstRate);
  const event=selectedTier
    ?await Event.findOneAndUpdate(
      {
        _id:eventId,
        status:'published',
        $expr:{
          $and:[
            {$gte:[{$subtract:['$capacity','$sold']},quantity]},
            {$gt:[{$size:{$filter:{input:'$tiers',as:'t',cond:{$and:[{$eq:['$$t.name',selectedTier.name]},{$gte:[{$subtract:['$$t.capacity','$$t.sold']},quantity]}]}}}},0]}
          ]
        }
      },
      {$inc:{sold:quantity,'tiers.$[tier].sold':quantity}},
      {new:true,arrayFilters:[{'tier.name':selectedTier.name}]}
    )
    :await Event.findOneAndUpdate(
      {_id:eventId,status:'published',$expr:{$gte:[{$subtract:['$capacity','$sold']},quantity]}},
      {$inc:{sold:quantity}},
      {new:true}
    );
  if(!event)return res.status(409).json({error:'This event is unavailable or does not have enough tickets left.'});

  const isPaid=pricing.total>0;
  const creds=isPaid?await getRazorpayCredentials():null;
  const client=isPaid?paymentClient(creds):null;
  const demoMode=isPaid&&!client&&runtime.demoCheckoutEnabled;
  if(isPaid&&!client&&!demoMode){
    await releaseInventory(event._id,quantity,selectedTier?.name||'');
    return res.status(503).json({error:'Paid checkout is not configured yet. Free reservations are available.',needsPayment:true});
  }

  if(promo){
    const updatedPromo=await PromoCode.findOneAndUpdate(
      {_id:promo._id,active:true,$or:[{maxUses:0},{$expr:{$lt:['$usedCount','$maxUses']}}]},
      {$inc:{usedCount:1}},
      {new:true}
    );
    if(!updatedPromo){
      await releaseInventory(event._id,quantity,selectedTier?.name||'');
      return res.status(409).json({error:'This promo code has just reached its usage limit.'});
    }
  }

  const reference=`NX-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  let booking;
  try{
    booking=await Booking.create({
      reference,
      attendee:req.user._id,
      event:event._id,
      quantity,
      tierName:selectedTier?.name||'',
      promoCode:promo?.code||'',
      seats:selectedSeats,
      answers:answers.map(({label,value})=>({label,value})),
      unitPrice,
      subtotal:pricing.subtotal,
      discount:pricing.discount,
      tax:pricing.tax,
      total:pricing.total,
      currency:event.currency,
      status:isPaid?'pending_payment':'confirmed',
      expiresAt:isPaid?new Date(Date.now()+20*60*1000):null,
      confirmedAt:isPaid?null:new Date()
    });
    if(selectedSeats.length){
      try{
        await SeatLock.insertMany(selectedSeats.map(seat=>({
          event:event._id,
          seat,
          booking:booking._id,
          attendee:req.user._id,
          status:isPaid?'held':'booked',
          expiresAt:isPaid?booking.expiresAt:null
        })));
        publishEvent('events',{eventId:String(event._id)});
      }catch(seatErr){
        if(seatErr?.code===11000||seatErr?.writeErrors){
          throw Object.assign(new Error('One or more selected seats are already reserved or held by another guest.'),{status:409});
        }
        throw seatErr;
      }
    }
    if(isPaid&&demoMode){
      const demoOrderId=`demo_order_${crypto.randomBytes(6).toString('hex')}`;
      booking.paymentOrderId=demoOrderId;
      await booking.save();
      await Payment.create({booking:booking._id,provider:'demo',orderId:demoOrderId,amount:booking.total,currency:booking.currency,status:'created'});
      return res.status(201).json({
        booking:{...bookingView(booking,event),event:eventView(event)},
        demoPayment:{bookingId:String(booking._id),orderId:demoOrderId,subtotal:booking.subtotal,discount:booking.discount,tax:booking.tax,amount:booking.total,currency:booking.currency,eventTitle:event.title}
      });
    }
    if(isPaid){
      const orderAmount=Math.round(booking.total*100);
      const order=await client.orders.create({amount:orderAmount,currency:booking.currency,receipt:String(booking._id).slice(-40),notes:{bookingId:String(booking._id),eventId:String(event._id)}});
      booking.paymentOrderId=order.id;
      await booking.save();
      await Payment.create({booking:booking._id,provider:'razorpay',orderId:order.id,amount:booking.total,currency:booking.currency,status:'created'});
      return res.status(201).json({
        booking:{...bookingView(booking,event),event:eventView(event)},
        payment:{orderId:order.id,amount:order.amount,currency:order.currency,keyId:creds.keyId,email:req.user.email,name:req.user.name}
      });
    }
    const ticketDocs=await Ticket.insertMany(Array.from({length:quantity},(_,i)=>({code:`${reference}-${i+1}`,seat:selectedSeats[i]||'',booking:booking._id,event:event._id,attendee:req.user._id})));
    await Waitlist.updateOne({event:event._id,user:req.user._id},{$set:{status:'converted'}});
    await createNotification(req.user,'booking_confirmed','Booking confirmed',`Your reservation for ${event.title} is confirmed.`,'/bookings');
    res.status(201).json({booking:{...bookingView(booking,event,ticketDocs),event:eventView(event)}});
  }catch(error){
    if(booking){
      await Ticket.deleteMany({booking:booking._id});
      await SeatLock.deleteMany({booking:booking._id});
      booking.status='failed';
      await booking.save();
    }
    await releaseInventory(event._id,quantity,selectedTier?.name||'');
    throw error;
  }
});

export {bookingView};
export default router;
