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
  plan: '위 칸일수록 먼저 신청합니다. 놓치면 안 되는 과목을 위에 두고, 실패했을 때 대신 신청할 과목을 순서대로 붙이세요.',
  basket: '학교 예비수강신청함에 담을 과목과, 결과에 따라 달라지는 학점을 확인하세요.',
  pre: '사전수강신청 결과를 보고 과목마다 상태를 고르세요.',
  day: '위에서부터 신청하세요. 결과를 누르면 다음에 할 일이 바로 보입니다.',
};
const ICON = {                                       // 선 아이콘 (화면 표시용)
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  left: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  right: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  grid: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M9 4v17M15 4v17"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  basket: '<path d="m5 11 4-7M19 11l-4-7M2 11h20M3.5 11l1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.6-7.4"/>',
};
const bare = (w) => String(w).replace(/\s*\([^()]*\)$/, '');   // '컴퓨팅사고 (01 김교수)' → 조사는 '컴퓨팅사고'에 붙인다
const euro = (w) => {                                // 받침에 따라 '으로'/'로'
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c % 28 !== 0 && c % 28 !== 8 ? '으로' : '로';
};
const josa = (w0, a, b) => {                         // 받침 있으면 a, 없으면 b (한글이 아니면 'a(b)')
  const w = bare(w0);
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
  d.courses.forEach((c) => {                         // [REQ-19] 분반·교수는 없어도 된다 (예전 저장 내용 포함)
    c.sec = typeof c.sec === 'string' ? c.sec.replace(/\s+/g, ' ').trim().slice(0, 20) : '';
  });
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
const secOf = (id) => (course(id) && course(id).sec) || '';
const nm = (id) => (course(id) ? course(id).name + (secOf(id) ? ` (${secOf(id)})` : '') : '(삭제된 과목)');
const nmH = (id) => {                                // 화면용: 과목명 + 작은 글씨 분반·교수 [REQ-19]
  const c = course(id);
  if (!c) return esc(nm(id));
  return esc(c.name) + (c.sec ? ` <span class="c-sec">${esc(c.sec)}</span>` : '');
};
const subj = (id) => (course(id) ? course(id).name.toLowerCase() : '');   // [REQ-19] 같은 과목 = 과목명이 같음 (분반은 달라도)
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
const parseSec = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 20);   // [REQ-19] 분반·교수 (선택, 20자)
// [E-04][REQ-19] 과목명과 분반·교수가 모두 같을 때만 같은 강좌로 본다
function nameTaken(name, sec, exceptId) {         // 같은 강좌가 있으면 그 과목을 돌려준다
  return S.courses.find((c) => c.id !== exceptId && sameName(c.name, name) && sameName(c.sec || '', sec));
}
const timeKey = (t) => fmtTimes(normTimes(t || []));
function dupMsg(sec, tail = '', taken = null, times = []) {
  // 분반·교수까지 같은데 시간이 다르면 = 같은 교수의 다른 시간 강좌일 수 있다 → 분반 번호로 구분하라고 알려 준다
  if (sec && taken && times.length && (taken.times || []).length && timeKey(times) !== timeKey(taken.times)) {
    return `같은 과목·같은 분반·교수가 이미 있습니다(${timeKey(taken.times)}). 같은 교수의 다른 시간 강좌라면 분반 번호를 함께 적으세요 (예: 01 김교수, 02 김교수).${tail}`;
  }
  return sec ? `같은 과목·같은 분반이 이미 있습니다.${tail}`
    : `같은 이름의 과목이 이미 있습니다. 다른 분반이면 분반·교수 칸에 적어 구분하세요.${tail}`;
}
// [REQ-19] 같은 과목의 다른 분반을 두 칸의 1순위로 둘 수 없다 (둘 다 성공해도 하나만 듣는다)
function primarySubjClash(name, exceptSlot) {
  const i = S.slots.findIndex((o) => o !== exceptSlot && course(o.primary) && sameName(course(o.primary).name, name));
  return i < 0 ? '' : `같은 과목의 다른 분반이 이미 칸 ${i + 1}의 1순위입니다. 그 칸의 대안으로 넣으세요.`;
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
  // 칸 순서 = 신청 순서라서, 위 칸이 먼저 과목을 차지한다 [REQ-20]
  const taken = new Set();     // 어느 칸에서든 확정·성공한 과목
  const takenSubj = new Set(); // 그 과목명 — 같은 과목의 다른 분반은 더 신청하지 않는다 [REQ-19]
  const free = (c) => !taken.has(c) && !takenSubj.has(subj(c));
  const take = (c) => { taken.add(c); takenSubj.add(subj(c)); };
  const done = S.slots.map((s) => {
    const list = slotCourses(s).filter((c) => course(c));
    const checks = (S.checks[s.id] || []).filter((k) => list.includes(k.course));
    // 규칙 1: 사전 결과 '확정' 과목이 있으면 그 칸은 확정 (1순위 우선, 그다음 높은 순위)
    const conf = list.find((c) => preOf(c) === 'confirmed' && free(c));
    if (conf) { take(conf); return { state: 'pre', course: conf }; }
    const succ = checks.find((k) => k.result === 'success' && free(k.course));
    if (succ) { take(succ.course); return { state: 'success', course: succ.course }; }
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
      else if (takenSubj.has(subj(c))) skip = 'sameSubj';         // 규칙 2-2 [REQ-19] 다른 분반이 이미 확정·성공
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

  // 지금 신청 과목에 붙이는 주의 [REQ-12][REQ-19][REQ-20][ADJ-7] — 위 칸을 먼저 신청한다
  const active = board.filter((b) => b.state === 'active');
  active.forEach((b, k) => { b.order = k + 1; });
  active.forEach((b) => {
    active.forEach((o) => {
      if (o === b || o.cur.c === b.cur.c) return;
      const on = `'${nm(o.cur.c)}'${josa(nm(o.cur.c), '과', '와')}`;
      if (subj(o.cur.c) === subj(b.cur.c)) {
        if (o.idx < b.idx) b.warns.push(`위 칸 ${o.idx + 1}에서 같은 과목 '${nm(o.cur.c)}'${josa(nm(o.cur.c), '을', '를')} 먼저 신청합니다. 그 분반이 성공하면 이 과목은 건너뜁니다.`);
        return;
      }
      const when = overlapText(b.cur.c, o.cur.c);
      if (!when) return;
      b.warns.push(o.idx < b.idx
        ? `위 칸 ${o.idx + 1}의 ${on} ${when} 겹칩니다. 위 칸 과목이 성공하면 이 과목은 신청할 수 없습니다.`
        : `아래 칸 ${o.idx + 1}의 ${on} ${when} 겹칩니다. 이 과목을 먼저 신청하세요.`);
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
    : (msg.startsWith('시간') || msg.startsWith('교시')) ? f.elements.ctime
      : msg.startsWith('같은 과목·같은 분반') && f.elements.csec ? f.elements.csec : f.elements.cname;
  if (el) { el.focus(); el.select(); }
}
function clearErr(key) { delete ui.errors[key]; }
const altFormShown = (sid) => ui.addOpen === sid || !!ui.errors['altNew-' + sid] || !!ui.errors['altOld-' + sid];

const keepVals = (key, f) => [key, f.elements.cname.value, f.elements.ccredits.value, f.elements.ctime.value, f.elements.csec ? f.elements.csec.value : ''];

// [REQ-02][REQ-20] 칸 안 순서를 새로 정한다 (list[0] = 1순위). 버튼과 끌기가 함께 쓴다
function reorderSlot(s, list, movedId) {
  const before = slotCourses(s).join();
  if (list.join() === before) { render(); return; }
  const np = list[0];
  if (np !== s.primary) {                                          // 1순위가 바뀌는 경우
    let why = '';
    if (usage(np).some((u) => u.slot !== s)) why = '다른 칸에도 들어 있는 과목은 1순위로 올릴 수 없습니다. 다른 칸에서 먼저 빼세요.'; // [E-17]
    else why = primarySubjClash(course(np).name, s);               // [E-16]
    if (why) { render(); toast(why, 4500); return; }
  }
  s.primary = np;
  s.alts = list.slice(1);
  const k = list.indexOf(movedId) + 1;
  commit(np !== before.split(',')[0] ? `'${nm(np)}'${josa(nm(np), '을', '를')} 1순위로 올렸습니다.`
    : movedId ? `'${nm(movedId)}'${josa(nm(movedId), '을', '를')} ${k}순위로 옮겼습니다.` : '');
}
// [REQ-20] 칸 순서(= 신청 순서)를 새로 정한다
function reorderSlots(ids, movedId) {
  if (ids.join() === S.slots.map((x) => x.id).join()) { render(); return; }
  S.slots = ids.map(slotById);
  const k = ids.indexOf(movedId) + 1;
  const s = slotById(movedId);
  commit(s ? `'${nm(s.primary)}' 칸을 ${k}번째로 옮겼습니다. 위 칸부터 신청합니다.` : '');
}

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
      const sec = parseSec(form.elements.csec.value);                          // [REQ-19]
      const credits = parseCredits(form.elements.ccredits.value);
      const times = parseTimes(form.elements.ctime.value);                      // [REQ-12][E-14]
      const dup = nameTaken(name, sec);
      if (dup) throw new InputError(dupMsg(sec, '', dup, times));              // [E-04]
      const other = primarySubjClash(name);                                    // [E-16]
      if (other) throw new InputError(other);
      const c = { id: uid('c'), name, sec, credits, times };
      S.courses.push(c);
      S.slots.push({ id: uid('s'), primary: c.id, alts: [] });
      clearErr('addPrimary');
      commit(`새 칸을 만들었습니다. (칸 ${S.slots.length})`);
      const f = $('#f-addPrimary');
      if (f) f.elements.cname.focus();
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr('addPrimary', e.message);
      render(keepVals('addPrimary', form));
      refocus('addPrimary', e.message);
    }
  },

  // [REQ-01][REQ-02] 대안 추가 (새 과목)
  addAltNew(form) {
    const sid = form.dataset.slot;
    const key = 'altNew-' + sid;
    try {
      const name = parseName(form.elements.cname.value);
      const sec = parseSec(form.elements.csec.value);                          // [REQ-19]
      const credits = parseCredits(form.elements.ccredits.value);
      const times = parseTimes(form.elements.ctime.value);                      // [REQ-12][E-14]
      const dup = nameTaken(name, sec);
      if (dup) throw new InputError(dupMsg(sec, (ALT2 ? " 같은 강좌라면 '이미 넣은 과목에서 고르기'를 누르세요." : " 같은 강좌라면 '이미 넣은 과목'에서 고르세요."), dup, times)); // [E-04]
      const c = { id: uid('c'), name, sec, credits, times };
      S.courses.push(c);
      slotById(sid).alts.push(c.id);
      clearErr(key);
      commit('대안을 추가했습니다.');
      const f = $(`form[data-form="addAltNew"][data-slot="${sid}"]`);
      if (f) f.elements.cname.focus();
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr(key, e.message);
      render(keepVals(key, form));
      refocus(key, e.message);
    }
  },

  // [REQ-02][ADJ-1] 대안 추가 (기존 과목) — 새 입력줄: 과목 단추를 눌러 바로 추가
  pickAlt(btn) { actions.addAltExisting({ dataset: { slot: btn.dataset.slot }, elements: { course: { value: btn.dataset.course } } }); },
  altMode(btn) {
    ui.altMode = btn.dataset.mode;
    Object.keys(ui.errors).forEach((k) => { if (/^alt(New|Old)-/.test(k)) delete ui.errors[k]; });
    render();
    const sid = btn.dataset.slot;
    const el = ui.altMode === 'new' ? $(`form[data-key="altNew-${sid}"]`)?.elements.cname : $(`.alt-forms .pick:not([disabled])`);
    if (el) el.focus();
  },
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

  // [REQ-02] 대안 순위 올리기·내리기 — 2순위를 올리면 1순위와 자리를 바꾼다 [REQ-20]
  move(btn) {
    const s = slotById(btn.dataset.slot);
    const i = +btn.dataset.i + 1;                                  // 칸 안 순서 (0 = 1순위)
    const j = i + (btn.dataset.dir === 'up' ? -1 : 1);
    const list = slotCourses(s);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    reorderSlot(s, list, btn.dataset.course);
  },
  // [REQ-20] 칸 순서(= 신청 순서) 올리기·내리기
  moveSlot(btn) {
    const i = S.slots.findIndex((x) => x.id === btn.dataset.slot);
    const j = i + (btn.dataset.dir === 'up' ? -1 : 1);
    if (i < 0 || j < 0 || j >= S.slots.length) return;
    const list = S.slots.slice();
    [list[i], list[j]] = [list[j], list[i]];
    reorderSlots(list.map((x) => x.id), btn.dataset.slot);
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
      const sec = parseSec(form.elements.csec.value);                          // [REQ-19]
      const credits = parseCredits(form.elements.ccredits.value);
      const times = parseTimes(form.elements.ctime.value);                      // [REQ-12][E-14]
      const dup = nameTaken(name, sec, cid);
      if (dup) throw new InputError(dupMsg(sec, '', dup, times));              // [E-04]
      const prim = usage(cid).find((u) => u.rank === 1);
      const other = prim ? primarySubjClash(name, prim.slot) : '';             // [E-16]
      if (other) throw new InputError(other);
      const n = usage(cid).length;
      if (n > 1 && !window.confirm(`이 과목은 ${n}개 칸에 쓰이고 있습니다. ${n}개 칸에 함께 적용할까요?`)) return;
      const c = course(cid);
      c.name = name;
      c.sec = sec;
      c.credits = credits;
      c.times = times;
      ui.editing = null;
      clearErr('edit');
      commit(n > 1 ? `${n}개 칸에 함께 적용했습니다.` : '수정했습니다.');
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      setErr('edit', e.message);
      render(keepVals('edit', form));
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
    const sid = btn.dataset.slot;
    const shown = altFormShown(sid);
    // 오류 문구가 남아 있으면 입력줄이 계속 열려 있어 [닫기]가 듣지 않았다(FIX-8) → 접거나 다른 칸을 열 때 대안 입력줄 오류를 모두 지운다
    Object.keys(ui.errors).forEach((k) => { if (/^alt(New|Old)-/.test(k)) delete ui.errors[k]; });
    ui.addOpen = shown ? null : sid;
    ui.altMode = 'new';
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
/* ───────── 움직임 ─────────
 * 탭을 바꾸면 화면이 살짝 올라오며 나타나고, 칸·카드는 순서가 바뀌면 원래 자리에서 새 자리로 미끄러진다(FLIP).
 * 새로 생긴 칸·카드·입력줄은 작게 커지며 나타나고, 학점 숫자가 바뀌면 살짝 튀어 오른다.
 * ?motion=0 이거나 운영체제에서 '움직임 줄이기'를 켜면 움직이지 않는다. ?bal=0 = 예전 칸 배치 */
const QS = new URLSearchParams(location.search);
const BAL = QS.get('bal') !== '0';
const BK2 = QS.get('bk') !== '0';
const ALT2 = QS.get('alt') !== '0';
const UX2 = QS.get('ux') !== '0';                 // 읽기 조정 (12-11 시험 뒤): 학점 현황 이름, ④ 지금 신청 줄 나눔, 흐린 글씨 대비. ?ux=0 = 예전               // 대안 입력줄: '새 과목 입력 / 이미 넣은 과목에서 고르기' 두 탭 + 눌러서 바로 추가. ?alt=0 = 예전 두 줄 폼                  // ② 두 열 배치 (왼쪽 학점·겹침·예비함, 오른쪽 시간표). ?bk=0 = 예전 세로 쌓기
document.documentElement.classList.toggle('ux2', UX2);
const LAY2 = QS.get('lay') !== '0';               // 배치 정돈 (12-11 시험 뒤): 제목 고정·카드 위 끝 맞춤·같은 높이·진행 막대 이름표·대안 자리. ?lay=0 = 예전
document.documentElement.classList.toggle('lay2', LAY2);
const COLS = 3;
const motion = {
  lastTab: null,
  on: QS.get('motion') !== '0' && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
};
const EASE = 'cubic-bezier(.2, .8, .2, 1)';
const FLIP_SEL = '#main .slot, #main .route > .rc[data-course], #main .alt-forms, #main .brow';
function anim(el, frames, ms) { if (motion.on && el && el.animate) el.animate(frames, { duration: ms, easing: EASE }); }
function flipKey(el) {
  if (el.matches('.slot')) return 's' + el.dataset.slot;
  if (el.matches('.rc[data-course]')) { const sl = el.closest('[data-slot]'); return 'c' + (sl ? sl.dataset.slot : '') + el.dataset.course; }
  if (el.matches('.alt-forms')) { const sl = el.closest('.slot'); return 'f' + (sl ? sl.dataset.slot : ''); }
  if (el.matches('.brow')) return 'b' + el.getAttribute('aria-label');
  return null;
}
function flipSnap() {
  const m = new Map();
  if (!motion.on) return m;
  document.querySelectorAll(FLIP_SEL).forEach((el) => { const k = flipKey(el); if (k) m.set(k, el.getBoundingClientRect()); });
  return m;
}
function flipPlay(before) {
  if (!motion.on) return;
  const z = parseFloat(document.documentElement.style.zoom) || 1;
  document.querySelectorAll(FLIP_SEL).forEach((el) => {
    const k = flipKey(el);
    if (!k) return;
    const was = before.get(k);
    if (!was) { if (before.size) anim(el, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], 240); return; }
    const now = el.getBoundingClientRect();
    const dx = (was.left - now.left) / z; const dy = (was.top - now.top) / z;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    anim(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], 320);
  });
}
function numSnap() {
  const m = new Map();
  document.querySelectorAll('#summary .stat').forEach((st) => m.set(st.firstElementChild.textContent, st.querySelector('b').textContent));
  return m;
}
function numPlay(before) {
  document.querySelectorAll('#summary .stat').forEach((st) => {
    const b = st.querySelector('b');
    const was = before.get(st.firstElementChild.textContent);
    if (was != null && was !== b.textContent) anim(b, [{ transform: 'translateY(-6px) scale(1.12)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], 360);
  });
}

function render(keep) {
  if (typeof tp !== 'undefined') tp.form = null;     // 화면을 다시 그리면 열려 있던 시간 격자는 닫힌다
  const before = motion.lastTab === S.lastTab ? flipSnap() : null;
  const nums = numSnap();
  renderTabs();
  renderSummary();
  renderBanner();
  const tab = S.lastTab;
  const main = $('#main');
  const n = TABS.findIndex(([k]) => k === tab) + 1;
  const title = esc(TITLE[tab]).replace(/\[(.+?)\]/, '<em>$1</em>');
  const side = tab === 'plan' && !LAY2 ? addSlotForm() : '';   // ① 은 제목 오른쪽에 '새 칸' 입력 (LAY2 는 본문 첫 줄)
  const INNER = ['.board', '.bk-left > .card:last-child'];   // 카드 안에서 넘기는 목록은 다시 그려도 넘긴 자리 유지 (LAY2)
  const keepScroll = motion.lastTab === tab ? INNER.map((q) => { const el = main.querySelector(q); return el ? el.scrollTop : 0; }) : null;
  const heroHtml = `<div class="hero"><div class="hero-txt"><p class="step-no">STEP 0${n}</p><h2>${title}</h2><p class="hint">${esc(HINT[tab])}</p></div>${side}</div>`;
  const body = (tab === 'plan' && LAY2 ? `<div class="add-bar"><p class="ab-l"><b>새 칸 만들기</b><span>1순위 과목 입력</span></p>${addSlotForm()}</div>` : '') + ({ plan: viewPlan, basket: viewBasket, pre: viewPre, day: viewDay }[tab])();
  if (LAY2) {                                         // 제목은 본문 스크롤 밖에 두고, 첫 카드와 학점 현황의 위 끝을 맞춘다
    let hb = $('#heroBox');
    if (!hb) { hb = document.createElement('div'); hb.id = 'heroBox'; main.parentNode.insertBefore(hb, main); }
    hb.innerHTML = heroHtml; main.innerHTML = body;
    if (keepScroll) INNER.forEach((q, i) => { const el = main.querySelector(q); if (el) el.scrollTop = keepScroll[i]; });
  } else main.innerHTML = heroHtml + body;
  if (motion.lastTab !== null) {                     // 처음 그릴 때는 움직이지 않는다
    if (before) flipPlay(before); else anim(main, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 260);
    numPlay(nums);
  }
  motion.lastTab = S.lastTab;
  // 오류가 난 입력칸은 사용자가 적은 값을 그대로 되살린다
  if (keep) {
    const [k, name, credits, time, sec] = keep;
    const f = $(`form[data-key="${k}"]`);
    if (f) {
      f.elements.cname.value = name; f.elements.ccredits.value = credits;
      if (f.elements.ctime) f.elements.ctime.value = time || '';
      if (f.elements.csec) f.elements.csec.value = sec || '';
    }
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
    <div class="stat"${UX2 ? ' title="칸마다 1순위 대신 대안이 신청될 때 나올 수 있는 학점 범위 (가장 적을 때 ~ 가장 많을 때)"' : ''}><span>${UX2 ? '대안으로 바뀌면' : '대안 적용 시'}</span><b><span class="num">${lo === hi ? lo : `${lo}–${hi}`}</span>학점</b></div>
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
        <div class="form-row"><input class="sec grow" type="text" name="csec" maxlength="20" value="${esc(c.sec || '')}" placeholder="분반·교수 예: 01 김교수" aria-label="분반·교수 (선택)"></div>
        <div class="form-row">
          <input class="cr" type="text" name="ccredits" inputmode="numeric" value="${c.credits}" aria-label="학점">
          ${tmField('tm-wrap grow', fmtTimes(c.times), '시간 예: 월3-4 수3', '요일·교시 (선택)')}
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
  const upLbl = i === 0 ? '1순위로 올리기' : '순위 올리기';
  const acts = rank === 1
    ? `<button type="button" class="ib" data-act="edit" data-course="${cid}" data-slot="${s.id}" aria-label="수정" title="수정">${ic('edit')}</button>`
    : `<button type="button" class="ib" data-act="move" data-dir="up" data-slot="${s.id}" data-course="${cid}" data-i="${i}" aria-label="${upLbl}" title="${upLbl}">${ic('left')}</button>
       <button type="button" class="ib" data-act="move" data-dir="down" data-slot="${s.id}" data-course="${cid}" data-i="${i}" ${i === s.alts.length - 1 ? 'disabled' : ''} aria-label="순위 내리기" title="순위 내리기">${ic('right')}</button>
       <button type="button" class="ib" data-act="edit" data-course="${cid}" data-slot="${s.id}" aria-label="수정" title="수정">${ic('edit')}</button>
       <button type="button" class="ib del" data-act="removeAlt" data-course="${cid}" data-slot="${s.id}" aria-label="빼기" title="이 칸에서 빼기">${ic('x')}</button>`;
  return `<div class="rc ${rank === 1 ? 'primary' : ''} ${clash.length ? 'has-clash' : ''}" data-drag="card" data-slot="${s.id}" data-course="${cid}">
    <div class="rc-top">${badge}${rank === 1 ? '' : diffHtml(cid, s.primary)}${shared}${clashTag}</div>
    <div class="c-name" title="${esc(nm(cid))}">${nmH(cid)}</div>
    <div class="c-cr"><span class="num">${cr(cid)}</span>학점 <span class="c-tm ${tm ? '' : 'muted'}">· ${tm ? esc(tm) : '시간 없음'}</span></div>
    <div class="c-acts">${acts}</div></div>`;
}

// [REQ-21] 시간 입력칸 + [시간표에서 고르기] 버튼. 글자로 적어도 되고, 격자에서 끌어 골라도 된다
function tmField(cls, value, ph, aria) {
  return `<span class="${cls}"><input class="tm" type="text" name="ctime" maxlength="40" value="${esc(value)}" placeholder="${ph}" aria-label="${aria}">`
    + `<button type="button" class="ib tp-btn" data-act="pickTime" aria-label="시간표에서 끌어서 고르기" aria-expanded="false" title="시간표에서 끌어서 고르기">${ic('grid')}</button></span>`;
}

function addSlotForm() {                               // ① 제목 오른쪽 '새 칸' [REQ-01][REQ-12]
  return `<form id="f-addPrimary" class="add-slot" data-form="addPrimary" data-key="addPrimary" autocomplete="off">
      <div class="form-row">
        <input class="grow" type="text" name="cname" maxlength="40" placeholder="새 칸의 1순위 과목명" aria-label="1순위 과목명">
        <input class="sec" type="text" name="csec" maxlength="20" placeholder="예: 01 김교수" aria-label="분반·교수 (선택)">
        <input class="cr" type="text" name="ccredits" inputmode="numeric" placeholder="학점" aria-label="학점">
        ${tmField('tm-wrap', '', '시간 예: 월3-4 수3', '요일·교시 (선택)')}
        <button class="btn btn-primary">${ic('plus')}칸 추가</button>
      </div>${errHtml('addPrimary')}
    </form>`;
}

const addBtn = (s, open) => `<button type="button" class="add-card" data-act="toggleAdd" data-slot="${s.id}" aria-expanded="${open}">${ic('plus')}<span>대안</span></button>`;
/* 칸 균형: 줄마다 카드 자리 3개 + 오른쪽 끝 [+ 대안] 자리. 빈 카드 자리는 옅은 점선 [?bal=0 = 예전] */
function balRoute(cards, add, arrow) {
  const ghost = '<span class="ghost-card" aria-hidden="true"></span>';
  const gap = '<span class="rc-gap" aria-hidden="true"></span>';
  const rows = [];
  for (let i = 0; i < Math.max(1, cards.length); i += COLS) rows.push(cards.slice(i, i + COLS));
  return rows.map((row, r) => {
    const cells = [...row];
    while (cells.length < COLS) cells.push(ghost);
    const line = cells.map((c, i) => (i === 0 ? c : (i < row.length ? arrow : gap) + c)).join('');
    return line + (r === rows.length - 1 ? add : '<span class="add-gap" aria-hidden="true"></span>');
  }).join('');
}

/* 대안 입력줄 (12-11 ALT2) [REQ-01][REQ-02][ADJ-1][REQ-19] */
function altWhy(s, cid) {                             // 넣을 수 없는 까닭 (E-05·E-06을 미리 보여 준다)
  if (slotCourses(s).includes(cid)) return '이미 이 칸에 있음';
  if (usage(cid).some((u) => u.rank === 1)) return '다른 칸의 1순위라 넣을 수 없음';
  return '';
}
function altPanel(s, idx) {
  const mode = ui.altMode === 'pick' ? 'pick' : 'new';
  const next = slotCourses(s).length + 1;
  const list = S.courses.filter((c) => c.id !== s.primary).map((c) => ({ c, why: altWhy(s, c.id) }));
  list.sort((a, b) => (a.why ? 1 : 0) - (b.why ? 1 : 0));
  const okN = list.filter((x) => !x.why).length;
  const tab = (m, label, extra = '') => `<button type="button" role="tab" class="alt-tab${mode === m ? ' on' : ''}" aria-selected="${mode === m}" data-act="altMode" data-mode="${m}" data-slot="${s.id}">${label}${extra}</button>`;
  const body = mode === 'new'
    ? `<form class="alt-new" data-form="addAltNew" data-key="altNew-${s.id}" data-slot="${s.id}" autocomplete="off">
          <div class="fld f-name"><span class="fl">과목명 <i>필수</i></span><input type="text" name="cname" maxlength="40" placeholder="예: 글쓰기의 기초" aria-label="대안 과목명"></div>
          <div class="fld f-cr"><span class="fl">학점 <i>필수</i></span><input class="cr" type="text" name="ccredits" inputmode="numeric" placeholder="1~6" aria-label="대안 학점"></div>
          <div class="fld f-sec"><span class="fl">분반·교수 <em>선택</em></span><input class="sec" type="text" name="csec" maxlength="20" placeholder="예: 01 김교수" aria-label="대안 분반·교수 (선택)"></div>
          <div class="fld f-tm"><span class="fl">요일·교시 <em>선택 · ▦로 고르기</em></span>${tmField('tm-wrap', '', '예: 화5-6', '대안 요일·교시 (선택)')}</div>
          <button class="btn btn-primary alt-submit">${ic('plus')}${next}순위로 추가</button>
          ${errHtml('altNew-' + s.id)}
        </form>`
    : `<div class="pick-list" role="list">${list.length ? list.map(({ c, why }) => `<button type="button" role="listitem" class="pick${why ? ' no' : ''}" data-act="pickAlt" data-slot="${s.id}" data-course="${c.id}" ${why ? 'disabled' : ''}>
            <span class="pk-name">${nmH(c.id)}</span>
            <span class="pk-meta">${cr(c.id)}학점${timesOf(c.id).length ? ' · ' + esc(fmtTimes(timesOf(c.id))) : ''}</span>
            <span class="pk-where">${why ? esc(why) : esc(usageText(c.id))}</span>
            ${why ? '' : `<span class="pk-add">${ic('plus')}추가</span>`}
          </button>`).join('') : '<p class="muted small">고를 수 있는 과목이 없습니다. 새 과목 입력을 쓰세요.</p>'}</div>
        ${errHtml('altOld-' + s.id)}`;
  return `<div class="alt-forms alt2">
      <div class="alt-head">
        <span class="alt-title">칸 ${String(idx + 1).padStart(2, '0')}에 대안 추가 <span class="muted">· ${next}순위로 들어갑니다</span></span>
        <span class="alt-tabs" role="tablist">${tab('new', '새 과목 입력')}${tab('pick', '이미 넣은 과목에서 고르기', ` <span class="cnt">${okN}</span>`)}</span>
        <button type="button" class="btn btn-ghost btn-sm alt-close" data-act="toggleAdd" data-slot="${s.id}">${ic('x')}닫기</button>
      </div>
      ${body}
    </div>`;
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
      .map((c) => `<option value="${c.id}">${esc(nm(c.id))} · ${c.credits}학점 — ${esc(usageText(c.id))}</option>`).join('');
    const cards = [courseRow(s, s.primary, 1), ...s.alts.map((a, i) => courseRow(s, a, i + 2, i))];
    const range = slotCourses(s).map(cr);
    const lo = Math.min(...range); const hi = Math.max(...range);
    const open = altFormShown(s.id);
    const n = S.slots.length;
    return `<section class="slot" aria-label="칸 ${idx + 1}" data-slot="${s.id}">
      <div class="slot-side" data-drag="slot">
        <span class="slot-no">${ic('grip')}칸 ${String(idx + 1).padStart(2, '0')}</span>
        <span class="slot-meta"><span class="num">${lo === hi ? lo : `${lo}–${hi}`}</span>학점</span>
        <span class="slot-acts">
          <button type="button" class="ib" data-act="moveSlot" data-dir="up" data-slot="${s.id}" ${idx === 0 ? 'disabled' : ''} aria-label="칸 ${idx + 1} 위로 옮기기 (먼저 신청)" title="위로 (먼저 신청)">${ic('up')}</button>
          <button type="button" class="ib" data-act="moveSlot" data-dir="down" data-slot="${s.id}" ${idx === n - 1 ? 'disabled' : ''} aria-label="칸 ${idx + 1} 아래로 옮기기" title="아래로">${ic('down')}</button>
        </span>
        <button type="button" class="link-del" data-act="deleteSlot" data-slot="${s.id}">칸 삭제</button>
      </div>
      <div class="route">${BAL ? balRoute(cards, addBtn(s, open), arrow) : cards.join(arrow) + addBtn(s, open)}
      </div>
      ${open && ALT2 ? altPanel(s, idx) : ''}
      ${open && !ALT2 ? `<div class="alt-forms">
        <form class="form-row" data-form="addAltNew" data-key="altNew-${s.id}" data-slot="${s.id}" autocomplete="off">
          <span class="lbl">새 과목</span>
          <input class="grow" type="text" name="cname" maxlength="40" placeholder="대안 과목명" aria-label="대안 과목명">
          <input class="sec" type="text" name="csec" maxlength="20" placeholder="예: 01 김교수" aria-label="대안 분반·교수 (선택)">
          <input class="cr" type="text" name="ccredits" inputmode="numeric" placeholder="학점" aria-label="대안 학점">
          ${tmField('tm-wrap', '', '시간 예: 화5-6', '대안 요일·교시 (선택)')}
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
  const tip = `<p class="slots-tip">${ic('info')}<span><b>위 칸부터 신청합니다.</b> 칸은 왼쪽 칸 번호를, 과목은 카드를 끌어서 순서를 바꿀 수 있습니다. 화살표 버튼으로도 바꿀 수 있습니다.</span></p>`;
  return `${tip}<div class="slots">${slots}</div>`;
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
      h += `<div class="tb ${x.b.kind}${pop(x.b.kind + x.b.c + when(x))}" style="${pos(g)}" title="${esc(nm(x.b.c))} ${when(x)}"><b>${esc(course(x.b.c).name)}</b><small>${when(x)}</small></div>`;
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
  const ttHtml = ttGrid(S.slots.map((s) => ({ c: s.primary, kind: 'prim' })).filter((b) => course(b.c)), '1순위 과목 시간표');
  const credCard = `<section class="card">
      <h3>학점</h3>
      <dl class="kv">
        <dt>계획 학점 (모든 1순위 성공)</dt><dd><span class="num">${plan}</span>학점</dd>
        <dt>대안으로 바뀔 때 가능한 범위</dt><dd><span class="num">${lo} ~ ${hi}</span>학점</dd>
        <dt>최대 학점</dt><dd>${S.maxCredits == null ? '<span class="muted">미입력</span>' : `<span class="num">${S.maxCredits}</span>학점`}</dd>
      </dl>
      <p class="muted small" style="margin:6px 0 0">가능한 범위는 모든 칸이 1순위나 대안 중 하나로는 성공한다는 전제로 계산합니다.</p>
      <div class="verdict ${v.kind}" role="status">${esc(v.text)}</div>
    </section>`;
  const basketCard = `<section class="card">
      <h3>예비수강신청함에 담을 과목 (<span class="num">${list.length}</span> / ${BASKET_LIMIT})</h3>
      <ol class="basket">${list.map((c, i) => `<li><span class="idx">${i + 1}.</span><span>${esc(nm(c))} (${cr(c)}학점${timesOf(c).length ? ' · ' + esc(fmtTimes(timesOf(c))) : ''})</span><span class="where">${esc(usageText(c))}</span></li>`).join('')}</ol>
      ${over > 0 ? `<div class="verdict over" role="alert">예비수강신청함은 최대 ${BASKET_LIMIT}강좌입니다. ${over}개를 줄여야 합니다.</div>` : ''}
    </section>`;
  if (BK2) {
    return `<div class="bk2">
      <div class="bk-left">${credCard}
        <section class="card">
          <h3>시간 겹침 점검 <span class="muted small">서로 다른 칸의 과목끼리</span></h3>
          ${clashList}
        </section>
        ${basketCard}
      </div>
      <section class="card bk-tt"><h3>1순위 시간표 <span class="muted small">모든 1순위가 성공했을 때</span></h3>${ttHtml}${LAY2 ? '<p class="tt-legend"><span class="lg prim"></span>1순위 과목 <span class="lg clash"></span>시간 겹침</p>' : ''}</section>
    </div>`;
  }
  return `${credCard}
    <section class="card">
      <h3>시간 겹침 점검 <span class="muted small">서로 다른 칸의 과목끼리</span></h3>
      <div class="clash-wrap">
        <div>${clashList}</div>
        <div><p class="tt-title">1순위 시간표</p>${ttHtml}</div>
      </div>
    </section>
    ${basketCard}`;
}

/* ③ 사전 결과 [REQ-06] */
function viewPre() {
  if (!S.slots.length) return emptyView();
  const rows = basketCourses().map((cid) => {
    const p = S.pre[cid];
    const st = p ? p.status : null;
    const radio = (val) => `<label class="opt-${val}"><input type="radio" name="pre-${cid}" value="${val}" data-act="setPre" data-course="${cid}" ${st === val ? 'checked' : ''}>${LAY2 ? '<i class="dot" aria-hidden="true"></i>' : ''}${PRE_LABEL[val]}</label>`;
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
const PG_FULL = 5;                                   // 칸이 이보다 많으면 막대 아래에 번호만 (색 뜻은 범례로)
const progMemo = {};                                // 칸별 지난 상태 (막대 차오름 연출용)
function viewDay() {
  if (!S.slots.length) return emptyView();
  const board = computeBoard();
  const SKIP = { taken: '다른 칸에서 확정·성공, 건너뜀', sameSubj: '같은 과목 다른 분반 확정·성공, 건너뜀', closed: '닫힘, 건너뜀', failed: '실패', failedElsewhere: '다른 칸에서 실패, 건너뜀' };
  const skipText = (x) => (x.skip === 'clash' ? `${esc(nm(x.clashWith))}${josa(nm(x.clashWith), '과', '와')} 시간 겹침, 건너뜀` : SKIP[x.skip]);
  const cards = board.map((b) => {
    const side = (tag) => `<div class="b-side"><span class="slot-no">칸 ${String(b.idx + 1).padStart(2, '0')}</span>${tag}</div>`;
    const undo = b.canUndo ? `<button type="button" class="btn btn-sm btn-ghost b-undo" data-act="undo" data-slot="${b.slot.id}">${LAY2 ? ic('undo') : ''}되돌리기</button>` : '<span class="b-noundo"></span>';
    const from = `<span class="b-from">1순위 ${esc(nm(b.slot.primary))}</span>`;
    if (b.state === 'pre') {
      return `<section class="brow is-done" aria-label="칸 ${b.idx + 1}">${side('<span class="tag done">확정</span>')}
        <div class="result-line"><b>${nmH(b.course)}</b> ${b.credits}학점 · 사전수강신청에서 확정 ${b.course === b.slot.primary ? '' : from}</div><span class="b-noundo"></span></section>`;
    }
    if (b.state === 'success') {
      const d = b.credits - cr(b.slot.primary);
      const dTxt = b.course === b.slot.primary || d === 0 ? '' : ` <span class="muted small">(1순위 대비 ${d > 0 ? '+' + d : '−' + -d}학점)</span>`;
      return `<section class="brow is-done" aria-label="칸 ${b.idx + 1}">${side('<span class="tag done">성공</span>')}
        <div class="result-line"><b>${nmH(b.course)}</b> ${b.credits}학점 신청 성공${dTxt} ${b.course === b.slot.primary ? '' : from}</div>${undo}</section>`;
    }
    const seq = `<ol class="seq">${b.items.map((x) => {
      const isNow = b.cur && x.c === b.cur.c;
      const cls = isNow ? 'is-now' : x.skip === 'failed' ? 'is-fail' : x.skip ? 'is-skip' : '';
      const st = isNow ? '지금 신청' : x.skip ? skipText(x) : '대기';
      return `<li class="${cls}"><span class="r">${x.rank}순위</span><span class="nm">${nmH(x.c)} (${cr(x.c)})</span><span class="st">${st}${!x.skip && !isNow ? ' · ' + esc(preInfo(x.c)) : ''}</span></li>`;
    }).join('')}</ol>`;
    if (b.state === 'none') {
      const why = b.allFailed ? '신청한 과목이 모두 실패했습니다.' : '더 신청할 수 있는 과목이 없습니다.';
      return `<section class="brow is-none" aria-label="칸 ${b.idx + 1}">${side('<span class="tag none">대안 없음</span>')}
        <div><div class="result-line">${why} <span class="loss">−${b.loss}학점</span></div>${seq}</div>${undo}</section>`;
    }
    const tm = fmtTimes(timesOf(b.cur.c));
    const warns = b.warns.length ? `<ul class="warns">${b.warns.map((w) => `<li>${ic('alert')}<span>${esc(w)}</span></li>`).join('')}</ul>` : '';
    return `<section class="brow is-active${b.order === 1 ? ' is-first' : ''}" aria-label="칸 ${b.idx + 1}">${side(`<span class="tag active">${b.order === 1 ? '먼저 신청' : `${b.order}번째 신청`}</span>`)}
      <div>
        <div class="now">${UX2
          ? `<span class="what ux2"><span class="now-lbl">지금 신청</span> <b>${nmH(b.cur.c)}</b> <span class="meta"><span>${cr(b.cur.c)}학점</span>${tm ? `<i class="sep"> · </i><span>${esc(tm)}</span>` : ''}<i class="sep pre-sep"> · </i><span class="pre-st">${esc(preInfo(b.cur.c))}</span></span></span>`
          : `<span class="what"><span class="now-lbl">지금 신청</span><b>${nmH(b.cur.c)}</b> ${cr(b.cur.c)}학점${tm ? ' · ' + esc(tm) : ''} · ${esc(preInfo(b.cur.c))}</span>`}
          <span class="acts">
            <button type="button" class="btn btn-ok" data-act="check" data-result="success" data-slot="${b.slot.id}" data-course="${b.cur.c}">${ic('check')}성공</button>
            <button type="button" class="btn btn-fail" data-act="check" data-result="fail" data-slot="${b.slot.id}" data-course="${b.cur.c}">${ic('x')}실패</button>
          </span></div>${warns}${seq}
      </div>${undo}</section>`;
  }).join('');
  const PST = { pre: '사전 확정', success: '성공', active: '신청할 차례', none: '대안 없음' };
  const prog = LAY2
    ? `<p class="pg-t"><b>진행 상황</b><span>${board.length}칸 중 <b class="num">${board.filter((b) => b.state !== 'active').length}</b>칸 끝 · 결과를 누르면 그 칸 막대가 색으로 채워집니다</span>${board.length > PG_FULL ? '<span class="pg-key"><i class="k-ok"></i>확정·성공 <i class="k-now"></i>신청할 차례 <i class="k-none"></i>대안 없음</span>' : ''}</p><ol${board.length > PG_FULL ? ` class="many" style="--pg-cols:${board.length <= 15 ? board.length : Math.ceil(board.length / 2)}"` : ''}>${board.map((b) => {
      const was = progMemo[b.slot.id];                 // 결과가 바뀐 칸만 막대가 차오른다
      const chg = was && was !== b.state ? ' chg' : '';
      const no = String(b.idx + 1).padStart(2, '0');
      return `<li class="pg-${b.state}${chg}" title="칸 ${no} · ${PST[b.state]}"><i class="p-${b.state}"></i><span>${board.length > PG_FULL ? no : `칸 ${no} <b>${PST[b.state]}</b>`}</span></li>`;
    }).join('')}</ol>`
    : board.map((b) => `<i class="p-${b.state}" title="칸 ${b.idx + 1}"></i>`).join('');
  board.forEach((b) => { progMemo[b.slot.id] = b.state; });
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
  return `<div class="day-wrap"><div class="day-main"><div class="prog${LAY2 ? ' prog2' : ''}"${LAY2 ? '' : ' aria-hidden="true"'}>${prog}</div>
    ${endLine}<div class="board">${cards}</div></div>${tt}</div>`;
}

/* ───────── 알림 ───────── */
let toastTimer;
function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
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

/* ───────── 시간표에서 끌어서 시간 고르기 [REQ-21] ─────────
 * 시간 입력칸 옆 버튼을 누르면 월~토 × 1~12교시 격자가 열린다.
 * 칸을 누르거나 끌면 칠해지고(칠한 칸에서 시작하면 지워진다), 입력칸 글자가 바로 바뀐다.
 * 다른 칸의 1순위 과목 시간은 옅게 보여 겹치지 않게 고를 수 있다. 글자로 고쳐도 격자가 따라간다. */
const tp = { form: null, sel: new Set(), paint: null, pid: null };
const tkey = (d, p) => `${d}-${p}`;
function tpFromInput(f) {
  const set = new Set();
  try { parseTimes(f.elements.ctime.value).forEach((t) => { for (let p = t.s; p <= t.e; p += 1) set.add(tkey(t.d, p)); }); } catch (e) { /* 틀린 글자는 격자를 비운 채 둔다 */ }
  return set;
}
function tpToInput() {
  const list = [...tp.sel].map((k) => { const [d, p] = k.split('-').map(Number); return { d, s: p, e: p }; });
  tp.form.elements.ctime.value = fmtTimes(normTimes(list));
}
function tpBusy(f) {                                  // 다른 칸 1순위 과목이 쓰는 시간 (수정 중인 과목은 뺀다)
  const self = f.dataset.course;
  const own = f.dataset.slot;                         // 대안 입력줄이면 같은 칸의 1순위는 겹쳐도 된다
  const busy = new Map();
  S.slots.forEach((s) => {
    if (s.primary === self || s.id === own || !course(s.primary)) return;
    timesOf(s.primary).forEach((t) => { for (let p = t.s; p <= t.e; p += 1) busy.set(tkey(t.d, p), nm(s.primary)); });
  });
  return busy;
}
function tpClose() {
  if (!tp.form) return;
  const box = $('.tpick', tp.form);
  if (box) box.remove();
  const b = $('.tp-btn', tp.form);
  if (b) b.setAttribute('aria-expanded', 'false');
  tp.form = null;
}
function tpDraw() {
  const box = $('.tpick', tp.form);
  if (!box) return;
  box.querySelectorAll('.tp-c').forEach((c) => c.classList.toggle('on', tp.sel.has(c.dataset.k)));
  const v = tp.form.elements.ctime.value;
  $('.tp-now', box).textContent = v || '고른 시간 없음';
}
function tpOpen(f) {
  tpClose();
  tp.form = f;
  tp.sel = tpFromInput(f);
  const busy = tpBusy(f);
  let h = '<div class="tp-grid" role="grid" aria-label="요일·교시 격자"><span></span>';
  DAYS.forEach((d) => { h += `<span class="tp-h">${d}</span>`; });
  for (let p = 1; p <= MAX_PERIOD; p += 1) {
    h += `<span class="tp-p">${p}</span>`;
    for (let d = 0; d < DAYS.length; d += 1) {
      const k = tkey(d, p);
      const b = busy.get(k);
      h += `<span class="tp-c${b ? ' busy' : ''}" data-k="${k}"${b ? ` title="1순위 ${esc(b)}"` : ''}></span>`;
    }
  }
  h += '</div>';
  const box = document.createElement('div');
  box.className = 'tpick';
  box.innerHTML = `<p class="tp-tip">누르거나 끌어서 고르세요. <span class="tp-lg busy"></span>다른 칸 1순위 시간 <span class="tp-lg clash"></span>겹침</p>${h}
    <div class="tp-foot"><span class="tp-now"></span><button type="button" class="btn btn-sm btn-ghost" data-tp="clear">지우기</button><button type="button" class="btn btn-sm btn-primary" data-tp="done">완료</button></div>`;
  f.appendChild(box);
  $('.tp-btn', f).setAttribute('aria-expanded', 'true');
  tpDraw();
  box.scrollIntoView({ block: 'nearest' });           // 아래쪽 칸에서 열어도 격자가 다 보이게
}
actions.pickTime = (btn) => {
  const f = btn.closest('form');
  if (tp.form === f) tpClose(); else tpOpen(f);
};
document.addEventListener('pointerdown', (e) => {
  const c = e.target.closest('.tpick .tp-c');
  if (!c || e.button !== 0) return;
  e.preventDefault();
  tp.paint = !tp.sel.has(c.dataset.k);              // 빈 칸에서 시작하면 칠하고, 칠한 칸에서 시작하면 지운다
  tp.pid = e.pointerId;
  if (tp.paint) tp.sel.add(c.dataset.k); else tp.sel.delete(c.dataset.k);
  tpToInput(); tpDraw();
});
document.addEventListener('pointermove', (e) => {
  if (tp.paint == null || e.pointerId !== tp.pid) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const c = el && el.closest('.tpick .tp-c');
  if (!c || !tp.form || !tp.form.contains(c)) return;
  const k = c.dataset.k;
  if (tp.paint === tp.sel.has(k)) return;
  if (tp.paint) tp.sel.add(k); else tp.sel.delete(k);
  tpToInput(); tpDraw();
});
const tpStop = () => { tp.paint = null; tp.pid = null; };
document.addEventListener('pointerup', tpStop);
document.addEventListener('pointercancel', tpStop);
document.addEventListener('click', (e) => {
  const b = e.target.closest('.tpick [data-tp]');
  if (b) {
    if (b.dataset.tp === 'clear') { tp.sel.clear(); tpToInput(); tpDraw(); } else { const f = tp.form; tpClose(); if (f) f.elements.ctime.focus(); }
    return;
  }
  if (tp.form && !tp.form.contains(e.target)) tpClose();   // 바깥을 누르면 닫는다 (고른 시간은 입력칸에 남는다)
});
document.addEventListener('input', (e) => {           // 글자로 고치면 격자가 따라간다
  if (tp.form && e.target === tp.form.elements.ctime) { tp.sel = tpFromInput(tp.form); tpDraw(); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tp.form) { e.stopPropagation(); tpClose(); } }, true);

/* ───────── 끌어서 순서 바꾸기 [REQ-20][REQ-02] ─────────
 * 칸: 왼쪽 칸 번호 부분을 위아래로 끈다 → 칸 순서(= 신청 순서)
 * 과목: 칸 안의 카드를 좌우로 끈다 → 순위 (맨 앞에 놓으면 1순위)
 * 버튼(화살표)으로도 똑같이 바꿀 수 있다 (키보드·터치) */
let drag = null;
let settling = null;                                 // 내려앉는 중이면 {t, fn}: 그 사이 다시 잡으면 바로 마무리하고 새로 잡는다
const zoomOf = () => parseFloat(document.documentElement.style.zoom) || 1;
const DRAG_MS = 200;
// 끝난 뒤 각 자리의 위치(칸 = 높이를 쌓아서, 카드 = 처음 카드들이 있던 자리 그대로)
function dragTargets(d, order) {
  const z = zoomOf();
  if (d.kind === 'slot') {
    const gap = d.home.length > 1 ? d.home[1].top - d.home[0].bottom : 12;
    let top = d.home[0].top;
    return order.map((el) => { const r = d.home[d.items.indexOf(el)]; const t = { left: r.left, top, width: r.width, height: r.height }; top += r.height + gap; return t; });
  }
  return order.map((el, j) => d.home[j]);
}
function dragOrder(d) {
  const o = [...d.others];
  o.splice(d.to, 0, d.el);
  return o;
}
// 좌표는 모두 담는 상자(칸 목록·카드 줄) 기준으로 잰다 → 끄는 중에 화면이 굴러도 자리가 어긋나지 않는다
function dragLocal(d, x, y) { const r = d.host.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; }
function dragIndex(d, x, y) {
  const p = dragLocal(d, x, y);
  x = p.x; y = p.y;
  if (d.kind === 'slot') {
    const c = d.home[d.items.indexOf(d.el)];
    const mid = c.top + c.height / 2 + (y - d.l0.y);
    return d.others.filter((o) => { const r = d.home[d.items.indexOf(o)]; return mid > r.top + r.height / 2; }).length;
  }
  let best = 0; let bd = Infinity;                   // 카드: 포인터에서 가장 가까운 자리
  d.home.forEach((r, j) => { const dd = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)); if (dd < bd) { bd = dd; best = j; } });
  return best;
}
function dragBlocked(d) {                            // 1순위로 못 올라가는 카드면 놓을 자리를 빨갛게 [E-16][E-17]
  if (d.kind !== 'card' || d.to !== 0) return '';
  const s = slotById(d.el.dataset.slot);
  const me = d.el.dataset.course;
  if (!s || me === s.primary) return '';
  if (usage(me).some((u) => u.slot !== s)) return '다른 칸에도 있어 1순위 불가';
  return primarySubjClash(course(me).name, s) ? '같은 과목 분반이 1순위' : '';
}
function dragLayout(d) {
  const z = zoomOf();
  const order = dragOrder(d);
  const tg = dragTargets(d, order);
  order.forEach((el, j) => {
    if (el !== d.el) {
      const h = d.home[d.items.indexOf(el)];
      el.style.transform = `translate(${Math.round((tg[j].left - h.left) / z)}px, ${Math.round((tg[j].top - h.top) / z)}px)`;
    }
    if (d.kind === 'card') {                         // 바뀔 순위를 미리 보여 준다
      const b = el.querySelector('.rank');
      if (b) { b.textContent = `${j + 1}순위`; b.classList.toggle('r1', j === 0); }
    } else {
      const n = el.querySelector('.slot-no');
      if (n && n.lastChild) n.lastChild.textContent = `칸 ${String(j + 1).padStart(2, '0')}`;
    }
  });
  const t = tg[d.to];
  const why = dragBlocked(d);
  Object.assign(d.ph.style, { left: `${Math.round(t.left / z - d.bl)}px`, top: `${Math.round(t.top / z - d.bt)}px`, width: `${Math.round(t.width / z)}px`, height: `${Math.round(t.height / z)}px` });
  d.ph.classList.toggle('no', !!why);
  d.ph.dataset.why = why;
  d.el.classList.toggle('no', !!why);                // 끌고 있는 카드에도 빨간 테와 이유 말풍선
  d.el.dataset.why = why;
  if (why) { const b = d.el.querySelector('.rank'); if (b) { b.textContent = '1순위 불가'; b.classList.remove('r1'); } }
  d.target = t;
}
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || drag) return;
  let tgt = e.target;
  if (settling) {                                    // 바로 앞 끌기가 내려앉는 중 → 지금 끝내고(다시 그림) 손 아래 것을 잡는다
    const st = settling; clearTimeout(st.t); st.fn();
    document.getAnimations().forEach((a) => { try { a.finish(); } catch (er) { /* 무시 */ } }); // 새 자리로 옮긴 뒤에 손 아래를 본다
    tgt = document.elementFromPoint(e.clientX, e.clientY);
    if (!tgt) return;
  }
  if (tgt.closest('button, input, select, textarea, a, form')) return;
  const h = tgt.closest('[data-drag]');
  if (!h) return;
  const kind = h.dataset.drag;
  const el = kind === 'slot' ? h.closest('.slot') : h;
  if (!el || !el.parentElement) return;
  const sel = kind === 'slot' ? '.slot' : '.rc[data-drag]';
  const items = [...el.parentElement.children].filter((x) => x.matches(sel));
  if (items.length < 2) return;
  drag = { kind, el, items, others: items.filter((x) => x !== el), x0: e.clientX, y0: e.clientY, on: false, to: null, pid: e.pointerId };
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pid) return;
  const d = drag;
  const dx = e.clientX - d.x0; const dy = e.clientY - d.y0;
  if (!d.on) {
    if (Math.hypot(dx, dy) < 6) return;
    d.on = true;
    document.getAnimations().forEach((a) => { try { a.finish(); } catch (er) { /* 무시 */ } }); // 앞 움직임이 덜 끝난 채로 재면 자리가 틀어진다
    d.host = d.el.parentElement;
    d.host.classList.add('drag-host');
    const hs = getComputedStyle(d.host);
    d.bl = parseFloat(hs.borderLeftWidth) || 0;
    d.bt = parseFloat(hs.borderTopWidth) || 0;
    const hr = d.host.getBoundingClientRect();
    d.home = d.items.map((x) => { const r = x.getBoundingClientRect(); return { left: r.left - hr.left, top: r.top - hr.top, width: r.width, height: r.height, bottom: r.bottom - hr.top }; }); // 움직이기 전 자리
    d.l0 = { x: d.x0 - hr.left, y: d.y0 - hr.top };
    try { d.el.setPointerCapture(d.pid); } catch (er) { /* 무시 */ }
    d.from = d.items.indexOf(d.el);
    d.to = d.from;
    d.ph = document.createElement('div');            // 놓일 자리 (점선 틀)
    d.ph.className = `drop-ph ph-${d.kind}`;
    d.host.appendChild(d.ph);
    d.items.forEach((x) => x.classList.add('drag-item'));
    d.el.classList.add('dragging');
    document.body.classList.add('is-dragging');
    dragLayout(d);
  }
  e.preventDefault();
  const z = zoomOf();
  const p = dragLocal(d, e.clientX, e.clientY);
  const mx = Math.round((p.x - d.l0.x) / z); const my = Math.round((p.y - d.l0.y) / z);
  d.el.style.transform = d.kind === 'slot' ? `translateY(${my}px) scale(1.01)` : `translate(${mx}px, ${my}px) scale(1.03)`;
  const to = dragIndex(d, e.clientX, e.clientY);
  if (to !== d.to) { d.to = to; dragLayout(d); }
});
function dragEnd(e, cancel) {
  if (!drag || (e && e.pointerId !== drag.pid)) return;
  const d = drag;
  drag = null;
  if (!d.on) return;
  const z = zoomOf();
  const keep = !cancel && d.to != null && d.to !== d.from && !d.ph.classList.contains('no');
  d.el.classList.add('settle');
  if (keep) {                                        // 놓일 자리로 내려앉는다
    const h = d.home[d.from];
    d.el.style.transform = `translate(${Math.round((d.target.left - h.left) / z)}px, ${Math.round((d.target.top - h.top) / z)}px)`;
  } else {                                           // 제자리로 돌아간다
    d.items.forEach((x) => { x.style.transform = ''; });
  }
  d.ph.classList.add('out');
  const blockedWhy = !cancel && d.ph.classList.contains('no');
  const fn = () => {
    settling = null;
    d.ph.remove();
    d.host.classList.remove('drag-host');
    document.body.classList.remove('is-dragging');
    if (!keep) {
      render();                                      // 미리 바꿔 둔 순위 글자도 되돌린다
      if (blockedWhy) {                              // 막힌 이유는 원래 알림 그대로 [E-16][E-17]
        const ids = d.others.map((x) => x.dataset.course); ids.splice(d.to, 0, d.el.dataset.course);
        reorderSlot(slotById(d.el.dataset.slot), ids, d.el.dataset.course);
      }
      return;
    }
    const ids = d.others.map((x) => (d.kind === 'slot' ? x.dataset.slot : x.dataset.course));
    const me = d.kind === 'slot' ? d.el.dataset.slot : d.el.dataset.course;
    ids.splice(d.to, 0, me);
    if (d.kind === 'slot') reorderSlots(ids, me);
    else reorderSlot(slotById(d.el.dataset.slot), ids, me);
  };
  if (motion.on) settling = { t: setTimeout(fn, DRAG_MS), fn }; else fn();
}
document.addEventListener('pointerup', (e) => dragEnd(e, false));
document.addEventListener('pointercancel', (e) => dragEnd(e, true));
window.addEventListener('blur', () => { if (drag) dragEnd(null, true); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) dragEnd(null, true); });

/* ───────── 사용 방법 [ADJ-9] ─────────
 * 머리의 [사용 방법]으로 연다. 처음 들어온 사람(입력이 비어 있고 한 번도 닫은 적 없음)에게는 저절로 한 번 열린다.
 * [예시로 채워 보기]는 과목 6개·칸 3개를 넣어 바로 눌러 볼 수 있게 한다 (입력이 있으면 먼저 묻는다). */
const HELP_SEEN = 'sugang-planb-help-seen';
function helpOpen() { const d = $('#help'); if (d && !d.open) d.showModal(); }
function helpClose() {
  const d = $('#help');
  if (d && d.open) d.close();
  try { localStorage.setItem(HELP_SEEN, '1'); } catch (e) { /* 저장 불가여도 닫기는 된다 */ }
}
function sampleState() {
  const C = (id, name, sec, credits, times) => ({ id, name, sec, credits, times });
  const T = (d, s, e) => ({ d, s, e });
  const st = emptyState();
  st.maxCredits = 18;
  st.courses = [
    C('cx1', '컴퓨팅사고', '01 김교수', 3, [T(0, 1, 2), T(2, 1, 1)]),
    C('cx2', '컴퓨팅사고', '02 이교수', 3, [T(1, 3, 4), T(3, 3, 3)]),
    C('cx3', '데이터와 사회', '', 3, [T(3, 3, 4), T(4, 3, 4)]),
    C('cx4', '영어회화', '', 3, [T(1, 1, 2), T(3, 1, 1)]),
    C('cx5', '영어작문', '', 3, [T(0, 5, 6), T(2, 5, 5)]),
    C('cx6', '심리학개론', '', 3, [T(3, 6, 7), T(4, 6, 6)]),
  ];
  st.slots = [
    { id: 'sx1', primary: 'cx1', alts: ['cx2', 'cx3'] },
    { id: 'sx2', primary: 'cx4', alts: ['cx5'] },
    { id: 'sx3', primary: 'cx6', alts: [] },
  ];
  return st;
}
function loadSample() {
  if (S.courses.length && !window.confirm('지금 입력한 내용이 예시로 바뀝니다. 되돌릴 수 없습니다.\n예시로 채울까요?')) return;
  S = sampleState();
  S.lastTab = 'plan';
  helpClose();
  commit('예시를 넣었습니다. 카드를 끌거나 04 단계에서 [성공]·[실패]를 눌러 보세요.');
}
$('#helpBtn').addEventListener('click', helpOpen);
$('#help').addEventListener('click', (e) => {
  const b = e.target.closest('[data-help]');
  if (b) { if (b.dataset.help === 'sample') loadSample(); else if (b.dataset.help === 'tour') tourStart(); else helpClose(); return; }
  if (e.target === e.currentTarget) helpClose();       // 바깥(어두운 곳)을 누르면 닫는다
});
$('#help').addEventListener('cancel', () => { try { localStorage.setItem(HELP_SEEN, '1'); } catch (e) { /* 무시 */ } });

/* ───────── 화면에서 하나씩 보기 (둘러보기) [ADJ-9] ─────────
 * 실제 화면의 버튼·칸을 차례로 밝게 비추고 옆에 설명을 띄운다. 단계가 바뀌면 그 탭으로 직접 넘어간다.
 * 입력이 비어 있으면 예시를 넣고 시작한다. 대상이 없는 장면은 건너뛴다. [→]/Enter 다음, [←] 이전, Esc 끝. */
const TOUR = [
  { tab: 'plan', sel: '.tabs', title: '네 단계로 씁니다', text: '01 계획 → 02 예비함 점검 → 03 사전 결과 → 04 본 수강신청. 수강신청 일정 순서 그대로입니다.' },
  { tab: 'plan', sel: '#f-addPrimary', title: '1순위 과목 넣기', text: '꼭 들어야 할 과목을 넣으면 칸이 하나 생깁니다. 같은 과목이라도 교수가 다르면 분반·교수 칸에 적어 따로 넣을 수 있습니다.' },
  { tab: 'plan', sel: '#f-addPrimary .tp-btn', title: '시간은 끌어서 고르기', text: '"월3-4 수3"처럼 적어도 되고, 이 버튼을 눌러 시간표에서 끌어 골라도 됩니다. 다른 1순위와 겹치는 칸은 빨갛게 보입니다.' },
  { tab: 'plan', sel: '.slot .slot-side', title: '위 칸부터 신청합니다', text: '칸 순서가 곧 신청 순서입니다. 놓치면 안 되는 과목을 위로 — 칸 번호를 끌거나 ↑↓ 버튼으로 옮깁니다.' },
  { tab: 'plan', sel: '.slot .rc[data-drag="card"]', nth: 1, alt: '.slot .add-card', title: '실패하면 다음 카드', text: '1순위가 막히면 오른쪽 카드를 차례로 신청합니다. 카드를 좌우로 끌거나 ←→ 버튼으로 순위를 바꿉니다.' },
  { tab: 'plan', sel: '.slot .add-card', title: '대안 붙이기', text: '[+ 대안]으로 새 과목을 붙이거나, 이미 넣은 과목을 골라 붙입니다.' },
  { tab: 'plan', sel: '.panel', title: '학점은 저절로 계산', text: '계획 학점, 대안으로 바뀌었을 때 학점, 확정 학점과 최대 학점 초과 여부가 늘 여기 보입니다.' },
  { tab: 'basket', sel: '#main .tt', alt: '#main', title: '02 예비함 점검', text: '1순위 시간표와 겹치는 시간, 결과에 따라 달라지는 학점 범위, 예비수강신청함(15강좌)에 담을 과목을 확인합니다.' },
  { tab: 'pre', sel: '.pre-row', alt: '#main', title: '03 사전 결과 넣기', text: '사전수강신청 결과를 과목마다 고릅니다. 닫힌 과목은 04에서 저절로 건너뜁니다.' },
  { tab: 'day', sel: '.btn-ok', up: '.brow', alt: '#main', title: '04 본 수강신청', text: '위에서부터 신청하고 [성공]·[실패]를 누르세요. 실패하면 다음에 신청할 과목이, 성공하면 확정 학점과 시간표가 바로 바뀝니다.' },
  { tab: 'plan', sel: '#helpBtn', title: '다시 보고 싶을 때', text: '[사용 방법]에서 언제든 다시 볼 수 있습니다. 입력은 이 브라우저에 자동 저장됩니다.' },
];
const tour = { i: -1, home: 'plan', el: null };
function tourTarget(st) {
  let el = st.nth ? document.querySelectorAll(st.sel)[st.nth] : $(st.sel);
  if (el && st.up) el = el.closest(st.up) || el;
  if (!el && st.alt) el = $(st.alt);
  return el;
}
function tourPlace() {
  if (tour.i < 0 || !tour.el) return;
  const z = zoomOf();
  const r = tour.el.getBoundingClientRect();
  const pad = 6;
  const vw = window.innerWidth / z;
  const vh = window.innerHeight / z;
  const top = Math.max(4, r.top / z - pad);
  const left = Math.max(4, r.left / z - pad);
  const w = Math.min(vw - left - 4, r.width / z + pad * 2);
  const h = Math.min(vh - top - 4, r.height / z + pad * 2);
  const hole = $('.tour-hole');
  Object.assign(hole.style, { top: `${top}px`, left: `${left}px`, width: `${w}px`, height: `${h}px` });
  const card = $('.tour-card');
  const cw = card.offsetWidth;
  const ch = card.offsetHeight;
  let ct = top + h + 12;
  if (ct + ch > vh - 8) ct = top - ch - 12;                    // 아래 자리가 없으면 위에
  if (ct < 8) ct = Math.min(vh - ch - 8, Math.max(8, top + 12)); // 위도 없으면(큰 영역) 안쪽 위에
  const cl = Math.min(vw - cw - 12, Math.max(12, left));
  Object.assign(card.style, { top: `${ct}px`, left: `${cl}px` });
}
function tourShow(i) {
  if (i < 0) return;
  if (i >= TOUR.length) { tourEnd(); return; }
  const st = TOUR[i];
  if (S.lastTab !== st.tab) { S.lastTab = st.tab; ui.editing = null; ui.addOpen = null; render(); }
  const el = tourTarget(st);
  if (!el) { tourShow(i + (i >= tour.i ? 1 : -1)); return; }   // 대상이 없으면 그 방향으로 건너뜀
  tour.i = i;
  tour.el = el;
  el.scrollIntoView({ block: 'center' });            // 설명 카드가 들어갈 자리가 남도록 가운데로
  const card = $('.tour-card');
  $('.tour-no', card).textContent = `${i + 1} / ${TOUR.length}`;
  $('.tour-title', card).textContent = st.title;
  $('.tour-text', card).textContent = st.text;
  $('[data-tour="prev"]', card).disabled = i === 0;
  $('[data-tour="next"]', card).textContent = i === TOUR.length - 1 ? '끝' : '다음 →';
  requestAnimationFrame(tourPlace);
  setTimeout(tourPlace, 420);                         // 탭이 바뀌며 나타나는 움직임이 끝난 뒤 한 번 더 맞춘다
  $('[data-tour="next"]', card).focus({ preventScroll: true });
}
function tourStart() {
  helpClose();
  tour.home = S.lastTab;
  if (!S.courses.length) { S = sampleState(); S.lastTab = 'plan'; save(); render(); toast('예시를 넣고 보여 드립니다. 다 본 뒤 [전체 초기화]로 지울 수 있습니다.', 4000); }
  let box = $('.tour');
  if (!box) {
    box = document.createElement('div');
    box.className = 'tour';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', '화면 둘러보기');
    box.innerHTML = `<div class="tour-hole"></div><div class="tour-card"><p class="tour-no"></p><h3 class="tour-title"></h3><p class="tour-text"></p>
      <div class="tour-foot"><button type="button" class="tour-skip" data-tour="end">그만 보기</button><span></span>
      <button type="button" class="btn btn-sm btn-ghost" data-tour="prev">← 이전</button><button type="button" class="btn btn-sm btn-primary" data-tour="next">다음 →</button></div></div>`;
    document.body.appendChild(box);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tour]');
      if (!b) return;
      if (b.dataset.tour === 'next') tourShow(tour.i + 1);
      else if (b.dataset.tour === 'prev') tourShow(tour.i - 1);
      else tourEnd();
    });
  }
  box.hidden = false;
  tour.i = 0;
  tourShow(0);
}
function tourEnd() {
  const box = $('.tour');
  if (box) box.hidden = true;
  tour.i = -1;
  tour.el = null;
  S.lastTab = 'plan';
  commit();
}
window.addEventListener('resize', () => requestAnimationFrame(tourPlace));
document.addEventListener('scroll', () => requestAnimationFrame(tourPlace), true);
document.addEventListener('keydown', (e) => {
  if (tour.i < 0) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tourEnd(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); tourShow(tour.i + 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); tourShow(tour.i - 1); }
}, true);

/* ───────── 시작 ───────── */
/* 넓은 화면에서는 화면 크기에 맞춰 전체를 키운다 (?fit=0 = 예전처럼 원래 크기) */
function fitScreen() {
  const off = new URLSearchParams(location.search).get('fit') === '0';
  const z = Math.min(window.innerWidth / 1280, window.innerHeight / 820);
  document.documentElement.style.zoom = !off && window.innerWidth >= 981 && z > 1.04 ? String(Math.min(1.6, Math.round(z * 100) / 100)) : '';
}
window.addEventListener('resize', fitScreen);
fitScreen();
document.body.classList.toggle('bal', BAL);
document.body.classList.toggle('still', !motion.on);
load();
render();
try { if (!S.courses.length && !localStorage.getItem(HELP_SEEN)) helpOpen(); } catch (e) { /* 저장소를 못 읽으면 저절로 열지 않는다 */ }
