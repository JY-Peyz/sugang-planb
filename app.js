/* 수강신청 플랜B
 * 설계: 06_design.md  /  요구사항: 04_requirements_mvp.md (REQ-01 ~ REQ-10)
 * 주석의 [REQ-xx] [ADJ-x] [E-xx] 는 설계 문서의 ID 와 같다.
 */
'use strict';

/* ───────── 상수 ───────── */
const KEY = 'sugang-planb-v1';                       // [REQ-09] 저장 키 (06 설계 6장)
const BASKET_LIMIT = 15;                             // [REQ-05] 예비수강신청함 최대 15강좌
const TABS = [
  ['plan', '① 계획'],
  ['basket', '② 예비함 점검'],
  ['pre', '③ 사전 결과'],
  ['day', '④ 본 수강신청'],
];
const HINT = {                                       // [ADJ-6] 화면 첫 줄 안내
  plan: '1순위 과목을 넣고, 실패했을 때 대신 신청할 과목을 순서대로 붙이세요.',
  basket: '학교 예비수강신청함에 담을 과목과, 결과에 따라 달라지는 학점을 확인하세요.',
  pre: '사전수강신청 결과를 보고 과목마다 상태를 고르세요.',
  day: '위에서부터 신청하세요. 결과를 누르면 다음에 할 일이 바로 보입니다.',
};
const PRE_LABEL = { confirmed: '확정', seats: '남은 자리', open0: '0부터 경쟁', closed: '닫힘' };

/* ───────── 상태 ───────── */
let S;                         // 저장되는 상태
let storageOK = true;          // [E-09]
let startNotice = '';          // [E-10]
const ui = { errors: {}, editing: null };   // 저장하지 않는 화면 상태

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function emptyState() {
  return { version: 1, maxCredits: null, lastTab: 'plan', courses: [], slots: [], pre: {}, checks: {} };
}

/* ───────── 저장·복원 [REQ-09] ───────── */
function load() {
  try {
    localStorage.setItem('__planb_test', '1');
    localStorage.removeItem('__planb_test');
  } catch (e) {
    storageOK = false;                              // [E-09] 저장소를 쓸 수 없음
    S = emptyState();
    return;
  }
  const raw = localStorage.getItem(KEY);
  if (!raw) { S = emptyState(); return; }
  try {
    const d = JSON.parse(raw);
    checkShape(d);
    S = d;
  } catch (e) {                                     // [E-10] 손상된 저장 내용
    try { localStorage.setItem(KEY + '-broken', raw); } catch (_) { /* 무시 */ }
    S = emptyState();
    startNotice = '저장된 내용을 읽을 수 없어 새로 시작합니다. 이전 내용은 따로 보관해 두었습니다.';
    save();
  }
}

function checkShape(d) {
  const ok = d && d.version === 1 && Array.isArray(d.courses) && Array.isArray(d.slots)
    && d.pre && typeof d.pre === 'object' && d.checks && typeof d.checks === 'object'
    && d.courses.every((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && Number.isInteger(c.credits))
    && d.slots.every((s) => s && typeof s.id === 'string' && typeof s.primary === 'string' && Array.isArray(s.alts));
  if (!ok) throw new Error('bad shape');
  if (!TABS.some(([k]) => k === d.lastTab)) d.lastTab = 'plan';
  if (!(d.maxCredits === null || Number.isInteger(d.maxCredits))) d.maxCredits = null;
}

function save() {
  if (!storageOK) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    storageOK = false;
    renderBanner();
  }
}

/* ───────── 조회 도우미 ───────── */
const course = (id) => S.courses.find((c) => c.id === id);
const cr = (id) => (course(id) ? course(id).credits : 0);
const nm = (id) => (course(id) ? course(id).name : '(삭제된 과목)');
const slotById = (id) => S.slots.find((s) => s.id === id);
const preOf = (cid) => (S.pre[cid] ? S.pre[cid].status : null);
const slotCourses = (s) => [s.primary, ...s.alts];

// 과목이 쓰이는 곳: [{ slot, idx(0부터), rank(1 = 1순위) }]
function usage(cid) {
  const u = [];
  S.slots.forEach((s, idx) => {
    if (s.primary === cid) u.push({ slot: s, idx, rank: 1 });
    const k = s.alts.indexOf(cid);
    if (k >= 0) u.push({ slot: s, idx, rank: k + 2 });
  });
  return u;
}
const usageText = (cid) => usage(cid).map((u) => `칸 ${u.idx + 1}의 ${u.rank}순위`).join(', ');

