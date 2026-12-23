// Tiện ích giao diện dùng chung
import { PLATFORMS } from "./defaults.js";
import { localHM, localDate } from "./engine.js";

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtN = (n) => Number(n || 0).toLocaleString("vi-VN");
export const fmtK = (n) => { n = Number(n || 0); return n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(".0", "") + "K" : String(n); };
export const fmtVnd = (n) => Math.round(Number(n || 0) / 1000) * 1000 === 0 ? "0đ" : (Math.round(Number(n) / 1000) * 1000).toLocaleString("vi-VN") + "đ";
export const fmtDate = (d) => { if (!d) return ""; const [y, m, dd] = d.split("-"); return `${dd}/${m}`; };
export const fmtDateY = (d) => { if (!d) return ""; const [y, m, dd] = d.split("-"); return `${dd}/${m}/${y}`; };
export const fmtTime = (iso) => (iso ? localHM(iso) : "");
export const fmtDT = (iso) => (iso ? `${fmtDate(localDate(iso))} ${localHM(iso)}` : "");
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
export const weekday = (d) => WD[new Date(d + "T00:00:00Z").getUTCDay()];
export const initials = (name) => (name || "?").trim().split(/\s+/).slice(-2).map((w) => w[0]).join("").toUpperCase();

// Đọc Meeting ID + mật khẩu từ link Zoom (https://us05web.zoom.us/j/12345678901?pwd=…)
export function zoomInfo(url) {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    if (!/(^|\.)zoom\.(us|com)$/.test(u.hostname)) return null;
    const id = (u.pathname.match(/\/(?:j|wc\/join|s)\/(\d{9,12})/) || [])[1] || "";
    const pwd = u.searchParams.get("pwd") || "";
    const pretty = id.length === 11 ? `${id.slice(0, 3)} ${id.slice(3, 7)} ${id.slice(7)}` : id.length === 10 ? `${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}` : id;
    return { url: u.toString(), id, pretty, pwd };
  } catch { return null; }
}
export const avatar = (m, size = "") => `<span class="avatar ${size}" style="background:${esc(m?.color || "#f15b5c")}">${esc(initials(m?.full_name))}</span>`;
export const plat = (p) => { const x = PLATFORMS[p] || { short: "?", color: "#999" }; return `<span class="plat" style="background:${x.color}" title="${esc(x.name || p)}">${x.short}</span>`; };

export const STATUS = {
  pending: ["pending", "⏳ Đang xác minh"],
  verified: ["verified", "✓ Đã duyệt"],
  flagged: ["flagged", "⚑ Cần xem lại"],
  rejected: ["rejected", "✕ Bị loại"],
  removed: ["removed", "✕ Đã gỡ"],
};
export const statusTag = (s) => { const [c, t] = STATUS[s] || ["line", s]; return `<span class="tag ${c}">${t}</span>`; };

export function ring(value, max, { size = 168, stroke = 15, label = "", done = false } = {}) {
  const r = (100 - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, max ? value / max : 0));
  return `<div class="ring ${done ? "done" : ""}" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="#fde2dc" stroke-width="${stroke}"/>
    <circle cx="50" cy="50" r="${r}" fill="none" stroke="#f15b5c" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" style="transition:stroke-dasharray .8s"/></svg>
    <div class="c"><div><div class="big num" style="font-size:${Math.round(size * 0.24)}px">${value}<small style="font-size:${Math.round(size * 0.12)}px">/${max}</small></div><div class="lb">${label}</div></div></div></div>`;
}
export const bar = (p, cls = "") => `<div class="xpbar ${cls}"><i style="width:${Math.max(0, Math.min(100, p * 100)).toFixed(1)}%"></i></div>`;

export const ICONS = {
  home: '<path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.3c2.6.2 4.4 2 5 4.7"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8 21h8M9.5 17h5"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.4-1-1.4-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.2-.6-2.6-1.6M12 6.5V8M12 16v1.5"/>',
  book: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6M20 4v14h-6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L3 9M4 13a8 8 0 0 0 14.5 4.5L21 15"/><path d="M3 4v5h5M21 20v-5h-5"/>',
  download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
};
export const icon = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ic">${ICONS[n] || ""}</svg>`;

// Toast & modal
export function toast(msg, kind = "") {
  let box = document.getElementById("toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
  const t = document.createElement("div");
  t.className = "toast " + kind; t.textContent = msg; box.appendChild(t);
  setTimeout(() => t.remove(), kind === "bad" ? 5200 : 3200);
}
export function openModal(html, { wide = false } = {}) {
  closeModal();
  const bg = document.createElement("div");
  bg.className = "modal-bg"; bg.id = "modal";
  bg.innerHTML = `<div class="modal ${wide ? "wide" : ""}">${html}</div>`;
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) closeModal(); });
  document.body.appendChild(bg);
  bg.querySelector("input:not([type=hidden]),select,textarea")?.focus();
  return bg;
}
export function closeModal() { document.getElementById("modal")?.remove(); }
export function confirmBox(msg, { ok = "Đồng ý", danger = false } = {}) {
  return new Promise((res) => {
    const m = openModal(`<h2>Xác nhận</h2><p>${msg}</p><div class="row" style="justify-content:flex-end;margin-top:18px">
      <button class="btn ghost" data-x="0">Huỷ</button><button class="btn ${danger ? "dark" : ""}" data-x="1">${esc(ok)}</button></div>`);
    m.querySelectorAll("[data-x]").forEach((b) => b.addEventListener("click", () => { closeModal(); res(b.dataset.x === "1"); }));
  });
}

export function confetti() {
  const c = document.createElement("canvas");
  c.className = "confetti"; c.width = innerWidth; c.height = innerHeight;
  document.body.appendChild(c);
  const g = c.getContext("2d"), cols = ["#f15b5c", "#fde2dc", "#3b2b2c", "#f7a397", "#ffffff"];
  const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight / 3, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, s: 4 + Math.random() * 6, c: cols[Math.floor(Math.random() * cols.length)], r: Math.random() * 6 }));
  let f = 0;
  (function loop() {
    g.clearRect(0, 0, c.width, c.height);
    for (const p of ps) { p.vy += 0.38; p.x += p.vx; p.y += p.vy; p.r += 0.12; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }
    if (++f < 150) requestAnimationFrame(loop); else c.remove();
  })();
}

export function downloadCsv(name, rows) {
  const csv = "﻿" + rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name; a.click();
}
