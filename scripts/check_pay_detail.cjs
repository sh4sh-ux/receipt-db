#!/usr/bin/env node
// 결제수단 '기타' + 결제 상세(포인트 결제 기록) 검사 — 1280·390
// '결제수단: 포인트(네이버페이 포인트)' 붙여넣기 → 기타 + 상세 읽기 · 결제수단 칸 안 세부 수단(목록: 포인트·상품권·쿠폰·간편결제·직접 입력)·저장 시 paymentDetail·상세 칸 표시/수정/저장·복사 글·검색 단가(포인트 행 없이 쿠폰 반영).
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
      await p.evaluate(()=>{switchTab('input');});await p.waitForTimeout(300);
      await p.evaluate(t=>{const ta=document.getElementById('pasteTa');ta.value=t;ta.dispatchEvent(new Event('input',{bubbles:true}));},T);await p.waitForTimeout(500);
      const ad=await p.evaluate(()=>{const kv=document.getElementById('payMethod').closest('.kv-pm'),sub=kv.querySelector('.pm-sub'),tx=kv.querySelector('.pm-sub-txt'),ss=kv.querySelector('.pm-sub-sel');return {pm:document.getElementById('payMethod').value,on:kv.classList.contains('pm-on'),subVis:sub.getClientRects().length>0,txVis:tx.getClientRects().length>0,txv:tx.value,ssv:ss.value};});
      ok(tag+'추가 화면: 결제수단 기타·칸 안 오른쪽(폰은 아래)에 세부 수단=직접 입력 "네이버페이 포인트"',ad.pm==='other'&&ad.on&&ad.subVis&&ad.txVis&&ad.txv==='네이버페이 포인트'&&ad.ssv==='__custom',JSON.stringify(ad));
      // 위치: 칸이 좁아 PC·폰 모두 '기타' 아래 한 줄, 칸 밖으로 안 나감
      const pos=await p.evaluate(()=>{const kv=document.getElementById('payMethod').closest('.kv-pm'),m=kv.querySelector('select.pm-main').getBoundingClientRect(),sb=kv.querySelector('.pm-sub').getBoundingClientRect(),k=kv.getBoundingClientRect(),tx=kv.querySelector('.pm-sub-txt').getBoundingClientRect();return {below:sb.top>=m.bottom-1,inside:sb.left>=k.left&&sb.right<=k.right+1&&sb.bottom<=k.bottom+1,txW:Math.round(tx.width)};});
      ok(tag+'세부 수단이 결제수단 아래·칸 안·입력칸 폭 충분',pos.below&&pos.inside&&pos.txW>=100,JSON.stringify(pos));
      // 세부 수단 목록 열기(칸 오른쪽을 누름) → 5개 선택지·제목 '세부 수단 선택'
      await p.evaluate(()=>{const b=document.querySelector('#payMethod').closest('.kv-pm').querySelector('.pm-sub-btn');b.click();});await p.waitForTimeout(200);
      const pop=await p.evaluate(()=>{const pp=document.querySelector('.kvs-pop');return pp?{t:pp.querySelector('.kvs-title').textContent,o:[...pp.querySelectorAll('.kvs-opt')].map(x=>x.textContent.trim())}:null;});
      ok(tag+'세부 수단 목록: 선택 안 함·포인트·상품권·쿠폰·간편결제·직접 입력',!!pop&&pop.t==='세부 수단 선택'&&pop.o.join('|')==='선택 안 함|포인트|상품권·쿠폰|간편결제 (페이·머니)|직접 입력…',JSON.stringify(pop));
      await p.evaluate(()=>{[...document.querySelectorAll('.kvs-pop .kvs-opt')].find(x=>x.textContent.trim()==='포인트').click();});await p.waitForTimeout(200);
      const pt=await p.evaluate(()=>{const kv=document.getElementById('payMethod').closest('.kv-pm');return {txv:kv.querySelector('.pm-sub-txt').value,ssv:kv.querySelector('.pm-sub-sel').value,txHidden:kv.querySelector('.pm-sub-txt').hidden,shown:kv.querySelector('.pm-sub-sel').selectedOptions[0].textContent};});
      ok(tag+'목록에서 포인트 고르면 값 "포인트"·입력칸은 숨김',pt.txv==='포인트'&&pt.ssv==='pt'&&pt.txHidden&&pt.shown==='포인트',JSON.stringify(pt));
      await p.evaluate(()=>{const s=document.getElementById('payMethod');s.value='card';s.dispatchEvent(new Event('change',{bubbles:true}));});
      ok(tag+'추가 화면: 카드로 바꾸면 세부 수단 숨김',await p.evaluate(()=>{const kv=document.getElementById('payMethod').closest('.kv-pm');return kv.querySelector('.pm-sub').hidden&&!kv.classList.contains('pm-on');}));
      await p.evaluate(()=>{const s=document.getElementById('payMethod');s.value='other';s.dispatchEvent(new Event('change',{bubbles:true}));const kv=s.closest('.kv-pm'),ss=kv.querySelector('.pm-sub-sel');ss.value='__custom';ss.dispatchEvent(new Event('change',{bubbles:true}));const tx=kv.querySelector('.pm-sub-txt');tx.value='네이버페이 포인트';tx.dispatchEvent(new Event('input',{bubbles:true}));});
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
        const dt=await p.evaluate(()=>{const kv=document.querySelector('#detailBody .kv-pm'),tx=kv.querySelector('.pm-sub-txt');return {on:kv.classList.contains('pm-on'),vis:kv.querySelector('.pm-sub').getClientRects().length>0,val:tx.value,txVis:tx.getClientRects().length>0,ss:kv.querySelector('.pm-sub-sel').value};});
        ok(tag+'상세: 결제수단 칸 안에 세부 수단(직접 입력 값 "네이버페이 포인트")',dt.on&&dt.vis&&dt.val==='네이버페이 포인트'&&dt.txVis&&dt.ss==='__custom',JSON.stringify(dt));
        await p.evaluate(()=>{const kv=document.querySelector('#detailBody .kv-pm'),ss=kv.querySelector('.pm-sub-sel');ss.value='gift';ss.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(150);
        const dirty=await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='저장'&&x.getClientRects().length);return b?!b.disabled:null;});
        ok(tag+'상세: 세부 수단을 바꾸면 저장 가능(변경 감지)',dirty!==false,String(dirty));
        await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='저장'&&x.getClientRects().length);b&&b.click();});await p.waitForTimeout(700);
        const rd=await p.evaluate(async id=>(await dbGet('receipts',id)).paymentDetail,rec.id);
        ok(tag+'상세: 세부 수단을 상품권·쿠폰으로 바꿔 저장',rd==='상품권·쿠폰',String(rd));
        const cp=await p.evaluate(id=>_receiptCopyText(receipts.find(r=>r.id===id)),rec.id);
        ok(tag+'내용 복사: 결제수단: 기타(상품권·쿠폰)',/결제수단: 기타\(상품권·쿠폰\)/.test(cp),cp.split('\n')[4]);
        const sc=await p.evaluate(id=>{const r=receipts.find(x=>x.id===id);const n=_netItemAmounts(r);return n.rows.map(x=>x.net);},rec.id);
        ok(tag+'검색 단가: 스크럽 워시 할인 반영 18,900(포인트 행 없음)',sc[0]===18900,JSON.stringify(sc));
      }
      ok(tag+'콘솔 오류 없음',errs.length===0,errs.slice(0,2).join(' | '));
      await ctx.close();
    }
  }finally{await browser.close();server.close();}
  if(fails.length){console.log('FAIL:\n - '+fails.join('\n - '));process.exit(1);}
  console.log('OK: 결제수단 기타 + 세부 수단 — 파서·추가 화면(칸 안 세부 수단)·저장·상세·복사 글·검색 단가 (1280·390)');
})();
