# Zaiqa Restaurant Gahri Habibullah

Offline-first restaurant POS and management app with local storage, a SQLite sync service, and an Electron desktop wrapper.

## Run on the restaurant PC

1. Install Node.js 24 or newer and run `npm install`.
2. Build the web app with `npm run build`.
3. Start the desktop app with `npm run desktop`.
4. The desktop app starts the local SQLite sync server on port `47821`. Its database and generated sync token are stored separately from the installation in the OS app-data directory (`%APPDATA%/mehfil-restaurant-os/data` on Windows).
5. In Settings, copy the token from `sync-token.txt` on the restaurant PC. Keep this file private.

The app remains usable when offline. IndexedDB and local storage remain the local working copy; changes are sent to the server when connectivity returns. The server keeps a versioned snapshot in `restaurant.sqlite`. If two devices change data from the same revision, the app pauses automatic sync and asks whether to use the server copy or the current device copy.

## First launch for the restaurant

- There are no pre-filled staff accounts, ingredients, tables, orders, or expenses. The menu is preloaded from the restaurant's supplied menu; the three Mundi Kabab entries with unreadable prices stay unavailable until their prices are entered. After license activation, create the restaurant's first Owner username and password on the login screen. Add the Cashier account from Settings.
- Review the imported menu prices and the two cold-drink rate labels, then enter the real tables, recipes, opening stock, and ingredient costs before relying on inventory or profit reports.
- This release performs a one-time reset of existing device-local test data and app accounts. It preserves the license and connection settings. It does not silently erase the cloud snapshot: if cloud data differs after the reset, the Owner chooses whether to keep the online copy or start fresh across devices.
- Staff accounts are stored per device and are not part of cloud sync. Create the required Owner/Cashier account on each device.
- The installed mobile app name is **Zaiqa**. If an older name remains on the home screen, remove the old PWA shortcut and install it again after the update.

## Supabase cloud sync

The app can use Supabase as its shared snapshot server so the desktop app and mobile PWA can sync over different internet connections. The local PC server remains available as the default option. Supabase stores one versioned JSON snapshot containing restaurant data and inventory; each device continues to keep its own offline working copy. While the app is open and signed in to Supabase, updates are checked every 30 seconds and when the app regains internet or focus. Keep the restaurant PC app running for unattended sync; closing the app stops its sync worker. The restaurant's local Owner login is separate from Supabase sign-in, which must be connected once on each device. Simultaneous edits are surfaced as a conflict instead of silently overwriting one another.

1. Create a Supabase project and open its SQL Editor.
2. Run [`supabase/schema.sql`](./supabase/schema.sql) to create the snapshot and membership tables with Row Level Security (RLS).
3. In Supabase Authentication, create a staff user. Public sign-up is not needed; invite/create accounts only for staff.
4. Add the user as a restaurant member from the SQL Editor, replacing the email:
   ```sql
   insert into public.restaurant_members (user_id, role)
   select id, 'owner'
   from auth.users
   where lower(email) = lower('owner@example.com')
   on conflict (user_id) do update set role = excluded.role;
   ```
5. In the Owner's **Connection settings**, choose **Cloud account**, enter the cloud address and **publishable** (or legacy `anon`) key, then sign in with the restaurant's Supabase Auth email and password.
6. On the first device, if the cloud snapshot is empty, choose **Replace server with this device** to upload its local restaurant data. On other devices, choose **Use server copy on this device** when asked to pair, so they start with the same data.
7. For mobile access, host/serve the PWA over HTTPS, install it from the phone's browser, and configure the same Supabase project and a member account there.

Never put a Supabase `service_role` or secret key in this app. The publishable/anon key is intended for client apps only because the schema requires an authenticated user and RLS membership for snapshot access. Keep staff accounts restricted and back up the Supabase database. Supabase sign-in is separate from the app's local Owner/Cashier login; only users listed in `restaurant_members` can access the cloud snapshot.

