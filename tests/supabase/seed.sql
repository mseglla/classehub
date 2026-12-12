-- Only synthetic IDs, names, credentials and non-routable destinations.
insert into ch_schools(id,name,slug) values (10,'School A','school-a'),(20,'School B','school-b');
insert into ch_classes(id,school_id,name,slug) values
 (1,10,'Class A','class-a'),(2,10,'Class B','class-b'),(3,20,'Class C','class-c');
insert into ch_families(id,class_id,student_name,access_pin,child_birth_date) values
 (101,1,'One','1111','2020-03-01'),(102,2,'Two','1111','2020-05-01'),(103,3,'Three','3333','2020-07-01');
insert into ch_families(id,class_id,student_name,access_pin,needs_review,created_via)
 select 200+i,1,'Pending '||i,(4000+i)::text,true,'self_registration' from generate_series(1,17) i;
insert into ch_events(id,class_id,school_id,event_type,title,start_date) values
 (1,1,null,'classe','Local A',current_date+1),(3,2,null,'classe','Local B',current_date+1),
 (5,3,null,'classe','Local C',current_date+1),(7,null,10,'escola','School A',current_date+2),
 (9,null,20,'escola','School B',current_date+2);
select setval('ch_events_id_seq',10);
insert into ch_checklist_items(id,event_id,text) select id,id,title from ch_events;
insert into ch_tasks(class_id,event_id,title) select class_id,id,title from ch_events where class_id is not null;
insert into ch_organizations(id,class_id,event_id,title,organization_type)
 select id,class_id,id,title,'registration' from ch_events where class_id is not null;
select setval('ch_organizations_id_seq',10);
insert into ch_organization_participants(organization_id,family_id) values(1,101),(3,102),(5,103);
insert into ch_organization_targets(organization_id,category) values (1,'A'),(3,'B');
insert into ch_organization_contributions(organization_id,family_id,category,contribution)
 values (1,101,'A','Item A'),(3,102,'B','Item B');
insert into ch_polls(id,class_id,question,allows_multiple_votes) values (1,1,'A',true),(2,2,'B',false);
insert into ch_poll_options(id,poll_id,text) values (1,1,'X'),(2,1,'Y'),(3,2,'Z');
insert into ch_push_subscriptions(family_id,class_id,endpoint,p256dh,auth)
 select id,class_id,'https://push.invalid/'||id,'fake','fake' from ch_families where id in (101,102,103);
insert into families(student_name) values ('Legacy synthetic');
insert into category_limits(category,max_slots) values ('Menjar',2);
