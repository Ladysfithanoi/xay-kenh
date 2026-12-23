// =====================================================================
//  TRANG ADMIN: Tổng quan · Duyệt video · Họp · Thành viên · Chặng · Điểm · Hũ · Cài đặt
// =====================================================================
import { S, refresh, go, render } from "./app.js";
import { esc, fmtN, fmtK, fmtVnd, fmtDate, fmtDateY, fmtTime, fmtDT, weekday, avatar, plat, statusTag, bar, icon, toast, openModal, closeModal, confirmBox, downloadCsv, zoomInfo } from "./ui.js";
import { dateRange, sortStages, addDays } from "./engine.js";
import { PLATFORMS, METRICS, CRITERIA, MEMBER_COLORS, DEFAULT_CONFIG, DEFAULT_STAGES } from "./defaults.js";
import { postThumb, checksList, memberById, channelById, stageCard, heatmap, postList, runSync, pushCard, channelProgress, unitTxt, shotList } from "./views-member.js";
import { perChannel } from "./engine.js";

export const views = {};
export const actions = {};
export const forms = {};

const players = () => S.data.members.filter((m) => m.role === "member" && m.active !== false);
const resultOf = (id) => S.calc.results.find((r) => r.member.id === id);
const cfg = () => S.data.config;
async function saveCfg(mut, msg = "Đã lưu cài đặt") {
  const c = structuredClone(cfg());
  mut(c);
  await S.api.saveConfig(c);
  toast(msg, "ok");
  S._keepScroll = true;
  await refresh();
}
const rows = (fd, names) => { const cols = names.map((n) => fd.getAll(n)); return (cols[0] || []).map((_, i) => Object.fromEntries(names.map((n, j) => [n, cols[j][i]]))); };
const todayMeetings = () => S.data.meetings.filter((m) => m.date === S.today);
const isOpen = (m) => m.status === "open" && m.closes_at > S.api.nowIso();
const attOf = (mid) => S.data.attendance.filter((a) => a.meeting_id === mid);

// Dòng động (thêm/xoá dòng trong form)
actions["row-add"] = (el) => {
  const list = document.querySelector(`[data-list="${el.dataset.list}"]`);
  const tpl = document.querySelector(`template[data-tpl="${el.dataset.list}"]`);
  list.appendChild(tpl.content.cloneNode(true));
};
actions["row-del"] = (el) => el.closest("[data-row]").remove();

// ---------------------------------------------------------------------
//  TỔNG QUAN
// ---------------------------------------------------------------------
views.admin = {
  admin: true,
  render(S) {
    const T = S.calc.team, c = cfg();
    const review = S.data.posts.filter((p) => p.status === "flagged" || p.status === "pending").length;
    const viewsWait = S.data.posts.filter((p) => p.status === "verified" && p.views > 0 && !p.views_verified).length;
    const tm = todayMeetings();
    const ci = tm.filter((m) => m.kind === "checkin"), co = tm.filter((m) => m.kind === "checkout");
    const attCount = (ms) => new Set(S.data.attendance.filter((a) => ms.some((m) => m.id === a.meeting_id)).map((a) => a.user_id)).size;
    const n = players().length;
    const res = S.calc.results;
    const noPost = res.filter((r) => r.today && !r.today.verified && !r.today.pending);
    const lowShot = c.program.require_shoot !== false ? res.filter((r) => r.today && r.today.shot < r.today.shootTarget / 2) : [];
    const noDrive = players().filter((m) => !m.drive_folder);
    const absent = ci.length ? res.filter((r) => !S.data.attendance.some((a) => a.user_id === r.member.id && ci.some((m) => m.id === a.meeting_id))) : [];
    const behind = res.filter((r) => r.stages.some((s) => s.result === "behind"));
    const last21 = T.byDay.slice(-21);
    const open = S.data.meetings.filter(isOpen);
    return `${S.data.needsInit ? `<div class="banner coral" style="margin-bottom:14px"><span class="e">⚙️</span><span class="grow">Chưa có cấu hình trong cơ sở dữ liệu. Khởi tạo cấu hình & 4 chặng mặc định để bắt đầu.</span><button class="btn sm ghost" data-act="init-defaults">Khởi tạo</button></div>` : ""}
    <div class="page-head spread wrap"><div><h1>Tổng quan</h1><p>${weekday(S.today)}, ${fmtDateY(S.today)} · ${T.started ? (T.ended ? "Chương trình đã kết thúc" : `Ngày ${T.dayIndex}/${T.daysTotal}${T.curStage ? ` · ${esc(T.curStage.emoji)} Chặng ${T.curStage.ord} ${esc(T.curStage.name)}` : ""}`) : `Còn ${dateRange(S.today, c.program.start_date).length - 1} ngày đến khi bắt đầu`}</p></div>
      <div class="row wrap">${open.length ? open.map((m) => `<a class="btn dark" href="#/live/${m.id}">${icon("screen", 18)} Chiếu mã ${m.kind === "checkin" ? "check-in" : "check-out"}</a>`).join("") :
        `<button class="btn" data-act="open-meeting" data-kind="checkin">${icon("cal", 18)} Mở họp đầu ngày</button><button class="btn ghost" data-act="open-meeting" data-kind="checkout">Mở họp cuối ngày</button>`}</div></div>
    <div class="kpis">
      ${c.program.require_shoot !== false ? `<div class="kpi ink"><div class="n num">${T.today.shot}/${T.today.shootTarget}</div><div class="l">Video đã quay hôm nay (cả đội)</div></div>` : ""}
      <div class="kpi ${c.program.require_shoot !== false ? "" : "ink"}"><div class="n num">${T.today.verified}/${T.today.target}</div><div class="l">${perChannel(c) ? "Video đạt chỉ tiêu hôm nay (cả đội)" : "Lượt đã duyệt hôm nay"}${T.today.pending ? ` · ${T.today.pending} chờ` : ""}</div></div>
      <div class="kpi"><div class="n num">${res.filter((r) => r.todayDone).length}/${n}</div><div class="l">Người xong chỉ tiêu</div></div>
      <a class="kpi" href="#/review" style="text-decoration:none;color:inherit"><div class="n num">${review}</div><div class="l">Lượt chờ/cần duyệt${viewsWait ? ` · ${viewsWait} view chờ` : ""}</div></a>
      <div class="kpi"><div class="n num">${ci.length ? attCount(ci) : "–"}/${n}</div><div class="l">Có mặt họp sáng</div></div>
      <div class="kpi"><div class="n num">${co.length ? attCount(co) : "–"}/${n}</div><div class="l">Có mặt họp chiều</div></div>
      <div class="kpi"><div class="n num">${fmtK(T.totalViews)}</div><div class="l">Tổng view đã xác thực</div></div>
    </div>

    <div class="sec-title"><span class="k">HÔM NAY</span><h2>Tiến độ từng người</h2></div>
    <div class="tbl-wrap"><table class="tbl"><tr><th>Thành viên</th>${c.program.require_shoot !== false ? `<th style="min-width:120px">Quay</th>` : ""}<th style="min-width:140px">Đăng</th><th>🔥</th><th>Họp</th><th>Chặng</th><th class="right">XP</th></tr>
    ${res.map((r) => {
      const d = r.today || { verified: 0, target: 0, pending: 0, shot: 0, shootTarget: 0 };
      const st = r.stages.find((s) => s.status === "active");
      const mt = (ms) => { if (!ms.length) return `<span class="muted">–</span>`; const a = S.data.attendance.find((x) => x.user_id === r.member.id && ms.some((m) => m.id === x.meeting_id)); return a ? `<span class="tag verified">${fmtTime(a.at)}</span>` : ms.some(isOpen) ? `<span class="tag pending">chờ</span>` : `<span class="tag rejected">vắng</span>`; };
      return `<tr style="cursor:pointer" data-act="member-detail" data-id="${r.member.id}"><td><div class="row">${avatar(r.member)}<div><div class="b">${esc(r.member.full_name)}</div><div class="xs muted">#${r.position} · ${r.rank.icon} ${esc(r.rank.name)}</div></div></div></td>
        ${c.program.require_shoot !== false ? `<td><div class="spread small b"><span class="num">🎬 ${d.shot || 0}/${d.shootTarget || 0}</span>${d.shootFull ? "✓" : ""}</div>${bar(d.shootTarget ? (d.shot || 0) / d.shootTarget : 0, "thin" + (d.shootFull ? " ok" : ""))}</td>` : ""}
        <td><div class="spread small b"><span class="num">${d.counted ?? d.verified}/${d.target}</span>${d.pending ? `<span class="tag pending">+${d.pending}</span>` : ""}${r.todayDone ? "✅" : ""}</div>${bar(d.target ? (d.counted ?? d.verified) / d.target : 0, "thin" + (r.todayDone ? " ok" : ""))}</td>
        <td class="b">${r.streak}</td><td><div class="row" style="gap:4px">${mt(ci)}${mt(co)}</div></td>
        <td>${st ? `<span class="tag ${st.result === "on_track" ? "verified" : "flagged"}">${st.result === "on_track" ? "đang đạt" : "chưa đạt"}</span>` : "–"} <span class="xs muted">🎟️${r.tickets}</span></td><td class="right b num">${fmtN(r.xp)}</td></tr>`;
    }).join("") || `<tr><td colspan="6" class="empty">Chưa có thành viên — <a href="#/members">tạo tài khoản</a></td></tr>`}</table></div>

    <div class="grid2" style="margin-top:14px">
      <div class="card"><div class="ct">21 ngày gần nhất · lượt duyệt / chỉ tiêu cả đội</div>
        ${last21.length ? `<div class="mini-bars">${last21.map((d) => `<div class="b ${d.date === S.today ? "today" : ""}" style="height:100%" title="${fmtDate(d.date)}: ${d.verified}/${d.target} · ${d.full} người đủ"><i style="height:${d.target ? Math.min(100, (d.verified / d.target) * 100) : 0}%"></i></div>`).join("")}</div>
        <div class="spread xs muted b" style="margin-top:4px"><span>${fmtDate(last21[0].date)}</span><span>${fmtDate(last21.at(-1).date)}</span></div>` : `<div class="empty">Chưa bắt đầu</div>`}</div>
      <div class="card"><div class="ct">Cần chú ý</div>
        ${noDrive.length && c.program.require_shoot !== false ? `<div class="small" style="margin-bottom:8px"><b>Chưa khai báo thư mục Drive:</b> ${noDrive.map((m) => esc(m.full_name)).join(", ")}</div>` : ""}
        ${lowShot.length ? `<div class="small" style="margin-bottom:8px"><b>Quay chưa được một nửa chỉ tiêu:</b> ${lowShot.map((r) => `${esc(r.member.full_name)} (${r.today.shot}/${r.today.shootTarget})`).join(", ")}</div>` : ""}
        ${noPost.length ? `<div class="small" style="margin-bottom:8px"><b>Chưa có lượt nào hôm nay:</b> ${noPost.map((r) => esc(r.member.full_name)).join(", ")}</div>` : ""}
        ${absent.length ? `<div class="small" style="margin-bottom:8px"><b>Vắng họp sáng:</b> ${absent.map((r) => esc(r.member.full_name)).join(", ")}</div>` : ""}
        ${behind.length ? `<div class="small" style="margin-bottom:8px"><b>Đang chưa đạt mục tiêu chặng:</b> ${behind.map((r) => esc(r.member.full_name)).join(", ")}</div>` : ""}
        ${review ? `<div class="small"><b>${review} lượt</b> cần duyệt — <a href="#/review">mở trang duyệt</a></div>` : ""}
        ${!noPost.length && !absent.length && !behind.length && !review && !lowShot.length && !noDrive.length ? `<div class="empty"><span class="e">✨</span>Mọi thứ đều ổn</div>` : ""}</div>
    </div>
    ${reportsToday()}
    <div class="row wrap" style="margin-top:16px"><button class="btn ghost sm" data-act="sync-all">${icon("refresh", 16)} Quét kênh YouTube & Facebook</button><button class="btn ghost sm" data-act="recheck">${icon("refresh", 16)} Quét lại video đã duyệt</button><button class="btn ghost sm" data-act="export" data-what="board">${icon("download", 16)} Xuất bảng xếp hạng</button><button class="btn ghost sm" data-act="export" data-what="posts">${icon("download", 16)} Xuất lượt đăng</button><button class="btn ghost sm" data-act="export" data-what="meetings">${icon("download", 16)} Xuất điểm danh & báo cáo</button></div>`;
  },
};
function reportsToday() {
  const tm = todayMeetings();
  if (!tm.length) return "";
  return `<div class="sec-title"><span class="k">BÁO CÁO HỌP</span><h2>Hôm nay mọi người nói gì</h2></div><div class="grid2">${tm.map((m) => `<div class="card"><div class="ct">${m.kind === "checkin" ? "Check-in · kế hoạch" : "Check-out · kết quả"} (${fmtTime(m.opened_at)})</div>
    ${attOf(m.id).map((a) => { const mm = memberById(a.user_id); return `<div style="padding:7px 0;border-bottom:1px solid var(--line2)"><div class="row small b">${avatar(mm)} ${esc(mm?.full_name)} <span class="muted xs">${fmtTime(a.at)}</span></div><div class="small" style="margin-top:3px;white-space:pre-wrap">${reportText(a.report)}</div></div>`; }).join("") || `<div class="empty">Chưa ai điểm danh</div>`}</div>`).join("")}</div>`;
}
const reportText = (r = {}) => r.manual ? `<span class="muted">(admin điểm danh thủ công)</span>` : [r.videos != null ? `🎬 ${r.videos} video` : "", r.plan ? `📝 ${esc(r.plan)}` : "", r.focus ? `🎯 ${esc(r.focus)}` : "", r.done ? `✅ ${esc(r.done)}` : "", r.blocker ? `⚠️ ${esc(r.blocker)}` : ""].filter(Boolean).join("\n");

