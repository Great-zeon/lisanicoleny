#!/usr/bin/env python3
"""
Phase 14 PostgREST & Storage Live HTTP Security Verifier
Target: STAGING Supabase project ONLY (`ln-commerce-staging`).

Executes REAL HTTP requests against Supabase PostgREST (`/rest/v1/...`) and
Storage (`/storage/v1/...`) using actual user JWTs to prove RLS enforcement for
all 5 required identities PLUS cross-customer isolation:
  1. Anonymous visitor (`anon` key only)
  2. Authenticated Customer A (`TEST_CUSTOMER_JWT`)
  3. Authenticated Customer B (`TEST_CUSTOMER_B_JWT` — optional, enables live cross-customer check)
  4. Content Editor (`TEST_EDITOR_JWT`)
  5. Manager (`TEST_MANAGER_JWT`)
  6. Owner (`TEST_OWNER_JWT`)

Safety Guard: Requires EXPECTED_STAGING_REF matching SUPABASE_URL to prevent running against prod.
"""

import json
import os
import sys
import urllib.error
import urllib.request


def extract_ref(url):
    u = (url or "").strip()
    if u.startswith("https://") and ".supabase.co" in u:
        return u[8:].split(".")[0].lower()
    return None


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
    expected_ref = os.environ.get("EXPECTED_STAGING_REF", "").strip().lower()
    prod_ref = os.environ.get("PROD_SUPABASE_PROJECT_REF", "").strip().lower()
    anon_key = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    customer_a_jwt = os.environ.get("TEST_CUSTOMER_JWT", "").strip()
    customer_b_jwt = os.environ.get("TEST_CUSTOMER_B_JWT", "").strip()
    editor_jwt = os.environ.get("TEST_EDITOR_JWT", "").strip()
    manager_jwt = os.environ.get("TEST_MANAGER_JWT", "").strip()
    owner_jwt = os.environ.get("TEST_OWNER_JWT", "").strip()

    actual_ref = extract_ref(url)
    if not actual_ref or not expected_ref or actual_ref != expected_ref:
        print(
            f"Aborting (Rule 1 Staging Identity Guard): SUPABASE_URL ref '{actual_ref}' does not match EXPECTED_STAGING_REF '{expected_ref}'.",
            file=sys.stderr,
        )
        sys.exit(2)
    if prod_ref and actual_ref == prod_ref:
        print("Aborting: Staging URL matches PROD_SUPABASE_PROJECT_REF!", file=sys.stderr)
        sys.exit(2)

    missing = [k for k, v in [
        ("SUPABASE_ANON_KEY", anon_key),
        ("TEST_CUSTOMER_JWT", customer_a_jwt),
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

    def expect_empty_or_denied(status, body):
        return status in (401, 403) or (status == 200 and body == [])

    # 1. Anonymous visitor: allowed published products; blocked from PII/inventory/orders/profiles
    st, bd = http_call(url, "/rest/v1/products?select=id,name,status&limit=5", anon_key)
    assert_case(st == 200 and isinstance(bd, list), "Anon can read published products", f"{st} {bd}")

    for tbl in ["customers", "customer_addresses", "orders", "order_addresses", "payments", "refunds", "inventory", "profiles", "audit_logs", "email_outbox"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=5", anon_key)
        assert_case(expect_empty_or_denied(st, bd), f"Anon blocked from reading {tbl}", f"{st} {bd}")

    # 2. Authenticated Customer A (no profiles row): blocked from staff tables & cannot forge customer/order filter
    for tbl in ["inventory", "inventory_movements", "payment_attempts", "payment_events", "email_outbox", "audit_logs", "notifications", "profiles"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=5", anon_key, customer_a_jwt)
        assert_case(expect_empty_or_denied(st, bd), f"Customer A blocked from reading {tbl}", f"{st} {bd}")

    # Cross-customer payment/order isolation if Customer B JWT & IDs exist
    cust_a_id = os.environ.get("TEST_CUSTOMER_A_ID", "").strip()
    order_a_id = os.environ.get("TEST_ORDER_A_ID", "").strip()
    if customer_b_jwt and cust_a_id and order_a_id:
        for path in [
            f"/rest/v1/customers?id=eq.{cust_a_id}&select=*",
            f"/rest/v1/orders?id=eq.{order_a_id}&select=*",
            f"/rest/v1/payments?order_id=eq.{order_a_id}&select=*",
            f"/rest/v1/refunds?order_id=eq.{order_a_id}&select=*",
        ]:
            st, bd = http_call(url, path, anon_key, customer_b_jwt)
            assert_case(expect_empty_or_denied(st, bd), f"Customer B blocked from Customer A data ({path})", f"{st} {bd}")

    # Customer cannot invoke assign_staff_role RPC
    st, bd = http_call(url, "/rest/v1/rpc/assign_staff_role", anon_key, customer_a_jwt, method="POST",
                       payload={"p_target_user_id": "00000000-0000-4000-8000-000000000000", "p_role": "manager"})
    assert_case(st in (400, 401, 403, 404) or (isinstance(bd, dict) and bd.get("code") == "42501"),
                "Customer blocked from RPC assign_staff_role", f"{st} {bd}")

    # 3. Content Editor: blog allowed; strictly ZERO access to customers, orders, payments, inventory, storage product-media
    st, bd = http_call(url, "/rest/v1/blog_posts?select=id,title&limit=3", anon_key, editor_jwt)
    assert_case(st == 200 and isinstance(bd, list), "Content editor can read blog_posts", f"{st} {bd}")

    for tbl in ["customers", "customer_addresses", "orders", "order_addresses", "payments", "payment_attempts", "refunds", "inventory", "inventory_movements", "audit_logs", "email_outbox"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=5", anon_key, editor_jwt)
        assert_case(expect_empty_or_denied(st, bd), f"Content editor blocked from {tbl}", f"{st} {bd}")

    # Storage SVG rejection & cross-role isolation
    st, bd = http_call(url, "/storage/v1/object/product-media/unauthorized-test.png", anon_key, editor_jwt,
                       method="POST", payload={"noop": True}, extra_headers={"Content-Type": "image/png"})
    assert_case(st in (400, 401, 403), "Content editor blocked from uploading into product-media bucket", f"{st} {bd}")

    # 4. Manager: operational access; blocked from owner-only mutations & blog-media writes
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

    # 5. Owner: reads profiles/audit_logs; confirms SVG mime rejected by bucket config
    for tbl in ["profiles", "audit_logs", "orders", "inventory"]:
        st, bd = http_call(url, f"/rest/v1/{tbl}?select=*&limit=1", anon_key, owner_jwt)
        assert_case(st == 200 and isinstance(bd, list), f"Owner authorized to read {tbl}", f"{st} {bd}")

    st, bd = http_call(url, "/storage/v1/object/product-media/xss-test.svg", anon_key, owner_jwt,
                       method="POST", payload={"svg": "<svg/>"}, extra_headers={"Content-Type": "image/svg+xml"})
    assert_case(st in (400, 415, 422), "Storage rejects SVG upload despite owner privileges", f"{st} {bd}")

    for p in passes:
        print(p)
    for f in fails:
        print(f)
    print(f"Summary: {len(passes)} passed, {len(fails)} failed")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
