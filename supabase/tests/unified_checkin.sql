-- 合併打卡台（2027-01-02）：早修固定項目 17:10 扣分、中午 13:35 結算扣分、全班免、補標中午不在取消扣分、12 格、舊日子照舊規則
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000a7'), ('00000000-0000-0000-0000-0000000000a8');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a7', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000a7', '311', 115);
insert into students (id, class_id, student_no, name_zh) values
  ('5a000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000a7', 1, '甲'),
  ('5a000000-0000-0000-0000-000000000002', '0c000000-0000-0000-0000-0000000000a7', 2, '乙'),
  ('5a000000-0000-0000-0000-000000000003', '0c000000-0000-0000-0000-0000000000a7', 3, '丙'),
  ('5a000000-0000-0000-0000-000000000004', '0c000000-0000-0000-0000-0000000000a7', 4, '丁');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- 設定：早修固定項目的預設值
insert into checkin_settings (class_id) values ('0c000000-0000-0000-0000-0000000000a7') on conflict do nothing;
do $$ begin
  assert (select morning_fixed from checkin_settings where class_id = '0c000000-0000-0000-0000-0000000000a7')
    = '[{"kind":"submit","name":"繳交聯絡簿＋作業"},{"kind":"bag","name":"整理今天書包"}]'::jsonb, '早修固定項目預設兩項（沒有小白板）';
end $$;

-- 1. 早修固定項目：17:10 沒完成每項扣 50
do $$
declare c uuid := '0c000000-0000-0000-0000-0000000000a7'; d uuid; bag uuid; sub uuid; ex uuid;
  s1 uuid := '5a000000-0000-0000-0000-000000000001'; s2 uuid := '5a000000-0000-0000-0000-000000000002';
  s3 uuid := '5a000000-0000-0000-0000-000000000003'; s4 uuid := '5a000000-0000-0000-0000-000000000004'; r jsonb;
begin
  d := morning_day_create(c, '2030-01-07', '[{"kind":"submit","name":"繳交聯絡簿＋作業"},{"kind":"bag","name":"整理今天書包"}]');
  select id into bag from morning_items where day_id = d and kind = 'bag';
  select id into sub from morning_items where day_id = d and kind = 'submit';
  ex := morning_item_add(d, 'extra', '國習訂正', '', null);
  perform morning_set_done(bag, s1, true); perform morning_set_done(sub, s1, true);   -- 甲：都完成
  perform morning_set_done(bag, s2, true);                                          -- 乙：欠繳交
  perform morning_set_leave(d, s3, true);                                           -- 丙：全天請假
  perform morning_set_exempt(sub, s4, true);                                        -- 丁：繳交免打卡、欠書包
  -- 全班免（加項）：開了再關，關掉後恢復要打卡
  r := morning_set_exempt_all(ex, true);
  assert (r->>'changed')::int = 4 and (select count(*) from morning_exempts where item_id = ex) = 4, format('全班免：%s', r);
  r := morning_set_exempt_all(ex, false);
  assert (select count(*) from morning_exempts where item_id = ex) = 0, '取消全班免';
  perform morning_set_exempt_all(ex, true);
  insert into ids values ('mday', d), ('bag', bag), ('sub', sub), ('ex', ex);
end $$;

reset role;
do $$
declare owner uuid := '00000000-0000-0000-0000-0000000000a7'; c uuid := '0c000000-0000-0000-0000-0000000000a7';
  d uuid := (select v from ids where k = 'mday'); n int;
