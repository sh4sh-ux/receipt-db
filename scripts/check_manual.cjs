#!/usr/bin/env node
// 설명서(첨부, manual.js) 검사 — 1280·390
// 영수증 상세 '설명서' 칸(없을 때 안내·파일/링크/메모 추가·보기·고치기·삭제 확인)·목록 배지·검색(제목·'설명서')·
// '설명서' 필터 칩·가짜 Dropbox로 올리기('설명서/YYMMDD_제목_가게.pdf', 같은 이름은 (2), 덮어쓰기·삭제 없음)·
// 다른 기기에서 본문 내려받기·삭제 = 정리 보관함 이동·복사본은 설명서을 가져가지 않음·DB v2 → v3 업그레이드·콘솔 오류.
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),port=4184;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{const pn=decodeURIComponent(new URL(req.url,'http://x').pathname);const file=path.resolve(root,pn==='/'?'index.html':'.'+pn);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(d);});});
let fails=[];
const ok=(name,cond,extra)=>{if(!cond)fails.push(name+(extra?` (${extra})`:''));};

// 가짜 Dropbox: 파일 저장·같은 경로 add 충돌·다운로드·이동 기록. 지우기(delete)는 호출되면 안 된다.
function fakeDropbox(){
  const files=new Map(),log={moves:[],renames:[],deletes:0,uploads:[],overwrites:0};
  const hdr=r=>JSON.parse(r.headers()['dropbox-api-arg']||'{}');
  const route=async(route)=>{
    const rq=route.request(),u=rq.url();
    const json=(o,s=200)=>route.fulfill({status:s,contentType:'application/json',body:JSON.stringify(o)});
    if(/files\/upload$/.test(u)){
      const a=hdr(rq);
      if(a.mode&&a.mode!=='add')log.overwrites++;
      if(files.has(a.path))return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error_summary:'path/conflict/file/..'})});
      files.set(a.path,rq.postDataBuffer());log.uploads.push(a.path);return json({path_display:a.path});
    }
    if(/files\/download$/.test(u)){const a=hdr(rq),b=files.get(a.path);if(!b)return route.fulfill({status:409,body:'path/not_found'});return route.fulfill({status:200,contentType:'application/octet-stream',body:b});}
    if(/files\/move_v2$/.test(u)){
      const j=JSON.parse(rq.postData()||'{}');const b=files.get(j.from_path);if(!b)return json({error_summary:'from_lookup/not_found/'},409);
      if(j.autorename===false){                                             // 이름 바꾸기·옮기기(설명서 정리) — 같은 이름이 있으면 실패, 덮어쓰지 않는다
        if(files.has(j.to_path))return json({error_summary:'to/conflict/file/..'},409);
        files.delete(j.from_path);files.set(j.to_path,b);log.renames.push([j.from_path,j.to_path]);return json({metadata:{}});
      }
      files.delete(j.from_path);files.set(j.to_path,b);log.moves.push([j.from_path,j.to_path]);return json({metadata:{}});}
    if(/files\/(delete|permanently_delete)/.test(u)){log.deletes++;return json({});}
    if(/files\/get_metadata$/.test(u)){const j=JSON.parse(rq.postData()||'{}');const b=files.get(j.path);if(b)return json({'.tag':'file',path_display:j.path,size:b.length});return json({error_summary:'path/not_found/'},409);}
    if(/files\/list_folder$/.test(u)){const j=JSON.parse(rq.postData()||'{}');if(!/설명서|메뉴얼/.test(j.path||''))return json({error_summary:'path/not_found/'},409);
      const pre=j.path+'/';return json({entries:[...files.entries()].filter(([k])=>k.startsWith(pre)).map(([k,b])=>({'.tag':'file',name:k.split('/').pop(),path_display:k,size:b.length})),has_more:false,cursor:'c'});}
    if(/create_folder_v2$/.test(u))return json({metadata:{}});
    return json({error_summary:'not_found/'},409);   // 동기화 쪽 호출은 모두 '없음' — 이 검사는 설명서만 본다
  };
  return {files,log,route};
}

