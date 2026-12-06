import Notification from '../models/Notification.js';
import {publishEvent} from './realtime.js';

export async function createNotification(user,type,title,message,link=''){
  await Notification.create({user,type,title,message,link});
  publishEvent('notifications',{userId:String(user._id||user),type,title});
  if(process.env.RESEND_API_KEY&&process.env.MAIL_FROM&&user.email){
    try{await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:`Bearer ${process.env.RESEND_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({from:process.env.MAIL_FROM,to:[user.email],subject:title,html:`<h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p>${link?`<p><a href="${escapeHtml(process.env.APP_URL||'http://localhost:3000')}${escapeHtml(link)}">Open Nexora</a></p>`:''}`})})}catch(error){console.error('Notification email error:',error.message)}
  }
}
function escapeHtml(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
