-- Persistent flow is opt-in. Never promote a seven-day grant to continuing consent.
alter table public.albums
  add column client_name text not null default '' check(length(client_name)<=200),
  add column event_date date,
  add column updated_at timestamptz not null default now(),
  add column revision bigint not null default 1,
  add column authored_revision bigint not null default 1,
  add column exported_revision bigint,
  add column last_exported_at timestamptz,
  add column qr_size_mm smallint not null default 25 check(qr_size_mm in (20,25,30,40,50)),
  add column orientation text not null default 'portrait' check(orientation in ('portrait','landscape')),
  add column print_captions boolean not null default true;
grant insert(client_name,event_date,qr_size_mm,orientation,print_captions),
 update(client_name,event_date,qr_size_mm,orientation,print_captions) on public.albums to authenticated;
alter table public.videos add column association_state text not null default 'reassign_required'
 check(association_state in ('reassign_required','reconnect_required','processing','private','unavailable','ready'));

create table videoalbum_private.album_connections (
 id uuid primary key,
 owner_id uuid not null unique references auth.users(id) on delete cascade,
 consented_at timestamptz not null default clock_timestamp(),
 channel_id text check(channel_id ~ '^UC[A-Za-z0-9_-]{22}$'),
 channel_title text check(length(channel_title)<=200),
 refresh_cipher text, key_id text not null check(length(key_id) between 1 and 100),
 last_fetched_at timestamptz,
 refresh_after timestamptz,
 expires_at timestamptz not null default clock_timestamp()+interval '10 minutes',
 last_attempt_at timestamptz,
 failure_count integer not null default 0,
 unique(id,owner_id),
 check((refresh_cipher is null)=(channel_id is null))
);
create table videoalbum_private.album_oauth (
 state_hash text primary key check(state_hash ~ '^[0-9a-f]{64}$'),
 connection_id uuid not null references videoalbum_private.album_connections(id) on delete cascade,
 verifier_cipher text not null, expires_at timestamptz not null default clock_timestamp()+interval '10 minutes'
);
create table public.saved_video_associations (
 video_id uuid primary key,
 owner_id uuid not null,
 album_id uuid not null,
 connection_id uuid not null,
 provider_video_id text not null check(provider_video_id ~ '^[A-Za-z0-9_-]{11}$'),
 provider_title text not null check(length(provider_title)<=200),
 thumbnail_url text check(thumbnail_url ~ '^https://i\.ytimg\.com/vi/[A-Za-z0-9_-]{11}/[A-Za-z0-9_.-]+$'),
 duration_seconds numeric check(duration_seconds>0),
 visibility text not null check(visibility in ('public','unlisted','private')),
 processing text not null check(processing in ('succeeded','processing','failed')),
 verified_at timestamptz not null,
 refresh_after timestamptz not null,
 expires_at timestamptz not null,
 foreign key(video_id,album_id,owner_id) references public.videos(id,album_id,owner_id) on delete cascade,
 foreign key(connection_id,owner_id) references videoalbum_private.album_connections(id,owner_id) on delete cascade,
 unique(album_id,provider_video_id),
 check(refresh_after<expires_at and expires_at<=verified_at+interval '30 days')
);
create index saved_association_refresh on public.saved_video_associations(refresh_after);
create index saved_association_expiry on public.saved_video_associations(expires_at);
alter table public.saved_video_associations enable row level security;
revoke all on public.saved_video_associations from public,anon,authenticated;
grant select on public.saved_video_associations to authenticated;
grant all on public.saved_video_associations to service_role;
create policy saved_owner on public.saved_video_associations for select to authenticated using(
 owner_id=(select auth.uid()) and expires_at>statement_timestamp() and exists(
 select 1 from public.videos v where v.id=video_id and v.owner_id=saved_video_associations.owner_id));

alter table public.upload_workflows add column continuing_connection_id uuid
 references videoalbum_private.album_connections(id) on delete cascade;
create table videoalbum_private.album_export_preparations (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 album_id uuid not null,
 revision bigint not null,
 ready_count integer not null check(ready_count>0),
 prepared_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '5 minutes',
 acknowledged_at timestamptz,
 foreign key(album_id,owner_id) references public.albums(id,owner_id) on delete cascade
);
-- No provider fields in output receipts; old files do not change when an album is edited.
create table public.album_exports (
 id uuid primary key references videoalbum_private.album_export_preparations(id) on delete cascade,
 owner_id uuid not null,
 album_id uuid not null,
 revision bigint not null,
 ready_count integer not null,
 created_at timestamptz not null default clock_timestamp(),
 foreign key(album_id,owner_id) references public.albums(id,owner_id) on delete cascade
);
alter table public.album_exports enable row level security;
revoke all on public.album_exports from public,anon,authenticated;
grant select on public.album_exports to authenticated;
grant all on public.album_exports to service_role;
create policy export_owner on public.album_exports for select to authenticated using(owner_id=(select auth.uid())
 and exists(select 1 from public.albums a where a.id=album_id and a.owner_id=album_exports.owner_id));

-- Serialize all authored/association writes on the owner and album before touching entries.
create function videoalbum_private.album_revision() returns trigger
language plpgsql security definer set search_path='' as $$
declare a uuid; o uuid;
begin
 if tg_table_name='albums' then
  perform 1 from auth.users where id=old.owner_id for update;
  if (new.title,new.client_name,new.event_date,new.qr_preset_id,new.sort_order,new.qr_size_mm,new.orientation,new.print_captions)
   is distinct from (old.title,old.client_name,old.event_date,old.qr_preset_id,old.sort_order,old.qr_size_mm,old.orientation,old.print_captions) then
   new.revision:=old.revision+1; new.authored_revision:=old.authored_revision+1; new.updated_at:=clock_timestamp();
  end if;
  return new;
 end if;
 if tg_table_name='saved_video_associations' and tg_op='UPDATE' then
 if (new.connection_id,new.provider_video_id,new.provider_title,new.visibility,new.processing) is not distinct from
 (old.connection_id,old.provider_video_id,old.provider_title,old.visibility,old.processing) then return new; end if;
 end if;
 if tg_op='DELETE' then a:=old.album_id; o:=old.owner_id; else a:=new.album_id; o:=new.owner_id; end if;
 perform 1 from auth.users where id=o for update;
 if tg_table_name='videos' then
  if tg_op in ('INSERT','DELETE') then
   update public.albums set authored_revision=authored_revision+1 where id=a and owner_id=o;
  elsif (new.caption,new.sort_order) is distinct from (old.caption,old.sort_order) then
   update public.albums set authored_revision=authored_revision+1 where id=a and owner_id=o;
  end if;
 end if;
 update public.albums set revision=revision+1,updated_at=clock_timestamp() where id=a and owner_id=o;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