begin
  assert _checkin_flow(owner, (date '2030-01-07' + time '17:09') at time zone 'Asia/Taipei') = 0, '17:10 前不結算';
  n := _checkin_flow(owner, (date '2030-01-07' + time '17:10') at time zone 'Asia/Taipei');
  assert n = 1, format('17:10 結算早上那天：%s', n);
  assert (select status from morning_days where id = d) = 'archived', '封存';
  assert (select count(*) from score_events where class_id = c) = 2, format('扣兩筆（乙繳交、丁書包），實際 %s', (select count(*) from score_events where class_id = c));
  assert (select string_agg(st.name_zh || e.delta, ',' order by st.student_no) from score_events e join students st on st.id = e.student_id where e.class_id = c) = '乙-50,丁-50', '扣對人';
  assert (select bool_and(reason = '早修打卡' and ref_id = d) from score_events where class_id = c), '原因與哪一天';
  assert not exists (select 1 from homework_assignments where class_id = c), '全班免的加項不轉作業小管家';
  assert _checkin_flow(owner, (date '2030-01-07' + time '17:30') at time zone 'Asia/Taipei') = 0, '不會重複扣';
  assert (select count(*) from score_events where class_id = c) = 2, '還是兩筆';
end $$;

-- 2. 舊日子（2027-01-03 以前）不扣分、仍是 17:05 結算
set local role authenticated;
do $$ declare d uuid; bag uuid; begin
  d := morning_day_create('0c000000-0000-0000-0000-0000000000a7', '2026-12-30', '[{"kind":"bag","name":"整理今天書包"}]');
  select id into bag from morning_items where day_id = d;
  perform morning_set_done(bag, '5a000000-0000-0000-0000-000000000001', true);
  insert into ids values ('oldday', d);
end $$;
reset role;
do $$ begin
  assert _checkin_close('2026-12-30') = '17:05' and _checkin_close('2027-01-04') = '17:10', '結算時間依日期';
  assert _noon_cutoff('2026-12-30') = '17:00' and _noon_cutoff('2027-01-04') = '13:35', '中午結算依日期';
  perform _morning_transfer((select md from morning_days md where id = (select v from ids where k = 'oldday')));
  assert (select count(*) from score_events where class_id = '0c000000-0000-0000-0000-0000000000a7') = 2, '舊日子不扣分';
end $$;

-- 3. 中午：13:35 結算，沒完成每項扣 50；中午不在、全班免不扣；逾時不扣
do $$
declare owner uuid := '00000000-0000-0000-0000-0000000000a7'; c uuid := '0c000000-0000-0000-0000-0000000000a7';
  s1 uuid := '5a000000-0000-0000-0000-000000000001'; s2 uuid := '5a000000-0000-0000-0000-000000000002';
  s3 uuid := '5a000000-0000-0000-0000-000000000003'; s4 uuid := '5a000000-0000-0000-0000-000000000004';
  i1 uuid; i2 uuid; i3 uuid; day uuid; r jsonb; n int; base int;
  at1240 timestamptz := (date '2030-01-08' + time '12:40') at time zone 'Asia/Taipei';
  at1300 timestamptz := (date '2030-01-08' + time '13:00') at time zone 'Asia/Taipei';
  at1335 timestamptz := (date '2030-01-08' + time '13:35') at time zone 'Asia/Taipei';
