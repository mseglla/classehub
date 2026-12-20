"""No real mounts or Supabase services."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts/backup"))
import recover as r


def test(execute):
    sql = r.start(execute)
    sql("CREATE DATABASE fixture")
    sql("""
        GRANT CREATE ON SCHEMA public TO PUBLIC;
        CREATE TABLE public.parent(id serial PRIMARY KEY);
        CREATE TABLE public.child(id int REFERENCES public.parent);
        INSERT INTO public.parent DEFAULT VALUES;
        INSERT INTO public.child VALUES (1),(1);
        ALTER TABLE public.child ENABLE ROW LEVEL SECURITY;
        CREATE POLICY read_all ON public.child FOR SELECT USING (true);
        GRANT SELECT ON public.child TO PUBLIC;
        CREATE FUNCTION public.guard() RETURNS trigger LANGUAGE plpgsql
          AS $$ BEGIN RETURN NEW; END $$;
        CREATE TRIGGER guard BEFORE INSERT ON public.child
          FOR EACH ROW EXECUTE FUNCTION public.guard();
    """, "fixture")
    r.redump(execute, "fixture", r.ARCHIVE)
    r.inspect_archive(execute)
    r.restore(execute, sql)
    r.require(r.REPORT["rows"] == 3)
    try:
        r.restore(execute, sql)
    except r.subprocess.CalledProcessError as exc:
        r.require(r.REPORT["stage"] == "restore")
        info = r.diagnostic(exc)
        r.require(info["command_exit_code"] == 1 and "pg_restore" in info["description"])
    else:
        raise AssertionError()
    try:
        sql("SELECT * FROM private_synthetic_marker")
    except r.subprocess.CalledProcessError as exc:
        info = r.diagnostic(exc)
        r.require(info["sqlstate"] == "42P01" and info["command_exit_code"] == 3)
        r.require("private_synthetic_marker" not in str(info))
    else:
        raise AssertionError()


try:
    r.isolated(None, None, test)
    r.require(r.REPORT["cleanup"])
except Exception:
    sys.exit("FAIL " + r.REPORT["stage"])
print("OK synthetic restore, strict failure, cleanup")

# A wrong digest must stop before any inspection or SQL.
import tempfile
with tempfile.TemporaryDirectory() as folder:
    file = Path(folder) / "invalid.dump"
    file.write_bytes(b"synthetic")
    try:
        r.isolated(file, "0" * 64, lambda _: sys.exit("Unexpected callback"))
    except ValueError:
        r.require(r.REPORT["stage"] == "mounted_checksum" and r.REPORT["cleanup"])
    else:
        sys.exit("Unexpected checksum success")
print("OK rejected invalid checksum, cleanup")
