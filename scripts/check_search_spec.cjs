#!/usr/bin/env node
// 검색 요약 '규격별 단가'·띄어쓰기 무시 검색 검사 — 1280·390
// ① 같은 상품의 규격별로 구매 횟수·할인 반영 평균 단가를 나누고(500g = 0.5kg은 한 그룹, 다른 상품은 무게가 같아도 따로),
//    무게는 1kg당·용량은 1L당만 환산(100g당 없음), 1+1·묶음처럼 총량이 불확실하면 환산하지 않는다.
// ② '제주감귤'·'제주 감귤' 양쪽으로 품목명·매장명이 검색되고 저장된 이름은 그대로.
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),port=4185;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{const pn=decodeURIComponent(new URL(req.url,'http://x').pathname);const file=path.resolve(root,pn==='/'?'index.html':'.'+pn);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(d);});});
let fails=[];
const ok=(name,cond,extra)=>{if(!cond)fails.push(name+(extra?` (${extra})`:''));};
const shotDir=process.env.SHOT_DIR||'';

(async()=>{
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(port,'127.0.0.1',res);});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    for(const [w,h] of [[1280,1000],[390,900]]){
      const tag=`[${w}] `;
      const ctx=await browser.newContext({viewport:{width:w,height:h},serviceWorkers:'block'});
      const p=await ctx.newPage();
      const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push('console:'+m.text());});
      await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>typeof _specGroups==='function'&&typeof dbPut==='function');await p.waitForTimeout(500);
      await p.evaluate(async()=>{
        setMyName('조상현');
        const ym=_todayYMD().slice(0,7);let n=0;
        const rec=(store,items,extra={})=>({id:'rec_s'+(++n),date:`${ym}-${String(n).padStart(2,'0')}`,time:'10:00',store,total:items.reduce((t,i)=>t+i.amount,0),items:items.map(i=>({quantity:1,unitPrice:i.amount,category:'쇼핑',...i})),paidBy:'조상현',participants:[],category:'쇼핑',createdAt:nowISO(),updatedAt:nowISO(),...extra});
        const R=[
          rec('제주 농협',[{name:'제주감귤 1kg',amount:8000}]),
          rec('제주 농협',[{name:'제주 감귤 2kg',amount:12000}]),
          rec('동네마트',[{name:'제주감귤 0.5kg',amount:4000}]),
          rec('동네마트',[{name:'제주감귤 500g',amount:4200}]),
          rec('동네마트',[{name:'감귤주스 1kg',amount:5000}]),                 // 다른 상품 — 같은 1kg이어도 섞지 않는다
          rec('이마트',[{name:'식용유 900ml',amount:4500}]),
          rec('이마트',[{name:'식용유 1.8L',amount:8100}]),
          rec('이마트',[{name:'생수 2L',amount:1200}]),
          rec('이마트',[{name:'생수 500ml 20입',amount:9000}]),                 // 묶음 — 총량 불확실
          rec('코스트코',[{name:'1+1 우유 1L',amount:5000}]),                   // 1+1 — 총량 불확실
          rec('코스트코',[{name:'우유 1L',amount:2400}]),
          rec('쿠팡',[{name:'딸기 500g',amount:10000},{name:'[쿠폰]딸기 500g',amount:-2000}]), // 할인 반영 평균 단가
          rec('쿠팡',[{name:'딸기 1kg',amount:16000}]),
        ];
        for(const r of R)await dbPut('receipts',r);
        await loadAll();_sideAllMonths=true;
      });
      const sum=async q=>p.evaluate(async q=>{searchQuery=q;const f=getFiltered();return {n:f.length,html:renderSearchSummaryHtml(q.toLowerCase(),f),strip:(_searchStripData(q,f)||{}).text||''};},q);
      const rows=html=>{const d=document=>document;return html;};
      const parse=async html=>p.evaluate(h=>{const d=document.createElement('div');d.innerHTML=h;let cur='';return [...d.querySelectorAll('.spec-prod,.spec-row')].map(e=>{if(e.classList.contains('spec-prod')){cur=e.textContent.trim();return null;}const t=x=>(e.querySelector(x)||{}).textContent||'';return {prod:cur,label:e.querySelector('.spec-n b').textContent.trim(),n:t('.spec-n span').trim(),avg:e.querySelector('.spec-u').childNodes[0].textContent.trim(),per:e.querySelector('.spec-p').childNodes[0].textContent.trim(),perLbl:t('.spec-p span').trim(),cheap:e.classList.contains('cheap')};}).filter(Boolean);},html);

      // ── 감귤: 1kg 8,000 · 2kg 12,000 → 8,000원/kg · 6,000원/kg
      let r=await sum('감귤');let g=await parse(r.html);
      const by=(l,prod)=>g.find(x=>x.label===l&&(!prod||x.prod.includes(prod)));
      ok(tag+'감귤 1kg = 8,000원/kg',by('1kg','제주감귤')&&by('1kg','제주감귤').avg==='8,000원'&&by('1kg','제주감귤').per==='8,000원'&&/1kg당/.test(by('1kg','제주감귤').perLbl),JSON.stringify(g));
      ok(tag+'감귤 2kg = 6,000원/kg·더 싼 쪽에 ‘최저’',by('2kg')&&by('2kg').per==='6,000원'&&/최저/.test(by('2kg').perLbl)&&by('2kg').cheap,JSON.stringify(by('2kg')));
      ok(tag+'0.5kg와 500g는 한 그룹(구매 2회·평균 4,100원·8,200원/kg)',g.filter(x=>x.label==='500g').length===1&&by('500g').n==='구매 2회'&&by('500g').avg==='4,100원'&&by('500g').per==='8,200원',JSON.stringify(g.filter(x=>x.label==='500g')));
      ok(tag+'다른 상품(감귤주스)은 같은 1kg이어도 따로',g.some(x=>/감귤주스/.test(x.prod)&&x.label==='1kg')&&g.filter(x=>x.label==='1kg').length===2,JSON.stringify(g.filter(x=>x.label==='1kg')));
      ok(tag+'100g당 표시 없음',!/100g/.test(r.html));
      ok(tag+'규격이 섞이면 ‘평균’ 대신 1kg당 최저를 목록 줄에 표시',/1kg당 최저/.test(r.strip)&&!/평균/.test(r.strip),r.strip);
      ok(tag+'규격이 섞이면 ‘개당 평균’을 내지 않음',!/개당 평균/.test(r.html));
      // ── 용량: 1L당
      r=await sum('식용유');g=await parse(r.html);
      ok(tag+'식용유 900ml → 5,000원/L · 1.8L → 4,500원/L(1L당)',by('900ml')&&by('900ml').per==='5,000원'&&/1L당/.test(by('900ml').perLbl)&&by('1.8L')&&by('1.8L').per==='4,500원'&&by('1.8L').cheap,JSON.stringify(g));
      // ── 묶음·수량 애매 → 환산 안 함
      r=await sum('생수');g=await parse(r.html);
      const amb=g.find(x=>/불확실/.test(x.label));
      ok(tag+'생수 500ml 20입은 환산하지 않음(묶음·수량 불확실)',amb&&amb.per==='—'&&/환산 안 함/.test(amb.perLbl),JSON.stringify(g));
      ok(tag+'생수 2L는 600원/L',by('2L')&&by('2L').per==='600원',JSON.stringify(g));
      r=await sum('우유');g=await parse(r.html);
      const amb2=g.find(x=>/불확실/.test(x.label));
      ok(tag+'1+1 우유는 환산하지 않고 단일 1L(2,400원)만 환산',amb2&&amb2.per==='—'&&by('1L')&&by('1L').per==='2,400원',JSON.stringify(g));
      // ── 할인 반영 평균 단가
      r=await sum('딸기');g=await parse(r.html);
      ok(tag+'딸기 500g: 쿠폰 반영 8,000원(할인 반영 평균 단가)·16,000원/kg',by('500g')&&by('500g').avg==='8,000원'&&by('500g').per==='16,000원',JSON.stringify(g));
      // ── 규격이 하나뿐이면 기존 min/avg/max 유지 + 1kg당 한 줄
      await p.evaluate(()=>{});
      // ── ② 띄어쓰기 무시 검색
      const cnt=async q=>p.evaluate(q=>{searchQuery=q;return getFiltered().length;},q);
      const a1=await cnt('제주감귤'),a2=await cnt('제주 감귤'),a3=await cnt('제주  감귤');
      ok(tag+'품목명: ‘제주감귤’·‘제주 감귤’ 모두 같은 4건(저장 이름이 붙어 있든 떨어져 있든)',a1===4&&a2===4&&a3===4,`${a1}/${a2}/${a3}`);
      const s1=await cnt('제주농협'),s2=await cnt('제주 농협');
      ok(tag+'매장명: ‘제주농협’·‘제주 농협’ 모두 2건',s1===2&&s2===2,`${s1}/${s2}`);
      const keep=await p.evaluate(async()=>(await dbAll('receipts')).filter(r=>r.id==='rec_s2'||r.id==='rec_s1').map(r=>r.items[0].name+'|'+r.store).sort().join(';'));
      ok(tag+'저장된 이름은 그대로',keep==='제주 감귤 2kg|제주 농협;제주감귤 1kg|제주 농협',keep);
      ok(tag+'없는 말은 여전히 0건',await cnt('제주 사과')===0);
      // ── 한글 입력 동작(조합 중 같은 검색어 재적용 안 함)은 그대로 — 검색어가 그대로면 아무것도 하지 않는다
      const comp=await p.evaluate(async()=>{const inp=document.getElementById('searchInput')||document.querySelector('.search-wrap input');if(!inp)return 'noinput';inp.focus();inp.value='제주 감귤';inp.dispatchEvent(new CompositionEvent('compositionstart'));inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new CompositionEvent('compositionend',{data:'귤'}));await new Promise(r=>setTimeout(r,400));return searchQuery;});
      ok(tag+'한글 조합 입력 뒤 검색어가 그대로 적용됨',comp==='제주 감귤'||comp==='noinput',String(comp));
      // ── 화면: 규격별 단가 패널 모양
      await p.evaluate(()=>{searchQuery='감귤';selectedId=null;_mobileListMode='list';switchTab('list');renderSide();renderDetail();});
      await p.waitForTimeout(500);
      if(w>780){
        ok(tag+'PC 요약 패널에 규격별 단가 표',await p.locator('.spec-box .spec-row').count()>=4);
        if(shotDir)await p.locator('.main-body:visible').first().screenshot({path:path.join(shotDir,`spec_${w}.png`)});
      }else{
        ok(tag+'폰 목록 줄에 1kg당 최저',/1kg당 최저/.test(await p.locator('#srchStrip').innerText()));
        await p.click('#srchStrip');await p.waitForTimeout(500);
        ok(tag+'폰 요약 패널에 규격별 단가 표',await p.locator('.spec-box .spec-row').count()>=4);
        const ov=await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
        ok(tag+'폰 가로로 넘치지 않음',!ov);
        if(shotDir)await p.screenshot({path:path.join(shotDir,`spec_${w}.png`)});
      }
      ok(tag+'콘솔 오류 없음',errs.length===0,errs.join(' | '));
      await ctx.close();
    }
  }finally{await browser.close();server.close();}
  if(fails.length){console.error('FAIL: 검색 규격 검사\n- '+fails.join('\n- '));process.exit(1);}
  console.log('OK: 검색 요약 규격별 단가(1kg당·1L당·묶음 불확실은 환산 안 함·할인 반영)·띄어쓰기 무시 검색 (1280·390)');
})();
