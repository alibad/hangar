// Use the product's built-in taxonomy in a local Firestore emulator.
const fs = require('node:fs')
const root = require('../launches/material.json').cwd
const ts = require(root+'/node_modules/typescript')
const text = fs.readFileSync(root+'/src/lib/data/sectors.ts', 'utf8')
const js = ts.transpileModule(text, {compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020}}).outputText
const data = {}
require('node:vm').runInNewContext(js,{exports:data})
function field(v) {
  if (Array.isArray(v)) return {arrayValue:{values:v.map(field)}}
  if (typeof v === 'object') return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,v]) => [k,field(v)]))}}
  return {[({string:'stringValue',number:'integerValue',boolean:'booleanValue'})[typeof v]]:v}
}
async function seed() {
 const base='projects/demo-hangar/databases/(default)/documents'
 const writes=[]
 for (const group of ['Sectors','Areas','Applications']) {
   for (const doc of data['default'+group]) {
     const name=base+'/'+group.toLowerCase()+'/'+data.generateId(doc.name)
     writes.push({update:{name,fields:field(doc).mapValue.fields}})
   }
 }
 for (const [id,color,finish,slip,tint] of [
   ['shore','Sand','Matte','R11','#bcaa8c'], ['slate','Grey','Textured','R10','#5e6c74'],
   ['clay','Terracotta','Matte','R10','#b77860']
 ]) {
   const texture = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480"><filter id="grain"><feTurbulence baseFrequency=".38" numOctaves="3" stitchTiles="stitch"/></filter><rect width="100%" height="100%" fill="${tint}"/><rect width="100%" height="100%" opacity=".22" filter="url(#grain)"/><path d="M0 240H480M240 0V480" stroke="#eeeadd" stroke-width="3"/></svg>`
   const thumbnail = 'data:image/svg+xml,' + encodeURIComponent(texture)
   const product = {name:id[0].toUpperCase()+id.slice(1),brand:'Sample collection',series:'Coast',active:true,
     category:'floor-tiles',format:'60 × 60 cm',finish,colors:[color],images:{thumbnail,gallery:[thumbnail]},
     suitableFor:{sectors:['education'],areas:['bathroom','classroom'],applications:['floor']},
     technical:{slipResistance:slip,glazed:true,frostResistant:false,waterAbsorption:1}}
   writes.push({update:{name:base+'/products/'+id,fields:field(product).mapValue.fields}})
 }
 for(let i=0;i<90;i++) {
   const result=await fetch('http://127.0.0.1:9498/v1/'+base+':commit',{method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({writes})}).catch(()=>null)
   if (result?.ok) return
   if (result) throw Error(await result.text())
   await new Promise(r=>setTimeout(r,500))
 }
 throw Error('Material taxonomy emulator did not start')
}
seed()
