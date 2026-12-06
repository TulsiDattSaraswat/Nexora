import {Router} from 'express';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Event from '../models/Event.js';
import Payment from '../models/Payment.js';
import Ticket from '../models/Ticket.js';
import Waitlist from '../models/Waitlist.js';
import Payout from '../models/Payout.js';
import SeatLock from '../models/SeatLock.js';
import Setting from '../models/Setting.js';
import User from '../models/User.js';
import {authenticate,requireRole} from '../middleware/auth.js';
import {calculateOrderPricing,getRazorpayCredentials,getRuntimeConfig,paymentClient,verifyCheckoutSignature,verifyWebhookSignature} from '../services/payments.js';
import {createNotification} from '../services/notifications.js';
import {logAudit,publishEvent} from '../services/realtime.js';
import {eventView,notifyWaitlist} from './events.js';
import {findValidPromo} from './promos.js';

const router=Router();

router.get('/config',async(_req,res)=>{
  const cfg=await getRuntimeConfig();
  res.json({...cfg,webhookPath:'/api/payments/webhook'});
});

router.post('/quote',async(req,res)=>{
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
  let promo=null;
  if(b.promoCode){
    const check=await findValidPromo(b.promoCode,event._id);
    if(check.error)return res.status(400).json({error:check.error});
    promo=check.promo;
  }
  const cfg=await getRuntimeConfig();
  const pricing=calculateOrderPricing(unitPrice,quantity,promo,cfg.gstRate);
  res.json({unitPrice,quantity,currency:event.currency||'INR',promoCode:promo?.code||'',...pricing});
});

router.patch('/settings',authenticate,requireRole('admin'),async(req,res)=>{
  const b=req.body||{};
  const update={};
  const auditMeta={};
  if(b.gstRate!==undefined){
    const g=Number(b.gstRate);
    if(!Number.isFinite(g)||g<0||g>0.5)return res.status(400).json({error:'GST rate must be between 0% and 50%.'});
    update.gstRate=Number(g.toFixed(4));
    auditMeta.gstRate=update.gstRate;
  }
  if(b.commissionRate!==undefined){
    const c=Number(b.commissionRate);
    if(!Number.isFinite(c)||c<0||c>0.5)return res.status(400).json({error:'Commission rate must be between 0% and 50%.'});
    update.commissionRate=Number(c.toFixed(4));
    auditMeta.commissionRate=update.commissionRate;
  }
  if(b.demoCheckoutEnabled!==undefined){
    update.demoCheckoutEnabled=Boolean(b.demoCheckoutEnabled);
    auditMeta.demoCheckoutEnabled=update.demoCheckoutEnabled;
  }
  if(b.clearRazorpayKeys){
    update.razorpayKeyId='';
    update.razorpayKeySecret='';
    update.razorpayWebhookSecret='';
    auditMeta.razorpayKeys='cleared';
  }else{
    if(b.razorpayKeyId!==undefined){
      update.razorpayKeyId=String(b.razorpayKeyId||'').trim();
      auditMeta.razorpayKeyIdSet=Boolean(update.razorpayKeyId);
    }
    if(b.razorpayKeySecret){
      update.razorpayKeySecret=String(b.razorpayKeySecret).trim();
      auditMeta.razorpayKeySecretUpdated=true;
    }
    if(b.razorpayWebhookSecret!==undefined&&String(b.razorpayWebhookSecret).trim()){
      update.razorpayWebhookSecret=String(b.razorpayWebhookSecret).trim();
      auditMeta.razorpayWebhookSecretUpdated=true;
    }
  }
  await Setting.findOneAndUpdate({key:'platform'},{$set:update},{upsert:true,new:true});
  await logAudit(req.user._id,'payment.settings_update','Setting','platform',auditMeta);
  publishEvent('config',auditMeta);
  const cfg=await getRuntimeConfig();
  res.json({...cfg,webhookPath:'/api/payments/webhook'});
});

