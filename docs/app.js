'use strict';

/* ================= 기본 설정 ================= */
const KEY = 'gagyebu-v1';
const DEFAULT_CATS = {
  expense: [
    ['food', '🍚', '식비'], ['cafe', '☕', '카페·간식'], ['transport', '🚌', '교통'],
    ['house', '🏠', '주거·통신'], ['living', '🛒', '생활용품'], ['shopping', '👕', '쇼핑'],
    ['health', '💊', '의료·건강'], ['leisure', '🎬', '문화·여가'], ['edu', '📚', '교육'],
    ['gift', '🎁', '경조사·선물'], ['etc', '💳', '기타'],
  ],
  income: [
    ['salary', '💰', '월급'], ['allowance', '🎉', '용돈'], ['finance', '📈', '금융수입'],
    ['side', '💵', '부수입'], ['ietc', '🧾', '기타'],
  ],
};
const mkCats = list => list.map(([id, icon, name]) => ({ id, icon, name }));

/* ================= 유틸 ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const nf = new Intl.NumberFormat('ko-KR');
const num = n => nf.format(Math.round(n));
const won = n => num(n) + '원';
const signed = n => (n > 0 ? '+' : n < 0 ? '-' : '') + won(Math.abs(n));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mkOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function compact(n) {
  n = Math.round(n);
  if (n >= 1e8) return trim(n / 1e8) + '억';
  if (n >= 1e5) return trim(n / 1e4) + '만';
  return num(n);
}
function trim(x) { return (x >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toString(); }

/* ================= 데이터 ================= */
function validTx(t) {
  return t && typeof t === 'object' && (t.type === 'income' || t.type === 'expense') &&
    Number.isFinite(+t.amount) && +t.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date);
}
function normalize(s = {}) {
  const cats = type => (Array.isArray(s.cats?.[type]) && s.cats[type].length
    ? s.cats[type].filter(c => c && c.id && c.name).map(c => ({ id: String(c.id), icon: String(c.icon || '•'), name: String(c.name) }))
    : mkCats(DEFAULT_CATS[type]));
  return {
    tx: (Array.isArray(s.tx) ? s.tx : []).filter(validTx).map(t => ({
      id: String(t.id || uid()), type: t.type, amount: Math.round(+t.amount), cat: String(t.cat || ''),
      date: t.date, memo: String(t.memo || '').slice(0, 60), createdAt: +t.createdAt || Date.now(),
    })),
    cats: { expense: cats('expense'), income: cats('income') },
    budget: Math.max(0, Math.round(+s.budget || 0)),
    theme: ['light', 'dark'].includes(s.theme) ? s.theme : 'system',
  };
}
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) { /* ignore */ }
  return normalize();
}
let persisted = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { toast('저장에 실패했어요. 저장 공간을 확인해 주세요.'); }
  if (!persisted && navigator.storage?.persist) { persisted = true; navigator.storage.persist().catch(() => {}); }
}

let state = load();
const ui = {
  cur: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
  tab: 'list',
  filter: { type: 'all', cat: null, q: '' },
  statType: 'expense',
  selDay: null,
  sheet: { id: null, type: 'expense', cat: null },
};

const catOf = (type, id) => state.cats[type].find(c => c.id === id) || { id, icon: '❔', name: '미분류' };
const monthTx = () => { const mk = mkOf(ui.cur); return state.tx.filter(t => t.date.startsWith(mk)); };
const sumOf = (list, type) => list.reduce((a, t) => a + (t.type === type ? t.amount : 0), 0);
const isThisMonth = () => mkOf(ui.cur) === mkOf(new Date());
const sortTx = list => list.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