/* ───────── 입력 검사 [E-01 ~ E-08] ───────── */
class InputError extends Error {}

function parseName(v) {
  const n = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40);   // [E-02] 40자
  if (!n) throw new InputError('과목명을 입력하세요.');                  // [E-01]
  return n;
}
function parseCredits(v) {
  const t = String(v == null ? '' : v).trim();
  if (!/^\d+$/.test(t) || +t < 1 || +t > 6) throw new InputError('학점은 1~6 사이의 정수로 입력하세요.'); // [E-03]
  return +t;
}
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
function nameTaken(name, exceptId) {
  return S.courses.some((c) => c.id !== exceptId && sameName(c.name, name));
}

/* ───────── 계산 [REQ-03][REQ-04][REQ-05] ───────── */
function planCredits() {                       // 모든 1순위 성공 시
  return S.slots.reduce((a, s) => a + cr(s.primary), 0);
}
function creditRange() {                       // 칸마다 가장 작은/큰 학점의 합 (06 설계 4.2)
  let lo = 0; let hi = 0;
  S.slots.forEach((s) => {
    const arr = slotCourses(s).map(cr);
    lo += Math.min(...arr);
    hi += Math.max(...arr);
  });
  return { lo, hi };
}
function basketCourses() {                     // 겹치지 않게 [ADJ-4]
  const seen = new Set();
  const list = [];
  S.slots.forEach((s) => slotCourses(s).forEach((c) => {
    if (!seen.has(c) && course(c)) { seen.add(c); list.push(c); }
  }));
  return list;
}
function maxVerdict() {                        // [REQ-04] 판정 3단계
  const max = S.maxCredits;
  const plan = planCredits();
  const { hi } = creditRange();
  if (max == null) return { kind: 'info', text: '최대 학점을 넣으면 초과 여부를 알려 드립니다.' };
  if (plan > max) return { kind: 'over', text: `계획 학점이 최대 학점을 ${plan - max}학점 넘습니다.` };
  if (hi > max) return { kind: 'caution', text: `대안 조합에 따라 최대 학점을 넘을 수 있습니다. (가장 많을 때 ${hi}학점)` };
  return { kind: 'ok', text: '초과 없음' };
}

/* ───────── 순서표 [REQ-07][REQ-08][ADJ-1][ADJ-2][ADJ-5] ───────── */
function computeBoard() {
  // 당일 성공한 과목이 어느 칸 것인지 (ADJ-1: 한 과목은 한 칸만 채운다)
  const successOwner = {};
  S.slots.forEach((s) => (S.checks[s.id] || []).forEach((k) => {
    if (k.result === 'success' && !(k.course in successOwner)) successOwner[k.course] = s.id;
  }));

  const taken = new Set();     // 위쪽 칸에서 이미 확정·성공한 과목
  return S.slots.map((s, idx) => {
    const list = slotCourses(s).filter((c) => course(c));
    const checks = (S.checks[s.id] || []).filter((k) => list.includes(k.course));
    const ownedElsewhere = (c) => successOwner[c] && successOwner[c] !== s.id;

    // 규칙 1: 사전 결과 '확정' 과목이 있으면 그 칸은 확정 (1순위 우선, 그다음 높은 순위) [ADJ-2]
    const conf = list.find((c) => preOf(c) === 'confirmed' && !taken.has(c) && !ownedElsewhere(c));
    if (conf) {
      taken.add(conf);
      return { slot: s, idx, state: 'pre', course: conf, credits: cr(conf) };
    }

    // 당일 성공 기록
    const succ = checks.find((k) => k.result === 'success' && !taken.has(k.course));
    if (succ) {
      taken.add(succ.course);
      return { slot: s, idx, state: 'success', course: succ.course, credits: cr(succ.course), canUndo: checks.length > 0 };
    }

    // 규칙 2·3·4: 건너뛸 과목을 표시하고, 남은 것 중 가장 높은 순위가 '지금 신청'
    const failed = new Set(checks.filter((k) => k.result === 'fail').map((k) => k.course));
    const items = list.map((c, i) => {
      let skip = null;
      if (taken.has(c) || ownedElsewhere(c)) skip = 'taken';      // 규칙 2 [ADJ-1]
      else if (preOf(c) === 'closed') skip = 'closed';            // 규칙 3
      else if (failed.has(c)) skip = 'failed';
      return { c, rank: i + 1, skip };
    });
    const cur = items.find((x) => !x.skip);                       // 규칙 4 [ADJ-5]
    if (!cur) {                                                   // 규칙 5
      return { slot: s, idx, state: 'none', items, loss: cr(s.primary), canUndo: checks.length > 0, triedAny: failed.size > 0 };
    }
    return { slot: s, idx, state: 'active', items, cur, canUndo: checks.length > 0 };
  });
}
function confirmedCredits(board) {
  return board.reduce((a, b) => a + (b.state === 'pre' || b.state === 'success' ? b.credits : 0), 0);
}
function preInfo(cid) {
  const p = S.pre[cid];
  if (!p) return '사전 결과 미입력';
  if (p.status === 'seats') return p.seats ? `남은 자리 ${p.seats}` : '남은 자리 (숫자 미입력)';
  return PRE_LABEL[p.status];
}

