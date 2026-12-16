#!/usr/bin/env python3
"""'status' reads settings, 'r'/'a' verify SMTP login, only 'test' queues diagnostic emails."""
import base64
import getpass
import os
import re
import shlex
import smtplib
import ssl
import subprocess
import sys
import tempfile
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import NamedTuple


class Store(NamedTuple):
    root: Path
    name: str
    brand: str
    domain: str
    hosts: tuple
    db: str


STORES = {
    "r": Store(Path("/srv/rodo"), "rodo", "RODO", "rodo.ge",
               ("smtp.purelymail.com",), "rodo-db-1"),
    "a": Store(Path("/srv/agrotrade-store"), "agrotrade", "აგროთრეიდი", "agro-trade.ge",
               ("cpanel4.fastcloud.ge", "mail.agro-trade.ge", "agro-trade.ge"), "agrotrade-preview-db-1"),
}
FIELDS = ("EMAIL_TRANSPORT", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS",
          "EMAIL_FROM", "EMAIL_REPLY_TO", "EMAIL_NOT_BEFORE")
LINE = re.compile(r"^\s*(?:export\s+)?(" + "|".join(FIELDS) + r"|STAFF_EMAILS)\s*=\s*(.*)$")
LOCAL = r"[a-zA-Z0-9_+-]+(?:\.[a-zA-Z0-9_+-]+)*"
ADDRESS = LOCAL + r"@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}"


def valid_address(value):
    return len(value) <= 254 and len(value.partition("@")[0]) <= 64 and re.fullmatch(ADDRESS, value)


def read_config(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("Missing regular environment file")
    original = path.read_bytes()
    fields, rest = {}, []
    for line in original.decode().splitlines(keepends=True):
        match = LINE.match(line.rstrip("\r\n"))
        if match:
            name, raw = match.groups()
            parts = shlex.split(raw, comments=True)
            if name in fields or len(parts) > 1:
                raise ValueError("Ambiguous email configuration")
            fields[name] = parts[0] if parts else ""
        if not match or match[1] == "STAFF_EMAILS":
            rest.append(line)
    return original, fields, "".join(rest)


def verify(host, user, password):
    with smtplib.SMTP_SSL(host, 465, timeout=15, context=ssl.create_default_context()) as smtp:
        if password.isascii():
            smtp.login(user, password)
        else:
            # smtplib.login encodes credentials as ASCII. SMTP AUTH PLAIN permits UTF-8.
            smtp.ehlo()
            if "PLAIN" not in smtp.esmtp_features.get("auth", "").upper().split():
                raise smtplib.SMTPNotSupportedError("UTF-8 login unavailable")
            auth = base64.b64encode(("\0" + user + "\0" + password).encode()).decode()
            if smtp.docmd("AUTH", "PLAIN " + auth)[0] != 235:
                raise smtplib.SMTPAuthenticationError(535, b"Authentication failed")


def replace(path, original, rest, fields):
    info = path.stat()
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".email-")
    try:
        with os.fdopen(fd, "wb") as stream:
            os.fchown(fd, info.st_uid, info.st_gid)
            os.fchmod(fd, 0o600)
            if rest and not rest.endswith("\n"):
                rest += "\n"
            stream.write(rest.encode())
            for key in FIELDS:
                value = fields[key]
                if not value.isprintable() or "'" in value or "\\" in value:
                    raise ValueError("Unsafe setting")
                # Single quotes preserve $, #, spaces and shell metacharacters in both sh and Compose.
                stream.write(f"{key}='{value}'\n".encode())
            stream.flush()
            os.fsync(fd)
        if path.is_symlink() or not os.path.samestat(info, path.stat()) or path.read_bytes() != original:
            raise ValueError("Settings changed")
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def configure(store):
    path = store.root / ".env.production"
    original, old, rest = read_config(path)
    if old.get("SMTP_PASS") and input("SMTP password already set. Type yes to replace: ") != "yes":
        sys.exit("Cancelled")
    local = input(f"Mailbox before @{store.domain} [orders]: ").strip() or "orders"
    if len(local) > 64 or not re.fullmatch(LOCAL, local):
        sys.exit("Invalid mailbox")
    user = local + "@" + store.domain
    host = store.hosts[0]
    if len(store.hosts) > 1:
        host = input(f"SMTP host [{host}]: ").strip().lower() or host
        if host not in store.hosts:
            sys.exit("Expected one of: " + ", ".join(store.hosts))
    reply = input(f"Reply-To [{user}]: ").strip() or user
    if not valid_address(reply):
        sys.exit("Invalid Reply-To")
    cutoff = old.get("EMAIL_NOT_BEFORE")
    if cutoff and datetime.fromisoformat(cutoff.replace("Z", "+00:00")).tzinfo is None:
        sys.exit("Existing cutoff requires a timezone")
    print("Verify", user, "at", host, "port 465. No messages will be sent.", flush=True)
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        password = getpass.getpass("SMTP password (hidden): ")
    if not password or not password.isprintable() or "'" in password or "\\" in password:
        sys.exit("Empty or unsupported password. No change.")
    verify(host, user, password)
    cutoff = cutoff or datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    replace(path, original, rest, dict(EMAIL_TRANSPORT="smtp", SMTP_HOST=host, SMTP_PORT="465",
                                      SMTP_USER=user, SMTP_PASS=password, EMAIL_REPLY_TO=reply,
                                      EMAIL_FROM=f"{store.brand} <{user}>", EMAIL_NOT_BEFORE=cutoff))
    print(store.name, "SMTP_LOGIN_OK EMAIL_CONFIG_SAVED. Reload the storefront.")


