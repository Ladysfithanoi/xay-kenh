// =====================================================================
//  verify-post — xác minh video thành viên nộp
//  Gọi:  { post_id }                 → xác minh 1 lượt đăng (chủ bài hoặc admin)
//        { post_id, mode: "views" }  → đọc số view từ ảnh chụp analytics
//        { mode: "recheck" }         → quét lại các bài đã duyệt (admin hoặc cron)
//        { mode: "sync" }            → tự quét kênh YouTube + Facebook Page + thư mục Drive video đã quay
//                                      (admin: tất cả; thành viên: của mình)
//        { mode: "cron" }            → sync + recheck (lịch chạy mỗi giờ)
//  Secrets cần đặt (Supabase → Edge Functions → Secrets):
//        ANTHROPIC_API_KEY  (bắt buộc để Claude duyệt)
//        GOOGLE_API_KEY     (cần cho đếm video quay trên Drive — bật "Google Drive API" cho khoá;
//                            có thể dùng chung khoá YOUTUBE_API_KEY)
//        YOUTUBE_API_KEY    (tuỳ chọn: lấy giờ đăng + view YouTube)
//        FB_USER_TOKEN      (khuyên dùng: token dài hạn của admin có quyền trên các Fanpage → tự quét Facebook)
//        META_OEMBED_TOKEN  (tuỳ chọn: "app_id|app_secret" để đọc Instagram)
//        CRON_SECRET        (tuỳ chọn: cho lịch quét lại tự động)
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const YT_KEY = Deno.env.get("YOUTUBE_API_KEY");
const META_TOKEN = Deno.env.get("META_OEMBED_TOKEN");
const FB_TOKEN = Deno.env.get("FB_USER_TOKEN");
const GOOGLE_KEY = Deno.env.get("GOOGLE_API_KEY") || YT_KEY;
const GRAPH = "https://graph.facebook.com/v25.0";
const CRON_SECRET = Deno.env.get("CRON_SECRET");

// ---------- Nhận diện nền tảng + ID video + giờ đăng (giữ đồng bộ với js/platform.js) ----------
type Parsed = {
  platform: "tiktok" | "youtube" | "facebook" | "instagram";
  id: string;
  handle?: string;
  postedAt?: string; // ISO, nếu suy ra được từ ID
  url: string;
};

const IG_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function normHandle(h?: string | null) {
  return (h || "").trim().replace(/^@/, "").toLowerCase();
}

function parseUrl(raw: string): Parsed | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const path = u.pathname;

  if (host.endsWith("tiktok.com")) {
    const m = path.match(/^\/@([^/]+)\/(video|photo)\/(\d{15,22})/);
    if (m) {
      const id = m[3];
      const secs = Number(BigInt(id) >> 32n);
      return { platform: "tiktok", id, handle: normHandle(m[1]), postedAt: new Date(secs * 1000).toISOString(), url: `https://www.tiktok.com/@${m[1]}/${m[2]}/${id}` };
    }
    return null; // link rút gọn: gọi resolveShort() trước
  }
  if (host === "youtu.be") {
    const id = path.slice(1).split("/")[0];
    return id ? { platform: "youtube", id, url: `https://www.youtube.com/shorts/${id}` } : null;
  }
  if (host.endsWith("youtube.com")) {
    const m = path.match(/^\/(shorts|live)\/([\w-]{6,})/);
    const id = m ? m[2] : u.searchParams.get("v");
    return id ? { platform: "youtube", id, url: `https://www.youtube.com/shorts/${id}` } : null;
  }
  if (host.endsWith("instagram.com")) {
    const m = path.match(/^\/(?:[^/]+\/)?(reel|reels|p|tv)\/([\w-]+)/);
    if (!m) return null;
    const code = m[2];
    let postedAt: string | undefined;
    try {
      let id = 0n;
      for (const c of code.slice(0, 11)) id = id * 64n + BigInt(IG_ALPHABET.indexOf(c));
      const ms = Number(id >> 23n) + 1314220021721;
      if (ms > 1.5e12 && ms < 2.5e12) postedAt = new Date(ms).toISOString();
    } catch { /* bỏ qua */ }
    return { platform: "instagram", id: code, postedAt, url: `https://www.instagram.com/reel/${code}/` };
  }
  if (host.endsWith("facebook.com") || host === "fb.watch") {
    let m = path.match(/\/reel\/(\d+)/) || path.match(/\/videos\/(?:[^/]+\/)?(\d+)/);
    const v = u.searchParams.get("v");
    const id = m ? m[1] : v || (path.match(/\/share\/(?:r|v)\/([\w-]+)/)?.[1]) || (host === "fb.watch" ? path.slice(1).split("/")[0] : "");
    return id ? { platform: "facebook", id, url: raw.trim() } : null;
  }
  return null;
}

