/* ══════════════════════════════════════════════════════════════
   BeaverBudget — prototype logic
   Mock bank statement data + budgets + carbon ring.
   No build step, no dependencies. Open index.html directly.
   ══════════════════════════════════════════════════════════════ */

/* ---------- tiny helpers ---------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

const money = (v, sign = true) => {
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!sign) return '$' + s;
  return (v < 0 ? '-$' : '+$') + s;
};
const money0 = v => '$' + Math.abs(Math.round(v)).toLocaleString('en-US');
const commas = n => Math.round(n).toLocaleString('en-US');
const kg = v => (v >= 100 ? commas(v) : round(v, 1)) + ' kg';

/* deterministic PRNG so the demo data is stable between reloads */
function lcg(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const rnd = lcg(20260816);
const pick = arr => arr[Math.floor(rnd() * arr.length)];

const DAY = 86400000;
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const TODAY = startOfDay(new Date());
const fmtDate = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const fmtDay = d => {
  const diff = Math.round((TODAY - startOfDay(d)) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
};

/* ---------- colour scale: green → amber → red ---------- */
const STOPS = [
  [0.00, [ 22, 163,  74]],  // green
  [0.45, [132, 190,  40]],  // lime
  [0.70, [234, 179,   8]],  // amber
  [0.88, [239, 110,  30]],  // orange
  [1.00, [220,  38,  38]],  // red
];
function scaleColor(p) {
  p = clamp(p, 0, 1);
  for (let i = 1; i < STOPS.length; i++) {
    if (p <= STOPS[i][0]) {
      const [p0, c0] = STOPS[i - 1], [p1, c1] = STOPS[i];
      const t = (p - p0) / (p1 - p0);
      return `rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * t)).join(',')})`;
    }
  }
  return 'rgb(220,38,38)';
}

/* ---------- categories ---------- */
const DEFAULT_CATS = [
  // intensity = kg CO₂e per dollar spent (rough consumption-based factors)
  { id: 'food',      name: 'Food & Dining',  emoji: '🍜', budget: 520, intensity: 0.36 },
  { id: 'groceries', name: 'Groceries',      emoji: '🥬', budget: 430, intensity: 0.45 },
  { id: 'transport', name: 'Transport',      emoji: '🚇', budget: 190, intensity: 0.50 },
  { id: 'fuel',      name: 'Fuel & Auto',    emoji: '⛽', budget: 230, intensity: 0.90 },
  { id: 'shopping',  name: 'Shopping',       emoji: '🛍️', budget: 320, intensity: 0.35 },
  { id: 'utilities', name: 'Utilities',      emoji: '💡', budget: 250, intensity: 0.60 },
  { id: 'fun',       name: 'Entertainment',  emoji: '🎬', budget: 160, intensity: 0.10 },
  { id: 'travel',    name: 'Travel',         emoji: '✈️', budget: 260, intensity: 0.95 },
  { id: 'health',    name: 'Health',         emoji: '🧘', budget: 130, intensity: 0.15 },
  { id: 'income',    name: 'Income',         emoji: '💸', budget: 0,   intensity: 0 },
];

/* Sample-data knob. Raw per-dollar factors above are full consumption-based
   figures (~750 kg/month for this spend); scaled down so the demo statement lands
   at a comfortable fraction of a 2,000 kg/year goal rather than blowing past it.
   Set to 1 for unscaled footprints. */
const CARBON_SCALE = 0.14;

const MERCHANTS = {
  food:      [['Sweetgreen',14,26],['Blue Bottle Coffee',5,9],['Thai Basil',18,42],['Pret A Manger',9,17],['Ramen Yokocho',16,34],['Taco Verde',11,23],['Dumpling House',20,46]],
  groceries: [['Whole Foods',34,124],['Trader Joe\'s',26,88],['Farmers Market',12,46],['Local Co-op',18,64]],
  transport: [['Metro Transit',2.9,7.5],['Uber',9,38],['Lyft',8,31],['City Bike Share',3,12]],
  fuel:      [['Shell',38,78],['Chevron',42,85],['EV Fast Charge',9,24],['Jiffy Lube',48,140]],
  shopping:  [['Uniqlo',28,120],['Amazon',12,145],['IKEA',35,210],['Patagonia',60,240],['Muji',14,72]],
  utilities: [['ConEd Electric',58,140],['City Water',22,44],['Fiber Internet',70,70],['Mobile Plan',45,45]],
  fun:       [['Netflix',15.99,15.99],['Spotify',11.99,11.99],['AMC Theatres',14,38],['Steam',9,60],['Vinyl Corner',18,44]],
  travel:    [['Delta Air Lines',180,540],['Amtrak',48,145],['Airbnb',120,420],['Hertz',65,190]],
  health:    [['CorePower Yoga',24,32],['Walgreens',8,46],['Dental Care Assoc.',60,180]],
};
const INCOME_SOURCES = [
  ['Northwind Labs — Payroll', 'salary'],
  ['Freelance — Bright Studio', 'transfer'],
  ['Refund — Amazon', 'refund'],
  ['Transfer from Savings', 'transfer'],
  ['Interest Payment', 'interest'],
  ['Venmo — Jordan R.', 'transfer'],
];

const catById = id => (state.cats.find(c => c.id === id) || DEFAULT_CATS.find(c => c.id === id) || DEFAULT_CATS[0]);

/* ---------- generate mock statement ---------- */
function genTransactions() {
  const out = [];
  const weights = [['food',9],['groceries',5],['transport',7],['fuel',2],['shopping',4],['utilities',1],['fun',3],['travel',1],['health',2]];
  const pool = weights.flatMap(([id, w]) => Array(w).fill(id));
  let n = 0;

  for (let d = 0; d < 400; d++) {
    const date = new Date(TODAY.getTime() - d * DAY);
    const count = (rnd() < 0.12 ? 0 : 1) + (rnd() < 0.55 ? 1 : 0) + (rnd() < 0.28 ? 1 : 0);

    for (let i = 0; i < count; i++) {
      const cid = pick(pool);
      const cat = DEFAULT_CATS.find(c => c.id === cid);
      const [name, min, max] = pick(MERCHANTS[cid]);
      const amount = -round(min + rnd() * (max - min));
      const carbon = round(Math.abs(amount) * cat.intensity * CARBON_SCALE * (0.65 + rnd() * 0.7), 2);
      out.push({ id: 'T' + (n++), name, date, amount, cat: cid, carbon });
    }

    // payments received into the account
    const dom = date.getDate();
    if (dom === 1 || dom === 16) {
      out.push({ id: 'T' + (n++), name: 'Northwind Labs — Payroll', date, amount: 4180 + Math.round(rnd() * 90), cat: 'income', carbon: 0 });
    }
    if (rnd() < 0.05) {
      const [name] = pick(INCOME_SOURCES.slice(1));
      out.push({ id: 'T' + (n++), name, date, amount: round(35 + rnd() * 780), cat: 'income', carbon: 0 });
    }
  }
  return out.sort((a, b) => b.date - a.date || a.id.localeCompare(b.id));
}

/* ---------- upcoming (recurring) ---------- */
const RECURRING = [
  { name: 'Rent — Willow Court',   amount: -2400, day: 1,  kind: 'bill', cat: 'utilities', carbon: 0 },
  { name: 'Northwind Labs Payroll', amount: 4220, day: 1,  kind: 'income', cat: 'income',  carbon: 0 },
  { name: 'PureFit Gym',            amount: -42,  day: 3,  kind: 'sub',  cat: 'health',    carbon: 3.1 },
  { name: 'ConEd Electric',         amount: -96,  day: 5,  kind: 'bill', cat: 'utilities', carbon: 58 },
  { name: 'City Water',             amount: -38,  day: 8,  kind: 'bill', cat: 'utilities', carbon: 11 },
  { name: 'Tree Offset Fund',       amount: -20,  day: 10, kind: 'sub',  cat: 'health',    carbon: 0 },
  { name: 'Fiber Internet',         amount: -70,  day: 12, kind: 'bill', cat: 'utilities', carbon: 8.4 },
  { name: 'Cloud Storage 2TB',      amount: -9.99,day: 14, kind: 'sub',  cat: 'fun',       carbon: 1.8 },
  { name: 'Northwind Labs Payroll', amount: 4220, day: 16, kind: 'income', cat: 'income',  carbon: 0 },
  { name: 'Mobile Plan',            amount: -45,  day: 18, kind: 'bill', cat: 'utilities', carbon: 5.2 },
  { name: 'Car Insurance',          amount: -128, day: 20, kind: 'bill', cat: 'fuel',      carbon: 0 },
  { name: 'Netflix',                amount: -15.99,day: 22,kind: 'sub',  cat: 'fun',       carbon: 2.4 },
  { name: 'Visa •••• 4417',         amount: -640, day: 24, kind: 'bill', cat: 'shopping',  carbon: 0 },
  { name: 'Spotify Premium',        amount: -11.99,day: 26,kind: 'sub',  cat: 'fun',       carbon: 1.1 },
  { name: 'Student Loan',           amount: -310, day: 28, kind: 'bill', cat: 'utilities', carbon: 0 },
];

function genUpcoming(days = 60) {
  const out = [];
  const end = new Date(TODAY.getTime() + days * DAY);
  for (const r of RECURRING) {
    let d = new Date(TODAY.getFullYear(), TODAY.getMonth(), r.day);
    while (d <= end) {
      if (d >= TODAY) out.push({ ...r, carbon: round(r.carbon * CARBON_SCALE, 1), date: new Date(d) });
      d = new Date(d.getFullYear(), d.getMonth() + 1, r.day);
    }
  }
  return out.sort((a, b) => a.date - b.date);
}

/* ---------- custom numeric inputs ----------
   Plain text fields rather than <input type="number">: no browser spinners,
   thousands separators live as you type, and the caret stays where you left it. */
function numericValue(el) {
  return Number(String(el.value).replace(/[^\d]/g, '')) || 0;
}
function formatNumeric(el) {
  const digitsBefore = String(el.value).slice(0, el.selectionStart ?? el.value.length).replace(/[^\d]/g, '').length;
  const digits = String(el.value).replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
  el.value = digits ? commas(Number(digits)) : '';

  // put the caret back after the same number of digits
  let seen = 0, pos = el.value.length;
  for (let i = 0; i < el.value.length; i++) {
    if (/\d/.test(el.value[i])) seen++;
    if (seen === digitsBefore) { pos = i + 1; break; }
  }
  if (digitsBefore === 0) pos = 0;
  try { el.setSelectionRange(pos, pos); } catch (_) { /* not focused */ }
  return Number(digits) || 0;
}

/* ---------- linked cards & accounts ---------- */
const INSTITUTIONS = [
  { id: 'northwind', name: 'Northwind Bank',        tint: '#0f3d2e', blurb: 'Checking · Savings · Visa' },
  { id: 'cedar',     name: 'Cedar Federal',         tint: '#1f6f4a', blurb: 'Checking · Mastercard' },
  { id: 'harbor',    name: 'Harbor Credit Union',   tint: '#155e75', blurb: 'Checking · Debit' },
  { id: 'lumen',     name: 'Lumen Financial',       tint: '#4c1d95', blurb: 'Credit cards · Rewards' },
  { id: 'terra',     name: 'Terra Green Bank',      tint: '#166534', blurb: 'Carbon-neutral banking' },
];

const DEFAULT_ACCOUNTS = [
  { id: 'a1', kind: 'card', inst: 'northwind', name: 'Everyday Visa',     last4: '4417', balance: -1284.55, tint: '#0f3d2e', syncedDays: 0 },
  { id: 'a2', kind: 'bank', inst: 'northwind', name: 'Everyday Checking', last4: '8820', balance: 8420.12,  tint: '#1f6f4a', syncedDays: 0 },
  { id: 'a3', kind: 'bank', inst: 'cedar',     name: 'Rainy Day Savings', last4: '3096', balance: 12750.00, tint: '#1f6f4a', syncedDays: 2 },
];

/* ---------- state ---------- */
const PERIODS = {
  // one 2,000 kg/year budget, split into its weekly and monthly shares
  week:  { days: 7,   factor: 7 / 30.44,   label: 'this week',  short: 'Week',  goal: 38 },
  month: { days: 30,  factor: 1,           label: 'this month', short: 'Month', goal: 167 },
  year:  { days: 365, factor: 365 / 30.44, label: 'this year',  short: 'Year',  goal: 2000 },
};
/* bumped when defaults change materially, so saved state can't shadow them */
const LS_KEY = 'beaverbudget.prototype.v3';

const state = {
  page: 'home',
  period: 'month',
  editing: false,
  flow: 'all',
  cats: DEFAULT_CATS.filter(c => c.id !== 'income').map(c => ({ ...c })),
  goals: { week: 38, month: 167, year: 2000 },
  accounts: DEFAULT_ACCOUNTS.map(a => ({ ...a })),
  addKind: 'card',
  hidden: { track: false, carbon: false },   // collapsed transaction lists
  plan: 'free',
  billing: 'monthly',
};

function save() {
  // storage can be unavailable (private mode, sandboxed frames) — the prototype
  // still works, it just won't remember your edits next reload.
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      cats: state.cats, goals: state.goals, accounts: state.accounts, hidden: state.hidden,
      plan: state.plan, billing: state.billing,
    }));
  } catch (_) { /* no persistence available */ }
}
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (raw && Array.isArray(raw.cats) && raw.cats.length) state.cats = raw.cats;
    if (raw && raw.goals) state.goals = { ...state.goals, ...raw.goals };
    if (raw && Array.isArray(raw.accounts)) state.accounts = raw.accounts;
    if (raw && raw.hidden) state.hidden = { ...state.hidden, ...raw.hidden };
    if (raw && raw.plan) state.plan = raw.plan;
    if (raw && raw.billing) state.billing = raw.billing;
  } catch (_) { /* fresh start */ }
}