begin
  select coalesce(count(*), 0) into base from score_events where class_id = c;
  select id into i1 from noon_items where class_id = c and archived_at is null order by sort_order limit 1;
  select id into i2 from noon_items where class_id = c and archived_at is null order by sort_order offset 1 limit 1;
  select id into i3 from noon_items where class_id = c and archived_at is null order by sort_order offset 2 limit 1;
  -- 只留三項
  update noon_items set archived_at = now() where class_id = c and id not in (i1, i2, i3);
  r := _noon_set_done(c, i1, s1, true, at1240); day := (r->>'day_id')::uuid;
  assert (select scheduled_archive_at from noon_days where id = day) = at1335, '2027 以後的日子 13:35 結算';
  perform _noon_set_done(c, i2, s1, true, at1240); perform _noon_set_done(c, i3, s1, true, at1300);  -- 甲：都完成（一項逾時）
  assert (select result from noon_marks where day_id = day and student_id = s1 and day_item_id = (select id from noon_day_items where day_id = day and template_id = i3)) = 'late', '13:00 逾時';
  perform _noon_set_done(c, i1, s2, true, at1240);                                                      -- 乙：欠第二項（第三項全班免）
  perform _noon_set_leave(c, '2030-01-08', s3, true, at1240);                                           -- 丙：中午不在
  update noon_day_items set class_exempt = true where day_id = day and template_id = i3;                -- 第三項全班免
  -- 丁：三項都沒做 → 第三項全班免，扣兩項
  begin
    perform _noon_set_done(c, i2, s2, true, at1335);
    assert false, '13:35 之後不能打卡';
  exception when others then assert sqlerrm = 'noon_closed', sqlerrm; end;
  assert (noon_compute_summary(day)->'overall'->>'items')::int = 2, '全班免的項目不算進結算';
  assert _noon_archive_due(owner, at1335 - interval '1 second', interval '0', null) = 0, '13:35 前不封存';
  n := _noon_archive_due(owner, at1335, interval '0', null);
  assert n = 1 and (select status from noon_days where id = day) = 'archived', '13:35 封存';
  assert (select count(*) from score_events where class_id = c and reason = '中午打卡') = 3,
    format('乙一項＋丁兩項＝3 筆，實際 %s', (select count(*) from score_events where class_id = c and reason = '中午打卡'));
  assert not exists (select 1 from score_events where class_id = c and reason = '中午打卡' and student_id in (s1, s3)), '完成、逾時完成、中午不在都不扣';
  assert (select bool_and(ref_id = day and delta = -50) from score_events where reason = '中午打卡'), '每筆 -50、記哪一天';
  assert _noon_archive_due(owner, at1335 + interval '1 hour', interval '0', null) = 0, '不會重複';
  insert into ids values ('nday', day);
end $$;

-- 封存後補標「中午不在」：那天的中午扣分取消
set local role authenticated;
do $$ declare c uuid := '0c000000-0000-0000-0000-0000000000a7'; s4 uuid := '5a000000-0000-0000-0000-000000000004'; begin
  perform noon_set_away(c, '2030-01-08', s4, true, '外務');
  assert (select count(*) from score_events where student_id = s4 and reason = '中午打卡' and undone_at is not null) = 2, '丁的兩筆取消';
  assert (select count(*) from score_events where student_id = '5a000000-0000-0000-0000-000000000002' and reason = '中午打卡' and undone_at is null) = 1, '乙不受影響';
  assert (select count(*) from score_events where student_id = s4 and reason = '早修打卡' and undone_at is null) = 1, '早修的扣分不受影響';
end $$;

-- 撲滿復原上一步：跳過自動扣分，只復原手動的
do $$ begin insert into ids values ('man', score_add('0c000000-0000-0000-0000-0000000000a7', '5a000000-0000-0000-0000-000000000001', 5, '上課')); end $$;
reset role;
update score_events set created_at = now() - interval '1 day' where id = (select v from ids where k = 'man');  -- 手動的比自動扣分早
set local role authenticated;
do $$ declare c uuid := '0c000000-0000-0000-0000-0000000000a7'; r uuid; begin
  r := score_undo(c);
  assert r = (select v from ids where k = 'man'), '復原的是手動那一筆，不是自動扣分';
  assert (select count(*) from score_events where class_id = c and ref_id is not null and undone_at is null) >= 3, '自動扣分都還在';
  assert score_undo(c) is null, '沒有手動的可以復原就不動';
end $$;

-- 4. 沒有人打過中午卡的日子不扣（當作沒有進行）；舊日子 17:00 結算照舊
reset role;
do $$
declare owner uuid := '00000000-0000-0000-0000-0000000000a7'; c uuid := '0c000000-0000-0000-0000-0000000000a7'; day uuid; before int;
begin
  select count(*) into before from score_events where class_id = c;
  perform _noon_set_leave(c, '2030-01-09', '5a000000-0000-0000-0000-000000000001', true, (date '2030-01-09' + time '12:00') at time zone 'Asia/Taipei');
  perform _noon_archive_due(owner, (date '2030-01-09' + time '13:40') at time zone 'Asia/Taipei', interval '0', null);
  assert (select count(*) from score_events where class_id = c) = before, '沒有人打卡的日子不扣';
  day := ((_noon_set_done(c, (select id from noon_items where class_id = c and archived_at is null order by sort_order limit 1),
          '5a000000-0000-0000-0000-000000000001', true, (date '2026-12-29' + time '14:00') at time zone 'Asia/Taipei'))->>'day_id')::uuid;
  assert (select scheduled_archive_at from noon_days where id = day) = (date '2026-12-29' + time '17:00') at time zone 'Asia/Taipei', '舊日子 17:00';
  perform _noon_archive_due(owner, (date '2026-12-29' + time '17:00') at time zone 'Asia/Taipei', interval '0', null);
  assert (select count(*) from score_events where class_id = c) = before, '舊日子不扣';