/* ───────── 동작 ───────── */
function commit(msg) {
  ui.errors = {};            // 다른 작업이 성공하면 이전 오류 문구는 지운다
  save();
  render();
  if (msg) toast(msg);
}
function setErr(key, msg) { ui.errors[key] = msg; }
function clearErr(key) { delete ui.errors[key]; }

function removeIfUnused(cid) {
  if (usage(cid).length === 0) {
    S.courses = S.courses.filter((c) => c.id !== cid);
    delete S.pre[cid];
  }
}

const actions = {
  // [REQ-01][REQ-02] 1순위 과목 추가 → 새 칸
  addPrimary(form) {
    try {
      const name = parseName(form.elements.cname.value);
      const credits = parseCredits(form.elements.ccredits.value);
      if (nameTaken(name)) throw new InputError('같은 이름의 과목이 이미 있습니다.'); // [E-04]
      const c = { id: uid('c'), name, credits };
      S.courses.push(c);
      S.slots.push({ id: uid('s'), primary: c.id, alts: [] });
      clearErr('addPrimary');
      commit(`칸 ${S.slots.length}을 만들었습니다.`);
      const f = $('#f-addPrimary');
      if (f) f.elements.cname.focus();
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr('addPrimary', e.message);
      render(['addPrimary', form.elements.cname.value, form.elements.ccredits.value]);
    }
  },

  // [REQ-01][REQ-02] 대안 추가 (새 과목)
  addAltNew(form) {
    const sid = form.dataset.slot;
    const key = 'altNew-' + sid;
    try {
      const name = parseName(form.elements.cname.value);
      const credits = parseCredits(form.elements.ccredits.value);
      if (nameTaken(name)) throw new InputError("같은 이름의 과목이 이미 있습니다. '기존 과목'에서 고르세요."); // [E-04]
      const c = { id: uid('c'), name, credits };
      S.courses.push(c);
      slotById(sid).alts.push(c.id);
      clearErr(key);
      commit('대안을 추가했습니다.');
      const f = $(`form[data-form="addAltNew"][data-slot="${sid}"]`);
      if (f) f.elements.cname.focus();
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr(key, e.message);
      render([key, form.elements.cname.value, form.elements.ccredits.value]);
    }
  },

  // [REQ-02][ADJ-1] 대안 추가 (기존 과목)
  addAltExisting(form) {
    const sid = form.dataset.slot;
    const key = 'altOld-' + sid;
    const cid = form.elements.course.value;
    const s = slotById(sid);
    try {
      if (!cid) throw new InputError('추가할 과목을 고르세요.');
      if (slotCourses(s).includes(cid)) throw new InputError('이미 이 칸에 있는 과목입니다.');                 // [E-05]
      if (usage(cid).some((u) => u.rank === 1)) throw new InputError('다른 칸의 1순위 과목은 대안으로 넣을 수 없습니다.'); // [E-06]
      s.alts.push(cid);
      clearErr(key);
      commit('대안을 추가했습니다.');
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr(key, e.message);
      render();
    }
  },

  // [REQ-02] 대안 순위 올리기·내리기
  move(btn) {
    const s = slotById(btn.dataset.slot);
    const i = +btn.dataset.i;
    const j = i + (btn.dataset.dir === 'up' ? -1 : 1);
    if (j < 0 || j >= s.alts.length) return;
    [s.alts[i], s.alts[j]] = [s.alts[j], s.alts[i]];
    commit();
  },

  // [REQ-01][ADJ-3] 이 칸에서만 빼기
  removeAlt(btn) {
    const s = slotById(btn.dataset.slot);
    const cid = btn.dataset.course;
    const name = nm(cid);
    s.alts = s.alts.filter((x) => x !== cid);
    if (S.checks[s.id]) S.checks[s.id] = S.checks[s.id].filter((k) => k.course !== cid); // [E-13]
    if (ui.editing && ui.editing.course === cid && ui.editing.slot === s.id) ui.editing = null;
    removeIfUnused(cid);
    commit(`'${name}'을(를) 칸 ${S.slots.indexOf(s) + 1}에서 뺐습니다.`);
  },

  // [REQ-01][ADJ-3] 칸 삭제 (확인 필요)
  deleteSlot(btn) {
    const s = slotById(btn.dataset.slot);
    const n = s.alts.length;
    const ok = window.confirm(`1순위 '${nm(s.primary)}'와(과) 대안 ${n}개가 들어 있는 칸을 삭제할까요?`);
    if (!ok) return;
    S.slots = S.slots.filter((x) => x.id !== s.id);
    delete S.checks[s.id];
    slotCourses(s).forEach(removeIfUnused);
    if (ui.editing && ui.editing.slot === s.id) ui.editing = null;
    commit('칸을 삭제했습니다.');
  },

  // [REQ-01] 수정 시작·취소
  edit(btn) {
    ui.editing = { course: btn.dataset.course, slot: btn.dataset.slot };
    clearErr('edit');
    render();
    const f = $('#f-edit');
    if (f) f.elements.cname.focus();
  },
  cancelEdit() {
    ui.editing = null;
    clearErr('edit');
    render();
  },

  // [REQ-01][ADJ-3] 수정 저장 — 여러 칸에 쓰이면 확인
  saveEdit(form) {
    const cid = form.dataset.course;
    try {
      const name = parseName(form.elements.cname.value);
      const credits = parseCredits(form.elements.ccredits.value);
      if (nameTaken(name, cid)) throw new InputError('같은 이름의 과목이 이미 있습니다.'); // [E-04]
      const n = usage(cid).length;
      if (n > 1 && !window.confirm(`이 과목은 ${n}개 칸에 쓰이고 있습니다. ${n}개 칸에 함께 적용할까요?`)) return;
      const c = course(cid);
      c.name = name;
      c.credits = credits;
      ui.editing = null;
      clearErr('edit');
      commit(n > 1 ? `${n}개 칸에 함께 적용했습니다.` : '수정했습니다.');
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr('edit', e.message);
      render(['edit', form.elements.cname.value, form.elements.ccredits.value]);
    }
  },

  // [REQ-06] 사전 결과 선택
  setPre(input) {
    const cid = input.dataset.course;
    const status = input.value;
    const prev = S.pre[cid];
    S.pre[cid] = status === 'seats' ? { status, seats: prev && prev.seats ? prev.seats : null } : { status };
    clearErr('seats-' + cid);
    commit();
    if (status === 'seats') {
      const box = $(`input[data-act="setSeats"][data-course="${cid}"]`);
      if (box && !box.value) box.focus();
    }
  },
  // [REQ-06][E-08] 남은 자리 숫자
  setSeats(input) {
    const cid = input.dataset.course;
    const t = input.value.trim();
    const key = 'seats-' + cid;
    if (t === '') { S.pre[cid].seats = null; clearErr(key); commit(); return; }
    if (!/^\d+$/.test(t) || +t < 1) {
      setErr(key, "남은 자리는 1 이상의 정수로 입력하세요. (0이면 '닫힘'을 고르세요)");
      render();
      return;
    }
    S.pre[cid].seats = +t;
    clearErr(key);
    commit();
  },
  clearPre(btn) {
    const cid = btn.dataset.course;
    delete S.pre[cid];
    clearErr('seats-' + cid);
    commit();
  },

  // [REQ-08] 당일 성공·실패·되돌리기
  check(btn) {
    const sid = btn.dataset.slot;
    const cid = btn.dataset.course;
    const result = btn.dataset.result;
    (S.checks[sid] = S.checks[sid] || []).push({ course: cid, result });
    const idx = S.slots.findIndex((s) => s.id === sid) + 1;
    commit(result === 'success' ? `칸 ${idx}: '${nm(cid)}' 성공` : `칸 ${idx}: '${nm(cid)}' 실패 — 다음 과목을 확인하세요.`);
  },
  undo(btn) {
    const list = S.checks[btn.dataset.slot];
    if (!list || !list.length) return;
    list.pop();
    if (!list.length) delete S.checks[btn.dataset.slot];
    commit('마지막 체크를 되돌렸습니다.');
  },

  goTab(btn) {
    S.lastTab = btn.dataset.tab;
    ui.editing = null;
    commit();
    $('#main').focus({ preventScroll: true });
  },
};

