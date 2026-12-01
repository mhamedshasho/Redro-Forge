create extension if not exists pgcrypto with schema extensions;

create table if not exists public.forge_device_pairings (
  id uuid primary key,
  code_hash text not null unique,
  poll_secret_hash text not null,
  device_name text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  claimed_at timestamptz,
  device_id uuid,
  pc_token_hash text,
  pc_token_ciphertext text,
  pc_token_delivered_at timestamptz
);

create table if not exists public.forge_devices (
  id uuid primary key,
  device_name text not null,
  phone_token_hash text not null unique,
  pc_token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index if not exists forge_device_pairings_expiry_idx on public.forge_device_pairings (expires_at);
create index if not exists forge_devices_expiry_idx on public.forge_devices (expires_at);

alter table public.forge_device_pairings enable row level security;
alter table public.forge_devices enable row level security;

revoke all on public.forge_device_pairings from anon, authenticated;
revoke all on public.forge_devices from anon, authenticated;
grant all on public.forge_device_pairings to service_role;
grant all on public.forge_devices to service_role;

create or replace function public.forge_pairing_start(
  p_id uuid,
  p_code_hash text,
  p_poll_secret_hash text,
  p_device_name text,
  p_expires_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if length(p_code_hash) <> 64 or length(p_poll_secret_hash) <> 64 then
    raise exception 'invalid credential hash';
  end if;
  insert into public.forge_device_pairings(id, code_hash, poll_secret_hash, device_name, expires_at)
  values (p_id, p_code_hash, p_poll_secret_hash, left(coalesce(nullif(trim(p_device_name), ''), 'Windows PC'), 80), p_expires_at);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.forge_pairing_claim(
  p_code_hash text,
  p_device_id uuid,
  p_phone_token_hash text,
  p_pc_token_hash text,
  p_pc_token_ciphertext text,
  p_device_expires_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pair public.forge_device_pairings%rowtype;
begin
  select * into v_pair
  from public.forge_device_pairings
  where code_hash = p_code_hash and claimed_at is null and expires_at > now()
  for update;
  if not found then
    raise exception 'Pairing code is invalid, expired, or already used';
  end if;
  insert into public.forge_devices(id, device_name, phone_token_hash, pc_token_hash, expires_at)
  values (p_device_id, v_pair.device_name, p_phone_token_hash, p_pc_token_hash, p_device_expires_at);
  update public.forge_device_pairings
  set claimed_at = now(), device_id = p_device_id,
      pc_token_hash = p_pc_token_hash, pc_token_ciphertext = p_pc_token_ciphertext
  where id = v_pair.id;
  return jsonb_build_object('ok', true, 'device_id', p_device_id, 'device_name', v_pair.device_name);
end;
$$;

create or replace function public.forge_pairing_status(
  p_pairing_id uuid,
  p_poll_secret_hash text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pair public.forge_device_pairings%rowtype;
begin
  select * into v_pair from public.forge_device_pairings
  where id = p_pairing_id and poll_secret_hash = p_poll_secret_hash
  for update;
  if not found or v_pair.expires_at <= now() then
    raise exception 'Pairing request not found or expired';
  end if;
  if v_pair.claimed_at is null then
    return jsonb_build_object('ok', true, 'status', 'pending', 'expires_at', v_pair.expires_at);
  end if;
  if v_pair.pc_token_delivered_at is not null or v_pair.pc_token_ciphertext is null then
    raise exception 'PC credential was already delivered';
  end if;
  update public.forge_device_pairings
  set pc_token_delivered_at = now(), pc_token_ciphertext = null
  where id = p_pairing_id;
  return jsonb_build_object('ok', true, 'status', 'paired', 'device_id', v_pair.device_id, 'pc_token_ciphertext', v_pair.pc_token_ciphertext);
end;
$$;

create or replace function public.forge_device_verify(p_token_hash text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'device_id', id,
    'device_name', device_name,
    'role', case when phone_token_hash = p_token_hash then 'phone' else 'pc' end,
    'expires_at', expires_at
  )
  from public.forge_devices
  where (phone_token_hash = p_token_hash or pc_token_hash = p_token_hash)
    and revoked_at is null and expires_at > now()
  limit 1;
$$;

create or replace function public.forge_device_revoke(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_device_id uuid;
begin
  select id into v_device_id from public.forge_devices
  where (phone_token_hash = p_token_hash or pc_token_hash = p_token_hash)
    and revoked_at is null and expires_at > now()
  for update;
  if v_device_id is null then
    raise exception 'Device token is invalid or expired';
  end if;
  update public.forge_devices set revoked_at = now() where id = v_device_id;
  update public.forge_device_pairings
  set pc_token_ciphertext = null
  where device_id = v_device_id;
  return jsonb_build_object('ok', true, 'revoked', true);
end;
$$;

revoke all on function public.forge_pairing_start(uuid,text,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.forge_pairing_claim(text,uuid,text,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.forge_pairing_status(uuid,text) from public, anon, authenticated;
revoke all on function public.forge_device_verify(text) from public, anon, authenticated;
revoke all on function public.forge_device_revoke(text) from public, anon, authenticated;
grant execute on function public.forge_pairing_start(uuid,text,text,text,timestamptz) to service_role;
grant execute on function public.forge_pairing_claim(text,uuid,text,text,text,timestamptz) to service_role;
grant execute on function public.forge_pairing_status(uuid,text) to service_role;
grant execute on function public.forge_device_verify(text) to service_role;
grant execute on function public.forge_device_revoke(text) to service_role;
