# CULTIVA Coffee & Company

A TypeScript / Next.js application for a café with pickup orders, walk-in POS, a one-cart-per-day event rental calendar, reusable equipment assignments, payments, analytics, and role-based Customer / Staff / Admin access. Staff and Admin require a password plus a TOTP code compatible with Google Authenticator. Customers sign in using a password. This is a first working version with placeholder branding, products, packages, images, and business copy to replace with client-approved details.

In **Reports → Sales trends**, Admin can view 7-, 30-, and 90-day analytics for completed café orders. These include sales trends, average order value, change from the previous equivalent period, top five coffee and meals by units, category sales, walk-in versus pickup performance, and orders by two-hour window in Philippine time. It also reports rental revenue and bookings by event date, and exports the selected period to CSV. New orders save the item category at sale time; older orders use the current catalog category for grouping. No demonstration sales are inserted. Café payment history stores each amount, method, reference, timestamp, and recording team member, including signed refund entries. Older orders retain their paid total but cannot recover references that were never stored. Gross sales stay based on completed order totals; collections reflect payments net of refunds.

## Setup locally

Use Node 22+ and PostgreSQL. Copy `.env.example` to `.env`, set `DATABASE_URL` to your PostgreSQL connection string, generate a fresh 32-byte hex `AUTH_ENCRYPTION_KEY`, and set `APP_URL` to the site origin. Do not commit `.env`.

```sh
npm ci
npx prisma migrate deploy
npm run db:seed
npm run admin:create
npm run build
npm start
```

`npm run admin:create` requires `ADMIN_EMAIL`, `ADMIN_PASSWORD` (8 characters or longer), and optionally `ADMIN_NAME` in the process environment. Alternatively, set a 64-character random hex `ADMIN_SETUP_TOKEN` and use the separate **Staff & Admin** sign-in page at `/operations/login` to set up the first Admin. The setup code works only while no Admin account exists. The owner chooses their email and password in the form, then enrolls Google Authenticator before the Admin workspace at `/operations` opens. Admin can create Staff accounts from **User access**. Staff and Admin recovery codes are shown once after setup. Store them safely. An Admin can reset an active Staff member’s password in User access after entering their own password, and may reset the Staff Authenticator when both device and recovery codes are unavailable. The temporary password is shown once, all Staff sessions are revoked, and the Staff member must enroll a new Authenticator if reset. Share the temporary password through a trusted channel and have the Staff member change it in Account & security.

### Changing access and recovering accounts

In **More tools → User access**, locate the active account by email and choose **Change role**. Verify the person's identity before granting access. Confirm with your own Admin password. You cannot change your own role. A Customer promotion requires a different team password because public registration does not establish control of the email address. Share that password privately. The employee signs in at `/operations/login`, enrolls in Google Authenticator, saves the recovery codes and changes the password. Switching between Staff and Admin keeps the enrolled Authenticator. Switching to Customer clears team credentials for the second factor. Role changes sign the account out everywhere, revoke reset links, preserve the account ID and record an audit event.

Customers can open **My profile → Create recovery code**, confirm their password and store the private code in a password manager. Use it through **Forgot password?** on the customer sign-in page. A replacement code, successful reset or password change invalidates the previous code. Save a fresh one after resetting. Email recovery requires the Resend configuration below.

### Managing the menu

Open **Menu → Manage categories** to add or rename a category and choose whether future sales count toward the top coffee or meal rankings. Every sale still counts toward category totals. Renaming updates existing product assignments and preserves past order labels. Empty categories stay out of customer filters and can be removed if another category remains.

Admins can edit menu names, prices, availability, and photos in **Menu & packages**. Uploaded JPEG, PNG, and WebP photos are capped at 1 MB and stored in PostgreSQL, so they survive web service restarts. The original sample photos remain available as choices.

For local development with an existing PostgreSQL service, use `npm run dev:app`. `npm run dev` is a preview helper that starts a local ephemeral database and serves the production build if no `DATABASE_URL` is set; it is not the production process. To run the automated checks: `npm test`, `npm run typecheck`, `npm run build`, and `node scripts/integration-test.mjs` (the latter starts an isolated local PostgreSQL process and the production app).

## Pickup scheduling, rental quotes, and notifications

Customers select an available 30-minute pickup slot up to 14 Philippine calendar days ahead. Availability is rechecked under a database lock when the order is placed, so concurrent checkouts cannot exceed the configured capacity. Staff and Admin have a preparation board with live due timers, and Admin can edit each weekday's pickup opening hours, closing hours, and orders per slot under **Pickup hours**. Use **Save all pickup hours** to apply the entire week together. If a new schedule conflicts with an active order or another Admin has changed it, no days are overwritten. An open bag refreshes availability every 15 seconds while visible, on returning to the tab and after a failed checkout. The initial schedule is 08:00–18:00, five orders per 30-minute slot, every day; change those defaults in Admin to match actual service.

Admin can set a fixed transport fee per coffee cart package in **Menu & packages**. Each new reservation stores the package price and fee separately, displays the combined total, 50% deposit, and remaining balance. Earlier reservations retain their original totals and show a zero fee.

