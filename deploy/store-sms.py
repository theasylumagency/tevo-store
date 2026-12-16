"""Install an SMSOffice key from a private terminal prompt. The store's master switch stays off."""
import getpass
import os
import re
import sys
import tempfile
from pathlib import Path

STORES = {"rodo": ("/srv/rodo", "RODO"), "agrotrade": ("/srv/agrotrade-store", "AgroTrade")}


def install(path, sender, key):
    if not re.fullmatch(r"[A-Za-z0-9._=-]{12,160}", key):
        raise ValueError("Unexpected credential format")
    if path.is_symlink() or not path.is_file():
        raise ValueError("Expected a regular environment file")
    info = path.stat()
    old = path.read_text()
    values = {"SMS_PROVIDER": "smsoffice", "SMS_SENDER": sender, "SMSOFFICE_API_KEY": key,
              "SMS_ALPHABET": "georgian"}
    keep = [line for line in old.splitlines()
            if not re.match(r"^\s*(?:export\s+)?(" + "|".join(values) + r"|SMSOFFICE_URL)\s*=", line)]
    new = "\n".join(keep + [name+"="+value for name, value in values.items()]) + "\n"
    if path.read_text() != old:
        raise ValueError("Settings changed. Try again.")
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".sms-")
    try:
        with os.fdopen(fd, "w") as file:
            os.fchown(file.fileno(), info.st_uid, info.st_gid)
            file.write(new)
            file.flush()
            os.fsync(file.fileno())
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def main():
    if os.geteuid() or not sys.stdin.isatty() or sys.argv[1:] not in (["rodo"], ["agrotrade"]):
        sys.exit("Run in a private terminal with sudo and one store ID")
    root, sender = STORES[sys.argv[1]]
    path = Path(root) / ".env.production"
    if not path.is_file():
        sys.exit("Store environment missing")
    os.umask(0o077)
    print("Store", sender, "input hidden. Enter API key then its check digits.")
    # Verify transcription before replacing anything. No key data in shell history, stdout or argv.
    for _ in range(3):
        key = getpass.getpass(sender+" key: ")
        if not key:
            sys.exit("Cancelled")
        check = getpass.getpass("Check digits: ")
        acc = 0
        for c in key:
            acc = (acc * 31 + ord(c)) % 1000000007
        if str(acc) == check:
            install(path, sender, key)
            print(sender, "SMS_CONFIG_SAVED")
            return
        print("Input mismatch. Configuration unchanged.")
    sys.exit("Check failed")


if __name__ == "__main__":
    main()
