// Cấu hình mặc định — admin sửa toàn bộ trong trang quản trị, không cần đụng code.
export const DEFAULT_CONFIG = {
  program: {
    name: "Chương trình Xây kênh",
    tagline: "48 ngày bền bỉ · mỗi ngày một bước",
    start_date: "2026-12-15",
    end_date: "2027-01-31",
    default_daily_target: 3,
    target_mode: "per_channel",   // per_channel = mỗi tài khoản kênh N video/ngày · total = tổng N lượt/ngày
    channels_required: 6,         // số tài khoản kênh tối thiểu mỗi người (2 kênh × 3 nền tảng)
    default_shoot_target: 10,     // số video phải QUAY mỗi ngày (đếm từ thư mục Drive)
    require_shoot: true,          // ngày trọn vẹn = đủ quay + đủ đăng
    shoot_min_seconds: 8,         // video ngắn hơn không được tính
    announcement: "Mỗi ngày: QUAY đủ 10 video (tải lên thư mục Drive) + ĐĂNG 3 video/tài khoản × 6 tài khoản. TikTok nộp link ngay sau khi đăng!",
    members_can_edit_channels: true,
  },
  windows: [
    { from: "06:00", to: "09:00", label: "Sáng" },
    { from: "11:00", to: "13:30", label: "Trưa" },
    { from: "18:00", to: "22:30", label: "Tối" },
  ],
  xp: {
    shoot_video: 3,
    post_ontime: 5,
    post_late: 3,
    full_day: 20,
    streak_per_day: 5,
    streak_cap: 30,
    meeting: 5,
    meeting_late: 2,
    stage_pass: 50,
    view_milestones: [
      { views: 1000, xp: 10 },
      { views: 10000, xp: 30 },
      { views: 100000, xp: 100 },
    ],
  },
  ranks: [
    { name: "Tân binh", xp: 0, icon: "🌱" },
    { name: "Đồng", xp: 700, icon: "🥉" },
    { name: "Bạc", xp: 2000, icon: "🥈" },
    { name: "Vàng", xp: 4000, icon: "🥇" },
    { name: "Kim cương", xp: 6500, icon: "💎" },
    { name: "Huyền thoại", xp: 8500, icon: "👑" },
  ],
  pot: {
    contribution: 300000,
    count_only_paid: false,
    fallback: "all_stages",
    awards: [
      { id: "a1", name: "Quán quân XP", pct: 20, criterion: "rank", rank: 1, icon: "👑" },
      { id: "a2", name: "Á quân XP", pct: 12, criterion: "rank", rank: 2, icon: "🥈" },
      { id: "a3", name: "Hạng ba XP", pct: 8, criterion: "rank", rank: 3, icon: "🥉" },
      { id: "a4", name: "Về đích trọn vẹn (đủ 4 vé)", pct: 30, criterion: "all_stages", icon: "🎟️" },
      { id: "a5", name: "Chuỗi lửa dài nhất", pct: 15, criterion: "max_streak", icon: "🔥" },
      { id: "a6", name: "Video nhiều view nhất", pct: 15, criterion: "top_video_views", icon: "🚀" },
    ],
  },
  meetings: {
    checkin_time: "08:00",
    checkout_time: "17:30",
    close_minutes: 45,
    late_minutes: 10,
    code_seconds: 30,
    zoom_url: "",          // link phòng họp Zoom cố định (dán trong admin)
    zoom_auto_open: true,  // bấm "Mở họp" là tự bật Zoom cho admin
    auto_open: true,       // đến giờ họp hệ thống tự mở điểm danh + gửi thông báo
    days: [0, 1, 2, 3, 4, 5, 6], // ngày có họp (0 = Chủ nhật)
    reminder_minutes: 5,   // nhắc trước giờ họp (0 = không nhắc)
  },
  verification: {
    model: "claude-haiku-5-5",
    auto_approve: true,
    check_topic: true,
    topic: "Video ngắn về giảm cân, tập luyện, dinh dưỡng, vóc dáng cho phụ nữ (thương hiệu Ladysfit / PT cá nhân)",
    require_screenshot: ["facebook", "instagram"],
    late_submit_hours: 36,
    recheck_hours: 24,
    views_need_approval: true,
    auto_sync: { youtube: true, facebook: true },
  },
};

