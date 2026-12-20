"""Offline rehearsal for trusted ClasseHub archives. Never relay child output."""
from datetime import datetime, timezone
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import signal
import subprocess
import sys


ROOT = Path("/Volumes/ClasseHubSecure")
FILE = "classehub_public.dump"
DATA = "/var/lib/postgresql/data"
ARCHIVE = DATA + "/source.dump"
DOCKER = ["docker", "--context", "desktop-linux"]
REPORT = {"public_verified": False, "supabase_verified": False}


def stage(name, subphase):
    REPORT.update(stage=name, subphase=subphase)


def require(ok):
    if not ok:
        raise ValueError()


def diagnostic(exc):
    # Only emit fixed descriptions, process status and structured PostgreSQL codes.
    result = dict(error=True, error_type=type(exc).__name__, sqlstate=None,
                  command_exit_code=None, description="Fallada interna de verificació")
    if isinstance(exc, subprocess.CalledProcessError):
        result["command_exit_code"] = exc.returncode
        tool = exc.cmd[6] if list(exc.cmd[:4]) == [*DOCKER, "exec"] and len(exc.cmd) > 6 else exc.cmd[0]
        if tool not in ("psql", "pg_dump", "pg_restore", "initdb", "pg_ctl", "docker", "hdiutil"):
            tool = "procés local"
        result["description"] = "Error executant " + tool
        match = re.search(rb"(?m)^(?:ERROR|FATAL|PANIC):  ([0-9A-Z]{5}):", exc.stderr or b"")
        if match:
            result["sqlstate"] = match[1].decode()
    elif isinstance(exc, subprocess.TimeoutExpired):
        result["description"] = "Temps límit del procés superat"
    elif isinstance(exc, ValueError):
        result["description"] = {
            "compare_ddl": "El DDL reexportat difereix de l’original",
            "default_acl_order": "Ordre divergent dins de les ACL per defecte",
            "compare_extensions": "Divergència de versió, esquema o propietat d’extensions",
            "compare_copy_and_sequences": "Divergència de dades COPY o comptadors de seqüències",
            "bootstrap_owner": "Propietari inicial incompatible amb pg_catalog o plpgsql",
            "mounted_checksum": "El digest del dump muntat no coincideix",
        }.get(REPORT.get("subphase"), "No es compleix la comprovació de la subfase")
    elif isinstance(exc, OSError):
        result["description"] = "Error d’accés a un recurs local"
    return result


def run(*args, data=b""):
    return subprocess.run(args, input=data, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, check=True, timeout=120).stdout


def docker(*args, **kwargs):
    return run(*DOCKER, *args, **kwargs)


def secure_root():
    stage("encrypted_source", "encrypted_source")
    images = plistlib.loads(run("hdiutil", "info", "-plist"))["images"]
    require(os.path.ismount(ROOT) and any(
        i.get("image-encrypted") is True and any(
            e.get("mount-point") == str(ROOT) for e in i["system-entities"])
        for i in images))
    base = ROOT / "backups"
    require(base.resolve() == base and base.stat().st_dev == ROOT.stat().st_dev)


def source():
    secure_root()
    folder, = (ROOT / "backups").glob("*_pre_security_phase2")
    path = folder / FILE
    manifest = folder / "checksums.sha256"
    for item in (path, manifest):
        require(item.resolve() == item and item.is_file()
                and item.stat().st_dev == ROOT.stat().st_dev)
    stage("checksum", "checksum")
    match = re.fullmatch(r"([a-f0-9]{64}) [ *]classehub_public\.dump\n?", manifest.read_text())
    require(match and hashlib.sha256(path.read_bytes()).hexdigest() == match[1])
    return path, match[1]


def local_engine():
    stage("local_engine", "local_engine")
    require(docker("context", "inspect", "desktop-linux", "--format",
                   "{{.Endpoints.docker.Host}}").strip().decode()
            == "unix://" + str(Path.home() / ".docker/run/docker.sock"))