## Cashier and order workflow

- Only owner and cashier accounts are enabled. Cashiers select a dine-in table before ordering, or choose takeaway/delivery without a table.
- Selecting a platter opens its default contents. The cashier can remove items, swap them, set the unspecified naan quantity on platters #3/#4, or add extra menu items. Equal/lower-priced swaps keep the platter price; upgrades add the price difference and extras are charged at their menu price. Customized contents appear on kitchen tickets and receipts.
- Delivery orders require the customer's name, phone number, and address. These details are saved with the order, shown on the kitchen display, and printed on the customer receipt.
- Cashiers choose a menu category, add dishes, change quantities and prices, apply a discount, and send the order to the kitchen display. Sending prints a kitchen ticket; only **Generate bill & print** prints a customer receipt.
- POS quantities can be entered to three decimal places (for example, 0.125 kabab); menu cards show the selected quantity and have direct plus/minus controls. Order-line buttons step by 0.125 for Mundi Kabab, 0.5 for half variants, and 1 for other items.
- Unpaid orders are grouped by dine-in table, takeaway, and delivery. Unpaid orders from earlier dates remain available in Credit / Debit and can be opened in POS to generate or edit a bill and collect payment.
- Expenses can be tagged daily or monthly. Each expense is counted on its recorded date for daily closing and appears once in its recorded calendar month; monthly expenses are not silently repeated on later dates.
- The POS category and search controls stay visible while scrolling through the menu. Adding items to an order already sent to the kitchen prints only newly added quantities; unchanged items are not repeated on the KOT.
- Cashiers can move an unpaid dine-in order to another free table. Tables can be assigned to configurable halls in Settings, and a table move prints a kitchen notice with the new location.
- **Generate bill & print** saves the final prices, discount, and optional tax percentage and locks them. After payment is received, the cashier selects Cash, Easypaisa, or Bank and presses **Mark paid**. Only paid orders are included in revenue and payment reports.
- Before payment, a cashier can edit a generated unpaid bill, remove items, apply an amount or percentage discount, and print the revised bill before marking it paid. Removed items remain deducted from stock because the kitchen may already have prepared them. Existing generated or paid bills can be printed again as copies without creating a new order or payment.
- Recent and report order rows are clickable. Paid orders show an “Already paid” notice; only **Generate bill & print** prints a customer receipt. Unpaid orders open in the POS with a **Mark paid** action.
- Takeaway and delivery buttons show their unpaid order lists. Dine-in orders remain available from their reserved table until paid or cancelled.
- A table is released only after its order is paid or cancelled. Cashiers can add tables in Settings; tables with active orders are protected and past orders remain in history.
- Closing asks for confirmation and shows today’s paid order count, sales, cash, Easypaisa, bank, submitted cash, and remaining cash before saving the daily closing. Saved daily reports can be opened and printed from Reports; weekly and monthly archive reports have a full-period preview and print/PDF action.
- Cancelling an unpaid order restores the exact recipe stock consumed by that order. Reprinting an unchanged ticket does not deduct stock again.

## Menu, inventory, and reports

