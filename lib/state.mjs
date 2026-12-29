import {DatabaseSync} from 'node:sqlite'
import {get,put} from '@vercel/blob'

// Persist the single owner's small set of records in one private, versioned object.
// Every mutating SQL statement must commit before the Worker can act on it.
export async function openState(schema,storage={get,put}){
 const path='owner/access-state-v1.json'
 const file=await storage.get(path,{access:'private',useCache:false})
 if(file&&file.statusCode!==200)throw Error('Cannot load login state')
 let etag=file?.blob?.etag
 if(file&&!etag)throw Error('State version missing')
 const records=file?await new Response(file.stream).json():[]
 const db=new DatabaseSync(':memory:')
 db.exec(schema)
 const insert=db.prepare('INSERT INTO access_state (id,value,until_ms,attempts) VALUES(?,?,?,?)')
 for(const row of records)insert.run(row.id,row.value,row.until_ms,row.attempts)
 async function save(){
  const body=JSON.stringify(db.prepare('SELECT * FROM access_state').all())
  const next=await storage.put(path,body,{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})})
  etag=next.etag
  if(!etag)throw Error('State write unconfirmed')
 }
 return {close:()=>db.close(),prepare(sql){
  const statement=db.prepare(sql)
  return {bind(...args){
   const execute=async method=>{
    const before=db.prepare('SELECT total_changes() AS n').get().n
    const result=statement[method](...args)
    if(db.prepare('SELECT total_changes() AS n').get().n!==before)await save()
    return result
   }
   return {first:()=>execute('get'),run:()=>execute('run')}
  }}
 }}
}