import Razorpay from 'razorpay';
import crypto from 'node:crypto';

export function paymentClient(){if(!process.env.RAZORPAY_KEY_ID||!process.env.RAZORPAY_KEY_SECRET)return null;return new Razorpay({key_id:process.env.RAZORPAY_KEY_ID,key_secret:process.env.RAZORPAY_KEY_SECRET})}
export function verifyCheckoutSignature(orderId,paymentId,signature){const secret=process.env.RAZORPAY_KEY_SECRET;if(!secret||!orderId||!paymentId||!signature)return false;const expected=crypto.createHmac('sha256',secret).update(`${orderId}|${paymentId}`).digest();let actual;try{actual=Buffer.from(signature,'hex')}catch{return false}return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected)}
export function verifyWebhookSignature(rawBody,signature){const secret=process.env.RAZORPAY_WEBHOOK_SECRET;if(!secret||!signature)return false;const expected=crypto.createHmac('sha256',secret).update(rawBody).digest();let actual;try{actual=Buffer.from(signature,'hex')}catch{return false}return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected)}