/* ================= 공통 렌더 ================= */
function render() {
  $('#monthLabel').textContent = `${ui.cur.getFullYear()}년 ${ui.cur.getMonth() + 1}월`;
  $$('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + ui.tab; });
  $('.fab').hidden = ui.tab === 'settings';
  $('.top').hidden = ui.tab === 'settings';
  ({ list: renderList, cal: renderCal, stats: renderStats, settings: renderSettings })[ui.tab]();
}

function summaryHTML() {
  const tx = monthTx();
  const inc = sumOf(tx, 'income'), exp = sumOf(tx, 'expense'), net = inc - exp;
  let budget = '';
  if (state.budget > 0) {
    const pct = exp / state.budget * 100;
    const left = state.budget - exp;
    const [lvl, icon, label] = pct >= 100 ? ['bad', '✕', '예산 초과'] : pct >= 80 ? ['warn', '!', '예산 주의'] : ['good', '✓', '예산 여유'];
    let perDay = '';
    if (isThisMonth() && left > 0) {
      const dim = new Date(ui.cur.getFullYear(), ui.cur.getMonth() + 1, 0).getDate();
      const daysLeft = dim - new Date().getDate() + 1;
      perDay = ` · 하루 ${won(left / daysLeft)}씩 쓸 수 있어요`;
    }
    budget = `<div class="budget">
      <div class="budget-top"><span class="badge ${lvl}"><span aria-hidden="true">${icon}</span>${label}</span>
        <span>${left >= 0 ? `${won(left)} 남음` : `${won(-left)} 초과`}</span></div>
      <div class="meter" role="meter" aria-label="예산 사용률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}">
        <div class="fill ${lvl}" style="width:${Math.min(100, pct)}%"></div></div>
      <div class="budget-sub">예산 ${won(state.budget)} 중 ${Math.round(pct)}% 사용${perDay}</div>
    </div>`;
  }
  return `<div class="card summary">
    <div class="sum-row">
      <div><span class="lbl">수입</span><strong class="inc">${won(inc)}</strong></div>
      <div><span class="lbl">지출</span><strong>${won(exp)}</strong></div>
      <div><span class="lbl">합계</span><strong class="${net < 0 ? 'neg' : ''}">${signed(net)}</strong></div>
    </div>${budget}</div>`;
}

function itemHTML(t) {
  const c = catOf(t.type, t.cat);
  return `<button class="item" data-action="edit" data-id="${esc(t.id)}">
    <span class="ic" aria-hidden="true">${esc(c.icon)}</span>
    <span class="main"><span class="name">${esc(c.name)}</span>${t.memo ? `<span class="memo">${esc(t.memo)}</span>` : ''}</span>
    <span class="amt ${t.type === 'income' ? 'inc' : ''}">${t.type === 'income' ? '+' : '-'}${won(t.amount)}</span>
  </button>`;
}

function dayLabel(ds) {
  const d = parseDate(ds);
  const today = ymd(new Date());
  const yest = ymd(new Date(Date.now() - 864e5));
  const extra = ds === today ? ' · 오늘' : ds === yest ? ' · 어제' : '';
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})${extra}`;
}

function groupedHTML(list) {
  const groups = new Map();
  sortTx(list).forEach(t => { if (!groups.has(t.date)) groups.set(t.date, []); groups.get(t.date).push(t); });
  let html = '';
  for (const [date, items] of groups) {
    const inc = sumOf(items, 'income'), exp = sumOf(items, 'expense');
    html += `<div class="day"><div class="day-head"><span>${dayLabel(date)}</span><span class="totals">
      ${inc ? `<span class="inc">+${num(inc)}</span>` : ''}${exp ? `<span>-${num(exp)}</span>` : ''}</span></div>
      <div class="items">${items.map(itemHTML).join('')}</div></div>`;
  }
  return html;
}

/* ================= 내역 탭 ================= */
function renderList() {
  const f = ui.filter;
  const q = f.q.trim().toLowerCase();
  const list = monthTx().filter(t =>
    (f.type === 'all' || t.type === f.type) &&
    (!f.cat || t.cat === f.cat) &&
    (!q || t.memo.toLowerCase().includes(q) || catOf(t.type, t.cat).name.toLowerCase().includes(q)));
  const chip = (type, label) => `<button class="chip ${f.type === type && !f.cat ? 'on' : ''}" data-action="filter-type" data-type="${type}">${label}</button>`;
  const catChip = f.cat ? (() => { const c = catOf(f.type, f.cat); return `<button class="chip on" data-action="clear-cat" aria-label="${esc(c.name)} 필터 해제">${esc(c.icon)} ${esc(c.name)} ✕</button>`; })() : '';
  const el = $('#view-list');
  const hadFocus = document.activeElement?.id === 'search';
  el.innerHTML = summaryHTML() +
    `<div class="filters">${chip('all', '전체')}${chip('expense', '지출')}${chip('income', '수입')}${catChip}
      <input class="search" id="search" type="search" placeholder="🔍 메모 검색" value="${esc(f.q)}" aria-label="메모 검색"></div>` +
    (list.length ? groupedHTML(list)
      : `<div class="empty"><span class="big">📝</span>${monthTx().length ? '조건에 맞는 내역이 없어요.' : '이번 달 내역이 없어요.<br>오른쪽 아래 <b>+</b> 버튼으로 기록해 보세요.'}</div>`);
  if (hadFocus) { const s = $('#search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
}

/* ================= 달력 탭 ================= */
function renderCal() {
  const y = ui.cur.getFullYear(), m = ui.cur.getMonth();
  const first = new Date(y, m, 1).getDay();
  const dim = new Date(y, m + 1, 0).getDate();
  const today = ymd(new Date());
  if (!ui.selDay || !ui.selDay.startsWith(mkOf(ui.cur))) ui.selDay = isThisMonth() ? today : null;

  const byDay = {};
  monthTx().forEach(t => {
    const b = byDay[t.date] ??= { inc: 0, exp: 0 };
    b[t.type === 'income' ? 'inc' : 'exp'] += t.amount;
  });
  let cells = DOW.map((d, i) => `<div class="dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</div>`).join('');
  for (let i = 0; i < first; i++) cells += '<div></div>';
  for (let d = 1; d <= dim; d++) {
    const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
    const dow = (first + d - 1) % 7;
    const b = byDay[ds];
    const aria = `${m + 1}월 ${d}일` + (b ? `, 수입 ${won(b.inc)}, 지출 ${won(b.exp)}` : '');
    cells += `<button class="cell ${dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''} ${ds === today ? 'today' : ''} ${ds === ui.selDay ? 'sel' : ''}"
      data-action="pick-day" data-date="${ds}" aria-label="${aria}" aria-pressed="${ds === ui.selDay}">
      <span class="d">${d}</span>${b?.inc ? `<span class="ci">+${compact(b.inc)}</span>` : ''}${b?.exp ? `<span class="ce">-${compact(b.exp)}</span>` : ''}</button>`;
  }
  let detail = '';
  if (ui.selDay) {
    const list = monthTx().filter(t => t.date === ui.selDay);
    detail = `<div class="sel-head"><h3>${dayLabel(ui.selDay)}</h3><button class="link-btn" data-action="add-on-day">+ 이 날 추가</button></div>` +
      (list.length ? `<div class="items">${sortTx(list).map(itemHTML).join('')}</div>` : '<div class="empty" style="padding:24px">내역이 없어요.</div>');
  }
  $('#view-cal').innerHTML = summaryHTML() + `<div class="card cal"><div class="cal-grid">${cells}</div></div>` + detail;
}

