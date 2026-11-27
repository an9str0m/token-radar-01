// Token Launch Radar — the page. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the board, a detail view per protocol and the filters. No network, no framework:
// every byte it shows was computed by the entry program from the sealed snapshot.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var main = document.getElementById('board');
  if (!DATA || !main) return;

  var state = { q: '', cat: '', chain: '', watch: false, sort: 'rank', dir: 1 };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(usd) {
    if (usd >= 1e9) return '$' + (usd / 1e9).toFixed(2) + 'B';
    if (usd >= 1e6) return '$' + (usd / 1e6).toFixed(1) + 'M';
    if (usd >= 1e3) return '$' + (usd / 1e3).toFixed(0) + 'K';
    return '$' + usd;
  }
  function pct(v) {
    if (v === null || v === undefined) return '<span class="down" style="color:var(--faint)">n/a</span>';
    var cls = v >= 0 ? 'up' : 'down';
    return '<span class="' + cls + '">' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }
  function bySlug(slug) {
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) return DATA.rows[i];
    return null;
  }
  function distinct(key) {
    var seen = {}, out = [];
    DATA.rows.forEach(function (r) {
      var vals = key === 'chains' ? r.chains : [r.category];
      vals.forEach(function (v) { if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
    });
    return out.sort();
  }

  function header() {
    return (
      '<header class="masthead"><p class="eyebrow">Token Launch Radar &middot; snapshot of ' + esc(DATA.as_of) + '</p>' +
      '<h1>Which pre-token protocol is worth farming next?</h1>' +
      '<p class="lede">Every protocol in the sealed DefiLlama snapshot that records no token, ranked by the ' +
      'launch value this board\'s model implies for it, each with the steps to farm it. The snapshot records ' +
      'that these protocols have no token listed; it does not prove none exists.</p>' +
      '<div class="stats">' +
      '<div class="stat"><b>' + DATA.protocol_count + '</b><span>protocols scanned</span></div>' +
      '<div class="stat"><b>' + DATA.pre_token_count + '</b><span>record no token</span></div>' +
      '<div class="stat"><b>' + DATA.rows.length + '</b><span>ranked on the board</span></div>' +
      '<div class="stat"><b>' + DATA.watchlist_count + '</b><span>on the house watchlist</span></div>' +
      '<div class="stat"><b>' + money(DATA.rows[0].implied_value_usd) + '</b><span>top implied launch</span></div>' +
      '<div class="stat"><b>' + esc(DATA.rows[0].name) + '</b><span>rank 1</span></div>' +
      '</div></header>'
    );
  }

  function method() {
    var top = DATA.rows[0];
    return (
      '<section class="method"><h2>How the value is built</h2>' +
      '<p>Implied value = <code>TVL &times; peer multiple &times; momentum &times; persistence</code>: the market cap ' +
      'the snapshot\'s own figures imply for a launch, adjusted by two stated ranking assumptions. The peer multiple is ' +
      'the median market-cap/TVL of the snapshot\'s priced tokened protocols in the same category, winsorised at 3&times; ' +
      'and blended toward the all-category median of ' + DATA.global_multiple + ' by peer count &mdash; no names are hardcoded, ' +
      'and tokened protocols are never ranked. Momentum leans on the seven-day TVL change (a 20% rise earns 5%, capped ' +
      'at &plusmn;10%); persistence adds 2% per year tracked with no token, capped at 10% &mdash; a proxy for staying ' +
      'power, not a claim that a launch is near. The board ranks every protocol that records no token and is not, under ' +
      'the snapshot\'s own watchlist definition, a wrapped, staked or bridged product of a token that trades, an exchange ' +
      'product or a later version of one: the $50M floor is the only part of that definition the radar drops, so ' +
      DATA.rows.length + ' of the ' + DATA.pre_token_count + ' tokenless records are ranked.</p>' +
      '<p class="worked">Worked example, rank 1: ' + esc(top.name) + ' &mdash; TVL ' + money(top.tvl_usd) + ' &times; multiple ' +
      top.multiple + ' (from ' + top.peers + ' priced peers) &times; momentum ' + top.momentum + ' &times; persistence ' +
      top.maturity + ' = <b>' + money(top.implied_value_usd) + '</b>.</p></section>'
    );
  }

  function controls() {
    var cats = distinct('category').map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var chains = distinct('chains').map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    return (
      '<div class="controls">' +
      '<div class="field"><label for="q">Search</label><input type="search" id="q" placeholder="Name or slug" value="' + esc(state.q) + '"></div>' +
      '<div class="field"><label for="cat">Category</label><select id="cat"><option value="">All categories</option>' + cats + '</select></div>' +
      '<div class="field"><label for="chain">Chain</label><select id="chain"><option value="">All chains</option>' + chains + '</select></div>' +
      '<div class="field check"><input type="checkbox" id="watch"' + (state.watch ? ' checked' : '') + '><label for="watch">Watchlist only</label></div>' +
      '<div class="count" id="count"></div></div>'
    );
  }

  function filtered() {
    var rows = DATA.rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = state.sort, dir = state.dir;
    rows.sort(function (a, b) {
      var x = a[key], y = b[key];
      if (key === 'name') return dir * String(x).localeCompare(String(y));
      if (x === null) return 1;
      if (y === null) return -1;
      return dir * (x - y);
    });
    return rows;
  }

  function th(label, key, cls) {
    var arrow = state.sort === key ? (state.dir === 1 ? ' &#9650;' : ' &#9660;') : '';
    return '<th class="sortable ' + (cls || '') + '" data-sort="' + key + '">' + label + arrow + '</th>';
  }

  function boardView() {
    var rows = filtered();
    var body = rows.map(function (r) {
      return (
        '<tr data-slug="' + esc(r.slug) + '"><td class="rank">' + r.rank + '</td>' +
        '<td class="name">' + esc(r.name) + (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') +
        '<span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td class="cat">' + esc(r.category || 'Uncategorised') + '</td>' +
        '<td class="chains">' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num val">' + money(r.implied_value_usd) + '</td></tr>'
      );
    }).join('');
    main.innerHTML =
      header() + method() + controls() +
      '<table><thead><tr>' + th('Rank', 'rank') + th('Protocol', 'name') + '<th>Category</th><th class="chains">Chains</th>' +
      th('TVL', 'tvl_usd', 'num') + th('7d', 'change_7d', 'num') + th('Implied value', 'implied_value_usd', 'num') +
      '</tr></thead><tbody>' + (body || '<tr><td colspan="7" class="empty">No protocol matches these filters.</td></tr>') + '</tbody></table>' +
      '<p class="foot">Implied values are this board\'s own claims, computed from the snapshot\'s figures alone; ' +
      'they are not prices, promises or make.fun\'s view. A protocol that records no token may still have one its ' +
      'record does not carry. Farm plans are starting points: check the protocol\'s own pages before committing funds.</p>';
    main.setAttribute('aria-busy', 'false');
    document.getElementById('count').textContent = rows.length + ' of ' + DATA.rows.length + ' protocols';
    wire();
    window.scrollTo(0, 0);
  }

  function detailView(r) {
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    main.innerHTML =
      header() +
      '<a class="back" href="#">&larr; Back to the board</a>' +
      '<div class="detail-head"><h2>' + esc(r.name) + (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') + '</h2>' +
      '<div class="big"><small>implied launch value &middot; rank ' + r.rank + ' of ' + DATA.rows.length + '</small>' + money(r.implied_value_usd) + '</div></div>' +
      '<div class="grid">' +
      '<section class="card"><h3>The snapshot record</h3><dl>' +
      '<dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd>' +
      '<dt>TVL change, 7d</dt><dd>' + (r.change_7d === null ? 'not reported' : r.change_7d.toFixed(1) + '%') + '</dd>' +
      '<dt>Category</dt><dd>' + esc(r.category || 'Uncategorised') + '</dd>' +
      '<dt>Chains</dt><dd>' + esc(r.chains.join(', ') || 'none named') + '</dd>' +
      '<dt>Tracked since</dt><dd>' + esc(r.listed_at || 'not reported') + '</dd>' +
      '<dt>Token recorded</dt><dd>none in this snapshot</dd></dl>' +
      '<p>One of ' + DATA.pre_token_count + ' protocols in the snapshot that record no token' +
      (r.watchlist ? ', and one of the ' + DATA.watchlist_count + ' on the house watchlist (TVL at or above ' + money(DATA.floor_usd) + ', not a wrapped or staked product).' : ', below the house watchlist floor of ' + money(DATA.floor_usd) + ' &mdash; the radar covers it anyway, because early is the point.') + '</p></section>' +
      '<section class="card"><h3>How its value is built</h3><dl>' +
      '<dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd>' +
      '<dt>Peer multiple</dt><dd>&times; ' + r.multiple + '</dd>' +
      '<dt>Priced peers used</dt><dd>' + r.peers + '</dd>' +
      '<dt>Base value</dt><dd>' + money(r.base_value_usd) + '</dd>' +
      '<dt>Momentum (7d)</dt><dd>&times; ' + r.momentum + '</dd>' +
      '<dt>Persistence</dt><dd>&times; ' + r.maturity + '</dd>' +
      '<dt>Implied value</dt><dd>' + money(r.implied_value_usd) + '</dd></dl>' +
      '<p>The multiple is the median market-cap/TVL of priced tokened ' + esc(r.category || 'protocols') +
      ' peers in the same snapshot, winsorised and blended toward the all-category median by peer count. ' +
      'Snapshot context, not a launch probability: ' + r.category_tokened + ' of the ' + r.category_total +
      ' protocols in this category record a token.</p></section>' +
      '</div>' +
      '<section class="card" style="margin-top:14px"><h3>Farm plan</h3><ol class="steps">' + steps + '</ol></section>' +
      '<p class="foot">Costs and times are the plan\'s own estimates for a small wallet, in USD. Do them in order; ' +
      'stop if the protocol\'s own pages contradict a step.</p>';
    main.setAttribute('aria-busy', 'false');
    var back = main.querySelector('.back');
    back.addEventListener('click', function (e) {
      e.preventDefault();
      history.replaceState(null, '', window.location.pathname + window.location.search);
      boardView();
    });
    window.scrollTo(0, 0);
  }

  function wire() {
    var q = document.getElementById('q');
    q.addEventListener('input', function () { state.q = q.value; refreshTable(); });
    var cat = document.getElementById('cat');
    cat.addEventListener('change', function () { state.cat = cat.value; refreshTable(); });
    var chain = document.getElementById('chain');
    chain.addEventListener('change', function () { state.chain = chain.value; refreshTable(); });
    var watch = document.getElementById('watch');
    watch.addEventListener('change', function () { state.watch = watch.checked; refreshTable(); });
    main.querySelectorAll('th.sortable').forEach(function (el) {
      el.addEventListener('click', function () {
        var key = el.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; if (key === 'rank') state.dir = 1; }
        boardView();
      });
    });
    main.querySelectorAll('tbody tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        var r = bySlug(tr.getAttribute('data-slug'));
        if (r) { history.replaceState(null, '', '#' + r.slug); detailView(r); }
      });
    });
  }

  function refreshTable() {
    var active = document.activeElement;
    var id = active && active.id;
    var val = active && active.value;
    boardView();
    if (id) {
      var el = document.getElementById(id);
      if (el) { el.focus(); if (id === 'q') { el.value = val; el.setSelectionRange(val.length, val.length); } }
    }
  }

  // Route: #<slug> opens that protocol, #watch=1 / #cat=<name> opens a filtered board.
  function route() {
    var hash = window.location.hash.replace(/^#/, '');
    if (hash) {
      var r = bySlug(hash);
      if (r) { detailView(r); return; }
      hash.split('&').forEach(function (pair) {
        var kv = pair.split('=');
        if (kv[0] === 'watch') state.watch = kv[1] === '1';
        if (kv[0] === 'cat') state.cat = decodeURIComponent(kv[1] || '');
        if (kv[0] === 'chain') state.chain = decodeURIComponent(kv[1] || '');
      });
    }
    boardView();
  }
  window.addEventListener('hashchange', route);
  route();
})();
