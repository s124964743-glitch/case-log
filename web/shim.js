/* 讓同一份頁面在 APK 裡也能運作：用手機本機儲存取代 claude.ai 的資料庫、照片、下載與辨識功能。 */
(function(){
var B=window.AndroidBridge;
function hex32(){var a=new Uint8Array(16);crypto.getRandomValues(a);return Array.prototype.map.call(a,function(x){return ('0'+x.toString(16)).slice(-2)}).join('')}
function b64(blob){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result).split(',')[1]||'')};r.onerror=function(){rej({code:'read'})};r.readAsDataURL(blob)})}

/* ---- db: IndexedDB ---- */
var docs={},subs=[],ready=null;
function idb(){return new Promise(function(res,rej){var r=indexedDB.open('caselog-db',1);r.onupgradeneeded=function(){r.result.createObjectStore('docs')};r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)}})}
function load(){
  if(!ready)ready=idb().then(function(db){return new Promise(function(res){
    var req=db.transaction('docs').objectStore('docs').openCursor();
    req.onsuccess=function(e){var c=e.target.result;if(c){if(!(c.key in docs))docs[c.key]=c.value;c.continue()}else res(db)};
    req.onerror=function(){res(db)};
  })});
  return ready;
}
function persist(path,val){return load().then(function(db){return new Promise(function(res,rej){var tx=db.transaction('docs','readwrite'),s=tx.objectStore('docs');if(val===null)s.delete(path);else s.put(val,path);tx.oncomplete=function(){res()};tx.onerror=function(){rej({code:'write'})}})})}
function notify(){subs.slice().forEach(function(f){try{f()}catch(e){}})}
function snapColl(name){
  var pre=name+'/',arr=Object.keys(docs).filter(function(k){return k.indexOf(pre)===0}).map(function(k){return {id:k.slice(pre.length),data:function(){return JSON.parse(JSON.stringify(docs[k]))}}});
  return {docs:arr,empty:!arr.length,metadata:{fromCache:false}};
}
var dbApi={
  collection:function(name){return {onSnapshot:function(ok,err){var f=function(){ok(snapColl(name))};subs.push(f);load().then(f,function(e){if(err)err(e)});return function(){subs=subs.filter(function(x){return x!==f})}}}},
  doc:function(path){return {
    set:function(d){docs[path]=JSON.parse(JSON.stringify(d));return persist(path,docs[path]).then(notify)},
    delete:function(){delete docs[path];return persist(path,null).then(notify)},
    onSnapshot:function(ok){var f=function(){ok({exists:path in docs,data:function(){return docs[path]}})};subs.push(f);load().then(f);return function(){subs=subs.filter(function(x){return x!==f})}}
  }}
};

/* ---- assets: 照片存在 App 內部檔案，由 /_blob/<id> 提供 ---- */
var assetsApi={
  upload:function(blob){var id=hex32();return b64(blob).then(function(s){if(!B||!B.putBlob(id,s))throw {code:'quota_or_state'};return {id:id,contentType:blob.type||'image/jpeg',sizeBytes:blob.size}})},
  delete:function(id){try{B&&B.delBlob(id)}catch(e){}return Promise.resolve()}
};

/* ---- downloads: 交給 Android 的「儲存檔案」視窗 ---- */
var pendingSave=null;
window.__saveResult=function(code){var p=pendingSave;pendingSave=null;if(!p)return;if(code==='ok')p.res({status:'saved'});else p.rej({code:code==='declined'?'declined':'unavailable'})};
var dlApi={save:function(req){
  return new Promise(function(res,rej){
    if(!B){rej({code:'unavailable'});return}
    var d=req.data,blob=d instanceof Blob?d:new Blob([d]);
    b64(blob).then(function(s){pendingSave={res:res,rej:rej};B.saveFile(req.filename,s)},function(){rej({code:'unavailable'})});
  });
}};