const TXNS = genTransactions();
const UPCOMING = genUpcoming();

/* the reference footprint for a *single* transaction, derived from the monthly goal.
   A transaction at 2× the reference reads full red. */
const perTxnRef = () => Math.max(0.5, state.goals.month / 50);
const carbonColor = c => scaleColor(c / (perTxnRef() * 2));

const inPeriod = (p = state.period) => {
  const cutoff = TODAY.getTime() - (PERIODS[p].days - 1) * DAY;
  return TXNS.filter(t => t.date.getTime() >= cutoff);
};
const budgetFor = cat => cat.budget * PERIODS[state.period].factor;

/* ---------- transaction row ---------- */
function txnRow(t) {
  const cat = catById(t.cat);
  const pos = t.amount > 0;
  const col = t.carbon > 0 ? carbonColor(t.carbon) : '';
  return `
    <div class="txn">
      <div class="txn-icon ${pos ? 'in' : ''}">${pos ? '💰' : cat.emoji}</div>
      <div class="txn-main">
        <div class="txn-name">${t.name}</div>
        <div class="txn-meta">${pos ? 'Payment received' : cat.name} · ${fmtDate(t.date)}</div>
      </div>
      <div class="txn-right">
        <div class="txn-amt ${pos ? 'pos' : 'neg'}">${money(t.amount)}</div>
        ${t.carbon > 0
          ? `<div class="txn-carbon" style="color:${col}">${round(t.carbon, 1)} kg CO₂e</div>`
          : `<div class="txn-carbon zero">0 kg CO₂e</div>`}
      </div>
    </div>`;
}

