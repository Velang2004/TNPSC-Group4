import fs from 'node:fs'
const read=file=>fs.readFileSync('worker/'+file,'utf8')
const quiz=read('quiz.html').replace('<div class="row tools">','<div class="row tools"><button id="logout" onclick="endLogin()">Log out</button>').replace('</style>','@media(max-width:515px){.bar:has(.homenav) .brand{display:none}.bar:has(.homenav) .tools{width:100%;justify-content:space-between}}@media(max-width:390px){.brand .logo{display:none}.brand{font-size:14px}}</style>').replace('</script>',()=>read('session.js')+'</script>')
const login=read('login.html')
if(/API key|ownerKey|X-Setup-Key|Twilio/i.test(login)||!quiz.includes('id="logout"'))throw Error('Missing login controls')
for(const page of [quiz,login])new Function(page.split('<script>')[1].split('</script>')[0])
fs.mkdirSync('dist/server',{recursive:true})
fs.writeFileSync('dist/server/index.js',read('gate.mjs')+'\nconst LOGIN='+JSON.stringify(login)+';\nconst QUIZ='+JSON.stringify(quiz)+';')
