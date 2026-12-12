"""Load the supplied catalog export only in a fresh, private PostgreSQL cluster."""
import csv
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/"tests"/"supabase"))
from catalog import read_catalog

catalog = read_catalog(sys.argv[2] if len(sys.argv)>2 else "~/Downloads/Texto pegado(2).txt")
normalize = next(r for r in catalog["routines"] if r["signature"]=="normalize_family_name(text)")
source = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else Path.home() / "Downloads/classehub_rpc_produccio.csv"
with source.open(encoding="utf-8-sig", newline="") as stream:
    rows = list(csv.DictReader(stream))
if len(rows) != 12 or len({row["signature"] for row in rows}) != 12:
    raise ValueError("Expected 12 exported RPC signatures")

with tempfile.TemporaryDirectory(dir="/tmp") as work:
    # Do not inherit credentials, service files or remote PG connection settings.
    env = {"PATH": os.environ["PATH"], "HOME": work, "LC_ALL": "C"}
    def run(*cmd):
        subprocess.run(cmd, check=True, env=env, cwd=root)

    fixtures = Path(work) / "rpc.sql"
    with fixtures.open("w") as out:
        print(normalize["definition"]+";",file=out)
        for row in rows:
            signature = row["signature"]
            if row["owner"] != "postgres" or row["security_definer"] != "true":
                raise ValueError(signature)
            print(row["definition"].rstrip().rstrip(";") + ";", file=out)
            print(f"revoke all on function public.{signature} from public;", file=out)
            for entry in row["permissions"].strip("{}").split(","):
                role, grant = entry.split("=")
                if role not in ("", "postgres", "anon", "authenticated", "service_role") or grant != "X/postgres":
                    raise ValueError(entry)
                print(f"grant execute on function public.{signature} to {role or 'public'};", file=out)

    data = work + "/pg"
    run("initdb", "-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C")
    run("pg_ctl", "-D", data, "-l", work+"/log", "-o", f"-k {work} -c listen_addresses=''", "start")
    try:
        # The independent limiter suite creates its own roles.
        run("psql", "-Xq", "-h", work, "-U", "postgres", "-d", "postgres",
            "-f", "tests/sql/class-family-rate-limit.sql")
        run("psql", "-Xq", "-h", work, "-U", "postgres", "-d", "postgres",
            "-v", "ON_ERROR_STOP=1", "-c", "drop owned by anon,service_role; drop role anon,service_role; drop function check_push_rate_limit(text,text); drop table ch_push_security_attempts;")
        run("psql", "-Xq", "-h", work, "-U", "postgres", "-d", "postgres",
            "-v", f"rpc_file={fixtures}", "-f", "tests/sql/class-family-isolation.sql")
        run("node", "tests/sql/family-api.cjs", work)
    finally:
        run("pg_ctl", "-D", data, "-m", "fast", "stop")
