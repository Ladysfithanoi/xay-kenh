-- =====================================================================
--  CHƯƠNG TRÌNH XÂY KÊNH · LADYSFIT
--  Chạy toàn bộ file này 1 lần trong Supabase → SQL Editor → Run.
--  Chạy lại nhiều lần cũng không sao (idempotent ở mức có thể).
-- =====================================================================

-- ---------- 1. HỒ SƠ THÀNH VIÊN ----------
create table if not exists public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  username         text unique not null,
  full_name        text not null default '',
  role             text not null default 'member' check (role in ('admin','member')),
  color            text not null default '#f15b5c',
  active           boolean not null default true,
  target_override  int,                 -- chỉ tiêu lượt đăng/ngày riêng (null = theo chặng)
  windows_override jsonb,               -- khung giờ đăng riêng (null = theo cài đặt chung)
  contribution_paid boolean not null default false,
  drive_folder     text,                -- link thư mục Google Drive chứa video đã quay
  created_at       timestamptz not null default now()
);
alter table public.profiles add column if not exists drive_folder text;

-- Tự tạo hồ sơ khi có tài khoản mới (username = phần trước @ của email)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, full_name, role)
  values (
    new.id,
    split_part(new.email, '@', 1),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'role', 'member')
  ) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and active);
$$;

-- ---------- 2. KÊNH CỦA TỪNG NGƯỜI ----------
create table if not exists public.channels (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  platform   text not null check (platform in ('tiktok','youtube','facebook','instagram')),
  handle     text not null,            -- @tenkenh (không phân biệt hoa thường)
  label      text not null default '', -- ví dụ "Kênh 1 – giảm mỡ bụng"
  url        text,
  external_id text,                    -- ID kênh YouTube (UC…) / ID Fanpage — hệ thống tự điền khi quét
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (platform, handle)
);
alter table public.channels add column if not exists external_id text;
alter table public.channels add column if not exists last_synced_at timestamptz;

-- ---------- 3. CẤU HÌNH CHƯƠNG TRÌNH (1 dòng JSON, sửa trong trang admin) ----------
create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------- 4. CHẶNG ----------
create table if not exists public.stages (
  id           uuid primary key default gen_random_uuid(),
  ord          int not null default 1,
  name         text not null,
  emoji        text not null default '🚩',
  start_date   date not null,
  end_date     date not null,
  daily_target int not null default 6,
  goals        jsonb not null default '[]',   -- [{metric, value, label}]
  reward       text not null default '',
  shoot_target int,                          -- số video phải quay/ngày (null = theo cài đặt chung)
  created_at   timestamptz not null default now()
);
alter table public.stages add column if not exists shoot_target int;

-- ---------- 5. LƯỢT ĐĂNG ----------
create table if not exists public.posts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  channel_id      uuid references public.channels(id) on delete set null,
  platform        text not null,
  url             text not null,
  video_key       text not null,              -- platform:id chuẩn hoá, chống nộp trùng
  program_date    date not null,              -- ngày được tính chỉ tiêu (giờ VN)
  submitted_at    timestamptz not null default now(),
  posted_at       timestamptz,                -- giờ đăng thật lấy từ nền tảng (nếu có)
  title           text,
  thumbnail_url   text,
  author          text,
  screenshot_path text,                       -- ảnh chụp bài đăng (bắt buộc với FB/IG nếu không có token)
  views           int not null default 0,
  views_screenshot text,
  views_verified  boolean not null default false,
  status          text not null default 'pending'
                  check (status in ('pending','verified','flagged','rejected','removed')),
  checks          jsonb not null default '{}',
  ai              jsonb,
  on_time         boolean,
  note            text,
  reviewed_by     uuid references public.profiles(id),
  reviewed_at     timestamptz,
  last_checked_at timestamptz,
  source          text not null default 'manual',  -- manual = thành viên nộp · auto = hệ thống tự quét kênh
  unique (video_key)
);
alter table public.posts add column if not exists source text not null default 'manual';
create index if not exists posts_user_date on public.posts (user_id, program_date);