end $$;

-- 5. 任務打卡：全班免（只改還沒完成的）、一天最多 12 格
set local role authenticated;
do $$
declare c uuid := '0c000000-0000-0000-0000-0000000000a7'; t uuid; r jsonb;
  s1 uuid := '5a000000-0000-0000-0000-000000000001';
begin
  t := task_create(c, 12, '第十二格', null, null, '');
  perform task_set_done(t, s1, true);
  r := task_set_exempt_all(t, true);
  assert (r->>'changed')::int = 3, format('三人改免交：%s', r);
  assert (select state from checkin_task_marks where task_id = t and student_id = s1) = 'done', '已完成的不動';
  assert (select count(*) from checkin_events where task_id = t and action = 'exempt') = 3, '每人一筆事件（可查）';
  r := task_set_exempt_all(t, false);
  assert (select count(*) from checkin_task_marks where task_id = t and state = 'pending') = 3, '取消後恢復未完成';
  assert (select state from checkin_task_marks where task_id = t and student_id = s1) = 'done', '已完成的還是完成';
  insert into ids values ('t12', t);
end $$;

-- 6. 中午全班免的 RPC（今天；台北時間已過 13:35 就跳過）
do $$
declare c uuid := '0c000000-0000-0000-0000-0000000000a7'; r jsonb; tpl uuid;
begin
  if (now() at time zone 'Asia/Taipei')::time >= _noon_cutoff((now() at time zone 'Asia/Taipei')::date) then
    raise notice '台北時間已過中午結算，跳過 noon_set_class_exempt 的「今天」測試';
    return;
  end if;
  select id into tpl from noon_items where class_id = c and archived_at is null order by sort_order limit 1;
  r := noon_set_class_exempt(c, tpl, true);
  assert (select class_exempt from noon_day_items where day_id = (r->>'day_id')::uuid and template_id = tpl), '設成全班免';
  perform noon_set_class_exempt(c, tpl, false);
  assert not (select class_exempt from noon_day_items where day_id = (r->>'day_id')::uuid and template_id = tpl), '取消全班免';
end $$;

-- 7. 權限：別的老師、沒登入都不能用
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', true);
do $$ begin
  begin perform task_set_exempt_all((select v from ids where k = 't12'), true); assert false, '別人的任務';
  exception when insufficient_privilege then null; end;
  begin perform morning_set_exempt_all((select v from ids where k = 'bag'), true); assert false, '別人的早上';
  exception when insufficient_privilege or invalid_parameter_value then null; end;
  begin perform noon_set_class_exempt('0c000000-0000-0000-0000-0000000000a7', gen_random_uuid(), true); assert false, '別人的中午';
  exception when insufficient_privilege then null; end;
  assert not exists (select 1 from score_events), '別人看不到扣分';
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform task_set_exempt_all((select v from ids where k = 't12'), true); assert false;
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('authenticated', 'public._noon_archive_due(uuid, timestamptz, interval, text)', 'execute'), '內部函式不開放';
  assert not has_function_privilege('authenticated', 'public._checkin_flow(uuid, timestamptz)', 'execute'), '內部函式不開放';
  assert not has_function_privilege('anon', 'public.morning_set_exempt_all(uuid, boolean)', 'execute'), 'anon 不能呼叫';
end $$;
select 'unified_checkin PASSED';
rollback;
