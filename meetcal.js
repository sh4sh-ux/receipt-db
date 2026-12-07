/* 만남 달력 — 사람 탭의 [만남] 칩. 읽기 전용 월 달력(며칠에 누구를 만났는지 한눈에).
 * ⚠️ 저장·Dropbox·동기화는 건드리지 않는다. 만남 묶음 규칙은 기존 _mtgUnits(사람 탭과 같은 함수)를 그대로 쓴다.
 * 참석자 이름에는 항상 나를 포함한다(맨 뒤) — 인원수 계산이 어긋나지 않게. 클래스 접두어 mcal- (meetcal.css). */
let _mcalOn=false;
const _MCAL={ym:'',sel:'',filt:[],open:new Set(),rc:new Set(),inited:false};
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
        inner=`<div class="mcal-dots">${us.slice(0,4).map(()=>'<i class="mcal-dot"></i>').join('')}</div>`;
      }
    }
    h+=`<button type="button" class="mcal-c${pc?' pc':''}${col===0?' sun':col===6?' sat':''}${ds===today?' today':''}${ds===_MCAL.sel?' sel':''}" data-mcal-d="${ds}" aria-label="${M}월 ${dn}일${us.length?` 만남 ${us.length}회`:''}"><span class="mcal-n">${dn}</span>${inner}</button>`;
  }
  grid.innerHTML=h;
  grid.querySelectorAll('.mcal-ev[data-alt]').forEach(e=>{const a=e.dataset.alt;if(a&&e.scrollWidth>e.clientWidth+1)e.textContent=a;}); // 좁은 칸: 이름이 잘리면 '첫이름 외 N명'
  const lb=document.getElementById('mcalLabel');if(lb)lb.textContent=`${Y}년 ${M}월`;
  const tb=document.getElementById('mcalToday');if(tb)tb.classList.toggle('dpx-on',_MCAL.ym===_todayYMD().slice(0,7));
  const sub=document.getElementById('mainSub');if(sub){const sm=_mcalMonthSummary();sub.textContent=sm.count?`${M}월 · 만남 ${sm.count}회 · ${sm.people}명 · ${fmtMoney(sm.total)}원`:`${M}월 · 만남 없음`;}if(sub&&_MCAL.filt.length)sub.textContent+=(_MCAL.filt.length?` · ${_MCAL.filt.join('·')}와 함께`:'');
}
// 월 요약(거른 사람 반영): 만남 횟수·함께한 사람 수·총 지출·자주 만난 사람
function _mcalMonthSummary(){
  const units=[];
  for(const [d,l] of _mcalByDate())if(d.slice(0,7)===_MCAL.ym)units.push(...l);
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
    if(!sm.count){box.innerHTML=`<div class="mcal-empty">이 달은 만남이 없어요.</div>`;return;}
    box.innerHTML=''
      +(sm.top.length?`<div class="psn-places"><div class="psn-places-l">자주 만난 사람</div><div class="psn-pchips">${sm.top.map(([n,c])=>`<button type="button" class="psn-pchip" data-mcal-add="${escapeHtml(n)}"><span>${escapeHtml(n)}</span><em>${c}회</em></button>`).join('')}</div></div>`:'')
      +`<div class="mcal-hint">날짜를 누르면 그날 만남이 나와요</div>`;
    return;
  }
  // 그날 카드 = 사람 탭 기록 카드(.dpx-record-card)와 같은 모양: 날짜 → 참석자·합계 한 줄 → 영수증 줄(아이콘·가게·차수/시간·금액)
  const us=(_mcalByDate().get(_MCAL.sel))||[];
  const [y,m,d]=_MCAL.sel.split('-').map(Number);
  const wd=_MCAL_W[new Date(y,m-1,d).getDay()];
  if(!us.length){box.innerHTML=`<div class="mcal-empty">${m}월 ${d}일(${wd})은 만남이 없어요.</div>`;return;}
  box.innerHTML=`<div class="dpx-record-list">`+us.map((u,ui)=>{
    const ord=u.recs.length>=2;
    const rows=u.recs.map((r,i)=>{
      const tl=_mcalRecTime(r,u),meta=[ord?`${i+1}차`:'',tl].filter(Boolean).join(' · ');
      const ic=typeof _dpxIcon==='function'?_dpxIcon(r.category||autocategorize(r.store)||'기타'):'';
      // 줄을 누르면 사람 탭 기록 카드처럼 품목 표가 펼쳐진다(표 안 '영수증 ›'이 영수증 화면으로)
      const its=r.items||[],rid=escapeHtml(r.id),rop=_MCAL.rc.has(r.id);
      const trs=its.map(it=>{const a=it.amount||0,neg=a<0;return `<tr><td${neg?' class="dpx-rc-neg"':''}>${escapeHtml(it.name||'')}</td><td class="dpx-rc-qty">${it.quantity||1}</td><td class="dpx-rc-unit${neg?' dpx-rc-neg':''}">${it.unitPrice?fmtMoney(it.unitPrice):''}</td><td${neg?' class="dpx-rc-neg"':''}>${fmtMoney(a)}</td></tr>`;}).join('');
      const sm=its.reduce((a,it)=>a+(it.amount||0),0),df=sm-(r.total||0);
      const audit=its.length?(df===0?`<span class="dpx-receipt-audit dpx-ok">✓ 합계 일치</span>`:`<span class="dpx-receipt-audit dpx-bad">합계 ${df>0?'+':'−'}${fmtMoney(Math.abs(df))}원 차이</span>`):'';
      const tbl=its.length?`<div class="dpx-rc-receipt-wrap${rop?' dpx-open':''}"><table class="dpx-rc-receipt-tbl"><colgroup><col><col><col><col></colgroup><thead><tr><th>품목명</th><th>수량</th><th>단가</th><th>금액</th></tr></thead><tbody>${trs}</tbody><tfoot><tr><td><span class="dpx-rc-foot-summary">합계${audit}</span></td><td colspan="2" class="dpx-rc-foot-cell"><button type="button" class="dpx-rc-foot-link" data-mcal-open="${rid}">영수증<span class="dpx-rc-foot-arrow">›</span></button></td><td>${fmtMoney(sm)}</td></tr></tfoot></table></div>`:'';
      const chev=tbl?`<span class="dpx-rc-chev${rop?' dpx-open':''}"><svg viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`:'';
      return `<div class="dpx-rc-item-row dpx-rc-3line" role="button" tabindex="0" ${tbl?`data-mcal-rc="${rid}"`:`data-mcal-open="${rid}"`}><span class="dpx-pay-ic">${ic}</span><div class="dpx-rc-item-info"><div class="dpx-rc-item-name-row"><span class="dpx-rc-item-name">${escapeHtml(r.store||'(매장명 없음)')}</span></div>${meta?`<div class="dpx-rc-item-meta">${escapeHtml(meta)}</div>`:''}</div>${chev}<span class="dpx-rc-item-amt">${fmtMoney(r.total||0)}원</span></div>${tbl}`;}).join('');
    return `<div class="dpx-record-card mcal-dc"><div class="mcal-dh">${ui===0?`<div class="dpx-rc-date">${m}월 ${d}일 (${wd})${us.length>1?` · 만남 ${us.length}회`:''}</div>`:''}<div class="mcal-pr" data-k="${escapeHtml(u.id)}" data-names="${escapeHtml(u.names.join('|'))}"><div class="mcal-pn"><span class="mcal-l">참석자</span><span class="mcal-nm">${escapeHtml(u.names.join(' · '))}</span></div><div class="dpx-rc-total">${fmtMoney(u.total)}원</div></div><div class="mcal-fullbox"></div></div>${rows}</div>`;
  }).join('')+`</div>`;
  mcalFit();
}
// 이름이 한 줄에 다 들어가면 그대로, 넘치면 '첫 이름 외 N명 ⌄' — 누르면 아래로 펼침(이름은 쪼개지지 않게 이름 단위 줄바꿈)
function mcalFit(){
  document.querySelectorAll('#mcalPanel .mcal-pr').forEach(mt=>{
    const names=mt.dataset.names.split('|'),nm=mt.querySelector('.mcal-nm'),box=mt.nextElementSibling;
    const first=names[0]; // 적은 순서의 첫 사람
    nm.innerHTML=escapeHtml(names.join(' · '));box.innerHTML='';
    if(nm.scrollWidth<=nm.clientWidth+1)return;
    const open=_MCAL.open.has(mt.dataset.k);
    nm.innerHTML=`<button type="button" class="mcal-tg${open?' open':''}" data-mcal-tg aria-expanded="${open}"><b>${escapeHtml(first)} 외 ${names.length-1}명</b><em><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></em></button>`;
    if(open)box.innerHTML=`<div class="mcal-full">${names.map(n=>`<span>${escapeHtml(n)}</span>`).join('')}</div>`;
  });
}
function mcalPaintAll(){mcalPaintChips();mcalPaintGrid();mcalPaintPanel();}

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
function mcalMove(delta){
  _MCAL.rc.clear();
  const [y,m]=_MCAL.ym.split('-').map(Number);
  const n=new Date(y,m-1+delta,1);
  _MCAL.ym=`${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}`;
  _MCAL.sel=''; // 달을 바꾸면 월 요약으로
  mcalPaintGrid();mcalPaintPanel();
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
    <div class="dpx-hist-month-nav"><div class="dpx-hmn-header"><button type="button" class="dpx-hmn-arr" data-mcal-mv="-1" aria-label="이전 달">${chev('m15 18-6-6 6-6')}</button><span class="dpx-hmn-label dpx-static" id="mcalLabel"></span><button type="button" class="dpx-hmn-arr" data-mcal-mv="1" aria-label="다음 달">${chev('m9 18 6-6-6-6')}</button><button type="button" class="dpx-hmn-all" id="mcalToday" data-mcal-today>오늘</button></div></div>
    <div class="mcal-flt"><div class="search-wrap mcal-q"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input id="mcalQ" type="text" autocomplete="off" placeholder="이름·초성으로 사람 거르기" aria-label="사람 거르기"><button type="button" class="search-clear" data-mcal-qx tabindex="-1" aria-label="입력 지우기"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button><div class="mcal-sug" id="mcalSug" hidden></div></div><div class="mcal-chips" id="mcalChips"></div></div>
    <div class="mcal-cal"><div class="mcal-dow"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div><div class="mcal-grid" id="mcalGrid"></div></div>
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
    if((t=e.target.closest('[data-mcal-mv]'))){mcalMove(+t.dataset.mcalMv);return;}
    if(e.target.closest('[data-mcal-today]')){const n=_todayYMD();_MCAL.ym=n.slice(0,7);_MCAL.sel='';_MCAL.rc.clear();mcalPaintGrid();mcalPaintPanel();return;}
    if((t=e.target.closest('[data-mcal-d]'))){_MCAL.rc.clear();_MCAL.sel=_MCAL.sel===t.dataset.mcalD?'':t.dataset.mcalD;mcalPaintGrid();mcalPaintPanel();if(_MCAL.sel&&_isMobileLayout())mcalRevealPanel();return;} // 같은 날을 다시 누르면 월 요약으로 // 폰: 아래 목록이 화면에 들어오게
    if(e.target.closest('[data-mcal-qx]')){const q=document.getElementById('mcalQ');if(q){q.value='';q.focus();}mcalSuggest('');return;} // 입력칸 ✕ = 쓴 글자 지우기
    if((t=e.target.closest('[data-mcal-add]'))){mcalAdd(t.dataset.mcalAdd);return;}
    if((t=e.target.closest('[data-mcal-rm]'))){_MCAL.filt=_MCAL.filt.filter(n=>n!==t.dataset.mcalRm);mcalPaintAll();return;}
    if(e.target.closest('[data-mcal-clr]')){_MCAL.filt=[];mcalPaintAll();return;}
    if((t=e.target.closest('[data-mcal-tg]'))){
      const mt=t.closest('.mcal-pr'),k=mt.dataset.k;
      _MCAL.open.has(k)?_MCAL.open.delete(k):_MCAL.open.add(k);
      mcalFit();return;
    }
    if((t=e.target.closest('[data-mcal-rc]'))){
      const id=t.dataset.mcalRc,w=t.nextElementSibling;if(!w||!w.classList.contains('dpx-rc-receipt-wrap'))return;
      const op=w.classList.toggle('dpx-open');t.querySelector('.dpx-rc-chev')?.classList.toggle('dpx-open',op);
      op?_MCAL.rc.add(id):_MCAL.rc.delete(id);return;
    }
    if((t=e.target.closest('[data-mcal-open]'))){_detailCrumbNext='만남';selectReceipt(t.dataset.mcalOpen);return;}
  });
  document.addEventListener('mousedown',e=>{if(e.target.closest&&e.target.closest('.mcal-sg'))e.preventDefault();}); // 눌러도 입력칸 포커스가 안 빠지게
  document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target&&e.target.matches&&e.target.matches('[data-mcal-open],[data-mcal-rc]')){e.preventDefault();e.target.click();}});
  document.addEventListener('input',e=>{if(e.target&&e.target.id==='mcalQ')mcalSuggest(e.target.value);});
  document.addEventListener('keydown',e=>{
    if(!e.target||e.target.id!=='mcalQ')return;
    if(e.key==='Enter'&&!e.isComposing){const f=document.querySelector('#mcalSug [data-mcal-add]');if(f){e.preventDefault();mcalAdd(f.dataset.mcalAdd);}}
    if(e.key==='Escape'){e.target.value='';mcalSuggest('');}
  });
  document.addEventListener('focusout',e=>{if(e.target&&e.target.id==='mcalQ')setTimeout(()=>{const b=document.getElementById('mcalSug');if(b&&document.activeElement!==document.getElementById('mcalQ')){b.hidden=true;}},160);});
  window.addEventListener('resize',()=>{if(_mcalOn&&document.getElementById('mcalRoot')){mcalPaintGrid();mcalFit();}});
})();
