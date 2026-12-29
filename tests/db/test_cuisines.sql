-- Spots are labeled from their name and the map, reviewers can correct the label, and the filter finds kinds within a cuisine.
select pg_temp.assert_true(private.guess_cuisine(name) is not distinct from want, 'guess for ' || name)
from (values
  ('Tatsu Ramen', 'ramen'), ('Heytea Gelato Lab+', 'boba'), ('Villa''s Tacos Grand Central Market', 'mexican'),
  ('Rōk Coffee and Tea - West Village', 'cafe'), ('McDonald''s', 'fast food'), ('Taqueria La Doña', 'mexican'),
  ('Ben & Jerry’s', 'ice cream'), ('Crème Brûlée Pâtisserie', 'bakery'), ('Chili''s Grill & Bar', null), ('Somewhere', null)
) as t (name, want);
select pg_temp.assert_true(private.guess_cuisine('Joe', array['regional', 'coffee_shop']) = 'cafe', 'map tags label a spot');
select pg_temp.assert_true(private.guess_cuisine('Joe', null, 'nightlife') = 'bar', 'so does its kind of place');

select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
-- The way older versions of the app add a spot, then the newer way.
select public.upsert_place(p_source_id => 'N901', p_name => 'Tatsu Ramen', p_lat => 10, p_lng => 10, p_address => null);
select public.upsert_place(p_source_id => 'N902', p_name => 'Rok Coffee', p_lat => 10.1, p_lng => 10, p_address => null);
select public.upsert_place(p_source_id => 'N903', p_name => 'Iru', p_lat => 10.2, p_lng => 10, p_address => null);
select public.upsert_place('N904', 'Momo Palace', 10.3, 10, null, null, 'restaurant');
reset role;
select pg_temp.assert_true((select cuisine = 'ramen' from public.places where source_id = 'N901'), 'a new spot is labeled');
select pg_temp.assert_true((select cuisine is null from public.places where source_id = 'N903'), 'or left blank');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select public.upsert_place('N903', 'Iru', 10.2, 10, null, array['korean']);
reset role;
select pg_temp.assert_true((select cuisine = 'korean' from public.places where source_id = 'N903'), 'the map fills a blank in');

select pg_temp.assert_true(private.cuisine_within('ramen', 'japanese') and not private.cuisine_within('japanese', 'ramen'),
  'ramen is japanese, not the other way around');

create function pg_temp.review(p_ref text, p_user uuid, p_cuisine text) returns void language plpgsql as $$
declare
  photos text[];
begin
  insert into public.place_ratings (user_id, place_id, score)
  select p_user, id, 4.5 from public.places where source_id = p_ref on conflict do nothing;
  photos := array[p_user || '/' || gen_random_uuid() || '.jpg', p_user || '/' || gen_random_uuid() || '.jpg'];
  insert into storage.objects (bucket_id, name) select 'review-photos', unnest(photos);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  insert into public.place_reviews (user_id, place_id, body, photos, cuisine)
  select p_user, id, 'so good', photos, p_cuisine from public.places where source_id = p_ref;
end;
$$;
select pg_temp.review('N902', 'a0000000-0000-4000-8000-000000000001', 'japanese');
select pg_temp.assert_true((select cuisine = 'cafe' from public.places where source_id = 'N902'), 'a coffee shop stays a cafe');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select array_agg(name) = array['Rok Coffee'] from public.explore_places(9, 9, 11, 11, 'japanese')),
  'the filter still finds it by its review');
select pg_temp.assert_true((select array_agg(name) = array['Rok Coffee'] from public.explore_places(9, 9, 11, 11, 'cafe')),
  'and by its label');
reset role;
select pg_temp.review('N902', 'b0000000-0000-4000-8000-000000000002', 'japanese');
select pg_temp.review('N902', 'c0000000-0000-4000-8000-000000000003', 'japanese');
select pg_temp.assert_true((select cuisine = 'japanese' from public.places where source_id = 'N902'), 'three reviewers can change it');
select pg_temp.review('N904', 'a0000000-0000-4000-8000-000000000001', 'other');
select pg_temp.assert_true((select cuisine = 'nepalese' from public.places where source_id = 'N904'), '"other" does not hide what is known');
select pg_temp.review('N901', 'a0000000-0000-4000-8000-000000000001', null);
select pg_temp.assert_true((select cuisine = 'ramen' from public.places where source_id = 'N901'), 'a review without a cuisine keeps the label');
select pg_temp.review('N903', 'b0000000-0000-4000-8000-000000000002', 'seafood');
select pg_temp.assert_true((select cuisine = 'seafood' from public.places where source_id = 'N903'), 'reviewers win otherwise');
select pg_temp.as_user('a0000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((select array_agg(name order by name) = array['Rok Coffee', 'Tatsu Ramen']
  from public.explore_places(9, 9, 11, 11, 'japanese')), 'japanese finds ramen too');
reset role;
-- Leave nothing behind for the checks that count reviews.
delete from public.places where source_id in ('N901', 'N902', 'N903', 'N904');
