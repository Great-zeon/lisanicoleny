#!/usr/bin/env python3
"""
Lisa Nicole Commerce Management System — Security & Commerce Validation Suite
Verifies Supabase schema integrity, hardened RLS policies, Netlify serverless functions,
credential remediation, and admin dashboard routing.
"""

import os
import re
import sys

def test_suite():
    errors = []
    passes = []

    def check(condition, message):
        if condition:
            passes.append(f"  [PASS] {message}")
        else:
            errors.append(f"  [FAIL] {message}")

    print("======================================================================")
    print("RUNNING COMMERCE & SECURITY ARCHITECTURE VALIDATION SUITE")
    print("======================================================================")

    # 1. SQL Schema & Hardened RLS Checks
    schema_path = "supabase/migrations/20261127000001_initial_commerce_schema.sql"
    check(os.path.isfile(schema_path), "Initial commerce SQL migration exists")
    
    if os.path.isfile(schema_path):
        schema_content = open(schema_path).read()
        
        # Check required tables
        required_tables = [
            "profiles", "categories", "products", "product_images", "product_variants",
            "inventory", "inventory_reservations", "inventory_movements", "customers",
            "customer_addresses", "orders", "order_items", "order_addresses",
            "order_status_history", "payments", "payment_attempts", "payment_events",
            "refunds", "blog_posts", "blog_categories", "blog_post_categories",
            "site_settings", "notifications", "email_outbox", "audit_logs"
        ]
        for tbl in required_tables:
            check(f"CREATE TABLE IF NOT EXISTS public.{tbl}" in schema_content, f"Table '{tbl}' declared in schema")

        # Security Definer functions
        check("CREATE OR REPLACE FUNCTION auth.is_admin()" in schema_content, "auth.is_admin() Security Definer function declared")
        check("CREATE OR REPLACE FUNCTION auth.is_owner()" in schema_content, "auth.is_owner() Security Definer function declared")

        # Atomic stored procedures
        check("FUNCTION public.reserve_inventory_for_order" in schema_content, "reserve_inventory_for_order stored procedure declared")
        check("FUNCTION public.finalize_inventory_deduction" in schema_content, "finalize_inventory_deduction stored procedure declared")
        check("FUNCTION public.release_expired_reservations" in schema_content, "release_expired_reservations stored procedure declared")

        # Strict RLS Check: No blanket 'TO authenticated USING (true)' allowed!
        blanket_match = re.search(r'TO\s+authenticated\s+USING\s*\(\s*true\s*\)', schema_content)
        check(not blanket_match, "Zero blanket 'TO authenticated USING (true)' policies in schema")

    # 2. Seed Migration Checks
    seed_path = "supabase/migrations/20261127000002_seed_existing_catalog_and_blog.sql"
    check(os.path.isfile(seed_path), "Seed catalog & blog SQL migration exists")
    if os.path.isfile(seed_path):
        seed_content = open(seed_path).read()
        prod_count = len(re.findall(r"INSERT INTO public\.products", seed_content))
        blog_count = len(re.findall(r"INSERT INTO public\.blog_posts", seed_content))
        check(prod_count >= 24, f"All 24 products seeded in migration (found: {prod_count})")
        check(blog_count >= 10, f"All 10 blog posts seeded in migration (found: {blog_count})")

    # 3. Credential Remediation Checks
    cart_js_path = "assets/js/shop-cart.js"
    check(os.path.isfile(cart_js_path), "assets/js/shop-cart.js exists")
    if os.path.isfile(cart_js_path):
        cart_content = open(cart_js_path).read()
        check("PAYPAL_SECRET_KEY" not in cart_content, "PAYPAL_SECRET_KEY completely purged from frontend JS")
        check("EMAILJS_PRIVATE_KEY" not in cart_content, "EMAILJS_PRIVATE_KEY completely purged from frontend JS")
        check("/.netlify/functions/create-stripe-checkout" in cart_content, "Stripe serverless checkout endpoint integrated in frontend")
        check("/.netlify/functions/paypal-create-order" in cart_content, "PayPal serverless order endpoint integrated in frontend")

    # 4. Netlify Serverless Functions Checks
    functions = [
        "netlify/functions/create-stripe-checkout.js",
        "netlify/functions/stripe-webhook.js",
        "netlify/functions/paypal-create-order.js",
        "netlify/functions/paypal-capture-order.js",
        "netlify/functions/paypal-webhook.js",
        "netlify/functions/send-transactional-email.js"
    ]
    for fn in functions:
        check(os.path.isfile(fn), f"Serverless function '{fn}' exists")

    # 5. Admin Dashboard Integrity
    admin_html = "admin/index.html"
    check(os.path.isfile(admin_html), "Admin portal entrypoint admin/index.html exists")
    if os.path.isfile(admin_html):
        admin_content = open(admin_html).read()
        check('<meta name="robots" content="noindex, nofollow">' in admin_content, "Admin portal blocked from search indexation (noindex, nofollow)")
        check(os.path.isfile("admin/assets/css/admin.css"), "admin/assets/css/admin.css exists")
        check(os.path.isfile("admin/assets/js/admin.js"), "admin/assets/js/admin.js exists")

    # 6. Netlify Configuration & Staging Boundary Checks
    netlify_toml = "netlify.toml"
    check(os.path.isfile(netlify_toml), "netlify.toml deployment configuration exists")
    if os.path.isfile(netlify_toml):
        toml_content = open(netlify_toml).read()
        check('functions = "netlify/functions"' in toml_content, "netlify.toml declares correct functions directory")
        check('publish = "."' in toml_content, "netlify.toml declares correct publish root directory")
        check('[context.production]' in toml_content, "netlify.toml defines production context")
        check('[context.staging]' in toml_content, "netlify.toml defines staging branch context")
        check('[context.deploy-preview]' in toml_content, "netlify.toml defines deploy-preview context")
        # Ensure zero secrets in netlify.toml
        secret_patterns = ["sk_live_", "sk_test_", "whsec_", "re_"]
        has_secrets = any(p in toml_content for p in secret_patterns)
        check(not has_secrets, "Zero secret values or private keys in netlify.toml")

    # 7. Owner Provisioning Trigger Check
    if os.path.isfile(schema_path):
        check("FUNCTION public.handle_new_auth_user" in schema_content, "handle_new_auth_user automated owner provisioning hook declared")
        check("TRIGGER on_auth_user_created" in schema_content, "on_auth_user_created trigger declared in schema")

    # Print results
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
