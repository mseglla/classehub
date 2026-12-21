"""Rehearse phase 2 and the registration closure with local Docker images, no published ports or external requests."""
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import time
import uuid

from catalog import ddl, read_catalog

HERE = Path(__file__).resolve().parent
SQL = HERE.parents[1] / "sql"
DB = secrets.token_hex(24)
KEY = secrets.token_hex(32)
PROJECT = "classehub-test-" + secrets.token_hex(5)
ENV = dict(os.environ, DB_SECRET=DB, JWT_SECRET=KEY)
COMPOSE = ["docker", "compose", "-p", PROJECT, "-f", str(HERE / "compose.yaml")]
EXEC = ["exec", "-T", "db"]


def docker(*args, data="", check=True):
    result = subprocess.run([*COMPOSE, *args], input=data, text=True, stdout=subprocess.PIPE,
                            env=ENV, check=check)
    return result.stdout.strip()


def sql(statement, owner="postgres"):
    return docker(*EXEC, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", owner, "-d", "postgres",
                  data=statement)


def token():
    def b64(b):
        return base64.urlsafe_b64encode(b).decode().rstrip("=")
    head = b64(b'{"alg":"HS256","typ":"JWT"}')
    body = b64(json.dumps({"role":"service_role", "exp":int(time.time())+1800}).encode())
    msg = head + "." + body
    return msg + "." + b64(hmac.new(KEY.encode(), msg.encode(), hashlib.sha256).digest())


service = token()


def http(path, jwt=None, body=None, method=None, expect=(200,201,204), auth=False, minimal=False):
    base = "http://auth:9999/" if auth else "http://rest:3000/"
    args = ["curl","-sS","--max-time","8","-w","%{http_code}", "-X",method or ("GET" if body is None else "POST"),
            "-H","Content-Type: application/json", "-H","Prefer: return=minimal" if minimal else "Prefer: return=representation"]
    if jwt:
        args += ["-H","Authorization: Bearer "+jwt]
    if body is not None:
        args += ["--data-binary","@-"]
    raw = docker(*EXEC,*args,base+path,data=json.dumps(body))
    code = int(raw[-3:])
    if code not in expect:
        raise AssertionError((path,code,raw[:-3][:240]))
    return json.loads(raw[:-3]) if raw[:-3].strip() else None


def login(label):
    account = {"email":label+"@example.invalid","password":secrets.token_urlsafe(24)}
    created = http("admin/users",service,{**account,"email_confirm":True},auth=True)
    session = http("token?grant_type=password",body=account,auth=True)
    assert session["user"]["id"] == created["id"]
    return created["id"], session["access_token"]


def snapshot():
    return json.loads(sql((SQL / "check_class_family_isolation.sql").read_text()))


def compare(d, live):
    def canonical(row):
        if isinstance(row,dict):
            row = {k:sorted(v) if k.endswith("acl") and v else v for k,v in row.items() if k!="oid"}
        return json.dumps(row,sort_keys=True)
    for k in ("relations","columns","routines","constraints","indexes","triggers","policies","effective"):
        a,b = [sorted(map(canonical,x[k])) for x in (d,live)]
        assert a==b, (k,len(a),len(b),next(iter(set(a)^set(b)),"")[:180])
    def defaults(doc):
        return sorted((r["defaclobjtype"],sorted(r["defaclacl"])) for r in doc["defaults"]
                      if r["defaclnamespace"]=="2200")
    assert defaults(d)==defaults(live)
    if "sequence_privileges" in d:
        assert sorted(d["sequence_privileges"])==sorted(live["sequence_privileges"])
    print("Matched exported public objects, permissions and schema defaults",flush=True)


def start():
    context = subprocess.check_output(["docker","context","inspect","--format","{{.Endpoints.docker.Host}}"],text=True)
    assert context.startswith("unix://") and not os.getenv("DOCKER_HOST"), "Local Docker socket required"
    docker("up","-d","--pull","never","--wait","db")
    sql(f"alter role supabase_auth_admin password '{DB}'; alter role authenticator password '{DB}';","supabase_admin")
    docker("up","-d","--pull","never","auth","rest")
    docker(*EXEC,"sh","-ec","for i in $(seq 1 40); do curl -fs http://auth:9999/health >/dev/null && curl -fs http://rest:3000/ >/dev/null && exit 0; sleep 1; done; exit 1")


