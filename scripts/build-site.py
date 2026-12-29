#!/usr/bin/env python3
"""
Controlled Public Build & Deployment Pipeline — Lisa Nicole Commerce System
Builds the strict public deployment directory (`dist/`) from the repository root,
excludes private backend/SQL/test/report assets, injects context-verified browser
public identifiers (`assets/js/public-config.js`), persists build-time Netlify
context metadata for serverless functions (`netlify/functions/_shared/build-context.json`),
and enforces non-production indexing & canonical protection.
"""

import json
import os
import re
import shutil
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from urllib.parse import urlparse

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DIST_DIR = os.path.join(ROOT_DIR, "dist")
BUILD_CONTEXT_PATH = os.path.join(ROOT_DIR, "netlify", "functions", "_shared", "build-context.json")

# Strict deployment allowlist for public static HTML entrypoints
ALLOWLIST_HTML_FILES = [
    "index.html",
    "index-03.html",
    "about.html",
    "about-01.html",
    "about-03.html",
    "team.html",
    "single-team.html",
    "service.html",
    "service-eyelash-extensions.html",
    "service-firming-facial.html",
    "service-gel-pedicure.html",
    "service-makeup-consultation.html",
    "service-makeup-tutorial.html",
    "service-natural-manicure.html",
    "service-skincare-analysis.html",
    "service-soft-glam.html",
    "service-virtual-consultation.html",
    "single-service.html",
    "location-wantagh.html",
    "location-long-island.html",
    "location-nyc.html",
    "location-queens-brooklyn.html",
    "shop.html",
    "portfolio-01.html",
    "portfolio-02.html",
    "portfolio-03.html",
    "single-portfolio.html",
    "blog.html",
    "single-blog.html",
    "blog-healthy-nails-and-skin-guide-2026.html",
    "blog-benefits-of-hydro-facial-glowing-skin.html",
    "blog-anti-aging-secrets-youthful-skin.html",
    "blog-soft-glam-vs-full-glam-makeup-style.html",
    "blog-essential-skincare-prep-wedding-makeup.html",
    "blog-maintain-eyelash-extensions-refill-tips.html",
    "blog-gel-manicures-vs-natural-nail-restoration.html",
    "blog-esthetician-secrets-winter-skin-hydration.html",
    "blog-virtual-makeup-consultation-preparation.html",
    "pricing.html",
    "faq.html",
    "contact.html",
    "privacy-policy.html",
    "terms-and-conditions.html",
    "404.html",
    "error-404.html",
]

ALLOWLIST_DIRS = [
    "assets",
    "admin",
]

# Explicit exclusion verification patterns (must NEVER enter dist/)
FORBIDDEN_DIST_PATHS = [
    "supabase",
    "netlify",
    "netlify.toml",
    "scripts",
    "package.json",
    "package-lock.json",
    "test_commerce_security.py",
    "test_seo.py",
    "col.html",
    "presentation.html",
    ".htaccess",
    ".git",
]

# Patterns that must NEVER exist inside any browser-delivered file in dist/
FORBIDDEN_SECRET_PATTERNS = [
    r"sk_live_[0-9a-zA-Z]+",
    r"sk_test_[0-9a-zA-Z]+",
    r"whsec_[0-9a-zA-Z]+",
    r"\bre_[0-9a-zA-Z_]{16,}",
    r"EMAILJS_PRIVATE_KEY\s*[:=]\s*['\"][^'\"]+['\"]",
    r"PAYPAL_SECRET_KEY\s*[:=]\s*['\"][^'\"]+['\"]",
    r"PAYPAL_CLIENT_SECRET\s*[:=]\s*['\"][^'\"]+['\"]",
    r"SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['\"][^'\"]+['\"]",
]


def extract_supabase_ref(url_or_ref):
    if not url_or_ref:
        return None
    v = url_or_ref.strip()
    if v.startswith("https://"):
        host = v[8:].split("/")[0].split(":")[0]
        if host.endswith(".supabase.co"):
            return host.split(".")[0].lower()
        return None
    return v.lower() if v else None


