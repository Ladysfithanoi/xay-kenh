// =====================================================================
//  MÀN HÌNH THÀNH VIÊN: Hôm nay · Nộp link · Họp · Xếp hạng · Hành trình · Luật chơi · Tài khoản
// =====================================================================
import { S, refresh, go, render } from "./app.js";
import { esc, fmtN, fmtK, fmtVnd, fmtDate, fmtDateY, fmtTime, fmtDT, weekday, avatar, plat, statusTag, ring, bar, icon, toast, openModal, closeModal, confirmBox, confetti, zoomInfo } from "./ui.js";
import { dateRange, stageFor, sortStages, windowsFor, localDate, perChannel } from "./engine.js";
import { PLATFORMS, METRICS, CRITERIA } from "./defaults.js";
import { parseUrl } from "./platform.js";
import { enablePush, disablePush, isIOS } from "./push.js";

export const views = {};
export const actions = {};
export const forms = {};

const mine = () => S.calc.results.find((r) => r.member.id === S.me.id) || null;
const memberById = (id) => S.data.members.find((m) => m.id === id);
const channelById = (id) => S.data.channels.find((c) => c.id === id);
const myChannels = () => S.data.channels.filter((c) => c.user_id === S.me.id);
const openMeetings = () => S.data.meetings.filter((m) => m.status === "open" && m.closes_at > S.api.nowIso() && m.date === S.today);
// ---------- Video đã quay (Drive) ----------
const myShots = (uid, date) => (S.data.productions || []).filter((p) => p.user_id === uid && (!date || p.date === date));
const SHOT_TAG = { counted: ["verified", "✓ tính"], duplicate: ["rejected", "trùng file cũ"], too_short: ["flagged", "quá ngắn"], rejected: ["rejected", "bị loại"] };
const fmtDur = (s) => (s == null ? "đang xử lý" : s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `${Math.round(s)}s`);
export function shotList(list, empty = "Chưa có video nào") {
  if (!list.length) return `<div class="empty"><span class="e">🎬</span>${empty}</div>`;
  return `<div class="stack-s">${list.map((p) => { const [c, t] = SHOT_TAG[p.status] || ["line", p.status];
    return `<div class="spread" style="padding:5px 0;border-bottom:1px solid var(--line2)"><span class="small grow" style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.name || "video")}</a>` : `<b>${esc(p.name || "video")}</b>`}
      <span class="muted xs">· ${fmtTime(p.drive_created_at)} · ${fmtDur(p.duration_sec)}</span>${p.note ? `<br><span class="xs muted">${esc(p.note)}</span>` : ""}</span><span class="tag ${c}">${t}</span></div>`; }).join("")}</div>`;
}
export function shootCard(r) {
  if (S.data.config.program.require_shoot === false && !(S.data.productions || []).length) return "";
  const me = S.data.members.find((m) => m.id === r.member.id) || r.member;
  const d = r.today || {};
  const list = myShots(r.member.id, S.today).sort((a, b) => (a.drive_created_at < b.drive_created_at ? 1 : -1));
  return `<div class="card" style="margin-top:14px"><div class="spread wrap"><div class="ct" style="margin:0">Bước 1 · Quay video hôm nay · ${d.shot || 0}/${d.shootTarget || 0}</div>
      ${me.drive_folder ? `<div class="row wrap"><a class="btn sm ghost" href="${esc(me.drive_folder)}" target="_blank" rel="noopener">Mở thư mục Drive</a><button class="btn sm" data-act="sync-mine">${icon("refresh", 15)} Quét Drive ngay</button></div>` : ""}</div>
    ${me.drive_folder ? `${bar(Math.min(1, (d.shot || 0) / (d.shootTarget || 1)), d.shootFull ? "ok" : "")}<div class="xs muted" style="margin:6px 0 8px">Tải video đã quay vào thư mục Drive của bạn trước 23:59 — hệ thống tự đếm mỗi giờ. Video dưới ${S.data.config.program.shoot_min_seconds ?? 8} giây hoặc tải lại file cũ sẽ không được tính.</div>${shotList(list, "Chưa có video nào tải lên hôm nay")}`
      : `<div class="banner coral" style="margin-top:8px"><span class="e">📁</span><span class="grow">Bạn chưa khai báo thư mục Google Drive để nộp video đã quay.</span><a class="btn sm ghost" href="#/profile">Khai báo</a></div>`}
  </div>`;
}
export const unitTxt = (n) => (perChannel(S.data.config) ? `${n} video/kênh/ngày` : `${n} lượt/ngày`);
// Tiến độ từng tài khoản kênh hôm nay
export function channelProgress(r, { compact = false } = {}) {
  const d = r?.today;
  if (!d || !perChannel(S.data.config)) return "";
  const missing = Math.max(0, r.slots - r.channels.length);
  return `<div class="stack-s" style="margin-top:${compact ? 4 : 10}px">${r.channels.map((c) => { const n = d.byChannel[c.id] || 0, ok = n >= d.per;
    return `<div class="row" style="gap:8px">${plat(c.platform)}<span class="small b grow" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">@${esc(c.handle)}${c.label ? ` <span class="muted">· ${esc(c.label)}</span>` : ""}</span><span class="tag ${ok ? "verified" : n ? "coral" : "line"}">${n}/${d.per}${ok ? " ✓" : ""}</span></div>${bar(Math.min(1, n / d.per), ok ? "ok thin" : "thin")}`; }).join("")}
    ${missing ? `<div class="small" style="color:var(--bad)">Còn thiếu ${missing} tài khoản kênh chưa đăng ký — ngày đó không thể đủ chỉ tiêu.</div>` : ""}</div>`;
}
const fmtGoal = (metric, v) => (METRICS[metric]?.unit === "%" ? `${Math.round(v)}%` : METRICS[metric]?.unit === "view" ? fmtK(v) : fmtN(v));

// ---------------------------------------------------------------------
//  HÔM NAY
// ---------------------------------------------------------------------
views.home = {
  render(S) {
    const r = mine();
    const cfg = S.data.config, P = cfg.program, T = S.calc.team;
    if (!r) return `<div class="empty"><span class="e">👋</span>Tài khoản admin không tham gia xếp hạng. <a href="#/admin">Về trang quản trị</a></div>`;
    const ann = P.announcement ? `<div class="banner" style="margin-bottom:14px"><span class="e">📣</span><span>${esc(P.announcement)}</span></div>` : "";
    if (!T.started) {
      const left = dateRange(S.today, P.start_date).length - 1;
      return ann + `<div class="card pad-l center" style="padding:36px 20px">
        <div class="ct">SẮP KHỞI HÀNH</div><h1 style="font-size:54px;color:var(--coral)">${left} ngày</h1>
        <p class="muted">Chương trình bắt đầu ${fmtDateY(P.start_date)}. Chuẩn bị kênh và kịch bản ngay hôm nay!</p>
        <div class="row" style="justify-content:center;margin-top:10px"><a class="btn" href="#/profile">Kiểm tra kênh của tôi</a><a class="btn ghost" href="#/rules">Đọc luật chơi</a></div></div>`
        + channelWarn();
    }
    const d = r.today || { verified: 0, target: 0, pending: 0 };
    const st = r.stages.find((x) => x.status === "active");
    const rk = r.rank;
    const pendingToday = d.pending || 0;
    const posTxt = `#${r.position}/${S.calc.results.length}`;
    return ann + channelWarn() + (S.push !== "on" ? pushCard({ compact: true }).replace('style="margin-top:14px"', 'style="margin-bottom:14px"') : "") + `
    <div class="card pad-l"><div class="hero">
      <div class="center"><div class="row" style="justify-content:center;gap:10px;align-items:flex-start">
        ${S.data.config.program.require_shoot !== false ? `<div>${ring(d.shot || 0, d.shootTarget || 0, { size: 132, stroke: 14, label: d.shootFull ? "QUAY ĐỦ ✓" : "1 · QUAY", done: d.shootFull })}</div>` : ""}
        <div>${ring(d.counted ?? d.verified, d.target, { size: 132, stroke: 14, label: d.postFull ? "ĐĂNG ĐỦ ✓" : "2 · ĐĂNG", done: d.postFull })}
        ${pendingToday ? `<div class="tag pending" style="margin-top:4px">+${pendingToday} đang xác minh</div>` : ""}</div></div>
        <div class="small b" style="margin-top:6px;color:${r.todayDone ? "var(--ok)" : "var(--muted)"}">${r.todayDone ? "XONG CHỈ TIÊU HÔM NAY 🎉" : "Đủ cả quay lẫn đăng = ngày trọn vẹn 🔥"}</div></div>
      <div class="stack-s">
        <div class="muted b small">${weekday(S.today)}, ${fmtDateY(S.today)} · Ngày ${T.dayIndex}/${T.daysTotal}</div>
        <h1 style="font-size:26px">Chào ${esc(r.member.full_name.split(" ").slice(-1)[0])}! ${r.todayDone ? "Hôm nay quá đỉnh 🔥" : d.verified ? "Tiếp tục nào 💪" : "Bắt đầu thôi ✨"}</h1>
        <div class="row wrap">
          <span class="pillstat"><span class="e">${rk.icon}</span>${esc(rk.name)}</span>
          <span class="pillstat"><span class="flame ${r.streak ? "" : "off"}">🔥</span>${r.streak} ngày</span>
          <span class="pillstat"><span class="e">🎟️</span>${r.tickets}/${r.stages.length} vé</span>
          <span class="pillstat"><span class="e">🏆</span>${posTxt}</span>
        </div>
        <div><div class="spread small b"><span class="num">${fmtN(r.xp)} XP</span><span class="muted">${rk.next ? `còn ${fmtN(rk.next.xp - r.xp)} XP lên ${rk.next.icon} ${esc(rk.next.name)}` : "Cấp cao nhất!"}</span></div>${bar(rk.progress)}</div>
        <div class="row wrap"><a class="btn" href="#/submit">${icon("plus", 18)} Nộp link video</a>${meetingQuick()}</div>
      </div></div></div>

    ${shootCard(r)}
    <div class="grid2" style="margin-top:14px">
      ${st ? stageCard(st, r) : `<div class="card"><div class="ct">Chặng</div><p class="muted">Hôm nay không thuộc chặng nào.</p></div>`}
      <div class="card"><div class="spread"><div class="ct" style="margin:0">Hôm nay của bạn</div><a class="small b" href="#/submit">Nộp thêm →</a></div>
        ${channelProgress(r)}${perChannel(S.data.config) ? `<div class="divider"></div>` : ""}
        ${(() => { const tp = r.posts.filter((p) => p.program_date === S.today || (p.status === "pending" && localDate(p.submitted_at) === S.today)).sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1));
          return postList(tp.slice(0, 5), "Chưa có lượt đăng nào hôm nay") + (tp.length > 5 ? `<a class="small b" href="#/submit">Xem cả ${tp.length} lượt hôm nay →</a>` : ""); })()}</div>
    </div>

    <div class="sec-title"><span class="k">${dateRange(S.data.config.program.start_date, S.data.config.program.end_date).length} NGÀY</span><h2>Bản đồ chuỗi lửa</h2></div>
    <div class="card">${heatmap(r)}<div class="row wrap small muted" style="margin-top:10px;gap:14px">
      <span class="row" style="gap:5px"><span class="heat"><span class="d full" style="width:14px;height:14px"></span></span>Đủ chỉ tiêu</span>
      <span class="row" style="gap:5px"><span class="heat"><span class="d l2" style="width:14px;height:14px"></span></span>Trên một nửa</span>
      <span class="row" style="gap:5px"><span class="heat"><span class="d l1" style="width:14px;height:14px"></span></span>Có đăng</span>
      <span>Chuỗi dài nhất: <b>${r.maxStreak} ngày</b></span></div></div>

    <div class="sec-title"><span class="k">XP</span><h2>Điểm của bạn đến từ đâu</h2></div>
    <div class="kpis">${[["Video quay", r.xpBreakdown.shoot], ["Lượt đăng", r.xpBreakdown.posts], ["Ngày trọn vẹn", r.xpBreakdown.fullDays], ["Chuỗi lửa", r.xpBreakdown.streak], ["Họp", r.xpBreakdown.meetings], ["Mốc view", r.xpBreakdown.views], ["Vé chặng", r.xpBreakdown.stages]]
      .map(([l, n]) => `<div class="kpi"><div class="n num">${fmtN(n)}</div><div class="l">${l}</div></div>`).join("")}</div>`;
  },
  mount() {
    const r = mine();
    if (r?.todayDone) {
      const k = `xaykenh-confetti-${S.me.id}-${S.today}`;
      try { if (!localStorage.getItem(k)) { localStorage.setItem(k, "1"); confetti(); toast("Ngày trọn vẹn! +" + S.data.config.xp.full_day + " XP 🔥", "coral"); } } catch { /* */ }
    }
  },
};