/* ---------- pace projection ----------
   Everything else on the page uses a trailing window; the projection instead
   uses the *calendar* week / month / year so "you'll finish at X%" means
   something. Run rate so far × days left = where you land. */
function calendarPeriod(period = state.period) {
  const now = new Date();
  const y = now.getFullYear();
  let start, totalDays;

  if (period === 'week') {                       // weeks start Monday
    const dow = (now.getDay() + 6) % 7;
    start = startOfDay(new Date(now.getTime() - dow * DAY));
    totalDays = 7;
  } else if (period === 'month') {
    start = new Date(y, now.getMonth(), 1);
    totalDays = new Date(y, now.getMonth() + 1, 0).getDate();
  } else {
    start = new Date(y, 0, 1);
    totalDays = ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 366 : 365;
  }
  const elapsed = clamp(Math.round((TODAY - startOfDay(start)) / DAY) + 1, 1, totalDays);
  return { start, elapsed, totalDays, label: { week: 'week', month: 'month', year: 'year' }[period] };
}

/* valueOf(t) contributes a number per transaction (spend, carbon, …) */
function pace(valueOf, target, period = state.period) {
  const { start, elapsed, totalDays, label } = calendarPeriod(period);
  const toDate = TXNS.filter(t => t.date >= start).reduce((s, t) => s + valueOf(t), 0);
  const projected = toDate / elapsed * totalDays;
  const pct = target > 0 ? projected / target : 0;
  return { toDate, projected, pct, elapsed, totalDays, label, daysLeft: totalDays - elapsed };
}

/* A projection reports one level up from the period you're viewing: the week's
   run rate is stated against the monthly goal (weekly × 4), the month's against
   the yearly goal (monthly × 12). The year already is the top level. */
const PACE_HORIZON = {
  week:  { period: 'month', adj: 'monthly', mult: 4 },
  month: { period: 'year',  adj: 'yearly',  mult: 12 },
  year:  { period: 'year',  adj: 'yearly',  mult: 1 },
};

/* Projections use their own scale: on or under your goal is fully green,
   and it only ramps to red as you head for double it. */
const paceColor = pct => scaleColor(clamp(pct - 1, 0, 1));

const spendOf = t => (t.amount < 0 ? -t.amount : 0);
const catSpendOf = id => t => (t.cat === id && t.amount < 0 ? -t.amount : 0);
const carbonOf = t => t.carbon;

/* ---------- show / hide the transaction column ---------- */
function applyHidden(page) {
  for (const p of page ? [page] : ['track', 'carbon']) {
    const off = !!state.hidden[p];
    $('#' + p + 'Layout').classList.toggle('collapsed', off);
    $('#' + p + 'Aside').classList.toggle('collapsed', off);
    $$(`[data-toggle="${p}"].icon-btn`).forEach(b => {
      b.title = 'Hide transactions';
      b.setAttribute('aria-label', 'Hide transactions');
    });
  }
}
function toggleHidden(page) {
  state.hidden[page] = !state.hidden[page];
  save();
  applyHidden(page);
}

/* ══════════════════ TRACK ══════════════════ */
function renderTrack() {
  const list = inPeriod().filter(t =>
    state.flow === 'all' ? true : state.flow === 'in' ? t.amount > 0 : t.amount < 0);

  $('#trackTxnCount').textContent = list.length;
  $('#trackRailCount').textContent = list.length;

  let html = '', lastDay = '';
  for (const t of list) {
    const d = fmtDay(t.date);
    if (d !== lastDay) { html += `<div class="day-label">${d}</div>`; lastDay = d; }
    html += txnRow(t);
  }
  $('#trackTxns').innerHTML = html || `<div class="empty">No transactions in this range.</div>`;

  renderBudgetGrid();
}

function renderBudgetGrid() {
  const list = inPeriod();
  const spent = list.filter(t => t.amount < 0).reduce((s, t) => s + -t.amount, 0);
  const received = list.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const inCount = list.filter(t => t.amount > 0).length;
  const p = PERIODS[state.period];

  const grid = $('#budgetGrid');
  grid.classList.toggle('editing', state.editing);

  // overall "at this rate" banner for the whole budget
  const totalBudget = state.cats.reduce((s, c) => s + budgetFor(c), 0);
  const bp = pace(spendOf, totalBudget);
  const bh = PACE_HORIZON[state.period];
  $('#trackPace').innerHTML = `
    <span class="pace-dot" style="background:${paceColor(bp.pct)}"></span>
    At this rate you'll finish the ${bh.period} at
    <b style="color:${paceColor(bp.pct)}">${Math.round(bp.pct * 100)}%</b>
    of your ${bh.adj} budget <span class="pace-x">≈ ${money0(bp.projected * bh.mult)} of
    ${money0(totalBudget * bh.mult)} · ${money0(bp.toDate / bp.elapsed)}/day ·
    ${money0(bp.toDate)} spent this ${bp.label}</span>`;

  let html = `
    <div class="tile big spent">
      <div class="tile-top"><span class="tile-label">Spent · ${p.short}</span><span class="tile-emoji">🔻</span></div>
      <div class="tile-amount">-${money0(spent)}</div>
      <div class="tile-note"><b>${list.filter(t => t.amount < 0).length}</b> outgoing transactions ·
        <b>${kg(list.reduce((s, t) => s + t.carbon, 0))}</b> CO₂e</div>
    </div>
    <div class="tile big received">
      <div class="tile-top"><span class="tile-label">Received · ${p.short}</span><span class="tile-emoji">🔺</span></div>
      <div class="tile-amount">+${money0(received)}</div>
      <div class="tile-note"><b>${inCount}</b> payments into your account ·
        net <b>${money(received - spent)}</b></div>
    </div>`;

  for (const c of state.cats) {
    const cs = list.filter(t => t.cat === c.id);
    const used = cs.reduce((s, t) => s + -t.amount, 0);
    const co2 = cs.reduce((s, t) => s + t.carbon, 0);
    const bud = budgetFor(c);
    const pct = bud > 0 ? used / bud : 0;
    const col = scaleColor(pct);
    const left = bud - used;
    const cp = pace(catSpendOf(c.id), bud);

    html += `
      <div class="tile cat" data-id="${c.id}" draggable="true">
        <div class="grip">⣿</div>
        <div class="tile-top"><span class="tile-emoji">${c.emoji}</span></div>
        <div class="tile-name">${c.name}</div>
        <div class="tile-spend" style="color:${col}">${money0(used)}
          <span class="tile-of">/ ${money0(bud)}</span></div>
        <div class="bar"><span style="width:${clamp(pct, 0, 1) * 100}%;background:${col}"></span></div>
        <div class="tile-pace" style="color:${paceColor(cp.pct)}">
          ↗ ${Math.round(cp.pct * 100)}% of budget at this rate</div>
        <div class="tile-foot">
          <span class="tile-left" style="${left < 0 ? 'color:var(--neg)' : ''}">
            ${left < 0 ? money0(left) + ' over' : money0(left) + ' left'}</span>
          <span class="tile-co2" style="color:${scaleColor(co2 / (perTxnRef() * 14))}">${kg(co2)}</span>
        </div>
        ${state.editing ? `
          <div class="edit-fields">
            <input type="text" data-edit="name" value="${c.name}" aria-label="Category name">
            <div class="num-inline"><span class="pfx">$</span>
              <input type="text" inputmode="numeric" autocomplete="off" data-edit="budget"
                     value="${commas(bud)}" aria-label="${c.name} budget">
            </div>
            <button class="del" data-del="${c.id}">Remove</button>
          </div>` : ''}
      </div>`;
  }

  if (state.editing) {
    html += `<button class="tile add" id="addCat"><span class="plus">+</span>Add category</button>`;
  }
  grid.innerHTML = html;
}

