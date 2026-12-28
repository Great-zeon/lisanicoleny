#!/usr/bin/env python3
"""
Lisa Nicole Commerce Management System — Phase 13 Security, Authorization,
Deploy Context, & Publish Allowlist Verification Suite.

Verification layers clearly distinguished:
  - Static & Semantic SQL Inspection: parses DDL, triggers, search_path, & RLS expressions.
  - Local SQLite Behavioral Simulation: exercises trigger & role rules deterministically.
  - Real JavaScript Execution via macOS JavaScriptCore (`jsc`): invokes real Netlify
    function handlers with mocked provider clients to prove fail-closed behavior.
  - Controlled Build Pipeline Execution (`scripts/build-site.py`): verifies staging
    vs production `dist/` outputs, secrets absence, allowlist, noindex, & canonical host.
"""

import glob
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SCHEMA_PATH = os.path.join(ROOT, "supabase/migrations/20261127000001_initial_commerce_schema.sql")
SEED_PATH = os.path.join(ROOT, "supabase/migrations/20261127000002_seed_existing_catalog_and_blog.sql")
JSC_BIN = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc"


def parse_sql_functions(sql):
    """Extract CREATE FUNCTION definitions including body, SECURITY DEFINER, & search_path."""
    pattern = re.compile(
        r"CREATE\s+OR\s+REPLACE\s+FUNCTION\s+([a-zA-Z0-9_.]+)\s*\((.*?)\)\s*RETURNS\s+([^\n]+)\s+AS\s+\$\$(.*?)\$\$\s+LANGUAGE\s+plpgsql([^;]*);",
        re.DOTALL | re.IGNORECASE,
    )
    funcs = {}
    for m in pattern.finditer(sql):
        name, args, ret, body, attrs = m.groups()
        funcs[name] = {
            "args": args.strip(),
            "returns": ret.strip(),
            "body": body.strip(),
            "attrs": attrs.strip(),
        }
    return funcs


def parse_rls_policies(sql):
    """Parse every CREATE POLICY statement into structured (table, op, roles, using, check)."""
    pattern = re.compile(
        r'CREATE\s+POLICY\s+"([^"]+)"\s+ON\s+([a-zA-Z0-9_.]+)\s+FOR\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\s+TO\s+([a-zA-Z0-9_,\s]+?)\s+(.*?);',
        re.DOTALL | re.IGNORECASE,
    )
    policies = []
    for m in pattern.finditer(sql):
        name, table, op, roles_raw, clauses = m.groups()
        roles = [r.strip().lower() for r in roles_raw.split(",")]
        using_m = re.search(r"USING\s*\((.*)\)\s*(?:WITH\s+CHECK|$)", clauses, re.DOTALL | re.I)
        check_m = re.search(r"WITH\s+CHECK\s*\((.*)\)\s*$", clauses, re.DOTALL | re.I)
        # If both USING and WITH CHECK exist, refine USING match before WITH CHECK
        if "WITH CHECK" in clauses.upper() and "USING" in clauses.upper():
            parts = re.split(r"\bWITH\s+CHECK\b", clauses, maxsplit=1, flags=re.I)
            u_m = re.search(r"\bUSING\s*\((.*)\)\s*$", parts[0], re.DOTALL | re.I)
            c_m = re.search(r"^\s*\((.*)\)\s*$", parts[1], re.DOTALL | re.I)
            using_expr = u_m.group(1).strip() if u_m else None
            check_expr = c_m.group(1).strip() if c_m else None
        else:
            using_expr = using_m.group(1).strip() if using_m else None
            check_expr = check_m.group(1).strip() if check_m else None

        policies.append({
            "name": name,
            "table": table.lower(),
            "op": op.upper(),
            "roles": roles,
            "using": using_expr,
            "with_check": check_expr,
        })
    return policies


def eval_policy_predicate(expr, actor_role, actor_uid, row_owner_uid=None, extra_ctx=None):
    """
    Evaluate an RLS predicate expression semantically for a given actor role & row context.
    Explicitly mirrors the definitions of public.is_owner(), public.can_manage_commerce(),
    public.can_manage_content(), and public.is_staff().
    """
    if expr is None:
        return False
    extra_ctx = extra_ctx or {}
    ctx = {
        "true": True,
        "public.is_owner()": actor_role == "owner",
        "public.is_manager()": actor_role == "manager",
        "public.is_content_editor()": actor_role == "content_editor",
        "public.can_manage_commerce()": actor_role in ("owner", "manager"),
        "public.can_manage_content()": actor_role in ("owner", "content_editor"),
        "public.is_staff()": actor_role in ("owner", "manager", "content_editor"),
        "NOT public.is_staff()": actor_role not in ("owner", "manager", "content_editor"),
        "id = auth.uid()": actor_uid is not None and row_owner_uid == actor_uid,
        "id <> auth.uid()": actor_uid is not None and row_owner_uid != actor_uid,
        "auth_user_id = auth.uid()": actor_uid is not None and row_owner_uid == actor_uid,
        "status = 'published'": extra_ctx.get("status") == "published",
        "movement_type IN ('restock', 'adjustment')": extra_ctx.get("movement_type") in ("restock", "adjustment"),
        "role IN ('manager', 'content_editor')": extra_ctx.get("target_role") in ("manager", "content_editor"),
        "role <> 'owner'": extra_ctx.get("target_role") != "owner",
        "setting_key NOT LIKE 'internal_%'": not str(extra_ctx.get("setting_key", "")).startswith("internal_"),
        "bucket_id = 'product-media'": extra_ctx.get("bucket_id") == "product-media",
        "bucket_id = 'blog-media'": extra_ctx.get("bucket_id") == "blog-media",
        "bucket_id IN ('product-media', 'blog-media')": extra_ctx.get("bucket_id") in ("product-media", "blog-media"),
    }

    norm = " ".join(expr.split())
    if norm in ctx:
        return ctx[norm]

    # Support customer own-row checks with EXISTS subqueries mapped to row_owner_uid
    e = norm
    if "EXISTS" in e and ("auth_user_id = auth.uid()" in e or "p.status = 'published'" in e):
        if "p.status = 'published'" in e:
            e = re.sub(r"EXISTS\s*\([^)]*p\.status = 'published'[^)]*\)", str(extra_ctx.get("status") == "published"), e)
        if "c.auth_user_id = auth.uid()" in e:
            own = actor_uid is not None and row_owner_uid == actor_uid
            e = re.sub(r"EXISTS\s*\(.*c\.auth_user_id = auth\.uid\(\)\s*\)", str(own), e)

    # Order longest keys first so NOT public.is_staff() replaces cleanly before public.is_staff()
    for k in sorted(ctx.keys(), key=len, reverse=True):
        e = e.replace(k, str(ctx[k]))
    e = re.sub(r"\bAND\b", " and ", e, flags=re.I)
    e = re.sub(r"\bOR\b", " or ", e, flags=re.I)
    e = re.sub(r"\bNOT\b", " not ", e, flags=re.I)
    try:
        return bool(eval(e, {"__builtins__": {}}, {}))
    except Exception as exc:
        raise AssertionError(f"Could not evaluate RLS expression '{expr}' -> '{e}': {exc}")


