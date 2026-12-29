import {openState} from '../lib/state.mjs'
import app from '../dist/server/index.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
const key=randomBytes(32).toString('hex')
const env={VERCEL:true,CONFIG_KEY:randomBytes(32).toString('base64'),SETUP_HASH:createHash('sha256').update(key).digest('base64')}
let saved,version=0
const storage={
 get:async()=>saved?{statusCode:200,blob:{etag:String(version)},stream:new Response(saved).body}:null,
 put:async(p,v,opts)=>{assert.equal(opts.access,'private');if(saved)assert.equal(opts.ifMatch,String(version));saved=v;return {etag:String(++version)}}
}
const base='https://tnpsc.example'
const schema=fs.readFileSync('drizzle/0000_login.sql','utf8')
async function visit(path,body,owner=false,cookie=''){
 const DB=await openState(schema,storage)
 const headers={'content-type':'application/json',origin:base,cookie,'oai-authenticated-user-id':'spoof','oai-authenticated-user-email':'spoof'}
 if(owner)headers['x-setup-key']=key
 const res=await app.fetch(new Request(base+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),{...env,DB})
 DB.close()
 return res
}
const service='VA'+'1'.repeat(32),phone='+12025550101',credentials={phone,sid:'SK'+'1'.repeat(32),secret:'a'.repeat(32)}
global.fetch=async url=>Response.json(url.endsWith('Services')?{sid:service}:url.endsWith('Verifications')?{sid:'VE'+'1'.repeat(32),status:'pending'}:{status:'approved',service_sid:service,to:phone})
assert.match(await (await visit('/setup')).text(),/Private setup key/)
assert.equal((await visit('/auth/setup',credentials)).status,403)
const send=await visit('/auth/setup',credentials,true)
assert.equal(send.status,200)
const code={code:'123456'}
const challenge=send.headers.get('set-cookie').split(';')[0]
assert.equal((await visit('/auth/check',code,false,challenge)).status,403)
const ok=await visit('/auth/check',code,true,challenge)
assert.equal(ok.status,200)
const session=ok.headers.get('set-cookie').split(';')[0]
assert.match(await (await visit('/',null,false,session)).text(),/tnpsc2027.mixed.2/)
assert.doesNotMatch(await (await visit('/')).text(),/tnpsc2027.mixed.2/)
assert.equal((await visit('/auth/setup',credentials,true)).status,403)
assert.equal((await visit('/auth/logout',{},false,session)).status,200)
assert.equal((await visit('/auth/session',null,false,session)).status,401)
assert(!saved.includes(phone))
console.log('PASS Vercel access and storage tests')