-- Ratings are honest reviews: anyone signed in can see anyone's scores, not only foodies.
-- Writes stay owner-only (insert/update/delete policies are unchanged).
alter policy place_ratings_select_own_or_foodies on public.place_ratings using (true);
alter policy place_ratings_select_own_or_foodies on public.place_ratings rename to place_ratings_select_authenticated;
