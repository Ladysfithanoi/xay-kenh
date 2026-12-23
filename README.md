# Xây kênh · Ladysfit

Web app cho chương trình xây kênh 22/12/2026 – 30/01/2027 (40 ngày) của đội làm video:
- **Thành viên:** nộp link video, điểm danh họp, xem XP, chuỗi lửa, vé chặng, bảng xếp hạng và hũ thưởng.
- **Admin:** duyệt video, mở họp và chiếu mã, cấp tài khoản, sửa toàn bộ luật chơi (chặng, mục tiêu, điểm, cấp bậc, hũ thưởng, khung giờ, cách xác minh) mà không cần sửa code.

Chưa điền `js/config.js` thì app chạy **chế độ demo**: dữ liệu mẫu lưu ngay trong trình duyệt. Mở `index.html` qua một web server là xem được.

---

## Chỉ tiêu

**Bước 1 — Quay:** mỗi người quay **10 video/ngày**, tải vào thư mục Google Drive của mình. Hệ thống tự đếm video theo ngày tải lên, bỏ qua video ngắn hơn 8 giây và file tải lại trùng y hệt file cũ (so bằng dấu vân tay MD5). **Một ngày trọn vẹn phải đủ cả quay lẫn đăng.**

**Bước 2 — Đăng:** mỗi người có 2 kênh, mỗi kênh có mặt trên 3 nền tảng (TikTok, YouTube, Facebook), tổng cộng 6 tài khoản kênh. Mỗi tài khoản đăng 3 video/ngày (riêng chặng 1 là 2 video), tức 18 lượt/ngày. Một ngày chỉ được tính là đủ chỉ tiêu khi **từng** tài khoản đều đủ số video; đăng dư ở kênh này không bù được cho kênh khác. Tất cả các con số này sửa được trong **Khung giờ & xác minh** và **Chặng & mục tiêu**.

## Cấu trúc

```
index.html              giao diện (1 trang)
css/                    giao diện Ladysfit (Nunito tự host, coral/blush)
js/config.js            ← ĐIỀN URL + KEY SUPABASE Ở ĐÂY
js/engine.js            tính chỉ tiêu, XP, chuỗi, chặng, xếp hạng, hũ thưởng
js/api.js               kết nối Supabase (hoặc demo)
js/views-*.js           màn hình thành viên & admin
assets/                 logo, biểu tượng vô cực, font
supabase/schema.sql     cơ sở dữ liệu + phân quyền + hàm mã họp
supabase/cron.sql       lịch quét lại video mỗi giờ (tuỳ chọn)
supabase/functions/
  verify-post/index.ts  xác minh video + gọi Claude API + tự quét YouTube/Fanpage
  admin-users/index.ts  admin tạo / khoá / xoá tài khoản
  notify/index.ts       hẹn giờ tự mở họp + gửi thông báo đẩy lên điện thoại
sw.js, manifest.webmanifest   cho phép "cài" app ra màn hình chính và nhận thông báo
```

---

## Cài đặt (khoảng 30 phút, làm 1 lần)

### Bước 1. Tạo cơ sở dữ liệu Supabase (miễn phí)
1. Vào https://supabase.com → **New project**. Region chọn **Southeast Asia (Singapore)**, đặt mật khẩu database.
2. Mở **SQL Editor → New query**, dán toàn bộ nội dung `supabase/schema.sql` rồi bấm **Run**.
3. Vào **Authentication → Sign In / Providers** và **tắt "Allow new users to sign up"**. Khi tắt, chỉ admin mới tạo được tài khoản.
4. Vào **Authentication → Users → Add user → Create new user**:
   - Email: `admin@xaykenh.ladysfit.vn` (phần trước @ là tên đăng nhập)
   - Password: tự đặt · tick **Auto Confirm User**
5. Trở lại SQL Editor và chạy lệnh:
   ```sql
   update public.profiles set role = 'admin', full_name = 'Trung' where username = 'admin';
   ```

### Bước 2. Đưa 2 hàm xử lý (Edge Functions) lên Supabase
**Cách A, không cần cài gì:** vào **Edge Functions → Deploy a new function → Via Editor**
- Tạo function tên `verify-post`, xoá code mẫu, dán toàn bộ `supabase/functions/verify-post/index.ts`, bấm **Deploy**.
- Tạo function tên `admin-users`, dán `supabase/functions/admin-users/index.ts`, bấm **Deploy**.
- Tạo function tên `notify`, dán `supabase/functions/notify/index.ts`, bấm **Deploy**.

