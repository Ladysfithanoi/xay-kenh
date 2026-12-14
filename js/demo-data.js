// Dữ liệu mẫu cho chế độ demo — 6 thành viên, đang ở giữa chặng 2
import { DEFAULT_CONFIG, DEFAULT_STAGES } from "./defaults.js";
import { dateRange, inWindows } from "./engine.js";

function prng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = prng(20261215);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const id = (p, i) => `${p}-${String(i).padStart(4, "0")}-demo`;
const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const TITLES = [
  "3 sai lầm khiến chị em ăn ít mà vẫn không giảm cân", "Bụng dưới mãi không xẹp? Xem ngay điều này", "Thực đơn 1500 kcal cho dân văn phòng",
  "Squat đúng kỹ thuật trong 30 giây", "Vì sao cân đứng im dù tập đều?", "Ăn tối muộn có béo không?", "Bài tập mông 10 phút tại nhà",
  "Protein bao nhiêu là đủ cho nữ giảm mỡ?", "Đi bộ hay chạy bộ — cái nào đốt mỡ hơn?", "Trước – sau 8 tuần của học viên Ladysfit",
  "Chu kỳ kinh nguyệt ảnh hưởng cân nặng thế nào", "Mẹo ăn ngoài hàng không phá kế hoạch giảm cân", "Plank sai cách gây đau lưng",
  "Uống nước bao nhiêu mỗi ngày là đủ?", "Ngủ ít khiến bạn thèm ăn hơn", "Tập tạ có làm nữ to cơ không?",
];
const PEOPLE = [
  ["ha", "Thu Hà", 0.95, "#f15b5c"], ["nam", "Hoàng Nam", 0.86, "#3a8fc9"], ["mai", "Ngọc Mai", 0.9, "#c2508c"],
  ["linh", "Phương Linh", 0.74, "#3e9e74"], ["tuan", "Minh Tuấn", 0.6, "#e8833a"], ["ducanh", "Đức Anh", 0.45, "#7a5ccf"],
];