/* ================= 통계 탭 ================= */
function renderStats() {
  const type = ui.statType;
  const list = monthTx().filter(t => t.type === type);
  const total = list.reduce((a, t) => a + t.amount, 0);
  const by = new Map();
  list.forEach(t => by.set(t.cat, (by.get(t.cat) || 0) + t.amount));
  const rows = [...by.entries()].sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] || 1;

  // 지난달 대비
  const prev = new Date(ui.cur.getFullYear(), ui.cur.getMonth() - 1, 1);
  const prevTotal = state.tx.filter(t => t.type === type && t.date.startsWith(mkOf(prev))).reduce((a, t) => a + t.amount, 0);
  let cmp = '';
  if (prevTotal > 0) {
    const diff = total - prevTotal;
    cmp = diff === 0 ? '지난달과 같아요' : `지난달보다 ${won(Math.abs(diff))} ${diff > 0 ? '더 ' : '덜 '}${type === 'expense' ? '썼어요' : '벌었어요'}`;
  }

  const label = type === 'expense' ? '지출' : '수입';
  $('#view-stats').innerHTML = `
    <div class="card">
      <div class="stats-head">
        <div><div class="sub">${ui.cur.getMonth() + 1}월 총 ${label}</div><p class="total-big">${won(total)}</p>${cmp ? `<div class="sub">${cmp}</div>` : ''}</div>
        <div class="seg" role="tablist">
          <button class="${type === 'expense' ? 'on' : ''}" data-action="stat-type" data-type="expense" role="tab" aria-selected="${type === 'expense'}">지출</button>
          <button class="${type === 'income' ? 'on' : ''}" data-action="stat-type" data-type="income" role="tab" aria-selected="${type === 'income'}">수입</button>
        </div>
      </div>
    </div>
    <div class="card">
      <h3>카테고리별 ${label}</h3>
      ${rows.length ? rows.map(([cat, v]) => {
        const c = catOf(type, cat);
        const pct = total ? Math.round(v / total * 100) : 0;
        return `<button class="catrow" data-action="filter-cat" data-type="${type}" data-cat="${esc(cat)}" aria-label="${esc(c.name)} ${won(v)}, ${pct}퍼센트. 내역 보기">
          <span class="ic" aria-hidden="true">${esc(c.icon)}</span>
          <span class="cr-main"><span class="cr-top"><span class="nm">${esc(c.name)}</span><span><span class="val">${won(v)}</span><span class="pct">${pct}%</span></span></span>
          <span class="hbar"><div style="width:${v / max * 100}%"></div></span></span></button>`;
      }).join('') : `<div class="empty" style="padding:24px">이번 달 ${label} 내역이 없어요.</div>`}
    </div>
    <div class="card">
      <h3>최근 6개월 ${label}</h3>
      <div class="chart-wrap" id="trend"></div>
    </div>`;
  drawTrend(type);
}