def unchanged():
    return sql("""select jsonb_agg(f order by f.id) from ch_families f where f.needs_review and f.is_active;
        select jsonb_agg(e order by e.id) from ch_events e where e.id in (1,3,5);
        select jsonb_agg(o order by o.id) from ch_organizations o where o.event_id in (1,3,5);
        select jsonb_agg(i order by i.id) from ch_checklist_items i where i.event_id in (1,3,5);""")


def validate(d):
    sql("\n".join(ddl(d)))
    sql((HERE/"seed.sql").read_text())
    delegate_id,delegate = login("delegate")
    admin_id,admin = login("admin")
    _,outsider = login("member")
    sql(f"""insert into ch_admin_class_permissions(user_id,class_id,role)
         values ('{delegate_id}',1,'delegate'),('{admin_id}',1,'admin');""")
    before = snapshot()
    compare(d,before)
    assert before["checks"]["active_pending"]==17 and before["checks"]["invalid_events"]==0
    assert all(v==0 for k,v in before["checks"].items() if k.startswith("invalid_"))
    original = unchanged()
    for stage in ["enforce","rollback","enforce"]:
        sql((SQL/f"20261211_class_family_isolation_{stage}.sql").read_text())
        time.sleep(0.7)
        assert unchanged()==original
        if stage=="rollback":
            compare(before,snapshot())
            assert http("families?select=id")
        else:
            assert http("ch_families?select=id",outsider)==[]
            assert len(http("ch_families?select=id",delegate))==18
        print(stage,"OK",flush=True)
    signup = historical_signup()
    secure_registration(delegate,admin,outsider,signup)
    flows(delegate_id,delegate,admin_id,admin,outsider)
    for probe in ("flows","quota"):
        if probe=="quota":
            sql("""insert into ch_push_security_attempts(action,ip_hash)
              select 'class_family_data', (select ip_hash from ch_push_security_attempts limit 1)
              from generate_series(1,120)""")
        subprocess.run(["node", str(HERE/"api.cjs"),PROJECT,probe],check=True,input=service,text=True,
                       env={k:ENV[k] for k in ("PATH","HOME")})
    print("API + supabase-js + PostgREST, simulated recovery, legacy reads and 429 OK",flush=True)
    assert unchanged()==original


def historical_signup():
    # Phase 2 alone still exposes signup. Never expect success after the new migration.
    assert [r["id"] for r in http("rpc/get_public_signup_classes_for_class",body={"p_class_slug":"class-a"})]==[1,2]
    signup={"p_class_slug":"class-b","p_child_name":"Sample   Child","p_child_birth_date":"2020-01-01",
            "p_adult_name":"Sample","p_email":"sample@example.invalid"}
    # Delete only the newly created fixture after this probe so exactly 17 pending records remain.
    assert http("rpc/normalize_family_name",body={"input_text":"  Sample   Child "})=="sample child"
    result=http("rpc/self_register_family",body=signup)[0]
    assert result["status"]=="created"
    assert http("rpc/self_register_family",body={**signup,"p_child_name":"sample child"})[0]["status"]=="possible_duplicate"
    assert http("rpc/get_family_by_pin",service,{"p_class_id":2,"p_access_pin":result["access_pin"]})[0]["id"]==result["family_id"]
    sql(f"delete from ch_families where id={int(result['family_id'])} and student_name='Sample   Child';")
    print("Historical phase 2 public signup reproduced",flush=True)
    return signup


def registration_check():
    return json.loads(sql((SQL/"check_secure_family_registration.sql").read_text()))


def registration_rows():
    tables = ("ch_families","ch_family_contacts","ch_admin_class_permissions","ch_poll_votes",
              "ch_organization_responses","ch_organization_registrations","ch_checklist_item_status")
    return sql("".join(f"select jsonb_agg(t order by to_jsonb(t)) from {table} t;" for table in tables))


