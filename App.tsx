import { useEffect, useMemo, useState } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';

declare global { interface Window { SMS_CONFIG?: { supabaseUrl: string; supabaseAnonKey: string } } }
const CFG = window.SMS_CONFIG;
const configured = !!CFG && /^https:\/\/.+\.supabase\.co/.test(CFG.supabaseUrl) && !/PASTE/.test(CFG.supabaseAnonKey);
const sb = configured ? createClient(CFG!.supabaseUrl, CFG!.supabaseAnonKey) : null!;

// ---------- shared ----------
const SUBJECTS: Array<[string, string]> = [
  ['english', 'English'], ['mathematics', 'Mathematics'], ['shona', 'Shona'],
  ['scitech', 'Science & Technology'], ['socialsci', 'Social Science'], ['pearts', 'PE & Arts'],
];
const GRADES = ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const PASS = 50;
const THIS_YEAR = 2026;
const unitOf = (s: number) => (s >= 85 ? 1 : s >= 77 ? 2 : s >= 70 ? 3 : s >= 60 ? 4 : s >= 50 ? 5 : s >= 40 ? 6 : s >= 30 ? 7 : s >= 20 ? 8 : 9);

type School = { id: string; name: string; motto?: string; address?: string; phone?: string; email?: string; head_name?: string };
type ClassRec = { id: string; school_id: string; year: number; grade: string; letter: string; teacher_name?: string | null; teacher_email?: string | null };
type Me = { platform_admin: boolean; role: 'head' | 'teacher' | null; school: School | null; class: ClassRec | null; email: string };
type Pupil = { id: string; student_id: string; name: string; class_id: string; gender?: string; parent?: string; phone?: string; classes?: { grade: string; letter: string; year: number } };
type Row = { pupil_id: string; name: string; student_id: string; letter: string; class_id: string; term: number; average: number | null; total_units: number | null; class_rank?: number; class_of?: number; grade_rank?: number; grade_of?: number; grade: string; scores: Record<string, number | null>; units: Record<string, number | null> };
type Sel = { year: number; grade: string; letter: string; term: string };

const errText = (e: unknown) => {
  const m = (e as { message?: string })?.message || String(e);
  if (/row-level security/i.test(m)) return 'You are not allowed to do that for this school or class.';
  if (/duplicate key.*pupils/i.test(m)) return 'That student ID is already used.';
  if (/duplicate key.*classes/i.test(m)) return 'That class already exists.';
  if (/Grade 7 Term 3/i.test(m)) return 'Grade 7 Term 3 is final examinations and is not recorded here.';
  if (/check constraint.*(english|mathematics|shona|scitech|socialsci|pearts)/i.test(m)) return 'Marks must be between 0 and 100.';
  if (/Invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email first: open the link we emailed you.';
  return m;
};
const unitClass = (u: number | null) => (u == null ? '' : u === 1 ? 'u1' : '');
const ord = (n?: number) => (n == null ? '—' : n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'));
const must = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };

function Msg({ text, bad }: { text: string; bad?: boolean }) {
  if (!text) return null;
  return <p className={'msg ' + (bad ? 'bad' : 'ok')}>{text}</p>;
}

// ---------- app ----------
export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [note, setNote] = useState('');
  const [theme, setTheme] = useState<string>(() => { try { return localStorage.getItem('sms-theme') || 'dark'; } catch { return 'dark'; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('sms-theme', theme); } catch { /* ignore */ } }, [theme]);

  const loadMe = async (s: Session) => {
    const claim = must(await sb.rpc('claim_invitation')) as string;
    if (claim === 'joined') setNote('Welcome: you have joined your school.');
    const w = must(await sb.rpc('whoami')) as Omit<Me, 'email'>;
    setMe({ ...w, email: s.user.email || '' });
  };
  useEffect(() => {
    if (!configured) { setReady(true); return; }
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  useEffect(() => { setMe(null); if (session) loadMe(session).catch((e) => setNote(errText(e))); }, [session?.user.id]);

  const header = (
    <header className="top">
      <div className="brand">
        <span className="kicker">School Management System</span>
        {me?.school && <span className="school-name" data-testid="school-name">{me.school.name}</span>}
        {me?.platform_admin && !me.school && <span className="school-name">Platform admin</span>}
      </div>
      <div className="top-actions">
        <div className="theme" role="group" aria-label="Theme">
          <button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>Dark</button>
          <button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>White</button>
        </div>
        {session && <button type="button" className="btn ghost" onClick={() => sb.auth.signOut()}>Sign out</button>}
      </div>
    </header>
  );
  if (!configured) return <div className="app">{header}<main className="card signin"><h2>Almost ready</h2><p className="muted">Open <b>config.js</b> and paste your Supabase Project URL and publishable (anon) key, then reload this page.</p></main></div>;
  if (!ready) return <div className="app">{header}<p className="center muted">Loading…</p></div>;
  if (!session) return <div className="app">{header}<SignIn /></div>;
  return (
    <div className="app">{header}
      <Msg text={note} />
      {!me ? <p className="center muted">Loading your account…</p>
        : me.platform_admin && !me.role ? <Platform />
        : me.role && me.school ? <SchoolHome me={me} onSchool={() => loadMe(session)} />
        : <main className="card center"><h2>No school yet</h2><p className="muted">Your account is not linked to a school. Ask your head teacher (or the platform admin) to invite <b>{me.email}</b>, then sign in again.</p></main>}
    </div>
  );
}

function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  const go = async (ev: React.FormEvent) => {
    ev.preventDefault(); setMsg('');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || pw.length < 8) { setBad(true); setMsg('Type your email and a password of at least 8 characters.'); return; }
    if (mode === 'in') { const { error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) { setBad(true); setMsg(errText(error)); } return; }
    const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.href.split('#')[0] } });
    if (error) { setBad(true); setMsg(errText(error)); return; }
    setBad(false); setMsg(data.session ? 'Account created.' : 'Account created. Open the confirmation link we emailed to ' + email + ', then sign in.');
  };
  return (
    <main className="signin card">
      <h1>{mode === 'in' ? 'Sign in' : 'Create your account'}</h1>
      <p className="muted">Head teachers and teachers see only their own school. Use the email address your school invited.</p>
      <form className="form col" onSubmit={go}>
        <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></label>
        <label>Password<input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button className="btn" type="submit">{mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button type="button" className="btn ghost" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(''); }}>{mode === 'in' ? 'First time? Create an account' : 'I already have an account'}</button>
      <Msg text={msg} bad={bad} />
    </main>
  );
}

