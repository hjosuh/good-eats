-- Reactions are permanent: people can change the emoji or retake the selfie, but not remove the reaction.
revoke delete on public.post_reactions from authenticated;
