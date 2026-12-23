-- Stand-ins for the parts of Supabase the migrations lean on. Loaded before the migrations.
\set ON_ERROR_STOP on
\o /dev/null
set client_min_messages = warning;
begin;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema storage;
create schema extensions;
create table auth.users (
  id uuid primary key,
  raw_user_meta_data jsonb default '{}',
  phone text,
  email text,
  banned_until timestamptz
);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth, storage to authenticated;
create table storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid,
  created_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
create schema net;
create table net.calls (url text, body jsonb, headers jsonb, at timestamptz default clock_timestamp());
create function net.http_post(
  url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
  timeout_milliseconds int default 5000
) returns bigint language sql as $$
  insert into net.calls (url, body, headers) values (url, body, headers) returning 1::bigint
$$;
create schema vault;
create table vault.decrypted_secrets (id uuid default gen_random_uuid(), name text, decrypted_secret text);
create function vault.create_secret(s text, n text) returns uuid language sql as $$
  insert into vault.decrypted_secrets (name, decrypted_secret) values (n, s) returning id
$$;
-- Supabase creates this publication; realtime migrations add tables to it.
set client_min_messages = error;
create publication supabase_realtime;
set client_min_messages = warning;
-- Supabase grants new public tables and functions to its API roles by default; migrations revoke where needed.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