// ---------- platform admin ----------
function Platform() {
  const [schools, setSchools] = useState<Array<{ id: string; name: string; address: string; head_name: string; is_demo: boolean; heads_joined: number }>>([]);
  const [invites, setInvites] = useState<Array<{ id: string; email: string; school_id: string; accepted_at: string | null }>>([]);
  const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  const [name, setName] = useState(''); const [address, setAddress] = useState('');
  const [inv, setInv] = useState({ school_id: '', email: '' });
  const say = (t: string, b = false) => { setMsg(t); setBad(b); };
  const load = async () => {
    setSchools(must(await sb.rpc('admin_schools')) as typeof schools);
    setInvites(must(await sb.from('invitations').select('id,email,school_id,accepted_at').eq('role', 'head').order('created_at', { ascending: false })) as typeof invites);
  };
  useEffect(() => { load().catch((e) => say(errText(e), true)); }, []);
  const schoolName = (id: string) => schools.find((s) => s.id === id)?.name || '—';
  return (
    <main className="stack">
      <section className="card">
        <h2>Schools</h2>
        <p className="muted">As platform admin you can add schools and invite their head teachers. Pupils, marks and other school records are not available to you.</p>
        <div className="tw"><table className="table" data-testid="schools-table"><thead><tr><th>School</th><th>Address</th><th>Head teacher joined</th></tr></thead>
          <tbody>{schools.length ? schools.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.address || '—'}</td><td>{s.heads_joined ? 'Yes' : 'Not yet'}</td></tr>) : <tr><td colSpan={3} className="muted">No schools yet.</td></tr>}</tbody></table></div>
        {!schools.some((s) => s.is_demo) && <button type="button" className="btn ghost" onClick={async () => { try { must(await sb.rpc('seed_demo')); await load(); say('Three made-up demo schools were added.'); } catch (e) { say(errText(e), true); } }}>Add 3 made-up demo schools</button>}
      </section>
      <section className="card">
        <h2>Add a school</h2>
        <form className="form" onSubmit={async (ev) => { ev.preventDefault(); if (!name.trim()) { say('Type the school name.', true); return; } try { must(await sb.from('schools').insert({ name: name.trim(), address: address.trim() })); setName(''); setAddress(''); await load(); say('School added.'); } catch (e) { say(errText(e), true); } }}>
          <label>School name<input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
          <label className="wide">Address<input value={address} maxLength={160} onChange={(e) => setAddress(e.target.value)} /></label>
          <button className="btn" type="submit">Add school</button>
        </form>
      </section>
      <section className="card">
        <h2>Invite a head teacher</h2>
        <p className="muted">The head then opens this site, chooses Create account with that same email, and confirms it. They land in their school automatically.</p>
        <form className="form" onSubmit={async (ev) => { ev.preventDefault(); if (!inv.school_id) { say('Choose a school.', true); return; } if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(inv.email)) { say('Type a valid email address.', true); return; } try { must(await sb.from('invitations').insert({ email: inv.email.trim().toLowerCase(), school_id: inv.school_id, role: 'head' })); say('Invitation saved for ' + inv.email + '. Tell them to create an account on this site with that email.'); setInv({ school_id: inv.school_id, email: '' }); await load(); } catch (e) { say(errText(e), true); } }}>
          <label>School<select value={inv.school_id} onChange={(e) => setInv({ ...inv, school_id: e.target.value })}><option value="">Select</option>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="wide">Head teacher's email<input type="email" value={inv.email} maxLength={120} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></label>
          <button className="btn" type="submit">Save invitation</button>
        </form>
        {invites.length > 0 && <div className="tw"><table className="table"><thead><tr><th>Email</th><th>School</th><th>Status</th></tr></thead><tbody>{invites.map((i) => <tr key={i.id}><td>{i.email}</td><td>{schoolName(i.school_id)}</td><td>{i.accepted_at ? 'Joined' : 'Waiting'}</td></tr>)}</tbody></table></div>}
      </section>
      <Msg text={msg} bad={bad} />
    </main>
  );
}