def psql(store, query):
    # Only fixed container names and static commands. Never expose addresses in argv or diagnostics.
    command = ['docker', 'exec', '-i', store.db, 'sh', '-c',
               'PGCLIENTENCODING=UTF8 exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"']
    return subprocess.run(command, input=query, capture_output=True, encoding="utf-8",
                          timeout=10, check=True).stdout.strip()


def runtime_ready(store):
    # Verify the running storefront, not just its on-disk configuration.
    check = r"""
    const e = process.env, [store, brand, domain, ...hosts] = process.argv.slice(1);
    const ready = e.STORE_ID === store && e.EMAIL_TRANSPORT === "smtp" &&
        e.SMTP_PORT === "465" && hosts.includes(e.SMTP_HOST) && Boolean(e.SMTP_PASS) &&
        /^[\w.+-]+@/.test(e.SMTP_USER) && e.SMTP_USER.split("@").length === 2 &&
        e.SMTP_USER.endsWith("@" + domain) && e.EMAIL_FROM === brand + " <" + e.SMTP_USER + ">" &&
        Boolean(e.EMAIL_REPLY_TO) && Date.parse(e.EMAIL_NOT_BEFORE) <= Date.now();
    process.stdout.write(ready ? "1" : "0");
    """
    command = ["docker", "exec", store.db.replace("-db-", "-app-"), "node", "-e",
               check, store.name, store.brand, store.domain, *store.hosts]
    return subprocess.run(command, capture_output=True, encoding="utf-8", timeout=10, check=True).stdout == "1"


def queue_test(store, recipient):
    if not valid_address(recipient):
        raise ValueError("Invalid address")
    # PostgreSQL 16 psql binds the single validated parameter on stdin, outside SQL text.
    # Null order_id is intentional. Each storefront has a separate notifier and database.
    query = rf"""
    WITH added AS (
      INSERT INTO notifications (order_id,event,channel,audience,recipient,subject,body,status,dedupe_key)
      SELECT NULL,'email_test','email','staff',$1::text,
             '{store.brand} · სატესტო წერილი',
             '{store.brand} · ეს სატესტო წერილია. ვამოწმებთ შეკვეთის შეტყობინებების გაგზავნას. თქვენგან მოქმედება საჭირო არ არის.',
             'queued','email-test:{store.name}:' || to_char(now() AT TIME ZONE 'Asia/Tbilisi','YYYY-MM-DD')
             || ':' || encode(sha256(convert_to(lower($1::text),'UTF8')),'hex')
      WHERE EXISTS (SELECT 1 FROM store_catalogs WHERE store_id='{store.name}')
      ON CONFLICT (dedupe_key) DO NOTHING RETURNING 1
    )
    SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM store_catalogs WHERE store_id='{store.name}') THEN 'wrong-store'
                WHEN EXISTS (SELECT 1 FROM added) THEN 'queued' ELSE 'already-queued-today' END
    \bind '{recipient}'
    \g
    """
    result = psql(store, query)
    if result not in ("queued", "already-queued-today"):
        raise ValueError("Unexpected test response")
    return result


