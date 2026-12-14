// =====================================================================
//  admin-users — admin tạo / đặt lại mật khẩu / khoá / xoá tài khoản
//  Đăng nhập bằng "tên đăng nhập": hệ thống tự ghép thành <ten>@xaykenh.ladysfit.vn
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const DOMAIN = Deno.env.get("USERNAME_DOMAIN") || "xaykenh.ladysfit.vn";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: me } = await db.auth.getUser(token);
    if (!me?.user) return json({ error: "Chưa đăng nhập" }, 401);
    const { data: prof } = await db.from("profiles").select("role,active").eq("id", me.user.id).single();
    if (prof?.role !== "admin" || !prof.active) return json({ error: "Chỉ admin" }, 403);

    const b = await req.json();
    if (b.action === "create") {
      const username = String(b.username || "").trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(username)) return json({ error: "Tên đăng nhập 3–30 ký tự: chữ không dấu, số, . _ -" }, 400);
      if (String(b.password || "").length < 6) return json({ error: "Mật khẩu tối thiểu 6 ký tự" }, 400);
      const { data, error } = await db.auth.admin.createUser({
        email: `${username}@${DOMAIN}`, password: b.password, email_confirm: true,
        user_metadata: { full_name: b.full_name || username, role: b.role === "admin" ? "admin" : "member" },
      });
      if (error) return json({ error: error.message.includes("already") ? "Tên đăng nhập đã tồn tại" : error.message }, 400);
      await db.from("profiles").update({ full_name: b.full_name || username, role: b.role === "admin" ? "admin" : "member", color: b.color || "#f15b5c" }).eq("id", data.user.id);
      return json({ ok: true, id: data.user.id });
    }
    if (b.action === "reset_password") {
      if (String(b.password || "").length < 6) return json({ error: "Mật khẩu tối thiểu 6 ký tự" }, 400);
      const { error } = await db.auth.admin.updateUserById(b.user_id, { password: b.password });
      return error ? json({ error: error.message }, 400) : json({ ok: true });
    }
    if (b.action === "set_active") {
      await db.from("profiles").update({ active: !!b.active }).eq("id", b.user_id);
      await db.auth.admin.updateUserById(b.user_id, { ban_duration: b.active ? "none" : "876000h" });
      return json({ ok: true });
    }
    if (b.action === "delete") {
      if (b.user_id === me.user.id) return json({ error: "Không tự xoá chính mình" }, 400);
      const { error } = await db.auth.admin.deleteUser(b.user_id);
      return error ? json({ error: error.message }, 400) : json({ ok: true });
    }
    return json({ error: "Hành động không hợp lệ" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
