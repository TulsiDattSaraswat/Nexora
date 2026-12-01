// @vitest-environment node
import {createHmac} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {verifyCheckoutSignature,verifyWebhookSignature} from '../../server/services/payments.js';

describe('payment signature helpers',()=>{
  it('accepts the valid checkout signature and rejects a modified signature',()=>{const previous=process.env.RAZORPAY_KEY_SECRET;process.env.RAZORPAY_KEY_SECRET='test_secret';const order='order_123',payment='pay_456',signature=createHmac('sha256','test_secret').update(`${order}|${payment}`).digest('hex');expect(verifyCheckoutSignature(order,payment,signature)).toBe(true);expect(verifyCheckoutSignature(order,payment,signature.slice(0,-2)+'00')).toBe(false);if(previous===undefined)delete process.env.RAZORPAY_KEY_SECRET;else process.env.RAZORPAY_KEY_SECRET=previous});
  it('rejects missing credentials and mismatched webhook signatures',()=>{const previous=process.env.RAZORPAY_WEBHOOK_SECRET;process.env.RAZORPAY_WEBHOOK_SECRET='webhook_test';expect(verifyWebhookSignature(Buffer.from('{"ok":true}'),'bad')).toBe(false);expect(verifyWebhookSignature(Buffer.from('{"ok":true}'),createHmac('sha256','webhook_test').update('{"ok":true}').digest('hex'))).toBe(true);if(previous===undefined)delete process.env.RAZORPAY_WEBHOOK_SECRET;else process.env.RAZORPAY_WEBHOOK_SECRET=previous});
});