def test_mail():
    for store in STORES.values():
        if not runtime_ready(store):
            sys.exit(store.name + " SMTP not ready. No messages queued.")
    target = input("Authorized test email (one message per store): ")
    if not valid_address(target):
        sys.exit("Invalid recipient. No messages queued.")
    if input("Confirm RODO + AgroTrade by typing the same email again: ") != target:
        sys.exit("Cancelled. No messages queued.")
    for store in STORES.values():
        print(store.name, queue_test(store, target), flush=True)


def counts(store, fields):
    query = f"""
    BEGIN READ ONLY;
    SELECT COALESCE((SELECT jsonb_array_length(data->'staff'->'emails') FROM store_settings
                     WHERE store_id='{store.name}'),-1),
           count(*) FILTER (WHERE n.status='queued'),
           count(*) FILTER (WHERE n.status='sending' AND n.next_attempt_at<=now()-interval '10 minutes'),
           count(*) FILTER (WHERE n.status='failed')
    FROM notifications n LEFT JOIN orders o ON o.id=n.order_id
    WHERE n.channel='email' AND (n.order_id IS NULL OR o.store_id='{store.name}');
    SELECT status, coalesce(provider,'-'),
           to_char(coalesce(sent_at,created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
    FROM notifications WHERE event='email_test' AND channel='email' AND order_id IS NULL
      AND dedupe_key LIKE 'email-test:{store.name}:%'
    ORDER BY created_at DESC, id DESC LIMIT 1;
    COMMIT;
    """
    output, _, latest = psql(store, query).partition("\n")
    if not re.fullmatch(r"(?:-1|\d+)\|\d+\|\d+\|\d+", output):
        raise ValueError("Unexpected count response")
    staff, queued, stale, failed = map(int, output.split("|"))
    if staff < 0:
        staff = sum(bool(s.strip()) for s in fields.get("STAFF_EMAILS", "").split(","))
    summary = f"staff={staff} queued={queued} stale={stale} failed={failed}"
    if not latest:
        return summary + "\nlast_test=-"
    if not re.fullmatch(r"(queued|sending|failed|skipped|sent)\|(smtp|console|off|config|-)\|[0-9TZ:-]{20}", latest):
        return summary + "\nlast_test=unavailable"
    state, provider, timestamp = latest.split("|")
    return summary + f"\nlast_test={state} provider={provider} at={timestamp}"


def status(store):
    _, env, _ = read_config(store.root / ".env.production")
    def safe(name, pattern):
        value = env.get(name)
        if not value:
            return "-"
        if value == env.get("SMTP_PASS") or not re.fullmatch(pattern, value):
            return "[hidden]"
        return value
    print(store.name, "transport=" + safe("EMAIL_TRANSPORT", "off|smtp|console"),
          "host=" + safe("SMTP_HOST", r"[A-Za-z0-9.-]+"), "port=" + safe("SMTP_PORT", r"\d{1,5}"),
          "user=" + safe("SMTP_USER", ADDRESS), "password_set=" + str(bool(env.get("SMTP_PASS"))))
    print("from=" + safe("EMAIL_FROM", rf"(?:[\w .-]+ <{ADDRESS}>|{ADDRESS})"),
          "reply=" + safe("EMAIL_REPLY_TO", ADDRESS), "since=" + safe("EMAIL_NOT_BEFORE", r"[0-9T:Z.+-]+"))
    print(counts(store, env))


if __name__ == "__main__":
    if os.geteuid() or len(sys.argv) != 2 or sys.argv[1] not in (*STORES, "status", "test"):
        sys.exit("Use sudo python3 store-email.py status|r|a|test")
    os.umask(0o077)
    if sys.argv[1] == "status":
        for selected in STORES.values():
            try:
                status(selected)
            except (ValueError, OSError, subprocess.SubprocessError):
                print(selected.name, "settings or counts unavailable")
    else:
        if not sys.stdin.isatty() or not sys.stderr.isatty():
            sys.exit("Use a private terminal")
        if sys.argv[1] == "test":
            try:
                test_mail()
            except (EOFError, KeyboardInterrupt, ValueError, OSError, subprocess.SubprocessError):
                sys.exit("Test interrupted. Check status for each store before retrying.")
            sys.exit(0)
        try:
            configure(STORES[sys.argv[1]])
        except smtplib.SMTPAuthenticationError:
            sys.exit("SMTP login rejected. Settings unchanged.")
        except (smtplib.SMTPException, ssl.SSLError, OSError):
            sys.exit("SMTP/TLS or file operation failed. Check setup.")
        except (EOFError, KeyboardInterrupt, ValueError, getpass.GetPassWarning):
            sys.exit("Cancelled or invalid configuration. Settings unchanged.")
