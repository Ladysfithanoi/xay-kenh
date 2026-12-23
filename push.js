// Thông báo đẩy: đăng ký service worker, xin quyền, đăng ký nhận thông báo
export const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let regPromise = null;
export function registerSW() {
  if (!("serviceWorker" in navigator)) return Promise.resolve(null);
  regPromise ||= navigator.serviceWorker.register("sw.js").catch(() => null);
  return regPromise;
}

// Trạng thái để hiển thị: on | off | denied | ios-install | unsupported | demo
export async function pushState(api) {
  if (api.mode === "demo") return "demo";
  if (isIOS && !isStandalone()) return "ios-install";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registerSW();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub ? "on" : "off";
}

const toKey = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export async function enablePush(api) {
  if (api.mode === "demo") throw new Error("Thông báo đẩy chỉ chạy khi app đã kết nối Supabase và mở trên GitHub Pages");
  if (isIOS && !isStandalone()) throw new Error("iPhone: hãy thêm app ra Màn hình chính trước (nút Chia sẻ → Thêm vào MH chính), rồi mở app từ biểu tượng đó");
  if (!pushSupported()) throw new Error("Trình duyệt này chưa hỗ trợ thông báo — dùng Chrome (Android/máy tính) hoặc Safari iOS 16.4+");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Bạn chưa cho phép thông báo. Vào cài đặt trình duyệt → Thông báo → Cho phép trang này");
  const reg = await registerSW();
  if (!reg) throw new Error("Không đăng ký được service worker");
  await navigator.serviceWorker.ready;
  const key = await api.vapidKey();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
  await api.savePushSub(sub.toJSON());
  return true;
}

export async function disablePush(api) {
  const reg = await registerSW();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api.deletePushSub(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
}