// [REQ-04][E-07] 최대 학점
function setMax(input) {
  const t = input.value.trim();
  const err = $('#maxErr');
  if (t === '') {
    S.maxCredits = null;
  } else if (/^\d+$/.test(t) && +t >= 1 && +t <= 30) {
    S.maxCredits = +t;
  } else {
    err.textContent = '최대 학점은 1~30 사이의 정수로 입력하세요.';
    err.hidden = false;
    input.value = S.maxCredits == null ? '' : S.maxCredits;   // 이전 값 유지
    return;
  }
  err.hidden = true;
  commit();
}

// [REQ-10] 전체 초기화 (확인한 경우에만)
function resetAll() {
  const ok = window.confirm('모든 과목, 대안, 사전 결과, 체크가 지워집니다. 되돌릴 수 없습니다.\n전체 초기화할까요?');
  if (!ok) return;
  S = emptyState();
  ui.errors = {};
  ui.editing = null;
  $('#maxIn').value = '';
  $('#maxErr').hidden = true;
  commit('전체 초기화했습니다.');
}

/* ───────── 그리기 ───────── */
function render(keep) {
  renderTabs();
  renderSummary();
  renderBanner();
  const tab = S.lastTab;
  const main = $('#main');
  main.innerHTML = `<p class="hint">${esc(HINT[tab])}</p>` + ({
    plan: viewPlan, basket: viewBasket, pre: viewPre, day: viewDay,
  }[tab])();
  // 오류가 난 입력칸은 사용자가 적은 값을 그대로 되살린다
  if (keep) {
    const [k, name, credits] = keep;
    const f = $(`form[data-key="${k}"]`);
    if (f) { f.elements.cname.value = name; f.elements.ccredits.value = credits; }
  }
}

