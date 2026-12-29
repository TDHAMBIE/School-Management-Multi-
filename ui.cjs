// End-to-end check through the real screens: browser -> PostgREST -> Postgres with the RLS policies.
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const crypto = require('crypto');
const SECRET = 'local-test-secret-local-test-secret-123456';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => { const h = b64({ alg: 'HS256', typ: 'JWT' }); const p = b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 36000 }); return h + '.' + p + '.' + crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url'); };
const U = { admin: ['00000000-0000-0000-0000-00000000000a', 'admin@test.local'], sun: ['00000000-0000-0000-0000-0000000000a1', 'head.sunrise@test.local'], t5a: ['00000000-0000-0000-0000-0000000000a2', 'teacher.sunrise5a@test.local'], hill: ['00000000-0000-0000-0000-0000000000b1', 'head.hillview@test.local'], none: ['00000000-0000-0000-0000-0000000000c1', 'nobody@test.local'] };
const results = []; const check = (name, ok, extra = '') => { results.push((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };

async function page(browser, who) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('https://test.supabase.co/**', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    if (url.pathname.startsWith('/auth/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: who && U[who][0], email: who && U[who][1] }) });
    const target = 'http://localhost:3000' + url.pathname.replace('/rest/v1', '') + url.search;
    const headers = { ...req.headers() }; delete headers.host; delete headers.apikey;
    if (!who) delete headers.authorization;
    const resp = await route.fetch({ url: target, headers });
    return route.fulfill({ response: resp });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.errs = errs;
  if (who) {
    const tok = jwt(U[who][0], U[who][1]);
    await p.addInitScript(([t, id, email]) => {
      localStorage.setItem('sb-test-auth-token', JSON.stringify({ access_token: t, refresh_token: 'x', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id, email, aud: 'authenticated', role: 'authenticated' } }));
    }, [tok, U[who][0], U[who][1]]);
  }
  await p.goto('http://localhost:8766/'); await p.waitForTimeout(1500);
  return p;
}
const txt = (p) => p.evaluate(() => document.body.innerText);
const pick = async (p, grade, letter, term) => {
  const sels = p.locator('.pick select');
  if (grade) await sels.nth(0).selectOption(grade);
  if (letter) await sels.nth(1).selectOption(letter);
  if (term) await p.click(`.terms button:has-text("Term ${term}")`);
  await p.waitForTimeout(900);
};

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });

  let p = await page(browser, null);
  let t = await txt(p);
  check('Signed out: only the sign-in form shows', /Sign in/.test(t) && !/Pupils register/.test(t));

  // platform admin
  p = await page(browser, 'admin');
  await p.click('text=Add 3 made-up demo schools'); await p.waitForTimeout(1500);
  t = await txt(p);
  check('Admin sees the 3 demo schools', /Sunrise Primary \(demo\)/.test(t) && /Hillview Primary \(demo\)/.test(t) && /Riverside Primary \(demo\)/.test(t));
  check('Admin has no pupils/results screens', !/Pupils register|Enter marks|Report cards/.test(t));
  const ids = await p.evaluate(() => [...document.querySelectorAll('select option')].map((o) => [o.textContent, o.value]));
  const sid = (n) => ids.find((x) => x[0].startsWith(n))[1];
  for (const [school, email] of [['Sunrise', 'head.sunrise@test.local'], ['Hillview', 'head.hillview@test.local']]) {
    await p.locator('form').nth(1).locator('select').selectOption(sid(school));
    await p.locator('form').nth(1).locator('input[type=email]').fill(email);
    await p.click('text=Save invitation'); await p.waitForTimeout(800);
  }
  t = await txt(p);
  check('Admin saved two head invitations', /head.sunrise@test.local/.test(t) && /head.hillview@test.local/.test(t));
  const adminDirect = await p.evaluate(async () => { const r = await fetch('https://test.supabase.co/rest/v1/pupils?select=name', { headers: { authorization: 'Bearer ' + JSON.parse(localStorage.getItem('sb-test-auth-token')).access_token } }); return r.json(); });
  check('Admin asking the database directly for pupils gets none', Array.isArray(adminDirect) && adminDirect.length === 0, JSON.stringify(adminDirect).slice(0, 80));
  check('Admin page had no script errors', !p.errs.length, p.errs.join('; '));

  // Sunrise head
  p = await page(browser, 'sun');
  t = await txt(p);
  check('Sunrise head lands in Sunrise', /Sunrise Primary \(demo\)/.test(t) && !/Hillview|Riverside/.test(t));
  check('Pickers start blank with a prompt', /Select a grade, class and term/.test(t));
  await pick(p, 'Grade 5', 'All', '2');
  t = await txt(p);
  check('Sunrise head sees Grade 5 results (30 pupils)', /of 30/.test(t), (t.match(/\d+ of \d+/) || [''])[0]);
  check('Class league shows 5A and 5B', /Class league/.test(t) && /5A/.test(t) && /5B/.test(t));
  await p.click('.side >> text=Classes and teachers'); await p.waitForTimeout(800);
  await p.locator('form select').nth(0).selectOption('Grade 5');
  await p.locator('form select').nth(1).selectOption('A');
  await p.locator('form input').nth(1).fill('Mrs Demo Teacher');
  await p.locator('form input[type=email]').fill('teacher.sunrise5a@test.local');
  await p.click('text=Save class'); await p.waitForTimeout(1000);
  t = await txt(p);
  check('Head saved 5A teacher invite', /teacher.sunrise5a@test.local/.test(t) && /Class saved/.test(t));
  const sunDirect = await p.evaluate(async () => { const r = await fetch('https://test.supabase.co/rest/v1/schools?select=name', { headers: { authorization: 'Bearer ' + JSON.parse(localStorage.getItem('sb-test-auth-token')).access_token } }); return r.json(); });
  check('Sunrise head asking the database for all schools gets only Sunrise', sunDirect.length === 1 && /Sunrise/.test(sunDirect[0].name), JSON.stringify(sunDirect));

  // Sunrise 5A teacher
  p = await page(browser, 't5a');
  t = await txt(p);
  check('Teacher sees Teacher view for 5A', /Teacher view — Class 5A/.test(t));
  await pick(p, null, null, '2');
  t = await txt(p);
  check('Teacher results only 15 pupils (5A)', /of 15/.test(t), (t.match(/\d+ of \d+/) || [''])[0]);
  await p.click('.side >> text=Enter marks'); await p.waitForTimeout(600); await pick(p, null, null, '2'); await p.waitForTimeout(800);
  const first = p.locator('table.marks tbody tr').first();
  await first.locator('input').first().fill('88'); await first.locator('button:has-text("Save")').click(); await p.waitForTimeout(900);
  t = await txt(p);
  check('Teacher saved a mark for own class', /1 pupil saved/.test(t));
  await first.locator('input').first().fill('150'); await first.locator('button:has-text("Save")').click(); await p.waitForTimeout(600);
  t = await txt(p);
  check('Mark of 150 is refused', /between 0 and 100/.test(t));
  const tDirect = await p.evaluate(async () => { const h = { authorization: 'Bearer ' + JSON.parse(localStorage.getItem('sb-test-auth-token')).access_token }; const a = await (await fetch('https://test.supabase.co/rest/v1/pupils?select=id', { headers: h })).json(); const b = await (await fetch('https://test.supabase.co/rest/v1/classes?select=letter', { headers: h })).json(); return [a.length, b.map((x) => x.letter).join('')]; });
  check('Teacher asking the database directly sees 15 pupils and only class A', tDirect[0] === 15 && tDirect[1] === 'A', JSON.stringify(tDirect));
  check('Teacher page had no script errors', !p.errs.length, p.errs.join('; '));

  // Hillview head
  p = await page(browser, 'hill');
  t = await txt(p);
  check('Hillview head lands in Hillview only', /Hillview Primary \(demo\)/.test(t) && !/Sunrise|Riverside/.test(t));
  await pick(p, 'Grade 5', 'All', '2');
  t = await txt(p);
  check('Hillview Grade 5 shows its own 15 pupils, not Sunrise 30', /of 15/.test(t) && !/of 30/.test(t), (t.match(/\d+ of \d+/) || [''])[0]);
  await p.click('.side >> text=Pupils register'); await p.waitForTimeout(400); await pick(p, 'Grade 5', 'All'); await p.waitForTimeout(800);
  const names = await p.evaluate(() => [...document.querySelectorAll('[data-testid=pupils-table] tbody tr')].length);
  check('Hillview pupils register lists 15', names === 15, String(names));

  // nobody
  p = await page(browser, 'none');
  t = await txt(p);
  check('Signed-in account with no invite sees "No school yet"', /No school yet/.test(t) && !/Pupils register/.test(t));

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.filter((r) => r.startsWith('FAIL')).length + ' failed of ' + results.length);
})();
