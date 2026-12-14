-- =====================================================================
--  LỊCH TỰ ĐỘNG
--  1) Database → Extensions: bật "pg_cron" và "pg_net"
--  2) Thay 3 chỗ <...> (ở CẢ HAI lịch bên dưới) rồi chạy trong SQL Editor
--     <PROJECT_REF>  : mã project (trong URL https://<PROJECT_REF>.supabase.co)
--     <ANON_KEY>     : Project Settings → API → anon public
--     <CRON_SECRET>  : chuỗi bí mật bạn tự đặt, trùng với secret CRON_SECRET của function
-- =====================================================================

-- (A) MỖI GIỜ: tự quét kênh YouTube + Fanpage (thêm video mới, cập nhật view)
--     và quét lại bài đã duyệt (bắt video đăng xong rồi xoá/ẩn)
select cron.schedule(
  'xaykenh-hourly',
  '5 * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/verify-post',
    headers := '{"Content-Type":"application/json","Authorization":"Bearer <ANON_KEY>","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
    body := '{"mode":"cron"}'::jsonb
  );
  $$
);

-- (B) MỖI PHÚT: đến giờ họp đã đặt trong admin → tự mở họp + gửi thông báo đẩy cho cả đội
select cron.schedule(
  'xaykenh-meeting-tick',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/notify',
    headers := '{"Content-Type":"application/json","Authorization":"Bearer <ANON_KEY>","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
    body := '{"mode":"tick"}'::jsonb
  );
  $$
);

-- Tắt lịch: select cron.unschedule('xaykenh-hourly'); select cron.unschedule('xaykenh-meeting-tick');
