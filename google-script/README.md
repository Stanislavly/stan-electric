# Google script setup

The website is a plain page, so it can't safely hold access to a calendar or an
Instagram account. This small script holds that access instead. It runs inside
your own Google account, for free, and does two things:

- lists open appointment times, adds bookings to Google Calendar, and sends one
  email to you and one to the customer
- lists the newest Instagram posts

## 1. Connect Google Calendar

Sign in to Google as **the account whose calendar should receive bookings**.

1. Open <https://script.google.com> and click **New project**.
2. Replace the contents of `Code.gs` with this folder's `Code.gs`.
3. Click **+** next to Files, choose **Script**, name it `Instagram`, and paste
   in this folder's `Instagram.gs`. Do the same with `Email.gs`. Save.
   All three files are needed, even if you don't use Instagram.
4. Click **Deploy > New deployment**, and choose **Web app** as the type.
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Click **Deploy** and allow access. Google may warn that the app isn't
   verified, because it is your own private script. Click **Advanced**, then
   **Go to (project name)**.
6. Copy the **Web app URL**, which ends in `/exec`. Open it in a browser: you
   should see `"ok":true` and a list of times.
7. In `index.html`, paste the URL between the quotes of `GOOGLE_SCRIPT_URL`.
8. Commit and push the website to the `main` branch. GitHub Pages updates the
   live site within a few minutes. Until then the live form can't show times.

Make one test booking on the website. Check that it appears in your calendar and
that the "New booking" email and the customer's email arrive, then delete it. If
there are no emails, check that you added `Email.gs`.

If the website moves to another address, change `SITE_URL` in `Email.gs`. The
emails load the logo and the texting page from there.

Customers aren't guests of the calendar event, so Google doesn't tell them if you
move or delete it. Text or call them about any change.

Working days, hours, appointment length and notice are at the top of `Code.gs`.
Anything marked "Busy" in the calendar blocks those times. For a day off, add an
all-day event and set it to **Busy**.

## 2. Connect Instagram

The Instagram account must be a professional one (Business or Creator). You can
switch for free in the Instagram app's settings.

1. At <https://developers.facebook.com/apps/creation/>, create an app. Choose the
   use case **Manage messaging & content on Instagram**, and connect a business
   portfolio. The next step isn't shown without one.
2. In the app's dashboard, open **Use cases > Manage messaging & content on
   Instagram > Customize > API setup with Unified login**.
3. Create a configuration. If it offers a token expiration, choose **Never**.
   With any other choice, you must repeat steps 4 to 6 before the token expires.
4. Under **Generate access tokens**, click **Add account** and invite your
   Instagram account as a tester.
5. On instagram.com, accept the invitation in **Settings > Website permissions >
   Apps and websites > Tester Invites**.
6. Back in the dashboard, click **Generate token** and copy it. It is shown only
   once.
7. In the Google script, open **Project Settings > Script properties** and add a
   property named `INSTAGRAM_TOKEN` with the token as its value.
8. Open your web app URL with `?feed=instagram` added to the end. You should see
   `"ok":true` and your posts. If not, the reason is under **Executions** in the
   Google script.

Treat the token like a password. Never put it in this repository, which is
public.

New posts appear on the website within about 10 minutes.

## 3. Text customers a confirmation

This needs no texting service. The text comes from your own phone. If your Google
script is older than this feature, [update it](#updating-the-script) first.

1. A customer books on the website.
2. On your phone, open the "New booking" email and tap **Text customer**.
3. Tap **Open Messages**. The number and message are filled in. Press send.

The button appears when the customer gives a US phone number. It opens
`text.html` on the live website, so until you publish that file the button shows
a "page not found" error. To change the message, edit
`ownerTextLink` in `Email.gs`.

## Updating the script

Update the script before you publish website changes that depend on it. If the
script needs new website files, such as the emails' `logo-light.png`, publish the
website first.

1. Open your existing project at <https://script.google.com>.
2. Replace the contents of `Code.gs`, `Email.gs` and `Instagram.gs` with this
   folder's versions. Add any file that is missing, as in part 1. Save.
3. Open `Code.gs`, choose `getCalendar` in the toolbar and click **Run**. The menu
   only lists functions from the open file. Allow access if Google asks.
4. Click **Deploy > Manage deployments**, then **Edit**, choose **New version**,
   and click **Deploy**. Don't use **New deployment**, which creates a different
   URL.