/* ---------- drag & drop reordering ---------- */
function wireGrid() {
  const grid = $('#budgetGrid');

  // don't start a drag when the pointer lands on an input / button
  grid.addEventListener('pointerdown', e => {
    const tile = e.target.closest('.tile.cat');
    if (tile) tile.draggable = !e.target.closest('input, button');
  });

  grid.addEventListener('dragstart', e => {
    const tile = e.target.closest('.tile.cat');
    if (!tile) return;
    tile.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', tile.dataset.id);
  });

  grid.addEventListener('dragover', e => {
    const dragging = grid.querySelector('.dragging');
    if (!dragging) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const target = e.target.closest('.tile.cat');
    if (!target || target === dragging) return;
    const r = target.getBoundingClientRect();
    const after = (e.clientX - r.left) > r.width / 2;
    grid.insertBefore(dragging, after ? target.nextSibling : target);
  });

  grid.addEventListener('drop', e => e.preventDefault());

  grid.addEventListener('dragend', () => {
    const dragging = grid.querySelector('.dragging');
    if (dragging) dragging.classList.remove('dragging');
    const order = $$('.tile.cat', grid).map(t => t.dataset.id);
    state.cats.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    save();
  });

  // inline editing — budgets format with commas as you type, commit on blur/Enter
  grid.addEventListener('input', e => {
    if (e.target.dataset.edit === 'budget') formatNumeric(e.target);
  });
  grid.addEventListener('keydown', e => {
    if (e.target.dataset.edit && e.key === 'Enter') e.target.blur();
  });
  grid.addEventListener('change', e => {
    const field = e.target.dataset.edit;
    if (!field) return;
    const cat = state.cats.find(c => c.id === e.target.closest('.tile.cat').dataset.id);
    if (!cat) return;
    if (field === 'name') cat.name = e.target.value.trim() || cat.name;
    if (field === 'budget') cat.budget = numericValue(e.target) / PERIODS[state.period].factor;
    save(); renderBudgetGrid();
  });

  grid.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      state.cats = state.cats.filter(c => c.id !== del.dataset.del);
      save(); renderBudgetGrid(); return;
    }
    if (e.target.closest('#addCat')) {
      const n = state.cats.length + 1;
      state.cats.push({ id: 'custom' + Date.now(), name: 'New category ' + n, emoji: '🌿', budget: 100, intensity: 0.4 });
      save(); renderBudgetGrid();
    }
  });

  $('#editBtn').addEventListener('click', () => {
    state.editing = !state.editing;
    $('#editBtn').classList.toggle('on', state.editing);
    $('#editHint').textContent = state.editing
      ? 'Rename, re-budget, remove — or drag to reorder'
      : 'Drag any category to reorder';
    renderBudgetGrid();
  });

  $('#trackFilters').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.flow = chip.dataset.flow;
    $$('.chip', $('#trackFilters')).forEach(c => c.classList.toggle('active', c === chip));
    renderTrack();
  });
}

/* ══════════════════ CARBON RING ══════════════════ */
const C = 2 * Math.PI * 102;   // ring circumference

