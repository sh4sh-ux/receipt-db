#!/usr/bin/env node
// 결제수단 '기타' + 결제 상세(포인트 결제 기록) 검사 — 1280·390
// '결제수단: 포인트(네이버페이 포인트)' 붙여넣기 → 기타 + 상세 읽기·추가 화면 보조 글·저장 시 paymentDetail·상세 칸 표시/수정/저장·복사 글·검색 단가(포인트 행 없이 쿠폰 반영).
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),port=4186;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{const pn=decodeURIComponent(new URL(req.url,'http://x').pathname);const file=path.resolve(root,pn==='/'?'index.html':'.'+pn);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(d);});});
const fails=[];const ok=(n,c,x)=>{if(!c)fails.push(n+(x?` (${x})`:''));};
const T=`매장명: 애경본사직영몰
일자: 2026.12.10
시간: 15:44
총액: 18,900원
결제수단: 포인트(네이버페이 포인트)
판매처: 네이버 스마트스토어

품목명 | 수량 | 단가 | 금액

럽센트 퍼퓸 스크럽 워시 나이트블루밍 500ml | 2 | 23,100 | 46,200
쿠폰 할인 스크럽 워시 | 1 | -27,300 | -27,300
럽센트 바디워시 100ml | 1 | 0 | 0`;
(async()=>{
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(port,'127.0.0.1',res);});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    for(const [w,h] of [[1280,900],[390,900]]){
      const tag=`[${w}] `;
      const ctx=await browser.newContext({viewport:{width:w,height:h},serviceWorkers:'block'});
      const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));
      await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>typeof parseReceiptText==='function'&&typeof dbGet==='function'&&typeof _netItemAmounts==='function');await p.waitForTimeout(500);
      const pr=await p.evaluate(t=>{const o=parseReceiptText(t);return {pm:o.payMethod,pd:o.payDetail,total:o.total,pm2:parseReceiptText(t.replace('포인트(네이버페이 포인트)','카드')).payDetail||'',pm3:parseReceiptText(t.replace('포인트(네이버페이 포인트)','기타')).payDetail||'',pm4:parseReceiptText(t.replace('포인트(네이버페이 포인트)','포인트')).payDetail};},T);
      ok(tag+'파서: 포인트(이름) → 기타 + 상세 "네이버페이 포인트"·총액 18,900',pr.pm==='other'&&pr.pd==='네이버페이 포인트'&&pr.total===18900,JSON.stringify(pr));
      ok(tag+'파서: 카드/기타만 적으면 상세 없음, 괄호 없는 포인트는 그 글자',pr.pm2===''&&pr.pm3===''&&pr.pm4==='포인트',JSON.stringify(pr));
      // 추가 화면: 붙여넣기 → 결제수단 기타·보조 글 → 저장
      await p.evaluate(()=>{switchTab('add');});await p.waitForTimeout(300);
      await p.evaluate(t=>{const ta=document.getElementById('pasteTa');ta.value=t;ta.dispatchEvent(new Event('input',{bubbles:true}));},T);await p.waitForTimeout(500);
      const ad=await p.evaluate(()=>({pm:document.getElementById('payMethod').value,sub:document.getElementById('addPaySub').textContent,subVis:!document.getElementById('addPaySub').hidden}));
      ok(tag+'추가 화면: 결제수단 기타·아래에 네이버페이 포인트',ad.pm==='other'&&ad.sub==='네이버페이 포인트'&&ad.subVis,JSON.stringify(ad));
      await p.evaluate(()=>{const s=document.getElementById('payMethod');s.value='card';s.dispatchEvent(new Event('change',{bubbles:true}));});
      ok(tag+'추가 화면: 카드로 바꾸면 보조 글 숨김',await p.evaluate(()=>document.getElementById('addPaySub').hidden));
      await p.evaluate(()=>{const s=document.getElementById('payMethod');s.value='other';s.dispatchEvent(new Event('change',{bubbles:true}));});
      await p.evaluate(()=>{window.confirm=()=>true;});
      const before=await p.evaluate(()=>receipts.length);
      await p.evaluate(()=>{const b=document.getElementById('saveBtn')||document.querySelector('#viewInput [data-save], .primary-btn');b&&b.click();});await p.waitForTimeout(900);
      let rec=await p.evaluate(async()=>{const all=await dbAll('receipts');return all.find(r=>r.store==='애경본사직영몰')||null;});
      if(!rec){ // 저장 버튼 id를 못 찾았을 때 대비 — 저장 함수를 직접
        await p.evaluate(()=>{if(typeof saveReceipt==='function')return saveReceipt();});await p.waitForTimeout(900);
        rec=await p.evaluate(async()=>{const all=await dbAll('receipts');return all.find(r=>r.store==='애경본사직영몰')||null;});
      }
      ok(tag+'저장: 총액 18,900·결제수단 기타·결제 상세 저장',!!rec&&rec.total===18900&&rec.paymentMethod==='other'&&rec.paymentDetail==='네이버페이 포인트',JSON.stringify(rec&&{t:rec.total,m:rec.paymentMethod,d:rec.paymentDetail}));
      if(rec){
        await p.evaluate(async id=>{await loadAll();selectedId=id;switchTab('list');await renderDetail();},rec.id);await p.waitForTimeout(500);
        const dt=await p.evaluate(()=>{const kv=document.getElementById('dPayDetKv'),i=kv&&kv.querySelector('input');return {vis:!!kv&&kv.getClientRects().length>0,val:i?i.value:null};});
        ok(tag+'상세: 결제 상세 칸이 보이고 값 표시',dt.vis&&dt.val==='네이버페이 포인트',JSON.stringify(dt));
        await p.evaluate(()=>{const i=document.querySelector('#dPayDetKv input');i.value='네이버페이 머니';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));});
        await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='저장'&&x.getClientRects().length);b&&b.click();});await p.waitForTimeout(700);
        const rd=await p.evaluate(async id=>(await dbGet('receipts',id)).paymentDetail,rec.id);
        ok(tag+'상세: 결제 상세 수정 후 저장',rd==='네이버페이 머니',String(rd));
        const cp=await p.evaluate(id=>_receiptCopyText(receipts.find(r=>r.id===id)),rec.id);
        ok(tag+'내용 복사: 결제수단: 기타(네이버페이 머니)',/결제수단: 기타\(네이버페이 머니\)/.test(cp),cp.split('\n')[4]);
        const sc=await p.evaluate(id=>{const r=receipts.find(x=>x.id===id);const n=_netItemAmounts(r);return n.rows.map(x=>x.net);},rec.id);
        ok(tag+'검색 단가: 스크럽 워시 할인 반영 18,900(포인트 행 없음)',sc[0]===18900,JSON.stringify(sc));
      }
      ok(tag+'콘솔 오류 없음',errs.length===0,errs.slice(0,2).join(' | '));
      await ctx.close();
    }
  }finally{await browser.close();server.close();}
  if(fails.length){console.log('FAIL:\n - '+fails.join('\n - '));process.exit(1);}
  console.log('OK: 결제 상세(기타 + 포인트 이름) — 파서·추가 화면·저장·상세 칸·복사 글·검색 단가 (1280·390)');
})();
