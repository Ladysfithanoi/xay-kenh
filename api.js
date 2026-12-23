// =====================================================================
//  API — 2 chế độ chạy cùng một giao diện:
//   • SupabaseApi: dữ liệu thật (điền js/config.js)
//   • DemoApi:     dữ liệu mẫu lưu trong trình duyệt, để xem thử
// =====================================================================
import { DEFAULT_CONFIG, DEFAULT_STAGES } from "./defaults.js";
import { parseUrl, normHandle } from "./platform.js";
import { localDate, localHM, realToday, inWindows, windowsFor } from "./engine.js";

export function mergeConfig(saved) {
  const d = structuredClone(DEFAULT_CONFIG);
  if (!saved) return d;
  const out = { ...d, ...saved };
  for (const k of ["program", "xp", "pot", "meetings", "verification"]) out[k] = { ...d[k], ...(saved[k] || {}) };
  return out;
}

export async function createApi() {
  const c = window.XAYKENH_CONFIG || {};
  const api = c.supabaseUrl && c.supabaseAnonKey ? new SupabaseApi(c) : new DemoApi();
  await api.init();
  return api;
}

// Nén ảnh chụp trước khi tải lên (≤1400px, JPEG) để Claude đọc nhanh, tốn ít
export async function compressImage(file, max = 1400) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return await new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
}
const blobToDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });

function videoKeyOf(url) {
  const p = parseUrl(url);
  return p ? `${p.platform}:${p.id}` : `url:${url.trim().replace(/[?#].*$/, "").replace(/\/$/, "")}`;
}