def check_rls_access(policies, table, op, actor_role, actor_uid=None, row_owner_uid=None, extra_ctx=None):
    pg_role = "anon" if actor_role == "anon" else "authenticated"
    matching = [
        p for p in policies
        if p["table"] == table.lower()
        and (p["op"] == op.upper() or p["op"] == "ALL")
        and pg_role in p["roles"]
    ]
    if not matching:
        return False
    for p in matching:
        if op.upper() in ("SELECT", "DELETE"):
            if eval_policy_predicate(p["using"], actor_role, actor_uid, row_owner_uid, extra_ctx):
                return True
        elif op.upper() == "INSERT":
            if eval_policy_predicate(p["with_check"], actor_role, actor_uid, row_owner_uid, extra_ctx):
                return True
        elif op.upper() == "UPDATE":
            u = eval_policy_predicate(p["using"], actor_role, actor_uid, row_owner_uid, extra_ctx)
            c = eval_policy_predicate(p["with_check"], actor_role, actor_uid, row_owner_uid, extra_ctx)
            if u and c:
                return True
    return False


def run_sqlite_trigger_and_role_simulation():
    """
    Behavioral SQLite simulation faithfully modeling the PostgreSQL schema constraints,
    handle_new_auth_user() provisioning rules, enforce_profile_role_security() guard,
    and assign_staff_role() RPC logic.
    """
    db = sqlite3.connect(":memory:")
    db.execute("""
        CREATE TABLE auth_users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            email_confirmed_at TEXT,
            invited_at TEXT,
            raw_user_meta_data TEXT
        )
    """)
    db.execute("""
        CREATE TABLE profiles (
            id TEXT PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
            email TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'content_editor'))
        )
    """)
    db.execute("""
        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_id TEXT,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT,
            details TEXT
        )
    """)

    # Simulate exact handle_new_auth_user() SQL logic
    def simulate_auth_user_insert(uid, email, confirmed_at=None, invited_at=None, raw_meta=None):
        db.execute(
            "INSERT INTO auth_users (id, email, email_confirmed_at, invited_at, raw_user_meta_data) VALUES (?, ?, ?, ?, ?)",
            (uid, email, confirmed_at, invited_at, json.dumps(raw_meta or {})),
        )
        # Mirror trigger condition verbatim: ONLY Lisanicolenyllc@gmail.com + confirmed/invited + no existing owner
        owner_exists = db.execute("SELECT 1 FROM profiles WHERE role = 'owner'").fetchone() is not None
        if email.lower() == "lisanicolenyllc@gmail.com" and (confirmed_at is not None or invited_at is not None) and not owner_exists:
            db.execute(
                "INSERT OR IGNORE INTO profiles (id, email, full_name, role) VALUES (?, ?, 'Lisa Nicole', 'owner')",
                (uid, email),
            )
            db.execute(
                "INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details) VALUES (?, 'owner_auto_provisioned', 'profiles', ?, ?)",
                (uid, uid, json.dumps({"email": email})),
            )

    def get_role(uid):
        row = db.execute("SELECT role FROM profiles WHERE id = ?", (uid,)).fetchone()
        return row[0] if row else None

    def simulate_assign_staff_role(caller_uid, target_uid, requested_role, full_name="Staff User"):
        if not caller_uid or get_role(caller_uid) != "owner":
            raise PermissionError("Unauthorized: only an authenticated owner may assign staff roles.")
        if target_uid == caller_uid:
            raise PermissionError("Forbidden: an administrator cannot assign or alter their own role.")
        if requested_role not in ("manager", "content_editor"):
            raise ValueError(f"Invalid role requested: {requested_role}")
        row = db.execute("SELECT email, email_confirmed_at, invited_at FROM auth_users WHERE id = ?", (target_uid,)).fetchone()
        if not row:
            raise ValueError("Target user does not exist in auth.users.")
        target_email, confirmed, invited = row
        if confirmed is None and invited is None:
            raise PermissionError("Target user is unconfirmed and uninvited.")
        prev = get_role(target_uid)
        db.execute(
            """INSERT INTO profiles (id, email, full_name, role) VALUES (?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET role=excluded.role, full_name=excluded.full_name""",
            (target_uid, target_email, full_name, requested_role),
        )
        db.execute(
            "INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details) VALUES (?, 'staff_role_assigned', 'profiles', ?, ?)",
            (caller_uid, target_uid, json.dumps({"previous_role": prev, "new_role": requested_role})),
        )

    return db, simulate_auth_user_insert, get_role, simulate_assign_staff_role