def isolated(path, digest, task, companion=None):
    local_engine()
    project = "classehub-recovery-" + secrets.token_hex(12)
    REPORT["project"] = project
    label = "com.docker.compose.project=" + project
    stage("isolation", "isolation")
    mounts = []
    expected = []
    for src, dst in ((path, "/source"), (companion, "/dependencies")):
        if src:
            mounts.extend(["--mount", f"type=bind,src={src},dst={dst},readonly"])
            expected.append((dst, False))
    cid = docker("run", "-d", "--rm", "--pull=never", "--name", project,
                 "--label", label, "--network=none", "--read-only", "--log-driver=none",
                 "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=postgres",
                 "--ulimit", "core=0", "--memory=768m", "--memory-swap=768m",
                 "--tmpfs", DATA + ":size=384m,mode=1777",
                 "--tmpfs", "/tmp:size=32m,mode=1777",
                 *mounts,
                 "--entrypoint=sleep", "postgres:17", "900").decode().strip()
    require(re.fullmatch("[a-f0-9]{64}", cid))
    REPORT["cleanup"] = False
    try:
        info, = json.loads(docker("inspect", cid))
        host = info["HostConfig"]
        require(info["Config"]["Labels"]["com.docker.compose.project"] == project
                and host["NetworkMode"] == "none" and not host["PortBindings"]
                and host["ReadonlyRootfs"] and host["LogConfig"]["Type"] == "none"
                and DATA in host["Tmpfs"] and "/tmp" in host["Tmpfs"]
                and sorted((m["Destination"], m["RW"]) for m in info["Mounts"]
                     if m["Type"] != "tmpfs") == sorted(expected))

        def execute(*args, **kwargs):
            return docker("exec", "-i", cid, *args, **kwargs)

        stage("mounted_checksum", "mounted_checksum")
        if not path:
            return task(execute)
        execute("cp", "/source", ARCHIVE)
        require(execute("sha256sum", ARCHIVE).split()[0].decode() == digest)
        REPORT["checksum"] = True
        task(execute)
    finally:
        prior = REPORT.get("stage"), REPORT.get("subphase")
        stage("cleanup", "remove_container")
        docker("rm", "-f", cid)
        REPORT["cleanup"] = not docker("ps", "-aq", "--filter", "id=" + cid).strip()
        require(REPORT["cleanup"])
        stage(*prior)


def inspect_archive(execute):
    stage("inventory", "inventory")
    version = execute("pg_restore", "--version").split()[2].decode()
    require(re.fullmatch(r"17\.\d+", version))
    REPORT["tools"] = version
    toc = execute("pg_restore", "-l", ARCHIVE).decode()
    ddl = execute("pg_restore", "--schema-only", "-f", "-", ARCHIVE).decode()
    kinds = ("TABLE", "TABLE DATA", "FUNCTION", "POLICY", "ROW SECURITY",
             "INDEX", "TRIGGER", "FK CONSTRAINT", "CONSTRAINT", "ACL",
             "DEFAULT ACL", "SEQUENCE SET", "EXTENSION")
    REPORT["archive"] = {k: len(re.findall(r"^\d+; \d+ \d+ " + k +
                                         r" (?:public|-) ", toc, re.M)) for k in kinds}
    REPORT["references"] = {key: ddl.lower().count(key) for key in (
        "auth.uid(", "auth.users", "references auth.users", "extensions.",
        "anon", "authenticated", "service_role", "supabase_admin",
        "pg_database_owner", "gen_random_uuid(", "uuid_generate_v4(", "crypt(",
        "unaccent(", "net.", "cron.", "storage.", "auth.jwt(")}
    REPORT["owners"] = {role: ddl.count("OWNER TO " + role + ";") for role in
                        ("postgres", "supabase_admin", "pg_database_owner")}
    REPORT["owners_total"] = ddl.count("OWNER TO ")
    REPORT["auth_uid_in_policy"] = len(re.findall(r"CREATE POLICY [^;]*auth\.uid\(", ddl))
    REPORT["schema_acl"] = "SCHEMA public; Type: ACL" in ddl
    REPORT["external_fk"] = {
        "admin_permission_user_to_auth_id": bool(re.search(
            r"ALTER TABLE ONLY public.ch_admin_class_permissions\s+ADD CONSTRAINT \S+ FOREIGN KEY \(user_id\) REFERENCES auth.users\(id\)", ddl)),
        "auth_id": ddl.count("REFERENCES auth.users(id)"),
    }
    stage("dependencies", "dependencies")
    return ddl


def start(execute, bootstrap="postgres"):
    stage("initdb", "initdb")
    cluster = DATA + "/db"
    execute("initdb", "-U", bootstrap, "-D", cluster, "--locale=C.UTF-8", "--auth-local=trust",
            "--auth-host=reject")
    REPORT["subphase"] = "start_postgres"
    execute("pg_ctl", "-D", cluster, "-l", "/tmp/local.log", "-w", "start",
            "-o", "-k /tmp -c listen_addresses='' -c autovacuum=off -c jit=off")

    def sql(statement, database="postgres"):
        return execute("psql", "-XAtq", "-U", bootstrap, "-h", "/tmp", "-d", database,
                       "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", data=statement.encode()).strip()
    sql("DROP SCHEMA public RESTRICT")
    return sql


def redump(execute, database, target, user="postgres"):
    execute("pg_dump", "-U", user, "-Fc", "-n", "public", "-h", "/tmp", "-d", database, "-f", target)


def schema(raw):
    # Ignore archive envelope only. Keep complete DDL, ACL and owner statements.
    raw = re.sub(rb"(?m)^(?:-- Dumped (?:from|by) .*|\\(?:un)?restrict \w+)$", b"", raw)
    return raw.strip()


def contents(raw):
    # Default pg_dump text COPY format. Preserve duplicate rows and column order.
    blocks = re.findall(rb"(?ms)^(COPY public\.[^\n]+ FROM stdin;)\n(.*?)^\\\.$", raw)
    require(blocks and len(blocks) == len(re.findall(rb"(?m)^COPY ", raw)))
    sequences = re.findall(rb"(?m)^SELECT pg_catalog.setval\(.*$", raw)
    return sorted((header, sorted(rows.splitlines())) for header, rows in blocks), sorted(sequences)


