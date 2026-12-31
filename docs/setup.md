# Going live

Until these steps are done, Stocki runs as a demo and saves only in the browser.

1. **Choose a database.** Create a Supabase project, or use an existing one. All Stocki tables and functions
   start with `stk_`.
2. **Create the tables.** Run `supabase/schema.sql` in the SQL Editor.
3. **Create the business.** Open `supabase/bootstrap.sql`, set the business name and the owner's email, then run it once.
4. **Check sign-in** under Authentication:
   - Email sign-in is on, and **Confirm email stays on**. Access is given by email address, so without this check
     anyone could sign up with a colleague's address and get in.
   - The Site URL and Redirect URLs contain the address where Stocki runs. In a project shared with another app,
     only add a Redirect URL and leave the Site URL alone.
5. **Connect the app.** Put the project URL and the **publishable** key in `site/config.js`, on a branch, with a pull request.
   The publishable key is meant to be public. Never use the `service_role` or secret key here.
6. **Sign in.** The owner opens Stocki, chooses "Create my account" with the address from step 3, and confirms the email.
7. **Add the team** in Settings, Team. Each person creates an account with the address you added.
8. **Add the stock.** Import a CSV in Settings, Data, or start with a count.

## Roles
| Role | Can do |
|---|---|
| Owner | Everything, including the team |
| Manager | Everything except the team |
| Staff | Receive, use, waste, transfer, count |
| Viewer | Look only |

The database enforces these roles, not only the screens.

## Importing items
The first row holds the column names. Only `name` is required. Also understood: `sku`, `barcode`, `category`, `unit`,
`pack`, `cost`, `min`, `max`, `supplier`, `place`, `use by`, `stock`. Comma, semicolon and tab files all work.
Existing items are matched by code, then by name, and updated. Their stock is not changed.
A number such as `1,200` is only accepted when the rest of the file shows which decimal mark it uses.

## Working together
Several people can work at once, also on the same stock count. When two people change the same thing, the first one
saved wins and the other is told. On one device, live Stocki runs in one browser tab at a time.

## Sales from Restobar or a till
Recipes, Record sales, Import a CSV file: a list with the columns `name` and `qty`. The name must match the recipe name.
There is no automatic link to Restobar yet.