function channelWarn() {
  const req = Number(S.data.config.program.channels_required || 0), have = myChannels().length;
  if (have && have < req) return `<div class="banner coral" style="margin-bottom:14px"><span class="e">⚠️</span><span class="grow">Bạn mới đăng ký ${have}/${req} tài khoản kênh (2 kênh × 3 nền tảng). Thiếu kênh thì không thể đủ chỉ tiêu ngày.</span>${S.data.config.program.members_can_edit_channels ? `<a class="btn sm ghost" href="#/profile">Thêm kênh</a>` : ""}</div>`;
  if (have) return "";
  return `<div class="banner coral" style="margin-bottom:14px"><span class="e">⚠️</span><span class="grow">Bạn chưa đăng ký kênh nào — hệ thống cần biết kênh của bạn để xác minh video.</span>${S.data.config.program.members_can_edit_channels ? `<a class="btn sm ghost" href="#/profile">Thêm kênh</a>` : ""}</div>`;
}

function meetingQuick() {
  const om = openMeetings();
  if (!om.length) return "";
  const m = om[0];
  const done = S.data.attendance.some((a) => a.meeting_id === m.id && a.user_id === S.me.id);
  const z = zoomInfo(S.data.config.meetings.zoom_url);
  return done ? `<span class="tag verified">✓ Đã điểm danh ${m.kind === "checkin" ? "đầu ngày" : "cuối ngày"}</span>`
    : `${z ? `<a class="btn dark" href="${esc(z.url)}" target="_blank" rel="noopener">${icon("screen", 18)} Vào Zoom</a>` : ""}<a class="btn ${z ? "ghost" : "dark"}" href="#/meetings">${icon("cal", 18)} Điểm danh họp</a>`;
}

export function stageCard(st, r, { compact = false } = {}) {
  const s = st.stage;
  const left = dateRange(S.today, s.end_date).length - 1;
  const msg = { on_track: ["verified", "Đang đạt — giữ vững!"], behind: ["flagged", "Chưa đạt — cần tăng tốc"], passed: ["verified", "Đã qua chặng 🎟️"], failed: ["rejected", "Chưa qua chặng"], upcoming: ["line", "Sắp tới"] }[st.result];
  return `<div class="card stage-card ${st.status === "active" ? "active" : st.result}">
    <div class="spread"><div class="ct" style="margin:0">Chặng ${s.ord} · ${fmtDate(s.start_date)}–${fmtDate(s.end_date)}</div><span class="tag ${msg[0]}">${msg[1]}</span></div>
    <h3 style="font-size:20px;margin-top:6px">${esc(s.emoji)} ${esc(s.name)}</h3>
    <div class="muted small b">Chỉ tiêu ${S.data.config.program.require_shoot !== false ? `quay ${s.shoot_target ?? S.data.config.program.default_shoot_target} video + ` : ""}đăng ${unitTxt(s.daily_target)}${st.status === "active" ? ` · ngày ${st.daysDone}/${st.days} · còn ${left} ngày` : ""}</div>
    ${st.goals.map((g) => `<div class="goal ${g.ok ? "ok" : ""}"><div class="gl"><span>${esc(g.label || METRICS[g.metric]?.label)}</span><span class="v num">${fmtGoal(g.metric, g.current)} / ${fmtGoal(g.metric, g.value)}</span></div>${bar(Math.min(1, g.current / (g.value || 1)), g.ok ? "ok thin" : "thin")}</div>`).join("")}
    ${!compact && s.reward ? `<div class="small muted" style="margin-top:10px">Phần thưởng: <b>${esc(s.reward)}</b></div>` : ""}
  </div>`;
}

export function heatmap(r) {
  const P = S.data.config.program;
  const stages = sortStages(S.data.stages);
  return `<div class="heat">${dateRange(P.start_date, P.end_date).map((d) => {
    const day = r?.days[d];
    const isStart = stages.some((s) => s.start_date === d) && d !== P.start_date;
    let cls = "future";
    if (day) cls = day.full ? "full" : day.counted >= day.target / 2 ? "l2" : day.verified ? "l1" : "";
    return `<div class="d ${cls} ${d === S.today ? "today" : ""} ${isStart ? "stage-start" : ""}" title="${fmtDateY(d)}${day ? ` · ${day.counted}/${day.target}` : ""}">${Number(d.slice(8))}</div>`;
  }).join("")}</div>`;
}

export function postThumb(p) {
  return `<div class="thumb">${p.thumbnail_url ? `<img src="${esc(p.thumbnail_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="play">▶</span>`}${plat(p.platform)}</div>`;
}
export function postList(posts, empty = "Chưa có lượt đăng") {
  if (!posts.length) return `<div class="empty"><span class="e">🎬</span>${empty}</div>`;
  return posts.map((p) => {
    const ch = channelById(p.channel_id);
    return `<div class="post" data-act="post-detail" data-id="${p.id}" style="cursor:pointer">${postThumb(p)}
      <div style="min-width:0"><div class="tt">${esc(p.title || p.url)}</div>
        <div class="meta"><span>${ch ? "@" + esc(ch.handle) : esc(PLATFORMS[p.platform]?.name || p.platform)}</span><span>${icon("clock", 12)} ${fmtTime(p.posted_at || p.submitted_at)}${p.posted_at ? "" : " (nộp)"}</span>
        ${p.source === "auto" ? `<span class="tag coral">tự quét</span>` : ""}${p.on_time === false ? `<span class="tag line">ngoài khung giờ</span>` : ""}${p.views ? `<span>👁 ${fmtK(p.views)}${p.views_verified ? " ✓" : ""}</span>` : ""}</div></div>
      <div>${statusTag(p.status)}</div></div>`;
  }).join("");
}

