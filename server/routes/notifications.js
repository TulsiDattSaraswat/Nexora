import {Router} from 'express';
import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import {authenticate} from '../middleware/auth.js';
const router=Router();router.use(authenticate);
router.get('/',async(req,res)=>{const rows=await Notification.find({user:req.user._id}).sort({createdAt:-1}).limit(100);res.json({notifications:rows.map(n=>({id:n.id,type:n.type,title:n.title,message:n.message,link:n.link,readAt:n.readAt,createdAt:n.createdAt}))})});
router.patch('/:id/read',async(req,res)=>{if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Notification not found.'});const item=await Notification.findOneAndUpdate({_id:req.params.id,user:req.user._id},{$set:{readAt:new Date()}},{new:true});if(!item)return res.status(404).json({error:'Notification not found.'});res.json({ok:true})});
router.post('/read-all',async(req,res)=>{await Notification.updateMany({user:req.user._id,readAt:null},{$set:{readAt:new Date()}});res.json({ok:true})});
export default router;
