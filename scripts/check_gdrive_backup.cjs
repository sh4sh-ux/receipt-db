// Google Drive 백업 검사 — 가짜 Google 로그인·Drive(appDataFolder, resumable 업로드)로 연결→백업→재백업(같은 파일)→지우고 복원→토큰 만료 재발급→해제
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..');
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(ROOT,p.replace(/^\/receipt-db/,''));
  fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end();}const ext=path.extname(f);r.writeHead(200,{'Content-Type':{'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'}[ext]||'application/octet-stream'});r.end(d);});}).listen(8765);
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const out={};
  for(const w of [1280,390]){
    const ctx=await b.newContext({viewport:{width:w,height:w>800?820:844},serviceWorkers:'block'});
    const pg=await ctx.newPage();const errs=[];
    pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
    pg.on('dialog',d=>d.accept());
    const drive={files:{},nextId:1};let tokenReq=0,uploads=0,maxBody=0;
    await pg.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',body:`window.google={accounts:{oauth2:{initTokenClient(o){return{requestAccessToken(p){window.__gbxPrompt=p.prompt;setTimeout(()=>o.callback({access_token:'tok',expires_in:3600}),10);}}},revoke(t,cb){cb&&cb();}}}};`}));
    await pg.route('https://www.googleapis.com/**',async r=>{
      const u=new URL(r.request().url()),m=r.request().method();
      if(r.request().headers()['authorization']!=='Bearer tok'&&!u.pathname.startsWith('/session'))return r.fulfill({status:401,body:'{}'});
      if(u.pathname==='/drive/v3/files'&&m==='GET'){const name=/name='([^']+)'/.exec(decodeURIComponent(u.searchParams.get('q')))[1];
        if(u.searchParams.get('spaces')!=='appDataFolder')return r.fulfill({status:400});
        const f=Object.values(drive.files).filter(x=>x.name===name);return r.fulfill({contentType:'application/json',body:JSON.stringify({files:f.map(x=>({id:x.id,name:x.name}))})});}
      if(u.pathname.startsWith('/upload/drive/v3/files')&&u.searchParams.get('uploadType')==='resumable'){
        let id=u.pathname.split('/')[5];const meta=JSON.parse(r.request().postData()||'{}');
        if(!id){id='f'+drive.nextId++;drive.files[id]={id,name:meta.name,parents:meta.parents,body:''};}
        return r.fulfill({status:200,headers:{Location:'https://www.googleapis.com/session/'+id,'Access-Control-Expose-Headers':'Location'},body:''});}
      if(u.pathname.startsWith('/session/')&&m==='PUT'){const id=u.pathname.split('/')[2];const body=r.request().postData();drive.files[id].body=body;uploads++;maxBody=Math.max(maxBody,body.length);return r.fulfill({contentType:'application/json',body:JSON.stringify({id})});}
      if(u.pathname.startsWith('/drive/v3/files/')&&u.searchParams.get('alt')==='media'){const id=u.pathname.split('/')[4];return r.fulfill({contentType:'application/json',body:drive.files[id].body});}
      r.fulfill({status:404});
    });
    await pg.goto('http://localhost:8765/receipt-db/');await pg.waitForTimeout(1200);
    await pg.evaluate(async()=>{for(let i=0;i<3;i++)await dbPut('receipts',{id:'rec_20261201_00'+i+'_t',date:'2026-12-01',store:'테스트가게'+i,category:'외식',paymentMethod:'card',total:1000*(i+1),items:[],createdAt:nowISO(),updatedAt:nowISO()});await loadAll();});
    await pg.evaluate(()=>switchTab('settings'));await pg.waitForTimeout(400);
    const card=pg.locator('#gbxCard');await card.scrollIntoViewIfNeeded();
    const r={};
    r.offVisible=await pg.locator('#gbxConnectBtn').isVisible();
    await pg.screenshot({path:`/tmp/gbx_off_${w}.png`,clip:await card.boundingBox().then(bb=>({x:0,y:Math.max(0,bb.y-20),width:w,height:Math.min(400,bb.height+40)}))});
    await pg.click('#gbxConnectBtn');await pg.waitForTimeout(1200);
    r.prompt=await pg.evaluate(()=>window.__gbxPrompt);
    r.onVisible=await pg.locator('#gbxBackupBtn').isVisible();r.status=await pg.locator('#gbxStatus').textContent();
    const f=Object.values(drive.files);r.files=f.map(x=>[x.name,x.parents&&x.parents[0]]);
    r.uploadedReceipts=f[0]&&JSON.parse(f[0].body).receipts.length;
    await pg.screenshot({path:`/tmp/gbx_on_${w}.png`,clip:await card.boundingBox().then(bb=>({x:0,y:Math.max(0,bb.y-20),width:w,height:Math.min(400,bb.height+40)}))});
    // second backup should PATCH same file
    await pg.click('#gbxBackupBtn');await pg.waitForTimeout(800);r.fileCountAfter2=Object.keys(drive.files).length;r.uploads=uploads;
    // wipe and restore
    await pg.evaluate(async()=>{await dbClear('receipts');await loadAll();});
    r.afterWipe=await pg.evaluate(()=>receipts.length);
    await pg.click('#gbxRestoreBtn');await pg.waitForTimeout(1200);
    r.afterRestore=await pg.evaluate(()=>receipts.length);
    // token expiry path: clear token -> restore requests token without consent prompt
    await pg.evaluate(()=>{localStorage.removeItem('gbx_token');window.__gbxPrompt=null;});
    await pg.click('#gbxBackupBtn');await pg.waitForTimeout(900);r.reprompt=await pg.evaluate(()=>window.__gbxPrompt);
    await pg.click('#gbxDisconnectBtn');await pg.waitForTimeout(300);
    r.afterDisconnectOff=await pg.locator('#gbxConnectBtn').isVisible();r.lsLeft=await pg.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('gbx_')));
    r.errors=errs;out[w]=r;await ctx.close();
  }
  console.log(JSON.stringify(out,null,1));
  let bad=0;for(const [w,r] of Object.entries(out)){const ok=r.offVisible&&r.prompt==='consent'&&r.onVisible&&r.files.length===1&&r.files[0][0]==='receipt-db-backup.json'&&r.files[0][1]==='appDataFolder'&&r.uploadedReceipts===3&&r.fileCountAfter2===1&&r.afterWipe===0&&r.afterRestore===3&&r.reprompt===''&&r.afterDisconnectOff&&!r.lsLeft.length&&!r.errors.length;console.log(w,ok?'OK':'FAIL');if(!ok)bad++;}
  if(bad)process.exitCode=1;await b.close();srv.close();
})().catch(e=>{console.error(e);process.exit(1);});