-- Thành viên chỉ nộp được bài ở trạng thái chờ, không tự đặt kết quả xác minh
create or replace function public.posts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() or auth.uid() is null then
    return new; -- admin hoặc service role (edge function) được ghi mọi cột
  end if;
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.status := 'pending';
    new.checks := '{}'; new.ai := null; new.on_time := null;
    new.posted_at := null; new.views_verified := false;
    new.reviewed_by := null; new.reviewed_at := null;
    new.submitted_at := now();
    new.source := 'manual';
    new.program_date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  elsif tg_op = 'UPDATE' then
    -- thành viên chỉ được sửa: ảnh chụp, số view (view phải duyệt lại)
    if new.views is distinct from old.views or new.views_screenshot is distinct from old.views_screenshot then
      new.views_verified := false;
    end if;
    new.user_id := old.user_id; new.status := old.status; new.checks := old.checks; new.ai := old.ai;
    new.on_time := old.on_time; new.posted_at := old.posted_at; new.program_date := old.program_date;
    new.url := old.url; new.video_key := old.video_key; new.platform := old.platform;
    new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at; new.submitted_at := old.submitted_at;
  end if;
  return new;
end $$;

drop trigger if exists posts_guard on public.posts;
create trigger posts_guard before insert or update on public.posts
  for each row execute function public.posts_guard();

-- ---------- 5b. VIDEO ĐÃ QUAY (đếm từ thư mục Google Drive) ----------
create table if not exists public.productions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  date             date not null,                 -- ngày tải lên Drive (giờ VN) = ngày được tính
  file_id          text unique not null,          -- ID file trên Drive (hoặc manual:… khi admin cộng tay)
  name             text,
  mime             text,
  md5              text,                          -- dấu vân tay file: chặn tải lại video cũ
  duration_sec     numeric,
  drive_created_at timestamptz,
  link             text,
  status           text not null default 'counted' check (status in ('counted','duplicate','too_short','rejected')),
  note             text,
  source           text not null default 'drive',
  created_at       timestamptz not null default now()
);
create index if not exists productions_user_date on public.productions (user_id, date);

-- Thành viên tự lưu link thư mục Drive của mình
create or replace function public.set_my_drive_folder(p_url text) returns void
language sql security definer set search_path = public as $$
  update public.profiles set drive_folder = nullif(trim(p_url), '') where id = auth.uid();
$$;

-- ---------- 6. CUỘC HỌP CHECK-IN / CHECK-OUT ----------
create table if not exists public.meetings (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('checkin','checkout')),
  date       date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  opened_at  timestamptz not null default now(),
  closes_at  timestamptz not null default now() + interval '45 minutes',
  secret     text not null default md5(random()::text || clock_timestamp()::text || random()::text),
  code_seconds int not null default 30,
  status     text not null default 'open' check (status in ('open','closed')),
  opened_by  uuid references public.profiles(id)
);

create table if not exists public.attendance (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  at         timestamptz not null default now(),
  report     jsonb not null default '{}',
  primary key (meeting_id, user_id)
);

-- Mã 4 số đổi theo chu kỳ (mặc định 30 giây)
create or replace function public._meeting_code(p_secret text, p_seconds int, p_offset int default 0)
returns text language sql stable as $$
  select lpad((abs(('x' || substr(md5(p_secret || ':' ||
    (floor(extract(epoch from now()) / p_seconds)::bigint + p_offset)::text), 1, 7))::bit(28)::int) % 10000)::text, 4, '0');
$$;

-- Admin lấy mã hiện tại để chiếu lên màn hình
create or replace function public.meeting_code(p_meeting uuid)
returns json language plpgsql security definer set search_path = public as $$
declare m public.meetings;
begin
  if not public.is_admin() then raise exception 'Chỉ admin xem được mã họp'; end if;
  select * into m from public.meetings where id = p_meeting;
  if m.id is null then raise exception 'Không tìm thấy cuộc họp'; end if;
  return json_build_object(
    'code', public._meeting_code(m.secret, m.code_seconds, 0),
    'seconds_left', m.code_seconds - (floor(extract(epoch from now()))::bigint % m.code_seconds)
  );
end $$;