router.post('/test-connection',authenticate,requireRole('admin'),async(_req,res)=>{
  const creds=await getRazorpayCredentials();
  const client=paymentClient(creds);
  if(!client)return res.status(503).json({ok:false,error:'Razorpay Key ID and Key Secret are not configured yet.'});
  try{
    await client.orders.all({count:1});
    res.json({ok:true,mode:'razorpay',message:'Connected to Razorpay API successfully.'});
  }catch(error){
    res.status(502).json({ok:false,error:error?.error?.description||error?.message||'Could not verify Razorpay credentials.'});
  }
});

function transactionStatus(booking,payment){
  if(payment?.status==='refunded'||booking.status==='refunded')return 'refunded';
  if(payment?.status==='captured'||booking.status==='confirmed')return booking.total===0?'free':'captured';
  if(payment?.status==='failed'||booking.status==='failed')return 'failed';
  if(booking.status==='expired')return 'expired';
  if(booking.status==='cancelled')return 'cancelled';
  return 'pending_payment';
}

router.get('/transactions',authenticate,async(req,res)=>{
  const requestedScope=String(req.query.scope||'mine');
  const statusFilter=String(req.query.status||'all');
  const q=String(req.query.q||'').trim().toLowerCase();

  let bookingFilter={attendee:req.user._id};
  let scope='mine';
  if(requestedScope==='all'){
    if(req.user.role!=='admin')return res.status(403).json({error:'Only admins can view all platform transactions.'});
    bookingFilter={};
    scope='all';
  }else if(requestedScope==='organizer'){
    if(!['organizer','admin'].includes(req.user.role))return res.status(403).json({error:'Only organizers can view event sales transactions.'});
    const ownEvents=await Event.find({organizer:req.user._id}).select('_id');
    bookingFilter={event:{$in:ownEvents.map(e=>e._id)}};
    scope='organizer';
  }

  const rows=await Booking.find(bookingFilter)
    .sort({createdAt:-1})
    .limit(250)
    .populate({path:'event',populate:{path:'organizer',select:'name'}})
    .populate('attendee','name email');
  const bookingIds=rows.map(b=>b._id);
  const payments=bookingIds.length?await Payment.find({booking:{$in:bookingIds}}):[];
  const paymentMap=new Map(payments.map(p=>[String(p.booking),p]));

  const allTransactions=rows.map(b=>{
    const p=paymentMap.get(String(b._id));
    const status=transactionStatus(b,p);
    return {
      id:String(p?._id||b._id),
      bookingId:String(b._id),
      reference:b.reference,
      type:b.total===0?'free_pass':'paid_order',
      amount:b.total,
      subtotal:b.subtotal||b.total,
      discount:b.discount||0,
      tax:b.tax||0,
      unitPrice:b.unitPrice,
      quantity:b.quantity,
      tierName:b.tierName||'',
      promoCode:b.promoCode||'',
      currency:b.currency||'INR',
      bookingStatus:b.status,
      status,
      provider:p?.provider||(b.total===0?'nexora':'razorpay'),
      method:p?.method||'',
      methodDetail:p?.methodDetail||'',
      orderId:p?.orderId||b.paymentOrderId||'',
      paymentId:p?.paymentId||'',
      createdAt:b.createdAt,
      confirmedAt:b.confirmedAt||p?.capturedAt||null,
      refundedAt:p?.refundedAt||b.cancelledAt||null,
      expiresAt:b.expiresAt||null,
      event:b.event?eventView(b.event):null,
      attendee:b.attendee?{id:String(b.attendee._id),name:b.attendee.name,email:b.attendee.email}:null
    };
  });

  const filtered=allTransactions.filter(tx=>{
    if(statusFilter&&statusFilter!=='all'&&tx.status!==statusFilter)return false;
    if(q){
      const hay=`${tx.reference} ${tx.orderId} ${tx.paymentId} ${tx.promoCode} ${tx.tierName} ${tx.event?.title||''} ${tx.attendee?.name||''} ${tx.attendee?.email||''}`.toLowerCase();
      if(!hay.includes(q))return false;
    }
    return true;
  });

  const summary=filtered.reduce((acc,tx)=>{
    acc.totalCount+=1;
    if(tx.status==='captured'){acc.capturedAmount+=tx.amount;acc.totalTax+=(tx.tax||0);acc.paidCount+=1}
    else if(tx.status==='free'){acc.freeCount+=1}
    else if(tx.status==='refunded'){acc.refundedAmount+=tx.amount}
    else if(tx.status==='pending_payment'){acc.pendingAmount+=tx.amount;acc.pendingCount+=1}
    return acc;
  },{totalCount:0,capturedAmount:0,totalTax:0,refundedAmount:0,pendingAmount:0,paidCount:0,freeCount:0,pendingCount:0});

  res.json({scope,transactions:filtered,summary});
});

