/* 수강신청 플랜B
 * 설계: 06_design.md  /  요구사항: 04_requirements_mvp.md (REQ-01 ~ REQ-10)
 * 주석의 [REQ-xx] [ADJ-x] [E-xx] 는 설계 문서의 ID 와 같다.
 */
'use strict';

/* ───────── 상수 ───────── */
const KEY = 'sugang-planb-v1';                       // [REQ-09] 저장 키 (06 설계 6장)
const BASKET_LIMIT = 15;                             // [REQ-05] 예비수강신청함 최대 15강좌
const DAYS = ['월', '화', '수', '목', '금', '토'];     // [REQ-12] 요일
const MAX_PERIOD = 12;                               // [REQ-12] 교시 1~12
const TABS = [
  ['plan', '계획'],
  ['basket', '예비함 점검'],
  ['pre', '사전 결과'],
  ['day', '본 수강신청'],
];
const TITLE = {                                      // 화면 제목 — [강조]는 밑줄 친 낱말
  plan: '1순위가 막혀도 [다음 과목]은 정해져 있게',
  basket: '예비함에 담을 과목 [점검]',
  pre: '사전수강신청 [결과] 입력',
  day: '위에서부터 [차례대로] 신청',
};
const HINT = {                                       // [ADJ-6] 화면 첫 줄 안내
  plan: '1순위 과목을 넣고, 실패했을 때 대신 신청할 과목을 순서대로 붙이세요.',
  basket: '학교 예비수강신청함에 담을 과목과, 결과에 따라 달라지는 학점을 확인하세요.',
  pre: '사전수강신청 결과를 보고 과목마다 상태를 고르세요.',
  day: '위에서부터 신청하세요. 결과를 누르면 다음에 할 일이 바로 보입니다.',
};
const ICON = {                                       // 선 아이콘 (화면 표시용)
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  basket: '<path d="m5 11 4-7M19 11l-4-7M2 11h20M3.5 11l1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.6-7.4"/>',
};
const euro = (w) => {                                // 받침에 따라 '으로'/'로'
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c % 28 !== 0 && c % 28 !== 8 ? '으로' : '로';
};
const josa = (w, a, b) => {                          // 받침 있으면 a, 없으면 b (한글이 아니면 'a(b)')
  const c = String(w).charCodeAt(String(w).length - 1) - 0xac00;
  if (!(c >= 0 && c <= 11171)) return `${a}(${b})`;
  return c % 28 ? a : b;
};
const ic = (k) =>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const PRE_LABEL = { confirmed: '확정', seats: '남은 자리', open0: '0부터 경쟁', closed: '닫힘' };

