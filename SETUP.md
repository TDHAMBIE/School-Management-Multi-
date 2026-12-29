# Multi-school School Management System — free setup

Many schools share one site and one database. Each head teacher sees only their own school,
each teacher sees only their own class, and the platform admin can add schools but cannot open
pupils or marks. The database itself enforces this (Row Level Security), not just the screens.

Everything here uses free plans: **Supabase** (database and logins) and **GitHub Pages** (the screens).

---

## 1. Create the database (Supabase, about 10 minutes)

1. Go to https://supabase.com and sign up (free).
2. Press **New project**. Give it a name (e.g. `school-system`), set a database password
   (keep it somewhere safe; you won't paste it anywhere in this app), pick the region closest to you,
   and press **Create**. Wait until it is ready.
3. Left menu: **SQL Editor** → **New query**. Open `supabase/01_schema.sql` from this zip, copy
   **all** of it, paste it in, and press **Run**. It should say *Success*.
4. Left menu: **Project Settings** → **API Keys** (on some screens **API** or **Data API**). Copy two values:
   - **Project URL**, which looks like `https://abcdxyz.supabase.co`
   - **Publishable key** (or the older **anon public** key)

   **Never copy the `service_role` / secret key anywhere.** This app doesn't need it.

## 2. Put the screens on GitHub Pages

1. On GitHub, create a **new** repository (e.g. `School-Management-Multi`). Keep your existing
   `School-Management-System-` repository as it is.
2. Upload everything from this zip. `index.html`, `config.js`, `.nojekyll` and the `assets` folder
   must be at the top level. (`source` and `tests` are only needed for future changes.)
3. Open `config.js` on GitHub (pencil icon) and paste your two values:
   ```js
   window.SMS_CONFIG = {
     supabaseUrl: 'https://abcdxyz.supabase.co',
     supabaseAnonKey: 'sb_publishable_...',
   };
   ```
   The publishable/anon key is designed to be public; the database rules protect the data.
4. **Settings** → **Pages** → Source: *Deploy from a branch*, Branch: `main`, folder `/ (root)` → **Save**.
   After a minute your site is at `https://<your-github-name>.github.io/School-Management-Multi/`.

## 3. Tell Supabase where the site is

Supabase → **Authentication** → **URL Configuration**:
- **Site URL**: your GitHub Pages address from step 2.4.
- **Redirect URLs**: add the same address.

This makes the "confirm your email" links open your site.

## 4. Make yourself the platform admin

1. Open your site, choose **First time? Create an account**, use your email and a password,
   and confirm the email Supabase sends you.
2. Supabase → **SQL Editor** → New query, paste this (with your email) and **Run**:
   ```sql
   insert into public.platform_admins (user_id)
   select id from auth.users where email = 'YOUR-EMAIL-HERE';
   ```
3. Reload the site and sign in. You'll see **Schools**. Press **Add 3 made-up demo schools**.

## 5. Test that one school can't see another

Gmail delivers `you+anything@gmail.com` to `you@gmail.com`, so you can test with one mailbox.

1. As platform admin: **Invite a head teacher** → *Sunrise Primary (demo)* → `you+sunrise@gmail.com`
   → **Save invitation**. Do the same for *Hillview Primary (demo)* with `you+hillview@gmail.com`.
2. Sign out. **Create an account** with `you+sunrise@gmail.com`, confirm the email, sign in.
   You should see only *Sunrise Primary (demo)*. Pick Grade 5 → All classes → Term 2: 30 pupils.
3. Under **Classes and teachers**, add Grade 5, class A, teacher email `you+teacher5a@gmail.com`.
4. Sign out, create an account with `you+teacher5a@gmail.com`: you should see only class 5A (15 pupils).
5. Sign out, create an account with `you+hillview@gmail.com`: you should see only Hillview,
   and its Grade 5 has 15 pupils (its own), not Sunrise's 30.

**Free email limit:** Supabase's built-in email sends only **2 emails per hour**. For this test you can
switch off **Authentication → Sign In / Providers → Email → Confirm email**, so no emails are needed.
**Switch it back on before real schools use it** (otherwise someone could create an account with a head
teacher's email before they do). For real use, connect a free email sender (for example the free plans of
Resend or Brevo) under **Authentication → Emails → SMTP Settings**.

## 6. Who can see the data (please read)

- **Inside the app:** heads see only their school, teachers only their class, and the platform admin
  sees only school names. This was tested (see the `tests` folder).
- **The Supabase account owner can always see everything** in the Supabase dashboard (Table Editor,
  SQL Editor). If you create the Supabase project with your own account, *you* can see all school data.
- **To keep yourself out after deployment:** let the school (or the group of schools / education office)
  create the Supabase account and project themselves (steps 1, 3 and 4, done by them), and keep only the
  GitHub repository for the screens. You can then fix and update the screens without access to the data.
  If they need a database change, they run the SQL you send them.
- The screens run in each head's browser, so whoever controls the GitHub repository could change that code.
  Schools should use a site from someone they trust, or keep the repository in their own GitHub account.
- Free Supabase projects **pause after about a week without use**. Open the Supabase dashboard and press
  **Restore** if that happens. Free projects have no automatic backups, so export data regularly.

## Making changes to the screens

The `source` folder has the code. With Node.js installed: `npm install`, then `npm run build`
(it writes to `../site`). Copy the new `index.html` and `assets` folder into the repository.