async function organizerPayoutMetrics(organizerId){
  const cfg=await getRuntimeConfig();
  const commissionRate=Math.max(0,Math.min(0.5,cfg.commissionRate));
  const ownEvents=await Event.find({organizer:organizerId}).select('_id');
  const bookings=await Booking.find({event:{$in:ownEvents.map(e=>e._id)},status:'confirmed'}).select('_id total');
  const bookingIds=bookings.map(b=>b._id);
  const captured=bookingIds.length?await Payment.aggregate([{$match:{booking:{$in:bookingIds},status:'captured'}},{$group:{_id:null,total:{$sum:'$amount'}}}]):[];
  const grossCollected=captured[0]?.total||0;
  const payouts=await Payout.find({organizer:organizerId}).sort({createdAt:-1});
  const claimedGross=payouts.reduce((s,p)=>s+p.grossAmount,0);
  const availableGross=Math.max(0,grossCollected-claimedGross);
  const commission=Math.round(availableGross*commissionRate);
  const availableNet=Math.max(0,availableGross-commission);
  return {commissionRate,grossCollected,claimedGross,availableGross,availableNet,payouts};
}

router.get('/payouts',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  const cfg=await getRuntimeConfig();
  if(req.user.role==='admin'&&req.query.scope==='all'){
    const rows=await Payout.find().populate('organizer','name email').sort({createdAt:-1}).limit(200);
    return res.json({
      commissionRate:cfg.commissionRate,
      payouts:rows.map(p=>({id:String(p._id),organizer:p.organizer?{id:String(p.organizer._id),name:p.organizer.name,email:p.organizer.email}:null,grossAmount:p.grossAmount,commission:p.commission,netAmount:p.netAmount,currency:p.currency,status:p.status,reference:p.reference,note:p.note,createdAt:p.createdAt,settledAt:p.settledAt}))
    });
  }
  const metrics=await organizerPayoutMetrics(req.user._id);
  res.json({
    commissionRate:metrics.commissionRate,
    grossCollected:metrics.grossCollected,
    claimedGross:metrics.claimedGross,
    availableGross:metrics.availableGross,
    availableNet:metrics.availableNet,
    payouts:metrics.payouts.map(p=>({id:String(p._id),grossAmount:p.grossAmount,commission:p.commission,netAmount:p.netAmount,currency:p.currency,status:p.status,reference:p.reference,note:p.note,createdAt:p.createdAt,settledAt:p.settledAt}))
  });
});

router.post('/payouts',authenticate,requireRole('organizer','admin'),async(req,res)=>{
  const metrics=await organizerPayoutMetrics(req.user._id);
  if(metrics.availableGross<1)return res.status(409).json({error:'No available captured revenue for payout yet.'});
  const requested=Number((req.body||{}).amount||metrics.availableGross);
  const grossAmount=Math.min(metrics.availableGross,Math.max(1,Math.round(requested)));
  const commission=Math.round(grossAmount*metrics.commissionRate);
  const netAmount=Math.max(0,grossAmount-commission);
  const payout=await Payout.create({
    organizer:req.user._id,
    grossAmount,
    commission,
    netAmount,
    currency:'INR',
    status:'requested',
    note:String((req.body||{}).note||'').trim().slice(0,300)
  });
  await logAudit(req.user._id,'payout.request','Payout',payout._id,{grossAmount,netAmount});
  res.status(201).json({payout:{id:String(payout._id),grossAmount,commission,netAmount,status:payout.status,createdAt:payout.createdAt}});
});