**Cách B, dùng Supabase CLI:**
```bash
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase functions deploy verify-post
npx supabase functions deploy admin-users
npx supabase functions deploy notify
```

### Bước 3. Đặt khoá bí mật (Edge Functions → Secrets)
| Tên | Bắt buộc? | Lấy ở đâu |
|---|---|---|
| `ANTHROPIC_API_KEY` | **Có**, để Claude duyệt video | https://console.anthropic.com → API Keys |
| `CRON_SECRET` | **Có**, để chạy lịch tự động (tự mở họp, quét kênh) | Tự đặt 1 chuỗi dài bất kỳ |
| `GOOGLE_API_KEY` | **Có**, để đếm video quay trong thư mục Drive | Google Cloud Console → bật **Google Drive API** (và *YouTube Data API v3* nếu muốn) → Credentials → API key. Dùng chung 1 khoá cho cả Drive lẫn YouTube |
| `YOUTUBE_API_KEY` | Không bắt buộc. Nếu không đặt thì dùng `GOOGLE_API_KEY` | Như trên |
| `FB_USER_TOKEN` | **Nên có**, để tự quét Fanpage | Xem mục "Kết nối Facebook Fanpage" bên dưới |
| `META_OEMBED_TOKEN` | Không bắt buộc. Chỉ dùng cho Instagram | Meta for Developers: `app_id\|app_secret` của app có quyền *oEmbed Read* (phải qua duyệt của Meta) |

### Bước 4. Nối giao diện với Supabase
Mở `js/config.js` và điền 2 giá trị lấy từ **Project Settings → API**:
```js
supabaseUrl: "https://<PROJECT_REF>.supabase.co",
supabaseAnonKey: "<anon public key>",
```
Anon key được thiết kế để công khai. Dữ liệu được bảo vệ bằng phân quyền (RLS) trong `schema.sql`.

### Bước 5. Đăng lên GitHub Pages
1. Tạo repo mới trên GitHub (ví dụ `xaykenh`) và upload toàn bộ thư mục này (trừ `supabase/` nếu không muốn công khai).
2. Vào **Settings → Pages**, chọn **Source: Deploy from a branch**, **Branch: main / (root)**, bấm **Save**.
3. Khoảng 1 phút sau, link có dạng `https://<tên-github>.github.io/xaykenh/`. Gửi link này cho đội.

### Bước 6. Thiết lập chương trình
1. Đăng nhập bằng `admin`. Ở **Tổng quan**, bấm **Khởi tạo** để tạo cấu hình và 4 chặng mặc định.
2. Vào **Thành viên → Cấp tài khoản** cho từng người, rồi bấm **Sửa** để thêm kênh TikTok/YouTube/Facebook của họ. Hệ thống dựa vào danh sách kênh này để xác minh video.
3. Kiểm tra lại **Chặng & mục tiêu**, **Điểm & cấp bậc**, **Hũ thưởng** và **Khung giờ & xác minh**.

### Bước 7. Bật lịch tự động
Bật extension `pg_cron` và `pg_net` (Database → Extensions), sửa các chỗ `<...>` rồi chạy `supabase/cron.sql`. File này tạo 2 lịch:
- **Mỗi phút:** đến giờ họp đã đặt trong admin thì tự mở điểm danh và gửi thông báo lên điện thoại cả đội. Trước giờ họp có nhắc trước theo số phút đã đặt.
- **Mỗi giờ:** tự quét kênh YouTube và Fanpage, thêm video mới, cập nhật lượt xem, gỡ những bài đã bị xoá hoặc ẩn.

Nếu không làm bước này, admin phải tự bấm **Mở họp**, **Quét kênh** và **Quét lại** bằng tay.

---

## Tự quét YouTube và Facebook Fanpage

Với 2 nền tảng này, thành viên **không cần nộp link**. Video đăng lên kênh đã đăng ký sẽ tự được ghi nhận, kèm giờ đăng thật và lượt xem. Thành viên vẫn có nút **Quét kênh của tôi ngay** nếu muốn thấy kết quả liền.

