/* 讓同一份頁面在 APK 裡也能運作：用手機本機儲存取代 claude.ai 的資料庫、照片、下載與辨識功能。 */
(function(){
var B=window.AndroidBridge,LSK='caselog.apikey',LSM='caselog.apimodel';
var MODELS=[['claude-sonnet-5-5','Sonnet 5.5（預設，較便宜）'],['claude-opus-5-5','Opus 5.5（手寫更準，較貴）']];
function hex32(){var a=new Uint8Array(16);crypto.getRandomValues(a);return Array.prototype.map.call(a,function(x){return ('0'+x.toString(16)).slice(-2)}).join('')}
function b64(blob){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result).split(',')[1]||'')};r.onerror=function(){rej({code:'read'})};r.readAsDataURL(blob)})}
function lsGet(k){try{return localStorage.getItem(k)||''}catch(e){return ''}}
function lsSet(k,v){try{localStorage.setItem(k,v)}catch(e){}}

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

/* ---- sample: 直接呼叫 Anthropic API（使用者自己的金鑰） ---- */
var sampleApi={
  limits:function(){return Promise.resolve({images:{maxCount:5,mediaTypes:['image/jpeg','image/png','image/webp','image/gif']}})},
  json:function(prompt,opts){
    opts=opts||{};var key=lsGet(LSK).trim();
    if(!key)return Promise.reject({code:'no_key'});
    var imgs=[].concat(opts.images||[]),model=lsGet(LSM)||MODELS[0][0];
    return Promise.all(imgs.map(b64)).then(function(list){
      var content=list.map(function(s,i){return {type:'image',source:{type:'base64',media_type:imgs[i].type||'image/jpeg',data:s}}});
      content.push({type:'text',text:prompt});
      return fetch('https://api.anthropic.com/v1/messages',{method:'POST',signal:opts.signal,headers:{'content-type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:model,max_tokens:4096,messages:[{role:'user',content:content}]})});
    }).then(function(r){
      if(r.status===401||r.status===403)throw {code:'bad_key'};
      if(r.status===429)throw {code:'rate_limited'};
      if(!r.ok)throw {code:'failed'};
      return r.json();
    }).then(function(j){
      var t=(j.content||[]).map(function(x){return x.text||''}).join('');
      if(opts.onText)opts.onText({text:t,delta:t});
      var m=t.match(/\{[\s\S]*\}/);if(!m)throw {code:'invalid_json'};
      try{return JSON.parse(m[0])}catch(e){throw {code:'invalid_json'}}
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
window.claudeShim={keyUI:true,models:MODELS,hasKey:function(){return !!lsGet(LSK)},setKey:function(k){lsSet(LSK,String(k||'').trim())},getModel:function(){return lsGet(LSM)||MODELS[0][0]},setModel:function(m){lsSet(LSM,m)}};
})();