// Mở link rút gọn (vm.tiktok.com, vt.tiktok.com, fb share…) để lấy link gốc
async function resolveShort(raw: string): Promise<string> {
  try {
    const r = await fetch(raw, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0" } });
    return r.url || raw;
  } catch { return raw; }
}

const db = createClient(SB_URL, SERVICE_KEY, { auth: { persistSession: false } });
const TZ_OFFSET_MS = 7 * 3600 * 1000; // Việt Nam UTC+7, không đổi giờ

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const DEFAULT_VERIFY = {
  model: "claude-haiku-5-5",
  auto_approve: true,
  check_topic: true,
  topic: "Video ngắn về giảm cân, tập luyện, dinh dưỡng, vóc dáng cho phụ nữ (thương hiệu Ladysfit / PT cá nhân)",
  require_screenshot: ["facebook", "instagram"],
  late_submit_hours: 36,
  recheck_hours: 24,
  auto_sync: { youtube: true, facebook: true },
};

const localDate = (iso: string) => new Date(new Date(iso).getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
const localHM = (iso: string) => new Date(new Date(iso).getTime() + TZ_OFFSET_MS).toISOString().slice(11, 16);

async function loadSettings() {
  const { data } = await db.from("settings").select("value").eq("key", "program").maybeSingle();
  const v = (data?.value ?? {}) as any;
  return { ...v, verification: { ...DEFAULT_VERIFY, ...(v.verification ?? {}) } };
}

// ---------- Đọc metadata công khai ----------
type Meta = { exists: boolean | null; title?: string; author?: string; authorHandle?: string; thumbnail?: string; postedAt?: string; views?: number; source: string; error?: string };

async function fetchMeta(p: Parsed): Promise<Meta> {
  try {
    if (p.platform === "tiktok") {
      const r = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(p.url)}`);
      if (!r.ok) return { exists: false, source: "tiktok-oembed", error: `HTTP ${r.status}` };
      const j = await r.json();
      if (!j.title && !j.author_name) return { exists: false, source: "tiktok-oembed", error: "rỗng" };
      return { exists: true, title: j.title, author: j.author_name, authorHandle: normHandle(j.author_unique_id || (j.author_url || "").split("@")[1]), thumbnail: j.thumbnail_url, postedAt: p.postedAt, source: "tiktok-oembed" };
    }
    if (p.platform === "youtube") {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + p.id)}`);
      if (!r.ok) return { exists: false, source: "youtube-oembed", error: `HTTP ${r.status}` };
      const j = await r.json();
      const meta: Meta = { exists: true, title: j.title, author: j.author_name, authorHandle: normHandle((j.author_url || "").split("/@")[1]), thumbnail: j.thumbnail_url, source: "youtube-oembed" };
      if (YT_KEY) {
        const v = await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${p.id}&key=${YT_KEY}`)).json();
        const it = v.items?.[0];
        if (it) {
          meta.postedAt = it.snippet.publishedAt;
          meta.views = Number(it.statistics?.viewCount ?? 0);
          meta.source = "youtube-api";
          const ch = await (await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${it.snippet.channelId}&key=${YT_KEY}`)).json();
          const cu = ch.items?.[0]?.snippet?.customUrl;
          if (cu) meta.authorHandle = normHandle(cu);
        }
      }
      if (!meta.postedAt && meta.authorHandle) {
        // Không cần API key: tra danh sách video công khai (RSS) của kênh để lấy giờ đăng + view
        const { data: ch } = await db.from("channels").select("*").eq("platform", "youtube").eq("handle", meta.authorHandle).maybeSingle();
        const cid = ch ? await ytChannelId(ch) : null;
        const hit = cid ? (await ytFeed(cid)).find((v) => v.id === p.id) : null;
        if (hit) { meta.postedAt = hit.published; if (hit.views != null) meta.views = hit.views; meta.source = "youtube-oembed + rss"; }
      }
      return meta;
    }
    // Facebook Page: đọc qua quyền admin trên các Fanpage
    if (p.platform === "facebook" && FB_TOKEN) {
      const v = await fbVideo(p.id, await fbPages());
      if (!v) return { exists: null, source: "facebook-page-api", error: "Không đọc được video qua các Page đã cấp quyền (Page chưa cấp quyền cho admin, hoặc link không phải video của Page)" };
      return { exists: true, title: v.title, author: v.pageName, authorHandle: normHandle(v.pageId), thumbnail: v.thumbnail, postedAt: v.postedAt, views: v.views ?? undefined, source: "facebook-page-api" };
    }
    // Facebook / Instagram: cần token Meta app
    if (!META_TOKEN) return { exists: null, postedAt: p.postedAt, source: "none", error: "Chưa có META_OEMBED_TOKEN" };
    const ep = p.platform === "instagram" ? "instagram_oembed" : "oembed_video";
    const r = await fetch(`https://graph.facebook.com/v25.0/${ep}?url=${encodeURIComponent(p.url)}&access_token=${encodeURIComponent(META_TOKEN)}`);
    if (!r.ok) return { exists: false, postedAt: p.postedAt, source: `meta-${ep}`, error: `HTTP ${r.status}` };
    const j = await r.json();
    return { exists: true, title: j.title, author: j.author_name, authorHandle: normHandle(j.author_name), thumbnail: j.thumbnail_url, postedAt: p.postedAt, source: `meta-${ep}` };
  } catch (e) {
    return { exists: null, source: "error", error: String(e) };
  }
}