### YouTube: không cần cài gì thêm
Mỗi người chỉ cần đăng ký kênh bằng `@handle`. Hệ thống tự tìm ID kênh (dạng `UC…`) và đọc danh sách video công khai của kênh, gồm giờ đăng và lượt xem. Danh sách này chỉ có khoảng 15 video mới nhất. Lịch quét mỗi giờ là đủ để không bỏ sót.
Nếu hệ thống báo không tìm thấy kênh, hãy nhập ID kênh thủ công: mở kênh trên YouTube → *Giới thiệu* → *Chia sẻ kênh* → *Sao chép mã kênh*.

### Kết nối Facebook Fanpage (làm 1 lần, khoảng 20 phút)
**A. Mỗi thành viên cấp quyền Page cho anh**
Vào Fanpage của mình → **Cài đặt** → **Quyền truy cập Trang** → **Thêm mới**. Chọn tài khoản Facebook của anh và cấp quyền truy cập theo nhiệm vụ, tối thiểu là **Nội dung** và **Thông tin chi tiết**. Không cần cấp toàn quyền.

**B. Anh tạo token đọc dữ liệu**
1. Vào https://developers.facebook.com → **My Apps** → **Create App**, chọn loại *Business* (hoặc *Other*). Giữ app ở **chế độ Development**: anh là admin của app nên không cần gửi Meta duyệt.
2. Mở **Tools → Graph API Explorer**, chọn app vừa tạo, bấm **Generate Access Token** và tick 3 quyền: `pages_show_list`, `pages_read_engagement`, `read_insights`. Khi Facebook hỏi, chọn **tất cả** các Page của đội.
3. Kiểm tra bằng cách gọi `me/accounts` ngay trong Explorer: phải thấy đủ các Fanpage.
4. Mở **Tools → Access Token Debugger**, dán token vào và bấm **Extend Access Token** để có token dài hạn (khoảng 60 ngày, đủ cho chương trình).
5. Đặt token dài hạn vào secret `FB_USER_TOKEN` của Supabase.

**C. Đăng ký Page trong app**
Ở mục Kênh, chọn Facebook và nhập **tên người dùng của Page** (`facebook.com/<tên>`), tên Page hoặc ID Page. Hệ thống tự khớp với danh sách Page anh có quyền.

> Nếu anh đổi mật khẩu Facebook hoặc thu hồi quyền của app, token sẽ mất hiệu lực. Khi đó làm lại bước B.4. Lỗi kết nối (Page chưa cấp quyền, token hết hạn…) hiện ngay khi bấm **Quét kênh**.

---

## Cách hệ thống xác minh một lượt đăng
1. **Link:** nhận diện nền tảng và ID video. Link rút gọn được mở ra thành link gốc.
2. **Có thật, công khai:** TikTok/YouTube dùng oEmbed công khai, Fanpage đọc qua Graph API. Instagram cần token Meta, nếu không có thì dùng ảnh chụp.
3. **Đúng kênh:** tên kênh trong link/oEmbed phải nằm trong danh sách kênh đã đăng ký của người đó.
4. **Giờ đăng thật:** TikTok và Instagram suy ra từ ID video. YouTube lấy từ danh sách video công khai của kênh (hoặc API nếu có key). Fanpage lấy từ Graph API. Video đăng trước ngày bắt đầu bị loại. Nộp quá `late_submit_hours` giờ sau khi đăng thì bị đánh dấu.
5. **Khung giờ:** so giờ đăng với khung giờ chung hoặc khung giờ riêng của người đó.
6. **Chống trùng:** mỗi video chỉ được nộp 1 lần trên toàn hệ thống.
7. **Claude:** đọc thumbnail, caption và ảnh chụp, đánh giá bài thật / đúng kênh / đúng chủ đề / có dấu hiệu gian lận không.
8. **Kết luận:** đạt hết thì tự duyệt. Có vấn đề thì chuyển vào mục **Cần xem lại** cho admin. Lỗi cứng (không tồn tại, trùng, đăng trước chương trình) thì **Bị loại**.
9. **Quét lại** sau `recheck_hours` giờ: video bị xoá hoặc ẩn chuyển sang **Đã gỡ** và không được tính điểm.

