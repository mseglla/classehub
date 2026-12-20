"""Network-free source and target. Use actual Supabase image DDL."""
import subprocess
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts/backup"))
import backup as b
import recover as r


def export(execute):
    sql = r.start(execute, "supabase_admin")
    original = r.docker("run", "--rm", "--pull=never", "--network=none",
                        "--entrypoint=cat", "public.ecr.aws/supabase/postgres:17.6.1.147",
                        "/docker-entrypoint-initdb.d/init-scripts/00000000000001-auth-schema.sql")
    sql("""
        CREATE ROLE postgres LOGIN;
        CREATE SCHEMA extensions;
        CREATE EXTENSION citext SCHEMA extensions;
        CREATE ROLE anon;
        CREATE ROLE authenticated;
        GRANT USAGE ON SCHEMA extensions TO authenticated;
        CREATE ROLE service_role BYPASSRLS;
        CREATE ROLE fixture_parent;
        GRANT fixture_parent TO authenticated;
        CREATE SCHEMA public AUTHORIZATION pg_database_owner;
        GRANT USAGE ON SCHEMA public TO PUBLIC;
        GRANT CREATE ON SCHEMA public TO authenticated;
        CREATE SCHEMA IF NOT EXISTS auth;
    """)
    sql(original.decode())
    sql("""
        INSERT INTO auth.users(id,encrypted_password)
          SELECT gen_random_uuid(),'excluded-marker' FROM generate_series(1,2);
        CREATE TABLE public.ch_admin_class_permissions(user_id uuid REFERENCES auth.users(id), label extensions.citext);
        INSERT INTO public.ch_admin_class_permissions(user_id) SELECT id FROM auth.users LIMIT 1;
        ALTER TABLE public.ch_admin_class_permissions ENABLE ROW LEVEL SECURITY;
        CREATE POLICY mine ON public.ch_admin_class_permissions TO authenticated USING (auth.uid()=user_id);
        GRANT SELECT ON public.ch_admin_class_permissions TO authenticated;
        CREATE FUNCTION public.fixture() RETURNS int LANGUAGE plpgsql
          AS $$ BEGIN RETURN 1; END $$;
        ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
          GRANT SELECT ON TABLES TO postgres, anon, authenticated, service_role;
        ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
          GRANT EXECUTE ON FUNCTIONS TO postgres, anon, authenticated, service_role;
        ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
          GRANT USAGE ON SEQUENCES TO postgres, anon, authenticated, service_role;
    """)
    # Local loopback only in the network=none synthetic container.
    execute("sh", "-ec", """
        cd /tmp
        openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
          -addext subjectAltName=DNS:localhost -keyout server.key -out server.crt
        chmod 600 server.key
        cd /var/lib/postgresql/data/db
        sed -i '1i hostssl all all 127.0.0.1/32 trust' pg_hba.conf
        pg_ctl -D . -l /tmp/local.log -w restart -o "-k /tmp -h 127.0.0.1 -c ssl=on -c ssl_cert_file=/tmp/server.crt -c ssl_key_file=/tmp/server.key"
    """)
    client = "cd /tmp\n" + b.CLIENT.replace("/ca.crt", "/tmp/server.crt")
    args = b"\n5432\npostgres\nsupabase_admin\nunused\n"
    try:
        execute("sh", "-c", client, data=b"127.0.0.1" + args + b.script())
    except subprocess.CalledProcessError:
        pass
    else:
        raise AssertionError("TLS hostname mismatch accepted")
    probe = b.script(check=True)
    r.require(execute("sh", "-c", client, data=b"localhost" + args + probe).splitlines()
              == [b"t", b"t"])
    expired = probe.replace(br"\! printf", b"ROLLBACK;\n" + br"\! printf", 1)
    try:
        execute("sh", "-c", client, data=b"localhost" + args + expired)
    except subprocess.CalledProcessError:
        pass
    else:
        raise AssertionError("Expired snapshot accepted")
    for name in b.FILES:
        execute("test", "!", "-e", "/tmp/" + name)
    print("OK read-only snapshot import, expired snapshot rejected, no files")
    # Commit a synthetic change from a second session after snapshot export.
    change = br"""\! PGOPTIONS= psql -Xqw -c 'DELETE FROM public.ch_admin_class_permissions'
"""
    script = b.script().replace(b"WITH RECURSIVE", change + b"WITH RECURSIVE", 1)
    execute("sh", "-c", client, data=b"localhost" + args + script)
    r.require(sql("SELECT count(*) FROM public.ch_admin_class_permissions") == b"0")
    for name in b.FILES:
        data = execute("cat", "/tmp/" + name)
        r.require(b"excluded-marker" not in data)
        (folder / name).write_bytes(data)


with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp).resolve()
    r.isolated(None, None, export)
    version = r.docker("run", "--rm", "--network=none", "--pull=never", "--entrypoint=pg_dump",
                       b.IMAGE, "--version").split()[2].decode()
    sha = b.finalize(folder, version)
    manifest, catalog = b.load(folder, sha)
    r.require(catalog["required"] == 1)
    r.require(catalog["default_acls"] == 3 and b.bootstrap_role(catalog) == "supabase_admin")
    r.verify_folder(folder, sha)
    r.require(r.REPORT["cleanup"] and r.REPORT["public_verified"])
    r.require(any(ext[0] == "citext" for ext in catalog["extensions"]))
    print("OK TLS, snapshot, minimized Auth, roles, extension, ACL, policy, FK, restore")

    def rejected(check):
        try:
            check()
        except ValueError:
            return
        raise AssertionError("Invalid bundle accepted")

    rejected(lambda: b.validate(dict(catalog, ids=[])))
    rejected(lambda: b.validate(dict(catalog, readonly="off")))
    rejected(lambda: b.prepare(None, folder, manifest, dict(catalog, unsupported_fk=True)))
    rejected(lambda: b.load(folder, "0" * 64))
    (folder / "users-post.sql").write_bytes(b"tampered")
    rejected(lambda: b.load(folder, sha))
    print("OK missing ID, writable snapshot, external FK, digest and tampering rejected")
