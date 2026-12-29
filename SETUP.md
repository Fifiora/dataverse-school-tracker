# DataVerse Africa school tracker: setup

This folder is the website code. It holds no school contacts or team notes.
Those live in Supabase, where only people you approve can read them.

## 1. Supabase (sign-in and database)
1. Create a free project at https://supabase.com and save the database password somewhere safe.
2. SQL Editor > New query > paste all of `setup/schema.sql` > Run (once).
3. Project Settings > API (or API Keys): copy the Project URL and the **anon / publishable** key
   into `config.js`. Never put the `service_role` or `secret` key anywhere in this repository.

## 2. GitHub Pages (hosting)
1. Repository Settings > Pages > Deploy from a branch > `main`, folder `/ (root)`.
2. Your address will be https://fifiora.github.io/dataverse-school-tracker/

## 3. Google sign-in
1. https://console.cloud.google.com : create a project, set up the OAuth consent screen (External),
   and publish it (in "Testing" only listed test users can sign in).
2. Credentials > Create credentials > OAuth client ID > Web application.
   Authorised redirect URI: `https://YOUR-PROJECT.supabase.co/auth/v1/callback`
3. Supabase > Authentication > Sign In / Providers > Google: paste the client ID and secret, enable.
4. On the same page, turn the **Email** provider off (until you set up an email service).
5. Authentication > URL Configuration: set Site URL and add a Redirect URL, both
   `https://fifiora.github.io/dataverse-school-tracker/`

## 4. Make yourself the admin
1. Open the site and sign in with Google. You will see "waiting for approval".
2. In Supabase SQL Editor run, with your own address:
   `update public.members set status='approved', role='admin' where email='you@example.com';`
3. Press "Check again".

## 5. Load the data
"Team access" > "Load school data" > choose `dataverse-data.json` (sent to you separately).
**Do not add that file to GitHub.** Keep the tab open until it reloads.

## Day to day
- Team members open the site and sign in. You approve them under "Team access":
  viewer (read only), editor (add and change), admin (also approves people).
- "Remove" cuts off access. They may keep anything they already downloaded.
- The free Supabase plan pauses after a week without use and has no automatic backups.
  Use "Download a backup" regularly.
- Once the team is using this site, stop editing the copy inside Claude: the two do not sync.

## Email links instead of Google (optional)
Connect an email (SMTP) service under Authentication > Emails, turn the Email provider on
with "Confirm email", then set `emailLinks: true` in `config.js`.

## Looking after it

- **Back up:** Team access > Download a backup. Keep the file private.
- **Undo damage:** Team access > Restore a backup. Records in the file go back to how they were; records added since stay.
- **Delete someone's account:** "Remove" only blocks them. To delete their name and email, go to Supabase > Authentication > Users, find them and choose Delete user. Names typed into school records or history must be edited by hand.
