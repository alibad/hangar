(()=>{var $=Uint8Array,ee=Uint16Array,We=Int32Array,Ne=new $([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),He=new $([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),tn=new $([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),fn=function(e,n){for(var a=new ee(31),t=0;t<31;++t)a[t]=n+=1<<e[t-1];for(var s=new We(a[30]),t=1;t<30;++t)for(var l=a[t];l<a[t+1];++l)s[l]=l-a[t]<<5|t;return{b:a,r:s}},un=fn(Ne,2),Un=un.b,Be=un.r;Un[28]=258,Be[258]=28;var hn=fn(He,0),Gn=hn.b,rn=hn.r,De=new ee(32768);for(T=0;T<32768;++T)pe=(T&43690)>>1|(T&21845)<<1,pe=(pe&52428)>>2|(pe&13107)<<2,pe=(pe&61680)>>4|(pe&3855)<<4,De[T]=((pe&65280)>>8|(pe&255)<<8)>>1;var pe,T,Ce=(function(e,n,a){for(var t=e.length,s=0,l=new ee(n);s<t;++s)e[s]&&++l[e[s]-1];var p=new ee(n);for(s=1;s<n;++s)p[s]=p[s-1]+l[s-1]<<1;var v;if(a){v=new ee(1<<n);var z=15-n;for(s=0;s<t;++s)if(e[s])for(var m=s<<4|e[s],u=n-e[s],y=p[e[s]-1]++<<u,P=y|(1<<u)-1;y<=P;++y)v[De[y]>>z]=m}else for(v=new ee(t),s=0;s<t;++s)e[s]&&(v[s]=De[p[e[s]-1]++]>>15-e[s]);return v}),xe=new $(288);for(T=0;T<144;++T)xe[T]=8;var T;for(T=144;T<256;++T)xe[T]=9;var T;for(T=256;T<280;++T)xe[T]=7;var T;for(T=280;T<288;++T)xe[T]=8;var T,Pe=new $(32);for(T=0;T<32;++T)Pe[T]=5;var T,Fn=Ce(xe,9,0);var In=Ce(Pe,5,0);var pn=function(e){return(e+7)/8|0},vn=function(e,n,a){return(n==null||n<0)&&(n=0),(a==null||a>e.length)&&(a=e.length),new $(e.subarray(n,a))};var Rn=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],Ee=function(e,n,a){var t=new Error(n||Rn[e]);if(t.code=e,Error.captureStackTrace&&Error.captureStackTrace(t,Ee),!a)throw t;return t};var ve=function(e,n,a){a<<=n&7;var t=n/8|0;e[t]|=a,e[t+1]|=a>>8},Se=function(e,n,a){a<<=n&7;var t=n/8|0;e[t]|=a,e[t+1]|=a>>8,e[t+2]|=a>>16},Le=function(e,n){for(var a=[],t=0;t<e.length;++t)e[t]&&a.push({s:t,f:e[t]});var s=a.length,l=a.slice();if(!s)return{t:gn,l:0};if(s==1){var p=new $(a[0].s+1);return p[a[0].s]=1,{t:p,l:1}}a.sort(function(b,S){return b.f-S.f}),a.push({s:-1,f:25001});var v=a[0],z=a[1],m=0,u=1,y=2;for(a[0]={s:-1,f:v.f+z.f,l:v,r:z};u!=s-1;)v=a[a[m].f<a[y].f?m++:y++],z=a[m!=u&&a[m].f<a[y].f?m++:y++],a[u++]={s:-1,f:v.f+z.f,l:v,r:z};for(var P=l[0].s,t=1;t<s;++t)l[t].s>P&&(P=l[t].s);var C=new ee(P+1),I=qe(a[u-1],C,0);if(I>n){var t=0,i=0,k=I-n,K=1<<k;for(l.sort(function(S,A){return C[A.s]-C[S.s]||S.f-A.f});t<s;++t){var M=l[t].s;if(C[M]>n)i+=K-(1<<I-C[M]),C[M]=n;else break}for(i>>=k;i>0;){var N=l[t].s;C[N]<n?i-=1<<n-C[N]++-1:++t}for(;t>=0&&i;--t){var F=l[t].s;C[F]==n&&(--C[F],++i)}I=n}return{t:new $(C),l:I}},qe=function(e,n,a){return e.s==-1?Math.max(qe(e.l,n,a+1),qe(e.r,n,a+1)):n[e.s]=a},an=function(e){for(var n=e.length;n&&!e[--n];);for(var a=new ee(++n),t=0,s=e[0],l=1,p=function(z){a[t++]=z},v=1;v<=n;++v)if(e[v]==s&&v!=n)++l;else{if(!s&&l>2){for(;l>138;l-=138)p(32754);l>2&&(p(l>10?l-11<<5|28690:l-3<<5|12305),l=0)}else if(l>3){for(p(s),--l;l>6;l-=6)p(8304);l>2&&(p(l-3<<5|8208),l=0)}for(;l--;)p(s);l=1,s=e[v]}return{c:a.subarray(0,t),n}},Ae=function(e,n){for(var a=0,t=0;t<n.length;++t)a+=e[t]*n[t];return a},dn=function(e,n,a){var t=a.length,s=pn(n+2);e[s]=t&255,e[s+1]=t>>8,e[s+2]=e[s]^255,e[s+3]=e[s+1]^255;for(var l=0;l<t;++l)e[s+l+4]=a[l];return(s+4+t)*8},on=function(e,n,a,t,s,l,p,v,z,m,u){ve(n,u++,a),++s[256];for(var y=Le(s,15),P=y.t,C=y.l,I=Le(l,15),i=I.t,k=I.l,K=an(P),M=K.c,N=K.n,F=an(i),b=F.c,S=F.n,A=new ee(19),x=0;x<M.length;++x)++A[M[x]&31];for(var x=0;x<b.length;++x)++A[b[x]&31];for(var g=Le(A,7),R=g.t,q=g.l,H=19;H>4&&!R[tn[H-1]];--H);var X=m+5<<3,L=Ae(s,xe)+Ae(l,Pe)+p,O=Ae(s,P)+Ae(l,i)+p+14+3*H+Ae(A,R)+2*A[16]+3*A[17]+7*A[18];if(z>=0&&X<=L&&X<=O)return dn(n,u,e.subarray(z,z+m));var ne,o,V,J;if(ve(n,u,1+(O<L)),u+=2,O<L){ne=Ce(P,C,0),o=P,V=Ce(i,k,0),J=i;var Z=Ce(R,q,0);ve(n,u,N-257),ve(n,u+5,S-1),ve(n,u+10,H-4),u+=14;for(var x=0;x<H;++x)ve(n,u+3*x,R[tn[x]]);u+=3*H;for(var E=[M,b],Q=0;Q<2;++Q)for(var se=E[Q],x=0;x<se.length;++x){var B=se[x]&31;ve(n,u,Z[B]),u+=R[B],B>15&&(ve(n,u,se[x]>>5&127),u+=se[x]>>12)}}else ne=Fn,o=xe,V=In,J=Pe;for(var x=0;x<v;++x){var D=t[x];if(D>255){var B=D>>18&31;Se(n,u,ne[B+257]),u+=o[B+257],B>7&&(ve(n,u,D>>23&31),u+=Ne[B]);var le=D&31;Se(n,u,V[le]),u+=J[le],le>3&&(Se(n,u,D>>5&8191),u+=He[le])}else Se(n,u,ne[D]),u+=o[D]}return Se(n,u,ne[256]),u+o[256]},jn=new We([65540,131080,131088,131104,262176,1048704,1048832,2114560,2117632]),gn=new $(0),On=function(e,n,a,t,s,l){var p=l.z||e.length,v=new $(t+p+5*(1+Math.ceil(p/7e3))+s),z=v.subarray(t,v.length-s),m=l.l,u=(l.r||0)&7;if(n){u&&(z[0]=l.r>>3);for(var y=jn[n-1],P=y>>13,C=y&8191,I=(1<<a)-1,i=l.p||new ee(32768),k=l.h||new ee(I+1),K=Math.ceil(a/3),M=2*K,N=function(ie){return(e[ie]^e[ie+1]<<K^e[ie+2]<<M)&I},F=new We(25e3),b=new ee(288),S=new ee(32),A=0,x=0,g=l.i||0,R=0,q=l.w||0,H=0;g+2<p;++g){var X=N(g),L=g&32767,O=k[X];if(i[L]=O,k[X]=L,q<=g){var ne=p-g;if((A>7e3||R>24576)&&(ne>423||!m)){u=on(e,z,0,F,b,S,x,R,H,g-H,u),R=A=x=0,H=g;for(var o=0;o<286;++o)b[o]=0;for(var o=0;o<30;++o)S[o]=0}var V=2,J=0,Z=C,E=L-O&32767;if(ne>2&&X==N(g-E))for(var Q=Math.min(P,ne)-1,se=Math.min(32767,g),B=Math.min(258,ne);E<=se&&--Z&&L!=O;){if(e[g+V]==e[g+V-E]){for(var D=0;D<B&&e[g+D]==e[g+D-E];++D);if(D>V){if(V=D,J=E,D>Q)break;for(var le=Math.min(E,D-2),w=0,o=0;o<le;++o){var Y=g-E+o&32767,Me=i[Y],be=Y-Me&32767;be>w&&(w=be,O=Y)}}}L=O,O=i[L],E+=L-O&32767}if(J){F[R++]=268435456|Be[V]<<18|rn[J];var de=Be[V]&31,re=rn[J]&31;x+=Ne[de]+He[re],++b[257+de],++S[re],q=g+V,++A}else F[R++]=e[g],++b[e[g]]}}for(g=Math.max(g,q);g<p;++g)F[R++]=e[g],++b[e[g]];u=on(e,z,m,F,b,S,x,R,H,g-H,u),m||(l.r=u&7|z[u/8|0]<<3,u-=7,l.h=k,l.p=i,l.i=g,l.w=q)}else{for(var g=l.w||0;g<p+m;g+=65535){var ue=g+65535;ue>=p&&(z[u/8|0]=m,ue=p),u=dn(z,u+1,e.subarray(g,ue))}l.i=p}return vn(v,0,t+pn(u)+s)},Ln=(function(){for(var e=new Int32Array(256),n=0;n<256;++n){for(var a=n,t=9;--t;)a=(a&1&&-306674912)^a>>>1;e[n]=a}return e})(),Bn=function(){var e=-1;return{p:function(n){for(var a=e,t=0;t<n.length;++t)a=Ln[a&255^n[t]]^a>>>8;e=a},d:function(){return~e}}};var Dn=function(e,n,a,t,s){if(!s&&(s={l:1},n.dictionary)){var l=n.dictionary.subarray(-32768),p=new $(l.length+e.length);p.set(l),p.set(e,l.length),e=p,s.w=l.length}return On(e,n.level==null?6:n.level,n.mem==null?s.l?Math.ceil(Math.max(8,Math.min(13,Math.log(e.length)))*1.5):20:12+n.mem,a,t,s)},mn=function(e,n){var a={};for(var t in e)a[t]=e[t];for(var t in n)a[t]=n[t];return a};var W=function(e,n,a){for(;a;++n)e[n]=a,a>>>=8};function qn(e,n){return Dn(e,n||{},0,0)}var xn=function(e,n,a,t){for(var s in e){var l=e[s],p=n+s,v=t;Array.isArray(l)&&(v=mn(t,l[1]),l=l[0]),ArrayBuffer.isView(l)?a[p]=[l,v]:(a[p+="/"]=[new $(0),v],xn(l,p,a,t))}},sn=typeof TextEncoder<"u"&&new TextEncoder,Zn=typeof TextDecoder<"u"&&new TextDecoder,Wn=0;try{Zn.decode(gn,{stream:!0}),Wn=1}catch{}function ln(e,n){if(n){for(var a=new $(e.length),t=0;t<e.length;++t)a[t]=e.charCodeAt(t);return a}if(sn)return sn.encode(e);for(var s=e.length,l=new $(e.length+(e.length>>1)),p=0,v=function(u){l[p++]=u},t=0;t<s;++t){if(p+5>l.length){var z=new $(p+8+(s-t<<1));z.set(l),l=z}var m=e.charCodeAt(t);m<128||n?v(m):m<2048?(v(192|m>>6),v(128|m&63)):m>55295&&m<57344?(m=65536+(m&1047552)|e.charCodeAt(++t)&1023,v(240|m>>18),v(128|m>>12&63),v(128|m>>6&63),v(128|m&63)):(v(224|m>>12),v(128|m>>6&63),v(128|m&63))}return vn(l,0,p)}var Ze=function(e){var n=0;if(e)for(var a in e){var t=e[a].length;t>65535&&Ee(9),n+=t+4}return n},cn=function(e,n,a,t,s,l,p,v){var z=t.length,m=a.extra,u=v&&v.length,y=Ze(m);W(e,n,p!=null?33639248:67324752),n+=4,p!=null&&(e[n++]=20,e[n++]=a.os),e[n]=20,n+=2,e[n++]=a.flag<<1|(l<0&&8),e[n++]=s&&8,e[n++]=a.compression&255,e[n++]=a.compression>>8;var P=new Date(a.mtime==null?Date.now():a.mtime),C=P.getFullYear()-1980;if((C<0||C>119)&&Ee(10),W(e,n,C<<25|P.getMonth()+1<<21|P.getDate()<<16|P.getHours()<<11|P.getMinutes()<<5|P.getSeconds()>>1),n+=4,l!=-1&&(W(e,n,a.crc),W(e,n+4,l<0?-l-2:l),W(e,n+8,a.size)),W(e,n+12,z),W(e,n+14,y),n+=16,p!=null&&(W(e,n,u),W(e,n+6,a.attrs),W(e,n+10,p),n+=14),e.set(t,n),n+=z,y)for(var I in m){var i=m[I],k=i.length;W(e,n,+I),W(e,n+2,k),e.set(i,n+4),n+=4+k}return u&&(e.set(v,n),n+=u),n},Nn=function(e,n,a,t,s){W(e,n,101010256),W(e,n+8,a),W(e,n+10,a),W(e,n+12,t),W(e,n+16,s)};function yn(e,n){n||(n={});var a={},t=[];xn(e,"",a,n);var s=0,l=0;for(var p in a){var v=a[p],z=v[0],m=v[1],u=m.level==0?0:8,y=ln(p),P=y.length,C=m.comment,I=C&&ln(C),i=I&&I.length,k=Ze(m.extra);P>65535&&Ee(11);var K=u?qn(z,m):z,M=K.length,N=Bn();N.p(z),t.push(mn(m,{size:z.length,crc:N.d(),c:K,f:y,m:I,u:P!=p.length||I&&C.length!=i,o:s,compression:u})),s+=30+P+k+M,l+=76+2*(P+k)+(i||0)+M}for(var F=new $(l+22),b=s,S=l-s,A=0;A<t.length;++A){var y=t[A];cn(F,y.o,y,y.f,y.u,y.c.length);var x=30+y.f.length+Ze(y.extra);F.set(y.c,y.o+x),cn(F,s,y,y.f,y.u,y.c.length,y.o,y.m),s+=16+x+(y.m?y.m.length:0)}return Nn(F,s,t.length,S,b),F}async function Hn(e,n,a){if(!["localhost","127.0.0.1"].includes(location.hostname)||document.querySelector("hq-app-tour"))return;let t=e.id,s="hq:native:"+t,l="hq:active",p="http://127.0.0.1:3370/",v=p+"media/"+t+"/",z=(r,f,c)=>{try{return JSON.parse(r.getItem(f))??c}catch{return c}},m=(r,f,c)=>{try{return r.setItem(f,JSON.stringify(c)),!0}catch{return!1}},u=new URLSearchParams(location.search),y=u.get("walkthrough")===t;if(!y&&sessionStorage.getItem(l)!==t)return;document.body||await new Promise(r=>document.addEventListener("DOMContentLoaded",r,{once:!0}));let P=z(sessionStorage,s,null),C=[["Overview|\u0646\u0638\u0631\u0629 \u0639\u0627\u0645\u0629",e.title,...e.scenes.map((r,f)=>f)],...e.roles.map((r,f)=>[...r,f*2,f*2+1])],I=z(localStorage,s+":settings",{}),i=y||!P?{role:C[+u.get("tour")]?+u.get("tour"):0,step:0,mode:"home",lang:u.get("lang")==="ar"?"ar":u.get("lang")==="en"?"en":I.lang||"en",voice:I.voice||"ali",cc:I.cc!==!1}:P;if(y){u.get("play")==="live"&&(i.mode="live",i.step=+u.get("chapter")||0),u.get("play")==="film"&&(i.mode="film");let r=new URL(location.href);for(let f of["walkthrough","lang","tour","play","chapter"])r.searchParams.delete(f);history.replaceState(history.state,"",r)}let k=document.createElement("hq-app-tour"),K=k.attachShadow({mode:"open"});K.innerHTML="<style>"+n+'</style><div id="halo" hidden></div><div id="root"></div>';let M=r=>K.querySelector(r),N=M("#root"),F=M("#halo");document.body.append(k);let b=new Audio,S=0,A=!0,x=!1,g=!1,R=null,q="",H,X=null,L=!1,O,ne=document.activeElement,o=(r,f)=>i.lang==="ar"?f:r,V=r=>r.split("|")[i.lang==="ar"?1:0]||r.split("|")[0],J=r=>String(r??"").replace(/[&<>"']/g,f=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[f]),Z=r=>J(V(r)),E=()=>C[i.role].slice(2),Q=()=>e.scenes[E()[i.step]],se=()=>s+":"+i.role,B=()=>{sessionStorage.setItem(l,t),m(sessionStorage,s,i),m(localStorage,s+":settings",{lang:i.lang,cc:i.cc,voice:i.voice})},D=()=>m(localStorage,se(),{step:i.step,done:g,scene:Q().label}),le=(r,f=!1)=>{let c=new URL(e.scenes[E()[r]].path,location.origin);return c.searchParams.set("walkthrough",t),c.searchParams.set("tour",i.role),c.searchParams.set("lang",i.lang),f&&(c.searchParams.set("play","live"),c.searchParams.set("chapter",r)),c.href},w=(r,f,c="",h="")=>'<button type="button" data-act="'+r+'" class="'+c+'" '+h+">"+f+"</button>",Y=(r,f,c)=>w(r,c,"",'aria-label="'+f+'" title="'+f+'"'),Me=()=>w("lang",o("\u0639\u0631\u0628\u064A","EN")),be=()=>'<header class="row head"><i></i><b>'+J(e.brand)+'</b><div class="g"></div>'+Me()+Y("fullscreen",o("Fullscreen","\u0645\u0644\u0621 \u0627\u0644\u0634\u0627\u0634\u0629"),"\u26F6")+Y("feedback",o("Feedback","\u0645\u0644\u0627\u062D\u0638\u0627\u062A"),"\u270E")+Y("close",o("Close tour","\u0625\u063A\u0644\u0627\u0642 \u0627\u0644\u062C\u0648\u0644\u0629"),"\u2715")+"</header>",de=r=>String(r).padStart(2,"0"),re=r=>{i.mode=r,B()},ue=(r,f)=>{q=r,k.dataset.view=r,N.dir=o("ltr","rtl"),N.lang=i.lang,N.innerHTML=f},ie=(r,f)=>ue("panel",'<div class="deck" role="dialog" aria-label="'+J(r)+'">'+be()+'<div class="pad"><h2>'+J(r)+"</h2>"+f+'<div class="action">'+w("back",o("\u2190 Back","\u0639\u0648\u062F\u0629 \u2192"))+"</div></div></div>");function ae(){S++,A=!0,clearInterval(H),F.hidden=!0,b.pause(),X?.pause(),X=null,R=null,O&&(speechSynthesis.cancel(),O=null)}function Ge(){ae(),sessionStorage.removeItem(l),sessionStorage.removeItem(s),clearInterval(An),k.remove(),we.abort(),ne?.focus?.({preventScroll:!0})}function wn(){return C.map(([r,f],c)=>w("role-"+c,"<small>"+Z(r)+"</small>"+Z(f),"",'aria-pressed="'+(i.role===c)+'"')).join("")}function $e(){return E().map((r,f)=>w("step-"+f,"<b>"+de(f+1)+"</b> "+Z(e.scenes[r].label))).join("")}function ge(){ae(),i.hidden=!1,x=g=!1,re("home");let r=z(localStorage,se(),{}),f=r.step>0&&!r.done&&e.scenes[E()[r.step]]?.label===r.scene;ue("home",'<div class="deck" role="dialog" aria-label="'+o("Guided tours","\u0627\u0644\u062C\u0648\u0644\u0627\u062A")+'">'+be()+'<section class="pad"><div class="cover"><div><div class="eyebrow">'+Z(C[i.role][0])+" \xB7 "+E().length+" "+o("chapters","\u0641\u0635\u0648\u0644")+"</div><h1>"+Z(C[i.role][1])+'</h1><div class="row wrap">'+w("start","\u25B6 &nbsp;"+o("Play live","\u062A\u0634\u063A\u064A\u0644 \u062D\u064A\u0651"),"primary")+w("film",o("Watch film","\u0634\u0627\u0647\u062F \u0627\u0644\u0641\u064A\u0644\u0645"))+(t==="handstand"?w("ios",o("Open iPhone app \u2197","\u0641\u062A\u062D \u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u0622\u064A\u0641\u0648\u0646 \u2197")):"")+(f?w("step-"+r.step,o("Resume","\u0645\u062A\u0627\u0628\u0639\u0629")+" \xB7 "+de(r.step+1)):"")+'</div></div><img alt="" src="'+v+"poster-"+(t==="system"&&!i.role?5:E()[0])+'.jpg"></div><div class="roles">'+wn()+"</div><p>"+o("The guide uses this app. Touch any control to take over. Resume restarts this chapter here. Rejoin keeps your changes in this tab and opens another.","\u062A\u0639\u0645\u0644 \u0627\u0644\u062C\u0648\u0644\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u062A\u0637\u0628\u064A\u0642. \u0627\u0644\u0645\u0633 \u0623\u064A \u0623\u062F\u0627\u0629 \u0644\u062A\u062A\u0648\u0644\u0651\u0649 \u0627\u0644\u062A\u062D\u0643\u0645. \u0627\u0633\u062A\u0623\u0646\u0641 \u0627\u0644\u0641\u0635\u0644 \u0647\u0646\u0627 \u0623\u0648 \u062A\u0627\u0628\u0639\u0647 \u0641\u064A \u0635\u0641\u062D\u0629 \u0623\u062E\u0631\u0649 \u0644\u0644\u0627\u062D\u062A\u0641\u0627\u0638 \u0628\u062A\u063A\u064A\u064A\u0631\u0627\u062A\u0643.")+'</p><div class="steps">'+$e()+'</div><div class="row between wrap action"><a href="'+p+'" target="_blank" rel="noopener">'+o("\u2190 All apps","\u0643\u0644 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u0627\u062A \u2192")+"</a>"+w("download",o("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"))+w("voice",Te())+"</div></section></div>"),e.roles.length>2&&innerWidth>660&&(M(".roles").style.gridTemplateColumns="1fr 1fr");let c=M("img");c.onerror=()=>{c.remove(),M(".cover").style.gridTemplateColumns="1fr"}}function Te(){return i.voice==="off"?o("Muted","\u0635\u0627\u0645\u062A"):i.voice==="device"?o("Device voice","\u0635\u0648\u062A \u0627\u0644\u062C\u0647\u0627\u0632"):o("Ali\u2019s voice","\u0635\u0648\u062A \u0639\u0644\u064A")}let bn=()=>Y("reset",o("Reset tour","\u0625\u0639\u0627\u062F\u0629 \u0636\u0628\u0637 \u0627\u0644\u062C\u0648\u0644\u0629"),"\u21BA");function zn(){ae();try{localStorage.removeItem(se())}catch{}i.hidden=!1,i.step=0,re("home"),location.replace(le(0))}function te(r="",f=!1){if(i.hidden&&!f&&!A&&!g&&!x){_e();return}(f||g)&&(i.hidden=!1);let c=Q(),h=g?w("start",o("\u21BB Replay","\u0625\u0639\u0627\u062F\u0629"),"primary"):x?w("rejoin",o("Rejoin \u2197","\u0645\u062A\u0627\u0628\u0639\u0629 \u2197"),"primary"):w("pause",A&&k.dataset.status!=="loading"?"\u25B6":"\u2161","primary",'aria-label="'+(A&&k.dataset.status!=="loading"?o("Play","\u062A\u0634\u063A\u064A\u0644"):o("Pause","\u0625\u064A\u0642\u0627\u0641 \u0645\u0624\u0642\u062A"))+'"');ue("live",'<section class="dock" aria-label="'+J(e.brand)+'"><div class="row"><span class="eyebrow">'+de(i.step+1)+" / "+de(E().length)+'</span><span class="title">'+Z(c.label)+'</span><div class="g"></div><span class="muted extra">'+Z(C[i.role][0])+"</span>"+Me()+bn()+Y("hide",o("Hide guide","\u0625\u062E\u0641\u0627\u0621"),"\u2212")+Y("close",o("Close tour","\u0625\u063A\u0644\u0627\u0642"),"\u2715")+'</div><div class="progress" dir="ltr">'+E().map((d,U)=>w("step-"+U,"<i></i>","",'aria-label="'+Z(e.scenes[d].label)+'"')).join("")+'</div><span class="time" role="progressbar" aria-label="'+o("Chapter playback","\u062A\u0642\u062F\u0645 \u0627\u0644\u0641\u0635\u0644")+'"></span><div role="status" class="copy '+(f?"error":"")+'">'+(r?J(r):i.cc?Z(c.say):"")+'</div><div class="row actions"><div class="row" dir="ltr">'+Y("prev",o("Previous","\u0627\u0644\u0633\u0627\u0628\u0642"),"\u276E")+h+Y("next",o("Next","\u0627\u0644\u062A\u0627\u0644\u064A"),"\u276F")+"</div>"+w("chapters",o("Chapters","\u0627\u0644\u0641\u0635\u0648\u0644"))+'<div class="g"></div>'+w("voice",Te(),"extra")+w("cc","CC","",'aria-pressed="'+i.cc+'"')+Y("more",o("More controls","\u0627\u0644\u0645\u0632\u064A\u062F"),"\u2022\u2022\u2022")+"</div></section>"),M('[data-act="prev"]').disabled=i.step===0,M('[data-act="next"]').disabled=i.step>=E().length-1,Ue()}function Ue(){let r=M(".time");if(r){let U=R&&Number.isFinite(b.duration),j=g?100:U?Math.round(100*b.currentTime/b.duration):0;r.setAttribute("aria-valuenow",j),r.setAttribute("aria-valuetext",j+"% \xB7 "+(i.voice==="ali"&&b.muted?o("Muted","\u0635\u0627\u0645\u062A"):Te()))}if(N.querySelectorAll(".progress i").forEach((U,j)=>U.style.setProperty("--played",(g||j<i.step?100:j===i.step&&b.currentTime/b.duration*100||0)+"%")),!R?.isConnected||x||g||!ze(R)||q!=="live"){F.hidden=!0;return}let f=R.getBoundingClientRect(),c=M(".dock")?.getBoundingClientRect();if(!c)return;let h=Math.min(f.width+12,innerWidth-14),d=Math.min(f.height+12,innerHeight-14);Object.assign(F.style,{left:Math.min(innerWidth-h-7,Math.max(7,f.left-6))+"px",top:Math.min(innerHeight-d-7,Math.max(7,f.top-6))+"px",width:h+"px",height:d+"px"}),F.hidden=!1,M(".dock").classList.toggle("top",f.bottom>innerHeight-c.height-24&&f.top>c.height+26)}function ze(r){if(!r?.isConnected||!r.getClientRects().length||r.closest("[hidden],[inert]"))return!1;let f=r.getBoundingClientRect(),c=getComputedStyle(r);return f.width>0&&f.height>0&&c.visibility!=="hidden"&&(c.opacity!=="0"||r.localName.startsWith("flt-"))}let Ve=r=>String(r||"").replace(/\s+/g," ").trim(),kn=()=>{let r=[document];for(let f of r)for(let c of f.querySelectorAll("flt-glass-pane,flt-view,flutter-view,flt-semantics-host,flt-scene-host,flt-canvas-container,flt-semantics"))c.shadowRoot&&r.push(c.shadowRoot);return r};function Fe(r){if(Array.isArray(r)){for(let c of r){let h=Fe(c);if(h)return h}return}let f=/^(text|has):/.test(r);for(let c of kn()){if(!f){let j=Array.from(c.querySelectorAll(r)).find(ze);if(j)return j;continue}let h=Ve(r.slice(r.indexOf(":")+1)),d,U=1/0;for(let j of c.querySelectorAll("button,a,input,h1,h2,h3,h4,h5,h6,label,li,summary,span,p,em,strong,b,small,section,nav,article,option,output,td,th,dt,dd,div,[role],flt-semantics,flt-semantics span")){let he=[j.getAttribute("aria-label"),j.getAttribute("title"),j.textContent].map(Ve).find(fe=>r.startsWith("text:")?fe===h:fe.toLowerCase().includes(h.toLowerCase())),oe=he?he.length+(j.matches("button,a,[role=button],[role=tab],flt-semantics")?0:.25):1/0;oe<U&&ze(j)&&(d=j,U=oe)}if(d)return d.closest("button,a,[role=button],[role=tab],flt-semantics")||d}}let me=r=>new Promise(f=>setTimeout(f,r));async function ye(r,f,c=t==="rts"?9e4:3e4){let h=Date.now()+c;for(;f===S&&Date.now()<h;){let d=Fe(r);if(d&&!d.disabled&&d.getAttribute("aria-disabled")!=="true")return d;await me(180)}if(f===S)throw Error("Missing "+JSON.stringify(r))}function Je(r){let f=new URL(r,location.origin),c=new URL(location.href);return c.pathname.replace(/\/$/,"")===f.pathname.replace(/\/$/,"")&&(!f.hash||c.hash===f.hash)&&[...f.searchParams].every(([h,d])=>c.searchParams.get(h)===d)}function Ye(r){r&&(R=r,r.scrollIntoView({block:r.getBoundingClientRect().height>innerHeight*.8?"start":"center",inline:"nearest",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}),Ue())}function Ke(r){if(!r||r.matches("button[type=submit]")&&r.form)throw Error("Unavailable or submitting control");t==="poly"&&r.closest('button[aria-label="\u0630"]')?(r.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"mouse",isPrimary:!0,bubbles:!0,cancelable:!0})),r.dispatchEvent(new PointerEvent("pointerup",{pointerType:"mouse",isPrimary:!0,bubbles:!0}))):r.click()}function Xe(r){console.warn("Tour paused:",t,i.step,r.message),ae(),k.dataset.status="error",te(b.error?o("Narration unavailable. Check Hangar Tours and press Play to retry.","\u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0627\u0644\u0635\u0648\u062A\u064A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D. \u062A\u0623\u0643\u062F \u0645\u0646 \u062A\u0634\u063A\u064A\u0644 \u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u062C\u0648\u0644\u0627\u062A \u062B\u0645 \u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u064B\u0627."):o("This step is unavailable. Retry or choose another chapter.","\u0647\u0630\u0647 \u0627\u0644\u062E\u0637\u0648\u0629 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0623\u0648 \u0627\u062E\u062A\u0631 \u0641\u0635\u0644\u0627\u064B \u0622\u062E\u0631."),!0)}function Sn(){q!=="live"||x||g||(ae(),x=!0,re("explore"),k.dataset.status="manual",ke())}function Qe(r){let f=document.createElement("a");f.target="_blank",f.rel="noopener",f.href=le(r,!0),document.body.append(f),f.click(),f.remove()}function _e(){ue("mini",'<div class="mini">'+w("restore","\u25B6 "+o("Tour","\u0627\u0644\u062C\u0648\u0644\u0629"))+"</div>"),F.hidden=!0}async function ce(r,f=!1,c=!1){if(r<0||r>=E().length)return;if(x&&!f){Qe(r);return}ae();let h=S;i.step=r,g=!1,x=!1,L=!1;let d=Q();if(i.mode="live",B(),D(),k.dataset.status="loading",k.dataset.step=String(E()[r]),!f&&(!Je(d.path)||d.reload||c)){re("arrive");let U=new URL(d.path,location.origin);U.pathname===location.pathname&&U.search===location.search?(history.replaceState(history.state,"",U),location.reload()):location.assign(d.path);return}te(o("Opening the next chapter\u2026","\u062C\u0627\u0631\u064D \u0641\u062A\u062D \u0627\u0644\u0641\u0635\u0644\u2026"));try{if(f&&!Je(d.path))throw Error("Unexpected path "+location.pathname);for(let _ of d.prepare||(d.ifMissing&&!Fe(d.target)?d.ifMissing:[])){let G=await ye(_,h);if(S!==h||(await me(350),S!==h)||(ze(G)||(G=await ye(_,h)),S!==h))return;Ke(G),await me(390)}let U=await ye(d.target,h);if(S!==h||(await me(320),S!==h)||(ze(U)||(U=await ye(d.target,h)),S!==h))return;R=U,A=!1,te(),Ye(U),H=setInterval(Ue,100),k.dataset.status="ready";let j=v+d.audio[i.lang]+".mp3";b.crossOrigin="anonymous",b.src=j,b.muted=i.voice!=="ali",b.preload="auto";let he=()=>{if(i.voice!=="device")return;let _=speechSynthesis.getVoices().find(nn=>nn.localService&&nn.lang.startsWith(i.lang));if(!_)return;let G=new SpeechSynthesisUtterance(V(d.say));G.voice=_,G.lang=_.lang,O=G,G.onend=G.onerror=()=>{O===G&&(O=null)},speechSynthesis.speak(G)},oe=[400,1e3,2e3,4e3],fe=async(_=0)=>{try{await b.play(),h===S&&!A&&(_&&te(),he())}catch(G){if(h!==S||A)return;if(G.name==="NotAllowedError"){A=!0,te(o("Press play to enable narration.","\u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0633\u0645\u0627\u0639 \u0627\u0644\u062A\u0639\u0644\u064A\u0642.")),k.dataset.status="blocked";return}if(_<oe.length)return te(o("Reconnecting to narration\u2026","\u062C\u0627\u0631\u064D \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0627\u0644\u0635\u0648\u062A\u064A\u2026")),await me(oe[_]),h!==S||A?void 0:(b.src=j,fe(_+1));throw G}};if(await fe(),S!==h)return;let En=0;for(;h===S;){if(await me(70),h!==S)return;if(!A){if(b.error)throw Error(b.error.message);if(!L&&(b.currentTime>=b.duration*.52||b.ended)){if(L=!0,d.click){let _=await ye(d.target,h,3e3);if(h!==S)return;if(A){L=!1;continue}if(Ke(_),await me(180),h!==S)return;if(d.expect){let G=await ye(d.expect,h,1e4);if(h!==S)return;Ye(G)}}if(h!==S)return;k.dataset.status="verified"}if(b.ended&&L&&!O&&++En>=6){if(r+1<E().length){ce(r+1);return}ae(),g=!0,D(),re("complete"),k.dataset.status="done",te(o("Tour complete. Explore the app or choose another perspective.","\u0627\u0643\u062A\u0645\u0644\u062A \u0627\u0644\u062C\u0648\u0644\u0629. \u0627\u0633\u062A\u0643\u0634\u0641 \u0627\u0644\u062A\u0637\u0628\u064A\u0642 \u0623\u0648 \u0627\u062E\u062A\u0631 \u062F\u0648\u0631\u0627\u064B \u0622\u062E\u0631."));return}}}}catch(U){h===S&&Xe(U)}}let en=()=>fetch(p+"pulse/"+t,{cache:"no-store"}).catch(()=>{});en();let An=setInterval(en,12e4),we=new AbortController,Cn={signal:we.signal,capture:!0},Mn=()=>ie(o("Tour controls","\u0623\u062F\u0648\u0627\u062A \u0627\u0644\u062C\u0648\u0644\u0629"),'<div class="row wrap">'+w("reset",o("Reset tour","\u0625\u0639\u0627\u062F\u0629 \u0636\u0628\u0637 \u0627\u0644\u062C\u0648\u0644\u0629"))+w("library",o("All tours","\u0643\u0644 \u0627\u0644\u062C\u0648\u0644\u0627\u062A"))+w("voice",Te())+w("film",o("Watch film","\u0634\u0627\u0647\u062F \u0627\u0644\u0641\u064A\u0644\u0645"))+w("download",o("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"))+w("feedback",o("Feedback","\u0645\u0644\u0627\u062D\u0638\u0627\u062A"))+w("fullscreen",o("Fullscreen","\u0645\u0644\u0621 \u0627\u0644\u0634\u0627\u0634\u0629"))+"</div>"),Tn=r=>v+"scene-"+r+"-"+i.lang+".mp4",Ie=()=>{ae(),re("film"),ie(Z(C[i.role][1]),'<video controls crossorigin="anonymous" playsinline autoplay poster="'+v+"poster-"+(t==="system"&&!i.role?5:E()[0])+'.jpg" src="'+v+"tour-"+i.role+"-"+i.lang+'.mp4"><track kind="captions" src="'+v+"tour-"+i.role+"-"+i.lang+'.vtt" srclang="'+i.lang+'" label="'+o("English","\u0627\u0644\u0639\u0631\u0628\u064A\u0629")+'" '+(i.cc?"default":"")+'></video><p role="status"></p>'+w("start",o("Play live","\u062A\u0634\u063A\u064A\u0644 \u062D\u064A\u0651"),"primary")+w("download",o("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"))),X=M("video"),X.onerror=()=>{M("[role=status]").textContent=o("Film unavailable. You can still play live.","\u0627\u0644\u0641\u064A\u0644\u0645 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D. \u064A\u0645\u0643\u0646\u0643 \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u062C\u0648\u0644\u0629 \u0627\u0644\u062D\u064A\u0629.")}};function Re(r,f){let c=document.createElement("a");c.download=r,c.href=URL.createObjectURL(f),c.click(),setTimeout(()=>URL.revokeObjectURL(c.href),3e4)}function je(){A=!0,b.pause(),O&&speechSynthesis.pause()}function Pn(){ie(o("Feedback","\u0645\u0644\u0627\u062D\u0638\u0627\u062A"),"<p>"+Z(C[i.role][0])+" \xB7 "+Z(Q().label)+'</p><textarea maxlength="3000" aria-label="Feedback" placeholder="'+o("What could be clearer?","\u0645\u0627 \u0627\u0644\u0630\u064A \u064A\u062D\u062A\u0627\u062C \u0625\u0644\u0649 \u062A\u0648\u0636\u064A\u062D\u061F")+'"></textarea><p role="status">'+o("Notes stay in this browser. Export to share.","\u062A\u0628\u0642\u0649 \u0627\u0644\u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0647\u0646\u0627. \u0635\u062F\u0651\u0631\u0647\u0627 \u0644\u0645\u0634\u0627\u0631\u0643\u062A\u0647\u0627.")+"</p>"+w("save-note",o("Save note","\u062D\u0641\u0638"),"primary")+w("export",o("Export notes","\u062A\u0635\u062F\u064A\u0631"))),M("textarea").focus()}function ke(){i.hidden=!1,ue("live",'<section class="mini row" aria-label="'+o("Exploring","\u0627\u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641")+'"><span role="status" class="manual">'+o("You\u2019re in control","\u0627\u0644\u062A\u062D\u0643\u0651\u0645 \u0644\u0643")+"</span>"+w("resume",o("Resume","\u0627\u0633\u062A\u0626\u0646\u0627\u0641"),"primary",'title="'+o("Restart this chapter here","\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0641\u0635\u0644 \u0647\u0646\u0627")+'"')+w("rejoin",o("Rejoin \u2197","\u0645\u062A\u0627\u0628\u0639\u0629 \u2197"),"",'title="'+o("Resume in a new tab","\u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629 \u0641\u064A \u0635\u0641\u062D\u0629 \u0623\u062E\u0631\u0649")+'"')+Y("more",o("More controls","\u0627\u0644\u0645\u0632\u064A\u062F"),"\u2022\u2022\u2022")+Y("close",o("Close tour","\u0625\u063A\u0644\u0627\u0642 \u0627\u0644\u062C\u0648\u0644\u0629"),"\u2715")+"</section>")}function Oe(){if(X){ae(),ge();return}if(x){ke();return}if(i.mode==="home"||i.mode==="film"){ge();return}te()}K.addEventListener("click",async r=>{let f=r.target.closest("button[data-act]");if(!f)return;let c=f.dataset.act;if(c==="ios"){ie(o("Handstand Quest \xB7 iPhone","\u0647\u0627\u0646\u062F\u0633\u062A\u0627\u0646\u062F \u0643\u0648\u064A\u0633\u062A \xB7 \u0622\u064A\u0641\u0648\u0646"),"<p>"+o("Open the native app on a dedicated iPhone simulator. This restarts only the tour app on that simulator.","\u0627\u0641\u062A\u062D \u0627\u0644\u062A\u0637\u0628\u064A\u0642 \u0641\u064A \u0645\u062D\u0627\u0643\u064A \u0622\u064A\u0641\u0648\u0646 \u0645\u062E\u0635\u0651\u0635. \u0633\u064A\u064F\u0639\u0627\u062F \u062A\u0634\u063A\u064A\u0644 \u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u062C\u0648\u0644\u0629 \u0641\u064A \u0627\u0644\u0645\u062D\u0627\u0643\u064A \u0641\u0642\u0637.")+'</p><div class="steps">'+[o("Overview","\u0646\u0638\u0631\u0629 \u0639\u0627\u0645\u0629"),o("Athlete \xB7 Practice & timer","\u0631\u064A\u0627\u0636\u064A \xB7 \u0627\u0644\u062A\u062F\u0631\u064A\u0628 \u0648\u0627\u0644\u0645\u0624\u0642\u0651\u062A"),o("Coach \xB7 Workouts & exercises","\u0645\u062F\u0631\u0651\u0628 \xB7 \u0627\u0644\u0628\u0631\u0627\u0645\u062C \u0648\u0627\u0644\u062D\u0631\u0643\u0627\u062A")].map((h,d)=>w("ios-"+d,h)).join("")+'</div><p role="status"></p>');return}if(c.startsWith("ios-")){let h=M("[role=status]");f.disabled=!0,h.textContent=o("Starting iPhone Simulator\u2026","\u062C\u0627\u0631\u064D \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0645\u062D\u0627\u0643\u064A\u2026");try{if(!(await fetch(p+"device/handstand?tour="+c.slice(-1)+"&lang="+i.lang,{method:"POST",headers:{"Content-Type":"text/plain"},body:"launch"})).ok)throw Error();h.textContent=o("Playing in Simulator. Tap the app to take over.","\u0627\u0644\u062C\u0648\u0644\u0629 \u0641\u064A \u0627\u0644\u0645\u062D\u0627\u0643\u064A. \u0627\u0644\u0645\u0633 \u0627\u0644\u062A\u0637\u0628\u064A\u0642 \u0644\u062A\u062A\u0648\u0644\u0651\u0649 \u0627\u0644\u062A\u062D\u0643\u0645.")}catch{h.textContent=o("The iOS simulator could not start. Try again.","\u062A\u0639\u0630\u0651\u0631 \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0645\u062D\u0627\u0643\u064A. \u062D\u0627\u0648\u0644 \u0645\u062C\u062F\u062F\u0627\u064B.")}finally{f.disabled=!1}return}if(c==="close"){Ge();return}if(c==="fullscreen"){try{document.fullscreenElement?await document.exitFullscreen():await document.documentElement.requestFullscreen()}catch{}return}if(c==="reset"){zn();return}if(c==="resume"){x=!1,ce(i.step,!1,!0);return}if(c==="rejoin"){Qe(i.step);return}if(c==="library"){x?window.open(le(0),"_blank","noopener"):ge();return}if(c==="start"){ce(0,!1,g||L);return}if(c.startsWith("step-")){ce(+c.slice(5),!1,L);return}if(c==="prev"||c==="next"){ce(i.step+(c==="prev"?-1:1),!1,c==="prev");return}if(c.startsWith("role-")){i.role=+c.slice(5),i.step=0,ge(),M('[data-act="'+c+'"]').focus();return}if(c==="pause"){if(k.dataset.status==="loading"){ae(),k.dataset.status="paused",te(o("Paused. Press play to retry this chapter.","\u062A\u0648\u0642\u0641\u062A \u0627\u0644\u062C\u0648\u0644\u0629. \u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0641\u0635\u0644."));return}if(!R||b.error||k.dataset.status==="error"){ce(i.step,!1,!0);return}if(!A)je();else{A=!1;try{b.ended||await b.play(),O&&speechSynthesis.resume(),k.dataset.status==="blocked"&&(k.dataset.status="ready")}catch(h){Xe(h);return}}te();return}if(c==="cc"){i.cc=!i.cc,B(),te();return}if(c==="hide"){i.hidden=!0,B(),_e();return}if(c==="restore"||c==="back"){i.hidden=!1,B(),Oe();return}if(c==="film"){Ie();return}if(c==="lang"){i.lang=o("ar","en"),B(),X?Ie():x?ke():i.mode==="home"||g?ge():ce(i.step);return}if(je(),X?.pause(),F.hidden=!0,c==="chapters"&&ie(o("Chapters","\u0627\u0644\u0641\u0635\u0648\u0644"),'<div class="steps">'+$e()+"</div>"+w("library",o("All tours","\u0643\u0644 \u0627\u0644\u062C\u0648\u0644\u0627\u062A"))),c==="more"&&Mn(),c==="voice"){let h=window.speechSynthesis?.getVoices().some(d=>d.localService&&d.lang.startsWith(i.lang));ie(o("Narration","\u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0627\u0644\u0635\u0648\u062A\u064A"),'<div class="row wrap">'+["ali",...h?["device"]:[],"off"].map((d,U)=>w("set-"+d,d==="ali"?o("Ali\u2019s voice","\u0635\u0648\u062A \u0639\u0644\u064A"):d==="off"?o("Muted","\u0635\u0627\u0645\u062A"):o("Device voice","\u0635\u0648\u062A \u0627\u0644\u062C\u0647\u0627\u0632"),i.voice===d?"primary":"")).join("")+"</div>")}if(c.startsWith("set-")){i.voice=c.slice(4),B(),i.mode==="live"&&!x?ce(i.step):Oe();return}if(c==="feedback"&&Pn(),c==="save-note"){let h=M("textarea").value.trim();if(!h)return;let d={id:t,role:i.role,chapter:E()[i.step],label:V(Q().label),path:Q().path,lang:i.lang,date:new Date().toISOString(),note:h},U=m(localStorage,s+":notes",[...z(localStorage,s+":notes",[]),d]);M("[role=status]").textContent=U?o("Saved here.","\u062A\u0645 \u0627\u0644\u062D\u0641\u0638."):o("Storage unavailable.","\u0627\u0644\u062A\u062E\u0632\u064A\u0646 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D."),U&&(M("textarea").value="")}if(c==="export"&&Re(t+"-feedback.json",new Blob([JSON.stringify(z(localStorage,s+":notes",[]),null,2)],{type:"application/json"})),c==="download"&&ie(o("Downloads","\u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A"),E().map(h=>'<p><label><input type="checkbox" checked value="'+h+'"> '+Z(e.scenes[h].label)+"</label></p>").join("")+w("zip",o("Selected chapters \xB7 ZIP","\u0627\u0644\u0641\u0635\u0648\u0644 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \xB7 ZIP"),"primary")+w("mp4",o("Full film \xB7 MP4","\u0627\u0644\u0641\u064A\u0644\u0645 \u0643\u0627\u0645\u0644\u0627\u064B \xB7 MP4"))+'<p role="status"></p>'),c==="zip"||c==="mp4"){let h=M("[role=status]");f.disabled=!0;let d=i.lang;try{let U=async he=>{let oe=await fetch(he);if(!oe.ok)throw Error();return oe.blob()},j=t+"-"+i.role+"-"+d;if(c==="mp4")Re(j+".mp4",await U(v+"tour-"+i.role+"-"+d+".mp4"));else{let he=Array.from(N.querySelectorAll("input:checked"),fe=>+fe.value);if(!he.length){h.textContent=o("Select a chapter.","\u062D\u062F\u0651\u062F \u0641\u0635\u0644\u0627\u064B.");return}let oe={};for(let fe of he)oe[t+"-"+de(fe+1)+".mp4"]=new Uint8Array(await(await U(Tn(fe))).arrayBuffer());Re(j+".zip",new Blob([a(oe,{level:0})],{type:"application/zip"}))}}catch{h.textContent=o("Download unavailable.","\u0627\u0644\u062A\u0646\u0632\u064A\u0644 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D.")}finally{f.disabled=!1}}},{signal:we.signal});for(let r of["pointerdown","wheel","touchstart","keydown"])window.addEventListener(r,f=>{if(f.isTrusted){if(f.type==="keydown"&&f.key==="Escape"&&!document.fullscreenElement){q==="panel"?Oe():Ge();return}f.composedPath().includes(k)||((q==="mini"||q==="panel"&&i.mode==="live")&&(q="live"),q==="live"&&Sn())}},Cn);document.addEventListener("visibilitychange",()=>{!document.hidden||x||g||A||(q==="live"||q==="mini")&&(je(),te(o("Paused while you were away. Press play to continue.","\u062A\u0648\u0642\u0641\u062A \u0627\u0644\u062C\u0648\u0644\u0629 \u0645\u0624\u0642\u062A\u0627\u064B. \u0627\u0636\u063A\u0637 \u062A\u0634\u063A\u064A\u0644 \u0644\u0644\u0645\u062A\u0627\u0628\u0639\u0629.")))},{signal:we.signal}),window.addEventListener("pagehide",()=>{ae()},{signal:we.signal}),window.addEventListener("pageshow",r=>{r.persisted&&q==="live"&&(x=!0,re("explore"),ke())},{signal:we.signal}),Q()||(i.step=0),B(),i.mode==="arrive"?ce(i.step,!0):y&&i.mode==="live"?ce(i.step):i.mode==="film"?Ie():i.mode==="complete"?ge():["live","explore"].includes(i.mode)?(x=!0,re("explore"),k.dataset.status="manual",ke()):ge()}Hn({id:"hangar",brand:"Hangar",title:"From the portfolio to a live app|\u0645\u0646 \u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A \u0625\u0644\u0649 \u0627\u0644\u062A\u0637\u0628\u064A\u0642",roles:[["Product lead|\u0645\u0633\u0624\u0648\u0644 \u0627\u0644\u0645\u0646\u062A\u062C","Survey the portfolio|\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A"],["Presenter|\u0645\u0642\u062F\u0651\u0645 \u0627\u0644\u0639\u0631\u0636","Launch a walkthrough|\u0628\u062F\u0621 \u062C\u0648\u0644\u0629"]],scenes:[{path:"/?products=all#products",target:'[aria-label="Which products"]',label:"Choose a scope|\u0627\u062E\u062A\u064A\u0627\u0631 \u0627\u0644\u0646\u0637\u0627\u0642",say:"Start in Products. Narrow the list to the products in focus or review the full portfolio.|\u0627\u0628\u062F\u0623 \u0645\u0646 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A. \u0627\u0639\u0631\u0636 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A \u0630\u0627\u062A \u0627\u0644\u0623\u0648\u0644\u0648\u064A\u0629 \u0623\u0648 \u062A\u0635\u0641\u0651\u062D \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0628\u0627\u0644\u0643\u0627\u0645\u0644.",audio:{en:"en-e5bc7a609db9",ar:"ar-4e4d2ef89ab5"}},{path:"/?products=all#products",target:'[data-product="systemdesigner"]',label:"Product view|\u0639\u0631\u0636 \u0627\u0644\u0645\u0646\u062A\u062C\u0627\u062A",say:"The product cards collect feedback and release information. Open a card to inspect its projects.|\u062A\u062C\u0645\u0639 \u0627\u0644\u0628\u0637\u0627\u0642\u0627\u062A \u0627\u0644\u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0648\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0627\u0644\u0625\u0635\u062F\u0627\u0631\u0627\u062A. \u0627\u0641\u062A\u062D \u0628\u0637\u0627\u0642\u0629 \u0644\u0645\u0631\u0627\u062C\u0639\u0629 \u0645\u0634\u0627\u0631\u064A\u0639\u0647\u0627.",audio:{en:"en-2db34e0317c1",ar:"ar-cded13426ca8"}},{path:"/?products=all#products",target:'a.pr-priorities[href="http://127.0.0.1:3370/"]',label:"Tour library|\u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u062C\u0648\u0644\u0627\u062A",say:"Open the tour library to search across all available apps, roles and chapters.|\u0627\u0641\u062A\u062D \u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u062C\u0648\u0644\u0627\u062A \u0644\u0644\u0628\u062D\u062B \u0641\u064A \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u0627\u062A \u0648\u0627\u0644\u0623\u062F\u0648\u0627\u0631 \u0648\u0627\u0644\u0641\u0635\u0648\u0644 \u0627\u0644\u0645\u062A\u0627\u062D\u0629.",audio:{en:"en-fa9d9f86121d",ar:"ar-d0476d5c6f3c"}},{path:"/?products=all#products",target:'[data-product="systemdesigner"]',label:"Inside a product|\u062F\u0627\u062E\u0644 \u0645\u0646\u062A\u062C",say:"Expand a product. Its tour link opens the app itself, with controls for live playback and exploration.|\u0627\u0641\u062A\u062D \u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u0645\u0646\u062A\u062C. \u064A\u0646\u0642\u0644\u0643 \u0631\u0627\u0628\u0637 \u0627\u0644\u062C\u0648\u0644\u0629 \u0625\u0644\u0649 \u0627\u0644\u062A\u0637\u0628\u064A\u0642 \u0646\u0641\u0633\u0647 \u0645\u0639 \u0623\u062F\u0648\u0627\u062A \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0648\u0627\u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641.",click:!0,expect:'a[href="http://127.0.0.1:3370/open/system"]',audio:{en:"en-850f966e128f",ar:"ar-44e230a152ab"}}]},`:host {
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
`,yn);})();