router.patch('/payouts/:id',authenticate,requireRole('admin'),async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Payout not found.'});
  const payout=await Payout.findById(req.params.id).populate('organizer','name email');
  if(!payout)return res.status(404).json({error:'Payout not found.'});
  if(payout.status==='settled')return res.status(409).json({error:'This payout is already settled.'});
  const b=req.body||{};
  payout.status='settled';
  payout.reference=String(b.reference||`SET-${Date.now().toString(36).toUpperCase()}`).slice(0,80);
  if(b.note!==undefined)payout.note=String(b.note).slice(0,300);
  payout.settledBy=req.user._id;
  payout.settledAt=new Date();
  await payout.save();
  await logAudit(req.user._id,'payout.settle','Payout',payout._id,{netAmount:payout.netAmount,reference:payout.reference});
  if(payout.organizer)await createNotification(payout.organizer,'system','Payout settled',`Your payout of ₹${payout.netAmount} (${payout.reference}) has been settled.`,'/transactions');
  publishEvent('payouts',{payoutId:String(payout._id)});
  res.json({ok:true,payout:{id:String(payout._id),status:payout.status,reference:payout.reference,settledAt:payout.settledAt}});
});

router.post('/retry/:bookingId',authenticate,async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.bookingId))return res.status(404).json({error:'Booking not found.'});
  const booking=await Booking.findOne({_id:req.params.bookingId,attendee:req.user._id}).populate('event');
  if(!booking)return res.status(404).json({error:'Booking not found.'});
  if(booking.status!=='pending_payment')return res.status(409).json({error:'This booking is no longer awaiting payment.'});
  if(booking.expiresAt&&booking.expiresAt<=new Date()){
    const expired=await Booking.findOneAndUpdate({_id:booking._id,status:'pending_payment'},{$set:{status:'expired'}},{new:true});
    if(expired){
      await SeatLock.deleteMany({booking:expired._id});
      const evId=expired.event?._id||expired.event;
      if(expired.tierName)await Event.updateOne({_id:evId},{$inc:{sold:-expired.quantity,'tiers.$[tier].sold':-expired.quantity}},{arrayFilters:[{'tier.name':expired.tierName}]});
      else await Event.findByIdAndUpdate(evId,{$inc:{sold:-expired.quantity}});
      await notifyWaitlist(evId).catch(()=>{});
      publishEvent('events',{eventId:String(evId)});
    }
    return res.status(409).json({error:'This reservation hold has expired. Please create a new booking.'});
  }
  const creds=await getRazorpayCredentials();
  const client=paymentClient(creds);
  const cfg=await getRuntimeConfig();
  const demoMode=!client&&cfg.demoCheckoutEnabled;
  if(demoMode){
    const orderId=booking.paymentOrderId||`demo_order_${crypto.randomBytes(6).toString('hex')}`;
    if(!booking.paymentOrderId){booking.paymentOrderId=orderId;await booking.save()}
    return res.json({
      booking:{id:String(booking._id),code:booking.reference,event:booking.event?eventView(booking.event):null},
      demoPayment:{bookingId:String(booking._id),orderId,subtotal:booking.subtotal||booking.total,discount:booking.discount||0,tax:booking.tax||0,amount:booking.total,currency:booking.currency,eventTitle:booking.event?.title||'Nexora Ticket'}
    });
  }
  if(!client||!creds.keyId)return res.status(503).json({error:'Payment provider is not configured.'});
  if(!booking.paymentOrderId){
    const order=await client.orders.create({amount:Math.round(booking.total*100),currency:booking.currency,receipt:String(booking._id).slice(-40),notes:{bookingId:String(booking._id),eventId:String(booking.event?._id||booking.event)}});
    booking.paymentOrderId=order.id;
    await booking.save();
    await Payment.findOneAndUpdate({booking:booking._id},{$setOnInsert:{booking:booking._id,provider:'razorpay',orderId:order.id,amount:booking.total,currency:booking.currency,status:'created'}},{upsert:true});
  }
  res.json({
    booking:{id:String(booking._id),code:booking.reference,event:booking.event?eventView(booking.event):null},
    payment:{orderId:booking.paymentOrderId,amount:Math.round(booking.total*100),currency:booking.currency,keyId:creds.keyId,email:req.user.email,name:req.user.name}
  });
});

