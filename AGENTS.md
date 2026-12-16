<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

Campaign-scoped features should live in focused components keyed by campaign ID, reuse the authenticated browser client and theme tokens, and rely on database RLS for DM/member visibility so new tools do not alter unrelated existing screens.

New tables in `public` (and anything players can read or write) must also get the "verified accounts only" rule from migration 0022: after `ENABLE ROW LEVEL SECURITY`, add `SELECT public.require_verified_account('public.your_table');` in the same migration, so accounts that haven't verified their email can't use them.
