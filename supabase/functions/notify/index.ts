// =====================================================================
//  notify — hẹn giờ tự mở họp + gửi thông báo đẩy (Web Push) cho cả đội
//  Gọi:  { mode: "tick" }                    → cron mỗi phút: nhắc trước giờ họp, đến giờ tự mở họp + thông báo
//        { mode: "meeting", meeting_id }     → admin vừa mở họp tay → thông báo cả đội
//        { mode: "broadcast", title, body }  → admin gửi thông báo tuỳ ý cho cả đội
//        { mode: "test" }                    → gửi thử cho chính mình
//        { mode: "vapid" }                   → lấy khoá công khai để trình duyệt đăng ký nhận thông báo
//  Khoá VAPID tự tạo lần đầu và cất trong bảng app_secrets (không cần cài gì thêm).
//  Secrets dùng chung: CRON_SECRET · tuỳ chọn VAPID_SUBJECT (mặc định mailto:admin@ladysfit.vn)
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CRON_SECRET = Deno.env.get("CRON_SECRET");
const SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:admin@ladysfit.vn";
const TZ_MS = 7 * 3600 * 1000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });

const MEET_DEFAULT = { checkin_time: "08:00", checkout_time: "17:30", close_minutes: 45, code_seconds: 30, auto_open: true, days: [0, 1, 2, 3, 4, 5, 6], reminder_minutes: 5 };
const KIND_NAME: Record<string, string> = { checkin: "Họp đầu ngày", checkout: "Họp cuối ngày" };

async function loadSettings() {
  const { data } = await db.from("settings").select("value").eq("key", "program").maybeSingle();
  const v = (data?.value ?? {}) as any;
  return { ...v, meetings: { ...MEET_DEFAULT, ...(v.meetings ?? {}) } };
}

// ---------- Khoá VAPID (tự tạo 1 lần) ----------
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function vapid(): Promise<{ publicKey: string; privateKey: string }> {
  const { data } = await db.from("app_secrets").select("value").eq("key", "vapid").maybeSingle();
  if (data?.value?.publicKey) return data.value;
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const keys = { publicKey: b64u(new Uint8Array([4, ...unb64u(jwk.x!), ...unb64u(jwk.y!)])), privateKey: jwk.d! };
  const { error } = await db.from("app_secrets").insert({ key: "vapid", value: keys });
  if (error) { const { data: again } = await db.from("app_secrets").select("value").eq("key", "vapid").single(); return again!.value; }
  return keys;
}

// Ghi 1 lần: trả true nếu là lần đầu (chống gửi trùng khi cron chạy mỗi phút)
async function once(key: string) {
  const { error } = await db.from("notify_log").insert({ key });
  return !error;
}

// ---------- Gửi thông báo ----------
type Msg = { title: string; body: string; url?: string; tag?: string; sticky?: boolean };
async function send(msgFor: (role: string) => Msg | null, onlyUser?: string) {
  const keys = await vapid();
  webpush.setVapidDetails(SUBJECT, keys.publicKey, keys.privateKey);
  let q = db.from("push_subs").select("id,endpoint,p256dh,auth,user_id,profiles!inner(role,active)");
  if (onlyUser) q = q.eq("user_id", onlyUser);
  const { data: subs, error } = await q;
  if (error) throw error;
  const out = { sent: 0, failed: 0, removed: 0 };
  await Promise.all((subs || []).map(async (s: any) => {
    if (s.profiles?.active === false) return;
    const msg = msgFor(s.profiles?.role || "member");
    if (!msg) return;
    try {
      const d = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 1800, urgency: "high" } as any);
      const r = await fetch(d.endpoint, { method: d.method, headers: d.headers as any, body: d.body as any });
      if (r.status === 404 || r.status === 410) { await db.from("push_subs").delete().eq("id", s.id); out.removed++; }
      else if (r.ok) out.sent++; else out.failed++;
    } catch { out.failed++; }
  }));
  return out;
}