// ---------- Ảnh → base64 cho Claude ----------
function encodeBase64(buf: Uint8Array) {
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}
const OK_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
async function imageFromUrl(url?: string) {
  if (!url) return null;
  try {
    const r = await fetch(url);
    const t = (r.headers.get("content-type") || "").split(";")[0];
    if (!r.ok || !OK_TYPES.includes(t)) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > 4.5e6) return null;
    return { media_type: t, data: encodeBase64(buf) };
  } catch { return null; }
}
async function imageFromStorage(path?: string | null) {
  if (!path) return null;
  const { data, error } = await db.storage.from("screenshots").download(path);
  if (error || !data) return null;
  const t = data.type && OK_TYPES.includes(data.type) ? data.type : "image/jpeg";
  const buf = new Uint8Array(await data.arrayBuffer());
  if (buf.length > 4.5e6) return null;
  return { media_type: t, data: encodeBase64(buf) };
}

async function askClaude(model: string, images: { media_type: string; data: string; label: string }[], prompt: string) {
  if (!ANTHROPIC_KEY) return { skipped: true, reason: "Chưa đặt ANTHROPIC_API_KEY" };
  const content: any[] = [];
  for (const im of images) {
    content.push({ type: "text", text: im.label });
    content.push({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } });
  }
  content.push({ type: "text", text: prompt });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 800, messages: [{ role: "user", content }] }),
  });
  if (!r.ok) return { error: `Claude API ${r.status}: ${(await r.text()).slice(0, 300)}` };
  const j = await r.json();
  const text = (j.content || []).map((c: any) => c.text || "").join("");
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return { error: "Không đọc được JSON từ Claude", raw: text.slice(0, 500) };
  }
}