function renderCarbon() {
  const list = inPeriod();
  const heavy = list.filter(t => t.carbon > 0).sort((a, b) => b.carbon - a.carbon);
  const total = list.reduce((s, t) => s + t.carbon, 0);
  const goal = state.goals[state.period];
  const pct = goal > 0 ? total / goal : 0;
  const col = scaleColor(pct);

  $('#carbonTxnCount').textContent = heavy.length;
  $('#carbonRailCount').textContent = heavy.length;
  $('#carbonTxns').innerHTML = heavy.map(txnRow).join('') ||
    `<div class="empty">Nothing with a footprint yet.</div>`;

  // ring geometry
  const arc = $('#ringArc'), over = $('#ringOver');
  arc.style.strokeDasharray = C;
  arc.style.strokeDashoffset = C * (1 - clamp(pct, 0, 1));
  $('#gradB').setAttribute('stop-color', col);
  $('#gradA').setAttribute('stop-color', pct > 1 ? scaleColor(0.75) : '#22c55e');

  over.style.strokeDasharray = C;
  over.style.strokeDashoffset = C * (1 - clamp(pct - 1, 0, 1));
  over.style.opacity = pct > 1 ? 0.9 : 0;

  $('#ringPct').textContent = Math.round(pct * 100) + '%';
  $('#ringPct').style.color = col;
  $('#ringUsed').textContent = kg(total) + ' CO₂e';
  $('#ringGoal').textContent = `of a ${kg(goal)} goal · ${PERIODS[state.period].label}`;

  $('#goalPeriodLabel').textContent = PERIODS[state.period].label;
  const gi = $('#goalInput');
  if (document.activeElement !== gi) gi.value = commas(goal);

  // suggested goals: a 10% cut, a 25% cut, and matching last period's output
  const base = Math.max(1, total);
  const presets = [
    { label: '−10%', v: Math.round(base * 0.9 / 5) * 5 },
    { label: '−25%', v: Math.round(base * 0.75 / 5) * 5 },
    { label: 'Break even', v: Math.round(base / 5) * 5 },
  ];
  $('#goalPresets').innerHTML = presets.map(p =>
    `<button data-goal="${p.v}" class="${p.v === goal ? 'on' : ''}">${p.label} · ${commas(p.v)} kg</button>`
  ).join('');

  // "at this rate you'll finish at X% of your goal"
  const pc = pace(carbonOf, goal);
  const ph = PACE_HORIZON[state.period];
  $('#carbonPace').innerHTML = `
    <span class="pace-dot" style="background:${paceColor(pc.pct)}"></span>
    At this rate you'll finish the ${ph.period} at
    <b style="color:${paceColor(pc.pct)}">${Math.round(pc.pct * 100)}%</b>
    of your ${ph.adj} goal <span class="pace-x">≈ ${kg(pc.projected * ph.mult)} of
    ${kg(goal * ph.mult)} · ${round(pc.toDate / pc.elapsed, 1)} kg/day ·
    ${kg(pc.toDate)} so far this ${pc.label}</span>`;

  // stats
  const days = PERIODS[state.period].days;
  const perDay = total / days;
  const remaining = goal - total;
  const worst = heavy[0];
  $('#ringStats').innerHTML = `
    <div class="rstat"><div class="k">Daily average</div>
      <div class="v" style="color:${scaleColor(perDay / (goal / days))}">${kg(perDay)}</div>
      <div class="n">budget is ${kg(goal / days)}/day</div></div>
    <div class="rstat"><div class="k">${remaining >= 0 ? 'Left in goal' : 'Over goal'}</div>
      <div class="v" style="color:${remaining >= 0 ? 'var(--pos)' : 'var(--neg)'}">${kg(Math.abs(remaining))}</div>
      <div class="n">${remaining >= 0 ? 'keep it up' : 'trim to close the ring'}</div></div>
    <div class="rstat"><div class="k">Biggest hit</div>
      <div class="v" style="color:${worst ? carbonColor(worst.carbon) : ''};font-size:15px">${worst ? worst.name : '—'}</div>
      <div class="n">${worst ? kg(worst.carbon) + ' CO₂e' : ''}</div></div>
    <div class="rstat"><div class="k">Trees to offset</div>
      <div class="v">${Math.ceil(total / 21)}</div>
      <div class="n">≈21 kg absorbed per tree/yr</div></div>`;

  // breakdown by category — colours and shares are measured against the live goal,
  // so editing the goal or switching period repaints the whole card
  $('#breakdownPeriod').textContent = `${PERIODS[state.period].short} · ${kg(goal)} goal`;

  const rows = state.cats.map(c => ({
    c, co2: list.filter(t => t.cat === c.id).reduce((s, t) => s + t.carbon, 0),
  })).filter(r => r.co2 > 0).sort((a, b) => b.co2 - a.co2);

  // carbon from categories you've since removed still counts toward the total
  const listed = rows.reduce((s, r) => s + r.co2, 0);
  if (total - listed > 0.05) {
    rows.push({ c: { name: 'Uncategorised', emoji: '🧾' }, co2: total - listed });
  }

  const max = rows.length ? Math.max(...rows.map(r => r.co2)) : 1;

  $('#carbonBreakdown').innerHTML = rows.map(({ c, co2 }) => {
    const ofTotal = co2 / (total || 1);
    const ofGoal = co2 / (goal || 1);
    const col = scaleColor(ofGoal);   // one category eating the entire goal reads red
    return `<div class="brow">
      <div class="bemoji">${c.emoji}</div>
      <div>
        <div class="bname">${c.name}</div>
        <div class="bar"><span style="width:${clamp(co2 / max, 0, 1) * 100}%;background:${col}"></span></div>
      </div>
      <div><div class="bval" style="color:${col}">${kg(co2)}</div>
        <div class="bsub">${Math.round(ofTotal * 100)}% of total ·
          <b style="color:${col}">${Math.round(ofGoal * 100)}%</b> of goal</div></div>
    </div>`;
  }).join('') || `<div class="empty">No footprint recorded.</div>`;
}

/* ══════════════════ UPCOMING ══════════════════ */
function renderUpcoming() {
  const groups = [
    { title: 'Due in the next 7 days', items: [] },
    { title: 'Later this month',       items: [] },
    { title: 'Next 60 days',           items: [] },
  ];
  const in7 = TODAY.getTime() + 7 * DAY;
  const in30 = TODAY.getTime() + 30 * DAY;

  for (const u of UPCOMING) {
    const t = u.date.getTime();
    (t <= in7 ? groups[0] : t <= in30 ? groups[1] : groups[2]).items.push(u);
  }

  const next30 = UPCOMING.filter(u => u.date.getTime() <= in30);
  const due = next30.filter(u => u.amount < 0).reduce((s, u) => s + -u.amount, 0);
  const incoming = next30.filter(u => u.amount > 0).reduce((s, u) => s + u.amount, 0);
  const co2 = next30.reduce((s, u) => s + u.carbon, 0);
  const subs = UPCOMING.filter(u => u.kind === 'sub' && u.date.getTime() <= in30);

  $('#upSummary').innerHTML = `
    <div class="usum"><div class="k">Due in 30 days</div><div class="v" style="color:var(--neg)">-${money0(due)}</div></div>
    <div class="usum"><div class="k">Incoming</div><div class="v" style="color:var(--pos)">+${money0(incoming)}</div></div>
    <div class="usum"><div class="k">Subscriptions</div><div class="v">${subs.length}</div></div>
    <div class="usum"><div class="k">Locked-in CO₂e</div><div class="v" style="color:${scaleColor(co2 / (state.goals.month || 1))}">${kg(co2)}</div></div>`;

  $('#upcomingList').innerHTML = groups.filter(g => g.items.length).map(g => `
    <section class="up-group">
      <h3>${g.title} · ${g.items.length}</h3>
      <div class="up-list">
        ${g.items.map(u => {
          const days = Math.round((startOfDay(u.date) - TODAY) / DAY);
          const pos = u.amount > 0;
          const tagCls = u.kind === 'sub' ? 'sub' : u.kind === 'income' ? 'inc' : 'bill';
          const tagTxt = u.kind === 'sub' ? 'Subscription' : u.kind === 'income' ? 'Income' : 'Bill';
          return `
          <div class="up-item ${pos ? 'income' : days <= 3 ? 'soon' : ''}">
            <div class="up-date">
              <div class="m">${u.date.toLocaleDateString('en-US', { month: 'short' })}</div>
              <div class="d">${u.date.getDate()}</div>
            </div>
            <div>
              <div class="up-name">${u.name}</div>
              <div class="up-meta">
                <span class="tag ${tagCls}">${tagTxt}</span>
                <span>${days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'in ' + days + ' days'}</span>
              </div>
            </div>
            <div class="up-right">
              <div class="up-amt ${pos ? 'pos' : 'neg'}">${money(u.amount)}</div>
              ${u.carbon > 0
                ? `<div class="up-co2" style="color:${carbonColor(u.carbon)}">${round(u.carbon, 1)} kg CO₂e</div>`
                : `<div class="up-co2" style="color:var(--ink-3)">0 kg CO₂e</div>`}
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>`).join('');
}

/* ══════════════════ LINKED ACCOUNTS ══════════════════ */
const instById = id => INSTITUTIONS.find(i => i.id === id) || INSTITUTIONS[0];

function renderAccounts() {
  const cards = state.accounts.filter(a => a.kind === 'card').length;
  const banks = state.accounts.length - cards;
  const net = state.accounts.reduce((s, a) => s + a.balance, 0);

  $('#acctSummary').innerHTML = state.accounts.length
    ? `${banks} account${banks === 1 ? '' : 's'} · ${cards} card${cards === 1 ? '' : 's'} ·
       net position <b style="color:${net >= 0 ? 'var(--pos)' : 'var(--neg)'}">${money(net)}</b>`
    : 'Nothing linked yet — connect a card or bank to start importing statements.';

  const html = state.accounts.map(a => {
    const inst = instById(a.inst);
    const isCard = a.kind === 'card';
    const stale = a.syncedDays > 1;
    const bg = isCard
      ? `background:linear-gradient(140deg,${a.tint || inst.tint},#1c7a4f)`
      : '';
    return `
      <div class="acct-card ${isCard ? '' : 'bank'}" style="${bg}">
        <button class="ac-remove" data-remove="${a.id}" aria-label="Unlink ${a.name}">✕</button>
        <div class="ac-top">
          <div>
            <div class="ac-bank">${inst.name}</div>
            <div class="ac-kind">${isCard ? 'Credit / debit card' : 'Bank account'}</div>
          </div>
          <div class="ac-chip"></div>
        </div>
        <div class="ac-num">•••• •••• •••• ${a.last4}</div>
        <div class="ac-bot">
          <div>
            <div class="ac-bal-k">${a.name}</div>
            <div class="ac-bal" style="${!isCard && a.balance < 0 ? 'color:var(--neg)' : ''}">${money(a.balance)}</div>
          </div>
          <div class="ac-sync ${stale ? 'stale' : ''}"><i></i>${
            a.syncedDays === 0 ? 'Synced today' : a.syncedDays === 1 ? 'Synced yesterday' : `${a.syncedDays}d ago`}</div>
        </div>
      </div>`;
  }).join('');

  $('#acctGrid').innerHTML = html + `
    <button class="acct-add" id="addAcctTile">
      <span class="plus">+</span>
      Add a card or bank account
      <small>Read-only statement import</small>
    </button>`;
}

