-- 길드 랭크 티켓팅 v2
-- 기존 v1 테이블이 있는 경우 slot_number를 추가하고 기존 예약에 순번을 배정합니다.

create extension if not exists pgcrypto;

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  booking_date date not null,
  nickname text not null,
  created_at timestamptz not null default now()
);

alter table public.reservations add column if not exists slot_number integer;

-- 기존 예약이 있다면 생성 순서대로 1~12번을 배정합니다.
with numbered as (
  select id, row_number() over (
    partition by booking_date order by created_at, id
  ) as rn
  from public.reservations
  where slot_number is null
)
update public.reservations r
set slot_number = numbered.rn
from numbered
where r.id = numbered.id;

alter table public.reservations alter column slot_number set not null;
alter table public.reservations add constraint reservations_slot_range
  check (slot_number between 1 and 12);

create unique index if not exists reservations_date_slot_unique
  on public.reservations (booking_date, slot_number);

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.reservations enable row level security;
alter table public.admin_users enable row level security;

-- 관리자 여부는 클라이언트가 조작할 수 없는 auth.uid()로 판정합니다.
create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a where a.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_current_user_admin() from public;
grant execute on function public.is_current_user_admin() to authenticated;

drop policy if exists "public can read reservations" on public.reservations;
create policy "public can read reservations"
on public.reservations for select
to anon, authenticated
using (true);

drop policy if exists "admins can insert reservations" on public.reservations;
create policy "admins can insert reservations"
on public.reservations for insert
to authenticated
with check ((select public.is_current_user_admin()));

drop policy if exists "admins can update reservations" on public.reservations;
create policy "admins can update reservations"
on public.reservations for update
to authenticated
using ((select public.is_current_user_admin()))
with check ((select public.is_current_user_admin()));

drop policy if exists "admins can delete reservations" on public.reservations;
create policy "admins can delete reservations"
on public.reservations for delete
to authenticated
using ((select public.is_current_user_admin()));

-- admin_users는 브라우저에서 조회/변경할 수 없습니다.
revoke all on table public.admin_users from anon, authenticated;
grant select on table public.reservations to anon, authenticated;
grant insert, update, delete on table public.reservations to authenticated;

-- 공개 예약은 이 함수만 통과합니다. 날짜/오픈 시각/빈 자리 여부를 DB에서 검증합니다.
create or replace function public.book_rank_slot(
  p_booking_date date,
  p_nickname text,
  p_slot_number integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp;
  v_today date;
begin
  v_now := timezone('Asia/Seoul', now());
  v_today := v_now::date;

  if v_now::time < time '22:00' then
    raise exception '예약은 매일 오후 10시에 열립니다.';
  end if;
  if p_booking_date <> v_today + 1 then
    raise exception '예약 날짜가 올바르지 않습니다. 새로고침 후 다시 시도하세요.';
  end if;
  if p_slot_number < 1 or p_slot_number > 12 then
    raise exception '순번은 1번부터 12번까지 선택할 수 있습니다.';
  end if;
  if p_nickname is null or length(btrim(p_nickname)) = 0 or length(btrim(p_nickname)) > 24 then
    raise exception '닉네임은 1~24자로 입력하세요.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_booking_date::text));

  insert into public.reservations (booking_date, nickname, slot_number)
  values (p_booking_date, btrim(p_nickname), p_slot_number);
exception
  when unique_violation then
    raise exception '이미 예약된 순번입니다. 다른 번호를 선택하세요.';
end;
$$;

revoke all on function public.book_rank_slot(date, text, integer) from public;
grant execute on function public.book_rank_slot(date, text, integer) to anon, authenticated;

-- 관리자 계정 등록 방법은 README.md를 확인하세요.