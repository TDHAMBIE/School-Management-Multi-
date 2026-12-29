\set ON_ERROR_STOP 0
\pset footer off
-- users (made up)
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','admin@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a1','head.sunrise@test.local',now()),
 ('00000000-0000-0000-0000-0000000000a2','teacher.sunrise5a@test.local',now()),
 ('00000000-0000-0000-0000-0000000000b1','head.hillview@test.local',now()),
 ('00000000-0000-0000-0000-0000000000c1','nobody@test.local',now()),
 ('00000000-0000-0000-0000-0000000000d1','fake.head.sunrise@test.local',null);
insert into public.platform_admins values ('00000000-0000-0000-0000-00000000000a');

create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
set role authenticated;

\echo '== ADMIN seeds demo, invites heads, then tries to read school data'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.seed_demo() as seed;
select name, heads_joined from public.admin_schools();
insert into public.invitations (email, school_id, role) select 'head.sunrise@test.local', id, 'head' from public.schools where name like 'Sunrise%';
insert into public.invitations (email, school_id, role) select 'head.hillview@test.local', id, 'head' from public.schools where name like 'Hillview%';
insert into public.invitations (email, school_id, role) select 'fake.head.sunrise@test.local', id, 'head' from public.schools where name like 'Sunrise%';
select 'admin pupils visible' t, count(*) from public.pupils;
select 'admin marks visible' t, count(*) from public.marks;
select 'admin classes visible' t, count(*) from public.classes;
select 'admin results rows' t, count(*) from public.get_results(2026,'Grade 5','All');
\echo '-- admin tries to invite a TEACHER (should fail):'
insert into public.invitations (email, school_id, role, class_id) select 'x@test.local', school_id, 'teacher', id from public.classes limit 1;

\echo '== HEAD SUNRISE joins'
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.claim_invitation() as claim;
select (public.whoami())->'school'->>'name' as my_school;
select 'schools visible' t, string_agg(name, ', ') from public.schools;
select 'pupils visible' t, count(*) from public.pupils;
select 'results 5A+5B rows (2 terms x 30)' t, count(*) from public.get_results(2026,'Grade 5','All');
select 'Hillview pupils reachable via results?' t, count(*) from public.get_results(2026,'Grade 6','All');
\echo '-- head invites teacher for 5A'
insert into public.invitations (email, school_id, role, class_id) select 'teacher.sunrise5a@test.local', school_id, 'teacher', id from public.classes where grade='Grade 5' and letter='A';
\echo '-- head tries to invite teacher into a Hillview class (should fail, row not visible / check fails):'
reset role; select set_config('t.hillview_class', (select k.id::text from public.classes k join public.schools s on s.id=k.school_id where s.name like 'Hillview%' limit 1), false); set role authenticated;
insert into public.invitations (email, school_id, role, class_id) values ('spy@test.local', (select school_id from public.classes where false), 'teacher', current_setting('t.hillview_class')::uuid);
\echo '-- head tries to edit Hillview school name (0 rows should change):'
reset role; select set_config('t.hillview', (select id::text from public.schools where name like 'Hillview%'), false); set role authenticated;
update public.schools set name='hacked' where id = current_setting('t.hillview')::uuid;
\echo '-- head tries to insert a pupil into a Hillview class (should fail):'
insert into public.pupils (school_id, class_id, student_id, name) values (current_setting('t.hillview')::uuid, current_setting('t.hillview_class')::uuid, '2026-9999', 'Spy Pupil');

\echo '== TEACHER SUNRISE 5A joins'
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.claim_invitation() as claim;
select (public.whoami())->>'role' as role, (public.whoami())->'class'->>'letter' as letter;
select 'classes visible' t, string_agg(grade||letter, ', ') from public.classes;
select 'pupils visible (15 expected)' t, count(*) from public.pupils;
select 'results rows (5A only, 30 expected)' t, count(*), string_agg(distinct letter, ',') from public.get_results(2026,'Grade 5','All');
select 'grade positions still out of 30' t, max(grade_of) from public.get_results(2026,'Grade 5','A');
\echo '-- teacher saves a mark for own pupil (ok):'
update public.marks set english = 81 where pupil_id = (select id from public.pupils limit 1) and term = 2;
\echo '-- teacher tries to write marks for 5B (should fail / 0 rows):'
reset role; select set_config('t.p5b', (select p.id::text from public.pupils p join public.classes k on k.id=p.class_id join public.schools s on s.id=k.school_id where s.name like 'Sunrise%' and k.letter='B' limit 1), false);
select set_config('t.c5b', (select k.id::text from public.classes k join public.schools s on s.id=k.school_id where s.name like 'Sunrise%' and k.letter='B'), false); set role authenticated;
update public.marks set english = 99 where pupil_id = current_setting('t.p5b')::uuid;
insert into public.marks (school_id, class_id, pupil_id, term, english) values (null, current_setting('t.c5b')::uuid, current_setting('t.p5b')::uuid, 3, 99);
\echo '-- teacher tries to see memberships of others:'
select 'memberships visible' t, count(*) from public.memberships;

\echo '== HEAD HILLVIEW joins'
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.claim_invitation() as claim;
select 'schools visible' t, string_agg(name, ', ') from public.schools;
select 'pupils visible' t, count(*) from public.pupils;
select 'Grade 5 results: rows from Sunrise classes' t, count(*) from public.get_results(2026,'Grade 5','All') r where r.class_id::text in (current_setting('t.c5b'));
select 'Grade 5 results: own Hillview rows' t, count(*) from public.get_results(2026,'Grade 5','All');

\echo '== UNCONFIRMED email tries to claim a head invite'
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.claim_invitation() as claim;
select 'pupils visible' t, count(*) from public.pupils;

\echo '== SIGNED-IN USER WITH NO INVITE'
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.claim_invitation() as claim;
select 'schools' t, count(*) from public.schools; select 'pupils' t, count(*) from public.pupils; select 'admin_schools' t, count(*) from public.admin_schools();

\echo '== ANON (not signed in)'
reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
select count(*) from public.pupils;
reset role;
\echo '== check: Hillview name unchanged, 5B mark unchanged'
select name from public.schools where id = current_setting('t.hillview')::uuid;
select english from public.marks where pupil_id = current_setting('t.p5b')::uuid and term=1;
