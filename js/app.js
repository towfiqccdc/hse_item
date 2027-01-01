/* =====================================================================
   STATE + HELPERS
   ===================================================================== */
const S={lang:localStorage.getItem('hse_lang')||'en',name:localStorage.getItem('hse_name')||'',
  view:'inventory',site:localStorage.getItem('hse_site')||'',q:'',att:'a',
  sites:[],cats:[],types:[],rows:[],log:[],ready:false,error:null};
const PALETTE=['#c8372d','#d97706','#2563a8','#0f8b8d','#7a4bb5','#2e7d4f','#b4326e','#5b6b2a'];
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ATTN=['expired','due_soon','damaged','out_of_service'];
const ICON='<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M12 3 4 7v5c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V7z"/><path d="m9 12 2 2 4-4"/></svg>';
const fmtDate=d=>d?new Date(d+'T00:00').toLocaleDateString(S.lang==='zh'?'zh-CN':'en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—';
const fmtNum=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
const chip=h=>`<span class="chip ${h}">${t('h_'+h)}</span>`;
const sum=(a,f=r=>r.quantity)=>a.reduce((x,r)=>x+Number(f(r)),0);
function groupBy(a,f){const m=new Map();a.forEach(x=>{const k=f(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x)});return m}
function toast(m){const e=$('#toast');e.textContent=m;e.classList.remove('act');e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),2600)}
function toastUndo(m){const e=$('#toast');e.innerHTML=`${esc(m)}<button type="button" class="tu" data-undo>${t('undo')}</button>`;e.classList.add('show','act');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show','act'),7000)}
const fail=e=>toast(e&&e.code==='23505'?t('dup'):(e&&e.message)||String(e));
const siteOf=id=>S.sites.find(s=>s.id===id);
const siteRows=()=>S.rows.filter(r=>r.site_id===S.site);
function dueText(r){
  if(!r.due_date)return '<span class="small">—</span>';
  const d=r.days_left, rel=d<0?t('overdue',-d):d===0?t('today'):t('in_days',d);
  return `${fmtDate(r.due_date)}<div class="small">${rel}</div>`;
}
const attnRows=()=>siteRows().filter(r=>ATTN.includes(r.health));
/* quantity as the crew reads it: "3 pcs (5 kg)" */
const qtyText=r=>`${fmtNum(r.quantity)} <span class="small">${esc(r.unit)}</span>${r.size?` <span class="sz">(${esc(r.size)})</span>`:''}`;
const bkp=()=>'';   // "Backup" tag removed - not needed
const rsv=r=>isReserved(r.location)?` <span class="chip reserved" title="${esc(t('reserved_hint'))}">${t('reserved')}</span>`:'';
/* ---------- LOTO item pictures: small picture beside the name, click = big picture ---------- */
const IC_CAM='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-2h6l2 2h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const typeOfRow=r=>S.types.find(x=>x.id===r.item_type_id);
const isLoto=r=>{const ty=typeOfRow(r),c=catById(ty?ty.category_id:r.category_id);return /loto|lock\s?out|tag\s?out/i.test((c?catPath(c):'')+' '+(r.item_name||''))};
const itemThumb=r=>{const ty=typeOfRow(r);if(!ty)return '';
  return ty.photo_path
   ?`<button type="button" class="ithumb" data-ilook="${ty.id}" title="${esc(t('enlarge'))}"><img alt="" src="${esc(photoUrl(ty.photo_path))}"></button>`
   :`<button type="button" class="ithumb empty" data-ipic="${ty.id}" title="${esc(t('add_picture'))}">${IC_CAM}</button>`};
let picType=null;
const ipicInput=document.createElement('input');ipicInput.type='file';ipicInput.accept='image/*';ipicInput.hidden=true;document.body.appendChild(ipicInput);
ipicInput.onchange=async()=>{
  const f=ipicInput.files[0];ipicInput.value='';if(!f||!picType)return;
  toast(t('uploading'));
  try{
    const path=await uploadPhoto(f,'items');
    const {error}=await sb.from('item_types').update({photo_path:path}).eq('id',picType);
    if(error)throw error;closeLook();toast(t('saved'));load();
  }catch(e){fail(e)}
};
function openLook(id){
  const ty=S.types.find(x=>x.id===id);if(!ty||!ty.photo_path)return;
  let lb=$('#lb');if(!lb){lb=document.createElement('dialog');lb.id='lb';document.body.appendChild(lb);lb.addEventListener('click',e=>{if(e.target===lb)lb.close()})}
  lb.innerHTML=`<div class="lbh"><b>${esc(ty.name)}</b><span class="sp"></span><button type="button" class="btn tiny" data-ipic="${ty.id}">${t('change_picture')}</button><button type="button" class="btn tiny" data-lbx>${t('close')}</button></div><img class="lbimg" alt="${esc(ty.name)}" src="${esc(photoUrl(ty.photo_path))}">`;
  lb.showModal();
}
const closeLook=()=>{const lb=$('#lb');if(lb&&lb.open)lb.close()};
const cmpSize=(a,b)=>(parseFloat(a.size)||0)-(parseFloat(b.size)||0);

/* ---------- category tree: main category -> sub-categories (2 levels) ---------- */
const bySort=(a,b)=>(a.sort-b.sort)||a.name.localeCompare(b.name);
const catById=id=>S.cats.find(c=>c.id===id);
const topCats=()=>S.cats.filter(c=>!c.parent_id).sort(bySort);
const kids=id=>S.cats.filter(c=>c.parent_id===id).sort(bySort);
const rootOf=c=>c.parent_id?(catById(c.parent_id)||c):c;
const catPath=c=>c.parent_id&&catById(c.parent_id)?`${catById(c.parent_id).name} › ${c.name}`:c.name;
const catFlat=()=>topCats().flatMap(c=>[c,...kids(c.id)]);   // tree order, parents first

/* =====================================================================
   DATA
   ===================================================================== */
async function load(){
  setConn(null);
  const [s,c,ty,r]=await Promise.all([
    sb.from('sites').select('*').eq('active',true).order('sort'),
    sb.from('categories').select('*').eq('active',true).order('sort').order('name'),
    sb.from('item_types').select('*').eq('active',true).order('name'),
    sb.from('inventory_view').select('*').order('item_name').order('location').limit(5000)]);
  const bad=[s,c,ty,r].find(x=>x.error);
  if(bad){S.error=bad.error.message;S.ready=true;setConn(false);render();return}
  Object.assign(S,{sites:s.data,cats:c.data,types:ty.data,rows:r.data,error:null,ready:true});
  /* everything stored in the Fire Fighting Room is reserve stock: list it together under Fire Fighting > Fire Fighting Room, whatever the item is */
  const frCat=c.data.find(x=>x.parent_id&&canonPlace(x.name)==='Fire Fighting Room');
  if(frCat)S.rows.forEach(x=>{if(isReserved(x.location))x.category_id=frCat.id});
  if(!S.sites.some(x=>x.id===S.site))S.site=(S.sites.find(x=>r.data.some(y=>y.site_id===x.id))||S.sites[0])?.id||'';
  setConn(true);render();
}
async function loadLog(){
  const {data,error}=await sb.from('activity_log').select('*').eq('site_id',S.site).order('at',{ascending:false}).limit(200);
  S.log=error?[]:data;render();
}
function setConn(ok){const e=$('#conn');e.className='conn'+(ok===false?' off':'');e.textContent=ok===null?t('loading'):ok?t('conn_ok'):t('conn_bad')}

async function uploadPhoto(file,folder){
  const bmp=await createImageBitmap(file), k=Math.min(1,1400/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  const blob=await new Promise(res=>c.toBlob(res,'image/jpeg',.82));
  const path=`${folder}/${Date.now()}-${Math.random().toString(36).slice(2,7)}.jpg`;
  const {error}=await sb.storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg'});
  if(error)throw error;return path;
}

/* ---------- one category picture, chosen from any section ---------- */
const picInput=document.createElement('input');picInput.type='file';picInput.accept='image/*';picInput.hidden=true;document.body.appendChild(picInput);
let picCat=null;
/* Fire Fighting Room: one picture per site. Its photo_path holds {"site id":"path"}; an older single path is kept as "old". */
const isFireRoom=c=>!!(c&&c.parent_id&&canonPlace(c.name)==='Fire Fighting Room');
const sitePhotos=v=>{if(!v)return {};try{const m=JSON.parse(v);return m&&typeof m==='object'?m:{old:v}}catch(e){return {old:v}}};
const catPhoto=c=>isFireRoom(c)?sitePhotos(c.photo_path)[S.site]:c.photo_path;
picInput.onchange=async()=>{
  const f=picInput.files[0];picInput.value='';if(!f||!picCat)return;
  const cat=catById(picCat),site=S.site;
  toast(t('uploading'));
  try{
    const path=await uploadPhoto(f,'categories');
    let value=path;
    if(isFireRoom(cat)){   // read the latest list first, so other sites' pictures are not overwritten
      const cur=await sb.from('categories').select('photo_path').eq('id',cat.id).single();
      if(cur.error)throw cur.error;
      value=JSON.stringify({...sitePhotos(cur.data.photo_path),[site]:path});
    }
    const {error}=await sb.from('categories').update({photo_path:value}).eq('id',cat.id);
    if(error)throw error;toast(t('saved'));load();
  }catch(e){fail(e)}
};

/* =====================================================================
   COMMON PIECES
   ===================================================================== */
const VIEWS=['inventory','attention','add','history'];
function renderNav(){
  const n=S.ready&&!S.error?attnRows().length:0;
  $('#nav').innerHTML=VIEWS.map(v=>`<button data-v="${v}" class="${S.view===v?'on':''}">${t(v)}${v==='attention'&&n?`<span class="badge">${n}</span>`:''}</button>`).join('');
  document.querySelectorAll('[data-lang]').forEach(b=>b.classList.toggle('on',b.dataset.lang===S.lang));
  document.querySelectorAll('[data-i18n]').forEach(e=>e.textContent=t(e.dataset.i18n));
}
function render(){
  renderNav();document.documentElement.lang=S.lang==='zh'?'zh':'en';
  const v=$('#view');v.className=S.view==='add'?'addpage':'';
  if(!S.ready){v.innerHTML=`<p class="small">${t('loading')}</p>`;return}
  if(S.error){v.innerHTML=`<div class="err"><b>${t('conn_bad')}</b><br>${esc(S.error)}</div>`;return}
  ({inventory:vInv,attention:vAtt,add:vAdd,history:vHist})[S.view](v);
}
const head=(title,sub)=>`<h1>${title}</h1><p class="sub">${sub}</p><hr class="rule">`;
function siteSelect(){
  const grp=(k,label)=>{const a=S.sites.filter(s=>s.kind===k);return a.length?`<optgroup label="${esc(label)}">${a.map(s=>`<option value="${s.id}" ${s.id===S.site?'selected':''}>${esc(s.name)}</option>`).join('')}</optgroup>`:''};
  return `<select id="siteSel" class="sitesel" aria-label="${t('site')}">${grp('office',t('grp_office'))}${grp('rig',t('grp_rig'))}</select>`;
}
/* a coloured category section; `pic` puts the category picture, centred, in the left column */
const picBox=c=>{const p=catPhoto(c);return `<div class="pic"><div class="pbox">${p?`<img alt="" src="${esc(photoUrl(p))}">`:ICON}<button class="cam" data-catpic="${c.id}">${p?t('change_picture'):t('add_picture')}</button></div></div>`};
function section(c,body,{pic=true,count='',actions=''}={}){
  const img=pic?picBox(c):'';
  return `<section class="cat ${pic?'':'nopic'}" style="--c:${esc(c.color)}">${img}<div class="cbody"><div class="ch">${esc(c.name)}<small>${count}</small>${actions?`<span class="ca">${actions}</span>`:''}</div>${body}</div></section>`;
}
/* sub-category block inside a section */
const subBlock=(name,count,inner,actions='',c=null)=>`<div class="blk"><div class="sh"><span>${esc(name)}</span><small>${count}</small>${actions?`<span class="ca">${actions}</span>`:''}</div>${c?`<div class="bbody">${picBox(c)}${inner}</div>`:inner}</div>`;

/* rows -> [[main category, [[category, rows], ...]], ...]; empty ones are left out */
function tree(rows){
  return topCats().map(top=>{
    const subs=[...kids(top.id),top].map(c=>[c,rows.filter(r=>r.category_id===c.id)]).filter(([,a])=>a.length);
    return [top,subs];
  }).filter(([,subs])=>subs.length);
}
/* one coloured section per main category; sub-categories become stacked blocks inside it */
/* "+ Add item" on a main category header */
const addBtn=cat=>`<button type="button" class="btn tiny" data-addcat="${cat}">+ ${t('add_item')}</button>`;
function treeHtml(rows,tbl,{pic=true,add=false}={}){
  return tree(rows).map(([top,subs])=>{
    const all=subs.flatMap(([,a])=>a), hasKids=kids(top.id).length>0;
    const body=subs.map(([c,a])=>hasKids?subBlock(c.id===top.id?t('other'):c.name,`${fmtNum(sum(a))} ${t('units')}`,tbl(a),'',pic&&c.id!==top.id?c:null):tbl(a)).join('');
    return section(top,body,{pic:pic&&!hasKids,count:`${fmtNum(sum(all))} ${t('units')}`,actions:add?addBtn(top.id):''});
  }).join('');
}

/* ---------- inventory ---------- */
/* rows that look the same (size, place, condition, due date) show as one line; the saved entries stay separate */
const mergeLines=g=>[...groupBy(g,r=>JSON.stringify([r.size||'',canonPlace(r.location),r.health,r.due_date||''])).values()];
/* a merged line was clicked: choose which saved entry to edit */
function openMerged(ids){
  const a=ids.map(id=>S.rows.find(r=>r.id===id)).filter(Boolean);
  if(!a.length)return;
  dlg.innerHTML=`<div class="dh">${esc(a[0].item_name)}</div><div class="db" style="display:block"><p class="hint">${t('merged_hint',a.length)}</p>${a.map((r,i)=>
    `<button type="button" class="btn mline" data-edit="${r.id}"><b>${qtyText(r)}</b><span>${esc([r.make_model,r.remarks].filter(Boolean).join(' · ')||t('no_details'))}</span><em>${t('edit')}</em></button>`).join('')}</div><div class="dfoot"><button type="button" class="btn" id="m_close">${t('close')}</button></div>`;
  $('#m_close').onclick=()=>dlg.close();
  dlg.showModal();
}
function totalNote(g,lines){
  if(lines<2)return '';
  const u=esc(g[0].unit),sz=new Map();
  g.forEach(r=>sz.set(r.size||'',(sz.get(r.size||'')||0)+Number(r.quantity)));
  return `<small>${t('total')} ${fmtNum(sum(g))} ${u}</small>`+(sz.size>1?`<small>${[...sz].map(([k,n])=>`${fmtNum(n)} ${u}${k?` (${esc(k)})`:''}`).join(' · ')}</small>`:'');
}
function invTable(a){
  a=a.slice().sort((x,y)=>x.item_name.localeCompare(y.item_name)||(isReserved(x.location)-isReserved(y.location))||cmpSize(x,y)||String(x.location).localeCompare(String(y.location)));   // other places first, Fire Fighting Room (reserve) lines together at the end
  return `<div class="tw"><table class="tbl"><thead><tr><th>${t('instrument')}</th><th class="num">${t('qty')}</th><th>${t('place')}</th></tr></thead><tbody>${
    [...groupBy(a,r=>r.item_name)].map(([name,g])=>mergeLines(g).map((m,i,all)=>{const r=m[0],edit=m.length>1?`data-merged="${m.map(x=>x.id).join(',')}"`:`data-edit="${r.id}"`;return `<tr class="${i===0?'first':''}">${i===0?`<td class="inm" rowspan="${all.length}">${isLoto(g[0])?`<div class="inmw">${itemThumb(g[0])}<div class="inmt">${esc(name)}${totalNote(g,all.length)}</div></div>`:`${esc(name)}${totalNote(g,all.length)}`}</td>`:''}<td class="num e" ${edit}>${qtyText({...r,quantity:sum(m)})}</td><td class="e" ${edit}>${esc(r.location||'—')}${rsv(r)}${bkp(r)}${ATTN.includes(r.health)?` ${chip(r.health)}`:''}</td></tr>`}).join('')).join('')}</tbody></table></div>`;
}
/* big title bar above each of the two groups */
const groupTitle=(cls,title,sub,units,action='')=>`<div class="grp ${cls}"><div><h2>${title}</h2><p>${sub}</p></div><span class="gn">${fmtNum(units)} ${t('units')}</span>${action}</div>`;

/* ---------- Store Room: everything in storage, kept apart from what is in use ---------- */
const STORE_PLACE='Store Room';
const storeCat=()=>topCats().find(c=>/^store( room)?$/i.test(c.name.trim()));
const isStored=r=>{const c=catById(r.category_id);return canonPlace(r.location)===STORE_PLACE||!!(c&&storeCat()&&rootOf(c).id===storeCat().id)};
/* ---------- Slings and lifting belts: a special store category, shown as a spreadsheet (No. / Name / Dimension / Pcs), no pictures ---------- */
/* exact Chinese/English wording from Sling.xlsx: key = s(ling) or b(elt) + the numbers in the dimension; value = [name, dimension, pcs in the sheet] */
const XL_TEXT={"s:13x3000x10":[["钢套插编2环钩组装吊索总成 Steel sleeve insertion, 2-ring hook assembly, sling assembly","φ13 3000mm 10kN 环形插编挤压",12]],"s:20x5000x15":[["钢套插编2环钩组装吊索总成 Steel sleeve insertion, 2-ring hook assembly, sling assembly","φ20 5000mm 15kN 环形插编挤压",12]],"s:16x4000x20":[["4环钩吊索总成4-ring hook sling assembly","φ16 4000mm 20kN 环形插编挤压",12]],"s:29x6000x83":[["环形吊索总成 Circular sling assembly","φ29 6000mm 83kN 环形插编挤压",4]],"s:16x9000x39":[["环形吊索总成 Circular sling assembly","φ16 9000mm 39kN 环形插编挤压",12]],"s:22x9000x39":[["环形吊索总成Circular sling assembly","φ22 9000mm 39kN 环形插编挤压",4]],"s:35x12000x147":[["环形吊索总成Circular sling assembly","φ35 12000mm 147kN 环形插编挤压",4]],"s:16x12000x40":[["环形吊索总成Circular sling assembly","φ16 12000mm 40kN 环形插编挤压 （一端带吊钩）",12]],"s:13x4000x15":[["组装吊索总成Assemble the sling assembly","φ13 4000mm 15kN 环形插编挤压",12]],"s:13x6000x15":[["环形吊索总成 Circular sling assembly","φ13 6000mm 15kN 环形插编挤压",12]],"s:13x9000x16":[["组装吊索总成Assemble the sling assembly","φ13 9000mm 16kN 环形插编挤压",12]],"s:29x12000x70":[["环形吊索总成 Circular sling assembly","φ29 12000mm 70kN 环形插编挤压",4]],"s:38x12000x113":[["环形吊索总成Circular sling assembly","φ38 12000mm 113kN 环形插编挤压",4]],"b:1x4000":[["吊带 Lifting belt","1t 4000mm",4]],"b:1x3000":[["吊带 Lifting belt","1t 3000mm",4]],"b:1x2000":[["吊带 Lifting belt","1t 2000mm",3]],"b:1x1000":[["吊带 Lifting belt","1.0t 1000mm",4]],"b:2x1000":[["吊带 Lifting belt","2t 1000mm",4]],"b:2x2000":[["吊带 Lifting belt","2t 2000mm",4]],"b:2x3000":[["吊带 Lifting belt","2t 3000mm",3]],"b:2x4000":[["吊带 Lifting belt","2t 4000mm",4]],"b:3x2000":[["吊带 Lifting belt","3t 2000mm",4]],"b:3x3000":[["吊带 Lifting belt","3t 3000mm",4]],"b:3x4000":[["吊带 Lifting belt","3t 4000mm",4]],"b:3x6000":[["吊带 Lifting belt","3t 6000mm",4]],"b:5x2000":[["吊带 Lifting belt","5.0t 2000mm",4]],"b:5x3000":[["吊带 Lifting belt","5.0t 3000mm",4]],"b:5x4000":[["吊带 Lifting belt","5.0t 4000mm",4]],"b:5x6000":[["吊带 Lifting belt","5.0t 6000mm",4]],"b:5x8000":[["吊带 Lifting belt","5t 8000mm",1],["扁平吊带 Lifting belt","5t 8000mm",3]]};
const xlText=r=>{const c=catById(r.category_id),k=(c&&/sling/i.test(c.name)?'s:':'b:')+(String(r.size||'').match(/\d+(?:\.\d+)?/g)||[]).map(Number).join('x');
  const a=XL_TEXT[k]||[],hit=a.find(x=>x[2]===Number(r.quantity))||a[0];return hit?[hit[0],hit[1],Object.values(XL_TEXT).flat().indexOf(hit)]:[r.item_name,r.size||'—',999]};
const isShackle=r=>{const c=catById(r.category_id);return (!!c&&/^shackles?$/i.test(c.name.trim()))||/^(chain\s*hoists?|stainless steel fall arrest lanyard)$/i.test(String(r.item_name||'').trim())};   // also chain hoist and stainless steel lanyard
const isSheetCat=c=>/^(slings?|lifting belts?)$/i.test(c.name.trim());
const bySize=(a,b)=>String(a.size||'').localeCompare(String(b.size||''),'en',{numeric:true});
function sheetTable(c,a){
  const lines=a.slice().sort((x,y)=>xlText(x)[2]-xlText(y)[2]||bySize(x,y)).map(r=>[r]);   // same row order as the Excel sheet
  return `<div class="xl"><div class="xlh"><span>${/sling/i.test(c.name)?'吊索 Sling':'吊带 Lifting Belt'}</span><small>${fmtNum(sum(a))} ${t('units')}</small></div><div class="tw"><table class="xlt"><thead><tr><th class="no">序号 No.</th><th>材料名称 Chinese/ English Name</th><th>型号（图件号） Description (Part No)</th><th class="num">数量 Qty</th></tr></thead><tbody>${
    lines.map((m,i)=>{const r=m[0],edit=m.length>1?`data-merged="${m.map(x=>x.id).join(',')}"`:`data-edit="${r.id}"`;
      return `<tr class="e" ${edit}><td class="no">${i+1}</td><td>${esc(xlText(r)[0])}${ATTN.includes(r.health)?` ${chip(r.health)}`:''}</td><td>${esc(xlText(r)[1])}</td><td class="num">${fmtNum(sum(m))}</td></tr>`}).join('')
  }</tbody><tfoot><tr><td></td><td colspan="2">${t('total')}</td><td class="num">${fmtNum(sum(a))}</td></tr></tfoot></table></div></div>`;
}
function storeHtml(rows){
  if(!rows.length&&S.q.trim())return '';
  /* slings and lifting belts first, as spreadsheets; every other category keeps its block with picture */
  const isSheet=r=>{const c=catById(r.category_id);return !!c&&isSheetCat(c)};
  const sheets=catFlat().filter(isSheetCat).map(c=>[c,rows.filter(r=>r.category_id===c.id)]).filter(([,a])=>a.length).map(([c,a])=>sheetTable(c,a)).join('');
  const body=tree(rows.filter(r=>!isSheet(r))).flatMap(([top,subs])=>subs.map(([c,a])=>
    subBlock(catPath(c),`${fmtNum(sum(a))} ${t('units')}`,invTable(a),'',{id:c.id,photo_path:c.photo_path||top.photo_path}))).join('');
  return groupTitle('stored',t('grp_stored'),t('grp_stored_sub'),sum(rows),`<button type="button" class="btn" data-addstore="1">+ ${t('add_item')}</button>`)+
    (body?`<section class="cat nopic" style="--c:${esc(storeCat()?.color||'#47648a')}"><div class="cbody">${body}</div></section>`:(sheets?'':`<div class="empty">${t('store_empty')}</div>`))+sheets;
}

/* a main category that exists but has no item types yet (e.g. a new "Store") still gets its place */
function emptyCats(){
  if(S.q.trim())return '';
  const hasTypes=c=>S.types.some(x=>x.category_id===c.id);
  return topCats().filter(c=>c.id!==storeCat()?.id&&!hasTypes(c)&&!kids(c.id).some(hasTypes)).map(c=>
    section(c,`<div class="empty" style="margin:14px">${t('cat_empty')}<br><button class="btn tiny" style="margin-top:12px" data-newtype="${c.id}">+ ${t('add_type')}</button></div>`,{pic:false})).join('');
}
function vInv(v){
  const q=S.q.trim().toLowerCase();
  const rows=siteRows().filter(r=>!q||`${r.item_name} ${r.location} ${r.size||''} ${r.make_model||''} ${r.remarks||''}`.toLowerCase().includes(q));
  const used=rows.filter(r=>!isStored(r)),usedSecs=treeHtml(used,invTable,{add:true})+emptyCats();
  const kept=rows.filter(r=>isStored(r)&&!isShackle(r));   // shackles, chain hoists and stainless steel lanyards are not wanted in the store list
  /* one group on screen at a time; while searching, jump to the group that has the matches */
  let grp=S.grp||'use';
  if(q&&grp==='use'&&!used.length&&kept.length)grp='stored';
  if(q&&grp==='stored'&&!kept.length&&used.length)grp='use';
  const tabs=`<div class="gtabs">${[['use',t('grp_use'),used],['stored',t('tab_stored'),kept]].map(([k,n,a])=>`<button type="button" data-grp="${k}" class="${k}${grp===k?' on':''}" aria-pressed="${grp===k}">${n}<b>${fmtNum(sum(a))}</b></button>`).join('')}</div>`;
  const secs=grp==='stored'?storeHtml(kept):(usedSecs?groupTitle('use',t('grp_use'),t('grp_use_sub'),sum(used))+usedSecs:'');
  v.innerHTML=head(t('inventory'),t('page_inv_sub'))+siteSelect()+
   `<div class="bar"><input type="search" id="q" placeholder="${esc(t('search'))}" value="${esc(S.q)}" class="grow">
     <button class="btn" id="exp">${t('export')}</button>${grp==='stored'?'':`<button class="btn primary" id="add">+ ${t('add_item')}</button>`}</div>`+tabs+
   (secs||`<div class="empty">${siteRows().length?t('no_rows'):t('no_rows_add')}</div>`);
}

/* ---------- needs attention ---------- */
function vAtt(v){
  const all=siteRows(),A=all.filter(r=>ATTN.includes(r.health)),B=all.filter(r=>r.health==='no_date');
  const rows=(S.att==='a'?A:B).slice().sort((x,y)=>(x.due_date||'9').localeCompare(y.due_date||'9'));
  const tbl=a=>`<div class="tw"><table class="tbl"><thead><tr><th>${t('instrument')}</th><th class="num">${t('qty')}</th><th>${t('place')}</th><th>${t('due')}</th><th>${t('status')}</th></tr></thead><tbody>${
    a.map(r=>`<tr class="first e" data-edit="${r.id}"><td class="inm">${esc(r.item_name)}</td><td class="num">${qtyText(r)}</td><td>${esc(r.location||'—')}${rsv(r)}${bkp(r)}</td><td>${dueText(r)}</td><td>${chip(r.health)}</td></tr>`).join('')}</tbody></table></div>`;
  const secs=treeHtml(rows,tbl,{pic:false});
  v.innerHTML=head(t('attention'),t('page_att_sub'))+siteSelect()+
   `<div class="bar"><div class="seg"><button data-att="a" class="${S.att==='a'?'on':''}">${t('att_a')} (${A.length})</button><button data-att="b" class="${S.att==='b'?'on':''}">${t('att_b')} (${B.length})</button></div></div>`+
   (S.att==='b'&&B.length?`<p class="small" style="margin:-4px 0 14px">${t('att_note_b')}</p>`:'')+
   (secs||`<div class="empty">${S.att==='a'?t('att_none'):t('att_none_b')}</div>`);
}

/* ---------- add new: step-by-step form ----------
   1) rig or office  2) category -> sub-category -> item  3) fields that fit THAT item  4) add to list  5) preview  6) save
   Which fields appear comes from the item type (Add item type dialog): size/weight if "uses_size", mfg + due date if "tracks_due_date".
   Every line becomes one NEW stock line - nothing that already exists is changed.
   "Not in the list?" buttons use ADD_OPTIONS: to offer another kind of "add" later, write its open…() dialog and add one line here. */
const ADD_OPTIONS=[
  {id:'site',title:'opt_site',run:()=>openSite()},
  {id:'cat', title:'opt_cat', run:()=>openCat()},
  {id:'sub', title:'opt_sub', run:()=>openCat(null,{sub:true})},
  {id:'type',title:'opt_type',run:()=>openType()},
];
const byName=(a,b)=>a.name.localeCompare(b.name);
let lineUid=0;
const newDraft=(keep={})=>({site:S.site,by:S.name,step:'form',cat:'',sub:'',type:'',f:{},cart:[],lines:[],tot:{},...keep});
const D=()=>S.draft||(S.draft=newDraft());
/* "Listed under" choices: only the blocks of the item's own main category */
function dispChoices(catId){
  const c=catById(catId),top=c&&rootOf(c);
  if(!top||!kids(top.id).length)return [];
  return [...kids(top.id).map(k=>[k.id,catPath(k)]),[top.id,`${top.name} › ${t('other')}`]];
}
const dispHint=list=>list.some(([id])=>canonPlace(catById(id).name)==='Fire Fighting Room')?t('listed_hint'):'';
const leavesOf=top=>[top,...kids(top.id)].filter(c=>S.types.some(x=>x.category_id===c.id));
const siteOpts=sel=>{const g=(k,l)=>{const a=S.sites.filter(s=>s.kind===k);return a.length?`<optgroup label="${esc(l)}">${a.map(s=>`<option value="${s.id}" ${s.id===sel?'selected':''}>${esc(s.name)}</option>`).join('')}</optgroup>`:''};return g('office',t('grp_office'))+g('rig',t('grp_rig'))};
const opt=(v,label,sel)=>`<option value="${esc(v)}" ${v===sel?'selected':''}>${esc(label)}</option>`;
const stepHead=(n,title)=>`<h3><span class="n">${n}</span>${title}</h3>`;

/* the fields that fit the chosen item */
function itemFields(x){
  const F=D().f,fv=k=>esc(F[k]||'');
  const inp=(k,type,attrs='')=>`<input type="${type}" data-ff="${k}" value="${fv(k)}" ${attrs}>`;
  const sizes=[...new Set(S.rows.map(r=>r.size).filter(Boolean))].sort((a,b)=>parseFloat(a)-parseFloat(b));
  return `<div class="fgrid">
    <div><label>${t('qty')}</label><div class="qwrap">${inp('qty','number','min="0" step="any" inputmode="decimal" autofocus')}<span>${esc(x.unit)}</span></div></div>
    ${x.uses_size?`<div><label>${t('size')}</label>${inp('size','text','list="dsizes" autocomplete="off" placeholder="'+esc(t('size_hint'))+'"')}<datalist id="dsizes">${sizes.map(z=>`<option value="${esc(z)}">`).join('')}</datalist></div>`:''}
    <div class="full"><label>${t('stored_at')}</label>${placeField(F,inp)}<span class="hint">${t('loc_note')}</span></div>
    ${x.tracks_due_date?`<div><label>${t('mfg')}</label>${inp('mfg','date')}</div><div><label>${t('due')}</label>${inp('due','date')}<span class="hint">${t('due_note')}</span></div>`:''}
    <div class="full mhead">${t('more_details')}</div>
      <div><label>${t('model')} <span class="hint">· ${t('optional')}</span></label>${inp('model','text')}</div>
      <div><label>${t('remarks')}</label>${inp('rem','text')}</div>
      ${(list=>list.length?`<div><label>${t('listed_under')}</label><select data-ff="disp"><option value="">${t('listed_default')}</option>${list.map(([id,name])=>opt(id,name,F.disp)).join('')}</select><span class="hint">${dispHint(list)}</span></div>`:'')(dispChoices(x.category_id))}
    </div>`;
}
const IC_EDIT='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const IC_DEL='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>';

/* "Stored at": the standard grouped list for this kind of site + any other places already used here (never lose a place) */
function placeGroups(){
  const d=D(),kind=siteOf(d.site)?.kind,out=[],seen=new Set();
  PLACE_GROUPS.filter(g=>g.kind===kind).forEach(g=>{out.push({label:S.lang==='zh'?g.zh:g.en,places:g.places.map(p=>p.split('|')[0].trim())});g.places.forEach(p=>seen.add(placeKey(p.split('|')[0])))});
  const extra=new Map();
  [...S.rows.filter(r=>r.site_id===d.site).map(r=>r.location),...d.cart.filter(l=>l.site!==false).map(l=>l.loc)].forEach(x=>{
    const c=canonPlace(x),k=placeKey(c);if(c&&!seen.has(k)&&!extra.has(k))extra.set(k,c)});
  if(extra.size)out.push({label:t('other_used'),places:[...extra.values()].sort((x,y)=>x.localeCompare(y))});
  return out;
}
const placeList=()=>placeGroups().flatMap(g=>g.places);
function placeField(F,inp){
  const gs=placeGroups(),all=gs.flatMap(g=>g.places),loc=canonPlace(F.loc);
  const other=!all.length||F.locOther||(F.loc&&!all.includes(loc));
  const sel=all.length?`<select data-locsel><option value="">${t('pick_place')}</option>${gs.map(g=>`<optgroup label="${esc(g.label)}">${g.places.map(z=>opt(z,z,other?'':loc)).join('')}</optgroup>`).join('')}<option value="__other__" ${other?'selected':''}>${t('place_other')}</option></select>`:'';
  return sel+(other?`<div class="placeother">${inp('loc','text','autocomplete="off" placeholder="'+esc(t('loc_ph'))+'"')}</div>`:'');
}
function cartHtml(){
  const d=D();
  if(!d.cart.length)return `<div class="lempty">${t('list_empty')}</div>`;
  const flash=d.flash;d.flash=null;
  return `<div class="cart">${d.cart.map(l=>`<div class="ci${l.id===flash?' new':''}${l.id===d.editing?' editing':''}"><div class="ci-n"><b>${esc(l.type.name)}</b><small>${esc(l.cat?catPath(l.cat):'')}</small></div>
    <div class="ci-q">+${fmtNum(l.qty)} <span class="small">${esc(l.type.unit)}</span>${l.size?` <span class="sz">(${esc(l.size)})</span>`:''}</div>
    <div class="ci-p">${esc(l.loc)}${l.disp?` <span class="chip backup">${esc(catById(l.disp)?.name||'')}</span>`:''}${l.due?`<small>${t('due')}: ${fmtDate(l.due)}</small>`:''}</div>
    <div class="ci-a"><button type="button" class="ib" data-dedit="${l.id}" aria-label="${esc(t('edit'))}" title="${esc(t('edit'))}">${IC_EDIT}</button><button type="button" class="ib del" data-drm="${l.id}" aria-label="${esc(t('remove'))}" title="${esc(t('remove'))}">${IC_DEL}</button></div></div>`).join('')}</div>`;
}

/* ---------- item picker: ONE searchable list. The category is filled in automatically from the item. ---------- */
const typePath=x=>{const c=catById(x.category_id);return c?catPath(c):''};
const typeColor=x=>{const c=catById(x.category_id);return c?rootOf(c).color:'#999'};
function pickList(q){
  q=(q||'').trim().toLowerCase();
  const all=catFlat().flatMap(c=>S.types.filter(x=>x.category_id===c.id).sort(byName));
  const hit=q?all.filter(x=>`${x.name} ${typePath(x)}`.toLowerCase().includes(q)):all;
  if(!hit.length)return `<div class="pl-none">${t('no_match',esc(q))}<button type="button" class="btn tiny" data-addopt="type">${t('new_type_btn')}</button></div>`;
  let last=null,h='';
  hit.forEach(x=>{
    const p=typePath(x);
    if(!q&&p!==last){h+=`<div class="pl-g">${esc(p)}</div>`;last=p}
    h+=`<button type="button" class="pl-o" role="option" data-pick="${x.id}"><i style="background:${esc(typeColor(x))}"></i><span>${esc(x.name)}</span>${q?`<small>${esc(p)}</small>`:''}</button>`;
  });
  return h;
}
function openPick(q){const l=$('#d_list'),i=$('#d_pick');if(!l||!i)return;l.innerHTML=pickList(q);l.hidden=false;i.setAttribute('aria-expanded','true')}
function closePick(){const l=$('#d_list'),i=$('#d_pick');if(l)l.hidden=true;if(i)i.setAttribute('aria-expanded','false')}
function pickType(id){
  const d=D(),x=S.types.find(y=>y.id===id);if(!x)return;
  d.type=id;d.sub=x.category_id;d.cat=(rootOf(catById(x.category_id)||{})||{}).id||'';
  d.f={loc:placeList().includes(d.lastLoc)?d.lastLoc:''};render();
  const q=$('[data-ff="qty"]');if(q)q.focus();
}

function vAdd(v){
  const d=D();
  if(d.step==='preview')return vPreview(v);
  if(d.step==='done')return vDone(v);
  const x=S.types.find(y=>y.id===d.type);
  const picker=x
    ?`<div class="picked" style="--c:${esc(typeColor(x))}"><div><b>${esc(x.name)}</b><small>${esc(typePath(x))}</small></div><button type="button" class="btn tiny" data-unpick>${t('change')}</button></div>`
    :`<div class="combo"><input type="text" id="d_pick" role="combobox" aria-expanded="false" aria-controls="d_list" autocomplete="off" placeholder="${esc(t('item_search'))}"><div id="d_list" class="pl" role="listbox" hidden></div></div>`;
  v.innerHTML=head(t('add'),t('page_add_sub'))+
   `<section class="acard">
      <div class="agrid">
        <div><label for="d_site">${t('location')}</label><select id="d_site" data-df="site"><option value="">${t('pick_site')}</option>${siteOpts(d.site)}</select></div>
        <div><label for="d_by">${t('your_name')}</label><input type="text" id="d_by" data-df="by" value="${esc(d.by)}" autocomplete="off"><span class="hint">${t('name_hint')}</span></div>
      </div>
      <div class="adiv"></div>
      <label for="d_pick">${t('item')}</label>${picker}
      ${x?`<div class="afields">${itemFields(x)}<div class="fa">${d.editing?`<button type="button" class="btn" data-unpick>${t('cancel')}</button>`:''}<button type="button" class="btn primary" data-dadd>${d.editing?t('update_item'):'+ '+t('add_to_list')}</button></div></div>`
        :`<p class="ahint">${t('pick_prompt')}</p>`}
    </section>
    <section class="acard" id="dlist"><div class="lh"><h2>${t('list_title')}</h2><span class="count">${d.cart.length}</span></div>${cartHtml()}</section>
    <div class="dfoot"><span class="small">${t('lines_n',d.cart.length)}</span><span class="sp"></span>
      <button type="button" class="btn" data-dclear>${t('clear')}</button><button type="button" class="btn primary" data-dstep="preview">${t('preview_btn')} →</button></div>
    <details class="notlisted"><summary>${t('not_listed')}</summary><div class="bar">${ADD_OPTIONS.map(o=>`<button type="button" class="btn" data-addopt="${o.id}">+ ${t(o.title)}</button>`).join('')}</div></details>`;
}

function addToList(){
  const d=D(),x=S.types.find(y=>y.id===d.type);
  if(!x)return toast(t('req_item'));
  const F=d.f,qty=Number(F.qty),loc=canonPlace(F.loc),size=(F.size||'').trim();
  if(!(qty>0))return toast(t('bad_qty',x.name));
  if(x.uses_size&&!size)return toast(t('need_size',x.name));
  if(!loc)return toast(t('need_loc',x.name));
  const line={id:d.editing||++lineUid,type:x,cat:catById(x.category_id),qty,size:x.uses_size?size:'',loc,
    mfg:x.tracks_due_date?(F.mfg||''):'',due:x.tracks_due_date?(F.due||''):'',model:(F.model||'').trim(),rem:(F.rem||'').trim(),status:F.status||'in_service',disp:dispChoices(x.category_id).some(([id])=>id===F.disp)?F.disp:''};
  const i=d.editing?d.cart.findIndex(l=>l.id===d.editing):-1;
  if(i>=0)d.cart[i]=line;else d.cart.push(line);
  d.editing=null;d.lastLoc=loc;d.flash=line.id;d.type='';d.f={};toast(t('added_list'));render();
  const el=$('#d_pick');if(el){quietFocus=true;el.focus({preventScroll:true});quietFocus=false}
}
function editLine(id){
  const d=D(),l=d.cart.find(z=>String(z.id)===String(id));if(!l)return;
  if(d.type&&!d.editing)return toast(t('finish_first'));
  d.editing=l.id;d.type=l.type.id;d.f={qty:l.qty,size:l.size,loc:l.loc,mfg:l.mfg,due:l.due,model:l.model,rem:l.rem,status:l.status,disp:l.disp};
  render();const el=$('.afields');if(el)el.scrollIntoView({behavior:'smooth',block:'center'});
}
function removeLine(id){
  const d=D(),i=d.cart.findIndex(l=>String(l.id)===String(id));if(i<0)return;
  const [line]=d.cart.splice(i,1);d.undo={line,i};
  if(d.editing===line.id){d.editing=null;d.type='';d.f={}}
  render();toastUndo(t('removed',line.type.name));
}
function undoRemove(){
  const d=D(),u=d.undo;if(!u)return;
  d.cart.splice(Math.min(u.i,d.cart.length),0,u.line);d.undo=null;d.flash=u.line.id;
  $('#toast').classList.remove('show','act');render();
}
function toPreview(){
  const d=D();
  if(!d.site)return toast(t('req_site'));
  if(!d.by.trim())return toast(t('req_name'));
  if(!d.cart.length)return toast(t('req_list'));
  d.tot={};d.cart.forEach(l=>{if(!d.tot[l.type.id]){const b=sum(S.rows.filter(r=>r.site_id===d.site&&r.item_type_id===l.type.id));d.tot[l.type.id]=[b,b]}d.tot[l.type.id][1]+=l.qty});
  d.lines=d.cart.slice();d.step='preview';render();window.scrollTo(0,0);
}
/* what will change (or what just changed): added lines + site total before -> after */
function changeTable(){
  const d=D();
  return `<div class="tw"><table class="pv"><thead><tr><th>${t('item')}</th><th class="num">${t('qty')}</th><th>${t('place')}</th><th>${t('due')}</th><th class="num">${t('site_total')}</th></tr></thead><tbody>${
    [...groupBy(d.lines,l=>l.type.id)].map(([tid,ls])=>ls.map((l,i)=>`<tr class="first">${i===0?`<td class="nm" rowspan="${ls.length}">${esc(l.type.name)}<small>${esc(l.cat?catPath(l.cat):'')}</small></td>`:''}
      <td class="num">+${fmtNum(l.qty)} <span class="small">${esc(l.type.unit)}</span>${l.size?` <span class="sz">(${esc(l.size)})</span>`:''}</td>
      <td>${esc(l.loc)}${l.disp?` <span class="chip backup">${esc(catById(l.disp)?.name||'')}</span>`:''}${l.model||l.rem?`<small class="sm">${esc([l.model,l.rem].filter(Boolean).join(' · '))}</small>`:''}</td>
      <td>${l.due?fmtDate(l.due):'<span class="small">—</span>'}</td>
      ${i===0?`<td class="num" rowspan="${ls.length}">${fmtNum(d.tot[tid][0])} → <b>${fmtNum(d.tot[tid][1])}</b> <span class="small">${esc(l.type.unit)}</span></td>`:''}</tr>`).join('')).join('')}</tbody></table></div>`;
}
function summary(){
  const d=D();
  return `<div class="rv"><div><span>${t('rig_or_office')}</span><b>${esc(siteOf(d.site)?.name||'')}</b></div><div><span>${t('entered_by')}</span><b>${esc(d.by.trim())}</b></div><div><span>${t('lines')}</span><b>${d.lines.length}</b></div><div><span>${t('units')}</span><b>${fmtNum(sum(d.lines,l=>l.qty))}</b></div></div>`;
}
function vPreview(v){
  v.innerHTML=head(t('review'),t('review_sub'))+summary()+changeTable()+
   `<div class="dfoot"><span class="sp"></span><button type="button" class="btn" data-dstep="form">← ${t('back_edit')}</button><button type="button" class="btn primary" data-dconfirm>${t('confirm_save')}</button></div>`;
}
function vDone(v){
  const d=D();
  v.innerHTML=head(t('saved_title'),t('saved_sub',d.lines.length))+summary()+changeTable()+
   `<div class="dfoot"><span class="sp"></span><button type="button" class="btn" data-dview>${t('view_inv')}</button><button type="button" class="btn primary" data-dagain>${t('add_more')}</button></div>`;
}
async function confirmSave(){
  const d=D();
  document.querySelectorAll('#view button').forEach(b=>b.disabled=true);
  S.name=d.by.trim();localStorage.setItem('hse_name',S.name);
  const payload=d.lines.map(l=>({site_id:d.site,item_type_id:l.type.id,location:l.loc,quantity:l.qty,size:l.size||null,make_model:l.model||null,mfg_date:l.mfg||null,due_date:l.due||null,status:l.status,remarks:l.rem||null,display_category_id:l.disp||null,updated_by:S.name}));
  const {error}=await sb.from('inventory').insert(payload);
  if(error){fail(error);render();return}
  d.step='done';S.site=d.site;localStorage.setItem('hse_site',S.site);toast(t('saved'));
  await load();window.scrollTo(0,0);
}

/* ---------- history ---------- */
function vHist(v){
  const lbl={quantity:t('qty'),size:t('size'),display_category_id:t('listed_under'),location:t('place'),make_model:t('model'),mfg_date:t('mfg'),due_date:t('due'),status:t('status'),remarks:t('remarks'),site_id:t('site'),item_type_id:t('item')};
  const val=(k,x)=>x==null||x===''?'—':k==='site_id'?(siteOf(x)?.name||x):k==='item_type_id'?(S.types.find(y=>y.id===x)?.name||x):k==='display_category_id'?(catById(x)?.name||x):k==='status'?t('s_'+x):x;
  const sumTxt=l=>{
    if(!l.changes)return '';
    if(l.action==='add')return `${t('qty')} ${fmtNum(l.changes.quantity)}${l.changes.size?` (${esc(l.changes.size)})`:''} · ${esc(l.changes.location||'')}`;
    return Object.entries(l.changes).filter(([k])=>lbl[k]).map(([k,c])=>`${lbl[k]}: ${esc(val(k,c.from))} → ${esc(val(k,c.to))}`).join('<br>');
  };
  v.innerHTML=head(t('history'),t('page_his_sub'))+siteSelect()+(S.log.length?`<div class="tw"><table><thead><tr><th>${t('when')}</th><th>${t('who')}</th><th>${t('item')}</th><th>${t('action')}</th><th>${t('changes')}</th></tr></thead><tbody>${
    S.log.map(l=>`<tr><td class="small" style="white-space:nowrap">${new Date(l.at).toLocaleString(S.lang==='zh'?'zh-CN':'en-GB',{dateStyle:'medium',timeStyle:'short'})}</td><td>${esc(l.changed_by||'—')}</td><td class="nm">${esc(l.item_name||'')}</td><td>${t('a_'+l.action)}</td><td class="small">${sumTxt(l)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty">—</div>`);
}

/* =====================================================================
   DIALOGS
   ===================================================================== */
const dlg=$('#dlg');
function closeDlg(){dlg.close()}
dlg.addEventListener('click',e=>{if(e.target===dlg)closeDlg()});
const dlgFoot=(extra='',again='')=>`<div class="df">${extra}<span class="sp"></span><button type="button" class="btn" id="x_cancel">${t('cancel')}</button>${again}<button type="submit" class="btn primary">${t('save')}</button></div>`;
const lockBtns=on=>dlg.querySelectorAll('button').forEach(b=>b.disabled=on);

/* item-type drop-down grouped by category › sub-category */
/* type-to-search item box in the Add / Edit dialog; `cat` limits it to one main category */
function itemCombo(cat,onPick){
  const inp=$('#i_pick'),list=$('#i_list'),val=$('#i_type');
  const pool=()=>catFlat().filter(c=>!cat||c.id===cat||c.parent_id===cat).flatMap(c=>S.types.filter(x=>x.category_id===c.id).sort(byName));
  const close=()=>{list.hidden=true;inp.setAttribute('aria-expanded','false')};
  const choose=id=>{const x=S.types.find(y=>y.id===id);if(!x)return;inp.value=x.name;val.value=id;close();onPick()};
  inp.oninput=()=>{
    const q=inp.value.trim().toLowerCase();
    const exact=pool().find(x=>x.name.toLowerCase()===q);val.value=exact?exact.id:'';onPick();
    if(!q)return close();
    const hit=pool().filter(x=>`${x.name} ${typePath(x)}`.toLowerCase().includes(q));
    list.innerHTML=hit.length?hit.map((x,i)=>`<button type="button" class="pl-o${i?'':' on'}" role="option" data-tid="${x.id}"><i style="background:${esc(typeColor(x))}"></i><span>${esc(x.name)}</span><small>${esc(typePath(x))}</small></button>`).join(''):`<div class="pl-none">${t('no_match',esc(inp.value.trim()))}</div>`;
    list.hidden=false;inp.setAttribute('aria-expanded','true');
  };
  list.onmousedown=e=>e.preventDefault();   // keep the cursor in the box while clicking
  list.onclick=e=>{const b=e.target.closest('[data-tid]');if(b)choose(b.dataset.tid)};
  inp.onblur=close;
  inp.onkeydown=e=>{
    if(e.isComposing)return;
    const os=[...list.querySelectorAll('.pl-o')];
    if(e.key==='Enter'){e.preventDefault();const o=!list.hidden&&os.find(z=>z.classList.contains('on'));if(o)choose(o.dataset.tid)}
    else if(e.key==='Escape'&&!list.hidden){e.preventDefault();close()}
    else if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!list.hidden&&os.length){
      e.preventDefault();let i=os.findIndex(o=>o.classList.contains('on'));
      i=(i+(e.key==='ArrowDown'?1:-1)+os.length)%os.length;
      os.forEach((o,n)=>o.classList.toggle('on',n===i));os[i].scrollIntoView({block:'nearest'});
    }
  };
}
const catOpts=(sel,skip)=>catFlat().filter(c=>c.id!==skip).map(c=>`<option value="${c.id}" ${c.id===sel?'selected':''}>${esc(catPath(c))}</option>`).join('');

async function openItem(id,pre={}){
  let r={site_id:S.site,item_type_id:'',location:'',quantity:1,size:'',make_model:'',mfg_date:'',due_date:'',status:'in_service',remarks:'',...pre};
  if(id){const {data,error}=await sb.from('inventory').select('*').eq('id',id).single();if(error)return fail(error);r=data}
  const inCat=S.types.filter(x=>{const c=catById(x.category_id);return c&&(c.id===r.cat||c.parent_id===r.cat)});
  const only=!id&&inCat.length?r.cat:'';
  if(only&&inCat.length===1&&!r.item_type_id)r.item_type_id=inCat[0].id;
  dlg.innerHTML=`<form id="f" method="dialog">
   <div class="dh">${id?t('item_edit'):t('item_new')}</div>
   <div class="db">
    <div class="full"><label for="i_pick">${t('item')}</label><div class="combo"><input type="text" id="i_pick" role="combobox" aria-expanded="false" aria-controls="i_list" autocomplete="off" placeholder="${esc(t('item_search'))}" value="${esc(S.types.find(x=>x.id===r.item_type_id)?.name||'')}"><div id="i_list" class="pl" role="listbox" hidden></div></div><input type="hidden" id="i_type" value="${esc(S.types.some(x=>x.id===r.item_type_id)?r.item_type_id:'')}"></div>
    <div><label>${t('site')}</label><select id="i_site">${S.sites.map(s=>`<option value="${s.id}" ${s.id===r.site_id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></div>
    <div><label>${t('place')}</label><input type="text" id="i_loc" list="locs" value="${esc(r.location)}"><datalist id="locs"></datalist></div>
    <div><label>${t('qty')}</label><input type="number" id="i_qty" min="0" step="any" value="${r.quantity}" required></div>
    <div id="w_size"><label>${t('size')} <span class="hint">· ${t('size_hint')}</span></label><input type="text" id="i_size" list="sizes" value="${esc(r.size||'')}"><datalist id="sizes">${[...new Set(S.rows.map(x=>x.size).filter(Boolean))].sort((a,b)=>parseFloat(a)-parseFloat(b)).map(s=>`<option value="${esc(s)}">`).join('')}</datalist></div>
    <div><label>${t('model')} <span class="hint">· ${t('optional')}</span></label><input type="text" id="i_model" value="${esc(r.make_model||'')}"></div>
    <div class="full" id="w_disp"><label for="i_disp">${t('listed_under')} <span class="hint" id="h_disp"></span></label><select id="i_disp"></select></div>
    <div id="w_mfg"><label>${t('mfg')}</label><input type="date" id="i_mfg" value="${r.mfg_date||''}"></div>
    <div id="w_due"><label>${t('due')} <span class="hint">· ${t('due_hint')}</span></label><input type="date" id="i_due" value="${r.due_date||''}"></div>
    <div class="full"><label>${t('remarks')}</label><textarea id="i_rem">${esc(r.remarks||'')}</textarea></div>
    <div class="full"><label>${t('your_name')} <span class="hint">· ${t('name_hint')}</span></label><input type="text" id="i_by" value="${esc(S.name)}" required></div>
   </div>
   ${dlgFoot(id?`<button type="button" class="btn danger" id="i_del">${t('delete')}</button>`:'',id?'':`<button type="button" class="btn" id="i_again">${t('save_add')}</button>`)}</form>`;
  const locs=()=>{const sid=$('#i_site').value;$('#locs').innerHTML=[...new Set(S.rows.filter(x=>x.site_id===sid).map(x=>x.location).filter(Boolean))].sort().map(l=>`<option value="${esc(l)}">`).join('')};
  locs();$('#i_site').onchange=locs;$('#x_cancel').onclick=closeDlg;
  const applyType=()=>{const x=S.types.find(y=>y.id===$('#i_type').value),sh=(i,on)=>{$(i).style.display=on?'':'none'};
    sh('#w_size',!!(x&&x.uses_size)||!!$('#i_size').value);
    const dt=!!(x&&x.tracks_due_date)||!!$('#i_due').value||!!$('#i_mfg').value;sh('#w_mfg',dt);sh('#w_due',dt)};
  let disp=r.display_category_id||'';
  const fillDisp=()=>{
    const x=S.types.find(y=>y.id===$('#i_type').value),list=dispChoices(x?x.category_id:only);
    /* keep a saved choice from another category, so editing does not silently move the line */
    if(x&&x.id===r.item_type_id&&r.display_category_id&&!list.some(([v])=>v===r.display_category_id)){
      const c=catById(r.display_category_id);if(c)list.push([c.id,catPath(c)]);
    }
    const cur=list.some(([v])=>v===disp)?disp:'';
    $('#i_disp').innerHTML=`<option value="">${t('listed_default')}</option>`+list.map(([v,name])=>`<option value="${v}" ${v===cur?'selected':''}>${esc(name)}</option>`).join('');
    $('#h_disp').textContent=dispHint(list)?'· '+dispHint(list):'';
    $('#w_disp').style.display=list.length?'':'none';
  };
  $('#i_disp').onchange=()=>{disp=$('#i_disp').value};
  itemCombo(only,()=>{applyType();fillDisp()});applyType();fillDisp();
  if(id)$('#i_del').onclick=async()=>{
    const by=$('#i_by').value.trim();if(!by)return toast(t('req_name'));
    if(!confirm(t('confirm_del')))return;
    S.name=by;localStorage.setItem('hse_name',by);
    const {error}=await sb.from('inventory').update({deleted_at:new Date().toISOString(),updated_by:by}).eq('id',id);
    if(error)return fail(error);closeDlg();toast(t('deleted'));load()};
  const save=async again=>{
    if(!$('#i_type').value)return toast(t('req_item'));
    const by=$('#i_by').value.trim();if(!by)return toast(t('req_name'));
    S.name=by;localStorage.setItem('hse_name',by);
    lockBtns(true);
    const payload={site_id:$('#i_site').value,item_type_id:$('#i_type').value,location:$('#i_loc').value.trim(),quantity:Number($('#i_qty').value),
      size:$('#i_size').value.trim()||null,display_category_id:$('#i_disp').value||null,
      make_model:$('#i_model').value.trim()||null,mfg_date:$('#i_mfg').value||null,due_date:$('#i_due').value||null,status:r.status||'in_service',
      remarks:$('#i_rem').value.trim()||null,updated_by:by};
    const {error}=id?await sb.from('inventory').update(payload).eq('id',id):await sb.from('inventory').insert(payload);
    if(error){fail(error);lockBtns(false);return}
    toast(t('saved'));S.site=payload.site_id;localStorage.setItem('hse_site',S.site);
    await load();closeDlg();
    if(again)openItem(null,{site_id:payload.site_id,item_type_id:payload.item_type_id,location:pre.location||'',cat:pre.cat});
  };
  dlg.querySelector('#f').onsubmit=e=>{e.preventDefault();save(false)};
  if(!id)$('#i_again').onclick=()=>save(true);
  dlg.showModal();
}

function openType(id,pre={}){
  const x=id?S.types.find(y=>y.id===id):{name:'',category_id:pre.category_id||catFlat()[0]?.id,unit:'pcs',tracks_due_date:false,notes:''};
  dlg.innerHTML=`<form id="f" method="dialog"><div class="dh">${id?t('type_edit'):t('type_new')}</div><div class="db">
    <div class="full"><label>${t('item')}</label><input type="text" id="t_name" value="${esc(x.name)}" required></div>
    <div><label>${t('category')}</label><select id="t_cat">${catOpts(x.category_id)}</select></div>
    <div><label>${t('unit')}</label><input type="text" id="t_unit" value="${esc(x.unit)}"></div>
    <div class="full"><label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" id="t_due" ${x.tracks_due_date?'checked':''}> ${t('tracks_due')}</label></div>
    <div class="full"><label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" id="t_size" ${x.uses_size?'checked':''}> ${t('uses_size')}</label></div>
    <div class="full"><label>${t('notes')}</label><textarea id="t_notes">${esc(x.notes||'')}</textarea></div></div>
    ${dlgFoot(id?`<button type="button" class="btn danger" id="t_arch">${t('archive')}</button>`:'')}</form>`;
  $('#x_cancel').onclick=closeDlg;
  if(id)$('#t_arch').onclick=async()=>{if(!confirm(t('archive')+'?'))return;const {error}=await sb.from('item_types').update({active:false}).eq('id',id);if(error)return fail(error);closeDlg();load()};
  dlg.querySelector('#f').onsubmit=async e=>{
    e.preventDefault();lockBtns(true);
    const payload={name:$('#t_name').value.trim(),category_id:$('#t_cat').value,unit:$('#t_unit').value.trim()||'pcs',tracks_due_date:$('#t_due').checked,uses_size:$('#t_size').checked,notes:$('#t_notes').value.trim()||null};
    const {error}=id?await sb.from('item_types').update(payload).eq('id',id):await sb.from('item_types').insert(payload);
    if(error){fail(error);lockBtns(false);return}
    closeDlg();toast(t('saved'));load();
  };
  dlg.showModal();
}

/* category or sub-category */
function openCat(id,pre={}){
  const x=id?catById(id):{name:'',parent_id:pre.parent_id||(pre.sub?topCats()[0]?.id:'')||'',color:PALETTE[topCats().length%PALETTE.length]};
  const hasKids=id&&kids(id).length>0, isSub=id?!!x.parent_id:!!pre.sub;
  let color=x.color;
  const tops=topCats().filter(c=>c.id!==id);
  dlg.innerHTML=`<form id="f" method="dialog"><div class="dh">${id?t('cat_edit'):isSub?t('sub_new'):t('cat_new')}</div><div class="db">
    <div class="full"><label>${t('cat_name')}</label><input type="text" id="c_name" value="${esc(x.name)}" required></div>
    ${hasKids?'':`<div class="full"><label>${t('parent')}</label><select id="c_parent">${isSub&&!id?'':`<option value="">${t('parent_none')}</option>`}${tops.map(c=>`<option value="${c.id}" ${c.id===x.parent_id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>`}
    <div class="full" id="c_colorbox"><label>${t('color')}</label><div class="swatches">${PALETTE.map(p=>`<button type="button" class="sw ${p===color?'on':''}" data-color="${p}" style="--s:${p}" aria-label="${p}"></button>`).join('')}</div></div></div>
    ${dlgFoot(id?`<button type="button" class="btn danger" id="c_arch">${t('archive')}</button>`:'')}</form>`;
  const sync=()=>{const p=$('#c_parent');$('#c_colorbox').hidden=!!(p&&p.value)};
  sync();if($('#c_parent'))$('#c_parent').onchange=sync;
  $('#c_colorbox').onclick=e=>{const b=e.target.closest('[data-color]');if(!b)return;color=b.dataset.color;$('#c_colorbox').querySelectorAll('.sw').forEach(s=>s.classList.toggle('on',s===b))};
  $('#x_cancel').onclick=closeDlg;
  if(id)$('#c_arch').onclick=async()=>{
    if(hasKids||S.types.some(y=>y.category_id===id))return toast(t('cat_busy'));
    if(!confirm(t('archive')+'?'))return;
    const {error}=await sb.from('categories').update({active:false}).eq('id',id);if(error)return fail(error);closeDlg();toast(t('saved'));load()};
  dlg.querySelector('#f').onsubmit=async e=>{
    e.preventDefault();lockBtns(true);
    const parent=$('#c_parent')?$('#c_parent').value||null:(x.parent_id||null);
    const payload={name:$('#c_name').value.trim(),parent_id:parent,color:parent?(catById(parent)?.color||color):color};
    if(!id){const sibs=S.cats.filter(c=>(c.parent_id||null)===parent);payload.sort=Math.max(0,...sibs.map(c=>c.sort))+1}
    const {error}=id?await sb.from('categories').update(payload).eq('id',id):await sb.from('categories').insert(payload);
    if(error){fail(error);lockBtns(false);return}
    closeDlg();toast(t('saved'));load();
  };
  dlg.showModal();
}

/* rig site or office */
function openSite(id){
  const x=id?siteOf(id):{name:'',code:'',kind:'rig'};
  dlg.innerHTML=`<form id="f" method="dialog"><div class="dh">${id?t('site_edit'):t('site_new')}</div><div class="db">
    <div class="full"><label>${t('site_name')}</label><input type="text" id="s_name" value="${esc(x.name)}" required></div>
    <div><label>${t('site_kind')}</label><select id="s_kind"><option value="rig" ${x.kind==='rig'?'selected':''}>${t('kind_rig')}</option><option value="office" ${x.kind==='office'?'selected':''}>${t('kind_office')}</option></select></div>
    <div><label>${t('site_code')}</label><input type="text" id="s_code" value="${esc(x.code)}" placeholder="${esc(t('code_ph'))}"></div>
    <div class="full"><span class="hint">${t('code_hint')}</span></div></div>
    ${dlgFoot(id?`<button type="button" class="btn danger" id="s_arch">${t('archive')}</button>`:'')}</form>`;
  $('#x_cancel').onclick=closeDlg;
  if(id)$('#s_arch').onclick=async()=>{
    const n=S.rows.filter(r=>r.site_id===id).length;
    if(!confirm(n?t('confirm_arch_site',n):t('archive')+'?'))return;
    const {error}=await sb.from('sites').update({active:false}).eq('id',id);if(error)return fail(error);
    if(S.site===id)S.site='';closeDlg();toast(t('saved'));load()};
  dlg.querySelector('#f').onsubmit=async e=>{
    e.preventDefault();lockBtns(true);
    const name=$('#s_name').value.trim();
    const code=($('#s_code').value.trim()||name).toUpperCase().replace(/[^A-Z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    const payload={name,code,kind:$('#s_kind').value};
    if(!id)payload.sort=Math.max(0,...S.sites.map(s=>s.sort))+1;
    const {error}=id?await sb.from('sites').update(payload).eq('id',id):await sb.from('sites').insert(payload);
    if(error){fail(error);lockBtns(false);return}
    closeDlg();toast(t('saved'));load();
  };
  dlg.showModal();
}

/* =====================================================================
   EVENTS (one delegated listener – easy to extend)
   ===================================================================== */
function exportCsv(){
  const rows=siteRows(),h=['Site','Category','Sub-category','Instrument','Quantity','Unit','Size / weight','Place','Manufacturer / Model','Manufacturing date','Due date','Condition','Remarks'];
  const q=x=>`"${String(x??'').replace(/"/g,'""')}"`;
  const csv=[h.map(q).join(','),...rows.map(r=>{const c=catById(r.category_id),top=c?rootOf(c):null;
    return [r.site_name,top?top.name:r.category_name,c&&c.parent_id?c.name:'',r.item_name,r.quantity,r.unit,r.size,r.location,r.make_model,r.mfg_date,r.due_date,r.health,r.remarks].map(q).join(',')})].join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));
  a.download=`hse-${(siteOf(S.site)?.code||'inventory').toLowerCase()}-${new Date().toISOString().slice(0,10)}.csv`;a.click();
}
function go(view){if(view==='add'&&S.draft&&S.draft.step==='done')S.draft=newDraft({site:S.draft.site,by:S.draft.by});S.view=view;history.replaceState(null,'','#'+view);if(view==='history')loadLog();else render()}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-v],[data-grp],[data-lang],[data-att],[data-edit],[data-merged],[data-catpic],[data-ipic],[data-ilook],[data-lbx],[data-addopt],[data-newtype],[data-addcat],[data-addstore],[data-dstep],[data-dadd],[data-drm],[data-dconfirm],[data-dagain],[data-dview],[data-dclear],[data-pick],[data-unpick],[data-dedit],[data-undo],#add,#exp');if(!el)return;
  if(el.dataset.v)return go(el.dataset.v);
  if(el.dataset.grp){S.grp=el.dataset.grp;return render()}
  if(el.dataset.lang){S.lang=el.dataset.lang;localStorage.setItem('hse_lang',S.lang);setConn(!S.error);return render()}
  if(el.dataset.att){S.att=el.dataset.att;return render()}
  if(el.dataset.edit)return openItem(el.dataset.edit);
  if(el.dataset.ilook)return openLook(el.dataset.ilook);
  if(el.dataset.lbx!==undefined)return closeLook();
  if(el.dataset.ipic){picType=el.dataset.ipic;return ipicInput.click()}
  if(el.dataset.catpic){picCat=el.dataset.catpic;return picInput.click()}
  if(el.dataset.addopt)return ADD_OPTIONS.find(o=>o.id===el.dataset.addopt)?.run();
  if(el.dataset.dstep){if(el.dataset.dstep==='preview')return toPreview();D().step='form';render();return window.scrollTo(0,0)}
  if(el.dataset.dadd!==undefined)return addToList();
  if(el.dataset.drm)return removeLine(el.dataset.drm);
  if(el.dataset.dedit)return editLine(el.dataset.dedit);
  if(el.dataset.pick)return pickType(el.dataset.pick);
  if(el.dataset.unpick!==undefined){const d=D();d.editing=null;d.type='';d.f={};render();const i=$('#d_pick');if(i)i.focus();return}
  if(el.dataset.undo!==undefined)return undoRemove();
  if(el.dataset.dconfirm!==undefined)return confirmSave();
  if(el.dataset.dagain!==undefined){S.draft=newDraft({site:D().site,by:D().by});render();return window.scrollTo(0,0)}
  if(el.dataset.dview!==undefined){const sid=D().site;S.draft=null;if(sid)S.site=sid;return go('inventory')}
  if(el.dataset.dclear!==undefined){if(!confirm(t('confirm_clear')))return;S.draft=newDraft({site:D().site,by:D().by,lastLoc:D().lastLoc});return render()}
  if(el.dataset.newtype)return openType(null,{category_id:el.dataset.newtype});
  if(el.dataset.merged)return openMerged(el.dataset.merged.split(','));
  if(el.dataset.addstore)return openItem(null,{location:STORE_PLACE});
  if(el.dataset.addcat)return openItem(null,{cat:el.dataset.addcat});
  if(el.id==='add')return openItem();
  if(el.id==='exp')return exportCsv();
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='q'){S.q=el.value;const p=el.selectionStart;render();const i=$('#q');i.focus();i.setSelectionRange(p,p);return}
  if(el.id==='d_pick'){openPick(el.value);return}
  if(el.dataset.locsel!==undefined){const F=D().f;if(el.value==='__other__'){F.locOther=true;F.loc='';render();const i=$('[data-ff="loc"]');if(i)i.focus()}else{F.locOther=false;F.loc=el.value;render()}return}
  if(el.dataset.ff){D().f[el.dataset.ff]=el.value;return}
  if(el.dataset.df){
    const d=D(),k=el.dataset.df;d[k]=el.value;
    if(k==='site'){if(d.type){d.f.loc='';d.f.locOther=false}render()}
    else if(k==='cat'){d.sub='';d.type='';d.f={};render()}
    else if(k==='sub'){d.type='';d.f={};render()}
    else if(k==='type'){d.f={};render()}
  }
});
let quietFocus=false;
document.addEventListener('focusin',e=>{if(e.target.id==='d_pick'&&!quietFocus)openPick(e.target.value)});
document.addEventListener('click',e=>{if(!e.target.closest('.combo'))closePick()});
document.addEventListener('keydown',e=>{
  const el=e.target;
  if(el.id==='d_pick'){
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();if($('#d_list').hidden)openPick(el.value);
      const os=[...document.querySelectorAll('#d_list .pl-o')];if(!os.length)return;
      let i=os.findIndex(o=>o.classList.contains('on'));
      i=e.key==='ArrowDown'?(i+1)%os.length:(i-1+os.length)%os.length;
      os.forEach(o=>o.classList.remove('on'));os[i].classList.add('on');os[i].scrollIntoView({block:'nearest'});
    }else if(e.key==='Enter'){
      e.preventDefault();const os=[...document.querySelectorAll('#d_list .pl-o')];
      const o=os.find(z=>z.classList.contains('on'))||(el.value.trim()?os[0]:null);if(o)pickType(o.dataset.pick);
    }else if(e.key==='Escape')closePick();
  }else if(e.key==='Enter'&&el.dataset.ff&&el.tagName==='INPUT'){e.preventDefault();addToList()}
});
document.addEventListener('change',e=>{if(e.target.id==='siteSel'){S.site=e.target.value;localStorage.setItem('hse_site',S.site);S.q='';S.view==='history'?loadLog():render()}});

/* ---------- start ---------- */
const h0=location.hash.slice(1)==='catalog'?'add':location.hash.slice(1);if(VIEWS.includes(h0))S.view=h0;
render();load();if(S.view==='history')loadLog();