async function confirmPaidBooking(booking,paymentId,provider='razorpay',method='',methodDetail=''){
  let updated=await Booking.findOneAndUpdate(
    {_id:booking._id,status:'pending_payment'},
    {$set:{status:'confirmed',confirmedAt:new Date()}},
    {new:true}
  );
  if(!updated&&booking.status==='expired'){
    const reReserved=booking.tierName
      ?await Event.findOneAndUpdate(
        {
          _id:booking.event,
          status:'published',
          $expr:{
            $and:[
              {$gte:[{$subtract:['$capacity','$sold']},booking.quantity]},
              {$gt:[{$size:{$filter:{input:'$tiers',as:'t',cond:{$and:[{$eq:['$$t.name',booking.tierName]},{$gte:[{$subtract:['$$t.capacity','$$t.sold']},booking.quantity]}]}}}},0]}
            ]
          }
        },
        {$inc:{sold:booking.quantity,'tiers.$[tier].sold':booking.quantity}},
        {new:true,arrayFilters:[{'tier.name':booking.tierName}]}
      )
      :await Event.findOneAndUpdate(
        {_id:booking.event,status:'published',$expr:{$gte:[{$subtract:['$capacity','$sold']},booking.quantity]}},
        {$inc:{sold:booking.quantity}},
        {new:true}
      );
    if(reReserved){
      updated=await Booking.findOneAndUpdate(
        {_id:booking._id,status:'expired'},
        {$set:{status:'confirmed',confirmedAt:new Date()}},
        {new:true}
      );
      if(!updated){
        if(booking.tierName)await Event.updateOne({_id:booking.event},{$inc:{sold:-booking.quantity,'tiers.$[tier].sold':-booking.quantity}},{arrayFilters:[{'tier.name':booking.tierName}]});
        else await Event.findByIdAndUpdate(booking.event,{$inc:{sold:-booking.quantity}});
      }
    }else{
      return {confirmed:false,soldOut:true};
    }
  }
  if(!updated)return {confirmed:false,soldOut:false};
  await Payment.findOneAndUpdate(
    {booking:booking._id},
    {$set:{provider,paymentId,method,methodDetail,status:'captured',capturedAt:new Date()}},
    {upsert:true,new:true}
  );
  await Ticket.insertMany(Array.from({length:booking.quantity},(_,i)=>({
    code:`${booking.reference}-${i+1}`,
    seat:booking.seats?.[i]||'',
    booking:booking._id,
    event:booking.event,
    attendee:booking.attendee
  })));
  await SeatLock.updateMany({booking:booking._id},{$set:{status:'booked',expiresAt:null}});
  publishEvent('events',{eventId:String(booking.event)});
  await Waitlist.updateOne({event:booking.event,user:booking.attendee},{$set:{status:'converted'}});
  const user=await User.findById(booking.attendee);
  const ev=await Event.findById(booking.event);
  if(user)await createNotification(user,'booking_confirmed','Booking confirmed',`Your payment for ${ev?.title||'your event'} is confirmed.`,'/transactions');
  return {confirmed:true,soldOut:false};
}

router.post('/demo-complete',authenticate,async(req,res)=>{
  const cfg=await getRuntimeConfig();
  if(!cfg.demoCheckoutEnabled)return res.status(403).json({error:'Demo checkout is disabled.'});
  const body=req.body||{};
  if(!mongoose.isValidObjectId(body.bookingId))return res.status(404).json({error:'Booking not found.'});
  const booking=await Booking.findOne({_id:body.bookingId,attendee:req.user._id});
  if(!booking)return res.status(404).json({error:'Booking not found.'});
  if(booking.status==='confirmed')return res.json({ok:true,booking:{id:String(booking._id),status:'confirmed'}});
  if(booking.status!=='pending_payment')return res.status(409).json({error:'This booking is no longer awaiting payment.'});
  if(body.outcome==='failed'){
    const failed=await Booking.findOneAndUpdate({_id:booking._id,status:'pending_payment'},{$set:{status:'failed'}},{new:true});
    if(failed){
      await SeatLock.deleteMany({booking:failed._id});
      await Payment.findOneAndUpdate({booking:booking._id},{$set:{status:'failed'}});
      if(failed.tierName)await Event.updateOne({_id:failed.event},{$inc:{sold:-failed.quantity,'tiers.$[tier].sold':-failed.quantity}},{arrayFilters:[{'tier.name':failed.tierName}]});
      else await Event.findByIdAndUpdate(failed.event,{$inc:{sold:-failed.quantity}});
      await notifyWaitlist(failed.event).catch(()=>{});
      publishEvent('events',{eventId:String(failed.event)});
    }
    return res.status(402).json({error:'Demo payment was declined.'});
  }
  const paymentId=`demo_pay_${crypto.randomBytes(6).toString('hex')}`;
  const method=String(body.method||'card').slice(0,30);
  const methodDetail=String(body.methodDetail||'Test Card').slice(0,80);
  const outcome=await confirmPaidBooking(booking,paymentId,'demo',method,methodDetail);
  if(outcome.soldOut)return res.status(409).json({error:'Hold expired and no spots remain.'});
  res.json({ok:true,booking:{id:String(booking._id),status:'confirmed'},paymentId,method,methodDetail});
});

