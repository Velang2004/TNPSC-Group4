import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {openState} from '../lib/state.mjs'
import worker from '../dist/server/index.js'
const schema=readFileSync(resolve(process.cwd(),'drizzle/0000_login.sql'),'utf8')
export default {
 async fetch(request){
  let DB
  try{
   const url=new URL(request.url)
   const route=url.searchParams.get('route')
   if(url.pathname==='/api/index'||url.pathname==='/api/index.mjs')url.pathname=route==='home'?'/':'/'+(route||'missing')
   url.search=''
   const req=new Request(url,request)
   DB=await openState(schema)
   return await worker.fetch(req,{DB,
    OWNER_PHONE:process.env.OWNER_PHONE,
    TWILIO_API_KEY_SID:process.env.TWILIO_API_KEY_SID,
    TWILIO_API_KEY_SECRET:process.env.TWILIO_API_KEY_SECRET,
    TWILIO_VERIFY_SERVICE_SID:process.env.TWILIO_VERIFY_SERVICE_SID
   })
  }catch{
   return new Response('Sign-in temporarily unavailable.',{status:503,headers:{'Cache-Control':'private, no-store'}})
  }finally{DB?.close()}
 }
}