// Chi tiết 1 lượt đăng (dùng chung cho thành viên & admin)
actions["post-detail"] = async (el) => {
  const p = S.data.posts.find((x) => x.id === el.dataset.id);
  if (!p) return;
  const isOwner = p.user_id === S.me.id, isAdmin = S.me.role === "admin";
  const shot = p.screenshot_path && p.screenshot_path !== "demo" ? await S.api.shotUrl(p.screenshot_path) : null;
  const vshot = p.views_screenshot ? await S.api.shotUrl(p.views_screenshot) : null;
  const m = memberById(p.user_id);
  openModal(`<div class="spread"><h2 style="margin:0">Chi tiết lượt đăng</h2><button class="icon-btn" data-act="close-modal">✕</button></div>
    <div class="row top" style="margin-top:12px">${postThumb(p)}<div class="grow">
      <div class="b">${esc(p.title || "(chưa có tiêu đề)")}</div>
      <div class="small muted">${avatar(m)} ${esc(m?.full_name)} · ${esc(PLATFORMS[p.platform]?.name || p.platform)}</div>
      <div class="row wrap" style="margin-top:6px">${statusTag(p.status)}${p.on_time === false ? `<span class="tag line">ngoài khung giờ</span>` : p.on_time ? `<span class="tag coral">đúng khung giờ</span>` : ""}<span class="tag line">tính cho ngày ${fmtDate(p.program_date)}</span></div>
      <a class="small b" href="${esc(p.url)}" target="_blank" rel="noopener">${icon("link", 13)} Mở video</a></div></div>
    ${checksList(p)}
    ${p.ai?.summary ? `<div class="aibox"><b>Claude:</b> ${esc(p.ai.summary)}</div>` : ""}
    ${p.ai?.views_check?.summary ? `<div class="aibox"><b>Claude (view):</b> ${esc(p.ai.views_check.summary)}</div>` : ""}
    ${p.note ? `<div class="aibox"><b>Ghi chú admin:</b> ${esc(p.note)}</div>` : ""}
    <div class="row wrap" style="margin-top:8px">${shot ? `<a class="btn sm ghost" href="${shot}" target="_blank">Xem ảnh chụp bài</a>` : ""}${vshot ? `<a class="btn sm ghost" href="${vshot}" target="_blank">Xem ảnh số view</a>` : ""}</div>
    ${isOwner && p.status === "verified" ? `<div class="divider"></div><form data-form="views" class="stack-s"><input type="hidden" name="id" value="${p.id}">
      <div class="b">Cập nhật lượt xem <span class="muted small">(để nhận XP mốc view${S.data.config.verification.views_need_approval ? " — cần ảnh chụp để Claude/admin xác thực" : ""})</span></div>
      <div class="fields"><div><label class="f">Số lượt xem</label><input class="in" name="views" type="number" min="0" value="${p.views || ""}" required></div>
      <div><label class="f">Ảnh chụp số liệu</label><input class="in" name="shot" type="file" accept="image/*"></div></div>
      <button class="btn sm">Gửi cập nhật view</button></form>` : ""}
    ${isOwner && ["pending", "flagged"].includes(p.status) && !p.screenshot_path ? `<div class="divider"></div><form data-form="add-shot" class="stack-s"><input type="hidden" name="id" value="${p.id}"><div class="b">Bổ sung ảnh chụp bài đăng</div><input class="in" name="shot" type="file" accept="image/*" required><button class="btn sm">Tải ảnh lên</button></form>` : ""}
    <div class="row" style="justify-content:flex-end;margin-top:14px;flex-wrap:wrap">
      ${isOwner && p.status === "pending" ? `<button class="btn sm bad" data-act="delete-post" data-id="${p.id}">Xoá lượt nộp</button>` : ""}
      ${isOwner && !isAdmin && p.status === "pending" ? `<button class="btn sm ghost" data-act="reverify" data-id="${p.id}">Chạy lại xác minh</button>` : ""}
      ${isAdmin ? `<button class="btn sm" data-act="go-review" data-id="${p.id}">Mở trong trang duyệt</button>` : ""}
    </div>`);
};
actions["go-review"] = (el) => { closeModal(); S.ui.reviewFocus = el.dataset.id; go("review"); };

export function checksList(p) {
  const c = p.checks || {};
  const li = (ok, txt) => `<li><span class="i ${ok === true ? "y" : ok === false ? "n" : "u"}">${ok === true ? "✓" : ok === false ? "✕" : "?"}</span><span>${txt}</span></li>`;
  const rows = [];
  if (c.auto) rows.push(li(true, "Hệ thống tự phát hiện video trên kênh đã đăng ký"));
  if (c.link) rows.push(li(c.link.ok, c.link.ok ? `Link hợp lệ (${esc(PLATFORMS[c.link.platform]?.name || c.link.platform)})` : esc(c.link.msg || "Link không hợp lệ")));
  if (c.exists) rows.push(li(c.exists.ok, c.exists.ok ? `Video công khai (nguồn: ${esc(c.exists.source)})` : c.exists.ok === false ? "Không tìm thấy video công khai" : "Nền tảng không cho đọc công khai — dựa vào ảnh chụp"));
  if (c.channel) rows.push(li(c.channel.ok, c.channel.ok ? `Đúng kênh @${esc(c.channel.seen)}` : c.channel.ok === false ? (c.channel.seen ? `Sai kênh: @${esc(c.channel.seen)}` : esc(c.channel.msg || "Chưa đăng ký kênh")) : "Chưa đọc được tên kênh từ link"));
  if (c.time) rows.push(li(c.time.ok, c.time.local ? `Giờ đăng thật: ${esc(c.time.local)}${c.time.late_hours != null ? ` · nộp sau ${c.time.late_hours} giờ` : ""}` : esc(c.time.msg || "")));
  if (c.window) rows.push(li(c.window.ok, c.window.ok ? `Đúng khung giờ (${esc(c.window.at)})` : `Ngoài khung giờ (${esc(c.window.at)})`));
  if (c.duplicate) rows.push(li(false, "Video đã được nộp trước đó"));
  const probs = (c.problems || []).filter((x) => !/^Claude/.test(x));
  return (rows.length ? `<ul class="checks">${rows.join("")}</ul>` : `<p class="small muted">Chưa có kết quả kiểm tra.</p>`)
    + (probs.length ? `<div class="small" style="color:var(--bad);margin-top:4px"><b>Vấn đề:</b> ${probs.map(esc).join(" · ")}</div>` : "");
}

actions["delete-post"] = async (el) => {
  if (!(await confirmBox("Xoá lượt nộp này?", { ok: "Xoá", danger: true }))) return;
  await S.api.deletePost(el.dataset.id); closeModal(); toast("Đã xoá"); await refresh();
};
actions["reverify"] = async (el) => { el.disabled = true; el.innerHTML = `<span class="spin"></span>`; await S.api.verify(el.dataset.id); closeModal(); toast("Đã xác minh lại"); await refresh(); };
forms["views"] = async (fd) => {
  const file = fd.get("shot")?.size ? fd.get("shot") : null;
  const r = await S.api.updateViews(fd.get("id"), fd.get("views"), file);
  closeModal();
  toast(r ? (r.ok ? `Claude xác nhận ${fmtN(r.views_seen ?? r.seen)} lượt xem ✓` : "Claude chưa khớp số view — admin sẽ xem lại") : "Đã cập nhật — chờ admin xác thực", r?.ok ? "ok" : "");
  await refresh();
};
forms["add-shot"] = async (fd) => { await S.api.addShot(fd.get("id"), fd.get("shot")); closeModal(); toast("Đã tải ảnh — đang xác minh lại"); await S.api.verify(fd.get("id")).catch(() => {}); await refresh(); };