export function buildDemo() {
  const config = structuredClone(DEFAULT_CONFIG);
  const stages = DEFAULT_STAGES.map((s, i) => ({ ...structuredClone(s), id: id("stage", i) }));
  const demoToday = "2026-12-30";
  const nowHM = 15 * 60 + 10; // giả định "bây giờ" là 15:10 hôm nay cho dữ liệu mẫu

  const members = [{ id: "admin-demo", username: "admin", full_name: "Trung (Admin)", role: "admin", color: "#3b2b2c", active: true, target_override: null, windows_override: null, contribution_paid: true, created_at: "2026-12-10T02:00:00Z" }];
  const channels = [];
  const passwords = {};
  PEOPLE.forEach(([u, name, , color], i) => {
    const mid = id("m", i);
    members.push({ id: mid, username: u, full_name: name, role: "member", color, active: true, target_override: null, windows_override: null, contribution_paid: i !== 5, created_at: "2026-12-10T02:00:00Z", drive_folder: `https://drive.google.com/drive/folders/1Demo${u}Folder0000000000` });
    // 2 kênh × 3 nền tảng = 6 tài khoản kênh
    [["k1", "Kênh 1 · Giảm mỡ"], ["k2", "Kênh 2 · Ăn uống"]].forEach(([k, label], ki) => {
      ["tiktok", "youtube", "facebook"].forEach((pf, pi) => {
        const h = pf === "tiktok" ? `${u}.${k}` : pf === "youtube" ? `${u}${k}ladysfit` : `${u}.${k}.fb`;
        channels.push({ id: id("c", i * 10 + ki * 3 + pi + 1), user_id: mid, platform: pf, handle: h, label });
      });
    });
  });

  const stageOf = (d) => stages.find((s) => d >= s.start_date && d <= s.end_date);
  const posts = [], meetings = [], attendance = [], productions = [];
  let n = 0;
  const days = dateRange(config.program.start_date, demoToday);

  for (const d of days) {
    const isToday = d === demoToday;
    for (const kind of ["checkin", "checkout"]) {
      const hm = kind === "checkin" ? "08:00" : "17:30";
      if (isToday && kind === "checkout") continue;
      const opened = new Date(`${d}T${hm}:00+07:00`);
      const m = { id: id("mt", meetings.length), kind, date: d, opened_at: opened.toISOString(), closes_at: new Date(opened.getTime() + 45 * 60000).toISOString(), secret: "s" + meetings.length, code_seconds: 30, status: "closed", opened_by: "admin-demo" };
      meetings.push(m);
      PEOPLE.forEach(([u, , c], i) => {
        if (rnd() < c + 0.06) {
          const late = rnd() < 0.15 ? 12 + Math.floor(rnd() * 20) : Math.floor(rnd() * 6);
          attendance.push({
            meeting_id: m.id, user_id: id("m", i), at: new Date(opened.getTime() + late * 60000).toISOString(),
            report: kind === "checkin" ? { plan: `${5 + (rnd() < 0.3 ? 1 : 0)} video: ${pick(TITLES).slice(0, 40)}…`, focus: pick(["Hook 3 giây đầu", "Quay sẵn 2 video buổi sáng", "Thử format trước–sau", "Caption có câu hỏi"]) }
              : { done: pick(["Xong 6 video, đã đăng đủ 6 tài khoản", "Xong 4 video, 2 video đang dựng", "Đăng đủ, view TikTok tốt"]), blocker: pick(["", "", "Thiếu ánh sáng khi quay tối", "Chưa nghĩ ra hook", "Mất thời gian dựng phụ đề"]) },
          });
        }
      });
    }

    PEOPLE.forEach(([u, , c], i) => {
      const per = stageOf(d)?.daily_target || 3;
      const goodDay = rnd() < c;
      // video đã quay (Drive)
      let nShot = goodDay ? 10 + (rnd() < 0.2 ? 1 : 0) : 5 + Math.floor(rnd() * 5);
      if (isToday) nShot = Math.min(nShot, 3 + Math.floor(rnd() * 5));
      for (let k = 0; k < nShot + (rnd() < 0.08 ? 1 : 0); k++) {
        const extra = k >= nShot;
        const mins = 7 * 60 + Math.floor(rnd() * (isToday ? 480 : 780));
        const at = new Date(`${d}T${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}:00+07:00`);
        productions.push({ id: id("v", productions.length), user_id: id("m", i), date: d, file_id: `demo-${d}-${i}-${k}`, name: `VID_${d.replace(/-/g, "")}_${String(k + 1).padStart(2, "0")}.mp4`, mime: "video/mp4",
          duration_sec: extra ? 3.2 : 18 + Math.round(rnd() * 50), drive_created_at: at.toISOString(), link: null,
          status: extra ? "too_short" : "counted", note: extra ? "Video 3.2 giây, ngắn hơn 8 giây" : null, source: "drive" });
      }
      channels.filter((ch) => ch.user_id === id("m", i)).forEach((ch, ci) => {
      const platform = ch.platform;
      let count = goodDay ? per + (rnd() < 0.08 ? 1 : 0) : (rnd() < 0.5 ? per : Math.floor(rnd() * per));
      if (isToday) count = Math.min(count, Math.floor(per * (0.3 + rnd() * 0.6)));
      for (let k = 0; k < count; k++) {
        const windowHM = k === 0 ? [6 * 60 + 30, 8 * 60 + 50] : k === 1 ? [11 * 60 + 5, 13 * 60 + 20] : [18 * 60 + 15, 22 * 60];
        let mins = windowHM[0] + Math.floor(rnd() * (windowHM[1] - windowHM[0]));
        if (rnd() < 0.12) mins = 14 * 60 + Math.floor(rnd() * 150); // đăng ngoài khung giờ
        if (isToday && mins > nowHM) mins = 7 * 60 + Math.floor(rnd() * 100);
        const hh = String(Math.floor(mins / 60)).padStart(2, "0"), mm = String(mins % 60).padStart(2, "0");
        const postedAt = new Date(`${d}T${hh}:${mm}:${String(Math.floor(rnd() * 59)).padStart(2, "0")}+07:00`);
        const submitted = new Date(postedAt.getTime() + (5 + Math.floor(rnd() * 90)) * 60000);
        const u2 = ch.handle;
        let url, vk;
        if (platform === "tiktok") {
          const vid = ((BigInt(Math.floor(postedAt.getTime() / 1000)) << 32n) | BigInt(Math.floor(rnd() * 4294967295))).toString();
          url = `https://www.tiktok.com/@${u2}/video/${vid}`; vk = `tiktok:${vid}`;
        } else if (platform === "youtube") {
          const yid = Array.from({ length: 11 }, () => AZ[Math.floor(rnd() * 64)]).join("");
          url = `https://www.youtube.com/shorts/${yid}`; vk = `youtube:${yid}`;
        } else {
          const fid = String(1000000000000 + Math.floor(rnd() * 8999999999999));
          url = `https://www.facebook.com/reel/${fid}`; vk = `facebook:${fid}`;
        }
        const r = rnd();
        let status = r < 0.006 ? "flagged" : r < 0.009 ? "rejected" : "verified";
        if (isToday && k >= count - 1 && platform === "tiktok" && rnd() < 0.5) status = "pending";
        const big = rnd();
        const views = Math.round(big < 0.004 ? 20000 + rnd() * 60000 : big < 0.04 ? 1200 + rnd() * 4000 : 20 + rnd() * 160 * (1 + days.indexOf(d) / 10));
        const on_time = inWindows(`${hh}:${mm}`, config.windows);
        const title = pick(TITLES);
        const auto = platform !== "tiktok";
        posts.push({
          id: id("p", n++), user_id: id("m", i), channel_id: ch.id, platform, url, video_key: vk, program_date: d,
          submitted_at: submitted.toISOString(), posted_at: postedAt.toISOString(), title, thumbnail_url: null,
          author: u2, screenshot_path: null, views: status === "pending" ? 0 : views, source: auto ? "auto" : "manual",
          views_verified: status === "verified" && (auto || rnd() < 0.75), status, on_time,
          checks: {
            auto, link: { ok: true, platform }, exists: { ok: true, source: platform === "tiktok" ? "tiktok oEmbed" : platform === "youtube" ? "youtube-rss (tự quét kênh)" : "facebook-page-api (tự quét Page)" },
            channel: { ok: true, seen: u2 }, time: { ok: true, local: `${d} ${hh}:${mm}` },
            window: { ok: on_time, at: `${hh}:${mm}` },
            problems: status === "flagged" ? ["Claude đề nghị xem lại: Thumbnail trùng với video đã đăng hôm trước"] : status === "rejected" ? ["Không tìm thấy video công khai (đã xoá, để riêng tư hoặc link sai)"] : [],
          },
          ai: status === "pending" ? null : status === "flagged" ? { verdict: "review", summary: "Thumbnail gần giống hệt video đăng hôm trước — có thể đăng lại nội dung cũ." } : status === "rejected" ? { verdict: "fail", summary: "Link trả về lỗi — video có thể đã bị xoá hoặc để riêng tư." } : { verdict: "pass", topic_ok: true, summary: "Bài công khai, đúng kênh, chủ đề giảm cân/tập luyện cho nữ." },
          last_checked_at: submitted.toISOString(),
        });
      }
      });
    });
  }
  return { config, stages, members, channels, posts, meetings, attendance, productions, passwords, demoToday };
}