def resolve_and_validate_build_context():
    context = os.environ.get("CONTEXT", "").strip()
    branch = os.environ.get("BRANCH", "").strip()
    declared_env = os.environ.get("LN_DEPLOY_ENV", "").strip()

    if context not in ("production", "branch-deploy", "deploy-preview"):
        raise RuntimeError(
            f"Fail-closed build error: Invalid or missing Netlify CONTEXT ('{context}')."
        )
    if not branch:
        raise RuntimeError("Fail-closed build error: Missing Netlify BRANCH.")

    manual_public_release = os.environ.get("LN_MANUAL_PUBLIC_RELEASE") == "1"
    if manual_public_release and (context != "production" or branch != "master" or declared_env != "production"):
        raise RuntimeError("Manual public release requires production context, master and LN_DEPLOY_ENV=production.")

    if context == "production":
        if branch != "main" and not manual_public_release:
            raise RuntimeError(
                f"Fail-closed build error: Production CONTEXT cannot build branch '{branch}'."
            )
        if declared_env and declared_env != "production":
            raise RuntimeError(
                f"Fail-closed build error: LN_DEPLOY_ENV='{declared_env}' conflicts with production context."
            )
        resolved_env = "production"
    elif context == "deploy-preview":
        if branch == "main":
            raise RuntimeError("Fail-closed build error: deploy-preview cannot target main.")
        if declared_env == "production":
            raise RuntimeError("Fail-closed build error: deploy-preview cannot use LN_DEPLOY_ENV=production.")
        resolved_env = "deploy-preview"
    elif context == "branch-deploy":
        if branch == "main" or declared_env == "production":
            raise RuntimeError(
                f"Fail-closed build error: branch-deploy ('{branch}') cannot use production mode."
            )
        resolved_env = "staging" if branch == "staging" else "branch-deploy"

    is_production = resolved_env == "production"

    # Cross-check payment public & build env variables
    stripe_pub = os.environ.get("STRIPE_PUBLISHABLE_KEY", "").strip()
    stripe_sec = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    paypal_env = os.environ.get("PAYPAL_ENVIRONMENT", "").strip()
    paypal_client_id = os.environ.get("PAYPAL_CLIENT_ID", "").strip()
    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    supabase_anon = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    prod_supa_ref = extract_supabase_ref(
        os.environ.get("PROD_SUPABASE_PROJECT_REF") or os.environ.get("PROD_SUPABASE_URL") or ""
    )
    staging_supa_ref = extract_supabase_ref(
        os.environ.get("STAGING_SUPABASE_PROJECT_REF") or os.environ.get("STAGING_SUPABASE_URL") or ""
    )
    current_supa_ref = extract_supabase_ref(supabase_url)

    if is_production:
        if stripe_pub.startswith("pk_test_"):
            raise RuntimeError("Build blocked: Stripe test publishable key configured in production.")
        if stripe_sec.startswith("sk_test_"):
            raise RuntimeError("Build blocked: Stripe test secret key configured in production.")
        if paypal_env and paypal_env != "production":
            raise RuntimeError(f"Build blocked: PAYPAL_ENVIRONMENT='{paypal_env}' invalid in production.")
        if staging_supa_ref and current_supa_ref and current_supa_ref == staging_supa_ref:
            raise RuntimeError("Build blocked: Production build points to staging Supabase project.")
    else:
        if stripe_pub.startswith("pk_live_"):
            raise RuntimeError(f"Build blocked: Live Stripe publishable key detected in {resolved_env}!")
        if stripe_sec.startswith("sk_live_"):
            raise RuntimeError(f"Build blocked: Live Stripe secret key detected in {resolved_env}!")
        if paypal_env == "production":
            raise RuntimeError(f"Build blocked: PAYPAL_ENVIRONMENT=production detected in {resolved_env}!")
        if prod_supa_ref and current_supa_ref and current_supa_ref == prod_supa_ref:
            raise RuntimeError(
                f"Build blocked: Non-production build ({resolved_env}) points to production Supabase project!"
            )

    deploy_url = (
        "https://www.lisanicoleny.com"
        if is_production
        else (os.environ.get("DEPLOY_PRIME_URL") or os.environ.get("URL") or "").strip()
    )

    return {
        "context": context,
        "branch": branch,
        "resolved_env": resolved_env,
        "is_production": is_production,
        "manual_public_release": manual_public_release,
        "deploy_url": deploy_url,
        "stripe_publishable_key": stripe_pub or None,
        "paypal_client_id": paypal_client_id or None,
        "paypal_environment": paypal_env or ("production" if is_production else "sandbox"),
        "supabase_url": supabase_url or None,
        "supabase_anon_key": supabase_anon or None,
        "prod_supabase_ref": prod_supa_ref,
        "staging_supabase_ref": staging_supa_ref,
    }


