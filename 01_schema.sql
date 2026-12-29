-- School Management System (multi-school) for Supabase.
-- Paste this whole file into Supabase > SQL Editor > New query, and press Run.
-- Every school's records carry school_id, and Row Level Security only returns
-- the signed-in user's own school (and, for a teacher, their own class).

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100),
  motto text default '', address text default '', phone text default '', email text default '',
  head_name text default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Platform admins can add schools and invite heads. They get no school records.
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  year int not null check (year between 2000 and 2100),
  grade text not null check (grade in ('Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7')),
  letter text not null check (letter in ('A','B','C','D','E','F','G','H','I','J')),
  teacher_name text default '', teacher_email text default '',
  unique (school_id, year, grade, letter)
);

-- One school per person: a head (whole school) or a teacher (one class).
create table if not exists public.memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  role text not null check (role in ('head','teacher')),
  class_id uuid references public.classes(id) on delete set null,
  name text default '', email text default ''
);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  school_id uuid not null references public.schools(id) on delete cascade,
  role text not null check (role in ('head','teacher')),
  class_id uuid references public.classes(id) on delete cascade,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (role = 'head' or class_id is not null)
);
create index if not exists invitations_email on public.invitations (lower(email));

create table if not exists public.pupils (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id text not null,
  name text not null check (length(name) between 1 and 80),
  gender text default '', dob date, parent text default '', phone text default '',
  status text not null default 'enrolled',
  unique (school_id, student_id)
);
create index if not exists pupils_class on public.pupils (class_id);

create table if not exists public.marks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  pupil_id uuid not null references public.pupils(id) on delete cascade,
  term int not null check (term between 1 and 3),
  english numeric check (english between 0 and 100),
  mathematics numeric check (mathematics between 0 and 100),
  shona numeric check (shona between 0 and 100),
  scitech numeric check (scitech between 0 and 100),
  socialsci numeric check (socialsci between 0 and 100),
  pearts numeric check (pearts between 0 and 100),
  updated_at timestamptz not null default now(),
  unique (pupil_id, term)
);
create index if not exists marks_class on public.marks (class_id);

-- ---------- who am I (security definer so policies don't recurse) ----------
create or replace function public.my_school() returns uuid language sql stable security definer set search_path = public as
$$ select school_id from memberships where user_id = auth.uid() $$;
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as
$$ select role from memberships where user_id = auth.uid() $$;
create or replace function public.my_class() returns uuid language sql stable security definer set search_path = public as
$$ select class_id from memberships where user_id = auth.uid() $$;
create or replace function public.is_platform_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from platform_admins where user_id = auth.uid()) $$;
-- may the caller see/edit this class?
create or replace function public.can_class(c uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from memberships m join classes k on k.id = c
                  where m.user_id = auth.uid() and m.school_id = k.school_id
                    and (m.role = 'head' or m.class_id = c)) $$;

-- keep school_id consistent with the class, and stop Grade 7 Term 3 marks
create or replace function public.fill_school_from_class() returns trigger language plpgsql security definer set search_path = public as $$
declare g text;
begin
  select school_id, grade into new.school_id, g from classes where id = new.class_id;
  if new.school_id is null then raise exception 'class not found'; end if;
  if tg_table_name = 'marks' then
    if g = 'Grade 7' and new.term = 3 then raise exception 'Grade 7 Term 3 is final examinations and is not recorded'; end if;
    if not exists (select 1 from pupils where id = new.pupil_id and class_id = new.class_id) then raise exception 'pupil is not in this class'; end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists pupils_fill on public.pupils;
create trigger pupils_fill before insert or update on public.pupils for each row execute function public.fill_school_from_class();
drop trigger if exists marks_fill on public.marks;
create trigger marks_fill before insert or update on public.marks for each row execute function public.fill_school_from_class();

-- ---------- Row Level Security ----------
alter table public.schools enable row level security;
alter table public.platform_admins enable row level security;
alter table public.classes enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.pupils enable row level security;
alter table public.marks enable row level security;

revoke all on public.schools, public.platform_admins, public.classes, public.memberships, public.invitations, public.pupils, public.marks from anon;
grant select, insert, update, delete on public.schools, public.classes, public.invitations, public.pupils, public.marks to authenticated;
grant select on public.memberships, public.platform_admins to authenticated;

drop policy if exists schools_read on public.schools;
create policy schools_read on public.schools for select to authenticated using (id = my_school() or is_platform_admin());
drop policy if exists schools_add on public.schools;
create policy schools_add on public.schools for insert to authenticated with check (is_platform_admin());
drop policy if exists schools_edit on public.schools;
create policy schools_edit on public.schools for update to authenticated using (id = my_school() and my_role() = 'head') with check (id = my_school());

drop policy if exists admins_self on public.platform_admins;
create policy admins_self on public.platform_admins for select to authenticated using (user_id = auth.uid());

drop policy if exists members_read on public.memberships;
create policy members_read on public.memberships for select to authenticated
  using (user_id = auth.uid() or (school_id = my_school() and my_role() = 'head'));

