// AAA 천체사진전 — 올리기 서버 (Cloudflare Worker)
//
// 사이트의 "전시 올리기" 페이지가 보낸 zip 을 받아, 비밀번호를 확인한 뒤
// GitHub 릴리스에 첨부한다. 그러면 레포의 Actions 가 사이트를 다시 만든다.
//
// Cloudflare 에 넣어야 하는 값 (Settings → Variables and Secrets)
//   UPLOAD_PASSWORD  (Secret)  올리기 비밀번호
//   GITHUB_TOKEN     (Secret)  이 레포에 Contents·Actions 쓰기 권한이 있는 토큰
//   GITHUB_REPO      (Text)    예: jeonsan-9/aaa-exhibition
//   SITE_URL         (Text)    예: https://jeonsan-9.github.io/aaa-exhibition
//   ALLOWED_ORIGIN   (Text, 선택) 예: https://jeonsan-9.github.io
//   VOTE_PICKS       (Text, 선택) 한 사람이 고를 수 있는 작품 수. 기본 3
//
// 투표와 방명록을 쓰려면 D1 데이터베이스를 하나 만들어 이름 DB 로 연결한다 (Settings → Bindings).

const NAME_RE = /^[0-9A-Za-z][0-9A-Za-z_-]{0,39}$/;
const RESERVED = ["upload", "admin", "assets", "index"];
const MAX_BYTES = 95 * 1024 * 1024;
const WORKFLOW = "deploy.yml";

// 비밀번호 찍어 맞히기 막기: 같은 곳에서 10분에 5번, 전체로 1시간에 30번 틀리면 잠근다.
// (Worker 메모리에 두는 값이라 서버가 새로 뜨면 초기화된다. 완벽한 잠금은 아니다.)
const PER_IP = { limit: 5, windowMs: 10 * 60 * 1000 };
const GLOBAL = { limit: 30, windowMs: 60 * 60 * 1000 };
const fails = new Map();

function blocked(key, rule, now) {
  const list = (fails.get(key) || []).filter((t) => now - t < rule.windowMs);
  fails.set(key, list);
  return list.length >= rule.limit;
}
function recordFail(key, now) {
  const list = fails.get(key) || [];
  list.push(now);
  fails.set(key, list);
  if (fails.size > 5000) fails.clear();
}

async function sameText(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}

// ───────────── 투표 · 방명록 (D1) ─────────────
const EX_RE = /^[0-9a-z가-힣_-]{1,40}$/;
const VOTER_RE = /^[0-9a-f]{32}$/;
const WORK_RE = /^[0-9a-f]{8}$/;
const BALLOTS_PER_IP = 20;       // 같은 곳(같은 와이파이)에서 한 전시에 넣을 수 있는 표
const NOTES_PER_IP_HOUR = 5;     // 같은 곳에서 1시간에 쓸 수 있는 방명록
const TALK_PER_IP_HOUR = 30;     // 같은 곳에서 1시간에 쓸 수 있는 작품 댓글
let ready = false;

async function db(env) {
  if (!ready) {
    await env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS votes (ex TEXT NOT NULL, voter TEXT NOT NULL, picks TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (ex, voter))"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS guestbook (id INTEGER PRIMARY KEY AUTOINCREMENT, ex TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, ex TEXT NOT NULL, work TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS comments_work ON comments (ex, work)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS views (ex TEXT NOT NULL, work TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (ex, work, day))"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS visitors (ex TEXT NOT NULL, voter TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (ex, voter, day))"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
    ]);
    ready = true;
  }
  return env.DB;
}
async function ipTag(request, env) { // IP 는 그대로 두지 않고 알아볼 수 없게 바꿔 저장한다
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + (env.UPLOAD_PASSWORD || "")));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);

