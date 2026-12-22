// Local import only. Reads an existing snapshot and never submits a report request.
import { sign, randomUUID } from 'node:crypto';
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
const appId = process.env.DOIT_APPLE_ID;
const clean = s => s.trim().toLowerCase().replace(/\s+/g, ' ');
export function appleTotals(files, startDate, endDate, appId = process.env.DOIT_APPLE_ID) {
  const out = {appId, startDate, endDate, impressions:null, views:null, first:null, searchFirst:null};
  const add = (k,n) => {out[k]=(out[k]??0)+n;};
  for (const text of files) {
    const [line,...rows]=text.trimEnd().split(/\r?\n/);
    const columns=line.split('\t').map(clean);
    if (!['date','app apple identifier','counts','source type'].every(k=>columns.includes(k)) ||
      !['event','download type'].some(k=>columns.includes(k))) throw Error('Unexpected Apple columns');
    for(const row of rows.filter(Boolean)) {
      const values=row.split('\t');
      const get=k=>clean(values[columns.indexOf(k)]??'');
      if(get('app apple identifier')!==appId || !/^\d{4}-\d{2}-\d{2}$/.test(get('date')) || !/^\d+$/.test(get('counts'))) throw Error('Unexpected Apple row');
      if(get('date')<startDate || get('date')>endDate) continue;
      const n=Number(get('counts'));
      if(get('event')==='impression') add('impressions',n);
      if(get('event')==='page view' && get('page type')==='product page') add('views',n);
      if(get('download type')==='first-time download'){
        add('first',n);
        if(get('source type')==='app store search') add('searchFirst',n);
      }
    }
  }
  return out;
}
async function main() {
  const home=homedir(), root=process.env.DONE_OS_ROOT || resolve('../../done_os');
  const cfg=await readFile(join(root,'.shiprc'),'utf8');
  const key=name=>cfg.match(new RegExp('^'+name+'=(.*)$','m'))[1].trim().replace(/^["']|["']$/g,'');
  const id=key('ASC_KEY_ID'), iat=Math.floor(Date.now()/1000)-30;
  const b=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
  const body=b({alg:'ES256',kid:id,typ:'JWT'})+'.'+b({iss:key('ASC_ISSUER_ID'),iat,exp:iat+900,aud:'appstoreconnect-v1'});
  const priv=await readFile(join(home,'.appstoreconnect','private_keys','AuthKey_'+id+'.p8'));
  const token=body+'.'+sign('sha256',Buffer.from(body),{key:priv,dsaEncoding:'ieee-p1363'}).toString('base64url');
  async function list(path){
    let url='https://api.appstoreconnect.apple.com/v1/'+path;
    const rows=[];
    while(url){
      if(new URL(url).origin!=='https://api.appstoreconnect.apple.com') throw Error('Unexpected pagination');
      const res=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
      if(!res.ok) throw Error('Apple returned HTTP '+res.status);
      const json=await res.json();
      rows.push(...json.data);
      url=json.links?.next;
    }
    return rows;
  }
  const req=(await list('apps/'+appId+'/analyticsReportRequests')).filter(x=>x.attributes.accessType==='ONE_TIME_SNAPSHOT');
  if(req.length!==1) throw Error('Expected one existing Doit Quest snapshot');
  const reports=await list('analyticsReportRequests/'+req[0].id+'/reports?limit=200');
  const files=[], seen=new Set(), ready=new Set();
  for(const title of ['App Downloads Standard','App Store Discovery and Engagement Standard']){
    const report=reports.find(x=>x.attributes.name===title);
    if(!report) throw Error('Missing '+title);
    const instances=await list('analyticsReports/'+report.id+'/instances?filter[granularity]=DAILY&limit=200');
    console.log(title,instances.length,'daily instances');
    for(const item of instances){
      const segments=await list('analyticsReportInstances/'+item.id+'/segments');
      for(const {id,attributes} of segments){
        if(seen.has(id)) continue;
        seen.add(id);
        ready.add(title);
        const url=new URL(attributes.url);
        if(url.protocol!=='https:') throw Error('Invalid segment URL');
        const res=await fetch(url,{signal:AbortSignal.timeout(30000)});
        if(!res.ok) throw Error('Segment HTTP '+res.status);
        files.push(gunzipSync(Buffer.from(await res.arrayBuffer()),{maxOutputLength:64000000}).toString());
      }
    }
  }
  if(!files.length) return console.log('No published segments. Preserving prior data.');
  const data={complete:ready.size===2,...appleTotals(files,'2026-11-19','2026-12-16'),asOf:new Date().toISOString().slice(0,10)};
  const dir=process.env.DOIT_REPORT_DIR || join(home,'betenshi','doit');
  await mkdir(dir,{recursive:true,mode:0o700});
  const tmp=join(dir,randomUUID());
  await writeFile(tmp,JSON.stringify(data),{mode:0o600});
  await rename(tmp,join(dir,'apple.json'));
  console.log(data);
}
if(process.argv[1]===fileURLToPath(import.meta.url)) main().catch(e=>{
  console.error(e.message.replace(/https?:\S+/g,'[URL]'));process.exitCode=1;
});