// ---------- school ----------
type Tab = 'results' | 'pupils' | 'classes' | 'marks' | 'reports' | 'school';
function SchoolHome({ me, onSchool }: { me: Me; onSchool: () => Promise<void> }) {
  const head = me.role === 'head';
  const [tab, setTab] = useState<Tab>('results');
  const [classes, setClasses] = useState<ClassRec[]>([]);
  const [sel, setSel] = useState<Sel>(() => head || !me.class ? { year: THIS_YEAR, grade: '', letter: '', term: '' } : { year: me.class.year, grade: me.class.grade, letter: me.class.letter, term: '' });
  const loadClasses = async () => { setClasses(must(await sb.from('classes').select('*').order('year', { ascending: false }).order('grade').order('letter')) as ClassRec[]); };
  useEffect(() => { loadClasses().catch(() => undefined); }, []);
  if (!head && !me.class) return <main className="card center"><h2>No class yet</h2><p className="muted">You have joined {me.school!.name}, but you have not been given a class. Ask your head teacher.</p></main>;
  const tabs: Array<[Tab, string]> = [['results', 'Results'], ['pupils', 'Pupils register'], ...(head ? [['classes', 'Classes and teachers'] as [Tab, string]] : []), ['marks', 'Enter marks'], ['reports', 'Report cards'], ...(head ? [['school', 'School details'] as [Tab, string]] : [])];
  return (
    <div className="shell">
      <nav className="side" aria-label="Sections">{tabs.map(([k, l]) => <button key={k} type="button" className={'slink' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}</nav>
      <main className="main">
        {!head && <p className="banner">Teacher view — Class <b>{me.class!.grade.replace('Grade ', '')}{me.class!.letter}</b> ({me.class!.year})</p>}
        {tab !== 'classes' && tab !== 'school' && <Pickers head={head} sel={sel} setSel={setSel} needTerm={tab === 'results' || tab === 'marks'} />}
        {tab === 'results' && <Results sel={sel} />}
        {tab === 'pupils' && <Pupils sel={sel} classes={classes} />}
        {tab === 'classes' && head && <Classes me={me} classes={classes} reload={loadClasses} />}
        {tab === 'marks' && <Marks sel={sel} classes={classes} />}
        {tab === 'reports' && <Reports sel={sel} school={me.school!} />}
        {tab === 'school' && head && <SchoolDetails school={me.school!} onSaved={onSchool} />}
      </main>
    </div>
  );
}

const classFor = (classes: ClassRec[], sel: { year: number; grade: string; letter: string }) => classes.find((c) => c.year === sel.year && c.grade === sel.grade && c.letter === sel.letter);
function Pickers({ head, sel, setSel, needTerm }: { head: boolean; sel: Sel; setSel: (s: Sel) => void; needTerm: boolean }) {
  return (
    <div className="pick card">
      <label>Year<input type="number" min={2000} max={2100} value={sel.year} disabled={!head} onChange={(e) => setSel({ ...sel, year: Number(e.target.value) })} /></label>
      <label>Grade<select value={sel.grade} disabled={!head} onChange={(e) => setSel({ ...sel, grade: e.target.value })}><option value="" disabled>Select grade</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></label>
      <label>Class<select value={sel.letter} disabled={!head} onChange={(e) => setSel({ ...sel, letter: e.target.value })}><option value="" disabled>Select class</option><option value="All">All classes</option>{LETTERS.map((l) => <option key={l}>{l}</option>)}</select></label>
      {needTerm && <div className="terms" role="group" aria-label="Term">{['1', '2', '3'].map((t) => <button key={t} type="button" aria-pressed={sel.term === t} onClick={() => setSel({ ...sel, term: t })}>Term {t}</button>)}</div>}
    </div>
  );
}

function useResults(sel: { year: number; grade: string; letter: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setRows(null); setErr('');
    if (!sel.grade || !sel.letter) return;
    sb.rpc('get_results', { p_year: sel.year, p_grade: sel.grade, p_letter: sel.letter }).then(({ data, error }) => {
      if (error) { setErr(errText(error)); return; }
      setRows((data as Array<Record<string, unknown>>).map((r) => {
        const scores: Record<string, number | null> = {}; const units: Record<string, number | null> = {};
        SUBJECTS.forEach(([k]) => { const v = r[k] == null ? null : Number(r[k]); scores[k] = v; units[k] = v == null ? null : unitOf(v); });
        return { pupil_id: String(r.pupil_id), name: String(r.name), student_id: String(r.student_id), letter: String(r.letter), class_id: String(r.class_id), term: Number(r.term), grade: sel.grade,
          average: r.average == null ? null : Number(r.average), total_units: r.total_units == null ? null : Number(r.total_units),
          class_rank: Number(r.class_rank), class_of: Number(r.class_of), grade_rank: Number(r.grade_rank), grade_of: Number(r.grade_of), scores, units };
      }));
    });
  }, [sel.year, sel.grade, sel.letter, tick]);
  return { rows, err, reload: () => setTick((t) => t + 1) };
}

function Results({ sel }: { sel: Sel }) {
  const { rows, err } = useResults(sel);
  const [list, setList] = useState('');
  if (!sel.grade || !sel.letter || !sel.term) return <p className="prompt">Select a grade, class and term to see results.</p>;
  if (sel.grade === 'Grade 7' && sel.term === '3') return <p className="prompt">Grade 7 pupils write their final examinations in Term 3, so Term 3 is not recorded for Grade 7.</p>;
  if (err) return <Msg text={err} bad />;
  if (!rows) return <p className="muted">Loading…</p>;
  const term = Number(sel.term);
  const now = rows.filter((r) => r.term === term && r.average != null).sort((a, b) => (b.average as number) - (a.average as number));
  const prev = rows.filter((r) => r.term === term - 1 && r.average != null);
  if (!now.length) return <p className="prompt">No marks yet for this selection.</p>;
  const avg = (a: Row[]) => (a.length ? a.reduce((t, r) => t + (r.average as number), 0) / a.length : null);
  const passed = now.filter((r) => (r.average as number) >= PASS);
  const elite = now.filter((r) => r.total_units === 6);
  const a = avg(now), pa = avg(prev);
  const tiles: Array<[string, string, string, Row[]]> = [
    ['passed', 'Passed', `${passed.length} of ${now.length}`, passed],
    ['failed', 'Failed', String(now.length - passed.length), now.filter((r) => (r.average as number) < PASS)],
    ['average', 'Average score', `${a!.toFixed(1)}%` + (pa != null ? ` (${a! - pa >= 0 ? '+' : ''}${(a! - pa).toFixed(1)} vs Term ${term - 1})` : ''), now],
    ['highest', 'Highest score', `${(now[0].average as number).toFixed(1)}% · ${now[0].name}`, now],
    ['lowest', 'Lowest score', `${(now[now.length - 1].average as number).toFixed(1)}% · ${now[now.length - 1].name}`, now.slice().reverse()],
    ['elite', '6 units (top grade)', String(elite.length), elite],
  ];
  const shown = tiles.find((t) => t[0] === list);
  // class league (head, all classes)
  const league = sel.letter === 'All' ? LETTERS.map((l) => { const c = now.filter((r) => r.letter === l); return c.length ? { l, n: c.length, avg: avg(c)!, pass: c.filter((r) => (r.average as number) >= PASS).length } : null; }).filter(Boolean).sort((x, y) => y!.avg - x!.avg) : [];
  return (
    <section className="stack">
      <div className="kpis" data-testid="kpis">{tiles.map(([k, label, v]) => <button type="button" key={k} className={'kpi' + (list === k ? ' on' : '')} onClick={() => setList(list === k ? '' : k)}><span className="kl">{label}</span><span className="kv">{v}</span><span className="more">See pupils ›</span></button>)}</div>
      {shown && <div className="card"><h3>{shown[1]} — {sel.grade}{sel.letter === 'All' ? ', all classes' : sel.letter}, Term {term} ({shown[3].length})</h3><PupilTable rows={shown[3]} /></div>}
      <div className="card"><h3>Top pupils</h3><PupilTable rows={now.slice(0, 10)} /></div>
      {league.length > 1 && <div className="card"><h3>Class league</h3><table className="table"><thead><tr><th>Position</th><th>Class</th><th>Pupils</th><th>Passed</th><th>Average %</th></tr></thead><tbody>{league.map((c, i) => <tr key={c!.l}><td>{i + 1}</td><td>{sel.grade.replace('Grade ', '')}{c!.l}</td><td>{c!.n}</td><td>{c!.pass}</td><td>{c!.avg.toFixed(1)}</td></tr>)}</tbody></table></div>}
    </section>
  );
}

function PupilTable({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="muted">No pupils in this list.</p>;
  return (
    <div className="tw"><table className="table"><thead><tr><th>Pupil</th><th>Class</th><th>Average %</th><th>Units</th><th>In class</th><th>In grade</th><th>Result</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.pupil_id + r.term}><td>{r.name}</td><td>{r.grade.replace('Grade ', '')}{r.letter}</td><td className={(r.average as number) < PASS ? 'bad' : ''}>{r.average?.toFixed(1)}</td><td>{r.total_units ?? 'incomplete'}</td><td>{ord(r.class_rank)}</td><td>{ord(r.grade_rank)}</td><td className={(r.average as number) >= PASS ? 'good' : 'bad'}>{(r.average as number) >= PASS ? 'Pass' : 'Fail'}</td></tr>)}</tbody></table></div>
  );
}

