// =====================================================================
//  APP — khởi động, đăng nhập, điều hướng, phân phối sự kiện
// =====================================================================
import { createApi } from "./api.js";
import { compute, dateRange } from "./engine.js";
import { DEFAULT_CONFIG } from "./defaults.js";
import { esc, icon, toast, closeModal } from "./ui.js";
import { registerSW, pushState } from "./push.js";
import * as member from "./views-member.js";
import * as admin from "./views-admin.js";

export const S = { api: null, me: null, data: null, calc: null, route: "home", params: [], ui: {}, cleanup: [] };
const actions = { ...member.actions, ...admin.actions };
const forms = { ...member.forms, ...admin.forms };
const VIEWS = { ...member.views, ...admin.views };

const MEMBER_NAV = [
  ["home", "home", "Hôm nay"], ["meetings", "cal", "Họp"], ["submit", "plus", "Nộp link", "cta"], ["board", "trophy", "Xếp hạng"], ["journey", "map", "Hành trình"],
];
const ADMIN_NAV = [
  ["sep", "ĐIỀU HÀNH"], ["admin", "home", "Tổng quan"], ["review", "eye", "Duyệt video", "review"], ["ameet", "cal", "Họp check-in/out"], ["members", "users", "Thành viên"],
  ["sep", "LUẬT CHƠI"], ["stages", "layers", "Chặng & mục tiêu"], ["scoring", "trophy", "Điểm & cấp bậc"], ["pot", "coin", "Hũ thưởng"], ["settings", "gear", "Khung giờ & xác minh"],
  ["sep", "XEM NHƯ THÀNH VIÊN"], ["board", "trophy", "Bảng xếp hạng"], ["journey", "map", "Hành trình"], ["rules", "book", "Luật chơi"],
];

export async function refresh(silent = false) {
  try {
    const autoOpened = S.api.tick?.();
    S.data = await S.api.loadAll();
    S.push = await pushState(S.api).catch(() => "unsupported");
    if (autoOpened) toast("Đến giờ họp — điểm danh đã tự mở", "coral");
    S.today = S.api.today();
    S.calc = compute({ ...S.data, today: S.today });
    S.me = S.data.members.find((m) => m.id === S.me?.id) || S.me;
    render();
  } catch (e) {
    console.error(e);
    if (!silent) toast("Không tải được dữ liệu: " + (e.message || e), "bad");
  }
}

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const def = S.me?.role === "admin" ? "admin" : "home";
  S.route = parts[0] && VIEWS[parts[0]] ? parts[0] : def;
  S.params = parts.slice(1);
}
export const go = (r) => { location.hash = "#/" + r; };

function runCleanup() { S.cleanup.forEach((f) => { try { f(); } catch { /* */ } }); S.cleanup = []; }

export function render() {
  const app = document.getElementById("app");
  runCleanup();
  if (!S.me) { app.innerHTML = loginView(); return; }
  parseRoute();
  if (!S.data) { app.innerHTML = `<div class="boot">Đang tải…</div>`; return; }
  const isAdmin = S.me.role === "admin";
  const v = VIEWS[S.route];
  if (v.admin && !isAdmin) { go("home"); return; }
  const scrollY = window.scrollY;
  const body = v.render(S);
  if (v.bare) { app.innerHTML = body; }
  else if (isAdmin) {
    app.innerHTML = topbar() + `<div class="layout-admin"><nav class="side">${ADMIN_NAV.map(([r, ic, t, badge]) => r === "sep" ? `<div class="sep">${ic}</div>` :
      `<a href="#/${r}" class="${S.route === r ? "on" : ""}">${icon(ic, 18)}${t}${badge === "review" && countReview() ? `<span class="cnt">${countReview()}</span>` : ""}</a>`).join("")}</nav><main>${body}</main></div>`;
  } else {
    app.innerHTML = topbar() + `<main class="page">${body}</main><nav class="tabbar">${MEMBER_NAV.map(([r, ic, t, cls]) =>
      `<a href="#/${r}" class="${S.route === r ? "on" : ""} ${cls || ""}">${icon(ic, 22)}<span>${t}</span></a>`).join("")}</nav>`;
  }
  if (S._keepScroll) window.scrollTo(0, scrollY);
  S._keepScroll = false;
  v.mount?.(S);
  member.meetingAlert();
}
const countReview = () => (S.data?.posts || []).filter((p) => p.status === "flagged" || p.status === "pending").length;

