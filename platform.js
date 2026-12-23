// Nhận diện nền tảng + trích ID video + giờ đăng (khi ID chứa thời gian)
// Bản JS cho giao diện — giữ đồng bộ với phần nhận diện trong supabase/functions/verify-post/index.ts


const IG_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function normHandle(h) {
  return (h || "").trim().replace(/^@/, "").toLowerCase();
}

export function parseUrl(raw) {
  let u;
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
    let postedAt;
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
export async function resolveShort(raw) {
  try {
    const r = await fetch(raw, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0" } });
    return r.url || raw;
  } catch { return raw; }
}