// ---------- Xác minh 1 bài ----------
async function verifyOne(postId: string) {
  const settings = await loadSettings();
  const V = settings.verification;
  const { data: post } = await db.from("posts").select("*").eq("id", postId).single();
  if (!post) throw new Error("Không tìm thấy bài");
  const { data: profile } = await db.from("profiles").select("*").eq("id", post.user_id).single();
  const { data: myChannels } = await db.from("channels").select("*").eq("user_id", post.user_id);

  const checks: Record<string, any> = {};
  const problems: string[] = [];
  let hardFail = false;

  // 1. Link
  let url = post.url;
  if (/vm\.tiktok|vt\.tiktok|\/t\/|fb\.watch|\/share\//.test(url)) url = await resolveShort(url);
  const p = parseUrl(url);
  if (!p) {
    await db.from("posts").update({ status: "rejected", checks: { link: { ok: false, msg: "Link không hợp lệ / không nhận diện được nền tảng" } }, last_checked_at: new Date().toISOString() }).eq("id", postId);
    return { status: "rejected" };
  }
  checks.link = { ok: true, platform: p.platform, id: p.id, url: p.url };

  // 2. Bài có tồn tại công khai?
  const meta = await fetchMeta(p);
  checks.exists = { ok: meta.exists, source: meta.source, error: meta.error };
  if (meta.exists === false) { hardFail = true; problems.push("Không tìm thấy video công khai (đã xoá, để riêng tư hoặc link sai)"); }

  // 3. Đúng kênh đã đăng ký?
  if (p.platform === "facebook" && FB_TOKEN) {
    const pages = await fbPages().catch(() => []);
    for (const c of (myChannels || []).filter((c: any) => c.platform === "facebook" && !c.external_id)) {
      const pg = matchPage(pages, c);
      if (pg) { c.external_id = pg.id; await db.from("channels").update({ external_id: pg.id }).eq("id", c.id); }
    }
  }
  const expected = (myChannels || []).filter((c: any) => c.platform === p.platform).flatMap((c: any) => [normHandle(c.handle), normHandle(c.external_id)]).filter(Boolean);
  const seen = p.handle || meta.authorHandle || "";
  if (!expected.length) {
    checks.channel = { ok: false, msg: `Chưa đăng ký kênh ${p.platform} cho thành viên này` };
    problems.push(`Chưa đăng ký kênh ${p.platform}`);
  } else if (seen) {
    const ok = expected.includes(seen);
    checks.channel = { ok, seen, expected };
    if (!ok) problems.push(`Video thuộc @${seen}, không phải kênh đã đăng ký (${expected.map((h) => "@" + h).join(", ")})`);
  } else {
    checks.channel = { ok: null, expected, msg: "Không đọc được tên kênh từ link — nhờ Claude kiểm tra ảnh chụp" };
  }

  // 4. Giờ đăng
  const postedAt = meta.postedAt || p.postedAt || null;
  const start = settings.program?.start_date;
  let programDate = post.program_date;
  if (postedAt) {
    programDate = localDate(postedAt);
    const lateH = (new Date(post.submitted_at).getTime() - new Date(postedAt).getTime()) / 3.6e6;
    checks.time = { ok: true, posted_at: postedAt, local: `${programDate} ${localHM(postedAt)}`, late_hours: Math.round(lateH * 10) / 10 };
    if (start && programDate < start) { hardFail = true; checks.time.ok = false; problems.push(`Video đăng ngày ${programDate}, trước khi chương trình bắt đầu`); }
    else if (lateH > V.late_submit_hours) { checks.time.ok = false; problems.push(`Nộp link muộn ${Math.round(lateH)} giờ sau khi đăng (giới hạn ${V.late_submit_hours} giờ)`); }
    else if (lateH < -0.5) { checks.time.ok = false; problems.push("Giờ đăng sau giờ nộp — bất thường"); }
  } else {
    checks.time = { ok: null, msg: "Nền tảng không cho biết giờ đăng — dùng giờ nộp link" };
  }

  // 5. Khung giờ
  const windows = (profile?.windows_override ?? settings.windows ?? []) as { from: string; to: string }[];
  const hm = localHM(postedAt || post.submitted_at);
  const onTime = !windows.length || windows.some((w) => hm >= w.from && hm <= w.to);
  checks.window = { ok: onTime, at: hm, windows };

  // 6. Trùng video (cùng ID đã có bài khác)
  const videoKey = `${p.platform}:${p.id}`;
  if (videoKey !== post.video_key) {
    const { data: dup } = await db.from("posts").select("id").eq("video_key", videoKey).neq("id", postId).maybeSingle();
    if (dup) { hardFail = true; problems.push("Video này đã được nộp trước đó"); checks.duplicate = { ok: false }; }
  }

  // 7. Claude duyệt
  const needShot = V.require_screenshot.includes(p.platform) && !(p.platform === "facebook" ? FB_TOKEN : META_TOKEN);
  if (needShot && !post.screenshot_path) problems.push("Thiếu ảnh chụp bài đăng (bắt buộc với " + p.platform + ")");
  const images: any[] = [];
  const thumb = await imageFromUrl(meta.thumbnail);
  if (thumb) images.push({ ...thumb, label: "ẢNH 1 — thumbnail lấy trực tiếp từ nền tảng:" });
  const shot = await imageFromStorage(post.screenshot_path);
  if (shot) images.push({ ...shot, label: `ẢNH ${images.length + 1} — ảnh chụp màn hình do thành viên gửi:` });

  let ai: any = null;
  if (images.length || meta.title) {
    ai = await askClaude(V.model, images, `Bạn là người kiểm duyệt cho chương trình xây kênh video ngắn của Ladysfit.
Thành viên "${profile?.full_name}" nộp một lượt đăng.
- Nền tảng: ${p.platform}
- Link: ${p.url}
- Kênh đã đăng ký của họ trên nền tảng này: ${expected.map((h) => "@" + h).join(", ") || "(chưa có)"}
- Tiêu đề/caption đọc được: ${meta.title ? JSON.stringify(meta.title.slice(0, 600)) : "(không có)"}
- Tác giả theo nền tảng: ${meta.author || "(không rõ)"}
- Ngày chương trình tính cho bài: ${programDate}
- Chủ đề yêu cầu: ${V.topic}

Hãy kiểm tra:
1. Đây có phải bài đăng video thật đã công khai (không phải màn hình nháp, đang tải lên, chỉnh sửa, hay ảnh ghép)?
2. Nếu có ảnh chụp: tên kênh hiển thị có khớp kênh đã đăng ký? Ngày/giờ đăng hiển thị là gì?
3. ${V.check_topic ? "Nội dung (theo thumbnail + caption) có đúng chủ đề yêu cầu?" : "Bỏ qua chủ đề."}
4. Có dấu hiệu gian lận: đăng lại video của người khác, ảnh chụp bị chỉnh, video trống/màn hình đen, nội dung trùng lặp vô nghĩa?

Chỉ trả về JSON, không thêm chữ nào khác:
{"verdict":"pass|review|fail","real_post":true|false|null,"handle_seen":"...|null","date_seen":"...|null","topic_ok":true|false|null,"fraud_signals":["..."],"summary":"1–2 câu tiếng Việt giải thích"}`);
  }

  // 8. Kết luận
  let status: string;
  if (hardFail) status = "rejected";
  else if (problems.length) status = "flagged";
  else if (ai && !ai.skipped && !ai.error && ai.verdict !== "pass") status = "flagged";
  else if (ai?.error) status = "flagged";
  else status = V.auto_approve ? "verified" : "flagged";
  if (ai?.verdict === "fail") problems.push("Claude đánh giá không đạt: " + (ai.summary || ""));
  else if (ai?.verdict === "review") problems.push("Claude đề nghị xem lại: " + (ai.summary || ""));
  if (ai?.error) problems.push("Lỗi khi gọi Claude: " + ai.error);

  checks.problems = problems;
  const update: Record<string, unknown> = {
    status, checks, ai, on_time: onTime, program_date: programDate, posted_at: postedAt,
    platform: p.platform, title: meta.title ?? post.title, author: meta.author ?? post.author,
    thumbnail_url: meta.thumbnail ?? post.thumbnail_url, last_checked_at: new Date().toISOString(),
  };
  if (videoKey !== post.video_key && !checks.duplicate) update.video_key = videoKey;
  if (meta.views != null) { update.views = meta.views; update.views_verified = true; }
  await db.from("posts").update(update).eq("id", postId);
  return { status, problems, ai };
}

// ---------- Đọc số view từ ảnh chụp analytics ----------
async function verifyViews(postId: string) {
  const settings = await loadSettings();
  const { data: post } = await db.from("posts").select("*").eq("id", postId).single();
  if (!post?.views_screenshot) throw new Error("Chưa có ảnh chụp số view");
  const img = await imageFromStorage(post.views_screenshot);
  if (!img) throw new Error("Không đọc được ảnh");
  const r = await askClaude(settings.verification.model, [{ ...img, label: "Ảnh chụp màn hình số liệu video:" }],
    `Ảnh trên là màn hình số liệu/bài đăng của video ${post.url} (nền tảng ${post.platform}). Thành viên khai ${post.views} lượt xem.
Đọc số lượt xem (views/lượt xem/plays) hiển thị trong ảnh. Lưu ý ký hiệu K = nghìn, M = triệu, "N" = nghìn, "Tr" = triệu.
Chỉ trả về JSON: {"views_seen": số nguyên hoặc null, "is_same_video": true|false|null, "summary": "1 câu tiếng Việt"}`);
  const seen = Number(r?.views_seen);
  const ok = Number.isFinite(seen) && seen > 0 && post.views <= seen * 1.1 && r.is_same_video !== false;
  await db.from("posts").update({
    views: ok ? Math.min(post.views, seen) || seen : post.views,
    views_verified: ok,
    ai: { ...(post.ai || {}), views_check: { ...r, ok, at: new Date().toISOString() } },
  }).eq("id", postId);
  return { ok, seen, ai: r };
}


// ---------- YouTube: danh sách video công khai (RSS) của kênh, không cần API key ----------
const xmlDec = (s = "") => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const _ytFeeds = new Map<string, any[]>();
async function ytChannelId(ch: any): Promise<string | null> {
  if (ch.external_id && /^UC[\w-]{22}$/.test(ch.external_id)) return ch.external_id;
  const raw = String(ch.handle || "").replace(/^@/, "");
  if (/^UC[\w-]{22}$/.test(raw)) return raw;
  try {
    const html = await (await fetch(`https://www.youtube.com/@${encodeURIComponent(raw)}`, { headers: { "user-agent": "Mozilla/5.0", "accept-language": "en" } })).text();
    const m = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) || html.match(/"externalId":"(UC[\w-]{22})"/) || html.match(/"channelId":"(UC[\w-]{22})"/);
    if (m) { await db.from("channels").update({ external_id: m[1] }).eq("id", ch.id); return m[1]; }
  } catch { /* bỏ qua */ }
  return null;
}
async function ytFeed(channelId: string) {
  if (_ytFeeds.has(channelId)) return _ytFeeds.get(channelId)!;
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`);
  if (!r.ok) throw new Error(`YouTube RSS HTTP ${r.status}`);
  const xml = await r.text();
  const tag = (e: string, t: string) => e.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1] ?? "";
  const items = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const views = e.match(/<media:statistics views="(\d+)"/)?.[1];
    return { id: tag(e, "yt:videoId"), title: xmlDec(tag(e, "title")), published: tag(e, "published"), thumbnail: e.match(/<media:thumbnail url="([^"]+)"/)?.[1], views: views != null ? Number(views) : null };
  });
  _ytFeeds.set(channelId, items);
  return items;
}

// ---------- Facebook Page: đọc bằng token của admin (admin được cấp quyền trên từng Page) ----------
type FbPage = { id: string; name: string; username?: string; access_token: string };
let _pages: FbPage[] | null = null;
async function fbPages(): Promise<FbPage[]> {
  if (_pages) return _pages;
  if (!FB_TOKEN) return (_pages = []);
  const out: FbPage[] = [];
  let url = `${GRAPH}/me/accounts?fields=id,name,username,access_token&limit=100&access_token=${encodeURIComponent(FB_TOKEN)}`;
  while (url) {
    const j = await (await fetch(url)).json();
    if (j.error) throw new Error("Facebook: " + j.error.message);
    out.push(...(j.data || []));
    url = j.paging?.next || "";
  }
  return (_pages = out);
}
const normKey = (s?: string | null) => normHandle(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]/g, "");
function matchPage(pages: FbPage[], ch: any) {
  const keys = [ch.external_id, ch.handle].filter(Boolean).map(normKey);
  return pages.find((p) => keys.includes(normKey(p.id)) || (p.username && keys.includes(normKey(p.username))) || keys.includes(normKey(p.name)));
}
const fbTime = (t?: string) => (t ? new Date(t.replace(/\+0000$/, "Z")).toISOString() : undefined);
async function fbViews(id: string, token: string): Promise<number | null> {
  try {
    const j = await (await fetch(`${GRAPH}/${id}/video_insights?metric=blue_reels_play_count,total_video_views&access_token=${encodeURIComponent(token)}`)).json();
    let v: number | null = null;
    for (const m of j.data || []) { const val = Number(m.values?.[0]?.value); if (Number.isFinite(val)) v = Math.max(v ?? 0, val); }
    return v;
  } catch { return null; }
}
async function fbVideo(id: string, pages: FbPage[]) {
  for (const pg of pages) {
    const j = await (await fetch(`${GRAPH}/${id}?fields=id,description,title,created_time,permalink_url,picture,from{id,name}&access_token=${encodeURIComponent(pg.access_token)}`)).json();
    if (j?.id && !j.error && (!j.from || j.from.id === pg.id)) {
      return { pageId: pg.id, pageName: pg.name, postedAt: fbTime(j.created_time), title: j.description || j.title || "", thumbnail: j.picture, views: await fbViews(id, pg.access_token) };
    }
  }
  return null;
}
async function fbList(pg: FbPage, startDate: string) {
  const since = Math.floor(new Date(startDate + "T00:00:00+07:00").getTime() / 1000);
  const items = new Map<string, any>();
  for (const edge of ["video_reels", "videos"]) {
    try {
      const j = await (await fetch(`${GRAPH}/${pg.id}/${edge}?fields=id,description,title,created_time,permalink_url,picture&since=${since}&limit=50&access_token=${encodeURIComponent(pg.access_token)}`)).json();
      for (const v of j.data || []) if (v.created_time && !items.has(v.id)) items.set(v.id, v);
    } catch { /* edge không khả dụng */ }
  }
  return [...items.values()];
}


// ---------- Google Drive: đếm video đã quay trong thư mục của từng người ----------
export function driveFolderId(url?: string | null) {
  if (!url) return null;
  const m = String(url).match(/\/folders\/([\w-]{10,})/) || String(url).match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : /^[\w-]{20,}$/.test(String(url).trim()) ? String(url).trim() : null;
}
async function driveList(folderId: string, depth = 0): Promise<any[]> {
  const out: any[] = [];
  let pageToken = "";
  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const fields = encodeURIComponent("nextPageToken,files(id,name,mimeType,createdTime,md5Checksum,size,videoMediaMetadata(durationMillis),webViewLink)");
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${GOOGLE_KEY}${pageToken ? "&pageToken=" + pageToken : ""}`);
    const j = await r.json();
    if (j.error) throw new Error(`Drive: ${j.error.message} (thư mục phải chia sẻ "Bất kỳ ai có đường liên kết" và khoá phải bật Google Drive API)`);
    for (const f of j.files || []) {
      if (f.mimeType === "application/vnd.google-apps.folder") { if (depth < 2) out.push(...await driveList(f.id, depth + 1)); }
      else out.push(f);
    }
    pageToken = j.nextPageToken || "";
  } while (pageToken);
  return out;
}
async function syncDrive(settings: any, userId?: string | null) {
  const out = { members: 0, added: 0, errors: [] as string[] };
  let q = db.from("profiles").select("id,full_name,drive_folder,active").eq("active", true).not("drive_folder", "is", null);
  if (userId) q = q.eq("id", userId);
  const { data: people } = await q;
  if (!(people || []).length) return out;
  if (!GOOGLE_KEY) { out.errors.push("Chưa đặt GOOGLE_API_KEY — chưa đếm được video quay trên Drive"); return out; }
  const P = settings.program || {};
  const minSec = Number(P.shoot_min_seconds ?? 8);
  for (const m of people || []) {
    const fid = driveFolderId(m.drive_folder);
    if (!fid) { out.errors.push(`${m.full_name}: link thư mục Drive không hợp lệ`); continue; }
    try {
      const files = (await driveList(fid)).filter((f) => String(f.mimeType || "").startsWith("video/"));
      out.members++;
      const { data: known } = await db.from("productions").select("file_id,md5,status,duration_sec").eq("user_id", m.id);
      const knownIds = new Map((known || []).map((k: any) => [k.file_id, k]));
      for (const f of files) {
        const date = localDate(f.createdTime);
        if ((P.start_date && date < P.start_date) || (P.end_date && date > P.end_date)) continue;
        const dur = f.videoMediaMetadata?.durationMillis != null ? Number(f.videoMediaMetadata.durationMillis) / 1000 : null;
        const ex: any = knownIds.get(f.id);
        if (ex) { // cập nhật thời lượng khi Drive xử lý xong video
          if (ex.duration_sec == null && dur != null && ex.status !== "rejected") {
            await db.from("productions").update({ duration_sec: dur, status: dur < minSec ? "too_short" : ex.status, note: dur < minSec ? `Video ${dur.toFixed(1)} giây, ngắn hơn ${minSec} giây` : null }).eq("file_id", f.id);
          }
          continue;
        }
        let status = "counted", note: string | null = null;
        if (f.md5Checksum) {
          const { data: dup } = await db.from("productions").select("user_id,date,name").eq("md5", f.md5Checksum).neq("file_id", f.id).limit(1).maybeSingle();
          if (dup) { status = "duplicate"; note = `Trùng y hệt file "${dup.name}" đã nộp ngày ${dup.date}`; }
        }
        if (status === "counted" && dur != null && dur < minSec) { status = "too_short"; note = `Video ${dur.toFixed(1)} giây, ngắn hơn ${minSec} giây`; }
        if (status === "counted" && dur == null) note = "Drive chưa xử lý xong video — thời lượng sẽ được cập nhật ở lần quét sau";
        const { error } = await db.from("productions").insert({
          user_id: m.id, date, file_id: f.id, name: f.name, mime: f.mimeType, md5: f.md5Checksum || null, duration_sec: dur,
          drive_created_at: f.createdTime, link: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`, status, note, source: "drive",
        });
        if (!error) out.added++;
      }
    } catch (e) {
      out.errors.push(`${m.full_name}: ${(e as Error).message || e}`);
    }
  }
  return out;
}

// ---------- Tự quét kênh: thêm video mới thành lượt đăng, cập nhật view ----------
type AutoItem = { id: string; url: string; postedAt: string; title: string; thumbnail?: string; views: number | null };
async function addAuto(ch: any, member: any, settings: any, it: AutoItem) {
  const V = settings.verification;
  const key = `${ch.platform}:${it.id}`;
  const now = new Date().toISOString();
  const { data: ex } = await db.from("posts").select("id,views").eq("video_key", key).maybeSingle();
  if (ex) {
    if (it.views != null && it.views !== ex.views) await db.from("posts").update({ views: it.views, views_verified: true, last_checked_at: now }).eq("id", ex.id);
    return "updated";
  }
  const pd = localDate(it.postedAt);
  if (pd < settings.program.start_date || pd > settings.program.end_date) return "skip";
  const windows = (member.windows_override ?? settings.windows ?? []) as { from: string; to: string }[];
  const hm = localHM(it.postedAt);
  const onTime = !windows.length || windows.some((w) => hm >= w.from && hm <= w.to);
  const problems: string[] = [];
  const checks: Record<string, any> = {
    auto: true, link: { ok: true, platform: ch.platform, id: it.id },
    exists: { ok: true, source: ch.platform === "youtube" ? "youtube-rss (tự quét kênh)" : "facebook-page-api (tự quét Page)" },
    channel: { ok: true, seen: ch.handle, expected: [ch.handle] },
    time: { ok: true, posted_at: it.postedAt, local: `${pd} ${hm}`, late_hours: 0 },
    window: { ok: onTime, at: hm, windows }, problems,
  };
  let ai: any = null;
  let status = V.auto_approve ? "verified" : "flagged";
  if (V.check_topic && ANTHROPIC_KEY) {
    const thumb = await imageFromUrl(it.thumbnail);
    ai = await askClaude(V.model, thumb ? [{ ...thumb, label: "Thumbnail của video:" }] : [], `Bạn kiểm duyệt video cho chương trình xây kênh Ladysfit. Video vừa được hệ thống tự phát hiện trên kênh ${ch.platform} @${ch.handle} của "${member.full_name}".
Tiêu đề/caption: ${JSON.stringify((it.title || "").slice(0, 600))}
Chủ đề yêu cầu: ${V.topic}
Kiểm tra: nội dung có đúng chủ đề? Có dấu hiệu gian lận (video trống, màn hình đen, đăng lại nội dung của người khác, nội dung trùng lặp vô nghĩa)?
Chỉ trả về JSON: {"verdict":"pass|review|fail","topic_ok":true|false|null,"fraud_signals":["..."],"summary":"1–2 câu tiếng Việt"}`);
    if (ai?.error) problems.push("Lỗi khi gọi Claude: " + ai.error);
    else if (ai?.verdict === "fail") problems.push("Claude đánh giá không đạt: " + (ai.summary || ""));
    else if (ai?.verdict === "review") problems.push("Claude đề nghị xem lại: " + (ai.summary || ""));
    if (problems.length) status = "flagged";
  }
  const { error } = await db.from("posts").insert({
    user_id: member.id, channel_id: ch.id, platform: ch.platform, url: it.url, video_key: key, program_date: pd,
    submitted_at: now, posted_at: it.postedAt, title: it.title, thumbnail_url: it.thumbnail, author: ch.handle,
    views: it.views ?? 0, views_verified: it.views != null, status, checks, ai, on_time: onTime, source: "auto", last_checked_at: now,
  });
  return error ? "skip" : "added";
}

async function sync(userId?: string | null) {
  const settings = await loadSettings();
  const A = settings.verification.auto_sync ?? { youtube: true, facebook: true };
  let q = db.from("channels").select("*").in("platform", ["youtube", "facebook"]);
  if (userId) q = q.eq("user_id", userId);
  const { data: chans } = await q;
  const { data: members } = await db.from("profiles").select("*").eq("active", true);
  const out = { channels: 0, added: 0, updated: 0, errors: [] as string[] };
  let pages: FbPage[] = [];
  if (A.facebook && (chans || []).some((c: any) => c.platform === "facebook")) {
    if (!FB_TOKEN) out.errors.push("Chưa đặt FB_USER_TOKEN — Facebook chưa tự quét được");
    else { try { pages = await fbPages(); } catch (e) { out.errors.push(String((e as Error).message || e)); } }
  }
  const recentCut = Date.now() - 10 * 86400000;
  for (const ch of chans || []) {
    const m = members?.find((x: any) => x.id === ch.user_id);
    if (!m) continue;
    try {
      const items: AutoItem[] = [];
      if (ch.platform === "youtube" && A.youtube) {
        const cid = await ytChannelId(ch);
        if (!cid) { out.errors.push(`Không tìm thấy kênh YouTube @${ch.handle} — điền ID kênh (UC…) trong mục Kênh`); continue; }
        for (const v of await ytFeed(cid)) items.push({ id: v.id, url: `https://www.youtube.com/shorts/${v.id}`, postedAt: v.published, title: v.title, thumbnail: v.thumbnail, views: v.views });
      } else if (ch.platform === "facebook" && A.facebook && pages.length) {
        const pg = matchPage(pages, ch);
        if (!pg) { out.errors.push(`Page "${ch.handle}" chưa cấp quyền cho admin (hoặc tên/ID Page không khớp)`); continue; }
        if (ch.external_id !== pg.id) await db.from("channels").update({ external_id: pg.id }).eq("id", ch.id);
        for (const v of await fbList(pg, settings.program.start_date)) {
          const postedAt = fbTime(v.created_time)!;
          const url = v.permalink_url ? (String(v.permalink_url).startsWith("http") ? v.permalink_url : "https://www.facebook.com" + v.permalink_url) : `https://www.facebook.com/reel/${v.id}`;
          const views = new Date(postedAt).getTime() > recentCut ? await fbViews(v.id, pg.access_token) : null;
          items.push({ id: v.id, url, postedAt, title: v.description || v.title || "", thumbnail: v.picture, views });
        }
      } else continue;
      out.channels++;
      for (const it of items) {
        if (!it.id || !it.postedAt) continue;
        const r = await addAuto(ch, m, settings, it);
        if (r === "added") out.added++; else if (r === "updated") out.updated++;
      }
      await db.from("channels").update({ last_synced_at: new Date().toISOString() }).eq("id", ch.id);
    } catch (e) {
      out.errors.push(`${ch.platform} @${ch.handle}: ${(e as Error).message || e}`);
    }
  }
  const dr = await syncDrive(settings, userId);
  return { ...out, drive: { members: dr.members, added: dr.added }, errors: [...out.errors, ...dr.errors] };
}

// ---------- Quét lại bài đã duyệt (bắt trường hợp đăng xong rồi xoá) ----------
async function recheck() {
  const settings = await loadSettings();
  const hours = settings.verification.recheck_hours;
  const cutoff = new Date(Date.now() - hours * 3.6e6).toISOString();
  const { data: posts } = await db.from("posts").select("*").eq("status", "verified")
    .lt("submitted_at", cutoff).or(`last_checked_at.is.null,last_checked_at.lt.${cutoff}`).limit(60);
  const out = { checked: 0, removed: 0 };
  for (const post of posts || []) {
    const p = parseUrl(post.url) || parseUrl(await resolveShort(post.url));
    if (!p) continue;
    let meta = await fetchMeta(p);
    if (p.platform === "facebook" && FB_TOKEN && meta.exists === null && post.channel_id) {
      // Video của Page đã cấp quyền mà Graph API báo không tồn tại → đã xoá/ẩn
      const { data: ch } = await db.from("channels").select("*").eq("id", post.channel_id).maybeSingle();
      const pg = ch ? matchPage(await fbPages().catch(() => []), ch) : null;
      if (pg) {
        const j = await (await fetch(`${GRAPH}/${p.id}?fields=id&access_token=${encodeURIComponent(pg.access_token)}`)).json();
        if (j?.error) meta = { exists: false, source: "facebook-page-api" };
      }
    }
    out.checked++;
    const upd: Record<string, unknown> = { last_checked_at: new Date().toISOString() };
    if (meta.exists === false) {
      upd.status = "removed";
      upd.note = `Quét lại ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}: video không còn công khai`;
      out.removed++;
    }
    if (meta.views != null) { upd.views = meta.views; upd.views_verified = true; }
    await db.from("posts").update(upd).eq("id", post.id);
  }
  return out;
}

// ---------- Điểm vào ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const isCron = CRON_SECRET && req.headers.get("x-cron-secret") === CRON_SECRET;
    let callerId: string | null = null, isAdmin = false;
    if (!isCron) {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const { data } = await db.auth.getUser(token);
      if (!data?.user) return json({ error: "Chưa đăng nhập" }, 401);
      callerId = data.user.id;
      const { data: prof } = await db.from("profiles").select("role,active").eq("id", callerId).single();
      isAdmin = prof?.role === "admin" && prof?.active;
    }

    if (body.mode === "recheck") {
      if (!isCron && !isAdmin) return json({ error: "Chỉ admin" }, 403);
      return json(await recheck());
    }
    if (body.mode === "cron") {
      if (!isCron && !isAdmin) return json({ error: "Chỉ admin" }, 403);
      return json({ sync: await sync(null), recheck: await recheck() });
    }
    if (body.mode === "sync") return json(await sync(isCron || isAdmin ? null : callerId));
    if (!body.post_id) return json({ error: "Thiếu post_id" }, 400);
    if (!isCron && !isAdmin) {
      const { data: own } = await db.from("posts").select("user_id,status").eq("id", body.post_id).single();
      if (!own || own.user_id !== callerId) return json({ error: "Không phải bài của bạn" }, 403);
      if (body.mode !== "views" && own.status !== "pending") return json({ error: "Bài đã được xử lý — liên hệ admin để duyệt lại" }, 409);
    }
    if (body.mode === "views") return json(await verifyViews(body.post_id));
    return json(await verifyOne(body.post_id));
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