Order creation, order status changes, cart requests, and cart status changes appear in customer in-app **Updates** (alongside My Orders/My Reservations). If email is configured, the same key events are sent by email after saving the database change. Email failures are logged without undoing an order or booking.

## Railway deployment

Create a **new, separate** Railway project and connect a GitHub repository containing this code. Add a PostgreSQL database to the project. On the web service set:

- `DATABASE_URL`: reference the Railway PostgreSQL connection string.
- `AUTH_ENCRYPTION_KEY`: a fresh 64-character random hex string, kept private.
- `APP_URL`: the exact public HTTPS origin for this site.
- `ADMIN_SETUP_TOKEN`: a separate random 64-character hex one-time setup code. Never commit it. Remove this variable from Railway after the first Admin is created.
- `NODE_ENV`: `production`.
- `RESEND_API_KEY` and `RESET_FROM_EMAIL`: optional customer password recovery email. Set `UPDATES_FROM_EMAIL` to an approved sender on the same verified domain for customer order and booking notifications (or reuse `RESET_FROM_EMAIL`). Verify the sender domain in Resend, use its API key, and set `RESET_FROM_EMAIL` to an address on that domain. Without both variables, **Forgot password?** offers saved customer codes only. Staff and Admin continue using Authenticator recovery codes and Admin-mediated Staff recovery. Customer reset links expire after 30 minutes, work once, and revoke previous sessions. Never commit the key.

Build: `npm run build`. Start: `npm start`. Pre-deploy command: `npm run db:migrate && npm run db:seed` (seed upserts sample catalog without overwriting existing edits). Set the web service public domain, set `APP_URL` to that origin, and redeploy. For the first Admin, open `/operations/login`, choose **Set up the first Admin account**, and enter the setup code from the Railway variable, your own email, and your own password. Complete Google Authenticator enrollment and save the one-time recovery codes. Then remove `ADMIN_SETUP_TOKEN` from Railway. Ensure you can sign in, create a Staff account, and complete a test order and booking before launch. Railway's managed Postgres needs backups and your project's cost settings reviewed before handling live client data.

## Business assumptions to confirm

- One cart can serve one event per Philippine calendar day. Pending booking requests do not hold the date; a verified 50% deposit and Admin confirmation make it unavailable. Dates manually blocked by Admin are also unavailable.
- Event dates are shown publicly without customer names. Frontend and backend both enforce availability; confirmation serializes competing bookings in PostgreSQL.
- Orders are for pickup or in-person POS. Customers see a five-stage progress tracker in My Orders, and customer and operations order and reservation lists refresh roughly every five seconds while the page is visible. Reservation requests and status changes create in-app updates in the relevant account; updates refresh every 15 seconds while the page is visible. These updates do not send email or SMS. Staff records payments manually; rental payments are recorded by Admin after verification. No online payment gateway or automatic ingredient deduction is included.
- Reusable cups, glasses, trays, and pitchers are tracked by assignments and returned condition. Staff manually records the return; no inventory changes arise from coffee or meal orders.
- Initial products, prices, packages, and images are demonstration content. Business name and address, policies, packaging, transport fees, actual product photos, payment instructions, and accessibility copy require client approval.

## Security behavior

Customer self-registration always creates a CUSTOMER account. Only Admin creates STAFF or ADMIN accounts. Privileged sessions remain unverified until a valid TOTP or one-time recovery code is submitted. TOTP secrets use AES-GCM encryption, recovery codes are stored as hashes, sessions are opaque and stored server-side, and operations are checked against the role on every API request. Reservation confirmation and asset assignments use PostgreSQL transaction locks. All mutations reject cross-origin JSON requests. Deploy behind HTTPS with a strong encryption key; changing that key invalidates stored authenticator secrets and will require a controlled recovery process.

## The operations workspace

Open `/operations/login` with a Staff or Admin account. Team accounts require Google Authenticator and passwords of at least eight characters. Customer registration and password changes retain the twelve-character minimum.