function niceMax(v) {
  if (v <= 0) return 10000;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const s of [1, 2, 2.5, 5, 10]) if (s * p >= v) return s * p;
  return 10 * p;
}

function drawTrend(type) {
  const wrap = $('#trend');
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ui.cur.getFullYear(), ui.cur.getMonth() - i, 1);
    const mk = mkOf(d);
    const v = state.tx.filter(t => t.type === type && t.date.startsWith(mk)).reduce((a, t) => a + t.amount, 0);
    months.push({ short: `${d.getMonth() + 1}월`, full: `${d.getFullYear()}년 ${d.getMonth() + 1}월`, v });
  }
  const W = Math.max(280, wrap.clientWidth || 320), H = 190;
  const padL = 40, padR = 4, padT = 22, padB = 24;
  const max = niceMax(Math.max(...months.map(m => m.v)));
  const ih = H - padT - padB, base = H - padB;
  const colW = (W - padL - padR) / months.length;
  const bw = Math.min(32, colW * 0.5);
  const yOf = v => base - v / max * ih;

  let svg = '';
  [0, 0.5, 1].forEach(f => {
    const y = yOf(max * f);
    if (f > 0) svg += `<line class="grid" x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}"/>`;
    svg += `<text class="tick" x="${padL - 6}" y="${y + 4}" text-anchor="end">${f === 0 ? '0' : compact(max * f)}</text>`;
  });
  months.forEach((m, i) => {
    const x = padL + i * colW + (colW - bw) / 2;
    const cx = x + bw / 2;
    const h = m.v / max * ih;
    const cur = i === months.length - 1;
    if (h > 0) {
      const y = base - h, r = Math.min(4, h, bw / 2);
      svg += `<path class="bar ${cur ? 'cur' : ''}" data-i="${i}" d="M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${base}Z"/>`;
      if (cur) svg += `<text class="vlabel" x="${cx}" y="${y - 6}" text-anchor="middle">${compact(m.v)}</text>`;
    }
    svg += `<text class="tick" x="${cx}" y="${H - 6}" text-anchor="middle">${m.short}</text>`;
    svg += `<rect class="hit" data-i="${i}" x="${padL + i * colW}" y="${padT - 10}" width="${colW}" height="${ih + 10}"/>`;
  });
  svg += `<line class="base" x1="${padL}" x2="${W - padR}" y1="${base}" y2="${base}"/>`;

  const label = type === 'expense' ? '지출' : '수입';
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 6개월 ${label} 막대 그래프">${svg}</svg>
    <div class="tip" id="tip"></div>
    <details class="table"><summary>표로 보기</summary><table><tr><th>월</th><th>${label}</th></tr>
      ${months.map(m => `<tr><td>${m.full}</td><td>${won(m.v)}</td></tr>`).join('')}</table></details>`;

  const tip = $('#tip', wrap), svgEl = $('svg', wrap);
  const show = i => {
    const m = months[i];
    $$('.bar', wrap).forEach(b => b.classList.toggle('hover', +b.dataset.i === i));
    const scale = svgEl.getBoundingClientRect().width / W;
    tip.textContent = `${m.full} · ${won(m.v)}`;
    tip.style.left = Math.min(Math.max((padL + i * colW + colW / 2) * scale, 70), wrap.clientWidth - 70) + 'px';
    tip.style.top = (Math.min(yOf(m.v), base) * scale) + 'px';
    tip.classList.add('show');
  };
  const hide = () => { tip.classList.remove('show'); $$('.bar', wrap).forEach(b => b.classList.remove('hover')); };
  $$('.hit', wrap).forEach(r => {
    r.addEventListener('pointerenter', () => show(+r.dataset.i));
    r.addEventListener('click', () => show(+r.dataset.i));
  });
  svgEl.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
}

/* ================= 설정 탭 ================= */
let installEvt = null;
function renderSettings() {
  const catBlock = type => `
    <div class="cat-list">${state.cats[type].map(c => `<span class="cat-pill">${esc(c.icon)} ${esc(c.name)}
      <button data-action="del-cat" data-type="${type}" data-cat="${esc(c.id)}" aria-label="${esc(c.name)} 삭제">✕</button></span>`).join('')}</div>
    <form class="add-cat" data-type="${type}">
      <input class="input emoji" name="icon" maxlength="4" placeholder="😀" aria-label="아이콘(이모지)">
      <input class="input nm" name="name" maxlength="12" placeholder="새 카테고리 이름" aria-label="카테고리 이름" required>
      <button class="btn small primary">추가</button>
    </form>`;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  $('#view-settings').innerHTML = `
    <h2 style="margin:8px 4px 12px;font-size:22px">설정</h2>
    <div class="card">
      <div class="set-row"><div><div class="label">월 예산</div><div class="desc">0이면 예산 표시를 끕니다</div></div>
        <input class="input budget-input" id="budgetInput" inputmode="numeric" value="${state.budget ? num(state.budget) : ''}" placeholder="0원" aria-label="월 예산"></div>
      <div class="set-row"><div class="label">화면 모드</div>
        <select class="input" id="themeSel" aria-label="화면 모드">
          <option value="system" ${state.theme === 'system' ? 'selected' : ''}>시스템 설정</option>
          <option value="light" ${state.theme === 'light' ? 'selected' : ''}>라이트</option>
          <option value="dark" ${state.theme === 'dark' ? 'selected' : ''}>다크</option>
        </select></div>
    </div>
    <div class="card"><h3>지출 카테고리</h3>${catBlock('expense')}</div>
    <div class="card"><h3>수입 카테고리</h3>${catBlock('income')}</div>
    <div class="card">
      <h3>데이터 관리</h3>
      <div class="btn-col">
        <button class="btn" data-action="export-json">💾 백업 파일 내보내기 (JSON)</button>
        <button class="btn" data-action="import-json">📂 백업 파일 불러오기</button>
        <button class="btn" data-action="export-csv">📄 엑셀용 CSV 내보내기</button>
        <button class="btn danger" data-action="reset">🗑️ 모든 데이터 삭제</button>
      </div>
      <p class="note">기록은 이 휴대폰 안에만 저장돼요(총 ${num(state.tx.length)}건). 앱을 지우거나 브라우저 데이터를 삭제하면 사라지니 가끔 백업해 두세요.</p>
    </div>
    ${standalone ? '' : `<div class="card"><h3>📲 홈 화면에 설치하기</h3>
      ${installEvt ? '<button class="btn primary" data-action="install" style="width:100%">앱 설치</button>' : ''}
      <p class="note">${ios
        ? '<b>iPhone</b>: Safari 하단의 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b>를 누르세요.'
        : '<b>Android</b>: Chrome 오른쪽 위 <b>⋮ 메뉴</b> → <b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누르세요.'}
      설치하면 인터넷 없이도 앱처럼 쓸 수 있어요.</p></div>`}
  `;
}

/* ================= 입력 시트 ================= */
const sheet = $('#sheet');
function openSheet({ tx = null, date = null, type = null } = {}) {
  ui.sheet = tx
    ? { id: tx.id, type: tx.type, cat: tx.cat }
    : { id: null, type: type || (ui.filter.type === 'income' ? 'income' : 'expense'), cat: null };
  $('#sheetTitle').textContent = tx ? '내역 수정' : '내역 추가';
  $('#amt').value = tx ? num(tx.amount) : '';
  $('#date').value = tx ? tx.date : (date || defaultDate());
  $('#memo').value = tx ? tx.memo : '';
  $('#delBtn').hidden = !tx;
  renderSheetType();
  sheet.showModal();
  if (!tx) setTimeout(() => $('#amt').focus(), 50);
}
function defaultDate() {
  if (ui.tab === 'cal' && ui.selDay) return ui.selDay;
  if (isThisMonth()) return ymd(new Date());
  return ymd(ui.cur);
}
function renderSheetType() {
  const s = ui.sheet;
  $$('#typeSeg button').forEach(b => { b.classList.toggle('on', b.dataset.type === s.type); b.setAttribute('aria-selected', b.dataset.type === s.type); });
  const cats = state.cats[s.type];
  if (!cats.some(c => c.id === s.cat)) s.cat = cats[0]?.id;
  $('#catGrid').innerHTML = cats.map(c => `<button type="button" class="catbtn ${c.id === s.cat ? 'on' : ''}" role="radio" aria-checked="${c.id === s.cat}" data-cat="${esc(c.id)}">
    <span class="e" aria-hidden="true">${esc(c.icon)}</span>${esc(c.name)}</button>`).join('');
  $('.amount').style.borderColor = s.type === 'income' ? 'var(--income)' : 'var(--primary)';
}
$('#typeSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  ui.sheet.type = b.dataset.type; renderSheetType();
});
$('#catGrid').addEventListener('click', e => {
  const b = e.target.closest('.catbtn'); if (!b) return;
  ui.sheet.cat = b.dataset.cat; renderSheetType();
});
const digits = v => v.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12);
function bindMoney(input) {
  input.addEventListener('input', () => { const d = digits(input.value); input.value = d ? num(+d) : ''; });
}
bindMoney($('#amt'));
$('.quick').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const add = +b.dataset.add;
  const cur = +digits($('#amt').value) || 0;
  const v = add ? Math.min(cur + add, 999999999999) : 0;
  $('#amt').value = v ? num(v) : '';
});
$('#cancelBtn').addEventListener('click', () => sheet.close());
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
$('#delBtn').addEventListener('click', () => {
  if (!confirm('이 내역을 삭제할까요?')) return;
  state.tx = state.tx.filter(t => t.id !== ui.sheet.id);
  save(); sheet.close(); render(); toast('삭제했어요');
});
$('#txForm').addEventListener('submit', e => {
  e.preventDefault();
  const amount = +digits($('#amt').value);
  const date = $('#date').value;
  if (!amount) { toast('금액을 입력해 주세요'); $('#amt').focus(); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('날짜를 선택해 주세요'); return; }
  const s = ui.sheet;
  const data = { type: s.type, amount, cat: s.cat, date, memo: $('#memo').value.trim().slice(0, 60) };
  if (s.id) {
    const t = state.tx.find(t => t.id === s.id);
    Object.assign(t, data);
  } else {
    state.tx.push({ id: uid(), createdAt: Date.now(), ...data });
  }
  save(); sheet.close();
  // 저장한 날짜의 달로 이동
  const d = parseDate(date);
  ui.cur = new Date(d.getFullYear(), d.getMonth(), 1);
  if (ui.tab === 'cal') ui.selDay = date;
  if (ui.tab === 'settings') ui.tab = 'list';
  render();
  toast(s.id ? '수정했어요' : `${s.type === 'income' ? '수입' : '지출'} ${won(amount)} 기록 완료`);
});

/* ================= 이벤트 ================= */
document.addEventListener('click', e => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) { ui.tab = tabBtn.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  switch (a) {
    case 'prev-month': ui.cur = new Date(ui.cur.getFullYear(), ui.cur.getMonth() - 1, 1); render(); break;
    case 'next-month': ui.cur = new Date(ui.cur.getFullYear(), ui.cur.getMonth() + 1, 1); render(); break;
    case 'this-month': { const d = new Date(); ui.cur = new Date(d.getFullYear(), d.getMonth(), 1); render(); break; }
    case 'add': openSheet(); break;
    case 'add-on-day': openSheet({ date: ui.selDay }); break;
    case 'edit': { const t = state.tx.find(t => t.id === el.dataset.id); if (t) openSheet({ tx: t }); break; }
    case 'filter-type': ui.filter = { ...ui.filter, type: el.dataset.type, cat: null }; render(); break;
    case 'clear-cat': ui.filter = { ...ui.filter, type: 'all', cat: null }; render(); break;
    case 'filter-cat': ui.filter = { type: el.dataset.type, cat: el.dataset.cat, q: '' }; ui.tab = 'list'; render(); window.scrollTo(0, 0); break;
    case 'pick-day': ui.selDay = el.dataset.date; render(); break;
    case 'stat-type': ui.statType = el.dataset.type; render(); break;
    case 'del-cat': delCat(el.dataset.type, el.dataset.cat); break;
    case 'export-json': exportJSON(); break;
    case 'import-json': $('#importFile').click(); break;
    case 'export-csv': exportCSV(); break;
    case 'reset':
      if (confirm('모든 내역과 설정을 삭제할까요? 되돌릴 수 없어요.') && confirm('정말 삭제할까요?')) {
        state = normalize(); save(); applyTheme(); render(); toast('모두 삭제했어요');
      }
      break;
    case 'install':
      if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; render(); }); }
      break;
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'search') { ui.filter.q = e.target.value; renderList(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'budgetInput') {
    state.budget = +digits(e.target.value) || 0; save(); toast(state.budget ? `월 예산 ${won(state.budget)}` : '예산 표시를 껐어요');
  }
  if (e.target.id === 'themeSel') { state.theme = e.target.value; save(); applyTheme(); }
});
document.addEventListener('focusin', e => { if (e.target.id === 'budgetInput' && !e.target.dataset.bound) { bindMoney(e.target); e.target.dataset.bound = 1; } });
document.addEventListener('submit', e => {
  const f = e.target.closest('.add-cat'); if (!f) return;
  e.preventDefault();
  const type = f.dataset.type;
  const name = f.elements.name.value.trim();
  const icon = f.elements.icon.value.trim() || (type === 'income' ? '💵' : '🏷️');
  if (!name) return;
  if (state.cats[type].some(c => c.name === name)) { toast('이미 있는 카테고리예요'); return; }
  state.cats[type].push({ id: uid(), icon: [...icon].slice(0, 2).join(''), name });
  save(); renderSettings(); toast(`'${name}' 추가했어요`);
});

function delCat(type, id) {
  const cats = state.cats[type];
  if (cats.length <= 1) { toast('카테고리는 최소 1개 필요해요'); return; }
  const c = catOf(type, id);
  const used = state.tx.filter(t => t.type === type && t.cat === id);
  const rest = cats.filter(x => x.id !== id);
  const target = rest.find(x => x.name === '기타') || rest[rest.length - 1];
  const msg = used.length
    ? `'${c.name}' 카테고리를 삭제할까요?\n이 카테고리의 내역 ${used.length}건은 '${target.name}'(으)로 옮겨져요.`
    : `'${c.name}' 카테고리를 삭제할까요?`;
  if (!confirm(msg)) return;
  used.forEach(t => { t.cat = target.id; });
  state.cats[type] = rest;
  save(); renderSettings();
}

/* ================= 백업 / 내보내기 ================= */
async function deliver(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare?.({ files: [file] }) && /android|iphone|ipad/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const stamp = () => ymd(new Date()).replace(/-/g, '');
function exportJSON() {
  const blob = new Blob([JSON.stringify({ app: 'gagyebu', version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2)], { type: 'application/json' });
  deliver(blob, `가계부_백업_${stamp()}.json`);
}
function exportCSV() {
  const q = v => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [['날짜', '구분', '카테고리', '금액', '메모'].join(',')];
  sortTx(state.tx).reverse().forEach(t => lines.push([t.date, t.type === 'income' ? '수입' : '지출', q(catOf(t.type, t.cat).name), t.amount, q(t.memo)].join(',')));
  deliver(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }), `가계부_${stamp()}.csv`);
}
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.tx)) throw new Error('형식 오류');
    const next = normalize(data);
    if (!confirm(`백업의 내역 ${num(next.tx.length)}건으로 현재 데이터(${num(state.tx.length)}건)를 바꿀까요?`)) return;
    state = next; save(); applyTheme(); render(); toast('불러오기 완료');
  } catch (err) { toast('백업 파일을 읽을 수 없어요'); }
});

/* ================= 기타 ================= */
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
function applyTheme() {
  const r = document.documentElement;
  if (state.theme === 'system') delete r.dataset.theme; else r.dataset.theme = state.theme;
  const dark = state.theme === 'dark' || (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name="theme-color"]').content = dark ? '#0b0b0b' : '#f4f5f7';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (ui.tab === 'settings') render(); });
let lastW = innerWidth;
window.addEventListener('resize', () => { if (ui.tab === 'stats' && Math.abs(innerWidth - lastW) > 20) { lastW = innerWidth; drawTrend(ui.statType); } });
// 앱을 다시 열었을 때 날짜가 바뀌었으면 갱신
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) render(); });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

applyTheme();
render();