create trigger album_revision before update on public.albums for each row execute function videoalbum_private.album_revision();
create trigger entry_revision before insert or update or delete on public.videos for each row execute function videoalbum_private.album_revision();
create trigger association_revision before insert or update or delete on public.saved_video_associations for each row execute function videoalbum_private.album_revision();
create function videoalbum_private.erased_association() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.videos set association_state=case when exists(select 1 from videoalbum_private.album_connections where id=old.connection_id and expires_at>clock_timestamp()) then 'reassign_required' else 'reconnect_required' end where id=old.video_id;
 return old;
end $$;
create trigger erased_association after delete on public.saved_video_associations for each row execute function videoalbum_private.erased_association();

-- Existing request APIs stay callable, but all new uploads are Unlisted, including retries.
create or replace function public.request_upload(
  p_workflow_id uuid, p_video_id uuid, p_idempotency_key uuid, p_upload_title text,
  p_requested_visibility text default 'unlisted', p_confirm_public boolean default false,
  p_upload_description text default ''
) returns uuid language plpgsql security definer set search_path = '' as $$
declare w public.upload_workflows; j public.upload_jobs; reserved uuid;
begin
  select * into w from public.upload_workflows where id = p_workflow_id and owner_id = auth.uid() for update;
  if not found or w.expires_at <= clock_timestamp() or not exists (
    select 1 from public.profiles where owner_id = auth.uid() and deletion_requested_at is null
  ) or not exists (
    select 1 from public.videos where id = p_video_id and owner_id = auth.uid() and album_id = w.album_id
  ) then
    raise exception 'Workflow unavailable' using errcode = '42501';
  end if;
  if p_requested_visibility <> 'unlisted' or p_requested_visibility is null
    or p_confirm_public is null or (p_requested_visibility = 'public' and not p_confirm_public) then
    raise exception 'unlisted_upload_required' using errcode = '23514';
  end if;
  reserved := gen_random_uuid();
  insert into videoalbum_private.upload_idempotency(owner_id, idempotency_key, workflow_id, job_id)
    values (auth.uid(), p_idempotency_key, w.id, reserved) on conflict do nothing;
  if not found then
    select u.* into j from public.upload_jobs u where owner_id = auth.uid() and idempotency_key = p_idempotency_key;
    if not found or (j.workflow_id, j.video_id, j.upload_title, j.upload_description, j.requested_visibility)
      is distinct from (w.id, p_video_id, p_upload_title, p_upload_description, p_requested_visibility) then
      raise exception 'Idempotency key already used' using errcode = '23505';
    end if;
    return j.id;
  end if;
  insert into public.upload_jobs(id, owner_id, workflow_id, album_id, video_id, idempotency_key,
    upload_title, upload_description, requested_visibility, public_confirmed_at)
    values (reserved, auth.uid(), w.id, w.album_id, p_video_id, p_idempotency_key,
      p_upload_title, p_upload_description, p_requested_visibility,
      case when p_requested_visibility = 'public' then clock_timestamp() else null end);
  return reserved;
end $$;

