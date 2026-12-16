#!/usr/bin/env python3
"""No args: one diagnostic per brand. 'init' separately creates the initial policy after acceptance."""
import getpass
import hashlib
import os
import re
import secrets
import subprocess
import sys
import warnings
from runpy import run_path
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo


STORES = (("rodo", "RODO", "rodo-app-1"), ("agrotrade", "AgroTrade", "agrotrade-preview-app-1"))
MARKERS = Path("/var/lib/storefront-sms-tests")

# A fixed script reads the phone only on stdin. The credential never leaves the app container
# except in the HTTPS request to SMSOffice. Mirror src/lib/messaging/sms.ts, without retries.
NODE = r"""
async function run() {
  const [store, sender, reference] = process.argv.slice(1);
  const destination = require('node:fs').readFileSync(0, 'utf8');
  const e = process.env, key = e.SMSOFFICE_API_KEY?.trim();
  const url = 'https://smsoffice.ge/api/v2/send/';
  if (e.STORE_ID !== store || e.SMS_PROVIDER !== 'smsoffice' || e.SMS_SENDER?.trim() !== sender ||
      e.SMS_ALPHABET !== 'georgian' || !/^[A-Za-z0-9._=-]{12,160}$/.test(key || '') ||
      (e.SMSOFFICE_URL && e.SMSOFFICE_URL !== url) || e.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
      !/^9955\d{8}$/.test(destination)) return 'INVALID_CONFIG';
  const allow = e.SMS_ALLOWED_NUMBERS?.trim();
  if (allow && !allow.split(',').some(n => n.trim().replace(/^\+/, '') === destination)) return 'NOT_ALLOWED';
  if (!reference) return 'READY';
  const content = sender + ' · სატესტო SMS. თქვენგან მოქმედება საჭირო არ არის.';
  const body = new URLSearchParams({key, destination, sender, content, urgent:'true', reference});
  const res = await fetch(url, {method:'POST', body, redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{'content-type':'application/x-www-form-urlencoded'}});
  const data = await res.json();
  if (res.ok && data?.Success === true && (data.ErrorCode == null || data.ErrorCode === 0)) return 'ACCEPTED';
  if (data?.Success === false && Number.isInteger(data.ErrorCode) && Math.abs(data.ErrorCode) < 10000)
    return 'REJECTED ' + data.ErrorCode;
  return 'UNKNOWN';
}
run().then(result => process.stdout.write(result)).catch(() => process.stdout.write('UNKNOWN'));
"""


def invoke(store, phone, reference=""):
    name, sender, container = store
    args = ["docker", "exec", "-i", container, "node", "-e", NODE, name, sender, reference]
    try:
        result = subprocess.run(args, input=phone, encoding="utf-8", capture_output=True,
                                timeout=25, check=True).stdout
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return "UNKNOWN"
    return result if re.fullmatch(r"READY|INVALID_CONFIG|NOT_ALLOWED|ACCEPTED|REJECTED -?\d{1,4}", result) else "UNKNOWN"


def reserve(sender, phone):
    """Commit the attempt before any network call, even if the result later becomes unknown."""
    day = datetime.now(ZoneInfo("Asia/Tbilisi")).date().isoformat()
    digest = hashlib.sha256(f"{sender}:{day}:{phone}".encode()).hexdigest()
    reference = "T" + sender[0] + secrets.token_hex(8)
    MARKERS.mkdir(mode=0o700, exist_ok=True)
    directory = os.open(MARKERS, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        info = os.fstat(directory)
        if info.st_uid != 0 or info.st_mode & 0o077:
            raise PermissionError
        try:
            fd = os.open(digest, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600, dir_fd=directory)
        except FileExistsError:
            return None
        with os.fdopen(fd, "w") as marker:
            marker.write(reference + "\n")
            marker.flush()
            os.fsync(marker.fileno())
        os.fsync(directory)
    finally:
        os.close(directory)
    return reference


def target(prompt):
    match = re.fullmatch(r"(?:\+?995)?(5[0-9]{8})", getpass.getpass(prompt))
    if not match:
        sys.exit("Invalid mobile number. No SMS sent.")
    return "995" + match[1]


def initialize():
    """Fresh installations only. Never change a saved preference or reset a previous cut-off."""
    cli = run_path(str(Path(__file__).with_name("store-email.py")))
    psql = cli["psql"]
    stores = list(cli["STORES"].values())
    for store in stores:
        state = psql(store, f"""SELECT CASE
          WHEN NOT EXISTS (SELECT 1 FROM store_catalogs WHERE store_id='{store.name}') THEN 'wrong store'
          WHEN EXISTS (SELECT 1 FROM sms_preferences WHERE store_id='{store.name}') THEN 'configured'
          ELSE 'new' END;""")
        print(store.name, state, flush=True)
        if state != 'new':
            sys.exit("Use the admin settings for existing installations.")
    mode = input("Confirmed both tests? Type orders, or optin to include customer-requested alerts. Enter cancels: ")
    if mode not in ("orders", "optin"):
        sys.exit("No change.")
    disabled = '["stock","price","service","warranty"]' if mode == "orders" else '[]'
    for store in stores:
        result = psql(store, f"""
          INSERT INTO sms_preferences (store_id,config,enabled_since,updated_at)
          SELECT store_id, '{{"enabled":true,"disabled":{disabled}}}'::jsonb, now(), now()
          FROM store_catalogs WHERE store_id='{store.name}'
          ON CONFLICT (store_id) DO NOTHING RETURNING store_id,config->'enabled',config->'disabled',enabled_since;
        """)
        if not result.startswith(store.name + "|true|"):
            sys.exit("Check each store. No existing settings were overwritten.")
        print(result, flush=True)


def main():
    if os.geteuid() or sys.argv[1:] not in ([], ["init"]) or not sys.stdin.isatty() or not sys.stderr.isatty():
        sys.exit("Use sudo python3 test-sms.py [init] in a private terminal.")
    os.umask(0o077)
    warnings.simplefilter("error", getpass.GetPassWarning)
    if sys.argv[1:]:
        return initialize()
    phone = target("Authorized Georgian mobile (hidden, 9 digits): ")
    if target("Confirm one real SMS from RODO and one from AgroTrade. Repeat number (hidden): ") != phone:
        sys.exit("Number mismatch. No SMS sent.")
    for store in STORES:
        result = invoke(store, phone)
        if result != "READY":
            sys.exit(f"{store[1]} preflight: {result}. No SMS sent.")
    ok = True
    for store in STORES:
        reference = reserve(store[1], phone)
        if not reference:
            print(store[1], "ALREADY_ATTEMPTED_TODAY", flush=True)
            ok = False
            continue
        print(store[1], "reference", reference, flush=True)
        result = invoke(store, phone, reference)
        print(store[1], result, flush=True)
        if result != "ACCEPTED":
            ok = False
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (EOFError, KeyboardInterrupt, OSError, KeyError, getpass.GetPassWarning, subprocess.SubprocessError):
        sys.exit("Interrupted. Check SMSOffice for any printed references. Do not resend.")