def run_jsc_function_test(fn_rel_path, event_obj, env_overrides):
    """Execute an actual Netlify function inside Apple JavaScriptCore (`jsc`)."""
    harness = f"""
    const ROOT = {json.dumps(ROOT)};
    const ENV = {json.dumps(env_overrides)};
    const EVENT = {json.dumps(event_obj)};
    let externalCalls = [];

    globalThis.console = {{ log: () => {{}}, warn: () => {{}}, error: () => {{}} }};
    globalThis.process = {{ env: Object.assign({{}}, ENV) }};
    globalThis.Buffer = {{
      from: (str) => ({{ toString: (enc) => 'b64:' + str }})
    }};
    globalThis.fetch = async (url, opts) => {{
      externalCalls.push({{ kind: 'fetch', url: url }});
      if (url.includes('/v1/oauth2/token')) {{
        return {{ ok: true, json: async () => ({{ access_token: 'tok_mock' }}) }};
      }}
      if (url.includes('/v2/checkout/orders') && url.endsWith('/capture')) {{
        return {{ ok: true, json: async () => ({{ status: 'COMPLETED', id: 'CAP_1', purchase_units: [{{ payments: {{ captures: [{{ id: 'CAP_1' }}] }} }}] }}) }};
      }}
      if (url.includes('/v2/checkout/orders')) {{
        return {{ ok: true, json: async () => ({{ id: 'PP_ORD_1' }}) }};
      }}
      if (url.includes('/v1/notifications/verify-webhook-signature')) {{
        return {{ ok: true, json: async () => ({{ verification_status: 'SUCCESS' }}) }};
      }}
      return {{ ok: true, json: async () => ({{}}), text: async () => '' }};
    }};

    function fakeFs(modDir) {{
      return {{
        existsSync: (p) => (p in FILES),
        readFileSync: (p) => FILES[p] || ''
      }};
    }}

    const cache = {{}};
    function makeRequire(curDir) {{
      return function req(id) {{
        if (id === 'stripe') {{
          return (key) => {{
            externalCalls.push({{ kind: 'stripe_init', keyPrefix: key.slice(0, 8) }});
            return {{
              checkout: {{
                sessions: {{
                  create: async (args) => {{
                    externalCalls.push({{ kind: 'stripe_session_create', metadata: args.metadata }});
                    return {{ id: 'cs_test_mock', url: 'https://checkout.stripe.com/pay/cs_test_mock' }};
                  }}
                }}
              }},
              webhooks: {{
                constructEvent: (body, sig, whsec) => {{
                  externalCalls.push({{ kind: 'stripe_webhook_verify' }});
                  return JSON.parse(body);
                }}
              }}
            }};
          }};
        }}
        if (id === '@supabase/supabase-js') {{
          return {{
            createClient: (url, key) => {{
              externalCalls.push({{ kind: 'supabase_init', url: url }});
              const queryChain = {{
                select: () => queryChain,
                eq: () => queryChain,
                lt: () => queryChain,
                limit: () => Promise.resolve({{ data: [], error: null }}),
                single: () => Promise.resolve({{ data: null, error: null }}),
                insert: () => Promise.resolve({{ error: null }}),
                update: () => queryChain
              }};
              return {{
                from: () => queryChain,
                rpc: () => Promise.resolve({{ data: {{ success: true }}, error: null }}),
                auth: {{ getUser: async () => ({{ data: {{ user: null }}, error: {{ message: 'invalid' }} }}) }}
              }};
            }}
          }};
        }}
        if (id === 'fs') return fakeFs(curDir);
        if (id === 'path') return {{ join: (...p) => p.join('/') }};

        // Resolve relative module cleanly
        let resolved = id;
        if (id.startsWith('./') || id.startsWith('../')) {{
          const parts = (curDir + '/' + id).split('/');
          const stack = [];
          for (const p of parts) {{
            if (p === '.' || p === '') continue;
            if (p === '..') stack.pop();
            else stack.push(p);
          }}
          resolved = '/' + stack.join('/');
          if (!resolved.endsWith('.js')) resolved += '.js';
        }}
        if (cache[resolved]) return cache[resolved].exports;
        const src = loadText(resolved);
        const mod = {{ exports: {{}} }};
        cache[resolved] = mod;
        const nextDir = resolved.substring(0, resolved.lastIndexOf('/'));
        const fn = new Function('module', 'exports', 'require', '__dirname', '__filename', src);
        fn(mod, mod.exports, makeRequire(nextDir), nextDir, resolved);
        return mod.exports;
      }};
    }}

    // Built-in jsc doesn't have synchronous read unless passed as script; inject sources inline below!
    """
    # Inject actual source files directly into JS harness since jsc reads script cleanly
    fn_abs = os.path.join(ROOT, fn_rel_path)
    guard_abs = os.path.join(ROOT, "netlify/functions/_shared/context-guard.js")
    build_ctx_abs = os.path.join(ROOT, "netlify/functions/_shared/build-context.json")
    files_map = {
        guard_abs: open(guard_abs, "r", encoding="utf-8").read(),
        fn_abs: open(fn_abs, "r", encoding="utf-8").read(),
    }
    checkout_policy = os.path.join(ROOT, "netlify/functions/_shared/checkout-availability.js")
    with open(checkout_policy, encoding="utf-8") as policy:
        files_map[checkout_policy] = policy.read()
    if os.path.isfile(build_ctx_abs):
        files_map[build_ctx_abs] = open(build_ctx_abs, "r", encoding="utf-8").read()
    harness_full = f"""
    const FILES = {json.dumps(files_map)};
    function loadText(p) {{
      if (!(p in FILES)) throw new Error('Module not found in test harness: ' + p);
      return FILES[p];
    }}
    {harness}
    (async () => {{
      try {{
        const mod = makeRequire({json.dumps(ROOT)})({json.dumps(fn_abs)});
        const res = await mod.handler(EVENT, {{}});
        print(JSON.stringify({{ response: res, externalCalls: externalCalls }}));
      }} catch (err) {{
        print(JSON.stringify({{ error: err.message, externalCalls: externalCalls }}));
      }}
    }})();
    """
    proc = subprocess.run([JSC_BIN, "-e", harness_full], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"JSC failed ({proc.returncode}): {proc.stderr} | {proc.stdout}")
    return json.loads(proc.stdout.strip().splitlines()[-1])