function Pupils({ sel, classes }: { sel: { year: number; grade: string; letter: string }; classes: ClassRec[] }) {
  const [list, setList] = useState<Pupil[]>([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  const [f, setF] = useState({ name: '', gender: '', parent: '', phone: '' });
  const ids = classes.filter((c) => c.year === sel.year && c.grade === sel.grade && (sel.letter === 'All' || c.letter === sel.letter)).map((c) => c.id);
  const load = async () => { setList(ids.length ? must(await sb.from('pupils').select('*, classes(grade,letter,year)').in('class_id', ids).order('name')) as Pupil[] : []); };
  useEffect(() => { if (sel.grade && sel.letter) load().catch((e) => { setBad(true); setMsg(errText(e)); }); }, [sel.year, sel.grade, sel.letter, classes.length]);
  if (!sel.grade || !sel.letter) return <p className="prompt">Select a grade and class to see the pupils register.</p>;
  const shown = list.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const cls = sel.letter !== 'All' ? classFor(classes, sel) : undefined;
  return (
    <section className="stack">
      <div className="card">
        <label className="search">Find a pupil<input type="search" value={q} maxLength={60} placeholder="Type a name" onChange={(e) => setQ(e.target.value)} /></label>
        <p className="muted">{shown.length} pupil{shown.length === 1 ? '' : 's'} on the roll.</p>
        <div className="tw"><table className="table" data-testid="pupils-table"><thead><tr><th>Student ID</th><th>Pupil</th><th>Class</th><th>Gender</th><th>Parent or guardian</th></tr></thead>
          <tbody>{shown.map((p) => <tr key={p.id}><td>{p.student_id}</td><td>{p.name}</td><td>{p.classes ? p.classes.grade.replace('Grade ', '') + p.classes.letter : '—'}</td><td>{p.gender || '—'}</td><td>{p.parent || '—'}</td></tr>)}</tbody></table></div>
      </div>
      {sel.letter !== 'All' && !cls && <p className="prompt">There is no class {sel.grade.replace('Grade ', '')}{sel.letter} for {sel.year} yet. The head teacher can add it under Classes and teachers.</p>}
      {cls && <div className="card"><h3>Add a pupil to {sel.grade.replace('Grade ', '')}{sel.letter}</h3>
        <form className="form" onSubmit={async (ev) => { ev.preventDefault(); if (!f.name.trim()) { setBad(true); setMsg("Type the pupil's name."); return; } try { const sid = must(await sb.rpc('next_student_id', { p_year: sel.year })) as string; must(await sb.from('pupils').insert({ school_id: cls.school_id, class_id: cls.id, student_id: sid, name: f.name.trim().replace(/\s+/g, ' '), gender: f.gender, parent: f.parent.trim(), phone: f.phone.trim() })); setMsg('Pupil added with student ID ' + sid + '.'); setBad(false); setF({ name: '', gender: '', parent: '', phone: '' }); await load(); } catch (e) { setBad(true); setMsg(errText(e)); } }}>
          <label className="wide">Full name<input value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>Gender<select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}><option value="">—</option><option>Female</option><option>Male</option></select></label>
          <label className="wide">Parent or guardian<input value={f.parent} maxLength={80} onChange={(e) => setF({ ...f, parent: e.target.value })} /></label>
          <label>Phone<input value={f.phone} maxLength={30} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <button className="btn" type="submit">Add pupil</button>
        </form></div>}
      <Msg text={msg} bad={bad} />
    </section>
  );
}

function Classes({ me, classes, reload }: { me: Me; classes: ClassRec[]; reload: () => Promise<void> }) {
  const [f, setF] = useState({ year: THIS_YEAR, grade: '', letter: '', teacher_name: '', teacher_email: '' });
  const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  return (
    <section className="stack">
      <div className="card"><h3>Classes and teachers</h3>
        <div className="tw"><table className="table"><thead><tr><th>Year</th><th>Class</th><th>Class teacher</th><th>Teacher email</th></tr></thead>
          <tbody>{classes.length ? classes.map((c) => <tr key={c.id}><td>{c.year}</td><td>{c.grade.replace('Grade ', '')}{c.letter}</td><td>{c.teacher_name || '—'}</td><td>{c.teacher_email || 'No teacher yet'}</td></tr>) : <tr><td colSpan={4} className="muted">No classes yet.</td></tr>}</tbody></table></div></div>
      <div className="card"><h3>Add a class or change its teacher</h3>
        <p className="muted">The teacher then opens this site and creates an account with the same email. They see only this class.</p>
        <form className="form" onSubmit={async (ev) => {
          ev.preventDefault();
          if (!f.grade || !f.letter) { setBad(true); setMsg('Choose a grade and class.'); return; }
          const email = f.teacher_email.trim().toLowerCase();
          if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setBad(true); setMsg('Type a valid email address.'); return; }
          try {
            const rows = must(await sb.from('classes').upsert({ school_id: me.school!.id, year: f.year, grade: f.grade, letter: f.letter, teacher_name: f.teacher_name.trim(), teacher_email: email }, { onConflict: 'school_id,year,grade,letter' }).select()) as ClassRec[];
            if (email) must(await sb.from('invitations').insert({ email, school_id: me.school!.id, role: 'teacher', class_id: rows[0].id }));
            setBad(false); setMsg(email ? 'Class saved. Tell ' + email + ' to create an account on this site with that email.' : 'Class saved.');
            await reload();
          } catch (e) { setBad(true); setMsg(errText(e)); }
        }}>
          <label>Year<input type="number" min={2000} max={2100} value={f.year} onChange={(e) => setF({ ...f, year: Number(e.target.value) })} /></label>
          <label>Grade<select value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })}><option value="">Select</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></label>
          <label>Class<select value={f.letter} onChange={(e) => setF({ ...f, letter: e.target.value })}><option value="">Select</option>{LETTERS.map((l) => <option key={l}>{l}</option>)}</select></label>
          <label className="wide">Teacher's name<input value={f.teacher_name} maxLength={80} onChange={(e) => setF({ ...f, teacher_name: e.target.value })} /></label>
          <label className="wide">Teacher's email<input type="email" value={f.teacher_email} maxLength={120} onChange={(e) => setF({ ...f, teacher_email: e.target.value })} /></label>
          <button className="btn" type="submit">Save class</button>
        </form>
        <Msg text={msg} bad={bad} /></div>
    </section>
  );
}

