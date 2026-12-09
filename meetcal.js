/* 만남 달력 — 사람 탭의 [만남] 칩. 읽기 전용 월 달력(며칠에 누구를 만났는지 한눈에).
 * ⚠️ 저장·Dropbox·동기화는 건드리지 않는다. 만남 묶음 규칙은 기존 _mtgUnits(사람 탭과 같은 함수)를 그대로 쓴다.
 * 참석자 이름에는 항상 나를 포함한다(맨 뒤) — 인원수 계산이 어긋나지 않게. 클래스 접두어 mcal- (meetcal.css). */
let _mcalOn=false;
const _MCAL={ym:'',sel:'',filt:[],open:new Set(),ln:new Set(),dpx:{rc:new Set(),open:new Set()},view:'cal',scope:'month',inited:false};
const _MCAL_W=['일','월','화','수','목','금','토'];

// 달력에 올릴 만남: 나 + 1명 이상이 함께한 묶음. date = 시작일(여러 날에 걸쳐도 시작한 날 한 칸).
function mcalUnits(){
  const me=normalizeName(getMyName());
  const ids=[...new Set(receipts.filter(r=>r&&r.meetingId).map(r=>r.meetingId))];
  const indep=receipts.filter(r=>r&&!r.meetingId);
  const out=[];
  for(const u of _mtgUnits(ids,indep)){
    const P=_mtgPeopleUnion(u.recs);
    if(P.length<2)continue;
    if(me&&!P.includes(me))continue;
    const others=P.filter(n=>n!==me);
    const names=P; // 영수증에 적은 참석자 순서 그대로(나도 적힌 자리에)
    if(!u.date)continue;
    out.push({id:u.id,date:u.date,names,others,total:u.total,recs:u.recs});
  }
  return out;
}
function _mcalPass(u){return _MCAL.filt.every(n=>u.names.includes(n));}
function _mcalByDate(){
  const m=new Map();
  for(const u of mcalUnits()){if(!_mcalPass(u))continue;if(!m.has(u.date))m.set(u.date,[]);m.get(u.date).push(u);}
  for(const [,l] of m)l.sort((a,b)=>(_mtgTime(a.recs[0])||'').localeCompare(_mtgTime(b.recs[0])||''));
  return m;
}
// 기간 범위(v6.29): month = 그 달, year = 그 해, all = 전체. year·all은 목록만(1년치 달력은 칸이 너무 작다)
function _mcalInScope(d){const sc=_MCAL.scope;return sc==='all'||(sc==='year'?String(d).slice(0,4)===_MCAL.ym.slice(0,4):String(d).slice(0,7)===_MCAL.ym);}
function _mcalListMode(){return _MCAL.scope!=='month'||(_isMobileLayout()&&_MCAL.view==='list');}
function _mcalUnit(){const [Y,M]=_MCAL.ym.split('-').map(Number);return _MCAL.scope==='month'?`${M}월`:_MCAL.scope==='year'?`${Y}년`:'전체';}
function _mcalYmd(y,m,d){return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
// 달력 칸 이름: 1~2명은 전부, 3명 이상은 '첫 이름 외 N명'(N = 나머지 전부, 나 포함)
function _mcalCellName(u){const n=u.names;return n.length<=3?n.join(', '):`${n[0]}, ${n[1]} 외 ${n.length-2}명`;} // 3명까지 전부, 4명부터 적은 순서 앞 두 명 + 외 N명(나 포함 인원 기준)
function _mcalCellAlt(u){const n=u.names;return n.length<=2?'':`${n[0]} 외 ${n.length-1}명`;} // 칸이 좁아 안 들어가면 첫 이름 외 N명으로
function _mcalRecTime(r,u){
  const t=_mtgTime(r),d=r.date||'';
  const dl=(d&&d!==u.date)?`${+d.slice(5,7)}/${+d.slice(8,10)}`:'';
  return [dl,t].filter(Boolean).join(' ');
}
function _mcalNameList(){
  const cnt=new Map();
  for(const u of mcalUnits())for(const n of u.others)cnt.set(n,(cnt.get(n)||0)+1);
  return [...cnt.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'ko')).map(x=>x[0]);
}

function mcalInit(){
  if(_MCAL.inited)return;
  _MCAL.inited=true;
  const t=_todayYMD();
  _MCAL.ym=t.slice(0,7);_MCAL.sel=''; // 처음엔 날짜를 고르지 않은 상태 = 월 요약 카드
}

