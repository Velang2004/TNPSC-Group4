import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import app from '../dist/server/index.js'
const d=new DatabaseSync(':memory:')
d.exec(fs.readFileSync('drizzle/0000_login.sql','utf8'))
const env={DB:{prepare:sql=>({bind:(...p)=>({first:()=>d.prepare(sql).get(...p),run:()=>d.prepare(sql).run(...p)})})},CONFIG_KEY:btoa('K'.repeat(32)),OWNER_EMAIL:'test@example.invalid'}
const base='https://site.example',phone='+12025550101',service='VA'+'a'.repeat(32),sid='SK'+'b'.repeat(32),secret='s'.repeat(32)
let calls=0
global.fetch=async(url,init)=>{
 calls++
 if(url.endsWith('Services'))return Response.json({sid:service})
 if(url.endsWith('Verifications')){assert.equal(init.body.get('To'),phone);return Response.json({sid:'VE'+'a'.repeat(32),status:'pending'})}
 return Response.json({status:init.body.get('Code')==='123456'?'approved':'pending',to:phone,service_sid:service})
}
async function go(path,expected,body,owner=false,cookie='',origin=base){
 const req=new Request(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',origin,cookie,...(owner?{'oai-authenticated-user-id':'test','oai-authenticated-user-email':env.OWNER_EMAIL}:{})},body:body?JSON.stringify(body):undefined})
 const res=await app.fetch(req,env);const html=await res.text()
 assert.equal(res.status,expected,path+' '+html.slice(0,75))
 if(!cookie||expected!==200)assert(!html.includes('tnpsc2027.mixed.2'))
 return [html,res.headers.get('set-cookie')?.split(';')[0]]
}
await go('/',200);await go('/setup',302);await go('/worker/quiz.html',404);await go('/index.html',200)
const setup={phone,sid,secret}
await go('/auth/setup',403,setup)
await go('/auth/setup',403,setup,true,'','https://bad.invalid')
assert.equal(calls,0)
let [,c]=await go('/auth/setup',200,setup,true)
await go('/auth/send',429,{phone},true)
await go('/auth/check',401,{code:'234567'},true,c)
await go('/auth/check',403,{code:'123456'},false,c)
let [,session]=await go('/auth/check',200,{code:'123456'},true,c)
assert((await go('/',200,null,false,session))[0].includes('tnpsc2027.mixed.2'))
await go('/auth/setup',403,setup,true)
await go('/auth/check',401,{code:'123456'},true,c)
await go('/auth/logout',200,{},false,session)
await go('/auth/session',401,null,false,session)
await go('/auth/send',403,{phone:'+12025550102'})
d.exec("DELETE FROM access_state WHERE id='cooldown'")
let [,fresh]=await go('/auth/send',200,{phone})
for(let i=0;i<5;i++)await go('/auth/check',401,{code:'999990'},false,fresh)
await go('/auth/check',401,{code:'123456'},false,fresh)
assert(!JSON.stringify(d.prepare('SELECT * FROM access_state').all()).includes(phone))
console.log('PASS authentication and privacy checks')