/* ───────── 상태 ───────── */
let S;                         // 저장되는 상태
let storageOK = true;          // [E-09]
let startNotice = '';          // [E-10]
const ui = { errors: {}, editing: null, addOpen: null };   // 저장하지 않는 화면 상태 (addOpen = 대안 입력을 펼친 칸)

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
  d.courses.forEach((c) => {                         // [REQ-12] 시간은 없어도 된다 (예전 저장 내용 포함)
    c.times = Array.isArray(c.times)
      ? c.times.filter((t) => t && Number.isInteger(t.d) && t.d >= 0 && t.d < DAYS.length
        && Number.isInteger(t.s) && Number.isInteger(t.e) && t.s >= 1 && t.s <= t.e && t.e <= MAX_PERIOD)
      : [];
  });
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
// [REQ-12][E-14] 요일·교시: "월3-4 수5", "화1,2", "목 3~4" 같은 표기를 받는다. 비우면 시간 없음.
function parseTimes(v) {
  const t = String(v || '').trim();
  if (!t) return [];
  const fmtErr = "시간은 '월3-4 수5'처럼 요일과 교시로 입력하세요. 시간이 없는 과목은 비워 두세요.";
  const re = /([월화수목금토])\s*(\d{1,2}(?:\s*[-~]\s*\d{1,2})?(?:\s*,\s*\d{1,2}(?:\s*[-~]\s*\d{1,2})?)*)/g;
  if (t.replace(re, '').replace(/[\s,/·]/g, '')) throw new InputError(fmtErr);
  const out = [];
  let m;
  while ((m = re.exec(t))) {
    const d = DAYS.indexOf(m[1]);
    m[2].split(',').forEach((part) => {
      const [a, b] = part.split(/[-~]/).map((x) => +x.trim());
      const s = a; const e = b === undefined ? a : b;
      if (!(s >= 1 && e <= MAX_PERIOD && s <= e)) throw new InputError(`교시는 1~${MAX_PERIOD} 사이로 입력하세요. (예: 월3-4)`);
      out.push({ d, s, e });
    });
  }
  if (!out.length) throw new InputError(fmtErr);
  return normTimes(out);
}
function normTimes(list) {                           // 같은 요일의 겹치거나 이어진 교시는 합친다
  const sorted = list.slice().sort((a, b) => a.d - b.d || a.s - b.s);
  const out = [];
  sorted.forEach((t) => {
    const last = out[out.length - 1];
    if (last && last.d === t.d && t.s <= last.e + 1) last.e = Math.max(last.e, t.e);
    else out.push({ ...t });
  });
  return out;
}
function fmtTimes(times) {                           // [{d:0,s:3,e:4},{d:2,s:3,e:3}] → "월3-4 수3"
  const byDay = [];
  (times || []).forEach((t) => {
    const p = t.s === t.e ? `${t.s}` : `${t.s}-${t.e}`;
    const g = byDay.find((x) => x.d === t.d);
    if (g) g.p.push(p); else byDay.push({ d: t.d, p: [p] });
  });
  return byDay.map((g) => DAYS[g.d] + g.p.join(',')).join(' ');
}
const timesOf = (cid) => (course(cid) && course(cid).times) || [];
function overlapText(a, b) {                         // 두 과목이 겹치는 요일·교시 ("" = 안 겹침)
  const hit = [];
  timesOf(a).forEach((x) => timesOf(b).forEach((y) => {
    if (x.d === y.d && x.s <= y.e && y.s <= x.e) hit.push({ d: x.d, s: Math.max(x.s, y.s), e: Math.min(x.e, y.e) });
  }));
  return fmtTimes(normTimes(hit));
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
// [REQ-12] 서로 다른 칸에 있는 과목끼리의 시간 겹침 (같은 칸끼리는 하나만 듣게 되므로 따지지 않는다)
// level: over = 1순위끼리(둘 다 들을 수 없음) / caution = 대안과 다른 칸 1순위 / note = 대안끼리
const CLASH_ORDER = { over: 3, caution: 2, note: 1 };
function clashes() {
  const entries = [];
  S.slots.forEach((s, idx) => slotCourses(s).forEach((c, i) => { if (course(c)) entries.push({ c, idx, rank: i + 1 }); }));
  const found = new Map();
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      let a = entries[i]; let b = entries[j];
      if (a.idx === b.idx || a.c === b.c) continue;
      const when = overlapText(a.c, b.c);
      if (!when) continue;
      if (a.rank === 1 && b.rank !== 1) [a, b] = [b, a];          // caution 은 '대안 ↔ 1순위' 순서로 적는다
      const level = a.rank === 1 && b.rank === 1 ? 'over' : b.rank === 1 ? 'caution' : 'note';
      const key = [a.c, b.c].sort().join('|');
      const prev = found.get(key);
      if (!prev || CLASH_ORDER[level] > CLASH_ORDER[prev.level]) found.set(key, { a, b, when, level });
    }
  }
  return [...found.values()].sort((x, y) => CLASH_ORDER[y.level] - CLASH_ORDER[x.level] || x.a.idx - y.a.idx);
}
// ① 카드 표시용: 이 과목이 다른 칸의 1순위와 겹치는가
function cardClash(s, cid) {
  return S.slots.filter((o) => o.id !== s.id && o.primary !== cid && course(o.primary))
    .map((o) => ({ o, when: overlapText(cid, o.primary) }))
    .filter((x) => x.when)
    .map((x) => `칸 ${S.slots.indexOf(x.o) + 1}의 1순위 '${nm(x.o.primary)}'${josa(nm(x.o.primary), '과', '와')} ${x.when} 겹침`);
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
  // 1단계: 끝난 칸(사전 확정·당일 성공)을 위에서부터 정한다. 한 과목은 한 칸만 채운다 [ADJ-1][ADJ-2]
  const taken = new Set();     // 어느 칸에서든 확정·성공한 과목
  const done = S.slots.map((s) => {
    const list = slotCourses(s).filter((c) => course(c));
    const checks = (S.checks[s.id] || []).filter((k) => list.includes(k.course));
    // 규칙 1: 사전 결과 '확정' 과목이 있으면 그 칸은 확정 (1순위 우선, 그다음 높은 순위)
    const conf = list.find((c) => preOf(c) === 'confirmed' && !taken.has(c));
    if (conf) { taken.add(conf); return { state: 'pre', course: conf }; }
    const succ = checks.find((k) => k.result === 'success' && !taken.has(k.course));
    if (succ) { taken.add(succ.course); return { state: 'success', course: succ.course }; }
    return null;
  });
  const fixed = [...taken];
  const fixedCredits = fixed.reduce((a, c) => a + cr(c), 0);
  // 어느 칸에서든 실패한 과목 (자리가 없어 실패한 과목은 다른 칸에서 신청해도 실패한다) [ADJ-8]
  const failedAny = new Set();
  S.slots.forEach((s) => (S.checks[s.id] || []).forEach((k) => {
    if (k.result === 'fail' && slotCourses(s).includes(k.course)) failedAny.add(k.course);
  }));

  // 2단계: 남은 칸마다 건너뛸 과목을 표시하고, 남은 것 중 가장 높은 순위가 '지금 신청'
  const board = S.slots.map((s, idx) => {
    const list = slotCourses(s).filter((c) => course(c));
    const checks = (S.checks[s.id] || []).filter((k) => list.includes(k.course));
    if (done[idx]) {
      const c = done[idx].course;
      return { slot: s, idx, state: done[idx].state, course: c, credits: cr(c), canUndo: done[idx].state === 'success' };
    }
    const failed = new Set(checks.filter((k) => k.result === 'fail').map((k) => k.course));
    const items = list.map((c, i) => {
      let skip = null; let clashWith = null;
      if (taken.has(c)) skip = 'taken';                           // 규칙 2 [ADJ-1]
      else if (preOf(c) === 'closed') skip = 'closed';            // 규칙 3
      else if (failed.has(c)) skip = 'failed';
      else if (failedAny.has(c)) skip = 'failedElsewhere';        // [ADJ-8]
      else {                                                      // 규칙 3-2 [REQ-12] 이미 확정·성공한 과목과 시간이 겹치면 학교에서 신청이 막힌다
        clashWith = fixed.find((f) => overlapText(c, f)) || null;
        if (clashWith) skip = 'clash';
      }
      return { c, rank: i + 1, skip, clashWith };
    });
    const cur = items.find((x) => !x.skip);                       // 규칙 4 [ADJ-5]
    if (!cur) {                                                   // 규칙 5
      const allFailed = items.some((x) => x.skip === 'failed')
        && items.every((x) => ['failed', 'failedElsewhere', 'closed'].includes(x.skip));
      return { slot: s, idx, state: 'none', items, loss: cr(s.primary), canUndo: checks.length > 0, allFailed };
    }
    return { slot: s, idx, state: 'active', items, cur, canUndo: checks.length > 0, warns: [] };
  });

  // 지금 신청 과목에 붙이는 주의 [REQ-12][ADJ-7]
  const active = board.filter((b) => b.state === 'active');
  active.forEach((b) => {
    active.forEach((o) => {
      if (o === b || o.cur.c === b.cur.c) return;
      const when = overlapText(b.cur.c, o.cur.c);
      if (when) b.warns.push(`칸 ${o.idx + 1}의 지금 신청 '${nm(o.cur.c)}'${josa(nm(o.cur.c), '과', '와')} ${when} 겹칩니다. 둘 중 하나만 성공할 수 있습니다.`);
    });
    const max = S.maxCredits;
    if (max != null && fixedCredits + cr(b.cur.c) > max) {
      b.warns.push(`이미 확정된 ${fixedCredits}학점에 더하면 ${fixedCredits + cr(b.cur.c)}학점으로 최대 ${max}학점을 넘습니다.`);
    }
  });
  return board;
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
function refocus(key, msg) {                   // 오류가 난 입력칸에 커서를 되돌린다
  const f = $(`form[data-key="${key}"]`);
  if (!f) return;
  const el = msg.startsWith('학점') ? f.elements.ccredits
    : (msg.startsWith('시간') || msg.startsWith('교시')) ? f.elements.ctime : f.elements.cname;
  if (el) { el.focus(); el.select(); }
}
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
      const times = parseTimes(form.elements.ctime.value);                      // [REQ-12][E-14]
      if (nameTaken(name)) throw new InputError('같은 이름의 과목이 이미 있습니다.'); // [E-04]
      const c = { id: uid('c'), name, credits, times };
      S.courses.push(c);
      S.slots.push({ id: uid('s'), primary: c.id, alts: [] });
      clearErr('addPrimary');
      commit(`새 칸을 만들었습니다. (칸 ${S.slots.length})`);
      const f = $('#f-addPrimary');
      if (f) f.elements.cname.focus();
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr('addPrimary', e.message);
      render(['addPrimary', form.elements.cname.value, form.elements.ccredits.value, form.elements.ctime.value]);
      refocus('addPrimary', e.message);
    }
  },

  // [REQ-01][REQ-02] 대안 추가 (새 과목)
  addAltNew(form) {
    const sid = form.dataset.slot;
    const key = 'altNew-' + sid;
    try {
      const name = parseName(form.elements.cname.value);
      const credits = parseCredits(form.elements.ccredits.value);
      const times = parseTimes(form.elements.ctime.value);                      // [REQ-12][E-14]
      if (nameTaken(name)) throw new InputError("같은 이름의 과목이 이미 있습니다. '이미 넣은 과목'에서 고르세요."); // [E-04]
      const c = { id: uid('c'), name, credits, times };
      S.courses.push(c);
      slotById(sid).alts.push(c.id);
      clearErr(key);
      commit('대안을 추가했습니다.');
      const f = $(`form[data-form="addAltNew"][data-slot="${sid}"]`);
      if (f) f.elements.cname.focus();
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr(key, e.message);
      render([key, form.elements.cname.value, form.elements.ccredits.value, form.elements.ctime.value]);
      refocus(key, e.message);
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
    commit(`'${name}'${josa(name, '을', '를')} 칸 ${S.slots.indexOf(s) + 1}에서 뺐습니다.`);
  },

  // [REQ-01][ADJ-3] 칸 삭제 (확인 필요)
  deleteSlot(btn) {
    const s = slotById(btn.dataset.slot);
    const n = s.alts.length;
    const ok = window.confirm(`1순위 '${nm(s.primary)}'${josa(nm(s.primary), '과', '와')} 대안 ${n}개가 들어 있는 칸을 삭제할까요?`);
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
      const times = parseTimes(form.elements.ctime.value);                      // [REQ-12][E-14]
      if (nameTaken(name, cid)) throw new InputError('같은 이름의 과목이 이미 있습니다.'); // [E-04]
      const n = usage(cid).length;
      if (n > 1 && !window.confirm(`이 과목은 ${n}개 칸에 쓰이고 있습니다. ${n}개 칸에 함께 적용할까요?`)) return;
      const c = course(cid);
      c.name = name;
      c.credits = credits;
      c.times = times;
      ui.editing = null;
      clearErr('edit');
      commit(n > 1 ? `${n}개 칸에 함께 적용했습니다.` : '수정했습니다.');
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr('edit', e.message);
      render(['edit', form.elements.cname.value, form.elements.ccredits.value, form.elements.ctime.value]);
      refocus('edit', e.message);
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

  toggleAdd(btn) {                                   // 칸의 '대안 추가' 입력줄 펼치기/접기
    ui.addOpen = ui.addOpen === btn.dataset.slot ? null : btn.dataset.slot;
    render();
    const f = ui.addOpen && $(`form[data-key="altNew-${ui.addOpen}"]`);
    if (f) f.elements.cname.focus();
  },
  goTab(btn) {
    S.lastTab = btn.dataset.tab;
    ui.editing = null;
    ui.addOpen = null;
    commit();
    $('#main').scrollTop = 0;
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
  const n = TABS.findIndex(([k]) => k === tab) + 1;
  const title = esc(TITLE[tab]).replace(/\[(.+?)\]/, '<em>$1</em>');
  const side = tab === 'plan' ? addSlotForm() : '';   // ① 은 제목 오른쪽에 '새 칸' 입력
  main.innerHTML = `<div class="hero"><div class="hero-txt"><p class="step-no">STEP 0${n}</p><h2>${title}</h2><p class="hint">${esc(HINT[tab])}</p></div>${side}</div>` + ({
    plan: viewPlan, basket: viewBasket, pre: viewPre, day: viewDay,
  }[tab])();
  // 오류가 난 입력칸은 사용자가 적은 값을 그대로 되살린다
  if (keep) {
    const [k, name, credits, time] = keep;
    const f = $(`form[data-key="${k}"]`);
    if (f) { f.elements.cname.value = name; f.elements.ccredits.value = credits; if (f.elements.ctime) f.elements.ctime.value = time || ''; }
  }
}

function renderTabs() {
  $('.tabs').innerHTML = TABS.map(([k, label], i) => `<button type="button" class="tab" role="tab" data-act="goTab" data-tab="${k}" aria-selected="${S.lastTab === k}"><span class="tab-no">0${i + 1}</span><span class="tab-lbl">${label}</span></button>`).join('<span class="tab-line" aria-hidden="true"></span>');
}

function renderSummary() {                            // 오른쪽 '학점 현황'
  const plan = planCredits();
  const max = S.maxCredits;
  const done = confirmedCredits(computeBoard());
  const { lo, hi } = creditRange();
  const v = maxVerdict();
  const nb = basketCourses().length;
  const nAlt = S.slots.reduce((a, s) => a + s.alts.length, 0);
  const cl = clashes();                                 // [REQ-12]
  const nClash = cl.length;
  const clashOver = cl.some((x) => x.level === 'over');
  const vIcon = { ok: 'check', caution: 'alert', over: 'alert', info: 'info' }[v.kind];
  const vText = v.kind === 'ok' ? '최대 학점을 넘지 않습니다' : v.text;
  const i = TABS.findIndex(([k]) => k === S.lastTab);
  const next = TABS[i + 1];
  $('#summary').innerHTML = `
    <div class="stat hl ${v.kind === 'over' ? 'over' : ''}"><span>계획 학점</span><b><span class="num">${plan}</span>학점</b></div>
    <div class="stat"><span>대안 적용 시</span><b><span class="num">${lo === hi ? lo : `${lo}–${hi}`}</span>학점</b></div>
    <div class="stat"><span>확정 학점</span><b><span class="num">${done}</span>학점</b></div>
    <div class="verdict ${v.kind}">${ic(vIcon)}<span>${esc(vText)}</span></div>
    <div class="facts">
      <span>${ic('basket')}예비함 <b class="num ${nb > BASKET_LIMIT ? 'over' : ''}">${nb}</b> / ${BASKET_LIMIT}강좌</span>
      <span>대안 <b class="num">${nAlt}</b>개 준비</span>
      ${nClash ? `<span>${ic('alert')}시간 겹침 <b class="num ${clashOver ? 'over' : ''}">${nClash}</b>건</span>` : ''}
    </div>
    ${next ? `<button type="button" class="btn btn-next" data-act="goTab" data-tab="${next[0]}">${next[1]}${euro(next[1])} ${ic('arrow')}</button>` : ''}`;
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

function courseRow(s, cid, rank, i) {               // 경로 카드 한 장 (낮은 카드)
  const isEdit = ui.editing && ui.editing.course === cid && ui.editing.slot === s.id;
  const badge = `<span class="rank ${rank === 1 ? 'r1' : ''}">${rank}순위</span>`;
  if (isEdit) {
    const c = course(cid);
    return `<div class="rc editing ${rank === 1 ? 'primary' : ''}">
      <form id="f-edit" class="edit-form" data-form="saveEdit" data-key="edit" data-course="${cid}" autocomplete="off">
        <div class="form-row">${badge}<input class="grow" type="text" name="cname" maxlength="40" value="${esc(c.name)}" aria-label="과목명"></div>
        <div class="form-row">
          <input class="cr" type="text" name="ccredits" inputmode="numeric" value="${c.credits}" aria-label="학점">
          <input class="tm grow" type="text" name="ctime" maxlength="40" value="${esc(fmtTimes(c.times))}" placeholder="시간 예: 월3-4 수3" aria-label="요일·교시 (선택)">
        </div>
        <div class="form-row">
          <button class="btn btn-primary btn-sm">저장</button>
          <button type="button" class="btn btn-sm" data-act="cancelEdit">취소</button>
        </div>
        ${errHtml('edit')}
      </form></div>`;
  }
  const others = usage(cid).filter((u) => u.slot.id !== s.id).map((u) => `칸 ${u.idx + 1}`);
  const shared = others.length ? `<span class="shared" title="${esc(usageText(cid))}">${others.join('·')}에도</span>` : '';
  const clash = cardClash(s, cid);                                                   // [REQ-12]
  const clashTag = clash.length ? `<span class="clash" title="${esc(clash.join('\n'))}">겹침</span>` : '';
  const tm = fmtTimes(timesOf(cid));
  const acts = rank === 1
    ? `<button type="button" class="ib" data-act="edit" data-course="${cid}" data-slot="${s.id}" aria-label="수정" title="수정">${ic('edit')}</button>`
    : `<button type="button" class="ib" data-act="move" data-dir="up" data-slot="${s.id}" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="순위 올리기" title="순위 올리기">${ic('up')}</button>
       <button type="button" class="ib" data-act="move" data-dir="down" data-slot="${s.id}" data-i="${i}" ${i === s.alts.length - 1 ? 'disabled' : ''} aria-label="순위 내리기" title="순위 내리기">${ic('down')}</button>
       <button type="button" class="ib" data-act="edit" data-course="${cid}" data-slot="${s.id}" aria-label="수정" title="수정">${ic('edit')}</button>
       <button type="button" class="ib del" data-act="removeAlt" data-course="${cid}" data-slot="${s.id}" aria-label="빼기" title="이 칸에서 빼기">${ic('x')}</button>`;
  return `<div class="rc ${rank === 1 ? 'primary' : ''} ${clash.length ? 'has-clash' : ''}">
    <div class="rc-top">${badge}${rank === 1 ? '' : diffHtml(cid, s.primary)}${shared}${clashTag}</div>
    <div class="c-name" title="${esc(nm(cid))}">${esc(nm(cid))}</div>
    <div class="c-cr"><span class="num">${cr(cid)}</span>학점 <span class="c-tm ${tm ? '' : 'muted'}">· ${tm ? esc(tm) : '시간 없음'}</span></div>
    <div class="c-acts">${acts}</div></div>`;
}

function addSlotForm() {                               // ① 제목 오른쪽 '새 칸' [REQ-01][REQ-12]
  return `<form id="f-addPrimary" class="add-slot" data-form="addPrimary" data-key="addPrimary" autocomplete="off">
      <div class="form-row">
        <input class="grow" type="text" name="cname" maxlength="40" placeholder="새 칸의 1순위 과목명" aria-label="1순위 과목명">
        <input class="cr" type="text" name="ccredits" inputmode="numeric" placeholder="학점" aria-label="학점">
        <input class="tm" type="text" name="ctime" maxlength="40" placeholder="시간 예: 월3-4 수3" aria-label="요일·교시 (선택)">
        <button class="btn btn-primary">${ic('plus')}칸 추가</button>
      </div>${errHtml('addPrimary')}
    </form>`;
}

/* ① 계획 [REQ-01][REQ-02][REQ-03] */
function viewPlan() {
  if (!S.slots.length) {
    return '<div class="card empty"><p>오른쪽 위에 1순위 과목을 넣으면 그 과목의 칸이 생깁니다.<br>칸 안에 실패했을 때 신청할 대안을 순서대로 붙일 수 있습니다.</p></div>';
  }
  const arrow = `<div class="rc-arrow" aria-hidden="true" title="실패 시 다음 과목">${ic('arrow')}</div>`;
  const slots = S.slots.map((s, idx) => {
    const options = S.courses
      .filter((c) => c.id !== s.primary)
      .map((c) => `<option value="${c.id}">${esc(c.name)} (${c.credits}학점) — ${esc(usageText(c.id))}</option>`).join('');
    const cards = [courseRow(s, s.primary, 1), ...s.alts.map((a, i) => courseRow(s, a, i + 2, i))];
    const range = slotCourses(s).map(cr);
    const lo = Math.min(...range); const hi = Math.max(...range);
    const open = ui.addOpen === s.id || !!ui.errors['altNew-' + s.id] || !!ui.errors['altOld-' + s.id];
    return `<section class="slot" aria-label="칸 ${idx + 1}">
      <div class="slot-side">
        <span class="slot-no">칸 ${String(idx + 1).padStart(2, '0')}</span>
        <span class="slot-meta"><span class="num">${lo === hi ? lo : `${lo}–${hi}`}</span>학점</span>
        <button type="button" class="link-del" data-act="deleteSlot" data-slot="${s.id}">칸 삭제</button>
      </div>
      <div class="route">${cards.join(arrow)}
        <button type="button" class="add-card" data-act="toggleAdd" data-slot="${s.id}" aria-expanded="${open}">${ic('plus')}<span>대안</span></button>
      </div>
      ${open ? `<div class="alt-forms">
        <form class="form-row" data-form="addAltNew" data-key="altNew-${s.id}" data-slot="${s.id}" autocomplete="off">
          <span class="lbl">새 과목</span>
          <input class="grow" type="text" name="cname" maxlength="40" placeholder="대안 과목명" aria-label="대안 과목명">
          <input class="cr" type="text" name="ccredits" inputmode="numeric" placeholder="학점" aria-label="대안 학점">
          <input class="tm" type="text" name="ctime" maxlength="40" placeholder="시간 예: 화5-6" aria-label="대안 요일·교시 (선택)">
          <button class="btn btn-sm">추가</button>
          ${errHtml('altNew-' + s.id)}
        </form>
        ${options ? `<form class="form-row" data-form="addAltExisting" data-slot="${s.id}">
          <span class="lbl">이미 넣은 과목</span>
          <select class="grow" name="course" aria-label="기존 과목 고르기"><option value="">고르기</option>${options}</select>
          <button class="btn btn-sm">추가</button>
          ${errHtml('altOld-' + s.id)}
        </form>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" data-act="toggleAdd" data-slot="${s.id}">닫기</button>
      </div>` : ''}
    </section>`;
  }).join('');
  return `<div class="slots">${slots}</div>`;
}

/* 시간표 격자 [REQ-13] — blocks: [{ c: 과목 id, kind: 'prim' | 'fixed' | 'now' }] */
/* 시간표 [REQ-13] — 월~금(토) × 교시 격자. 같은 요일에 시간이 이어 겹치는 과목은 빨간 '겹침' 칸 하나로 묶는다 */
const spanTxt = (x) => (x.s === x.e ? `${x.s}` : `${x.s}-${x.e}`);
const ttPrev = {};                                   // 시간표마다 직전에 그린 칸 — 새로 생긴 칸을 잠깐 강조한다
function ttItems(withT) {
  const cells = [];
  withT.forEach((b) => timesOf(b.c).forEach((t) => cells.push({ ...t, b })));
  const items = [];
  for (let d = 0; d < DAYS.length; d += 1) {
    const day = cells.filter((x) => x.d === d).sort((x, y) => x.s - y.s || withT.indexOf(x.b) - withT.indexOf(y.b));
    let grp = null;
    day.forEach((x) => {
      if (grp && x.s <= grp.e) { grp.list.push(x); grp.e = Math.max(grp.e, x.e); } else { grp = { d, s: x.s, e: x.e, list: [x] }; items.push(grp); }
    });
  }
  return { cells, items: items.map((g) => ({ ...g, clash: new Set(g.list.map((x) => x.b.c)).size > 1 })) };
}
function ttGrid(blocks, label) {
  const withT = blocks.filter((b) => timesOf(b.c).length);
  const noT = blocks.filter((b) => !timesOf(b.c).length);
  const note = noT.length ? `<p class="muted small tt-note">시간 없음: ${noT.map((b) => esc(nm(b.c))).join(', ')}</p>` : '';
  if (!withT.length) { ttPrev[label] = new Set(); return `<p class="muted small tt-empty">요일·교시를 넣은 과목이 없어 시간표를 그릴 수 없습니다. ① 계획에서 과목을 수정해 시간을 넣으세요.</p>${note}`; }
  const { cells, items } = ttItems(withT);
  const nd = cells.some((x) => x.d === 5) ? 6 : 5;
  const np = Math.max(9, ...cells.map((x) => x.e));
  const pos = (g) => `grid-row:${g.s + 1}/${g.e + 2};grid-column:${g.d + 2}`;
  const before = ttPrev[label];
  const now = new Set();
  const pop = (key) => { now.add(key); return before && !before.has(key) ? ' pop' : ''; };
  let h = `<div class="tt" style="--days:${nd}" role="img" aria-label="${esc(label)}">`;
  for (let d = 0; d < nd; d += 1) h += `<span class="tt-h" style="grid-row:1;grid-column:${d + 2}">${DAYS[d]}</span>`;
  for (let pr = 1; pr <= np; pr += 1) {
    h += `<span class="tt-p" style="grid-row:${pr + 1};grid-column:1">${pr}</span>`;
    for (let d = 0; d < nd; d += 1) h += `<span class="tt-c" style="grid-row:${pr + 1};grid-column:${d + 2}"></span>`;
  }
  items.forEach((g) => {
    const when = (x) => DAYS[x.d] + spanTxt(x);
    if (g.clash) {
      const who = g.list.map((x) => `<span class="tb-row">${esc(nm(x.b.c))}</span>`).join('');
      h += `<div class="tb clash${pop('clash' + g.list.map((x) => x.b.c + when(x)).join())}" style="${pos(g)}" title="겹침: ${esc(g.list.map((x) => `${nm(x.b.c)} ${when(x)}`).join(', '))}"><em>겹침</em>${who}</div>`;
    } else {
      const x = g.list[0];
      h += `<div class="tb ${x.b.kind}${pop(x.b.kind + x.b.c + when(x))}" style="${pos(g)}" title="${esc(nm(x.b.c))} ${when(x)}"><b>${esc(nm(x.b.c))}</b><small>${when(x)}</small></div>`;
    }
  });
  ttPrev[label] = now;
  const cg = items.filter((g) => g.clash);
  const list = cg.length
    ? `<ul class="tt-clash">${cg.map((g) => `<li>${ic('alert')}<span><b>${DAYS[g.d]}${spanTxt(g)}</b> ${g.list.map((x) => esc(nm(x.b.c))).join(' · ')}</span></li>`).join('')}</ul>`
    : '';
  return `${h}</div>${list}${note}`;
}

/* ② 예비함 점검 [REQ-03][REQ-04][REQ-05][REQ-12][REQ-13] */
function viewBasket() {
  if (!S.slots.length) return emptyView();
  const plan = planCredits();
  const { lo, hi } = creditRange();
  const v = maxVerdict();
  const list = basketCourses();
  const over = list.length - BASKET_LIMIT;
  const cl = clashes();
  const anyTime = S.courses.some((c) => c.times && c.times.length);
  const where = (e) => `칸 ${e.idx + 1}의 ${e.rank}순위 '${esc(nm(e.c))}'`;
  const clashMsg = {
    over: (x) => `${where(x.a)}${josa(nm(x.a.c), '과', '와')} ${where(x.b)}${josa(nm(x.b.c), '이', '가')} <b>${esc(x.when)}</b> 겹칩니다. 둘 다 들을 수 없으니 1순위를 바꾸세요.`,
    caution: (x) => `${where(x.a)}${josa(nm(x.a.c), '은', '는')} ${where(x.b)}${josa(nm(x.b.c), '과', '와')} <b>${esc(x.when)}</b> 겹칩니다. '${esc(nm(x.b.c))}'${josa(nm(x.b.c), '이', '가')} 성공하면 이 대안은 쓸 수 없습니다.`,
    note: (x) => `${where(x.a)}${josa(nm(x.a.c), '과', '와')} ${where(x.b)}${josa(nm(x.b.c), '이', '가')} <b>${esc(x.when)}</b> 겹칩니다. 두 대안을 함께 쓸 수는 없습니다.`,
  };
  const clashList = !anyTime
    ? '<p class="muted small">요일·교시를 넣은 과목이 없어 겹침을 확인할 수 없습니다.</p>'
    : cl.length
      ? `<ul class="clash-list">${cl.map((x) => `<li class="${x.level}">${ic(x.level === 'note' ? 'info' : 'alert')}<span>${clashMsg[x.level](x)}</span></li>`).join('')}</ul>`
      : '<div class="verdict ok">' + ic('check') + '<span>칸끼리 시간이 겹치는 과목이 없습니다.</span></div>';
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
      <h3>시간 겹침 점검 <span class="muted small">서로 다른 칸의 과목끼리</span></h3>
      <div class="clash-wrap">
        <div>${clashList}</div>
        <div><p class="tt-title">1순위 시간표</p>${ttGrid(S.slots.map((s) => ({ c: s.primary, kind: 'prim' })).filter((b) => course(b.c)), '1순위 과목 시간표')}</div>
      </div>
    </section>
    <section class="card">
      <h3>예비수강신청함에 담을 과목 (<span class="num">${list.length}</span> / ${BASKET_LIMIT})</h3>
      <ol class="basket">${list.map((c, i) => `<li><span class="idx">${i + 1}.</span><span>${esc(nm(c))} (${cr(c)}학점${timesOf(c).length ? ' · ' + esc(fmtTimes(timesOf(c))) : ''})</span><span class="where">${esc(usageText(c))}</span></li>`).join('')}</ol>
      ${over > 0 ? `<div class="verdict over" role="alert">예비수강신청함은 최대 ${BASKET_LIMIT}강좌입니다. ${over}개를 줄여야 합니다.</div>` : ''}
    </section>`;
}

/* ③ 사전 결과 [REQ-06] */
function viewPre() {
  if (!S.slots.length) return emptyView();
  const rows = basketCourses().map((cid) => {
    const p = S.pre[cid];
    const st = p ? p.status : null;
    const radio = (val) => `<label class="opt-${val}"><input type="radio" name="pre-${cid}" value="${val}" data-act="setPre" data-course="${cid}" ${st === val ? 'checked' : ''}>${PRE_LABEL[val]}</label>`;
    return `<div class="pre-row">
      <div><b>${esc(nm(cid))}</b> <span class="muted">(${cr(cid)}학점)</span><div class="muted small">${esc(usageText(cid))}</div></div>
      <div class="pre-opts" role="radiogroup" aria-label="${esc(nm(cid))} 사전 결과">
        <span class="seg">${radio('confirmed')}${radio('seats')}${radio('open0')}${radio('closed')}</span>
        <input class="seats" type="text" inputmode="numeric" data-act="setSeats" data-course="${cid}" value="${st === 'seats' && p.seats ? p.seats : ''}" ${st === 'seats' ? '' : 'disabled'} aria-label="남은 자리 수" placeholder="자리">
        <button type="button" class="btn btn-sm btn-ghost" data-act="clearPre" data-course="${cid}" ${st ? '' : 'disabled'}>지우기</button>
      </div>
      ${errHtml('seats-' + cid)}
    </div>`;
  }).join('');
  return `<section class="card">${rows}</section>`;
}

/* ④ 본 수강신청 [REQ-07][REQ-08][REQ-12][REQ-13] */
function viewDay() {
  if (!S.slots.length) return emptyView();
  const board = computeBoard();
  const SKIP = { taken: '다른 칸에서 확정·성공, 건너뜀', closed: '닫힘, 건너뜀', failed: '실패', failedElsewhere: '다른 칸에서 실패, 건너뜀' };
  const skipText = (x) => (x.skip === 'clash' ? `${esc(nm(x.clashWith))}${josa(nm(x.clashWith), '과', '와')} 시간 겹침, 건너뜀` : SKIP[x.skip]);
  const cards = board.map((b) => {
    const side = (tag) => `<div class="b-side"><span class="slot-no">칸 ${String(b.idx + 1).padStart(2, '0')}</span>${tag}</div>`;
    const undo = b.canUndo ? `<button type="button" class="btn btn-sm btn-ghost b-undo" data-act="undo" data-slot="${b.slot.id}">되돌리기</button>` : '<span></span>';
    const from = `<span class="b-from">1순위 ${esc(nm(b.slot.primary))}</span>`;
    if (b.state === 'pre') {
      return `<section class="brow is-done" aria-label="칸 ${b.idx + 1}">${side('<span class="tag done">확정</span>')}
        <div class="result-line"><b>${esc(nm(b.course))}</b> ${b.credits}학점 · 사전수강신청에서 확정 ${b.course === b.slot.primary ? '' : from}</div><span></span></section>`;
    }
    if (b.state === 'success') {
      const d = b.credits - cr(b.slot.primary);
      const dTxt = b.course === b.slot.primary || d === 0 ? '' : ` <span class="muted small">(1순위 대비 ${d > 0 ? '+' + d : '−' + -d}학점)</span>`;
      return `<section class="brow is-done" aria-label="칸 ${b.idx + 1}">${side('<span class="tag done">성공</span>')}
        <div class="result-line"><b>${esc(nm(b.course))}</b> ${b.credits}학점 신청 성공${dTxt} ${b.course === b.slot.primary ? '' : from}</div>${undo}</section>`;
    }
    const seq = `<ol class="seq">${b.items.map((x) => {
      const isNow = b.cur && x.c === b.cur.c;
      const cls = isNow ? 'is-now' : x.skip === 'failed' ? 'is-fail' : x.skip ? 'is-skip' : '';
      const st = isNow ? '지금 신청' : x.skip ? skipText(x) : '대기';
      return `<li class="${cls}"><span class="r">${x.rank}순위</span><span class="nm">${esc(nm(x.c))} (${cr(x.c)})</span><span class="st">${st}${!x.skip && !isNow ? ' · ' + esc(preInfo(x.c)) : ''}</span></li>`;
    }).join('')}</ol>`;
    if (b.state === 'none') {
      const why = b.allFailed ? '신청한 과목이 모두 실패했습니다.' : '더 신청할 수 있는 과목이 없습니다.';
      return `<section class="brow is-none" aria-label="칸 ${b.idx + 1}">${side('<span class="tag none">대안 없음</span>')}
        <div><div class="result-line">${why} <span class="loss">−${b.loss}학점</span></div>${seq}</div>${undo}</section>`;
    }
    const tm = fmtTimes(timesOf(b.cur.c));
    const warns = b.warns.length ? `<ul class="warns">${b.warns.map((w) => `<li>${ic('alert')}<span>${esc(w)}</span></li>`).join('')}</ul>` : '';
    return `<section class="brow is-active" aria-label="칸 ${b.idx + 1}">${side('<span class="tag active">신청 중</span>')}
      <div>
        <div class="now"><span class="what"><span class="now-lbl">지금 신청</span><b>${esc(nm(b.cur.c))}</b> ${cr(b.cur.c)}학점${tm ? ' · ' + esc(tm) : ''} · ${esc(preInfo(b.cur.c))}</span>
          <span class="acts">
            <button type="button" class="btn btn-ok" data-act="check" data-result="success" data-slot="${b.slot.id}" data-course="${b.cur.c}">${ic('check')}성공</button>
            <button type="button" class="btn btn-fail" data-act="check" data-result="fail" data-slot="${b.slot.id}" data-course="${b.cur.c}">${ic('x')}실패</button>
          </span></div>${warns}${seq}
      </div>${undo}</section>`;
  }).join('');
  const prog = board.map((b) => `<i class="p-${b.state}" title="칸 ${b.idx + 1}"></i>`).join('');
  const finished = board.every((b) => b.state !== 'active');
  let endLine = '';
  if (finished) {                                     // 설계 3장 흐름의 '최종 확정 학점 확인'
    const got = confirmedCredits(board);
    const gap = got - planCredits();
    endLine = `<div class="day-end" role="status">${ic('check')}<span>모든 칸이 끝났습니다. 최종 확정 <b class="num">${got}</b>학점
      <span class="muted">(계획 ${planCredits()}학점 대비 ${gap === 0 ? '±0' : gap > 0 ? '+' + gap : '−' + -gap})</span></span></div>`;
  }
  // 예상 시간표: 확정·성공한 과목 + 지금 신청할 과목 [REQ-13]
  const blocks = [];
  board.forEach((b) => {
    if (b.state === 'pre' || b.state === 'success') blocks.push({ c: b.course, kind: 'fixed' });
    else if (b.state === 'active') blocks.push({ c: b.cur.c, kind: 'now' });
  });
  const tt = `<aside class="card tt-card" aria-label="예상 시간표">
      <h3>${finished ? '최종 시간표' : '예상 시간표'}</h3>
      <p class="muted small tt-sub">${finished ? '확정·성공한 과목' : '확정·성공한 과목과 지금 신청할 과목. 결과를 누를 때마다 바뀝니다.'}</p>
      ${ttGrid(blocks, '예상 시간표')}
      <p class="tt-legend"><span class="lg fixed"></span>확정·성공${finished ? '' : ' <span class="lg now"></span>지금 신청 <span class="lg clash"></span>겹침'}</p>
    </aside>`;
  return `<div class="day-wrap"><div class="day-main"><div class="prog" aria-hidden="true">${prog}</div>
    ${endLine}<div class="board">${cards}</div></div>${tt}</div>`;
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
/* 넓은 화면에서는 화면 크기에 맞춰 전체를 키운다 (?fit=0 = 예전처럼 원래 크기) */
function fitScreen() {
  const off = new URLSearchParams(location.search).get('fit') === '0';
  const z = Math.min(window.innerWidth / 1280, window.innerHeight / 820);
  document.documentElement.style.zoom = !off && window.innerWidth >= 981 && z > 1.04 ? String(Math.min(1.6, Math.round(z * 100) / 100)) : '';
}
window.addEventListener('resize', fitScreen);
fitScreen();
load();
render();