export const DEFAULT_STAGES = [
  {
    ord: 1, name: "Khởi động", emoji: "🌱", start_date: "2026-12-15", end_date: "2026-12-24", daily_target: 2, shoot_target: 10,
    reward: "Vé chặng 1 + 50 XP",
    goals: [
      { metric: "full_day_pct", value: 70, label: "Đủ chỉ tiêu ≥ 70% số ngày" },
      { metric: "meeting_pct", value: 70, label: "Dự họp ≥ 70%" },
    ],
  },
  {
    ord: 2, name: "Tăng tốc", emoji: "⚡", start_date: "2026-12-25", end_date: "2027-01-05", daily_target: 3, shoot_target: 10,
    reward: "Vé chặng 2 + 50 XP",
    goals: [
      { metric: "full_day_pct", value: 80, label: "Đủ chỉ tiêu ≥ 80% số ngày" },
      { metric: "meeting_pct", value: 80, label: "Dự họp ≥ 80%" },
    ],
  },
  {
    ord: 3, name: "Bứt phá", emoji: "🚀", start_date: "2027-01-06", end_date: "2027-01-19", daily_target: 3, shoot_target: 10,
    reward: "Vé chặng 3 + 50 XP",
    goals: [
      { metric: "full_day_pct", value: 85, label: "Đủ chỉ tiêu ≥ 85% số ngày" },
      { metric: "meeting_pct", value: 85, label: "Dự họp ≥ 85%" },
      { metric: "views_total", value: 5000, label: "Tổng 5.000 lượt xem trong chặng" },
    ],
  },
  {
    ord: 4, name: "Về đích", emoji: "🏁", start_date: "2027-01-20", end_date: "2027-01-31", daily_target: 3, shoot_target: 10,
    reward: "Vé chặng 4 + 50 XP",
    goals: [
      { metric: "full_day_pct", value: 90, label: "Đủ chỉ tiêu ≥ 90% số ngày" },
      { metric: "meeting_pct", value: 90, label: "Dự họp ≥ 90%" },
      { metric: "views_total", value: 15000, label: "Tổng 15.000 lượt xem trong chặng" },
    ],
  },
];

export const METRICS = {
  full_day_pct: { label: "% ngày đủ chỉ tiêu (quay + đăng)", unit: "%" },
  shoot_total: { label: "Tổng video đã quay", unit: "video" },
  meeting_pct: { label: "% có mặt họp", unit: "%" },
  ontime_pct: { label: "% lượt đăng đúng khung giờ", unit: "%" },
  posts_total: { label: "Tổng lượt đăng được duyệt", unit: "lượt" },
  views_total: { label: "Tổng lượt xem đã xác thực", unit: "view" },
  max_streak: { label: "Chuỗi ngày dài nhất", unit: "ngày" },
  xp: { label: "XP kiếm được trong chặng", unit: "XP" },
};

export const CRITERIA = {
  rank: "Theo hạng XP",
  all_stages: "Chia đều cho người qua đủ mọi chặng",
  max_streak: "Chuỗi lửa dài nhất",
  top_video_views: "Một video nhiều view nhất",
  views_total: "Tổng view cao nhất",
  meetings: "Chuyên cần họp nhất",
  shoot_total: "Quay nhiều video nhất",
};

export const PLATFORMS = {
  tiktok: { name: "TikTok", short: "TT", color: "#111111" },
  youtube: { name: "YouTube Shorts", short: "YT", color: "#e62117" },
  facebook: { name: "Facebook Reels", short: "FB", color: "#1877f2" },
  instagram: { name: "Instagram Reels", short: "IG", color: "#c13584" },
};

export const MEMBER_COLORS = ["#f15b5c", "#e8833a", "#c9a227", "#3e9e74", "#3a8fc9", "#7a5ccf", "#c2508c", "#5b6b7a"];