actions["sync-all"] = (el) => runSync(el);
actions["init-defaults"] = async () => { await S.api.initDefaults(); toast("Đã khởi tạo cấu hình mặc định", "ok"); await refresh(); };
actions["recheck"] = async (el) => { el.disabled = true; el.innerHTML = `<span class="spin"></span> Đang quét…`; const r = await S.api.recheckAll(); toast(`Đã quét ${r.checked} bài · gỡ ${r.removed} bài không còn công khai`, "ok"); await refresh(); };
actions["export"] = (el) => {
  const w = el.dataset.what, D = S.data;
  if (w === "board") downloadCsv(`xep-hang-${S.today}.csv`, [["Hạng", "Họ tên", "XP", "Cấp", "Video quay", "Lượt duyệt", "Ngày trọn vẹn", "Chuỗi hiện tại", "Chuỗi dài nhất", "Vé chặng", "% họp", "Tổng view", "Thưởng dự kiến"],
    ...S.calc.results.map((r) => [r.position, r.member.full_name, r.xp, r.rank.name, r.shotTotal, r.verifiedTotal, r.fullDays, r.streak, r.maxStreak, r.tickets, r.meetingPct, r.totalViews, Math.round(S.calc.pot.byMember[r.member.id] || 0)])]);
  if (w === "posts") downloadCsv(`luot-dang-${S.today}.csv`, [["Ngày tính", "Thành viên", "Nền tảng", "Link", "Trạng thái", "Giờ đăng", "Giờ nộp", "Đúng khung", "View", "View đã xác thực", "Claude", "Vấn đề"],
    ...D.posts.map((p) => [p.program_date, memberById(p.user_id)?.full_name, p.platform, p.url, p.status, fmtDT(p.posted_at), fmtDT(p.submitted_at), p.on_time ? "có" : p.on_time === false ? "không" : "", p.views, p.views_verified ? "có" : "", p.ai?.summary || "", (p.checks?.problems || []).join(" | ")])]);
  if (w === "meetings") downloadCsv(`diem-danh-${S.today}.csv`, [["Ngày", "Buổi", "Mở lúc", "Thành viên", "Điểm danh lúc", "Báo cáo"],
    ...D.meetings.flatMap((m) => players().map((u) => { const a = D.attendance.find((x) => x.meeting_id === m.id && x.user_id === u.id); return [m.date, m.kind, fmtTime(m.opened_at), u.full_name, a ? fmtTime(a.at) : "vắng", a ? reportText(a.report).replace(/<[^>]+>/g, "") : ""]; }))]);
};

actions["member-detail"] = (el) => {
  const r = resultOf(el.dataset.id); if (!r) return;
  openModal(`<div class="spread"><div class="row">${avatar(r.member, "lg")}<div><h2 style="margin:0">${esc(r.member.full_name)}</h2><div class="muted small">#${r.position} · ${r.rank.icon} ${esc(r.rank.name)} · ${fmtN(r.xp)} XP · 🔥 ${r.streak} (max ${r.maxStreak}) · 🎟️ ${r.tickets}</div></div></div><button class="icon-btn" data-act="close-modal">✕</button></div>
    <div class="kpis" style="margin:14px 0">${[["Video quay", r.shotTotal], ["Lượt duyệt", r.verifiedTotal], ["Ngày trọn vẹn", r.fullDays], ["% họp", r.meetingPct + "%"], ["Tổng view", fmtK(r.totalViews)], ["Cần xem lại", r.flaggedTotal]].map(([l, v]) => `<div class="kpi"><div class="n">${v}</div><div class="l">${l}</div></div>`).join("")}</div>
    ${heatmap(r)}
    <div class="grid2" style="margin-top:14px">${r.stages.filter((s) => s.status !== "upcoming").map((s) => stageCard(s, r, { compact: true })).join("")}</div>
    <div class="sec-title"><h2>Lượt đăng gần nhất</h2></div><div class="card">${postList(r.posts.slice().sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1)).slice(0, 12))}</div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost sm" data-act="edit-member" data-id="${r.member.id}">Sửa thành viên</button></div>`, { wide: true });
};

