const enc=new TextEncoder()
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
const digest=async v=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(v)))))
const cookie=(value,age)=>'__Host-tnpsc='+value+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}
function resp(text,status=200,extra={}){return new Response(text,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8',...extra}})}
const page=text=>resp(text,200,{'Content-Type':'text/html; charset=utf-8'})
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
async function seal(secret,value,opening=false){
 const key=await crypto.subtle.importKey('raw',bytes(secret),'AES-GCM',false,['encrypt','decrypt'])
 if(opening){
  const data=bytes(value)
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12))))
 }
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(value)))
 return btoa(String.fromCharCode(...iv,...new Uint8Array(body)))
}
async function tw(c,path,params){
 const r=await fetch('https://verify.twilio.com/v2/Services'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Authorization:'Basic '+btoa(c.sid+':'+c.secret),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params)})
 const data=await r.json()
 return r.ok?data:{error:r.status,code:data.code}
}
async function route(req,env){
 const u=new URL(req.url),path=u.pathname,now=Date.now()
 const owner=env.VERCEL
  ? !!env.SETUP_HASH && await digest(req.headers.get('x-setup-key')||'')===env.SETUP_HASH
  : !!env.OWNER_EMAIL&&!!req.headers.get('oai-authenticated-user-id')&&req.headers.get('oai-authenticated-user-email')?.toLowerCase()===env.OWNER_EMAIL
 const db=(sql,...p)=>env.DB.prepare(sql).bind(...p)
 const get=id=>db('SELECT * FROM access_state WHERE id=?',id).first()
 const read=async id=>{let x=await get(id);return x?.until_ms>now?x:null}
 const raw=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-tnpsc=([0-9a-f]{64})(?:;|$)/)?.[1]
 const token=raw?await digest(raw):''
 const logged=async()=>!!token&&(await read('session'))?.value===token
 const login=mode=>page(LOGIN.replace('__MODE__',mode))
 if(req.method==='GET'){
  if(path==='/auth/session')return resp('',await logged()?200:401)
  if(path==='/'||path==='/index.html'||path==='/setup'){
   if(await logged())return page(QUIZ)
   const config=await get('config')
   if(!config||config.attempts===0){
    if(env.VERCEL)return login(path==='/setup'?'setup':'waiting')
    if(path==='/setup'&&!owner)return resp('',302,{Location:'/signin-with-chatgpt?return_to=%2Fsetup'})
    return login(owner?'setup':'waiting')
   }
   return login('phone')
  }
  return resp('Not found',404)
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==u.origin||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return resp('Request denied',403)
 if(path==='/auth/logout'){
  await db("DELETE FROM access_state WHERE id='session' AND value=?",token).run()
  return resp('Signed out',200,{'Set-Cookie':cookie('',0)})
 }
 const rawBody=await req.text()
 if(rawBody.length>1200)return resp('Request too large',413)
 let body;try{body=JSON.parse(rawBody)}catch{return resp('Invalid request',400)}
 const conf=await get('config')
 const active=conf?.attempts===1
 const setup=path==='/auth/setup'
 if(!active&&(!owner||!conf&&!setup))return resp('Owner setup required',403)
 const reserve=async(id,ms,max)=>db('INSERT INTO access_state(id,value,until_ms,attempts) VALUES(?,?,?,1) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN until_ms<=? THEN 1 ELSE attempts+1 END, until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END WHERE until_ms<=? OR attempts<? RETURNING attempts',id,'',now+ms,now,now,now,max).first()
 if(setup||path==='/auth/send'){
  if(setup&&(!owner||active))return resp('Setup unavailable',403)
  const phone=String(body?.phone||'').replace(/[\s()-]/g,'')
  if(!/^\+[1-9][0-9]{7,14}$/.test(phone))return resp('Enter a mobile number with country code.',400)
  let c=conf?await seal(env.CONFIG_KEY,conf.value,true):null
  if(!setup&&phone!==c.phone)return resp('Cannot send a code to this number.',403)
  if(setup&&(!/^SK[0-9a-f]{32}$/i.test(body.sid)||!/^[!-~]{16,128}$/.test(body.secret)))return resp('Check your Twilio API key SID and secret.',400)
  if(!await reserve('cooldown',60000,1)||!await reserve('hour',3600000,5)||!await reserve('day',86400000,12))return resp('Send limit reached. Wait at least a minute before trying again.',429)
  if(setup){
   if(c?.sid!==body.sid||c.secret!==body.secret){
    c={sid:body.sid,secret:body.secret}
    const result=await tw(c,'',{FriendlyName:'TNPSC Group4',CodeLength:'6'})
    if(!/^VA[0-9a-f]{32}$/i.test(result.sid))return resp('Twilio could not create the Verify service. Check the API key and its permissions.',422)
    c.service=result.sid
   }
   c.phone=phone
   const saved=await db("INSERT INTO access_state(id,value,until_ms,attempts) VALUES('config',?,0,0) ON CONFLICT(id) DO UPDATE SET value=excluded.value WHERE attempts=0 RETURNING id",await seal(env.CONFIG_KEY,c)).first()
   if(!saved)return resp('Already configured',409)
  }
  const result=await tw(c,'/'+c.service+'/Verifications',{Channel:'sms',To:c.phone})
  if(result.status!=='pending'||!/^VE[0-9a-f]{32}$/i.test(result.sid))return resp(owner?'SMS failed. Check Twilio delivery permissions, trial recipients and credit.':'SMS unavailable. Try later.',502)
  const challenge=random()
  await db("INSERT OR REPLACE INTO access_state(id,value,until_ms,attempts) VALUES('challenge',?,?,0)",await digest(challenge)+':'+result.sid,now+600000).run()
  return resp('Sent',200,{'Set-Cookie':cookie(challenge,600)})
 }
 if(path!=='/auth/check')return resp('Not found',404)
 if(!token||!/^\d{6}$/.test(body?.code))return resp('Enter six digits.',400)
 const challenge=await db("UPDATE access_state SET attempts=attempts+1 WHERE id='challenge' AND until_ms>? AND attempts<5 AND substr(value,1,44)=? RETURNING value",now,token).first()
 if(!challenge)return resp('Request a new code. This one expired or reached its attempt limit.',401)
 const c=await seal(env.CONFIG_KEY,conf.value,true)
 const result=await tw(c,'/'+c.service+'/VerificationCheck',{VerificationSid:challenge.value.slice(45),Code:body.code})
 if(result.status!=='approved'||result.to!==c.phone||result.service_sid!==c.service)return resp('Incorrect or expired code. Try again.',401)
 const used=await db("DELETE FROM access_state WHERE id='challenge' AND value=? AND until_ms>? RETURNING id",challenge.value,Date.now()).first()
 if(!used)return resp('Request a new code.',401)
 const valid=await db("UPDATE access_state SET attempts=1 WHERE id='config' AND value=? RETURNING id",conf.value).first()
 if(!valid)return resp('Setup changed. Please retry.',409)
 const session=random()
 await db("INSERT OR REPLACE INTO access_state(id,value,until_ms) VALUES('session',?,?)",await digest(session),Date.now()+28800000).run()
 return resp('Approved',200,{'Set-Cookie':cookie(session,28800)})
}
export default {async fetch(req,env){try{return await route(req,env)}catch{return resp('Service unavailable. Please try again later.',503)}}}