create or replace function public.create_upload_job(p_owner uuid,p_workflow uuid,p_key uuid,p_title text,
  p_description text,p_caption text,p_visibility text,p_public boolean,p_size bigint,p_hash text,p_kids boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare w public.upload_workflows; j public.upload_jobs; v uuid; jid uuid;
begin
  perform 1 from auth.users where id=p_owner for update;
  select * into w from public.upload_workflows where id=p_workflow and owner_id=p_owner for update;
  if not found or w.expires_at<=clock_timestamp() or not exists(select 1 from public.channel_library_context(p_owner,p_workflow)) then
    raise exception 'workflow_unavailable' using errcode='42501';
  end if;
  if p_key is null or p_title is null or length(btrim(p_title)) not between 1 and 100 or p_title ~ '[<>]' or
     p_description is null or octet_length(p_description)>5000 or p_description ~ '[<>]' or
     p_caption is null or length(p_caption)>2000 or p_visibility is null or p_visibility <> 'unlisted' or
     p_public is null or (p_visibility='public' and not p_public) or p_size is null or p_size not between 1 and (select max_bytes from videoalbum_private.upload_policy) or
     p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_kids is null then
    raise exception 'invalid_upload_request' using errcode='23514';
  end if;
  select * into j from public.upload_jobs where owner_id=p_owner and idempotency_key=p_key;
  if found then
    if (j.workflow_id,j.upload_title,j.upload_description,j.requested_visibility) is distinct from
       (p_workflow,p_title,p_description,p_visibility) or not exists(
      select 1 from videoalbum_private.upload_controls c where c.job_id=j.id and c.declared_bytes=p_size
        and c.file_sha256=p_hash and c.made_for_kids=p_kids) then
      raise exception 'idempotency_conflict' using errcode='23505';
    end if;
    return j.id;
  end if;
  if exists(select 1 from videoalbum_private.upload_idempotency where owner_id=p_owner and idempotency_key=p_key) then
    raise exception 'idempotency_already_finished' using errcode='23505';
  end if;
  if (select count(*) from videoalbum_private.upload_idempotency where workflow_id=p_workflow)>=10 then
    raise exception 'batch_capacity' using errcode='23514';
  end if;
  v:=gen_random_uuid(); jid:=gen_random_uuid();
  insert into public.videos(id,owner_id,album_id,caption) values(v,p_owner,w.album_id,p_caption);
  insert into videoalbum_private.upload_idempotency(owner_id,idempotency_key,workflow_id,job_id)
    values(p_owner,p_key,p_workflow,jid);
  insert into public.upload_jobs(id,owner_id,workflow_id,album_id,video_id,idempotency_key,
    upload_title,upload_description,requested_visibility,public_confirmed_at)
    values(jid,p_owner,p_workflow,w.album_id,v,p_key,p_title,p_description,p_visibility,
      case when p_visibility='public' then clock_timestamp() end);
  insert into videoalbum_private.upload_controls(job_id,declared_bytes,file_sha256,made_for_kids)
    values(jid,p_size,p_hash,p_kids);
  return jid;
end $$;
create function videoalbum_private.unlisted_upload() returns trigger language plpgsql set search_path='' as $$
begin
 if new.requested_visibility<>'unlisted' then raise exception 'unlisted_upload_required' using errcode='23514'; end if;
 return new;
end $$;
create trigger unlisted_upload before insert on public.upload_jobs for each row execute function videoalbum_private.unlisted_upload();

-- New legacy connections also require explicit album selection. No implicit album creation.
drop function public.start_youtube_workflow(uuid,text,text,text,uuid);
create function public.start_youtube_workflow(p_owner uuid,p_hash text,p_cipher text,p_key_id text,p_workflow uuid,p_album uuid default null)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare deadline timestamptz;
begin
 perform 1 from auth.users where id=p_owner for update;
 if not exists(select 1 from public.profiles where owner_id=p_owner and deletion_requested_at is null)
 or not exists(select 1 from public.albums where id=p_album and owner_id=p_owner) then
 raise exception 'album_required' using errcode='42501'; end if;
 if exists(select 1 from public.channel_library_context(p_owner)) or exists(
 select 1 from videoalbum_private.album_connections where owner_id=p_owner) or exists(
 select 1 from videoalbum_private.provider_revocations where owner_id=p_owner and expires_at>clock_timestamp()) then
 raise exception 'disconnect_first' using errcode='23514'; end if;
 insert into public.upload_workflows(id,owner_id,album_id) values(p_workflow,p_owner,p_album) returning expires_at into deadline;
 insert into videoalbum_private.oauth_states(state_hash,workflow_id,owner_id,verifier_cipher,key_id)
 values(p_hash,p_workflow,p_owner,p_cipher,p_key_id);
 return deadline;
end $$;

-- Backend-only owner guard. Never trusts a browser-supplied owner.
create function videoalbum_private.lock_album_owner(p_owner uuid,p_album uuid default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from auth.users where id=p_owner for update;
 if not found or not exists(select 1 from public.profiles where owner_id=p_owner and deletion_requested_at is null)
 or exists(select 1 from videoalbum_private.account_deletions where owner_id=p_owner) then
 raise exception 'account_unavailable' using errcode='42501'; end if;
 if p_album is not null then
 perform 1 from public.albums where id=p_album and owner_id=p_owner for update;
 if not found then raise exception 'album_unavailable' using errcode='42501'; end if;
 end if;
end $$;
create function public.studio_start_connection(p_owner uuid,p_id uuid,p_hash text,p_cipher text,p_key_id text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform videoalbum_private.lock_album_owner(p_owner);
 if exists(select 1 from videoalbum_private.album_connections where owner_id=p_owner)
 or exists(select 1 from public.channel_library_context(p_owner)) or exists(select 1 from videoalbum_private.provider_revocations where owner_id=p_owner) then
 raise exception 'disconnect_first' using errcode='23514'; end if;
 insert into videoalbum_private.album_connections(id,owner_id,key_id) values(p_id,p_owner,p_key_id);
 insert into videoalbum_private.album_oauth(state_hash,connection_id,verifier_cipher) values(p_hash,p_id,p_cipher);
end $$;
create function public.studio_consume_connection(p_owner uuid,p_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s videoalbum_private.album_oauth; c videoalbum_private.album_connections;
begin
 perform videoalbum_private.lock_album_owner(p_owner);
 delete from videoalbum_private.album_oauth o using videoalbum_private.album_connections a where o.connection_id=a.id
 and a.owner_id=p_owner and o.state_hash=p_hash and o.expires_at>clock_timestamp() and a.expires_at>clock_timestamp() returning o.* into s;
 if not found then return null; end if;
 select * into c from videoalbum_private.album_connections where id=s.connection_id;
 return jsonb_build_object('id',c.id,'key_id',c.key_id,'verifier_cipher',s.verifier_cipher);
end $$;
create function public.studio_save_connection(p_owner uuid,p_id uuid,p_cipher text,p_key_id text,p_channel text,p_title text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform videoalbum_private.lock_album_owner(p_owner);
 update videoalbum_private.album_connections set refresh_cipher=p_cipher,key_id=p_key_id,channel_id=p_channel,channel_title=p_title,
 last_fetched_at=clock_timestamp(),refresh_after=clock_timestamp()+interval '20 days',expires_at=clock_timestamp()+interval '29 days'
 where id=p_id and owner_id=p_owner and refresh_cipher is null and expires_at>clock_timestamp()
 and not exists(select 1 from videoalbum_private.album_oauth where connection_id=p_id);
 return found;
end $$;
create function public.studio_connection(p_owner uuid,p_id uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 select to_jsonb(c) from videoalbum_private.album_connections c join public.profiles p on p.owner_id=c.owner_id
 where c.owner_id=p_owner and (p_id is null or c.id=p_id) and c.refresh_cipher is not null
 and c.expires_at>statement_timestamp() and p.deletion_requested_at is null
$$;
create function public.studio_disconnect(p_owner uuid,p_id uuid default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from auth.users where id=p_owner for update;
 insert into videoalbum_private.provider_revocations(owner_id,credential_ref,refresh_cipher,key_id,workflow_id,expires_at)
 select owner_id,id::text,refresh_cipher,key_id,id,least(expires_at,clock_timestamp()+interval '7 days')
 from videoalbum_private.album_connections where owner_id=p_owner and (p_id is null or id=p_id)
 and refresh_cipher is not null and expires_at>clock_timestamp() on conflict do nothing;
 delete from videoalbum_private.album_connections where owner_id=p_owner and (p_id is null or id=p_id);
end $$;
-- Reuse seven-day transfer admission/quota/session machinery with a separate grant reference.
create function public.studio_prepare_upload(p_owner uuid,p_album uuid,p_connection uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 perform videoalbum_private.lock_album_owner(p_owner,p_album);
 if public.studio_connection(p_owner,p_connection) is null then raise exception 'reconnect_youtube' using errcode='42501'; end if;
 select id into w from public.upload_workflows where album_id=p_album and owner_id=p_owner
 and continuing_connection_id=p_connection and expires_at>clock_timestamp()+interval '1 hour' order by created_at desc limit 1;
 if w is null then
 insert into public.upload_workflows(owner_id,album_id,continuing_connection_id) values(p_owner,p_album,p_connection) returning id into w;
 end if;
 return w;
end $$;

-- Preserve the legacy context shape; credential_id identifies the envelope's AAD binding.
drop function public.channel_library_context(uuid,uuid);
create function public.channel_library_context(p_owner uuid,p_workflow uuid default null)
returns table(workflow_id uuid,expires_at timestamptz,channel_id text,channel_title text,refresh_cipher text,key_id text,credential_id uuid)
language sql stable security definer set search_path='' as $$
 select w.id,least(w.expires_at,coalesce(g.expires_at,w.expires_at)),coalesce(g.channel_id,c.channel_id),
 coalesce(g.channel_title,c.channel_title),coalesce(g.refresh_cipher,k.refresh_cipher),coalesce(g.key_id,k.key_id),coalesce(g.id,w.id)
 from public.upload_workflows w join public.profiles p on p.owner_id=w.owner_id and p.deletion_requested_at is null
 left join public.youtube_connections c on c.workflow_id=w.id and c.owner_id=w.owner_id
 left join videoalbum_private.workflow_credentials k on k.workflow_id=w.id and k.owner_id=w.owner_id and k.revocation_requested_at is null
 left join videoalbum_private.album_connections g on g.id=w.continuing_connection_id and g.owner_id=w.owner_id and g.expires_at>statement_timestamp()
 where w.owner_id=p_owner and w.expires_at>statement_timestamp() and (p_workflow is null or w.id=p_workflow)
 and (g.refresh_cipher is not null or (w.continuing_connection_id is null and k.refresh_cipher is not null and c.channel_id is not null))
 order by w.created_at desc,w.id desc limit 1
$$;
-- Rotation does not refresh the provider-data retention clock.
create or replace function public.rotate_channel_library_credential(p_owner uuid,p_workflow uuid,p_previous_cipher text,p_cipher text,p_key_id text)
returns boolean language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
 perform videoalbum_private.lock_album_owner(p_owner);
 if not exists(select 1 from public.channel_library_context(p_owner,p_workflow)) then return false; end if;
 select continuing_connection_id into g from public.upload_workflows where id=p_workflow and owner_id=p_owner;
 if g is not null then
 update videoalbum_private.album_connections set refresh_cipher=p_cipher,key_id=p_key_id where id=g and owner_id=p_owner and refresh_cipher=p_previous_cipher;
 else
 update videoalbum_private.workflow_credentials set refresh_cipher=p_cipher,key_id=p_key_id where workflow_id=p_workflow and owner_id=p_owner and refresh_cipher=p_previous_cipher;
 end if;
 return found;
end $$;
create function public.studio_rotate_connection(p_owner uuid,p_id uuid,p_previous_cipher text,p_cipher text,p_key_id text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform videoalbum_private.lock_album_owner(p_owner);
 update videoalbum_private.album_connections set refresh_cipher=p_cipher,key_id=p_key_id where id=p_id and owner_id=p_owner
 and expires_at>clock_timestamp() and refresh_cipher=p_previous_cipher;
 return found;
end $$;
create function public.studio_refresh_connection(p_owner uuid,p_id uuid,p_channel text,p_title text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform videoalbum_private.lock_album_owner(p_owner);
 update videoalbum_private.album_connections set channel_title=p_title,last_fetched_at=clock_timestamp(),
 refresh_after=clock_timestamp()+interval '20 days',expires_at=clock_timestamp()+interval '29 days'
 where id=p_id and owner_id=p_owner and channel_id=p_channel and expires_at>clock_timestamp();
 return found;
end $$;

create function public.studio_album(p_owner uuid,p_album uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform videoalbum_private.lock_album_owner(p_owner,p_album);
 select to_jsonb(a)||jsonb_build_object('status',case when a.exported_revision=a.revision then 'exported' else 'in_preparation' end,
 'entries',coalesce((select jsonb_agg(to_jsonb(v)||jsonb_build_object('association',
 (select to_jsonb(s) from public.saved_video_associations s where s.video_id=v.id and s.expires_at>clock_timestamp())) order by v.sort_order,v.id)
 from public.videos v where v.album_id=a.id and v.owner_id=p_owner),'[]'::jsonb)) into result from public.albums a where a.id=p_album;
 return result;
end $$;

create function public.studio_assign(p_owner uuid,p_album uuid,p_connection uuid,p_provider text,p_title text,p_visibility text,p_processing text,p_entry uuid default null,p_revision bigint default null,p_thumbnail text default null,p_duration numeric default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; existing public.saved_video_associations; c videoalbum_private.album_connections;
begin
 perform videoalbum_private.lock_album_owner(p_owner,p_album);
 select * into c from videoalbum_private.album_connections where id=p_connection and owner_id=p_owner and expires_at>clock_timestamp() and refresh_cipher is not null for update;
 if not found then raise exception 'reconnect_youtube' using errcode='42501'; end if;
 if p_visibility not in ('public','unlisted') or p_processing<>'succeeded' or p_visibility is null or p_processing is null then
 raise exception 'video_not_ready' using errcode='23514'; end if;
 select * into existing from public.saved_video_associations where album_id=p_album and provider_video_id=p_provider;
 if found then
 if p_entry is not null and p_entry<>existing.video_id then raise exception 'duplicate_assignment' using errcode='23505'; end if;
 return existing.video_id;
 end if;
 if p_revision is not null and p_revision<>(select revision from public.albums where id=p_album) then raise exception 'album_changed' using errcode='40001'; end if;
 if p_entry is not null then
 perform 1 from public.videos where id=p_entry and owner_id=p_owner and album_id=p_album for update;
 if not found then raise exception 'entry_unavailable' using errcode='42501'; end if;
 v:=p_entry;
 if p_revision is not null then
  update videoalbum_private.upload_idempotency set terminal_state='cancelled' where job_id in(select id from public.upload_jobs where video_id=v and owner_id=p_owner);
  delete from public.upload_jobs where video_id=v and owner_id=p_owner;
 end if;
 else
 insert into public.videos(owner_id,album_id,sort_order) values(p_owner,p_album,
 (select coalesce(max(sort_order),-1)+1 from public.videos where album_id=p_album)) returning id into v;
 end if;
 insert into public.saved_video_associations(video_id,owner_id,album_id,connection_id,provider_video_id,provider_title,visibility,processing,verified_at,refresh_after,expires_at,thumbnail_url,duration_seconds)
 values(v,p_owner,p_album,p_connection,p_provider,p_title,p_visibility,p_processing,clock_timestamp(),least(c.expires_at-interval '1 hour',clock_timestamp()+interval '20 days'),least(c.expires_at,clock_timestamp()+interval '29 days'),p_thumbnail,p_duration)
 on conflict(video_id) do update set connection_id=excluded.connection_id,provider_video_id=excluded.provider_video_id,provider_title=excluded.provider_title,
 thumbnail_url=excluded.thumbnail_url,duration_seconds=excluded.duration_seconds,visibility=excluded.visibility,processing=excluded.processing,verified_at=excluded.verified_at,refresh_after=least(excluded.refresh_after,excluded.expires_at-interval '1 hour'),expires_at=excluded.expires_at;
 update public.videos set association_state='ready' where id=v and association_state<>'ready';
 update public.albums set authored_revision=authored_revision+1 where id=p_album;
 return v;
end $$;
create function public.studio_unassign(p_owner uuid,p_album uuid,p_entry uuid,p_revision bigint default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform videoalbum_private.lock_album_owner(p_owner,p_album);
 if p_revision is not null and p_revision<>(select revision from public.albums where id=p_album) then raise exception 'album_changed' using errcode='40001'; end if;
 if not exists(select 1 from public.videos where id=p_entry and album_id=p_album and owner_id=p_owner) then
 raise exception 'entry_unavailable' using errcode='42501'; end if;
 update videoalbum_private.upload_idempotency set terminal_state='cancelled' where job_id in(select id from public.upload_jobs where video_id=p_entry and owner_id=p_owner);
 delete from public.upload_jobs where video_id=p_entry and owner_id=p_owner;
 delete from public.saved_video_associations where video_id=p_entry and owner_id=p_owner;
 if found then update public.albums set authored_revision=authored_revision+1 where id=p_album; end if;
 return true;
end $$;

-- Full set, expected revision and row locks make reorder+caption edits atomic.
create function public.save_album_entries(p_album uuid,p_revision bigint,p_entries jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare r bigint; item jsonb; n integer:=0;
begin
 perform videoalbum_private.lock_album_owner(auth.uid(),p_album);
 select revision into r from public.albums where id=p_album;
 if r is distinct from p_revision then raise exception 'album_changed' using errcode='40001'; end if;
 if jsonb_typeof(p_entries)<>'array' or jsonb_array_length(p_entries)<>(select count(*) from public.videos where album_id=p_album) then
 raise exception 'complete_entry_order_required' using errcode='23514'; end if;
 if (select count(distinct e->>'id') from jsonb_array_elements(p_entries) e)<>jsonb_array_length(p_entries) then
 raise exception 'duplicate_entry' using errcode='23514'; end if;
 for item in select * from jsonb_array_elements(p_entries) loop
 if jsonb_typeof(item->'caption')<>'string' or item->>'caption' is null or length(item->>'caption')>2000 then
 raise exception 'invalid_caption' using errcode='23514'; end if;
 update public.videos set sort_order=n,caption=item->>'caption' where id=(item->>'id')::uuid and album_id=p_album and owner_id=auth.uid();
 if not found then raise exception 'entry_unavailable' using errcode='42501'; end if;
 n:=n+1;
 end loop;
 select revision into r from public.albums where id=p_album;
 return r;
end $$;

create function public.studio_refresh_entry(p_owner uuid,p_entry uuid,p_connection uuid,p_provider text,p_title text,p_visibility text,p_processing text,p_missing boolean default false,p_thumbnail text default null,p_duration numeric default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare a uuid; c videoalbum_private.album_connections; state text;
begin
 select album_id into a from public.videos where id=p_entry and owner_id=p_owner;
 if a is null then return false; end if;
 perform videoalbum_private.lock_album_owner(p_owner,a);
 select * into c from videoalbum_private.album_connections where id=p_connection and owner_id=p_owner and refresh_cipher is not null and expires_at>clock_timestamp() for update;
 if not found then return false; end if;
 if not exists(select 1 from public.saved_video_associations where video_id=p_entry and owner_id=p_owner and connection_id=p_connection
 and provider_video_id=p_provider and expires_at>clock_timestamp()) then return false; end if;
 if p_missing then
 delete from public.saved_video_associations where video_id=p_entry;
 update public.videos set association_state='unavailable' where id=p_entry;
 return true;
 end if;
 state:=case when p_visibility='private' then 'private' when p_processing='succeeded' then 'ready' when p_processing='processing' then 'processing' else 'unavailable' end;
 update public.saved_video_associations set provider_title=p_title,thumbnail_url=p_thumbnail,duration_seconds=p_duration,visibility=p_visibility,processing=p_processing,
 verified_at=clock_timestamp(),refresh_after=least(c.expires_at-interval '1 hour',clock_timestamp()+interval '20 days'),expires_at=least(c.expires_at,clock_timestamp()+interval '29 days') where video_id=p_entry;
 update public.videos set association_state=state where id=p_entry and association_state<>state;
 return true;
end $$;

create function public.studio_prepare_export(p_owner uuid,p_album uuid,p_revision bigint,p_since timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.albums; ready jsonb; excluded jsonb; ticket uuid; deadline timestamptz;
begin
 perform videoalbum_private.lock_album_owner(p_owner,p_album);
 select * into a from public.albums where id=p_album;
 if a.revision is distinct from p_revision then raise exception 'album_changed' using errcode='40001'; end if;
 if p_since is null or p_since<clock_timestamp()-interval '2 minutes' or p_since>clock_timestamp() then
 raise exception 'verification_required' using errcode='23514'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'caption',v.caption,'visibility',s.visibility,
 'destination','https://www.youtube.com/watch?v='||s.provider_video_id) order by v.sort_order,v.id),'[]'::jsonb),min(s.expires_at)
 into ready,deadline from public.videos v join public.saved_video_associations s on s.video_id=v.id
 join videoalbum_private.album_connections c on c.id=s.connection_id and c.owner_id=p_owner and c.expires_at>clock_timestamp()
 where v.album_id=p_album and v.owner_id=p_owner and s.verified_at>=p_since and s.expires_at>clock_timestamp()
 and s.processing='succeeded' and s.visibility in ('public','unlisted');
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'reason',case when v.association_state='ready' then 'verification_required' else v.association_state end) order by v.sort_order,v.id),'[]'::jsonb)
 into excluded from public.videos v where v.album_id=p_album and v.owner_id=p_owner and not exists(select 1 from jsonb_array_elements(ready) e where e->>'id'=v.id::text);
 if jsonb_array_length(ready)=0 then raise exception 'no_ready_entries' using errcode='23514'; end if;
 deadline:=least(deadline,clock_timestamp()+interval '5 minutes');
 insert into videoalbum_private.album_export_preparations(owner_id,album_id,revision,ready_count,expires_at)
 values(p_owner,p_album,a.revision,jsonb_array_length(ready),deadline) returning id into ticket;
 return jsonb_build_object('snapshotId',ticket,'revision',a.revision,'expiresAt',deadline,'albumId',a.id,'title',a.title,
 'settings',jsonb_build_object('qrSizeMm',a.qr_size_mm,'orientation',a.orientation,'printCaptions',a.print_captions,'preset',a.qr_preset_id),
 'entries',ready,'excluded',excluded);
end $$;
create function public.acknowledge_album_export(p_album uuid,p_snapshot uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare t videoalbum_private.album_export_preparations;
begin
 perform videoalbum_private.lock_album_owner(auth.uid(),p_album);
 select * into t from videoalbum_private.album_export_preparations where id=p_snapshot and album_id=p_album and owner_id=auth.uid() for update;
 if not found then return false; end if;
 if t.acknowledged_at is not null then return true; end if;
 if t.expires_at<=clock_timestamp() or t.revision<>(select revision from public.albums where id=p_album) then return false; end if;
 insert into public.album_exports(id,owner_id,album_id,revision,ready_count) values(t.id,t.owner_id,t.album_id,t.revision,t.ready_count);
 update videoalbum_private.album_export_preparations set acknowledged_at=clock_timestamp() where id=t.id;
 update public.albums set exported_revision=t.revision,last_exported_at=clock_timestamp() where id=p_album;
 return true;
end $$;

-- Successful verified uploads attach to durable entries; cleanup of their workflow cannot cascade here.
create function videoalbum_private.save_uploaded_association() returns trigger
language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
 select continuing_connection_id into g from public.upload_workflows where id=new.workflow_id;
 if g is not null and new.state='uploaded' and new.processing_status='succeeded' and new.channel_verified
 and new.effective_visibility='unlisted' and new.verified_at is not null
 and new.verified_size_bytes between 1 and (select max_bytes from videoalbum_private.upload_policy)
 and new.verified_duration_seconds>0 and new.verified_duration_seconds<=(select max_seconds from videoalbum_private.upload_policy) then
 perform public.studio_assign(new.owner_id,new.album_id,g,new.provider_video_id,new.upload_title,'unlisted','succeeded',new.video_id,null,null,new.verified_duration_seconds);
 end if;
 return new;
end $$;
create trigger persist_verified_upload after update on public.upload_jobs for each row execute function videoalbum_private.save_uploaded_association();

-- Erasure queue is independent of the account, album and grant FK lifetimes.
alter table videoalbum_private.deletion_ledger drop constraint deletion_ledger_resource_kind_check;
alter table videoalbum_private.deletion_ledger add constraint deletion_ledger_resource_kind_check
 check(resource_kind in ('account','album','video','workflow','connection'));
create function videoalbum_private.erase_connection() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into videoalbum_private.deletion_ledger(resource_kind,resource_id) values('connection',old.id) on conflict do nothing;
 if current_setting('videoalbum.restore',true) is distinct from 'on' and old.refresh_cipher is not null and old.expires_at>clock_timestamp() then
 insert into videoalbum_private.provider_revocations(owner_id,credential_ref,refresh_cipher,key_id,workflow_id,expires_at)
 values(old.owner_id,old.id::text,old.refresh_cipher,old.key_id,old.id,least(old.expires_at,clock_timestamp()+interval '7 days')) on conflict do nothing;
 end if;
 return old;
end $$;
create trigger erased_connection before delete on videoalbum_private.album_connections for each row execute function videoalbum_private.erase_connection();
create trigger no_deleted_connection before insert on videoalbum_private.album_connections
 for each row execute function videoalbum_private.reject_resurrection('connection');

-- A legacy disconnect also stops ongoing studio consent. No late callback can resurrect it.
alter function public.disconnect_youtube_workflows(uuid) rename to disconnect_temporary_youtube_workflows;
create function public.disconnect_youtube_workflows(p_owner uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.studio_disconnect(p_owner);
 perform public.disconnect_temporary_youtube_workflows(p_owner);
end $$;
alter function public.begin_account_deletion(uuid) rename to begin_temporary_account_deletion;
create function public.begin_account_deletion(p_owner uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from auth.users where id=p_owner for update;
 perform public.studio_disconnect(p_owner);
 perform public.begin_temporary_account_deletion(p_owner);
 -- JWTs already minted are also blocked by the deletion marker; remove live refresh sessions now.
 delete from auth.sessions where user_id=p_owner;
end $$;
create function public.reject_upload_authorization(p_owner uuid,p_workflow uuid) returns void language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
 perform 1 from auth.users where id=p_owner for update;
 select continuing_connection_id into g from public.upload_workflows where id=p_workflow and owner_id=p_owner;
 if g is not null then perform public.studio_disconnect(p_owner,g);
 else perform public.finish_upload_workflow(p_owner,p_workflow); end if;
end $$;

-- SQL erasure runs even when HTTP/provider work is unavailable. Never extend from reads/retries.
create table videoalbum_private.studio_maintenance_log (
 id bigint generated always as identity primary key,
 ran_at timestamptz not null default clock_timestamp(),
 kind text not null,
 affected integer not null default 0,
 error_code text
);
create table videoalbum_private.studio_maintenance_budget (
 day date primary key, reserved integer not null default 0 check(reserved<=1000)
);
create function public.studio_expire() returns void language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 delete from public.saved_video_associations where video_id in(select video_id from public.saved_video_associations where expires_at<=clock_timestamp()+interval '2 minutes' order by expires_at limit 5000);
 get diagnostics n=row_count;
 insert into videoalbum_private.studio_maintenance_log(kind,affected) values('expired_associations',n);
 delete from videoalbum_private.album_connections where id in(select id from videoalbum_private.album_connections where expires_at<=clock_timestamp()+interval '2 minutes' order by expires_at limit 100);
 delete from videoalbum_private.album_oauth where expires_at<=clock_timestamp();
 delete from videoalbum_private.album_export_preparations where expires_at<=clock_timestamp() and acknowledged_at is null;
 delete from videoalbum_private.studio_maintenance_log where ran_at<clock_timestamp()-interval '30 days';
 delete from videoalbum_private.studio_maintenance_budget where day<current_date-2;
end $$;
-- Reserve 12 YouTube units before returning up to two owners, at most 200 entries each.
create function public.studio_claim_maintenance() returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb;
begin
 perform pg_advisory_xact_lock(150048);
 insert into videoalbum_private.studio_maintenance_budget(day) values(current_date) on conflict do nothing;
 if (select reserved from videoalbum_private.studio_maintenance_budget where day=current_date)>988 then
 insert into videoalbum_private.studio_maintenance_log(kind,error_code) values('refresh','maintenance_quota');
 return '[]'::jsonb; end if;
 with due as (
 select c.id from videoalbum_private.album_connections c join public.profiles p on p.owner_id=c.owner_id and p.deletion_requested_at is null
 where c.refresh_cipher is not null and c.expires_at>clock_timestamp() and
 (c.refresh_after<=clock_timestamp() or exists(select 1 from public.saved_video_associations s where s.connection_id=c.id and s.refresh_after<=clock_timestamp()))
 and (c.last_attempt_at is null or c.last_attempt_at<clock_timestamp()-least(interval '6 hours',interval '15 minutes'*power(2,least(greatest(c.failure_count-1,0),5))))
 order by c.expires_at,c.last_attempt_at nulls first limit 2 for update of c skip locked
 ), claimed as (
 update videoalbum_private.album_connections c set last_attempt_at=clock_timestamp(),failure_count=failure_count+1
 from due where c.id=due.id returning c.*
 ) select coalesce(jsonb_agg(jsonb_build_object('owner',owner_id,'id',id)),'[]'::jsonb) into rows from claimed;
 if jsonb_array_length(rows)>0 then update videoalbum_private.studio_maintenance_budget set reserved=reserved+12 where day=current_date; end if;
 return rows;
end $$;
create function public.studio_maintenance_entries(p_owner uuid,p_connection uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) from public.saved_video_associations s
 where s.owner_id=p_owner and s.connection_id=p_connection and s.expires_at>statement_timestamp()
$$;
create function public.studio_note_maintenance(p_owner uuid,p_connection uuid,p_ok boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_ok then update videoalbum_private.album_connections set failure_count=0 where id=p_connection and owner_id=p_owner; end if;
 insert into videoalbum_private.studio_maintenance_log(kind,affected,error_code)
 values('refresh',case when p_ok then 1 else 0 end,case when p_ok then null else 'refresh_failed' end);
end $$;

-- Use the existing shared project's URL/service-role key. Nothing is deployed or configured by migration.
-- Operators configure this backend-only scheduler through studio_configure_maintenance after review.
create extension if not exists pg_net with schema extensions;
create table videoalbum_private.studio_maintenance_config (
 singleton boolean primary key default true check(singleton),
 base_url text not null, service_key text not null
);
create function public.studio_configure_maintenance(p_url text,p_service_key text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_url !~ '^https://[a-z]{20}\.supabase\.co$' and p_url !~ '^http://(127\.0\.0\.1|kong|host\.docker\.internal):[0-9]+$' then
 raise exception 'invalid_maintenance_origin'; end if;
 if length(p_service_key)<20 then raise exception 'invalid_service_key'; end if;
 insert into videoalbum_private.studio_maintenance_config(base_url,service_key) values(p_url,p_service_key)
 on conflict(singleton) do update set base_url=excluded.base_url,service_key=excluded.service_key;
end $$;
create function videoalbum_private.dispatch_studio_maintenance() returns void
language plpgsql security definer set search_path='' as $$
declare c videoalbum_private.studio_maintenance_config;
begin
 select * into c from videoalbum_private.studio_maintenance_config;
 if not found then
 insert into videoalbum_private.studio_maintenance_log(kind,error_code) values('schedule','maintenance_not_configured'); return;
 end if;
 perform net.http_post(url:=c.base_url||'/functions/v1/studio',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||c.service_key),body:='{"action":"maintenance"}'::jsonb,timeout_milliseconds:=60000);
 perform net.http_post(url:=c.base_url||'/functions/v1/account',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||c.service_key),body:='{"action":"maintenance"}'::jsonb,timeout_milliseconds:=60000);
end $$;
select cron.schedule('studio-provider-expiry','* * * * *',$$select public.studio_expire();$$);
select cron.schedule('studio-refresh-and-deletion','*/10 * * * *',$$select videoalbum_private.dispatch_studio_maintenance();$$);

create function public.studio_pending_connection(p_owner uuid,p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from videoalbum_private.album_connections c join public.profiles p on p.owner_id=c.owner_id
 where c.id=p_id and c.owner_id=p_owner and c.refresh_cipher is null and c.expires_at>statement_timestamp() and p.deletion_requested_at is null)
$$;
create function public.studio_queue_orphan_token(p_owner uuid,p_id uuid,p_cipher text,p_key_id text) returns void
language sql security definer set search_path='' as $$
 insert into videoalbum_private.provider_revocations(owner_id,credential_ref,refresh_cipher,key_id,workflow_id,expires_at)
 values(p_owner,p_id::text,p_cipher,p_key_id,p_id,clock_timestamp()+interval '7 days') on conflict do nothing
$$;

-- Restoration is fail-closed: replay the external erasure ledger, retain independent content,
-- discard every restored provider capability, and require new explicit consent/assignment.
create function public.studio_sanitize_restore(p_ledger jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_ledger is null or jsonb_typeof(p_ledger)<>'array' then raise exception 'invalid_restore_ledger'; end if;
 perform set_config('videoalbum.restore','on',true);
 insert into videoalbum_private.deletion_ledger(resource_kind,resource_id,deleted_at)
 select resource_kind,resource_id,deleted_at from jsonb_to_recordset(p_ledger)
 as x(resource_kind text,resource_id uuid,deleted_at timestamptz)
 on conflict(resource_kind,resource_id) do update set deleted_at=least(deletion_ledger.deleted_at,excluded.deleted_at);
 delete from auth.sessions;
 delete from auth.users where id in(select resource_id from videoalbum_private.deletion_ledger where resource_kind='account');
 delete from public.albums where id in(select resource_id from videoalbum_private.deletion_ledger where resource_kind='album');
 delete from public.videos where id in(select resource_id from videoalbum_private.deletion_ledger where resource_kind='video');
 delete from public.upload_workflows;
 delete from videoalbum_private.album_connections;
 delete from public.saved_video_associations;
 delete from videoalbum_private.youtube_credentials;
 delete from videoalbum_private.youtube_consent;
 delete from videoalbum_private.youtube_upload_probe;
 delete from videoalbum_private.provider_revocations;
 delete from videoalbum_private.album_export_preparations where acknowledged_at is null;
 delete from videoalbum_private.studio_maintenance_config;
 update public.albums set exported_revision=null;
 insert into videoalbum_private.studio_maintenance_log(kind) values('restore_sanitized');
 perform set_config('videoalbum.restore','off',true);
end $$;
create function public.studio_operations_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'configured',exists(select 1 from videoalbum_private.studio_maintenance_config),
 'dueConnections',(select count(*) from videoalbum_private.album_connections where refresh_after<=statement_timestamp()),
 'nearDeadline',(select count(*) from public.saved_video_associations where expires_at<statement_timestamp()+interval '2 days'),
 'expiredRetained',(select count(*) from public.saved_video_associations where expires_at<=statement_timestamp()),
 'pendingAccounts',(select count(*) from videoalbum_private.account_deletions),
 'oldestAccountDeletion',(select min(requested_at) from videoalbum_private.account_deletions),
 'pendingRevocations',(select count(*) from videoalbum_private.provider_revocations),
 'earliestRevocationDeadline',(select min(expires_at) from videoalbum_private.provider_revocations),
 'recentRefreshFailures',(select count(*) from videoalbum_private.studio_maintenance_log where kind='refresh' and error_code is not null and ran_at>statement_timestamp()-interval '1 day'),
 'lastRefreshSuccess',(select max(ran_at) from videoalbum_private.studio_maintenance_log where kind='refresh' and error_code is null),
 'lastExpirySweep',(select max(ran_at) from videoalbum_private.studio_maintenance_log where kind='expired_associations'))
$$;

create function public.pending_youtube_workflow(p_owner uuid,p_workflow uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.upload_workflows w join public.profiles p on p.owner_id=w.owner_id
 where w.id=p_workflow and w.owner_id=p_owner and w.expires_at>statement_timestamp() and p.deletion_requested_at is null)
$$;
revoke all on function public.pending_youtube_workflow(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pending_youtube_workflow(uuid,uuid) to service_role;

-- Every newly introduced routine defaults to denied, including private helpers.
do $$ declare r record; t text; begin
 foreach t in array array['album_connections','album_oauth','album_export_preparations','studio_maintenance_log','studio_maintenance_budget','studio_maintenance_config'] loop
 execute format('alter table videoalbum_private.%I enable row level security',t);
 execute format('revoke all on videoalbum_private.%I from public,anon,authenticated',t);
 execute format('grant all on videoalbum_private.%I to service_role',t);
 end loop;
 for r in select p.oid::regprocedure f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where
 (n.nspname='public' and (p.proname like 'studio_%' or p.proname in ('save_album_entries','acknowledge_album_export','reject_upload_authorization','begin_temporary_account_deletion','disconnect_temporary_youtube_workflows','start_youtube_workflow','channel_library_context','begin_account_deletion','disconnect_youtube_workflows')))
 or (n.nspname='videoalbum_private' and p.proname in ('album_revision','erased_association','unlisted_upload','lock_album_owner','save_uploaded_association','erase_connection','dispatch_studio_maintenance')) loop
 execute format('revoke all on function %s from public,anon,authenticated',r.f);
 execute format('grant execute on function %s to service_role',r.f);
 end loop;
end $$;
grant execute on function public.save_album_entries(uuid,bigint,jsonb), public.acknowledge_album_export(uuid,uuid) to authenticated;