// ---------------------------------------------------------------------
//  NỘP LINK
// ---------------------------------------------------------------------
views.submit = {
  render(S) {
    const cfg = S.data.config;
    const chans = myChannels();
    const r = mine();
    const todayPosts = (r?.posts || []).filter((p) => p.program_date === S.today);
    const auto = cfg.verification.auto_sync || {};
    const needList = cfg.verification.require_screenshot.filter((p) => !auto[p]);
    const need = needList.map((p) => PLATFORMS[p]?.name.split(" ")[0]).join(", ");
    const autoChans = chans.filter((c) => auto[c.platform]);
    const wins = windowsFor(S.me, cfg);
    const all = S.data.posts.filter((p) => p.user_id === S.me.id);
    const f = S.ui.myFilter || "all";
    const shown = all.filter((p) => f === "all" || p.status === f).slice(0, 40);
    return `<div class="page-head"><h1>Nộp link video</h1><p>Đăng xong là nộp ngay — hệ thống tự kiểm tra video có thật, đúng kênh, đúng giờ.</p></div>
    ${channelWarn()}
    ${autoChans.length ? `<div class="card blush" style="margin-bottom:14px"><div class="spread wrap"><div class="grow" style="min-width:260px"><div class="ct" style="margin-bottom:4px">Tự quét kênh mỗi giờ</div>
      <div class="small"><b>${[...new Set(autoChans.map((c) => PLATFORMS[c.platform].name))].join(" & ")}</b>: không cần nộp link — hệ thống tự phát hiện video mới, giờ đăng và lượt xem trên kênh của bạn. Bạn chỉ cần nộp link các nền tảng còn lại.</div>
      <div class="xs muted" style="margin-top:4px">${autoChans.map((c) => `${PLATFORMS[c.platform].short} @${esc(c.handle)}: ${c.last_synced_at ? "quét lúc " + fmtDT(c.last_synced_at) : "chưa quét"}`).join(" · ")}</div></div>
      <button class="btn sm" data-act="sync-mine">${icon("refresh", 16)} Quét kênh của tôi ngay</button></div></div>` : ""}
    <div class="grid2">
      <div class="card pad-l"><form data-form="submit-post" class="stack">
        <div><label class="f">Link video</label><input class="in" name="url" id="url-in" placeholder="https://www.tiktok.com/@kenh/video/…" required inputmode="url" autocomplete="off">
          <div class="hint" id="url-hint">Hỗ trợ TikTok, YouTube Shorts, Facebook Reels, Instagram Reels.</div>
          ${S.api.mode === "demo" ? `<div class="hint">Demo đang giả lập ngày ${fmtDateY(S.today)}: link TikTok thật đăng trước ${fmtDateY(cfg.program.start_date)} sẽ bị loại vì đăng trước khi chương trình bắt đầu — đúng như bản thật.</div>` : ""}</div>
        <div><label class="f">Kênh</label><select class="in" name="channel_id" id="ch-in" required>
          ${chans.length ? chans.map((c) => `<option value="${c.id}" data-p="${c.platform}">${esc(PLATFORMS[c.platform]?.name)} · @${esc(c.handle)}${c.label ? " — " + esc(c.label) : ""}</option>`).join("") : `<option value="">— chưa có kênh —</option>`}</select></div>
        <div id="shot-box"><label class="f">Ảnh chụp bài đăng <span class="muted" id="shot-req">${need ? `(bắt buộc với ${esc(need)})` : ""}</span></label><input class="in" type="file" name="shot" accept="image/*">
          <div class="hint">Chụp màn hình bài đã đăng, thấy rõ <b>tên kênh</b> và <b>thời gian đăng</b>.${need ? "" : " Không bắt buộc."}</div></div>
        <button class="btn lg block" ${chans.length ? "" : "disabled"}>${icon("check", 18)} Nộp & xác minh</button>
      </form></div>
      <div class="card"><div class="ct">Hôm nay · ${r?.today?.counted ?? 0}/${r?.today?.target ?? "–"} đạt chỉ tiêu</div>
        ${perChannel(cfg) && r ? channelProgress(r, { compact: true }) : chans.map((c) => { const n = todayPosts.filter((p) => p.channel_id === c.id && p.status !== "rejected").length; return `<div class="spread" style="padding:7px 0;border-bottom:1px solid var(--line2)"><span class="row">${plat(c.platform)}<span class="b">@${esc(c.handle)}</span></span><span class="tag ${n ? "coral" : "line"}">${n} lượt</span></div>`; }).join("")}
        <div class="small muted" style="margin-top:12px"><b>Khung giờ vàng:</b> ${wins.map((w) => `${esc(w.label || "")} ${w.from}–${w.to}`).join(" · ") || "không giới hạn"}<br>Đăng đúng khung: +${cfg.xp.post_ontime} XP · ngoài khung: +${cfg.xp.post_late} XP</div>
      </div>
    </div>
    <div class="sec-title"><span class="k">LỊCH SỬ</span><h2>Các lượt đã nộp</h2></div>
    <div class="seg" style="margin-bottom:10px">${[["all", "Tất cả"], ["verified", "Đã duyệt"], ["pending", "Đang xác minh"], ["flagged", "Cần xem lại"], ["rejected", "Bị loại"]].map(([k, t]) => `<button data-act="my-filter" data-f="${k}" class="${f === k ? "on" : ""}">${t}</button>`).join("")}</div>
    <div class="card">${postList(shown)}</div>`;
  },
  mount() {
    const u = document.getElementById("url-in"), ch = document.getElementById("ch-in"), hint = document.getElementById("url-hint"), req = S.data.config.verification.require_screenshot;
    const upd = () => {
      const p = parseUrl(u.value || "");
      const platform = p?.platform || ch.selectedOptions[0]?.dataset.p;
      if (p) {
        const opts = [...ch.options];
        const match = opts.find((o) => o.dataset.p === p.platform && p.handle && o.textContent.includes("@" + p.handle)) || opts.find((o) => o.dataset.p === p.platform);
        if (match) ch.value = match.value;
        hint.innerHTML = `Nhận diện: <b>${esc(PLATFORMS[p.platform].name)}</b>${p.handle ? ` · kênh <b>@${esc(p.handle)}</b>` : ""}${p.postedAt ? ` · đăng lúc <b>${fmtDT(p.postedAt)}</b>` : ""}`;
      } else if (u.value) hint.innerHTML = `<span style="color:var(--bad)">Chưa nhận diện được link — kiểm tra lại (link rút gọn vẫn nộp được, server sẽ mở ra)</span>`;
      const auto = S.data.config.verification.auto_sync || {};
      document.getElementById("shot-req").style.display = req.includes(platform) && !auto[platform] ? "" : "none";
    };
    u?.addEventListener("input", upd); ch?.addEventListener("change", upd); upd();
  },
};
actions["my-filter"] = (el) => { S.ui.myFilter = el.dataset.f; render(); };
export async function runSync(el) {
  const label = el.innerHTML;
  el.disabled = true; el.innerHTML = `<span class="spin"></span> Đang quét…`;
  try {
    const r = await S.api.syncChannels();
    toast(`Đã quét ${r.channels} kênh · ${r.added} lượt đăng mới${r.drive ? ` · Drive: ${r.drive.added} video quay mới` : ""}`, r.added || r.drive?.added ? "ok" : "");
    if (r.errors?.length) openModal(`<h2>Một số kênh chưa quét được</h2><ul class="small">${r.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul><div class="row" style="justify-content:flex-end"><button class="btn" data-act="close-modal">Đã hiểu</button></div>`);
    S._keepScroll = true; await refresh();
  } finally { if (document.body.contains(el)) { el.disabled = false; el.innerHTML = label; } }
}
actions["sync-mine"] = (el) => runSync(el);
forms["submit-post"] = async (fd, form) => {
  const url = String(fd.get("url") || "").trim();
  const ch = channelById(fd.get("channel_id"));
  if (!ch) throw new Error("Chọn kênh");
  const p = parseUrl(url);
  if (p && p.platform !== ch.platform) throw new Error(`Link là ${PLATFORMS[p.platform].name} nhưng bạn chọn kênh ${PLATFORMS[ch.platform].name}`);
  const shot = fd.get("shot")?.size ? fd.get("shot") : null;
  if (S.data.config.verification.require_screenshot.includes(ch.platform) && !(S.data.config.verification.auto_sync || {})[ch.platform] && !shot && S.api.mode === "demo") toast("Thiếu ảnh chụp — bài sẽ bị đánh dấu cần xem lại", "");
  const res = await S.api.submitPost({ channel_id: ch.id, platform: ch.platform, url, shotFile: shot });
  form.reset();
  if (res.verifyError) toast("Đã nộp, nhưng xác minh tự động lỗi: " + res.verifyError, "bad");
  else toast(S.api.mode === "demo" ? "Đã nộp — đang xác minh…" : "Đã nộp & xác minh xong", "ok");
  await refresh();
};

