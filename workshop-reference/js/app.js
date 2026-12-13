/*
 * Workshop Reference: views, sidebar, search, print and copy.
 *
 * The page shows one view at a time:
 *   #home            overview with a card for every section
 *   #<section-id>    one reference section (e.g. #tap-drills)
 *   #<table-id>      the section holding that table, scrolled to it (e.g. #tap-unc)
 * Typing in the search box shows a results view; picking a result opens the
 * section and highlights the matching row.
 */
{
  const WR = window.WR;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Normalise text for searching: lower case, × → x, "M8 × 1.25" → "m8x1.25", drop inch marks
  const norm = s => String(s).toLowerCase().replace(/×/g, 'x').replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .replace(/[″"]/g, '').replace(/\s+/g, ' ');
  const isNum = c => typeof c === 'string' && /^[\s\d.,–\-−+/#≈≤≥°%:|]+$/.test(c) && /\d/.test(c);
  const SITE = 'Workshop Reference';
  const S = WR.sections;

  /* ---------- rendering ---------- */
  const tables = {};
  const cellHTML = c => {
    if (Array.isArray(c)) return `${esc(c[0])}<small>${esc(c[1])}</small>`;
    if (c && typeof c === 'object') return `<i class="sw" style="background:${esc(c.sw)}"></i>${esc(c.t)}`;
    return esc(c);
  };
  const cellText = c => (Array.isArray(c) ? c.join(' ') : c && typeof c === 'object' ? c.t : String(c));
  const numCell = c => isNum(Array.isArray(c) ? c[0] : c);
  const acts = (extra = '') => `<span class="acts">${extra}<button type="button" class="btn sm" data-act="print">Print</button></span>`;

  function blockHTML(b, sec) {
    switch (b.t) {
      case 'p': return `<p class="blk" data-kind="p">${b.html}</p>`;
      case 'note': return `<p class="blk callout" data-kind="note">${b.html}</p>`;
      case 'list': return `<div class="blk" data-kind="list" id="${sec.id}-${b.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"><h3>${esc(b.title)}</h3><ul>${b.items.map(i => `<li>${i}</li>`).join('')}</ul></div>`;
      case 'code': return `<figure class="blk code" data-kind="code" id="${sec.id}-code"><figcaption><h3>${esc(b.title)}</h3>${acts('<button type="button" class="btn sm" data-act="copycode">Copy</button>')}</figcaption><pre><code>${esc(b.code)}</code></pre></figure>`;
      case 'calc': {
        const c = WR.calcs[b.name];
        return `<div class="blk calc" data-kind="calc" data-calc="${b.name}" id="calc-${b.name}"><h3>${esc(c.title)}</h3>${c.html}</div>`;
      }
      case 'table': {
        tables[b.id] = b;
        const head = b.cols.map(c => `<th scope="col">${esc(c)}</th>`).join('');
        const body = b.rows.map(r => `<tr>${r.map((c, i) => `<td data-l="${esc(b.cols[i])}"${numCell(c) ? ' class="n"' : ''}>${cellHTML(c)}</td>`).join('')}</tr>`).join('');
        return `<figure class="blk tbl" data-kind="table" id="${b.id}">
          <figcaption><h3>${esc(b.title)}</h3>${acts('<button type="button" class="btn sm" data-act="copy">Copy CSV</button>')}</figcaption>
          <div class="tw"><table class="${b.stack ? 'stack' : ''}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
          ${b.note ? `<p class="note">${b.note}</p>` : ''}</figure>`;
      }
    }
    return '';
  }
  const blockTitle = b => (b.t === 'calc' ? WR.calcs[b.name].title : b.title);
  const blockId = (b, sec) => (b.t === 'table' ? b.id : b.t === 'calc' ? 'calc-' + b.name : b.t === 'code' ? sec.id + '-code'
    : b.t === 'list' ? `${sec.id}-${b.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : null);

  const host = $('#sections');
  host.innerHTML = S.map((s, i) => {
    const prev = S[i - 1], next = S[i + 1];
    const jumps = s.blocks.filter(b => blockId(b, s) && blockTitle(b)).map(b => `<a href="#${blockId(b, s)}">${esc(blockTitle(b))}</a>`);
    return `
    <section class="sec view" id="${s.id}" data-title="${esc(s.title)}" aria-labelledby="h-${s.id}" hidden>
      <header class="sec-h">
        <div><p class="crumb"><a href="#home">Home</a> / Section ${i + 1} of ${S.length}</p><h2 id="h-${s.id}">${esc(s.title)}</h2></div>
        <button type="button" class="btn" data-act="print-sec">Print section</button>
      </header>
      <p class="lede">${s.summary}</p>
      ${jumps.length > 2 ? `<nav class="jump" aria-label="On this page">${jumps.join('')}</nav>` : ''}
      ${s.blocks.map(b => blockHTML(b, s)).join('')}
      <nav class="pager" aria-label="Previous and next section">
        ${prev ? `<a href="#${prev.id}" class="prev"><small>Previous</small>${esc(prev.title)}</a>` : '<span></span>'}
        ${next ? `<a href="#${next.id}" class="next"><small>Next</small>${esc(next.title)}</a>` : ''}
      </nav>
    </section>`;
  }).join('');

  for (const el of $$('[data-calc]')) {
    try { WR.calcs[el.dataset.calc].init(el); }
    catch (e) { console.error('Calculator failed:', el.dataset.calc, e); }
  }

  /* ---------- sidebar ---------- */
  const toc = $('#toc');
  toc.innerHTML = `<a class="home-link" href="#home" data-view="home">Home</a><p class="toc-h">Sections</p><ol>${
    S.map(s => `<li><a href="#${s.id}" data-view="${s.id}">${esc(s.title)}</a></li>`).join('')}</ol>`;
  $('#cards').innerHTML = S.map(s => `<a href="#${s.id}"><b>${esc(s.title)}</b><span>${s.summary}</span></a>`).join('');

  const menuBtn = $('#menuBtn');
  const desktop = matchMedia('(min-width: 960px)');
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
  const syncMenu = () => menuBtn.setAttribute('aria-expanded', String(desktop.matches
    ? !document.body.classList.contains('nav-collapsed') : document.body.classList.contains('nav-open')));
  if (store.get('wr-nav-collapsed') === '1') document.body.classList.add('nav-collapsed');
  menuBtn.addEventListener('click', () => {
    if (desktop.matches) {
      const c = document.body.classList.toggle('nav-collapsed');
      store.set('wr-nav-collapsed', c ? '1' : '0');
    } else {
      document.body.classList.toggle('nav-open');
    }
    syncMenu();
  });
  const closeMobileNav = () => { document.body.classList.remove('nav-open'); syncMenu(); };
  $('#scrim').addEventListener('click', closeMobileNav);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('nav-open')) closeMobileNav(); });
  desktop.addEventListener('change', () => { document.body.classList.remove('nav-open'); syncMenu(); });
  syncMenu();

  /* ---------- views and routing ---------- */
  const q = $('#q');
  const views = $$('.view');
  let pendingRow = null; // { table, row } to highlight after navigating from a search result

  function showView(id) {
    views.forEach(v => { v.hidden = v.id !== id; });
    $$('a[data-view]', toc).forEach(a => {
      const on = a.dataset.view === id;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const v = document.getElementById(id);
    document.title = id === 'home' ? SITE : id === 'results' ? `Search · ${SITE}` : `${v.dataset.title} · ${SITE}`;
  }

  function route() {
    const hash = decodeURIComponent(location.hash.slice(1));
    let view = 'home', target = null;
    const el = hash && document.getElementById(hash);
    if (el && el.classList.contains('sec')) view = hash;
    else if (el && el.closest('.sec')) { view = el.closest('.sec').id; target = el; }
    if (q.value) { q.value = ''; updateClear(); }
    showView(view);
    closeMobileNav();
    if (pendingRow) {
      const tr = $$('tbody tr', document.getElementById(pendingRow.table))[pendingRow.row];
      pendingRow = null;
      if (tr) { tr.scrollIntoView({ block: 'center' }); flash(tr); return; }
    }
    if (target) { target.scrollIntoView(); flash(target); }
    else window.scrollTo(0, 0);
    // Move focus to the heading for keyboard and screen-reader users, without scrolling
    const h = $('h2', document.getElementById(view)) || $('h1', document.getElementById(view));
    if (h && document.activeElement !== q) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
  function flash(el) {
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }
  window.addEventListener('hashchange', route);

  // In-page jump links ("On this page") stay within the current view
  host.addEventListener('click', e => {
    const a = e.target.closest('.jump a');
    if (!a) return;
    e.preventDefault();
    const t = document.getElementById(a.getAttribute('href').slice(1));
    if (t) { t.scrollIntoView({ behavior: 'smooth' }); flash(t); }
  });

  /* ---------- search ---------- */
  const index = S.map(s => {
    const el = document.getElementById(s.id);
    return {
      s,
      ctx: norm([s.title, s.summary.replace(/<[^>]+>/g, ''), s.keywords || ''].join(' ')),
      blocks: $$('.blk', el).map(b => {
        const isTable = b.dataset.kind === 'table';
        const h3 = $('h3', b);
        return {
          id: b.id || s.id, isTable, title: h3 ? h3.textContent : '',
          head: norm(isTable ? h3.textContent + ' ' + $('thead', b).textContent : b.textContent),
          rows: isTable ? $$('tbody tr', b).map(tr => {
            const cells = [...tr.cells].map(td => [...td.childNodes].map(n => n.textContent).join(' ').trim());
            return { cells, text: norm(cells.join(' | ')) };
          }) : []
        };
      })
    };
  });

  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Numbers match whole: "M8" does not match "M80", "1/4" does not match "11/4"
  const tests = query => norm(query).trim().split(' ').filter(Boolean).map(t =>
    new RegExp((/^\d/.test(t) ? '(?:^|[^\\d./])' : '') + reEsc(t) + (/\d$/.test(t) ? '(?![.]?\\d)' : '')));
  const all = (ts, s) => ts.every(r => r.test(s));
  const ROWS_PER_TABLE = 6;

  function findHits(ts) {
    const out = [];
    for (const X of index) {
      const parts = [];
      for (const B of X.blocks) {
        if (B.isTable) {
          if (all(ts, B.head)) { parts.push({ kind: 'table', B }); continue; }
          const rows = [];
          B.rows.forEach((r, i) => { if (all(ts, B.head + ' ' + r.text)) rows.push(i); });
          if (rows.length) parts.push({ kind: 'rows', B, rows });
        } else if (B.title && all(ts, B.head)) parts.push({ kind: 'block', B });
      }
      if (parts.length || all(ts, X.ctx)) out.push({ X, parts, secHit: all(ts, X.ctx) });
    }
    // Sections whose own contents matched come first
    return out.sort((a, b) => (b.parts.length > 0) - (a.parts.length > 0));
  }

  const resultList = $('#resultList'), status = $('#status'), none = $('#noResults');
  let lastView = 'home';
  function renderResults() {
    const ts = tests(q.value);
    updateClear();
    if (!ts.length) { // back to wherever the user was
      if (!document.getElementById('results').hidden) showView(lastView);
      return;
    }
    const current = views.find(v => !v.hidden);
    if (current && current.id !== 'results') lastView = current.id;
    showView('results');
    const hits = findHits(ts);
    let rowCount = 0;
    resultList.innerHTML = hits.map(({ X, parts }) => {
      const items = parts.map(p => {
        if (p.kind === 'rows') {
          rowCount += p.rows.length;
          const shown = p.rows.slice(0, ROWS_PER_TABLE).map(i =>
            `<li><button type="button" class="hit" data-table="${p.B.id}" data-row="${i}"><b>${esc(p.B.rows[i].cells[0])}</b><span>${esc(p.B.rows[i].cells.slice(1).join(' · '))}</span></button></li>`).join('');
          const more = p.rows.length > ROWS_PER_TABLE ? `<li><a class="more" href="#${p.B.id}">${p.rows.length - ROWS_PER_TABLE} more in this table</a></li>` : '';
          return `<div class="rgroup"><a class="rtitle" href="#${p.B.id}">${esc(p.B.title)}</a><ul>${shown}${more}</ul></div>`;
        }
        const what = p.kind === 'table' ? `Whole table · ${p.B.rows.length} rows` : 'Calculator or notes';
        return `<div class="rgroup"><a class="rtitle" href="#${p.B.id}">${esc(p.B.title)} <small>${what}</small></a></div>`;
      }).join('');
      return `<article class="rsec"><h3><a href="#${X.s.id}">${esc(X.s.title)}</a></h3>${items || '<p class="hint">This section matches by topic.</p>'}</article>`;
    }).join('');
    status.textContent = hits.length
      ? `${hits.length} section${hits.length > 1 ? 's' : ''}${rowCount ? ` · ${rowCount} matching row${rowCount > 1 ? 's' : ''}` : ''} for “${q.value.trim()}”. Press Enter to open the first.`
      : '';
    none.hidden = hits.length > 0;
  }
  function updateClear() { $('#qClear').hidden = !q.value; }

  resultList.addEventListener('click', e => {
    const b = e.target.closest('.hit');
    if (!b) return;
    pendingRow = { table: b.dataset.table, row: +b.dataset.row };
    go(b.dataset.table);
  });
  // Navigate even when the hash is already the target (hashchange would not fire)
  function go(id) { if (location.hash === '#' + id) route(); else location.hash = id; }
  resultList.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (a && location.hash === a.getAttribute('href')) { e.preventDefault(); route(); }
  });

  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(renderResults, 120); });
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault(); renderResults();
      const first = $('.hit, .rtitle, .rsec h3 a', resultList);
      if (first) first.click();
    }
    if (e.key === 'Escape') { q.value = ''; renderResults(); }
  });
  $('#qClear').addEventListener('click', () => { q.value = ''; renderResults(); q.focus(); });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); }
  });
  $$('[data-q]').forEach(b => b.addEventListener('click', () => { q.value = b.dataset.q; renderResults(); q.focus(); }));

  /* ---------- copy, print ---------- */
  const toastEl = $('#toast');
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }
  async function copyText(text, what) {
    try { await navigator.clipboard.writeText(text); toast(`${what} copied`); return; } catch (e) { /* fall back */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    toast(ok ? `${what} copied` : 'Copy is blocked here: select the table and copy by hand');
  }
  const csv = b => [b.cols, ...b.rows].map(r => r.map(c => {
    const v = cellText(c); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }).join(',')).join('\n');

  const printArea = $('#print-area');
  function printEl(el, title) {
    const clone = el.cloneNode(true);
    clone.hidden = false;
    $$('button, .acts, .calc, .jump, .pager, .crumb', clone).forEach(n => n.remove());
    $$('[id]', clone).forEach(n => n.removeAttribute('id'));
    printArea.innerHTML = `<h1>${esc(title)}</h1>`;
    printArea.appendChild(clone);
    printArea.insertAdjacentHTML('beforeend', `<p class="pfoot">${SITE} · printed ${new Date().toLocaleDateString()} · Approximate values for guidance only. Verify against current standards and manufacturer data.</p>`);
    document.body.classList.add('printing');
    try { window.print(); } catch (e) { toast('Printing is not available here. Open the page directly in your browser.'); }
  }
  window.addEventListener('afterprint', () => { document.body.classList.remove('printing'); printArea.innerHTML = ''; });

  host.addEventListener('click', e => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'copy') { const fig = btn.closest('figure'); copyText(csv(tables[fig.id]), 'Table'); }
    else if (act === 'copycode') { copyText($('code', btn.closest('figure')).textContent, 'Code'); }
    else if (act === 'print') { const fig = btn.closest('figure'); printEl(fig, $('h3', fig).textContent); }
    else if (act === 'print-sec') { const sec = btn.closest('section'); printEl(sec, $('h2', sec).textContent); }
  });

  route();
}