> Giới hạn: Claude không xem được nội dung video. Nó chỉ đọc metadata, thumbnail và ảnh chụp màn hình.

## Thư mục Drive nộp video đã quay

Mỗi người tạo **một thư mục Google Drive**, chia sẻ ở chế độ **Bất kỳ ai có đường liên kết – Người xem**, rồi dán link vào app (Tài khoản → Thư mục Google Drive), hoặc admin dán hộ ở Thành viên → Sửa. Mỗi ngày họ tải video đã quay vào thư mục đó, được phép tạo thư mục con theo ngày. Hệ thống quét mỗi giờ, thành viên cũng có thể bấm **Quét Drive ngay**.

Admin xem video quay ở **Duyệt video → Video quay**. Ở đó admin cho tính lại video bị đánh dấu "quá ngắn" hoặc "trùng", loại video không đạt, và cộng tay video khi Drive gặp sự cố.

## Hẹn giờ họp & thông báo lên điện thoại

**Đặt lịch:** vào **Họp check-in/out → Lịch & quy tắc họp**, chọn giờ họp đầu/cuối ngày, những ngày có họp, số phút nhắc trước, rồi tick **Đến giờ là tự mở họp**. Bấm **Lưu lịch họp**.

**Đến giờ, hệ thống tự làm:**
1. Trước giờ họp (mặc định 5 phút): gửi thông báo nhắc lên điện thoại mọi người.
2. Đúng giờ: tự mở điểm danh, gửi thông báo "Đến giờ họp". Thành viên bấm vào thông báo là mở thẳng tab Họp, có nút **Vào Zoom**.
3. Admin nhận thông báo riêng. Bấm vào là mở màn hình chiếu mã, sau đó bấm **Mở Zoom & chiếu mã**.

> Trình duyệt không cho trang web tự bật ứng dụng Zoom khi chưa có ai bấm, nên vẫn cần **1 lần bấm** để vào Zoom.

**Mỗi người bật thông báo 1 lần trên điện thoại của mình:**
- **Android:** mở link app bằng Chrome, đăng nhập, bấm **Bật thông báo**, chọn **Cho phép**. Nên chọn menu ⋮ → **Thêm vào màn hình chính** để dùng như app.
- **iPhone** (iOS 16.4 trở lên): mở link bằng **Safari** → nút **Chia sẻ** → **Thêm vào MH chính**. Mở app từ biểu tượng mới trên màn hình chính, đăng nhập, rồi bấm **Bật thông báo**. iPhone chỉ nhận thông báo theo cách này.
- Admin xem ai đã bật hay chưa trong **Họp check-in/out → Thông báo đẩy**. Ở đó cũng gửi được thông báo tuỳ ý cho cả đội, ví dụ để nhắc người chưa đủ chỉ tiêu.

Khoá mã hoá thông báo (VAPID) được tự tạo ở lần đầu, không cần cài thêm gì.

## Họp check-in / check-out
**Thiết lập 1 lần:** vào **Họp check-in/out → Phòng họp Zoom**, dán link phòng họp cá nhân của Zoom (nên dùng link có sẵn `?pwd=`) rồi bấm **Lưu link Zoom**. Dùng được với cả tài khoản Zoom miễn phí.

**Mỗi buổi họp:** admin bấm **Mở họp**. Zoom tự bật trên máy admin, đồng thời app hiện màn hình mã 4 số đổi theo chu kỳ (mặc định 30 giây). Chia sẻ màn hình này trong Zoom. Thành viên mở tab **Họp**, bấm **Vào Zoom** (vào thẳng phòng, không phải tìm link), rồi nhập mã đang chiếu. Thành viên vào **Họp**, nhập mã và gửi báo cáo ngắn. Server kiểm tra mã (chấp nhận mã hiện tại và mã liền trước), nên chỉ ai đang xem cuộc họp mới điểm danh được. Nếu ai đó có mặt nhưng gặp lỗi mạng, admin tick điểm danh thủ công trong **Điểm danh & báo cáo**.

## Chế độ demo
Để trống `js/config.js` là chạy demo: 6 thành viên mẫu, ngày giả lập 30/12/2026, mật khẩu mọi tài khoản là `demo`. Muốn đổi ngày giả lập hoặc tạo lại dữ liệu mẫu thì vào **Khung giờ & xác minh → Công cụ demo**.