-- Thành viên nhập mã để điểm danh + gửi báo cáo
create or replace function public.meeting_checkin(p_meeting uuid, p_code text, p_report jsonb default '{}')
returns json language plpgsql security definer set search_path = public as $$
declare m public.meetings;
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập'; end if;
  select * into m from public.meetings where id = p_meeting;
  if m.id is null then raise exception 'Không tìm thấy cuộc họp'; end if;
  if m.status <> 'open' or now() > m.closes_at then raise exception 'Cuộc họp đã đóng điểm danh'; end if;
  if trim(p_code) not in (public._meeting_code(m.secret, m.code_seconds, 0),
                          public._meeting_code(m.secret, m.code_seconds, -1)) then
    raise exception 'Mã không đúng hoặc đã hết hạn — nhìn lại màn hình cuộc họp';
  end if;
  insert into public.attendance (meeting_id, user_id, report)
  values (p_meeting, auth.uid(), coalesce(p_report, '{}'))
  on conflict (meeting_id, user_id) do update set report = excluded.report;
  return json_build_object('ok', true, 'at', now());
end $$;


-- ---------- 6b. THÔNG BÁO ĐẨY (điện thoại / máy tính) ----------
create table if not exists public.push_subs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  endpoint   text unique not null,
  p256dh     text not null,
  auth       text not null,
  ua         text,
  created_at timestamptz not null default now()
);
-- Khoá VAPID + nhật ký chống gửi trùng: chỉ edge function (service role) đọc được
create table if not exists public.app_secrets (key text primary key, value jsonb not null, created_at timestamptz default now());
create table if not exists public.notify_log (key text primary key, at timestamptz not null default now());

-- ---------- 7. QUYỀN TRUY CẬP (RLS) ----------
alter table public.profiles   enable row level security;
alter table public.channels   enable row level security;
alter table public.settings   enable row level security;
alter table public.stages     enable row level security;
alter table public.posts      enable row level security;
alter table public.meetings   enable row level security;
alter table public.attendance enable row level security;
alter table public.push_subs  enable row level security;
alter table public.productions enable row level security;
alter table public.app_secrets enable row level security;  -- không có policy = chỉ service role
alter table public.notify_log  enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
           and tablename in ('profiles','channels','settings','stages','posts','meetings','attendance','push_subs','productions') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- Mọi người đã đăng nhập đều xem được (để có bảng xếp hạng minh bạch)
create policy read_all on public.profiles   for select to authenticated using (true);
create policy read_all on public.channels   for select to authenticated using (true);
create policy read_all on public.settings   for select to authenticated using (true);
create policy read_all on public.stages     for select to authenticated using (true);
create policy read_all on public.posts      for select to authenticated using (true);
create policy read_all on public.meetings   for select to authenticated using (true);
create policy read_all on public.attendance for select to authenticated using (true);
create policy read_all on public.productions for select to authenticated using (true);

-- Admin toàn quyền
create policy admin_all on public.profiles   for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.channels   for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.settings   for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.stages     for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.posts      for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.meetings   for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.attendance for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.productions for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Thành viên: tự quản lý kênh của mình, nộp/sửa view bài của mình, xoá bài đang chờ
create policy own_channels on public.channels for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_insert on public.posts for insert to authenticated with check (user_id = auth.uid());
create policy own_update on public.posts for update to authenticated using (user_id = auth.uid());
create policy own_delete on public.posts for delete to authenticated using (user_id = auth.uid() and status = 'pending');
create policy admin_all on public.push_subs for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy own_push on public.push_subs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Ẩn cột secret của cuộc họp với thành viên
revoke select on public.meetings from authenticated, anon;
grant select (id, kind, date, opened_at, closes_at, code_seconds, status, opened_by) on public.meetings to authenticated;

-- ---------- 8. KHO ẢNH CHỤP ----------
insert into storage.buckets (id, name, public) values ('screenshots', 'screenshots', false)
  on conflict (id) do nothing;

drop policy if exists "ss_upload_own" on storage.objects;
drop policy if exists "ss_read" on storage.objects;
create policy "ss_upload_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ss_read" on storage.objects for select to authenticated
  using (bucket_id = 'screenshots' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- =====================================================================
--  SAU KHI CHẠY XONG:
--  1) Authentication → Users → Add user:
--       email: admin@xaykenh.ladysfit.vn   (phần trước @ = tên đăng nhập)
--       password: (tự đặt)   · tick "Auto Confirm User"
--  2) Chạy lệnh dưới để cấp quyền admin:
--       update public.profiles set role = 'admin', full_name = 'Trung' where username = 'admin';
--  3) Bật lịch tự động (quét kênh mỗi giờ + tự mở họp & gửi thông báo mỗi phút): chạy supabase/cron.sql (xem README).
-- =====================================================================