function renderTabs() {
  $('.tabs').innerHTML = TABS.map(([k, label]) => `<button type="button" class="tab" role="tab" data-act="goTab" data-tab="${k}" aria-selected="${S.lastTab === k}">${label}</button>`).join('');
}

function renderSummary() {
  const plan = planCredits();
  const max = S.maxCredits;
  const done = confirmedCredits(computeBoard());
  const over = max != null && plan > max;
  $('#summary').innerHTML = `
    <span class="${over ? 'over' : ''}">계획 <b class="num">${plan}</b>학점</span>
    <span>최대 <b class="num">${max == null ? '–' : max}</b>${max == null ? ' (미입력)' : '학점'}</span>
    <span>확정 <b class="num">${done}</b>학점</span>
    ${over ? '<span class="chip verdict over" style="margin:0">최대 학점 초과</span>' : ''}`;
  const mi = $('#maxIn');
  if (document.activeElement !== mi) mi.value = max == null ? '' : max;
}

function renderBanner() {
  const b = $('#banner');
  if (!storageOK) {                                   // [E-09]
    b.innerHTML = '<span>이 브라우저에서는 저장되지 않습니다. 창을 닫으면 내용이 사라집니다.</span>';
    b.hidden = false;
  } else if (startNotice) {                           // [E-10]
    b.innerHTML = `<span>${esc(startNotice)}</span><button type="button" class="btn btn-sm" data-act="dismiss">닫기</button>`;
    b.hidden = false;
  } else {
    b.hidden = true;
  }
}

const errHtml = (key) => `<p class="err" role="alert">${esc(ui.errors[key] || '')}</p>`;

function emptyView() {                                // [E-11]
  return `<div class="card empty"><p>먼저 ① 계획에서 1순위 과목을 추가하세요.</p>
    <button type="button" class="btn btn-primary" data-act="goTab" data-tab="plan">① 계획으로 가기</button></div>`;
}