// ---------------------------------------------------------------------
//  HỌP
// ---------------------------------------------------------------------
views.meetings = {
  render(S) {
    const cfg = S.data.config, M = cfg.meetings;
    const om = openMeetings();
    const r = mine();
    const att = (m) => S.data.attendance.find((a) => a.meeting_id === m.id && a.user_id === S.me.id);
    const todayMeet = S.data.meetings.filter((m) => m.date === S.today);
    const z = zoomInfo(M.zoom_url);
    const zoomCard = (big) => z ? `<div class="card ${big ? "ink" : ""}" style="margin-bottom:14px"><div class="spread wrap"><div><div class="ct" style="${big ? "color:var(--blush);" : ""}margin-bottom:2px">${big ? "BƯỚC 1 · VÀO PHÒNG HỌP" : "PHÒNG HỌP ZOOM"}</div>
      <div class="small" style="${big ? "color:#e9d9d9" : ""}">Zoom ID <b class="num">${esc(z.pretty)}</b>${z.pwd ? " · đã kèm mật khẩu" : ""}</div></div>
      <a class="btn ${big ? "lg" : ""}" href="${esc(z.url)}" target="_blank" rel="noopener">${icon("screen", 18)} Vào Zoom</a></div></div>` : "";
    const open = om.map((m) => {
      const a = att(m);
      if (a) return `<div class="card blush center"><div class="ct">${m.kind === "checkin" ? "HỌP ĐẦU NGÀY" : "HỌP CUỐI NGÀY"}</div><h2 style="color:var(--coral)">✓ Đã điểm danh lúc ${fmtTime(a.at)}</h2><p class="small muted">Có thể gửi lại báo cáo trước khi họp đóng.</p></div>`;
      const ck = m.kind === "checkin";
      const demoHint = S.api.mode === "demo" && S.api.demoCode ? `<div class="small muted center" style="margin-top:6px">(Demo — mã hiện tại: <b>${S.api.demoCode(m.id)}</b>)</div>` : "";
      return `<div class="card pad-l"><div class="spread"><div class="ct" style="margin:0">${ck ? "HỌP ĐẦU NGÀY · CHECK-IN" : "HỌP CUỐI NGÀY · CHECK-OUT"}</div><span class="tag pending">Đóng lúc ${fmtTime(m.closes_at)}</span></div>
        <form data-form="checkin" class="stack" style="margin-top:12px"><input type="hidden" name="id" value="${m.id}"><input type="hidden" name="kind" value="${m.kind}">
          <div><label class="f center">Nhập mã 4 số đang hiện trên màn hình cuộc họp</label><input class="in code" name="code" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required autocomplete="off" placeholder="••••">${demoHint}</div>
          ${ck ? `<div class="fields"><div><label class="f">Hôm nay quay mấy video?</label><input class="in" name="videos" type="number" min="0" value="${r?.today?.shootTarget || 10}"></div><div><label class="f">Trọng tâm cải thiện</label><input class="in" name="focus" placeholder="VD: hook 3 giây đầu"></div></div>
            <div><label class="f">Kế hoạch / chủ đề video hôm nay</label><textarea class="in" name="plan" required placeholder="Video 1: …&#10;Video 2: …"></textarea></div>`
          : `<div class="small b">Hôm nay đạt chỉ tiêu: ${r?.today?.counted ?? 0}/${r?.today?.target ?? 0}${r?.today?.pending ? ` · ${r.today.pending} đang xác minh` : ""}</div>
            <div><label class="f">Kết quả hôm nay</label><textarea class="in" name="done" required placeholder="Đã quay/đăng gì, video nào tốt nhất…"></textarea></div>
            <div><label class="f">Vướng mắc / cần hỗ trợ</label><input class="in" name="blocker" placeholder="(không bắt buộc)"></div>`}
          <button class="btn lg block">Điểm danh & gửi báo cáo</button></form></div>`;
    }).join("");
    const hist = dateRange(S.data.config.program.start_date, S.today).reverse().slice(0, 14);
    const cell = (d, kind) => {
      const ms = S.data.meetings.filter((m) => m.date === d && m.kind === kind);
      if (!ms.length) return `<span class="muted">—</span>`;
      const log = r?.meetingLog.find((x) => ms.some((m) => m.id === x.meeting.id) && x.att) || null;
      if (!log) return ms.some((m) => m.status === "open" && m.closes_at > S.api.nowIso()) ? `<span class="tag pending">đang mở</span>` : `<span class="tag rejected">vắng</span>`;
      return `<span class="tag ${log.state === "late" ? "flagged" : "verified"}">${log.state === "late" ? "muộn" : "✓"} ${fmtTime(log.att.at)}</span>`;
    };
    const dayNames = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    const days = (M.days || [0, 1, 2, 3, 4, 5, 6]);
    return `<div class="page-head"><h1>Họp check-in / check-out</h1><p>Họp đầu ngày ${M.checkin_time} · cuối ngày ${M.checkout_time}${days.length < 7 ? ` (${[1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => dayNames[d]).join(", ")})` : " · mỗi ngày"}. Nhập mã trên màn hình họp để xác nhận bạn có mặt.</p></div>
      ${om.some((m) => !att(m)) ? zoomCard(true) : ""}
      ${open ? (z && om.some((m) => !att(m)) ? `<div class="ct" style="margin:4px 0 8px">BƯỚC 2 · NHẬP MÃ TRÊN MÀN HÌNH ZOOM</div>` : "") + open : zoomCard(false) + `<div class="card center" style="padding:28px"><span style="font-size:40px">🗓️</span><h3 style="margin-top:6px">Chưa có cuộc họp nào đang mở điểm danh</h3><p class="muted small">Khi admin mở họp, ô nhập mã sẽ hiện ở đây.${todayMeet.length ? "" : " Hôm nay chưa có cuộc họp."}</p></div>`}
      ${pushCard()}
      <div class="kpis" style="margin-top:14px"><div class="kpi"><div class="n">${r?.meetingPct ?? 0}%</div><div class="l">Tỷ lệ có mặt</div></div><div class="kpi"><div class="n">${r?.attended ?? 0}/${r?.meetingsHeld ?? 0}</div><div class="l">Buổi đã dự</div></div><div class="kpi"><div class="n">${r?.lateCount ?? 0}</div><div class="l">Lần vào muộn (&gt;${M.late_minutes}′)</div></div><div class="kpi"><div class="n">+${cfg.xp.meeting}</div><div class="l">XP mỗi buổi đúng giờ</div></div></div>
      <div class="sec-title"><span class="k">14 NGÀY GẦN NHẤT</span><h2>Lịch sử điểm danh</h2></div>
      <div class="tbl-wrap"><table class="tbl"><tr><th>Ngày</th><th>Đầu ngày</th><th>Cuối ngày</th></tr>
      ${hist.map((d) => `<tr><td class="b">${weekday(d)} ${fmtDate(d)}</td><td>${cell(d, "checkin")}</td><td>${cell(d, "checkout")}</td></tr>`).join("")}</table></div>`;
  },
};
forms["checkin"] = async (fd) => {
  const report = fd.get("kind") === "checkin" ? { videos: Number(fd.get("videos") || 0), plan: fd.get("plan"), focus: fd.get("focus") } : { done: fd.get("done"), blocker: fd.get("blocker") };
  await S.api.checkin(fd.get("id"), fd.get("code"), report);
  confetti(); toast("Điểm danh thành công! +" + S.data.config.xp.meeting + " XP", "ok");
  await refresh();
};

