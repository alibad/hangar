// FlutterFire begins session restoration during initializeAuth, before Dart
// can request its emulator. Preload the same Firebase modules locally so the
// very first request, including on refresh, uses the anonymous test project.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const root = require('./launches/doit.json').static
const file = path.join(root, 'index.html')
const version = '12.15.0'
if(!fs.readFileSync(path.join(root, 'main.dart.js'), 'utf8').includes(version)){
  throw Error('Check the Firebase JS version requested by FlutterFire before packaging.')
}
const dir = path.join(root, 'firebase-sdk', version)
fs.mkdirSync(dir, {recursive:true})
const base = 'https://www.gstatic.com/firebasejs/' + version + '/'
const modules = ['app','auth','firestore-pipelines','analytics','remote-config']
for(const name of modules){
  const filename = 'firebase-' + name + '.js'
  const dest = path.join(dir,filename)
  if(fs.existsSync(dest))continue
  const source = execFileSync('curl', ['--retry','2','-fsSL',base+filename],{encoding:'utf8',maxBuffer:8*1024*1024})
  fs.writeFileSync(dest,source.replaceAll(base,'./'))
}
const html = fs.readFileSync(file,'utf8').replace(/\s*<meta http-equiv="Content-Security-Policy"[\s\S]*?<base href=/,'\n  <base href=')
const bootstrap = `
import * as core from './firebase-sdk/${version}/firebase-app.js'
import * as auth from './firebase-sdk/${version}/firebase-auth.js'
import * as db from './firebase-sdk/${version}/firebase-firestore-pipelines.js'
import * as analytics from './firebase-sdk/${version}/firebase-analytics.js'
import * as config from './firebase-sdk/${version}/firebase-remote-config.js'
window.firebase_core = core
window.firebase_firestore = db
window.firebase_analytics = analytics
window.firebase_remote_config = config
window.firebase_auth = {
  ...auth,
  initializeAuth(app, options) {
    if (app.options.projectId !== 'demo-doit-hangar') throw Error('Local guest project required')
    const instance = auth.initializeAuth(app, options)
    if (!instance.emulatorConfig) {
      auth.connectAuthEmulator(instance, 'http://127.0.0.1:19099', {disableWarnings:true})
    }
    return instance
  }
}
await import('./flutter_bootstrap.js')
`
fs.writeFileSync(path.join(root,'local-firebase.js'),bootstrap)
fs.writeFileSync(file,html.replace('<head>', `<head>
  <meta http-equiv="Content-Security-Policy" content="connect-src 'self' http://127.0.0.1:19099 http://127.0.0.1:18082 http://127.0.0.1:3370">`).replace('<script src="flutter_bootstrap.js" async>', '<script type="module" src="local-firebase.js">'))