- When adding a menu item, optional Half and Full prices create click-to-order serving-size cards. Recipes can be added while creating a dish or edited later; ingredient amounts are per full serving, and smaller serving variants use their configured recipe multiplier.
- Recipe ingredients can be selected from Inventory or created directly in the recipe editor. Newly created ingredients start with zero stock and zero cost; add opening stock and actual unit costs from Inventory before selling dishes that use them. Removing an ingredient from a recipe does not delete the inventory record.
- Menu categories can be typed while adding a dish. Existing category names are reused regardless of letter case; new names create new POS categories.
- New menu items have no default recipe. Set the restaurant's actual recipes and opening stock before using inventory figures for purchasing or service decisions. Items without a recipe do not deduct ingredients.
- Inventory deductions occur when an order is sent to the kitchen. Orders are blocked if their recipe would drive tracked stock below zero. Inventory value uses its saved unit costs, and recipe-based order costs use those costs when the order is created.
- Inventory can also be adjusted manually by adding stock, recording ingredient use, or setting a corrected stock count. Manual adjustments are kept in stock history.
- Cashiers can edit an item’s cart rate and discount before generating the bill; the generated bill freezes those prices and discount.
- “Other” expenses require a name. Reports can be viewed and printed for any selected date, and include order details, sales by payment channel, expenses, estimated item cost, and estimated profit.
- Paid and cancelled order details are retained for seven days, then pruned from the device and shared snapshot. Active orders and saved daily-closing summaries are kept; saved closings show their total revenue and profit/loss.
- Profit is estimated as paid sales minus logged expenses and item costs. Orders with recipes calculate item cost from their recipe quantities and the inventory unit costs saved when the order is created; dishes without recipes use their saved menu-item cost estimate. Enter actual opening stock, recipes, and unit costs before relying on inventory and profit figures.
- Older **Account** and **Card** payments are included under Bank in reports.

## Roles and access

- Owner: dashboard, reports, menu, inventory, and settings/account management; no POS or payment actions.
- Cashier: POS, expenses, reports, closing, menu, inventory, and settings.
- Account access is currently enforced by the app on each device, not by server-side role authentication. A sync token grants access to the shared restaurant snapshot; do not expose this service directly to an untrusted network.

## Connect another device on the restaurant network

- Keep the desktop app running on the main PC.
- On the other device, open `http://<restaurant-PC-LAN-address>:47821/`.
- In Settings, use `/api` as the server address and enter the token copied from the server PC.
- The sync server is bound to the local network. Use a trusted private network; do not expose this plain-HTTP endpoint to the public internet.

## Use on a phone or tablet

The same responsive app runs in a mobile browser and can be installed as a Progressive Web App (PWA); no separate mobile build is required. Serve it from an HTTPS address to enable installation and offline app-shell support. On Android, open the HTTPS address in Chrome and choose **Install app** or **Add to Home screen**. On iPhone or iPad, open it in Safari, tap **Share**, then **Add to Home Screen**. The local HTTP address above can be opened in a mobile browser on the restaurant network, but browsers generally require HTTPS to install it as an app.

The mobile app stores its working data on that device. Configure the same sync server address and access token in Settings to share restaurant data with the desktop; staff accounts and the active POS cart remain device-local. Data sync is polled every 30 seconds, not pushed instantly. The existing machine-specific activation requirement also applies on each device.

## Database and remote access

Use the local SQLite server for a trusted restaurant LAN, or configure Supabase cloud sync for devices on different networks. The local server's shared bearer token is not intended for public internet exposure. Supabase RLS protects the cloud snapshot, but all approved restaurant members can currently access the shared snapshot; the app's local role screen restrictions do not provide server-side role authorization.

## Develop

- `npm run backend` starts the API and serves the production build on port `47821`.
- `npm run dev` starts Vite on port `5173`; `/api` is proxied to the local backend.
- `npm run build` type-checks and builds the web app.
- `npm run desktop:build` builds the web app and opens it in Electron.
- `npm run dist:win` creates a Windows NSIS installer in `release/`.
- `npm run dist:portable` creates a portable Windows desktop executable in `release/`.

The backend creates `data/sync-token.txt` on first launch. Keep the token and SQLite database private, and back up the database regularly. Staff accounts remain local to each device; the sync service shares restaurant data and inventory, not account credentials or the active POS cart.

Financial values are estimates until the restaurant enters accurate opening stock, recipes, and item costs. New installations start with blank operating data; do not treat estimates as audited accounting data.

Windows packages are currently unsigned. Windows SmartScreen or an organization’s application-control policy may prevent running them; obtain a trusted code-signing certificate and have the device administrator approve the app for production deployment.