const meetingMsg = (m: any) => (role: string): Msg => role === "admin"
  ? { title: `🔴 ${KIND_NAME[m.kind]} đã mở`, body: "Bấm để mở màn hình mã và vào Zoom.", url: `#/live/${m.id}`, tag: `meet-${m.id}`, sticky: true }
  : { title: `🔴 Đến giờ ${KIND_NAME[m.kind].toLowerCase()}!`, body: "Bấm để vào Zoom và điểm danh ngay.", url: "#/meetings", tag: `meet-${m.id}`, sticky: true };

// ---------- Mỗi phút: nhắc trước + tự mở họp đúng giờ ----------
async function tick() {
  const s = await loadSettings();
  const M = s.meetings, P = s.program || {};
  const vn = new Date(Date.now() + TZ_MS);
  const date = vn.toISOString().slice(0, 10);
  const now = vn.getUTCHours() * 60 + vn.getUTCMinutes();
  if ((P.start_date && date < P.start_date) || (P.end_date && date > P.end_date)) return { skip: "ngoài thời gian chương trình" };
  if (!(M.days ?? MEET_DEFAULT.days).includes(vn.getUTCDay())) return { skip: "hôm nay không họp" };
  const out: any[] = [];
  for (const kind of ["checkin", "checkout"]) {
    const t = String(M[`${kind}_time`] || "");
    if (!/^\d\d:\d\d$/.test(t)) continue;
    const at = Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    const rem = Number(M.reminder_minutes || 0);
    if (rem > 0 && now >= at - rem && now < at && await once(`remind:${kind}:${date}`)) {
      out.push({ kind, remind: await send(() => ({ title: `⏰ Còn ${at - now} phút đến ${KIND_NAME[kind].toLowerCase()}`, body: `Họp lúc ${t}. Chuẩn bị vào Zoom nhé!`, url: "#/meetings", tag: `remind-${kind}` })) });
    }
    if (M.auto_open && now >= at && now < at + 20) {
      let { data: m } = await db.from("meetings").select("id,kind,date").eq("kind", kind).eq("date", date).limit(1).maybeSingle();
      if (!m) {
        const opened = new Date();
        const ins = await db.from("meetings").insert({
          kind, date, opened_at: opened.toISOString(), closes_at: new Date(opened.getTime() + M.close_minutes * 60000).toISOString(),
          code_seconds: M.code_seconds, status: "open",
        }).select("id,kind,date").single();
        m = ins.data;
        out.push({ kind, opened: m?.id });
      }
      if (m && await once(`open:${kind}:${date}`)) out.push({ kind, notify: await send(meetingMsg(m)) });
    }
  }
  return { date, time: vn.toISOString().slice(11, 16), out };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const isCron = !!CRON_SECRET && req.headers.get("x-cron-secret") === CRON_SECRET;
    let uid: string | null = null, isAdmin = false;
    if (!isCron) {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const { data } = await db.auth.getUser(token);
      if (!data?.user) return json({ error: "Chưa đăng nhập" }, 401);
      uid = data.user.id;
      const { data: p } = await db.from("profiles").select("role,active").eq("id", uid).single();
      isAdmin = p?.role === "admin" && p?.active;
    }
    if (b.mode === "vapid") return json({ publicKey: (await vapid()).publicKey });
    if (b.mode === "test") return json(await send(() => ({ title: "✅ Thông báo đã hoạt động", body: "Bạn sẽ nhận được nhắc giờ họp ở đây.", url: "#/home", tag: "test" }), uid!));
    if (!isCron && !isAdmin) return json({ error: "Chỉ admin" }, 403);
    if (b.mode === "tick") return json(await tick());
    if (b.mode === "meeting") {
      const { data: m } = await db.from("meetings").select("id,kind,date").eq("id", b.meeting_id).single();
      if (!m) return json({ error: "Không tìm thấy cuộc họp" }, 404);
      if (!(await once(`open:${m.kind}:${m.date}`))) return json({ skipped: "Đã thông báo buổi này rồi" });
      return json(await send(meetingMsg(m)));
    }
    if (b.mode === "broadcast") {
      const title = String(b.title || "").slice(0, 80), body = String(b.body || "").slice(0, 240);
      if (!title) return json({ error: "Thiếu tiêu đề" }, 400);
      return json(await send(() => ({ title, body, url: b.url || "#/home", tag: "broadcast-" + Date.now() })));
    }
    return json({ error: "Chế độ không hợp lệ" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
