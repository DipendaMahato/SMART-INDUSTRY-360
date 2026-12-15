# Run:  python firebase_test.py
# Tests every step of the Firebase connection and tells you what is wrong.

import json
import sys
import time
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def fail(msg):
    print("\n[FAIL]", msg)
    sys.exit(1)


print("1) Checking firebase-admin package...")
try:
    import firebase_admin
    from firebase_admin import credentials, db
    print("   OK")
except ImportError:
    fail("firebase-admin is not installed. Run:  pip install firebase-admin")

from firebase_manager import load_firebase_settings

KEY_PATH, DATABASE_URL = load_firebase_settings(BASE_DIR)

print("2) Checking key file...")
print("   path:", KEY_PATH)
if not KEY_PATH.exists():
    fail("Key file not found. Set GOOGLE_APPLICATION_CREDENTIALS in .env to its full path.")
try:
    key = json.load(open(KEY_PATH))
    print("   OK  project_id =", key.get("project_id"))
except Exception as e:
    fail(f"Key file is not valid JSON: {e}")

print("3) Database URL...")
print("   url :", DATABASE_URL)
if key.get("project_id", "") not in DATABASE_URL:
    print("   WARNING: URL does not contain the key's project id.")

print("4) Initialising Firebase...")
try:
    firebase_admin.initialize_app(
        credentials.Certificate(str(KEY_PATH)), {"databaseURL": DATABASE_URL}
    )
    print("   OK")
except Exception as e:
    fail(f"Could not initialise: {e}")

print("5) Writing a test value...")
try:
    db.reference("_connection_test").set({"ping": int(time.time()), "from": "firebase_test.py"})
    print("   OK")
except Exception as e:
    text = str(e)
    hints = []
    if "invalid_grant" in text or "Invalid JWT" in text:
        hints.append("Key deleted/rotated, or PC clock is wrong.")
    if "404" in text or "Not Found" in text or "region" in text.lower():
        hints.append("Wrong database URL/region. Copy the URL from Realtime Database > Data "
                     "into FIREBASE_DATABASE_URL in .env.")
    if "getaddrinfo" in text or "Max retries" in text or "timed out" in text:
        hints.append("No internet, or a firewall is blocking Google.")
    fail(f"Write failed:\n   {text}\n   " + "\n   ".join(hints))

print("6) Reading it back...")
try:
    print("   OK ->", db.reference("_connection_test").get())
    db.reference("_connection_test").delete()
except Exception as e:
    fail(f"Read failed: {e}")

print("\n[SUCCESS] Firebase connection works. Now run the main script.")
