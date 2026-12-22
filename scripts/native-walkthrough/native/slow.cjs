const {chromium}=require(process.env.HOME+'/Code/GitHub/walkthrough-studio/node_modules/playwright'),{port}=require('./launch.cjs'),fs=require('fs')
;(async()=>{
const b=await chromium.launch({channel:'chrome',args:['--mute-audio','--enable-unsafe-swiftshader']})
const q=process.argv.slice(3)
async function run(){
while(q.length){
 const part=q.shift(),[id,route]=part.split('='),k=id+(route?.replace(/[^a-z0-9]/gi,'-')||'')
 const page=await b.newPage({viewport:{width:1440,height:860}})
 page.on('pageerror',e=>console.error(id,e.message.slice(0,120)))
 try{
 await page.goto('http://127.0.0.1:'+port(id)+(route||'/'),{waitUntil:'domcontentloaded',timeout:100000});await page.waitForTimeout(27000)
 fs.writeFileSync(process.argv[2]+'/log/'+k+'.txt',await page.evaluate(()=>location.href+'\n'+document.querySelector("pre")?.textContent+" "+document.body.innerText.slice(0,2800)+'\n---\n'+[...document.querySelectorAll('a,button,input,summary,h1,h2,dialog,[role="tab"]')].filter(e=>e.getClientRects().length).slice(0,120).map(e=>[e.tagName,e.id,e.getAttribute('class')?.slice(0,55),e.getAttribute('href'),e.getAttribute('aria-label'),e.innerText?.trim()?.slice(0,64)].join(' ')).join('\n')))
 await page.screenshot({path:process.argv[2]+'/log/'+k+'.jpg'})
 console.log(k,await page.title())
 }catch(e){console.error(id,e.message.slice(0,120))}finally{await page.close()}
}}
await Promise.all(Array.from({length:4},run));await b.close()
})()
