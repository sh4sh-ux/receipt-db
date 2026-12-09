#!/usr/bin/env node
// 설명서 파일 경로 갱신 × Dropbox 동기화 순서 검사 — 가짜 기기 A·B·C(실데이터 없음)
// A의 다운로드가 늦어지는 동안 B가 매장명을 고치고 보증 메모를 더한다. A가 그 사이 설명서 파일을 옮겨도
// (경로만 바뀐 작업은 영수증 수정 시각을 올리지 않으므로) 최종적으로 B의 두 수정이 모두 남고, 새 기기 C에서도 옮긴 PDF가 열려야 한다.
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),port=4185;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{const pn=decodeURIComponent(new URL(req.url,'http://x').pathname);const file=path.resolve(root,pn==='/'?'index.html':'.'+pn);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(d);});});
const fails=[];const ok=(n,c,x)=>{if(!c)fails.push(n+(x?` (${x})`:''));};
const R='/07_Apps/영수증(RECEIPT-DB)';

function fakeDropbox(){
  const files=new Map(),log={renames:[],deletes:0,overwrites:0};
  let sync=null,rev=0,holdDownload=null;       // holdDownload: 이 Promise가 풀릴 때까지 sync.json 내려받기를 붙잡는다(A만)
  const hdr=r=>JSON.parse(r.headers()['dropbox-api-arg']||'{}');
  const mk=(who)=>async route=>{
    const rq=route.request(),u=rq.url();
    const json=(o,s=200)=>route.fulfill({status:s,contentType:'application/json',body:JSON.stringify(o)});
    if(/files\/upload$/.test(u)){
      const a=hdr(rq);
      if(a.path===R+'/receipt-db_sync.json'){
        if(process.env.DBG)console.log('UP',who,JSON.stringify(a.mode),'rev',rev);
        if(sync!==null&&!(a.mode&&a.mode['.tag']==='update'&&a.mode.update===String(rev)))return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error_summary:'path/conflict/file/..'})});
        sync=rq.postData();rev++;return json({path_display:a.path,rev:String(rev)});
      }
      if(a.mode&&a.mode!=='add')log.overwrites++;
      if(files.has(a.path))return route.fulfill({status:409,body:'path/conflict'});
      files.set(a.path,rq.postDataBuffer());return json({path_display:a.path});
    }
    if(/files\/download$/.test(u)){
      const a=hdr(rq);
      if(a.path===R+'/receipt-db_sync.json'){
        if(who==='A'&&holdDownload)await holdDownload;               // 다운로드가 늦어진다 — 풀린 뒤의 서버 내용을 돌려준다
        if(sync===null)return route.fulfill({status:409,body:'path/not_found'});
        return route.fulfill({status:200,contentType:'application/octet-stream',headers:{'dropbox-api-result':JSON.stringify({rev:String(rev)}),'access-control-allow-origin':'*','access-control-expose-headers':'dropbox-api-result'},body:sync});
      }
      const b=files.get(a.path);if(!b)return route.fulfill({status:409,body:'path/not_found'});return route.fulfill({status:200,contentType:'application/octet-stream',body:b});
    }
    if(/files\/move_v2$/.test(u)){
      const j=JSON.parse(rq.postData()||'{}');const b=files.get(j.from_path);if(!b)return json({error_summary:'from_lookup/not_found/'},409);
      if(files.has(j.to_path))return json({error_summary:'to/conflict/file/..'},409);
      files.delete(j.from_path);files.set(j.to_path,b);log.renames.push([j.from_path,j.to_path]);return json({metadata:{}});
    }
    if(/files\/(delete|permanently_delete)/.test(u)){log.deletes++;return json({});}
    if(/files\/get_metadata$/.test(u)){const j=JSON.parse(rq.postData()||'{}');const b=files.get(j.path);if(b)return json({'.tag':'file',path_display:j.path,size:b.length});return json({error_summary:'path/not_found/'},409);}
    if(/files\/list_folder$/.test(u))return json({error_summary:'path/not_found/'},409);
    if(/create_folder_v2$/.test(u))return json({metadata:{}});
    return json({error_summary:'not_found/'},409);
  };
  return {files,log,mk,hold:p=>{holdDownload=p;},getSync:()=>sync&&JSON.parse(sync)};
}

