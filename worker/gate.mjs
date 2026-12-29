const enc=new TextEncoder()
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
const digest=async v=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(v)))))
const cookie=(value,age)=>'__Host-tnpsc='+value+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}
function resp(text,status=200,extra={}){return new Response(text,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8',...extra}})}
const page=text=>resp(text,200,{'Content-Type':'text/html; charset=utf-8'})
function normalize(phone){
 const s=String(phone??'').replace(/[\s()-]/g,'')
 return /^[6-9]\d{9}$/.test(s)?'+91'+s:s
}
async function tw(c,path,params){
 const r=await fetch('https://verify.twilio.com/v2/Services'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Authorization:'Basic '+btoa(c.sid+':'+c.secret),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params)})
 const data=await r.json()
 return r.ok?data:{error:r.status,code:data.code}
}
async function route(req,env){
 const u=new URL(req.url),path=u.pathname,now=Date.now()
 const c={phone:normalize(env.OWNER_PHONE),sid:env.TWILIO_API_KEY_SID?.trim(),secret:env.TWILIO_API_KEY_SECRET?.trim(),service:env.TWILIO_VERIFY_SERVICE_SID?.trim()}
 const ready=/^\+[1-9]\d{7,14}$/.test(c.phone)&&/^SK[0-9a-f]{32}$/i.test(c.sid)&&/^[!-~]{16,128}$/.test(c.secret||'')&&/^VA[0-9a-f]{32}$/i.test(c.service)
 const scope=ready?await digest(JSON.stringify(c)):''
 const db=(sql,...p)=>env.DB.prepare(sql).bind(...p)
 const get=id=>db('SELECT * FROM access_state WHERE id=?',id).first()
 const read=async id=>{let x=await get(id);return x?.until_ms>now?x:null}
 const raw=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-tnpsc=([0-9a-f]{64})(?:;|$)/)?.[1]
 const token=raw?await digest(scope+raw):''
 const logged=async()=>ready&&!!token&&(await read('session'))?.value===token
 if(req.method==='GET'){
  if(path==='/auth/session')return resp('',await logged()?200:401)
  if(path==='/'||path==='/index.html'||path==='/setup'){
   if(await logged())return page(QUIZ)
   return page(LOGIN)
  }
  return resp('Not found',404)
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==u.origin||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return resp('Request denied',403)
 if(path==='/auth/logout'){
  await db("DELETE FROM access_state WHERE id='session' AND value=?",token).run()
  return resp('Signed out',200,{'Set-Cookie':cookie('',0)})
 }
 if(!['/auth/send','/auth/check'].includes(path))return resp('Not found',404)
 if(!ready)return resp('SMS login is not configured yet. Please contact the site owner.',503)
 const rawBody=await req.text()
 if(rawBody.length>1200)return resp('Request too large',413)
 let body;try{body=JSON.parse(rawBody)}catch{return resp('Invalid request',400)}
 const reserve=async(id,ms,max)=>db('INSERT INTO access_state(id,value,until_ms,attempts) VALUES(?,?,?,1) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN until_ms<=? THEN 1 ELSE attempts+1 END, until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END WHERE until_ms<=? OR attempts<? RETURNING attempts',id,'',now+ms,now,now,now,max).first()
 if(path==='/auth/send'){
  const phone=normalize(body?.phone)
  if(!/^\+[1-9]\d{7,14}$/.test(phone))return resp('Enter a valid mobile number.',400)
  if(phone!==c.phone)return resp('Cannot send a code to this number.',403)
  if(!await reserve('cooldown',60000,1)||!await reserve('hour',3600000,5)||!await reserve('day',86400000,12))return resp('Send limit reached. Wait at least a minute before trying again.',429)
  const result=await tw(c,'/'+c.service+'/Verifications',{Channel:'sms',To:c.phone})
  if(result.error===429)return resp('SMS limit reached. Please try again later.',429)
  if(result.status!=='pending'||result.to!==c.phone||result.service_sid!==c.service||!/^VE[0-9a-f]{32}$/i.test(result.sid))return resp('SMS unavailable. Try later.',502)
  const challenge=random()
  await db("INSERT OR REPLACE INTO access_state(id,value,until_ms,attempts) VALUES('challenge',?,?,0)",await digest(scope+challenge)+':'+result.sid,now+600000).run()
  return resp('Sent',200,{'Set-Cookie':cookie(challenge,600)})
 }
 if(path!=='/auth/check')return resp('Not found',404)
 if(!token||typeof body?.code!=='string'||!/^\d{6}$/.test(body?.code))return resp('Enter six digits.',400)
 const challenge=await db("UPDATE access_state SET attempts=attempts+1 WHERE id='challenge' AND until_ms>? AND attempts<5 AND substr(value,1,44)=? RETURNING value",now,token).first()
 if(!challenge)return resp('Request a new code. This one expired or reached its attempt limit.',401)
 const result=await tw(c,'/'+c.service+'/VerificationCheck',{VerificationSid:challenge.value.slice(45),Code:body.code})
 if(result.error===429)return resp('Too many verification attempts. Try again later.',429)
 if(result.error&&![400,404].includes(result.error))return resp('SMS verification is temporarily unavailable.',502)
 if(result.status!=='approved'||result.to!==c.phone||result.service_sid!==c.service)return resp('Incorrect or expired code. Try again.',401)
 const used=await db("DELETE FROM access_state WHERE id='challenge' AND value=? AND until_ms>? RETURNING id",challenge.value,Date.now()).first()
 if(!used)return resp('Request a new code.',401)
 const session=random()
 await db("INSERT OR REPLACE INTO access_state(id,value,until_ms) VALUES('session',?,?)",await digest(scope+session),Date.now()+28800000).run()
 return resp('Approved',200,{'Set-Cookie':cookie(session,28800)})
}
export default {async fetch(req,env){try{return await route(req,env)}catch{return resp('Service unavailable. Please try again later.',503)}}}