function renderInstitutions() {
  $$('#acctKindSeg button').forEach(b => b.classList.toggle('active', b.dataset.kind === state.addKind));
  $('#instList').innerHTML = INSTITUTIONS.map(i => `
    <button class="inst" data-inst="${i.id}">
      <span class="inst-logo" style="background:${i.tint}">${i.name[0]}</span>
      <span>
        <span class="inst-name">${i.name}</span>
        <span class="inst-meta">${i.blurb}</span>
      </span>
      <span class="inst-go">Connect →</span>
    </button>`).join('');
}

function openAddAcct() { $('#addAcctModal').hidden = false; renderInstitutions(); }
function closeAddAcct() { $('#addAcctModal').hidden = true; }

function linkAccount(instId) {
  const inst = instById(instId);
  const isCard = state.addKind === 'card';
  const last4 = String(1000 + Math.floor(rnd() * 8999));
  state.accounts.push({
    id: 'a' + Date.now(),
    kind: state.addKind,
    inst: instId,
    name: isCard ? `${inst.name.split(' ')[0]} Card` : 'Linked Checking',
    last4,
    balance: isCard ? -round(120 + rnd() * 900) : round(600 + rnd() * 6400),
    tint: inst.tint,
    syncedDays: 0,
  });
  save();
  closeAddAcct();
  renderAccounts();
}

function wireAccounts() {
  $('#addAcctBtn').addEventListener('click', openAddAcct);
  $('#addAcctClose').addEventListener('click', closeAddAcct);
  $('#addAcctCancel').addEventListener('click', closeAddAcct);
  $('#addAcctModal').addEventListener('click', e => { if (e.target.id === 'addAcctModal') closeAddAcct(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAddAcct(); });

  $('#acctKindSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    state.addKind = b.dataset.kind;
    renderInstitutions();
  });

  $('#instList').addEventListener('click', e => {
    const b = e.target.closest('[data-inst]');
    if (b) linkAccount(b.dataset.inst);
  });

  $('#acctGrid').addEventListener('click', e => {
    if (e.target.closest('#addAcctTile')) return openAddAcct();
    const rm = e.target.closest('[data-remove]');
    if (rm) {
      state.accounts = state.accounts.filter(a => a.id !== rm.dataset.remove);
      save(); renderAccounts();
    }
  });
}

/* ══════════════════ PLAN ══════════════════ */
const PLANS = [
  { id: 'free', name: 'Free',  icon: '🌱', price: { monthly: 0,     annually: 0 },
    blurb: 'The basics — one account, this month, one ring.' },
  { id: 'pro',  name: 'Pro',   icon: '🦫', price: { monthly: 12.99, annually: 99.99 }, popular: true,
    blurb: 'Full history, custom budgets and bill forecasting.' },
  { id: 'max',  name: 'Family', icon: '👪', price: { monthly: 25.99, annually: 199.99 },
    blurb: 'Everything, plus offsets and household sharing.' },
];
const PLAN_RANK = { free: 0, pro: 1, max: 2 };

/* what the button says depends on the plan you are already on */
function planCta(id) {
  if (id === state.plan) return { label: 'My Plan', cls: 'mine' };
  if (state.plan === 'free') return { label: 'Subscribe', cls: '' };
  if (id === 'free') return { label: 'Cancel', cls: 'cancel' };
  return PLAN_RANK[id] > PLAN_RANK[state.plan]
    ? { label: 'Upgrade', cls: '' }
    : { label: 'Downgrade', cls: 'cancel' };
}

/* true = ✓, false = ✗, string = ✓ with detail */
const PLAN_FEATURES = [
  { label: 'Linked cards & accounts', free: '1 account',   pro: '5 accounts',   max: 'Unlimited' },
  { label: 'Week & month tracking',   free: true,          pro: true,           max: true },
  { label: 'Carbon ring & goals',     free: true,          pro: true,           max: true },
  { label: 'Per-transaction footprint', free: true,        pro: true,           max: true },
  { label: 'Custom budget categories', free: false,        pro: true,           max: true },
  { label: 'Year view & full history', free: false,        pro: '3 years',      max: 'Unlimited' },
  { label: 'Upcoming bills & subscriptions', free: false,  pro: true,           max: true },
  { label: 'Statement export (CSV, PDF)', free: false,     pro: true,           max: true },
  { label: 'Automatic carbon offsets', free: false,        pro: false,          max: true },
  { label: 'Household sharing',       free: false,         pro: false,          max: '5 people' },
  { label: 'Priority support',        free: false,         pro: false,          max: true },
];

function renderPlan() {
  const annual = state.billing === 'annually';
  $$('#billingSeg button').forEach(b => b.classList.toggle('active', b.dataset.billing === state.billing));

  $('#plansGrid').innerHTML = PLANS.map(p => {
    const mine = state.plan === p.id;
    const cta = planCta(p.id);
    const price = annual ? p.price.annually : p.price.monthly;
    const free = price === 0;

    let sub = '';
    if (free) sub = 'Free forever, no card needed';
    else if (annual) {
      const saved = p.price.monthly * 12 - p.price.annually;
      sub = `$${(p.price.annually / 12).toFixed(2)}/mo billed annually · <b>save $${saved.toFixed(2)}</b>`;
    } else sub = `or $${p.price.annually.toFixed(2)} billed annually`;

    const feats = PLAN_FEATURES.map(f => {
      const v = f[p.id];
      const on = v !== false;
      const text = typeof v === 'string' ? `${f.label} — <b>${v}</b>` : f.label;
      return `<li class="feat ${on ? 'yes' : 'no'}">
        <span class="mark">${on ? '✓' : '✕'}</span><span class="ftext">${text}</span></li>`;
    }).join('');

    return `
      <article class="plan ${mine ? 'current' : ''} ${p.popular && !mine ? 'popular' : ''}">
        <div class="plan-icon">${p.icon}</div>
        <h3 class="plan-name">${p.name}</h3>
        <p class="plan-blurb">${p.blurb}</p>
        <div class="plan-price">
          <span class="amt">$${free ? '0' : price.toFixed(2)}</span>
          <span class="per">${free ? '/month' : annual ? '/year' : '/month'}</span>
        </div>
        <div class="plan-sub">${sub}</div>
        <button class="plan-cta ${cta.cls}" ${mine ? 'disabled' : `data-plan="${p.id}"`}>
          ${cta.label}
        </button>
        <ul class="feats">${feats}</ul>
      </article>`;
  }).join('');
}