(async()=>{
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(port,'127.0.0.1',res);});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const fd=fakeDropbox(),errs=[];
  const open=async who=>{
    const ctx=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
    await ctx.route(/dropboxapi\.com/,fd.mk(who));
    const p=await ctx.newPage();p.on('console',m=>{if(process.env.DBG)console.log(who,m.text());});p.on('pageerror',e=>errs.push(who+':'+e));
    await p.addInitScript(()=>{localStorage.setItem('dbx_access_token','t');localStorage.setItem('dbx_expires_at',String(Date.now()+36e5));localStorage.setItem('dbx_migrated_07apps','1');});
    await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>typeof mnlList==='function'&&typeof dbxSyncNow==='function'&&typeof dbPut==='function');
    await p.waitForTimeout(400);
    await p.evaluate(()=>{window.open=()=>({location:{},close(){}});});
    return {ctx,p};
  };
  try{
    const A=await open('A'),B=await open('B'),C=await open('C');
    await B.p.evaluate(()=>{mnlMigrateFlat=async()=>({n:0,renamed:0,notFound:[],errors:[],busy:false});});   // B는 파일을 옮기지 않는 기기(옮기는 쪽은 A)
    await C.p.evaluate(()=>{mnlMigrateFlat=async()=>({n:0,renamed:0,notFound:[],errors:[],busy:false});});
    const OLD=R+'/설명서/261207 원래 가게/옛 이름.pdf',PDF='%PDF-1.4 FAKE-MANUAL-BYTES';
    fd.files.set(OLD,Buffer.from(PDF));
    // 1) A: 영수증 + 설명서(옛 위치) → 올리기, B가 받아 오기
    await A.p.evaluate(async({OLD})=>{
      const t='2026-12-01T00:00:00.000Z';
      await dbPut('receipts',{id:'rec_s1',date:'2026-12-07',time:'12:00',store:'원래 가게',total:1000,items:[],paidBy:'나',participants:[],category:'쇼핑',notes:'',createdAt:t,updatedAt:t,
        manuals:[{id:'mnl_1',kind:'file',title:'조립설명서',fileName:'옛 이름.pdf',mime:'application/pdf',size:26,path:OLD,addedAt:t}]});
      await loadAll();
    },{OLD});
    await A.p.evaluate(()=>{window._mnlReal=mnlMigrateFlat;mnlMigrateFlat=async()=>({n:0,renamed:0,notFound:[],errors:[],busy:false});});   // 처음 올릴 땐 A가 파일을 옮기지 않게
    await A.p.evaluate(()=>dbxSyncNow(true,true));await A.p.waitForTimeout(300);
    await A.p.evaluate(()=>{mnlMigrateFlat=window._mnlReal;});
    ok('A가 올린 뒤 서버에 영수증이 있다',!!(fd.getSync()||{receipts:[]}).receipts.find(r=>r.id==='rec_s1'));
    await B.p.evaluate(()=>dbxSyncNow(true,false));await B.p.waitForTimeout(300);
    ok('B가 받아 왔다',await B.p.evaluate(async()=>!!(await dbGet('receipts','rec_s1'))));
    // 2) A의 다운로드를 붙잡고 → B가 매장명·메모를 고쳐 올림 → A가 그 사이 설명서를 옮김 → 다운로드 풀림
    let release;fd.hold(new Promise(r=>{release=r;}));
    const aSync=A.p.evaluate(()=>dbxSyncNow(true,true));
    await A.p.waitForTimeout(200);
    await B.p.evaluate(async()=>{const r=await dbGet('receipts','rec_s1');r.store='새 가게';r.notes='보증 1년(영수증 지참)';r.updatedAt=nowISO();await dbPut('receipts',r);await loadAll();});
    await B.p.evaluate(()=>dbxSyncNow(true,true));await B.p.waitForTimeout(300);
    ok('B의 매장명·메모가 서버에 올라갔다',(()=>{const r=fd.getSync().receipts.find(x=>x.id==='rec_s1');return r.store==='새 가게'&&r.notes==='보증 1년(영수증 지참)';})());
    await new Promise(r=>setTimeout(r,50));                       // B의 수정 시각 < A의 이동 시각이 되도록
    const mig=await A.p.evaluate(()=>mnlMigrateFlat({only:'mnl_1'}));  // A: 동기화(다운로드 대기) 중에 파일 이동 — 옛 위치 → 설명서/ 바로 아래
    const aRec=await A.p.evaluate(async()=>await dbGet('receipts','rec_s1'));
    ok('A가 동기화 중에 파일을 옮겼다',mig.n===1&&fd.log.renames.length===1,JSON.stringify([mig,fd.log.renames]));
    ok('경로만 바뀐 작업은 영수증 수정 시각을 올리지 않는다',aRec.updatedAt==='2026-12-01T00:00:00.000Z',aRec.updatedAt);
    ok('옮긴 경로에 pathAt이 기록된다',!!aRec.manuals[0].pathAt&&/설명서\/261207_조립설명서_원래 가게\.pdf$/.test(aRec.manuals[0].path),aRec.manuals[0].path);
    release();await aSync;await A.p.waitForTimeout(400);
    // 3) A에서: B의 매장명·메모 + A가 옮긴 경로가 모두 남았다
    const a1=await A.p.evaluate(async()=>await dbGet('receipts','rec_s1'));
    ok('A: B의 매장명이 남았다(머지에서 지지 않음)',a1.store==='새 가게',a1.store);
    ok('A: B의 보증 메모가 남았다',a1.notes==='보증 1년(영수증 지참)',a1.notes);
    ok('A: 옮긴 경로가 옛 경로로 되돌아가지 않았다',!/옛 폴더|261207 원래 가게/.test(a1.manuals[0].path),a1.manuals[0].path);
    // 4) 이름이 새 매장명으로 한 번 더 바뀌고(A 동기화) → 서버에 반영
    await A.p.evaluate(()=>dbxSyncNow(true,true));await A.p.waitForTimeout(500);
    const srv=fd.getSync().receipts.find(x=>x.id==='rec_s1');
    ok('서버: 매장명·메모·새 경로가 함께 있다',srv.store==='새 가게'&&srv.notes==='보증 1년(영수증 지참)'&&/261207_조립설명서_새 가게\.pdf$/.test(srv.manuals[0].path),JSON.stringify([srv.store,srv.notes,srv.manuals[0].path]));
    ok('Dropbox 파일은 지우거나 덮어쓰지 않고 이름·위치만 바뀌었다(파일 1개)',fd.log.deletes===0&&fd.log.overwrites===0&&fd.files.size===1&&fd.files.has(srv.manuals[0].path),[...fd.files.keys()].join(','));
    // 5) B가 다시 동기화 → 같은 경로
    await B.p.evaluate(()=>dbxSyncNow(true,true));await B.p.waitForTimeout(400);
    const b1=await B.p.evaluate(async()=>await dbGet('receipts','rec_s1'));
    ok('B: 매장명·메모 유지 + 새 경로를 받았다',b1.store==='새 가게'&&b1.notes==='보증 1년(영수증 지참)'&&b1.manuals[0].path===srv.manuals[0].path,JSON.stringify([b1.store,b1.manuals[0].path]));
    // 6) 새 기기 C: 받아서 PDF 열기
    await C.p.evaluate(()=>dbxSyncNow(true,false));await C.p.waitForTimeout(400);
    const c1=await C.p.evaluate(async()=>{const r=await dbGet('receipts','rec_s1');const a=r.manuals[0];const b=await _mnlBlob(a);return {store:r.store,notes:r.notes,path:a.path,size:b?b.size:-1,txt:b?await b.text():''};});
    ok('C(새 기기): 이름이 바뀐 PDF가 열린다',c1.store==='새 가게'&&c1.size===PDF.length&&c1.txt===PDF&&/261207_조립설명서_새 가게\.pdf$/.test(c1.path),JSON.stringify(c1));
    // 7) mnlMergePaths 순서 무관성: 로컬 X(t1) ← 원격 X(t3) 병합 후, 늦게 온 Y(t2)가 와도 X(t3)가 남는다
    const mp=await A.p.evaluate(()=>{
      const m=(p,t)=>[{id:'q',kind:'file',path:p,pathAt:t}];
      const r1=mnlMergePaths(m('/X.pdf','t1'),m('/X.pdf','t3'));
      const r2=mnlMergePaths(r1.list,m('/Y.pdf','t2'));
      const r3=mnlMergePaths(m('/X.pdf','t3'),m('/X.pdf','t1'));
      return {r1:[r1.list[0].path,r1.list[0].pathAt,r1.changed],r2:[r2.list[0].path,r2.list[0].pathAt,r2.changed],r3:[r3.list[0].pathAt,r3.changed]};
    });
    ok('같은 경로라도 더 새 pathAt이면 시각을 받고 changed=true',JSON.stringify(mp.r1)==='["/X.pdf","t3",true]',JSON.stringify(mp.r1));
    ok('늦게 온 Y(t2)는 X(t3)를 되돌리지 못함',JSON.stringify(mp.r2)==='["/X.pdf","t3",false]',JSON.stringify(mp.r2));
    ok('더 옛 시각은 무시(changed=false)',JSON.stringify(mp.r3)==='["t3",false]',JSON.stringify(mp.r3));
    ok('콘솔 오류 없음',errs.length===0,errs.join('|'));
    await A.ctx.close();await B.ctx.close();await C.ctx.close();
  }finally{await browser.close();server.close();}
  if(fails.length){console.log('FAIL\n- '+fails.join('\n- '));process.exit(1);}
  console.log('OK check_manual_sync');
})();