router.post('/verify',authenticate,async(req,res)=>{
  const body=req.body||{};
  const {bookingId,razorpay_order_id:orderId,razorpay_payment_id:paymentId,razorpay_signature:signature}=body;
  if(!mongoose.isValidObjectId(bookingId))return res.status(404).json({error:'Booking not found.'});
  const booking=await Booking.findOne({_id:bookingId,attendee:req.user._id});
  if(!booking)return res.status(404).json({error:'Booking not found.'});
  if(booking.status==='confirmed')return res.json({ok:true,booking:{id:String(booking._id),status:booking.status}});
  const creds=await getRazorpayCredentials();
  if(!['pending_payment','expired'].includes(booking.status)||booking.paymentOrderId!==orderId||!verifyCheckoutSignature(orderId,paymentId,signature,creds.keySecret))return res.status(400).json({error:'Payment could not be verified.'});
  const client=paymentClient(creds);
  if(!client)return res.status(503).json({error:'Payment provider is not configured.'});
  const payment=await client.payments.fetch(paymentId);
  const expectedAmount=Math.round(booking.total*100);
  if(payment.order_id!==orderId||payment.amount!==expectedAmount||payment.currency!==booking.currency)return res.status(400).json({error:'Payment details do not match this booking.'});
  if(payment.status==='authorized')await client.payments.capture(paymentId,expectedAmount,booking.currency);
  else if(payment.status!=='captured')return res.status(409).json({error:'Payment has not completed.'});
  const outcome=await confirmPaidBooking(booking,paymentId,'razorpay',payment.method||'',payment.card?.last4?`Card •••• ${payment.card.last4}`:(payment.vpa||payment.bank||payment.wallet||''));
  if(outcome.soldOut)return res.status(409).json({error:'Your reservation hold expired and no tickets remain. Contact support for a refund.'});
  res.json({ok:true,booking:{id:String(booking._id),status:'confirmed'}});
});

router.post('/webhook',async(req,res)=>{
  if(!Buffer.isBuffer(req.body)&&typeof req.body!=='string')return res.status(400).send('Invalid webhook payload');
  const signature=req.get('x-razorpay-signature');
  const creds=await getRazorpayCredentials();
  if(!verifyWebhookSignature(req.body,signature,creds.webhookSecret))return res.status(400).send('Invalid webhook signature');
  let event;
  try{event=JSON.parse(req.body.toString('utf8'))}catch{return res.status(400).send('Invalid JSON payload')}
  const entity=event.payload?.payment?.entity;
  if(entity){
    const payment=await Payment.findOneAndUpdate(
      {orderId:entity.order_id},
      {$set:{paymentId:entity.id,status:entity.status==='captured'?'captured':entity.status==='failed'?'failed':entity.status,rawEvent:event}},
      {new:true}
    );
    if(payment&&entity.status==='captured'){
      const booking=await Booking.findById(payment.booking);
      if(booking&&['pending_payment','expired'].includes(booking.status)){
        await confirmPaidBooking(booking,entity.id);
      }
    }
  }
  res.json({received:true});
});

export default router;
