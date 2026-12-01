/* AAA 천체사진전 — 전시실 걷기, 작품 크게 보기, 작품 목록, 음악 */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const works = JSON.parse($('#works-data').textContent);
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const paras = (t) => String(t || '').trim().split(/\n\s*\n/).filter(Boolean).map((b) => `<p>${esc(b.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── 전시실: 세로 스크롤을 벽을 따라 걷는 움직임으로 ── */
  const hall = $('.hall'), sticky = $('.hall-sticky'), track = $('.track');
  const pieces = $$('.piece', track);
  const wide = matchMedia('(min-width: 821px) and (min-height: 521px)');
  const hudCount = $('.hud-count'), hudTitle = $('.hud-title'), rail = $('.hud-rail i');
  let extra = 0, centers = [], cur = 0;

  function layout() {
    if (!wide.matches) { hall.style.height = ''; track.style.transform = ''; return; }
    extra = Math.max(0, track.scrollWidth - window.innerWidth);
    hall.style.height = sticky.offsetHeight + extra + 'px';
    centers = pieces.map((p) => p.offsetLeft + $('.frame', p).offsetWidth / 2);
    walk();
  }
  function walk() {
    if (!wide.matches) return;
    const x = Math.min(extra, Math.max(0, -hall.getBoundingClientRect().top));
    track.style.transform = `translate3d(${-x}px,0,0)`;
    const mid = x + window.innerWidth * 0.42;
    let best = 0;
    centers.forEach((c, i) => { if (Math.abs(c - mid) < Math.abs(centers[best] - mid)) best = i; });
    cur = best;
    hudCount.textContent = pad(works[best].n);
    hudTitle.textContent = `${works[best].title}${works[best].author ? ' — ' + works[best].author : ''}`;
    rail.style.width = (extra ? (x / extra) * 100 : 0) + '%';
  }
  function goTo(i, instant) {
    i = Math.min(pieces.length - 1, Math.max(0, i));
    const behavior = instant || reduced ? 'auto' : 'smooth';
    if (!wide.matches) { pieces[i].scrollIntoView({ behavior, block: 'center' }); return; }
    const top = hall.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + Math.min(extra, Math.max(0, centers[i] - window.innerWidth * 0.42)), behavior });
  }
  addEventListener('scroll', walk, { passive: true });
  addEventListener('resize', layout);
  addEventListener('load', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  layout();
  sticky.addEventListener('wheel', (e) => { // 트랙패드 좌우 쓸기
    if (wide.matches && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); window.scrollBy(0, e.deltaX); }
  }, { passive: false });
  $$('[data-step]').forEach((b) => b.addEventListener('click', () => goTo(cur + Number(b.dataset.step))));

  /* ── 작품 크게 보기 ── */
  const viewer = $('.viewer'), vImg = $('.viewer-stage img'), vText = $('.viewer-text'), vCount = $('.viewer-count');
  let vi = 0;
  let onShow = () => {};
  let markVoted = () => {};
  function setHash(h) { try { history.replaceState(null, '', h || location.pathname + location.search); } catch (_) { /* 미리보기에서는 무시 */ } }
  function show(i) {
    vi = (i + works.length) % works.length;
    const w = works[vi];
    vImg.src = w.thumb; vImg.alt = w.title;
    vImg.width = w.w; vImg.height = w.h;
    const full = new Image();
    full.onload = () => { if (works[vi] === w) vImg.src = w.full; };
    full.src = w.full;
    const rows = [['전시실', w.section], ['촬영지', w.place], ['촬영일', w.date], ['장비', w.gear], ['촬영 정보', w.settings]]
      .filter((r) => r[1]).map((r) => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('');
    vText.innerHTML = `<span class="no">No. ${pad(w.n)}</span><h2>${esc(w.title || '무제')}</h2>`
      + (w.author ? `<p class="by">${esc(w.author)}${w.aff ? `<span>${esc(w.aff)}</span>` : ''}</p>` : '')
      + (rows ? `<dl>${rows}</dl>` : '')
      + (w.comment ? `<div class="comment">${paras(w.comment)}</div>` : '');
    vText.scrollTop = 0;
    vCount.textContent = `${pad(w.n)} / ${pad(works.length)}`;
    setHash('#w-' + pad(w.n));
    onShow();
  }
  function open(i) { show(i); if (!viewer.open) viewer.showModal(); }
  viewer.addEventListener('close', () => { setHash(''); goTo(vi, true); });
  viewer.addEventListener('click', (e) => { if (e.target === viewer || e.target.classList.contains('viewer-stage')) viewer.close(); });
  $('.viewer-close').addEventListener('click', () => viewer.close());
  $$('[data-v]').forEach((b) => b.addEventListener('click', () => show(vi + Number(b.dataset.v))));
  pieces.forEach((p) => {
    const i = Number(p.dataset.i);
    $('.frame', p).addEventListener('click', () => open(i));
    $('.label', p).addEventListener('click', () => open(i));
  });
  $$('[data-open]').forEach((b) => b.addEventListener('click', () => open(Number(b.dataset.open))));

  addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const d = e.key === 'ArrowRight' ? 1 : -1;
    if (viewer.open) { show(vi + d); e.preventDefault(); return; }
    if (index.open || !wide.matches) return;
    const r = hall.getBoundingClientRect();
    if (r.top <= 1 && r.bottom >= window.innerHeight - 1) { goTo(cur + d); e.preventDefault(); }
  });

  /* ── 작품 목록 ── */
  const index = $('.index'), grid = $('.index-grid');
  let filled = false;
  $$('[data-open-index]').forEach((b) => b.addEventListener('click', () => {
    if (!filled) {
      grid.innerHTML = works.map((w, i) => `<button type="button" data-i="${i}" data-id="${w.id}"><img src="${w.thumb}" loading="lazy" alt=""><span class="no">No. ${pad(w.n)}</span><b>${esc(w.title || '무제')}</b><span>${esc(w.author)}</span></button>`).join('');
      filled = true;
      markVoted();
    }
    index.showModal();
  }));
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    index.close();
    open(Number(b.dataset.i));
  });
  $('.index-close').addEventListener('click', () => index.close());

  /* ── 인사말 탭 ── */
  const tabs = $$('.g-tabs [role="tab"]');
  tabs.forEach((t) => t.addEventListener('click', () => {
    tabs.forEach((o) => { o.setAttribute('aria-selected', String(o === t)); $('#' + o.getAttribute('aria-controls')).hidden = o !== t; });
  }));

  /* ── 음악: 사이트에서는 작은 플레이어, 임베드가 막힌 곳에서는 유튜브 새 창 ── */
  const bgm = $('.bgm'), dock = $('.bgm-dock');
  if (bgm && $('.app').dataset.embed === 'on') {
    const label = $('span', bgm);
    const stop = () => { dock.hidden = true; dock.innerHTML = ''; bgm.classList.remove('on'); label.textContent = '음악 켜기'; };
    bgm.addEventListener('click', (e) => {
      e.preventDefault();
      if (!dock.hidden) return stop();
      const id = bgm.dataset.yt;
      dock.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&loop=1&playlist=${id}" title="전시 음악" allow="autoplay; encrypted-media"></iframe><button type="button">음악 끄기</button>`;
      $('button', dock).addEventListener('click', stop);
      dock.hidden = false; bgm.classList.add('on'); label.textContent = '음악 끄기';
    });
  }

  /* ── 투표 · 방명록: 올리기 서버가 연결된 사이트에서만 ── */
  const app = $('.app'), API = app.dataset.api, EX = app.dataset.ex;
  const call = async (path, init) => {
    const r = await fetch(API + path, init);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || '잠시 뒤에 다시 해 주세요.');
    return j;
  };
  const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ex: EX, ...body }) });

  if (API && app.dataset.embed === 'on') {
    const bar = $('.vote-bar'), btn = $('.vote-btn'), note = $('.vote-note'), hudVote = $('.hud-vote');
    let voter = '';
    try { voter = localStorage.getItem('aaa-voter') || ''; } catch (_) { /* 저장이 막힌 브라우저 */ }
    if (!/^[0-9a-f]{32}$/.test(voter)) {
      voter = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem('aaa-voter', voter); } catch (_) { /* 이번 방문 동안만 기억 */ }
    }
    let picks = new Set(), max = 3, closed = false, busy = false, error = '', on = false;

    markVoted = () => {
      if (!on) return;
      pieces.forEach((p) => p.classList.toggle('voted', picks.has(works[Number(p.dataset.i)].id)));
      $$('button[data-id]', grid).forEach((b) => b.classList.toggle('voted', picks.has(b.dataset.id)));
      hudVote.textContent = closed ? '투표 마감' : `내 투표 ${picks.size} / ${max}`;
      hudVote.hidden = false;
    };
    const render = () => {
      if (!on) return;
      const w = works[vi], mine = picks.has(w.id), full = picks.size >= max;
      bar.hidden = false;
      btn.hidden = closed;
      btn.classList.toggle('on', mine);
      btn.disabled = busy || (!mine && full);
      btn.textContent = mine ? '✓ 투표한 작품 · 취소하기' : '이 작품에 투표하기';
      note.textContent = error || (closed ? '투표가 마감되었습니다.'
        : !mine && full ? `${max}점을 모두 골랐습니다. 다른 작품을 취소하면 바꿀 수 있습니다.`
        : `마음에 드는 작품을 ${max}점까지 고를 수 있습니다. 지금 ${picks.size}점 골랐습니다.`);
      note.classList.toggle('err', !!error);
      markVoted();
    };
    onShow = () => { error = ''; render(); };
    btn.addEventListener('click', async () => {
      const id = works[vi].id, before = new Set(picks);
      if (picks.has(id)) picks.delete(id); else picks.add(id);
      busy = true; error = ''; render();
      try {
        const res = await call('/vote', post({ voter, picks: [...picks] }));
        picks = new Set(res.picks);
      } catch (e) { picks = before; error = e.message; }
      busy = false; render();
    });
    call(`/vote?ex=${encodeURIComponent(EX)}&voter=${voter}`).then((res) => {
      on = true; max = res.max; closed = res.closed;
      picks = new Set(res.picks.filter((id) => works.some((w) => w.id === id)));
      if (viewer.open) render(); else markVoted();
    }).catch(() => { /* 서버에 투표 기능이 없으면 버튼을 보이지 않는다 */ });

    /* 방명록 */
    const form = $('.gb-form'), list = $('.gb-list'), count = $('.gb-count'), msg = $('.gb-msg');
    if (form) {
      let items = [];
      const day = (t) => { const d = new Date(t); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`; };
      const draw = () => {
        count.hidden = !items.length;
        count.textContent = `${items.length}개의 글`;
        list.innerHTML = items.map((it) => `<li><p>${esc(it.text).replace(/\n/g, '<br>')}</p><span><b>${esc(it.name)}</b> · ${day(it.at)}</span></li>`).join('');
      };
      const say = (text, err) => { msg.textContent = text; msg.hidden = !text; msg.classList.toggle('err', !!err); };
      call(`/guestbook?ex=${encodeURIComponent(EX)}`).then((res) => { items = res.items; draw(); })
        .catch(() => { form.hidden = true; if (!$('.gb-link')) { $('#guestbook').hidden = true; $$('a[href="#guestbook"]').forEach((a) => { a.hidden = true; }); } });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = form.elements.text.value.trim();
        if (text.length < 2) { form.elements.text.focus(); return say('남길 말을 적어 주세요.', true); }
        const send = $('button', form);
        send.disabled = true; say('');
        try {
          const res = await call('/guestbook', post({ name: form.elements.name.value, text }));
          items.unshift(res.item); draw();
          form.elements.text.value = '';
          say('남겼습니다. 고맙습니다.');
        } catch (err) { say(err.message, true); }
        send.disabled = false;
      });
    }
  }

  /* ── 주소에 #w-07 이 있으면 그 작품부터 ── */
  const m = /^#w-(\d+)$/.exec(location.hash);
  if (m && works[Number(m[1]) - 1]) { goTo(Number(m[1]) - 1, true); open(Number(m[1]) - 1); }
})();