function wirePlan() {
  $('#billingSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-billing]');
    if (!b) return;
    state.billing = b.dataset.billing;
    save(); renderPlan();
  });
  $('#plansGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-plan]');
    if (!b) return;
    state.plan = b.dataset.plan;
    save(); renderPlan();
  });
}

/* ══════════════════ HOME ══════════════════ */
function renderHome() {
  const h = new Date().getHours();
  $('#greeting').textContent = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';

  const cutoff = TODAY.getTime() - 29 * DAY;
  const month = TXNS.filter(t => t.date.getTime() >= cutoff);
  const spent = month.filter(t => t.amount < 0).reduce((s, t) => s + -t.amount, 0);
  const received = month.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const co2 = month.reduce((s, t) => s + t.carbon, 0);
  const goal = state.goals.month;
  const pct = co2 / goal;
  const col = scaleColor(pct);

  // mini ring in the hero
  const r = 82, c = 2 * Math.PI * r;
  $('#homeRing').innerHTML = `
    <svg viewBox="0 0 196 196">
      <circle cx="98" cy="98" r="${r}" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="21"/>
      <circle cx="98" cy="98" r="${r}" fill="none" stroke="${col}" stroke-width="21" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - clamp(pct, 0, 1))}"/>
    </svg>`;
  $('#homeRingPct').textContent = Math.round(pct * 100) + '%';
  $('#homeRingPct').style.color = pct > 0.85 ? '#fecaca' : '#d9f99d';

  $('#homeStats').innerHTML = `
    <div class="hstat"><div class="k">Spent · 30 days</div>
      <div class="v" style="color:var(--neg)">-${money0(spent)}</div>
      <div class="n">${month.filter(t => t.amount < 0).length} transactions</div></div>
    <div class="hstat"><div class="k">Received · 30 days</div>
      <div class="v" style="color:var(--pos)">+${money0(received)}</div>
      <div class="n">${month.filter(t => t.amount > 0).length} payments in</div></div>
    <div class="hstat"><div class="k">Carbon this month</div>
      <div class="v" style="color:${col}">${kg(co2)}</div>
      <div class="n">goal ${kg(goal)} CO₂e</div></div>
    <div class="hstat"><div class="k">Net position</div>
      <div class="v" style="color:${received - spent >= 0 ? 'var(--pos)' : 'var(--neg)'}">${money(received - spent)}</div>
      <div class="n">across all categories</div></div>`;

  // 30-day in/out sparkline
  $('#homeMonthLabel').textContent = 'Last 30 days';
  const byDay = [];
  for (let d = 29; d >= 0; d--) {
    const day = startOfDay(new Date(TODAY.getTime() - d * DAY)).getTime();
    const t = month.filter(x => startOfDay(x.date).getTime() === day);
    byDay.push(t.reduce((s, x) => s + x.amount, 0));
  }
  const maxAbs = Math.max(...byDay.map(Math.abs), 1);
  $('#homeSpark').innerHTML = byDay.map(v =>
    `<i class="${v >= 0 ? 'up' : 'dn'}" style="height:${Math.max(4, Math.abs(v) / maxAbs * 100)}%"
        title="${money(v)}"></i>`).join('');

  $('#homeHeavy').innerHTML = month.filter(t => t.carbon > 0)
    .sort((a, b) => b.carbon - a.carbon).slice(0, 4).map(txnRow).join('');

  // nudge
  const byCat = state.cats.map(c => ({
    c, co2: month.filter(t => t.cat === c.id).reduce((s, t) => s + t.carbon, 0),
  })).sort((a, b) => b.co2 - a.co2);
  const top = byCat[0];
  $('#homeNudge').textContent = top
    ? `${top.c.name} is driving ${Math.round(top.co2 / (co2 || 1) * 100)}% of your footprint — about ${kg(top.co2)} CO₂e this month. Shifting a quarter of that spend to lower-intensity options would free roughly ${kg(top.co2 * 0.25)} and pull your ring back toward green.`
    : 'Log a few transactions to get your first nudge.';

  renderAccounts();
}

/* ══════════════════ EXPORTS ══════════════════ */
function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- CSV ---------- */
function toCsv(cols, rows) {
  const cell = v => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.map(c => cell(c.label)).join(','),
    ...rows.map(r => cols.map(c => cell(r[c.key])).join(','))].join('\r\n');
}

/* ---------- minimal PDF writer (Helvetica, no dependencies) ---------- */
const PDF = { W: 612, H: 792, M: 48, ROW: 14, SIZE: 9 };

/* the base-14 fonts are WinAnsi, so fold the typographic characters we use */
function pdfText(s) {
  return String(s)
    .replace(/₂/g, '2').replace(/[–—]/g, '-').replace(/[·•]/g, '-')
    .replace(/≈/g, '~').replace(/[↗↘]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[\\()]/g, c => '\\' + c);
}
const pdfClip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '.' : s);

function pdfPages(title, subtitle, cols, rows) {
  const { W, H, M, ROW, SIZE } = PDF;
  const top = H - M;
  const firstRowY = top - 62;                       // title + subtitle + header
  const perPage = Math.floor((firstRowY - M - 16) / ROW);
  const pageCount = Math.max(1, Math.ceil(rows.length / perPage));
  const out = [];

  for (let p = 0; p < pageCount; p++) {
    const slice = rows.slice(p * perPage, (p + 1) * perPage);
    let c = '';
    c += `BT /F2 17 Tf ${M} ${top} Td (${pdfText(title)}) Tj ET\n`;
    c += `BT /F1 9 Tf ${M} ${top - 16} Td 0.42 0.5 0.46 rg (${pdfText(subtitle)}) Tj ET\n`;
    c += `0 0 0 rg\n`;

    const hy = top - 40;
    c += `BT /F2 ${SIZE} Tf `;
    c += cols.map(col => `1 0 0 1 ${col.x} ${hy} Tm (${pdfText(col.label)}) Tj`).join(' ');
    c += ` ET\n`;
    c += `0.85 0.89 0.87 RG 0.8 w ${M} ${hy - 6} m ${W - M} ${hy - 6} l S\n`;

    slice.forEach((r, i) => {
      const y = firstRowY - i * ROW;
      c += `BT /F1 ${SIZE} Tf `;
      c += cols.map(col =>
        `1 0 0 1 ${col.x} ${y} Tm (${pdfText(pdfClip(String(r[col.key] ?? ''), col.max || 40))}) Tj`).join(' ');
      c += ` ET\n`;
    });

    c += `BT /F1 8 Tf ${M} ${M - 14} Td 0.42 0.5 0.46 rg `;
    c += `(${pdfText(`BeaverBudget - page ${p + 1} of ${pageCount}`)}) Tj ET\n`;
    out.push(c);
  }
  return out;
}

