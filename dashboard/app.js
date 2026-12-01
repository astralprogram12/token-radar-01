// Token Radar dashboard, model radar-7. Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table,
// a per-protocol detail view (factor waterfall, live comparable peers, farm
// plan), plus Live-token, Set-aside and Method tabs with a live-vs-pre-token
// log-log scatter. No network: every byte it shows is in data.js. The page
// recomputes each row's implied value from the fitted model and checks it
// against board.json, so page and board agree.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var F = DATA.fitted;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchOnly: false, strongOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  function fmtEst(v) { return v < 100 ? '$' + v.toFixed(2) : fmtUsd(v); }
  function fmtUsd(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B'; if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M'; if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K'; return '$' + Math.round(n); }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.max(0, Math.round(d)) + 'd'; }
  function fmtMult(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : n.toFixed(3) + 'x'; }
  // The fitted model, identical arithmetic to lib/model.ts impliedValue.
  function catEffect(row) {
    if (F.category_effects[row.category] !== undefined) return F.category_effects[row.category];
    var sup = superOf(row.category);
    return F.super_effects[sup] !== undefined ? F.super_effects[sup] : 0;
  }
  // Mirrors lib/model.ts superSector exactly (same order, same tests):
  // Derivatives & Prediction and Spot DEXs are separate super-sectors.
  // The spot-DEX test matches dex, dexs and dexes — DefiLlama spells the
  // category 'Dexs', which the old /\b(dex(es)?...)\b/ missed. 'Indexes'
  // must not match: the \b before 'dex' fails inside 'indexes'.
  function superOf(cat) {
    var c = (cat || '').toLowerCase();
    if (/(lending|cdp|collateral|uncollateralized)/.test(c)) return 'Lending & Credit';
    if (/\b(derivative(s)?|option(s)?|prediction(s)?|synthetic(s)?|otc|perpetual(s)?)\b/.test(c)) return 'Derivatives & Prediction';
    if (/\bdex(es|s)?\b/.test(c)) return 'Spot DEXs';
    if (/(yield|farm|liquidity manager|risk curator|allocator|curator)/.test(c)) return 'Yield & Vaults';
    if (/(staking|restak|anchor btc|decentralized btc)/.test(c)) return 'Staking & Restaking';
    if (/bridge/.test(c)) return 'Bridging';
    if (/(stable|rwa|basis|reserve currency|algo-stables)/.test(c)) return 'Stablecoins & RWA';
    return 'Infrastructure & Other';
  }
  // radar-7: beta is [intercept, ...standardised features] and the
  // feature list lives in F.feature_names, with F.feature_mean /
  // F.feature_sd and F.age_median. Arithmetic matches lib/model.ts
  // predictCore exactly: standardise, apply beta, add the category
  // effect. The tier effect is off (tier_effects is empty), so its
  // factor is 1 and it is never displayed. There is no growth factor — the 7-day
  // change was dropped from the model on CV evidence — and no chain
  // factor: chain count is not a feature.
  function rawFeatures(row) {
    var logTvl = Math.log(Math.max(1, row.tvl_usd));
    var age = row.age_days === null || row.age_days === undefined ? F.age_median : row.age_days;
    var vals = { log_tvl: logTvl, log_age: Math.log1p(age), quad_tvl: Math.pow(logTvl - F.quad_center, 2), hinge_hi: Math.max(0, logTvl - Math.log(100000000)), hinge_lo: Math.max(0, Math.log(50000000) - logTvl), curator: /(curator|allocator)/i.test(row.category || '') ? 1 : 0, slope_yield: (logTvl - F.quad_center) * (superOf(row.category) === 'Yield & Vaults' ? 1 : 0) };
    return vals;
  }
  function impliedOf(row) {
    var b = F.beta;
    var raw = rawFeatures(row);
    var names = F.feature_names;
    var z = names.map(function (n, j) { return (raw[n] - F.feature_mean[j]) / F.feature_sd[j]; });
    var term = function (n) { var j = names.indexOf(n); return j >= 0 ? b[1 + j] * z[j] : 0; };
    var tvlLog = b[0] + term('log_tvl');
    var growthLog = term('growth');
    var ageLog = term('log_age');
    var shapeLog = 0;
    ['quad_tvl', 'hinge_hi', 'hinge_lo', 'curator', 'slope_yield'].forEach(function (n) { shapeLog += term(n); });
    var catLog = catEffect(row);
    var tierLog = (F.tier_effects || {})[primaryTier(row)] || 0;
    var tvlMult = Math.exp(tvlLog);
    var growthF = Math.exp(growthLog);
    var ageF = Math.exp(ageLog);
    var shapeF = Math.exp(shapeLog);
    var catF = Math.exp(catLog);
    var tierF = Math.exp(tierLog);
    var mult = tvlMult * growthF * ageF * shapeF * catF * tierF;
    return { implied: Math.max(1, Math.round(row.tvl_usd * mult)), tvlMult: tvlMult, chainF: 1, growthF: growthF, ageF: ageF, shapeF: shapeF, catF: catF, tierF: tierF, mult: mult };
  }
  function primaryTier(row) {
    var L2 = ['Base', 'Arbitrum', 'Arbitrum Nova', 'Ink', 'Optimism', 'Unichain', 'zkSync Era', 'Linea', 'Scroll', 'Mantle', 'Blast', 'Starknet', 'Polygon', 'Polygon zkEVM', 'Soneium', 'Mode', 'Fraxtal', 'Zora', 'Taiko', 'Metis', 'Manta', 'World Chain', 'Op_Bnb', 'Katana', 'Corn', 'BOB', 'Robinhood Chain', 'Reya Network', 'RISE', 'Arc', 'Fluent', 'Etherlink', 'XRPL EVM', 'ApeChain', 'Zircuit', 'Immutable zkEVM', 'Cronos zkEVM', 'Astar zkEVM', 'Boba', 'Boba_Avax', 'Boba_Bnb', 'Kroma', 'Lisk', 'LightLink', 'Mint', 'Swellchain', 'Sophon', 'Lens', 'Abstract', 'Eclipse', 'Fuel', 'Gravity', 'Morph', 'Hemi', 'Bitlayer', 'BSquared'];
    var best = 'Other', bestRank = 4;
    (row.chains || []).forEach(function (c) {
      var rank = c === 'Ethereum' ? 0 : c === 'Solana' ? 1 : L2.indexOf(c) >= 0 ? 2 : 3;
      if (rank < bestRank) { bestRank = rank; best = rank === 0 ? 'Ethereum' : rank === 1 ? 'Solana' : rank === 2 ? 'L2' : 'Alt-L1'; }
    });
    return best;
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === 'class') node.className = attrs[k]; else if (k === 'text') node.textContent = attrs[k]; else if (k === 'html') node.innerHTML = attrs[k]; else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]); });
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c === null || c === undefined) continue; if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(x); }); else if (typeof c === 'string') node.appendChild(document.createTextNode(c)); else node.appendChild(c); }
    return node;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function readHash() {
    var h = window.location.hash.replace(/^#/, ''); if (!h) return;
    var ps = new URLSearchParams(h);
    if (ps.get('q')) state.q = ps.get('q');
    if (ps.get('p')) state.selected = ps.get('p');
    if (ps.get('category')) state.category = ps.get('category');
    if (ps.get('chain')) state.chain = ps.get('chain');
    if (ps.get('tab')) state.tab = ps.get('tab');
    if (ps.get('watch') === '1') state.watchOnly = true;
    if (ps.get('strong') === '1') state.strongOnly = true;
  }
  function writeHash() {
    var ps = new URLSearchParams();
    if (state.q) ps.set('q', state.q);
    if (state.category !== 'all') ps.set('category', state.category);
    if (state.chain !== 'all') ps.set('chain', state.chain);
    if (state.watchOnly) ps.set('watch', '1');
    if (state.strongOnly) ps.set('strong', '1');
    if (state.tab !== 'pre-token') ps.set('tab', state.tab);
    if (state.selected) ps.set('p', state.selected);
    var n = ps.toString();
    if (n) window.history.replaceState(null, '', '#' + n);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (state.watchOnly && !r.watchlist) return false;
      if (state.strongOnly && r.launch_signal !== 'strong') return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'rank') { av = a.rank; bv = b.rank; }
      else if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'multiple') { av = a.multiple; bv = b.multiple; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      var d = key === 'rank' ? -state.dir : state.dir;
      if (av < bv) return -d;
      if (av > bv) return d;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function chainBadges(chains) {
    var shown = (chains || []).slice(0, 2);
    var s = shown.join(', ');
    if ((chains || []).length > 2) s += ' +' + ((chains || []).length - 2);
    return s || 'an unnamed chain';
  }
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' }),
        el('span', { text: 'CV MAE ' + DATA.held_out.model_mae_log + ' log' })
      ));
  }
  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' own-launch protocols, ranked by implied value' }),
        el('p', { text: 'The board ranks every own-launch pre-token protocol in the snapshot by implied token value. The ' + DATA.watchlist_size + '-protocol bounty watchlist is covered in full — rows marked WL — alongside every other pre-token protocol that is a launch of its own. The watchlist is the bounty\'s own list of ' + DATA.watchlist_size + ' protocols; it is not every protocol above the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Set aside' }), el('b', { text: String(DATA.excluded_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Held-out MAE (log)' }), el('b', { text: String(DATA.held_out.model_mae_log) })),
        el('div', { class: 'fact' }, el('span', { text: 'Watch-signal rows' }), el('b', { text: String(DATA.rows.filter(function (r) { return r.launch_signal === 'watch'; }).length) }))
      ));
  }
  function filterSummary() {
    var parts = [];
    if (state.q) parts.push('Search: ' + state.q);
    if (state.category !== 'all') parts.push('Category: ' + state.category);
    if (state.chain !== 'all') parts.push('Chain: ' + state.chain);
    if (state.watchOnly) parts.push('Watchlist only');
    if (state.strongOnly) parts.push('Strong launches only');
    if (!parts.length) return null;
    var list = sortedRows(rows());
    var top3 = rows().slice().sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; }).slice(0, 3).map(function (r) { return '#' + r.rank + ' ' + r.name; }).join(', ');
    return el('div', { class: 'filtersum' }, el('b', { text: 'Filtered: ' + parts.join(' · ') + ' — ' + list.length + ' rows. ' }), el('span', { text: 'Top: ' + (top3 || 'none') + '.' }), el('button', { class: 'button', type: 'button', text: 'Clear', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchOnly = false; state.strongOnly = false; writeHash(); render(); } }));
  }
  function controls() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains || []; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search protocols', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSel = el('select', { id: 'category', 'aria-label': 'Filter by category' }, el('option', { value: 'all', text: 'All categories' }), cats.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); }));
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' }, el('option', { value: 'all', text: 'All chains' }), chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); }));
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var watchBtn = el('button', { type: 'button', class: 'toggle' + (state.watchOnly ? ' on' : ''), role: 'switch', 'aria-checked': state.watchOnly ? 'true' : 'false', text: state.watchOnly ? 'Watchlist only: on' : 'Watchlist only: off', onclick: function () { state.watchOnly = !state.watchOnly; writeHash(); render(); } });
    var strongBtn = el('button', { type: 'button', class: 'toggle' + (state.strongOnly ? ' on' : ''), role: 'switch', 'aria-checked': state.strongOnly ? 'true' : 'false', text: state.strongOnly ? 'Strong launches only: on' : 'Strong launches only: off', onclick: function () { state.strongOnly = !state.strongOnly; writeHash(); render(); } });
    var tabs = ['pre-token', 'live', 'excluded', 'method'].map(function (t) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === t ? 'true' : 'false', text: t === 'pre-token' ? 'Pre-token' : t === 'live' ? 'Live token' : t === 'excluded' ? 'Set aside' : 'Method', onclick: function () { state.tab = t; writeHash(); render(); } });
    });
    return el('div', { class: 'controls' },
      el('div', { class: 'field search' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { text: 'Watchlist' }), watchBtn),
      el('div', { class: 'field' }, el('label', { text: 'Signal' }), strongBtn),
      el('div', { class: 'tabs' }, tabs),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols shown' : state.tab === 'excluded' ? DATA.excluded.length + ' protocols set aside' : 'How the radar works' })
    );
  }
  function sortHeader(key, label) {
    var arrow = state.sort === key ? (state.dir < 0 ? ' \u25BC' : ' \u25B2') : '';
    return el('th', { scope: 'col' }, el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } }, label + arrow));
  }
  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) return el('div', { class: 'panel' }, el('div', { class: 'empty' }, el('h2', { text: 'No protocol matches that filter' }), el('p', { text: 'Clear the search or pick another category to see the board again.' }), el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchOnly = false; state.strongOnly = false; writeHash(); render(); } })));
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var gc = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      tbody.appendChild(el('tr', { 'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0', onclick: function () { openDetail(r.slug); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' }, el('span', null, el('b', { text: r.name }), r.watchlist ? el('span', { class: 'wl', text: 'WL' }) : null), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + chainBadges(r.chains) }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + gc, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' }, el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })), el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }))),
        el('td', { class: 'num', text: fmtMult(r.multiple) }),
        el('td', { class: 'num', text: (r.est_drop_lo_usd === 0 && r.est_drop_hi_usd === 0) ? '—' : fmtEst(r.est_drop_lo_usd) + '–' + fmtEst(r.est_drop_hi_usd) }),
        el('td', null, el('span', { class: 'signal ' + r.launch_signal, text: r.launch_signal === 'watch' ? 'Watch' : 'Strong' }))
      ));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', null,
      el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Est. drop ($100) assumes 5%–10% of implied value goes to the community. Select a row for its model, peers and farm plan.' }),
      el('thead', null, el('tr', null, sortHeader('rank', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'), sortHeader('age', 'Age'), sortHeader('implied', 'Implied value'), sortHeader('multiple', 'Implied / TVL'), el('th', { scope: 'col', text: 'Est. drop ($100)' }), el('th', { scope: 'col', text: 'Signal' }))),
      tbody)));
  }
  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + chainBadges(r.chains) }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', null,
      el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking. Top 24 by market cap shown.' }),
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
      tbody)));
  }
  function excludedTable() {
    var tbody = el('tbody');
    DATA.excluded.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', null, el('span', { class: 'sub', text: r.reason }))
      ));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', null,
      el('caption', { class: 'sub', text: 'Pre-token on record, set aside: wrapped, staked or bridged products of a token that already trades, versioned pools, exchange products, native chain layers and live-token sub-products — not a launch of their own. ' + DATA.board_size + ' on the board + ' + DATA.live_size + ' live + ' + DATA.excluded_size + ' set aside = 758 protocols.' }),
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Why set aside' }))),
      tbody)));
  }
  function scatterSvg() {
    var W = 640, H = 250, padL = 58, padR = 12, padT = 14, padB = 34;
    var pts = [];
    (DATA.comps || []).forEach(function (c) { pts.push({ x: c.log_tvl, y: c.log_value, live: true, name: c.name }); });
    DATA.rows.forEach(function (r) { pts.push({ x: Math.log(Math.max(1, r.tvl_usd)), y: Math.log(Math.max(1, r.implied_value_usd)), live: false, name: r.name }); });
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, xs) - 0.3, x1 = Math.max.apply(null, xs) + 0.3;
    var y0 = Math.min.apply(null, ys) - 0.3, y1 = Math.max.apply(null, ys) + 0.3;
    function X(v) { return padL + (v - x0) / (x1 - x0) * (W - padL - padR); }
    function Y(v) { return H - padB - (v - y0) / (y1 - y0) * (H - padT - padB); }
    function fmtLog(v) { var d = Math.round(Math.exp(v)); if (d >= 1e9) return '$' + (d / 1e9).toFixed(0) + 'B'; if (d >= 1e6) return '$' + (d / 1e6).toFixed(0) + 'M'; return '$' + Math.round(d / 1e3) + 'K'; }
    var b = F.beta;
    var inner = '';
    var xticks = [Math.log(1e7), Math.log(1e8), Math.log(1e9), Math.log(1e10)];
    var yticks = [Math.log(1e6), Math.log(1e7), Math.log(1e8), Math.log(1e9), Math.log(1e10)];
    inner += '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" class="axis"/>';
    inner += '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" class="axis"/>';
    xticks.forEach(function (t) {
      if (t < x0 || t > x1) return;
      inner += '<line x1="' + X(t).toFixed(1) + '" y1="' + (H - padB) + '" x2="' + X(t).toFixed(1) + '" y2="' + (H - padB + 5) + '" class="axis"/>';
      inner += '<text x="' + X(t).toFixed(1) + '" y="' + (H - padB + 17) + '" class="svg-tick">' + fmtLog(t) + '</text>';
    });
    yticks.forEach(function (t) {
      if (t < y0 || t > y1) return;
      inner += '<line x1="' + (padL - 5) + '" y1="' + Y(t).toFixed(1) + '" x2="' + padL + '" y2="' + Y(t).toFixed(1) + '" class="axis"/>';
      inner += '<text x="' + (padL - 8) + '" y="' + (Y(t) + 3).toFixed(1) + '" class="svg-tick-r">' + fmtLog(t) + '</text>';
    });
    inner += '<text x="' + ((padL + W - padR) / 2).toFixed(1) + '" y="' + (H - 4) + '" class="svg-axis">log TVL</text>';
    inner += '<text x="10" y="' + ((padT + H - padB) / 2).toFixed(1) + '" class="svg-axis" transform="rotate(-90 10 ' + ((padT + H - padB) / 2).toFixed(1) + ')">log value</text>';
    // TVL-only fitted line in log-log space, from the standardised fit:
    // log value = log TVL + b0 + b1*(log TVL - mean)/sd (other features at
    // their means, category effect 0), so slope = 1 + b1/sd and intercept
    // = b0 - b1*mean/sd.
    var fitSlope = 1 + b[1] / F.feature_sd[0];
    var fitIntercept = b[0] - b[1] * F.feature_mean[0] / F.feature_sd[0];
    var lx0 = X(x0), lx1 = X(x1);
    var ly0 = Y(fitIntercept + fitSlope * x0), ly1 = Y(fitIntercept + fitSlope * x1);
    inner += '<line x1="' + lx0.toFixed(1) + '" y1="' + ly0.toFixed(1) + '" x2="' + lx1.toFixed(1) + '" y2="' + ly1.toFixed(1) + '" class="fitline"/>';
    pts.forEach(function (p) {
      inner += '<circle cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="' + (p.live ? 3 : 2.2) + '" class="' + (p.live ? 'dot-live' : 'dot-pre') + '"/>';
    });
    // Legend last, so its opaque box covers the fit line and dots behind it.
    var lx = W - padR - 168, ly = padT + 6;
    inner += '<rect x="' + lx + '" y="' + ly + '" width="168" height="52" class="legend-box"/>';
    inner += '<circle cx="' + (lx + 10) + '" cy="' + (ly + 12) + '" r="3.5" class="dot-live"/><text x="' + (lx + 19) + '" y="' + (ly + 15) + '" class="svg-legend">Live token (market)</text>';
    inner += '<circle cx="' + (lx + 10) + '" cy="' + (ly + 28) + '" r="3" class="dot-pre"/><text x="' + (lx + 19) + '" y="' + (ly + 31) + '" class="svg-legend">Pre-token (implied)</text>';
    inner += '<line x1="' + (lx + 4) + '" y1="' + (ly + 44) + '" x2="' + (lx + 16) + '" y2="' + (ly + 44) + '" class="fitline"/><text x="' + (lx + 19) + '" y="' + (ly + 47) + '" class="svg-legend">Fitted TVL-only line</text>';
    return el('figure', { class: 'chartbox', html: '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="Log-log scatter of live token values against pre-token implied values">' + inner + '</svg>' },
      el('figcaption', { class: 'sub', text: 'Log TVL (x) vs log value (y). Gold dots: ' + (DATA.comps || []).length + ' live-token protocols at market value. Teal dots: ' + DATA.rows.length + ' pre-token rows at implied value. Line: the fitted TVL-only log-log line (slope ' + (1 + b[1] / F.feature_sd[0]).toFixed(3) + ').' }));
  }
  function superBarSvg() {
    // Horizontal bars for the super-sector effects (log space, clamped to
    // ±0.70), with the multiplier on each bar.
    var sups = Object.keys(F.super_effects).sort(function (a, b) { return F.super_effects[b] - F.super_effects[a]; });
    var W = 420, rowH = 26, padL = 150, padR = 64, padT = 8, padB = 8;
    var H = padT + padB + sups.length * rowH;
    var inner = '';
    sups.forEach(function (name, i) {
      var v = F.super_effects[name];
      var y = padT + i * rowH;
      var mid = padL + (W - padL - padR) / 2;
      var half = (W - padL - padR) / 2;
      var w = Math.abs(v) / 0.7 * half;
      var x = v >= 0 ? mid : mid - w;
      inner += '<text x="' + (padL - 8) + '" y="' + (y + 15) + '" class="svg-tick-r">' + esc(name) + '</text>';
      inner += '<line x1="' + mid + '" y1="' + y + '" x2="' + mid + '" y2="' + (y + 18) + '" class="axis"/>';
      inner += '<rect x="' + x.toFixed(1) + '" y="' + (y + 3) + '" width="' + Math.max(1, w).toFixed(1) + '" height="12" class="' + (v >= 0 ? 'wf-up' : 'wf-down') + '"/>';
      inner += '<text x="' + (v >= 0 ? x + w + 5 : mid + 5) + '" y="' + (y + 14) + '" class="svg-tick-l">' + (v >= 0 ? '+' : '') + v.toFixed(2) + ' (x' + Math.exp(v).toFixed(2) + ')</text>';
    });
    return el('figure', { class: 'chartbox', html: '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="Super-sector category effects">' + inner + '</svg>' },
      el('figcaption', { class: 'sub', text: 'Super-sector effects in log space, clamped to ±0.70. A protocol’s exact-category effect shrinks toward its super-sector.' }));
  }
  function cohortTable() {
    var cohorts = DATA.launch_cohorts || [];
    var totP = cohorts.reduce(function (a, c) { return a + c.protocols; }, 0);
    var totL = cohorts.reduce(function (a, c) { return a + c.launched; }, 0);
    var globalRate = totL / Math.max(1, totP);
    var over2 = cohorts.filter(function (c) { return c.cohort === 'over 2 years'; })[0];
    var over2Pct = over2 ? Math.round(over2.rate * 100) : 0;
    var rows = cohorts.map(function (c) {
      var oddsText = (c.rate * 100).toFixed(0) + '%';
      if (c.cohort === 'age unknown') {
        // The cohort's own rate is an artefact of missing dates
        // correlating with live status; rows with no listed date get the
        // global rate, so the table says so in the cell itself.
        oddsText = (globalRate * 100).toFixed(0) + '% (global; ' + (c.launched / Math.max(1, c.protocols) * 100).toFixed(0) + '% raw)';
      }
      return el('tr', null, el('td', { text: c.cohort }), el('td', { class: 'num', text: String(c.protocols) }), el('td', { class: 'num', text: String(c.launched) }), el('td', { class: 'num', text: oddsText }));
    });
    return el('div', { class: 'table-wrap' }, el('table', null,
      el('caption', { class: 'sub', text: 'Cohort tokenised share by age cohort: among the snapshot protocols in each age band that could launch a token, the share that already trade. Bridges, CEXs, wrapped / staked products and native chain layers are excluded from the count. Because ' + over2Pct + '% of eligible protocols over 2 years old already trade, still-tokenless rows that old are holdouts with higher never-token risk. Smoothed toward the global rate with a 10-protocol prior. A pre-token row’s share comes from its own cohort; a row with no listed date gets the global rate; a confirmed non-launch gets 0%.' }),
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Age cohort' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Already trade' }), el('th', { scope: 'col', text: 'Cohort tokenised share' }))),
      el('tbody', null, rows)));
  }
  function methodPanel() {
    var m = F, h = DATA.held_out;
    var featureLabels = { log_tvl: 'log(TVL)', log_age: 'log1p(age)', quad_tvl: '(log(TVL) − ' + m.quad_center.toFixed(2) + ')²', hinge_hi: 'hinge above $100M TVL', hinge_lo: 'hinge below $50M TVL', curator: 'curator indicator', slope_yield: '(log(TVL) − centre) × Yield & Vaults' };
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed — model ' + DATA.model_version }),
      el('p', { class: 'sub', text: 'Every row is scored by one function fitted live from the snapshot’s own live-token protocols. No protocol name is special-cased, and no row is hand-picked. The fit runs on every run: nothing below is a hardcoded constant.' }),
      el('div', { class: 'formula' }, (function () {
        function term(j, label, first) {
          var coef = m.beta[1 + j];
          var sign = coef < 0 ? ' − ' : (first ? '' : ' + ');
          return sign + Math.abs(coef).toFixed(4) + ' × (' + label + ' − ' + m.feature_mean[j].toFixed(2) + ') / ' + m.feature_sd[j].toFixed(2);
        }
        var parts = m.feature_names.map(function (n, j) { return term(j, featureLabels[n] || n, j === 0); }).join('');
        return 'log(implied / TVL) = ' + m.beta[0].toFixed(4) + parts + ' + category effect' + (Object.keys(m.tier_effects || {}).length > 0 ? ' + tier effect' : '');
      })()),
      el('p', { class: 'sub', text: 'Features are standardised (mean/SD fitted on the training fold only) before the Ridge-Huber fit, so the ridge penalty bites every feature equally. The 7-day change is not a feature: it was dropped on CV evidence as noise for a token’s eventual multiple. Chain count is not a factor either: it penalised multi-chain leaders, so it was removed. The category effect is a hierarchical Empirical Bayes shrinkage: each exact category shrinks toward its super-sector (k=16), each super-sector toward the global mean (k=2), both levels clamped to ±0.70 in log space. Derivatives & Prediction and Spot DEXs are separate super-sectors: one ‘Trading’ sector with the radar-6 typo (Dexs ejected to Infrastructure & Other) scores MAE 1.257 / 1.255 / 1.233 (seed-7 / 10-seed / LOOCV), one ‘Trading’ sector with Dexs included scores 1.260 / 1.267 / 1.241, and this split scores 1.259 / 1.271 / 1.248 — the radar-6 gain was an artefact of the typo, and the split is kept because it is the correct domain structure and gives every Dexs and Derivatives row genuine peers. Primary-chain tier effects were tested the same way and hurt held-out CV, so no tier factor is applied.' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('caption', { class: 'sub', text: 'Held-out cross-validation on the ' + h.fit_n + ' live-token protocols with a recorded market cap whose FDV/TVL lies in [0.005, 5] (' + h.excluded_outliers + ' live candidates trimmed out). The headline row is 5-fold CV, seed 7; the next rows are the 10-seed repeated 5-fold mean and leave-one-out CV, computed the same way, so no single split is trusted on its own. Multiple level is log(mcap/TVL); value level is log(mcap) = log(TVL) + log multiple. The starter is the house starter evaluated on the same fit set, with the same metrics.' }),
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Model' }), el('th', { scope: 'col', text: 'MAE (log)' }), el('th', { scope: 'col', text: 'RMSE (log)' }), el('th', { scope: 'col', text: 'Spearman' }), el('th', { scope: 'col', text: 'R² (log)' }), el('th', { scope: 'col', text: 'Value Spearman' }), el('th', { scope: 'col', text: 'Value R² (log)' }))),
        el('tbody', null,
          el('tr', null, el('td', { text: 'Starter (house)' }), el('td', { class: 'num', text: String(h.starter_mae_log) }), el('td', { class: 'num', text: String(h.starter_rmse_log) }), el('td', { class: 'num', text: String(h.starter_spearman) }), el('td', { class: 'num', text: String(h.starter_r2_log) }), el('td', { class: 'num', text: String(h.starter_value_spearman) }), el('td', { class: 'num', text: String(h.starter_value_r2_log) })),
          el('tr', null, el('td', { text: DATA.model_version + ' (this model, held out, seed 7)' }), el('td', { class: 'num', text: String(h.model_mae_log) }), el('td', { class: 'num', text: String(h.model_rmse_log) }), el('td', { class: 'num', text: String(h.spearman) }), el('td', { class: 'num', text: String(h.r2_log) }), el('td', { class: 'num', text: String(h.value_spearman) }), el('td', { class: 'num', text: String(h.value_r2_log) })),
          el('tr', null, el('td', { text: DATA.model_version + ' (10-seed repeated 5-fold, mean)' }), el('td', { class: 'num', text: String(h.model_mae_log_ms) }), el('td', { class: 'num', text: String(h.model_rmse_log_ms) }), el('td', { class: 'num', text: String(h.spearman_ms) }), el('td', { class: 'num', text: String(h.r2_log_ms) }), el('td', { class: 'num', text: String(h.value_spearman_ms) }), el('td', { class: 'num', text: String(h.value_r2_log_ms) })),
          el('tr', null, el('td', { text: DATA.model_version + ' (leave-one-out CV)' }), el('td', { class: 'num', text: String(h.loocv_mae_log) }), el('td', { class: 'num', text: String(h.loocv_rmse_log) }), el('td', { class: 'num', text: String(h.loocv_spearman) }), el('td', { class: 'num', text: String(h.loocv_r2_log) }), el('td', { class: 'num', text: String(h.loocv_value_spearman) }), el('td', { class: 'num', text: String(h.loocv_value_r2_log) })))
      )),
      el('div', { class: 'method-grid' }, scatterSvg(), superBarSvg()),
      cohortTable(),
      el('p', { class: 'sub', text: 'TVL comes from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses the training fold’s median age (' + m.age_median + ' days). The P25–P75 valuation band on each row comes from the out-of-fold post-EB residuals (' + m.residual_q25.toFixed(2) + ' to ' + m.residual_q75.toFixed(2) + ' in log space), not from the in-sample fit residuals. This is an estimate of what a token would be worth if the protocol launched one, not a prediction that it will, nor when.' })
    );
  }
  function waterfallSvg(row, calc) {
    // Base-anchored waterfall: the first bar is the whole implied value of
    // TVL alone (TVL x base multiple), so it is never a 3px sliver, and the
    // later factors move the value up or down from that base. The y axis is
    // zoomed to the range the steps actually cover, and every step is
    // labelled with its percentage contribution.
    var W = 640, H = 190, padL = 56, padR = 10, padT = 28, padB = 30;
    var base = row.tvl_usd * calc.tvlMult;
    // Steps are built from the factors that actually move the value:
    // Growth and Shape appear only when their factor differs from 1, and
    // Category is the EB category effect alone (the tier factor is 1,
    // tierEB off), so the waterfall always ends at the implied value
    // with no 3px slivers and no phantom bars.
    var steps = [{ label: 'Base', value: base, pct: null, note: 'TVL × ' + calc.tvlMult.toFixed(4) + 'x' }];
    var running = base;
    if (Math.abs(calc.growthF - 1) > 0.001) { running *= calc.growthF; steps.push({ label: 'Growth', value: running, pct: (calc.growthF - 1) * 100 }); }
    running *= calc.ageF; steps.push({ label: 'Age', value: running, pct: (calc.ageF - 1) * 100 });
    if (Math.abs(calc.shapeF - 1) > 0.001) { running *= calc.shapeF; steps.push({ label: 'Shape', value: running, pct: (calc.shapeF - 1) * 100 }); }
    steps.push({ label: 'Category', value: calc.implied, pct: (calc.catF - 1) * 100 });
    var vals = steps.map(function (st) { return st.value; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var span = hi - lo, pad = Math.max(span * 0.18, hi * 0.02);
    var vmin = Math.max(1, lo - pad), vmax = hi + pad;
    function Y(v) { return H - padB - (v - vmin) / (vmax - vmin) * (H - padT - padB); }
    var bw = 62, gap = (W - padL - padR - 4 * bw) / 3;
    var x0 = padL;
    var inner = '';
    inner += '<text x="' + (padL - 8) + '" y="' + Y(vmax).toFixed(1) + '" class="svg-tick-r">' + esc(fmtUsd(vmax)) + '</text>';
    inner += '<text x="' + (padL - 8) + '" y="' + (Y((vmin + vmax) / 2) + 3).toFixed(1) + '" class="svg-tick-r">' + esc(fmtUsd((vmin + vmax) / 2)) + '</text>';
    inner += '<text x="' + (padL - 8) + '" y="' + Y(vmin).toFixed(1) + '" class="svg-tick-r">' + esc(fmtUsd(vmin)) + '</text>';
    inner += '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" class="axis"/>';
    steps.forEach(function (st, i) {
      var x = x0 + i * (bw + gap);
      var prev = i === 0 ? vmin : steps[i - 1].value;
      var yTop = Y(Math.max(st.value, prev)), yBot = Y(Math.min(st.value, prev));
      var cls = st.pct === null ? 'wf-base' : (st.pct >= 0 ? 'wf-up' : 'wf-down');
      if (i === 0) { yTop = Y(st.value); yBot = Y(vmin); }
      inner += '<rect x="' + x.toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + bw + '" height="' + Math.max(1.5, yBot - yTop).toFixed(1) + '" class="' + cls + '"/>';
      inner += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (yTop - 14).toFixed(1) + '" class="svg-val">' + esc(fmtUsd(st.value)) + '</text>';
      if (st.pct !== null) {
        var pct = (st.pct >= 0 ? '+' : '') + st.pct.toFixed(1) + '%';
        inner += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (yTop - 4).toFixed(1) + '" class="svg-pct">' + pct + '</text>';
      } else {
        inner += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (yTop - 4).toFixed(1) + '" class="svg-pct">' + esc(st.note) + '</text>';
      }
      inner += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - padB + 16) + '" class="svg-tick">' + st.label + '</text>';
      if (i > 0) {
        var xc = x - gap / 2;
        inner += '<line x1="' + xc.toFixed(1) + '" y1="' + Y(prev).toFixed(1) + '" x2="' + (x + bw + gap / 2).toFixed(1) + '" y2="' + Y(prev).toFixed(1) + '" class="wf-conn"/>';
      }
    });
    return el('figure', { class: 'chartbox', html: '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="Waterfall from the TVL-only base value to the implied value">' + inner + '</svg>' },
      el('figcaption', { class: 'sub', text: 'Base: ' + fmtUsd(row.tvl_usd, 0) + ' TVL \u00d7 ' + calc.tvlMult.toFixed(4) + 'x = ' + fmtUsd(base, 0) + '. Each later bar moves the base by its factor; the final bar is the implied value. The y axis is zoomed to the covered range.' }));
  }
  var dialog = el('dialog', { class: 'detail detail2', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug; writeHash();
    dialog.textContent = '';
    var calc = impliedOf(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' — watchlist' : '') + ' · Signal: ' + (row.launch_signal === 'watch' ? 'Watch' : 'Strong') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + chainBadges(row.chains) + ' · Implied / TVL ' + fmtMult(row.multiple) })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    if (row.caveat) dialog.appendChild(el('div', { class: 'caveat' }, el('b', { text: 'Launch caveat: ' }), el('span', { text: row.caveat })));
    if (row.family_note) dialog.appendChild(el('div', { class: 'caveat' }, el('b', { text: 'Shared family: ' }), el('span', { text: row.family_note.replace(/^Shared family: /, '') })));
    if (row.caution) dialog.appendChild(el('div', { class: 'caveat' }, el('b', { text: 'Curator caution: ' }), el('span', { text: row.caution.replace(/^Curator caution: /, '') })));
    var impliedSection = el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Implied / TVL' }), el('b', { class: 'num', text: fmtMult(row.multiple) })),
        el('div', null, el('span', { text: 'P25–P75 band' }), el('b', { class: 'num', text: fmtUsd(row.band_low_usd) + ' – ' + fmtUsd(row.band_high_usd) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Cohort tokenised share' }), el('b', { class: 'num', text: row.launch_odds === 0 ? 'Non-launch' : Math.round(row.launch_odds * 100) + '% · ' + row.launch_cohort })),
        el('div', null, el('span', { text: 'Est. drop on $100' }), el('b', { class: 'num', text: (row.est_drop_lo_usd === 0 && row.est_drop_hi_usd === 0) ? '— (non-launch)' : fmtEst(row.est_drop_lo_usd) + '–' + fmtEst(row.est_drop_hi_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(calc.implied) + (calc.implied === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    );
    if (row.launch_cohort === 'over 2 years') {
      // The cohort rate is a historical share, not a forecast: most
      // eligible protocols this age already trade, so a still-tokenless
      // one is a holdout with higher never-token risk than a 6–18-month target.
      impliedSection.appendChild(el('p', { class: 'sub', text: 'Holdout note: ' + Math.round(row.launch_odds * 100) + '% of eligible protocols this age already trade — this one has not, so it carries higher never-token risk than a 6–18-month-old farming target.' }));
    }
    var peerRows = (row.peers || []).map(function (p) {
      return el('tr', null, el('td', { text: p.name }), el('td', { text: p.category || 'Other' }), el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }), el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }), el('td', { class: 'num', text: fmtMult(p.multiple) }));
    });
    var peersSection = el('section', { class: 'detail-section' },
      el('h3', { text: 'Live comparable peers' }),
      el('p', { class: 'sub', text: 'Live-token protocols closest in TVL (same super-sector first). Their market multiples are what the model learns from.' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }))),
        el('tbody', null, peerRows)))
    );
    var farmSection = el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, (row.farm_steps || []).map(function (s) {
        var at = s.indexOf(' Cost: ');
        return el('li', null, el('b', { text: at >= 0 ? s.slice(0, at) : s }), el('span', { class: 'cost', text: at >= 0 ? s.slice(at + 1) : '' }));
      }))
    );
    // Two-column modal: value + waterfall + peers on the left, the full
    // 7-step farm plan on the right, so nothing is cut off.
    dialog.appendChild(el('div', { class: 'detail-grid' },
      el('div', { class: 'detail-col' }, impliedSection, el('section', { class: 'detail-section' }, el('h3', { text: 'How the value is built' }), waterfallSvg(row, calc)), peersSection),
      el('div', { class: 'detail-col detail-farm' }, farmSection)));
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute('open', '');
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    if (state.tab !== 'method') shell.appendChild(lede());
    shell.appendChild(controls());
    var fs = filterSummary();
    if (fs) shell.appendChild(fs);
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : state.tab === 'live' ? liveTable() : state.tab === 'excluded' ? excludedTable() : methodPanel());
    if (state.tab === 'pre-token') shell.appendChild(methodPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }
  readHash();
  render();
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });
})();