async function api(request, env, url, json, admin) {
  if (!env.DB) return json(503, { error: "투표와 방명록이 아직 켜지지 않았습니다." });
  const d = await db(env);
  const picksMax = Math.min(10, Math.max(1, Number(env.VOTE_PICKS) || 3));
  const method = request.method;
  const body = method === "POST" ? await request.json().catch(() => ({})) : {};
  const ex = clean(url.searchParams.get("ex") || body.ex, 40).toLowerCase();
  if (!EX_RE.test(ex)) return json(400, { error: "전시 이름이 올바르지 않습니다." });
  const closed = async () => !!(await d.prepare("SELECT v FROM settings WHERE k = ?").bind("closed:" + ex).first());
  const now = Date.now();

  if (url.pathname === "/vote" && method === "GET") {
    const voter = url.searchParams.get("voter") || "";
    const row = VOTER_RE.test(voter) ? await d.prepare("SELECT picks FROM votes WHERE ex = ? AND voter = ?").bind(ex, voter).first() : null;
    return json(200, { ok: true, max: picksMax, closed: await closed(), picks: row ? JSON.parse(row.picks) : [] });
  }
  if (url.pathname === "/vote" && method === "POST") {
    const voter = String(body.voter || "");
    const picks = [...new Set(Array.isArray(body.picks) ? body.picks.map(String) : [])];
    if (!VOTER_RE.test(voter) || picks.some((x) => !WORK_RE.test(x))) return json(400, { error: "투표 내용이 올바르지 않습니다." });
    if (picks.length > picksMax) return json(400, { error: `작품은 ${picksMax}점까지 고를 수 있습니다.` });
    if (await closed()) return json(403, { error: "투표가 마감되었습니다." });
    const ip = await ipTag(request, env);
    const mine = await d.prepare("SELECT 1 FROM votes WHERE ex = ? AND voter = ?").bind(ex, voter).first();
    if (!mine) {
      const n = await d.prepare("SELECT COUNT(*) AS n FROM votes WHERE ex = ? AND ip = ?").bind(ex, ip).first();
      if (n.n >= BALLOTS_PER_IP) return json(429, { error: "이곳에서는 투표가 너무 많이 들어왔습니다. 집행부에 알려 주세요." });
    }
    if (picks.length === 0) await d.prepare("DELETE FROM votes WHERE ex = ? AND voter = ?").bind(ex, voter).run();
    else {
      await d.prepare("INSERT INTO votes (ex, voter, picks, ip, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (ex, voter) DO UPDATE SET picks = excluded.picks, at = excluded.at")
        .bind(ex, voter, JSON.stringify(picks), ip, now).run();
    }
    return json(200, { ok: true, max: picksMax, picks });
  }
  if (url.pathname === "/guestbook" && method === "GET") {
    const rows = await d.prepare("SELECT id, name, text, at FROM guestbook WHERE ex = ? ORDER BY id DESC LIMIT 300").bind(ex).all();
    return json(200, { ok: true, items: rows.results });
  }
  if (url.pathname === "/guestbook" && method === "POST") {
    const name = clean(body.name, 20) || "익명";
    const text = clean(body.text, 500);
    if (text.length < 2) return json(400, { error: "글을 적어 주세요." });
    const ip = await ipTag(request, env);
    const n = await d.prepare("SELECT COUNT(*) AS n FROM guestbook WHERE ip = ? AND at > ?").bind(ip, now - 3600000).first();
    if (n.n >= NOTES_PER_IP_HOUR) return json(429, { error: "방명록을 너무 자주 남겼습니다. 조금 뒤에 다시 해 주세요." });
    const r = await d.prepare("INSERT INTO guestbook (ex, name, text, ip, at) VALUES (?, ?, ?, ?, ?)").bind(ex, name, text, ip, now).run();
    return json(200, { ok: true, item: { id: r.meta.last_row_id, name, text, at: now } });
  }
  // 작품별 댓글(포스트잇): ?work= 가 있으면 그 작품 것, 없으면 전시 전체
  if (url.pathname === "/comments" && method === "GET") {
    const work = url.searchParams.get("work") || "";
    if (!work) { // 전시 전체 (벽에 붙일 포스트잇)
      const rows = await d.prepare("SELECT id, work, name, text, at FROM comments WHERE ex = ? ORDER BY id DESC LIMIT 2000").bind(ex).all();
      return json(200, { ok: true, items: rows.results });
    }
    if (!WORK_RE.test(work)) return json(400, { error: "작품이 올바르지 않습니다." });
    const rows = await d.prepare("SELECT id, name, text, at FROM comments WHERE ex = ? AND work = ? ORDER BY id DESC LIMIT 200").bind(ex, work).all();
    return json(200, { ok: true, items: rows.results });
  }
  if (url.pathname === "/comments" && method === "POST") {
    const work = String(body.work || "");
    if (!WORK_RE.test(work)) return json(400, { error: "작품이 올바르지 않습니다." });
    const name = clean(body.name, 20) || "익명";
    const text = clean(body.text, 300);
    if (text.length < 1) return json(400, { error: "댓글을 적어 주세요." });
    const ip = await ipTag(request, env);
    const n = await d.prepare("SELECT COUNT(*) AS n FROM comments WHERE ip = ? AND at > ?").bind(ip, now - 3600000).first();
    if (n.n >= TALK_PER_IP_HOUR) return json(429, { error: "댓글을 너무 자주 남겼습니다. 조금 뒤에 다시 해 주세요." });
    const r = await d.prepare("INSERT INTO comments (ex, work, name, text, ip, at) VALUES (?, ?, ?, ?, ?, ?)").bind(ex, work, name, text, ip, now).run();
    return json(200, { ok: true, item: { id: r.meta.last_row_id, name, text, at: now } });
  }

  // 조회수: 전시 방문(work 없음)과 작품 크게 보기. 같은 사람의 새로고침은 브라우저가 걸러서 보낸다.
  if (url.pathname === "/hit" && method === "POST") {
    const work = body.work ? String(body.work) : "";
    if (work && !WORK_RE.test(work)) return json(400, { error: "작품이 올바르지 않습니다." });
    const day = new Date(now + 9 * 3600000).toISOString().slice(0, 10); // 한국 날짜
    const stmts = [d.prepare("INSERT INTO views (ex, work, day, n) VALUES (?, ?, ?, 1) ON CONFLICT (ex, work, day) DO UPDATE SET n = n + 1").bind(ex, work, day)];
    const voter = String(body.voter || "");
    if (!work && VOTER_RE.test(voter)) stmts.push(d.prepare("INSERT OR IGNORE INTO visitors (ex, voter, day) VALUES (?, ?, ?)").bind(ex, voter, day));
    await d.batch(stmts);
    return json(200, { ok: true });
  }

  // 아래부터는 집행부(비밀번호)만
  const denied = await admin();
  if (denied) return denied;
  if (url.pathname === "/results" && method === "GET") {
    const rows = await d.prepare("SELECT picks, ip FROM votes WHERE ex = ?").bind(ex).all();
    const counts = {}, places = {};
    for (const r of rows.results) {
      for (const id of JSON.parse(r.picks)) counts[id] = (counts[id] || 0) + 1;
      places[r.ip] = (places[r.ip] || 0) + 1;
    }
    const notes = await d.prepare("SELECT id, name, text, at FROM guestbook WHERE ex = ? ORDER BY id DESC").bind(ex).all();
    const talk = await d.prepare("SELECT id, work, name, text, at FROM comments WHERE ex = ? ORDER BY id DESC").bind(ex).all();
    const vrows = await d.prepare("SELECT work, day, n FROM views WHERE ex = ?").bind(ex).all();
    const people = await d.prepare("SELECT COUNT(DISTINCT voter) AS n FROM visitors WHERE ex = ?").bind(ex).first();
    const daily = await d.prepare("SELECT day, COUNT(*) AS n FROM visitors WHERE ex = ? GROUP BY day").bind(ex).all();
    const views = { visits: 0, people: people.n, days: {}, people_days: Object.fromEntries(daily.results.map((r) => [r.day, r.n])), works: {} };
    for (const r of vrows.results) {
      if (r.work) views.works[r.work] = (views.works[r.work] || 0) + r.n;
      else { views.visits += r.n; views.days[r.day] = r.n; }
    }
    return json(200, { ok: true, max: picksMax, closed: await closed(), ballots: rows.results.length, counts, busiest: Math.max(0, ...Object.values(places)), guestbook: notes.results, comments: talk.results, views });
  }
  if (url.pathname === "/settings" && method === "POST") {
    if (body.closed) await d.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES (?, '1')").bind("closed:" + ex).run();
    else await d.prepare("DELETE FROM settings WHERE k = ?").bind("closed:" + ex).run();
    return json(200, { ok: true, closed: !!body.closed });
  }
  if (url.pathname === "/guestbook" && method === "DELETE") {
    await d.prepare("DELETE FROM guestbook WHERE ex = ? AND id = ?").bind(ex, Number(url.searchParams.get("id")) || 0).run();
    return json(200, { ok: true });
  }
  if (url.pathname === "/comments" && method === "DELETE") {
    await d.prepare("DELETE FROM comments WHERE ex = ? AND id = ?").bind(ex, Number(url.searchParams.get("id")) || 0).run();
    return json(200, { ok: true });
  }
  if (url.pathname === "/votes" && method === "DELETE") { // 시험 삼아 넣은 표 지우기
    await d.prepare("DELETE FROM votes WHERE ex = ?").bind(ex).run();
    return json(200, { ok: true });
  }
  return json(404, { error: "없는 주소입니다." });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
    const cors = {
      "Access-Control-Allow-Origin": allowed.length === 0 ? "*" : allowed.includes(origin) ? origin : allowed[0],
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Password",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const json = (status, body) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);

    // 비밀번호 확인 (틀린 횟수 제한 포함). 통과하면 null, 아니면 돌려줄 응답.
    const admin = async () => {
      if (!env.UPLOAD_PASSWORD) return json(500, { error: "서버 설정이 끝나지 않았습니다. 관리자에게 알려 주세요." });
      const now = Date.now();
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      if (blocked("ip:" + ip, PER_IP, now) || blocked("all", GLOBAL, now)) {
        return json(429, { error: "비밀번호를 여러 번 틀려 잠시 막혔습니다. 10분 뒤에 다시 해 주세요." });
      }
      if (!(await sameText(request.headers.get("X-Password") || "", env.UPLOAD_PASSWORD))) {
        recordFail("ip:" + ip, now);
        recordFail("all", now);
        await new Promise((r) => setTimeout(r, 1500));
        return json(401, { error: "비밀번호가 맞지 않습니다." });
      }
      return null;
    };

    if (["/vote", "/votes", "/guestbook", "/comments", "/hit", "/results", "/settings"].includes(url.pathname)) {
      if (allowed.length && origin && !allowed.includes(origin)) return json(403, { error: "이 사이트에서는 쓸 수 없습니다." });
      try {
        return await api(request, env, url, json, admin);
      } catch (e) {
        console.log("api error", url.pathname, String(e));
        return json(500, { error: "서버에서 문제가 생겼습니다. 잠시 뒤에 다시 해 주세요." });
      }
    }
    // 전시 지우기 (관리 페이지). 릴리스로 올린 zip 과 레포 inbox/ 의 zip 을 모두 지우고 사이트를 다시 만든다.
    if (url.pathname === "/exhibition" && request.method === "DELETE") {
      if (allowed.length && origin && !allowed.includes(origin)) return json(403, { error: "이 사이트에서는 쓸 수 없습니다." });
      const denied = await admin();
      if (denied) return denied;
      if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return json(500, { error: "서버 설정이 끝나지 않았습니다. 관리자에게 알려 주세요." });
      const name = (url.searchParams.get("name") || "").trim();
      if (!/^[0-9A-Za-z가-힣_-]{1,40}$/.test(name) || RESERVED.includes(name.toLowerCase())) return json(400, { error: "전시 이름이 올바르지 않습니다." });
      const repo = env.GITHUB_REPO, branch = env.GITHUB_BRANCH || "main";
      const gh = (path, init = {}) => fetch("https://api.github.com" + path, {
        ...init,
        headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "aaa-exhibition-uploader", ...(init.headers || {}) },
      });
      const bad = async (step, res) => {
        console.log("github error", step, res.status, (await res.text()).slice(0, 300));
        return json(502, { error: `GitHub 에서 지우다 실패했습니다 (${step}, ${res.status}). 관리자에게 알려 주세요.` });
      };
      const removed = [];
      const rel = await gh(`/repos/${repo}/releases/tags/${encodeURIComponent(name)}`);
      if (rel.ok) {
        const r = await rel.json();
        const del = await gh(`/repos/${repo}/releases/${r.id}`, { method: "DELETE" });
        if (!del.ok && del.status !== 404) return bad("릴리스 지우기", del);
        removed.push("release");
      } else if (rel.status !== 404) return bad("릴리스 찾기", rel);
      const tag = await gh(`/repos/${repo}/git/refs/tags/${encodeURIComponent(name)}`, { method: "DELETE" });
      if (tag.ok) removed.push("tag");
      const path = `inbox/${encodeURIComponent(name)}.zip`;
      const file = await gh(`/repos/${repo}/contents/${path}?ref=${branch}`);
      if (file.ok) {
        const f = await file.json();
        const del = await gh(`/repos/${repo}/contents/${path}`, {
          method: "DELETE",
          body: JSON.stringify({ message: `${name} 전시 지우기 (관리 페이지)`, sha: f.sha, branch }),
        });
        if (!del.ok) return bad("파일 지우기", del);
        removed.push("inbox");
      } else if (file.status !== 404) return bad("파일 찾기", file);
      if (!removed.includes("release") && !removed.includes("inbox")) return json(404, { error: `'${name}' 전시를 찾지 못했습니다.` });
      const kick = await gh(`/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, { method: "POST", body: JSON.stringify({ ref: branch }) });
      if (!kick.ok) return bad("사이트 다시 만들기", kick);
      return json(200, { ok: true, name, removed });
    }

    if (request.method === "GET") return json(200, { ok: true, service: "aaa-exhibition-uploader", votes: !!env.DB, comments: !!env.DB, views: !!env.DB, delete: true });
    if (request.method !== "PUT") return json(405, { error: "지원하지 않는 요청입니다." });
    if (allowed.length && origin && !allowed.includes(origin)) return json(403, { error: "이 사이트에서는 올릴 수 없습니다." });
    if (!env.UPLOAD_PASSWORD || !env.GITHUB_TOKEN || !env.GITHUB_REPO) {
      return json(500, { error: "서버 설정이 끝나지 않았습니다. 관리자에게 알려 주세요." });
    }

    // 1. 비밀번호
    const denied = await admin();
    if (denied) return denied;

    // 2. 이름과 파일 확인
    const name = (url.searchParams.get("name") || "").trim().toLowerCase();
    if (!NAME_RE.test(name) || RESERVED.includes(name)) {
      return json(400, { error: "전시 이름은 영문, 숫자, - 만 쓸 수 있습니다. 예: 2026-2" });
    }
    // 올리기 전에 페이지가 비밀번호와 이름만 먼저 확인해 보는 요청
    if (url.searchParams.has("check")) return json(200, { ok: true, check: true });
    const size = Number(request.headers.get("Content-Length") || 0);
    if (!size || !request.body) return json(411, { error: "파일이 비어 있습니다." });
    if (size > MAX_BYTES) return json(413, { error: "파일이 너무 큽니다. 95MB 이하로 줄여 주세요." });

    // 본문은 읽지 않고 그대로 GitHub 으로 흘려보낸다 (길이가 유지되고, 큰 파일도 부담이 없다).
    const body = request.body;

    // 3. GitHub 릴리스에 첨부
    const repo = env.GITHUB_REPO;
    const auth = {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "aaa-exhibition-uploader",
    };
    const gh = (path, init = {}) => fetch("https://api.github.com" + path, { ...init, headers: { ...auth, ...(init.headers || {}) } });
    const fail = async (step, res) => {
      console.log("github error", step, res.status, (await res.text()).slice(0, 300));
      return json(502, { error: `GitHub 에 올리다 실패했습니다 (${step}, ${res.status}). 관리자에게 알려 주세요.` });
    };

    let release, isNew = false;
    const found = await gh(`/repos/${repo}/releases/tags/${name}`);
    if (found.ok) {
      release = await found.json();
    } else if (found.status === 404) {
      const made = await gh(`/repos/${repo}/releases`, {
        method: "POST",
        body: JSON.stringify({ tag_name: name, name: `${name} 전시`, body: "올리기 페이지에서 올린 전시 자료입니다.", draft: true }),
      });
      if (!made.ok) return fail("전시 만들기", made);
      release = await made.json();
      isNew = true;
    } else {
      return fail("전시 찾기", found);
    }

    for (const a of release.assets || []) {
      if (a.name.toLowerCase().endsWith(".zip")) await gh(`/repos/${repo}/releases/assets/${a.id}`, { method: "DELETE" });
    }
    const up = await fetch(`https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${name}.zip`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/zip", "Content-Length": String(size) },
      body,
      duplex: "half",
    });
    if (!up.ok) {
      if (isNew) await gh(`/repos/${repo}/releases/${release.id}`, { method: "DELETE" });
      return fail("파일 올리기", up);
    }

    // 4. 사이트 다시 만들기: 새 전시는 공개하는 순간, 기존 전시는 직접 실행시킨다.
    const kick = isNew
      ? await gh(`/repos/${repo}/releases/${release.id}`, { method: "PATCH", body: JSON.stringify({ draft: false }) })
      : await gh(`/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, { method: "POST", body: JSON.stringify({ ref: env.GITHUB_BRANCH || "main" }) });
    if (!kick.ok) return fail("사이트 만들기 시작", kick);

    const site = (env.SITE_URL || "").replace(/\/+$/, "");
    return json(200, { ok: true, name, replaced: !isNew, url: site ? `${site}/${name}/` : null });
  },
};
