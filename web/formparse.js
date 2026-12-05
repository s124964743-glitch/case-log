/* 本機文字辨識（ML Kit）結果 → 訂購/服務申請單欄位。輸入：{w,h,lines:[{s,x0,y0,x1,y1}]} */
(function(root){
var CN={'零':0,'〇':0,'壹':1,'一':1,'貳':2,'二':2,'兩':2,'參':3,'叁':3,'三':3,'肆':4,'四':4,'伍':5,'五':5,'陸':6,'六':6,'柒':7,'七':7,'捌':8,'八':8,'玖':9,'九':9};
var CU={'拾':10,'十':10,'佰':100,'百':100,'仟':1000,'千':1000};
function cnSection(s){var tot=0,d=null;for(var i=0;i<s.length;i++){var c=s[i];if(c in CN)d=CN[c];else if(c in CU){tot+=(d===null?1:d)*CU[c];d=null}}if(d!==null)tot+=d;return tot}
function cnNum(s){
  s=String(s||'').replace(/[xXＸ×✕]/g,'零').replace(/[\s元整正圓圆]/g,'');if(!/[零〇壹貳參叁肆伍陸柒捌玖一二兩三四五六七八九拾十佰百仟千萬万]/.test(s))return null;
  var m=s.split(/[萬万]/);if(m.length>2)return null;
  if(m.length===2)return cnSection(m[0])*10000+cnSection(m[1]);
  return cnSection(m[0]);
}
function checkTwId(id){
  id=String(id||'').toUpperCase();if(!/^[A-Z][1289]\d{8}$/.test(id))return false;
  var L='ABCDEFGHJKLMNPQRSTUVXYWZIO',n=L.indexOf(id[0])+10,s=Math.floor(n/10)+(n%10)*9,w=[8,7,6,5,4,3,2,1];
  for(var i=0;i<8;i++)s+=Number(id[i+1])*w[i];return (s+Number(id[9]))%10===0;
}
var LABELS=[/^權利?人$/,/^身分證/,/^電話$/,/^行動電話/,/^E-?mail/i,/^通訊地址/,/^塔位位置/,/^蓮?牌?位位置/,/^[祿祿綠]?位?[\/／]?往生者/,/往生者$/,/^進塔日期/,/^暫放日期/,/^生於/,/^歿於|^殁於|^殁於/,/^出生地/,/^與亡者/,/^關係$/,/^備註$/,/^費用明細/,/^金額$/,/^經手人/,/^總金額/,/^訂金$/,/^尾款$/,/^尾款日期/,/^權利人簽名/,/^業務員/,/^經銷人/];
function isLabel(l){return LABELS.some(function(r){return r.test(l.s)})}
function prep(data){
  var ls=(data&&data.lines||[]).map(function(l){var s=String(l.s||'').replace(/\s+/g,'');return {s:s,raw:String(l.s||''),x0:+l.x0,y0:+l.y0,x1:+l.x1,y1:+l.y1,cy:(+l.y0+ +l.y1)/2,h:Math.max(1,+l.y1-+l.y0)}}).filter(function(l){return l.s});
  return ls;
}
function parseForm(data){
  var L=prep(data),W=+data.w||1000,H=+data.h||1000,out={},unc=[];
  function find(re,from){for(var i=0;i<L.length;i++){if(re.test(L[i].s)&&(!from||L[i]!==from))return L[i]}return null}
  function findAll(re){return L.filter(function(l){return re.test(l.s)})}
  function band(lab,padK){var pad=Math.max(lab.h*(padK||0.9),H*0.012);return L.filter(function(l){return l!==lab&&Math.abs(l.cy-lab.cy)<=pad})}
  function rowText(lab,re,opt){
    opt=opt||{};var rem=lab.s.replace(re,''),items=band(lab,opt.pad).filter(function(l){return l.x0>=lab.x1-6});
    var xmax=Infinity;items.forEach(function(l){if(isLabel(l)&&l.x0<xmax)xmax=l.x0});
    items=items.filter(function(l){return l.x0<xmax&&!isLabel(l)}).sort(function(a,b){return a.x0-b.x0});
    return (rem+items.map(function(l){return l.s}).join(''));
  }
  function cjk(s,min,max){var m=String(s||'').match(new RegExp('[\\u4e00-\\u9fff]{'+min+','+max+'}'));return m?m[0]:''}
  var all=L.map(function(l){return l.s}).join('\n');
  // 訂單日期：頁面最上方
  var top=L.filter(function(l){return l.cy<H*0.14}).map(function(l){return l.s}).join('');
  var fd=top.match(/(\d{2,3})年(\d{1,2})月(\d{1,2})/);if(fd)out.formDate={y:+fd[1],m:+fd[2],d:+fd[3]};
  // 權利人
  var lh=find(/^權利?人$/);
  if(lh){var hv=cjk(rowText(lh,/^權利?人/).replace(/[A-Za-z0-9]/g,''),2,5);if(hv){out.holder=hv;unc.push('holder')}}
  // 身分證字號
  var idc=(all.replace(/\n/g,'').toUpperCase().replace(/[\s-]/g,'').match(/[A-Z][1289][\dOIlSBZ]{8}/g)||[]).map(function(x){return x[0]+x.slice(1).replace(/O/g,'0').replace(/[Il]/g,'1').replace(/S/g,'5').replace(/B/g,'8').replace(/Z/g,'2')});
  var idOk=idc.filter(checkTwId)[0];
  if(idOk)out.holderId=idOk;
  else{var li=find(/^身分證/);var cand=((li?rowText(li,/^身分證(字號)?/):'')||'').toUpperCase().replace(/O/g,'0').replace(/[^A-Z0-9]/g,'').match(/[A-Z]\d{9}/);if(cand){out.holderId=cand[0];unc.push('holderId')}else if(idc[0]){out.holderId=idc[0];unc.push('holderId')}}
  // 行動電話
  var ph=all.replace(/\n/g,'').match(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/);
  if(ph){out.phone=ph[0].replace(/\D/g,'')}
  else{var lp=find(/^行動電話/);if(lp){var d=rowText(lp,/^行動電話/).replace(/\D/g,'');if(d.length>=9){out.phone=d;unc.push('phone')}}}
  // 通訊地址
  var la=find(/^通訊地址/);
  if(la){var av=rowText(la,/^通訊地址/,{pad:1.2}).replace(/郵遞區號/g,'').replace(/□/g,'');if(av.length>=4){out.addr=av;unc.push('addr')}}
  // 位置
  function pos(re,labRe){
    var lab=find(re);if(!lab)return null;
    var t=rowText(lab,labRe||re,{pad:1.1});
    var fl=t.match(/([1-8一二三四五六七八])\s*[Ff樓]?/),area=t.match(/([東西南北])\s*(\d{1,2})?\s*區/),ly=t.match(/(\d{1,2})\s*層/),no=t.match(/(\d{1,3})\s*號/),pr=t.match(/[(（]\s*([A-Za-z]{2})\s*[)）]/);
    var hall=t.match(/福德|懷德|仁德|賢德|仰德|寶德|廣德|觀音殿|佛寺/);
    if(!ly||!no)return null;
    var fd=fl?{'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8}[fl[1]]||fl[1]:'';
    return {text:t,floor:(fd?fd+'F':'')+(hall?hall[0]:''),area:area?area[1]:'',zone:area&&area[2]?+area[2]:null,layer:+ly[1],no:+no[1],facing:null,paren:pr?'('+pr[1]+')':null};
  }
  var pt=pos(/^塔位位置/);if(pt){out.tower=pt;unc.push('tower')}
  var pl=pos(/^蓮?牌?位位置/);if(pl&&(pl.area)){out.lotus=pl;unc.push('lotus')}
  // 往生者
  var ld=find(/往生者$|^[祿綠]?位?[\/／]?往生者/);
  if(ld){var dv=cjk(rowText(ld,/^.{0,3}往生者/).replace(/[男女]/g,function(c){return ''}),2,5);if(dv){out.deceased=dv;unc.push('deceased')}}
  // 生歿
  var lb=find(/^生於/);
  if(lb){
    var rt=lb.s+band(lb,1.2).sort(function(a,b){return a.x0-b.x0}).map(function(l){return l.s}).join('');
    var ds=[],re=/(\d{1,3})年(\d{1,2})月(\d{1,2})/g,mm;while((mm=re.exec(rt)))ds.push({y:+mm[1],m:+mm[2],d:+mm[3]});
    if(ds[0]){out.birth=ds[0];unc.push('birth')}
    if(ds[1]){out.death=ds[1];unc.push('death')}
    var bp=rt.match(/(?:[臺台])?(?:北|中|南|高雄|新北|桃園|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|臺東|台東|澎湖|金門|連江)[縣市]/);
    if(bp){out.birthplace=bp[0].replace('台','臺')}
    var rl=rt.match(/([父母夫妻子女兄弟姊妹孫媳婿祖])([父母夫妻子女兄弟姊妹孫媳婿])(?![一-鿿])/g);
    if(rl&&rl.length){out.relation=rl[rl.length-1];unc.push('relation')}
  }
  // 進塔／暫放日期
  var lt=find(/^進塔日期/),lz=find(/^暫放日期/);
  function ev(x0,x1,yc,hh){
    var items=L.filter(function(l){return Math.abs(l.cy-yc)<=hh&&l.x1>x0&&l.x0<x1}).sort(function(a,b){return a.cy-b.cy||a.x0-b.x0});
    var t=items.map(function(l){return l.s}).join(''),r=t.match(/國曆[^\d]{0,2}(\d{1,2})月(\d{1,2})日?/)||t.match(/(\d{1,2})月(\d{1,2})日/);
    if(!r)return null;var o={y:null,m:+r[1],d:+r[2],ap:null,h:null,min:null};
    var ap=t.match(/上午|下午|[上下]午|[上下]牛|下年|丁午/);if(ap)o.ap=/^上/.test(ap[0])?'上午':'下午';
    var tm=t.match(/(\d{1,2})[時:：點](\d{1,2})?/);if(tm){o.h=+tm[1];o.min=tm[2]?+tm[2]:null}
    return o;
  }
  if(lz){var tv=ev(lz.x1,W,lz.cy,Math.max(lz.h*2.2,H*0.03));if(tv){out.temp=tv;unc.push('temp')}}
  if(lt){var xe=lz?lz.x0:W,ev1=ev(lt.x1,xe,lt.cy,Math.max(lt.h*2.2,H*0.03));if(ev1){out.entry=ev1;unc.push('entry')}}
  // 文件
  var docMaxL=find(/^備註$/),docMax=docMaxL?docMaxL.x0-4:W*0.32;
  var dm={id:/權利人身分證/,cremation:/火化證明/,transfer:/遷[葬移]證明/,deed:/權狀/,assign:/讓渡書/},docs={},anyDoc=false;
  Object.keys(dm).forEach(function(k){
    var l=find(dm[k]);if(!l)return;
    var rem=(l.s.replace(dm[k],'')+band(l,0.8).filter(function(x){return x.x0>=l.x1-6&&x.x0<docMax&&!isLabel(x)}).map(function(x){return x.s}).join('')).replace(/[☑☐□✓口\[\]]/g,'');
    var note=/OK|0K|ok|Ok/.test(rem)?'OK':/缺/.test(rem)?'缺':null;
    if(note||rem.length>0){docs[k]={checked:true,note:note||'缺'};anyDoc=true;if(!note)unc.push('docs')}
    else docs[k]={checked:false,note:null};
  });
  if(Object.keys(docs).length)out.docs=docs;
  // 備註
  var ln=find(/^備註$/),lf=find(/^費用明細/);
  if(ln&&lf){
    var nt=L.filter(function(l){return l.x0>=ln.x1-4&&l.cy>(lb?lb.y1+4:ln.cy-H*0.08)&&l.cy<lf.y0&&!isLabel(l)}).sort(function(a,b){return a.cy-b.cy||a.x0-b.x0});
    var rows=[],last=-1e9;nt.forEach(function(l){if(l.cy-last>l.h*0.6)rows.push([]);rows[rows.length-1].push(l.raw.trim());last=l.cy});
    var ntxt=rows.map(function(r){return r.join('')}).join('\n').trim();
    if(ntxt){out.notes=ntxt;unc.push('notes')}
  }
  // 費用（左欄）
  var fees={},fdefs=[['tower',/^塔[\d.\s]*位(?!位置|暫)/],['transfer',/^過戶費/],['locate',/^定位費/],['reissue',/^補發/],['entry',/^進塔服務費/],['mgmt',/^管理費/],['nameplate',/^名牌/],['lotus',/^蓮位(?!位置)/],['towerTemp',/^塔位暫放/],['cardTemp',/^牌位(?!位置)/],['bond',/^保證金/],['rice',/^拜飯/],['festival',/^七大節/]];
  var colMax=W*0.43;
  fdefs.forEach(function(p){
    var lab=L.filter(function(l){return p[1].test(l.s)&&l.x0<colMax&&l.cy>(lf?lf.cy:0)})[0];if(!lab)return;
    var rem=lab.s.replace(p[1],''),items=band(lab,0.7).filter(function(l){return l.x0>=lab.x1-6&&l.x0<colMax+W*0.05}).sort(function(a,b){return a.x0-b.x0});
    var t=rem+items.map(function(l){return l.s}).join('');
    var m=t.replace(/,/g,'').match(/\d{3,}/);
    if(m){var v=+m[0];fees[p[0]]=v}
    else{var m2=t.match(/^\d{1,2}(?:\.\d+)?/);if(m2&&+m2[0]>0){fees[p[0]]=Math.round(+m2[0]*10000);unc.push('fee_'+p[0])}}
  });
  var ltot=L.filter(function(l){return /^合計/.test(l.s)})[0],sumNum=null;
  if(ltot){var st=ltot.s.replace(/^合計/,'')+band(ltot,0.7).filter(function(l){return l.x0>=ltot.x1-6&&l.x0<colMax+W*0.05}).sort(function(a,b){return a.x0-b.x0}).map(function(l){return l.s}).join('');var sm=st.replace(/,/g,'').match(/\d{4,}/);if(sm)sumNum=+sm[0]}
  // 金額（右欄，國字）
  function cnRow(re){
    var lab=L.filter(function(l){return re.test(l.s)&&l.x0>W*0.3})[0];if(!lab)return null;
    var t=lab.s.replace(re,'')+band(lab,0.9).filter(function(l){return l.x0>=lab.x1-6&&l.x1<W*0.78&&!isLabel(l)}).sort(function(a,b){return a.x0-b.x0}).map(function(l){return l.s}).join('');
    return cnNum(t);
  }
  var cTot=cnRow(/^總金額/),cDown=cnRow(/^訂金$/),cBal=cnRow(/^尾款$/);
  var itemSum=0;Object.keys(fees).forEach(function(k){itemSum+=fees[k]});
  var total=null;
  if(cTot!=null&&(cTot===sumNum||cTot===itemSum))total=cTot;
  else if(sumNum!=null&&(sumNum===itemSum||cTot==null))total=sumNum;
  else if(cTot!=null){total=cTot;unc.push('fee_total')}
  else if(itemSum){total=itemSum}
  fees.total=total;
  if(cDown!=null)fees.down=cDown;
  if(cBal!=null&&total!=null&&cBal===total-(cDown||0))fees.balance=cBal;
  else if(cBal!=null){unc.push('fee_balance');fees.balance=cBal}
  if(Object.keys(fees).length)out.fees=fees;
  // 尾款日期
  var lbd=find(/^尾款日期/);
  if(lbd){var bt=rowText(lbd,/^尾款日期/,{pad:1.2}),bm=bt.match(/(\d{2,3})年(\d{1,2})月(\d{1,2})/);if(bm){out.balDate={y:+bm[1],m:+bm[2],d:+bm[3]};unc.push('balDate')}}
  // 業務員
  var ls=find(/^業務員/);
  if(ls){var near=L.filter(function(l){return l.x0>=ls.x1-6&&Math.abs(l.cy-ls.cy)<Math.max(ls.h*2,H*0.04)&&!isLabel(l)}).sort(function(a,b){return a.x0-b.x0}).map(function(l){return l.s}).join('');var sv=cjk(near,2,4);if(sv){out.salesperson=sv;unc.push('salesperson')}}
  out.uncertain=unc;
  return out;
}
root.FormParse={parseForm:parseForm,cnNum:cnNum,checkTwId:checkTwId};
if(typeof module!=='undefined')module.exports=root.FormParse;
})(typeof window!=='undefined'?window:globalThis);