// ---------------------------------------------------------------------
//  SUPABASE
// ---------------------------------------------------------------------
class SupabaseApi {
  constructor(c) {
    // Chấp nhận cả link dán thừa đuôi /rest/v1/ hoặc dấu / ở cuối
    this.c = { ...c, supabaseUrl: String(c.supabaseUrl).trim().replace(/\/(rest|auth)\/v1\/?.*$/, "").replace(/\/+$/, "") };
    this.mode = "supabase"; this.domain = c.usernameDomain || "xaykenh.ladysfit.vn";
  }
  async init() {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    this.sb = createClient(this.c.supabaseUrl, this.c.supabaseAnonKey);
    const { data } = await this.sb.auth.getSession();
    this.uid = data.session?.user?.id || null;
  }
  today() { return realToday(); }
  nowIso() { return new Date().toISOString(); }
  async me() {
    if (!this.uid) return null;
    const { data } = await this.sb.from("profiles").select("*").eq("id", this.uid).maybeSingle();
    return data;
  }
  async login(username, password) {
    const email = username.includes("@") ? username.trim() : `${username.trim().toLowerCase()}@${this.domain}`;
    const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) {
      const m = String(error.message || "");
      if (/not confirmed/i.test(m)) throw new Error(`Tài khoản ${email} chưa được xác nhận — admin vào Supabase → Authentication → Users để xác nhận (Confirm)`);
      if (/invalid login credentials/i.test(m)) throw new Error(`Sai tên đăng nhập hoặc mật khẩu (hệ thống đang tìm tài khoản ${email})`);
      throw new Error("Không đăng nhập được: " + m);
    }
    this.uid = data.user.id;
    const me = await this.me();
    if (!me) { await this.logout(); throw new Error("Đăng nhập đúng nhưng tài khoản chưa có hồ sơ trong bảng profiles — chạy lệnh SQL tạo hồ sơ trong hướng dẫn"); }
    if (me.active === false) { await this.logout(); throw new Error("Tài khoản đã bị khoá — liên hệ admin"); }
    return me;
  }
  async logout() { await this.sb.auth.signOut(); this.uid = null; }
  async changePassword(pw) { const { error } = await this.sb.auth.updateUser({ password: pw }); if (error) throw error; }

  async loadAll() {
    const q = (t, cols = "*") => this.sb.from(t).select(cols);
    const [st, sg, pr, ch, po, me, at] = await Promise.all([
      q("settings").eq("key", "program").maybeSingle(), q("stages"), q("profiles"), q("channels"),
      q("posts").order("submitted_at", { ascending: false }),
      q("meetings", "id,kind,date,opened_at,closes_at,code_seconds,status,opened_by").order("opened_at", { ascending: false }),
      q("attendance"),
    ]);
    for (const r of [st, sg, pr, ch, po, me, at]) if (r.error) throw r.error;
    const ps = await q("push_subs", "id,user_id,created_at,ua");
    const prod = await q("productions").order("drive_created_at", { ascending: false });
    if (prod.error) throw prod.error;
    return {
      needsInit: !st.data, config: mergeConfig(st.data?.value), stages: sg.data, members: pr.data, channels: ch.data,
      posts: po.data, meetings: me.data, attendance: at.data, pushSubs: ps.data || [], productions: prod.data || [],
    };
  }
  async saveConfig(cfg) {
    const { error } = await this.sb.from("settings").upsert({ key: "program", value: cfg, updated_at: new Date().toISOString() });
    if (error) throw error;
  }
  async initDefaults() {
    await this.saveConfig(structuredClone(DEFAULT_CONFIG));
    const { count } = await this.sb.from("stages").select("id", { count: "exact", head: true });
    if (!count) { const { error } = await this.sb.from("stages").insert(DEFAULT_STAGES); if (error) throw error; }
  }
  async saveStage(s) {
    const row = { ord: s.ord, name: s.name, emoji: s.emoji, start_date: s.start_date, end_date: s.end_date, daily_target: s.daily_target, shoot_target: s.shoot_target ?? null, goals: s.goals, reward: s.reward };
    const r = s.id ? await this.sb.from("stages").update(row).eq("id", s.id) : await this.sb.from("stages").insert(row);
    if (r.error) throw r.error;
  }
  async deleteStage(id) { const r = await this.sb.from("stages").delete().eq("id", id); if (r.error) throw r.error; }

  async uploadShot(file) {
    const blob = await compressImage(file);
    const path = `${this.uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await this.sb.storage.from("screenshots").upload(path, blob, { contentType: "image/jpeg" });
    if (error) throw new Error("Tải ảnh lỗi: " + error.message);
    return path;
  }
  async shotUrl(path) {
    if (!path) return null;
    const { data } = await this.sb.storage.from("screenshots").createSignedUrl(path, 3600);
    return data?.signedUrl || null;
  }
  async invoke(fn, body) {
    const { data, error } = await this.sb.functions.invoke(fn, { body });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).error || msg; } catch { /* giữ msg */ }
      throw new Error(msg);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }
  async submitPost({ channel_id, platform, url, shotFile }) {
    const screenshot_path = shotFile ? await this.uploadShot(shotFile) : null;
    const { data, error } = await this.sb.from("posts").insert({
      user_id: this.uid, channel_id, platform, url: url.trim(), video_key: videoKeyOf(url), program_date: this.today(), screenshot_path,
    }).select().single();
    if (error) throw new Error(error.code === "23505" ? "Video này đã được nộp trước đó" : error.message);
    try { await this.invoke("verify-post", { post_id: data.id }); } catch (e) { return { post: data, verifyError: e.message }; }
    return { post: data };
  }
  async addShot(postId, file) {
    const path = await this.uploadShot(file);
    const r = await this.sb.from("posts").update({ screenshot_path: path }).eq("id", postId);
    if (r.error) throw r.error;
  }
  async updateViews(postId, views, file) {
    const patch = { views: Number(views) };
    if (file) patch.views_screenshot = await this.uploadShot(file);
    const r = await this.sb.from("posts").update(patch).eq("id", postId);
    if (r.error) throw r.error;
    if (file) return await this.invoke("verify-post", { post_id: postId, mode: "views" });
    return null;
  }
  async deletePost(id) { const r = await this.sb.from("posts").delete().eq("id", id); if (r.error) throw r.error; }
  async verify(id) { return this.invoke("verify-post", { post_id: id }); }
  async verifyViews(id) { return this.invoke("verify-post", { post_id: id, mode: "views" }); }
  async recheckAll() { return this.invoke("verify-post", { mode: "recheck" }); }
  async syncChannels() { return this.invoke("verify-post", { mode: "sync" }); }
  // Thông báo đẩy
  async vapidKey() { return (await this.invoke("notify", { mode: "vapid" })).publicKey; }
  async savePushSub(s) {
    const r = await this.sb.from("push_subs").upsert({ user_id: this.uid, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, ua: navigator.userAgent.slice(0, 200) }, { onConflict: "endpoint" });
    if (r.error) throw r.error;
  }
  async deletePushSub(endpoint) { await this.sb.from("push_subs").delete().eq("endpoint", endpoint); }
  async notifyMeeting(id) { return this.invoke("notify", { mode: "meeting", meeting_id: id }); }
  async broadcast(title, body) { return this.invoke("notify", { mode: "broadcast", title, body }); }
  async testPush() { return this.invoke("notify", { mode: "test" }); }
  async updatePost(id, patch) {
    const r = await this.sb.from("posts").update({ ...patch, reviewed_by: this.uid, reviewed_at: new Date().toISOString() }).eq("id", id);
    if (r.error) throw r.error;
  }
  async addChannel(ch) {
    const r = await this.sb.from("channels").insert({ ...ch, handle: normHandle(ch.handle) });
    if (r.error) throw new Error(r.error.code === "23505" ? "Kênh này đã có người đăng ký" : r.error.message);
  }
  async deleteChannel(id) { const r = await this.sb.from("channels").delete().eq("id", id); if (r.error) throw r.error; }
  async updateProfile(id, patch) { const r = await this.sb.from("profiles").update(patch).eq("id", id); if (r.error) throw r.error; }
  // Video đã quay (Drive)
  async setMyDriveFolder(url) { const { error } = await this.sb.rpc("set_my_drive_folder", { p_url: url }); if (error) throw error; }
  async updateProduction(id, patch) { const r = await this.sb.from("productions").update(patch).eq("id", id); if (r.error) throw r.error; }
  async addManualShots(userId, date, n, note) {
    const rows = Array.from({ length: n }, (_, i) => ({ user_id: userId, date, file_id: `manual:${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`, name: `Cộng tay bởi admin${note ? " — " + note : ""}`, status: "counted", source: "manual", drive_created_at: new Date().toISOString() }));
    const r = await this.sb.from("productions").insert(rows); if (r.error) throw r.error;
  }
  async deleteProduction(id) { const r = await this.sb.from("productions").delete().eq("id", id); if (r.error) throw r.error; }
  async adminUsers(body) { return this.invoke("admin-users", body); }

  async openMeeting(kind, cfg) {
    const now = Date.now();
    const r = await this.sb.from("meetings").insert({
      kind, date: this.today(), opened_at: new Date(now).toISOString(),
      closes_at: new Date(now + cfg.meetings.close_minutes * 60000).toISOString(),
      code_seconds: cfg.meetings.code_seconds, opened_by: this.uid,
    }).select("id").single();
    if (r.error) throw r.error;
    return r.data.id;
  }
  async updateMeeting(id, patch) { const r = await this.sb.from("meetings").update(patch).eq("id", id); if (r.error) throw r.error; }
  async deleteMeeting(id) { const r = await this.sb.from("meetings").delete().eq("id", id); if (r.error) throw r.error; }
  async meetingCode(id) { const { data, error } = await this.sb.rpc("meeting_code", { p_meeting: id }); if (error) throw error; return data; }
  async checkin(id, code, report) {
    const { error } = await this.sb.rpc("meeting_checkin", { p_meeting: id, p_code: code, p_report: report });
    if (error) throw new Error(error.message);
  }
  async setAttendance(meetingId, userId, present, at) {
    const r = present
      ? await this.sb.from("attendance").upsert({ meeting_id: meetingId, user_id: userId, at, report: { manual: true } })
      : await this.sb.from("attendance").delete().eq("meeting_id", meetingId).eq("user_id", userId);
    if (r.error) throw r.error;
  }
}

// ---------------------------------------------------------------------
//  DEMO (dữ liệu mẫu trong trình duyệt)
// ---------------------------------------------------------------------
const DEMO_KEY = "xaykenh-demo-v5";
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

export function demoMeetingCode(m, offset = 0) {
  const w = Math.floor(Date.now() / 1000 / m.code_seconds) + offset;
  return String(hash(m.secret + ":" + w) % 10000).padStart(4, "0");
}

class DemoApi {
  constructor() { this.mode = "demo"; }
  async init() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch { /* bộ nhớ trình duyệt không dùng được */ }
    if (!s) s = await this.seed();
    this.s = s;
    try { this.uid = sessionStorage.getItem(DEMO_KEY + "-uid"); } catch { this.uid = this._uid || null; }
  }
  async seed() { const { buildDemo } = await import("./demo-data.js"); const s = buildDemo(); this.s = s; this.save(); return s; }
  async resetDemo() { try { localStorage.removeItem(DEMO_KEY); } catch { /* */ } await this.seed(); }
  save() { try { localStorage.setItem(DEMO_KEY, JSON.stringify(this.s)); } catch { /* bỏ qua */ } }
  setUid(u) { this.uid = u; this._uid = u; try { u ? sessionStorage.setItem(DEMO_KEY + "-uid", u) : sessionStorage.removeItem(DEMO_KEY + "-uid"); } catch { /* */ } }
  today() { return this.s.demoToday; }
  setDemoToday(d) { this.s.demoToday = d; this.save(); }
  nowIso() {
    const hm = localHM(new Date().toISOString());
    const sec = String(new Date().getSeconds()).padStart(2, "0");
    return new Date(`${this.s.demoToday}T${hm}:${sec}+07:00`).toISOString();
  }
  async me() { return this.s.members.find((m) => m.id === this.uid) || null; }
  async login(username, password) {
    const m = this.s.members.find((x) => x.username === username.trim().toLowerCase());
    if (!m || password !== (this.s.passwords[m.id] || "demo")) throw new Error("Sai tên đăng nhập hoặc mật khẩu");
    if (m.active === false) throw new Error("Tài khoản đã bị khoá — liên hệ admin");
    this.setUid(m.id);
    return m;
  }
  async logout() { this.setUid(null); }
  async changePassword(pw) { this.s.passwords[this.uid] = pw; this.save(); }
  async loadAll() {
    const s = structuredClone(this.s);
    return { needsInit: false, pushSubs: [], productions: s.productions || [], config: mergeConfig(s.config), stages: s.stages, members: s.members, channels: s.channels, posts: s.posts.sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1)), meetings: s.meetings.map(({ secret, ...m }) => m).sort((a, b) => (a.opened_at < b.opened_at ? 1 : -1)), attendance: s.attendance };
  }
  async saveConfig(cfg) { this.s.config = cfg; this.save(); }
  async initDefaults() {}
  async saveStage(st) {
    if (st.id) this.s.stages = this.s.stages.map((x) => (x.id === st.id ? { ...x, ...st } : x));
    else this.s.stages.push({ ...st, id: rid() });
    this.save();
  }
  async deleteStage(id) { this.s.stages = this.s.stages.filter((x) => x.id !== id); this.save(); }
  async shotUrl(path) { return path?.startsWith("data:") ? path : null; }
  async submitPost({ channel_id, platform, url, shotFile }) {
    const key = videoKeyOf(url);
    if (this.s.posts.some((p) => p.video_key === key)) throw new Error("Video này đã được nộp trước đó");
    const now = this.nowIso();
    const post = {
      id: rid(), user_id: this.uid, channel_id, platform, url: url.trim(), video_key: key, program_date: this.today(), submitted_at: now,
      posted_at: null, title: null, thumbnail_url: null, author: null, screenshot_path: shotFile ? await blobToDataUrl(await compressImage(shotFile, 900)) : null,
      views: 0, views_verified: false, status: "pending", checks: {}, ai: null, on_time: null,
    };
    this.s.posts.push(post); this.save();
    setTimeout(() => this.verify(post.id).then(() => window.dispatchEvent(new Event("xaykenh:refresh"))), 1600);
    return { post };
  }
  async addShot(postId, file) { const p = this.s.posts.find((x) => x.id === postId); p.screenshot_path = await blobToDataUrl(await compressImage(file, 900)); this.save(); }
  async updateViews(postId, views, file) {
    const p = this.s.posts.find((x) => x.id === postId);
    p.views = Number(views); p.views_verified = false;
    if (file) {
      p.views_screenshot = await blobToDataUrl(await compressImage(file, 900));
      // Demo: giả lập Claude đọc được số view gần đúng
      const seen = Math.round(p.views * (1 + Math.random() * 0.08));
      p.views_verified = true;
      p.ai = { ...(p.ai || {}), views_check: { views_seen: seen, ok: true, summary: `(Demo) Claude đọc được khoảng ${seen.toLocaleString("vi-VN")} lượt xem trong ảnh.` } };
    }
    this.save();
    return p.ai?.views_check || null;
  }
  async deletePost(id) { this.s.posts = this.s.posts.filter((p) => p.id !== id); this.save(); }
  async verify(id) {
    // Mô phỏng đúng logic của edge function verify-post (không gọi mạng)
    const post = this.s.posts.find((p) => p.id === id);
    if (!post) return;
    const cfg = mergeConfig(this.s.config), V = cfg.verification;
    const member = this.s.members.find((m) => m.id === post.user_id);
    const p = parseUrl(post.url);
    const checks = {}, problems = [];
    let hard = false;
    if (!p) { Object.assign(post, { status: "rejected", checks: { link: { ok: false, msg: "Link không hợp lệ / không nhận diện được nền tảng" }, problems: ["Link không hợp lệ"] } }); this.save(); return { status: "rejected" }; }
    checks.link = { ok: true, platform: p.platform, id: p.id };
    checks.exists = { ok: ["facebook", "instagram"].includes(p.platform) ? null : true, source: "(demo) " + p.platform + " oEmbed" };
    const expected = this.s.channels.filter((c) => c.user_id === post.user_id && c.platform === p.platform).map((c) => normHandle(c.handle));
    const seen = p.handle || (p.platform === "youtube" ? expected[0] : "");
    if (!expected.length) { checks.channel = { ok: false }; problems.push(`Chưa đăng ký kênh ${p.platform}`); }
    else if (seen) { const ok = expected.includes(seen); checks.channel = { ok, seen, expected }; if (!ok) problems.push(`Video thuộc @${seen}, không phải kênh đã đăng ký (${expected.map((h) => "@" + h).join(", ")})`); }
    else checks.channel = { ok: null, expected };
    const postedAt = p.postedAt || null;
    if (postedAt) {
      const pd = localDate(postedAt);
      const lateH = (new Date(post.submitted_at) - new Date(postedAt)) / 3.6e6;
      checks.time = { ok: true, posted_at: postedAt, local: `${pd} ${localHM(postedAt)}`, late_hours: Math.round(lateH * 10) / 10 };
      if (pd < cfg.program.start_date) { hard = true; checks.time.ok = false; problems.push(`Video đăng ngày ${pd}, trước khi chương trình bắt đầu`); }
      else if (lateH > V.late_submit_hours) { checks.time.ok = false; problems.push(`Nộp link muộn ${Math.round(lateH)} giờ sau khi đăng`); }
      else if (lateH < -0.5) { checks.time.ok = false; problems.push("Giờ đăng sau giờ nộp — bất thường"); }
      post.program_date = pd; post.posted_at = postedAt;
    } else checks.time = { ok: null, msg: "Nền tảng không cho biết giờ đăng — dùng giờ nộp link" };
    const hm = localHM(postedAt || post.submitted_at);
    post.on_time = inWindows(hm, windowsFor(member, cfg));
    checks.window = { ok: post.on_time, at: hm };
    if (V.require_screenshot.includes(p.platform) && !(V.auto_sync || {})[p.platform] && !post.screenshot_path) problems.push(`Thiếu ảnh chụp bài đăng (bắt buộc với ${p.platform})`);
    const r = Math.random();
    post.ai = r < 0.82 ? { verdict: "pass", real_post: true, topic_ok: true, summary: "(Demo) Bài đăng công khai, đúng kênh, nội dung về tập luyện/giảm cân cho nữ." }
      : { verdict: "review", real_post: true, topic_ok: false, summary: "(Demo) Thumbnail giống video đã đăng hôm trước — cần admin xem lại." };
    if (post.ai.verdict !== "pass") problems.push("Claude đề nghị xem lại: " + post.ai.summary);
    checks.problems = problems;
    post.checks = checks;
    post.title = post.title || "(Demo) Video mới nộp";
    post.status = hard ? "rejected" : problems.length ? "flagged" : V.auto_approve ? "verified" : "flagged";
    post.last_checked_at = this.nowIso();
    this.save();
    return { status: post.status, problems };
  }
  async verifyViews(id) { return this.updateViews(id, this.s.posts.find((p) => p.id === id).views, null); }
  async recheckAll() {
    let checked = 0;
    for (const p of this.s.posts) if (p.status === "verified") { p.last_checked_at = this.nowIso(); checked++; }
    this.save();
    return { checked, removed: 0 };
  }
  async updatePost(id, patch) { const p = this.s.posts.find((x) => x.id === id); Object.assign(p, patch, { reviewed_by: this.uid, reviewed_at: this.nowIso() }); this.save(); }
  async vapidKey() { throw new Error("Demo không gửi được thông báo đẩy"); }
  async savePushSub() {}
  async deletePushSub() {}
  async notifyMeeting() { return { sent: 0 }; }
  async broadcast() { return { sent: 0, demo: true }; }
  async testPush() { return { sent: 0, demo: true }; }
  // Demo: giả lập lịch tự mở họp (bản thật do server chạy mỗi phút)
  tick() {
    const M = mergeConfig(this.s.config).meetings;
    if (!M.auto_open) return null;
    const now = new Date(this.nowIso()), vn = new Date(now.getTime() + 7 * 3600e3);
    const date = this.today(), mins = vn.getUTCHours() * 60 + vn.getUTCMinutes();
    if (!(M.days || [0, 1, 2, 3, 4, 5, 6]).includes(new Date(date + "T00:00:00Z").getUTCDay())) return null;
    let opened = null;
    for (const kind of ["checkin", "checkout"]) {
      const t = M[kind + "_time"]; if (!/^\d\d:\d\d$/.test(t || "")) continue;
      const at = +t.slice(0, 2) * 60 + +t.slice(3);
      if (mins >= at && mins < at + 20 && !this.s.meetings.some((m) => m.kind === kind && m.date === date)) {
        this.s.meetings.push({ id: rid(), kind, date, opened_at: now.toISOString(), closes_at: new Date(now.getTime() + M.close_minutes * 60000).toISOString(), secret: rid(), code_seconds: M.code_seconds, status: "open", opened_by: null, auto: true });
        opened = kind;
      }
    }
    if (opened) this.save();
    return opened;
  }
  async syncChannels() {
    // Demo: giả lập hệ thống tìm thấy video mới trên kênh YouTube / Fanpage
    const me = this.s.members.find((m) => m.id === this.uid);
    const cfg = mergeConfig(this.s.config), A = cfg.verification.auto_sync || {};
    const chans = this.s.channels.filter((c) => (me?.role === "admin" || c.user_id === this.uid) && ["youtube", "facebook"].includes(c.platform) && A[c.platform]);
    let added = 0;
    for (const c of chans) {
      const today = this.s.posts.filter((p) => p.channel_id === c.id && p.program_date === this.today()).length;
      if (today >= 2 || Math.random() < 0.35) { c.last_synced_at = this.nowIso(); continue; }
      const posted = new Date(new Date(this.nowIso()).getTime() - (10 + Math.random() * 120) * 60000).toISOString();
      const vid = c.platform === "youtube" ? Math.random().toString(36).slice(2, 13) : String(Date.now()).slice(-13);
      const hm = localHM(posted), owner = this.s.members.find((m) => m.id === c.user_id);
      const onTime = inWindows(hm, windowsFor(owner, cfg));
      this.s.posts.push({
        id: rid(), user_id: c.user_id, channel_id: c.id, platform: c.platform, video_key: `${c.platform}:${vid}`,
        url: c.platform === "youtube" ? `https://www.youtube.com/shorts/${vid}` : `https://www.facebook.com/reel/${vid}`,
        program_date: localDate(posted), submitted_at: this.nowIso(), posted_at: posted, title: "(Demo) Video tự phát hiện trên kênh", thumbnail_url: null, author: c.handle,
        screenshot_path: null, views: Math.round(Math.random() * 300), views_verified: true, status: "verified", on_time: onTime, source: "auto",
        checks: { auto: true, link: { ok: true, platform: c.platform }, exists: { ok: true, source: c.platform === "youtube" ? "youtube-rss (tự quét kênh)" : "facebook-page-api (tự quét Page)" }, channel: { ok: true, seen: c.handle }, time: { ok: true, local: `${localDate(posted)} ${hm}` }, window: { ok: onTime, at: hm }, problems: [] },
        ai: { verdict: "pass", summary: "(Demo) Đúng chủ đề giảm cân/tập luyện cho nữ." }, last_checked_at: this.nowIso(),
      });
      c.last_synced_at = this.nowIso();
      added++;
    }
    // Giả lập quét thư mục Drive: thêm vài video mới quay hôm nay
    const ppl = this.s.members.filter((m) => m.role === "member" && m.drive_folder && (me?.role === "admin" || m.id === this.uid));
    let shot = 0;
    for (const m of ppl) {
      const today = (this.s.productions || []).filter((p) => p.user_id === m.id && p.date === this.today()).length;
      const add = Math.min(10 - today, 1 + Math.floor(Math.random() * 3));
      for (let i = 0; i < add; i++) {
        this.s.productions.push({ id: rid(), user_id: m.id, date: this.today(), file_id: "demo-" + rid(), name: `VID_${this.today().replace(/-/g, "")}_${String(today + i + 1).padStart(2, "0")}.mp4`, mime: "video/mp4", duration_sec: 25 + Math.round(Math.random() * 40), drive_created_at: this.nowIso(), link: null, status: "counted", source: "drive" });
        shot++;
      }
    }
    this.save();
    return { channels: chans.length, added, updated: chans.length ? 3 : 0, drive: { members: ppl.length, added: shot }, errors: [] };
  }
  async addChannel(ch) {
    const h = normHandle(ch.handle);
    if (this.s.channels.some((c) => c.platform === ch.platform && c.handle === h)) throw new Error("Kênh này đã có người đăng ký");
    this.s.channels.push({ ...ch, handle: h, id: rid() }); this.save();
  }
  async deleteChannel(id) { this.s.channels = this.s.channels.filter((c) => c.id !== id); this.save(); }
  async updateProfile(id, patch) { Object.assign(this.s.members.find((m) => m.id === id), patch); this.save(); }
  async setMyDriveFolder(url) { this.s.members.find((m) => m.id === this.uid).drive_folder = url || null; this.save(); }
  async updateProduction(id, patch) { Object.assign(this.s.productions.find((p) => p.id === id), patch); this.save(); }
  async addManualShots(userId, date, n, note) {
    for (let i = 0; i < n; i++) this.s.productions.push({ id: rid(), user_id: userId, date, file_id: "manual:" + rid(), name: `Cộng tay bởi admin${note ? " — " + note : ""}`, status: "counted", source: "manual", drive_created_at: this.nowIso() });
    this.save();
  }
  async deleteProduction(id) { this.s.productions = this.s.productions.filter((p) => p.id !== id); this.save(); }
  async adminUsers(b) {
    if (b.action === "create") {
      const u = String(b.username || "").trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(u)) throw new Error("Tên đăng nhập 3–30 ký tự: chữ không dấu, số, . _ -");
      if (this.s.members.some((m) => m.username === u)) throw new Error("Tên đăng nhập đã tồn tại");
      if (String(b.password || "").length < 6) throw new Error("Mật khẩu tối thiểu 6 ký tự");
      const id = rid();
      this.s.members.push({ id, username: u, full_name: b.full_name || u, role: b.role === "admin" ? "admin" : "member", color: b.color || "#f15b5c", active: true, target_override: null, windows_override: null, contribution_paid: false, created_at: this.nowIso() });
      this.s.passwords[id] = b.password;
    } else if (b.action === "reset_password") this.s.passwords[b.user_id] = b.password;
    else if (b.action === "set_active") this.s.members.find((m) => m.id === b.user_id).active = !!b.active;
    else if (b.action === "delete") {
      this.s.members = this.s.members.filter((m) => m.id !== b.user_id);
      this.s.posts = this.s.posts.filter((p) => p.user_id !== b.user_id);
      this.s.channels = this.s.channels.filter((p) => p.user_id !== b.user_id);
    }
    this.save();
    return { ok: true };
  }
  async openMeeting(kind, cfg) {
    const now = new Date(this.nowIso()).getTime();
    const m = { id: rid(), kind, date: this.today(), opened_at: new Date(now).toISOString(), closes_at: new Date(now + cfg.meetings.close_minutes * 60000).toISOString(), secret: rid(), code_seconds: cfg.meetings.code_seconds, status: "open", opened_by: this.uid };
    this.s.meetings.push(m); this.save();
    return m.id;
  }
  async updateMeeting(id, patch) { Object.assign(this.s.meetings.find((m) => m.id === id), patch); this.save(); }
  async deleteMeeting(id) { this.s.meetings = this.s.meetings.filter((m) => m.id !== id); this.s.attendance = this.s.attendance.filter((a) => a.meeting_id !== id); this.save(); }
  async meetingCode(id) {
    const m = this.s.meetings.find((x) => x.id === id);
    return { code: demoMeetingCode(m), seconds_left: m.code_seconds - (Math.floor(Date.now() / 1000) % m.code_seconds) };
  }
  demoCode(id) { const m = this.s.meetings.find((x) => x.id === id); return m ? demoMeetingCode(m) : null; }
  async checkin(id, code, report) {
    const m = this.s.meetings.find((x) => x.id === id);
    if (!m) throw new Error("Không tìm thấy cuộc họp");
    if (m.status !== "open" || this.nowIso() > m.closes_at) throw new Error("Cuộc họp đã đóng điểm danh");
    if (![demoMeetingCode(m, 0), demoMeetingCode(m, -1)].includes(String(code).trim())) throw new Error("Mã không đúng hoặc đã hết hạn — nhìn lại màn hình cuộc họp");
    this.s.attendance = this.s.attendance.filter((a) => !(a.meeting_id === id && a.user_id === this.uid));
    this.s.attendance.push({ meeting_id: id, user_id: this.uid, at: this.nowIso(), report });
    this.save();
  }
  async setAttendance(meetingId, userId, present) {
    this.s.attendance = this.s.attendance.filter((a) => !(a.meeting_id === meetingId && a.user_id === userId));
    if (present) this.s.attendance.push({ meeting_id: meetingId, user_id: userId, at: this.s.meetings.find((m) => m.id === meetingId).opened_at, report: { manual: true } });
    this.save();
  }
}
