-- A reaction selfie can be replaced but never cleared.
create function public.keep_reaction_selfie()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.photo_path is not null and new.photo_path is null then
    raise exception 'A reaction selfie can be replaced but not removed'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function public.keep_reaction_selfie() from public, anon, authenticated;

create trigger post_reactions_keep_selfie
  before update on public.post_reactions
  for each row execute function public.keep_reaction_selfie();
