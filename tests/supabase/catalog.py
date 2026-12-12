"""Reconstruct the exported public catalog in the disposable database only."""
import json
from pathlib import Path


def read_catalog(path):
    text = Path(path).expanduser().read_text(encoding="utf-8-sig").strip()
    if text.startswith("|"):
        text = text.splitlines()[-1].strip("| ").replace(r"\|", "|").replace("\\\\", "\\")
    return json.loads(text)


def acl_sql(target, acl):
    privileges = dict(zip("arwdDxtmUX", ["insert","select","update","delete","truncate",
                                       "references","trigger","maintain","usage","execute"]))
    yield f"revoke all on {target} from public,anon,authenticated,service_role;"
    for grant in acl:
        grantee, privs = grant.split("/")[0].split("=")
        if grantee != "postgres":
            assert grantee in ("", "anon", "authenticated", "service_role")
            yield f"grant {','.join(privileges[c] for c in privs)} on {target} to {grantee or 'public'};"


def ddl(d):
    yield "begin; set local search_path=public,extensions; set local check_function_bodies=off;"
    serial = []
    for table, col, _, _, _, _, default in d["columns"]:
        if default and default.startswith("nextval("):
            seq = default.split("'")[1]
            yield f"create sequence public.{seq};"
            serial.append(f"alter sequence public.{seq} owned by public.{table}.{col};")
    for item in d["relations"]:
        assert item["owner"] == "postgres"
        if item["relkind"] == "S":
            continue
        assert item["relkind"] == "r"
        name = item["relation"]
        columns = []
        for table, col, typ, required, identity, acl, default in d["columns"]:
            if table != name:
                continue
            assert not acl
            spec = f'"{col}" {typ}'
            if identity:
                spec += " generated " + {"a":"always","d":"by default"}[identity] + " as identity"
            if default:
                spec += " default " + default
            if required:
                spec += " not null"
            columns.append(spec)
        yield f"create table public.{name} ({','.join(columns)});"
        if item["relrowsecurity"]:
            yield f"alter table public.{name} enable row level security;"
        if item["relforcerowsecurity"]:
            yield f"alter table public.{name} force row level security;"
    yield from serial
    keys = set()
    for table, name, definition, valid in sorted(d["constraints"],key=lambda x:x[2].startswith("FOREIGN")):
        assert valid
        yield f'alter table public.{table} add constraint "{name}" {definition};'
        keys.add(name)
    for index in d["indexes"]:
        if index["indexname"] not in keys:
            yield index["indexdef"] + ";"
    for r in d["relations"]:
        kind = "sequence" if r["relkind"]=="S" else "table"
        yield from acl_sql(f"{kind} public.{r['relation']}",r["relacl"])
    for r in d["routines"]:
        assert r["owner"] == "postgres"
        yield r["definition"].rstrip() + ";"
        yield from acl_sql("function public."+r["signature"], r["proacl"])
    for p in d["policies"]:
        name = p["policyname"].replace('"','""')
        sql = f'create policy "{name}" on public.{p["tablename"]} as {p["permissive"]} for {p["cmd"]} to {",".join(p["roles"])}'
        if p["qual"]:
            sql += " using ("+p["qual"]+")"
        if p["with_check"]:
            sql += " with check ("+p["with_check"]+")"
        yield sql+";"
    for trigger, enabled in d["triggers"]:
        assert enabled == "O"
        yield trigger+";"
    yield "notify pgrst,'reload schema'; commit;"