drop policy if exists inv_read on public.invitations;
create policy inv_read on public.invitations for select to authenticated
  using ((is_platform_admin() and role = 'head') or (school_id = my_school() and my_role() = 'head'));
drop policy if exists inv_add on public.invitations;
create policy inv_add on public.invitations for insert to authenticated
  with check ((is_platform_admin() and role = 'head' and class_id is null)
           or (school_id = my_school() and my_role() = 'head' and role = 'teacher'
               and exists (select 1 from classes k where k.id = class_id and k.school_id = my_school())));
drop policy if exists inv_del on public.invitations;
create policy inv_del on public.invitations for delete to authenticated
  using ((is_platform_admin() and role = 'head') or (school_id = my_school() and my_role() = 'head'));

drop policy if exists classes_read on public.classes;
create policy classes_read on public.classes for select to authenticated using (school_id = my_school() and can_class(id));
drop policy if exists classes_head on public.classes;
create policy classes_head on public.classes for all to authenticated
  using (school_id = my_school() and my_role() = 'head') with check (school_id = my_school() and my_role() = 'head');

drop policy if exists pupils_read on public.pupils;
create policy pupils_read on public.pupils for select to authenticated using (school_id = my_school() and can_class(class_id));
drop policy if exists pupils_add on public.pupils;
create policy pupils_add on public.pupils for insert to authenticated with check (can_class(class_id));
drop policy if exists pupils_edit on public.pupils;
create policy pupils_edit on public.pupils for update to authenticated using (school_id = my_school() and can_class(class_id)) with check (can_class(class_id));
drop policy if exists pupils_del on public.pupils;
create policy pupils_del on public.pupils for delete to authenticated using (school_id = my_school() and my_role() = 'head');

drop policy if exists marks_read on public.marks;
create policy marks_read on public.marks for select to authenticated using (school_id = my_school() and can_class(class_id));
drop policy if exists marks_add on public.marks;
create policy marks_add on public.marks for insert to authenticated with check (can_class(class_id));
drop policy if exists marks_edit on public.marks;
create policy marks_edit on public.marks for update to authenticated using (school_id = my_school() and can_class(class_id)) with check (can_class(class_id));
drop policy if exists marks_del on public.marks;
create policy marks_del on public.marks for delete to authenticated using (school_id = my_school() and can_class(class_id));

-- ---------- functions the screens call ----------
-- After signing in: turn an invitation for my (confirmed) email into my membership.
create or replace function public.claim_invitation() returns text language plpgsql security definer set search_path = public as $$
declare e text; conf timestamptz; inv invitations;
begin
  select email, email_confirmed_at into e, conf from auth.users where id = auth.uid();
  if e is null then return 'not_signed_in'; end if;
  if conf is null then return 'email_not_confirmed'; end if;
  select * into inv from invitations where lower(email) = lower(e) and accepted_at is null order by created_at desc limit 1;
  if inv.id is null then return 'no_invitation'; end if;
  insert into memberships (user_id, school_id, role, class_id, email)
    values (auth.uid(), inv.school_id, inv.role, inv.class_id, e)
    on conflict (user_id) do update set school_id = excluded.school_id, role = excluded.role, class_id = excluded.class_id, email = excluded.email;
  update invitations set accepted_at = now() where id = inv.id;
  return 'joined';
end $$;

-- What the header needs: my role, my school (only mine), my class.
create or replace function public.whoami() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'platform_admin', exists (select 1 from platform_admins where user_id = auth.uid()),
    'role', m.role, 'school', to_json(s), 'class', to_json(k))
  from (select 1) x
  left join memberships m on m.user_id = auth.uid()
  left join schools s on s.id = m.school_id
  left join classes k on k.id = m.class_id
$$;

-- Platform admin list: names and contact details only, never pupils or marks.
create or replace function public.admin_schools() returns table (id uuid, name text, address text, head_name text, is_demo boolean, heads_joined bigint)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.address, s.head_name, s.is_demo,
         (select count(*) from memberships m where m.school_id = s.id and m.role = 'head')
  from schools s where is_platform_admin() order by s.name
$$;

-- Results with positions. Positions in the grade are worked out over the whole grade,
-- but only rows for classes the caller may see are returned.
create or replace function public.get_results(p_year int, p_grade text, p_letter text)
returns table (pupil_id uuid, name text, student_id text, letter text, class_id uuid, term int,
  english numeric, mathematics numeric, shona numeric, scitech numeric, socialsci numeric, pearts numeric,
  average numeric, total_units int, class_rank bigint, class_of bigint, grade_rank bigint, grade_of bigint)