/* ---- sample: 手機內建文字辨識（ML Kit，免費、離線）→ 本機解析訂單欄位 ---- */
var ocrWait={};
window.__ocrDone=function(token,data){var w=ocrWait[token];delete ocrWait[token];if(w)w(data)};
function normalizeImage(blob){return new Promise(function(res,rej){
  var img=new Image(),u=URL.createObjectURL(blob);
  img.onload=function(){var sc=Math.min(1,3000/Math.max(img.naturalWidth,img.naturalHeight)),cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(img.naturalWidth*sc));cv.height=Math.max(1,Math.round(img.naturalHeight*sc));cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);URL.revokeObjectURL(u);cv.toBlob(function(b){b?res(b):rej({code:'image_rejected'})},'image/jpeg',0.9)};
  img.onerror=function(){URL.revokeObjectURL(u);rej({code:'image_rejected'})};
  img.src=u;
})}
function bandBlobs(blob,n){return new Promise(function(res,rej){
  var img=new Image(),u=URL.createObjectURL(blob);
  img.onerror=function(){URL.revokeObjectURL(u);rej({code:'image_rejected'})};
  img.onload=function(){
    var W=img.naturalWidth,H=img.naturalHeight,seg=Math.round(H/n*1.18),step=(H-seg)/(n-1),outs=[],i=0;
    (function next(){
      if(i>=n){URL.revokeObjectURL(u);return res(outs)}
      var y0=Math.round(i*step),cv=document.createElement('canvas');cv.width=W;cv.height=seg;
      var c=cv.getContext('2d');try{c.filter='grayscale(1) contrast(1.35)'}catch(e){}
      c.drawImage(img,0,y0,W,seg,0,0,W,seg);
      cv.toBlob(function(b){outs.push({blob:b,y0:y0});i++;next()},'image/jpeg',0.92);
    })();
  };
  img.src=u;
})}
function ocrOne(blob,sig){return b64(blob).then(function(s){return new Promise(function(res,rej){
  var tok=hex32(),timer=setTimeout(function(){delete ocrWait[tok];rej({code:'failed'})},60000);
  ocrWait[tok]=function(d){clearTimeout(timer);if(!d)rej({code:'image_rejected'});else res(d)};
  if(sig)sig.addEventListener('abort',function(){clearTimeout(timer);delete ocrWait[tok];rej({name:'AbortError'})});
  B.ocr(tok,s);
})})}
var sampleApi={
  limits:function(){return Promise.resolve({images:{maxCount:1,mediaTypes:['image/jpeg','image/png','image/webp']}})},
  json:function(prompt,opts){
    opts=opts||{};var img=[].concat(opts.images||[])[0];
    if(!img||!B||!B.ocr||!window.FormParse)return Promise.reject({code:'images_unavailable'});
    return normalizeImage(img).then(function(nb){return bandBlobs(nb,4)}).then(function(bands){
      var merged=[],W=0,H=0,chain=Promise.resolve();
      bands.forEach(function(b){chain=chain.then(function(){return ocrOne(b.blob,opts.signal)}).then(function(d){
        W=Math.max(W,d.w);H=Math.max(H,b.y0+d.h);
        (d.lines||[]).forEach(function(l){
          var cy=(l.y0+l.y1)/2+b.y0;
          var dup=merged.some(function(m){return m.s===l.s&&Math.abs((m.y0+m.y1)/2-cy)<14});
          if(!dup)merged.push({s:l.s,x0:l.x0,x1:l.x1,y0:l.y0+b.y0,y1:l.y1+b.y0});
        });
      })});
      return chain.then(function(){return {w:W,h:H,lines:merged}});
    }).then(function(d){
      var r=window.FormParse.parseForm(d);
      r._raw=d.lines.slice().sort(function(a,b){return ((a.y0+a.y1)/2-(b.y0+b.y1)/2)||(a.x0-b.x0)}).map(function(l){return l.s});
      return r;
    });
  }
};

window.claude={use:function(name){
  if(name==='db')return load().then(function(){return dbApi});
  if(name==='assets')return Promise.resolve(assetsApi);
  if(name==='downloads')return Promise.resolve(dlApi);
  if(name==='sample')return Promise.resolve(sampleApi);
  return Promise.resolve(null);
}};
window.claudeShim={localOcr:true};
})();
