#!/usr/bin/env python3
"""
Phase 14 PostgREST & Storage Live HTTP Security Verifier
Target: STAGING Supabase project ONLY (`ln-commerce-staging`).

Executes REAL HTTP requests against Supabase PostgREST (`/rest/v1/...`) and
Storage (`/storage/v1/...`) using actual user JWTs to prove RLS enforcement for
all 5 required identities:
  1. Anonymous visitor (`anon` key only)
  2. Authenticated Customer (valid Auth JWT, NO row in public.profiles)
  3. Content Editor (`content_editor` JWT)
  4. Manager (`manager` JWT)
  5. Owner (`owner` JWT)

Required Environment Variables (configure locally when running against staging):
  SUPABASE_URL
  SUPABASE_ANON_KEY
  TEST_CUSTOMER_JWT
  TEST_EDITOR_JWT
  TEST_MANAGER_JWT
  TEST_OWNER_JWT
"""

import json
import os
import sys
import urllib.error
import urllib.request


def http_call(base_url, path, anon_key, bearer_token=None, method="GET", payload=None, extra_headers=None):
    url = base_url.rstrip("/") + path
    headers = {
        "apikey": anon_key,
        "Authorization": f"Bearer {bearer_token or anon_key}",
        "Content-Type": "application/json",
    }
    if extra_headers:
        headers.update(extra_headers)
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8", errors="ignore")
            try:
                body = json.loads(raw) if raw else None
            except Exception:
                body = raw
            return resp.status, body
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            body = json.loads(raw) if raw else None
        except Exception:
            body = raw
        return e.code, body


def main():
    url = os.environ.get("SUPABASE_URL", "").strip()
    anon_key = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    customer_jwt = os.environ.get("TEST_CUSTOMER_JWT", "").strip()
    editor_jwt = os.environ.get("TEST_EDITOR_JWT", "").strip()
    manager_jwt = os.environ.get("TEST_MANAGER_JWT", "").strip()
    owner_jwt = os.environ.get("TEST_OWNER_JWT", "").strip()

    missing = [k for k, v in [
        ("SUPABASE_URL", url),
        ("SUPABASE_ANON_KEY", anon_key),
        ("TEST_CUSTOMER_JWT", customer_jwt),
        ("TEST_EDITOR_JWT", editor_jwt),
        ("TEST_MANAGER_JWT", manager_jwt),
        ("TEST_OWNER_JWT", owner_jwt),
    ] if not v]
    if missing:
        print(f"Aborting: Missing required staging test environment variables: {missing}", file=sys.stderr)
        sys.exit(2)

    passes = []
    fails = []

    def assert_case(cond, msg, detail=""):
        if cond:
            passes.append(f"  [PASS] {msg}")
        else:
            fails.append(f"  [FAIL] {msg} ({detail})")

    # Helper: checks read denied -> either 401/403 OR empty list [] when selecting restricted table
    def expect_empty_or_denied(status, body):
        return status in (401, 403) or (status == 200 and body == [])

    # 1. Anonymous visitor: allowed published products; blocked from PII/inventory/orders/profiles
    st, bd = http_call(url, "/rest/v1/products?select=id,name,status&limit=5", anon_key)
    assert_case(st == 200 and isinstance(bd, list), "Anon can read published products", f"{st} {bd}")

    for tbl in ["customers", "customer_addresses", "orders", "order_addresses", "payments", "refunds", "inventory", "profiles", "audit_logs", "email_outbox"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=5", anon_key)
        assert_case(expect_empty_or_denied(st, bd), f"Anon blocked from reading {tbl}", f"{st} {bd}")

    # 2. Authenticated Customer (no profiles row): blocked from staff tables, inventory, other customers, payments
    for tbl in ["inventory", "inventory_movements", "payment_attempts", "payment_events", "email_outbox", "audit_logs", "notifications", "profiles"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=5", anon_key, customer_jwt)
        assert_case(expect_empty_or_denied(st, bd), f"Customer blocked from reading {tbl}", f"{st} {bd}")

    # Customer cannot invoke assign_staff_role RPC
    st, bd = http_call(url, "/rest/v1/rpc/assign_staff_role", anon_key, customer_jwt, method="POST",
                       payload={"p_target_user_id": "00000000-0000-4000-8000-000000000000", "p_role": "manager"})
    assert_case(st in (400, 401, 403, 404) or (isinstance(bd, dict) and bd.get("code") == "42501"),
                "Customer blocked from RPC assign_staff_role", f"{st} {bd}")

    # 3. Content Editor: blog allowed; strictly ZERO access to customers, orders, payments, inventory, storage product-media
    st, bd = http_call(url, "/rest/v1/blog_posts?select=id,title&limit=3", anon_key, editor_jwt)
    assert_case(st == 200 and isinstance(bd, list), "Content editor can read blog_posts", f"{st} {bd}")

    for tbl in ["customers", "customer_addresses", "orders", "order_addresses", "payments", "payment_attempts", "refunds", "inventory", "inventory_movements", "audit_logs", "email_outbox"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=5", anon_key, editor_jwt)
        assert_case(expect_empty_or_denied(st, bd), f"Content editor blocked from {tbl}", f"{st} {bd}")

    # Content editor blocked from uploading to product-media bucket
    st, bd = http_call(url, "/storage/v1/object/product-media/unauthorized-test.png", anon_key, editor_jwt,
                       method="POST", payload={"noop": True}, extra_headers={"Content-Type": "image/png"})
    assert_case(st in (400, 401, 403), "Content editor blocked from uploading into product-media bucket", f"{st} {bd}")

    # 4. Manager: can read orders/inventory; blocked from owner-only mutations (site_settings, refunds INSERT, audit_logs, blog-media write)
    for tbl in ["orders", "inventory", "customers"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=id&limit=1", anon_key, manager_jwt)
        assert_case(st == 200, f"Manager can read {tbl}", f"{st} {bd}")

    st, bd = http_call(url, "/rest/v1/audit_logs?select=*&limit=5", anon_key, manager_jwt)
    assert_case(expect_empty_or_denied(st, bd), "Manager blocked from audit_logs", f"{st} {bd}")

    st, bd = http_call(url, "/rest/v1/site_settings", anon_key, manager_jwt, method="POST",
                       payload={"setting_key": "unauthorized_tax", "setting_value": {"rate": 0.99}})
    assert_case(st in (401, 403), "Manager blocked from mutating site_settings", f"{st} {bd}")

    st, bd = http_call(url, "/rest/v1/rpc/assign_staff_role", anon_key, manager_jwt, method="POST",
                       payload={"p_target_user_id": "00000000-0000-4000-8000-000000000000", "p_role": "owner"})
    assert_case(st in (400, 401, 403), "Manager blocked from staff provisioning/self-promotion RPC", f"{st} {bd}")

    st, bd = http_call(url, "/storage/v1/object/blog-media/unauthorized-blog.png", anon_key, manager_jwt,
                       method="POST", payload={"noop": True}, extra_headers={"Content-Type": "image/png"})
    assert_case(st in (400, 401, 403), "Manager blocked from uploading into blog-media bucket", f"{st} {bd}")

    # 5. Owner: can inspect profiles, site_settings, audit_logs
    for tbl in ["profiles", "audit_logs", "orders", "inventory"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=1", anon_key, owner_jwt)
        assert_case(st == 200 and isinstance(bd, list), f"Owner authorized to read {tbl}", f"{st} {bd}")

    for p in passes:
        print(p)
    for f in fails:
        print(f)
    print(f"Summary: {len(passes)} passed, {len(fails)} failed")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
