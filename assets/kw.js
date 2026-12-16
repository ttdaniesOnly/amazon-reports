// kw-warroom 前端公共层：Supabase Auth + PostgREST + Storage（无构建、无依赖）
// 配置复用站点已有的 /assets/config.js（supabaseUrl + publishable key，设计上可公开）
(function () {
  const CFG = window.MINIBUS_CONFIG || {};
  const SUPA = (CFG.supabaseUrl || "").replace(/\/+$/, "");
  const KEY = CFG.supabaseKey || "";
  const LS = "kw-session";

  function session() {
    try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) { return null; }
  }
  function saveSession(s) {
    if (s) localStorage.setItem(LS, JSON.stringify(s));
    else localStorage.removeItem(LS);
  }

  async function authFetch(path, opts) {
    const res = await fetch(SUPA + path, Object.assign({}, opts, {
      headers: Object.assign({ apikey: KEY, "Content-Type": "application/json" }, (opts && opts.headers) || {})
    }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || data.message || ("HTTP " + res.status));
    return data;
  }

  async function signIn(email, password) {
    const d = await authFetch("/auth/v1/token?grant_type=password", {
      method: "POST", body: JSON.stringify({ email: email, password: password })
    });
    saveSession({ access_token: d.access_token, refresh_token: d.refresh_token,
                  expires_at: Date.now() + (d.expires_in || 3600) * 1000, user: d.user });
    return d.user;
  }

  async function refresh() {
    const s = session();
    if (!s || !s.refresh_token) return null;
    try {
      const d = await authFetch("/auth/v1/token?grant_type=refresh_token", {
        method: "POST", body: JSON.stringify({ refresh_token: s.refresh_token })
      });
      saveSession({ access_token: d.access_token, refresh_token: d.refresh_token,
                    expires_at: Date.now() + (d.expires_in || 3600) * 1000, user: d.user });
      return session();
    } catch (e) { saveSession(null); return null; }
  }

  // 需要登录的页面调用：没登录跳登录页，token 快过期自动刷新
  async function requireAuth() {
    let s = session();
    if (!s) { location.href = "/login/"; return null; }
    if (Date.now() > (s.expires_at || 0) - 60000) s = await refresh();
    if (!s) { location.href = "/login/"; return null; }
    return s;
  }

  function signOut() { saveSession(null); location.href = "/login/"; }

  async function rest(path, opts) {
    const s = await requireAuth();
    if (!s) throw new Error("未登录");
    const res = await fetch(SUPA + "/rest/v1/" + path, Object.assign({}, opts, {
      headers: Object.assign({
        apikey: KEY, Authorization: "Bearer " + s.access_token,
        "Content-Type": "application/json", Prefer: "return=representation"
      }, (opts && opts.headers) || {})
    }));
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) throw new Error((data && (data.message || data.hint)) || ("HTTP " + res.status));
    return data;
  }

  async function uploadReport(file, objectPath) {
    const s = await requireAuth();
    if (!s) throw new Error("未登录");
    const res = await fetch(SUPA + "/storage/v1/object/kw-inbox/" + objectPath, {
      method: "POST",
      headers: {
        apikey: KEY, Authorization: "Bearer " + s.access_token, "x-upsert": "true",
        "Content-Type": file.type || "application/octet-stream"
      },
      body: file
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.message || d.error || ("上传失败 HTTP " + res.status));
    }
    return objectPath;
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const fmtInt = v => Number(v || 0).toLocaleString("en-US");
  const fmtUsd = v => "$" + Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtPct = v => (Number(v || 0) * 100).toFixed(1) + "%";

  window.KW = { signIn, signOut, requireAuth, session, rest, uploadReport, esc, fmtInt, fmtUsd, fmtPct };
})();
