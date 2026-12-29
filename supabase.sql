-- ที่เก็บข้อมูลของแอพผ่อนบ้าน เปิดได้ด้วยรหัส 6 หลัก
-- ทุกตารางปิดไม่ให้เข้าตรง ต้องผ่านฟังก์ชันด้านล่างเท่านั้น รหัสเก็บแบบ bcrypt ไม่มีตัวจริงในฐานข้อมูลหรือในโค้ด
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.docs (
  col text not null check (col in ('defects','checks','plans','loan','pays')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 262144),
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (col, id)
);
create table if not exists public.app_lock (one boolean primary key default true check (one), hash text not null);
create table if not exists public.app_session (hash text primary key, seen_at timestamptz not null default now());
create table if not exists public.app_try (who text not null, at timestamptz not null default now());
alter table public.docs enable row level security;
alter table public.app_lock enable row level security;
alter table public.app_session enable row level security;
alter table public.app_try enable row level security;
revoke all on public.docs, public.app_lock, public.app_session, public.app_try from anon, authenticated;

create or replace function public.lock_new() returns text
language plpgsql security definer set search_path = '' as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from public.app_session s where s.seen_at < now() - interval '12 hours';
  insert into public.app_session (hash) values (encode(sha256(convert_to(t, 'utf8')), 'hex'));
  return t;
end $$;

create or replace function public.lock_check(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.app_session s set seen_at = now()
    where s.hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex') and s.seen_at > now() - interval '12 hours';
  if not found then raise exception 'locked' using errcode = '28000'; end if;
end $$;

create or replace function public.pin_state() returns text
language sql stable security definer set search_path = '' as
$$ select case when exists (select 1 from public.app_lock) then 'ready' else 'new' end $$;

-- ตั้งรหัสได้ครั้งเดียว ตอนที่ยังไม่มีรหัส
create or replace function public.pin_set(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then raise exception 'bad pin' using errcode = '22023'; end if;
  insert into public.app_lock (hash) values (extensions.crypt(p_pin, extensions.gen_salt('bf', 10))) on conflict do nothing;
  if not found then return jsonb_build_object('state', 'ready'); end if;
  return jsonb_build_object('token', public.lock_new());
end $$;

-- ผิดได้ 5 ครั้งใน 15 นาทีต่อเครือข่าย และรวมทุกที่ไม่เกิน 100 ครั้งต่อวัน
create or replace function public.pin_open(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h text; v_who text; n int; first_at timestamptz;
begin
  perform pg_advisory_xact_lock(7701);
  select l.hash into h from public.app_lock l;
  if h is null then return jsonb_build_object('state', 'new'); end if;
  v_who := encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip', '-'), 'utf8')), 'hex');
  delete from public.app_try t where t.at < now() - interval '1 day';
  if (select count(*) from public.app_try) >= 100 then return jsonb_build_object('wait', 60); end if;
  select count(*), min(t.at) into n, first_at from public.app_try t where t.who = v_who and t.at > now() - interval '15 minutes';
  if n >= 5 then return jsonb_build_object('wait', greatest(1, ceil(extract(epoch from first_at + interval '15 minutes' - now()) / 60))); end if;
  if extensions.crypt(p_pin, h) = h then
    delete from public.app_try t where t.who = v_who;
    return jsonb_build_object('token', public.lock_new());
  end if;
  insert into public.app_try (who) values (v_who);
  if n = 4 then return jsonb_build_object('wait', 15); end if;
  return jsonb_build_object('left', 4 - n);
end $$;

create or replace function public.pin_close(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.app_session s where s.hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex');
  return true;
end $$;

create or replace function public.loan_get(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_check(p_token);
  return (select coalesce(jsonb_agg(jsonb_build_object('col', d.col, 'id', d.id, 'data', d.data)), '[]'::jsonb) from public.docs d where d.col in ('loan','pays') and not d.deleted);
end $$;

create or replace function public.loan_set(p_token text, p_col text, p_id text, p_data jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_check(p_token);
  if p_col is null or p_col not in ('loan','pays') then raise exception 'bad col' using errcode = '22023'; end if;
  insert into public.docs as d (col, id, data) values (p_col, p_id, p_data)
    on conflict (col, id) do update set data = excluded.data, deleted = false, updated_at = clock_timestamp();
  return true;
end $$;

create or replace function public.loan_delete(p_token text, p_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_check(p_token);
  update public.docs d set deleted = true, updated_at = clock_timestamp() where d.col = 'pays' and d.id = p_id;
  return found;
end $$;

revoke all on function public.lock_new(), public.lock_check(text) from public, anon, authenticated;
revoke all on function public.pin_state(), public.pin_set(text), public.pin_open(text), public.pin_close(text), public.loan_get(text), public.loan_set(text,text,text,jsonb), public.loan_delete(text,text) from public, authenticated;
grant execute on function public.pin_state(), public.pin_set(text), public.pin_open(text), public.pin_close(text), public.loan_get(text), public.loan_set(text,text,text,jsonb), public.loan_delete(text,text) to anon;
notify pgrst, 'reload schema';

-- ลืมรหัส: รันบรรทัดล่างนี้ใน SQL Editor แล้วเปิดแอพเพื่อตั้งรหัสใหม่ ข้อมูลการผ่อนยังอยู่
-- delete from public.app_session; delete from public.app_lock;