def run_build_with_env(env_overrides):
    env = {k: v for k, v in os.environ.items() if k not in ("CONTEXT", "BRANCH", "LN_DEPLOY_ENV", "URL", "DEPLOY_PRIME_URL")}
    env.update(env_overrides)
    return subprocess.run(
        [sys.executable, os.path.join(ROOT, "scripts/build-site.py")],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def cleanup_build_artifacts():
    dist_path = os.path.join(ROOT, "dist")
    ctx_path = os.path.join(ROOT, "netlify/functions/_shared/build-context.json")
    if os.path.exists(dist_path):
        shutil.rmtree(dist_path)
    if os.path.exists(ctx_path):
        os.remove(ctx_path)


def test_suite():
    errors = []
    passes = []

    def check(condition, message):
        if condition:
            passes.append(f"  [PASS] {message}")
        else:
            errors.append(f"  [FAIL] {message}")

    print("======================================================================")
    print("RUNNING PHASE 13 SECURITY, AUTHORIZATION & ISOLATION VALIDATION SUITE")
    print("======================================================================")

    # Cleanup any leftover build output at start and end
    cleanup_build_artifacts()

    # ------------------------------------------------------------------
    # PART A: PARSED SQL & SEMANTIC RLS + TRIGGER TESTS (Items 1 - 8)
    # ------------------------------------------------------------------
    check(os.path.isfile(SCHEMA_PATH), "Initial commerce SQL migration exists")
    schema_sql = open(SCHEMA_PATH, "r", encoding="utf-8").read()
    funcs = parse_sql_functions(schema_sql)
    policies = parse_rls_policies(schema_sql)

    # Structural SQL Hardening Assertions
    check(not re.search(r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+auth\.", schema_sql, re.I),
          "Zero custom functions created in system-managed auth schema")
    check("auth.is_admin()" not in schema_sql and "public.is_admin()" not in schema_sql,
          "Broad is_admin() removed from SQL RLS policies in favor of granular role helpers")
    check(not re.search(r"role\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'owner'", schema_sql, re.I),
          "Dangerous DEFAULT 'owner' removed from public.profiles")

    sec_def_funcs = [k for k, v in funcs.items() if "SECURITY DEFINER" in v["attrs"].upper()]
    check(len(sec_def_funcs) >= 12 and all("SET search_path = ''" in funcs[k]["attrs"] for k in sec_def_funcs),
          f"All {len(sec_def_funcs)} SECURITY DEFINER functions pin SET search_path = ''")

    # Verify handle_new_auth_user trigger SQL semantics
    h_body = funcs.get("public.handle_new_auth_user", {}).get("body", "")
    check("lisanicolenyllc@gmail.com" in h_body and ("email_confirmed_at IS NOT NULL OR NEW.invited_at IS NOT NULL" in h_body),
          "handle_new_auth_user requires exact owner email + verified/invited confirmation")
    check("raw_user_meta_data" not in h_body and "user_metadata" not in h_body,
          "handle_new_auth_user ignores user-controllable metadata completely")
    check("'manager'" not in h_body and "'content_editor'" not in h_body and "DO UPDATE" not in h_body,
          "handle_new_auth_user never assigns manager/content_editor or silently updates on conflict")

    # Verify RLS enabled on all 25 tables
    required_tables = [
        "profiles", "categories", "products", "product_images", "product_variants",
        "inventory", "inventory_reservations", "inventory_movements", "customers",
        "customer_addresses", "orders", "order_items", "order_addresses",
        "order_status_history", "payments", "payment_attempts", "payment_events",
        "refunds", "blog_posts", "blog_categories", "blog_post_categories",
        "site_settings", "notifications", "email_outbox", "audit_logs"
    ]
    missing_rls = [t for t in required_tables if f"ALTER TABLE public.{t} ENABLE ROW LEVEL SECURITY;" not in schema_sql]
    check(len(missing_rls) == 0, f"All 25 public tables enable RLS (missing: {missing_rls})")
    storage_policies = [p for p in policies if p["table"] == "storage.objects"]
    non_comment_sql = "\n".join(l for l in schema_sql.splitlines() if not l.lstrip().startswith("--"))
    has_bucket_limits = (
        "file_size_limit" in schema_sql
        and "allowed_mime_types" in schema_sql
        and "image/webp" in schema_sql
        and "image/svg+xml" not in schema_sql
    )
    has_fk_and_indexes = (
        "fk_inventory_reservations_order" in schema_sql
        and "uq_profiles_single_owner" in schema_sql
        and "idx_orders_customer" in schema_sql
        and "idx_inventory_reservations_expiry" in schema_sql
    )
    seed_sql = open(SEED_PATH, "r", encoding="utf-8").read()
    check(len(storage_policies) >= 7 and has_bucket_limits
          and not re.search(r"ALTER\s+TABLE\s+storage\.objects", non_comment_sql, re.I),
          f"Storage buckets enforce 5MB/MIME limits (no SVG) & {len(storage_policies)} policies cleanly on storage.objects")
    check(has_fk_and_indexes,
          "Partial unique index uq_profiles_single_owner, FK fk_inventory_reservations_order, and RLS indexes declared")
    check("staging_synthetic_test_data" in seed_sql and '"production_inventory_approved": false' in seed_sql,
          "Seed migration explicitly marks 30-unit inventory as staging synthetic test data only")

    # Execute SQLite Behavioral Trigger Simulation + Parsed RLS Matrix Assertions
    db, sim_signup, get_role, sim_assign = run_sqlite_trigger_and_role_simulation()

    # [Test 1] Lisa's approved account receives owner privileges (and unverified cannot hijack)
    sim_signup("uid-attacker-unverified", "Lisanicolenyllc@gmail.com", confirmed_at=None, invited_at=None)
    check(get_role("uid-attacker-unverified") is None,
          "[T1a] Unconfirmed/uninvited signup with owner email receives NO profile privileges")
    db.execute("DELETE FROM auth_users WHERE id = 'uid-attacker-unverified'")
    sim_signup("uid-lisa", "Lisanicolenyllc@gmail.com", confirmed_at="2026-11-27T12:00:00Z", invited_at="2026-11-27T11:55:00Z")
    check(get_role("uid-lisa") == "owner",
          "[T1b] Lisa's verified/invited approved account automatically receives 'owner' role")

    # [Test 2] Different newly created account does NOT receive manager privileges
    sim_signup("uid-random", "newuser@example.com", confirmed_at="2026-11-27T12:01:00Z")
    check(get_role("uid-random") is None,
          "[T2] Newly created non-owner Auth user receives ZERO staff role")

    # [Test 3] Customer cannot become manager by manipulating metadata
    sim_signup("uid-cust-tamper", "cust@example.com", confirmed_at="2026-11-27T12:02:00Z", raw_meta={"role": "owner", "is_admin": True})
    check(get_role("uid-cust-tamper") is None,
          "[T3a] Customer metadata {'role':'owner'} ignored; zero profiles row granted")
    check(not check_rls_access(policies, "public.profiles", "INSERT", "customer", "uid-cust-tamper", "uid-cust-tamper", {"target_role": "manager"})
          and not check_rls_access(policies, "public.profiles", "UPDATE", "customer", "uid-cust-tamper", "uid-cust-tamper", {"target_role": "owner"}),
          "[T3b] Customer blocked by RLS from inserting or updating public.profiles")

    # [Test 4] Manager cannot promote themselves (via RPC OR via direct RLS table DML)
    sim_signup("uid-mgr", "manager@lisanicoleny.com", confirmed_at="2026-11-27T12:03:00Z")
    sim_assign("uid-lisa", "uid-mgr", "manager", "Store Manager")
    mgr_self_promo_rpc_blocked = False
    try:
        sim_assign("uid-mgr", "uid-mgr", "owner", "Self Owner")
    except PermissionError:
        mgr_self_promo_rpc_blocked = True
    check(mgr_self_promo_rpc_blocked
          and not check_rls_access(policies, "public.profiles", "UPDATE", "manager", "uid-mgr", "uid-mgr", {"target_role": "owner"})
          and get_role("uid-mgr") == "manager",
          "[T4] Manager cannot promote self via RPC or direct profile DML")

    # Provision content_editor cleanly by owner
    sim_signup("uid-editor", "editor@lisanicoleny.com", confirmed_at="2026-11-27T12:04:00Z")
    sim_assign("uid-lisa", "uid-editor", "content_editor", "Blog Editor")

    # [Test 5] Content editor cannot access customer records
    editor_cust_access = any([
        check_rls_access(policies, "public.customers", op, "content_editor", "uid-editor", "uid-cust-tamper")
        for op in ("SELECT", "INSERT", "UPDATE", "DELETE")
    ]) or check_rls_access(policies, "public.customers", "SELECT", "content_editor", "uid-editor", "uid-editor")
    editor_addr_access = any([
        check_rls_access(policies, "public.customer_addresses", op, "content_editor", "uid-editor", "uid-cust-tamper")
        for op in ("SELECT", "INSERT", "UPDATE", "DELETE")
    ])
    check(not editor_cust_access and not editor_addr_access,
          "[T5] Content editor has ZERO RLS access to customers or customer_addresses")

    # [Test 5b] Cross-customer ownership isolation on customers, orders, payments, and refunds
    cust_a_uid = "uid-cust-tamper"
    cust_b_uid = "uid-cust-other"
    cross_cust_leak = any([
        check_rls_access(policies, tbl, "SELECT", "customer", cust_b_uid, cust_a_uid)
        for tbl in ("public.customers", "public.customer_addresses", "public.orders", "public.order_items", "public.order_addresses", "public.payments", "public.refunds")
    ])
    own_cust_ok = all([
        check_rls_access(policies, tbl, "SELECT", "customer", cust_a_uid, cust_a_uid)
        for tbl in ("public.customers", "public.orders", "public.payments", "public.refunds")
    ])
    check(not cross_cust_leak and own_cust_ok,
          "[T5b] Cross-customer payments, refunds, & orders denied to other customer JWTs while own-row read allowed")

    # [Test 6] Content editor cannot access payment or inventory records (yet CAN manage blog_posts)
    restricted_tables_for_editor = [
        "public.inventory", "public.inventory_reservations", "public.inventory_movements",
        "public.orders", "public.order_items", "public.order_addresses", "public.order_status_history",
        "public.payments", "public.payment_attempts", "public.payment_events", "public.refunds",
        "public.email_outbox", "public.audit_logs", "public.notifications",
    ]
    editor_breaches = []
    for tbl in restricted_tables_for_editor:
        for op in ("SELECT", "INSERT", "UPDATE", "DELETE"):
            if check_rls_access(policies, tbl, op, "content_editor", "uid-editor", "uid-cust-tamper"):
                editor_breaches.append(f"{tbl}:{op}")
    editor_can_edit_blog = check_rls_access(policies, "public.blog_posts", "UPDATE", "content_editor", "uid-editor", extra_ctx={"status": "draft"})
    check(len(editor_breaches) == 0 and editor_can_edit_blog,
          f"[T6] Content editor blocked from inventory/payments/orders/refunds ({editor_breaches}) while blog CMS allowed")

    # [Test 7] Manager cannot perform owner-only operations (roles, settings mutations, refund auth, audit logs)
    mgr_forbidden = [
        check_rls_access(policies, "public.refunds", "INSERT", "manager", "uid-mgr"),
        check_rls_access(policies, "public.refunds", "UPDATE", "manager", "uid-mgr"),
        check_rls_access(policies, "public.site_settings", "UPDATE", "manager", "uid-mgr"),
        check_rls_access(policies, "public.site_settings", "INSERT", "manager", "uid-mgr"),
        check_rls_access(policies, "public.profiles", "INSERT", "manager", "uid-mgr", "uid-random", {"target_role": "manager"}),
        check_rls_access(policies, "public.profiles", "UPDATE", "manager", "uid-mgr", "uid-editor", {"target_role": "manager"}),
        check_rls_access(policies, "public.audit_logs", "SELECT", "manager", "uid-mgr"),
        check_rls_access(policies, "public.orders", "DELETE", "manager", "uid-mgr"),
        check_rls_access(policies, "public.customers", "DELETE", "manager", "uid-mgr"),
    ]
    mgr_can_fulfill = check_rls_access(policies, "public.orders", "UPDATE", "manager", "uid-mgr") and check_rls_access(policies, "public.inventory", "UPDATE", "manager", "uid-mgr")
    check(not any(mgr_forbidden) and mgr_can_fulfill,
          "[T7] Manager blocked from owner-only refunds, settings writes, role edits, audit_logs, and deletions")

    # [Test 8] Unauthorized user cannot provision staff accounts
    unauth_staff_blocked = True
    for bad_actor in (None, "uid-random", "uid-cust-tamper", "uid-mgr", "uid-editor"):
        try:
            sim_assign(bad_actor, "uid-random", "manager")
            unauth_staff_blocked = False
        except PermissionError:
            pass
    check(unauth_staff_blocked and get_role("uid-random") is None,
          "[T8] Unauthorized callers (anon, customer, manager, content_editor) blocked from provisioning staff")

    # ------------------------------------------------------------------
    # PART B: REAL JS FUNCTION EXECUTION VIA JSC (Items 9 - 13)
    # ------------------------------------------------------------------
    stripe_event = {
        "httpMethod": "POST",
        "headers": {},
        "body": json.dumps({
            "items": [{"id": "candy-apple-lip-liner", "shadeName": "Candy Apple", "quantity": 1}],
            "customer": {"name": "Test Buyer", "email": "test@example.com", "address": "123 Test St"}
        }),
    }
    paypal_event = {
        "httpMethod": "POST",
        "headers": {},
        "body": json.dumps({
            "items": [{"id": "candy-apple-lip-liner", "shadeName": "Candy Apple", "quantity": 1}]
        }),
    }

    # [Test 9] Staging deployment rejects production Stripe credentials BEFORE external calls
    res_t9 = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_SECRET_KEY": "sk_live_FAKEPRODUCTIONKEY",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    check(res_t9["response"]["statusCode"] == 400 and len(res_t9["externalCalls"]) == 0,
          "[T9] Staging rejects sk_live_ Stripe key fail-closed with 0 provider calls")

    # [Test 10] Production deployment rejects test Stripe credentials BEFORE external calls
    res_t10 = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "CONTEXT": "production",
        "BRANCH": "main",
        "LN_DEPLOY_ENV": "production",
        "STRIPE_SECRET_KEY": "sk_test_FAKETESTKEY",
        "SUPABASE_URL": "https://prodproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    check(res_t10["response"]["statusCode"] == 400 and len(res_t10["externalCalls"]) == 0,
          "[T10] Production rejects sk_test_ Stripe key fail-closed with 0 provider calls")

    # [Test 11] Staging cannot use the production Supabase project
    res_t11a = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_SECRET_KEY": "sk_test_FAKETESTKEY",
        "SUPABASE_URL": "https://prodref999.supabase.co",
        "PROD_SUPABASE_PROJECT_REF": "prodref999",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    res_t11b = run_jsc_function_test("netlify/functions/paypal-create-order.js", paypal_event, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "PAYPAL_ENVIRONMENT": "sandbox",
        "PAYPAL_CLIENT_ID": "sb_id",
        "PAYPAL_CLIENT_SECRET": "sb_sec",
        "SUPABASE_URL": "https://prodref999.supabase.co",
        "PROD_SUPABASE_PROJECT_REF": "prodref999",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    check(res_t11a["response"]["statusCode"] == 400 and len(res_t11a["externalCalls"]) == 0
          and res_t11b["response"]["statusCode"] == 400 and len(res_t11b["externalCalls"]) == 0,
          "[T11] Staging blocks both Stripe & PayPal functions from connecting to production Supabase project")

    # [Test 12] Deploy Previews cannot accidentally use production credentials (Stripe / PayPal / Supabase)
    res_t12a = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "CONTEXT": "deploy-preview",
        "BRANCH": "feat/checkout-ui",
        "LN_DEPLOY_ENV": "deploy-preview",
        "STRIPE_SECRET_KEY": "sk_live_FAKE",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    res_t12b = run_jsc_function_test("netlify/functions/paypal-create-order.js", paypal_event, {
        "CONTEXT": "deploy-preview",
        "BRANCH": "feat/checkout-ui",
        "LN_DEPLOY_ENV": "deploy-preview",
        "PAYPAL_ENVIRONMENT": "production",
        "PAYPAL_CLIENT_ID": "live_id",
        "PAYPAL_CLIENT_SECRET": "live_sec",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    check(res_t12a["response"]["statusCode"] == 400 and res_t12b["response"]["statusCode"] == 400
          and len(res_t12a["externalCalls"]) == 0 and len(res_t12b["externalCalls"]) == 0,
          "[T12] Deploy Previews reject production Stripe & PayPal credentials fail-closed")

    # [Test 13] Missing or ambiguous deployment context fails closed
    ambiguous_cases = [
        {"STRIPE_SECRET_KEY": "sk_test_FAKE"},  # Missing CONTEXT, BRANCH, LN_DEPLOY_ENV
        {"CONTEXT": "production", "BRANCH": "staging", "LN_DEPLOY_ENV": "production", "STRIPE_SECRET_KEY": "sk_live_FAKE"},  # Context/branch conflict
        {"CONTEXT": "branch-deploy", "BRANCH": "staging", "LN_DEPLOY_ENV": "production", "STRIPE_SECRET_KEY": "sk_test_FAKE"},  # Declared env conflict
        {"CONTEXT": "unknown-env", "BRANCH": "staging", "LN_DEPLOY_ENV": "staging", "STRIPE_SECRET_KEY": "sk_test_FAKE"},  # Unknown context
    ]
    all_ambiguous_blocked = True
    for env_case in ambiguous_cases:
        env_case.update({"SUPABASE_URL": "https://stagingproj123.supabase.co", "SUPABASE_SERVICE_ROLE_KEY": "srv_fake"})
        r = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, env_case)
        if r["response"]["statusCode"] not in (400, 500, 503) or len(r["externalCalls"]) != 0:
            all_ambiguous_blocked = False
    check(all_ambiguous_blocked, "[T13] Missing or ambiguous deployment context always fails closed with 0 external calls")

    # Verify positive staging checkout tags order as TEST- and isTestOrder: true (mocked Stripe)
    res_pos_stg = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "LN_SANDBOX_CHECKOUT_FIXTURE": "enabled",
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_SECRET_KEY": "sk_test_FAKEVALIDKEY",
        "STRIPE_PUBLISHABLE_KEY": "pk_test_FAKEPUB",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "PROD_SUPABASE_PROJECT_REF": "prodref999",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
        "DEPLOY_PRIME_URL": "https://staging--lisanicoleny.netlify.app",
    })
    body_stg = json.loads(res_pos_stg["response"]["body"])
    check(res_pos_stg["response"]["statusCode"] == 200
          and body_stg.get("isTestOrder") is True
          and str(body_stg.get("orderNumber", "")).startswith("TEST-")
          and body_stg.get("resolvedEnv") == "staging",
          "Positive staging build-context Stripe checkout executes sandbox path & marks TEST- order")

    # The same endpoints are closed with valid provider credentials and no approved checkout.
    for context, build_branch, mode in (("branch-deploy", "staging", "sandbox"), ("production", "main", "production")):
        hosted = context == "production"
        checkout_env = {
            "CONTEXT": context,
            "BRANCH": build_branch,
            "LN_DEPLOY_ENV": "production" if hosted else "staging",
            "STRIPE_SECRET_KEY": "sk_live_TESTPLACEHOLDER" if hosted else "sk_test_FAKEVALIDKEY",
            "PAYPAL_CLIENT_ID": "PAYPAL_FIXTURE_ID",
            "PAYPAL_CLIENT_SECRET": "PAYPAL_FIXTURE_SECRET",
            "PAYPAL_ENVIRONMENT": mode,
            "SUPABASE_URL": "https://prodref999.supabase.co" if hosted else "https://stagingproj123.supabase.co",
            "PROD_SUPABASE_PROJECT_REF": "prodref999",
            "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
        }
        if hosted:
            checkout_env["LN_SANDBOX_CHECKOUT_FIXTURE"] = "enabled"
        for endpoint in ("create-stripe-checkout", "paypal-create-order", "paypal-capture-order"):
            closed = run_jsc_function_test(f"netlify/functions/{endpoint}.js", stripe_event, checkout_env)
            check(closed.get("response", {}).get("statusCode") == 503 and not closed["externalCalls"],
                  f"{context} {endpoint} denies unapproved checkout before provider contact")

    # Verify Stripe webhook rejects mismatched livemode (test event -> prod, live event -> staging)
    # without relying on invented whsec_live_/whsec_test_ secret prefixes
    wh_test_in_prod = run_jsc_function_test("netlify/functions/stripe-webhook.js", {
        "httpMethod": "POST",
        "headers": {"stripe-signature": "t=1,v1=validmock"},
        "body": json.dumps({"id": "evt_test_1", "type": "checkout.session.completed", "livemode": False, "data": {"object": {"metadata": {"order_number": "LISA-1"}}}})
    }, {
        "CONTEXT": "production",
        "BRANCH": "main",
        "LN_DEPLOY_ENV": "production",
        "STRIPE_SECRET_KEY": "sk_live_FAKEKEY",
        "STRIPE_WEBHOOK_SECRET": "whsec_endpoint_secret_alpha",
        "SUPABASE_URL": "https://prodproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    wh_live_in_stg = run_jsc_function_test("netlify/functions/stripe-webhook.js", {
        "httpMethod": "POST",
        "headers": {"stripe-signature": "t=1,v1=validmock"},
        "body": json.dumps({"id": "evt_live_1", "type": "checkout.session.completed", "livemode": True, "data": {"object": {"metadata": {"order_number": "TEST-1"}}}})
    }, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_SECRET_KEY": "sk_test_FAKEKEY",
        "STRIPE_WEBHOOK_SECRET": "whsec_endpoint_secret_beta",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    wh_test_in_stg = run_jsc_function_test("netlify/functions/stripe-webhook.js", {
        "httpMethod": "POST",
        "headers": {"stripe-signature": "t=1,v1=validmock"},
        "body": json.dumps({"id": "evt_test_2", "type": "checkout.session.completed", "livemode": False, "data": {"object": {"metadata": {"order_number": "TEST-2"}}}})
    }, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_SECRET_KEY": "sk_test_FAKEKEY",
        "STRIPE_WEBHOOK_SECRET": "whsec_endpoint_secret_beta",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    # Supabase should NOT be initialized when livemode check fails!
    supa_inits_mismatch = [c for c in wh_test_in_prod["externalCalls"] + wh_live_in_stg["externalCalls"] if c["kind"] == "supabase_init"]
    check(wh_test_in_prod["response"]["statusCode"] == 400
          and wh_live_in_stg["response"]["statusCode"] == 400
          and len(supa_inits_mismatch) == 0
          and wh_test_in_stg["response"]["statusCode"] == 200,
          "Stripe webhook verifies livemode vs context (rejects livemode mismatch before DB writes; accepts endpoint secret without prefix assumptions)")

    # Verify PayPal webhook SSRF & spoofed cert_url protections in real JSC runtime
    ssrf_bad_certs = [
        ("http://api.sandbox.paypal.com/v1/notifications/certs/CERT-1", "non-HTTPS"),
        ("https://api.sandbox.paypal.com@evil.com/v1/notifications/certs/CERT-1", "userinfo spoof"),
        ("https://api.sandbox.paypal.com.evil.com/v1/notifications/certs/CERT-1", "suffix spoof"),
        ("https://untrusted.paypal.com/v1/notifications/certs/CERT-1", "untrusted subdomain"),
        ("https://api.sandbox.paypal.com:8443/v1/notifications/certs/CERT-1", "unexpected port"),
        ("https://api.paypal.com/v1/notifications/certs/CERT-1", "cross-env prod host in staging"),
        ("https://api.sandbox.paypal.com/v1/notifications/certs/../../internal", "path traversal"),
    ]
    ssrf_blocked_all = True
    for bad_cert, desc in ssrf_bad_certs:
        r_ssrf = run_jsc_function_test("netlify/functions/paypal-webhook.js", {
            "httpMethod": "POST",
            "headers": {
                "paypal-transmission-id": "tid",
                "paypal-transmission-time": "2026-11-27T00:00:00Z",
                "paypal-cert-url": bad_cert,
                "paypal-auth-algo": "SHA256withRSA",
                "paypal-transmission-sig": "sig"
            },
            "body": json.dumps({"id": "WH-SSRF", "event_type": "PAYMENT.CAPTURE.COMPLETED"})
        }, {
            "CONTEXT": "branch-deploy",
            "BRANCH": "staging",
            "LN_DEPLOY_ENV": "staging",
            "PAYPAL_ENVIRONMENT": "sandbox",
            "PAYPAL_CLIENT_ID": "sb_id",
            "PAYPAL_CLIENT_SECRET": "sb_sec",
            "PAYPAL_WEBHOOK_ID": "WH_ID_1",
            "SUPABASE_URL": "https://stagingproj123.supabase.co",
            "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
        })
        if r_ssrf["response"]["statusCode"] != 400 or len(r_ssrf["externalCalls"]) != 0:
            ssrf_blocked_all = False
    pp_src = open(os.path.join(ROOT, "netlify/functions/paypal-webhook.js"), "r", encoding="utf-8").read()
    check(ssrf_blocked_all and "redirect: 'manual'" in pp_src,
          "PayPal webhook blocks non-HTTPS, userinfo/suffix spoofs, bad subdomains, ports, path traversal, cross-env certs & redirects")

    # Verify PayPal webhook rejects missing transmission headers & live href links in staging
    pp_missing_hdrs = run_jsc_function_test("netlify/functions/paypal-webhook.js", {
        "httpMethod": "POST",
        "headers": {},
        "body": json.dumps({"id": "WH-1", "event_type": "PAYMENT.CAPTURE.COMPLETED"})
    }, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "PAYPAL_ENVIRONMENT": "sandbox",
        "PAYPAL_CLIENT_ID": "sb_id",
        "PAYPAL_CLIENT_SECRET": "sb_sec",
        "PAYPAL_WEBHOOK_ID": "WH_ID_1",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    pp_live_href_in_stg = run_jsc_function_test("netlify/functions/paypal-webhook.js", {
        "httpMethod": "POST",
        "headers": {
            "paypal-transmission-id": "tid",
            "paypal-transmission-time": "2026-11-27T00:00:00Z",
            "paypal-cert-url": "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-SANDBOX-1",
            "paypal-auth-algo": "SHA256withRSA",
            "paypal-transmission-sig": "sig"
        },
        "body": json.dumps({
            "id": "WH-2",
            "event_type": "PAYMENT.CAPTURE.COMPLETED",
            "links": [{"href": "https://api-m.paypal.com/v1/notifications/webhooks-events/WH-2"}]
        })
    }, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "PAYPAL_ENVIRONMENT": "sandbox",
        "PAYPAL_CLIENT_ID": "sb_id",
        "PAYPAL_CLIENT_SECRET": "sb_sec",
        "PAYPAL_WEBHOOK_ID": "WH_ID_1",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    check(pp_missing_hdrs["response"]["statusCode"] == 400
          and pp_live_href_in_stg["response"]["statusCode"] == 400
          and len(pp_missing_hdrs["externalCalls"]) == 0
          and len(pp_live_href_in_stg["externalCalls"]) == 0,
          "PayPal webhook rejects missing transmission headers & live links in staging before external calls")

    # Verify send-transactional-email rejects unauthenticated caller with 401
    res_email_unauth = run_jsc_function_test("netlify/functions/send-transactional-email.js", {"httpMethod": "POST", "headers": {}, "body": "{}"}, {
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
        "RESEND_API_KEY": "resend_staging_api_credential_placeholder",
    })
    check(res_email_unauth["response"]["statusCode"] == 401,
          "Transactional email worker rejects unauthenticated HTTP callers (401 Unauthorized) without inventing key prefixes")

    # Verify Phase 14 runbook and SQL/PostgREST verification artifacts exist cleanly
    check(os.path.isfile(os.path.join(ROOT, "SUPABASE_STAGING_MIGRATION_RUNBOOK.md"))
          and os.path.isfile(os.path.join(ROOT, "scripts/verify_postgres_phase14.sql"))
          and os.path.isfile(os.path.join(ROOT, "scripts/verify_postgrest_rls.py")),
          "Phase 14 Supabase migration runbook, PostgreSQL SQL test script, and PostgREST HTTP verifier exist")

    # ------------------------------------------------------------------
    # PART C: CONTROLLED BUILD, ALLOWLIST, PUBLIC CONFIG & SEO (Items 14 - 17)
    # ------------------------------------------------------------------
    # First prove build fails closed when context missing or mismatched
    b_missing = run_build_with_env({})
    b_mismatch = run_build_with_env({
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_PUBLISHABLE_KEY": "pk_live_SHOULDFAIL",
    })
    check(b_missing.returncode != 0 and b_mismatch.returncode != 0,
          "Build script scripts/build-site.py fails closed on missing context or pk_live_ in staging")

    # Run Staging Build
    b_stg = run_build_with_env({
        "CONTEXT": "branch-deploy",
        "BRANCH": "staging",
        "LN_DEPLOY_ENV": "staging",
        "DEPLOY_PRIME_URL": "https://staging--lisanicoleny.netlify.app",
        "STRIPE_PUBLISHABLE_KEY": "pk_test_STAGING_ONLY",
        "PAYPAL_CLIENT_ID": "sb_paypal_client_staging",
        "PAYPAL_ENVIRONMENT": "sandbox",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_ANON_KEY": "anon_staging_only",
        "PROD_SUPABASE_PROJECT_REF": "prodref999",
    })
    check(b_stg.returncode == 0, f"Staging dist/ build succeeded ({b_stg.stderr.strip()})")

    # [Test 14] Private keys do not appear in browser-delivered files (source OR built dist/)
    dist_pub_cfg_path = os.path.join(ROOT, "dist/assets/js/public-config.js")
    pub_cfg_text = open(dist_pub_cfg_path, "r", encoding="utf-8").read() if os.path.exists(dist_pub_cfg_path) else ""
    secret_hits = []
    scan_files = glob.glob(os.path.join(ROOT, "*.html")) + glob.glob(os.path.join(ROOT, "assets/js/*.js")) + glob.glob(os.path.join(ROOT, "admin/assets/js/*.js"))
    for root_dir, _, files in os.walk(os.path.join(ROOT, "dist")):
        for f in files:
            if f.endswith((".html", ".js", ".css")):
                scan_files.append(os.path.join(root_dir, f))
    forbidden_client_markers = [
        "EMAILJS_PRIVATE_KEY",
        "PAYPAL_SECRET_KEY",
        "PAYPAL_CLIENT_SECRET",
        "STRIPE_SECRET_KEY",
        "STRIPE_WEBHOOK_SECRET",
        "SUPABASE_SERVICE_ROLE_KEY",
        "RESEND_API_KEY",
        "ASvWRFZXXJ8Pxwy",
        "sk_live_",
        "sk_test_",
        "whsec_",
    ]
    for sf in scan_files:
        txt = open(sf, "r", encoding="utf-8", errors="ignore").read()
        for pat in forbidden_client_markers:
            # Allow security comments ONLY without actual assignment (`= "`)
            if pat in ("ASvWRFZXXJ8Pxwy", "sk_live_", "sk_test_", "whsec_"):
                if pat in txt:
                    secret_hits.append(f"{os.path.basename(sf)}:{pat}")
            elif re.search(rf"{pat}\s*[:=]\s*['\"]", txt):
                secret_hits.append(f"{os.path.basename(sf)}:{pat}")
    check(len(secret_hits) == 0 and "pk_test_STAGING_ONLY" in pub_cfg_text and "sb_paypal_client_staging" in pub_cfg_text,
          f"[T14] Zero private secrets in browser-delivered source or dist/ files ({secret_hits})")

    # [Test 15] Internal SQL migrations, tests, reports, & Netlify source NOT in dist/
    dist_root_items = set(os.listdir(os.path.join(ROOT, "dist")))
    forbidden_public = {
        "supabase", "netlify", "netlify.toml", "scripts", "package.json",
        "test_commerce_security.py", "test_seo.py", "col.html", "presentation.html", ".htaccess"
    }
    leaked_md = [x for x in dist_root_items if x.endswith(".md") or x.endswith(".sql") or x.endswith(".py")]
    check(len(dist_root_items.intersection(forbidden_public)) == 0 and len(leaked_md) == 0
          and os.path.isfile(os.path.join(ROOT, "dist/index.html"))
          and os.path.isfile(os.path.join(ROOT, "dist/shop.html"))
          and os.path.isfile(os.path.join(ROOT, "dist/admin/index.html")),
          "[T15] Controlled dist/ excludes supabase/, migrations, tests, reports, and Netlify functions while preserving storefront & admin")

    # [Test 16] Staging pages carry noindex protection, no sitemap, no canonical claims, & Disallow robots
    stg_headers = open(os.path.join(ROOT, "dist/_headers"), "r", encoding="utf-8").read()
    stg_robots = open(os.path.join(ROOT, "dist/robots.txt"), "r", encoding="utf-8").read()
    stg_shop_html = open(os.path.join(ROOT, "dist/shop.html"), "r", encoding="utf-8").read()
    stg_index_html = open(os.path.join(ROOT, "dist/index.html"), "r", encoding="utf-8").read()
    check("X-Robots-Tag: noindex, nofollow, noarchive" in stg_headers
          and "Disallow: /" in stg_robots
          and not os.path.exists(os.path.join(ROOT, "dist/sitemap.xml"))
          and '<meta name="robots" content="noindex, nofollow, noarchive">' in stg_shop_html
          and 'rel="canonical"' not in stg_shop_html
          and 'rel="canonical"' not in stg_index_html,
          "[T16] Staging build carries full X-Robots-Tag, Disallow robots.txt, no sitemap, noindex meta, & stripped canonicals")

    # Verify baked build-context.json works in Netlify Lambda runtime WITHOUT process.env.CONTEXT/BRANCH
    lambda_stg_mismatch = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_SECRET_KEY": "sk_live_LEAKED_PROD_KEY",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    lambda_stg_ok = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "LN_SANDBOX_CHECKOUT_FIXTURE": "enabled",
        "LN_DEPLOY_ENV": "staging",
        "STRIPE_SECRET_KEY": "sk_test_STAGING_KEY",
        "SUPABASE_URL": "https://stagingproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    lambda_stg_ok_body = json.loads(lambda_stg_ok["response"]["body"])
    check(lambda_stg_mismatch["response"]["statusCode"] == 400
          and len(lambda_stg_mismatch["externalCalls"]) == 0
          and lambda_stg_ok["response"]["statusCode"] == 200
          and lambda_stg_ok_body.get("resolvedEnv") == "staging",
          "Baked staging build-context.json enforces boundary in Lambda runtime without process.env.CONTEXT/BRANCH")

    # [Test 17] Production build preserves consistent approved hostname https://www.lisanicoleny.com
    b_prod = run_build_with_env({
        "CONTEXT": "production",
        "BRANCH": "main",
        "LN_DEPLOY_ENV": "production",
        "STRIPE_PUBLISHABLE_KEY": "pk_live_PROD_PUB_ONLY",
        "PAYPAL_CLIENT_ID": "prod_paypal_client_id",
        "PAYPAL_ENVIRONMENT": "production",
        "SUPABASE_URL": "https://prodproj123.supabase.co",
        "SUPABASE_ANON_KEY": "anon_prod_only",
    })
    check(b_prod.returncode == 0, f"Production dist/ build succeeded ({b_prod.stderr.strip()})")
    prod_sitemap = open(os.path.join(ROOT, "dist/sitemap.xml"), "r", encoding="utf-8").read()
    prod_index = open(os.path.join(ROOT, "dist/index.html"), "r", encoding="utf-8").read()
    prod_shop = open(os.path.join(ROOT, "dist/shop.html"), "r", encoding="utf-8").read()
    netlify_toml = open(os.path.join(ROOT, "netlify.toml"), "r", encoding="utf-8").read()
    non_www_locs = [u for u in re.findall(r"<loc>(.*?)</loc>", prod_sitemap) if not u.startswith("https://www.lisanicoleny.com")]
    check(len(non_www_locs) == 0
          and '<link rel="canonical" href="https://www.lisanicoleny.com/">' in prod_index
          and '<link rel="canonical" href="https://www.lisanicoleny.com/shop.html">' in prod_shop
          and 'from = "https://lisanicoleny.com/*"' in netlify_toml
          and 'to = "https://www.lisanicoleny.com/:splat"' in netlify_toml,
          "[T17] Production canonicals, sitemap.xml, and apex-to-www 301 redirect agree on https://www.lisanicoleny.com")

    # Verify baked production build-context.json rejects sk_test_ in Lambda runtime without process.env.CONTEXT/BRANCH
    lambda_prod_reject = run_jsc_function_test("netlify/functions/create-stripe-checkout.js", stripe_event, {
        "LN_DEPLOY_ENV": "production",
        "STRIPE_SECRET_KEY": "sk_test_TEST_IN_PROD",
        "SUPABASE_URL": "https://prodproj123.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "srv_fake",
    })
    check(lambda_prod_reject["response"]["statusCode"] == 400 and len(lambda_prod_reject["externalCalls"]) == 0,
          "Baked production build-context.json rejects test Stripe credentials in Lambda runtime")

    # Clean up generated dist/ and build-context.json so Git workspace stays clean
    cleanup_build_artifacts()

    for p in passes:
        print(p)
    for e in errors:
        print(e)

    print("======================================================================")
    print(f"RESULTS: {len(passes)} PASSED, {len(errors)} FAILED")
    print("======================================================================")

    if errors:
        sys.exit(1)


if __name__ == "__main__":
    test_suite()
