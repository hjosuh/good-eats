-- People can now take back their own reaction (and its selfie), matching the privacy policy.
-- reactions_delete_own (user_id = auth.uid()) already limits this to your own reaction; a selfie
-- still can't be cleared by an update, only removed along with the whole reaction.
grant delete on public.post_reactions to authenticated;
