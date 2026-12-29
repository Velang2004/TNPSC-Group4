
async function endLogin(){
 if(mode==='quiz')home()
 document.body.style.visibility='hidden'
 try{let r=await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error();location.replace('/')}catch{document.body.style.visibility='';alert('Reconnect to log out.')}
}
async function confirmLogin(){
 try{let r=await fetch('/auth/session',{cache:'no-store'});if(r.ok){document.body.style.visibility='';return}}catch{}
 document.body.style.visibility='hidden';location.replace('/')
}
addEventListener('pagehide',()=>document.body.style.visibility='hidden')
addEventListener('pageshow',ev=>{if(ev.persisted)confirmLogin()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)document.body.style.visibility='hidden';else confirmLogin()})
setInterval(()=>{if(!document.hidden)confirmLogin()},60000)