def compare_schema(before, after):
    if before == after:
        return
    # Diagnose order only. Exact equality is still mandatory.
    def blocks(raw):
        return re.split(rb"(?m)^--\n(?=-- Name: )", raw)

    left, right = blocks(before), blocks(after)
    changed = [(a, b) for a, b in zip(left, right) if a != b]
    if len(left) == len(right) and changed and all(
            b"; Type: DEFAULT ACL;" in a.split(b"\n", 1)[0]
            and Counter(a.splitlines()) == Counter(b.splitlines()) for a, b in changed):
        REPORT.update(subphase="default_acl_order", differing_blocks=len(changed))
    raise ValueError()


def restore(execute, sql, user="postgres", public_usage=False):
    stage("restore", "pg_restore_transaction")
    execute("pg_restore", "-U", user, "--exit-on-error", "--single-transaction", "-h", "/tmp",
            "-d", "postgres", ARCHIVE)
    if public_usage:
        sql("GRANT USAGE ON SCHEMA public TO PUBLIC")
    stage("catalog", "check_indexes_constraints_triggers")
    require(sql("""
        SELECT NOT EXISTS (SELECT FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
          WHERE c.relnamespace='public'::regnamespace AND NOT (indisvalid AND indisready))
        AND NOT EXISTS (SELECT FROM pg_constraint WHERE connamespace='public'::regnamespace
          AND NOT convalidated)
        AND NOT EXISTS (SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
          WHERE c.relnamespace='public'::regnamespace AND tgenabled='D');
    """) == b"t")
    copy = DATA + "/check.dump"
    REPORT["subphase"] = "redump_public"
    redump(execute, "postgres", copy, user)
    for flag, normalize in (("--schema-only", schema), ("--data-only", contents)):
        stage(flag[2:], "extract_original")
        before = normalize(execute("pg_restore", flag, "-f", "-", ARCHIVE))
        REPORT["subphase"] = "extract_restored"
        after = normalize(execute("pg_restore", flag, "-f", "-", copy))
        if normalize == schema:
            REPORT["subphase"] = "compare_ddl"
            compare_schema(before, after)
        else:
            REPORT["subphase"] = "compare_copy_and_sequences"
            require(before == after)
            tables, sequences = before
            require(len(tables) == REPORT["archive"]["TABLE DATA"] == REPORT["archive"]["TABLE"]
                    and len(sequences) == REPORT["archive"]["SEQUENCE SET"])
            REPORT["rows"] = sum(len(rows) for _, rows in tables)
    stage("verified", "public_roundtrip")
    REPORT["public_verified"] = True


def bundle(name, expected):
    secure_root()
    stage("manifest", "manifest")
    require(re.fullmatch(r"application-\d{8}T\d{6}Z-[0-9a-f]{8}", name))
    folder = ROOT / "backups" / name
    require(folder.resolve() == folder and folder.stat().st_dev == ROOT.stat().st_dev)
    verify_folder(folder, expected)


def verify_folder(folder, expected):
    import backup
    manifest, catalog = backup.load(folder, expected)

    def verify(execute):
        ddl = inspect_archive(execute)
        # SQL-language bodies may not have entries in pg_depend.
        require(set(re.findall(r'(?i)\bauth\s*\.\s*"?([a-z_0-9]+)', ddl.lower())) <= {"uid", "users"})
        require(REPORT["tools"] == manifest["tools"])
        REPORT["subphase"] = "bootstrap_owner"
        user = backup.bootstrap_role(catalog)
        sql = start(execute, user)
        stage("dependencies", "dependencies")
        backup.prepare(sql, folder, manifest, catalog)
        restore(execute, sql, user, catalog["public_usage"])
        REPORT["public_verified"] = False
        stage("dependency_comparison", "dependency_comparison")
        backup.compare(sql, catalog, execute, manifest)
        stage("verified", "complete")
        REPORT["public_verified"] = True

    isolated(folder / FILE, manifest["sha256"][FILE], verify)


def main():
    stage("arguments", "parse_arguments")
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    try:
        if sys.argv[1:] == []:
            isolated(*source(), inspect_archive)
        elif sys.argv[1:] == ["--bundle"]:
            require(sys.stdin.isatty())
            print("Nom del conjunt i SHA-256 del manifest, un per línia", file=sys.stderr)
            bundle(input().strip(), input().strip())
        else:
            flag, name, expected = sys.argv[1:]
            require(flag == "--bundle")
            bundle(name, expected)
    except (Exception, KeyboardInterrupt) as exc:
        REPORT.update(diagnostic(exc), public_verified=False)
    REPORT["utc"] = datetime.now(timezone.utc).isoformat()
    REPORT["exit_code"] = int(not REPORT["public_verified"] or not REPORT.get("cleanup") or "error" in REPORT)
    print(json.dumps(REPORT, indent=2))
    return REPORT["exit_code"]


if __name__ == "__main__":
    sys.modules["recover"] = sys.modules[__name__]  # Share report with backup.py.
    sys.exit(main())