// ---------------------------------------------------------------------
//  XẾP HẠNG + HŨ THƯỞNG
// ---------------------------------------------------------------------
const LB_TABS = [
  ["xp", "Tổng XP", (r) => r.xp, (v) => fmtN(v) + " XP"],
  ["stage", "Chặng này", (r) => r.stages.find((s) => s.status === "active")?.values.xp ?? 0, (v) => fmtN(v) + " XP"],
  ["streak", "Chuỗi lửa", (r) => r.streak * 1000 + r.maxStreak, (v, r) => `🔥 ${r.streak} ngày <span class="muted small">(max ${r.maxStreak})</span>`],
  ["views", "Lượt xem", (r) => r.totalViews, (v) => "👁 " + fmtK(v)],
  ["shoot", "Video quay", (r) => r.shotTotal, (v) => "🎬 " + fmtN(v)],
  ["posts", "Lượt đăng", (r) => r.verifiedTotal, (v) => fmtN(v) + " lượt"],
  ["meet", "Chuyên cần", (r) => r.meetingPct * 1000 + r.attended, (v, r) => `${r.meetingPct}% <span class="muted small">(${r.attended} buổi)</span>`],
];
views.board = {
  render(S) {
    const tab = LB_TABS.find((t) => t[0] === (S.ui.lbTab || "xp")) || LB_TABS[0];
    const list = [...S.calc.results].sort((a, b) => tab[2](b) - tab[2](a));
    const top = list.slice(0, 3);
    const order = [top[1], top[0], top[2]];
    const maxXp = Math.max(1, ...S.calc.results.map((r) => r.xp));
    return `<div class="page-head"><h1>Bảng xếp hạng</h1><p>Cập nhật theo thời gian thực từ các lượt đăng đã duyệt.</p></div>
    <div class="seg" style="margin-bottom:14px">${LB_TABS.map(([k, t]) => `<button data-act="lb-tab" data-t="${k}" class="${tab[0] === k ? "on" : ""}">${t}</button>`).join("")}</div>
    <div class="grid2"><div class="card pad-l">
      ${list.length ? `<div class="podium">${order.map((r, i) => r ? `<div class="p p${[2, 1, 3][i]}">${avatar(r.member, i === 1 ? "xl" : "lg")}<div class="nm">${esc(r.member.full_name)}</div><div class="val">${tab[3](tab[2](r), r)}</div><div class="base"><div class="pos">${["🥈", "🥇", "🥉"][i]}</div></div></div>` : `<div></div>`).join("")}</div>` : `<div class="empty">Chưa có thành viên</div>`}
      <table class="lb">${list.map((r, i) => `<tr class="${r.member.id === S.me.id ? "me" : ""}"><td class="pos">${i + 1}</td><td><div class="row">${avatar(r.member)}<div><div class="b">${esc(r.member.full_name)}</div><div class="xs muted">${r.rank.icon} ${esc(r.rank.name)} · 🎟️ ${r.tickets}</div></div></div></td><td class="right b num">${tab[3](tab[2](r), r)}</td></tr>`).join("")}</table>
    </div>
    <div class="stack">
      <div class="card"><div class="ct">Đường đua XP</div><div class="race">${S.calc.results.map((r) => `<div class="lane"><span class="b small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.member.full_name)}</span><div class="track"><span class="runner" style="left:${5 + (r.xp / maxXp) * 78}%">${avatar(r.member)}</span><span class="flag">🏁</span></div><span class="small b num right">${fmtN(r.xp)}</span></div>`).join("")}</div></div>
      ${potCard()}
    </div></div>`;
  },
};
actions["lb-tab"] = (el) => { S.ui.lbTab = el.dataset.t; render(); };

export function potCard() {
  const pot = S.calc.pot, cfg = S.data.config;
  return `<div class="card ink"><div class="spread"><div class="ct" style="color:var(--blush);margin:0">HŨ THƯỞNG ${pot.projected ? "· DỰ KIẾN NẾU KẾT THÚC HÔM NAY" : "· KẾT QUẢ"}</div></div>
    <div style="font-size:38px;font-weight:900;margin:6px 0 2px">${fmtVnd(pot.total)}</div>
    <div class="small" style="color:var(--blush)">${pot.payers} người × ${fmtVnd(cfg.pot.contribution)}</div>
    <div style="margin-top:12px">${pot.awards.map((a) => `<div class="spread" style="padding:7px 0;border-top:1px solid #5a4546"><span><span style="font-size:16px">${a.icon || "🏅"}</span> <b>${esc(a.name)}</b> <span class="small" style="color:var(--blush)">${a.pct}%</span><br><span class="small" style="color:#d9c3c3">${a.winners.length ? a.winners.map((id) => esc(memberById(id)?.full_name)).join(", ") : "chưa có ai — dồn sang " + (CRITERIA[cfg.pot.fallback] || "").toLowerCase()}</span></span><b class="num">${fmtVnd(a.amount)}</b></div>`).join("")}</div>
    ${S.me.role !== "admin" && pot.byMember[S.me.id] ? `<div class="banner coral" style="margin-top:10px"><span class="e">💰</span>Bạn đang nhận dự kiến <b>&nbsp;${fmtVnd(pot.byMember[S.me.id])}</b></div>` : ""}</div>`;
}

// ---------------------------------------------------------------------
//  HÀNH TRÌNH 4 CHẶNG
// ---------------------------------------------------------------------
views.journey = {
  render(S) {
    const r = mine();
    const stages = sortStages(S.data.stages);
    const P = S.data.config.program;
    const total = dateRange(P.start_date, P.end_date).length;
    const progress = Math.max(0, Math.min(1, (dateRange(P.start_date, S.today).length - 1) / Math.max(1, total - 1)));
    const W = 900, H = 300;
    const pathD = `M 60 200 C 190 200, 210 90, 340 100 S 530 220, 620 190 S 780 80, 850 90`;
    return `<div class="page-head"><h1>Hành trình ${stages.length} chặng</h1><p>${fmtDateY(P.start_date)} → ${fmtDateY(P.end_date)} · ${total} ngày. Qua mỗi chặng nhận 1 vé — đủ vé là Về đích trọn vẹn.</p></div>
    <div class="card pad-l journey"><svg viewBox="0 0 ${W} ${H}" id="jsvg">
      <path d="${pathD}" fill="none" stroke="#fde2dc" stroke-width="26" stroke-linecap="round"/>
      <path d="${pathD}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="10 12" stroke-linecap="round"/>
      <path id="jprog" d="${pathD}" fill="none" stroke="#f15b5c" stroke-width="8" stroke-linecap="round" opacity=".9"/>
      <g id="jnodes"></g><g id="jme"></g></svg>
      ${r ? `<div class="spread" style="margin-top:4px"><div><div class="ct" style="margin:0">Vé chặng của bạn</div></div><div class="tickets">${r.stages.map((s) => `<div class="ticket ${s.result === "passed" ? "got" : s.result === "failed" ? "lost" : s.status === "active" ? "track" : ""}"><div><span class="e">${esc(s.stage.emoji)}</span>Chặng ${s.stage.ord}</div></div>`).join("")}</div></div>` : ""}
    </div>
    <div class="grid2" style="margin-top:14px">${stages.map((s) => {
      if (r) return stageCard(r.stages.find((x) => x.stage.id === s.id), r);
      const rs = S.calc.results.map((x) => ({ m: x.member, st: x.stages.find((y) => y.stage.id === s.id) }));
      return `<div class="card"><div class="ct">Chặng ${s.ord} · ${fmtDate(s.start_date)}–${fmtDate(s.end_date)}</div><h3>${esc(s.emoji)} ${esc(s.name)}</h3>
        <div class="small muted b">${unitTxt(s.daily_target)} · ${(s.goals || []).map((g) => esc(g.label)).join(" · ")}</div>
        <div class="row wrap" style="margin-top:10px">${rs.map(({ m, st }) => `<span class="tag ${{ passed: "verified", on_track: "verified", failed: "rejected", behind: "flagged" }[st?.result] || "line"}">${esc(m.full_name)}</span>`).join("")}</div></div>`;
    }).join("")}</div>
    ${r ? `<div class="sec-title"><span class="k">LỊCH</span><h2>Từng ngày của bạn</h2></div><div class="card">${heatmap(r)}</div>` : ""}`;
  },
  mount() {
    const svg = document.getElementById("jsvg"); if (!svg) return;
    const path = svg.querySelector("#jprog"), len = path.getTotalLength();
    const stages = sortStages(S.data.stages), P = S.data.config.program;
    const total = dateRange(P.start_date, P.end_date).length - 1 || 1;
    const at = (d) => Math.max(0, Math.min(1, (dateRange(P.start_date, d).length - 1) / total));
    const prog = S.today < P.start_date ? 0 : at(S.today > P.end_date ? P.end_date : S.today);
    path.style.strokeDasharray = `${len * prog} ${len}`;
    const r = mine();
    const ns = "http://www.w3.org/2000/svg";
    let g = "";
    stages.forEach((s) => {
      const pt = path.getPointAtLength(len * at(s.start_date));
      const res = r?.stages.find((x) => x.stage.id === s.id);
      const fill = res?.result === "passed" ? "#2f9e6e" : res?.result === "failed" ? "#c4453b" : res?.status === "active" || (!r && S.today >= s.start_date && S.today <= s.end_date) ? "#f15b5c" : "#fff";
      const tc = fill === "#fff" ? "#f15b5c" : "#fff";
      g += `<g transform="translate(${pt.x},${pt.y})"><circle r="34" fill="${fill}" stroke="#f15b5c" stroke-width="4"/><text text-anchor="middle" dy="10" font-size="30">${esc(s.emoji)}</text>
        <text text-anchor="middle" y="66" font-size="24" font-weight="900" fill="#3b2b2c">Chặng ${s.ord}</text><text text-anchor="middle" y="90" font-size="20" font-weight="700" fill="#8a7072">${esc(s.name)}</text></g>`;
      void tc;
    });
    const end = path.getPointAtLength(len);
    g += `<g transform="translate(${end.x + 10},${end.y - 44})"><text text-anchor="middle" font-size="40">🏆</text></g>`;
    svg.querySelector("#jnodes").innerHTML = g;
    if (S.today >= P.start_date) {
      const me = path.getPointAtLength(len * prog);
      const m = S.me.role === "admin" ? null : S.me;
      svg.querySelector("#jme").innerHTML = `<g transform="translate(${me.x},${me.y - 52})"><rect x="-66" y="-22" width="132" height="36" rx="18" fill="#3b2b2c"/><text text-anchor="middle" dy="3" font-size="19" font-weight="900" fill="#fff">${m ? "Bạn" : "Hôm nay"} · ${fmtDate(S.today)}</text><path d="M -8 14 L 0 24 L 8 14 Z" fill="#3b2b2c"/></g>`;
    }
    void ns;
  },
};

// ---------------------------------------------------------------------
//  LUẬT CHƠI (tự sinh từ cấu hình admin)
// ---------------------------------------------------------------------
views.rules = {
  render(S) {
    const c = S.data.config, X = c.xp, stages = sortStages(S.data.stages);
    return `<div class="page-head"><h1>Luật chơi</h1><p>Mọi con số dưới đây lấy trực tiếp từ cài đặt hiện tại của chương trình.</p></div>
    <div class="card pad-l rules">
      <h3>🎯 Mục tiêu</h3><ul><li>${esc(c.program.name)}: ${fmtDateY(c.program.start_date)} → ${fmtDateY(c.program.end_date)}.</li>
        ${perChannel(c) ? `<li>Mỗi người đăng ký <b>${c.program.channels_required || 6} tài khoản kênh</b> (2 kênh × 3 nền tảng). Một ngày <b>đủ chỉ tiêu</b> khi <b>từng tài khoản</b> đều có đủ số video được duyệt của chặng (mặc định ${c.program.default_daily_target} video/kênh/ngày) — đăng dư ở kênh này không bù cho kênh khác.</li>`
          : `<li>Mỗi ngày đạt <b>chỉ tiêu lượt đăng được duyệt</b> của chặng (mặc định ${c.program.default_daily_target} lượt/ngày).</li>`}
        <li>Chỉ lượt đăng <b>đã duyệt</b> mới được tính. Lượt bị loại hoặc bị gỡ sau khi quét lại sẽ không tính.</li></ul>
      ${c.program.require_shoot !== false ? `<h3>🎬 Quay trước, đăng sau</h3><ul><li>Mỗi ngày <b>quay đủ ${c.program.default_shoot_target} video</b> (mỗi chặng có thể khác) và tải vào <b>thư mục Google Drive</b> của mình trước 23:59. Hệ thống tự đếm video theo ngày tải lên.</li>
        <li>Không tính: video dưới ${c.program.shoot_min_seconds ?? 8} giây, file tải lại trùng y hệt video cũ, video bị admin loại.</li>
        <li><b>Ngày trọn vẹn = đủ quay + đủ đăng.</b> Thiếu một trong hai là chưa đủ chỉ tiêu ngày, chuỗi lửa không được cộng.</li>
        <li>Mỗi video quay được tính: <b>+${c.xp.shoot_video} XP</b>.</li></ul>` : ""}
      <h3>🗺️ ${stages.length} chặng</h3><ul>${stages.map((s) => `<li><b>${esc(s.emoji)} Chặng ${s.ord} – ${esc(s.name)}</b> (${fmtDate(s.start_date)}–${fmtDate(s.end_date)}): ${c.program.require_shoot !== false ? `quay ${s.shoot_target ?? c.program.default_shoot_target} video/ngày, ` : ""}đăng ${unitTxt(s.daily_target)}. Qua chặng khi: ${(s.goals || []).map((g) => esc(g.label || `${METRICS[g.metric]?.label} ≥ ${g.value}`)).join("; ") || "—"}. ${s.reward ? "Thưởng: " + esc(s.reward) : ""}</li>`).join("")}</ul>
      <h3>⭐ Cách tính XP</h3><ul>
        <li>Mỗi lượt đăng được duyệt: <b>+${X.post_ontime}</b> nếu đúng khung giờ, <b>+${X.post_late}</b> nếu ngoài khung giờ.</li>
        <li>Ngày đủ chỉ tiêu (ngày trọn vẹn): <b>+${X.full_day}</b>.</li>
        <li>Chuỗi lửa 🔥: mỗi ngày trọn vẹn liên tiếp cộng thêm <b>${X.streak_per_day} × số ngày chuỗi</b> (tối đa +${X.streak_cap}/ngày). Hôm nay chưa xong thì chuỗi chưa mất — hết ngày mà thiếu chỉ tiêu thì chuỗi về 0.</li>
        <li>Có mặt họp đầu/cuối ngày: <b>+${X.meeting}</b> mỗi buổi (vào muộn quá ${c.meetings.late_minutes} phút: +${X.meeting_late}).</li>
        <li>Mốc view mỗi video (lấy mốc cao nhất): ${X.view_milestones.map((m) => `≥${fmtK(m.views)} view: <b>+${m.xp}</b>`).join(" · ")}${c.verification.views_need_approval ? " — cần ảnh chụp số liệu để xác thực" : ""}.</li>
        <li>Qua mỗi chặng: <b>+${X.stage_pass}</b> và 1 vé chặng 🎟️.</li></ul>
      <h3>🏅 Cấp bậc</h3><ul>${c.ranks.map((r) => `<li>${r.icon} <b>${esc(r.name)}</b>: từ ${fmtN(r.xp)} XP</li>`).join("")}</ul>
      <h3>💰 Hũ thưởng</h3><ul><li>Mỗi người góp <b>${fmtVnd(c.pot.contribution)}</b>. Toàn bộ được chia khi kết thúc chương trình:</li>
        ${c.pot.awards.map((a) => `<li>${a.icon || "🏅"} <b>${esc(a.name)}</b>: ${a.pct}% hũ — ${esc(CRITERIA[a.criterion] || a.criterion)}${a.criterion === "rank" ? ` (hạng ${a.rank})` : ""}. Bằng nhau thì chia đều.</li>`).join("")}
        <li>Hạng mục không ai đạt → tiền dồn sang: <b>${esc(CRITERIA[c.pot.fallback] || c.pot.fallback)}</b>.</li></ul>
      <h3>🗓️ Họp check-in / check-out</h3><ul><li>Họp đầu ngày ${c.meetings.checkin_time}, cuối ngày ${c.meetings.checkout_time}. Admin chiếu mã 4 số đổi mỗi ${c.meetings.code_seconds} giây — nhập mã trong app + gửi báo cáo ngắn để được tính có mặt.</li><li>Cổng điểm danh đóng sau ${c.meetings.close_minutes} phút kể từ khi mở họp.</li></ul>
      <h3>🛡️ Xác minh & chống gian lận</h3><ul>
        <li>Hệ thống kiểm tra: link có thật và công khai, đúng kênh bạn đã đăng ký, giờ đăng thật (TikTok/YouTube/Instagram), không nộp trùng, nộp trong ${c.verification.late_submit_hours} giờ sau khi đăng.</li>
        <li>Claude AI đọc tiêu đề, thumbnail và ảnh chụp để đánh giá bài thật / đúng chủ đề.</li>
        ${Object.entries(c.verification.auto_sync || {}).filter(([, v]) => v).length ? `<li><b>${Object.entries(c.verification.auto_sync).filter(([, v]) => v).map(([k]) => PLATFORMS[k].name).join(" & ")}</b>: hệ thống tự quét kênh mỗi giờ — video mới được tự ghi nhận kèm giờ đăng thật và lượt xem, không cần nộp link.</li>` : ""}
        ${c.verification.require_screenshot.filter((p) => !(c.verification.auto_sync || {})[p]).length ? `<li>${c.verification.require_screenshot.filter((p) => !(c.verification.auto_sync || {})[p]).map((p) => PLATFORMS[p].name).join(", ")}: gửi kèm ảnh chụp bài đăng thấy rõ tên kênh và giờ đăng.</li>` : ""}
        <li>Sau ${c.verification.recheck_hours} giờ hệ thống quét lại: video bị xoá/ẩn sẽ bị gỡ khỏi điểm.</li>
        <li>Khung giờ vàng: ${c.windows.map((w) => `${esc(w.label || "")} ${w.from}–${w.to}`).join(" · ")} (admin có thể đặt riêng cho từng người).</li></ul>
    </div>`;
  },
};

// ---------------------------------------------------------------------
//  TÀI KHOẢN + KÊNH CỦA TÔI
// ---------------------------------------------------------------------
views.profile = {
  render(S) {
    const me = S.me, can = S.data.config.program.members_can_edit_channels || me.role === "admin";
    const chans = myChannels();
    return `<div class="page-head"><h1>Tài khoản</h1></div>
    <div class="grid2"><div class="card pad-l"><div class="row">${avatar(me, "lg")}<div><h2>${esc(me.full_name)}</h2><div class="muted">@${esc(me.username)} · ${me.role === "admin" ? "Admin" : "Thành viên"}</div></div></div>
      <div class="divider"></div><form data-form="change-pw" class="stack-s"><label class="f">Đổi mật khẩu</label><input class="in" type="password" name="pw" minlength="6" required placeholder="Mật khẩu mới (≥ 6 ký tự)"><button class="btn sm">Lưu mật khẩu</button></form>
      <div class="divider"></div><div class="row wrap"><a class="btn ghost sm" href="#/rules">${icon("book", 16)} Luật chơi</a><button class="btn dark sm" data-act="logout">${icon("logout", 16)} Đăng xuất</button></div>${pushCard()}</div>
    ${me.role !== "admin" ? `<div class="card pad-l"><div class="ct">Thư mục Google Drive nộp video đã quay</div>
      <form data-form="drive-folder" class="stack-s"><input class="in" name="url" value="${esc(me.drive_folder || "")}" placeholder="https://drive.google.com/drive/folders/…" inputmode="url">
      <ol class="small" style="margin:4px 0 0;padding-left:18px"><li>Trên Google Drive, tạo một thư mục, ví dụ <b>Quay video – ${esc(me.full_name)}</b>.</li><li>Bấm <b>Chia sẻ</b> → Quyền truy cập chung: <b>Bất kỳ ai có đường liên kết</b> → <b>Người xem</b>.</li><li>Bấm <b>Sao chép đường liên kết</b> rồi dán vào ô trên.</li><li>Mỗi ngày tải video đã quay vào thư mục này (được tạo thư mục con theo ngày).</li></ol>
      <button class="btn sm">Lưu thư mục</button></form></div>` : ""}
    ${me.role === "admin" ? `<div class="card"><div class="ct">Admin</div><p class="small">Admin không tham gia xếp hạng. Kênh của thành viên quản lý trong mục <a href="#/members">Thành viên</a>.</p></div>` :
    `<div class="card pad-l"><div class="ct">Kênh của tôi</div>
      ${chans.length ? chans.map((c) => `<div class="spread" style="padding:8px 0;border-bottom:1px solid var(--line2)"><span class="row">${plat(c.platform)}<span><b>@${esc(c.handle)}</b><br><span class="xs muted">${esc(c.label || PLATFORMS[c.platform]?.name)}${c.external_id ? " · ID " + esc(c.external_id) : ""}${c.last_synced_at ? " · quét " + fmtDT(c.last_synced_at) : ""}</span></span></span>${can ? `<button class="icon-btn" data-act="del-channel" data-id="${c.id}" title="Xoá">${icon("trash", 18)}</button>` : ""}</div>`).join("") : `<p class="muted small">Chưa có kênh.</p>`}
      ${can ? `<form data-form="add-channel" class="stack-s" style="margin-top:12px"><input type="hidden" name="user_id" value="${me.id}"><div class="fields">
        <div><label class="f">Nền tảng</label><select class="in" name="platform">${Object.entries(PLATFORMS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("")}</select></div>
        <div><label class="f">Tên kênh (@handle)</label><input class="in" name="handle" required placeholder="@tenkenh"></div></div>
        <div class="fields"><div><label class="f">Ghi chú</label><input class="in" name="label" placeholder="VD: Kênh 1 – giảm mỡ bụng"></div>
        <div><label class="f">ID kênh / ID Page <span class="muted">(không bắt buộc)</span></label><input class="in" name="external_id" placeholder="YouTube: UC… · Facebook: số ID Page"></div></div>
        <div class="hint">YouTube: @handle là đủ, hệ thống tự tìm ID. Facebook: nhập tên người dùng của Page (facebook.com/<b>tenpage</b>) hoặc ID Page.</div>
        <button class="btn sm">Thêm kênh</button></form>`
        : `<p class="small muted">Liên hệ admin để thêm/sửa kênh.</p>`}</div>`}</div>`;
  },
};
forms["drive-folder"] = async (fd) => {
  const url = String(fd.get("url") || "").trim();
  if (url && !/drive\.google\.com\/.*(folders\/|id=)/.test(url)) throw new Error("Cần link thư mục Google Drive, dạng https://drive.google.com/drive/folders/…");
  await S.api.setMyDriveFolder(url); toast(url ? "Đã lưu thư mục Drive" : "Đã xoá thư mục Drive", "ok"); await refresh();
};
forms["change-pw"] = async (fd, f) => { await S.api.changePassword(fd.get("pw")); f.reset(); toast("Đã đổi mật khẩu", "ok"); };
forms["add-channel"] = async (fd, f) => {
  await S.api.addChannel({ user_id: fd.get("user_id"), platform: fd.get("platform"), handle: fd.get("handle"), label: fd.get("label") || "", external_id: String(fd.get("external_id") || "").trim() || null });
  f.reset(); toast("Đã thêm kênh", "ok"); closeModal(); await refresh();
};
actions["del-channel"] = async (el) => { if (!(await confirmBox("Xoá kênh này? Các lượt đã nộp vẫn giữ nguyên.", { ok: "Xoá", danger: true }))) return; await S.api.deleteChannel(el.dataset.id); toast("Đã xoá kênh"); await refresh(); };

// ---------------------------------------------------------------------
//  THÔNG BÁO ĐẨY + CỬA SỔ "ĐẾN GIỜ HỌP"
// ---------------------------------------------------------------------
export function pushCard({ compact = false } = {}) {
  const st = S.push || "unsupported";
  const box = (cls, inner) => `<div class="card ${cls}" style="margin-top:14px">${inner}</div>`;
  if (st === "on") return compact ? "" : box("", `<div class="spread wrap"><div><div class="ct" style="margin-bottom:2px">Thông báo</div><b>🔔 Đã bật trên thiết bị này</b><div class="small muted">Bạn sẽ được nhắc trước giờ họp và khi họp bắt đầu.</div></div><div class="row"><button class="btn sm ghost" data-act="push-test">Gửi thử</button><button class="btn sm ghost" data-act="push-off">Tắt</button></div></div>`);
  if (st === "ios-install") return box("blush", `<div class="ct">Bật thông báo trên iPhone</div><div class="small">iPhone chỉ nhận thông báo khi app được thêm ra Màn hình chính:</div>
    <ol class="small" style="margin:6px 0 0;padding-left:18px"><li>Mở trang này bằng <b>Safari</b></li><li>Bấm nút <b>Chia sẻ</b> (ô vuông có mũi tên lên) → <b>Thêm vào MH chính</b></li><li>Mở app <b>Xây kênh</b> từ biểu tượng mới trên màn hình chính</li><li>Vào lại đây và bấm <b>Bật thông báo</b></li></ol>`);
  if (st === "denied") return box("blush", `<div class="ct">Thông báo đang bị chặn</div><div class="small">Bạn đã từ chối thông báo trước đó. Mở cài đặt trình duyệt → <b>Cài đặt trang web</b> → <b>Thông báo</b> → cho phép trang này, rồi tải lại app.</div>`);
  if (st === "unsupported") return compact ? "" : box("", `<div class="ct">Thông báo</div><div class="small muted">Trình duyệt này chưa hỗ trợ thông báo đẩy. Dùng Chrome trên Android/máy tính, hoặc Safari trên iPhone (iOS 16.4 trở lên).</div>`);
  const demo = st === "demo";
  return box(compact ? "ink" : "", `<div class="spread wrap"><div style="min-width:220px" class="grow"><div class="ct" style="${compact ? "color:var(--blush);" : ""}margin-bottom:2px">Đừng lỡ giờ họp</div>
    <b>🔔 Bật thông báo trên điện thoại</b><div class="small" style="opacity:.8">Nhắc trước ${S.data.config.meetings.reminder_minutes || 0} phút, báo khi họp bắt đầu và tin của admin.${demo ? " (Bản demo không gửi được thông báo thật.)" : ""}</div></div>
    <button class="btn" data-act="push-on">Bật thông báo</button></div>`);
}
actions["push-on"] = async (el) => {
  el.disabled = true;
  try { await enablePush(S.api); toast("Đã bật thông báo 🔔", "ok"); await S.api.testPush().catch(() => {}); }
  finally { el.disabled = false; }
  S._keepScroll = true; await refresh();
};
actions["push-off"] = async () => { await disablePush(S.api); toast("Đã tắt thông báo trên thiết bị này"); S._keepScroll = true; await refresh(); };
actions["push-test"] = async () => { const r = await S.api.testPush(); toast(r?.sent ? "Đã gửi — xem thông báo trên máy" : "Chưa gửi được — thử tắt rồi bật lại", r?.sent ? "ok" : "bad"); };

const dismissed = new Set();
const isDismissed = (k) => { try { return dismissed.has(k) || sessionStorage.getItem(k) === "1"; } catch { return dismissed.has(k); } };
const dismiss = (k) => { dismissed.add(k); try { sessionStorage.setItem(k, "1"); } catch { /* */ } };
export function meetingAlert() {
  if (!S.me || !S.data || document.getElementById("modal")) return;
  const a = document.activeElement;
  if (a && ["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName)) return;
  const z = zoomInfo(S.data.config.meetings.zoom_url);
  const om = openMeetings();
  if (S.me.role === "admin") {
    if (S.route === "live") return;
    const m = om.find((x) => x.opened_by !== S.me.id && Date.now() - new Date(x.opened_at).getTime() < 20 * 60000 && !isDismissed("alert-" + x.id));
    if (!m) return;
    dismiss("alert-" + m.id);
    openModal(`<div class="center"><div style="font-size:46px">🔴</div><h2>Đến giờ ${m.kind === "checkin" ? "họp đầu ngày" : "họp cuối ngày"}</h2>
      <p class="muted">Điểm danh đã mở lúc ${fmtTime(m.opened_at)}${m.opened_by ? "" : " (tự động theo lịch)"} và đã báo cho cả đội. Mở Zoom rồi chia sẻ màn hình mã.</p>
      <div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn lg" data-act="admin-go-live" data-id="${m.id}">${icon("screen", 18)} ${z ? "Mở Zoom & chiếu mã" : "Chiếu mã"}</button><button class="btn ghost" data-act="close-modal">Để sau</button></div></div>`);
    return;
  }
  if (S.route === "meetings") return;
  const m = om.find((x) => !S.data.attendance.some((t) => t.meeting_id === x.id && t.user_id === S.me.id) && !isDismissed("alert-" + x.id));
  if (!m) return;
  dismiss("alert-" + m.id);
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* */ }
  openModal(`<div class="center"><div style="font-size:46px">🔴</div><h2>Đến giờ ${m.kind === "checkin" ? "họp đầu ngày" : "họp cuối ngày"}!</h2>
    <p class="muted">Vào Zoom rồi nhập mã trên màn hình để điểm danh. Cổng điểm danh đóng lúc <b>${fmtTime(m.closes_at)}</b>.</p>
    <div class="row" style="justify-content:center;flex-wrap:wrap">${z ? `<a class="btn lg" href="${esc(z.url)}" target="_blank" rel="noopener" data-act="alert-zoom">${icon("screen", 18)} Vào Zoom</a>` : ""}<button class="btn ${z ? "ghost" : "lg"}" data-act="alert-checkin">Điểm danh</button></div></div>`);
}
actions["alert-zoom"] = (el, e) => { e?.preventDefault?.(); window.open(el.href, "_blank", "noopener"); closeModal(); go("meetings"); };
actions["alert-checkin"] = () => { closeModal(); go("meetings"); };

export { mine, memberById, channelById, openMeetings, fmtGoal };
