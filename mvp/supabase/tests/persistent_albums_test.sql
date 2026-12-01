begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id) values('00000000-0000-4000-8000-000000000048'),('00000000-0000-4000-8000-000000000049');
insert into public.profiles(owner_id) select id from auth.users where id in('00000000-0000-4000-8000-000000000048','00000000-0000-4000-8000-000000000049');
insert into public.albums(id,owner_id,title) values
('10000000-0000-4000-8000-000000000048','00000000-0000-4000-8000-000000000048','A first'),
('20000000-0000-4000-8000-000000000048','00000000-0000-4000-8000-000000000048','A second'),
('10000000-0000-4000-8000-000000000049','00000000-0000-4000-8000-000000000049','B');
select is((select qr_size_mm::int from public.albums limit 1),25,'25mm default');
select throws_ok($$update public.albums set qr_size_mm=21$$,'23514',null,'unsupported size');
select throws_ok($$update public.albums set orientation='square'$$,'23514',null,'unsupported orientation');
select ok(not has_function_privilege(r,p.oid,'execute'),p.proname||' denies '||r)
from pg_proc p join pg_namespace n on n.oid=p.pronamespace,unnest(array['anon','authenticated']) r
where n.nspname='public' and (p.proname like 'studio_%' or p.proname='reject_upload_authorization');
select public.studio_start_connection('00000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048',repeat('a',64),'synthetic','key1');
select is((select count(*)::int from public.albums),3,'consent does not create an album');
select is(public.studio_consume_connection('00000000-0000-4000-8000-000000000049',repeat('a',64)),null,'foreign callback denied');
select ok(public.studio_consume_connection('00000000-0000-4000-8000-000000000048',repeat('a',64)) is not null,'consume own state');
select is(public.studio_consume_connection('00000000-0000-4000-8000-000000000048',repeat('a',64)),null,'one-use state');
select ok(public.studio_save_connection('00000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048','cipher','key1','UCssssssssssssssssssssss','Synthetic'),'save continuing consent');
select throws_ok($$select public.studio_prepare_upload('00000000-0000-4000-8000-000000000049','10000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048')$$,'42501',null,'foreign album denied');
create temp table test_workflows as select a.id album, public.studio_prepare_upload(a.owner_id,a.id,'30000000-0000-4000-8000-000000000048') workflow
from public.albums a where a.owner_id='00000000-0000-4000-8000-000000000048';
select is((select count(distinct workflow)::int from test_workflows),2,'two explicitly targeted workflows');
select ok(not exists(select 1 from test_workflows t join public.upload_workflows w on w.id=t.workflow where w.album_id<>t.album),'no earliest album fallback');
select ok(not exists(select 1 from public.channel_library_context('00000000-0000-4000-8000-000000000048') where credential_id<> '30000000-0000-4000-8000-000000000048'),'credential AAD binds continuing grant');
select throws_ok($$select public.studio_assign('00000000-0000-4000-8000-000000000048','10000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048','synthetic48','Title','private','succeeded')$$,'23514',null,'Private assignment rejected');
select throws_ok($$select public.studio_assign('00000000-0000-4000-8000-000000000048','10000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048','synthetic48','Title','public','processing')$$,'23514',null,'processing assignment rejected');
create temp table test_entries as select a.id album, public.studio_assign(a.owner_id,a.id,'30000000-0000-4000-8000-000000000048','synthetic48','Title','public','succeeded') entry
from public.albums a where a.owner_id='00000000-0000-4000-8000-000000000048';
select is((select count(*)::int from public.saved_video_associations),2,'same Public video allowed in two albums');
select public.studio_assign('00000000-0000-4000-8000-000000000048','10000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048','synthetic48','Title','public','succeeded');
select is((select count(*)::int from public.videos),2,'assignment retry does not duplicate');
update public.videos set caption='Independent caption',sort_order=7;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000049';
select is((select count(*)::int from public.saved_video_associations),0,'B cannot read A attachments');
select throws_ok($$update public.saved_video_associations set visibility='unlisted'$$,'42501',null,'B cannot forge verification');
select throws_ok($$select public.studio_album('00000000-0000-4000-8000-000000000048','10000000-0000-4000-8000-000000000048')$$,'42501',null,'B cannot call backend RPC');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000048';
select is((select count(*)::int from public.saved_video_associations),2,'owner sees saved attachments');
select throws_ok($$update public.albums set revision=1$$,'42501',null,'owner cannot forge revision');
select throws_ok($$update public.videos set association_state='ready'$$,'42501',null,'owner cannot forge provider state');
select throws_ok($$select public.save_album_entries('10000000-0000-4000-8000-000000000048',0,'[]')$$,'40001',null,'stale ordering rejected');
reset role;
-- Fresh export captures settings/order and does not persist destinations in its receipt.
create temp table test_export as select public.studio_prepare_export('00000000-0000-4000-8000-000000000048',id,revision,clock_timestamp()-interval '1 minute') snapshot
from public.albums where id='10000000-0000-4000-8000-000000000048';
select is((select snapshot->'entries'->0->>'visibility' from test_export),'public','actual visibility returned');
select is((select snapshot->'entries'->0->>'destination' from test_export),'https://www.youtube.com/watch?v=synthetic48','canonical direct URL');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000048';
reset role;
grant select on test_export to authenticated;
set local role authenticated;
select ok(public.acknowledge_album_export('10000000-0000-4000-8000-000000000048',(select (snapshot->>'snapshotId')::uuid from test_export)),'acknowledge current snapshot');
select ok(public.acknowledge_album_export('10000000-0000-4000-8000-000000000048',(select (snapshot->>'snapshotId')::uuid from test_export)),'ack retry idempotent');
select is((select count(*)::int from public.saved_video_associations),2,'export preserves assignments');
update public.albums set print_captions=false,client_name='Client',event_date='2026-11-27' where id='10000000-0000-4000-8000-000000000048';
select ok((select exported_revision<>revision from public.albums where id='10000000-0000-4000-8000-000000000048'),'editing invalidates current exported status');
reset role;
select public.finish_upload_workflow('00000000-0000-4000-8000-000000000048',workflow) from test_workflows;
select is((select count(*)::int from public.saved_video_associations),2,'temporary cleanup cannot cascade saved associations');
select is((select count(*)::int from videoalbum_private.album_connections),1,'temporary cleanup preserves continuing consent');
select public.studio_unassign('00000000-0000-4000-8000-000000000048','10000000-0000-4000-8000-000000000048',entry) from test_entries where album='10000000-0000-4000-8000-000000000048';
select is((select caption from public.videos where album_id='10000000-0000-4000-8000-000000000048'),'Independent caption','unassign preserves caption');
select is((select sort_order::int from public.videos where album_id='10000000-0000-4000-8000-000000000048'),7,'unassign preserves order');
select is((select count(*)::int from videoalbum_private.album_connections),1,'another album keeps needed grant');
select public.studio_assign('00000000-0000-4000-8000-000000000048','10000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048','synthetic49','Replacement','unlisted','succeeded',entry) from test_entries where album='10000000-0000-4000-8000-000000000048';
select is((select caption from public.videos where album_id='10000000-0000-4000-8000-000000000048'),'Independent caption','reassign preserves authored caption');
-- Backdate evidence, never move the deadline by opening or retrying an album.
update public.saved_video_associations set verified_at=clock_timestamp()-interval '30 days',refresh_after=clock_timestamp()-interval '10 days',expires_at=clock_timestamp()-interval '1 day';
select public.studio_album('00000000-0000-4000-8000-000000000048','10000000-0000-4000-8000-000000000048');
select public.studio_expire();
select is((select count(*)::int from public.saved_video_associations),0,'failed/inactive refresh erases actual provider fields');
select is((select count(*)::int from public.videos),2,'expiry preserves independently authored content');
select public.studio_disconnect('00000000-0000-4000-8000-000000000048');
select is((select count(*)::int from videoalbum_private.album_connections),0,'disconnect removes ongoing capabilities');
select is((select count(*)::int from videoalbum_private.provider_revocations),1,'revocation retry is queued independently');
select ok((select expires_at<=clock_timestamp()+interval '7 days' from videoalbum_private.provider_revocations),'revocation material has hard maximum');
select ok(not public.studio_save_connection('00000000-0000-4000-8000-000000000048','30000000-0000-4000-8000-000000000048','late','key1','UCssssssssssssssssssssss','Late'),'late callback cannot recreate disconnected consent');
select is((select count(*)::int from cron.job where jobname in ('studio-provider-expiry','studio-refresh-and-deletion') and active),2,'refresh, account deletion and revocation retries are scheduled');
-- Scheduled work covers inactive owners, backs off failures and never shifts failed deadlines.
select public.finish_provider_revocation(id) from videoalbum_private.provider_revocations;
select public.studio_start_connection('00000000-0000-4000-8000-000000000048','40000000-0000-4000-8000-000000000048',repeat('b',64),'synthetic','key1');
select public.studio_consume_connection('00000000-0000-4000-8000-000000000048',repeat('b',64));
select public.studio_save_connection('00000000-0000-4000-8000-000000000048','40000000-0000-4000-8000-000000000048','cipher','key1','UCssssssssssssssssssssss','Synthetic');
update videoalbum_private.album_connections set refresh_after=clock_timestamp()-interval '1 day';
create temp table maintenance_deadline as select expires_at from videoalbum_private.album_connections;
select is(jsonb_array_length(public.studio_claim_maintenance()),1,'inactive owner is claimed');
select is(jsonb_array_length(public.studio_claim_maintenance()),0,'failed refresh backs off');
select is((select expires_at from videoalbum_private.album_connections),(select expires_at from maintenance_deadline),'retry does not extend clock');
update videoalbum_private.studio_maintenance_budget set reserved=1000;
update videoalbum_private.album_connections set last_attempt_at=clock_timestamp()-interval '1 day';
select is(jsonb_array_length(public.studio_claim_maintenance()),0,'scheduled provider budget is bounded');
select ok((public.studio_operations_status()->>'recentRefreshFailures')::int>0,'quota failure is observable');
-- Verified upload goes into the explicitly selected second album and survives transfer expiry.
create temp table saved_upload as select public.studio_prepare_upload('00000000-0000-4000-8000-000000000048','20000000-0000-4000-8000-000000000048','40000000-0000-4000-8000-000000000048') workflow;
create temp table saved_job as select public.create_upload_job('00000000-0000-4000-8000-000000000048',workflow,gen_random_uuid(),'New upload','','Caption from upload','unlisted',false,1024,repeat('f',64),false) job from saved_upload;
select is((select count(*)::int from public.saved_video_associations),0,'queued upload cannot establish attachment');
select ok(public.record_upload_result('00000000-0000-4000-8000-000000000048',job,'synthetic71','unlisted','succeeded',true,1024,1),'trusted upload recorded') from saved_job;
select is((select album_id from public.saved_video_associations where provider_video_id='synthetic71'),'20000000-0000-4000-8000-000000000048'::uuid,'verified upload attaches only to selected album');
select public.finish_upload_workflow('00000000-0000-4000-8000-000000000048',workflow) from saved_upload;
select is((select count(*)::int from public.saved_video_associations),1,'verified upload association survives workflow completion');
-- Private/processing/missing refresh results have meaningful persistent states.
select ok(public.studio_refresh_entry('00000000-0000-4000-8000-000000000048',video_id,connection_id,provider_video_id,'Title','private','succeeded'),'Private refresh recorded') from public.saved_video_associations;
select is((select association_state from public.videos where caption='Caption from upload'),'private','Private is excluded without changing authored text');
select throws_ok($$select public.studio_prepare_export('00000000-0000-4000-8000-000000000048','20000000-0000-4000-8000-000000000048',(select revision from public.albums where id='20000000-0000-4000-8000-000000000048'),clock_timestamp()-interval '1 minute')$$,'23514','no_ready_entries','no ready entries means no export');
-- Unassign a pending entry: late reconciliation cannot recreate its attachment.
create temp table late_workflow as select public.studio_prepare_upload('00000000-0000-4000-8000-000000000048','20000000-0000-4000-8000-000000000048','40000000-0000-4000-8000-000000000048') workflow;
create temp table late_job as select public.create_upload_job('00000000-0000-4000-8000-000000000048',workflow,gen_random_uuid(),'Late upload','','Pending caption','unlisted',false,1024,repeat('e',64),false) job from late_workflow;
select public.studio_unassign('00000000-0000-4000-8000-000000000048','20000000-0000-4000-8000-000000000048',video_id) from public.upload_jobs where id=(select job from late_job);
select ok(not public.record_upload_result('00000000-0000-4000-8000-000000000048',job,'synthetic72','unlisted','succeeded',true,1024,1),'late result cannot recreate unassigned pending work') from late_job;
select is((select count(*)::int from public.upload_jobs where id=(select job from late_job)),0,'unassign clears temporary capabilities');
-- Restore into an isolated database must erase restored capabilities and replay external tombstones.
select public.studio_sanitize_restore('[{"resource_kind":"album","resource_id":"10000000-0000-4000-8000-000000000049","deleted_at":"2026-11-27T00:00:00Z"}]');
select is((select count(*)::int from public.albums where owner_id='00000000-0000-4000-8000-000000000049'),0,'restore replays album erasure');
select is((select count(*)::int from public.saved_video_associations),0,'restore physically discards restored links');
select is((select count(*)::int from videoalbum_private.album_connections),0,'restore requires explicit fresh consent');
select is((select count(*)::int from public.videos),4,'restore preserves independent captions/order');
select is((select count(*)::int from videoalbum_private.provider_revocations),0,'restore cannot reuse erased credentials even for revocation');
select * from finish();
rollback;
