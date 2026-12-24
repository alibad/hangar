(()=>{var Y=Uint8Array,te=Uint16Array,Ge=Int32Array,He=new Y([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),$e=new Y([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),an=new Y([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),hn=function(e,n){for(var i=new te(31),r=0;r<31;++r)i[r]=n+=1<<e[r-1];for(var o=new Ge(i[30]),r=1;r<30;++r)for(var s=i[r];s<i[r+1];++s)o[s]=s-i[r]<<5|r;return{b:i,r:o}},pn=hn(He,2),Un=pn.b,De=pn.r;Un[28]=258,De[258]=28;var vn=hn($e,0),Vn=vn.b,on=vn.r,Ze=new te(32768);for(C=0;C<32768;++C)ue=(C&43690)>>1|(C&21845)<<1,ue=(ue&52428)>>2|(ue&13107)<<2,ue=(ue&61680)>>4|(ue&3855)<<4,Ze[C]=((ue&65280)>>8|(ue&255)<<8)>>1;var ue,C,Ee=(function(e,n,i){for(var r=e.length,o=0,s=new te(n);o<r;++o)e[o]&&++s[e[o]-1];var h=new te(n);for(o=1;o<n;++o)h[o]=h[o-1]+s[o-1]<<1;var d;if(i){d=new te(1<<n);var b=15-n;for(o=0;o<r;++o)if(e[o])for(var y=o<<4|e[o],u=n-e[o],x=h[e[o]-1]++<<u,A=x|(1<<u)-1;x<=A;++x)d[Ze[x]>>b]=y}else for(d=new te(r),o=0;o<r;++o)e[o]&&(d[o]=Ze[h[e[o]-1]++]>>15-e[o]);return d}),me=new Y(288);for(C=0;C<144;++C)me[C]=8;var C;for(C=144;C<256;++C)me[C]=9;var C;for(C=256;C<280;++C)me[C]=7;var C;for(C=280;C<288;++C)me[C]=8;var C,Ie=new Y(32);for(C=0;C<32;++C)Ie[C]=5;var C,Rn=Ee(me,9,0);var jn=Ee(Ie,5,0);var dn=function(e){return(e+7)/8|0},gn=function(e,n,i){return(n==null||n<0)&&(n=0),(i==null||i>e.length)&&(i=e.length),new Y(e.subarray(n,i))};var Bn=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],Ue=function(e,n,i){var r=new Error(n||Bn[e]);if(r.code=e,Error.captureStackTrace&&Error.captureStackTrace(r,Ue),!i)throw r;return r};var he=function(e,n,i){i<<=n&7;var r=n/8|0;e[r]|=i,e[r+1]|=i>>8},Ce=function(e,n,i){i<<=n&7;var r=n/8|0;e[r]|=i,e[r+1]|=i>>8,e[r+2]|=i>>16},qe=function(e,n){for(var i=[],r=0;r<e.length;++r)e[r]&&i.push({s:r,f:e[r]});var o=i.length,s=i.slice();if(!o)return{t:yn,l:0};if(o==1){var h=new Y(i[0].s+1);return h[i[0].s]=1,{t:h,l:1}}i.sort(function(L,O){return L.f-O.f}),i.push({s:-1,f:25001});var d=i[0],b=i[1],y=0,u=1,x=2;for(i[0]={s:-1,f:d.f+b.f,l:d,r:b};u!=o-1;)d=i[i[y].f<i[x].f?y++:x++],b=i[y!=u&&i[y].f<i[x].f?y++:x++],i[u++]={s:-1,f:d.f+b.f,l:d,r:b};for(var A=s[0].s,r=1;r<o;++r)s[r].s>A&&(A=s[r].s);var E=new te(A+1),I=Ne(i[u-1],E,0);if(I>n){var r=0,M=0,N=I-n,a=1<<N;for(s.sort(function(O,w){return E[w.s]-E[O.s]||O.f-w.f});r<o;++r){var S=s[r].s;if(E[S]>n)M+=a-(1<<I-E[S]),E[S]=n;else break}for(M>>=N;M>0;){var X=s[r].s;E[X]<n?M-=1<<n-E[X]++-1:++r}for(;r>=0&&M;--r){var k=s[r].s;E[k]==n&&(--E[k],++M)}I=n}return{t:new Y(E),l:I}},Ne=function(e,n,i){return e.s==-1?Math.max(Ne(e.l,n,i+1),Ne(e.r,n,i+1)):n[e.s]=i},sn=function(e){for(var n=e.length;n&&!e[--n];);for(var i=new te(++n),r=0,o=e[0],s=1,h=function(b){i[r++]=b},d=1;d<=n;++d)if(e[d]==o&&d!=n)++s;else{if(!o&&s>2){for(;s>138;s-=138)h(32754);s>2&&(h(s>10?s-11<<5|28690:s-3<<5|12305),s=0)}else if(s>3){for(h(o),--s;s>6;s-=6)h(8304);s>2&&(h(s-3<<5|8208),s=0)}for(;s--;)h(o);s=1,o=e[d]}return{c:i.subarray(0,r),n}},Te=function(e,n){for(var i=0,r=0;r<n.length;++r)i+=e[r]*n[r];return i},mn=function(e,n,i){var r=i.length,o=dn(n+2);e[o]=r&255,e[o+1]=r>>8,e[o+2]=e[o]^255,e[o+3]=e[o+1]^255;for(var s=0;s<r;++s)e[o+s+4]=i[s];return(o+4+r)*8},ln=function(e,n,i,r,o,s,h,d,b,y,u){he(n,u++,i),++o[256];for(var x=qe(o,15),A=x.t,E=x.l,I=qe(s,15),M=I.t,N=I.l,a=sn(A),S=a.c,X=a.n,k=sn(M),L=k.c,O=k.n,w=new te(19),v=0;v<S.length;++v)++w[S[v]&31];for(var v=0;v<L.length;++v)++w[L[v]&31];for(var g=qe(w,7),T=g.t,j=g.l,U=19;U>4&&!T[an[U-1]];--U);var W=y+5<<3,Q=Te(o,me)+Te(s,Ie)+h,D=Te(o,A)+Te(s,M)+h+14+3*U+Te(w,T)+2*w[16]+3*w[17]+7*w[18];if(b>=0&&W<=Q&&W<=D)return mn(n,u,e.subarray(b,b+y));var G,F,ee,c;if(he(n,u,1+(D<Q)),u+=2,D<Q){G=Ee(A,E,0),F=A,ee=Ee(M,N,0),c=M;var pe=Ee(T,j,0);he(n,u,X-257),he(n,u+5,O-1),he(n,u+10,U-4),u+=14;for(var v=0;v<U;++v)he(n,u+3*v,T[an[v]]);u+=3*U;for(var $=[S,L],Z=0;Z<2;++Z)for(var R=$[Z],v=0;v<R.length;++v){var H=R[v]&31;he(n,u,pe[H]),u+=T[H],H>15&&(he(n,u,R[v]>>5&127),u+=R[v]>>12)}}else G=Rn,F=me,ee=jn,c=Ie;for(var v=0;v<d;++v){var q=r[v];if(q>255){var H=q>>18&31;Ce(n,u,G[H+257]),u+=F[H+257],H>7&&(he(n,u,q>>23&31),u+=He[H]);var K=q&31;Ce(n,u,ee[K]),u+=c[K],K>3&&(Ce(n,u,q>>5&8191),u+=$e[K])}else Ce(n,u,G[q]),u+=F[q]}return Ce(n,u,G[256]),u+F[256]},Ln=new Ge([65540,131080,131088,131104,262176,1048704,1048832,2114560,2117632]),yn=new Y(0),On=function(e,n,i,r,o,s){var h=s.z||e.length,d=new Y(r+h+5*(1+Math.ceil(h/7e3))+o),b=d.subarray(r,d.length-o),y=s.l,u=(s.r||0)&7;if(n){u&&(b[0]=s.r>>3);for(var x=Ln[n-1],A=x>>13,E=x&8191,I=(1<<i)-1,M=s.p||new te(32768),N=s.h||new te(I+1),a=Math.ceil(i/3),S=2*a,X=function(re){return(e[re]^e[re+1]<<a^e[re+2]<<S)&I},k=new Ge(25e3),L=new te(288),O=new te(32),w=0,v=0,g=s.i||0,T=0,j=s.w||0,U=0;g+2<h;++g){var W=X(g),Q=g&32767,D=N[W];if(M[Q]=D,N[W]=Q,j<=g){var G=h-g;if((w>7e3||T>24576)&&(G>423||!y)){u=ln(e,b,0,k,L,O,v,T,U,g-U,u),T=w=v=0,U=g;for(var F=0;F<286;++F)L[F]=0;for(var F=0;F<30;++F)O[F]=0}var ee=2,c=0,pe=E,$=Q-D&32767;if(G>2&&W==X(g-$))for(var Z=Math.min(A,G)-1,R=Math.min(32767,g),H=Math.min(258,G);$<=R&&--pe&&Q!=D;){if(e[g+ee]==e[g+ee-$]){for(var q=0;q<H&&e[g+q]==e[g+q-$];++q);if(q>ee){if(ee=q,c=$,q>Z)break;for(var K=Math.min($,q-2),be=0,F=0;F<K;++F){var ve=g-$+F&32767,z=M[ve],_=ve-z&32767;_>be&&(be=_,D=ve)}}}Q=D,D=M[Q],$+=Q-D&32767}if(c){k[T++]=268435456|De[ee]<<18|on[c];var ze=De[ee]&31,ke=on[c]&31;v+=He[ze]+$e[ke],++L[257+ze],++O[ke],j=g+ee,++w}else k[T++]=e[g],++L[e[g]]}}for(g=Math.max(g,j);g<h;++g)k[T++]=e[g],++L[e[g]];u=ln(e,b,y,k,L,O,v,T,U,g-U,u),y||(s.r=u&7|b[u/8|0]<<3,u-=7,s.h=N,s.p=M,s.i=g,s.w=j)}else{for(var g=s.w||0;g<h+y;g+=65535){var ce=g+65535;ce>=h&&(b[u/8|0]=y,ce=h),u=mn(b,u+1,e.subarray(g,ce))}s.i=h}return gn(d,0,r+dn(u)+o)},qn=(function(){for(var e=new Int32Array(256),n=0;n<256;++n){for(var i=n,r=9;--r;)i=(i&1&&-306674912)^i>>>1;e[n]=i}return e})(),Dn=function(){var e=-1;return{p:function(n){for(var i=e,r=0;r<n.length;++r)i=qn[i&255^n[r]]^i>>>8;e=i},d:function(){return~e}}};var Zn=function(e,n,i,r,o){if(!o&&(o={l:1},n.dictionary)){var s=n.dictionary.subarray(-32768),h=new Y(s.length+e.length);h.set(s),h.set(e,s.length),e=h,o.w=s.length}return On(e,n.level==null?6:n.level,n.mem==null?o.l?Math.ceil(Math.max(8,Math.min(13,Math.log(e.length)))*1.5):20:12+n.mem,i,r,o)},xn=function(e,n){var i={};for(var r in e)i[r]=e[r];for(var r in n)i[r]=n[r];return i};var V=function(e,n,i){for(;i;++n)e[n]=i,i>>>=8};function Nn(e,n){return Zn(e,n||{},0,0)}var wn=function(e,n,i,r){for(var o in e){var s=e[o],h=n+o,d=r;Array.isArray(s)&&(d=xn(r,s[1]),s=s[0]),ArrayBuffer.isView(s)?i[h]=[s,d]:(i[h+="/"]=[new Y(0),d],wn(s,h,i,r))}},cn=typeof TextEncoder<"u"&&new TextEncoder,Wn=typeof TextDecoder<"u"&&new TextDecoder,Gn=0;try{Wn.decode(yn,{stream:!0}),Gn=1}catch{}function fn(e,n){if(n){for(var i=new Y(e.length),r=0;r<e.length;++r)i[r]=e.charCodeAt(r);return i}if(cn)return cn.encode(e);for(var o=e.length,s=new Y(e.length+(e.length>>1)),h=0,d=function(u){s[h++]=u},r=0;r<o;++r){if(h+5>s.length){var b=new Y(h+8+(o-r<<1));b.set(s),s=b}var y=e.charCodeAt(r);y<128||n?d(y):y<2048?(d(192|y>>6),d(128|y&63)):y>55295&&y<57344?(y=65536+(y&1047552)|e.charCodeAt(++r)&1023,d(240|y>>18),d(128|y>>12&63),d(128|y>>6&63),d(128|y&63)):(d(224|y>>12),d(128|y>>6&63),d(128|y&63))}return gn(s,0,h)}var We=function(e){var n=0;if(e)for(var i in e){var r=e[i].length;r>65535&&Ue(9),n+=r+4}return n},un=function(e,n,i,r,o,s,h,d){var b=r.length,y=i.extra,u=d&&d.length,x=We(y);V(e,n,h!=null?33639248:67324752),n+=4,h!=null&&(e[n++]=20,e[n++]=i.os),e[n]=20,n+=2,e[n++]=i.flag<<1|(s<0&&8),e[n++]=o&&8,e[n++]=i.compression&255,e[n++]=i.compression>>8;var A=new Date(i.mtime==null?Date.now():i.mtime),E=A.getFullYear()-1980;if((E<0||E>119)&&Ue(10),V(e,n,E<<25|A.getMonth()+1<<21|A.getDate()<<16|A.getHours()<<11|A.getMinutes()<<5|A.getSeconds()>>1),n+=4,s!=-1&&(V(e,n,i.crc),V(e,n+4,s<0?-s-2:s),V(e,n+8,i.size)),V(e,n+12,b),V(e,n+14,x),n+=16,h!=null&&(V(e,n,u),V(e,n+6,i.attrs),V(e,n+10,h),n+=14),e.set(r,n),n+=b,x)for(var I in y){var M=y[I],N=M.length;V(e,n,+I),V(e,n+2,N),e.set(M,n+4),n+=4+N}return u&&(e.set(d,n),n+=u),n},Hn=function(e,n,i,r,o){V(e,n,101010256),V(e,n+8,i),V(e,n+10,i),V(e,n+12,r),V(e,n+16,o)};function bn(e,n){n||(n={});var i={},r=[];wn(e,"",i,n);var o=0,s=0;for(var h in i){var d=i[h],b=d[0],y=d[1],u=y.level==0?0:8,x=fn(h),A=x.length,E=y.comment,I=E&&fn(E),M=I&&I.length,N=We(y.extra);A>65535&&Ue(11);var a=u?Nn(b,y):b,S=a.length,X=Dn();X.p(b),r.push(xn(y,{size:b.length,crc:X.d(),c:a,f:x,m:I,u:A!=h.length||I&&E.length!=M,o,compression:u})),o+=30+A+N+S,s+=76+2*(A+N)+(M||0)+S}for(var k=new Y(s+22),L=o,O=s-o,w=0;w<r.length;++w){var x=r[w];un(k,x.o,x,x.f,x.u,x.c.length);var v=30+x.f.length+We(x.extra);k.set(x.c,x.o+v),un(k,o,x,x.f,x.u,x.c.length,x.o,x.m),o+=16+v+(x.m?x.m.length:0)}return Hn(k,o,r.length,O,L),k}async function $n(e,n,i){let r=window.hqTour;if(!r&&!["localhost","127.0.0.1"].includes(location.hostname)||document.querySelector("hq-app-tour"))return;let o=e.id,s="hq:native:"+o,h="hq:active",d="http://127.0.0.1:3370/",b=r?r.media:d+"media/"+o+"/",y=t=>{let f=new URL((r?r.app:"")+t,location.origin);return r&&(f.pathname=f.pathname.replace(/\/$/,"")),f},u=(t,f,l)=>{try{return JSON.parse(t.getItem(f))??l}catch{return l}},x=(t,f,l)=>{try{return t.setItem(f,JSON.stringify(l)),!0}catch{return!1}},A=new URLSearchParams(location.search),E=A.get("walkthrough")===o;if(!E&&sessionStorage.getItem(h)!==o)return;document.body||await new Promise(t=>document.addEventListener("DOMContentLoaded",t,{once:!0}));let I=u(sessionStorage,s,null),M=[["Overview|\u0646\u0638\u0631\u0629 \u0639\u0627\u0645\u0629",e.title,...e.scenes.map((t,f)=>f)],...e.roles.map((t,f)=>[...t,f*2,f*2+1])],N=u(localStorage,s+":settings",{}),a=E||!I?{role:M[+A.get("tour")]?+A.get("tour"):0,step:0,mode:"home",lang:A.get("lang")==="ar"?"ar":A.get("lang")==="en"?"en":N.lang||"en",voice:N.voice||"ali",cc:N.cc!==!1}:I;if(E){A.get("play")==="live"&&(a.mode="live",a.step=+A.get("chapter")||0),A.get("play")==="film"&&(a.mode="film");let t=new URL(location.href);for(let f of["walkthrough","lang","tour","play","chapter"])t.searchParams.delete(f);history.replaceState(history.state,"",t)}let S=document.createElement("hq-app-tour"),X=S.attachShadow({mode:"open"});X.innerHTML="<style>"+n+'</style><div id="halo" hidden></div><div id="root"></div>';let k=t=>X.querySelector(t),L=k("#root"),O=k("#halo");document.body.append(S);let w=new Audio,v=0,g=!0,T=!1,j=!1,U=null,W="",Q,D=null,G=!1,F,ee=document.activeElement,c=(t,f)=>a.lang==="ar"?f:t,pe=t=>t.split("|")[a.lang==="ar"?1:0]||t.split("|")[0],$=t=>String(t??"").replace(/[&<>"']/g,f=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[f]),Z=t=>$(pe(t)),R=()=>M[a.role].slice(2),H=()=>e.scenes[R()[a.step]],q=()=>s+":"+a.role,K=()=>{sessionStorage.setItem(h,o),x(sessionStorage,s,a),x(localStorage,s+":settings",{lang:a.lang,cc:a.cc,voice:a.voice})},be=()=>x(localStorage,q(),{step:a.step,done:j,scene:H().label}),ve=(t,f=!1)=>{let l=y(e.scenes[R()[t]].path);return l.searchParams.set("walkthrough",o),l.searchParams.set("tour",a.role),l.searchParams.set("lang",a.lang),f&&(l.searchParams.set("play","live"),l.searchParams.set("chapter",t)),l.href},z=(t,f,l="",p="")=>'<button type="button" data-act="'+t+'" class="'+l+'" '+p+">"+f+"</button>",_=(t,f,l)=>z(t,l,"",'aria-label="'+f+'" title="'+f+'"'),ze=()=>z("lang",c("\u0639\u0631\u0628\u064A","EN")),ke=()=>'<header class="row head"><i></i><b>'+$(e.brand)+'</b><div class="g"></div>'+ze()+_("fullscreen",c("Fullscreen","\u0645\u0644\u0621 \u0627\u0644\u0634\u0627\u0634\u0629"),"\u26F6")+_("feedback",c("Feedback","\u0645\u0644\u0627\u062D\u0638\u0627\u062A"),"\u270E")+_("close",c("Close tour","\u0625\u063A\u0644\u0627\u0642 \u0627\u0644\u062C\u0648\u0644\u0629"),"\u2715")+"</header>",ce=t=>String(t).padStart(2,"0"),re=t=>{a.mode=t,K()},Se=(t,f)=>{W=t,S.dataset.view=t,L.dir=c("ltr","rtl"),L.lang=a.lang,L.innerHTML=f},ye=(t,f)=>Se("panel",'<div class="deck" role="dialog" aria-label="'+$(t)+'">'+ke()+'<div class="pad"><h2>'+$(t)+"</h2>"+f+'<div class="action">'+z("back",c("\u2190 Back","\u0639\u0648\u062F\u0629 \u2192"))+"</div></div></div>");function ae(){v++,g=!0,clearInterval(Q),O.hidden=!0,w.pause(),D?.pause(),D=null,U=null,F&&(speechSynthesis.cancel(),F=null)}function Ve(){ae(),sessionStorage.removeItem(h),sessionStorage.removeItem(s),clearInterval(Cn),S.remove(),we.abort(),ee?.focus?.({preventScroll:!0})}function zn(){return M.map(([t,f],l)=>z("role-"+l,"<small>"+Z(t)+"</small>"+Z(f),"",'aria-pressed="'+(a.role===l)+'"')).join("")}function Je(){return R().map((t,f)=>z("step-"+f,"<b>"+ce(f+1)+"</b> "+Z(e.scenes[t].label))).join("")}function de(){ae(),a.hidden=!1,T=j=!1,re("home");let t=u(localStorage,q(),{}),f=t.step>0&&!t.done&&e.scenes[R()[t.step]]?.label===t.scene;Se("home",'<div class="deck" role="dialog" aria-label="'+c("Guided tours","\u0627\u0644\u062C\u0648\u0644\u0627\u062A")+'">'+ke()+'<section class="pad"><div class="cover"><div><div class="eyebrow">'+Z(M[a.role][0])+" \xB7 "+R().length+" "+c("chapters","\u0641\u0635\u0648\u0644")+"</div><h1>"+Z(M[a.role][1])+'</h1><div class="row wrap">'+z("start","\u25B6 &nbsp;"+c("Play live","\u062A\u0634\u063A\u064A\u0644 \u062D\u064A\u0651"),"primary")+z("film",c("Watch film","\u0634\u0627\u0647\u062F \u0627\u0644\u0641\u064A\u0644\u0645"))+(!r&&["handstand","doit","stack","early","inversion","scribe","leela","yoga"].includes(o)?z("mobile",c("Open mobile app \u2197","\u0641\u062A\u062D \u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u0647\u0627\u062A\u0641 \u2197")):"")+(f?z("step-"+t.step,c("Resume","\u0645\u062A\u0627\u0628\u0639\u0629")+" \xB7 "+ce(t.step+1)):"")+'</div></div><img alt="" src="'+b+"poster-"+(o==="system"&&!a.role?5:R()[0])+'.jpg"></div><div class="roles">'+zn()+"</div><p>"+c("The guide uses this app. Touch any control to take over. Resume restarts this chapter here. Rejoin keeps your changes in this tab and opens another.","\u062A\u0639\u0645\u0644 \u0627\u0644\u062C\u0648\u0644\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u062A\u0637\u0628\u064A\u0642. \u0627\u0644\u0645\u0633 \u0623\u064A \u0623\u062F\u0627\u0629 \u0644\u062A\u062A\u0648\u0644\u0651\u0649 \u0627\u0644\u062A\u062D\u0643\u0645. \u0627\u0633\u062A\u0623\u0646\u0641 \u0627\u0644\u0641\u0635\u0644 \u0647\u0646\u0627 \u0623\u0648 \u062A\u0627\u0628\u0639\u0647 \u0641\u064A \u0635\u0641\u062D\u0629 \u0623\u062E\u0631\u0649 \u0644\u0644\u0627\u062D\u062A\u0641\u0627\u0638 \u0628\u062A\u063A\u064A\u064A\u0631\u0627\u062A\u0643.")+'</p><div class="steps">'+Je()+'</div><div class="row between wrap action">'+(r?"":'<a href="'+d+'" target="_blank" rel="noopener">'+c("\u2190 All apps","\u0643\u0644 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u0627\u062A \u2192")+"</a>")+z("download",c("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"))+z("voice",Pe())+"</div></section></div>"),e.roles.length>2&&innerWidth>660&&(k(".roles").style.gridTemplateColumns="1fr 1fr");let l=k("img");l.onerror=()=>{l.remove(),k(".cover").style.gridTemplateColumns="1fr"}}function Pe(){return a.voice==="off"?c("Muted","\u0635\u0627\u0645\u062A"):a.voice==="device"?c("Device voice","\u0635\u0648\u062A \u0627\u0644\u062C\u0647\u0627\u0632"):c("Ali\u2019s voice","\u0635\u0648\u062A \u0639\u0644\u064A")}let kn=()=>_("reset",c("Reset tour","\u0625\u0639\u0627\u062F\u0629 \u0636\u0628\u0637 \u0627\u0644\u062C\u0648\u0644\u0629"),"\u21BA");function Sn(){ae();try{localStorage.removeItem(q())}catch{}a.hidden=!1,a.step=0,re("home"),location.replace(ve(0))}function ie(t="",f=!1){if(a.hidden&&!f&&!g&&!j&&!T){nn();return}(f||j)&&(a.hidden=!1);let l=H(),p=j?z("start",c("\u21BB Replay","\u0625\u0639\u0627\u062F\u0629"),"primary"):T?z("rejoin",c("Rejoin \u2197","\u0645\u062A\u0627\u0628\u0639\u0629 \u2197"),"primary"):z("pause",g&&S.dataset.status!=="loading"?"\u25B6":"\u2161","primary",'aria-label="'+(g&&S.dataset.status!=="loading"?c("Play","\u062A\u0634\u063A\u064A\u0644"):c("Pause","\u0625\u064A\u0642\u0627\u0641 \u0645\u0624\u0642\u062A"))+'"');Se("live",'<section class="dock" aria-label="'+$(e.brand)+'"><div class="row"><span class="eyebrow">'+ce(a.step+1)+" / "+ce(R().length)+'</span><span class="title">'+Z(l.label)+'</span><div class="g"></div><span class="muted extra">'+Z(M[a.role][0])+"</span>"+ze()+kn()+_("hide",c("Hide guide","\u0625\u062E\u0641\u0627\u0621"),"\u2212")+_("close",c("Close tour","\u0625\u063A\u0644\u0627\u0642"),"\u2715")+'</div><div class="progress" dir="ltr">'+R().map((m,P)=>z("step-"+P,"<i></i>","",'aria-label="'+Z(e.scenes[m].label)+'"')).join("")+'</div><span class="time" role="progressbar" aria-label="'+c("Chapter playback","\u062A\u0642\u062F\u0645 \u0627\u0644\u0641\u0635\u0644")+'"></span><div role="status" class="copy '+(f?"error":"")+'">'+(t?$(t):a.cc?Z(l.say):"")+'</div><div class="row actions"><div class="row" dir="ltr">'+_("prev",c("Previous","\u0627\u0644\u0633\u0627\u0628\u0642"),"\u276E")+p+_("next",c("Next","\u0627\u0644\u062A\u0627\u0644\u064A"),"\u276F")+"</div>"+z("chapters",c("Chapters","\u0627\u0644\u0641\u0635\u0648\u0644"))+'<div class="g"></div>'+z("voice",Pe(),"extra")+z("cc","CC","",'aria-pressed="'+a.cc+'"')+_("more",c("More controls","\u0627\u0644\u0645\u0632\u064A\u062F"),"\u2022\u2022\u2022")+"</div></section>"),k('[data-act="prev"]').disabled=a.step===0,k('[data-act="next"]').disabled=a.step>=R().length-1,Re()}function Re(){let t=k(".time");if(t){let P=U&&Number.isFinite(w.duration),B=j?100:P?Math.round(100*w.currentTime/w.duration):0;t.setAttribute("aria-valuenow",B),t.setAttribute("aria-valuetext",B+"% \xB7 "+(a.voice==="ali"&&w.muted?c("Muted","\u0635\u0627\u0645\u062A"):Pe()))}if(L.querySelectorAll(".progress i").forEach((P,B)=>P.style.setProperty("--played",(j||B<a.step?100:B===a.step&&w.currentTime/w.duration*100||0)+"%")),!U?.isConnected||T||j||!Ae(U)||W!=="live"){O.hidden=!0;return}let f=U.getBoundingClientRect(),l=k(".dock")?.getBoundingClientRect();if(!l)return;let p=Math.min(f.width+12,innerWidth-14),m=Math.min(f.height+12,innerHeight-14);Object.assign(O.style,{left:Math.min(innerWidth-p-7,Math.max(7,f.left-6))+"px",top:Math.min(innerHeight-m-7,Math.max(7,f.top-6))+"px",width:p+"px",height:m+"px"}),O.hidden=!1,k(".dock").classList.toggle("top",f.bottom>innerHeight-l.height-24&&f.top>l.height+26)}function Ae(t){if(!t?.isConnected||!t.getClientRects().length||t.closest("[hidden],[inert]"))return!1;let f=t.getBoundingClientRect(),l=getComputedStyle(t);return f.width>0&&f.height>0&&l.visibility!=="hidden"&&(l.opacity!=="0"||t.localName.startsWith("flt-"))}let Ye=t=>String(t||"").replace(/\s+/g," ").trim(),An=()=>{let t=[document];for(let f of t)for(let l of f.querySelectorAll("flt-glass-pane,flt-view,flutter-view,flt-semantics-host,flt-scene-host,flt-canvas-container,flt-semantics"))l.shadowRoot&&t.push(l.shadowRoot);return t};function Fe(t){if(Array.isArray(t)){for(let l of t){let p=Fe(l);if(p)return p}return}let f=/^(text|has):/.test(t);for(let l of An()){if(!f){let B=Array.from(l.querySelectorAll(t)).find(Ae);if(B)return B;continue}let p=Ye(t.slice(t.indexOf(":")+1)),m,P=1/0;for(let B of l.querySelectorAll("button,a,input,h1,h2,h3,h4,h5,h6,label,li,summary,span,p,em,strong,b,small,section,nav,article,option,output,td,th,dt,dd,div,[role],flt-semantics,flt-semantics span")){let fe=[B.getAttribute("aria-label"),B.getAttribute("title"),B.textContent].map(Ye).find(le=>t.startsWith("text:")?le===p:le.toLowerCase().includes(p.toLowerCase())),oe=fe?fe.length+(B.matches("button,a,[role=button],[role=tab],flt-semantics")?0:.25):1/0;oe<P&&Ae(B)&&(m=B,P=oe)}if(m)return m.closest("button,a,[role=button],[role=tab],flt-semantics")||m}}let ge=t=>new Promise(f=>setTimeout(f,t));async function xe(t,f,l=o==="rts"?9e4:3e4){let p=Date.now()+l;for(;f===v&&Date.now()<p;){let m=Fe(t);if(m&&!m.disabled&&m.getAttribute("aria-disabled")!=="true")return m;await ge(180)}if(f===v)throw Error("Missing "+JSON.stringify(t))}function Ke(t){let f=y(t),l=new URL(location.href);return l.pathname.replace(/\/$/,"")===f.pathname.replace(/\/$/,"")&&(!f.hash||l.hash===f.hash)&&[...f.searchParams].every(([p,m])=>l.searchParams.get(p)===m)}function Xe(t){t&&(U=t,t.scrollIntoView({block:t.getBoundingClientRect().height>innerHeight*.8?"start":"center",inline:"nearest",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}),Re())}function Qe(t){if(!t||t.matches("button[type=submit]")&&t.form)throw Error("Unavailable or submitting control");o==="poly"&&t.closest('button[aria-label="\u0630"]')?(t.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"mouse",isPrimary:!0,bubbles:!0,cancelable:!0})),t.dispatchEvent(new PointerEvent("pointerup",{pointerType:"mouse",isPrimary:!0,bubbles:!0}))):t.click()}function _e(t){console.warn("Tour paused:",o,a.step,t.message),ae(),S.dataset.status="error",ie(w.error&&r?c("Narration unavailable. Reload the page, then press Play.","\u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0627\u0644\u0635\u0648\u062A\u064A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D. \u0623\u0639\u062F \u062A\u062D\u0645\u064A\u0644 \u0627\u0644\u0635\u0641\u062D\u0629 \u062B\u0645 \u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644."):w.error?c("Narration unavailable. Check Hangar Tours and press Play to retry.","\u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0627\u0644\u0635\u0648\u062A\u064A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D. \u062A\u0623\u0643\u062F \u0645\u0646 \u062A\u0634\u063A\u064A\u0644 \u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u062C\u0648\u0644\u0627\u062A \u062B\u0645 \u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u064B\u0627."):c("This step is unavailable. Retry or choose another chapter.","\u0647\u0630\u0647 \u0627\u0644\u062E\u0637\u0648\u0629 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0623\u0648 \u0627\u062E\u062A\u0631 \u0641\u0635\u0644\u0627\u064B \u0622\u062E\u0631."),!0)}function Mn(){W!=="live"||T||j||(ae(),T=!0,re("explore"),S.dataset.status="manual",Me())}function en(t){let f=document.createElement("a");f.target="_blank",f.rel="noopener",f.href=ve(t,!0),document.body.append(f),f.click(),f.remove()}function nn(){Se("mini",'<div class="mini">'+z("restore","\u25B6 "+c("Tour","\u0627\u0644\u062C\u0648\u0644\u0629"))+"</div>"),O.hidden=!0}async function se(t,f=!1,l=!1){if(t<0||t>=R().length)return;if(T&&!f){en(t);return}ae();let p=v;a.step=t,j=!1,T=!1,G=!1;let m=H();if(a.mode="live",K(),be(),S.dataset.status="loading",S.dataset.step=String(R()[t]),!f&&(!Ke(m.path)||m.reload||l)){re("arrive");let P=y(m.path);P.pathname===location.pathname&&P.search===location.search?(history.replaceState(history.state,"",P),location.reload()):location.assign(P);return}ie(c("Opening the next chapter\u2026","\u062C\u0627\u0631\u064D \u0641\u062A\u062D \u0627\u0644\u0641\u0635\u0644\u2026"));try{if(f&&!Ke(m.path))throw Error("Unexpected path "+location.pathname);for(let ne of m.prepare||(m.ifMissing&&!Fe(m.target)&&!(m.already&&Fe(m.already))?m.ifMissing:[])){let J=await xe(ne,p);if(v!==p||(await ge(350),v!==p)||(Ae(J)||(J=await xe(ne,p)),v!==p))return;Qe(J),await ge(390)}let P=await xe(m.target,p);if(v!==p||(await ge(320),v!==p)||(Ae(P)||(P=await xe(m.target,p)),v!==p))return;U=P,g=!1,ie(),Xe(P),Q=setInterval(Re,100),S.dataset.status="ready";let B=b+m.audio[a.lang]+".mp3";w.crossOrigin="anonymous",w.src=B,w.muted=a.voice!=="ali",w.preload="auto";let fe=()=>{if(a.voice!=="device")return;let ne=speechSynthesis.getVoices().find(rn=>rn.localService&&rn.lang.startsWith(a.lang));if(!ne)return;let J=new SpeechSynthesisUtterance(pe(m.say));J.voice=ne,J.lang=ne.lang,F=J,J.onend=J.onerror=()=>{F===J&&(F=null)},speechSynthesis.speak(J)},oe=[400,1e3,2e3,4e3],le=async(ne=0)=>{try{await w.play(),p===v&&!g&&(ne&&ie(),fe())}catch(J){if(p!==v||g)return;if(J.name==="NotAllowedError"){g=!0,ie(c("Press play to enable narration.","\u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0633\u0645\u0627\u0639 \u0627\u0644\u062A\u0639\u0644\u064A\u0642.")),S.dataset.status="blocked";return}if(ne<oe.length)return ie(c("Reconnecting to narration\u2026","\u062C\u0627\u0631\u064D \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0627\u0644\u0635\u0648\u062A\u064A\u2026")),await ge(oe[ne]),p!==v||g?void 0:(w.src=B,le(ne+1));throw J}};if(await le(),v!==p)return;let In=0;for(;p===v;){if(await ge(70),p!==v)return;if(!g){if(w.error)throw Error(w.error.message);if(!G&&(w.currentTime>=w.duration*.52||w.ended)){if(G=!0,m.click){let ne=await xe(m.target,p,3e3);if(p!==v)return;if(g){G=!1;continue}if(Qe(ne),await ge(180),p!==v)return;if(m.expect){let J=await xe(m.expect,p,m.wait||1e4);if(p!==v)return;Xe(J)}}if(p!==v)return;S.dataset.status="verified"}if(w.ended&&G&&!F&&++In>=6){if(t+1<R().length){se(t+1);return}ae(),j=!0,be(),re("complete"),S.dataset.status="done",ie(c("Tour complete. Explore the app or choose another perspective.","\u0627\u0643\u062A\u0645\u0644\u062A \u0627\u0644\u062C\u0648\u0644\u0629. \u0627\u0633\u062A\u0643\u0634\u0641 \u0627\u0644\u062A\u0637\u0628\u064A\u0642 \u0623\u0648 \u0627\u062E\u062A\u0631 \u062F\u0648\u0631\u0627\u064B \u0622\u062E\u0631."));return}}}}catch(P){p===v&&_e(P)}}let tn=()=>r||fetch(d+"pulse/"+o,{cache:"no-store"}).catch(()=>{});tn();let Cn=setInterval(tn,12e4),we=new AbortController,Tn={signal:we.signal,capture:!0},En=()=>ye(c("Tour controls","\u0623\u062F\u0648\u0627\u062A \u0627\u0644\u062C\u0648\u0644\u0629"),'<div class="row wrap">'+z("reset",c("Reset tour","\u0625\u0639\u0627\u062F\u0629 \u0636\u0628\u0637 \u0627\u0644\u062C\u0648\u0644\u0629"))+z("library",c("All tours","\u0643\u0644 \u0627\u0644\u062C\u0648\u0644\u0627\u062A"))+z("voice",Pe())+z("film",c("Watch film","\u0634\u0627\u0647\u062F \u0627\u0644\u0641\u064A\u0644\u0645"))+z("download",c("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"))+z("feedback",c("Feedback","\u0645\u0644\u0627\u062D\u0638\u0627\u062A"))+z("fullscreen",c("Fullscreen","\u0645\u0644\u0621 \u0627\u0644\u0634\u0627\u0634\u0629"))+"</div>"),Pn=t=>b+"scene-"+t+"-"+a.lang+".mp4",je=()=>{ae(),re("film"),ye(Z(M[a.role][1]),'<video controls crossorigin="anonymous" playsinline autoplay poster="'+b+"poster-"+(o==="system"&&!a.role?5:R()[0])+'.jpg" src="'+b+"tour-"+a.role+"-"+a.lang+'.mp4"><track kind="captions" src="'+b+"tour-"+a.role+"-"+a.lang+'.vtt" srclang="'+a.lang+'" label="'+c("English","\u0627\u0644\u0639\u0631\u0628\u064A\u0629")+'" '+(a.cc?"default":"")+'></video><p role="status"></p>'+z("start",c("Play live","\u062A\u0634\u063A\u064A\u0644 \u062D\u064A\u0651"),"primary")+z("download",c("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"))),D=k("video"),D.onerror=()=>{k("[role=status]").textContent=c("Film unavailable. You can still play live.","\u0627\u0644\u0641\u064A\u0644\u0645 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D. \u064A\u0645\u0643\u0646\u0643 \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u062C\u0648\u0644\u0629 \u0627\u0644\u062D\u064A\u0629.")}};function Be(t,f){let l=document.createElement("a");l.download=t,l.href=URL.createObjectURL(f),l.click(),setTimeout(()=>URL.revokeObjectURL(l.href),3e4)}function Le(){g=!0,w.pause(),F&&speechSynthesis.pause()}function Fn(){ye(c("Feedback","\u0645\u0644\u0627\u062D\u0638\u0627\u062A"),"<p>"+Z(M[a.role][0])+" \xB7 "+Z(H().label)+'</p><textarea maxlength="3000" aria-label="Feedback" placeholder="'+c("What could be clearer?","\u0645\u0627 \u0627\u0644\u0630\u064A \u064A\u062D\u062A\u0627\u062C \u0625\u0644\u0649 \u062A\u0648\u0636\u064A\u062D\u061F")+'"></textarea><p role="status">'+c("Notes stay in this browser. Export to share.","\u062A\u0628\u0642\u0649 \u0627\u0644\u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0647\u0646\u0627. \u0635\u062F\u0651\u0631\u0647\u0627 \u0644\u0645\u0634\u0627\u0631\u0643\u062A\u0647\u0627.")+"</p>"+z("save-note",c("Save note","\u062D\u0641\u0638"),"primary")+z("export",c("Export notes","\u062A\u0635\u062F\u064A\u0631"))),k("textarea").focus()}function Me(){a.hidden=!1,Se("live",'<section class="mini row" aria-label="'+c("Exploring","\u0627\u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641")+'"><span role="status" class="manual">'+c("You\u2019re in control","\u0627\u0644\u062A\u062D\u0643\u0651\u0645 \u0644\u0643")+"</span>"+z("resume",c("Resume","\u0627\u0633\u062A\u0626\u0646\u0627\u0641"),"primary",'title="'+c("Restart this chapter here","\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0641\u0635\u0644 \u0647\u0646\u0627")+'"')+z("rejoin",c("Rejoin \u2197","\u0645\u062A\u0627\u0628\u0639\u0629 \u2197"),"",'title="'+c("Resume in a new tab","\u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629 \u0641\u064A \u0635\u0641\u062D\u0629 \u0623\u062E\u0631\u0649")+'"')+_("more",c("More controls","\u0627\u0644\u0645\u0632\u064A\u062F"),"\u2022\u2022\u2022")+_("close",c("Close tour","\u0625\u063A\u0644\u0627\u0642 \u0627\u0644\u062C\u0648\u0644\u0629"),"\u2715")+"</section>")}function Oe(){if(D){ae(),de();return}if(T){Me();return}if(a.mode==="home"||a.mode==="film"){de();return}ie()}X.addEventListener("click",async t=>{let f=t.target.closest("button[data-act]");if(!f)return;let l=f.dataset.act;if(l==="mobile"){window.open(d+"?mobile="+o+"&lang="+a.lang+"&tour="+a.role,"_blank","noopener");return}if(l==="close"){Ve();return}if(l==="fullscreen"){try{document.fullscreenElement?await document.exitFullscreen():await document.documentElement.requestFullscreen()}catch{}return}if(l==="reset"){Sn();return}if(l==="resume"){T=!1,se(a.step,!1,!0);return}if(l==="rejoin"){en(a.step);return}if(l==="library"){T?window.open(ve(0),"_blank","noopener"):de();return}if(l==="start"){se(0,!1,j||G);return}if(l.startsWith("step-")){se(+l.slice(5),!1,G);return}if(l==="prev"||l==="next"){se(a.step+(l==="prev"?-1:1),!1,l==="prev");return}if(l.startsWith("role-")){a.role=+l.slice(5),a.step=0,de(),k('[data-act="'+l+'"]').focus();return}if(l==="pause"){if(S.dataset.status==="loading"){ae(),S.dataset.status="paused",ie(c("Paused. Press play to retry this chapter.","\u062A\u0648\u0642\u0641\u062A \u0627\u0644\u062C\u0648\u0644\u0629. \u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0641\u0635\u0644."));return}if(!U||w.error||S.dataset.status==="error"){se(a.step,!1,!0);return}if(!g)Le();else{g=!1;try{w.ended||await w.play(),F&&speechSynthesis.resume(),S.dataset.status==="blocked"&&(S.dataset.status="ready")}catch(p){_e(p);return}}ie();return}if(l==="cc"){a.cc=!a.cc,K(),ie();return}if(l==="hide"){a.hidden=!0,K(),nn();return}if(l==="restore"||l==="back"){a.hidden=!1,K(),Oe();return}if(l==="film"){je();return}if(l==="lang"){a.lang=c("ar","en"),K(),D?je():T?Me():a.mode==="home"||j?de():se(a.step);return}if(Le(),D?.pause(),O.hidden=!0,l==="chapters"&&ye(c("Chapters","\u0627\u0644\u0641\u0635\u0648\u0644"),'<div class="steps">'+Je()+"</div>"+z("library",c("All tours","\u0643\u0644 \u0627\u0644\u062C\u0648\u0644\u0627\u062A"))),l==="more"&&En(),l==="voice"){let p=window.speechSynthesis?.getVoices().some(m=>m.localService&&m.lang.startsWith(a.lang));ye(c("Narration","\u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0627\u0644\u0635\u0648\u062A\u064A"),'<div class="row wrap">'+["ali",...p?["device"]:[],"off"].map((m,P)=>z("set-"+m,m==="ali"?c("Ali\u2019s voice","\u0635\u0648\u062A \u0639\u0644\u064A"):m==="off"?c("Muted","\u0635\u0627\u0645\u062A"):c("Device voice","\u0635\u0648\u062A \u0627\u0644\u062C\u0647\u0627\u0632"),a.voice===m?"primary":"")).join("")+"</div>")}if(l.startsWith("set-")){a.voice=l.slice(4),K(),a.mode==="live"&&!T?se(a.step):Oe();return}if(l==="feedback"&&Fn(),l==="save-note"){let p=k("textarea").value.trim();if(!p)return;let m={id:o,role:a.role,chapter:R()[a.step],label:pe(H().label),path:H().path,lang:a.lang,date:new Date().toISOString(),note:p},P=x(localStorage,s+":notes",[...u(localStorage,s+":notes",[]),m]);k("[role=status]").textContent=P?c("Saved here.","\u062A\u0645 \u0627\u0644\u062D\u0641\u0638."):c("Storage unavailable.","\u0627\u0644\u062A\u062E\u0632\u064A\u0646 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D."),P&&(k("textarea").value="")}if(l==="export"&&Be(o+"-feedback.json",new Blob([JSON.stringify(u(localStorage,s+":notes",[]),null,2)],{type:"application/json"})),l==="download"&&ye(c("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"),R().map(p=>'<p><label><input type="checkbox" checked value="'+p+'"> '+Z(e.scenes[p].label)+"</label></p>").join("")+z("zip",c("Selected chapters \xB7 ZIP","\u0627\u0644\u0641\u0635\u0648\u0644 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \xB7 ZIP"),"primary")+z("mp4",c("Full film \xB7 MP4","\u0627\u0644\u0641\u064A\u0644\u0645 \u0643\u0627\u0645\u0644\u0627\u064B \xB7 MP4"))+'<p role="status"></p>'),l==="zip"||l==="mp4"){let p=k("[role=status]");f.disabled=!0;let m=a.lang;try{let P=async fe=>{let oe=await fetch(fe);if(!oe.ok)throw Error();return oe.blob()},B=o+"-"+a.role+"-"+m;if(l==="mp4")Be(B+".mp4",await P(b+"tour-"+a.role+"-"+m+".mp4"));else{let fe=Array.from(L.querySelectorAll("input:checked"),le=>+le.value);if(!fe.length){p.textContent=c("Select a chapter.","\u062D\u062F\u0651\u062F \u0641\u0635\u0644\u0627\u064B.");return}let oe={};for(let le of fe)oe[o+"-"+ce(le+1)+".mp4"]=new Uint8Array(await(await P(Pn(le))).arrayBuffer());Be(B+".zip",new Blob([i(oe,{level:0})],{type:"application/zip"}))}}catch{p.textContent=c("Download unavailable.","\u0627\u0644\u062A\u0646\u0632\u064A\u0644 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D.")}finally{f.disabled=!1}}},{signal:we.signal});for(let t of["pointerdown","wheel","touchstart","keydown"])window.addEventListener(t,f=>{if(f.isTrusted){if(f.type==="keydown"&&f.key==="Escape"&&!document.fullscreenElement){W==="panel"?Oe():Ve();return}f.composedPath().includes(S)||((W==="mini"||W==="panel"&&a.mode==="live")&&(W="live"),W==="live"&&Mn())}},Tn);document.addEventListener("visibilitychange",()=>{!document.hidden||T||j||g||(W==="live"||W==="mini")&&(Le(),ie(c("Paused while you were away. Press play to continue.","\u062A\u0648\u0642\u0641\u062A \u0627\u0644\u062C\u0648\u0644\u0629 \u0645\u0624\u0642\u062A\u0627\u064B. \u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0644\u0645\u062A\u0627\u0628\u0639\u0629.")))},{signal:we.signal}),window.addEventListener("pagehide",()=>{ae()},{signal:we.signal}),window.addEventListener("pageshow",t=>{t.persisted&&W==="live"&&(T=!0,re("explore"),Me())},{signal:we.signal}),H()||(a.step=0),K(),a.mode==="arrive"?se(a.step,!0):E&&a.mode==="live"?se(a.step):a.mode==="film"?je():a.mode==="complete"?de():["live","explore"].includes(a.mode)?(T=!0,re("explore"),S.dataset.status="manual",Me()):de()}$n({id:"hangar",brand:"Hangar",title:"From the portfolio to a live app|\u0645\u0646 \u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A \u0625\u0644\u0649 \u0627\u0644\u062A\u0637\u0628\u064A\u0642",roles:[["Product lead|\u0645\u0633\u0624\u0648\u0644 \u0627\u0644\u0645\u0646\u062A\u062C","Survey the portfolio|\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A"],["Presenter|\u0645\u0642\u062F\u0651\u0645 \u0627\u0644\u0639\u0631\u0636","Launch a walkthrough|\u0628\u062F\u0621 \u062C\u0648\u0644\u0629"]],scenes:[{path:"/?products=all#products",target:'[aria-label="Which products"]',label:"Choose a scope|\u0627\u062E\u062A\u064A\u0627\u0631 \u0627\u0644\u0646\u0637\u0627\u0642",say:"Start in Products. Narrow the list to the products in focus or review the full portfolio.|\u0627\u0628\u062F\u0623 \u0645\u0646 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A. \u0627\u0639\u0631\u0636 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A \u0630\u0627\u062A \u0627\u0644\u0623\u0648\u0644\u0648\u064A\u0629 \u0623\u0648 \u062A\u0635\u0641\u0651\u062D \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0628\u0627\u0644\u0643\u0627\u0645\u0644.",audio:{en:"en-e5bc7a609db9",ar:"ar-4e4d2ef89ab5"}},{path:"/?products=all#products",target:'[data-product="systemdesigner"]',label:"Product view|\u0639\u0631\u0636 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A",say:"The product cards collect feedback and release information. Open a card to inspect its projects.|\u062A\u062C\u0645\u0639 \u0627\u0644\u0628\u0637\u0627\u0642\u0627\u062A \u0627\u0644\u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0648\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0627\u0644\u0625\u0635\u062F\u0627\u0631\u0627\u062A. \u0627\u0641\u062A\u062D \u0628\u0637\u0627\u0642\u0629 \u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0645\u0634\u0627\u0631\u064A\u0639\u0647\u0627.",audio:{en:"en-2db34e0317c1",ar:"ar-cded13426ca8"}},{path:"/?products=all#products",target:'a.pr-priorities[href="http://127.0.0.1:3370/"]',label:"Tour library|\u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u062C\u0648\u0644\u0627\u062A",say:"Open the tour library to search across all available apps, roles and chapters.|\u0627\u0641\u062A\u062D \u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u062C\u0648\u0644\u0627\u062A \u0644\u0644\u0628\u062D\u062B \u0641\u064A \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u0627\u062A \u0648\u0627\u0644\u0623\u062F\u0648\u0627\u0631 \u0648\u0627\u0644\u0641\u0635\u0648\u0644 \u0627\u0644\u0645\u062A\u0627\u062D\u0629.",audio:{en:"en-fa9d9f86121d",ar:"ar-d0476d5c6f3c"}},{path:"/?products=all#products",target:'[data-product="systemdesigner"]',label:"Inside a product|\u062F\u0627\u062E\u0644 \u0645\u0646\u062A\u062C",say:"Expand a product. Its tour link opens the app itself, with controls for live playback and exploration.|\u0627\u0641\u062A\u062D \u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u0645\u0646\u062A\u062C. \u064A\u0646\u0642\u0644\u0643 \u0631\u0627\u0628\u0637 \u0627\u0644\u062C\u0648\u0644\u0629 \u0625\u0644\u0649 \u0627\u0644\u062A\u0637\u0628\u064A\u0642 \u0646\u0641\u0633\u0647 \u0645\u0639 \u0623\u062F\u0648\u0627\u062A \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0648\u0627\u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641.",click:!0,expect:'a[href="http://127.0.0.1:3370/open/system"]',audio:{en:"en-850f966e128f",ar:"ar-44e230a152ab"}}]},`:host {
  all: initial;
  color-scheme: dark;
  font:
    15px/1.42 -apple-system,
    BlinkMacSystemFont,
    Arial,
    sans-serif;
  color: #f4f6fb;
  --t: #a9f1d2;
  --panel: #14181f;
  --muted: #b8bfce;
  --rule: #ffffff24;
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483647;
}
* {
  box-sizing: border-box;
}
button,
a,
input,
textarea {
  font: inherit;
  color: inherit;
  pointer-events: auto;
}
button,
a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
  min-height: 36px;
  gap: 7px;
  padding: 6px 11px;
  text-decoration: none;
  border-radius: 10px;
  transition: 0.2s;
}
button:hover,
a:hover {
  background: #ffffff17;
  border-color: #ffffff2d;
}
button:disabled {
  opacity: 0.38;
  cursor: default;
}
:focus-visible {
  outline: 3px solid var(--t);
  outline-offset: 2px;
}
button.primary,
a.primary {
  background: var(--t);
  font-weight: 650;
  color: #102921;
}
small,
.muted {
  color: var(--muted);
}
h1,
h2,
h3,
p {
  margin: 0;
  letter-spacing: normal;
}
svg {
  width: 18px;
  height: 18px;
  flex: none;
}
.row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.between {
  justify-content: space-between;
}
.wrap {
  flex-wrap: wrap;
}
.g {
  flex: 1;
}
#halo {
  position: fixed;
  box-shadow:
    0 0 0 2px #06201573,
    0 0 0 5px #68f4bc,
    0 0 0 8px #081f2440,
    0 0 0 200vmax #080b141d;
  border-radius: 10px;
  transition:
    top 0.18s,
    left 0.18s,
    width 0.18s,
    height 0.18s;
}
#halo:after {
  content: "";
  position: absolute;
  top: -10px;
  inset-inline-end: -9px;
  background: #062f25;
  width: 13px;
  height: 13px;
  border: 4px solid var(--t);
  border-radius: 50%;
  animation: breathe 1.6s infinite;
}
@keyframes breathe {
  50% {
    box-shadow: 0 0 0 12px #32bd8b33;
  }
}
#root {
  position: fixed;
  inset: 0;
  pointer-events: none;
}
.deck,
.dock,
.mini {
  pointer-events: auto;
  position: absolute;
  background: linear-gradient(125deg, #1b2129, #11141a 74%);
  border: 1px solid var(--rule);
  border-radius: 21px;
  box-shadow:
    0 16px 80px #0006,
    0 4px 12px #0002;
}
.deck {
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(840px, 94vw);
  max-height: 92dvh;
  overflow: auto;
  box-shadow:
    0 0 0 180vmax #040710a6,
    0 20px 120px #000b;
  overscroll-behavior: contain;
}
.head {
  padding: 14px 18px;
  border-bottom: 1px solid var(--rule);
  font-size: 14px;
}
.head b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.head i {
  display: block;
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--t);
  box-shadow: 0 0 0 4px #a8f5d415;
  margin: 0 9px;
}
.pad {
  padding: clamp(18px, 3vw, 34px);
}
.eyebrow {
  font-size: 11px;
  color: var(--t);
  font-weight: 650;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.cover {
  display: grid;
  grid-template-columns: 1fr 0.85fr;
  align-items: center;
  gap: 22px;
  margin: 8px 0 22px;
}
.cover img {
  width: 100%;
  aspect-ratio: 16/10;
  object-fit: cover;
  border-radius: 12px;
  box-shadow: 0 8px 35px #080b1255;
}
.cover h1 {
  font-size: clamp(29px, 3.25vw, 43px);
  letter-spacing: -0.04em;
  line-height: 1.09;
  text-wrap: balance;
  margin: 9px 0 18px;
}
.cover .primary {
  min-height: 43px;
  padding-inline: 17px;
}
.roles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 9px;
  margin: 10px 0 16px;
}
.roles button {
  align-items: start;
  flex-direction: column;
  text-align: start;
  background: #ffffff05;
  border: 1px solid var(--rule);
  font-size: 14px;
  padding: 12px;
  justify-content: flex-start;
}
.roles button[aria-pressed="true"] {
  border-color: var(--t);
  background: #a9f1d211;
}
.roles button:hover {
  background: #ffffff12;
}
button[aria-pressed="true"],
a:hover {
  color: var(--t);
}
.roles small {
  color: var(--t);
}
.steps {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4px 10px;
  margin-top: 8px;
}
.steps button {
  font-size: 13px;
  padding: 9px;
  justify-content: start;
  text-align: start;
  border: 1px solid var(--rule);
}
.steps b {
  font-variant-numeric: tabular-nums;
  color: var(--muted);
}
.dock {
  inset-inline-start: 50%;
  bottom: max(14px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  width: min(880px, 96vw);
  border-radius: 18px;
  padding: 10px 14px;
}
.dock.top {
  bottom: auto;
  top: max(12px, env(safe-area-inset-top));
}
[dir="rtl"] .dock {
  transform: translateX(50%);
}
.progress {
  display: flex;
  gap: 5px;
}
.progress button {
  min-height: 16px;
  flex: 1;
  padding: 0;
  border: 0;
  background: none;
}
.progress i {
  display: block;
  height: 4px;
  width: 100%;
  background: linear-gradient(
    90deg,
    var(--t) var(--played, 0%),
    #ffffff2d var(--played, 0%)
  );
  border-radius: 4px;
}
.progress button:hover i {
  height: 7px;
}
.dock .title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 650;
}
.dock .row button {
  font-size: 13px;
  padding: 6px 9px;
}
.dock .row .primary {
  padding-inline: 14px;
}
.copy {
  font-size: 15px;
  color: #f3f4f5;
  margin: 4px 4px 7px;
  text-wrap: pretty;
}
.dock .muted {
  font-size: 12px;
  margin-inline: 4px;
}
.dock .eyebrow {
  font-size: 11px;
  margin-inline: 4px;
}
.dock .actions {
  flex-wrap: wrap;
}
.mini {
  bottom: 18px;
  inset-inline-end: 18px;
  padding: 5px;
  border-radius: 14px;
}
.error {
  color: #f9c991;
}
.list {
  display: grid;
  gap: 8px;
}
.list button,
.list a,
.list label {
  border: 1px solid var(--rule);
  display: flex;
  justify-content: start;
  text-align: start;
  padding: 10px;
  border-radius: 10px;
}
.list label {
  cursor: pointer;
}
textarea {
  width: 100%;
  padding: 10px;
  resize: vertical;
  border: 1px solid var(--rule);
  background: #11161b;
  min-height: 94px;
  border-radius: 12px;
  margin-top: 16px;
}
.deck video {
  display: block;
  width: 100%;
  max-height: 55dvh;
  background: #060709;
}
.deck h2 {
  font-size: 23px;
  letter-spacing: -0.025em;
  margin-bottom: 10px;
}
.deck p {
  margin: 10px 0;
  font-size: 14px;
  color: var(--muted);
}
.deck a {
  font-size: 14px;
}
.deck .action {
  margin-top: 14px;
}
.pill {
  font-size: 12px;
  color: var(--t);
  padding: 4px 10px;
  background: #ade8d40d;
  border: 1px solid #ade8d41a;
  border-radius: 28px;
}
input {
  accent-color: var(--t);
}
[dir="rtl"] * {
  letter-spacing: 0;
  line-height: 1.5;
}
@media (max-width: 660px) {
  .cover {
    display: block;
    margin: 0 0 12px;
  }
  .cover img {
    display: none;
  }
  .head {
    padding: 10px;
    font-size: 13px;
  }
  .head button {
    font-size: 13px;
    padding: 4px 7px;
  }
  .roles {
    grid-template-columns: 1fr;
  }
  .roles button {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    min-height: 42px;
    padding: 8px;
    font-size: 13px;
  }
  .roles small {
    min-width: 31%;
  }
  .steps {
    grid-template-columns: 1fr;
  }
  .dock {
    padding: 8px;
    border-radius: 14px;
  }
  .dock .row {
    gap: 1px;
  }
  .dock .actions button {
    padding: 5px 8px;
  }
  .extra {
    display: none;
  }
  .copy {
    font-size: 13px;
    max-height: 16dvh;
    overflow: auto;
  }
  .dock .title {
    font-size: 13px;
  }
  .dock .eyebrow {
    font-size: 10px;
  }
  .deck {
    max-height: 94dvh;
  }
  .dock .row button.primary {
    padding-inline: 9px;
  }
  .deck p {
    font-size: 13px;
  }
}
@media (prefers-reduced-motion: reduce) {
  * {
    animation: none !important;
    transition: none !important;
  }
}

.manual {
  font-weight: 600;
  padding: 0 10px;
  color: #dbe3ef;
  font-size: 13px;
}
.mini.row {
  max-width: calc(100vw - 16px);
  bottom: max(12px, env(safe-area-inset-bottom));
  inset-inline-end: 8px;
}
@media (max-width: 420px) {
  .mini.row {
    gap: 1px;
  }
  .mini.row button {
    padding-inline: 8px;
  }
  .manual {
    font-size: 12px;
    padding-inline: 6px;
  }
}

/* Keep takeover controls reachable on narrow screens. */
.mini.row {
  flex-wrap: wrap;
  justify-content: flex-end;
}
@media (max-width: 480px) {
  .mini.row .manual {
    flex-basis: 100%;
    text-align: center;
  }
}
`,bn);})();
