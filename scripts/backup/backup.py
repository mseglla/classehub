"""One exported PostgreSQL snapshot. No connection is made on import."""
from datetime import datetime, timezone
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shlex
import sys
import warnings

import recover as r

CATALOG = Path(__file__).with_name("catalog.sql").read_text().strip()
FILES = (r.FILE, "catalog.json", "users-pre.sql", "users-post.sql")
EXCLUDED = ["Auth except users DDL, uid(), referenced IDs and grants",
            "role passwords", "Storage", "platform configuration"]


def script(check=False):
    # psql holds the transaction open until every child finishes.
    commands = [r"""BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL row_security=off;
SELECT pg_export_snapshot() AS snap \gset
\setenv SNAP :snap
"""]
    if check:
        # Feed the child its own stdin. The parent's transaction must stay open.
        consumer = r"""\getenv snap SNAP
\getenv exporter EXPORTER
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET TRANSACTION SNAPSHOT :'snap';
SELECT pg_backend_pid() <> :'exporter'::int
   AND current_setting('transaction_read_only') = 'on'
   AND current_setting('server_version_num')::int / 10000 = 17;
ROLLBACK;"""
        lines = shlex.join(consumer.splitlines())
        commands.extend([r"SELECT pg_backend_pid() AS exporter \gset",
                         r"\setenv EXPORTER :exporter",
                         rf"\! printf '%s\n' {lines} | psql -XAtqw -v ON_ERROR_STOP=1",
                         r"\if :SHELL_ERROR", "SELECT 1/0;", r"\endif",
                         "SELECT pg_backend_pid() = :'exporter'::int AND "
                         "current_setting('transaction_read_only') = 'on';",
                         "ROLLBACK;"])
        return ("\n".join(commands) + "\n").encode()
    commands.extend([CATALOG, r"\g catalog.json"])
    for filename, options in [(r.FILE, "-Fc -n public"),
                              ("users-pre.sql", "-s -t auth.users --section=pre-data"),
                              ("users-post.sql", "-s -t auth.users --section=post-data")]:
        commands.extend([rf'\! pg_dump -w --snapshot="$SNAP" {options} -f {filename}',
                         r"\if :SHELL_ERROR", "SELECT 1/0;", r"\endif"])
    return ("\n".join(commands) + "\nCOMMIT;\n").encode()


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate(c):
    r.require(c["server"].startswith("17") and c["readonly"] == "on"
              and len(c["ids"] or []) == c["required"]
              and {"anon", "authenticated", "service_role", "supabase_admin", "postgres"}
              <= {role[0] for role in c["roles"]})


def finalize(folder, version, image):
    c = json.loads((folder / "catalog.json").read_bytes())
    validate(c)
    r.require(re.fullmatch(r"17\.\d+", version))
    manifest = dict(format=1, image=image, server=c["server"], tools=version, utc=c["captured"],
                    scope="public + referenced Auth UUIDs and dependency metadata",
                    exclusions=EXCLUDED, objects=c["objects"], policies=c["policies"],
                    default_acls=c["default_acls"], extensions=c["extensions"],
                    auth_ddl={name: hashlib.sha256(r.schema((folder / name).read_bytes())).hexdigest()
                              for name in FILES[2:]},
                    sha256={name: digest(folder / name) for name in FILES})
    file = folder / "manifest.json"
    with file.open("x") as out:
        json.dump(manifest, out, indent=2)
    return digest(file)


def load(folder, expected):
    file = folder / "manifest.json"
    for item in (file, *(folder / name for name in FILES)):
        r.require(item.is_file() and item.resolve() == item and item.stat().st_dev == folder.stat().st_dev)
    raw = file.read_bytes()
    r.require(hashlib.sha256(raw).hexdigest() == expected)
    m = json.loads(raw)
    r.require(m["format"] == 1 and m["sha256"] == {name: digest(folder / name) for name in FILES})
    raw = (folder / "catalog.json").read_bytes()
    r.require(hashlib.sha256(raw).hexdigest() == m["sha256"]["catalog.json"])
    c = json.loads(raw)
    validate(c)
    return m, c