- Admin opens on **Dashboard**. Select a daily summary or a task to open the matching records. The bell opens Updates. **Reports → Sales trends** contains the original charts and top five rankings. Use **Reports → Business reports** for detailed figures and exports.
- Select **More tools** to browse the remaining Admin pages or use **Find a page** to search the entire workspace. Staff keep their existing sidebar. **Staff permissions** controls access for the Staff role. Admin keeps all actions. **My shift** shows payments recorded by the signed-in operator on the selected Philippine calendar day. Older entries without an operator ID may appear only in the shop totals.
- After publishing the owner’s changes, open **More tools → Workspace settings** and choose **Hide website editors**. This hides Website content and Website photos for all Admin accounts and blocks edits from open tabs. Save or publish unfinished work first. Public pages, published photos and saved drafts are retained. Promotions, Reviews, menu images and GCash controls remain available. Choose **Show website editors** in the same place to edit again.
- Under **More tools → Marketing → Website content**, edit the homepage, contact details, FAQs, agreement, banner and business rules. Save a private draft, preview the text and publish it. **Restore previous version** loads the previous published text and rules into the editor. Publish again to restore them. Upload the logo, home, cart, story and package images separately in **Website photos**. Each photo publishes independently. Featured items come from **Menu**.
- Under **More tools → Finance → Payment settings**, upload the matching owner QR and number together to offer GCash at pickup checkout. Verify actual transfers in the owner's GCash account before recording any payment. A submitted reference alone never marks an order paid. Staff can return a reference with a reason. The customer receives a notification. Admin handles refunds and rental payments.
- Set product add-ons in **Product options**. Each group allows a single choice. A voucher can require specific products. Earn rates and extra rental charges default to off. Every redeemed point is worth ₱1. A cancellation restores redeemed points. A refund reduces earned points proportionally, down to a balance of zero.
- Pickup slots use the published preparation lead time. For rentals the quote includes package, transport and added hours. Calendar reminders are downloaded as ICS files. Reusable items are assigned and returned manually. There is no ingredient inventory or automatic stock consumption.
- **Daily closing** compares payment records with counted amounts. Resolve any discrepancy or provide a note. Admin can reopen a closed day. **Business reports** distinguishes completed sales by order or event date from collections by payment date. Estimated earnings use paid balances on completed transactions less recorded expenses. Unentered costs are excluded. The Excel export and Print / PDF use the selected period.
- Suggestions use up to 1,000 completed baskets with at least three co-purchases. FAQ results are ranked from published answers and catalog text. The seven-day estimate averages up to eight matching weekdays, treating missing sales dates within the history as zero. It needs four weeks of history and at least 14 sales dates. Text sentiment is an experimental local model trained on earlier written ratings, with at least ten positive and ten negative examples. No external model receives customer data.

## Encrypted application recovery

The operator commands below are for a small shop. They hold a full snapshot in memory. They run from a trusted machine with database access and are separate from Railway volume backups. The application archive contains customer information, account records, menu images, settings, orders, reservations, payment history and equipment. Active sessions, password reset links and throttle counters are excluded. Keep archives off the web host and out of version control.

1. Securely provision a random, separate 32-byte hexadecimal `CULTIVA_BACKUP_KEY` through the operator's secret manager. Retain the original `AUTH_ENCRYPTION_KEY` separately for Authenticator recovery. Neither key is included in the archive.
2. With `DATABASE_URL` pointing to the source, run `npm run db:backup -- /private/path/unique-name.cultiva`. Existing files are never overwritten. For scheduled copies run this command on a trusted scheduler with a new dated filename each time. Check exit status, retention and off-host storage. Installing the code does not activate a schedule.
3. To test a restore, create an empty PostgreSQL database, use the same code revision and apply migrations to that new database only. Do not run the seed. Set `CULTIVA_RESTORE_URL` to that database and use the archive key with `npm run db:restore -- /private/path/unique-name.cultiva`. Restore rejects a populated destination and mismatched migrations. Verify restored counts, credentials and images before switching services. Restore does not switch the live database.

The integration suite runs a backup and recovery exercise in disposable PostgreSQL databases. Run `npm run build` before `node scripts/integration-test.mjs`.


## Guest pickup (off by default)

**More tools → Order settings** shows SMS and GCash readiness. Only Admin can change the guest limits and switch. Guest ordering requires both an SMS key and the shop's GCash QR and number, even if cash is allowed. The default guest limit is ₱1,000 and the default GCash reference window is 15 minutes. Registered customer checkout, POS, rental accounts and team Authenticator enrollment keep their current workflows.

- When the shop is ready, use the Railway service secret settings for `SEMAPHORE_API_KEY`. An optional `SEMAPHORE_SENDERNAME` selects an approved sender. The readiness indicator checks presence only. Confirm sender approval, credits and delivery on a controlled number before enabling the feature publicly. Never paste keys into chat, Admin forms or source control.
- Guest checkout uses the Semaphore OTP endpoint with a six-digit code, five-minute expiration, five attempts per challenge, a 60-second resend delay, and per-number, per-source and global send limits. Verification provides a single-use ten-minute checkout grant. The service sends the mobile number to the SMS provider and stores a keyed digest for abuse prevention and one-active-order enforcement. Keep the authentication encryption key stable. Update the shop's privacy notice before activation.
- GCash orders remain on hold until staff verifies the full transaction. Staff must compare the submitted reference and amount against the receiving account. Submitting a reference pauses expiry. Returning a reference opens a fresh window. The Node server sweeps overdue unpaid orders every 30 seconds, with additional checks on order and slot access. The optional cash setting allows preparation before payment. All orders must be paid before completion.
- Guests should save the private tracking link shown after checkout. Its random token is in the URL fragment and is sent in POST bodies only. The link works for 30 days. It shows a collection QR and code when ready. On completion staff can enter the code or use a keyboard-style QR reader. It is separate from the SMS code. Turning off guest checkout preserves existing tracking and payment submissions.
- The integration suite preloads a local SMS double only inside its disposable server. No provider credentials or live SMS are used. The encrypted archive includes guest pickup records and excludes verification challenges. Apply migrations before deploying, and use matching schema versions for backups and restores.