function diffHtml(alt, primary) {
  const d = cr(alt) - cr(primary);
  if (d === 0) return '<span class="diff">±0</span>';
  return d > 0 ? `<span class="diff plus">+${d}</span>` : `<span class="diff minus">−${-d}</span>`;
}

function courseRow(s, cid, rank, i) {
  const isEdit = ui.editing && ui.editing.course === cid && ui.editing.slot === s.id;
  const rankHtml = `<span class="rank ${rank === 1 ? 'r1' : ''}">${rank}순위</span>`;
  if (isEdit) {
    const c = course(cid);
    return `<div class="c-row editing ${rank === 1 ? 'primary' : ''}">${rankHtml}
      <form id="f-edit" class="form-row" data-form="saveEdit" data-key="edit" data-course="${cid}">
        <input class="grow" type="text" name="cname" maxlength="40" value="${esc(c.name)}" aria-label="과목명">
        <input class="cr" type="text" name="ccredits" inputmode="numeric" value="${c.credits}" aria-label="학점">
        <button class="btn btn-primary btn-sm">저장</button>
        <button type="button" class="btn btn-sm" data-act="cancelEdit">취소</button>
        ${errHtml('edit')}
      </form></div>`;
  }
  const shared = usage(cid).length > 1 ? `<span class="shared">· ${esc(usageText(cid))}</span>` : '';
  const acts = rank === 1
    ? `<button type="button" class="btn btn-sm" data-act="edit" data-course="${cid}" data-slot="${s.id}">수정</button>
       <button type="button" class="btn btn-sm" data-act="deleteSlot" data-slot="${s.id}">칸 삭제</button>`
    : `<button type="button" class="btn btn-sm" data-act="move" data-dir="up" data-slot="${s.id}" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="순위 올리기">↑</button>
       <button type="button" class="btn btn-sm" data-act="move" data-dir="down" data-slot="${s.id}" data-i="${i}" ${i === s.alts.length - 1 ? 'disabled' : ''} aria-label="순위 내리기">↓</button>
       <button type="button" class="btn btn-sm" data-act="edit" data-course="${cid}" data-slot="${s.id}">수정</button>
       <button type="button" class="btn btn-sm" data-act="removeAlt" data-course="${cid}" data-slot="${s.id}">빼기</button>`;
  return `<div class="c-row ${rank === 1 ? 'primary' : ''}">${rankHtml}
    <span class="c-name">${esc(nm(cid))}${shared}</span>
    <span class="c-cr"><span class="num">${cr(cid)}</span>학점${rank === 1 ? '' : diffHtml(cid, s.primary)}</span>
    <span class="c-acts">${acts}</span></div>`;
}

/* ① 계획 [REQ-01][REQ-02][REQ-03] */
function viewPlan() {
  const add = `<form id="f-addPrimary" class="card" data-form="addPrimary" data-key="addPrimary" autocomplete="off">
      <h3>1순위 과목 추가</h3>
      <div class="form-row">
        <input class="grow" type="text" name="cname" maxlength="40" placeholder="과목명" aria-label="1순위 과목명">
        <input class="cr" type="text" name="ccredits" inputmode="numeric" placeholder="학점" aria-label="학점">
        <button class="btn btn-primary">추가</button>
      </div>${errHtml('addPrimary')}
    </form>`;
  if (!S.slots.length) {
    return add + '<p class="muted small">1순위 과목을 추가하면 그 과목의 칸이 생깁니다. 칸 안에 실패했을 때 신청할 대안을 순서대로 붙일 수 있습니다.</p>';
  }
  const slots = S.slots.map((s, idx) => {
    const options = S.courses
      .filter((c) => c.id !== s.primary)
      .map((c) => `<option value="${c.id}">${esc(c.name)} (${c.credits}학점) — ${esc(usageText(c.id))}</option>`).join('');
    return `<section class="card slot" aria-label="칸 ${idx + 1}">
      <div class="slot-head"><span class="slot-no">칸 ${idx + 1}</span></div>
      ${courseRow(s, s.primary, 1)}
      ${s.alts.map((a, i) => courseRow(s, a, i + 2, i)).join('')}
      <div class="alt-add">
        <form class="form-row" data-form="addAltNew" data-key="altNew-${s.id}" data-slot="${s.id}" autocomplete="off">
          <span class="lbl">대안 (새 과목)</span>
          <input class="grow" type="text" name="cname" maxlength="40" placeholder="과목명" aria-label="대안 과목명">
          <input class="cr" type="text" name="ccredits" inputmode="numeric" placeholder="학점" aria-label="대안 학점">
          <button class="btn">대안 추가</button>
          ${errHtml('altNew-' + s.id)}
        </form>
        ${options ? `<form class="form-row" data-form="addAltExisting" data-slot="${s.id}">
          <span class="lbl">대안 (기존 과목)</span>
          <select class="grow" name="course" aria-label="기존 과목 고르기"><option value="">기존 과목 고르기</option>${options}</select>
          <button class="btn">대안 추가</button>
          ${errHtml('altOld-' + s.id)}
        </form>` : ''}
      </div>
    </section>`;
  }).join('');
  return add + slots;
}