def prompt():
    warnings.simplefilter("error", getpass.GetPassWarning)
    values = [getpass.getpass(label + " > ") for label in
              ("Host DNS directe o Session pooler", "Port", "Base de dades", "Rol de lectura", "Contrasenya")]
    host, port, db, user, password = values
    r.require(re.fullmatch(r"[a-zA-Z0-9.-]+", host) and "." in host
              and port.isdigit() and 0 < int(port) <= 65535
              and all(re.fullmatch(r"[\w.-]+", x) for x in (db, user))
              and password and not any(x in password for x in "\r\n\0"))
    return ("\n".join(values) + "\n").encode()


CLIENT = r"""
set -eu
IFS= read -r PGHOST
IFS= read -r PGPORT
IFS= read -r PGDATABASE
IFS= read -r PGUSER
IFS= read -r PGPASSWORD
export PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD
export PGSSLMODE=verify-full PGSSLROOTCERT=/ca.crt PGGSSENCMODE=disable
export PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=90000'
export PGCONNECT_TIMEOUT=10 PGTZ=UTC PGCLIENTENCODING=UTF8
umask 077
exec psql -XAtqw -v ON_ERROR_STOP=1
"""


def main():
    os.umask(0o077)
    stage = "environment"
    try:
        check = sys.argv[1:] == ["--check"]
        r.require((check or len(sys.argv) == 1) and sys.stdin.isatty())
        r.secure_root()
        stage = "local_image"
        image = r.local_image()
        ca = r.ROOT / "root.crt"
        r.require(ca.is_file() and ca.resolve() == ca)
        version = r.docker("run", "--rm", "--network=none", "--pull=never",
                           "--entrypoint=pg_dump", image["id"], "--version").split()[2].decode()
        r.require(re.fullmatch(r"17\.\d+", version))
        stage = "connection_parameters"
        payload = prompt() + script(check)
        output = []
        if not check:
            name = "application-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ-") + secrets.token_hex(4)
            folder = r.ROOT / "backups" / name
            folder.mkdir(mode=0o700)
            output = ["--mount", f"type=bind,src={folder},dst=/out", "-w", "/out"]
        stage = "snapshot_check" if check else "snapshot"
        result = r.docker("run", "--rm", "--pull=never", "--log-driver=none", "--read-only",
                 "--cap-drop=ALL", "--security-opt=no-new-privileges", "--ulimit", "core=0",
                 f"--user={os.getuid()}:{os.getgid()}", "--tmpfs", r.DATA, "--tmpfs", "/tmp",
                 *output,
                 "--mount", f"type=bind,src={ca},dst=/ca.crt,readonly",
                 "-i", "--entrypoint=sh", image["id"], "-c", CLIENT, data=payload)
        if check:
            r.require(result.splitlines() == [b"t", b"t"])
            print("OK · TLS verify-full · dues connexions de lectura · instantània importada")
            return
        stage = "manifest"
        checksum = finalize(folder, version, image)
        print(f"python3 -B scripts/backup/recover.py --bundle {name} {checksum}")
    except (Exception, KeyboardInterrupt):
        sys.exit("Operació interrompuda · " + stage)


def bootstrap_role(c):
    # initdb owns pg_catalog and plpgsql. Use the recorded superuser without
    # credentials instead of assigning those objects to a new local identity.
    for ext, _, namespace, owner, schema_owner in c["extensions"] or []:
        if ext == "plpgsql":
            r.require(namespace == "pg_catalog" and owner == schema_owner
                      and any(role[0] == owner and role[1] and role[5] for role in c["roles"]))
            return owner
    return "classehub_recovery_root"


def ident(value):
    return '"' + value.replace('"', '""') + '"'


