/*
 * Workshop Reference: page rendering, search, navigation, print and copy.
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

  function blockHTML(b) {
    switch (b.t) {
      case 'p': return `<p class="blk" data-kind="p">${b.html}</p>`;
      case 'note': return `<p class="blk callout" data-kind="note">${b.html}</p>`;
      case 'list': return `<div class="blk" data-kind="list"><h3>${esc(b.title)}</h3><ul>${b.items.map(i => `<li>${i}</li>`).join('')}</ul></div>`;
      case 'code': return `<figure class="blk code" data-kind="code"><figcaption><h3>${esc(b.title)}</h3>${acts('<button type="button" class="btn sm" data-act="copycode">Copy</button>')}</figcaption><pre><code>${esc(b.code)}</code></pre></figure>`;
      case 'calc': {
        const c = WR.calcs[b.name];
        return `<div class="blk calc" data-kind="calc" data-calc="${b.name}"><h3>${esc(c.title)}</h3>${c.html}</div>`;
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

  const host = $('#sections');
  host.innerHTML = WR.sections.map(s => `
    <section class="sec" id="${s.id}" aria-labelledby="h-${s.id}">
      <header class="sec-h"><h2 id="h-${s.id}">${esc(s.title)}</h2>
        <button type="button" class="btn sm" data-act="print-sec">Print section</button></header>
      <p class="lede">${s.summary}</p>
      ${s.blocks.map(blockHTML).join('')}
    </section>`).join('');

  for (const el of $$('[data-calc]')) {
    try { WR.calcs[el.dataset.calc].init(el); }
    catch (e) { console.error('Calculator failed:', el.dataset.calc, e); }
  }

  /* ---------- navigation ---------- */
  const toc = $('#toc');
  toc.innerHTML = `<p class="toc-h">Sections</p><ol>${WR.sections.map(s => `<li><a href="#${s.id}" data-sec="${s.id}">${esc(s.title)}</a></li>`).join('')}</ol>`;
  $('#chips').innerHTML = WR.sections.map(s => `<a href="#${s.id}">${esc(s.title)}</a>`).join('');

  const menuBtn = $('#menuBtn');
  const setNav = open => { document.body.classList.toggle('nav-open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
  menuBtn.addEventListener('click', () => setNav(!document.body.classList.contains('nav-open')));
  toc.addEventListener('click', e => { if (e.target.closest('a')) setNav(false); });
  $('#scrim').addEventListener('click', () => setNav(false));

  const links = Object.fromEntries($$('a[data-sec]', toc).map(a => [a.dataset.sec, a]));
  const secObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) {
        Object.values(links).forEach(a => a.classList.remove('on'));
        const a = links[e.target.id]; if (a) a.classList.add('on');
      }
    }
  }, { rootMargin: '-80px 0px -70% 0px' });
  $$('.sec').forEach(s => secObserver.observe(s));

  if (location.hash) {
    const t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (t) requestAnimationFrame(() => t.scrollIntoView());
  }

  /* ---------- search ---------- */
  const index = WR.sections.map(s => {
    const el = document.getElementById(s.id);
    return {
      el, link: links[s.id],
      ctx: norm([s.title, s.summary.replace(/<[^>]+>/g, ''), s.keywords || ''].join(' ')),
      blocks: $$('.blk', el).map(b => {
        const isTable = b.dataset.kind === 'table';
        return {
          el: b, isTable,
          head: norm(isTable ? $('h3', b).textContent + ' ' + $('thead', b).textContent : b.textContent),
          rows: isTable ? $$('tbody tr', b).map(tr => ({ el: tr, text: norm([...tr.cells].map(td => td.textContent).join(' | ')) })) : []
        };
      })
    };
  });

  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Numbers match whole: "M8" does not match "M80", "1/4" does not match "11/4"
  const tests = q => norm(q).trim().split(' ').filter(Boolean).map(t =>
    new RegExp((/^\d/.test(t) ? '(?:^|[^\\d./])' : '') + reEsc(t) + (/\d$/.test(t) ? '(?![.]?\\d)' : '')));
  const all = (ts, s) => ts.every(r => r.test(s));

  const q = $('#q'), status = $('#status'), none = $('#noResults');
  function search() {
    const ts = tests(q.value);
    document.body.classList.toggle('searching', ts.length > 0);
    $('#qClear').hidden = !q.value;
    let secs = 0, rows = 0;
    const showAll = B => { B.el.hidden = false; B.rows.forEach(r => { r.el.hidden = false; }); };
    for (const S of index) {
      if (!ts.length) { S.blocks.forEach(showAll); S.el.hidden = false; S.link.classList.remove('dim'); continue; }
      // 1. Look for matches inside the section: table rows (with their table's title and headers), other blocks by their own text
      let any = false, n = 0;
      for (const B of S.blocks) {
        if (B.isTable) {
          if (all(ts, B.head)) { showAll(B); any = true; n += B.rows.length; continue; }
          let k = 0;
          for (const r of B.rows) { const ok = all(ts, B.head + ' ' + r.text); r.el.hidden = !ok; if (ok) k++; }
          B.el.hidden = k === 0; if (k) { any = true; n += k; }
        } else {
          const ok = all(ts, B.head); B.el.hidden = !ok; if (ok) any = true;
        }
      }
      // 2. Nothing inside matched, but the section's title or keywords do: show the whole section
      if (!any && all(ts, S.ctx)) { S.blocks.forEach(showAll); any = true; }
      rows += n;
      S.el.hidden = !any;
      S.link.classList.toggle('dim', !any);
      if (any) secs++;
    }
    if (!ts.length) { status.textContent = ''; none.hidden = true; return; }
    status.textContent = secs ? `${secs} section${secs > 1 ? 's' : ''}${rows ? ` · ${rows} matching row${rows > 1 ? 's' : ''}` : ''} for “${q.value.trim()}”` : '';
    none.hidden = secs > 0;
  }
  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 120); });
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') { search(); const first = index.find(S => !S.el.hidden); if (first) first.el.scrollIntoView({ behavior: 'smooth' }); q.blur(); }
    if (e.key === 'Escape') { q.value = ''; search(); }
  });
  $('#qClear').addEventListener('click', () => { q.value = ''; search(); q.focus(); });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); }
  });
  $$('[data-q]').forEach(b => b.addEventListener('click', () => { q.value = b.dataset.q; search(); }));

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
    $$('button, .acts, .calc, [hidden]', clone).forEach(n => n.remove());
    printArea.innerHTML = `<h1>${esc(title)}</h1>`;
    printArea.appendChild(clone);
    printArea.insertAdjacentHTML('beforeend', `<p class="pfoot">Workshop Reference · printed ${new Date().toLocaleDateString()} · Approximate values for guidance only. Verify against current standards and manufacturer data.</p>`);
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
}
