import Razorpay from 'razorpay';
import crypto from 'node:crypto';
import Setting from '../models/Setting.js';

export function paymentClient(creds=null){
  const keyId=creds?.keyId||process.env.RAZORPAY_KEY_ID;
  const keySecret=creds?.keySecret||process.env.RAZORPAY_KEY_SECRET;
  if(!keyId||!keySecret)return null;
  return new Razorpay({key_id:keyId,key_secret:keySecret});
}

export async function getRazorpayCredentials(){
  let setting=null;
  try{setting=await Setting.findOne({key:'platform'}).select('+razorpayKeySecret +razorpayWebhookSecret').lean()}catch{}
  const keyId=setting?.razorpayKeyId||process.env.RAZORPAY_KEY_ID||'';
  const keySecret=setting?.razorpayKeySecret||process.env.RAZORPAY_KEY_SECRET||'';
  const webhookSecret=setting?.razorpayWebhookSecret||process.env.RAZORPAY_WEBHOOK_SECRET||'';
  return {keyId,keySecret,webhookSecret,setting};
}

export function isDemoCheckoutEnabled(setting=null,razorpayReady=Boolean(paymentClient())){
  const enabled=setting?.demoCheckoutEnabled!==null&&setting?.demoCheckoutEnabled!==undefined
    ?Boolean(setting.demoCheckoutEnabled)
    :process.env.ENABLE_DEMO_CHECKOUT==='true';
  return enabled&&!razorpayReady;
}

export async function getRuntimeConfig(){
  const {keyId,keySecret,webhookSecret,setting}=await getRazorpayCredentials();
  const envGst=Number(process.env.PLATFORM_TAX_RATE||0);
  const envCommission=Number(process.env.PLATFORM_COMMISSION_RATE||0.1);
  const gstRate=setting?.gstRate!==null&&setting?.gstRate!==undefined
    ?setting.gstRate
    :(Number.isFinite(envGst)&&envGst>=0?envGst:0);
  const commissionRate=setting?.commissionRate!==null&&setting?.commissionRate!==undefined
    ?setting.commissionRate
    :(Number.isFinite(envCommission)&&envCommission>=0?envCommission:0.1);
  const razorpayConfigured=Boolean(keyId&&keySecret);
  const webhookConfigured=Boolean(webhookSecret);
  const demoCheckoutEnabled=isDemoCheckoutEnabled(setting,razorpayConfigured);
  const gatewayMode=razorpayConfigured?'razorpay':demoCheckoutEnabled?'demo':'none';
  const razorpayKeyIdMasked=keyId?`${keyId.slice(0,8)}••••${keyId.slice(-4)}`:'';
  return {gstRate,commissionRate,razorpayConfigured,razorpayKeyIdMasked,webhookConfigured,demoCheckoutEnabled,gatewayMode};
}

export function calculateOrderPricing(unitPrice,quantity,promo=null,gstRateOverride=null){
  const subtotal=Math.max(0,Math.round(Number(unitPrice||0)*Number(quantity||1)));
  let discount=0;
  if(promo&&subtotal>0){
    discount=promo.discountType==='percent'
      ?Math.min(subtotal,Math.round((subtotal*promo.discountValue)/100))
      :Math.min(subtotal,Math.round(promo.discountValue));
  }
  const taxable=Math.max(0,subtotal-discount);
  const rawRate=gstRateOverride!==null&&gstRateOverride!==undefined
    ?Number(gstRateOverride)
    :Number(process.env.PLATFORM_TAX_RATE||0);
  const gstRate=Number.isFinite(rawRate)&&rawRate>0?rawRate:0;
  const tax=taxable>0&&gstRate>0?Math.round(taxable*gstRate):0;
  return {subtotal,discount,gstRate,tax,total:taxable+tax};
}

export function verifyCheckoutSignature(orderId,paymentId,signature,secretOverride=null){
  const secret=secretOverride||process.env.RAZORPAY_KEY_SECRET;
  if(!secret||!orderId||!paymentId||!signature)return false;
  const expected=crypto.createHmac('sha256',secret).update(`${orderId}|${paymentId}`).digest();
  let actual;
  try{actual=Buffer.from(signature,'hex')}catch{return false}
  return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
}

export function verifyWebhookSignature(rawBody,signature,secretOverride=null){
  const secret=secretOverride||process.env.RAZORPAY_WEBHOOK_SECRET;
  if(!secret||!signature)return false;
  const expected=crypto.createHmac('sha256',secret).update(rawBody).digest();
  let actual;
  try{actual=Buffer.from(signature,'hex')}catch{return false}
  return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
}
