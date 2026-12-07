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

  /* ── 음악: 전시에 들어오면 바로 틀고, 원하는 사람만 끈다 ──
     브라우저는 소리 있는 자동재생을 막을 때가 많아서, 막히면 첫 클릭·터치·키 입력 때 바로 튼다.
     한 번 끄면 이 기기에서는 다시 켤 때까지 자동으로 틀지 않는다. */
  const bgm = $('.bgm'), dock = $('.bgm-dock');
  if (bgm && $('.app').dataset.embed === 'on') {
    const id = bgm.dataset.yt, label = $('span', bgm);
    const OFF = 'aaa-bgm-off';
    let playing = false, wanted = false;
    let off = false;
    try { off = localStorage.getItem(OFF) === '1'; } catch (_) { /* 무시 */ }
    const pill = document.createElement('button');
    pill.type = 'button'; pill.className = 'bgm-pill'; pill.hidden = true;
    document.body.appendChild(pill);
    const paint = () => {
      bgm.classList.toggle('on', wanted); label.textContent = wanted ? '음악 끄기' : '음악 켜기';
      pill.hidden = false; pill.classList.toggle('on', wanted);
      pill.innerHTML = wanted ? (playing ? '<i></i>음악 끄기' : '<i></i>화면을 누르면 음악이 나와요 · 끄기') : '♪ 음악 켜기';
    };
    const mount = () => {
      dock.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&loop=1&playlist=${id}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}" title="전시 음악" allow="autoplay; encrypted-media"></iframe>`;
      const f = $('iframe', dock);
      f.addEventListener('load', () => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*'); } catch (_) { /* 무시 */ } });
      dock.hidden = false;
    };
    addEventListener('message', (e) => {
      if (!/youtube/.test(e.origin)) return;
      let d; try { d = JSON.parse(e.data); } catch (_) { return; }
      const st = d && d.info && d.info.playerState;
      if (st === undefined) return;
      const now = st === 1 || st === 3;
      if (now !== playing) { playing = now; if (wanted) paint(); }
    });
    const start = () => { wanted = true; playing = false; mount(); paint(); try { localStorage.removeItem(OFF); } catch (_) { /* 무시 */ } };
    const stop = () => {
      wanted = false; playing = false; dock.hidden = true; dock.innerHTML = ''; paint();
      try { localStorage.setItem(OFF, '1'); } catch (_) { /* 무시 */ }
    };
    const toggle = (e) => { if (e) e.preventDefault(); wanted ? stop() : start(); };
    bgm.addEventListener('click', toggle);
    pill.addEventListener('click', toggle);
    // 첫 손길: 자동재생이 막혀 있었다면 이때 다시 튼다 (사용자 동작 안에서 만든 플레이어는 소리와 함께 재생된다)
    const kick = (e) => {
      if (e.target.closest && e.target.closest('.bgm, .bgm-pill')) return;
      if (wanted && !playing) mount();
      ['pointerdown', 'keydown'].forEach((t) => removeEventListener(t, kick, true));
    };
    if (!off) {
      wanted = true; mount(); paint();
      ['pointerdown', 'keydown'].forEach((t) => addEventListener(t, kick, true));
    } else paint();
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
    /* 관람 중에는 ☆ 찜만 해 두고(이 기기에만 저장), 전시 끝에서 그중 몇 점을 골라 한 번에 투표한다. */
    const bar = $('.vote-bar'), btn = $('.vote-btn'), note = $('.vote-note'), hudVote = $('.hud-vote');
    const sec = $('#vote'), ballot = $('.ballot'), bGrid = $('.ballot-grid'), bLead = $('.ballot-lead'), bSend = $('.ballot-send'), bMsg = $('.ballot-msg'), bAll = $('.ballot-all'), bDone = $('.ballot-done');
    const byId = new Map(works.map((w, i) => [w.id, i]));
    const KEY = 'aaa-fav-' + EX;
    let voter = '';
    try { voter = localStorage.getItem('aaa-voter') || ''; } catch (_) { /* 저장이 막힌 브라우저 */ }
    if (!/^[0-9a-f]{32}$/.test(voter)) {
      voter = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem('aaa-voter', voter); } catch (_) { /* 이번 방문 동안만 기억 */ }
    }
    let favs = new Set();
    try { favs = new Set(JSON.parse(localStorage.getItem(KEY) || '[]').filter((id) => byId.has(id) && !works[byId.get(id)].novote)); } catch (_) { /* 비어 있는 것으로 */ }
    const saveFavs = () => { try { localStorage.setItem(KEY, JSON.stringify([...favs])); } catch (_) { /* 무시 */ } };
    let voted = new Set(), chosen = new Set(), max = 3, closed = false, on = false, editing = true, showAll = false, busy = false;

    markVoted = () => {
      if (!on) return;
      pieces.forEach((p) => {
        const id = works[Number(p.dataset.i)].id;
        p.classList.toggle('faved', favs.has(id) && !voted.has(id));
        p.classList.toggle('voted', voted.has(id));
      });
      $$('button[data-id]', grid).forEach((b) => b.classList.toggle('faved', favs.has(b.dataset.id)));
      hudVote.textContent = closed ? '투표 마감' : voted.size ? '투표 완료' : `★ 찜 ${favs.size} · 투표하러 가기`;
      hudVote.hidden = false;
    };
    const renderFav = () => {
      if (!on) return;
      const mine = favs.has(works[vi].id);
      bar.hidden = false;
      btn.hidden = works[vi].novote;
      if (works[vi].novote) { note.textContent = `${works[vi].section} 작품은 투표 대상이 아닙니다. 편하게 감상해 주세요.`; return; }
      btn.classList.toggle('on', mine);
      btn.textContent = mine ? '★ 찜한 작품' : '☆ 찜해 두기';
      note.textContent = closed ? '투표는 마감되었습니다.' : `찜해 둔 작품은 전시 끝에 모입니다. 거기서 ${max}점을 골라 투표합니다.`;
    };
    const say = (t, err) => { bMsg.textContent = t || ''; bMsg.hidden = !t; bMsg.classList.toggle('err', !!err); };
    const renderBallot = () => {
      if (!on) return;
      sec.hidden = false;
      $$('a[href="#vote"]').forEach((a) => { a.hidden = false; });
      const done = voted.size > 0 && !editing;
      bDone.hidden = !done;
      ballot.hidden = done || closed;
      bLead.hidden = done && !closed;
      if (closed) {
        bLead.textContent = voted.size ? '투표가 마감되었습니다. 아래는 내가 투표한 작품입니다.' : '투표가 마감되었습니다.';
        bDone.hidden = !voted.size;
      }
      const card = (id, pick) => {
        const w = works[byId.get(id)];
        return `<button type="button" data-id="${id}" class="${pick ? 'on' : ''}" aria-pressed="${pick}"><img src="${w.thumb}" loading="lazy" alt=""><span class="no">No. ${pad(w.n)}</span><b>${esc(w.title || '무제')}</b><span>${esc(w.author)}</span></button>`;
      };
      if (!bDone.hidden) {
        $('.ballot-picked').innerHTML = [...voted].filter((id) => byId.has(id)).map((id) => card(id, true)).join('');
        $('.ballot-edit').hidden = closed;
      }
      if (ballot.hidden) return;
      const open = works.filter((w) => !w.novote).map((w) => w.id);
      const ids = showAll ? open : open.filter((id) => favs.has(id) || chosen.has(id));
      bLead.textContent = !ids.length ? '아직 찜한 작품이 없습니다. 작품을 눌러 크게 보고 ☆ 찜해 두면 여기에 모입니다.'
        : `${showAll ? '전체 작품' : '찜한 작품'} 가운데 ${max}점까지 골라 주세요. 지금 ${chosen.size}점 골랐습니다.`;
      bGrid.innerHTML = ids.map((id) => card(id, chosen.has(id))).join('');
      bAll.textContent = showAll ? '찜한 작품만 보기' : '전체 작품에서 고르기';
      bSend.disabled = busy || chosen.size === 0;
      bSend.textContent = voted.size ? '투표 바꾸기' : '투표하기';
    };
    const renderAll = () => { markVoted(); renderBallot(); if (viewer.open) renderFav(); };
    onShow = renderFav;

    btn.addEventListener('click', () => {
      const id = works[vi].id;
      if (works[vi].novote) return;
      if (favs.has(id)) favs.delete(id); else favs.add(id);
      saveFavs(); renderAll();
    });
    hudVote.addEventListener('click', () => sec.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }));
    bGrid.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      const id = b.dataset.id;
      if (chosen.has(id)) chosen.delete(id);
      else if (chosen.size >= max) return say(`${max}점까지만 고를 수 있습니다. 다른 작품을 한 번 더 눌러 빼고 골라 주세요.`, true);
      else chosen.add(id);
      say(''); renderBallot();
    });
    bAll.addEventListener('click', () => { showAll = !showAll; renderBallot(); });
    $('.ballot-edit').addEventListener('click', () => { editing = true; chosen = new Set(voted); say(''); renderBallot(); });
    bSend.addEventListener('click', async () => {
      busy = true; say(''); renderBallot();
      try {
        const res = await call('/vote', post({ voter, picks: [...chosen] }));
        voted = new Set(res.picks); editing = false;
      } catch (e) { say(e.message, true); }
      busy = false; renderAll();
    });
    call(`/vote?ex=${encodeURIComponent(EX)}&voter=${voter}`).then((res) => {
      max = res.max; closed = res.closed;
      voted = new Set(res.picks.filter((id) => byId.has(id) && !works[byId.get(id)].novote));
      chosen = new Set(voted); editing = voted.size === 0; on = true;
      renderAll();
    }).catch(() => { /* 서버에 투표 기능이 없으면 아무것도 보이지 않는다 */ });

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

    /* 작품 포스트잇: 벽에는 작품 양쪽에 몇 장씩, 크게 보기에서는 전부 + 붙이기 */
    {
      const MAX_SIDE = 3;
      const COLORS = ['#f6e27f', '#f7b9c6', '#bfe6cb', '#bcd7f3', '#f5c993'];
      const hue = (id) => COLORS[(id * 7) % COLORS.length];
      const tilt = (id) => ((((id * 37) % 9) - 4) * 0.75).toFixed(2);
      const when = (t) => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`; };
      const byWork = new Map(works.map((w) => [w.id, []]));
      let talkOn = false, myName = '';
      try { myName = localStorage.getItem('aaa-name') || ''; } catch (_) { /* 무시 */ }
      const noteHtml = (c, cls = '') => `<li class="pin ${cls}" style="--n:${hue(c.id)};--r:${tilt(c.id)}deg"><p>${esc(c.text).replace(/\n/g, '<br>')}</p><span>${esc(c.name)}${c.at ? ' · ' + when(c.at) : ''}</span></li>`;

      const paintWall = (w) => {
        const p = pieces[byId.get(w.id)];
        if (!p) return;
        $$('.wall-pins', p).forEach((el) => el.remove());
        const list = byWork.get(w.id) || [];
        const left = [], right = [];
        list.slice(0, MAX_SIDE * 2).forEach((c, k) => (k % 2 ? left : right).push(c));
        const more = list.length - left.length - right.length;
        const side = (arr, cls, extra) => `<ul class="wall-pins ${cls}" aria-hidden="true">${arr.map((c) => noteHtml(c)).join('')}${extra}</ul>`;
        const add = `<li class="pin add"><button type="button" tabindex="-1">${list.length ? (more > 0 ? `+${more}장 더 보기` : '나도 붙이기') : '포스트잇<br>붙이기 +'}</button></li>`;
        $('.frame', p).insertAdjacentHTML('beforebegin', left.length ? side(left, 'left', '') : '');
        $('.frame', p).insertAdjacentHTML('afterend', side(right, 'right', add));
        $$('.wall-pins', p).forEach((el) => el.addEventListener('click', () => open(byId.get(w.id))));
      };

      const board = document.createElement('section');
      board.className = 'talk';
      board.innerHTML = '<h3 class="talk-head"><span>포스트잇</span><b></b></h3><ul class="talk-pins"></ul>'
        + '<form class="talk-form"><textarea name="text" rows="3" maxlength="300" placeholder="이 작품에 한마디 붙이기" required></textarea>'
        + '<div class="talk-row"><input name="name" maxlength="20" placeholder="이름 (비우면 익명)" autocomplete="nickname"><button type="submit">붙이기</button></div>'
        + '<p class="talk-msg" hidden></p></form>';
      const bPins = $('.talk-pins', board), bCount = $('.talk-head b', board), tForm = $('.talk-form', board), tMsg = $('.talk-msg', board);
      tForm.elements.name.value = myName;
      const paintBoard = (fresh) => {
        if (!talkOn) return;
        const list = byWork.get(works[vi].id) || [];
        vText.appendChild(board);
        bCount.textContent = list.length ? `${list.length}장` : '';
        bPins.innerHTML = list.length ? list.map((c, k) => noteHtml(c, fresh && k === 0 ? 'new' : '')).join('')
          : '<li class="talk-empty">아직 붙은 포스트잇이 없습니다. 첫 장을 붙여 주세요.</li>';
      };
      const prevShow = onShow;
      onShow = () => { prevShow(); tMsg.hidden = true; paintBoard(false); };

      tForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = tForm.elements.text.value.trim();
        if (!text) return tForm.elements.text.focus();
        const name = tForm.elements.name.value.trim();
        try { localStorage.setItem('aaa-name', name); } catch (_) { /* 무시 */ }
        const send = $('button', tForm), w = works[vi];
        send.disabled = true; tMsg.hidden = true;
        try {
          const res = await call('/comments', post({ work: w.id, name, text }));
          byWork.get(w.id).unshift(res.item);
          tForm.elements.text.value = '';
          paintWall(w);
          if (works[vi] === w) paintBoard(true);
        } catch (err) { tMsg.textContent = err.message; tMsg.hidden = false; }
        send.disabled = false;
      });

      call(`/comments?ex=${encodeURIComponent(EX)}`).then((res) => {
        for (const c of res.items) if (byWork.has(c.work)) byWork.get(c.work).push(c);
        talkOn = true;
        works.forEach(paintWall);
        layout();
        if (viewer.open) paintBoard(false);
      }).catch(() => { /* 서버에 댓글 기능이 없으면 아무것도 보이지 않는다 */ });
    }

    /* 조회수: 이 브라우저 창에서 전시 한 번, 작품마다 한 번씩만 센다 */
    const once = (k) => { try { if (sessionStorage.getItem(k)) return false; sessionStorage.setItem(k, '1'); } catch (_) { /* 무시 */ } return true; };
    const hit = (body) => fetch(API + '/hit', { ...post(body), keepalive: true }).catch(() => {});
    if (once('aaa-seen-' + EX)) hit({ voter });
    const prevHit = onShow;
    onShow = () => { prevHit(); const w = works[vi]; if (once(`aaa-seen-${EX}-${w.id}`)) hit({ work: w.id }); };
  }

  /* ── 주소에 #w-07 이 있으면 그 작품부터 ── */
  const m = /^#w-(\d+)$/.exec(location.hash);
  if (m && works[Number(m[1]) - 1]) { goTo(Number(m[1]) - 1, true); open(Number(m[1]) - 1); }
})();