def secure_registration(delegate,admin,outsider,signup):
    migration = (SQL/"20261221_secure_family_registration.sql").read_text()
    # Add a second signature whose only browser permission comes from a group.
    sql("create role signup_group; grant signup_group to anon,authenticated;", "supabase_admin")
    sql("""create function public.self_register_family(p_legacy text) returns boolean
           language sql as 'select true';
           revoke all on function public.self_register_family(text) from public,anon,authenticated,service_role;
           grant execute on function public.self_register_family(text) to signup_group;
           insert into ch_family_contacts(family_id,email) values(101,'existing@example.invalid');
           insert into ch_poll_votes(poll_id,option_id,family_id) values(2,3,102);
           insert into ch_organization_responses(organization_id,family_id,response) values(3,102,'no');
           notify pgrst,'reload schema';""")
    before = registration_check()
    assert before["registration_count"] == len(before["registration"]) == 2
    assert before["active_pending"] == 17 and before["votes"] == before["responses"] == 1
    assert all(before["phase2"].values()), before["phase2"]
    assert all(r["owner_is_executor"] and not r["browser_in_owner"] for r in before["registration"])
    assert any(r["public_grants"] and r["anon_direct"] and r["authenticated_direct"]
               for r in before["registration"])
    assert any(r["anon_inherited"] and r["authenticated_inherited"] and not r["public_grants"]
               for r in before["registration"])
    assert all(r["anon"] and r["authenticated"] for r in before["registration"])
    rows = registration_rows()
    denied = (401,403,404)
    for stage in ("closure","reapply after simulated client rollback"):
        if stage != "closure":
            # Abort a second application and verify the committed protection remains.
            assert migration.rstrip().endswith("commit;")
            sql(migration.rsplit("commit;",1)[0] + "rollback;")
            assert registration_check() == after
            http("rpc/self_register_family",body=signup,expect=denied)
        # Rollback keeps the deny migration. Reapply it and replay obsolete clients.
        sql(migration)
        time.sleep(0.7)
        after = registration_check()
        assert len(after["registration"]) == 2
        for r in after["registration"]:
            assert not any(r[k] for k in ("anon","authenticated","service_role","other_grants"))
        assert not after["review_rpcs"]
        assert {**before,"registration":after["registration"]} == after
        for jwt in (None,outsider,delegate,admin,service):
            for args in (signup,{"p_legacy":"old"}):
                http("rpc/self_register_family",jwt,args,expect=denied)
        assert registration_rows() == rows
        print(stage,"OK",flush=True)

    for jwt,classes in [(None,[1]),(outsider,[1]),(delegate,[2,3]),(admin,[2,3])]:
        for cid in classes:
            http("ch_families",jwt,{"class_id":cid,"student_name":"Denied","access_pin":"8181"},
                 expect=(401,403),minimal=True)
            http("ch_family_contacts",jwt,{"family_id":100+cid,"email":"denied@example.invalid"},
                 expect=(401,403),minimal=True)
            if jwt:
                assert http(f"ch_families?id=eq.{100+cid}",jwt,{"access_pin":"8181"},"PATCH")==[]
    assert registration_rows() == rows
    for role,jwt,pin in [("admin",admin,"8181"),("delegate",delegate,"8182")]:
        # Mirror AdminPage: identity/defaults, issue PIN separately, add recovery contact.
        family=http("ch_families",jwt,{"class_id":1,"student_name":"New "+role})[0]
        assert family["is_active"] and not family["needs_review"] and family["created_via"]=="admin"
        fid=family["id"]
        assert http(f"ch_families?id=eq.{fid}",jwt,{"access_pin":pin},"PATCH")[0]["access_pin"]==pin
        assert http("ch_family_contacts",jwt,{"family_id":fid,"email":role+"@example.invalid"})[0]["id"]
        assert http("rpc/get_family_by_pin",service,{"p_class_id":1,"p_access_pin":pin})[0]["id"]==fid
        assert not http("rpc/get_family_by_pin",service,{"p_class_id":2,"p_access_pin":pin})
    assert http("rpc/get_family_by_pin",service,{"p_class_id":1,"p_access_pin":"4001"})[0]["id"]==201
    print("RLS registration, PIN and contact checks OK",flush=True)


