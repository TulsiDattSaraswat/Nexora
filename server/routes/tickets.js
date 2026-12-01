import {Router} from 'express';
import QRCode from 'qrcode';
import Ticket from '../models/Ticket.js';
import {authenticate,requireRole} from '../middleware/auth.js';
import {eventView} from './events.js';

const router=Router();
router.get('/:code/qr',authenticate,async(req,res)=>{const ticket=await Ticket.findOne({code:req.params.code}).populate({path:'event',populate:{path:'organizer',select:'name'}}).populate('attendee','name');if(!ticket)return res.status(404).json({error:'Ticket not found.'});if(req.user.role!=='admin'&&!ticket.attendee._id.equals(req.user._id)&&!ticket.event.organizer._id.equals(req.user._id))return res.status(403).json({error:'This ticket is private.'});const svg=await QRCode.toString(ticket.code,{type:'svg',width:190,margin:1,errorCorrectionLevel:'M'});res.type('image/svg+xml').set('cache-control','private, max-age=300').send(svg)});
router.post('/:code/check-in',authenticate,requireRole('organizer','admin'),async(req,res)=>{const ticket=await Ticket.findOne({code:req.params.code}).populate({path:'event',populate:{path:'organizer',select:'name'}}).populate('attendee','name email');if(!ticket)return res.status(404).json({error:'Ticket code not found.'});if(req.user.role!=='admin'&&!ticket.event.organizer._id.equals(req.user._id))return res.status(403).json({error:'Only this event’s organizer can check in its tickets.'});if(ticket.status!=='valid'||ticket.checkedInAt)return res.status(409).json({error:'This ticket has already been checked in.',ticket:{code:ticket.code,status:ticket.status},event:eventView(ticket.event)});ticket.status='used';ticket.checkedInAt=new Date();ticket.checkedInBy=req.user._id;await ticket.save();res.json({ok:true,ticket:{code:ticket.code,status:ticket.status,checkedInAt:ticket.checkedInAt},event:eventView(ticket.event),attendee:{name:ticket.attendee.name,email:ticket.attendee.email}})});
export default router;