def harden_html_for_staging(html_text):
    """Strip production canonical links and add noindex/nofollow on non-production builds."""
    # Remove any <link rel="canonical" ...>
    cleaned = re.sub(
        r'<link\b[^>]*rel=["\']canonical["\'][^>]*>\s*',
        "",
        html_text,
        flags=re.IGNORECASE,
    )
    # Remove existing robots meta before inserting authoritative staging directive
    cleaned = re.sub(
        r'<meta\b[^>]*name=["\']robots["\'][^>]*>\s*',
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    noindex_tag = '<meta name="robots" content="noindex, nofollow, noarchive">\n  '
    if "<head>" in cleaned:
        cleaned = cleaned.replace("<head>", "<head>\n  " + noindex_tag.strip(), 1)
    elif "<head " in cleaned:
        cleaned = re.sub(r"(<head\b[^>]*>)", r"\1\n  " + noindex_tag.strip(), cleaned, count=1, flags=re.I)
    else:
        cleaned = noindex_tag + cleaned
    return cleaned


def build():
    cfg = resolve_and_validate_build_context()
    is_prod = cfg["is_production"]

    # 1. Clean dist/ directory
    if os.path.exists(DIST_DIR):
        shutil.rmtree(DIST_DIR)
    os.makedirs(DIST_DIR, exist_ok=True)

    # 2. Copy explicitly allowlisted HTML pages
    for fname in ALLOWLIST_HTML_FILES:
        src = os.path.join(ROOT_DIR, fname)
        if not os.path.isfile(src):
            raise RuntimeError(f"Allowlisted HTML file missing: {fname}")
        dst = os.path.join(DIST_DIR, fname)
        if cfg["manual_public_release"]:
            with open(src, "rb") as file:
                content = file.read()
            content = re.sub(
                rb""" ?<a\b[^>]*href=["'](?:\./)?admin/index\.html["'][^>]*>[^<]*</a>""",
                b"",
                content,
                flags=re.I,
            )
            with open(dst, "wb") as file:
                file.write(content)
        elif is_prod:
            shutil.copy2(src, dst)
        else:
            with open(src, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            with open(dst, "w", encoding="utf-8") as f:
                f.write(harden_html_for_staging(content))

    # 3. Copy allowlisted asset & admin directories (skipping unnecessary non-asset files)
    for dname in ALLOWLIST_DIRS:
        if cfg["manual_public_release"] and dname == "admin":
            continue
        src_dir = os.path.join(ROOT_DIR, dname)
        dst_dir = os.path.join(DIST_DIR, dname)
        shutil.copytree(src_dir, dst_dir)

    if not is_prod:
        admin_index = os.path.join(DIST_DIR, "admin", "index.html")
        if os.path.isfile(admin_index):
            with open(admin_index, "r", encoding="utf-8") as f:
                c = f.read()
            with open(admin_index, "w", encoding="utf-8") as f:
                f.write(harden_html_for_staging(c))

    # 4. Generate context-specific public-config.js (BROWSER-SAFE IDENTIFIERS ONLY)
    public_config = {
        "deployContext": cfg["context"],
        "branch": cfg["branch"],
        "resolvedEnv": cfg["resolved_env"],
        "isStaging": not is_prod,
        "stripePublishableKey": None if cfg["manual_public_release"] else cfg["stripe_publishable_key"],
        "paypalClientId": None if cfg["manual_public_release"] else cfg["paypal_client_id"],
        "paypalEnvironment": cfg["paypal_environment"],
        "supabaseUrl": None if cfg["manual_public_release"] else cfg["supabase_url"],
        "supabaseAnonKey": None if cfg["manual_public_release"] else cfg["supabase_anon_key"],
        "sandboxCheckoutEnabled": (
            cfg["resolved_env"] == "staging"
            and bool(cfg["staging_supabase_ref"])
            and extract_supabase_ref(cfg["supabase_url"] or "") == cfg["staging_supabase_ref"]
            and cfg["paypal_environment"] == "sandbox"
            and bool(cfg["paypal_client_id"])
            and os.environ.get("LN_SANDBOX_CHECKOUT_FIXTURE") == "enabled"
            and os.environ.get("LN_STAGING_CATALOG_ENABLED") == "true"
        ),
        "catalogEnabled": cfg["resolved_env"] == "staging" and os.environ.get("LN_STAGING_CATALOG_ENABLED") == "true",
    }
    pub_cfg_js = (
        "/**\n"
        " * Generated at Netlify build time by scripts/build-site.py.\n"
        " * Contains ONLY context-scoped browser-safe public identifiers.\n"
        " */\n"
        f"window.LN_PUBLIC_CONFIG = Object.freeze({json.dumps(public_config, indent=2)});\n"
    )
    pub_cfg_path = os.path.join(DIST_DIR, "assets", "js", "public-config.js")
    with open(pub_cfg_path, "w", encoding="utf-8") as f:
        f.write(pub_cfg_js)

    # 5. Robots, Sitemap, & Headers isolation per deploy context
    if is_prod:
        # Catch missing targets in the actual deploy output, including clean
        # aliases whose canonical content is stored as a flat HTML document.
        sitemap = ET.parse(os.path.join(ROOT_DIR, "sitemap.xml"))
        for location in sitemap.findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc"):
            path = urlparse(location.text or "").path.strip("/")
            candidates = [path, path + ".html", os.path.join(path, "index.html")]
            if not any(os.path.isfile(os.path.join(DIST_DIR, candidate)) for candidate in candidates):
                raise RuntimeError(f"Published sitemap route has no built page: /{path}")
        shutil.copy2(os.path.join(ROOT_DIR, "robots.txt"), os.path.join(DIST_DIR, "robots.txt"))
        shutil.copy2(os.path.join(ROOT_DIR, "sitemap.xml"), os.path.join(DIST_DIR, "sitemap.xml"))
        shutil.copy2(os.path.join(ROOT_DIR, "_headers"), os.path.join(DIST_DIR, "_headers"))
    else:
        # Non-production: Block crawling via robots.txt, exclude sitemap.xml, and emit global X-Robots-Tag
        with open(os.path.join(DIST_DIR, "robots.txt"), "w", encoding="utf-8") as f:
            f.write("User-agent: *\nDisallow: /\n")

        basic_auth = os.environ.get("STAGING_BASIC_AUTH", "").strip()
        auth_header_line = f"  Basic-Auth: {basic_auth}\n" if basic_auth else ""
        staging_headers = (
            "/*\n"
            "  X-Robots-Tag: noindex, nofollow, noarchive\n"
            "  X-Frame-Options: SAMEORIGIN\n"
            "  X-Content-Type-Options: nosniff\n"
            "  Referrer-Policy: strict-origin-when-cross-origin\n"
            "  Cache-Control: no-store, no-cache, must-revalidate\n"
            f"{auth_header_line}\n"
            "/admin/*\n"
            "  X-Robots-Tag: noindex, nofollow, noarchive\n"
            "  Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate\n"
        )
        with open(os.path.join(DIST_DIR, "_headers"), "w", encoding="utf-8") as f:
            f.write(staging_headers)

    # 6. Write build-time context manifest for Netlify Functions runtime cross-checking
    os.makedirs(os.path.dirname(BUILD_CONTEXT_PATH), exist_ok=True)
    build_meta = {
        "built": True,
        "context": cfg["context"],
        "branch": cfg["branch"],
        "resolvedEnv": cfg["resolved_env"],
        "isProduction": is_prod,
        "manualPublicRelease": cfg["manual_public_release"],
        "deployUrl": cfg["deploy_url"],
        "prodSupabaseRef": cfg["prod_supabase_ref"],
        "stagingSupabaseRef": cfg["staging_supabase_ref"],
        "builtAt": datetime.now(timezone.utc).isoformat(),
    }
    with open(BUILD_CONTEXT_PATH, "w", encoding="utf-8") as f:
        json.dump(build_meta, f, indent=2)

    # 7. Self-audit built dist/ output: enforce zero private implementation exposure & zero secrets
    dist_entries = set(os.listdir(DIST_DIR))
    for forbidden in FORBIDDEN_DIST_PATHS:
        if forbidden in dist_entries:
            raise RuntimeError(f"Audit failure: Forbidden path '{forbidden}' leaked into dist/!")

    for walk_root, _, files in os.walk(DIST_DIR):
        for fname in files:
            fpath = os.path.join(walk_root, fname)
            if fname.endswith((".html", ".js", ".css", ".txt", ".xml")):
                with open(fpath, "r", encoding="utf-8", errors="ignore") as f:
                    text = f.read()
                for pat in FORBIDDEN_SECRET_PATTERNS:
                    if re.search(pat, text):
                        raise RuntimeError(f"Security audit failure: Secret pattern matched in {fpath}!")

    print(
        f"[BUILD OK] Built '{DIST_DIR}' for CONTEXT={cfg['context']} BRANCH={cfg['branch']} "
        f"(resolvedEnv={cfg['resolved_env']}, files={len(ALLOWLIST_HTML_FILES)} HTML + admin + assets)"
    )


if __name__ == "__main__":
    try:
        build()
    except Exception as exc:
        print(f"[BUILD FAILED] {exc}", file=sys.stderr)
        sys.exit(1)