function topbar() {
  const cfg = S.data.config;
  return `<header class="topbar"><div class="tb-in">
    <img class="logo" src="assets/logo-horizontal.png" alt="Ladysfit">
    <div class="prog grow">${esc(cfg.program.name)}</div>
    ${S.api.mode === "demo" ? `<span class="demo-pill" title="Dữ liệu mẫu — hôm nay giả lập ${S.today}">DEMO</span>` : ""}
    <button class="icon-btn" data-act="go" data-to="profile" title="Tài khoản">${icon("user", 22)}</button>
  </div></header>`;
}

function loginView() {
  const cfg = S.data?.config;
  const demo = S.api.mode === "demo";
  return `<div class="login">
    <div class="art"><img class="inf" src="assets/infinity.png" alt="">
      <img src="assets/logo-horizontal.png" style="height:38px;position:relative" alt="Ladysfit">
      <div style="position:relative"><span class="k">CHƯƠNG TRÌNH XÂY KÊNH</span>
        <h1>${dateRange((cfg || DEFAULT_CONFIG).program.start_date, (cfg || DEFAULT_CONFIG).program.end_date).length} ngày.<br>${S.data?.stages?.length || 4} chặng.<br>Mỗi ngày một bước.</h1></div>
      <div class="facts"><div class="fact"><b>6</b>lượt đăng/ngày</div><div class="fact"><b>4</b>vé chặng</div><div class="fact"><b>🔥</b>giữ chuỗi lửa</div></div>
    </div>
    <div class="form"><div class="box">
      <h2 style="font-size:26px">Đăng nhập</h2>
      <p class="muted" style="margin:4px 0 18px">Dùng tài khoản admin cấp cho bạn.</p>
      <form data-form="login" class="stack">
        <div><label class="f">Tên đăng nhập</label><input class="in" name="username" autocomplete="username" required autocapitalize="none"></div>
        <div><label class="f">Mật khẩu</label><input class="in" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn lg block">Vào chương trình</button>
      </form>
      ${demo ? `<div class="card blush" style="margin-top:20px"><div class="ct">Chế độ demo</div>
        <p class="small" style="margin:0 0 10px">Đang chạy dữ liệu mẫu (giả lập ngày 30/12/2026, giữa chặng 2). Mật khẩu mọi tài khoản: <b>demo</b></p>
        <div class="row wrap"><button class="btn sm" data-act="demo-login" data-u="admin">Vào như Admin</button>
        <button class="btn sm ghost" data-act="demo-login" data-u="ha">Thành viên: Thu Hà</button>
        <button class="btn sm ghost" data-act="demo-login" data-u="tuan">Thành viên: Minh Tuấn</button></div></div>` : ""}
    </div></div></div>`;
}

// ---------- Sự kiện ----------
actions["go"] = (el) => go(el.dataset.to);
actions["demo-login"] = async (el) => { S.me = await S.api.login(el.dataset.u, "demo"); location.hash = ""; await refresh(); };
actions["logout"] = async () => { await S.api.logout(); S.me = null; S.data = null; location.hash = ""; render(); };
actions["close-modal"] = () => closeModal();
forms["login"] = async (fd) => {
  S.me = await S.api.login(fd.get("username"), fd.get("password"));
  location.hash = "";
  await refresh();
};

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  try { await fn(el, e); } catch (err) { console.error(err); toast(err.message || String(err), "bad"); }
});
document.addEventListener("change", async (e) => {
  const el = e.target.closest("[data-change]");
  if (!el) return;
  const fn = actions[el.dataset.change];
  try { await fn?.(el, e); } catch (err) { toast(err.message || String(err), "bad"); }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("form[data-form]");
  if (!f) return;
  e.preventDefault();
  const fn = forms[f.dataset.form];
  if (!fn) return;
  const btn = f.querySelector("button:not([type=button])");
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spin"></span> Đang xử lý…`; }
  try { await fn(new FormData(f), f); } catch (err) { console.error(err); toast(err.message || String(err), "bad"); }
  finally { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = label; } }
});
window.addEventListener("hashchange", () => { closeModal(); render(); window.scrollTo(0, 0); });
window.addEventListener("xaykenh:refresh", () => { S._keepScroll = true; refresh(true); });

// Tự làm mới 30 giây/lần (khi không gõ dở và không mở hộp thoại)
setInterval(() => {
  if (!S.me || document.getElementById("modal")) return;
  const a = document.activeElement;
  if (a && ["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName)) return;
  S._keepScroll = true; refresh(true);
}, 30000);

(async function boot() {
  try {
    registerSW();
    S.api = await createApi();
    S.me = await S.api.me();
    if (S.me) await refresh(); else render();
  } catch (e) {
    console.error(e);
    document.getElementById("app").innerHTML = `<div class="boot" style="padding:20px;text-align:center">Không khởi động được: ${esc(e.message || e)}<br><span class="muted small">Kiểm tra js/config.js (Supabase URL / anon key)</span></div>`;
  }
})();
