import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import app from '../dist/server/index.js'
const d=new DatabaseSync(':memory:')
d.exec(fs.readFileSync('drizzle/0000_login.sql','utf8'))
const env={DB:{prepare:sql=>({bind:(...p)=>({first:()=>d.prepare(sql).get(...p),run:()=>d.prepare(sql).run(...p)})})}}
const base='https://site.example',phone='+91'+'9'.repeat(10),service='VA'+'a'.repeat(32),sid='SK'+'b'.repeat(32),secret='s'.repeat(32)
let calls=0
global.fetch=async(url,init)=>{
 calls++
 assert.equal(init.headers.Authorization,'Basic '+btoa(sid+':'+secret))
 assert(url.startsWith('https://verify.twilio.com/v2/Services/'+service+'/'))
 if(url.endsWith('Verifications')){assert.equal(init.body.get('Channel'),'sms');assert.equal(init.body.get('To'),phone);return Response.json({sid:'VE'+'a'.repeat(32),status:'pending',to:phone,service_sid:service})}
 assert.equal(init.body.get('VerificationSid'),'VE'+'a'.repeat(32))
 return Response.json({status:init.body.get('Code')==='123456'?'approved':'pending',to:phone,service_sid:service})
}
async function go(path,expected,body,cookie='',origin=base){
 const req=new Request(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',origin,cookie},body:body?JSON.stringify(body):undefined})
 const res=await app.fetch(req,env),html=await res.text()
 assert.equal(res.status,expected,path+' '+html.slice(0,75))
 if(!cookie||expected!==200)assert(!html.includes('tnpsc2027.mixed.2'))
 for(const value of [sid,secret,phone,service])assert(!html.includes(value))
 return [html,res.headers.get('set-cookie')?.split(';')[0]]
}
for(const path of ['/','/setup','/index.html']){
 const [html]=await go(path,200)
 assert.match(html,/Send OTP/)
 assert.doesNotMatch(html,/api key|ownerKey|Twilio|setup key|type="password"/i)
}
await go('/worker/quiz.html',404)
await go('/auth/setup',404,{phone,sid,secret})
await go('/auth/send',503,{phone})
Object.assign(env,{OWNER_PHONE:phone,TWILIO_API_KEY_SID:sid,TWILIO_API_KEY_SECRET:secret,TWILIO_VERIFY_SERVICE_SID:service})
await go('/auth/send',403,{phone},'','https://bad.invalid')
await go('/auth/send',403,{phone:'+12025550102'})
assert.equal(calls,0)
const [,c]=await go('/auth/send',200,{phone:phone.slice(3)})
await go('/auth/check',400,{code:['123456']},c)
await go('/auth/send',429,{phone})
await go('/auth/check',401,{code:'234567'},c)
const [,session]=await go('/auth/check',200,{code:'123456'},c)
assert((await go('/',200,null,session))[0].includes('tnpsc2027.mixed.2'))
await go('/auth/check',401,{code:'123456'},c)
env.OWNER_PHONE='+12025550102'
await go('/auth/session',401,null,session)
env.OWNER_PHONE=phone
await go('/auth/logout',200,{},session)
await go('/auth/session',401,null,session)
d.exec("DELETE FROM access_state WHERE id='cooldown'")
const [,fresh]=await go('/auth/send',200,{phone})
for(let i=0;i<5;i++)await go('/auth/check',401,{code:'999990'},fresh)
await go('/auth/check',401,{code:'123456'},fresh)
for(const v of [phone,sid,secret,service])assert(!JSON.stringify(d.prepare('SELECT * FROM access_state').all()).includes(v))
console.log('PASS authentication and privacy checks')