// ── 그리기 ──
function mcalPaintChips(){
  const box=document.getElementById('mcalChips');if(!box)return;
  box.innerHTML=_MCAL.filt.map(n=>`<span class="mcal-chip">${escapeHtml(n)}<button type="button" data-mcal-rm="${escapeHtml(n)}" aria-label="${escapeHtml(n)} 빼기">✕</button></span>`).join('')
    +(_MCAL.filt.length?`<button type="button" class="mcal-clr" data-mcal-clr>모두 지우기</button>`:'');
}
function mcalPaintGrid(){
  const grid=document.getElementById('mcalGrid');if(!grid)return;
  const [Y,M]=_MCAL.ym.split('-').map(Number);
  const first=new Date(Y,M-1,1).getDay(),dim=new Date(Y,M,0).getDate(),prevDim=new Date(Y,M-1,0).getDate();
  const by=_mcalByDate(),today=_todayYMD(),pc=!_isMobileLayout();
  const total=Math.ceil((first+dim)/7)*7;let h='',count=0;
  for(let i=0;i<total;i++){
    const dn=i-first+1,out=dn<1||dn>dim,col=i%7;
    if(out){h+=`<div class="mcal-c out${pc?' pc':''}"><span class="mcal-n">${dn<1?prevDim+dn:dn-dim}</span></div>`;continue;}
    const ds=_mcalYmd(Y,M,dn),us=by.get(ds)||[];count+=us.length;
    let inner='';
    if(us.length){
      if(pc){
        inner=us.slice(0,2).map(u=>`<div class="mcal-ev" data-alt="${escapeHtml(_mcalCellAlt(u))}" title="${escapeHtml(u.names.join(', '))}">${escapeHtml(_mcalCellName(u))}</div>`).join('')+(us.length>2?`<div class="mcal-more">+${us.length-2}</div>`:'');
      }else{
        // 폰 칸: 나를 뺀 첫 이름 + 나머지 인원수('신유철+6'), 같은 날 2건까지 두 줄, 그 이상은 +N
        inner=us.slice(0,2).map(u=>{const o=u.others;return `<div class="mcal-ev ph" title="${escapeHtml(u.names.join(', '))}">${escapeHtml(o[0]||u.names[0])}${o.length>1?`<i>+${o.length-1}</i>`:''}</div>`;}).join('')+(us.length>2?`<div class="mcal-more">+${us.length-2}</div>`:'');
      }
    }
    h+=`<button type="button" class="mcal-c${pc?' pc':''}${col===0?' sun':col===6?' sat':''}${ds===today?' today':''}${ds===_MCAL.sel?' sel':''}" data-mcal-d="${ds}" aria-label="${M}월 ${dn}일${us.length?` 만남 ${us.length}회`:''}"><span class="mcal-n">${dn}</span>${inner}</button>`;
  }
  grid.innerHTML=h;
  grid.querySelectorAll('.mcal-ev[data-alt]').forEach(e=>{const a=e.dataset.alt;if(a&&e.scrollWidth>e.clientWidth+1)e.textContent=a;}); // 좁은 칸: 이름이 잘리면 '첫이름 외 N명'
  mcalPaintList(by,Y,M);
  const lb=document.getElementById('mcalLabel');if(lb)lb.textContent=_MCAL.scope==='month'?`${Y}년 ${M}월`:_MCAL.scope==='year'?`${Y}년`:'전체 기간';
  const tb=document.getElementById('mcalToday');if(tb)tb.classList.toggle('dpx-on',_MCAL.scope==='month'?_MCAL.ym===_todayYMD().slice(0,7):_MCAL.ym.slice(0,4)===_todayYMD().slice(0,4));
  const root=document.getElementById('mcalRoot');if(root){root.classList.toggle('sc-all',_MCAL.scope==='all');root.classList.toggle('sc-list',_MCAL.scope!=='month');}
  const sub=document.getElementById('mainSub');if(sub){ // 헤더: 왼쪽 부제 + 오른쪽 2줄 표(라벨·금액 모두 오른쪽 정렬, 금액 열 폭 고정 — 억 단위까지)
    const sm=_mcalMonthSummary(),un=_mcalUnit();
    const left=sm.count?`${un} · 만남 ${sm.count}회 · ${sm.people}명`:`${un} · 만남 없음`;
    let dl='날짜 선택',dv='-',has=false;
    if(_MCAL.sel&&_mcalInScope(_MCAL.sel)){const [,mm,dd]=_MCAL.sel.split('-').map(Number);dl=`${mm}월 ${dd}일 계`;dv=fmtMoney((by.get(_MCAL.sel)||[]).reduce((x,u)=>x+(u.total||0),0))+'원';has=true;}
    sub.innerHTML=`<span class="mcal-sub"><span class="mcal-sub-l">${escapeHtml(left+(_MCAL.filt.length?` · ${_MCAL.filt.join('·')}${_psnJosa(_MCAL.filt[_MCAL.filt.length-1],'과','와')} 함께`:''))}</span>`
      +`<span class="mcal-hd"><span class="mcal-hd-l">${un==='전체'?'전체 총액':un+' 총액'}</span><b class="mcal-hd-v">${fmtMoney(sm.total)}원</b><span class="mcal-hd-l${has?'':' mcal-hd-off'}">${escapeHtml(dl)}</span><b class="mcal-hd-v mcal-hd-day${has?'':' mcal-hd-off'}">${escapeHtml(dv)}</b></span></span>`;
  }

}
// 폰 [목록]: 그 달 만남을 날짜순 한 줄씩(이름은 쪼개지 않고 이름 단위로 줄바꿈) — 줄을 누르면 그날 카드(날짜 누른 것과 같음)
function mcalPaintList(by,Y,M){
  const box=document.getElementById('mcalList');if(!box)return;
  const panel=document.getElementById('mcalPanel');
  if(panel&&panel.parentElement===box)box.after(panel); // 목록을 다시 그리기 전에 날짜 카드를 제자리(목록 아래)로
  const lm=_mcalListMode(),root=document.getElementById('mcalRoot');if(root)root.classList.toggle('mcal-vl',lm);
  const sg=document.getElementById('mcalVseg');
  if(sg){ // PC: 월 이동 줄 왼쪽 끝에(줄 간격·높이를 그대로 두려고), 폰: 월 이동 줄 아래 한 줄
    const nav=document.querySelector('#mcalRoot .dpx-hist-month-nav');
    if(nav){if(_isMobileLayout()){if(sg.parentElement===nav)nav.after(sg);}else if(sg.parentElement!==nav)nav.appendChild(sg);} // 폰 [달력|월|연|전체] · PC [월|연|전체] — 하나의 줄로 기간 범위와 보기를 함께 고른다
    const cur=_MCAL.scope==='month'?(_isMobileLayout()&&_MCAL.view==='list'?'list':'cal'):_MCAL.scope;
    const opts=_isMobileLayout()?[['cal','달력'],['list','월'],['year','연'],['all','전체']]:[['cal','월'],['year','연'],['all','전체']];
    sg.innerHTML=`<div class="mcal-vsg">${opts.map(([k,l])=>`<button type="button" data-mcal-view="${k}" class="${k===cur?'on':''}">${l}</button>`).join('')}</div>`;
  }
  const days=[...by.keys()].filter(_mcalInScope).sort();
  if(_MCAL.scope!=='month')days.reverse(); // 연·전체는 최근 달이 위
  if(!days.length){box.innerHTML=`<div class="mcal-empty">${_MCAL.scope==='month'?'이 달은':_MCAL.scope==='year'?'이 해는':'전체 기간에'} 만남이 없어요.</div>`;return;}
  // 연·전체: 월 머리글(회수·합계), 전체는 연 머리글도
  const hd=(cls,t,list)=>`<div class="mcal-mh${cls}"><span>${t}</span><em>${list.length}회</em><b>${fmtMoney(list.reduce((x,u)=>x+(u.total||0),0))}원</b></div>`;
  let h='',lastM='',lastY='';
  for(const d of days){
    const [y,m,dd]=d.split('-').map(Number),wd=_MCAL_W[new Date(y,m-1,dd).getDay()],us=by.get(d);
    if(_MCAL.scope!=='month'){
      if(_MCAL.scope==='all'&&String(y)!==lastY){lastY=String(y);h+=hd(' yr',`${y}년`,[...by.entries()].filter(([k])=>k.slice(0,4)===lastY).flatMap(([,l])=>l));}
      const mk=d.slice(0,7);if(mk!==lastM){lastM=mk;h+=hd('',`${m}월`,[...by.entries()].filter(([k])=>k.slice(0,7)===mk).flatMap(([,l])=>l));}
    }
    const dl=`${_MCAL.scope==='all'?y+'년 ':''}${m}월 ${dd}일 (${wd})`; // 날짜 카드의 날짜(.dpx-rc-date)와 같은 표기
    h+=us.map(u=>`<div class="mcal-li${d===_MCAL.sel?' sel':''}" role="button" tabindex="0" data-mcal-d="${d}" data-k="${escapeHtml(u.id)}" data-names="${escapeHtml(u.names.join('|'))}"><span class="mcal-li-d">${dl}</span><div class="mcal-li-r"><span class="mcal-li-n"></span><span class="mcal-li-t">${fmtMoney(u.total)}원</span></div><div class="mcal-li-full"></div></div>`).join('');
  }
  box.innerHTML=h;
  if(panel&&lm&&_MCAL.sel){ // 목록에서 누른 날의 카드는 그 줄(들) 바로 아래로 펼쳐진다
    const rows=box.querySelectorAll(`.mcal-li[data-mcal-d="${_MCAL.sel}"]`);
    if(rows.length)rows[rows.length-1].after(panel);
  }
  mcalFitList();
}
// 폰 목록 줄: 이름은 한 줄에 들어가는 만큼만 + '외 N명 ⌄'(⌄만 누르면 그 줄 아래로 이름 전체, 줄을 누르면 날짜 카드) — 금액은 같은 줄 오른쪽 끝
function mcalFitList(){
  document.querySelectorAll('#mcalList .mcal-li').forEach(li=>{
    const nm=li.querySelector('.mcal-li-n'),full=li.querySelector('.mcal-li-full');if(!nm)return;
    const names=li.dataset.names.split('|'),k=li.dataset.k,open=_MCAL.ln.has(k),n=names.length;
    const sp=a=>a.map(x=>`<span>${escapeHtml(x)}</span>`).join(', ');
    nm.innerHTML=sp(names);full.innerHTML='';
    if(nm.clientWidth<=0)return;                                    // 목록이 안 보일 땐 건너뜀
    if(nm.scrollWidth<=nm.clientWidth+1)return;                     // 전부 한 줄에 들어감 — ⌄ 없음
    let use=1;
    for(let c=n-1;c>=1;c--){
      nm.innerHTML=`${sp(names.slice(0,c))} <button type="button" class="mcal-ln${open?' open':''}" data-mcal-ln="${escapeHtml(k)}" aria-expanded="${open}"><b>외 ${n-c}명</b><em>⌄</em></button>`;
      if(nm.scrollWidth<=nm.clientWidth+1){use=c;break;}
      use=0;
    }
    if(!use){nm.innerHTML=`<button type="button" class="mcal-ln${open?' open':''}" data-mcal-ln="${escapeHtml(k)}" aria-expanded="${open}"><b>${escapeHtml(names[0])} 외 ${n-1}명</b><em>⌄</em></button>`;}
    if(open)full.innerHTML=`<div class="mcal-li-fb">${sp(names)}</div>`;
  });
}
// 월 요약(거른 사람 반영): 만남 횟수·함께한 사람 수·총 지출·자주 만난 사람
function _mcalMonthSummary(){
  const units=[];
  for(const [d,l] of _mcalByDate())if(_mcalInScope(d))units.push(...l);
  const cnt=new Map();
  for(const u of units)for(const n of u.others)cnt.set(n,(cnt.get(n)||0)+1);
  const top=[...cnt.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'ko')).slice(0,5);
  return {count:units.length,people:cnt.size,total:units.reduce((x,u)=>x+(u.total||0),0),top};
}
function mcalPaintPanel(){
  const box=document.getElementById('mcalPanel');if(!box)return;
  if(!_MCAL.sel){
    // 월 수치(만남·사람·총 지출)는 헤더 부제에, 여기엔 '자주 간 곳'과 같은 칩(.psn-pchip)
    const sm=_mcalMonthSummary();
    if(!sm.count){box.innerHTML=`<div class="mcal-empty">${_MCAL.scope==='month'?'이 달은':_MCAL.scope==='year'?'이 해는':'전체 기간에'} 만남이 없어요.</div>`;return;}
    box.innerHTML=''
      +(sm.top.length?`<div class="psn-places"><div class="psn-places-l">자주 만난 사람</div><div class="psn-pchips">${sm.top.map(([n,c])=>`<button type="button" class="psn-pchip" data-mcal-add="${escapeHtml(n)}"><span>${escapeHtml(n)}</span><em>${c}회</em></button>`).join('')}</div></div>`:'')
      +`<div class="mcal-hint">${_mcalListMode()?'줄':'날짜'}을 누르면 그날 만남이 나와요</div>`;
    return;
  }
  // 그날 카드 = 사람 탭 기록 카드(.dpx-record-card)와 같은 모양: 날짜 → 참석자·합계 한 줄 → 영수증 줄(아이콘·가게·차수/시간·금액)
  const us=(_mcalByDate().get(_MCAL.sel))||[];
  const [y,m,d]=_MCAL.sel.split('-').map(Number);
  const wd=_MCAL_W[new Date(y,m-1,d).getDay()];
  if(!us.length){box.innerHTML=`<div class="mcal-empty">${m}월 ${d}일(${wd})은 만남이 없어요.</div>`;return;}
  box.innerHTML=`<div class="dpx-record-list">`+us.map((u,ui)=>{
    // 지출 내역 줄·품목 표 = 사람 탭 기록 카드(더치페이 기록 카드)와 같은 함수(_dpxRowsHtml) — 줄마다 결제자·참석자, 눌러서 품목 표
    const rows=_dpxRowsHtml({id:u.id,recs:u.recs},_MCAL.dpx,{time:r=>_mcalRecTime(r,u)});
    // 날짜 옆 채운 삼각형 = 카드 전체 펼치기/접기(더치페이 기록 카드와 같은 ▲/▼), 줄을 하나라도 펼치면 맨 아래에 구분선 + ▲ 전체 접기
    const uids=_mcalUids(u),nOpen=uids.filter(i=>_MCAL.dpx.rc.has(i)).length,allOpen=uids.length>0&&nOpen===uids.length;
    const fold=uids.length?`<button type="button" class="mcal-fold" data-mcal-fold="${escapeHtml(u.id)}" data-act="toggle" aria-label="${allOpen?'전체 접기':'전체 펼치기'}" title="${allOpen?'전체 접기':'전체 펼치기'}">${allOpen?_MCAL_TUP:_MCAL_TDN}</button>`:'';
    const foot=uids.length?`<div class="mcal-ft${nOpen?' show':''}"><button type="button" data-mcal-fold="${escapeHtml(u.id)}" data-act="none">${_MCAL_TUP}전체 접기</button></div>`:'';
    return `<div class="dpx-record-card mcal-dc" data-k="${escapeHtml(u.id)}"><div class="mcal-dh"><div class="mcal-hl">${ui===0?`<div class="dpx-rc-date">${m}월 ${d}일 (${wd})${us.length>1?` · 만남 ${us.length}회`:''}</div>`:''}${fold}</div><div class="mcal-pr" data-k="${escapeHtml(u.id)}"><div class="dpx-rc-total">${fmtMoney(u.total)}원</div></div></div>${rows}${foot}</div>`;
  }).join('')+`</div>`;
}
const _MCAL_TUP='<svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M6 2.6 11 9.4H1z"/></svg>',_MCAL_TDN='<svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M6 9.4 1 2.6h10z"/></svg>';
// 카드의 영수증 줄 중 품목 표가 있어 펼칠 수 있는 줄의 id(_dpxRowsHtml과 같은 규칙)
function _mcalUids(u){const sid=String(u.id).replace(/[^a-zA-Z0-9_]/g,'');return u.recs.filter(r=>(r.items||[]).length).map(r=>`${sid}_${String(r.id).replace(/[^a-zA-Z0-9_]/g,'')}`);}
// 하단 '전체 접기'로 카드가 짧아졌을 때 카드 머리(날짜 줄)가 화면 밖이면 머리가 보이도록만 올린다(이미 보이면 가만히)
function mcalScrollCard(id){
  const card=[...document.querySelectorAll('#mcalPanel .mcal-dc')].find(e=>e.dataset.k===id),sc=_mcalScroller();if(!card||!sc)return;
  const cr=card.getBoundingClientRect(),sr=sc.getBoundingClientRect();
  const nav=document.querySelector('.mcal.mcal-vl .dpx-hist-month-nav'),navH=(_isMobileLayout()&&nav&&getComputedStyle(nav).position==='sticky')?nav.getBoundingClientRect().height:0;
  const edge=sr.top+navH;
  if(cr.top<edge+4)sc.scrollBy({top:cr.top-edge-12,behavior:'smooth'});
}
// 줄을 하나씩 펼치거나 접으면(카드를 다시 그리지 않음) 날짜 옆 삼각형·하단 '전체 접기'를 지금 상태에 맞춘다
function mcalSyncFold(card){
  if(!card)return;
  const wraps=card.querySelectorAll('.dpx-rc-receipt-wrap'),open=card.querySelectorAll('.dpx-rc-receipt-wrap.dpx-open').length,all=wraps.length>0&&open===wraps.length;
  const f=card.querySelector('.mcal-fold'),ft=card.querySelector('.mcal-ft');
  if(f){f.innerHTML=all?_MCAL_TUP:_MCAL_TDN;const lb=all?'전체 접기':'전체 펼치기';f.setAttribute('aria-label',lb);f.title=lb;}
  if(ft)ft.classList.toggle('show',open>0);
}
function mcalPaintAll(){mcalPaintChips();mcalPaintGrid();mcalPaintPanel();if(!_isMobileLayout()&&typeof renderSide==='function')renderSide();} // 왼쪽 목록의 거른 사람 표시도 맞춘다

