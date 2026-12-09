import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';

const categories=['Community','Technology','Food & drink','Music','Wellness'];
const currencies=['INR','USD','EUR','GBP'];
const coverPresets=[
  {label:'Auto (match category)',url:''},
  {label:'Community Market',url:'/covers/community-market.jpg'},
  {label:'Technology Summit',url:'/covers/technology-summit.jpg'},
  {label:'Food & Drink Table',url:'/covers/food-dining.jpg'},
  {label:'Sunset Music Stage',url:'/covers/music-sunset.jpg'},
  {label:'Pottery & Wellness',url:'/covers/wellness-clay.jpg'}
];
const categoryCovers={
  'Community':'/covers/community-market.jpg',
  'Technology':'/covers/technology-summit.jpg',
  'Food & drink':'/covers/food-dining.jpg',
  'Music':'/covers/music-sunset.jpg',
  'Wellness':'/covers/wellness-clay.jpg'
};
const money=(n,currency='INR')=>{
  const val=Number(n||0);
  if(val===0)return 'Free';
  try{return new Intl.NumberFormat(currency==='INR'?'en-IN':'en-US',{style:'currency',currency,maximumFractionDigits:0}).format(val)}
  catch{return `${currency} ${val.toLocaleString('en-IN')}`}
};
const date=d=>d?new Date(d+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'Date to be announced';
const dateTime=d=>d?new Date(d).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const initials=s=>(s||'?').split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase();
const escHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const csvCell=v=>{const s=String(v??'');const safe=/^[=+\-@\t\r]/.test(s)?`'${s}`:s;return `"${safe.replace(/"/g,'""')}"`};
function downloadCsv(filename,headers,rows){
  const content=[headers.map(csvCell).join(','),...rows.map(r=>r.map(csvCell).join(','))].join('\n');
  const blob=new Blob([content],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadHtmlDoc(filename,title,bodyHtml){
  const html=`<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:680px;margin:32px auto;padding:0 16px;color:#20251f}h1{font-size:22px}.card{border:1px solid #ddd;border-radius:12px;padding:18px;background:#fafbf8}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee}</style></head><body>${bodyHtml}</body></html>`;
  const blob=new Blob([html],{type:'text/html;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function api(url,options={}){const headers={...(options.headers||{})};if(options.body&&!(options.body instanceof FormData))headers['content-type']='application/json';const response=await fetch('/api'+url,{...options,headers,credentials:'same-origin'});if(!response.ok){let data={};try{data=await response.json()}catch{}throw new Error(data.error||'Request failed.')}if(response.headers.get('content-type')?.includes('application/json'))return response.json();return response}

function parseLocationRoute(){
  const p=window.location.pathname;
  const sp=new URLSearchParams(window.location.search);
  if(p==='/verify-email')return {page:'verify',token:sp.get('token')||''};
  if(p==='/reset-password')return {page:'reset',token:sp.get('token')||''};
  if(p.startsWith('/events/'))return {page:'events',slug:decodeURIComponent(p.slice('/events/'.length))};
  if(p.startsWith('/organizers/'))return {page:'organizerProfile',organizerId:decodeURIComponent(p.slice('/organizers/'.length))};
  if(['/',''].includes(p))return {page:'dashboard'};
  if(['/events','/bookings','/transactions','/organizer','/admin','/checkin'].includes(p))return {page:p.slice(1)};
  return {page:'notfound'};
}

class ErrorBoundary extends React.Component{
  constructor(props){super(props);this.state={error:null}}
  static getDerivedStateFromError(error){return {error}}
  render(){
    if(this.state.error){
      return <div className="error-shell"><div className="panel error-card"><div className="eyebrow">SOMETHING WENT WRONG</div><h1>Nexora hit an unexpected view error</h1><p className="muted">{this.state.error?.message||'Please reload to recover your workspace.'}</p><div className="quick-actions"><button className="primary" onClick={()=>window.location.reload()}>Reload Nexora</button></div></div></div>;
    }
    return this.props.children;
  }
}

export default function App(){return <ErrorBoundary><NexoraApp/></ErrorBoundary>}

function NexoraApp(){
  const initialRoute=useMemo(()=>parseLocationRoute(),[]);
  const [user,setUser]=useState(null),[page,setPage]=useState(initialRoute.page==='verify'||initialRoute.page==='reset'?'events':initialRoute.page),[authScreen,setAuthScreen]=useState(false),[events,setEvents]=useState([]),[bookings,setBookings]=useState([]),[summary,setSummary]=useState(null),[reports,setReports]=useState(null),[members,setMembers]=useState([]),[adminBookings,setAdminBookings]=useState([]),[auditLogs,setAuditLogs]=useState([]),[promos,setPromos]=useState([]),[payoutsData,setPayoutsData]=useState(null),[organizerProfile,setOrganizerProfile]=useState(null),[payConfig,setPayConfig]=useState({gatewayMode:'none',razorpayConfigured:false,webhookConfigured:false,demoCheckoutEnabled:false,gstRate:0,commissionRate:0.1,webhookPath:'/api/payments/webhook'}),[txState,setTxState]=useState({scope:'mine',status:'all',q:'',transactions:[],summary:null}),[loading,setLoading]=useState(true),[modal,setModal]=useState(null),[notice,setNotice]=useState(''),[notifications,setNotifications]=useState([]),[showNotices,setShowNotices]=useState(false),[query,setQuery]=useState(''),[category,setCategory]=useState('All events'),[sort,setSort]=useState('date'),[savedOnly,setSavedOnly]=useState(false),[theme,setTheme]=useState(()=>localStorage.getItem('nexora_theme')||'light'),[resetToken,setResetToken]=useState(initialRoute.page==='reset'?initialRoute.token:'');
  const noticeTimer=useRef(null);
  const noticeWrapRef=useRef(null);
  const flash=useCallback(message=>{
    setNotice(message);
    if(noticeTimer.current)clearTimeout(noticeTimer.current);
    noticeTimer.current=setTimeout(()=>setNotice(''),3500);
  },[]);
  useEffect(()=>()=>{if(noticeTimer.current)clearTimeout(noticeTimer.current)},[]);
  useEffect(()=>{
    if(!showNotices)return;
    const onDocDown=e=>{if(noticeWrapRef.current&&!noticeWrapRef.current.contains(e.target))setShowNotices(false)};
    document.addEventListener('mousedown',onDocDown);
    return()=>document.removeEventListener('mousedown',onDocDown);
  },[showNotices]);
  useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('nexora_theme',theme)},[theme]);

  const navigate=useCallback((nextPage,param='')=>{
    setPage(nextPage);
    setAuthScreen(false);
    const nextUrl=nextPage==='organizerProfile'&&param?`/organizers/${encodeURIComponent(param)}`:param?`/events/${encodeURIComponent(param)}`:nextPage==='dashboard'?'/':`/${nextPage}`;
    if(window.location.pathname!==nextUrl)window.history.pushState({},'',nextUrl);
  },[]);

  const loadPayConfig=useCallback(async()=>{const cfg=await api('/payments/config');setPayConfig(cfg);return cfg},[]);
  const loadEvents=useCallback(async(all=false)=>{const data=await api('/events'+(all?'?all=1':''));setEvents(data.events||[]);return data.events||[]},[]);
  const loadBookings=useCallback(async()=>{const data=await api('/bookings');setBookings(data.bookings||[]);return data.bookings||[]},[]);
  const loadNotices=useCallback(async()=>{const data=await api('/notifications');setNotifications(data.notifications||[])},[]);
  const loadPromos=useCallback(async()=>{const data=await api('/promos');setPromos(data.promos||[])},[]);
  const loadPayouts=useCallback(async(scope='')=>{
    const data=await api('/payments/payouts'+(scope?`?scope=${scope}`:''));
    setPayoutsData(data);
  },[]);
  const loadOrganizerProfile=useCallback(async id=>{
    const data=await api(`/organizers/${encodeURIComponent(id)}`);
    setOrganizerProfile(data);
  },[]);
  const loadTransactions=useCallback(async(opts={})=>{
    const scope=opts.scope??txState.scope;
    const status=opts.status??txState.status;
    const q=opts.q??txState.q;
    const params=new URLSearchParams({scope,status,q});
    const data=await api(`/payments/transactions?${params.toString()}`);
    setTxState(prev=>({...prev,scope:data.scope,status,q,transactions:data.transactions||[],summary:data.summary||null}));
    if(data.scope==='organizer')loadPayouts().catch(()=>{});
    else if(data.scope==='all')loadPayouts('all').catch(()=>{});
  },[txState.scope,txState.status,txState.q,loadPayouts]);
  const loadAdminData=useCallback(async()=>{
    const [s,m,b,r,p,a]=await Promise.all([api('/admin/summary'),api('/admin/users'),api('/admin/bookings'),api('/admin/reports'),api('/promos'),api('/admin/audit-logs')]);
    setSummary(s);setMembers(m.users||[]);setAdminBookings(b.bookings||[]);setReports(r);setPromos(p.promos||[]);setAuditLogs(a.logs||[]);
    loadPayouts('all').catch(()=>{});
  },[loadPayouts]);

  const refresh=useCallback(async()=>{
    loadPayConfig().catch(()=>{});
    if(!user){await loadEvents(false);return}
    const tasks=[loadEvents(true),loadBookings(),loadNotices()];
    if(user.role!=='attendee'&&page==='organizer')tasks.push(loadPromos());
    if(user.role==='admin'&&page==='admin')tasks.push(loadAdminData());
    if(page==='transactions')tasks.push(loadTransactions());
    await Promise.all(tasks);
  },[user,page,loadPayConfig,loadEvents,loadBookings,loadNotices,loadPromos,loadAdminData,loadTransactions]);

  const openEvent=useCallback(async(event,pushSlug=false)=>{
    const [reviewsRes,questionsRes]=await Promise.all([
      api(`/events/${event.id}/reviews`).catch(()=>({reviews:[]})),
      api(`/events/${event.id}/questions`).catch(()=>({questions:[]}))
    ]);
    setModal({type:'event',event,reviews:reviewsRes.reviews||[],questions:questionsRes.questions||[]});
    if(pushSlug&&event.slug&&window.location.pathname!==`/events/${event.slug}`){
      window.history.pushState({},'',`/events/${encodeURIComponent(event.slug)}`);
    }
  },[]);

  const openOrganizer=useCallback(async organizerId=>{
    setModal(null);
    try{
      await loadOrganizerProfile(organizerId);
      navigate('organizerProfile',organizerId);
    }catch(e){flash(e.message)}
  },[loadOrganizerProfile,navigate,flash]);

  useEffect(()=>{
    const onPop=()=>{
      const r=parseLocationRoute();
      if(r.page==='reset')setResetToken(r.token);
      else if(r.page==='organizerProfile'&&r.organizerId)openOrganizer(r.organizerId);
      else if(r.page!=='verify')setPage(r.page);
    };
    window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[openOrganizer]);

  useEffect(()=>{
    (async()=>{
      if(initialRoute.page==='verify'&&initialRoute.token){
        try{
          const res=await api('/auth/verify-email',{method:'POST',body:JSON.stringify({token:initialRoute.token})});
          setUser(res.user);
          flash('Email verified!');
        }catch(e){flash(e.message)}
        window.history.replaceState({},'','/');
      }
      try{
        const r=await api('/session');
        setUser(r.user);
      }catch{
        setUser(null);
      }finally{
        setLoading(false);
      }
      if(initialRoute.slug){
        try{
          const evRes=await api(`/events/${encodeURIComponent(initialRoute.slug)}`);
          if(evRes.event)await openEvent(evRes.event,false);
        }catch{}
      }else if(initialRoute.organizerId){
        loadOrganizerProfile(initialRoute.organizerId).catch(()=>{});
      }
    })();
  },[initialRoute,flash,openEvent,loadOrganizerProfile]);

  useEffect(()=>{refresh().catch(e=>flash(e.message))},[refresh,flash]);

  useEffect(()=>{
    if(!user||typeof EventSource==='undefined')return;
    const es=new EventSource('/api/stream');
    es.addEventListener('events',()=>{loadEvents(true).catch(()=>{})});
    es.addEventListener('notifications',()=>{loadNotices().catch(()=>{})});
    es.addEventListener('checkin',()=>{if(page==='bookings')loadBookings().catch(()=>{})});
    es.addEventListener('payouts',()=>{if(page==='transactions')loadTransactions().catch(()=>{})});
    es.addEventListener('config',()=>{loadPayConfig().catch(()=>{})});
    return()=>es.close();
  },[user,page,loadEvents,loadNotices,loadBookings,loadTransactions,loadPayConfig]);

  const savedSet=useMemo(()=>new Set(user?.savedEvents||[]),[user?.savedEvents]);
  const scannerEvents=useMemo(()=>user?events.filter(e=>(e.scanners||[]).some(s=>s.id===user.id)):[],[events,user]);
  const visibleEvents=useMemo(()=>events.filter(e=>e.status==='published'&&(!savedOnly||savedSet.has(e.id))&&(category==='All events'||e.category===category)&&`${e.title} ${e.venue} ${e.city} ${e.description} ${(e.tags||[]).join(' ')}`.toLowerCase().includes(query.toLowerCase())).sort(sort==='price'?(a,b)=>a.price-b.price:(a,b)=>String(a.date).localeCompare(String(b.date))),[events,category,query,sort,savedOnly,savedSet]);
  const spotlightEvent=useMemo(()=>{
    if(query||category!=='All events'||savedOnly||!visibleEvents.length)return null;
    return [...visibleEvents].sort((a,b)=>(b.sold||0)-(a.sold||0))[0];
  },[visibleEvents,query,category,savedOnly]);
  const showSpotlight=Boolean(spotlightEvent&&visibleEvents.length>1);

  async function authSubmit(form,mode){
    const data=Object.fromEntries(new FormData(form));
    try{
      if(mode==='forgot'){
        const res=await api('/auth/forgot-password',{method:'POST',body:JSON.stringify({email:data.email})});
        flash(res.message);
        return;
      }
      const result=await api(mode==='signup'?'/register':'/login',{method:'POST',body:JSON.stringify(data)});
      setUser(result.user);
      setAuthScreen(false);
      navigate('dashboard');
      flash(mode==='signup'?'Welcome to Nexora!':'Welcome back.');
    }catch(e){flash(e.message)}
  }

  async function submitResetPassword(form){
    const data=Object.fromEntries(new FormData(form));
    try{
      const res=await api('/auth/reset-password',{method:'POST',body:JSON.stringify({token:resetToken,newPassword:data.newPassword})});
      setUser(res.user);
      setResetToken('');
      navigate('dashboard');
      flash('Password reset complete.');
    }catch(e){flash(e.message)}
  }

  async function logout(){await api('/logout',{method:'POST'});setUser(null);setEvents([]);setBookings([]);setSummary(null);setReports(null);setMembers([]);setAdminBookings([]);setAuditLogs([]);setPromos([]);setPayoutsData(null);setTxState({scope:'mine',status:'all',q:'',transactions:[],summary:null});navigate('events')}

  async function reserve(event,quantity=1,tierName='',promoCode='',answers=[],seats=[]){
    if(!user){setModal(null);setAuthScreen(true);flash('Sign in to reserve tickets.');return}
    try{
      const result=await api('/bookings',{method:'POST',body:JSON.stringify({eventId:event.id,quantity,tierName,promoCode,answers,seats})});
      if(result.demoPayment){setModal({type:'demoPayment',demo:result.demoPayment});return}
      if(result.payment){setModal(null);await checkout(result);return}
      setModal(null);
      flash('Reservation confirmed. Your Nexora pass is ready.');
      await refresh();
      navigate('bookings');
    }catch(e){flash(e.message)}
  }

  async function retryPayment(bookingId){
    try{
      const result=await api(`/payments/retry/${bookingId}`,{method:'POST',body:'{}'});
      if(result.demoPayment){setModal({type:'demoPayment',demo:result.demoPayment});return}
      setModal(null);
      await checkout(result);
    }catch(e){flash(e.message);await refresh()}
  }

  async function completeDemoPayment(bookingId,outcome,method='card',methodDetail=''){
    try{
      await api('/payments/demo-complete',{method:'POST',body:JSON.stringify({bookingId,outcome,method,methodDetail})});
      setModal(null);
      flash('Payment successful! Your Nexora pass is ready.');
      await refresh();
      navigate('bookings');
    }catch(e){
      setModal(null);
      flash(e.message);
      await refresh();
    }
  }

  async function checkout(result){try{if(!window.Razorpay)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';script.onload=resolve;script.onerror=reject;document.head.append(script)});const options={key:result.payment.keyId,amount:result.payment.amount,currency:result.payment.currency,name:'Nexora',description:result.booking.event?.title||'Nexora Ticket',order_id:result.payment.orderId,prefill:{name:result.payment.name,email:result.payment.email},theme:{color:'#426a4d'},handler:async response=>{try{await api('/payments/verify',{method:'POST',body:JSON.stringify({...response,bookingId:result.booking.id})});flash('Payment complete. Your ticket is ready.');await refresh();navigate('bookings')}catch(e){flash(e.message)}}};const instance=new window.Razorpay(options);instance.on('payment.failed',r=>flash(r.error?.description||'Payment did not complete.'));instance.open()}catch(e){flash(e.message||'Secure checkout could not load.')}}

  async function cancelBooking(id,ticketCodes=null){
    const msg=ticketCodes?.length?`Cancel ${ticketCodes.length} ticket(s) from this booking?`:'Cancel this booking? Paid tickets will be sent for a full refund.';
    if(!window.confirm(msg))return;
    try{
      await api(`/bookings/${id}/cancel`,{method:'POST',body:JSON.stringify(ticketCodes?{ticketCodes}:{})});
      flash(ticketCodes?.length?'Ticket cancelled.':'Booking cancelled.');
      setModal(null);
      await refresh();
    }catch(e){flash(e.message)}
  }

  async function transferTicket(code,recipientEmail){
    try{
      await api(`/tickets/${encodeURIComponent(code)}/transfer`,{method:'POST',body:JSON.stringify({recipientEmail})});
      flash(`Ticket ${code} transferred to ${recipientEmail}.`);
      setModal(null);
      await refresh();
    }catch(e){flash(e.message);throw e}
  }

  async function toggleSave(eventId){if(!user){setAuthScreen(true);flash('Sign in to save events.');return}try{const result=await api(`/events/${eventId}/save`,{method:'POST',body:'{}'});setUser(u=>u?{...u,savedEvents:result.savedEvents}:u);flash(result.saved?'Saved to your shortlist.':'Removed from saved events.')}catch(e){flash(e.message)}}
  async function toggleFollow(organizerId){if(!user){setAuthScreen(true);flash('Sign in to follow organizers.');return}try{const res=await api(`/organizers/${organizerId}/follow`,{method:'POST',body:'{}'});setOrganizerProfile(p=>p?{...p,organizer:{...p.organizer,isFollowing:res.following,followersCount:res.followersCount}}:p);flash(res.following?'Following organizer!':'Unfollowed organizer.')}catch(e){flash(e.message)}}

  async function createOrUpdate(payload,image,id){
    let savedEvent=null;
    try{
      const result=id?await api(`/events/${id}`,{method:'PATCH',body:JSON.stringify(payload)}):await api('/events',{method:'POST',body:JSON.stringify(payload)});
      savedEvent=result.event;
      if(image?.size){
        const imageData=new FormData();
        imageData.append('image',image);
        await api(`/events/${savedEvent.id}/image`,{method:'POST',body:imageData});
      }
      setModal(null);
      flash(id?'Event updated.':savedEvent.status==='draft'?'Draft saved.':savedEvent.status==='published'?'Event published.':'Event submitted for approval.');
      await loadEvents(true);
    }catch(e){
      if(!id&&savedEvent){
        setModal({type:'eventForm',event:savedEvent});
        await loadEvents(true).catch(()=>{});
      }
      flash(e.message);
    }
  }

  async function submitDraft(event){try{await api(`/events/${event.id}`,{method:'PATCH',body:JSON.stringify({action:'submit'})});flash('Event submitted.');await loadEvents(true)}catch(e){flash(e.message)}}
  async function cloneEvent(event){try{await api(`/events/${event.id}/clone`,{method:'POST',body:'{}'});flash('Draft copy created.');await loadEvents(true)}catch(e){flash(e.message)}}
  async function sendAnnouncement(eventId,form){const data=Object.fromEntries(new FormData(form));try{const res=await api(`/events/${eventId}/announce`,{method:'POST',body:JSON.stringify(data)});setModal(null);flash(`Announcement sent to ${res.notified} attendee(s).`)}catch(e){flash(e.message)}}
  async function addScanner(eventId,email){try{const res=await api(`/events/${eventId}/scanners`,{method:'POST',body:JSON.stringify({email})});setModal(m=>m?{...m,event:res.event}:m);await loadEvents(true);flash('Door staff added.')}catch(e){flash(e.message)}}
  async function removeScanner(eventId,userId){try{const res=await api(`/events/${eventId}/scanners/${userId}`,{method:'DELETE'});setModal(m=>m?{...m,event:res.event}:m);await loadEvents(true);flash('Door staff removed.')}catch(e){flash(e.message)}}

  async function checkinCode(code,eventForModal){
    const result=await api(`/tickets/${encodeURIComponent(code)}/check-in`,{method:'POST',body:'{}'});
    flash(`Checked in ${result.attendee.name}.`);
    await refresh();
    if(eventForModal){
      const updated=await api(`/events/${eventForModal.id}/attendees`);
      setModal({type:'attendees',event:eventForModal,rows:updated.attendees||[]});
    }
    return result;
  }
  async function checkin(form){const code=new FormData(form).get('code');try{return await checkinCode(code)}catch(e){flash(e.message);throw e}}
  async function attendees(event){try{const result=await api(`/events/${event.id}/attendees`);setModal({type:'attendees',event,rows:result.attendees||[]})}catch(e){flash(e.message)}}
  async function setRole(id,role){try{await api(`/admin/users/${id}/role`,{method:'PATCH',body:JSON.stringify({role})});flash('Account role updated.');await loadAdminData()}catch(e){flash(e.message)}}
  async function toggleUserDisabled(id,disabled){try{await api(`/admin/users/${id}/status`,{method:'PATCH',body:JSON.stringify({disabled})});flash(disabled?'Account suspended.':'Account restored.');await loadAdminData()}catch(e){flash(e.message)}}
  async function createPromo(form){const data=Object.fromEntries(new FormData(form));try{await api('/promos',{method:'POST',body:JSON.stringify(data)});form.reset();flash('Promo code created.');await loadPromos()}catch(e){flash(e.message)}}
  async function togglePromo(id,active){try{await api(`/promos/${id}`,{method:'PATCH',body:JSON.stringify({active})});await loadPromos()}catch(e){flash(e.message)}}
  async function requestPayout(){try{await api('/payments/payouts',{method:'POST',body:'{}'});flash('Payout requested!');await loadPayouts()}catch(e){flash(e.message)}}
  async function settlePayout(id){try{await api(`/payments/payouts/${id}`,{method:'PATCH',body:'{}'});flash('Payout marked settled.');await loadPayouts('all');if(page==='admin')loadAdminData().catch(()=>{})}catch(e){flash(e.message)}}

  async function savePaymentSettings(form,extra={}){
    const fd=new FormData(form);
    const gstPercent=Number(fd.get('gstPercent')||0);
    const commissionPercent=Number(fd.get('commissionPercent')||10);
    const demoCheckoutEnabled=fd.get('demoCheckoutEnabled')==='on';
    const payload={gstRate:gstPercent/100,commissionRate:commissionPercent/100,demoCheckoutEnabled,...extra};
    const keyId=String(fd.get('razorpayKeyId')||'').trim();
    const keySecret=String(fd.get('razorpayKeySecret')||'').trim();
    const webhookSecret=String(fd.get('razorpayWebhookSecret')||'').trim();
    if(!extra.clearRazorpayKeys){
      if(keyId)payload.razorpayKeyId=keyId;
      if(keySecret)payload.razorpayKeySecret=keySecret;
      if(webhookSecret)payload.razorpayWebhookSecret=webhookSecret;
    }
    try{
      const cfg=await api('/payments/settings',{method:'PATCH',body:JSON.stringify(payload)});
      setPayConfig(cfg);
      flash(extra.clearRazorpayKeys?'Razorpay keys cleared.':'Payment & gateway settings saved.');
      if(page==='admin')loadAdminData().catch(()=>{});
    }catch(e){flash(e.message)}
  }
  async function testGatewayConnection(){
    try{
      const res=await api('/payments/test-connection',{method:'POST',body:'{}'});
      flash(res.message||'Gateway connected!');
    }catch(e){flash(e.message)}
  }

  async function moderate(event,approved){
    let reason='';
    if(!approved){
      const input=window.prompt('Optional reason for rejection (leave blank for none):','');
      if(input===null)return;
      reason=input;
    }
    try{
      await api(`/admin/events/${event.id}/moderate`,{method:'POST',body:JSON.stringify({approved,reason})});
      flash(approved?'Event approved.':'Event rejected.');
      await loadEvents(true);
      await loadAdminData();
    }catch(e){flash(e.message)}
  }
  async function cancelEvent(event){
    const forceRefund=event.sold>0;
    const msg=forceRefund?`This event has ${event.sold} ticket(s) sold. Cancel event and refund all active bookings?`:'Cancel this event?';
    if(!window.confirm(msg))return;
    try{await api(`/events/${event.id}`,{method:'PATCH',body:JSON.stringify({action:'cancel',forceRefund})});flash('Event cancelled.');await loadEvents(true)}catch(e){flash(e.message)}
  }
  async function markNoticesRead(){try{await api('/notifications/read-all',{method:'POST',body:'{}'});await loadNotices()}catch(e){flash(e.message)}}
  async function openNotification(n){
    if(!n.readAt){await api(`/notifications/${n.id}/read`,{method:'PATCH',body:'{}'}).catch(()=>{});loadNotices().catch(()=>{})}
    setShowNotices(false);
    if(n.link==='/transactions')navigate('transactions');
    else if(n.link==='/bookings')navigate('bookings');
    else if(n.link?.startsWith('/events/')){
      const slug=n.link.slice('/events/'.length);
      try{const res=await api(`/events/${encodeURIComponent(slug)}`);if(res.event)openEvent(res.event,true)}catch{}
    }else if(n.link?.startsWith('/verify-email?token=')){
      const token=new URLSearchParams(n.link.split('?')[1]).get('token');
      try{const res=await api('/auth/verify-email',{method:'POST',body:JSON.stringify({token})});setUser(res.user);flash('Email verified!')}catch(e){flash(e.message)}
    }
  }
  async function saveProfile(form){
    const data=Object.fromEntries(new FormData(form));
    try{const res=await api('/profile',{method:'PATCH',body:JSON.stringify(data)});setUser(res.user);flash('Profile updated.')}catch(e){flash(e.message)}
  }
  async function changePassword(form){
    const data=Object.fromEntries(new FormData(form));
    try{await api('/profile/password',{method:'PATCH',body:JSON.stringify(data)});form.reset();flash('Password changed.')}catch(e){flash(e.message)}
  }
  async function requestVerification(){try{await api('/auth/request-verification',{method:'POST',body:'{}'});flash('Verification link sent to your notifications / email.')}catch(e){flash(e.message)}}

  if(loading)return <div className="loading-screen"><div className="brandmark">N</div><span>Loading Nexora…</span></div>;
  if(resetToken)return <ResetPasswordScreen onSubmit={submitResetPassword} onCancel={()=>{setResetToken('');navigate('events')}} notice={notice}/>;
  if(!user&&authScreen)return <Auth onSubmit={authSubmit} notice={notice} onBack={()=>setAuthScreen(false)}/>;

  const closeModal=()=>{setModal(null);if(window.location.pathname.startsWith('/events/'))window.history.pushState({},'',page==='dashboard'?'/':`/${page}`)};

  if(!user){
    return <div className="public-shell">
      <header className="topbar public-topbar">
        <div className="brand public-brand"><span className="brandmark">N</span><span>Nexora</span></div>
        <div className="top-actions">
          <label className="top-search">⌕ <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search events…"/></label>
          <button className="icon-button" title="Toggle theme" onClick={()=>setTheme(t=>t==='light'?'dark':'light')}>{theme==='light'?'☾':'☀'}</button>
          <button className="primary" onClick={()=>setAuthScreen(true)}>Sign in</button>
        </div>
      </header>
      <main className="page-content public-content">
        {page==='notfound'
          ?<NotFoundPage onBack={()=>navigate('events')}/>
          :page==='organizerProfile'&&organizerProfile
            ?<OrganizerPublicPage data={organizerProfile} onBack={()=>navigate('events')} onFollow={()=>toggleFollow(organizerProfile.organizer.id)} onOpenEvent={e=>openEvent(e,true)}/>
            :<>
              <PageHeading eyebrow="YOUR CITY, IN GOOD COMPANY" title="Discover experiences worth making time for" subtitle="Browse live events publicly. Sign in when you are ready to reserve tickets." action={<button className="secondary" onClick={()=>setAuthScreen(true)}>Sign in / Join →</button>}/>
              {showSpotlight&&<FeaturedSpotlight event={spotlightEvent} onOpen={()=>openEvent(spotlightEvent,true)}/>}
              <div className="filters"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="⌕  Search events, places, tags…"/><select value={category} onChange={e=>setCategory(e.target.value)}><option>All events</option>{categories.map(c=><option key={c}>{c}</option>)}</select><select value={sort} onChange={e=>setSort(e.target.value)}><option value="date">Soonest first</option><option value="price">Price: low to high</option></select></div>
              <div className="event-grid">{visibleEvents.map(e=><EventCard key={e.id} event={e} onClick={()=>openEvent(e,true)}/>)}</div>
              {!visibleEvents.length&&<Empty title="No events found" text="Try another search or category."/>}
            </>}
      </main>
      {modal?.type==='event'&&<Modal onClose={closeModal}><EventDetails event={modal.event} reviews={modal.reviews} questions={modal.questions} payConfig={payConfig} user={null} saved={false} onToggleSave={()=>toggleSave(modal.event.id)} onBook={reserve} onOpenOrganizer={openOrganizer} onFlash={flash}/></Modal>}
      {notice&&<button type="button" className="toast" onClick={()=>setNotice('')} title="Dismiss">{notice} <span>×</span></button>}
    </div>;
  }

  const title={dashboard:'Overview',events:'Discover events',bookings:'My bookings',transactions:'Transactions',checkin:'Door check-in',organizer:'Organizer studio',admin:'Admin overview',organizerProfile:'Organizer profile',notfound:'Page not found'}[page]||'Overview';
  const roleCanManage=user.role!=='attendee';
  const canScan=roleCanManage||scannerEvents.length>0;
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brandmark">N</span><span>Nexora</span></div><div className="navlabel">WORKSPACE</div><nav className="nav"><NavButton active={page==='dashboard'} icon="◫" label="Overview" onClick={()=>navigate('dashboard')}/><NavButton active={page==='events'} icon="✳" label="Discover events" onClick={()=>navigate('events')}/><NavButton active={page==='bookings'} icon="▤" label="My bookings" onClick={()=>navigate('bookings')}/><NavButton active={page==='transactions'} icon="₹" label="Transactions" onClick={()=>navigate('transactions')}/></nav>{canScan&&<><div className="navlabel nav-spacer">MANAGE</div><nav className="nav">{roleCanManage&&<NavButton active={page==='organizer'} icon="＋" label="Organizer studio" onClick={()=>navigate('organizer')}/>}{scannerEvents.length>0&&<NavButton active={page==='checkin'} icon="✓" label="Door check-in" onClick={()=>navigate('checkin')}/>}{user.role==='admin'&&<NavButton active={page==='admin'} icon="◈" label="Admin overview" onClick={()=>navigate('admin')}/>}</nav></>}<div className="sidebar-bottom"><button className="profile profile-btn" onClick={()=>setModal({type:'profile'})} title="Account settings"><Avatar user={user}/><div><strong>{user.name}</strong><small>{user.role} · Settings</small></div></button><button className="signout" onClick={logout}>↪ Sign out</button></div></aside>
   <main className="main"><header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{title}</b></div><div className="top-actions"><label className="top-search">⌕ <input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>e.key==='Enter'&&navigate('events')} placeholder="Search events…"/></label><button className="icon-button" title="Toggle theme" onClick={()=>setTheme(t=>t==='light'?'dark':'light')}>{theme==='light'?'☾':'☀'}</button><div className="notification-wrap" ref={noticeWrapRef}><button className="icon-button" title="Notifications" onClick={()=>setShowNotices(v=>!v)}>♧{notifications.some(n=>!n.readAt)&&<i/>}</button>{showNotices&&<div className="notice-pop"><div className="panel-title"><b>Notifications</b><button className="text-link" onClick={markNoticesRead}>Mark all read</button></div>{notifications.slice(0,8).map(n=><button className={`notice-item ${n.readAt?'':'unread'}`} key={n.id} onClick={()=>openNotification(n)}><b>{n.title}</b><p>{n.message}</p><small>{new Date(n.createdAt).toLocaleDateString()}</small></button>)}{!notifications.length&&<p className="muted">You’re all caught up.</p>}</div>}</div><button className="avatar-btn" onClick={()=>setModal({type:'profile'})} title="Account settings"><Avatar user={user} extraClass="top-avatar"/></button></div></header>
   <section className="page-content">{page==='notfound'&&<NotFoundPage onBack={()=>navigate('dashboard')}/>}{page==='dashboard'&&<Dashboard user={user} events={events} bookings={bookings} savedCount={savedSet.size} onBrowse={()=>navigate('events')} onTransactions={()=>navigate('transactions')} onCreate={()=>setModal({type:'eventForm'})}/>}{page==='events'&&<><PageHeading eyebrow="GOOD THINGS ARE HAPPENING" title="Find your next favorite" subtitle="Discover experiences and people worth making time for." action={roleCanManage&&<button className="primary" onClick={()=>setModal({type:'eventForm'})}>＋ Host an event</button>}/>{showSpotlight&&<FeaturedSpotlight event={spotlightEvent} onOpen={()=>openEvent(spotlightEvent,true)}/>} <div className="filters"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="⌕  Search events, places, tags…"/><select value={category} onChange={e=>setCategory(e.target.value)}><option>All events</option>{categories.map(c=><option key={c}>{c}</option>)}</select><select value={sort} onChange={e=>setSort(e.target.value)}><option value="date">Soonest first</option><option value="price">Price: low to high</option></select><button className={`filter-chip ${savedOnly?'active':''}`} onClick={()=>setSavedOnly(v=>!v)}>♥ Saved ({savedSet.size})</button></div><div className="event-grid">{visibleEvents.map(e=><EventCard key={e.id} event={e} saved={savedSet.has(e.id)} onToggleSave={()=>toggleSave(e.id)} onClick={()=>openEvent(e,true)}/>)}</div>{!visibleEvents.length&&<Empty title="No events found" text="Try another search, category or saved filter."/>}</>}{page==='bookings'&&<BookingsPage bookings={bookings} onTicket={b=>setModal({type:'ticket',booking:b})} onRetry={retryPayment} onCancel={cancelBooking}/>}{page==='transactions'&&<TransactionsPage user={user} state={txState} payoutsData={payoutsData} payConfig={payConfig} onLoad={loadTransactions} onReceipt={tx=>setModal({type:'receipt',tx})} onRetry={retryPayment} onRequestPayout={requestPayout} onSettlePayout={settlePayout}/>}{page==='checkin'&&<DoorCheckinPage events={scannerEvents} onAttendees={attendees} onOpenScanner={()=>setModal({type:'checkin'})}/>}{page==='organizerProfile'&&organizerProfile&&<OrganizerPublicPage data={organizerProfile} onBack={()=>navigate('events')} onFollow={()=>toggleFollow(organizerProfile.organizer.id)} onOpenEvent={e=>openEvent(e,true)}/>}{page==='organizer'&&roleCanManage&&<OrganizerPage events={events.filter(e=>user.role==='admin'||e.organizerId===user.id)} promos={promos} onCreate={()=>setModal({type:'eventForm'})} onEdit={e=>setModal({type:'eventForm',event:e})} onSubmitDraft={submitDraft} onClone={cloneEvent} onAnnounce={e=>setModal({type:'announce',event:e})} onScanners={e=>setModal({type:'scanners',event:e})} onAttendees={attendees} onCheckin={()=>setModal({type:'checkin'})} onCancel={cancelEvent} onCreatePromo={createPromo} onTogglePromo={togglePromo}/>}{page==='admin'&&user.role==='admin'&&<AdminPage summary={summary} reports={reports} events={events} users={members} bookings={adminBookings} promos={promos} payoutsData={payoutsData} auditLogs={auditLogs} payConfig={payConfig} onSavePaySettings={savePaymentSettings} onTestGateway={testGatewayConnection} onModerate={moderate} onRole={setRole} onToggleUser={toggleUserDisabled} onCancelBooking={cancelBooking} onCreatePromo={createPromo} onTogglePromo={togglePromo} onSettlePayout={settlePayout}/>}</section></main>
   {modal&&<Modal onClose={closeModal}>{modal.type==='event'&&<EventDetails event={modal.event} reviews={modal.reviews} questions={modal.questions} payConfig={payConfig} user={user} saved={savedSet.has(modal.event.id)} onToggleSave={()=>toggleSave(modal.event.id)} onBook={reserve} onOpenOrganizer={openOrganizer} onFlash={flash} onReview={async data=>{try{await api(`/events/${modal.event.id}/reviews`,{method:'POST',body:JSON.stringify(data)});flash('Thanks for sharing your review.');const r=await api(`/events/${modal.event.id}/reviews`);setModal(m=>m?{...m,reviews:r.reviews}:m);loadEvents(true).catch(()=>{})}catch(e){flash(e.message);throw e}}} onAskQuestion={async text=>{const r=await api(`/events/${modal.event.id}/questions`,{method:'POST',body:JSON.stringify({question:text})});setModal(m=>m?{...m,questions:[r.question,...(m.questions||[])]}:m);flash('Question posted!')}} onAnswerQuestion={async(qid,payload)=>{await api(`/events/${modal.event.id}/questions/${qid}`,{method:'PATCH',body:JSON.stringify(payload)});const qs=await api(`/events/${modal.event.id}/questions`);setModal(m=>m?{...m,questions:qs.questions}:m);flash('Answer updated.')}}/>}{modal.type==='eventForm'&&<EventForm event={modal.event} onSubmit={createOrUpdate}/>}{modal.type==='ticket'&&<TicketView booking={modal.booking} onTransfer={transferTicket} onPartialCancel={cancelBooking}/>}{modal.type==='receipt'&&<ReceiptView tx={modal.tx}/>}{modal.type==='demoPayment'&&<DemoCheckoutModal demo={modal.demo} payConfig={payConfig} onComplete={completeDemoPayment}/>}{modal.type==='announce'&&<AnnounceModal event={modal.event} onSubmit={f=>sendAnnouncement(modal.event.id,f)}/>}{modal.type==='scanners'&&<ScannersModal event={modal.event} onAdd={email=>addScanner(modal.event.id,email)} onRemove={uid=>removeScanner(modal.event.id,uid)}/>}{modal.type==='checkin'&&<CheckinForm onSubmit={checkin} onCodeSubmit={code=>checkinCode(code)} onFlash={flash}/>}{modal.type==='attendees'&&<AttendeeList event={modal.event} rows={modal.rows} onCheckinCode={async code=>{try{await checkinCode(code,modal.event)}catch(e){flash(e.message)}}}/>}{modal.type==='profile'&&<ProfileModal user={user} onSaveProfile={saveProfile} onChangePassword={changePassword} onRequestVerify={requestVerification}/>}</Modal>}{notice&&<button type="button" className="toast" onClick={()=>setNotice('')} title="Dismiss">{notice} <span>×</span></button>}</div>;
}

function Avatar({user,extraClass=''}){return user?.avatarUrl?<img className={`avatar avatar-img ${extraClass}`} src={user.avatarUrl} alt={user.name}/>:<div className={`avatar ${extraClass}`}>{initials(user?.name)}</div>}
function NavButton({active,icon,label,onClick}){return <button className={active?'active':''} onClick={onClick}><span className="nav-icon">{icon}</span><span>{label}</span></button>}
function PageHeading({eyebrow,title,subtitle,action}){return <div className="welcome"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>}

export function Auth({onSubmit=()=>{},notice='',onBack}){
  const [mode,setMode]=useState('login');
  const signup=mode==='signup',forgot=mode==='forgot';
  return <div className="auth-screen"><section className="auth-hero"><div className="brand"><span className="brandmark">N</span>Nexora</div><div><div className="eyebrow">YOUR CITY, IN GOOD COMPANY</div><h1>Discover. Book. Celebrate.</h1><p>Find your people, discover what’s happening, and bring your next idea to life.</p></div><small>Nexora · Events made memorable</small></section><section className="auth-panel">{onBack&&<button className="text-link back-link" onClick={onBack}>← Back to events</button>}<h2>{forgot?'Reset your password':signup?'Create your account':'Welcome back'}</h2><p>{forgot?'Enter your email and we will send a password reset link.':signup?'Join your local event community.':'Sign in to pick up where you left off.'}</p><div className="auth-tabs"><button className={!signup&&!forgot?'selected':''} onClick={()=>setMode('login')}>Sign in</button><button className={signup?'selected':''} onClick={()=>setMode('signup')}>Create account</button></div><form className="form-stack" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget,mode)}}>{signup&&<label>Your name<input name="name" required minLength="2" autoComplete="name"/></label>}<label>Email address<input type="email" name="email" required autoComplete="email"/></label>{!forgot&&<label>Password<input name="password" type="password" required minLength="10" autoComplete={signup?'new-password':'current-password'}/></label>}<button className="primary wide">{forgot?'Send reset link':signup?'Create account':'Sign in'}</button></form><div className="auth-footer-links">{!forgot?<button type="button" className="text-link" onClick={()=>setMode('forgot')}>Forgot password?</button>:<button type="button" className="text-link" onClick={()=>setMode('login')}>Back to sign in</button>}</div><div className="demo-box"><b>Local demo accounts</b><br/>Attendee: attendee@nexora.demo<br/>Organizer: host@nexora.demo<br/>Admin: admin@nexora.demo<br/>Password: <code>NexoraDemo2026!</code></div>{notice&&<div className="inline-notice">{notice}</div>}</section></div>;
}

function ResetPasswordScreen({onSubmit,onCancel,notice}){
  return <div className="auth-screen"><section className="auth-hero"><div className="brand"><span className="brandmark">N</span>Nexora</div><div><div className="eyebrow">ACCOUNT RECOVERY</div><h1>Choose a new password.</h1><p>Use at least 10 characters to keep your Nexora account secure.</p></div><small>Nexora · Events made memorable</small></section><section className="auth-panel"><h2>Set new password</h2><p>Enter your new password below.</p><form className="form-stack" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}><label>New password<input name="newPassword" type="password" required minLength="10" autoComplete="new-password"/></label><button className="primary wide">Reset password</button></form><button className="text-link back-link" onClick={onCancel}>Cancel</button>{notice&&<div className="inline-notice">{notice}</div>}</section></div>;
}

function Dashboard({user,events,bookings,savedCount,onBrowse,onTransactions,onCreate}){const published=events.filter(e=>e.status==='published');const sold=published.reduce((n,e)=>n+Number(e.sold||0),0);const totalSpent=bookings.filter(b=>b.status==='confirmed').reduce((n,b)=>n+Number(b.total||0),0);return <><PageHeading eyebrow="YOUR NEXORA" title={`Welcome, ${user.name.split(' ')[0]} 👋`} subtitle="Here’s what’s happening in your event community." action={user.role!=='attendee'&&<button className="primary" onClick={onCreate}>＋ Create an event</button>}/><div className="metrics"><Metric label="Published events" value={published.length} note={`${savedCount} saved in shortlist`} icon="✳"/><Metric label="Tickets booked" value={sold.toLocaleString('en-IN')} note="Across live events" icon="▤"/><Metric label="Your bookings" value={bookings.filter(b=>b.status==='confirmed').length} note={`Total paid ${money(totalSpent)}`} icon="♡"/><Metric label="Your account" value={user.role} note={user.emailVerified?'Verified':'Verify in settings'} icon="♙"/></div><div className="dashboard-grid"><div className="panel"><div className="panel-title"><h2>Popular events</h2><button className="text-link" onClick={onBrowse}>Explore all →</button></div><div className="popular-list">{published.slice(0,4).map(e=><div className="popular-event" key={e.id}><div className="popular-thumb" style={e.image?{backgroundImage:`url("${e.image}")`,backgroundSize:'cover',backgroundPosition:'center'}:{}}>{!e.image&&e.emoji}</div><div><b>{e.title}</b><small>{date(e.date)} · {e.venue}</small></div><span className="pill">{money(e.price,e.currency)}</span></div>)}</div></div><div className="panel quick-panel"><div className="panel-title"><h2>Quick start</h2></div><p>{user.role==='attendee'?'Discover local experiences, save favourites, transfer passes and download payment receipts.':user.role==='organizer'?'Create events, manage tiers, promos & door staff, request payouts and scan QR tickets.':'Review event submissions, settle payouts, view audit logs and manage community access.'}</p><div className="quick-actions"><button className="secondary" onClick={onBrowse}>Browse events →</button><button className="secondary" onClick={onTransactions}>View transactions →</button></div></div></div></>}
function Metric({label,value,note,icon}){return <div className="metric"><div className="metric-head">{label}<span className="metric-icon">{icon}</span></div><strong>{value}</strong><small>{note}</small></div>}
function NotFoundPage({onBack}){
  return <div className="panel error-card"><div className="eyebrow">404 · NOT FOUND</div><h2>That page could not be found</h2><p className="muted">The link may be outdated or the page has moved.</p><div className="quick-actions"><button className="primary" onClick={onBack}>Back to events</button></div></div>;
}
function FeaturedSpotlight({event,onOpen}){
  const spotsLeft=Math.max(0,(event.capacity||0)-(event.sold||0));
  const fillPct=event.capacity?Math.min(100,Math.round((event.sold||0)/event.capacity*100)):0;
  return <section className="spotlight-card" onClick={onOpen} tabIndex="0" onKeyDown={e=>e.key==='Enter'&&onOpen()}>
    <div className="spotlight-media" style={event.image?{backgroundImage:`linear-gradient(120deg,#17221933,#17221988),url("${event.image}")`}:{}}>{!event.image&&event.emoji}</div>
    <div className="spotlight-body">
      <div className="spotlight-tags"><span className="pill">★ Spotlight</span><span className="pill muted-badge">{event.category}</span>{fillPct>=75&&spotsLeft>0&&<span className="pill status pending">Filling fast</span>}</div>
      <h2>{event.title}</h2>
      <p className="muted">{event.description}</p>
      <div className="spotlight-meta"><span>◷ {date(event.date)} · {event.time}</span><span>⌖ {event.venue}, {event.city}</span><span>♙ {spotsLeft} spots left</span></div>
      <div className="spotlight-foot"><b>{event.tiers?.length>1?`From ${money(event.price,event.currency)}`:money(event.price,event.currency)}</b><button type="button" className="primary small" onClick={e=>{e.stopPropagation();onOpen()}}>View & reserve →</button></div>
    </div>
  </section>;
}
export function EventCard({event,saved=false,onToggleSave,onClick=()=>{}}){
  const spotsLeft=Math.max(0,(event.capacity||0)-(event.sold||0));
  const fillPct=event.capacity?Math.min(100,Math.round(((event.sold||0)/event.capacity)*100)):0;
  const badge=spotsLeft===0?'Sold out':fillPct>=75?'Selling fast':Number(event.price||0)===0?'Free':'';
  return <article className="event-card" onClick={onClick} tabIndex="0" onKeyDown={e=>e.key==='Enter'&&onClick()}><div className="event-cover" style={event.image?{backgroundImage:`linear-gradient(0deg,#17221966,transparent),url("${event.image}")`}:{}}>{!event.image&&event.emoji}<div className="cover-badges">{badge&&<span className={`card-status-badge ${spotsLeft===0?'soldout':''}`}>{badge}</span>}{event.seatMap?.enabled&&<span className="card-status-badge seat-badge">Seat map</span>}{onToggleSave&&<button type="button" className={`save-pill ${saved?'saved':''}`} aria-label={saved?'Remove saved event':'Save event'} onClick={e=>{e.stopPropagation();onToggleSave()}}>{saved?'♥':'♡'}</button>}<span>{event.category}</span></div></div><div className="event-card-body"><h3>{event.title}</h3><p>◷ {date(event.date)} · {event.time}<br/>⌖ {event.venue}, {event.city}</p><div className="capacity-bar" aria-label={`${fillPct}% booked`}><i style={{width:`${fillPct}%`}}/></div><div className="event-card-foot"><span>{spotsLeft} spots left{event.avgRating?` · ★ ${event.avgRating}`:''}</span><b>{event.tiers?.length>1?`From ${money(event.price,event.currency)}`:money(event.price,event.currency)}</b></div></div></article>;
}

function OrganizerPublicPage({data,onBack,onFollow,onOpenEvent}){
  const {organizer,events}=data;
  return <>
    <button className="text-link back-link" onClick={onBack}>← Back to events</button>
    <div className="panel organizer-hero">
      <div className="organizer-hero-left">
        <Avatar user={organizer} extraClass="org-avatar"/>
        <div>
          <div className="eyebrow">NEXORA ORGANIZER</div>
          <h1>{organizer.name}</h1>
          <p className="muted">{organizer.bio||'Local event creator on Nexora.'}</p>
          <div className="muted">{organizer.followersCount} follower(s){organizer.avgRating?` · ★ ${organizer.avgRating} (${organizer.totalReviews} reviews)`:''}</div>
        </div>
      </div>
      <button className={organizer.isFollowing?'secondary':'primary'} onClick={onFollow}>{organizer.isFollowing?'Following ✓':'＋ Follow'}</button>
    </div>
    <div className="event-grid" style={{marginTop:16}}>{events.map(e=><EventCard key={e.id} event={e} onClick={()=>onOpenEvent(e)}/>)}</div>
    {!events.length&&<Empty title="No upcoming events" text="Follow this organizer to get notified when they publish new events."/>}
  </>;
}

function VenueSeatMap({seatMap,bookedSeats=[],heldSeats=[],selectedSeats=[],onToggleSeat}){
  const rows=seatMap?.rows||4,cols=seatMap?.cols||8;
  const bookedSet=new Set(bookedSeats);
  const heldMap=new Map((heldSeats||[]).map(h=>[h.seat,h]));
  const selectedSet=new Set(selectedSeats);
  const aisleAfter=Math.floor(cols/2);

  return <div className="seatmap-card" aria-label="Interactive venue seat map">
    <div className="seatmap-head">
      <strong>Choose your seats</strong>
      <div className="seatmap-legend">
        <span><i className="seat-dot available"/> Available</span>
        <span><i className="seat-dot selected"/> Selected</span>
        <span><i className="seat-dot held"/> Checkout hold</span>
        <span><i className="seat-dot booked"/> Booked</span>
      </div>
    </div>
    <div className="seat-stage">{seatMap?.stageLabel||'MAIN STAGE'}</div>
    <div className="seat-grid">
      {Array.from({length:rows},(_,rIdx)=>{
        const rowLetter=String.fromCharCode(65+rIdx);
        return <div className="seat-row" key={rowLetter}>
          <span className="seat-row-label">{rowLetter}</span>
          <div className="seat-row-cells">
            {Array.from({length:cols},(__,cIdx)=>{
              const seatCode=`${rowLetter}${cIdx+1}`;
              const isBooked=bookedSet.has(seatCode);
              const holdInfo=heldMap.get(seatCode);
              const isHeld=Boolean(holdInfo)&&!isBooked;
              const isSelected=selectedSet.has(seatCode);
              const minsLeft=holdInfo?.expiresAt?Math.max(1,Math.ceil((new Date(holdInfo.expiresAt)-Date.now())/60000)):0;
              return <React.Fragment key={seatCode}>
                {cIdx===aisleAfter&&<span className="seat-aisle" aria-hidden="true"/>}
                <button
                  type="button"
                  disabled={isBooked||isHeld}
                  className={`seat-btn ${isBooked?'booked':isHeld?'held':isSelected?'selected':''}`}
                  aria-label={`Seat ${seatCode} ${isBooked?'booked':isHeld?'held':isSelected?'selected':'available'}`}
                  title={isBooked?`${seatCode} · Booked`:isHeld?`${seatCode} · Held (${minsLeft}m)`:`${seatCode} · Click to select`}
                  onClick={()=>onToggleSeat(seatCode)}
                >{cIdx+1}</button>
              </React.Fragment>;
            })}
          </div>
          <span className="seat-row-label">{rowLetter}</span>
        </div>;
      })}
    </div>
    <div className="seatmap-foot">
      {selectedSeats.length>0
        ?<span>Selected: <b>{selectedSeats.join(', ')}</b> ({selectedSeats.length}/8 max)</span>
        :<span className="muted">Tap seats to select (up to 8 seats). Unpaid checkouts lock seats for 20 minutes.</span>}
    </div>
  </div>;
}

function EventDetails({event,reviews,questions=[],payConfig,user,saved,onToggleSave,onBook,onReview,onAskQuestion,onAnswerQuestion,onOpenOrganizer,onFlash}){
  const tiers=event.tiers||[];
  const customQuestions=event.questions||[];
  const [tierName,setTierName]=useState(tiers[0]?.name||'');
  const [qty,setQty]=useState(1);
  const [promoInput,setPromoInput]=useState('');
  const [promoQuote,setPromoQuote]=useState(null);
  const [answers,setAnswers]=useState({});
  const [waitlist,setWaitlist]=useState({waiting:false,count:0});
  const [bookingBusy,setBookingBusy]=useState(false);
  const [communityTab,setCommunityTab]=useState('qa');
  const [seatState,setSeatState]=useState({bookedSeats:[],heldSeats:[]});
  const [selectedSeats,setSelectedSeats]=useState([]);
  const seatMapEnabled=Boolean(event.seatMap?.enabled);

  useEffect(()=>{
    setTierName(event.tiers?.[0]?.name||'');
    setPromoQuote(null);
    setPromoInput('');
    setAnswers({});
    setSelectedSeats([]);
    if(user){
      api(`/events/${event.id}/waitlist`).then(setWaitlist).catch(()=>{});
    }
  },[event.id,event.tiers,user]);

  useEffect(()=>{
    if(!seatMapEnabled)return;
    let active=true;
    const loadSeats=()=>api(`/events/${event.id}/seats`).then(data=>{
      if(!active)return;
      setSeatState({bookedSeats:data.bookedSeats||[],heldSeats:data.heldSeats||[]});
      const unavailable=new Set([...(data.bookedSeats||[]),...(data.heldSeats||[]).map(h=>h.seat)]);
      setSelectedSeats(prev=>prev.filter(s=>!unavailable.has(s)));
    }).catch(()=>{});
    loadSeats();
    const timer=setInterval(loadSeats,8000);
    return()=>{active=false;clearInterval(timer)};
  },[event.id,event.sold,seatMapEnabled]);

  const activeTier=tiers.find(t=>t.name===tierName)||tiers[0]||null;
  const unitPrice=activeTier?activeTier.price:event.price;
  const spotsLeft=activeTier?Math.max(0,activeTier.capacity-activeTier.sold):Math.max(0,event.capacity-event.sold);
  const canBook=event.status==='published'&&spotsLeft>0;
  const maxQty=Math.max(1,Math.min(8,spotsLeft));
  const selectedQty=seatMapEnabled?selectedSeats.length:Math.min(qty,maxQty);
  const billingQty=seatMapEnabled?Math.max(0,selectedSeats.length):selectedQty;
  const canManageQ=user&&(user.role==='admin'||user.id===event.organizerId);

  function toggleSeat(code){
    setPromoQuote(null);
    setSelectedSeats(prev=>{
      if(prev.includes(code))return prev.filter(s=>s!==code);
      if(prev.length>=8){onFlash?.('You can select up to 8 seats per booking.');return prev}
      return [...prev,code];
    });
  }

  const gstRate=Number(payConfig?.gstRate||0);
  const liveSubtotal=Math.round(unitPrice*billingQty);
  const liveDiscount=promoQuote?promoQuote.discount:0;
  const liveTaxable=Math.max(0,liveSubtotal-liveDiscount);
  const liveGst=promoQuote?promoQuote.tax:(liveTaxable>0&&gstRate>0?Math.round(liveTaxable*gstRate):0);
  const liveTotal=promoQuote?promoQuote.total:(liveTaxable+liveGst);
  const gstPercent=Math.round(gstRate*1000)/10;

  async function applyPromo(){
    if(!user){onFlash?.('Sign in to apply a promo code.');return}
    if(!promoInput.trim()){setPromoQuote(null);return}
    try{
      const quote=await api('/promos/validate',{method:'POST',body:JSON.stringify({eventId:event.id,code:promoInput,tierName:activeTier?.name||'',quantity:selectedQty})});
      setPromoQuote(quote);
      onFlash?.(`Promo ${quote.code} applied!`);
    }catch(e){
      setPromoQuote(null);
      onFlash?.(e.message);
    }
  }

  async function toggleWaitlist(){
    if(!user){onBook(event,1);return}
    try{
      const res=waitlist.waiting
        ?await api(`/events/${event.id}/waitlist`,{method:'DELETE'})
        :await api(`/events/${event.id}/waitlist`,{method:'POST',body:JSON.stringify({quantity:selectedQty,tierName:activeTier?.name||''})});
      setWaitlist(res);
      onFlash?.(res.waiting?'Joined the waitlist. We will notify you if a spot opens.':'Removed from waitlist.');
    }catch(e){onFlash?.(e.message)}
  }

  function copyShareLink(){
    const url=`${window.location.origin}/events/${event.slug||event.id}`;
    navigator.clipboard?.writeText(url).then(()=>onFlash?.('Event link copied!')).catch(()=>onFlash?.(url));
  }

  const mapQuery=event.location?`${event.location.lat},${event.location.lng}`:`${event.venue}, ${event.city}`;
  const mapLink=event.location
    ?`https://www.openstreetmap.org/?mlat=${event.location.lat}&mlon=${event.location.lng}#map=15/${event.location.lat}/${event.location.lng}`
    :`https://www.openstreetmap.org/search?query=${encodeURIComponent(mapQuery)}`;
  const embedSrc=event.location
    ?`https://www.openstreetmap.org/export/embed.html?bbox=${event.location.lng-0.015}%2C${event.location.lat-0.01}%2C${event.location.lng+0.015}%2C${event.location.lat+0.01}&layer=mapnik&marker=${event.location.lat}%2C${event.location.lng}`
    :'';

  return <>
    <div className="event-cover modal-cover" style={event.image?{backgroundImage:`linear-gradient(0deg,#17221966,transparent),url("${event.image}")`}:{}}>{!event.image&&event.emoji}<div className="cover-badges"><button type="button" className={`save-pill ${saved?'saved':''}`} onClick={onToggleSave}>{saved?'♥ Saved':'♡ Save'}</button><span>{event.category}</span></div></div>
    <h2 className="modal-event-title">{event.title}</h2>
    <p className="event-description">{event.description}</p>
    {(event.tags?.length>0)&&<div className="tag-row">{event.tags.map(t=><span className="pill" key={t}>#{t}</span>)}</div>}
    <p className="detail-lines">◷ {date(event.date)} · {event.time}{event.endTime?` – ${event.endTime}`:''}<br/>⌖ {event.venue}, {event.city} · <a className="inline-link" href={mapLink} target="_blank" rel="noreferrer">View map ↗</a><br/>♙ {spotsLeft} spots left · hosted by <button type="button" className="text-link" onClick={()=>onOpenOrganizer?.(event.organizerId)}>{event.organizer}</button>{event.avgRating?` · ★ ${event.avgRating} (${event.reviewCount})`:''}</p>
    {event.capacity>0&&<div className="availability-row"><div className="capacity-bar"><i style={{width:`${Math.min(100,Math.round((event.sold||0)/event.capacity*100))}%`}}/></div><small className="muted">{event.sold||0} / {event.capacity} booked</small></div>}
    {embedSrc&&<iframe className="map-embed" title="Venue map" src={embedSrc} loading="lazy"/>}
    <div className="event-quick-bar">
      <a className="secondary small" href={`/api/events/${event.id}/calendar.ics`} download>Add to calendar (.ics)</a>
      <button type="button" className="secondary small" onClick={copyShareLink}>Share link</button>
    </div>

    {tiers.length>0&&<div className="tier-picker">{tiers.map(t=><button type="button" key={t.name} className={`tier-chip ${activeTier?.name===t.name?'active':''}`} onClick={()=>{setTierName(t.name);setPromoQuote(null)}}><b>{t.name}</b><span>{money(t.price,event.currency)} · {Math.max(0,t.capacity-t.sold)} left</span></button>)}</div>}
    {canBook&&seatMapEnabled&&<VenueSeatMap seatMap={event.seatMap} bookedSeats={seatState.bookedSeats} heldSeats={seatState.heldSeats} selectedSeats={selectedSeats} onToggleSeat={toggleSeat}/>}

    {canBook&&customQuestions.length>0&&<div className="custom-questions">
      {customQuestions.map(q=><label key={q.label}>{q.label}{q.required?' *':''}<input value={answers[q.label]||''} onChange={e=>setAnswers(a=>({...a,[q.label]:e.target.value}))} placeholder="Your answer"/></label>)}
    </div>}

    {canBook&&unitPrice>0&&billingQty>0&&<div className="promo-row">
      <input value={promoInput} onChange={e=>{setPromoInput(e.target.value);setPromoQuote(null)}} placeholder="Promo code (e.g. WELCOME10)"/>
      <button type="button" className="secondary small" onClick={applyPromo}>Apply</button>
    </div>}
    {canBook&&unitPrice>0&&<div className="price-breakdown">
      <div><span>Base ticket price ({billingQty} × {money(unitPrice,event.currency)})</span><span>{money(liveSubtotal,event.currency)}</span></div>
      {liveDiscount>0&&<div><span>Promo ({promoQuote.code})</span><span>-{money(liveDiscount,event.currency)}</span></div>}
      <div><span>GST ({gstPercent}%)</span><span>{liveGst>0?money(liveGst,event.currency):'₹0'}</span></div>
      <div className="price-breakdown-total"><b>Total payable</b><b>{money(liveTotal,event.currency)}</b></div>
      {payConfig?.gatewayMode&&<small className="muted">Gateway: {payConfig.gatewayMode==='razorpay'?'Razorpay Checkout':payConfig.gatewayMode==='demo'?'Local Test Checkout':'Not configured'}</small>}
    </div>}

    <div className="booking-controls">
      {seatMapEnabled
        ?<div className="seat-summary-label"><small>Seats</small><b>{selectedSeats.length?selectedSeats.join(', '):'None selected'}</b></div>
        :<label>Tickets<select value={selectedQty} disabled={!canBook||bookingBusy} onChange={e=>{setQty(Number(e.target.value));setPromoQuote(null)}}>{Array.from({length:maxQty},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>}
      <strong>{money(unitPrice>0?liveTotal:0,event.currency)} <small>{unitPrice>0?'incl. GST':'each'}</small></strong>
      {canBook
        ?<button className="primary" disabled={bookingBusy||(seatMapEnabled&&user&&!selectedSeats.length)} onClick={async()=>{setBookingBusy(true);try{const ansList=customQuestions.map(q=>({label:q.label,value:answers[q.label]||''}));await onBook(event,Math.max(1,selectedQty),activeTier?.name||'',promoQuote?.code||'',ansList,selectedSeats)}finally{setBookingBusy(false)}}}>{bookingBusy?'Reserving…':!user?'Sign in to reserve':seatMapEnabled&&!selectedSeats.length?'Select seats':seatMapEnabled?`Reserve ${selectedSeats.length} seat${selectedSeats.length>1?'s':''}`:'Reserve'}</button>
        :event.status==='published'&&spotsLeft<=0
          ?<button className="secondary" onClick={toggleWaitlist}>{waitlist.waiting?`On waitlist (${waitlist.count}) · Leave`:`Join waitlist (${waitlist.count})`}</button>
          :<button className="primary" disabled>Unavailable</button>}
    </div>

    <div className="review-section">
      <div className="scope-tabs community-tabs">
        <button type="button" className={communityTab==='qa'?'active':''} onClick={()=>setCommunityTab('qa')}>Questions ({questions.length})</button>
        <button type="button" className={communityTab==='reviews'?'active':''} onClick={()=>setCommunityTab('reviews')}>Reviews ({reviews.length})</button>
      </div>
      {communityTab==='qa'&&<>
        {questions.slice(0,5).map(q=><div className="qa-item" key={q.id}>
          <div><b>{q.author}</b> {q.pinned&&<span className="pill">Pinned</span>}<p>{q.question}</p></div>
          {q.answer?<div className="qa-answer"><b>{q.answeredBy||'Organizer'}:</b> {q.answer}</div>:canManageQ&&<form className="review-form" onSubmit={async e=>{e.preventDefault();const val=new FormData(e.currentTarget).get('answer');if(val)await onAnswerQuestion(q.id,{answer:val,pinned:true})}}><input name="answer" placeholder="Write an answer…"/><button className="secondary small">Reply</button></form>}
        </div>)}
        {!questions.length&&<p className="muted">No questions asked yet.</p>}
        {user&&onAskQuestion&&<form className="review-form" onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;const text=new FormData(f).get('question');try{await onAskQuestion(text);f.reset()}catch(err){onFlash?.(err.message)}}}><input name="question" minLength="3" maxLength="500" placeholder="Ask the organizer a question before booking…"/><button className="secondary">Ask</button></form>}
      </>}
      {communityTab==='reviews'&&<>
        {reviews.slice(0,5).map(r=><div className="review" key={r.id}><b>{r.attendee?.name||'Attendee'} · {'★'.repeat(r.rating)}</b><p>{r.comment}</p></div>)}
        {!reviews.length&&<p className="muted">No reviews yet.</p>}
        {user?.role==='attendee'&&<ReviewForm onSubmit={onReview}/>}
      </>}
    </div>
  </>;
}

function DemoCheckoutModal({demo,payConfig,onComplete}){
  const [busy,setBusy]=useState(false);
  const [method,setMethod]=useState('upi');
  const [upiId,setUpiId]=useState('attendee@okaxis');
  const [cardNum,setCardNum]=useState('4111 1111 1111 1111');
  const [cardExp,setCardExp]=useState('12/28');
  const [cardCvv,setCardCvv]=useState('123');
  const [cardName,setCardName]=useState('Nexora Guest');
  const [bank,setBank]=useState('HDFC Bank');
  const [wallet,setWallet]=useState('Google Pay');
  const gstPercent=Math.round(Number(payConfig?.gstRate||0)*1000)/10;

  async function submitPay(e){
    e.preventDefault();
    if(busy)return;
    let detail='';
    if(method==='upi')detail=`UPI (${upiId||'upi'})`;
    else if(method==='card')detail=`Card •••• ${cardNum.replace(/\s+/g,'').slice(-4)||'1111'}`;
    else if(method==='netbanking')detail=`NetBanking (${bank})`;
    else detail=`Wallet (${wallet})`;
    setBusy(true);
    try{await onComplete(demo.bookingId,'success',method,detail)}finally{setBusy(false)}
  }

  return <>
    <div className="gateway-header">
      <div><div className="eyebrow">NEXORA SECURE PAYMENT GATEWAY</div><h2>{demo.eventTitle}</h2><small className="muted">Order: <code>{demo.orderId}</code></small></div>
      <div className="gateway-amount"><span>Payable</span><strong>{money(demo.amount,demo.currency)}</strong></div>
    </div>
    <div className="receipt-breakdown" style={{marginBottom:12}}>
      <div><span>Base ticket price</span><span>{money(demo.subtotal??demo.amount,demo.currency)}</span></div>
      {(demo.discount||0)>0&&<div><span>Promo discount</span><span>-{money(demo.discount,demo.currency)}</span></div>}
      <div><span>GST ({gstPercent}%)</span><span>{demo.tax>0?money(demo.tax,demo.currency):'₹0'}</span></div>
    </div>
    <div className="scope-tabs" style={{marginBottom:14}}>
      <button type="button" className={method==='upi'?'active':''} onClick={()=>setMethod('upi')}>UPI</button>
      <button type="button" className={method==='card'?'active':''} onClick={()=>setMethod('card')}>Card</button>
      <button type="button" className={method==='netbanking'?'active':''} onClick={()=>setMethod('netbanking')}>NetBanking</button>
      <button type="button" className={method==='wallet'?'active':''} onClick={()=>setMethod('wallet')}>Wallet</button>
    </div>
    <form className="form-stack" onSubmit={submitPay}>
      {method==='upi'&&<label>UPI ID / VPA<input required value={upiId} onChange={e=>setUpiId(e.target.value)} placeholder="yourname@okaxis"/></label>}
      {method==='card'&&<>
        <label>Card number<input required minLength="12" maxLength="22" value={cardNum} onChange={e=>setCardNum(e.target.value)} placeholder="4111 1111 1111 1111"/></label>
        <div className="three-col">
          <label>Expiry<input required value={cardExp} onChange={e=>setCardExp(e.target.value)} placeholder="MM/YY"/></label>
          <label>CVV<input required type="password" minLength="3" maxLength="4" value={cardCvv} onChange={e=>setCardCvv(e.target.value)}/></label>
          <label>Name on card<input required value={cardName} onChange={e=>setCardName(e.target.value)}/></label>
        </div>
      </>}
      {method==='netbanking'&&<label>Select Bank<select value={bank} onChange={e=>setBank(e.target.value)}><option>HDFC Bank</option><option>ICICI Bank</option><option>State Bank of India</option><option>Axis Bank</option><option>Kotak Mahindra Bank</option></select></label>}
      {method==='wallet'&&<label>Select Wallet<select value={wallet} onChange={e=>setWallet(e.target.value)}><option>Google Pay</option><option>PhonePe</option><option>Paytm</option><option>Amazon Pay</option></select></label>}
      <div className="quick-actions" style={{marginTop:6}}>
        <button className="primary" style={{flex:1}} disabled={busy}>{busy?'Processing payment…':`Pay ${money(demo.amount,demo.currency)} securely`}</button>
        <button type="button" className="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{await onComplete(demo.bookingId,'failed',method,'Declined')}finally{setBusy(false)}}}>Simulate failure</button>
      </div>
    </form>
  </>;
}

function ReviewForm({onSubmit}){return <form className="review-form" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const fd=new FormData(form);try{await onSubmit({rating:Number(fd.get('rating')),comment:fd.get('comment')});form.reset()}catch{}}}><select name="rating" aria-label="Rating"><option value="5">★★★★★</option><option value="4">★★★★</option><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select><input name="comment" maxLength="1200" placeholder="Share a quick review"/><button className="secondary">Post</button></form>}
function BookingsPage({bookings,onTicket,onRetry,onCancel}){return <><PageHeading eyebrow="MY BOOKINGS" title="Your plans, all in one place" subtitle="Tickets and upcoming experiences, together."/><div className="panel booking-list">{bookings.map(b=>{const ev=b.event;const eventDate=ev?.date;const parsedDate=eventDate?new Date(eventDate+'T12:00:00'):null;const cur=b.currency||ev?.currency||'INR';return <div className="booking-row" key={b.id}><div className="date-chip"><b>{parsedDate?parsedDate.getDate():'—'}</b>{parsedDate?parsedDate.toLocaleDateString('en-IN',{month:'short'}).toUpperCase():'TBA'}</div><div className="booking-info"><b>{ev?.title||'Event unavailable'}{b.tierName?` · ${b.tierName}`:''}</b><small>{date(eventDate)} · {ev?.time||'TBA'} · {ev?.venue||'Venue TBA'} · {b.quantity} ticket(s){b.seats?.length?` · Seats: ${b.seats.join(', ')}`:''}{b.total>0?` · Base ${money(b.subtotal||b.total,cur)}${b.tax>0?` + GST ${money(b.tax,cur)}`:''}`:''}</small><span className={`status ${b.status==='pending_payment'?'pending':''}`}>{b.status}</span></div><b>{money(b.total,cur)}</b>{b.status==='pending_payment'&&<button className="primary small" onClick={()=>onRetry(b.id)}>Complete pay</button>}{b.status==='confirmed'&&ev&&<a className="text-link" href={`/api/events/${ev.id}/calendar.ics`} download>.ics</a>}{b.status==='confirmed'&&<button className="secondary" onClick={()=>onTicket(b)}>View pass</button>}{b.status==='confirmed'&&<button className="quiet-button" onClick={()=>onCancel(b.id)}>Cancel</button>}</div>})}{!bookings.length&&<Empty title="No bookings yet" text="Find an event that makes your week."/>}</div></>}

function TransactionsPage({user,state,payoutsData,payConfig,onLoad,onReceipt,onRetry,onRequestPayout,onSettlePayout}){
  const {scope,status,q,transactions,summary}=state;
  const isSales=scope==='organizer'||scope==='all';
  function exportCsv(){
    downloadCsv(
      `nexora-transactions-${scope}.csv`,
      ['Reference','Event','Tier','Promo','Attendee','Email','Quantity','Unit Price','Subtotal','Discount','Tax','Total','Currency','Status','Provider','Order ID','Payment ID','Date'],
      transactions.map(tx=>[tx.reference,tx.event?.title||'',tx.tierName||'',tx.promoCode||'',tx.attendee?.name||'',tx.attendee?.email||'',tx.quantity,tx.unitPrice,tx.subtotal,tx.discount,tx.tax,tx.amount,tx.currency,tx.status,tx.provider,tx.orderId,tx.paymentId,tx.createdAt])
    );
  }
  const statusLabel={captured:'Paid',free:'Free pass',pending_payment:'Pending',refunded:'Refunded',cancelled:'Cancelled',expired:'Expired',failed:'Failed'};
  return <>
    <PageHeading
      eyebrow="TRANSACTIONS & RECEIPTS"
      title="Payments, receipts & ledger"
      subtitle="Track bookings, payment IDs, discounts, taxes, payouts and printable invoices."
      action={<button className="secondary" disabled={!transactions.length} onClick={exportCsv}>Export CSV</button>}
    />
    {user.role!=='attendee'&&<div className="scope-tabs">
      <button className={scope==='mine'?'active':''} onClick={()=>onLoad({scope:'mine'})}>My transactions</button>
      <button className={scope==='organizer'?'active':''} onClick={()=>onLoad({scope:'organizer'})}>Event sales</button>
      {user.role==='admin'&&<button className={scope==='all'?'active':''} onClick={()=>onLoad({scope:'all'})}>All platform</button>}
    </div>}
    <div className="metrics">
      <Metric label={isSales?'Collected revenue':'Total paid'} value={money(summary?.capturedAmount||0)} note={`${summary?.paidCount||0} paid · GST ${money(summary?.totalTax||0)}`} icon="₹"/>
      <Metric label="Total transactions" value={summary?.totalCount??0} note={`${summary?.freeCount||0} free passes`} icon="▤"/>
      <Metric label="Refunded" value={money(summary?.refundedAmount||0)} note="Returned to attendees" icon="↺"/>
      <Metric label="Pending holds" value={money(summary?.pendingAmount||0)} note={`${summary?.pendingCount||0} awaiting · ${payConfig?.gatewayMode||'none'}`} icon="◷"/>
    </div>
    {isSales&&payoutsData&&<div className="panel">
      <div className="panel-title">
        <h2>{scope==='all'?'Platform payouts':'Organizer payouts'}</h2>
        {scope==='organizer'&&<button className="primary small" disabled={!payoutsData.availableGross} onClick={onRequestPayout}>Request payout ({money(payoutsData.availableNet||0)} net)</button>}
      </div>
      {scope==='organizer'&&<p className="muted">Gross captured: {money(payoutsData.grossCollected||0)} · Available gross: {money(payoutsData.availableGross||0)} · Platform fee ({Math.round((payoutsData.commissionRate||0.1)*100)}%)</p>}
      {(payoutsData.payouts||[]).length>0?<div className="table-scroll"><table className="data-table"><thead><tr><th>DATE</th>{scope==='all'&&<th>ORGANIZER</th>}<th>GROSS</th><th>FEE</th><th>NET PAYOUT</th><th>STATUS</th><th>REF</th>{scope==='all'&&<th></th>}</tr></thead><tbody>{payoutsData.payouts.map(p=><tr key={p.id}><td>{date(String(p.createdAt).slice(0,10))}</td>{scope==='all'&&<td>{p.organizer?.name||'—'}</td>}<td>{money(p.grossAmount,p.currency)}</td><td>{money(p.commission,p.currency)}</td><td><b>{money(p.netAmount,p.currency)}</b></td><td><span className={`status ${p.status==='requested'?'pending':''}`}>{p.status}</span></td><td><code>{p.reference||'—'}</code></td>{scope==='all'&&<td>{p.status==='requested'&&<button className="text-link" onClick={()=>onSettlePayout(p.id)}>Mark settled</button>}</td>}</tr>)}</tbody></table></div>:<p className="muted">No payout requests yet.</p>}
    </div>}
    <div className="panel">
      <div className="filters tx-filters">
        <input value={q} onChange={e=>onLoad({q:e.target.value})} placeholder="⌕  Search reference, payment ID, promo, event…"/>
        <select value={status} onChange={e=>onLoad({status:e.target.value})}>
          <option value="all">All statuses</option>
          <option value="captured">Paid (captured)</option>
          <option value="free">Free pass</option>
          <option value="pending_payment">Pending payment</option>
          <option value="refunded">Refunded</option>
          <option value="cancelled">Cancelled</option>
          <option value="expired">Expired</option>
          <option value="failed">Failed</option>
        </select>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>REFERENCE</th>
              <th>EVENT</th>
              {isSales&&<th>ATTENDEE</th>}
              <th>DATE</th>
              <th>PAYMENT ID</th>
              <th>AMOUNT</th>
              <th>STATUS</th>
              <th>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map(tx=><tr key={tx.bookingId}>
              <td><code>{tx.reference}</code></td>
              <td><b>{tx.event?.title||'Event'}</b><div className="muted">{tx.quantity} × {money(tx.unitPrice,tx.currency)}{tx.tierName?` · ${tx.tierName}`:''}{tx.promoCode?` · ${tx.promoCode}`:''}</div></td>
              {isSales&&<td>{tx.attendee?.name||'—'}<div className="muted">{tx.attendee?.email||''}</div></td>}
              <td>{date(String(tx.createdAt).slice(0,10))}</td>
              <td><code>{tx.paymentId||tx.orderId||'—'}</code></td>
              <td><b>{money(tx.amount,tx.currency)}</b>{tx.tax>0&&<div className="muted">Base {money(tx.subtotal,tx.currency)} + GST {money(tx.tax,tx.currency)}</div>}</td>
              <td><span className={`status ${tx.status==='pending_payment'?'pending':['refunded','cancelled','expired','failed'].includes(tx.status)?'muted-badge':''}`}>{statusLabel[tx.status]||tx.status}</span></td>
              <td className="table-actions">
                <button onClick={()=>onReceipt(tx)}>Receipt</button>
                {tx.status==='pending_payment'&&scope==='mine'&&<button onClick={()=>onRetry(tx.bookingId)}>Complete pay</button>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {!transactions.length&&<Empty title="No transactions match" text="Your bookings, payments and refunds will appear here."/>}
    </div>
  </>;
}

function ReceiptView({tx}){
  function downloadReceipt(){
    downloadHtmlDoc(
      `nexora-receipt-${tx.reference}.html`,
      `Receipt ${tx.reference}`,
      `<h1>Nexora Payment Receipt</h1><div class="card"><div class="row"><span>Event</span><b>${escHtml(tx.event?.title||'Event booking')}</b></div><div class="row"><span>Reference</span><b>${escHtml(tx.reference)}</b></div><div class="row"><span>Status</span><b>${escHtml(tx.status)}</b></div><div class="row"><span>Attendee</span><b>${escHtml(tx.attendee?.name||'—')}</b></div><div class="row"><span>Order ID</span><b>${escHtml(tx.orderId||'—')}</b></div><div class="row"><span>Payment ID</span><b>${escHtml(tx.paymentId||'—')}</b></div><div class="row"><span>Total</span><b>${escHtml(money(tx.amount,tx.currency))}</b></div></div>`
    );
  }
  return <>
    <div className="modal-title"><h2>Transaction receipt</h2></div>
    <div className="receipt-card">
      <div className="receipt-head">
        <div><div className="eyebrow">NEXORA PAYMENT RECEIPT</div><h3>{tx.event?.title||'Event booking'}</h3></div>
        <span className={`status ${tx.status==='pending_payment'?'pending':['refunded','cancelled','expired','failed'].includes(tx.status)?'muted-badge':''}`}>{tx.status}</span>
      </div>
      <div className="receipt-grid">
        <div><small>Booking reference</small><b>{tx.reference}</b></div>
        <div><small>Transaction date</small><b>{dateTime(tx.createdAt)}</b></div>
        <div><small>Attendee</small><b>{tx.attendee?.name||'—'} ({tx.attendee?.email||''})</b></div>
        <div><small>Provider</small><b>{tx.provider}{tx.methodDetail?` · ${tx.methodDetail}`:tx.method?` · ${tx.method}`:''}</b></div>
        <div><small>Order ID</small><code>{tx.orderId||'—'}</code></div>
        <div><small>Payment ID</small><code>{tx.paymentId||'—'}</code></div>
        {tx.tierName&&<div><small>Ticket tier</small><b>{tx.tierName}</b></div>}
        {tx.promoCode&&<div><small>Promo applied</small><b>{tx.promoCode} (-{money(tx.discount,tx.currency)})</b></div>}
        {tx.confirmedAt&&<div><small>Confirmed at</small><b>{dateTime(tx.confirmedAt)}</b></div>}
        {tx.refundedAt&&<div><small>Cancelled / refunded at</small><b>{dateTime(tx.refundedAt)}</b></div>}
      </div>
      <div className="receipt-breakdown">
        <div><span>Base ticket price ({tx.quantity} × {money(tx.unitPrice,tx.currency)})</span><span>{money(tx.subtotal,tx.currency)}</span></div>
        {tx.discount>0&&<div><span>Discount ({tx.promoCode})</span><span>-{money(tx.discount,tx.currency)}</span></div>}
        <div><span>GST</span><span>{tx.tax>0?money(tx.tax,tx.currency):'₹0'}</span></div>
      </div>
      <div className="receipt-total">
        <span>Total</span>
        <strong>{money(tx.amount,tx.currency)}</strong>
      </div>
    </div>
    <div className="quick-actions">
      <button className="secondary" onClick={()=>window.print()}>Print receipt</button>
      <button className="secondary" onClick={downloadReceipt}>Download receipt (.html)</button>
    </div>
  </>;
}

function ProfileModal({user,onSaveProfile,onChangePassword,onRequestVerify}){
  return <>
    <div className="modal-title modal-title-row">
      <h2>Account settings</h2>
      <span className={`status ${user.emailVerified?'':'pending'}`}>{user.emailVerified?'Verified':'Unverified'}</span>
    </div>
    {!user.emailVerified&&<div className="verify-banner"><span>Verify your email address to protect your bookings.</span><button type="button" className="text-link" onClick={onRequestVerify}>Send verification link</button></div>}
    <form className="form-stack" onSubmit={e=>{e.preventDefault();onSaveProfile(e.currentTarget)}}>
      <label>Display name<input name="name" required minLength="2" maxLength="80" defaultValue={user.name}/></label>
      <label>Avatar URL (optional)<input name="avatarUrl" type="url" placeholder="https://…" defaultValue={user.avatarUrl||''}/></label>
      <label>Bio (shown on organizer profile)<textarea name="bio" rows="2" maxLength="400" defaultValue={user.bio||''}/></label>
      <button className="primary">Save profile</button>
    </form>
    <div className="divider"/>
    <div className="modal-title"><h2>Change password</h2></div>
    <form className="form-stack" onSubmit={e=>{e.preventDefault();onChangePassword(e.currentTarget)}}>
      <label>Current password<input name="currentPassword" type="password" required/></label>
      <label>New password<input name="newPassword" type="password" required minLength="10"/></label>
      <button className="secondary">Update password</button>
    </form>
  </>;
}

function PromoManager({promos,events,allowGlobal,onCreate,onToggle}){
  return <div className="panel">
    <div className="panel-title"><h2>Promo codes</h2><span className="pill">{promos.length}</span></div>
    <form className="promo-create-form" onSubmit={e=>{e.preventDefault();onCreate(e.currentTarget)}}>
      <input name="code" placeholder="CODE (e.g. EARLY20)" required minLength="3" maxLength="32"/>
      <select name="discountType"><option value="percent">% off</option><option value="fixed">Flat off</option></select>
      <input name="discountValue" type="number" min="1" placeholder="Value" required/>
      <select name="eventId">
        {allowGlobal&&<option value="">All events</option>}
        {events.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}
      </select>
      <input name="maxUses" type="number" min="0" placeholder="Max uses (0=∞)"/>
      <button className="primary small">Create promo</button>
    </form>
    {promos.length>0?<div className="table-scroll"><table className="data-table"><thead><tr><th>CODE</th><th>DISCOUNT</th><th>SCOPE</th><th>USED</th><th>STATUS</th><th></th></tr></thead><tbody>{promos.map(p=><tr key={p.id}><td><code>{p.code}</code></td><td>{p.discountType==='percent'?`${p.discountValue}%`:money(p.discountValue)}</td><td>{p.eventTitle}</td><td>{p.usedCount}{p.maxUses?` / ${p.maxUses}`:''}</td><td><span className={`status ${p.active?'':'muted-badge'}`}>{p.active?'Active':'Paused'}</span></td><td><button className="text-link" onClick={()=>onToggle(p.id,!p.active)}>{p.active?'Pause':'Activate'}</button></td></tr>)}</tbody></table></div>:<Empty title="No promo codes yet" text="Create a discount code for attendees."/>}
  </div>;
}

function AnnounceModal({event,onSubmit}){
  return <>
    <div className="modal-title"><h2>Message attendees · {event.title}</h2></div>
    <p className="muted">Sends an in-app notification and email (if configured) to all confirmed attendees.</p>
    <form className="form-stack" onSubmit={e=>{e.preventDefault();onSubmit(e.currentTarget)}}>
      <label>Subject<input name="title" defaultValue="Event update" required maxLength="140"/></label>
      <label>Message<textarea name="message" rows="4" required minLength="3" maxLength="1000" placeholder="Share schedule changes, gate info, or important reminders…"/></label>
      <button className="primary wide">Send announcement</button>
    </form>
  </>;
}

function ScannersModal({event,onAdd,onRemove}){
  const staff=event.scanners||[];
  return <>
    <div className="modal-title"><h2>Door staff · {event.title}</h2></div>
    <p className="muted">Assigned users can view guest lists and scan QR tickets without full organizer permissions.</p>
    <form className="review-form" style={{marginBottom:14}} onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;await onAdd(new FormData(f).get('email'));f.reset()}}>
      <input type="email" name="email" required placeholder="Staff user email address"/>
      <button className="primary small">Assign staff</button>
    </form>
    {staff.length>0?<div className="table-scroll"><table className="data-table"><thead><tr><th>NAME</th><th>EMAIL</th><th></th></tr></thead><tbody>{staff.map(s=><tr key={s.id}><td>{s.name}</td><td>{s.email}</td><td><button className="quiet-button" onClick={()=>onRemove(s.id)}>Remove</button></td></tr>)}</tbody></table></div>:<Empty title="No door staff assigned" text="Add any registered Nexora user by email."/>}
  </>;
}

function DoorCheckinPage({events,onAttendees,onOpenScanner}){
  return <>
    <PageHeading eyebrow="DOOR STAFF" title="Event check-in desk" subtitle="Events where you have check-in access." action={<button className="primary" onClick={onOpenScanner}>Scan QR ticket</button>}/>
    <div className="panel"><div className="table-scroll"><table className="data-table"><thead><tr><th>EVENT</th><th>DATE</th><th>SOLD</th><th>ACTION</th></tr></thead><tbody>{events.map(e=><tr key={e.id}><td>{e.emoji} {e.title}</td><td>{date(e.date)}</td><td>{e.sold} / {e.capacity}</td><td className="table-actions"><button onClick={()=>onAttendees(e)}>Guest list & check-in</button></td></tr>)}</tbody></table></div>{!events.length&&<Empty title="No assigned events" text="Organizers can assign you as door staff on their events."/>}</div>
  </>;
}

function OrganizerPage({events,promos,onCreate,onEdit,onSubmitDraft,onClone,onAnnounce,onScanners,onAttendees,onCheckin,onCancel,onCreatePromo,onTogglePromo}){
  const ownSold=events.reduce((n,e)=>n+Number(e.sold||0),0);
  return <>
    <PageHeading eyebrow="ORGANIZER STUDIO" title="Your events, growing nicely" subtitle="Publish events, manage tiers, promos, door staff, attendance and sales." action={<button className="primary" onClick={onCreate}>＋ Create an event</button>}/>
    <div className="metrics"><Metric label="Your events" value={events.length} note="Draft, pending & live" icon="✳"/><Metric label="Tickets sold" value={ownSold} note="Across your events" icon="▤"/><Metric label="Gross sales" value={money(events.reduce((n,e)=>n+e.sold*e.price,0))} note="Ticket sales" icon="₹"/><Metric label="Pending review" value={events.filter(e=>e.status==='pending').length} note="Awaiting admin" icon="◷"/></div>
    <div className="panel"><div className="panel-title"><h2>Your events</h2><button className="text-link" onClick={onCheckin}>Check in / scan QR →</button></div><div className="table-scroll"><table className="data-table"><thead><tr><th>EVENT</th><th>DATE</th><th>TICKETS</th><th>STATUS</th><th>MANAGE</th></tr></thead><tbody>{events.map(e=><tr key={e.id}><td>{e.emoji} {e.title}{e.status==='rejected'&&e.rejectionReason&&<div className="muted">Reason: {e.rejectionReason}</div>}</td><td>{date(e.date)}</td><td>{e.sold} / {e.capacity}</td><td><span className={`status ${e.status==='pending'?'pending':['cancelled','rejected','draft'].includes(e.status)?'muted-badge':''}`}>{e.status}</span></td><td className="table-actions">{e.status==='draft'&&<button onClick={()=>onSubmitDraft(e)}>Submit</button>}{e.status==='published'&&<><button onClick={()=>onAttendees(e)}>Attendees</button><button onClick={()=>onAnnounce(e)}>Announce</button><button onClick={()=>onScanners(e)}>Staff</button></>}<button onClick={()=>onClone(e)}>Clone</button>{!['cancelled','completed'].includes(e.status)&&<><button onClick={()=>onEdit(e)}>Edit</button><button onClick={()=>onCancel(e)}>Cancel</button></>}</td></tr>)}</tbody></table></div>{!events.length&&<Empty title="No events yet" text="Create your first event to get started."/>}</div>
    {events.length>0&&<div className="panel"><div className="panel-title"><h2>Seat fill analytics</h2><span className="muted">Sold vs capacity</span></div><div className="report-bars">{events.slice(0,6).map(e=>{const pct=e.capacity?Math.min(100,Math.round((e.sold||0)/e.capacity*100)):0;return <div className="report-row" key={e.id}><span title={e.title}>{e.title}</span><div><i style={{width:`${Math.max(3,pct)}%`}}/></div><b>{pct}% ({e.sold}/{e.capacity})</b></div>})}</div></div>}
    <PromoManager promos={promos} events={events} allowGlobal={false} onCreate={onCreatePromo} onToggle={onTogglePromo}/>
  </>;
}

function GatewaySettingsPanel({payConfig,onSave,onTest}){
  const gstPercent=Math.round(Number(payConfig?.gstRate||0)*1000)/10;
  const commissionPercent=Math.round(Number(payConfig?.commissionRate||0.1)*1000)/10;
  const webhookUrl=`${window.location.origin}${payConfig?.webhookPath||'/api/payments/webhook'}`;
  return <div className="panel">
    <div className="panel-title">
      <h2>Payment Gateway & GST Settings</h2>
      <span className={`status ${payConfig?.gatewayMode==='razorpay'?'':payConfig?.gatewayMode==='demo'?'pending':'muted-badge'}`}>
        {payConfig?.gatewayMode==='razorpay'?'Razorpay Active':payConfig?.gatewayMode==='demo'?'Built-in Gateway (Test)':'Not Configured'}
      </span>
    </div>
    <div className="gateway-status-grid">
      <div><small>Razorpay API Keys</small><b>{payConfig?.razorpayConfigured?`Connected (${payConfig.razorpayKeyIdMasked||'key set'})`:'Using Built-in Gateway'}</b></div>
      <div><small>Webhook Secret</small><b>{payConfig?.webhookConfigured?'Configured':'Optional / Not set'}</b></div>
      <div><small>Webhook URL</small><code>{webhookUrl}</code></div>
      <div><button type="button" className="secondary small" onClick={onTest}>Test Razorpay Connection</button></div>
    </div>
    <form className="form-stack" key={`${gstPercent}-${commissionPercent}-${payConfig?.demoCheckoutEnabled}-${payConfig?.razorpayKeyIdMasked}`} onSubmit={e=>{e.preventDefault();onSave(e.currentTarget)}}>
      <div className="gateway-form">
        <label>GST Rate (%)<input name="gstPercent" type="number" min="0" max="50" step="0.5" defaultValue={gstPercent}/></label>
        <label>Platform Fee (%)<input name="commissionPercent" type="number" min="0" max="50" step="0.5" defaultValue={commissionPercent}/></label>
        <label className="inline-check"><input type="checkbox" name="demoCheckoutEnabled" defaultChecked={Boolean(payConfig?.demoCheckoutEnabled)}/> Enable Built-in Interactive Gateway when Razorpay keys are unset</label>
      </div>
      <div className="three-col">
        <label>Razorpay Key ID (optional)<input name="razorpayKeyId" placeholder={payConfig?.razorpayKeyIdMasked||'rzp_test_...'}/></label>
        <label>Razorpay Key Secret (optional)<input name="razorpayKeySecret" type="password" placeholder="Leave blank to keep current"/></label>
        <label>Webhook Secret (optional)<input name="razorpayWebhookSecret" type="password" placeholder="Leave blank to keep current"/></label>
      </div>
      <div className="quick-actions">
        <button className="primary small">Save Gateway & GST Settings</button>
        {payConfig?.razorpayConfigured&&<button type="button" className="quiet-button" onClick={e=>onSave(e.currentTarget.form,{clearRazorpayKeys:true})}>Disconnect saved Razorpay keys</button>}
      </div>
    </form>
  </div>;
}

function AdminPage({summary,reports,events,users,bookings,promos,payoutsData,auditLogs,payConfig,onSavePaySettings,onTestGateway,onModerate,onRole,onToggleUser,onCancelBooking,onCreatePromo,onTogglePromo,onSettlePayout}){
  return <>
    <PageHeading eyebrow="ADMIN OVERVIEW" title="Community at a glance" subtitle="Review events, bookings, gateway & GST settings, promos, payouts and audit logs." action={<a className="secondary small" href="/api/docs/ui" target="_blank" rel="noreferrer">API Explorer ↗</a>}/>
    <div className="metrics"><Metric label="Members" value={summary?.members??'—'} note="Registered accounts" icon="♙"/><Metric label="Published events" value={summary?.events??'—'} note="Live now" icon="✳"/><Metric label="Tickets booked" value={summary?.tickets??'—'} note={`Gross sales ${money(summary?.revenue||0)}`} icon="▤"/><Metric label="Pending review" value={summary?.pending??'—'} note="Events to review" icon="◷"/></div>
    <GatewaySettingsPanel payConfig={payConfig} onSave={onSavePaySettings} onTest={onTestGateway}/>
    <div className="panel"><div className="panel-title"><h2>Revenue by day</h2><span className="muted">This month</span></div>{reports?.monthly?.length?<div className="report-bars">{reports.monthly.map(d=><div className="report-row" key={d._id}><span>{d._id}</span><div><i style={{width:`${Math.max(4,d.revenue/Math.max(...reports.monthly.map(x=>x.revenue),1)*100)}%`}}/></div><b>{money(d.revenue)}</b></div>)}</div>:<Empty title="No paid bookings this month" text="Captured payment totals will appear here."/>}{reports?.byCategory?.length>0&&<div className="category-report">{reports.byCategory.map(c=><span className="pill" key={c._id}>{c._id}: {c.tickets} tickets</span>)}</div>}</div>
    <div className="panel"><div className="panel-title"><h2>Event moderation</h2></div><div className="table-scroll"><table className="data-table"><thead><tr><th>EVENT</th><th>ORGANIZER</th><th>DATE</th><th>ACTION</th></tr></thead><tbody>{events.filter(e=>e.status==='pending').map(e=><tr key={e.id}><td>{e.emoji} {e.title}</td><td>{e.organizer}</td><td>{date(e.date)}</td><td><button className="primary small" onClick={()=>onModerate(e,true)}>Approve</button> <button className="secondary small" onClick={()=>onModerate(e,false)}>Reject</button></td></tr>)}</tbody></table></div>{!events.some(e=>e.status==='pending')&&<Empty title="No events to review" text="New organizer submissions will appear here."/>}</div>
    {payoutsData?.payouts?.length>0&&<div className="panel"><div className="panel-title"><h2>Organizer payouts</h2><span className="pill">{payoutsData.payouts.length}</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>ORGANIZER</th><th>GROSS</th><th>NET</th><th>STATUS</th><th>REF</th><th></th></tr></thead><tbody>{payoutsData.payouts.map(p=><tr key={p.id}><td>{p.organizer?.name||'—'}</td><td>{money(p.grossAmount)}</td><td><b>{money(p.netAmount)}</b></td><td><span className={`status ${p.status==='requested'?'pending':''}`}>{p.status}</span></td><td><code>{p.reference||'—'}</code></td><td>{p.status==='requested'&&<button className="text-link" onClick={()=>onSettlePayout(p.id)}>Mark settled</button>}</td></tr>)}</tbody></table></div></div>}
    <PromoManager promos={promos} events={events} allowGlobal={true} onCreate={onCreatePromo} onToggle={onTogglePromo}/>
    <div className="panel"><div className="panel-title"><h2>Bookings</h2><span className="pill">{bookings.length}</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>REFERENCE</th><th>ATTENDEE</th><th>EVENT</th><th>TOTAL</th><th>STATUS</th><th></th></tr></thead><tbody>{bookings.slice(0,100).map(b=><tr key={b.id}><td>{b.reference}</td><td>{b.attendee?.name}</td><td>{b.event?.title}</td><td>{money(b.total)}</td><td>{b.status}</td><td>{b.status==='confirmed'&&<button className="text-link" onClick={()=>onCancelBooking(b.id)}>Cancel / refund</button>}</td></tr>)}</tbody></table></div></div>
    <div className="panel"><div className="panel-title"><h2>Community members</h2><span className="pill">{users.length} accounts</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>NAME</th><th>EMAIL</th><th>ROLE</th><th>STATUS</th><th>JOINED</th><th>ACCESS</th></tr></thead><tbody>{users.map(u=><tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td><span className={`status ${u.disabled?'muted-badge':''}`}>{u.disabled?'Suspended':u.emailVerified?'Verified':'Active'}</span></td><td>{date(String(u.createdAt).slice(0,10))}</td><td>{u.role==='admin'?'Protected':<div className="role-edit"><RoleSelect user={u} onSave={onRole}/><button className="quiet-button" onClick={()=>onToggleUser(u.id,!u.disabled)}>{u.disabled?'Restore':'Suspend'}</button></div>}</td></tr>)}</tbody></table></div></div>
    <div className="panel"><div className="panel-title"><h2>Audit log</h2><span className="pill">{auditLogs.length}</span></div>{auditLogs.length>0?<div className="table-scroll"><table className="data-table"><thead><tr><th>TIME</th><th>ACTOR</th><th>ACTION</th><th>TARGET</th></tr></thead><tbody>{auditLogs.slice(0,40).map(l=><tr key={l.id}><td>{dateTime(l.createdAt)}</td><td>{l.actor?.name||'System'}</td><td><code>{l.action}</code></td><td>{l.targetType} #{l.targetId.slice(-6)}</td></tr>)}</tbody></table></div>:<Empty title="No audit events yet" text="Moderation, role, promo and payout actions appear here."/>}</div>
  </>;
}

function RoleSelect({user,onSave}){const [role,setRole]=useState(user.role);useEffect(()=>{setRole(user.role)},[user.role]);return <div className="role-edit"><select value={role} onChange={e=>setRole(e.target.value)}><option value="attendee">Attendee</option><option value="organizer">Organizer</option></select><button className="text-link" onClick={()=>onSave(user.id,role)}>Save</button></div>}

function EventForm({event,onSubmit}){
  const [saving,setSaving]=useState(false);
  const [tiers,setTiers]=useState(event?.tiers||[]);
  const [questions,setQuestions]=useState(event?.questions||[]);
  const [seatMap,setSeatMap]=useState(event?.seatMap||{enabled:false,rows:4,cols:8,stageLabel:'MAIN STAGE'});
  const [selectedCategory,setSelectedCategory]=useState(event?.category||categories[0]);
  const [imageUrl,setImageUrl]=useState(event?.image||'');
  const previewCover=imageUrl||categoryCovers[selectedCategory]||'';
  async function handleSubmit(e,draft=false){
    e.preventDefault();
    if(saving)return;
    const form=e.currentTarget.closest('form')||e.currentTarget;
    if(!form.reportValidity())return;
    const fd=new FormData(form),image=fd.get('image'),data=Object.fromEntries(fd);
    delete data.image;
    data.tiers=tiers;
    data.questions=questions;
    data.seatMap=seatMap;
    if(seatMap.enabled&&!tiers.length)data.capacity=(seatMap.rows||4)*(seatMap.cols||8);
    data.imageUrl=imageUrl;
    if(draft)data.draft=true;
    setSaving(true);
    try{await onSubmit(data,image,event?.id)}finally{setSaving(false)}
  }
  return <>
    <div className="modal-title"><h2>{event?'Edit event':'Create an event'}</h2></div>
    <form className="form-stack" onSubmit={e=>handleSubmit(e,false)}>
      {previewCover&&<div className="event-cover modal-cover" style={{backgroundImage:`linear-gradient(0deg,#17221955,transparent),url("${previewCover}")`,marginBottom:4}}><span>Cover preview</span></div>}
      <label>Event name<input name="title" required minLength="3" defaultValue={event?.title||''}/></label>
      <div className="three-col">
        <label>Category<select name="category" value={selectedCategory} onChange={e=>setSelectedCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Currency<select name="currency" defaultValue={event?.currency||'INR'}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Ticket price<input name="price" type="number" min="0" step="1" defaultValue={event?.price??0} disabled={tiers.length>0} required/></label>
      </div>
      <div className="three-col">
        <label>Date<input name="date" type="date" required defaultValue={event?.date||''}/></label>
        <label>Start time<input name="time" type="time" required defaultValue={event?.time||'10:00'}/></label>
        <label>End time (optional)<input name="endTime" type="time" defaultValue={event?.endTime||''}/></label>
      </div>
      <label>Venue<input name="venue" required defaultValue={event?.venue||''}/></label>
      <div className="three-col">
        <label>City<input name="city" required defaultValue={event?.city||'Bengaluru'}/></label>
        <label>Capacity<input name="capacity" type="number" min="1" key={`${tiers.length}-${seatMap.enabled}-${seatMap.rows}-${seatMap.cols}`} defaultValue={seatMap.enabled&&!tiers.length?(seatMap.rows||4)*(seatMap.cols||8):(event?.capacity||100)} disabled={tiers.length>0||seatMap.enabled} required/></label>
        {!event&&<label>Repeat weekly<select name="repeatWeeks" defaultValue="0"><option value="0">One-time</option><option value="2">+2 weeks</option><option value="4">+4 weeks</option><option value="8">+8 weeks</option></select></label>}
      </div>
      <div className="two-col">
        <label>Latitude (optional)<input name="lat" type="number" step="any" placeholder="12.9716" defaultValue={event?.location?.lat??''}/></label>
        <label>Longitude (optional)<input name="lng" type="number" step="any" placeholder="77.5946" defaultValue={event?.location?.lng??''}/></label>
      </div>
      <div className="tier-builder">
        <div className="panel-title">
          <label className="inline-check"><input type="checkbox" checked={Boolean(seatMap.enabled)} onChange={e=>setSeatMap(s=>({...s,enabled:e.target.checked}))}/> Enable Visual Venue Seat Map</label>
          {seatMap.enabled&&<span className="pill">{(seatMap.rows||4)*(seatMap.cols||8)} seats</span>}
        </div>
        {seatMap.enabled&&<div className="three-col">
          <label>Rows (1–12)<input type="number" min="1" max="12" value={seatMap.rows||4} onChange={e=>setSeatMap(s=>({...s,rows:Math.max(1,Math.min(12,Number(e.target.value)||4))}))}/></label>
          <label>Seats/row (2–14)<input type="number" min="2" max="14" value={seatMap.cols||8} onChange={e=>setSeatMap(s=>({...s,cols:Math.max(2,Math.min(14,Number(e.target.value)||8))}))}/></label>
          <label>Stage label<input value={seatMap.stageLabel||'MAIN STAGE'} maxLength="40" onChange={e=>setSeatMap(s=>({...s,stageLabel:e.target.value}))}/></label>
        </div>}
      </div>
      <div className="tier-builder">
        <div className="panel-title"><span>Ticket tiers (optional)</span><button type="button" className="text-link" onClick={()=>setTiers(t=>[...t,{name:`Tier ${t.length+1}`,price:499,capacity:50}])}>＋ Add tier</button></div>
        {tiers.map((t,idx)=><div className="tier-row" key={idx}>
          <input value={t.name} placeholder="Name" onChange={e=>setTiers(arr=>arr.map((x,i)=>i===idx?{...x,name:e.target.value}:x))}/>
          <input type="number" min="0" value={t.price} placeholder="Price" onChange={e=>setTiers(arr=>arr.map((x,i)=>i===idx?{...x,price:Number(e.target.value)}:x))}/>
          <input type="number" min="1" value={t.capacity} placeholder="Cap" onChange={e=>setTiers(arr=>arr.map((x,i)=>i===idx?{...x,capacity:Number(e.target.value)}:x))}/>
          <button type="button" className="quiet-button" onClick={()=>setTiers(arr=>arr.filter((_,i)=>i!==idx))}>×</button>
        </div>)}
      </div>
      <div className="tier-builder">
        <div className="panel-title"><span>Registration questions (optional)</span><button type="button" className="text-link" onClick={()=>setQuestions(q=>[...q,{label:'',required:false}])}>＋ Add question</button></div>
        {questions.map((q,idx)=><div className="tier-row" key={idx}>
          <input style={{gridColumn:'span 2'}} value={q.label} placeholder="e.g. Dietary preference or company" onChange={e=>setQuestions(arr=>arr.map((x,i)=>i===idx?{...x,label:e.target.value}:x))}/>
          <label className="inline-check"><input type="checkbox" checked={q.required} onChange={e=>setQuestions(arr=>arr.map((x,i)=>i===idx?{...x,required:e.target.checked}:x))}/> Req</label>
          <button type="button" className="quiet-button" onClick={()=>setQuestions(arr=>arr.filter((_,i)=>i!==idx))}>×</button>
        </div>)}
      </div>
      <label>Tags (comma-separated)<input name="tags" placeholder="music, weekend, outdoor" defaultValue={(event?.tags||[]).join(', ')}/></label>
      <div className="two-col">
        <label>Cover theme preset<select value={coverPresets.some(p=>p.url===imageUrl)?imageUrl:''} onChange={e=>setImageUrl(e.target.value)}>{coverPresets.map(p=><option key={p.label} value={p.url}>{p.label}</option>)}</select></label>
        <label>Or upload custom image (Cloudinary)<input name="image" type="file" accept="image/jpeg,image/png,image/webp"/></label>
      </div>
      <label>About your event<textarea name="description" rows="3" defaultValue={event?.description||''}/></label>
      <div className="quick-actions">
        {!event&&<button type="button" className="secondary" disabled={saving} onClick={e=>handleSubmit(e,true)}>Save as draft</button>}
        <button className="primary" style={{flex:1}} disabled={saving}>{saving?'Saving…':event?'Save changes':'Submit for approval'}</button>
      </div>
    </form>
  </>;
}

function TicketView({booking,onTransfer,onPartialCancel}){
  const [transferCode,setTransferCode]=useState('');
  const [email,setEmail]=useState('');
  const validTickets=(booking.tickets||[]).filter(t=>t.status==='valid');

  function downloadPass(){
    const ticketRows=(booking.tickets||[]).map(t=>`<div class="row"><b>${escHtml(t.code)}${t.seat?` · Seat ${escHtml(t.seat)}`:''}</b><span>${escHtml(t.status)}</span></div>`).join('');
    downloadHtmlDoc(
      `nexora-pass-${booking.code}.html`,
      `Nexora Pass ${booking.code}`,
      `<h1>${escHtml(booking.event?.title||'Nexora Pass')}</h1><div class="card"><div class="row"><span>Date</span><b>${escHtml(date(booking.event?.date))} · ${escHtml(booking.event?.time||'')}</b></div><div class="row"><span>Venue</span><b>${escHtml(booking.event?.venue||'')}, ${escHtml(booking.event?.city||'')}</b></div>${ticketRows}</div>`
    );
  }

  return <>
    <div className="modal-title"><h2>Your Nexora pass</h2></div>
    <div className="ticket-pass">
      <span className="status">{booking.status}</span>
      <h3>{booking.event?.title||'Event'}</h3>
      <p>{date(booking.event?.date)} · {booking.event?.time||'TBA'}<br/>{booking.event?.venue||'Venue TBA'}, {booking.event?.city||''}</p>
      {(booking.tickets||[]).map(t=><div className="qr-ticket" key={t.id}>
        <img src={`/api/tickets/${encodeURIComponent(t.code)}/qr`} alt={`Ticket QR ${t.code}`}/>
        <div style={{flex:1}}>
          <b>{t.code}{t.seat&&<span className="pill" style={{marginLeft:8}}>Seat {t.seat}</span>}</b>
          <small>{t.status==='used'?'Already checked in':t.status==='transferred'?'Transferred to another guest':t.status==='cancelled'||t.status==='refunded'?'Ticket cancelled':'Show this QR at event entry'}</small>
          {t.status==='valid'&&<div className="ticket-actions-inline">
            <button type="button" className="text-link" onClick={()=>{setTransferCode(t.code);setEmail('')}}>Transfer</button>
            {validTickets.length>1&&<button type="button" className="quiet-button" onClick={()=>onPartialCancel(booking.id,[t.code])}>Cancel ticket</button>}
          </div>}
          {transferCode===t.code&&<form className="review-form" onSubmit={async e=>{e.preventDefault();try{await onTransfer(t.code,email)}catch{}}}><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="Recipient Nexora email"/><button className="primary small">Send</button></form>}
        </div>
      </div>)}
    </div>
    <div className="quick-actions">
      <button className="secondary" onClick={()=>window.print()}>Print passes</button>
      <button className="secondary" onClick={downloadPass}>Download pass (.html)</button>
    </div>
  </>;
}

function CheckinForm({onSubmit,onCodeSubmit,onFlash}){
  const [result,setResult]=useState('');
  const [scanning,setScanning]=useState(false);
  const videoRef=useRef(null);
  const streamRef=useRef(null);

  const stopCamera=useCallback(()=>{
    if(streamRef.current){streamRef.current.getTracks().forEach(t=>t.stop());streamRef.current=null}
    setScanning(false);
  },[]);

  useEffect(()=>()=>stopCamera(),[stopCamera]);

  async function startCamera(){
    if(!('BarcodeDetector' in window)||!navigator.mediaDevices?.getUserMedia){
      onFlash?.('Live QR camera scanning is unavailable in this browser. Enter the ticket code below.');
      return;
    }
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
      streamRef.current=stream;
      setScanning(true);
      requestAnimationFrame(()=>{if(videoRef.current)videoRef.current.srcObject=stream});
      const detector=new window.BarcodeDetector({formats:['qr_code']});
      const scan=async()=>{
        if(!streamRef.current||!videoRef.current)return;
        try{
          const codes=await detector.detect(videoRef.current);
          if(codes.length&&codes[0].rawValue){
            const code=codes[0].rawValue.trim();
            stopCamera();
            const res=await onCodeSubmit(code);
            setResult(`Checked in ${res.attendee.name} (${code}).`);
            return;
          }
        }catch{}
        if(streamRef.current)setTimeout(scan,350);
      };
      setTimeout(scan,400);
    }catch{
      stopCamera();
      onFlash?.('Camera permission denied or unavailable.');
    }
  }

  return <>
    <div className="modal-title modal-title-row">
      <h2>Check in a ticket</h2>
      <button type="button" className="secondary small" onClick={scanning?stopCamera:startCamera}>{scanning?'Stop camera':'Scan QR camera'}</button>
    </div>
    {scanning&&<div className="scanner-box"><video ref={videoRef} autoPlay playsInline muted/></div>}
    <p className="muted">Enter or scan the guest’s Nexora ticket code to verify and mark it used.</p>
    <form className="form-stack" onSubmit={async e=>{e.preventDefault();try{await onSubmit(e.currentTarget);setResult('Ticket checked in successfully.')}catch{setResult('')}}}><label>Ticket code<input name="code" required placeholder="NX-XXXXXXXX-1"/></label><button className="primary wide">Verify and check in</button></form>
    {result&&<p className="success-message">{result}</p>}
  </>;
}

function AttendeeList({event,rows,onCheckinCode}){
  function exportCsv(){
    downloadCsv(
      `${event.title.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-attendees.csv`,
      ['Attendee','Email','Tier','Quantity','Answers','Booked At','Tickets'],
      rows.map(r=>[r.name,r.email,r.tierName||'',r.quantity,(r.answers||[]).map(a=>`${a.label}: ${a.value}`).join(' | '),r.bookedAt,r.tickets.map(t=>`${t.code}${t.seat?` [${t.seat}]`:''} (${t.status})`).join('; ')])
    );
  }
  return <>
    <div className="modal-title modal-title-row"><h2>{event.title} · registrations</h2>{rows.length>0&&<button className="secondary small" onClick={exportCsv}>Export CSV</button>}</div>
    <div className="table-scroll"><table className="data-table"><thead><tr><th>ATTENDEE</th><th>EMAIL</th><th>QTY</th><th>TICKET CODES</th></tr></thead><tbody>{rows.map(r=><tr key={r.bookingId}><td>{r.name}{r.tierName&&<div className="muted">{r.tierName}</div>}{(r.answers||[]).map((a,i)=><div className="muted" key={i}>{a.label}: {a.value||'—'}</div>)}</td><td>{r.email}</td><td>{r.quantity}</td><td>{r.tickets.map(t=><div className="ticket-inline" key={t.code}><span>{t.code}{t.seat?` · Seat ${t.seat}`:''} · {t.status}</span>{t.status==='valid'&&onCheckinCode&&<button className="text-link" onClick={()=>onCheckinCode(t.code)}>Check in</button>}</div>)}</td></tr>)}</tbody></table></div>{!rows.length&&<Empty title="No registrations yet" text="Confirmed attendees will appear here."/>}
  </>;
}
function Modal({children,onClose}){
  useEffect(()=>{
    const onKey=e=>{if(e.key==='Escape')onClose()};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[onClose]);
  return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><section className="modal" role="dialog" aria-modal="true"><button className="modal-close" onClick={onClose} aria-label="Close">×</button>{children}</section></div>;
}
function Empty({title,text}){return <div className="empty-state"><strong>{title}</strong><span>{text}</span></div>}