// ---------------------------------------------------------------------
//  DUYỆT VIDEO
// ---------------------------------------------------------------------
views.review = {
  admin: true,
  render(S) {
    const F = S.ui.rf ||= { status: "flagged", member: "", platform: "", date: "" };
    if (S.ui.reviewFocus) { F.status = "all"; F.focus = S.ui.reviewFocus; S.ui.reviewFocus = null; }
    if (F.status === "shoot" && !F.focus) return reviewHead(F) + shootReview(F);
    let list = S.data.posts;
    if (F.focus) list = list.filter((p) => p.id === F.focus);
    else {
      if (F.status === "views") list = list.filter((p) => p.status === "verified" && p.views > 0 && !p.views_verified);
      else if (F.status !== "all") list = list.filter((p) => p.status === F.status);
      if (F.member) list = list.filter((p) => p.user_id === F.member);
      if (F.platform) list = list.filter((p) => p.platform === F.platform);
      if (F.date) list = list.filter((p) => p.program_date === F.date);
    }
    const cnt = (s) => S.data.posts.filter((p) => p.status === s).length;
    const total = list.length;
    list = list.slice(0, 60);
    return reviewHead(F, total) + `<div class="stack">${list.map(reviewCard).join("") || `<div class="card empty"><span class="e">✅</span>Không có lượt nào cần xử lý</div>`}</div>`;
  },
};
function reviewHead(F, total = null) {
  const cnt = (s) => S.data.posts.filter((p) => p.status === s).length;
  return `<div class="page-head spread wrap"><div><h1>Duyệt video</h1><p>Hệ thống tự duyệt bài đạt chuẩn. Ở đây xử lý bài bị đánh dấu, bài đang chờ và số view cần xác thực.</p></div>
      <div class="row wrap"><button class="btn" data-act="sync-all">${icon("refresh", 18)} Quét kênh YouTube & Facebook</button><button class="btn ghost" data-act="recheck">Quét lại bài đã duyệt</button></div></div>
    <div class="seg" style="margin-bottom:10px">${[["shoot", `🎬 Video quay${(S.data.productions || []).filter((p) => p.status === "duplicate" || p.status === "too_short").length ? ` (${(S.data.productions || []).filter((p) => p.status === "duplicate" || p.status === "too_short").length} cần xem)` : ""}`], ["flagged", `⚑ Cần xem lại (${cnt("flagged")})`], ["pending", `Đang chờ (${cnt("pending")})`], ["views", `View chờ duyệt (${S.data.posts.filter((p) => p.status === "verified" && p.views > 0 && !p.views_verified).length})`], ["verified", "Đã duyệt"], ["rejected", "Bị loại"], ["removed", "Đã gỡ"], ["all", "Tất cả"]].map(([k, t]) => `<button data-act="rf" data-k="status" data-v="${k}" class="${F.status === k && !F.focus ? "on" : ""}">${t}</button>`).join("")}</div>
    <div class="row wrap" style="margin-bottom:14px">
      <select class="in sm" style="width:auto" data-change="rf-sel" data-k="member"><option value="">Mọi thành viên</option>${players().map((m) => `<option value="${m.id}" ${F.member === m.id ? "selected" : ""}>${esc(m.full_name)}</option>`).join("")}</select>
      <select class="in sm" style="width:auto" data-change="rf-sel" data-k="platform"><option value="">Mọi nền tảng</option>${Object.entries(PLATFORMS).map(([k, v]) => `<option value="${k}" ${F.platform === k ? "selected" : ""}>${v.name}</option>`).join("")}</select>
      <input class="in sm" style="width:auto" type="date" value="${F.date}" data-change="rf-sel" data-k="date">
      ${F.member || F.platform || F.date || F.focus ? `<button class="btn sm ghost" data-act="rf-clear">Bỏ lọc</button>` : ""}
      ${total != null ? `<span class="muted small b">${total} lượt${total > 60 ? " (hiện 60)" : ""}</span>` : ""}</div>
    `;
}
function shootReview(F) {
  let list = (S.data.productions || []).slice();
  if (F.member) list = list.filter((p) => p.user_id === F.member);
  if (F.date) list = list.filter((p) => p.date === F.date);
  const bad = list.filter((p) => p.status !== "counted");
  const byKey = {};
  for (const p of list) (byKey[p.user_id + "|" + p.date] ||= []).push(p);
  const groups = Object.entries(byKey).sort((a, b) => (a[0].split("|")[1] < b[0].split("|")[1] ? 1 : -1)).slice(0, 40);
  return `<div class="card pad-l" style="margin-bottom:14px"><div class="ct">Cộng / trừ video quay thủ công</div>
      <form data-form="manual-shots" class="row wrap"><select class="in sm" name="user" style="width:auto" required>${players().map((m) => `<option value="${m.id}" ${F.member === m.id ? "selected" : ""}>${esc(m.full_name)}</option>`).join("")}</select>
      <input class="in sm" type="date" name="date" value="${F.date || S.today}" style="width:auto" required><input class="in sm" type="number" name="n" min="1" max="20" value="1" style="width:80px" required>
      <input class="in sm grow" name="note" placeholder="Lý do (VD: Drive lỗi, đã xem video trực tiếp)" style="width:220px"><button class="btn sm">Cộng video</button></form>
      <div class="hint">Dùng khi Drive gặp sự cố. Muốn trừ: bấm Loại ở từng video bên dưới.</div></div>
    ${bad.length ? `<div class="sec-title"><span class="k">CẦN XEM</span><h2>Video không được tính (${bad.length})</h2></div><div class="card">${bad.slice(0, 40).map((p) => shotRow(p)).join("")}</div>` : ""}
    <div class="sec-title"><span class="k">THEO NGÀY</span><h2>Video quay của từng người</h2></div>
    <div class="stack">${groups.map(([k, ps]) => { const [uid, date] = k.split("|"); const m = memberById(uid); const ok = ps.filter((p) => p.status === "counted").length;
      return `<details class="card"><summary class="spread" style="cursor:pointer"><span class="row">${avatar(m)}<b>${esc(m?.full_name)}</b><span class="muted small">${weekday(date)} ${fmtDate(date)}</span></span><span class="tag ${ok >= 10 ? "verified" : "flagged"}">🎬 ${ok} tính / ${ps.length} file</span></summary><div style="margin-top:8px">${ps.map((p) => shotRow(p)).join("")}</div></details>`; }).join("") || `<div class="card empty"><span class="e">🎬</span>Chưa có video quay nào</div>`}</div>`;
}
function shotRow(p) {
  const m = memberById(p.user_id);
  return `<div class="spread" style="padding:6px 0;border-bottom:1px solid var(--line2)"><div class="grow" style="min-width:0">${shotList([p])}<div class="xs muted">${esc(m?.full_name)} · ngày ${fmtDate(p.date)}${p.source === "manual" ? " · cộng tay" : ""}</div></div>
    <div class="row" style="flex:none">${p.status !== "counted" ? `<button class="btn sm ok" data-act="shot-set" data-id="${p.id}" data-s="counted">Tính</button>` : `<button class="btn sm bad" data-act="shot-set" data-id="${p.id}" data-s="rejected">Loại</button>`}${p.source === "manual" ? `<button class="icon-btn" data-act="shot-del" data-id="${p.id}">${icon("trash", 16)}</button>` : ""}</div></div>`;
}
actions["shot-set"] = async (el) => { await S.api.updateProduction(el.dataset.id, { status: el.dataset.s, note: el.dataset.s === "rejected" ? "Admin loại" : el.dataset.s === "counted" ? "Admin duyệt tính" : null }); toast("Đã cập nhật", "ok"); S._keepScroll = true; await refresh(); };
actions["shot-del"] = async (el) => { await S.api.deleteProduction(el.dataset.id); toast("Đã xoá"); S._keepScroll = true; await refresh(); };
forms["manual-shots"] = async (fd) => { await S.api.addManualShots(fd.get("user"), fd.get("date"), Number(fd.get("n")), fd.get("note")); toast(`Đã cộng ${fd.get("n")} video`, "ok"); S._keepScroll = true; await refresh(); };
function reviewCard(p) {
  const m = memberById(p.user_id), ch = channelById(p.channel_id);
  return `<div class="card"><div class="review">${postThumb(p)}
    <div style="min-width:0"><div class="row wrap">${statusTag(p.status)}<span class="tag line">ngày ${fmtDate(p.program_date)}</span>${p.on_time === false ? `<span class="tag line">ngoài khung giờ</span>` : ""}${p.views ? `<span class="tag ${p.views_verified ? "verified" : "pending"}">👁 ${fmtN(p.views)}${p.views_verified ? " ✓" : " chờ"}</span>` : ""}</div>
      <div class="b" style="margin-top:6px">${esc(p.title || "(chưa có tiêu đề)")}</div>
      <div class="small muted row wrap" style="gap:6px;margin-top:2px">${avatar(m)} <b>${esc(m?.full_name)}</b> · ${ch ? "@" + esc(ch.handle) : ""} · nộp ${fmtDT(p.submitted_at)} · <a href="${esc(p.url)}" target="_blank" rel="noopener">mở video ↗</a></div>
      ${checksList(p)}
      ${p.ai?.summary ? `<div class="aibox"><b>Claude${p.ai.verdict ? ` (${esc(p.ai.verdict)})` : ""}:</b> ${esc(p.ai.summary)}${p.ai.fraud_signals?.length ? `<br><b>Dấu hiệu:</b> ${p.ai.fraud_signals.map(esc).join(", ")}` : ""}</div>` : ""}
      ${p.ai?.views_check ? `<div class="aibox"><b>Claude đọc view:</b> ${esc(p.ai.views_check.summary || "")} ${p.ai.views_check.views_seen != null ? `(thấy ${fmtN(p.ai.views_check.views_seen)})` : ""}</div>` : ""}
      ${p.note ? `<div class="aibox"><b>Ghi chú:</b> ${esc(p.note)}</div>` : ""}</div>
    <div class="acts">
      ${p.status !== "verified" ? `<button class="btn ok sm" data-act="review-set" data-id="${p.id}" data-s="verified">${icon("check", 16)} Duyệt</button>` : ""}
      ${p.status === "verified" && p.views > 0 && !p.views_verified ? `<button class="btn ok sm" data-act="approve-views" data-id="${p.id}">Duyệt ${fmtK(p.views)} view</button>` : ""}
      ${p.status !== "rejected" ? `<button class="btn bad sm" data-act="review-reject" data-id="${p.id}">✕ Loại</button>` : ""}
      ${p.status === "verified" ? `<button class="btn ghost sm" data-act="review-set" data-id="${p.id}" data-s="flagged">⚑ Đánh dấu xem lại</button>` : ""}
      <button class="btn ghost sm" data-act="admin-reverify" data-id="${p.id}">${icon("refresh", 15)} Xác minh lại (Claude)</button>
      ${p.screenshot_path && p.screenshot_path !== "demo" || p.views_screenshot ? `<button class="btn ghost sm" data-act="show-shots" data-id="${p.id}">Xem ảnh chụp</button>` : ""}
      <button class="btn ghost sm" data-act="edit-post" data-id="${p.id}">${icon("edit", 15)} Sửa</button>
    </div></div></div>`;
}
actions["rf"] = (el) => { S.ui.rf[el.dataset.k] = el.dataset.v; S.ui.rf.focus = null; render(); };
actions["rf-sel"] = (el) => { S.ui.rf[el.dataset.k] = el.value; S.ui.rf.focus = null; render(); };
actions["rf-clear"] = () => { Object.assign(S.ui.rf, { member: "", platform: "", date: "", focus: null }); render(); };
actions["review-set"] = async (el) => { await S.api.updatePost(el.dataset.id, { status: el.dataset.s }); toast(el.dataset.s === "verified" ? "Đã duyệt" : "Đã cập nhật", "ok"); S._keepScroll = true; await refresh(); };
actions["approve-views"] = async (el) => { await S.api.updatePost(el.dataset.id, { views_verified: true }); toast("Đã duyệt số view", "ok"); S._keepScroll = true; await refresh(); };
actions["review-reject"] = (el) => {
  openModal(`<h2>Loại lượt đăng</h2><form data-form="reject" class="stack"><input type="hidden" name="id" value="${el.dataset.id}">
    <div><label class="f">Lý do (thành viên sẽ thấy)</label><textarea class="in" name="note" required placeholder="VD: Video đăng lại của tuần trước / sai kênh / không đúng chủ đề"></textarea></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="close-modal">Huỷ</button><button class="btn dark">Loại</button></div></form>`);
};
forms["reject"] = async (fd) => { await S.api.updatePost(fd.get("id"), { status: "rejected", note: fd.get("note") }); closeModal(); toast("Đã loại"); S._keepScroll = true; await refresh(); };
actions["admin-reverify"] = async (el) => { el.disabled = true; el.innerHTML = `<span class="spin"></span> Đang xác minh…`; const r = await S.api.verify(el.dataset.id); toast("Kết quả: " + (r?.status || "xong"), "ok"); S._keepScroll = true; await refresh(); };
actions["show-shots"] = async (el) => {
  const p = S.data.posts.find((x) => x.id === el.dataset.id);
  const a = p.screenshot_path && p.screenshot_path !== "demo" ? await S.api.shotUrl(p.screenshot_path) : null;
  const b = p.views_screenshot ? await S.api.shotUrl(p.views_screenshot) : null;
  openModal(`<div class="spread"><h2 style="margin:0">Ảnh chụp</h2><button class="icon-btn" data-act="close-modal">✕</button></div><div class="grid2" style="margin-top:12px">
    ${a ? `<div><div class="ct">Bài đăng</div><img src="${a}" style="width:100%;border-radius:12px;border:1px solid var(--line2)"></div>` : ""}
    ${b ? `<div><div class="ct">Số liệu view</div><img src="${b}" style="width:100%;border-radius:12px;border:1px solid var(--line2)"></div>` : ""}</div>`, { wide: true });
};
actions["edit-post"] = (el) => {
  const p = S.data.posts.find((x) => x.id === el.dataset.id);
  openModal(`<h2>Sửa lượt đăng</h2><form data-form="edit-post" class="stack"><input type="hidden" name="id" value="${p.id}">
    <div class="fields"><div><label class="f">Trạng thái</label><select class="in" name="status">${["pending", "verified", "flagged", "rejected", "removed"].map((s) => `<option value="${s}" ${p.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
    <div><label class="f">Tính cho ngày</label><input class="in" type="date" name="program_date" value="${p.program_date}"></div></div>
    <div class="fields"><div><label class="f">Lượt xem</label><input class="in" type="number" name="views" value="${p.views || 0}" min="0"></div>
    <div><label class="f">Khung giờ</label><select class="in" name="on_time"><option value="true" ${p.on_time !== false ? "selected" : ""}>Đúng khung giờ</option><option value="false" ${p.on_time === false ? "selected" : ""}>Ngoài khung giờ</option></select></div></div>
    <label class="check"><input type="checkbox" name="views_verified" ${p.views_verified ? "checked" : ""}> Số view đã xác thực</label>
    <div><label class="f">Ghi chú</label><textarea class="in" name="note">${esc(p.note || "")}</textarea></div>
    <div class="row" style="justify-content:space-between"><button type="button" class="btn bad sm" data-act="admin-del-post" data-id="${p.id}">${icon("trash", 15)} Xoá hẳn</button><div class="row"><button type="button" class="btn ghost" data-act="close-modal">Huỷ</button><button class="btn">Lưu</button></div></div></form>`);
};
forms["edit-post"] = async (fd) => {
  await S.api.updatePost(fd.get("id"), { status: fd.get("status"), program_date: fd.get("program_date"), views: Number(fd.get("views") || 0), on_time: fd.get("on_time") === "true", views_verified: !!fd.get("views_verified"), note: fd.get("note") || null });
  closeModal(); toast("Đã lưu", "ok"); S._keepScroll = true; await refresh();
};
actions["admin-del-post"] = async (el) => { if (!(await confirmBox("Xoá hẳn lượt đăng này khỏi hệ thống?", { ok: "Xoá", danger: true }))) return; await S.api.deletePost(el.dataset.id); closeModal(); toast("Đã xoá"); await refresh(); };

// ---------------------------------------------------------------------
//  HỌP — quản lý + màn hình chiếu mã
// ---------------------------------------------------------------------
views.ameet = {
  admin: true,
  render(S) {
    const M = cfg().meetings, n = players().length;
    const open = S.data.meetings.filter(isOpen);
    const list = S.data.meetings.slice(0, 40);
    const z = zoomInfo(M.zoom_url);
    return `<div class="page-head"><h1>Họp check-in / check-out</h1><p>Bấm Mở họp → Zoom tự bật → chia sẻ màn hình mã 4 số → thành viên bấm "Vào Zoom" trong app, nhập mã + báo cáo. Chỉ ai đang xem màn hình họp mới có mã.</p></div>
    <div class="card pad-l" style="margin-bottom:14px"><div class="spread wrap"><div class="ct" style="margin:0">Phòng họp Zoom</div>${z ? `<span class="tag verified">Đã kết nối · ID ${esc(z.pretty)}</span>` : `<span class="tag flagged">Chưa có link Zoom</span>`}</div>
      <form data-form="zoom-cfg" class="stack-s" style="margin-top:10px">
        <div><label class="f">Link phòng họp Zoom cố định</label><input class="in" name="zoom_url" value="${esc(M.zoom_url || "")}" placeholder="https://us05web.zoom.us/j/12345678901?pwd=…" inputmode="url">
          <div class="hint">Mở Zoom → <b>Cuộc họp</b> → <b>Phòng họp cá nhân</b> (Personal Room) → <b>Sao chép lời mời</b>, lấy dòng link bắt đầu bằng https. Nên dùng link có sẵn mật khẩu (<code>?pwd=</code>) để mọi người vào thẳng không phải gõ.</div></div>
        <label class="check"><input type="checkbox" name="zoom_auto_open" ${M.zoom_auto_open !== false ? "checked" : ""}> Bấm "Mở họp" thì tự bật Zoom trên máy admin</label>
        <div class="row wrap"><button class="btn sm">Lưu link Zoom</button>${z ? `<a class="btn sm ghost" href="${esc(z.url)}" target="_blank" rel="noopener">Thử mở Zoom</a>` : ""}</div></form></div>
    <div class="grid2">
      <div class="card pad-l"><div class="ct">Mở họp ngay</div>
        ${open.length ? open.map((m) => `<div class="spread" style="padding:8px 0;border-bottom:1px solid var(--line2)"><div><b>${m.kind === "checkin" ? "Họp đầu ngày" : "Họp cuối ngày"}</b><div class="small muted">Mở ${fmtTime(m.opened_at)} · đóng ${fmtTime(m.closes_at)} · ${attOf(m.id).length}/${n} đã điểm danh</div></div>
          <div class="row"><a class="btn sm dark" href="#/live/${m.id}">${icon("screen", 16)} Chiếu mã</a><button class="btn sm ghost" data-act="extend-meeting" data-id="${m.id}">+10′</button><button class="btn sm ghost" data-act="close-meeting" data-id="${m.id}">Đóng</button></div></div>`).join("")
          : `<p class="small muted">Chưa có cuộc họp nào đang mở.</p>`}
        <div class="row wrap" style="margin-top:12px"><button class="btn" data-act="open-meeting" data-kind="checkin">Mở họp đầu ngày</button><button class="btn ghost" data-act="open-meeting" data-kind="checkout">Mở họp cuối ngày</button></div></div>
      <div class="card pad-l"><div class="ct">Lịch & quy tắc họp</div><form data-form="meeting-cfg" class="stack-s">
        <div class="fields"><div><label class="f">Giờ họp đầu ngày</label><input class="in" type="time" name="checkin_time" value="${M.checkin_time}"></div><div><label class="f">Giờ họp cuối ngày</label><input class="in" type="time" name="checkout_time" value="${M.checkout_time}"></div></div>
        <label class="check"><input type="checkbox" name="auto_open" ${M.auto_open !== false ? "checked" : ""}> Đến giờ là <b>tự mở họp</b> và gửi thông báo cho cả đội</label>
        <div><label class="f">Ngày có họp</label><div class="row wrap">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="check"><input type="checkbox" name="days" value="${d}" ${(M.days || [0, 1, 2, 3, 4, 5, 6]).includes(d) ? "checked" : ""}>${["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d]}</label>`).join("")}</div></div>
        <div class="fields"><div><label class="f">Nhắc trước (phút)</label><input class="in" type="number" name="reminder_minutes" value="${M.reminder_minutes ?? 5}" min="0" max="60"><div class="hint">0 = không nhắc</div></div><div><label class="f">Đóng điểm danh sau (phút)</label><input class="in" type="number" name="close_minutes" value="${M.close_minutes}" min="5"></div><div><label class="f">Tính muộn sau (phút)</label><input class="in" type="number" name="late_minutes" value="${M.late_minutes}" min="0"></div><div><label class="f">Mã đổi mỗi (giây)</label><input class="in" type="number" name="code_seconds" value="${M.code_seconds}" min="10"></div></div>
        <button class="btn sm">Lưu lịch họp</button></form></div>
    </div>
    ${pushAdmin()}
    <div class="sec-title"><span class="k">CHỈ TIÊU HỌP</span><h2>Chuyên cần từng người</h2></div>
    <div class="tbl-wrap"><table class="tbl"><tr><th>Thành viên</th><th>Có mặt</th><th>Đúng giờ</th><th>Muộn</th><th>Vắng</th><th style="min-width:140px">Tỷ lệ</th></tr>
      ${S.calc.results.map((r) => `<tr><td><div class="row">${avatar(r.member)}<b>${esc(r.member.full_name)}</b></div></td><td class="b">${r.attended}/${r.meetingsHeld}</td><td>${r.attended - r.lateCount}</td><td>${r.lateCount}</td><td>${r.meetingsHeld - r.attended}</td><td><div class="small b">${r.meetingPct}%</div>${bar(r.meetingPct / 100, "thin")}</td></tr>`).join("")}</table></div>
    <div class="sec-title"><span class="k">LỊCH SỬ</span><h2>Các buổi họp</h2></div>
    <div class="tbl-wrap"><table class="tbl"><tr><th>Ngày</th><th>Buổi</th><th>Mở – đóng</th><th>Có mặt</th><th></th></tr>
      ${list.map((m) => `<tr><td class="b">${weekday(m.date)} ${fmtDate(m.date)}</td><td>${m.kind === "checkin" ? "Đầu ngày" : "Cuối ngày"} ${isOpen(m) ? `<span class="tag pending">đang mở</span>` : ""}</td><td>${fmtTime(m.opened_at)}–${fmtTime(m.closes_at)}</td><td class="b">${attOf(m.id).length}/${n}</td>
        <td class="right"><button class="btn sm ghost" data-act="meeting-detail" data-id="${m.id}">Điểm danh & báo cáo</button></td></tr>`).join("") || `<tr><td colspan="5" class="empty">Chưa có buổi họp</td></tr>`}</table></div>`;
  },
};
actions["open-meeting"] = async (el) => {
  // Mở Zoom ngay trong lúc bấm (trình duyệt chỉ cho mở tab mới khi người dùng vừa bấm)
  const z = zoomInfo(cfg().meetings.zoom_url);
  if (z && cfg().meetings.zoom_auto_open !== false) window.open(z.url, "_blank", "noopener");
  const id = await S.api.openMeeting(el.dataset.kind, cfg());
  S.api.notifyMeeting(id).catch(() => {});
  await refresh(); go("live/" + id);
};
actions["extend-meeting"] = async (el) => { const m = S.data.meetings.find((x) => x.id === el.dataset.id); await S.api.updateMeeting(m.id, { closes_at: new Date(Math.max(new Date(m.closes_at).getTime(), Date.now()) + 10 * 60000).toISOString(), status: "open" }); toast("Đã gia hạn 10 phút", "ok"); await refresh(); };
actions["close-meeting"] = async (el) => { await S.api.updateMeeting(el.dataset.id, { status: "closed" }); toast("Đã đóng điểm danh"); if (S.route === "live") go("ameet"); else await refresh(); };
forms["meeting-cfg"] = async (fd) => {
  const days = fd.getAll("days").map(Number);
  if (!days.length) throw new Error("Chọn ít nhất 1 ngày có họp");
  await saveCfg((c) => { Object.assign(c.meetings, { checkin_time: fd.get("checkin_time"), checkout_time: fd.get("checkout_time"), close_minutes: +fd.get("close_minutes"), late_minutes: +fd.get("late_minutes"), code_seconds: +fd.get("code_seconds"), auto_open: !!fd.get("auto_open"), days, reminder_minutes: +fd.get("reminder_minutes") || 0 }); }, "Đã lưu lịch họp");
};
function pushAdmin() {
  const subs = S.data.pushSubs || [];
  const on = players().filter((m) => subs.some((s) => s.user_id === m.id));
  const off = players().filter((m) => !subs.some((s) => s.user_id === m.id));
  return `<div class="sec-title"><span class="k">THÔNG BÁO</span><h2>Thông báo đẩy tới điện thoại</h2></div>
    <div class="grid2"><div class="card pad-l"><div class="ct">Ai đã bật thông báo · ${on.length}/${players().length}</div>
      ${on.length ? `<div class="row wrap">${on.map((m) => `<span class="tag verified">🔔 ${esc(m.full_name)}</span>`).join("")}</div>` : ""}
      ${off.length ? `<div class="small muted" style="margin-top:8px">Chưa bật: ${off.map((m) => esc(m.full_name)).join(", ")} — nhắc họ vào app bấm <b>Bật thông báo</b>.</div>` : ""}
      ${S.api.mode === "demo" ? `<div class="small muted" style="margin-top:8px">(Bản demo không có thiết bị thật đăng ký.)</div>` : ""}
      ${pushCard()}</div>
    <div class="card pad-l"><div class="ct">Gửi thông báo tới cả đội</div><form data-form="broadcast" class="stack-s">
      <div><label class="f">Tiêu đề</label><input class="in" name="title" maxlength="80" required placeholder="VD: 🔥 Còn 3 tiếng — ai chưa đủ 18 lượt nhanh lên!"></div>
      <div><label class="f">Nội dung</label><textarea class="in" name="body" maxlength="240" placeholder="(không bắt buộc)"></textarea></div>
      <button class="btn sm">Gửi ngay</button></form></div></div>`;
}
forms["broadcast"] = async (fd, f) => {
  const r = await S.api.broadcast(fd.get("title"), fd.get("body"));
  f.reset();
  toast(r?.demo ? "Demo: không gửi thật" : `Đã gửi tới ${r.sent} thiết bị${r.failed ? ` · lỗi ${r.failed}` : ""}`, r?.sent ? "ok" : "");
};
actions["admin-go-live"] = (el) => {
  const z = zoomInfo(cfg().meetings.zoom_url);
  if (z) window.open(z.url, "_blank", "noopener");
  closeModal(); go("live/" + el.dataset.id);
};
forms["zoom-cfg"] = async (fd) => {
  const url = String(fd.get("zoom_url") || "").trim();
  if (url && !zoomInfo(url)?.id) throw new Error("Link chưa đúng dạng Zoom — cần link kiểu https://…zoom.us/j/<số ID>?pwd=…");
  await saveCfg((c) => { c.meetings.zoom_url = url; c.meetings.zoom_auto_open = !!fd.get("zoom_auto_open"); }, url ? "Đã lưu link Zoom" : "Đã xoá link Zoom");
};
actions["meeting-detail"] = (el) => {
  const m = S.data.meetings.find((x) => x.id === el.dataset.id);
  const late = cfg().meetings.late_minutes;
  openModal(`<div class="spread"><h2 style="margin:0">${m.kind === "checkin" ? "Họp đầu ngày" : "Họp cuối ngày"} · ${fmtDateY(m.date)}</h2><button class="icon-btn" data-act="close-modal">✕</button></div>
    <p class="small muted">Mở ${fmtTime(m.opened_at)} · đóng ${fmtTime(m.closes_at)}. Tick để điểm danh thủ công (VD: mạng lỗi nhưng có mặt).</p>
    ${players().map((u) => { const a = S.data.attendance.find((x) => x.meeting_id === m.id && x.user_id === u.id); const isLate = a && new Date(a.at) - new Date(m.opened_at) > late * 60000;
      return `<div style="padding:8px 0;border-bottom:1px solid var(--line2)"><div class="spread"><label class="check">${avatar(u)}<input type="checkbox" data-change="manual-att" data-m="${m.id}" data-u="${u.id}" ${a ? "checked" : ""}> ${esc(u.full_name)}</label>${a ? `<span class="tag ${isLate ? "flagged" : "verified"}">${isLate ? "muộn " : ""}${fmtTime(a.at)}</span>` : `<span class="tag rejected">vắng</span>`}</div>${a ? `<div class="small" style="white-space:pre-wrap;margin:4px 0 0 42px">${reportText(a.report)}</div>` : ""}</div>`; }).join("")}
    <div class="row" style="justify-content:space-between;margin-top:14px"><button class="btn bad sm" data-act="delete-meeting" data-id="${m.id}">${icon("trash", 15)} Xoá buổi họp</button><button class="btn sm" data-act="close-modal">Xong</button></div>`, { wide: true });
};
actions["manual-att"] = async (el) => { const m = S.data.meetings.find((x) => x.id === el.dataset.m); await S.api.setAttendance(m.id, el.dataset.u, el.checked, m.opened_at); toast("Đã cập nhật điểm danh", "ok"); await refresh(); };
actions["delete-meeting"] = async (el) => { if (!(await confirmBox("Xoá buổi họp và toàn bộ điểm danh của buổi này?", { ok: "Xoá", danger: true }))) return; await S.api.deleteMeeting(el.dataset.id); closeModal(); await refresh(); };

views.live = {
  admin: true, bare: true,
  render(S) {
    const m = S.data.meetings.find((x) => x.id === S.params[0]);
    if (!m) return `<div class="fullscreen"><div class="empty">Không tìm thấy cuộc họp. <a href="#/ameet">Quay lại</a></div></div>`;
    const att = attOf(m.id), late = cfg().meetings.late_minutes;
    const z = zoomInfo(cfg().meetings.zoom_url);
    return `<div class="fullscreen"><div class="spread"><img src="assets/logo-horizontal.png" style="height:34px"><div class="row wrap">${z ? `<a class="btn sm" href="${esc(z.url)}" target="_blank" rel="noopener">${icon("screen", 15)} Mở Zoom</a>` : ""}<button class="btn sm ghost" data-act="extend-meeting" data-id="${m.id}">+10 phút</button><button class="btn sm ghost" data-act="close-meeting" data-id="${m.id}">Đóng điểm danh</button><a class="btn sm dark" href="#/ameet">Thoát</a></div></div>
      <div class="meet-live"><div class="ct" style="font-size:16px">${m.kind === "checkin" ? "HỌP ĐẦU NGÀY · CHECK-IN" : "HỌP CUỐI NGÀY · CHECK-OUT"} · ${fmtDateY(m.date)}</div>
        <div style="font-size:20px;font-weight:800">Mở app → <b>Họp</b> → nhập mã</div>
        <div class="code" id="live-code">····</div>
        <div class="timer">${bar(1)}</div><div class="small muted b" id="live-left">Mã đổi sau … giây</div>
        ${z ? `<div class="small b" style="margin-top:6px">Chưa vào Zoom? Zoom ID <span class="num">${esc(z.pretty)}</span>${z.pwd ? " · có sẵn mật khẩu trong nút Vào Zoom của app" : ""}</div>` : ""}
        <div class="small muted" style="margin-top:6px">Đóng điểm danh lúc ${fmtTime(m.closes_at)}${isOpen(m) ? "" : " — <b style='color:var(--bad)'>ĐÃ ĐÓNG</b>"}</div></div>
      <div style="max-width:1000px;margin:0 auto"><div class="spread"><h2>Đã điểm danh: ${att.length}/${players().length}</h2></div>
        <div class="att-grid" style="margin-top:10px">${players().map((u) => { const a = att.find((x) => x.user_id === u.id); const lt = a && new Date(a.at) - new Date(m.opened_at) > late * 60000;
          return `<div class="att ${a ? (lt ? "late" : "in") : ""}">${avatar(u)}<div><div>${esc(u.full_name)}</div><div class="xs muted">${a ? (lt ? "muộn " : "✓ ") + fmtTime(a.at) : "chưa"}</div></div></div>`; }).join("")}</div></div></div>`;
  },
  mount(S) {
    const id = S.params[0];
    const m = S.data.meetings.find((x) => x.id === id);
    if (!m) return;
    let left = 0, alive = true;
    const codeEl = document.getElementById("live-code"), leftEl = document.getElementById("live-left"), barEl = document.querySelector(".meet-live .xpbar > i");
    const fetchCode = async () => { try { const r = await S.api.meetingCode(id); codeEl.textContent = r.code; left = r.seconds_left; } catch (e) { codeEl.textContent = "lỗi"; } };
    fetchCode();
    const t = setInterval(() => { if (!alive) return; left--; if (left <= 0) fetchCode(); leftEl.textContent = `Mã đổi sau ${Math.max(0, left)} giây`; barEl.style.width = (Math.max(0, left) / m.code_seconds) * 100 + "%"; }, 1000);
    const poll = setInterval(() => { S._keepScroll = true; refresh(true); }, 5000);
    S.cleanup.push(() => { alive = false; clearInterval(t); clearInterval(poll); });
  },
};

// ---------------------------------------------------------------------
//  THÀNH VIÊN
// ---------------------------------------------------------------------
views.members = {
  admin: true,
  render(S) {
    const all = S.data.members;
    return `<div class="page-head spread wrap"><div><h1>Thành viên & tài khoản</h1><p>Cấp tài khoản, gán kênh, chỉ tiêu và khung giờ riêng, theo dõi đóng quỹ.</p></div><button class="btn" data-act="new-member">${icon("plus", 18)} Cấp tài khoản</button></div>
    <div class="tbl-wrap"><table class="tbl"><tr><th>Thành viên</th><th>Tên đăng nhập</th><th>Drive</th><th>Kênh</th><th>Chỉ tiêu riêng</th><th>Khung giờ riêng</th><th>Đã đóng quỹ</th><th>XP</th><th></th></tr>
    ${all.map((m) => { const ch = S.data.channels.filter((c) => c.user_id === m.id); const r = resultOf(m.id);
      return `<tr style="${m.active === false ? "opacity:.5" : ""}"><td><div class="row">${avatar(m)}<div><b>${esc(m.full_name)}</b>${m.role === "admin" ? ` <span class="tag ink">admin</span>` : ""}${m.active === false ? ` <span class="tag rejected">đã khoá</span>` : ""}</div></div></td>
        <td class="muted">${esc(m.username)}</td><td>${m.role === "member" ? (m.drive_folder ? `<a class="tag verified" href="${esc(m.drive_folder)}" target="_blank" rel="noopener">📁 có</a>` : `<span class="tag rejected">chưa</span>`) : ""}</td><td><div class="row" style="gap:3px">${ch.map((c) => `<span title="@${esc(c.handle)}">${plat(c.platform)}</span>`).join("") || `<span class="muted small">chưa có</span>`}</div></td>
        <td>${m.target_override ? `<b>${m.target_override}</b>/ngày` : `<span class="muted">theo chặng</span>`}</td><td>${m.windows_override?.length ? m.windows_override.map((w) => `${w.from}–${w.to}`).join(", ") : `<span class="muted">chung</span>`}</td>
        <td>${m.role === "member" ? `<label class="check"><input type="checkbox" data-change="toggle-paid" data-id="${m.id}" ${m.contribution_paid ? "checked" : ""}>${fmtVnd(cfg().pot.contribution)}</label>` : ""}</td>
        <td class="b num">${r ? fmtN(r.xp) : "–"}</td><td class="right" style="white-space:nowrap"><button class="btn sm ghost" data-act="edit-member" data-id="${m.id}">Sửa</button></td></tr>`; }).join("")}</table></div>
    <p class="small muted" style="margin-top:10px">Đăng nhập bằng tên đăng nhập (không cần email). ${S.api.mode === "demo" ? "Demo: mật khẩu mặc định là <b>demo</b>." : ""}</p>`;
  },
};
const genPw = () => Math.random().toString(36).slice(2, 6) + Math.floor(1000 + Math.random() * 9000);
actions["new-member"] = () => {
  openModal(`<h2>Cấp tài khoản mới</h2><form data-form="new-member" class="stack">
    <div><label class="f">Họ tên</label><input class="in" name="full_name" required placeholder="Nguyễn Thu Hà"></div>
    <div class="fields"><div><label class="f">Tên đăng nhập</label><input class="in" name="username" required pattern="[a-z0-9._\\-]{3,30}" placeholder="thuha" autocapitalize="none"><div class="hint">chữ thường không dấu, số, . _ -</div></div>
    <div><label class="f">Mật khẩu</label><input class="in" name="password" required minlength="6" value="${genPw()}"></div></div>
    <div class="fields"><div><label class="f">Vai trò</label><select class="in" name="role"><option value="member">Thành viên</option><option value="admin">Admin</option></select></div>
    <div><label class="f">Màu đại diện</label><select class="in" name="color">${MEMBER_COLORS.map((c, i) => `<option value="${c}" ${i === players().length % MEMBER_COLORS.length ? "selected" : ""} style="color:${c}">● ${c}</option>`).join("")}</select></div></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="close-modal">Huỷ</button><button class="btn">Tạo tài khoản</button></div></form>`);
};
forms["new-member"] = async (fd) => {
  const b = Object.fromEntries(fd);
  await S.api.adminUsers({ action: "create", ...b, username: b.username.toLowerCase() });
  closeModal();
  openModal(`<h2>Đã tạo tài khoản ✓</h2><p>Gửi thông tin này cho <b>${esc(b.full_name)}</b>:</p><div class="card blush"><div>Link: <b>${esc(location.origin + location.pathname)}</b></div><div>Tên đăng nhập: <b>${esc(b.username.toLowerCase())}</b></div><div>Mật khẩu: <b>${esc(b.password)}</b></div></div><p class="small muted">Tiếp theo: bấm Sửa ở dòng của họ để thêm kênh TikTok/YouTube/Facebook.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="close-modal">Xong</button></div>`);
  await refresh();
};
actions["toggle-paid"] = async (el) => { await S.api.updateProfile(el.dataset.id, { contribution_paid: el.checked }); toast(el.checked ? "Đã ghi nhận đóng quỹ" : "Đã bỏ ghi nhận", "ok"); S._keepScroll = true; await refresh(); };
actions["edit-member"] = (el) => {
  const m = memberById(el.dataset.id);
  const ch = S.data.channels.filter((c) => c.user_id === m.id);
  openModal(`<div class="spread"><h2 style="margin:0">${esc(m.full_name)}</h2><button class="icon-btn" data-act="close-modal">✕</button></div>
    <form data-form="edit-member" class="stack" style="margin-top:12px"><input type="hidden" name="id" value="${m.id}">
      <div class="fields"><div><label class="f">Họ tên</label><input class="in" name="full_name" value="${esc(m.full_name)}" required></div>
      <div><label class="f">Màu</label><select class="in" name="color">${MEMBER_COLORS.map((c) => `<option value="${c}" ${m.color === c ? "selected" : ""}>● ${c}</option>`).join("")}</select></div>
      <div><label class="f">Vai trò</label><select class="in" name="role"><option value="member" ${m.role === "member" ? "selected" : ""}>Thành viên</option><option value="admin" ${m.role === "admin" ? "selected" : ""}>Admin</option></select></div></div>
      <div class="fields"><div><label class="f">Chỉ tiêu riêng (${perChannel(cfg()) ? "video/kênh/ngày" : "lượt/ngày"})</label><input class="in" type="number" min="1" name="target_override" value="${m.target_override || ""}" placeholder="để trống = theo chặng"><div class="hint">Dùng khi một người làm ít/nhiều nền tảng hơn</div></div>
      <div><label class="f">Khung giờ đăng riêng</label><input class="in" name="windows" value="${esc((m.windows_override || []).map((w) => `${w.from}-${w.to}`).join(", "))}" placeholder="VD: 05:30-08:00, 20:00-23:00"><div class="hint">để trống = khung giờ chung</div></div></div>
      <div><label class="f">Thư mục Google Drive nộp video đã quay</label><input class="in" name="drive_folder" value="${esc(m.drive_folder || "")}" placeholder="https://drive.google.com/drive/folders/…"><div class="hint">Thư mục phải chia sẻ "Bất kỳ ai có đường liên kết – Người xem"</div></div>
      <label class="check"><input type="checkbox" name="contribution_paid" ${m.contribution_paid ? "checked" : ""}> Đã đóng quỹ ${fmtVnd(cfg().pot.contribution)}</label>
      <button class="btn">Lưu thông tin</button></form>
    <div class="divider"></div><div class="ct">Kênh đăng ký (dùng để xác minh video)</div>
    ${ch.map((c) => `<div class="spread" style="padding:6px 0;border-bottom:1px solid var(--line2)"><span class="row">${plat(c.platform)}<b>@${esc(c.handle)}</b><span class="muted small">${esc(c.label || "")}${c.external_id ? " · ID " + esc(c.external_id) : ""}${c.last_synced_at ? " · quét " + fmtDT(c.last_synced_at) : ""}</span></span><button class="icon-btn" data-act="del-channel" data-id="${c.id}">${icon("trash", 17)}</button></div>`).join("") || `<p class="small muted">Chưa có kênh.</p>`}
    <form data-form="add-channel" class="row wrap" style="margin-top:10px"><input type="hidden" name="user_id" value="${m.id}">
      <select class="in sm" name="platform" style="width:auto">${Object.entries(PLATFORMS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("")}</select>
      <input class="in sm grow" name="handle" required placeholder="@tenkenh / tên Page" style="width:140px"><input class="in sm grow" name="external_id" placeholder="ID kênh/Page (tuỳ chọn)" style="width:150px"><input class="in sm grow" name="label" placeholder="ghi chú" style="width:110px"><button class="btn sm">Thêm kênh</button></form>
    <div class="divider"></div><div class="ct">Tài khoản</div>
    <form data-form="reset-pw" class="row wrap"><input type="hidden" name="id" value="${m.id}"><input class="in sm" name="password" minlength="6" required value="${genPw()}" style="width:160px"><button class="btn sm ghost">Đặt lại mật khẩu</button></form>
    <div class="row wrap" style="margin-top:10px"><button class="btn sm ghost" data-act="toggle-active" data-id="${m.id}" data-v="${m.active === false ? 1 : 0}">${m.active === false ? "Mở khoá tài khoản" : "Khoá tài khoản"}</button>${m.id !== S.me.id ? `<button class="btn sm bad" data-act="delete-member" data-id="${m.id}">${icon("trash", 15)} Xoá tài khoản</button>` : ""}</div>`, { wide: true });
};
forms["edit-member"] = async (fd) => {
  const ws = String(fd.get("windows") || "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => { const [from, to] = s.split("-").map((x) => x.trim().padStart(5, "0")); return { from, to }; });
  if (ws.some((w) => !/^\d\d:\d\d$/.test(w.from) || !/^\d\d:\d\d$/.test(w.to))) throw new Error("Khung giờ dạng 06:00-09:00, cách nhau bằng dấu phẩy");
  await S.api.updateProfile(fd.get("id"), { full_name: fd.get("full_name"), color: fd.get("color"), role: fd.get("role"), target_override: fd.get("target_override") ? Number(fd.get("target_override")) : null, windows_override: ws.length ? ws : null, contribution_paid: !!fd.get("contribution_paid"), drive_folder: String(fd.get("drive_folder") || "").trim() || null });
  closeModal(); toast("Đã lưu", "ok"); await refresh();
};
forms["reset-pw"] = async (fd) => { await S.api.adminUsers({ action: "reset_password", user_id: fd.get("id"), password: fd.get("password") }); toast(`Mật khẩu mới: ${fd.get("password")}`, "ok"); };
actions["toggle-active"] = async (el) => { await S.api.adminUsers({ action: "set_active", user_id: el.dataset.id, active: el.dataset.v === "1" }); closeModal(); toast("Đã cập nhật", "ok"); await refresh(); };
actions["delete-member"] = async (el) => { if (!(await confirmBox("Xoá tài khoản này cùng toàn bộ lượt đăng & điểm danh? Không hoàn tác được.", { ok: "Xoá vĩnh viễn", danger: true }))) return; await S.api.adminUsers({ action: "delete", user_id: el.dataset.id }); closeModal(); toast("Đã xoá"); await refresh(); };

// ---------------------------------------------------------------------
//  CHẶNG & MỤC TIÊU
// ---------------------------------------------------------------------
const goalRow = (g = {}) => `<div class="item" data-row style="grid-template-columns:1.3fr .6fr 1.6fr auto">
  <div><label class="f xs">Chỉ số</label><select class="in sm" name="g_metric">${Object.entries(METRICS).map(([k, v]) => `<option value="${k}" ${g.metric === k ? "selected" : ""}>${v.label}</option>`).join("")}</select></div>
  <div><label class="f xs">Tối thiểu</label><input class="in sm" type="number" name="g_value" value="${g.value ?? ""}" required></div>
  <div><label class="f xs">Mô tả hiển thị</label><input class="in sm" name="g_label" value="${esc(g.label || "")}" placeholder="VD: Đủ chỉ tiêu ≥ 80% số ngày"></div>
  <button type="button" class="icon-btn" data-act="row-del">${icon("trash", 17)}</button></div>`;
views.stages = {
  admin: true,
  render(S) {
    const st = sortStages(S.data.stages), P = cfg().program;
    const covered = new Set(st.flatMap((s) => dateRange(s.start_date, s.end_date)));
    const gaps = dateRange(P.start_date, P.end_date).filter((d) => !covered.has(d));
    const overlaps = st.some((s, i) => st.slice(i + 1).some((t) => t.start_date <= s.end_date && t.end_date >= s.start_date));
    return `<div class="page-head spread wrap"><div><h1>Chặng & mục tiêu</h1><p>Thêm/bớt chặng, đổi ngày, chỉ tiêu mỗi ngày và các mục tiêu phải đạt để nhận vé chặng.</p></div><button class="btn" data-act="add-stage">${icon("plus", 18)} Thêm chặng</button></div>
    ${gaps.length ? `<div class="banner blush" style="margin-bottom:12px"><span class="e">⚠️</span>${gaps.length} ngày chưa thuộc chặng nào (${fmtDate(gaps[0])}${gaps.length > 1 ? "…" + fmtDate(gaps.at(-1)) : ""}) — những ngày này dùng chỉ tiêu mặc định ${P.default_daily_target} lượt.</div>` : ""}
    ${overlaps ? `<div class="banner coral" style="margin-bottom:12px"><span class="e">⚠️</span>Có chặng bị chồng ngày — chỉ tiêu sẽ lấy theo chặng bắt đầu sớm hơn.</div>` : ""}
    <template data-tpl="goals">${goalRow()}</template>
    <div class="stack">${st.map((s) => `<div class="card pad-l"><form data-form="save-stage" class="stack-s"><input type="hidden" name="id" value="${s.id}">
      <div class="fields" style="grid-template-columns:70px 80px 1fr 150px 150px 110px 110px">
        <div><label class="f">Thứ tự</label><input class="in" type="number" name="ord" value="${s.ord}"></div>
        <div><label class="f">Biểu tượng</label><input class="in" name="emoji" value="${esc(s.emoji)}"></div>
        <div><label class="f">Tên chặng</label><input class="in" name="name" value="${esc(s.name)}" required></div>
        <div><label class="f">Từ ngày</label><input class="in" type="date" name="start_date" value="${s.start_date}" required></div>
        <div><label class="f">Đến ngày</label><input class="in" type="date" name="end_date" value="${s.end_date}" required></div>
        <div><label class="f">${perChannel(cfg()) ? "Video/kênh/ngày" : "Lượt/ngày"}</label><input class="in" type="number" min="1" name="daily_target" value="${s.daily_target}" required></div>
        <div><label class="f">Quay/ngày</label><input class="in" type="number" min="0" name="shoot_target" value="${s.shoot_target ?? cfg().program.default_shoot_target ?? 10}"></div></div>
      <div><label class="f">Phần thưởng hiển thị</label><input class="in" name="reward" value="${esc(s.reward || "")}"></div>
      <div class="spread" style="margin-top:6px"><label class="f" style="margin:0">Mục tiêu để qua chặng (đạt tất cả)</label><button type="button" class="btn sm soft" data-act="row-add" data-list="goals-${s.id}">+ Thêm mục tiêu</button></div>
      <div class="list-edit" data-list="goals-${s.id}">${(s.goals || []).map(goalRow).join("")}</div>
      <div class="row" style="justify-content:space-between"><span class="small muted">${dateRange(s.start_date, s.end_date).length} ngày · đạt ${S.calc.results.filter((r) => ["passed", "on_track"].includes(r.stages.find((x) => x.stage.id === s.id)?.result)).length}/${S.calc.results.length} người</span>
        <div class="row"><button type="button" class="btn sm bad" data-act="del-stage" data-id="${s.id}">${icon("trash", 15)} Xoá chặng</button><button class="btn sm">Lưu chặng</button></div></div></form></div>`).join("") || `<div class="card empty">Chưa có chặng. <button class="btn sm" data-act="reset-stages">Tạo 4 chặng mặc định</button></div>`}</div>`;
  },
};
// mỗi danh sách mục tiêu dùng chung 1 template
actions["row-add"] = ((orig) => (el) => {
  if (el.dataset.list.startsWith("goals-")) { document.querySelector(`[data-list="${el.dataset.list}"]`).insertAdjacentHTML("beforeend", goalRow()); return; }
  orig(el);
})(actions["row-add"]);
forms["save-stage"] = async (fd) => {
  const goals = rows(fd, ["g_metric", "g_value", "g_label"]).map((g) => ({ metric: g.g_metric, value: Number(g.g_value), label: g.g_label || `${METRICS[g.g_metric].label} ≥ ${g.g_value}` }));
  if (fd.get("end_date") < fd.get("start_date")) throw new Error("Ngày kết thúc phải sau ngày bắt đầu");
  await S.api.saveStage({ id: fd.get("id"), ord: Number(fd.get("ord")), emoji: fd.get("emoji"), name: fd.get("name"), start_date: fd.get("start_date"), end_date: fd.get("end_date"), daily_target: Number(fd.get("daily_target")), shoot_target: fd.get("shoot_target") === "" ? null : Number(fd.get("shoot_target")), reward: fd.get("reward"), goals });
  toast("Đã lưu chặng", "ok"); S._keepScroll = true; await refresh();
};
actions["add-stage"] = async () => {
  const st = sortStages(S.data.stages), last = st.at(-1), P = cfg().program;
  const start = last ? addDays(last.end_date, 1) : P.start_date;
  await S.api.saveStage({ ord: (last?.ord || 0) + 1, emoji: "🚩", name: "Chặng mới", start_date: start, end_date: addDays(start, 6), daily_target: P.default_daily_target, shoot_target: P.default_shoot_target, reward: `Vé chặng ${(last?.ord || 0) + 1}`, goals: [{ metric: "full_day_pct", value: 80, label: "Đủ chỉ tiêu ≥ 80% số ngày" }] });
  toast("Đã thêm chặng — chỉnh ngày và mục tiêu rồi bấm Lưu", "ok"); await refresh(); window.scrollTo(0, document.body.scrollHeight);
};
actions["del-stage"] = async (el) => { if (!(await confirmBox("Xoá chặng này?", { ok: "Xoá", danger: true }))) return; await S.api.deleteStage(el.dataset.id); toast("Đã xoá chặng"); await refresh(); };
actions["reset-stages"] = async () => { for (const s of DEFAULT_STAGES) await S.api.saveStage(structuredClone(s)); await refresh(); };

// ---------------------------------------------------------------------
//  ĐIỂM & CẤP BẬC
// ---------------------------------------------------------------------
views.scoring = {
  admin: true,
  render() {
    const X = cfg().xp, R = cfg().ranks;
    const num = (n, l, h = "") => `<div><label class="f">${l}</label><input class="in" type="number" name="${n}" value="${X[n]}" required>${h ? `<div class="hint">${h}</div>` : ""}</div>`;
    const ms = (m = {}) => `<div class="item" data-row style="grid-template-columns:1fr 1fr auto"><div><label class="f xs">Từ số view</label><input class="in sm" type="number" name="m_views" value="${m.views ?? ""}" required></div><div><label class="f xs">XP thưởng</label><input class="in sm" type="number" name="m_xp" value="${m.xp ?? ""}" required></div><button type="button" class="icon-btn" data-act="row-del">${icon("trash", 17)}</button></div>`;
    const rk = (r = {}) => `<div class="item" data-row style="grid-template-columns:70px 1fr 1fr auto"><div><label class="f xs">Icon</label><input class="in sm" name="r_icon" value="${esc(r.icon || "⭐")}"></div><div><label class="f xs">Tên cấp</label><input class="in sm" name="r_name" value="${esc(r.name || "")}" required></div><div><label class="f xs">Từ XP</label><input class="in sm" type="number" name="r_xp" value="${r.xp ?? ""}" required></div><button type="button" class="icon-btn" data-act="row-del">${icon("trash", 17)}</button></div>`;
    const P = cfg().program;
    const postsDay = perChannel(cfg()) ? Number(P.default_daily_target) * Number(P.channels_required || 6) : Number(P.default_daily_target);
    const shootDay = P.require_shoot !== false ? Number(P.default_shoot_target || 0) : 0;
    const maxDay = (X.shoot_video || 0) * shootDay + X.post_ontime * postsDay + X.full_day + X.streak_cap + X.meeting * 2;
    return `<div class="page-head"><h1>Điểm & cấp bậc</h1><p>Đổi số điểm ở đây — bảng xếp hạng tính lại ngay cho toàn bộ dữ liệu cũ.</p></div>
    <template data-tpl="ms">${ms()}</template><template data-tpl="rk">${rk()}</template>
    <form data-form="save-scoring" class="stack">
      <div class="card pad-l"><div class="ct">XP hằng ngày</div><div class="fields">
        ${num("shoot_video", "Mỗi video quay được tính")}${num("post_ontime", "Lượt đăng đúng khung giờ")}${num("post_late", "Lượt đăng ngoài khung giờ")}${num("full_day", "Ngày trọn vẹn (đủ chỉ tiêu)")}
        ${num("streak_per_day", "Chuỗi lửa: XP × số ngày", "VD 5 → ngày thứ 3 liên tiếp +15")}${num("streak_cap", "Trần XP chuỗi mỗi ngày")}
        ${num("meeting", "Có mặt họp đúng giờ")}${num("meeting_late", "Có mặt họp nhưng muộn")}${num("stage_pass", "Qua 1 chặng (vé)")}</div>
        <div class="small muted" style="margin-top:10px">Một ngày hoàn hảo (${shootDay ? `${shootDay} video quay + ` : ""}${postsDay} lượt đúng giờ + 2 buổi họp + chuỗi tối đa) ≈ <b>${maxDay} XP</b> · ${dateRange(S.data.config.program.start_date, S.data.config.program.end_date).length} ngày ≈ <b>${fmtN(maxDay * dateRange(S.data.config.program.start_date, S.data.config.program.end_date).length)} XP</b>.</div></div>
      <div class="card pad-l"><div class="spread"><div class="ct" style="margin:0">Mốc view mỗi video (lấy mốc cao nhất)</div><button type="button" class="btn sm soft" data-act="row-add" data-list="ms">+ Thêm mốc</button></div><div class="list-edit" data-list="ms" style="margin-top:10px">${X.view_milestones.map(ms).join("")}</div></div>
      <div class="card pad-l"><div class="spread"><div class="ct" style="margin:0">Cấp bậc</div><button type="button" class="btn sm soft" data-act="row-add" data-list="rk">+ Thêm cấp</button></div><div class="list-edit" data-list="rk" style="margin-top:10px">${R.map(rk).join("")}</div></div>
      <button class="btn lg">Lưu điểm & cấp bậc</button></form>`;
  },
};
forms["save-scoring"] = async (fd) => saveCfg((c) => {
  for (const k of ["shoot_video", "post_ontime", "post_late", "full_day", "streak_per_day", "streak_cap", "meeting", "meeting_late", "stage_pass"]) c.xp[k] = Number(fd.get(k));
  c.xp.view_milestones = rows(fd, ["m_views", "m_xp"]).map((m) => ({ views: Number(m.m_views), xp: Number(m.m_xp) })).sort((a, b) => a.views - b.views);
  c.ranks = rows(fd, ["r_icon", "r_name", "r_xp"]).map((r) => ({ icon: r.r_icon, name: r.r_name, xp: Number(r.r_xp) })).sort((a, b) => a.xp - b.xp);
});

// ---------------------------------------------------------------------
//  HŨ THƯỞNG
// ---------------------------------------------------------------------
views.pot = {
  admin: true,
  render(S) {
    const P = cfg().pot, pot = S.calc.pot;
    const aw = (a = {}) => `<div class="item" data-row style="grid-template-columns:60px 1.6fr 80px 1.6fr 80px auto"><input type="hidden" name="a_id" value="${esc(a.id || "a" + Math.random().toString(36).slice(2, 7))}">
      <div><label class="f xs">Icon</label><input class="in sm" name="a_icon" value="${esc(a.icon || "🏅")}"></div><div><label class="f xs">Tên giải</label><input class="in sm" name="a_name" value="${esc(a.name || "")}" required></div>
      <div><label class="f xs">% hũ</label><input class="in sm" type="number" step="0.5" name="a_pct" value="${a.pct ?? ""}" required></div>
      <div><label class="f xs">Tiêu chí</label><select class="in sm" name="a_criterion">${Object.entries(CRITERIA).map(([k, v]) => `<option value="${k}" ${a.criterion === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div><label class="f xs">Hạng (nếu theo hạng)</label><input class="in sm" type="number" min="1" name="a_rank" value="${a.rank ?? 1}"></div><button type="button" class="icon-btn" data-act="row-del">${icon("trash", 17)}</button></div>`;
    return `<div class="page-head"><h1>Hũ thưởng</h1><p>Quỹ góp chung, chia khi kết thúc. Thành viên luôn thấy số tiền dự kiến của mình để có động lực.</p></div>
    <template data-tpl="aw">${aw()}</template>
    <div class="grid2"><form data-form="save-pot" class="stack">
      <div class="card pad-l"><div class="ct">Quỹ</div><div class="fields"><div><label class="f">Mỗi người góp (đ)</label><input class="in" type="number" step="10000" name="contribution" value="${P.contribution}" required></div>
        <div><label class="f">Tiền không ai đạt dồn sang</label><select class="in" name="fallback">${Object.entries(CRITERIA).filter(([k]) => k !== "rank").map(([k, v]) => `<option value="${k}" ${P.fallback === k ? "selected" : ""}>${v}</option>`).join("")}</select></div></div>
        <label class="check" style="margin-top:10px"><input type="checkbox" name="count_only_paid" ${P.count_only_paid ? "checked" : ""}> Chỉ người đã đóng quỹ mới được tính vào hũ & nhận thưởng</label></div>
      <div class="card pad-l"><div class="spread"><div class="ct" style="margin:0">Các giải · tổng <span id="pct-sum">${pot.sumPct}</span>%</div><button type="button" class="btn sm soft" data-act="row-add" data-list="aw">+ Thêm giải</button></div>
        <div class="list-edit" data-list="aw" style="margin-top:10px">${P.awards.map(aw).join("")}</div>
        <div class="hint">Tổng nên = 100%. Phần thiếu sẽ dồn sang mục "dồn sang" ở trên.</div></div>
      <button class="btn lg">Lưu hũ thưởng</button></form>
    <div class="stack">${potCardAdmin()}
      <div class="card"><div class="ct">Đóng quỹ</div>${players().map((m) => `<div class="spread" style="padding:6px 0;border-bottom:1px solid var(--line2)"><span class="row">${avatar(m)}<b>${esc(m.full_name)}</b></span><label class="check"><input type="checkbox" data-change="toggle-paid" data-id="${m.id}" ${m.contribution_paid ? "checked" : ""}>đã đóng</label></div>`).join("")}
        <div class="small muted" style="margin-top:8px">Đã thu: <b>${fmtVnd(players().filter((m) => m.contribution_paid).length * P.contribution)}</b> / ${fmtVnd(players().length * P.contribution)}</div></div></div></div>`;
  },
};
function potCardAdmin() {
  const pot = S.calc.pot;
  return `<div class="card ink"><div class="ct" style="color:var(--blush)">${pot.projected ? "DỰ KIẾN NẾU KẾT THÚC HÔM NAY" : "KẾT QUẢ CHIA THƯỞNG"}</div><div style="font-size:34px;font-weight:900">${fmtVnd(pot.total)}</div>
    ${S.calc.results.map((r) => `<div class="spread" style="padding:7px 0;border-top:1px solid #5a4546"><span class="row">${avatar(r.member)}<span><b>${esc(r.member.full_name)}</b><br><span class="xs" style="color:#d9c3c3">${pot.awards.filter((a) => a.winners.includes(r.member.id)).map((a) => a.icon + " " + esc(a.name)).join(" · ") || (pot.fallbackWinners.includes(r.member.id) ? "phần dồn" : "—")}</span></span></span><b class="num">${fmtVnd(pot.byMember[r.member.id] || 0)}</b></div>`).join("")}</div>`;
}
forms["save-pot"] = async (fd) => saveCfg((c) => {
  c.pot.contribution = Number(fd.get("contribution"));
  c.pot.fallback = fd.get("fallback");
  c.pot.count_only_paid = !!fd.get("count_only_paid");
  c.pot.awards = rows(fd, ["a_id", "a_icon", "a_name", "a_pct", "a_criterion", "a_rank"]).map((a) => ({ id: a.a_id, icon: a.a_icon, name: a.a_name, pct: Number(a.a_pct), criterion: a.a_criterion, rank: Number(a.a_rank) || 1 }));
});

// ---------------------------------------------------------------------
//  CÀI ĐẶT: chương trình, khung giờ, xác minh, demo
// ---------------------------------------------------------------------
views.settings = {
  admin: true,
  render(S) {
    const c = cfg(), P = c.program, V = c.verification;
    const win = (w = {}) => `<div class="item" data-row style="grid-template-columns:1fr 1fr 1fr auto"><div><label class="f xs">Tên</label><input class="in sm" name="w_label" value="${esc(w.label || "")}"></div><div><label class="f xs">Từ</label><input class="in sm" type="time" name="w_from" value="${w.from || ""}" required></div><div><label class="f xs">Đến</label><input class="in sm" type="time" name="w_to" value="${w.to || ""}" required></div><button type="button" class="icon-btn" data-act="row-del">${icon("trash", 17)}</button></div>`;
    return `<div class="page-head"><h1>Khung giờ & xác minh</h1><p>Thông tin chương trình, khung giờ đăng, cách hệ thống và Claude duyệt video.</p></div>
    <template data-tpl="win">${win()}</template>
    <form data-form="save-settings" class="stack">
      <div class="card pad-l"><div class="ct">Chương trình</div><div class="fields">
        <div><label class="f">Tên chương trình</label><input class="in" name="name" value="${esc(P.name)}" required></div><div><label class="f">Khẩu hiệu</label><input class="in" name="tagline" value="${esc(P.tagline || "")}"></div></div>
        <div class="fields" style="margin-top:10px"><div><label class="f">Ngày bắt đầu</label><input class="in" type="date" name="start_date" value="${P.start_date}" required></div><div><label class="f">Ngày kết thúc</label><input class="in" type="date" name="end_date" value="${P.end_date}" required></div><div><label class="f">Chỉ tiêu mặc định</label><input class="in" type="number" name="default_daily_target" value="${P.default_daily_target}" min="1"><div class="hint">Dùng cho ngày không thuộc chặng nào</div></div></div>
        <div class="fields" style="margin-top:10px"><div><label class="f">Cách tính chỉ tiêu</label><select class="in" name="target_mode"><option value="per_channel" ${P.target_mode !== "total" ? "selected" : ""}>Theo từng tài khoản kênh (N video/kênh/ngày)</option><option value="total" ${P.target_mode === "total" ? "selected" : ""}>Tổng lượt đăng/ngày (cộng mọi kênh)</option></select></div>
          <div><label class="f">Video phải quay mỗi ngày</label><input class="in" type="number" name="default_shoot_target" value="${P.default_shoot_target ?? 10}" min="0"><div class="hint">Từng chặng có thể đặt riêng</div></div>
          <div><label class="f">Video quay tối thiểu (giây)</label><input class="in" type="number" name="shoot_min_seconds" value="${P.shoot_min_seconds ?? 8}" min="0"></div>
          <div><label class="f">Số tài khoản kênh bắt buộc mỗi người</label><input class="in" type="number" name="channels_required" value="${P.channels_required ?? 6}" min="0"><div class="hint">2 kênh × 3 nền tảng = 6. Đăng ký thiếu thì phần thiếu tính là 0 video</div></div></div>
        <div style="margin-top:10px"><label class="f">Thông báo trên trang thành viên</label><input class="in" name="announcement" value="${esc(P.announcement || "")}" placeholder="để trống = không hiện"></div>
        <label class="check" style="margin-top:10px"><input type="checkbox" name="require_shoot" ${P.require_shoot !== false ? "checked" : ""}> Ngày trọn vẹn phải <b>đủ cả quay lẫn đăng</b> (bỏ tick = chỉ cần đăng)</label>
        <label class="check" style="margin-top:6px"><input type="checkbox" name="members_can_edit_channels" ${P.members_can_edit_channels ? "checked" : ""}> Thành viên tự thêm/xoá kênh của mình</label></div>
      <div class="card pad-l"><div class="spread"><div class="ct" style="margin:0">Khung giờ đăng chung</div><button type="button" class="btn sm soft" data-act="row-add" data-list="win">+ Thêm khung</button></div>
        <div class="list-edit" data-list="win" style="margin-top:10px">${c.windows.map(win).join("")}</div><div class="hint">Không có khung nào = mọi giờ đều tính đúng khung. Đặt khung riêng từng người trong mục Thành viên.</div></div>
      <div class="card pad-l"><div class="ct">Xác minh video & Claude AI</div><div class="fields">
        <div><label class="f">Model Claude</label><input class="in" name="model" value="${esc(V.model)}"><div class="hint">claude-haiku-5-5 rẻ & nhanh; claude-sonnet-5-5 kỹ hơn</div></div>
        <div><label class="f">Nộp muộn tối đa (giờ sau khi đăng)</label><input class="in" type="number" name="late_submit_hours" value="${V.late_submit_hours}"></div>
        <div><label class="f">Quét lại sau (giờ)</label><input class="in" type="number" name="recheck_hours" value="${V.recheck_hours}"></div></div>
        <div style="margin-top:10px"><label class="f">Chủ đề yêu cầu (Claude dùng để chấm)</label><textarea class="in" name="topic">${esc(V.topic)}</textarea></div>
        <div class="stack-s" style="margin-top:10px">
          <label class="check"><input type="checkbox" name="auto_approve" ${V.auto_approve ? "checked" : ""}> Tự duyệt khi mọi kiểm tra và Claude đều đạt (tắt = admin duyệt tay mọi bài)</label>
          <label class="check"><input type="checkbox" name="check_topic" ${V.check_topic ? "checked" : ""}> Claude kiểm tra nội dung đúng chủ đề</label>
          <label class="check"><input type="checkbox" name="views_need_approval" ${V.views_need_approval ? "checked" : ""}> Số view phải được xác thực (ảnh chụp/admin) mới tính XP & mục tiêu</label>
          <div class="b small" style="margin-top:4px">Tự quét kênh mỗi giờ (không cần thành viên nộp link):</div>
          <div class="row wrap"><label class="check"><input type="checkbox" name="auto_youtube" ${V.auto_sync?.youtube ? "checked" : ""}>YouTube (RSS công khai, không cần key)</label><label class="check"><input type="checkbox" name="auto_facebook" ${V.auto_sync?.facebook ? "checked" : ""}>Facebook Fanpage (cần FB_USER_TOKEN)</label></div>
          <div class="b small" style="margin-top:4px">Bắt buộc ảnh chụp bài đăng với <span class="muted">(bỏ qua với nền tảng đang tự quét)</span>:</div>
          <div class="row wrap">${Object.entries(PLATFORMS).map(([k, v]) => `<label class="check"><input type="checkbox" name="require_screenshot" value="${k}" ${V.require_screenshot.includes(k) ? "checked" : ""}>${v.name}</label>`).join("")}</div></div></div>
      <button class="btn lg">Lưu cài đặt</button></form>
    ${S.api.mode === "demo" ? `<div class="card blush" style="margin-top:16px"><div class="ct">Công cụ demo</div><p class="small">Đang chạy dữ liệu mẫu trong trình duyệt. Đổi "ngày hôm nay" giả lập để xem các giai đoạn khác.</p>
      <form data-form="demo-date" class="row wrap"><input class="in sm" type="date" name="d" value="${S.today}" style="width:auto"><button class="btn sm">Đặt ngày giả lập</button><button type="button" class="btn sm dark" data-act="demo-reset">Tạo lại dữ liệu mẫu</button></form></div>` : ""}`;
  },
};
forms["save-settings"] = async (fd) => saveCfg((c) => {
  Object.assign(c.program, { name: fd.get("name"), tagline: fd.get("tagline"), start_date: fd.get("start_date"), end_date: fd.get("end_date"), default_daily_target: Number(fd.get("default_daily_target")), target_mode: fd.get("target_mode"), channels_required: Number(fd.get("channels_required") || 0), default_shoot_target: Number(fd.get("default_shoot_target") || 0), shoot_min_seconds: Number(fd.get("shoot_min_seconds") || 0), require_shoot: !!fd.get("require_shoot"), announcement: fd.get("announcement"), members_can_edit_channels: !!fd.get("members_can_edit_channels") });
  c.windows = rows(fd, ["w_label", "w_from", "w_to"]).map((w) => ({ label: w.w_label, from: w.w_from, to: w.w_to })).sort((a, b) => (a.from < b.from ? -1 : 1));
  Object.assign(c.verification, { model: fd.get("model"), late_submit_hours: Number(fd.get("late_submit_hours")), recheck_hours: Number(fd.get("recheck_hours")), topic: fd.get("topic"), auto_approve: !!fd.get("auto_approve"), check_topic: !!fd.get("check_topic"), views_need_approval: !!fd.get("views_need_approval"), require_screenshot: fd.getAll("require_screenshot"), auto_sync: { youtube: !!fd.get("auto_youtube"), facebook: !!fd.get("auto_facebook") } });
});
forms["demo-date"] = async (fd) => { S.api.setDemoToday(fd.get("d")); toast("Ngày giả lập: " + fmtDateY(fd.get("d")), "ok"); await refresh(); };
actions["demo-reset"] = async () => { if (!(await confirmBox("Xoá mọi thay đổi và tạo lại dữ liệu mẫu?", { ok: "Tạo lại" }))) return; await S.api.resetDemo(); toast("Đã tạo lại dữ liệu mẫu", "ok"); await refresh(); };
void DEFAULT_CONFIG;