// 폰: 날짜 카드가 아래 탭바에 가려질 때만 최소한으로 올린다(달력 머리가 헤더 밑으로 잘려 들어가지 않게 — 카드 머리가 화면 중간쯤에 오면 멈춤)
function mcalRevealPanel(){
  const pn=document.getElementById('mcalPanel');if(!pn)return;
  let sc=pn.parentElement;while(sc&&!(sc.scrollHeight>sc.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(sc).overflowY)))sc=sc.parentElement;
  if(!sc)return;
  const room=window.innerHeight-90,top=pn.getBoundingClientRect().top;       // 90 = 아래 탭바
  if(top<room-160)return;                                                  // 카드 머리가 이미 충분히 보임
  const hd=[...document.querySelectorAll('.main-top')].find(e=>e.getClientRects().length),hb=hd?hd.getBoundingClientRect().bottom:0;
  const cal=document.querySelector('.dpx-hist-month-nav'),limit=cal?cal.getBoundingClientRect().top-hb:0; // 달력 머리는 헤더 밑으로 못 들어가게
  const want=top-(room-160);
  sc.scrollBy({top:Math.min(want,Math.max(0,limit)),behavior:'smooth'});
}
// PC: 날짜를 누르면 날짜 카드 제목이 화면 위쪽에 오도록 내려 주고, 선택을 풀거나 달을 바꾸면 달력 맨 위로
function _mcalScroller(){const pn=document.getElementById('mcalPanel');let sc=pn&&pn.parentElement;while(sc&&!(sc.scrollHeight>sc.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(sc).overflowY)))sc=sc.parentElement;return sc||null;}
function mcalScrollPC(toPanel){
  const sc=_mcalScroller();if(!sc)return;
  if(!toPanel){sc.scrollTo({top:0,behavior:'smooth'});return;}
  const pn=document.getElementById('mcalPanel');if(!pn)return;
  sc.scrollBy({top:pn.getBoundingClientRect().top-sc.getBoundingClientRect().top-12,behavior:'smooth'});
}
// 왼쪽 사람 목록(PC)에서 이름을 누르면 달력을 유지한 채 그 사람으로 거르기(다시 누르면 해제)
function mcalTogglePerson(name){
  if(!name)return;
  if(_MCAL.filt.includes(name))_MCAL.filt=_MCAL.filt.filter(n=>n!==name);else _MCAL.filt.push(name);
  mcalPaintAll();
}
function mcalMove(delta){
  if(_MCAL.scope==='all')return;
  _MCAL.dpx.rc.clear();
  const [y,m]=_MCAL.ym.split('-').map(Number);
  const n=_MCAL.scope==='year'?new Date(y+delta,m-1,1):new Date(y,m-1+delta,1);
  _MCAL.ym=`${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}`;
  _MCAL.sel=''; // 달을 바꾸면 월 요약으로
  mcalPaintGrid();mcalPaintPanel();
  if(!_isMobileLayout())mcalScrollPC(false);
}
function mcalSuggest(q){
  const box=document.getElementById('mcalSug');if(!box)return;
  const qx=document.querySelector('[data-mcal-qx]');if(qx)qx.classList.toggle('vis',!!String(q||'').length);
  const s=String(q||'').trim();
  if(!s){box.hidden=true;box.innerHTML='';return;}
  const all=_mcalNameList().filter(n=>!_MCAL.filt.includes(n));
  const list=(_isChoQuery(s)?all.filter(n=>_toCho(n).includes(_normChoQuery(s))):all.filter(n=>n.toLowerCase().includes(s.toLowerCase()))).slice(0,8);
  box.innerHTML=list.length?list.map(n=>`<button type="button" class="mcal-sg" data-mcal-add="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join(''):`<div class="mcal-sg-none">함께한 사람이 없어요</div>`;
  box.hidden=false;
}
function mcalAdd(name){
  if(!name||_MCAL.filt.includes(name))return;
  _MCAL.filt.push(name);
  const q=document.getElementById('mcalQ');if(q)q.value='';
  mcalSuggest('');mcalPaintAll();
}

// renderDetail이 !selectedId && _personMode && _mcalOn 일 때 부른다.
function mcalRender(body,eye,title,sub,periodSlot){
  mcalInit();
  if(periodSlot)periodSlot.innerHTML='';
  eye.innerHTML=`<button class="back-to-summary psn-crumb" id="backToSummaryBtn" type="button"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>사람</button><span class="psn-eye-ic">Receipt DB</span>`;
  document.getElementById('backToSummaryBtn')?.addEventListener('click',()=>{_mobileListMode='list';selectedId=null;renderSide();renderDetail();});
  title.textContent='만남';
  sub.textContent='';
  const chev=d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  body.innerHTML=`<div class="dpx-root mcal" id="mcalRoot">
    <div class="mcal-sent" id="mcalSent"></div><div class="dpx-hist-month-nav"><div class="dpx-hmn-header"><button type="button" class="dpx-hmn-arr" data-mcal-mv="-1" aria-label="이전 달">${chev('m15 18-6-6 6-6')}</button><span class="dpx-hmn-label dpx-static" id="mcalLabel"></span><button type="button" class="dpx-hmn-arr" data-mcal-mv="1" aria-label="다음 달">${chev('m9 18 6-6-6-6')}</button><button type="button" class="dpx-hmn-all" id="mcalToday" data-mcal-today>오늘</button></div></div>
    <div class="mcal-vseg" id="mcalVseg"></div>
    <div class="mcal-flt"><div class="search-wrap mcal-q"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input id="mcalQ" type="text" autocomplete="off" placeholder="이름·초성으로 사람 거르기" aria-label="사람 거르기"><button type="button" class="search-clear" data-mcal-qx tabindex="-1" aria-label="입력 지우기"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button><div class="mcal-sug" id="mcalSug" hidden></div></div><div class="mcal-chips" id="mcalChips"></div></div>
    <div class="mcal-cal"><div class="mcal-dow"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div><div class="mcal-grid" id="mcalGrid"></div></div>
    <div class="mcal-list" id="mcalList"></div>
    <div class="mcal-panel" id="mcalPanel"></div>
  </div>`;
  mcalPaintAll();
  if(typeof _setMobPersonView==='function')_setMobPersonView(true);
}
function mcalOpen(){
  mcalInit();
  _mcalOn=true;selectedId=null;
  if(_isMobileLayout())_mobileListMode='detail';
  renderSide();renderDetail();
}

(function(){
  document.addEventListener('click',e=>{
    const chip=e.target.closest('#personScope [data-mcal]');
    if(chip){e.preventDefault();mcalOpen();return;}
    const root=e.target.closest('#mcalRoot');
    if(!root){return;}
    let t;
    if((t=e.target.closest('[data-mcal-ln]'))){e.stopPropagation();const k=t.dataset.mcalLn;_MCAL.ln.has(k)?_MCAL.ln.delete(k):_MCAL.ln.add(k);mcalFitList();return;} // ⌄ = 이름만 펼침(날짜 카드는 열지 않음)
        if((t=e.target.closest('[data-mcal-view]'))){ // 달력·월·연·전체 — 범위가 바뀌면 고른 날·펼침은 풀고 월 요약으로
      const k=t.dataset.mcalView;_MCAL.scope=(k==='year'||k==='all')?k:'month';if(k==='cal'||k==='list')_MCAL.view=k;
      _MCAL.sel='';_MCAL.dpx.rc.clear();mcalPaintGrid();mcalPaintPanel();return;}
    if((t=e.target.closest('[data-mcal-mv]'))){mcalMove(+t.dataset.mcalMv);return;}
    if(e.target.closest('[data-mcal-today]')){const n=_todayYMD();_MCAL.ym=_MCAL.scope==='year'?n.slice(0,4)+_MCAL.ym.slice(4):n.slice(0,7);_MCAL.sel='';_MCAL.dpx.rc.clear();mcalPaintGrid();mcalPaintPanel();return;}
    if((t=e.target.closest('[data-mcal-d]'))){_MCAL.dpx.rc.clear();_MCAL.sel=_MCAL.sel===t.dataset.mcalD?'':t.dataset.mcalD;mcalPaintGrid();mcalPaintPanel();if(_isMobileLayout()){if(_MCAL.sel)mcalRevealPanel();}else mcalScrollPC(!!_MCAL.sel);return;} // 같은 날을 다시 누르면 월 요약으로 // 폰: 아래 목록이 화면에 들어오게
    if(e.target.closest('[data-mcal-qx]')){const q=document.getElementById('mcalQ');if(q){q.value='';q.focus();}mcalSuggest('');return;} // 입력칸 ✕ = 쓴 글자 지우기
    if((t=e.target.closest('[data-mcal-add]'))){mcalAdd(t.dataset.mcalAdd);return;}
    if((t=e.target.closest('[data-mcal-rm]'))){_MCAL.filt=_MCAL.filt.filter(n=>n!==t.dataset.mcalRm);mcalPaintAll();return;}
    if(e.target.closest('[data-mcal-clr]')){_MCAL.filt=[];mcalPaintAll();return;}
    if((t=e.target.closest('[data-mcal-fold]'))){ // 날짜 옆 삼각형 = 카드 전체 펼치기/접기, 하단 = 전체 접기
      const u=((_mcalByDate().get(_MCAL.sel))||[]).find(x=>x.id===t.dataset.mcalFold);if(!u)return;
      const ids=_mcalUids(u),all=ids.length>0&&ids.every(i=>_MCAL.dpx.rc.has(i)),none=t.dataset.act==='none';
      if(none||all)ids.forEach(i=>_MCAL.dpx.rc.delete(i));else ids.forEach(i=>_MCAL.dpx.rc.add(i));
      mcalPaintPanel();if(none)mcalScrollCard(u.id);return;
    }
    if(e.target.closest('[data-dpx="rcpt"]')||e.target.closest('[data-dpx="open"]')){ // 줄 = 품목 표 펼침, 표 안 '영수증 ›' = 영수증 화면(뒤로 = 달력)
      if(e.target.closest('[data-dpx="open"]'))_detailCrumbNext='만남';
      const card=e.target.closest('.mcal-dc');
      _psnDpxClick(e,_MCAL.dpx);mcalSyncFold(card);return;
    }
  });
  document.addEventListener('mousedown',e=>{if(e.target.closest&&e.target.closest('.mcal-sg'))e.preventDefault();}); // 눌러도 입력칸 포커스가 안 빠지게
  document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target&&e.target.matches&&e.target.matches('[data-dpx="rcpt"],.mcal-li')){e.preventDefault();e.target.click();}});
  document.addEventListener('input',e=>{if(e.target&&e.target.id==='mcalQ')mcalSuggest(e.target.value);});
  document.addEventListener('keydown',e=>{
    if(!e.target||e.target.id!=='mcalQ')return;
    if(e.key==='Enter'&&!e.isComposing){const f=document.querySelector('#mcalSug [data-mcal-add]');if(f){e.preventDefault();mcalAdd(f.dataset.mcalAdd);}}
    if(e.key==='Escape'){e.target.value='';mcalSuggest('');}
  });
  document.addEventListener('focusout',e=>{if(e.target&&e.target.id==='mcalQ')setTimeout(()=>{const b=document.getElementById('mcalSug');if(b&&document.activeElement!==document.getElementById('mcalQ')){b.hidden=true;}},160);});
  window.addEventListener('resize',()=>{if(_mcalOn&&document.getElementById('mcalRoot')){mcalPaintGrid();}});
  // 폰 목록 보기: 월 이동 줄이 헤더 밑에 붙으면(스크롤해서 sentinel이 지나가면) .stuck — 줄 높이·버튼을 줄여 목록 공간을 넓힌다
  document.addEventListener('scroll',e=>{
    const sc=e.target;if(!sc||sc.id!=='detailBody')return;
    const root=document.getElementById('mcalRoot'),sent=document.getElementById('mcalSent');if(!root||!sent)return;
    const on=root.classList.contains('mcal-vl')&&sent.getBoundingClientRect().top<sc.getBoundingClientRect().top-1;
    if(root.classList.contains('stuck')!==on)root.classList.toggle('stuck',on);
  },{capture:true,passive:true});
})();