def flows(delegate_id,delegate,admin_id,admin,outsider):
    denied=(401,403,404)
    access={"p_class_id":1,"p_access_pin":"1111"}
    for jwt in [None,outsider,delegate]:
        for table in ["families","category_limits","ch_push_security_attempts","ch_push_subscriptions"]:
            http(table,jwt,expect=denied)
        for name,args in [
            ("get_public_class_data_with_pin",access),("get_family_by_pin",access),
            ("get_public_families_for_class",{"p_class_id":1}),
            ("get_class_family_data",access),("get_checklist_item_status_with_pin",access),
            ("check_push_rate_limit",{"p_action":"class_family_data","p_ip_hash":"a"*64})]:
            http("rpc/"+name,jwt,args,expect=denied)
    assert sql("""select count(*) from pg_class c cross join (values ('anon'),('authenticated')) u(r)
      where c.relnamespace='public'::regnamespace and (
        (c.relkind='r' and has_table_privilege(r,c.oid,'TRUNCATE,MAINTAIN')) or
        (c.relkind='S' and has_sequence_privilege(r,c.oid,'UPDATE,SELECT')))""")=="0"
    assert sql("""select count(*) from ch_phase2_backup.sequences
      where has_sequence_privilege('anon',seq,'USAGE') or
        (has_sequence_privilege('authenticated',seq,'USAGE') and seq<>'ch_family_contacts_id_seq'::regclass)""")=="0"
    assert sql("""select count(*) from ch_phase2_backup.sequences""")=="23"
    assert sql("""select count(*) from pg_proc p where p.pronamespace='public'::regnamespace
      and (p.proname like '%pin%' or p.proname in ('get_class_family_data','get_public_families_for_class','check_push_rate_limit'))
      and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))""")=="0"
    assert http("rpc/get_family_by_pin",service,access)[0]["id"]==101
    for cid,events in [(1,[1,7]),(2,[3,7]),(3,[5,9])]:
        payload=http("rpc/get_class_family_data",service,{"p_class_id":cid,"p_access_pin":"3333" if cid==3 else "1111"})
        assert sorted(e["id"] for e in payload["events"])==events
        assert sorted(e["id"] for e in payload["checklist"])==events
        assert all("child_birth_date" not in f and "access_pin" not in f for f in payload["families"])
        assert [o["id"] for o in payload["organizations"]]==events[:1]
    http("rpc/get_class_family_data",service,{**access,"p_class_id":3},expect=(403,))
    for old,new in [("1111","0002"),("0002","1111")]:
        assert http("rpc/change_family_access_pin",service,{"p_class_id":1,"p_current_pin":old,"p_new_pin":new})[0]["success"]
        assert not http("rpc/get_family_by_pin",service,{"p_class_id":1,"p_access_pin":old})
    for item in [1,7,3,9]:
        http("rpc/set_checklist_item_status_with_pin",service,{**access,"p_checklist_item_id":item,"p_is_done":True},
             expect=(200,) if item in [1,7] else (400,))
    assert sorted(s["checklist_item_id"] for s in http("rpc/get_checklist_item_status_with_pin",service,access))==[1,7]
    http("rpc/set_checklist_item_status_with_pin",service,{**access,"p_checklist_item_id":1,"p_is_done":False})
    vote={"p_poll_id":1,"p_access_pin":"1111","p_option_ids":[1,2]}
    http("rpc/vote_poll_with_pin_options",service,vote)
    http("rpc/vote_poll_with_pin_options",service,{**vote,"p_option_ids":[3]},expect=(400,))
    assert len(http("ch_poll_votes",delegate))==2
    reg={"p_organization_id":1,"p_access_pin":"1111","p_adults_count":2,"p_children_count":1,"p_under3_count":0}
    http("rpc/register_organization_with_pin",service,reg)
    assert http("ch_organization_registrations",delegate)[0]["family_id"]==101
    http("rpc/respond_organization_with_pin",service,{"p_organization_id":1,"p_access_pin":"1111","p_response":"no"})
    assert http("ch_organization_registrations",delegate)==[]
    print("Family RPCs, shared PIN, checklist, votes and cancellation OK",flush=True)

    for jwt in (admin,delegate):
        for table in ("ch_events","ch_checklist_items"):
            assert sorted(r["id"] for r in http(table,jwt))==[1,7]
        assert [r["class_id"] for r in http("ch_tasks",jwt)]==[1]
        assert [r["family_id"] for r in http("ch_organization_contributions",jwt)]==[101]
        assert http("rpc/ch_user_can_read_event",jwt,{"p_event_id":9}) is False
        assert http("rpc/ch_user_can_manage_event",jwt,{"p_event_id":9}) is False
        assert http("ch_families?id=eq.102",jwt,{"student_name":"Other"},"PATCH")==[]
        http("ch_admin_class_permissions",jwt,{"user_id":delegate_id,"class_id":2,"role":"admin"},expect=denied)
    http("ch_feedback",body={"class_id":1,"message":"Anonymous test"},minimal=True)
    assert http("ch_feedback",delegate)[0]["message"]=="Anonymous test"
    assert http("ch_events?id=eq.7",delegate,{"title":"Blocked"},"PATCH")==[]
    assert http("ch_events?id=eq.7",admin,{"title":"Updated"},"PATCH")[0]["title"]=="Updated"
    assert http("ch_events?id=eq.9",admin,{"title":"Blocked"},"PATCH")==[]
    assert http("ch_checklist_items?id=eq.7",delegate,{"text":"Blocked"},"PATCH")==[]
    assert http("ch_checklist_items?id=eq.7",admin,{"text":"Updated"},"PATCH")
    assert http("ch_family_contacts",delegate,{"family_id":101,"email":"test@example.invalid"})[0]["id"]
    http("ch_organization_participants",delegate,{"family_id":102,"organization_id":1},expect=(400,403))
    http("ch_push_subscriptions",service,{"class_id":2,"family_id":101,"endpoint":"https://push.invalid/test",
         "p256dh":"fake","auth":"fake"},expect=(400,))
    print("Delegates, administrators, outsider and cross-school checks OK",flush=True)

    for cid,user in [(1,delegate_id),(2,admin_id),(3,admin_id)]:
        for pref in ["push_new_events","push_day_before"]:
            assert http("rpc/ch_set_push_preference",service,{"p_user_id":user,"p_class_id":cid,
                   "p_preference":pref,"p_enabled":True})==(cid==1)
    sql("update ch_classes set push_new_events=true where id in (2,3)")
    publication={"p_class_id":1,"p_event":{"event_type":"escola","title":"Synthetic","start_date":sql("select current_date+3;")},
      "p_publication_type":"info","p_close_date":None,"p_family_ids":[],"p_enqueue":True,
      "p_request_id":str(uuid.uuid4()),"p_user_id":admin_id}
    http("rpc/ch_publish_event",delegate,publication,expect=denied)
    http("rpc/ch_publish_event",service,{**publication,"p_user_id":delegate_id},expect=(403,))
    eid=http("rpc/ch_publish_event",service,publication)
    assert eid==http("rpc/ch_publish_event",service,publication)
    assert sorted(j["class_id"] for j in http("ch_push_jobs",service))==[1,2]
    claims={"p_event_id":eid,"p_limit":50}
    assert len(http("rpc/ch_claim_push_deliveries",service,claims))==2
    assert not http("rpc/ch_claim_push_deliveries",service,claims)
    http("rpc/ch_enqueue_push_reminders",service,{"p_scheduled_at":sql("select now();")})
    assert [j["class_id"] for j in http("ch_push_jobs?reminder_date=not.is.null",service)]==[1]
    print("Local notification jobs, recipients, idempotency, claims and reminders OK. No delivery.",flush=True)



if __name__=="__main__":
    if not __debug__:
        raise RuntimeError("Enable assertions")
    catalog = read_catalog(sys.argv[1] if len(sys.argv)>1 else "~/Downloads/Texto pegado(2).txt")
    try:
        start()
        validate(catalog)
    finally:
        docker("down","-v",check=False)