function makePdf(title, subtitle, cols, rows) {
  const pages = pdfPages(title, subtitle, cols, rows);
  const objs = [];
  const pageNums = [], contentNums = [];
  let n = 5;
  for (let i = 0; i < pages.length; i++) { pageNums.push(n); contentNums.push(n + 1); n += 2; }

  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pageNums.map(p => p + ' 0 R').join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((c, i) => {
    objs[pageNums[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF.W} ${PDF.H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNums[i]} 0 R >>`;
    objs[contentNums[i]] = `<< /Length ${c.length} >>\nstream\n${c}\nendstream`;
  });

  let body = '%PDF-1.4\n';
  const offsets = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = body.length;
    body += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) body += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  body += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;

  return new Blob([body], { type: 'application/pdf' });
}

/* ---------- what each page exports ---------- */
function exportData(page) {
  const stamp = TODAY.toISOString().slice(0, 10);
  const per = PERIODS[state.period].short;

  if (page === 'upcoming') {
    const rows = UPCOMING.map(u => ({
      date: u.date.toLocaleDateString('en-US'),
      name: u.name,
      type: u.kind === 'sub' ? 'Subscription' : u.kind === 'income' ? 'Income' : 'Bill',
      amount: (u.amount < 0 ? '-' : '+') + Math.abs(u.amount).toFixed(2),
      carbon: u.carbon.toFixed(1),
      days: Math.round((startOfDay(u.date) - TODAY) / DAY),
    }));
    return {
      file: `beaverbudget-upcoming-${stamp}`,
      title: 'Upcoming payments',
      subtitle: `Next 60 days - ${rows.length} scheduled items - generated ${TODAY.toDateString()}`,
      cols: [
        { key: 'date',   label: 'Date',      x: 48,  max: 12 },
        { key: 'name',   label: 'Payee',     x: 118, max: 34 },
        { key: 'type',   label: 'Type',      x: 300, max: 14 },
        { key: 'amount', label: 'Amount',    x: 385, max: 14 },
        { key: 'carbon', label: 'kg CO2e',   x: 465, max: 10 },
        { key: 'days',   label: 'In (days)', x: 528, max: 6 },
      ],
      rows,
    };
  }

  const list = inPeriod();
  const rows = (page === 'carbon'
    ? list.filter(t => t.carbon > 0).sort((a, b) => b.carbon - a.carbon)
    : list
  ).map(t => ({
    date: t.date.toLocaleDateString('en-US'),
    name: t.name,
    category: catById(t.cat).name,
    amount: (t.amount < 0 ? '-' : '+') + Math.abs(t.amount).toFixed(2),
    carbon: t.carbon.toFixed(2),
    share: state.goals[state.period] ? (t.carbon / state.goals[state.period] * 100).toFixed(1) + '%' : '',
  }));

  const totalCo2 = list.reduce((s, t) => s + t.carbon, 0);
  const spent = list.filter(t => t.amount < 0).reduce((s, t) => s + -t.amount, 0);
  const received = list.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);

  const cols = [
    { key: 'date',     label: 'Date',     x: 48,  max: 12 },
    { key: 'name',     label: 'Merchant', x: 118, max: 32 },
    { key: 'category', label: 'Category', x: 292, max: 18 },
    { key: 'amount',   label: 'Amount',   x: 396, max: 14 },
    { key: 'carbon',   label: 'kg CO2e',  x: 470, max: 10 },
  ];

  if (page === 'carbon') {
    cols.push({ key: 'share', label: '% of goal', x: 528, max: 8 });
    return {
      file: `beaverbudget-carbon-${state.period}-${stamp}`,
      title: `Carbon report - ${per.toLowerCase()}`,
      subtitle: `${kg(totalCo2)} CO2e against a ${kg(state.goals[state.period])} goal ` +
                `(${Math.round(totalCo2 / state.goals[state.period] * 100)}%) - ${rows.length} transactions`,
      cols, rows,
    };
  }
  return {
    file: `beaverbudget-track-${state.period}-${stamp}`,
    title: `Statement - ${per.toLowerCase()}`,
    subtitle: `Spent $${spent.toFixed(2)} - received $${received.toFixed(2)} - ` +
              `${kg(totalCo2)} CO2e - ${rows.length} transactions`,
    cols, rows,
  };
}

function runExport(kind, page) {
  const d = exportData(page);
  if (kind === 'csv') {
    saveBlob(new Blob([toCsv(d.cols, d.rows)], { type: 'text/csv;charset=utf-8' }), d.file + '.csv');
  } else {
    saveBlob(makePdf(d.title, d.subtitle, d.cols, d.rows), d.file + '.pdf');
  }
}

/* ══════════════════ navigation & wiring ══════════════════ */
function go(page) {
  state.page = page;
  $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + page));
  $$('#hotbar button').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function setPeriod(p) {
  state.period = p;
  $$('.seg button').forEach(b => b.classList.toggle('active', b.dataset.period === p));
  render();
}

function render() {
  if (state.page === 'home') renderHome();
  if (state.page === 'track') renderTrack();
  if (state.page === 'carbon') renderCarbon();
  if (state.page === 'upcoming') renderUpcoming();
  if (state.page === 'plan') renderPlan();
}

function init() {
  load();

  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-page]');
    if (nav) return go(nav.dataset.page);
    const tog = e.target.closest('[data-toggle]');
    if (tog) return toggleHidden(tog.dataset.toggle);
    const exp = e.target.closest('[data-export]');
    if (exp) {
      const [kind, page] = exp.dataset.export.split(':');
      runExport(kind, page);
    }
  });

  $$('.seg').forEach(seg => seg.addEventListener('click', e => {
    const b = e.target.closest('[data-period]');
    if (b) setPeriod(b.dataset.period);
  }));

  // custom goal control: typed digits, comma formatting, − / + steppers, presets
  const gi = $('#goalInput');
  // fromTyping keeps the caret alone; every other path rewrites the field
  const setGoal = (v, fromTyping) => {
    state.goals[state.period] = Math.max(1, Math.round(v));
    save(); renderCarbon();
    if (!fromTyping) gi.value = commas(state.goals[state.period]);
  };

  gi.addEventListener('input', () => {
    const v = formatNumeric(gi);
    if (v > 0) setGoal(v, true);
  });
  gi.addEventListener('blur', () => {
    if (numericValue(gi) <= 0) gi.value = commas(state.goals[state.period]);
  });
  gi.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      step(e.key === 'ArrowUp' ? 1 : -1);
    }
    if (e.key === 'Enter') gi.blur();
  });

  const stepSize = () => ({ week: 2, month: 10, year: 100 })[state.period];
  const step = dir => {
    const s = stepSize();
    setGoal(Math.max(s, Math.round(state.goals[state.period] / s) * s + dir * s));
  };
  $('#goalField').addEventListener('click', e => {
    const b = e.target.closest('[data-step]');
    if (b) step(Number(b.dataset.step));
  });

  $('#goalPresets').addEventListener('click', e => {
    const b = e.target.closest('[data-goal]');
    if (b) setGoal(Number(b.dataset.goal));
  });

  wireAccounts();
  wireGrid();
  wirePlan();
  applyHidden();
  setPeriod('month');
  go('home');
}

init();
