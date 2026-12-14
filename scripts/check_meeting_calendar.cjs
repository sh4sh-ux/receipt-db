#!/usr/bin/env node
// 만남 달력(meetcal.js) 검사: 1280·390에서
// [만남] 칩으로 열림·만난 날 표시(PC 이름 / 폰 점)·날짜 선택→아래 목록(참석자에 나 포함·합계·차수·시간)·
// 이름이 한 줄에 넘치면 '이름 외 N명'→누르면 펼침·사람 거르기·영수증 열기→뒤로=달력·사람 탭 만남 횟수와 일치·콘솔 오류.
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),port=4183;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{const pn=decodeURIComponent(new URL(req.url,'http://x').pathname);const file=path.resolve(root,pn==='/'?'index.html':'.'+pn);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(d);});});
let fails=[];
const ok=(name,cond,extra)=>{if(!cond)fails.push(name+(extra?` (${extra})`:''));};
(async()=>{
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(port,'127.0.0.1',res);});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    for(const [w,h] of [[1280,1000],[390,900]]){
      const ctx=await browser.newContext({viewport:{width:w,height:h},serviceWorkers:'block'});
      const p=await ctx.newPage();
      const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error')errs.push('console:'+m.text());});
      await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>typeof _selectPerson==='function'&&typeof dbPut==='function'&&typeof mcalUnits==='function');await p.waitForTimeout(600);
      // 이번 달 4·5일(자정을 넘기는 만남 3건), 9일(한 건·3명), 20일(8명, 2건)에 만남을 심는다.
      const ym=await p.evaluate(async()=>{
        setMyName('조상현');window.open=()=>({location:{},close(){}});window.confirm=()=>true;
        const ym=_todayYMD().slice(0,7);const D=n=>`${ym}-${String(n).padStart(2,'0')}`;
        const mk=(id,date,time,store,total,pb,pp,mid)=>({id:'rec_'+id,date,time,store,total,items:[{name:store+' 메뉴',quantity:1,unitPrice:total,amount:total}],paidBy:pb,participants:pp,category:'외식',meetingId:mid||undefined,createdAt:nowISO(),updatedAt:nowISO()});
        const eight=['조상현','신유철','이영환','이정환','박정호','김영석','이종현','지유정'];
        const R=[mk('a1',D(4),'20:33','늘푸른정육식당',110000,'조상현',['조상현','이영환'],'mtg_a'),mk('a2',D(4),'21:39','속초오징어시장 논현점',43000,'이영환',['조상현','이영환'],'mtg_a'),mk('a3',D(5),'05:41','축제 노래연습장',850000,'조상현',['조상현','이영환'],'mtg_a'),
          mk('b1',D(9),'18:40','전북상회',140000,'신유철',['조상현','신유철','박정호']),
          mk('c1',D(20),'18:00','신사 모소리 본점',312000,'조상현',eight,'mtg_c'),mk('c2',D(20),'20:30','호프집 한잔',186000,'조상현',eight,'mtg_c')];
        for(const r of R)await dbPut('receipts',r);
        await loadAll();renderSide();return ym;});
      const tag=`[${w}px] `;
      const cnt=s=>p.evaluate(s=>document.querySelectorAll(s).length,s);
      const txt=s=>p.evaluate(s=>{const e=document.querySelector(s);return e?e.textContent.trim():null;},s);
      await p.click('#navPersonBtn');await p.waitForTimeout(500);
      await p.click('#personScope [data-mcal]');await p.waitForTimeout(500);
      ok(tag+'[만남] 칩 = 달력 열림',await cnt('#mcalRoot')===1&&await cnt('#mcalGrid .mcal-c')>=28);
      ok(tag+'월 라벨',(await txt('#mcalLabel'))===`${+ym.slice(0,4)}년 ${+ym.slice(5)}월`);
      const days=await p.evaluate(()=>[...document.querySelectorAll('#mcalGrid .mcal-c[data-mcal-d]')].filter(e=>e.querySelector('.mcal-ev')).map(e=>+e.dataset.mcalD.slice(8)));
      ok(tag+'만난 날 = 4·9·20일(5일은 시작일 4일에 합쳐짐)',JSON.stringify(days)==='[4,9,20]',JSON.stringify(days));
      if(w>780){
        const evs=await p.evaluate(()=>[...document.querySelectorAll('#mcalGrid .mcal-ev')].map(e=>({t:e.textContent.trim(),title:e.title,cut:e.scrollWidth>e.clientWidth+1})));
        // 적은 순서 그대로(나도 적힌 자리), 3명까지 전부·4명부터 외 N명, 칸이 좁으면 첫 이름 외 N명, 잘리지 않음
        ok(tag+'PC: [월|연|전체] 전환(월 이동 줄 안)·월에선 목록 없음',await p.evaluate(()=>{const sg=document.querySelector('#mcalVseg');return sg.getClientRects().length>0&&[...sg.querySelectorAll('button')].map(b=>b.textContent).join()==='월,연,전체'&&!!sg.closest('.dpx-hist-month-nav')&&document.querySelector('#mcalList').getClientRects().length===0;}));
        ok(tag+'PC 칸 이름: 영수증 순서·3명까지 전부·4명부터 외 N명·잘림 없음',evs.length===3&&evs[0].t==='조상현, 이영환'&&evs[0].title==='조상현, 이영환'&&/^신유철( 외 2명|, 박정호, 조상현|, 조상현, 박정호)$/.test(evs[1].t)||(evs.length===3&&evs[0].t==='조상현, 이영환'&&/외 2명|, /.test(evs[1].t))&&/ 외 [67]명$/.test(evs[2].t)&&evs.every(e=>!e.cut),JSON.stringify(evs));
      }else{
        const chips=await p.evaluate(()=>[...document.querySelectorAll('#mcalGrid .mcal-ev')].map(e=>e.textContent.trim()));
        ok(tag+'폰 칸: 나 뺀 첫 이름+나머지 수',JSON.stringify(chips)==='["이영환","신유철+1","신유철+6"]'&&await cnt('#mcalGrid .mcal-dot')===0,JSON.stringify(chips));
        ok(tag+'폰 [달력|월|연|전체] 전환 버튼 보임',await p.evaluate(()=>document.querySelector('#mcalVseg').getClientRects().length>0&&[...document.querySelectorAll('#mcalVseg button')].map(b=>b.textContent).join()==='달력,월,연,전체'));
        await p.click('#mcalVseg [data-mcal-view="list"]');await p.waitForTimeout(150);
        const lst=await p.evaluate(()=>({calHidden:document.querySelector('.mcal-cal').getClientRects().length===0,rows:[...document.querySelectorAll('#mcalList .mcal-li')].map(e=>e.textContent.replace(/\s+/g,' ').trim())}));
        ok(tag+'목록: 달력 숨김·날짜순 3줄·이름은 한 줄(넘치면 외 N명 ⌄)·금액은 같은 줄 오른쪽',lst.calHidden&&lst.rows.length===3&&/^\d+월 4일 \(.\)조상현, 이영환1,003,000원$/.test(lst.rows[0])&&/^\d+월 20일 \(.\)조상현, .* 외 \d+명⌄498,000원$/.test(lst.rows[2]),JSON.stringify(lst.rows));
        const ln=await p.evaluate(()=>{const li=[...document.querySelectorAll('#mcalList .mcal-li')][2],nm=li.querySelector('.mcal-li-n'),t=li.querySelector('.mcal-li-t');const a=nm.getBoundingClientRect(),b=t.getBoundingClientRect();return {oneLine:nm.scrollWidth<=nm.clientWidth+1,sameRow:Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<=6,hasBtn:!!li.querySelector('[data-mcal-ln]'),fullShown:li.querySelector('.mcal-li-full').textContent.length>0};});
        ok(tag+'긴 줄: 이름 한 줄·금액과 같은 높이·⌄ 있음·처음엔 접힘',ln.oneLine&&ln.sameRow&&ln.hasBtn&&!ln.fullShown,JSON.stringify(ln));
        await p.click('#mcalList .mcal-li:nth-child(3) [data-mcal-ln]');await p.waitForTimeout(200);
        const lo=await p.evaluate(()=>{const li=[...document.querySelectorAll('#mcalList .mcal-li')][2];return {full:li.querySelector('.mcal-li-full').textContent.replace(/\s+/g,' ').trim(),sel:!!document.querySelector('#mcalList .mcal-li.sel'),panelInList:document.getElementById('mcalPanel').parentElement.id==='mcalList'};});
        ok(tag+'⌄ 누르면 이름 전체 펼침(날짜 카드는 열리지 않음)',/조상현, 신유철, 이영환, 이정환, 박정호, 김영석, 이종현, 지유정/.test(lo.full)&&!lo.sel&&!lo.panelInList,JSON.stringify(lo));
        await p.click('#mcalList .mcal-li:nth-child(3) [data-mcal-ln]');await p.waitForTimeout(150);
        await p.click('#mcalList .mcal-li:nth-child(1)');await p.waitForTimeout(250);
        ok(tag+'목록 줄 누르면 그 줄 바로 아래로 카드가 펼쳐짐',await cnt('#mcalPanel .mcal-dc')===1&&await p.evaluate(()=>{const sel=document.querySelector('#mcalList .mcal-li.sel'),pn=document.getElementById('mcalPanel');return !!sel&&sel.nextElementSibling===pn&&pn.parentElement.id==='mcalList';}));
        { // 폰 목록 보기: 월 이동 줄만 헤더 밑에 고정(붙으면 줄·버튼이 작아짐), 맨 위로 오면 원래대로, 달력 보기는 고정 없음
          await p.setViewportSize({width:390,height:520});await p.waitForTimeout(250);
          const read=()=>p.evaluate(()=>{const sc=document.getElementById('detailBody'),R=e=>e.getBoundingClientRect(),nav=document.querySelector('.dpx-hist-month-nav'),q=document.querySelector('.mcal-q');
            return {max:sc.scrollHeight-sc.clientHeight,st:Math.round(sc.scrollTop),navT:Math.round(R(nav).top-R(sc).top),navH:Math.round(R(nav).height),qB:Math.round(R(q).bottom-R(sc).top),stuck:document.getElementById('mcalRoot').classList.contains('stuck'),arr:Math.round(R(nav.querySelector('.dpx-hmn-arr')).width)};});
          await p.evaluate(()=>{document.getElementById('detailBody').scrollTop=0});await p.waitForTimeout(150);
          const k0=await read();
          await p.evaluate(()=>{const s=document.getElementById('detailBody');s.scrollTop=s.scrollHeight});await p.waitForTimeout(250);
          const k1=await read();
          ok(tag+'폰 목록: 스크롤할 만큼 길다',k1.max>120,JSON.stringify(k1));
          ok(tag+'폰 목록: 내리면 월 이동 줄만 헤더 바로 아래(스크롤 영역 맨 위)에 붙고 줄·버튼이 작아짐',k1.stuck&&Math.abs(k1.navT)<=1&&k1.navH<k0.navH&&k1.arr<k0.arr,JSON.stringify([k0,k1]));
          ok(tag+'폰 목록: 검색칸은 스크롤로 올라가 사라짐',k1.qB<=1,JSON.stringify(k1));
          await p.evaluate(()=>{document.getElementById('detailBody').scrollTop=0});await p.waitForTimeout(250);
          const k2=await read();
          ok(tag+'폰 목록: 맨 위로 오면 원래 크기',!k2.stuck&&k2.navH===k0.navH&&k2.arr===k0.arr,JSON.stringify(k2));
          await p.click('#mcalVseg [data-mcal-view="cal"]');await p.waitForTimeout(200);
          const k3=await p.evaluate(()=>getComputedStyle(document.querySelector('.dpx-hist-month-nav')).position);
          ok(tag+'폰 달력 보기: 월 이동 줄 고정 없음',k3==='static',k3);
          await p.click('#mcalVseg [data-mcal-view="list"]');await p.waitForTimeout(150);
          await p.setViewportSize({width:390,height:900});await p.waitForTimeout(200);
        }
        await p.click('#mcalVseg [data-mcal-view="cal"]');await p.waitForTimeout(150);
        ok(tag+'달력으로 돌아옴',await p.evaluate(()=>document.querySelector('.mcal-cal').getClientRects().length>0));
        await p.evaluate(()=>{_MCAL.sel='';mcalPaintGrid();mcalPaintPanel();}); // 뒤 검사가 날짜를 처음부터 누르도록 되돌림
      }
      if(w>780){ // PC: 검색칸 ↔ 월 이동 줄 ↔ 달력 사이 여백이 같다
        const g=await p.evaluate(()=>{const R=s=>document.querySelector(s).getBoundingClientRect();const q=R('.mcal-q'),a=R('#mcalRoot .dpx-hmn-arr'),c=R('.mcal-cal');return {top:+(a.top-q.bottom).toFixed(1),bottom:+(c.top-a.bottom).toFixed(1)};});
        ok(tag+'검색칸↔월 이동 줄·월 이동 줄↔달력 여백이 같음(18px)',Math.abs(g.top-g.bottom)<=1&&Math.abs(g.top-18)<=1,JSON.stringify(g));
      }
      // 처음엔 월 요약 카드(날짜를 고르기 전) — 만남 3회·함께한 사람 7명·총 지출
      const hd0=await p.evaluate(()=>{const g=n=>[...document.querySelectorAll('#mainSub .mcal-hd > *')][n];const r=e=>Math.round(e.getBoundingClientRect().right);const ms=document.getElementById('mainSub').getBoundingClientRect();
        return {left:document.querySelector('#mainSub .mcal-sub-l').textContent.trim(),t1:g(0).textContent,v1:g(1).textContent,t2:g(2).textContent,v2:g(3).textContent,labelsAligned:r(g(0))===r(g(2)),valuesAligned:r(g(1))===r(g(3)),valueEdge:Math.abs(r(g(1))-(Math.round(document.querySelector('.mcal-cal').getBoundingClientRect().right)-16))<=1,w:getComputedStyle(g(1)).fontWeight};});
      ok(tag+'헤더 오른쪽 2줄 표(날짜 고르기 전): 12월 총액 1,641,000원 · 날짜 선택 -, 라벨·금액 오른쪽 정렬',/만남 3회 · 7명/.test(hd0.left)&&hd0.t1==='12월 총액'&&hd0.v1==='1,641,000원'&&hd0.t2==='날짜 선택'&&hd0.v2==='-'&&hd0.labelsAligned&&hd0.valuesAligned&&hd0.valueEdge&&hd0.w==='500',JSON.stringify(hd0));
      ok(tag+'월 요약에 자주 만난 사람 칩',await cnt('#mcalPanel .psn-pchip')>=3);
      if(w>780){
        const ln=await p.evaluate(()=>{const c=[...document.querySelectorAll('#mcalGrid .mcal-c')];const dow=document.querySelector('.mcal-dow span');return {first:getComputedStyle(c[0]).borderLeftWidth,second:getComputedStyle(c[1]).borderLeftWidth,last:getComputedStyle(c[6]).borderRightWidth,dowAlign:getComputedStyle(dow).textAlign,dowLeft:Math.round(dow.getBoundingClientRect().left+parseFloat(getComputedStyle(dow).paddingLeft)),numLeft:Math.round(c[0].querySelector('.mcal-n').getBoundingClientRect().left)};});
        ok(tag+'세로선: 일요일 왼쪽·토요일 오른쪽 바깥선 없음, 안쪽만',ln.first==='0px'&&ln.second==='1px'&&ln.last==='0px',JSON.stringify(ln));
        ok(tag+'요일 글자가 날짜 숫자와 같은 왼쪽 선',ln.dowAlign==='left'&&Math.abs(ln.dowLeft-ln.numLeft)<=1,JSON.stringify(ln));
      }
      // 4일 선택
      await p.click(`#mcalGrid [data-mcal-d="${ym}-04"]`);await p.waitForTimeout(250);
      const panel=await p.evaluate(()=>({tot:document.querySelector('#mcalPanel .dpx-rc-total')?.textContent.trim(),rows:[...document.querySelectorAll('#mcalPanel .dpx-rc-item-row')].map(r=>r.textContent.replace(/\s+/g,' ').trim())}));
      const sz=await p.evaluate(()=>{const t=getComputedStyle(document.querySelector('#mcalPanel .mcal-pr .dpx-rc-total')),a=getComputedStyle(document.querySelector('#mcalPanel .dpx-rc-item-amt'));const r=e=>Math.round(document.querySelector(e).getBoundingClientRect().right);return {same:t.fontSize===a.fontSize,blue:t.color!==a.color,right:r('#mcalPanel .mcal-pr .dpx-rc-total')-r('#mcalPanel .dpx-rc-item-amt')};});
      ok(tag+'날짜 카드 합계: 아래 줄 금액과 같은 크기·파란색·오른쪽 끝 정렬',sz.same&&sz.blue&&Math.abs(sz.right)<=2,JSON.stringify(sz));
      const ord=await p.evaluate(()=>{const mk=(id,t,pp)=>({id,date:'2026-11-28',time:t,participants:pp,paidBy:pp[0]});
        const a=_mtgPeopleUnion([mk('a','17:01',['이정환','김영석','조상현','이종현']),mk('b','18:14',['이정환','박정호','김영석','조상현','이종현']),mk('c','19:00',['김영석','지유정'])]);
        return a.join(',');});
      ok(tag+'참석자 순서: 가장 많은 영수증의 입력 순서를 따르고 없는 사람은 바로 앞 사람 뒤에',ord==='이정환,박정호,김영석,지유정,조상현,이종현',ord);
      const wt=await p.evaluate(()=>({n:getComputedStyle(document.querySelector('#mcalGrid .mcal-c:not(.out):not(.today) .mcal-n')).fontWeight,e:getComputedStyle(document.querySelector('#mcalGrid .mcal-ev')).fontWeight}));
      ok(tag+'달력 글자 굵기: 일자 400·이름 칩 500',wt.n==='400'&&wt.e==='500',JSON.stringify(wt));
      ok(tag+'날짜 카드 머리에 참석자 줄 없음(줄마다 참석자가 있어 중복) · 합계는 그대로',await cnt('#mcalPanel .mcal-pn, #mcalPanel .mcal-nm, #mcalPanel .mcal-tg')===0&&await cnt('#mcalPanel .mcal-pr .dpx-rc-total')===1);
      await p.waitForTimeout(700);
      const hd1=await p.evaluate(()=>{const g=n=>[...document.querySelectorAll('#mainSub .mcal-hd > *')][n];const r=e=>Math.round(e.getBoundingClientRect().right);return {t2:g(2).textContent,v2:g(3).textContent,blue:getComputedStyle(g(3)).color!==getComputedStyle(g(1)).color,aligned:r(g(1))===r(g(3))&&r(g(0))===r(g(2))};});
      ok(tag+'헤더: 날짜 선택하면 12월 4일 계 1,003,000원(파랑)',/^12월 4일 계$/.test(hd1.t2)&&hd1.v2==='1,003,000원'&&hd1.blue&&hd1.aligned,JSON.stringify(hd1));
      if(w>780){
        const sc=await p.evaluate(()=>{const pn=document.getElementById('mcalPanel');let s=pn.parentElement;while(s&&!(s.scrollHeight>s.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(s).overflowY)))s=s.parentElement;if(!s)return {none:true};return {top:Math.round(pn.getBoundingClientRect().top-s.getBoundingClientRect().top),atEnd:s.scrollTop+s.clientHeight>=s.scrollHeight-1,st:s.scrollTop};});
        ok(tag+'PC: 날짜를 누르면 날짜 카드 제목이 위쪽으로 내려옴(더 못 내려가면 끝까지)',sc.none||sc.top<=24||sc.atEnd,JSON.stringify(sc));
        // 왼쪽 사람 이름을 눌러도 달력 유지(거르기 켬/끔)
        await p.click('.pl-row[data-person="이영환"]');await p.waitForTimeout(250);
        const pp=await p.evaluate(()=>({on:_mcalOn,filt:[..._MCAL.filt],sel:document.querySelector('.pl-row[data-person="이영환"]').classList.contains('sel'),cal:!!document.getElementById('mcalRoot')}));
        ok(tag+'PC: 왼쪽 사람 이름 누르면 달력 유지·그 사람으로 거름·목록 파랗게',pp.on&&pp.cal&&pp.filt.join()==='이영환'&&pp.sel,JSON.stringify(pp));
        ok(tag+'거르는 중 부제: 조사 받침 기준(이영환과 함께)',/이영환과 함께/.test(await p.evaluate(()=>document.querySelector('#mainSub .mcal-sub-l').textContent)));
        await p.click('.pl-row[data-person="이영환"]');await p.waitForTimeout(250);
        const pq=await p.evaluate(()=>({on:_mcalOn,filt:[..._MCAL.filt],sel:document.querySelector('.pl-row[data-person="이영환"]').classList.contains('sel')}));
        ok(tag+'PC: 같은 이름 다시 누르면 거르기 해제',pq.on&&pq.filt.length===0&&!pq.sel,JSON.stringify(pq));
      }
      { // 날짜 옆 채운 삼각형 = 카드 전체 펼치기/접기, 줄을 펼치면 맨 아래에 구분선 + ▲ 전체 접기(누르면 접고 카드 머리가 가려졌으면 머리가 보이게)
        const st=()=>p.evaluate(()=>{const c=document.querySelector('#mcalPanel .mcal-dc'),f=c.querySelector('.mcal-fold'),ft=c.querySelector('.mcal-ft');
          return {open:c.querySelectorAll('.dpx-rc-receipt-wrap.dpx-open').length,rows:c.querySelectorAll('.dpx-rc-item-row').length,label:f?f.getAttribute('aria-label'):null,tri:f?!!f.querySelector('svg path'):false,txt:f?f.textContent.trim():null,
            ft:!!ft&&getComputedStyle(ft).display!=='none',ftTop:ft?getComputedStyle(ft).borderTopWidth:null,ftTxt:ft?ft.textContent.trim():null,ftH:ft&&ft.getBoundingClientRect().height};});
        const s0=await st();
        ok(tag+'날짜 옆 채운 삼각형(글자 없음)·처음엔 전체 펼치기·하단 줄 없음',s0.open===0&&s0.rows===3&&s0.label==='전체 펼치기'&&s0.tri&&s0.txt===''&&!s0.ft,JSON.stringify(s0));
        await p.click('#mcalPanel .mcal-fold');await p.waitForTimeout(200);
        const s1=await st();
        ok(tag+'삼각형을 누르면 3줄 모두 펼침·삼각형은 전체 접기로·하단에 구분선+▲ 전체 접기',s1.open===3&&s1.label==='전체 접기'&&s1.ft&&s1.ftTop==='1px'&&s1.ftTxt==='전체 접기',JSON.stringify(s1));
        ok(tag+'하단 줄 높이(PC 46 · 폰 48)',Math.abs(s1.ftH-(w>780?46:48))<=1,String(s1.ftH));
        await p.click('#mcalPanel .mcal-fold');await p.waitForTimeout(200);
        const s2=await st();
        ok(tag+'다시 누르면 모두 접힘·하단 줄 사라짐',s2.open===0&&s2.label==='전체 펼치기'&&!s2.ft,JSON.stringify(s2));
        await p.click('#mcalPanel .dpx-rc-item-row >> nth=1');await p.waitForTimeout(200);
        const s3=await st();
        ok(tag+'줄 하나만 펼쳐도 하단 전체 접기가 나오고 삼각형은 전체 펼치기 그대로',s3.open===1&&s3.ft&&s3.label==='전체 펼치기',JSON.stringify(s3));
        await p.click('#mcalPanel .mcal-fold');await p.waitForTimeout(200);   // 접힌 줄이 있으니 전체 펼치기
        ok(tag+'일부만 펼쳐진 상태에서 삼각형 = 나머지까지 전체 펼치기',(await st()).open===3);
        // 하단에서 접으면 카드 머리가 화면 밖이었을 때만 머리가 보이게 올린다
        await p.setViewportSize({width:w,height:520});await p.waitForTimeout(250);
        await p.evaluate(()=>{const sc=_mcalScroller();sc.scrollTop=sc.scrollHeight});await p.waitForTimeout(250);
        const pre=await p.evaluate(()=>{const sc=_mcalScroller(),c=document.querySelector('#mcalPanel .mcal-dc');return {cardTop:Math.round(c.getBoundingClientRect().top-sc.getBoundingClientRect().top)};});
        await p.click('#mcalPanel .mcal-ft button');await p.waitForTimeout(1100);
        const post=await p.evaluate(()=>{const sc=_mcalScroller(),c=document.querySelector('#mcalPanel .mcal-dc');return {cardTop:Math.round(c.getBoundingClientRect().top-sc.getBoundingClientRect().top),open:c.querySelectorAll('.dpx-rc-receipt-wrap.dpx-open').length};});
        ok(tag+'하단 전체 접기: 모두 접히고 카드 머리가 화면 안에 보임',post.open===0&&post.cardTop>=-2,JSON.stringify([pre,post]));
        await p.setViewportSize({width:w,height:h});await p.waitForTimeout(200);
      }
      ok(tag+'4일 합계 = 1,003,000원',panel.tot==='1,003,000원',panel.tot);
      ok(tag+'4일 3줄: 결제 알약 오른쪽에 시간(차수 없음)·자정 넘김 날짜·줄마다 참석자',panel.rows.length===3&&/늘푸른정육식당조상현 결제20:33조상현, 이영환110,000원/.test(panel.rows[0])&&/축제 노래연습장조상현 결제\d+\/5 05:41조상현, 이영환850,000원/.test(panel.rows[2])&&!/차/.test(panel.rows.join('')),JSON.stringify(panel.rows));
      // 같은 날짜를 다시 누르면 월 요약으로
      await p.click(`#mcalGrid [data-mcal-d="${ym}-04"]`);await p.waitForTimeout(150);
      ok(tag+'같은 날 다시 누르면 월 요약',await cnt('#mcalPanel .psn-places')===1);
      await p.click(`#mcalGrid [data-mcal-d="${ym}-04"]`);await p.waitForTimeout(150);
      // 9일: 차수 없는 한 건
      await p.click(`#mcalGrid [data-mcal-d="${ym}-09"]`);await p.waitForTimeout(200);
      ok(tag+'한 건짜리도 차수 없음',await cnt('#mcalPanel .dpx-rc-item-row')===1&&!/차/.test(await txt('#mcalPanel .dpx-rc-item-meta')||''));
      // 20일: 8명
      await p.click(`#mcalGrid [data-mcal-d="${ym}-20"]`);await p.waitForTimeout(250);
      ok(tag+'20일 합계 = 498,000원',(await txt('#mcalPanel .dpx-rc-total'))==='498,000원');
      // 사람 탭과 만남 횟수 일치(같은 _mtgUnits 규칙)
      const agree=await p.evaluate(()=>{const idx=_personIndex();return ['이영환','신유철','박정호'].map(n=>{const a=idx.find(x=>x.name===n);const b=mcalUnits().filter(u=>u.names.includes(n)).length;return [n,a&&a.meet,b];});});
      ok(tag+'사람 탭 만남 횟수와 같음',agree.every(([n,a,b])=>a===b),JSON.stringify(agree));
      // 사람 거르기
      await p.fill('#mcalQ','박');await p.waitForTimeout(150);
      ok(tag+'이름 검색 제안',await cnt('#mcalSug [data-mcal-add]')>=1);
      ok(tag+'입력칸 ✕ 보임',await p.evaluate(()=>document.querySelector('[data-mcal-qx]').classList.contains('vis')));
      await p.click('[data-mcal-qx]');await p.waitForTimeout(120);
      ok(tag+'✕ = 글자 지움·제안 닫힘',await p.evaluate(()=>document.getElementById('mcalQ').value==='' && !document.querySelector('[data-mcal-qx]').classList.contains('vis') && document.getElementById('mcalSug').hidden));
      await p.fill('#mcalQ','박');await p.waitForTimeout(150);
      await p.click('#mcalSug [data-mcal-add]');await p.waitForTimeout(250);
      const dayF=await p.evaluate(()=>[...document.querySelectorAll('#mcalGrid .mcal-c[data-mcal-d]')].filter(e=>e.querySelector('.mcal-ev')).map(e=>+e.dataset.mcalD.slice(8)));
      ok(tag+'박정호만 = 9·20일',JSON.stringify(dayF)==='[9,20]',JSON.stringify(dayF));
      await p.click('[data-mcal-clr]');await p.waitForTimeout(150);
      // 영수증 열기 → 뒤로 = 달력
      await p.click(`#mcalGrid [data-mcal-d="${ym}-04"]`);await p.waitForTimeout(200);
      // 줄을 누르면 품목 표가 펼쳐지고(영수증 화면으로 가지 않음), 다시 누르면 접힘, 표 안 '영수증 ›'이 영수증을 연다
      const vis=()=>p.evaluate(()=>{const w=document.querySelector('#mcalPanel .dpx-rc-receipt-wrap');return !!w&&w.classList.contains('dpx-open')&&w.getClientRects().length>0;});
      ok(tag+'처음엔 품목 표 접힘',!(await vis()));
      await p.click('#mcalPanel [data-dpx="rcpt"]');await p.waitForTimeout(200);
      ok(tag+'줄 누르면 품목 표 펼침(영수증 화면 아님)',(await vis())&&await p.evaluate(()=>document.getElementById('mcalRoot')!==null));
      await p.click('#mcalPanel [data-dpx="rcpt"]');await p.waitForTimeout(200);
      ok(tag+'다시 누르면 접힘',!(await vis()));
      await p.click('#mcalPanel [data-dpx="rcpt"]');await p.waitForTimeout(200);
      await p.click('#mcalPanel .dpx-rc-foot-link');await p.waitForTimeout(700);
      ok(tag+'차수 줄 = 영수증 상세',await p.evaluate(()=>/^rec_a/.test(selectedId||'')));
      ok(tag+'뒤로 글자 = 만남',/만남/.test(await txt('#backToSummaryBtn')||''));
      await p.click('#backToSummaryBtn');await p.waitForTimeout(500);
      ok(tag+'뒤로 = 달력',await cnt('#mcalRoot')===1);
      // 사람 화면으로 나가기
      if(w>780){await p.click('#personScope [data-pfilter="all"]');await p.waitForTimeout(400);
        ok(tag+'[전체] 칩 = 사람 화면',await cnt('#mcalRoot')===0&&!await p.evaluate(()=>_mcalOn));}
      { // 기간 범위: 연·전체 = 목록(월 머리글 회수·합계), 화살표는 연 단위·전체는 숨김, 사람 거르기·날짜 카드 연결
        const Y=+ym.slice(0,4);
        if(!await p.evaluate(()=>!!document.getElementById('mcalRoot'))){await p.evaluate(()=>{_MCAL.scope='month';_MCAL.filt=[];mcalOpen();});await p.waitForTimeout(400);}   // 앞 검사가 영수증을 열었다 나와 달력이 닫혀 있으면 다시 연다
        await p.evaluate(async({Y})=>{
          const mk=(id,date,pp,total)=>({id:'rec_'+id,date,time:'19:00',store:'범위 시험 '+id,total,items:[{name:'메뉴',quantity:1,unitPrice:total,amount:total}],paidBy:'조상현',participants:pp,category:'외식',createdAt:nowISO(),updatedAt:nowISO()});
          await dbPut('receipts',mk('s1',`${Y-1}-11-10`,['조상현','이영환'],50000));
          await dbPut('receipts',mk('s2',`${Y-1}-11-22`,['조상현','신유철'],70000));
          await loadAll();mcalPaintAll();},{Y});
        const n=await p.evaluate(()=>({all:mcalUnits().length,yr:mcalUnits().filter(u=>u.date.slice(0,4)===_MCAL.ym.slice(0,4)).length}));
        const cl=async v=>{await p.click(`#mcalVseg [data-mcal-view="${v}"]`);await p.waitForTimeout(200);};
        await cl('year');
        const y1=await p.evaluate(()=>({label:document.getElementById('mcalLabel').textContent,calHidden:document.querySelector('.mcal-cal').getClientRects().length===0,rows:document.querySelectorAll('#mcalList .mcal-li').length,mh:[...document.querySelectorAll('#mcalList .mcal-mh')].map(e=>e.textContent.replace(/\s+/g,' ').trim()),left:document.querySelector('#mainSub .mcal-sub-l').textContent.trim(),t1:document.querySelector('#mainSub .mcal-hd-l').textContent,arrows:getComputedStyle(document.querySelector('#mcalRoot .dpx-hmn-arr')).visibility,noChev:!document.querySelector('#mcalList .mcal-li .ch, #mcalList .mcal-li svg')}));
        ok(tag+'연: 라벨 N년·달력 숨김·올해 만남만 목록(월 머리글에 회수·합계)',y1.label===`${Y}년`&&y1.calHidden&&y1.rows===n.yr&&y1.mh.length>=1&&/^\d+월\s*\d+회\s*[\d,]+원$/.test(y1.mh[0])&&y1.noChev,JSON.stringify(y1));
        ok(tag+'연: 헤더 부제·총액 라벨이 올해 기준·월 이동 화살표 보임',new RegExp(`^${Y}년 · 만남 ${n.yr}회 · \\d+명`).test(y1.left)&&y1.t1===`${Y}년 총액`&&y1.arrows==='visible',JSON.stringify(y1));
        await p.click('#mcalRoot [data-mcal-mv="-1"]');await p.waitForTimeout(150);
        const y2=await p.evaluate(()=>({label:document.getElementById('mcalLabel').textContent,rows:document.querySelectorAll('#mcalList .mcal-li').length}));
        ok(tag+'연: ‹ 는 한 해 전으로(작년 2건)',y2.label===`${Y-1}년`&&y2.rows===2,JSON.stringify(y2));
        await cl('all');
        const a1=await p.evaluate(()=>({label:document.getElementById('mcalLabel').textContent,rows:[...document.querySelectorAll('#mcalList .mcal-li')].map(e=>e.querySelector('.mcal-li-d').textContent),yr:[...document.querySelectorAll('#mcalList .mcal-mh.yr')].map(e=>e.textContent.replace(/\s+/g,' ').trim()),arrows:getComputedStyle(document.querySelector('#mcalRoot .dpx-hmn-arr')).visibility,today:getComputedStyle(document.getElementById('mcalToday')).visibility,t1:document.querySelector('#mainSub .mcal-hd-l').textContent}));
        ok(tag+'전체: 라벨 전체 기간·전 기간 목록(연 머리글·연도 포함 날짜)·화살표 숨김',a1.label==='전체 기간'&&a1.rows.length===n.all&&a1.yr.length===2&&/^\d{4}년 \d+월 \d+일 \(.\)$/.test(a1.rows[0])&&a1.arrows==='hidden'&&a1.today==='hidden'&&a1.t1==='전체 총액',JSON.stringify(a1));
        ok(tag+'전체: 최근 날짜가 위',await p.evaluate(()=>{const d=[...document.querySelectorAll('#mcalList .mcal-li')].map(e=>e.dataset.mcalD);return d.join()===[...d].sort().reverse().join();}));
        await p.evaluate(()=>mcalAdd('이영환'));await p.waitForTimeout(150);
        const f1=await p.evaluate(()=>({rows:document.querySelectorAll('#mcalList .mcal-li').length,exp:mcalUnits().filter(u=>u.names.includes('이영환')).length,left:document.querySelector('#mainSub .mcal-sub-l').textContent}));
        ok(tag+'전체: 이름으로 거르면 그 사람과 만난 날만·부제에 함께 표시',f1.rows===f1.exp&&f1.rows>=2&&/이영환과 함께/.test(f1.left)&&/만남 \d+회/.test(f1.left),JSON.stringify(f1));
        await p.click('#mcalList .mcal-li');await p.waitForTimeout(250);
        const c1=await p.evaluate(()=>{const sel=document.querySelector('#mcalList .mcal-li.sel'),pn=document.getElementById('mcalPanel');return {sel:!!sel,after:!!sel&&sel.nextElementSibling===pn,card:pn.querySelectorAll('.mcal-dc').length};});
        ok(tag+'목록 줄을 누르면 그 줄 아래로 그날 카드',c1.sel&&c1.after&&c1.card>=1,JSON.stringify(c1));
        await p.evaluate(()=>{_MCAL.filt=[];mcalPaintAll();});
        await cl('cal');
        ok(tag+'월(달력)로 돌아오면 격자 복귀·라벨 월',await p.evaluate(()=>document.querySelector('.mcal-cal').getClientRects().length>0&&/\d+월$/.test(document.getElementById('mcalLabel').textContent)&&getComputedStyle(document.getElementById('mcalToday')).visibility==='visible'));
        await p.evaluate(()=>{_MCAL.ym=_todayYMD().slice(0,7);_MCAL.sel='';mcalPaintAll();});
      }
      { // 품목 표 아래 링크: 사진·완료본 연결이 있으면 '영수증 ›', 없으면 '상세 ›'(기록 상세로 가는 링크는 그대로)
        const lk=await p.evaluate(()=>{const mk=(id,x)=>Object.assign({id,date:'2026-12-01',time:'12:00',store:'가게'+id,total:1000,items:[{name:'메뉴',quantity:1,unitPrice:1000,amount:1000}],paidBy:'조상현',participants:['조상현','이영환']},x);
          const h=_dpxRowsHtml({id:'u',recs:[mk('p',{imageId:'img_1'}),mk('q',{scanPath:'/a/b.jpg'}),mk('r',{})]},{rc:new Set(),open:new Set()});
          const d=document.createElement('div');d.innerHTML=h;return [...d.querySelectorAll('.dpx-rc-foot-link')].map(e=>e.textContent.trim());});
        ok(tag+"링크 글자: 사진 있으면 '영수증 ›'·완료본 연결도 '영수증 ›'·둘 다 없으면 '상세 ›'",JSON.stringify(lk)==='["영수증›","영수증›","상세›"]',JSON.stringify(lk));
      }
      ok(tag+'콘솔 오류 없음',errs.length===0,errs.slice(0,2).join(' | '));
      await ctx.close();
    }
  }finally{await browser.close();server.close();}
  if(fails.length){console.error('FAIL:\n - '+fails.join('\n - '));process.exit(1);}
  console.log('OK: 만남 달력 — 칩 진입·만난 날 표시·날짜 목록(나 포함·합계·차수·시간)·이름 접힘/펼침·사람 거르기·영수증 열기/뒤로·사람 탭 횟수 일치 (1280·390)');
})().catch(e=>{console.error(e);process.exit(1);});
