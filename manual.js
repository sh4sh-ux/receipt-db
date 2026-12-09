// 설명서(조립·사용 설명서·보증서 등 첨부) — 영수증 상세 '설명서' 칸에 PDF·이미지·링크·메모를 붙인다.
// 메타는 receipt.manuals[]({id,kind:'file'|'link'|'memo',title,url,memo,fileName,mime,size,path,addedAt}) — 영수증과 함께 동기화·백업된다.
// 파일 본문은 IndexedDB 'manuals' 저장소 + Dropbox '설명서/' 폴더 바로 아래 'YYMMDD_제목_가게.확장자'(v6.27~, 제목·날짜·가게가 바뀌면 이름도 따라 바뀜. 그 전 파일은 동기화 때 새 이름·새 위치로 옮김 — 파일마다 path를 저장한다).
// ⚠️ Dropbox 규칙: 올릴 때 mode:'add'·autorename:false(덮어쓰기·사본 금지), 지울 때는 _dbxTrash(정리 보관함)만. 영수증을 지워도 Dropbox 파일은 남긴다.
const _MNL_MAX=30*1024*1024;
function mnlList(r){return Array.isArray(r&&r.manuals)?r.manuals:[];}
function _mnlNewId(){return 'man_'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
function _mnlExt(n){const m=/\.([A-Za-z0-9]{2,5})$/.exec(n||'');return m?m[1].toLowerCase():'';}
function _mnlSafe(s){return String(s||'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').replace(/^[\s.]+|[\s.]+$/g,'').slice(0,60);}
function _mnlSize(n){return n>=1048576?(n/1048576).toFixed(1)+'MB':Math.max(1,Math.round((n||0)/1024))+'KB';}
function _mnlIsPdf(a){return /pdf/i.test(a.mime||'')||/\.pdf$/i.test(a.fileName||'');}
function _mnlTag(a){return a.kind==='file'?(_mnlIsPdf(a)?['PDF','pdf']:['IMG','img']):a.kind==='link'?['URL','lnk']:['메모','mm'];}
function _mnlHost(u){try{return new URL(u).hostname.replace(/^www\./,'');}catch(e){return u||'';}}
function _mnlUrl(s){s=String(s||'').trim();if(!s)return '';if(!/^[a-z][a-z0-9+.-]*:/i.test(s))s='https://'+s;try{const u=new URL(s);return /^https?:$/.test(u.protocol)?u.href:'';}catch(e){return '';}}
function _mnlSub(a){
  const d=(a.addedAt||'').slice(5,10).replace('-','월 ')+'일';
  if(a.kind==='file')return `${_mnlIsPdf(a)?'PDF':'이미지'} · ${_mnlSize(a.size)} · ${d}`+(a.path?'':(typeof dbxIsConnected==='function'&&dbxIsConnected()?' · 올리는 중':' · 이 기기에만'));
  if(a.kind==='link')return _mnlHost(a.url);
  return String(a.memo||'').replace(/\s+/g,' ').slice(0,60)||'내용 없음';
}

// 최신 영수증 레코드에 manuals만 고쳐 쓴다(네트워크를 기다린 뒤 통째로 덮어쓰지 않도록 — _putScanPath와 같은 이유)
// opts.quiet = 파일 경로만 바뀐 작업 — 영수증 본문이 아니므로 updatedAt을 올리지 않는다(올리면 다른 기기의 최신 매장명·메모를 머지에서 이긴다).
// 경로가 바뀐 첨부에는 pathAt을 적어, 머지 때 어느 쪽 경로가 더 새것인지 가린다(mnlMergePaths).
let _mnlChain=Promise.resolve();
function mnlSerial(fn){const p=_mnlChain.then(fn,fn);_mnlChain=p.catch(()=>{});return p;}   // 레코드 읽기→쓰기를 한 줄로 — 동기화 머지와 겹쳐 서로 덮지 않게
function mnlMergePaths(base,other){
  const out=(base||[]).map(a=>({...a}));let changed=false;
  for(const a of out){
    const o=(other||[]).find(x=>x.id===a.id);
    if(a.kind!=='file'||!o||!o.path)continue;
    const newer=(o.pathAt||'')>(a.pathAt||'');
    if(o.path!==a.path&&(newer||!a.path)){a.path=o.path;if(o.pathAt)a.pathAt=o.pathAt;else delete a.pathAt;changed=true;}
    else if(o.path===a.path&&newer){a.pathAt=o.pathAt;changed=true;}   // 경로는 같아도 더 새 시각이면 시각을 받는다(늦게 온 옛 경로가 되돌리지 못하게)
  }
  return {list:out,changed};
}
function _mnlMutate(rid,fn,opts={}){
  return mnlSerial(async()=>{
    const latest=await dbGet('receipts',rid);if(!latest)return null;
    const before=mnlList(latest),list=before.map(a=>({...a}));
    const out=fn(list)||list;
    for(const a of out){const b=before.find(x=>x.id===a.id);if(b&&(b.path||'')!==(a.path||''))a.pathAt=nowISO();}
    if(out.length)latest.manuals=out;else delete latest.manuals;
    if(!opts.quiet)latest.updatedAt=nowISO();
    await dbPut('receipts',latest);
    const m=receipts.find(x=>x.id===rid);
    if(m){if(latest.manuals)m.manuals=latest.manuals;else delete m.manuals;m.updatedAt=latest.updatedAt;}
    return latest;
  });
}

// ── 상세 '설명서' 칸
function mnlSectionHtml(r){
  const esc=escapeHtml,l=mnlList(r);
  const rows=l.map(a=>{const [t,c]=_mnlTag(a);return `<div class="mnl-row" role="button" tabindex="0" data-mnl-open="${esc(a.id)}"><div class="mnl-ic ${c}">${t}</div><div class="mnl-rt"><b>${esc(a.title||'(제목 없음)')}</b><span>${esc(_mnlSub(a))}</span></div><span class="mnl-chev">›</span></div>`;}).join('');
  return `<div class="field-g mnl-sec" id="mnlSec" data-rid="${esc(r.id)}"><div class="mnl-hd"><label class="field-lbl">설명서${l.length?` <span class="field-lbl-hint">${l.length}</span>`:''}</label><button type="button" class="mnl-add" data-mnl-add>+ 추가</button></div>`
    +(l.length?`<div class="mnl-list">${rows}</div>`:`<div class="mnl-empty">조립 설명서·보증서·사용법 링크를 이 영수증에 붙여 두세요<button type="button" data-mnl-add>+ 설명서 추가</button></div>`)+`</div>`;
}
function mnlDecorateReceipt(body,r){
  const memo=body.querySelector('#dNotes'),host=memo&&memo.closest('.field-g');
  if(!host||body.querySelector('#mnlSec'))return;
  host.insertAdjacentHTML('beforebegin',mnlSectionHtml(r));
}
function mnlRefresh(rid){
  const el=document.getElementById('mnlSec');if(!el||el.dataset.rid!==rid)return;
  const r=receipts.find(x=>x.id===rid);if(r)el.outerHTML=mnlSectionHtml(r);
}

// ── 목록: 배지·검색
function mnlBadgeHtml(r){
  const n=mnlList(r).length;if(!n)return '';
  return `<span class="mnl-badge" title="설명서 ${n}개"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.5 12.7 20.8a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6L15 8.6"/></svg>${n>1?n:''}</span>`;
}
// 검색어가 설명서 제목·메모·파일 이름·주소에 맞으면 그 설명서 제목을(‘설명서’·‘매뉴얼’·‘메뉴얼’·‘첨부’만 치면 붙인 영수증 전부), 아니면 ''
function mnlMatch(r,q){
  q=String(q||'').toLowerCase().trim();const l=mnlList(r);
  if(!q||!l.length)return '';
  if(['설명서','매뉴얼','메뉴얼','첨부'].includes(q))return l[0].title||'설명서';
  const a=l.find(a=>[a.title,a.memo,a.fileName,a.url].some(s=>String(s||'').toLowerCase().includes(q)));
  return a?(a.title||'설명서'):'';
}
// 검색 중에는 설명서가 붙은 영수증마다 ‘설명서 · 제목’을 보여 준다(맞은 설명서가 있으면 그 제목, 없으면 첫 번째 · 둘 이상이면 ‘외 N개’)
function mnlHitHtml(r,q){
  const l=mnlList(r);if(!l.length||!String(q||'').trim())return '';
  const t=mnlMatch(r,q)||l[0].title||'설명서';
  return `<div class="mnl-hit">설명서 · ${escapeHtml(t)}${l.length>1?` 외 ${l.length-1}개`:''}</div>`;
}

// ── 파일 본문
// 기억해 둔 경로에 파일이 없을 때 실제 위치를 찾는다: ①메뉴얼/↔설명서/ 이름만 다른 같은 경로 ②'설명서/'·'메뉴얼/' 아래를 훑어 같은 파일 이름(+크기)을 찾는다.
// (폴더 이름을 사용자가 Dropbox에서 직접 바꾸거나 옮긴 경우 — 읽기만 한다, 아무것도 바꾸지 않는다)
async function _mnlLocate(token,a){
  const J=(url,body)=>fetch(url,{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const alts=[...new Set([a.path.replace('/메뉴얼/','/설명서/'),a.path.replace('/설명서/','/메뉴얼/')])].filter(p=>p!==a.path);
  for(const p of alts){
    const r=await J('https://api.dropboxapi.com/2/files/get_metadata',{path:p});
    if(r.ok){const j=await r.json();if(j['.tag']==='file')return j.path_display||p;}
  }
  const key=x=>_nfc(String(x||'')).toLowerCase(),base=key(a.path.split('/').pop());
  for(const root of [_DBX_DATA_DIR+'/설명서',_DBX_DATA_DIR+'/메뉴얼']){
    let r=await J('https://api.dropboxapi.com/2/files/list_folder',{path:root,recursive:true,limit:2000});
    for(let page=0;page<6&&r.ok;page++){
      const j=await r.json();
      const hit=(j.entries||[]).filter(e=>e['.tag']==='file'&&key(e.name)===base&&(!a.size||e.size===a.size));
      if(hit.length)return hit[0].path_display;
      if(!j.has_more)break;
      r=await J('https://api.dropboxapi.com/2/files/list_folder/continue',{cursor:j.cursor});
    }
  }
  return '';
}
async function _mnlBlob(a){
  const rec=await dbGet('manuals',a.id);if(rec&&rec.blob)return rec.blob;
  if(!a.path||!dbxIsConnected())return null;
  try{
    const token=await _dbxToken();
    const get=p=>fetch('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{'Authorization':'Bearer '+token,'Dropbox-API-Arg':_dbxApiArg({path:p})}});
    let r=await get(a.path);
    if(!r.ok){   // 경로에 없으면 실제 위치를 찾아 다시 시도하고, 찾으면 영수증의 path도 고쳐 둔다
      const found=await _mnlLocate(token,a);
      if(!found)return null;
      r=await get(found);if(!r.ok)return null;
      const owner=receipts.find(x=>mnlList(x).some(y=>y.id===a.id));
      if(owner)await _mnlMutate(owner.id,l=>{const x=l.find(y=>y.id===a.id);if(x&&x.path===a.path)x.path=found;},{quiet:true});
    }
    const blob=new Blob([await r.arrayBuffer()],{type:a.mime||'application/octet-stream'});
    await dbPut('manuals',{id:a.id,blob,mime:a.mime||''});
    return blob;
  }catch(e){console.warn('mnl download',e);return null;}
}
async function mnlOpenFile(a){
  const w=window.open('','_blank');                      // 누른 순간 먼저 연다(비동기 뒤에 열면 iOS가 막는다)
  const blob=await _mnlBlob(a);
  if(!blob){if(w)w.close();toast('파일을 찾지 못했어요 — Dropbox 연결을 확인해 주세요',{type:'error'});return;}
  const url=URL.createObjectURL(blob);
  if(w){w.location.href=url;}
  else{const x=document.createElement('a');x.href=url;x.download=a.fileName||a.title||'manual';document.body.appendChild(x);x.click();x.remove();}
  setTimeout(()=>URL.revokeObjectURL(url),120000);
}

// ── 올리기(Dropbox '설명서/날짜 가게 - 제목.확장자')
let _mnlUploading=false;
// 'YYMMDD_제목_가게'(확장자 앞까지) — 완료 JPG 이름(260519_영수증(27,020)_하나로마트 청담점)과 같은 꼴. 폴더에서 이름만 봐도 어느 영수증의 무슨 설명서인지 알도록.
// 제목에 '조립설명서(EDIFICE 옷걸이 선반)'처럼 적으면 261207_조립설명서(EDIFICE 옷걸이 선반)_코스트코 하남점.pdf 가 된다.
function _mnlFlatBase(r,a){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(r.date||''),ymd=m?m[1].slice(2)+m[2]+m[3]:'';
  return [ymd,_mnlSafe(a.title)||'설명서',_mnlSafe(r.store).slice(0,28)].filter(Boolean).join('_').slice(0,120);
}
// 이미 설명서/ 바로 아래에 있고 파일 이름도 지금 제목·날짜·가게에 맞는가(같은 이름 충돌로 붙은 (2)는 허용)
function _mnlNameOk(r,a){
  if(!_mnlIsFlat(a))return false;
  const cur=_nfc((a.path.split('/').pop()||'').replace(/\.[^.]+$/,'')).toLowerCase(),base=_nfc(_mnlFlatBase(r,a)).toLowerCase();
  return cur===base||(cur.startsWith(base+' (')&&/^\(\d\)$/.test(cur.slice(base.length+1)));
}
async function _mnlUploadOne(r,a,blob){
  await _dbxResolveRoot();
  // 날짜 폴더 없이 '설명서/' 바로 아래에 둔다(폴더만 열면 설명서가 다 보이게). 어느 영수증 것인지 이름만 봐도 알도록
  // '날짜 가게 - 제목.확장자'(같은 이름이 있으면 (2)… — 덮어쓰기·사본 금지).
  const dir=_DBX_DATA_DIR+'/설명서';
  await _dbxEnsureFolder(dir);
  const token=await _dbxToken();
  const ext=_mnlExt(a.fileName)||(_mnlIsPdf(a)?'pdf':'jpg');
  const base=_mnlFlatBase(r,a);
  for(let i=1;i<=9;i++){
    const path=`${dir}/${base}${i>1?` (${i})`:''}.${ext}`;
    const resp=await fetch('https://content.dropboxapi.com/2/files/upload',{method:'POST',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/octet-stream','Dropbox-API-Arg':_dbxApiArg({path,mode:'add',autorename:false,mute:true})},body:blob});
    if(resp.ok)return path;
    const t=await resp.text();
    if(!t.includes('conflict')){console.warn('mnl upload',t);return '';}   // 같은 이름이 이미 있으면 (2)… 로 — 덮어쓰기 금지
  }
  return '';
}
async function mnlUploadPending(){
  if(_mnlUploading||typeof dbxIsConnected!=='function'||!dbxIsConnected())return 0;
  _mnlUploading=true;let n=0;
  try{
    for(const r of receipts.slice()){
      for(const a of mnlList(r)){
        if(a.kind!=='file'||a.path)continue;
        const rec=await dbGet('manuals',a.id);if(!rec||!rec.blob)continue;
        const path=await _mnlUploadOne(r,a,rec.blob);
        if(path){await _mnlMutate(r.id,l=>{const x=l.find(y=>y.id===a.id);if(x)x.path=path;},{quiet:true});n++;mnlRefresh(r.id);}
      }
    }
  }catch(e){console.warn('mnlUploadPending',e.message||e);}
  finally{_mnlUploading=false;}
  return n;
}
// ── 옛 위치('메뉴얼/…'·'설명서/<날짜 가게>/…')의 파일을 '설명서/날짜 가게 - 제목.확장자'로 옮긴다(v6.20).
// ⚠️ 옮기기만 한다 — move_v2(autorename:false)라 같은 이름이 있으면 실패하고 (2)… 로 다시 시도하며 덮어쓰지 않고, 지우지 않는다. 옮긴 뒤 영수증의 path를 고친다.
// 이미 '설명서/' 바로 아래면 건너뛰므로 끝난 파일은 다시 건드리지 않고, 파일이 없으면(다른 기기가 먼저 옮김 등) path를 그대로 둔다.
let _mnlMigrating=false,_mnlWarned=false;
function _mnlIsFlat(a){return !a.path||_pkey(a.path.replace(/\/[^/]*$/,''))===_pkey(_DBX_DATA_DIR+'/설명서');}
// opts.only = 이 첨부 id만(설명서 창의 [지금 옮기기]), opts.verbose = 결과·실패 사유를 알림으로 보여 줌. 반환 {n,notFound,errors,busy}
async function mnlMigrateFlat(opts={}){
  const res={n:0,renamed:0,notFound:[],errors:[],busy:false};
  if(typeof dbxIsConnected!=='function'||!dbxIsConnected())return res;
  if(_mnlMigrating){res.busy=true;if(opts.verbose)toast('동기화 중이라 잠시 뒤에 다시 눌러 주세요',{type:'warning'});return res;}
  _mnlMigrating=true;
  try{
    await _dbxResolveRoot();
    const dir=_DBX_DATA_DIR+'/설명서';
    const todo=[];
    for(const r of receipts)for(const a of mnlList(r))if(a.kind==='file'&&a.path&&!_mnlNameOk(r,a)&&(!opts.only||opts.only===a.id))todo.push([r,a]);   // 옛 위치이거나, 설명서/ 아래인데 이름이 지금 제목·날짜·가게와 다르면
    if(todo.length){
      await _dbxEnsureFolder(dir);
      const token=await _dbxToken();
      for(const [r,a] of todo){
        const ext=_mnlExt(a.path)||_mnlExt(a.fileName)||(_mnlIsPdf(a)?'pdf':'jpg'),base=_mnlFlatBase(r,a),wasFlat=_mnlIsFlat(a);
        let moved='',src=a.path,located=false;
        for(let i=1;i<=9&&!moved;i++){
          const to=`${dir}/${base}${i>1?` (${i})`:''}.${ext}`;
          const resp=await fetch('https://api.dropboxapi.com/2/files/move_v2',{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
            body:JSON.stringify({from_path:src,to_path:to,autorename:false,allow_ownership_transfer:false})});
          if(resp.ok){moved=to;break;}
          const t=await resp.text();
          if(t.includes('from_lookup/not_found')){
            if(located){res.notFound.push(a.path);break;}
            const found=await _mnlLocate(token,a);               // 기억한 경로에 없다 — 폴더 이름이 바뀌었거나 옮겨졌는지 찾아본다
            if(!found){res.notFound.push(a.path);break;}
            located=true;
            if(_pkey(found.replace(/\/[^/]*$/,''))===_pkey(dir)){moved=found;break;}   // 이미 설명서/ 바로 아래 — 옮기지 않고 경로만 바로잡는다
            src=found;i--;continue;                                // 찾은 위치에서 다시 옮긴다
          }
          if(!t.includes('conflict')){console.warn('mnl migrate',t);res.errors.push(t.slice(0,160));break;}
        }
        if(moved){await _mnlMutate(r.id,l=>{const x=l.find(y=>y.id===a.id);if(x&&x.path===a.path)x.path=moved;},{quiet:true});if(wasFlat)res.renamed++;else res.n++;mnlRefresh(r.id);}
      }
    }
  }catch(e){console.warn('mnlMigrateFlat',e.message||e);res.errors.push(String(e.message||e));}
  finally{_mnlMigrating=false;}
  if(typeof toast==='function'){
    if(res.n)toast(`설명서 ${res.n}개를 새 위치로 옮겼어요`,{type:'success',duration:4000});
    if(res.renamed)toast(`설명서 ${res.renamed}개의 파일 이름을 바꿨어요`,{type:'success',duration:4000});
    if(!res.n&&!res.renamed&&opts.verbose&&!res.notFound.length&&!res.errors.length)toast('옮길 파일이 없어요',{type:'success'});
    if(res.notFound.length&&(opts.verbose||!_mnlWarned)){_mnlWarned=true;toast(`Dropbox에서 설명서 파일을 찾지 못했어요: ${res.notFound[0]}`,{type:'warning',duration:9000});}
    else if(res.errors.length&&(opts.verbose||!_mnlWarned)){_mnlWarned=true;toast(`설명서를 옮기지 못했어요: ${res.errors[0]}`,{type:'error',duration:9000});}
  }
  return res;
}
let _mnlKickT=0;
function mnlKick(){   // 붙인 직후: 파일 올리고 → 동기화(메타 올리기)
  if(typeof dbxIsConnected!=='function'||!dbxIsConnected())return;
  clearTimeout(_mnlKickT);
  _mnlKickT=setTimeout(async()=>{await mnlUploadPending();if(typeof dbxSyncNow==='function')dbxSyncNow(false,true);},600);
}

// ── 추가
// 파일 제목 기본값 = ‘설명서(<첫 품목>)’(품목이 없으면 가게 이름) — 파일 이름(EDIFICE_687521_KR 같은)은 뜻을 알 수 없고 검색에 안 걸린다. 파일 이름은 fileName에 그대로 남는다.
function _mnlDefaultTitle(rid,f){   // 제목 꼴 = ‘설명서(첫 품목)’
  const r=receipts.find(x=>x.id===rid)||{};
  const it=(r.items||[]).map(i=>String(i&&i.name||'').trim()).find(Boolean);
  const base=_mnlSafe(it||r.store||'').slice(0,30);
  return base?`설명서(${base})`:(_mnlSafe(f.name.replace(/\.[^.]+$/,''))||'설명서');
}
async function mnlAddFiles(rid,files){
  let n=0;
  for(const f of files){
    const pdf=/pdf/i.test(f.type)||/\.pdf$/i.test(f.name),img=/^image\//.test(f.type);
    if(!pdf&&!img){toast(`${f.name}: PDF나 이미지만 붙일 수 있어요`,{type:'warning'});continue;}
    if(f.size>_MNL_MAX){toast(`${f.name}: 30MB가 넘어 붙일 수 없어요`,{type:'warning'});continue;}
    const id=_mnlNewId(),mime=f.type||(pdf?'application/pdf':'image/jpeg');
    await dbPut('manuals',{id,blob:f,mime});
    const title=_mnlDefaultTitle(rid,f);
    await _mnlMutate(rid,l=>{l.push({id,kind:'file',title,fileName:f.name,mime,size:f.size,path:'',addedAt:nowISO()});});
    n++;
  }
  if(n){mnlRefresh(rid);toast(`설명서 ${n}개를 붙였어요`,{type:'success'});mnlKick();}
}
function _mnlPickFiles(rid){
  const inp=document.createElement('input');inp.type='file';inp.multiple=true;inp.accept='application/pdf,image/*';inp.style.display='none';
  inp.addEventListener('change',()=>{const fs=[...inp.files];inp.remove();if(fs.length)mnlAddFiles(rid,fs);});
  document.body.appendChild(inp);inp.click();
}
function mnlAddMenu(rid){
  if(typeof _mtgSheetOpen!=='function')return;
  const {card,close}=_mtgSheetOpen();card.classList.add('ppx-rs','mnl-sheet');
  card.innerHTML=`<div class="mtg-sheet-hd"><div class="mtg-sheet-title">설명서 추가</div><button class="mtg-sheet-x" type="button" aria-label="닫기">×</button></div>`
    +`<div class="mnl-pick"><button type="button" data-k="file"><div class="mnl-ic pdf">PDF</div><b>파일</b><span>PDF·이미지를 고르거나 찍어요</span></button>`
    +`<button type="button" data-k="link"><div class="mnl-ic lnk">URL</div><b>링크</b><span>제조사 페이지·영상 주소</span></button>`
    +`<button type="button" data-k="memo"><div class="mnl-ic mm">메모</div><b>메모</b><span>조립 순서·주의할 점</span></button></div>`;
  card.querySelector('.mtg-sheet-x').onclick=()=>close();
  card.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{
    const k=b.dataset.k;
    if(k==='file'){_mnlPickFiles(rid);close();}      // 파일 선택은 누른 순간에 열어야 한다
    else close(()=>mnlSheet(rid,{kind:k}));
  });
}

// ── 보기·고치기·새로 만들기 창(파일·링크·메모 공용)
function mnlSheet(rid,{attId=null,kind=''}={}){
  if(typeof _mtgSheetOpen!=='function')return;
  const r=receipts.find(x=>x.id===rid);if(!r)return;
  const a0=attId?mnlList(r).find(x=>x.id===attId):null;
  if(attId&&!a0)return;
  const k=a0?a0.kind:kind,esc=escapeHtml;
  const {card,close}=_mtgSheetOpen();card.classList.add('ppx-rs','mnl-sheet');
  const title=a0?'설명서':(k==='link'?'링크 추가':'메모 추가');
  let prev='';
  if(a0&&k==='file')prev=`<div class="mnl-prev" id="mnlPrev">${_mnlIsPdf(a0)?'PDF 파일':'이미지'} · ${_mnlSize(a0.size)}</div>`;
  const paint=()=>{
    card.innerHTML=`<div class="mtg-sheet-hd"><div class="mtg-sheet-title">${title}</div><button class="mtg-sheet-x" type="button" aria-label="닫기">×</button></div>`
      +`<div class="ppx-rs-sub">${esc(r.store||'영수증')} · ${esc(r.date||'')}</div>${prev}`
      +((a0&&k!=='memo')?`<div class="mnl-open"><button type="button" class="ppx-btn primary" data-open>${k==='link'?'링크 열기':'열기'}</button></div>`:'')
      +((a0&&k==='file'&&a0.path&&typeof dbxIsConnected==='function'&&dbxIsConnected()&&!_mnlIsFlat(a0))?`<div class="mnl-old"><span>이 파일은 옛 폴더에 있어요. 동기화 때 설명서 폴더로 옮겨요.</span><button type="button" class="ppx-btn" data-move>지금 옮기기</button></div>`:'')
      +`<form class="ppx-rs-form" novalidate><label><span>제목</span><input name="title" maxlength="80" autocomplete="off" value="${esc(a0?a0.title:'')}" placeholder="${k==='link'?'예: 제조사 조립 영상':k==='memo'?'예: 조립 메모':'예: 조립 설명서'}"></label>`
      +(k==='link'?`<label><span>주소</span><input name="url" inputmode="url" autocapitalize="off" autocomplete="off" value="${esc(a0?a0.url:'')}" placeholder="https://"></label>`:'')
      +`<label><span>${k==='memo'?'내용':'메모'}</span><textarea name="memo" rows="${k==='memo'?7:4}" placeholder="${k==='memo'?'조립 순서, 주의할 점 등':'선택'}">${esc(a0?a0.memo||'':'')}</textarea></label>`
      +`<p class="pp-error" role="alert"></p><div class="ppx-rs-btns">${a0?'<button type="button" class="ppx-btn mnl-del">삭제</button>':'<button type="button" class="ppx-btn mnl-cancel">취소</button>'}<button type="submit" class="ppx-btn primary">저장</button></div></form>`;
    card.querySelector('.mtg-sheet-x').onclick=()=>close();
    const mv=card.querySelector('[data-move]');
    if(mv)mv.onclick=async()=>{mv.disabled=true;mv.textContent='옮기는 중…';const r2=await mnlMigrateFlat({only:a0.id,verbose:true});if(r2.n)close(()=>mnlSheet(rid,{attId:a0.id}));else{mv.disabled=false;mv.textContent='지금 옮기기';}};
    const op=card.querySelector('[data-open]');
    if(op)op.onclick=()=>{if(k==='link'){window.open(a0.url,'_blank','noopener');}else mnlOpenFile(a0);};
    const f=card.querySelector('form'),err=f.querySelector('.pp-error');
    const cn=f.querySelector('.mnl-cancel');if(cn)cn.onclick=()=>close();
    const dl=f.querySelector('.mnl-del');if(dl)dl.onclick=()=>confirmDel();
    f.addEventListener('submit',async ev=>{
      ev.preventDefault();const btn=f.querySelector('[type=submit]');if(btn.disabled)return;btn.disabled=true;err.textContent='';
      try{
        const t=f.title.value.trim(),memo=f.memo.value.trim();
        let url='';
        if(k==='link'){url=_mnlUrl(f.url.value);if(!url)throw new Error('올바른 주소를 입력해 주세요. (http·https)');}
        if(k==='memo'&&!memo&&!t)throw new Error('제목이나 내용을 입력해 주세요.');
        const title2=t||(k==='link'?_mnlHost(url):k==='memo'?memo.slice(0,20):(a0&&a0.title)||'설명서');
        if(a0){
          // Dropbox 파일 이름은 처음 올린 그대로 둔다(제목만 바꿔도 옮기기·덮어쓰기 위험이 없게)
          await _mnlMutate(rid,l=>{const x=l.find(y=>y.id===a0.id);if(x){x.title=title2;x.memo=memo;if(k==='link')x.url=url;}});
        }else{
          await _mnlMutate(rid,l=>{l.push({id:_mnlNewId(),kind:k,title:title2,memo,...(k==='link'?{url}:{}),addedAt:nowISO()});});
        }
        mnlRefresh(rid);mnlKick();close();toast('저장했어요',{type:'success'});
        if(a0&&k==='file'&&a0.path&&typeof dbxIsConnected==='function'&&dbxIsConnected())mnlMigrateFlat({only:a0.id}).catch(e=>console.warn('mnl rename',e.message||e));   // 제목을 고치면 Dropbox 파일 이름도 같이
      }catch(x){err.textContent=x.message;btn.disabled=false;}
    });
  };
  const confirmDel=()=>{
    card.innerHTML=`<div class="mtg-sheet-hd"><div class="mtg-sheet-title">설명서 삭제</div><button class="mtg-sheet-x" type="button" aria-label="닫기">×</button></div>`
      +`<div class="ppx-rs-warn">‘${esc(a0.title)}’을(를) 이 영수증에서 뺄까요?</div>`
      +(a0.path?`<p class="ppx-rs-note">Dropbox 파일은 지우지 않고 <b>정리 보관함</b>으로 옮겨 둬요.</p>`:'')
      +`<div class="ppx-rs-btns"><button type="button" class="ppx-btn mnl-no">취소</button><button type="button" class="ppx-btn mnl-yes" style="color:var(--red)">삭제</button></div>`;
    card.querySelector('.mtg-sheet-x').onclick=()=>close();
    card.querySelector('.mnl-no').onclick=()=>paint();
    card.querySelector('.mnl-yes').onclick=async()=>{
      try{
        await _mnlMutate(rid,l=>l.filter(x=>x.id!==a0.id));
        if(a0.kind==='file'){
          await dbDel('manuals',a0.id).catch(()=>{});
          if(a0.path&&dbxIsConnected()){try{await _dbxTrash(await _dbxToken(),a0.path);}catch(e){console.warn('mnl trash',e);}}
        }
        mnlRefresh(rid);mnlKick();close();toast('뺐어요',{type:'success'});
      }catch(e){toast('삭제하지 못했어요',{type:'error'});}
    };
  };
  paint();
  if(a0&&k==='file'&&/^image\//.test(a0.mime||'')){   // 이미지는 창 안에서 바로 미리보기
    _mnlBlob(a0).then(b=>{const el=card.querySelector('#mnlPrev');if(!b||!el)return;const u=URL.createObjectURL(b);el.innerHTML=`<img alt="" src="${u}">`;el.classList.add('has');});
  }
}

(function(){
  document.addEventListener('click',e=>{
    const add=e.target.closest('#mnlSec [data-mnl-add]');
    if(add){const rid=add.closest('#mnlSec').dataset.rid;mnlAddMenu(rid);return;}
    const row=e.target.closest('#mnlSec [data-mnl-open]');
    if(row){mnlSheet(row.closest('#mnlSec').dataset.rid,{attId:row.dataset.mnlOpen});}
  });
  document.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('#mnlSec [data-mnl-open]')){e.preventDefault();e.target.click();}
  });
  // 동기화가 길어지거나 막혀도 옛 위치의 설명서는 옮겨지게: 앱을 연 뒤 한 번 따로 시도한다(이미 끝난 것은 건드리지 않아 안전)
  setTimeout(()=>{if(typeof dbxIsConnected==='function'&&dbxIsConnected()&&typeof receipts!=='undefined'&&receipts.length)mnlMigrateFlat().catch(e=>console.warn('mnlMigrateFlat',e.message||e));},8000);
})();