language sql stable security definer set search_path = public as $$
  with base as (
    select p.id pupil_id, p.name, p.student_id, k.letter, k.id class_id, m.term,
           m.english, m.mathematics, m.shona, m.scitech, m.socialsci, m.pearts,
           array_remove(array[m.english, m.mathematics, m.shona, m.scitech, m.socialsci, m.pearts], null) v
    from marks m join pupils p on p.id = m.pupil_id join classes k on k.id = m.class_id
    where k.school_id = my_school() and k.year = p_year and k.grade = p_grade
      and not (k.grade = 'Grade 7' and m.term = 3)
  ), calc as (
    select b.*, round((select avg(x) from unnest(b.v) x), 1) average,
      case when cardinality(b.v) = 6 then (select sum(case when x >= 85 then 1 when x >= 77 then 2 when x >= 70 then 3 when x >= 60 then 4
           when x >= 50 then 5 when x >= 40 then 6 when x >= 30 then 7 when x >= 20 then 8 else 9 end)::int from unnest(b.v) x) end total_units
    from base b where cardinality(b.v) > 0
  ), ranked as (
    select c.*, rank() over (partition by c.class_id, c.term order by c.average desc) class_rank,
      count(*) over (partition by c.class_id, c.term) class_of,
      rank() over (partition by c.term order by c.average desc) grade_rank,
      count(*) over (partition by c.term) grade_of
    from calc c
  )
  select pupil_id, name, student_id, letter, class_id, term, english, mathematics, shona, scitech, socialsci, pearts,
         average, total_units, class_rank, class_of, grade_rank, grade_of
  from ranked r
  where can_class(r.class_id) and (p_letter = 'All' or r.letter = p_letter)
  order by term, average desc
$$;

-- Next student ID for a school and year, e.g. 2026-0007
create or replace function public.next_student_id(p_year int) returns text language sql stable security definer set search_path = public as $$
  select p_year || '-' || lpad((coalesce(max(nullif(split_part(student_id, '-', 2), '')::int), 0) + 1)::text, 4, '0')
  from pupils where school_id = my_school() and student_id like p_year || '-%'
$$;

-- Three made-up demo schools (platform admin only). Writes data; never reads it back.
create or replace function public.seed_demo() returns text language plpgsql security definer set search_path = public as $$
declare
  first text[] := array['Tendai','Rudo','Tatenda','Nyasha','Farai','Chipo','Kuda','Tariro','Takudzwa','Ruvimbo','Tinashe','Vimbai','Anesu','Kudzai','Simba','Rumbi','Tapiwa','Nokutenda','Panashe','Shamiso'];
  last text[] := array['Moyo','Ncube','Dube','Sibanda','Mpofu','Chikwanha','Mutasa','Gumbo','Banda','Phiri','Zhou','Mlambo','Chari','Nyathi','Marufu'];
  sch record; s uuid; c uuid; p uuid; n int; i int; t int; base numeric;
begin
  if not is_platform_admin() then raise exception 'platform admin only'; end if;
  if exists (select 1 from schools where is_demo) then return 'demo_exists'; end if;
  perform setseed(0.42);
  for sch in select * from (values ('Sunrise Primary (demo)', 'Grade 5:A,Grade 5:B'), ('Hillview Primary (demo)', 'Grade 5:A,Grade 6:A'), ('Riverside Primary (demo)', 'Grade 4:A,Grade 7:A')) v(nm, cls) loop
    insert into schools (name, motto, address, is_demo) values (sch.nm, 'Learning together', '1 Demo Road (made up)', true) returning id into s;
    n := 0;
    for i in 1..array_length(string_to_array(sch.cls, ','), 1) loop
      insert into classes (school_id, year, grade, letter) values (s, 2026, split_part((string_to_array(sch.cls, ','))[i], ':', 1), split_part((string_to_array(sch.cls, ','))[i], ':', 2)) returning id into c;
      for t in 1..15 loop
        n := n + 1;
        insert into pupils (school_id, class_id, student_id, name, gender, parent)
          values (s, c, '2026-' || lpad(n::text, 4, '0'), first[1 + floor(random() * 20)::int] || ' ' || last[1 + floor(random() * 15)::int],
                  case when random() > 0.5 then 'Female' else 'Male' end, 'Parent of pupil ' || n) returning id into p;
        base := 35 + random() * 55;
        insert into marks (school_id, class_id, pupil_id, term, english, mathematics, shona, scitech, socialsci, pearts)
          select s, c, p, tm, least(100, greatest(0, round(base + (random() - 0.5) * 30 + (tm - 1) * 3))), least(100, greatest(0, round(base + (random() - 0.5) * 30 + (tm - 1) * 3))),
                 least(100, greatest(0, round(base + (random() - 0.5) * 30 + (tm - 1) * 3))), least(100, greatest(0, round(base + (random() - 0.5) * 30 + (tm - 1) * 3))),
                 least(100, greatest(0, round(base + (random() - 0.5) * 30 + (tm - 1) * 3))), least(100, greatest(0, round(base + (random() - 0.5) * 30 + (tm - 1) * 3)))
          from generate_series(1, 2) tm;
      end loop;
    end loop;
  end loop;
  return 'created';
end $$;

revoke execute on function public.claim_invitation(), public.whoami(), public.admin_schools(), public.get_results(int, text, text), public.next_student_id(int), public.seed_demo() from public, anon;
grant execute on function public.claim_invitation(), public.whoami(), public.admin_schools(), public.get_results(int, text, text), public.next_student_id(int), public.seed_demo() to authenticated;
grant execute on function public.my_school(), public.my_role(), public.my_class(), public.is_platform_admin(), public.can_class(uuid) to authenticated;