/* ② 예비함 점검 [REQ-03][REQ-04][REQ-05] */
function viewBasket() {
  if (!S.slots.length) return emptyView();
  const plan = planCredits();
  const { lo, hi } = creditRange();
  const v = maxVerdict();
  const list = basketCourses();
  const over = list.length - BASKET_LIMIT;
  return `<section class="card">
      <h3>학점</h3>
      <dl class="kv">
        <dt>계획 학점 (모든 1순위 성공)</dt><dd><span class="num">${plan}</span>학점</dd>
        <dt>대안으로 바뀔 때 가능한 범위</dt><dd><span class="num">${lo} ~ ${hi}</span>학점</dd>
        <dt>최대 학점</dt><dd>${S.maxCredits == null ? '<span class="muted">미입력</span>' : `<span class="num">${S.maxCredits}</span>학점`}</dd>
      </dl>
      <p class="muted small" style="margin:6px 0 0">가능한 범위는 모든 칸이 1순위나 대안 중 하나로는 성공한다는 전제로 계산합니다.</p>
      <div class="verdict ${v.kind}" role="status">${esc(v.text)}</div>
    </section>
    <section class="card">
      <h3>예비수강신청함에 담을 과목 (<span class="num">${list.length}</span> / ${BASKET_LIMIT})</h3>
      <ol class="basket">${list.map((c, i) => `<li><span class="idx">${i + 1}.</span><span>${esc(nm(c))} (${cr(c)}학점)</span><span class="where">${esc(usageText(c))}</span></li>`).join('')}</ol>
      ${over > 0 ? `<div class="verdict over" role="alert">예비수강신청함은 최대 ${BASKET_LIMIT}강좌입니다. ${over}개를 줄여야 합니다.</div>` : ''}
    </section>`;
}

/* ③ 사전 결과 [REQ-06] */
function viewPre() {
  if (!S.slots.length) return emptyView();
  const rows = basketCourses().map((cid) => {
    const p = S.pre[cid];
    const st = p ? p.status : null;
    const radio = (val) => `<label><input type="radio" name="pre-${cid}" value="${val}" data-act="setPre" data-course="${cid}" ${st === val ? 'checked' : ''}>${PRE_LABEL[val]}</label>`;
    return `<div class="pre-row">
      <div><b>${esc(nm(cid))}</b> <span class="muted">(${cr(cid)}학점)</span><div class="muted small">${esc(usageText(cid))}</div></div>
      <div class="pre-opts" role="radiogroup" aria-label="${esc(nm(cid))} 사전 결과">
        ${radio('confirmed')}
        ${radio('seats')}<input type="text" inputmode="numeric" data-act="setSeats" data-course="${cid}" value="${st === 'seats' && p.seats ? p.seats : ''}" ${st === 'seats' ? '' : 'disabled'} aria-label="남은 자리 수" placeholder="수">
        ${radio('open0')}
        ${radio('closed')}
        <button type="button" class="btn btn-sm btn-ghost" data-act="clearPre" data-course="${cid}" ${st ? '' : 'disabled'}>선택 지우기</button>
      </div>
      ${errHtml('seats-' + cid)}
    </div>`;
  }).join('');
  return `<section class="card">${rows}</section>`;
}

