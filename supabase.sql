-- ที่เก็บข้อมูลร่วมกัน เปิดได้เฉพาะอีเมลที่อยู่ในตาราง members
-- ใช้ฐานเดียวกับแอพบ้าน 3D ได้
create table if not exists public.members (email text primary key check (email = lower(email)));
create table if not exists public.docs (
  col text not null check (col in ('defects','checks','plans','loan','pays')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 262144),
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (col, id)
);
alter table public.docs drop constraint if exists docs_col_check;
alter table public.docs add constraint docs_col_check check (col in ('defects','checks','plans','loan','pays'));
create index if not exists docs_updated on public.docs (updated_at);
alter table public.members enable row level security;
alter table public.docs enable row level security;
revoke all on public.members, public.docs from anon, authenticated;
grant select on public.docs to authenticated;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.members m where m.email = lower(auth.jwt() ->> 'email')) $$;

drop policy if exists "members read" on public.docs;
create policy "members read" on public.docs for select to authenticated using ((select public.is_member()));

create or replace function public.doc_set(p_col text, p_id text, p_data jsonb) returns setof public.docs
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'not a member' using errcode = '42501'; end if;
  return query insert into public.docs as d (col, id, data, deleted, updated_at) values (p_col, p_id, p_data, false, clock_timestamp())
    on conflict (col, id) do update set data = excluded.data, deleted = false, updated_at = clock_timestamp() returning d.*;
end $$;

create or replace function public.doc_update(p_col text, p_id text, p_data jsonb) returns setof public.docs
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'not a member' using errcode = '42501'; end if;
  return query update public.docs d set data = d.data || p_data, updated_at = clock_timestamp()
    where d.col = p_col and d.id = p_id and not d.deleted returning d.*;
end $$;

create or replace function public.doc_delete(p_col text, p_id text) returns setof public.docs
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'not a member' using errcode = '42501'; end if;
  return query update public.docs d set deleted = true, updated_at = clock_timestamp()
    where d.col = p_col and d.id = p_id returning d.*;
end $$;

revoke all on function public.is_member(), public.doc_set(text,text,jsonb), public.doc_update(text,text,jsonb), public.doc_delete(text,text) from public, anon;
grant execute on function public.is_member(), public.doc_set(text,text,jsonb), public.doc_update(text,text,jsonb), public.doc_delete(text,text) to authenticated;

-- หลังรันแล้ว: สร้างผู้ใช้ที่ Authentication > Users จากนั้นเพิ่มอีเมลที่ให้เข้าได้ (ตัวพิมพ์เล็ก)
-- insert into public.members (email) values ('you@example.com');