function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/)[0] || '';
  const d = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(d).map((c) => c.replace(/^"|"$/g, '').trim()));
}

function Marks({ sel, classes }: { sel: Sel; classes: ClassRec[] }) {
  const [pupils, setPupils] = useState<Pupil[]>([]);
  const cls = classFor(classes, sel);
  const { rows, reload } = useResults(sel);
  const [edit, setEdit] = useState<Record<string, Record<string, string>>>({});
  const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  useEffect(() => { setPupils([]); if (cls) sb.from('pupils').select('*').eq('class_id', cls.id).order('name').then(({ data, error }) => { if (error) { setBad(true); setMsg(errText(error)); } else setPupils(data as Pupil[]); }); }, [cls?.id]);
  const term = Number(sel.term);
  const current = useMemo(() => { const m: Record<string, Record<string, string>> = {}; (rows || []).filter((r) => r.term === term).forEach((r) => { m[r.pupil_id] = Object.fromEntries(SUBJECTS.map(([k]) => [k, r.scores[k] == null ? '' : String(r.scores[k])])); }); return m; }, [rows, term]);
  if (!sel.grade || !sel.letter || sel.letter === 'All' || !sel.term) return <p className="prompt">Select a grade, one class and a term to enter marks.</p>;
  if (!cls) return <p className="prompt">There is no class {sel.grade.replace('Grade ', '')}{sel.letter} for {sel.year} yet.</p>;
  if (sel.grade === 'Grade 7' && term === 3) return <p className="prompt">Grade 7 Term 3 is final examinations and is not recorded here.</p>;
  const val = (pid: string, k: string) => edit[pid]?.[k] ?? current[pid]?.[k] ?? '';
  const save = async (items: Array<{ pupil_id: string; scores: Record<string, string> }>) => {
    try {
      if (!cls) return;
      const rows = items.map((i) => { const o: Record<string, unknown> = { school_id: cls.school_id, class_id: cls.id, pupil_id: i.pupil_id, term }; SUBJECTS.forEach(([k]) => { const v = (i.scores[k] ?? '').toString().trim(); o[k] = v === '' ? null : Number(v); }); return o; });
      if (rows.some((o) => SUBJECTS.some(([k]) => o[k] != null && !(Number(o[k]) >= 0 && Number(o[k]) <= 100)))) { setBad(true); setMsg('Marks must be between 0 and 100.'); return; }
      must(await sb.from('marks').upsert(rows, { onConflict: 'pupil_id,term' }));
      setBad(false); setMsg(rows.length + ' pupil' + (rows.length === 1 ? '' : 's') + ' saved.'); setEdit({}); reload();
    }
    catch (e) { setBad(true); setMsg(errText(e)); }
  };
  const onCsv = async (file: File) => {
    const grid = parseCsv(await file.text());
    if (!grid.length) return;
    const head = grid[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
    const col = (t: (h: string) => boolean) => head.findIndex(t);
    const nameCol = col((h) => /name|pupil|student|learner/.test(h));
    const map: Record<string, number> = { english: col((h) => h.startsWith('english')), mathematics: col((h) => h.startsWith('math')), shona: col((h) => h.startsWith('shona')), scitech: col((h) => h.startsWith('science')), socialsci: col((h) => h.startsWith('social')), pearts: col((h) => h === 'pe' || h.startsWith('pearts') || h.startsWith('physical')) };
    if (nameCol < 0) { setBad(true); setMsg('Put the pupil names in a column headed "Pupil name".'); return; }
    const items: Array<{ pupil_id: string; scores: Record<string, string> }> = [];
    let missing = 0;
    for (const r of grid.slice(1)) {
      const p = pupils.find((x) => x.name.toLowerCase() === (r[nameCol] || '').toLowerCase());
      if (!p) { missing++; continue; }
      items.push({ pupil_id: p.id, scores: Object.fromEntries(SUBJECTS.map(([k]) => [k, map[k] >= 0 ? r[map[k]] || '' : current[p.id]?.[k] || ''])) });
    }
    if (!items.length) { setBad(true); setMsg('No names in the file matched pupils in this class.'); return; }
    await save(items);
    if (missing) setMsg((m) => m + ' ' + missing + ' names were not found in this class and were skipped.');
  };
  return (
    <section className="stack">
      <div className="card"><h3>Marks — {sel.grade.replace('Grade ', '')}{sel.letter}, Term {term} (0–100)</h3>
        {!pupils.length ? <p className="muted">No pupils in this class yet. Add them in the Pupils register.</p> :
          <div className="tw"><table className="table marks"><thead><tr><th>Pupil</th>{SUBJECTS.map(([k, l]) => <th key={k}>{l}</th>)}<th></th></tr></thead>
            <tbody>{pupils.map((p) => <tr key={p.id}><td>{p.name}</td>{SUBJECTS.map(([k]) => <td key={k}><input aria-label={p.name + ' ' + k} type="number" min={0} max={100} value={val(p.id, k)} onChange={(e) => setEdit({ ...edit, [p.id]: { ...(edit[p.id] || current[p.id] || {}), [k]: e.target.value } })} /></td>)}<td><button type="button" className="btn small" disabled={!edit[p.id]} onClick={() => save([{ pupil_id: p.id, scores: { ...(current[p.id] || {}), ...edit[p.id] } }])}>Save</button></td></tr>)}</tbody></table></div>}
        <div className="row"><label className="file">Upload marks from a CSV file<input type="file" accept=".csv,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) onCsv(f); e.target.value = ''; }} /></label></div>
        <Msg text={msg} bad={bad} /></div>
    </section>
  );
}

function Reports({ sel, school }: { sel: { year: number; grade: string; letter: string }; school: School }) {
  const { rows, err } = useResults(sel);
  const [pick, setPick] = useState('');
  const [printing, setPrinting] = useState<string[] | null>(null);
  useEffect(() => { if (printing) { const t = setTimeout(() => { window.print(); setPrinting(null); }, 300); return () => clearTimeout(t); } }, [printing]);
  if (!sel.grade || !sel.letter || sel.letter === 'All') return <p className="prompt">Select a grade and one class to print report cards.</p>;
  if (err) return <Msg text={err} bad />;
  if (!rows) return <p className="muted">Loading…</p>;
  const pupils = [...new Map(rows.map((r) => [r.pupil_id, r.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const card = (pid: string) => {
    const mine = rows.filter((r) => r.pupil_id === pid).sort((a, b) => a.term - b.term);
    const p = mine[0];
    return (
      <div className="paper" key={pid}>
        <div className="pp-head"><div className="pp-school">{school.name}</div>{school.motto && <div className="pp-motto">{school.motto}</div>}<div className="pp-contact">{[school.address, school.phone, school.email].filter(Boolean).join(' · ')}</div><div className="pp-title">Pupil report — {sel.year}</div></div>
        <p><b>Pupil:</b> {p.name} &nbsp; <b>Class:</b> {p.grade.replace('Grade ', '')}{p.letter} &nbsp; <b>Student ID:</b> {p.student_id}</p>
        <table className="pp-table"><thead><tr><th>Subject</th>{mine.map((r) => <th key={r.term} colSpan={2}>Term {r.term}</th>)}</tr></thead>
          <tbody>{SUBJECTS.map(([k, l]) => <tr key={k}><td>{l}</td>{mine.map((r) => [<td key={'m' + r.term}>{r.scores[k] ?? '—'}</td>, <td key={'u' + r.term} className={unitClass(r.units[k])}>{r.units[k] ?? '—'}</td>])}</tr>)}
            <tr className="b"><td>Average / total units</td>{mine.map((r) => [<td key={'a' + r.term}>{r.average?.toFixed(1)}%</td>, <td key={'t' + r.term}>{r.total_units ?? '—'}</td>])}</tr>
            <tr className="b"><td>Position in class / grade</td>{mine.map((r) => <td key={'p' + r.term} colSpan={2}>{r.class_rank ?? '—'} of {r.class_of ?? '—'} / {r.grade_rank ?? '—'} of {r.grade_of ?? '—'}</td>)}</tr></tbody></table>
        <p className="pp-scale">Units: 1 = 85–100, 2 = 77–84, 3 = 70–76, 4 = 60–69, 5 = 50–59, 6 = 40–49, 7 = 30–39, 8 = 20–29, 9 = 0–19. Pass mark {PASS}%. Six units is the best total.</p>
        <h5>Class teacher's comment</h5><div className="pp-line" /><div className="pp-line" />
        <h5>Head teacher's comment</h5><div className="pp-line" /><div className="pp-line" />
        <div className="pp-signs"><div><i />Class teacher</div><div><i />{school.head_name || 'Head teacher'}</div><div><i />Parent or guardian</div></div>
      </div>
    );
  };
  return (
    <section className="stack">
      <div className="card no-print"><h3>Report cards — {sel.grade.replace('Grade ', '')}{sel.letter}</h3>
        {!pupils.length ? <p className="muted">No marks recorded for this class yet.</p> : <div className="row">
          <label>Pupil<select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Select</option>{pupils.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
          <button type="button" className="btn" disabled={!pick} onClick={() => setPrinting([pick])}>Print this report card</button>
          <button type="button" className="btn ghost" onClick={() => setPrinting(pupils.map(([id]) => id))}>Print the whole class</button>
        </div>}
      </div>
      {pick && !printing && <div className="preview">{card(pick)}</div>}
      {printing && <div className="print-area">{printing.map(card)}</div>}
    </section>
  );
}

function SchoolDetails({ school, onSaved }: { school: School; onSaved: () => Promise<void> }) {
  const [f, setF] = useState({ name: school.name || '', motto: school.motto || '', address: school.address || '', phone: school.phone || '', email: school.email || '', head_name: school.head_name || '' });
  const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  const field = (k: keyof typeof f, label: string, wide = false) => <label className={wide ? 'wide' : ''}>{label}<input value={f[k]} maxLength={160} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return (
    <section className="card"><h3>School details</h3>
      <form className="form" onSubmit={async (ev) => { ev.preventDefault(); try { if (!f.name.trim()) { setBad(true); setMsg('Type the school name.'); return; } must(await sb.from('schools').update(f).eq('id', school.id)); setBad(false); setMsg('School details saved.'); await onSaved(); } catch (e) { setBad(true); setMsg(errText(e)); } }}>
        {field('name', 'School name', true)}{field('motto', 'Motto', true)}{field('address', 'Address', true)}{field('phone', 'Phone')}{field('email', 'Email')}{field('head_name', "Head teacher's name", true)}
        <button className="btn" type="submit">Save school details</button>
      </form>
      <Msg text={msg} bad={bad} />
    </section>
  );
}