(async()=>{
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(port,'127.0.0.1',res);});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    // ── DB v2 → v3 업그레이드: 옛 DB(settings·images·receipts)만 있던 기기가 열어도 영수증이 그대로고 manuals 저장소가 생긴다
    {
      const ctx=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const p=await ctx.newPage();
      await p.goto(`http://127.0.0.1:${port}/dpcard.css`,{waitUntil:'domcontentloaded'});   // 같은 출처의 빈 페이지에서 옛 DB를 만든다
      await p.evaluate(()=>new Promise((res,rej)=>{const q=indexedDB.open('receiptdb',2);q.onupgradeneeded=()=>{const d=q.result;d.createObjectStore('receipts',{keyPath:'id'});d.createObjectStore('images',{keyPath:'id'});d.createObjectStore('settings',{keyPath:'key'});q.transaction.objectStore('receipts').put({id:'rec_old',date:'2026-05-01',store:'옛 영수증',total:1000,items:[],participants:[]});};q.onsuccess=()=>{q.result.close();res();};q.onerror=()=>rej(q.error);}));
      await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>typeof dbAll==='function'&&typeof mnlList==='function');await p.waitForTimeout(500);
      const up=await p.evaluate(async()=>{const d=await openDB();return {v:d.version,stores:[...d.objectStoreNames].sort(),old:(await dbAll('receipts')).map(r=>r.store)};});
      ok('DB 업그레이드: 버전 3·manuals 저장소 생김·옛 영수증 그대로',up.v===3&&up.stores.includes('manuals')&&up.old.includes('옛 영수증'),JSON.stringify(up));
      await ctx.close();
    }
    for(const [w,h] of [[1280,1000],[390,900]]){
      const tag=`[${w}] `,fd=fakeDropbox();
      const ctx=await browser.newContext({viewport:{width:w,height:h},serviceWorkers:'block'});
      await ctx.route(/dropboxapi\.com/,fd.route);
      const p=await ctx.newPage();
      const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push('console:'+m.text());});
      await p.addInitScript(()=>{localStorage.setItem('dbx_access_token','t');localStorage.setItem('dbx_expires_at',String(Date.now()+36e5));localStorage.setItem('dbx_migrated_07apps','1');});
      await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>typeof mnlList==='function'&&typeof dbPut==='function'&&typeof renderDetail==='function');await p.waitForTimeout(600);
      const ym=await p.evaluate(async()=>{
        window.confirm=()=>true;window.open=()=>({location:{},close(){}});
        const ym=_todayYMD().slice(0,7);
        await dbPut('receipts',{id:'rec_m1',date:ym+'-06',time:'14:20',store:'EDIFICE 옷걸이 선반',total:73900,items:[{name:'선반',quantity:1,unitPrice:73900,amount:73900}],paidBy:'조상현',participants:[],category:'쇼핑',createdAt:nowISO(),updatedAt:nowISO()});
        await dbPut('receipts',{id:'rec_m2',date:ym+'-07',time:'10:00',store:'다른 가게',total:5000,items:[],paidBy:'조상현',participants:[],category:'기타',createdAt:nowISO(),updatedAt:nowISO()});
        await loadAll();_sideAllMonths=true;selectReceipt('rec_m1');await renderDetail();renderSide();return ym;
      });
      await p.waitForTimeout(300);
      ok(tag+'상세에 설명서 칸(처음엔 안내·추가 버튼)',await p.locator('#mnlSec .mnl-empty').count()===1&&await p.locator('#mnlSec [data-mnl-add]').count()>=1);
      // 파일 2개(같은 제목) 붙이기 → 올리기
      const pdf=Buffer.from('%PDF-1.4 fake manual');
      await p.evaluate(async b=>{const f=n=>new File([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],n,{type:'application/pdf'});await mnlAddFiles('rec_m1',[f('EDIFICE_687521_KR.pdf')]);await mnlAddFiles('rec_m1',[f('EDIFICE_687521_KR.pdf')]);},pdf.toString('base64'));
      await p.waitForTimeout(200);
      ok(tag+'파일 제목 기본값 = 첫 품목 + 설명서(파일 이름 아님)',await p.evaluate(async()=>(await dbGet('receipts','rec_m1')).manuals.every(a=>a.title==='설명서(선반)'&&a.fileName==='EDIFICE_687521_KR.pdf')));
      ok(tag+'파일 2개가 목록에 PDF 줄로 나옴',await p.locator('#mnlSec .mnl-row .mnl-ic.pdf').count()===2);
      ok(tag+'Dropbox에 올리기 전에는 상세에 올리는 중 표시',/올리는 중/.test(await p.locator('#mnlSec').innerText()));
      const up=await p.evaluate(()=>mnlUploadPending());
      await p.waitForTimeout(300);
      const paths=[...fd.files.keys()];
      ok(tag+'Dropbox 설명서 폴더 바로 아래에 올라감(날짜 폴더 없음·‘YYMMDD_제목_가게.pdf’·같은 이름은 (2))',up===2&&paths.filter(x=>x.includes('/설명서/')).length===2&&paths.filter(x=>x.includes('/설명서/')).every(x=>/\/설명서\/[^/]+$/.test(x))&&paths.some(x=>/\/설명서\/\d{6}_설명서\(선반\)_EDIFICE 옷걸이 선반\.pdf$/.test(x))&&paths.some(x=>/_EDIFICE 옷걸이 선반 \(2\)\.pdf$/.test(x)),JSON.stringify(paths));
      ok(tag+'덮어쓰기·삭제 호출 없음',fd.log.overwrites===0&&fd.log.deletes===0);
      const meta=await p.evaluate(async()=>{const r=await dbGet('receipts','rec_m1');return (r.manuals||[]).map(a=>a.path);});
      ok(tag+'영수증 메타에 Dropbox 경로가 적힘',meta.length===2&&meta.every(x=>x&&x.includes('/설명서/')),JSON.stringify(meta));
      ok(tag+'올린 뒤에는 올리는 중 표시가 사라짐',!/올리는 중/.test(await p.locator('#mnlSec').innerText()));
      // 링크 추가(UI)
      await p.click('#mnlSec .mnl-add');await p.waitForSelector('.mnl-pick');
      ok(tag+'추가 창: 파일·링크·메모',await p.locator('.mnl-pick button').count()===3);
      await p.click('.mnl-pick [data-k="link"]');await p.waitForSelector('.mnl-sheet form');
      await p.fill('.mnl-sheet [name=title]','제조사 조립 영상');
      await p.fill('.mnl-sheet [name=url]','youtube.com/watch?v=abc');
      await p.click('.mnl-sheet [type=submit]');await p.waitForTimeout(400);
      const lk=await p.evaluate(async()=>(await dbGet('receipts','rec_m1')).manuals.find(a=>a.kind==='link'));
      ok(tag+'링크 저장(https:// 자동·제목)',lk&&lk.url==='https://youtube.com/watch?v=abc'&&lk.title==='제조사 조립 영상',JSON.stringify(lk));
      await p.click('#mnlSec [data-mnl-add]');await p.waitForSelector('.mnl-pick');
      await p.click('.mnl-pick [data-k="link"]');await p.waitForSelector('.mnl-sheet form');
      await p.fill('.mnl-sheet [name=url]','javascript:alert(1)');await p.click('.mnl-sheet [type=submit]');await p.waitForTimeout(150);
      ok(tag+'http·https가 아닌 주소는 막음',/올바른 주소/.test(await p.locator('.mnl-sheet .pp-error').innerText()));
      await p.click('.mnl-sheet .mnl-cancel');await p.waitForTimeout(250);
      // 메모 추가(UI)
      await p.click('#mnlSec .mnl-add');await p.waitForSelector('.mnl-pick');await p.click('.mnl-pick [data-k="memo"]');await p.waitForSelector('.mnl-sheet textarea');
      await p.fill('.mnl-sheet [name=title]','조립 메모');await p.fill('.mnl-sheet textarea','나사 4번 먼저, 벽 앵커는 석고보드용');
      await p.click('.mnl-sheet [type=submit]');await p.waitForTimeout(400);
      ok(tag+'상세 칸에 4줄(파일 2·링크·메모)',await p.locator('#mnlSec .mnl-row').count()===4);
      // 목록 배지·검색·필터 칩
      await p.evaluate(()=>{selectedId=null;_mobileListMode='list';switchTab('list');renderSide();renderDetail();});await p.waitForTimeout(200);
      const cards=await p.evaluate(()=>[...document.querySelectorAll('#sideList .r-card')].map(c=>({s:c.querySelector('.r-card-store').textContent.trim(),b:!!c.querySelector('.mnl-badge')})));
      ok(tag+'목록: 설명서 있는 영수증에만 배지',cards.some(c=>/EDIFICE/.test(c.s)&&c.b)&&cards.some(c=>/다른 가게/.test(c.s)&&!c.b),JSON.stringify(cards));
      await p.evaluate(()=>{searchQuery='조립';renderSide();});await p.waitForTimeout(200);
      const sr=await p.evaluate(()=>[...document.querySelectorAll('#sideList .r-card')].map(c=>({s:c.querySelector('.r-card-store').textContent.trim(),h:(c.querySelector('.mnl-hit')||{}).textContent||''})));
      ok(tag+'검색 ‘조립’: 가게 이름이 아니어도 설명서 제목으로 찾고 ‘설명서 · 제목’ 표시',sr.length===1&&/EDIFICE/.test(sr[0].s)&&/설명서 · .*조립.* 외 3개/.test(sr[0].h),JSON.stringify(sr));
      await p.evaluate(()=>{searchQuery='선반';renderSide();});await p.waitForTimeout(200);
      const sb=await p.evaluate(()=>[...document.querySelectorAll('#sideList .r-card')].map(c=>({s:c.querySelector('.r-card-store').textContent.trim(),h:(c.querySelector('.mnl-hit')||{}).textContent||''})));
      ok(tag+'검색 ‘선반’(품목·가게로 걸림): 설명서 제목 줄은 항상 표시',sb.some(c=>/EDIFICE/.test(c.s)&&/^설명서 · 설명서\(선반\) 외 3개$/.test(c.h))&&sb.every(c=>!/다른 가게/.test(c.s)||!c.h),JSON.stringify(sb));
      for(const w of ['설명서','매뉴얼','메뉴얼','첨부']){
        await p.evaluate(q=>{searchQuery=q;renderSide();},w);await p.waitForTimeout(150);
        ok(tag+`검색 ‘${w}’: 붙여 둔 영수증 전부`,await p.locator('#sideList .r-card').count()===1);
      }
      await p.evaluate(()=>{searchQuery='';renderSide();});await p.waitForTimeout(150);
      const chipEl=p.locator(`.photo-filter-chip[data-photo-filter="manual"]:visible`).first();
      ok(tag+'‘설명서’ 필터 칩에 개수 1',(await chipEl.innerText()).replace(/\s/g,'')==='설명서1',await chipEl.innerText());
      if(w>780){ // PC 왼쪽 아래: 건수가 232건처럼 길고 동기화 문구가 있어도 칩 3개가 패널 밖으로 잘리지 않는다
        const fo=await p.evaluate(()=>{document.getElementById('footStat').textContent='232건';const sb=document.getElementById('dbxSyncBadge');sb.style.display='block';sb.textContent='● 방금 동기화';
          const f=document.querySelector('.side-foot').getBoundingClientRect(),cs=[...document.querySelectorAll('.photo-filter-desktop .photo-filter-chip')].map(c=>c.getBoundingClientRect());
          return {n:cs.length,over:cs.some(c=>c.right>f.right-1||c.left<f.left),one:new Set(cs.map(c=>Math.round(c.top))).size===1};});
        ok(tag+'PC 아래 칩 3개가 한 줄로 모두 보임(잘림 없음)',fo.n===3&&!fo.over&&fo.one,JSON.stringify(fo));
      }
      await chipEl.click();await p.waitForTimeout(250);
      ok(tag+'칩을 누르면 설명서 있는 영수증만',await p.locator('#sideList .r-card').count()===1&&/EDIFICE/.test(await p.locator('#sideList .r-card').first().innerText()));
      await chipEl.click();await p.waitForTimeout(150);
      // 다른 기기처럼: 이 기기 본문을 지우고 열기 → Dropbox에서 내려받아 저장
      const dl=await p.evaluate(async()=>{const r=await dbGet('receipts','rec_m1');const a=r.manuals.find(x=>x.kind==='file');await dbDel('manuals',a.id);const b=await _mnlBlob(a);const again=await dbGet('manuals',a.id);return {size:b&&b.size,type:b&&b.type,cached:!!(again&&again.blob)};});
      ok(tag+'본문이 없으면 Dropbox에서 내려받아 이 기기에 저장',dl.size===pdf.length&&dl.type==='application/pdf'&&dl.cached,JSON.stringify(dl));
      // 복사본은 설명서을 가져가지 않는다
      const cp=await p.evaluate(async()=>{await _duplicateReceipt(receipts.find(x=>x.id==='rec_m1'));await loadAll();const c=receipts.find(x=>x.isCopy);return c?{has:!!c.manuals}:null;});
      ok(tag+'영수증 복사본에는 설명서이 따라오지 않음',cp&&cp.has===false,JSON.stringify(cp));
      // 상세 저장이 설명서을 지우지 않는다(저장은 DB의 최신 설명서을 보존)
      await p.evaluate(()=>{selectReceipt('rec_m1');});await p.waitForTimeout(300);
      // 실제 저장 경로: 메모 칸을 고치고 [저장]
      await p.evaluate(async()=>{const r=await dbGet('receipts','rec_m1');r.manuals=[{id:'man_keep',kind:'memo',title:'보존',memo:'x',addedAt:nowISO()}];await dbPut('receipts',r);await loadAll();selectReceipt('rec_m1');await renderDetail();});
      await p.waitForTimeout(300);
      await p.evaluate(()=>{const n=document.getElementById('dNotes');n.removeAttribute('readonly');n.value='메모 수정';n.dispatchEvent(new Event('input',{bubbles:true}));});
      await p.evaluate(async()=>{ // 화면에 떠 있는 r은 낡은 상태 — 그 사이 다른 기기가 설명서을 늘린 상황
        const r=await dbGet('receipts','rec_m1');r.manuals.push({id:'man_new',kind:'memo',title:'새로 생김',memo:'y',addedAt:nowISO()});await dbPut('receipts',r);});
      const saveBtn=p.locator('#detailConfirmBtn:visible, #mobileSaveBtn:visible').first();
      ok(tag+'상세 저장 버튼이 있음(저장 경로 시험)',await saveBtn.count()>0);
      if(await saveBtn.count()){await saveBtn.click();await p.waitForTimeout(700);
        const after=await p.evaluate(async()=>{const r=await dbGet('receipts','rec_m1');return {n:(r.manuals||[]).map(a=>a.id),notes:r.notes};});
        ok(tag+'상세 저장 뒤에도 설명서 유지(그 사이 늘어난 것 포함)',after.n.includes('man_keep')&&after.n.includes('man_new')&&after.notes==='메모 수정',JSON.stringify(after));
      }
      // ── 옛 위치의 설명서를 '설명서/날짜 가게 - 제목.확장자'로 옮김(v6.20): 옮기기만·덮어쓰기/삭제 없음·이미 평평한 것·없는 것은 건드리지 않음
      {
        const yy=d=>d.replace(/-/g,'').slice(2),R='/07_Apps/영수증(RECEIPT-DB)',A=R+'/설명서/2026-12-0x 코스트코 하남점/EDIFICE_687521_KR.pdf',B=R+'/메뉴얼/2026-12-08 코스트코 하남점/b.pdf',C=R+`/설명서/${yy(ym+'-08')}_평평_코스트코 하남점.pdf`,D=R+'/메뉴얼/없는 파일.pdf';
        for(const [k,v] of [[A,'AAA'],[B,'BBB'],[C,'CCC']])fd.files.set(k,Buffer.from(v));
        const before=fd.files.size;
        await p.evaluate(async ([ym,A,B,C,D])=>{
          await dbPut('receipts',{id:'rec_mig',date:ym+'-08',time:'12:00',store:'코스트코 하남점',total:1000,items:[],paidBy:'조상현',participants:[],category:'쇼핑',createdAt:nowISO(),updatedAt:nowISO(),
            manuals:[{id:'mg_a',kind:'file',title:'EDIFICE 조립 설명서',fileName:'EDIFICE_687521_KR.pdf',mime:'application/pdf',size:3,path:A,addedAt:nowISO()},
                     {id:'mg_b',kind:'file',title:'EDIFICE 조립 설명서',fileName:'b.pdf',mime:'application/pdf',size:3,path:B,addedAt:nowISO()},
                     {id:'mg_c',kind:'file',title:'평평',fileName:'c.pdf',mime:'application/pdf',size:3,path:C,addedAt:nowISO()},
                     {id:'mg_d',kind:'file',title:'없음',fileName:'d.pdf',mime:'application/pdf',size:3,path:D,addedAt:nowISO()},
                     {id:'mg_e',kind:'link',title:'링크',url:'https://x.com',addedAt:nowISO()}]});
          await loadAll();},[ym,A,B,C,D]);
        const n1=(await p.evaluate(()=>mnlMigrateFlat())).n;
        const mg=await p.evaluate(async()=>Object.fromEntries((await dbGet('receipts','rec_mig')).manuals.map(a=>[a.id,a.path||''])));
        const D2=`${R}/설명서/${yy(ym+'-08')}_EDIFICE 조립 설명서_코스트코 하남점`;
        ok(tag+'옮기기: 옛 위치 파일 2개를 설명서/ 바로 아래 새 이름으로(같은 이름은 (2))',n1===2&&mg.mg_a===D2+'.pdf'&&mg.mg_b===D2+' (2).pdf',JSON.stringify([n1,mg]));
        ok(tag+'옮기기: 내용 그대로·옛 위치는 비고 새 위치에 있음',fd.files.get(mg.mg_a)+''==='AAA'&&fd.files.get(mg.mg_b)+''==='BBB'&&!fd.files.has(A)&&!fd.files.has(B),[...fd.files.keys()].join(' | '));
        ok(tag+'옮기기: 이미 평평한 것·없는 파일의 경로는 그대로',mg.mg_c===C&&mg.mg_d===D&&fd.files.has(C),JSON.stringify(mg));
        ok(tag+'옮기기: 파일 수 그대로(복사·삭제·덮어쓰기 없음)',fd.files.size===before&&fd.log.deletes===0&&fd.log.overwrites===0&&fd.log.renames.length===2,`${fd.files.size}/${before}/${JSON.stringify(fd.log.renames.length)}`);
        const n2=(await p.evaluate(()=>mnlMigrateFlat())).n;
        ok(tag+'옮기기: 두 번째는 할 일 없음(이미 끝난 것은 다시 안 건드림)',n2===0&&fd.log.renames.length===2,String(n2));
      }
      { // 설명서 창: 옛 위치면 안내 + [지금 옮기기](동기화를 기다리지 않고 결과·실패 사유를 바로 보여 줌)
        const yy=d=>d.replace(/-/g,'').slice(2),R='/07_Apps/영수증(RECEIPT-DB)';
        fd.files.set(R+'/설명서/2026-12-0y 코스트코 하남점/solo.pdf',Buffer.from('SOLO'));
        await p.evaluate(async ([ym,R])=>{const r=await dbGet('receipts','rec_mig');
          r.manuals=[...r.manuals.filter(a=>!['mg_s','mg_x'].includes(a.id)),
            {id:'mg_s',kind:'file',title:'단독 설명서',fileName:'solo.pdf',mime:'application/pdf',size:4,path:R+'/설명서/2026-12-0y 코스트코 하남점/solo.pdf',addedAt:nowISO()},
            {id:'mg_x',kind:'file',title:'없는 설명서',fileName:'x.pdf',mime:'application/pdf',size:4,path:R+'/메뉴얼/없는.pdf',addedAt:nowISO()}];
          await dbPut('receipts',r);await loadAll();},[ym,R]);
        await p.evaluate(()=>mnlSheet('rec_mig',{attId:'mg_s'}));await p.waitForSelector('.mnl-sheet [data-move]');
        ok(tag+'옛 위치 파일의 설명서 창에 안내와 [지금 옮기기]',/옛 폴더에 있어요/.test(await p.locator('.mnl-old').innerText()));
        await p.click('.mnl-sheet [data-move]');await p.waitForTimeout(700);
        const mp=await p.evaluate(async()=>(await dbGet('receipts','rec_mig')).manuals.find(a=>a.id==='mg_s').path);
        ok(tag+'[지금 옮기기]: 설명서/ 바로 아래 새 이름으로 옮기고 경로를 고침',mp===`${R}/설명서/${yy(ym+'-08')}_단독 설명서_코스트코 하남점.pdf`&&fd.files.get(mp)+''==='SOLO'&&!fd.files.has(R+'/설명서/2026-12-0y 코스트코 하남점/solo.pdf'),mp);
        await p.waitForTimeout(300);
        ok(tag+'옮긴 뒤 다시 연 창에는 안내가 없음',await p.locator('.mnl-sheet .mnl-old').count()===0);
        await p.keyboard.press('Escape');await p.waitForTimeout(250);
        await p.evaluate(()=>mnlSheet('rec_mig',{attId:'mg_x'}));await p.waitForSelector('.mnl-sheet [data-move]');
        await p.click('.mnl-sheet [data-move]');await p.waitForTimeout(600);
        ok(tag+'파일이 Dropbox에 없으면 그 사유를 알림으로 보여 주고 경로는 그대로',/찾지 못했어요/.test(await p.locator('.toast-container, #toastContainer, .toast').allInnerTexts().then(a=>a.join(' ')))&&await p.evaluate(async()=>(await dbGet('receipts','rec_mig')).manuals.find(a=>a.id==='mg_x').path)===R+'/메뉴얼/없는.pdf');
        await p.keyboard.press('Escape');await p.waitForTimeout(250);
      }
      { // 기억한 경로에 파일이 없을 때(폴더 이름을 직접 바꾸거나 옮김) 실제 위치를 찾아 옮기고, 열기도 되살린다
        const yy=d=>d.replace(/-/g,'').slice(2),R='/07_Apps/영수증(RECEIPT-DB)';
        const put=(k,v)=>fd.files.set(k,Buffer.from(v));
        put(R+'/설명서/2026-12-0q 위치 가게/loc1.pdf','LOC1');             // L1: 폴더 이름만 메뉴얼→설명서로 바뀜
        put(R+'/설명서/다른 폴더/loc2.pdf','LOC2');                        // L2: 하위 폴더 이름이 달라짐(파일 이름+크기로 찾음)
        put(R+'/설명서/flat3.pdf','LOC3');                                // L3: 이미 설명서/ 바로 아래로 옮겨져 있음
        put(R+'/설명서/보기/loc4.pdf','LOC4');                             // L4: 열기만(경로가 틀림)
        await p.evaluate(async ([ym,R])=>{
          const m=(id,title,file,wrong,size)=>({id,kind:'file',title,fileName:file,mime:'application/pdf',size,path:wrong,addedAt:nowISO()});
          await dbPut('receipts',{id:'rec_loc',date:ym+'-09',time:'09:00',store:'위치 가게',total:1000,items:[],paidBy:'조상현',participants:[],category:'쇼핑',createdAt:nowISO(),updatedAt:nowISO(),
            manuals:[m('lc1','위치1','loc1.pdf',R+'/메뉴얼/2026-12-0q 위치 가게/loc1.pdf',4),m('lc2','위치2','loc2.pdf',R+'/메뉴얼/없는폴더/loc2.pdf',4),m('lc3','위치3','flat3.pdf',R+'/메뉴얼/x/flat3.pdf',4),m('lc4','위치4','loc4.pdf',R+'/메뉴얼/틀림/loc4.pdf',4)]});
          await loadAll();},[ym,R]);
        const before=fd.log.renames.length;
        const rr=await p.evaluate(()=>mnlMigrateFlat({only:'lc1'}));
        const rr2=await p.evaluate(()=>mnlMigrateFlat({only:'lc2'}));
        const rr3=await p.evaluate(()=>mnlMigrateFlat({only:'lc3'}));
        const lp=await p.evaluate(async()=>Object.fromEntries((await dbGet('receipts','rec_loc')).manuals.map(a=>[a.id,a.path])));
        const F=n=>`${R}/설명서/${yy(ym+'-09')}_${n}_위치 가게.pdf`;
        ok(tag+'위치 찾기 L1: 폴더 이름만 바뀐 같은 경로(메뉴얼→설명서)를 찾아 새 이름으로 옮김',rr.n===1&&lp.lc1===F('위치1')&&fd.files.get(lp.lc1)+''==='LOC1'&&!fd.files.has(R+'/설명서/2026-12-0q 위치 가게/loc1.pdf'),JSON.stringify([rr,lp.lc1]));
        ok(tag+'위치 찾기 L2: 하위 폴더 이름이 달라도 파일 이름+크기로 찾아 옮김',rr2.n===1&&lp.lc2===F('위치2')&&fd.files.get(lp.lc2)+''==='LOC2'&&!fd.files.has(R+'/설명서/다른 폴더/loc2.pdf'),JSON.stringify([rr2,lp.lc2]));
        ok(tag+'위치 찾기 L3: 이미 설명서/ 바로 아래면 옮기지 않고 경로만 바로잡음',rr3.n===1&&lp.lc3===R+'/설명서/flat3.pdf'&&fd.files.get(lp.lc3)+''==='LOC3'&&fd.log.renames.length===before+2,JSON.stringify([rr3,lp.lc3,fd.log.renames.length-before]));
        const op=await p.evaluate(async()=>{const r=await dbGet('receipts','rec_loc');const a=r.manuals.find(x=>x.id==='lc4');await dbDel('manuals','lc4');const b=await _mnlBlob(a);return {size:b&&b.size,path:(await dbGet('receipts','rec_loc')).manuals.find(x=>x.id==='lc4').path};});
        ok(tag+'열기도 경로가 틀려도 실제 위치를 찾아 내려받고 경로를 고쳐 둠',op.size===4&&op.path===R+'/설명서/보기/loc4.pdf',JSON.stringify(op));
        ok(tag+'위치 찾기는 읽기만 — 삭제·덮어쓰기 없음',fd.log.deletes===0&&fd.log.overwrites===0);
        // 제목을 고치면(또는 옛 이름 형식이면) 설명서/ 아래 파일 이름이 'YYMMDD_제목_가게'로 바뀐다 — 이름만 바꾸고 덮어쓰기·삭제 없음
        put(R+`/설명서/${ym}-09 위치 가게 - 옛이름.pdf`,'OLDN');
        await p.evaluate(async ([ym,R])=>{const r=await dbGet('receipts','rec_loc');r.manuals.push({id:'lc5',kind:'file',title:'조립설명서(위치 상품)',fileName:'o.pdf',mime:'application/pdf',size:4,path:R+`/설명서/${ym}-09 위치 가게 - 옛이름.pdf`,addedAt:nowISO()});await dbPut('receipts',r);await loadAll();},[ym,R]);
        const rn=await p.evaluate(()=>mnlMigrateFlat({only:'lc5'}));
        const np=await p.evaluate(async()=>(await dbGet('receipts','rec_loc')).manuals.find(a=>a.id==='lc5').path);
        ok(tag+'이름 바꾸기: 옛 이름 형식 → ‘YYMMDD_조립설명서(위치 상품)_위치 가게.pdf’',rn.renamed===1&&rn.n===0&&np===`${R}/설명서/${yy(ym+'-09')}_조립설명서(위치 상품)_위치 가게.pdf`&&fd.files.get(np)+''==='OLDN'&&!fd.files.has(R+`/설명서/${ym}-09 위치 가게 - 옛이름.pdf`),JSON.stringify([rn,np]));
        const rn2=await p.evaluate(()=>mnlMigrateFlat({only:'lc5'}));
        ok(tag+'이름 바꾸기: 이미 맞으면 다시 안 바꿈·삭제/덮어쓰기 없음',rn2.renamed===0&&rn2.n===0&&fd.log.deletes===0&&fd.log.overwrites===0);
        // 제목을 고쳐 저장하면 바로 이름이 따라 바뀜(설명서 창 저장)
        await p.evaluate(()=>mnlSheet('rec_loc',{attId:'lc5'}));await p.waitForSelector('.mnl-sheet form');
        await p.fill('.mnl-sheet [name=title]','사용설명서(새 제목)');await p.click('.mnl-sheet [type=submit]');await p.waitForTimeout(900);
        const np2=await p.evaluate(async()=>(await dbGet('receipts','rec_loc')).manuals.find(a=>a.id==='lc5').path);
        ok(tag+'제목을 고쳐 저장하면 Dropbox 파일 이름도 따라 바뀜',np2===`${R}/설명서/${yy(ym+'-09')}_사용설명서(새 제목)_위치 가게.pdf`&&fd.files.get(np2)+''==='OLDN'&&!fd.files.has(np),np2);
      }
      // 삭제 = 메타 제거 + Dropbox 정리 보관함으로 이동(지우기 호출 없음)
      await p.evaluate(async()=>{ // 파일 줄이 있는 상태로 되돌림
        const r=await dbGet('receipts','rec_m1');const f=await dbAll('manuals');r.manuals=[{id:'man_f1',kind:'file',title:'삭제 시험',fileName:'a.pdf',mime:'application/pdf',size:3,path:'/07_Apps/영수증(RECEIPT-DB)/설명서/시험/삭제 시험.pdf',addedAt:nowISO()}];await dbPut('receipts',r);await dbPut('manuals',{id:'man_f1',blob:new Blob(['abc']),mime:'application/pdf'});await loadAll();selectReceipt('rec_m1');await renderDetail();});
      fd.files.set('/07_Apps/영수증(RECEIPT-DB)/설명서/시험/삭제 시험.pdf',Buffer.from('abc'));
      await p.waitForTimeout(250);
      await p.click('#mnlSec .mnl-row');await p.waitForSelector('.mnl-sheet form');
      await p.click('.mnl-sheet .mnl-del');await p.waitForSelector('.mnl-yes');
      ok(tag+'삭제 확인 창: Dropbox 파일은 정리 보관함으로 옮긴다고 안내',/정리 보관함/.test(await p.locator('.mnl-sheet').innerText()));
      await p.click('.mnl-yes');await p.waitForTimeout(600);
      ok(tag+'삭제: 메타 제거·로컬 본문 제거',await p.evaluate(async()=>{const r=await dbGet('receipts','rec_m1');return !(r.manuals||[]).length&&!(await dbGet('manuals','man_f1'));}));
      ok(tag+'삭제: Dropbox는 지우지 않고 정리 보관함으로 이동',fd.log.deletes===0&&fd.log.moves.length===1&&/정리 보관함/.test(fd.log.moves[0][1])&&!fd.files.has('/07_Apps/영수증(RECEIPT-DB)/설명서/시험/삭제 시험.pdf'),JSON.stringify(fd.log.moves));
      ok(tag+'콘솔 오류 없음',errs.length===0,errs.join(' | '));
      await ctx.close();
    }
  }finally{await browser.close();server.close();}
  if(fails.length){console.error('FAIL: 설명서 검사\n- '+fails.join('\n- '));process.exit(1);}
  console.log('OK: 설명서 — 칸·파일/링크/메모 추가·Dropbox 설명서 폴더(덮어쓰기·삭제 없음)·내려받기·검색·배지·필터 칩·삭제=정리 보관함·DB 업그레이드 (1280·390)');
})();