def prepare(sql, folder, manifest, c):
    validate(c)
    r.require(not c["unsupported_fk"])
    attributes = ("SUPERUSER", "INHERIT", "CREATEROLE", "CREATEDB", "LOGIN", "REPLICATION", "BYPASSRLS")
    bootstrap = bootstrap_role(c)
    commands = []
    # pg_dump orders default grants by grantee OID. Recreate the initial
    # postgres role before application roles, as on the source cluster.
    for name, *flags in sorted(c["roles"], key=lambda role: role[0] != "postgres"):
        attrs = " ".join(("" if flag else "NO") + key for key, flag in zip(attributes, flags))
        verb = "ALTER" if name == bootstrap else "CREATE"
        commands.append(f"{verb} ROLE {ident(name)} {attrs};")
    commands.append("ALTER DATABASE postgres OWNER TO " + ident(c["database_owner"]) + ";")
    for parent, member, admin, inherit, can_set in c["memberships"] or []:
        commands.append(f"GRANT {ident(parent)} TO {ident(member)} WITH ADMIN {admin}, "
                        f"INHERIT {inherit}, SET {can_set};")
    owners = dict(c["owners"])
    commands.append("CREATE SCHEMA auth AUTHORIZATION " + ident(owners["SCHEMA auth"]) + ";")
    for ext, version, namespace, owner, schema_owner in c["extensions"] or []:
        if ext == "plpgsql":
            continue
        r.require(ext in ("pgcrypto", "uuid-ossp", "unaccent", "citext", "pg_trgm")
                  and namespace == "extensions" and re.fullmatch(r"[0-9.]+", version))
        commands.append("CREATE SCHEMA IF NOT EXISTS extensions AUTHORIZATION " + ident(schema_owner) + ";")
        commands.append(f"SET ROLE {ident(owner)}; CREATE EXTENSION {ident(ext)} "
                        f"SCHEMA extensions VERSION '{version}'; RESET ROLE;")
    commands.append(c["uid"] + ";")
    commands.append("ALTER FUNCTION auth.uid() OWNER TO " + ident(owners["FUNCTION auth.uid()"]) + ";")
    for obj in c["explicit_acl"] or []:
        commands.append(f"REVOKE ALL ON {obj} FROM PUBLIC, {ident(owners[obj])};")
    for obj, role, privilege, grantable, grantor in c["grants"] or []:
        r.require(grantor == owners[obj])
        who = ident(role) if role else "PUBLIC"
        option = " WITH GRANT OPTION" if grantable else ""
        commands.append(f"GRANT {privilege} ON {obj} TO {who}{option};")
    r.REPORT["subphase"] = "roles_extensions_and_auth"
    sql("\n".join(commands))

    def section(name):
        r.REPORT["subphase"] = name
        raw = (folder / name).read_bytes()
        r.require(hashlib.sha256(raw).hexdigest() == manifest["sha256"][name])
        sql(raw.decode())

    section("users-pre.sql")
    r.REPORT["subphase"] = "referenced_ids"
    for uid in c["ids"] or []:
        r.require(re.fullmatch("[0-9a-f-]{36}", uid))
        sql(f"INSERT INTO auth.users(id) VALUES ('{uid}');")
    section("users-post.sql")


def compare(sql, expected, execute, manifest):
    # Compare Auth DDL too, including table ownership, indexes and grants.
    for section, name in (("pre-data", "users-pre.sql"), ("post-data", "users-post.sql")):
        r.REPORT["subphase"] = "compare_auth_" + section
        raw = execute("pg_dump", "-h", "/tmp", "-U", bootstrap_role(expected), "-d", "postgres",
                      "-s", "-t", "auth.users", "--section=" + section)
        r.require(hashlib.sha256(r.schema(raw)).hexdigest() == manifest["auth_ddl"][name])

    r.REPORT["subphase"] = "query_catalog"
    actual = json.loads(sql("BEGIN READ ONLY; SET LOCAL search_path=pg_catalog;\n" + CATALOG + ";"))
    for key in sorted(expected.keys() - {"captured", "server"}):
        r.REPORT["subphase"] = "compare_" + (key if key in actual else "unknown_field")
        if key == "grants":
            r.require(sorted(map(str, expected[key] or [])) == sorted(map(str, actual[key] or [])))
        else:
            r.require(actual[key] == expected[key])


if __name__ == "__main__":
    main()