/* ④ 본 수강신청 [REQ-07][REQ-08] */
function viewDay() {
  if (!S.slots.length) return emptyView();
  const board = computeBoard();
  const done = confirmedCredits(board);
  const SKIP = { taken: '다른 칸에서 확정·성공, 건너뜀', closed: '닫힘, 건너뜀', failed: '실패' };
  const cards = board.map((b) => {
    const title = `<span class="b-title">칸 ${b.idx + 1} · 1순위 <b>${esc(nm(b.slot.primary))}</b></span>`;
    const undo = b.canUndo ? `<div class="b-foot"><button type="button" class="btn btn-sm btn-ghost" data-act="undo" data-slot="${b.slot.id}">되돌리기</button></div>` : '';
    if (b.state === 'pre') {
      return `<section class="card"><div class="b-head">${title}<span class="tag done">확정</span></div>
        <div class="result-line"><b>${esc(nm(b.course))}</b> (${b.credits}학점) · 사전수강신청에서 확정</div></section>`;
    }
    if (b.state === 'success') {
      const d = b.credits - cr(b.slot.primary);
      const dTxt = b.course === b.slot.primary || d === 0 ? '' : ` <span class="muted small">(1순위 대비 ${d > 0 ? '+' + d : '−' + -d}학점)</span>`;
      return `<section class="card"><div class="b-head">${title}<span class="tag done">성공</span></div>
        <div class="result-line"><b>${esc(nm(b.course))}</b> (${b.credits}학점) 신청 성공${dTxt}</div>${undo}</section>`;
    }
    const seq = `<ol class="seq">${b.items.map((x) => {
      const isNow = b.cur && x.c === b.cur.c;
      const cls = isNow ? 'is-now' : x.skip === 'failed' ? 'is-fail' : x.skip ? 'is-skip' : '';
      const st = isNow ? '지금 신청' : x.skip ? SKIP[x.skip] : '대기';
      return `<li class="${cls}"><span class="r">${x.rank}순위</span><span class="nm">${esc(nm(x.c))} (${cr(x.c)})</span><span class="st">· ${st}${!x.skip ? ' · ' + esc(preInfo(x.c)) : ''}</span></li>`;
    }).join('')}</ol>`;
    if (b.state === 'none') {
      const why = b.triedAny ? '신청한 과목이 모두 실패했습니다.' : '신청할 수 있는 과목이 없습니다. (모두 닫힘이거나 다른 칸에서 사용)';
      return `<section class="card"><div class="b-head">${title}<span class="tag none">남은 대안 없음</span></div>
        <div class="result-line">${why} <span class="loss">−${b.loss}학점</span></div>${seq}${undo}</section>`;
    }
    return `<section class="card"><div class="b-head">${title}<span class="tag active">신청 중</span></div>
      <div class="now"><span class="what">지금 신청: <b>${esc(nm(b.cur.c))}</b> (${cr(b.cur.c)}학점) · ${esc(preInfo(b.cur.c))}</span>
        <span class="acts">
          <button type="button" class="btn btn-ok" data-act="check" data-result="success" data-slot="${b.slot.id}" data-course="${b.cur.c}">성공</button>
          <button type="button" class="btn btn-fail" data-act="check" data-result="fail" data-slot="${b.slot.id}" data-course="${b.cur.c}">실패</button>
        </span></div>${seq}${undo}</section>`;
  }).join('');
  return `<div class="day-total"><span>확정 <b class="num">${done}</b>학점</span><span>계획 <b class="num">${planCredits()}</b>학점</span><span>최대 <b class="num">${S.maxCredits == null ? '–' : S.maxCredits}</b>${S.maxCredits == null ? ' (미입력)' : '학점'}</span></div>
    <div class="board">${cards}</div>`;
}

/* ───────── 알림 ───────── */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ───────── 이벤트 연결 ───────── */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.act;
  if (act === 'dismiss') { startNotice = ''; renderBanner(); return; }
  if (actions[act]) actions[act](btn);
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  actions[form.dataset.form](form);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'maxIn') { setMax(el); return; }
  if (el.dataset && el.dataset.act === 'setPre') actions.setPre(el);
  if (el.dataset && el.dataset.act === 'setSeats') actions.setSeats(el);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'maxIn') { e.preventDefault(); e.target.blur(); }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.act === 'setSeats') { e.preventDefault(); e.target.blur(); }
  if (e.key === 'Escape' && ui.editing) actions.cancelEdit();
});
$('#resetBtn').addEventListener('click', resetAll);
window.addEventListener('storage', (e) => {        // 다른 탭에서 바뀐 경우 다시 읽기
  if (e.key === KEY) { load(); render(); }
});

/* ───────── 시작 ───────── */
load();
render();
