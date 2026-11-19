#!/usr/bin/env python3
"""
Automated Comprehensive SEO Regression Test Suite
for Lisa Nicole (LisaNicoleNY LLC) - https://www.lisanicoleny.com
"""

import os, sys, glob, re, json
import xml.etree.ElementTree as ET

def run_tests():
    print("=" * 70)
    print("RUNNING AUTOMATED SEO & TECHNICAL QUALITY REGRESSION SUITE")
    print("=" * 70)
    
    passed = 0
    failed = 0
    
    def report(name, condition, details=""):
        nonlocal passed, failed
        if condition:
            print(f"  [PASS] {name}")
            passed += 1
        else:
            print(f"  [FAIL] {name} - {details}")
            failed += 1

    # 1. Check robots.txt
    robots_exists = os.path.exists("robots.txt")
    report("robots.txt exists", robots_exists)
    if robots_exists:
        with open("robots.txt") as f:
            rob_content = f.read()
        report("robots.txt contains User-agent", "User-agent:" in rob_content)
        report("robots.txt allows public crawling", "Allow: /" in rob_content)
        report("robots.txt declares valid Sitemap URL", "Sitemap: https://www.lisanicoleny.com/sitemap.xml" in rob_content)
        report("robots.txt disallows 404 pages", "Disallow: /404.html" in rob_content)

    # 2. Check sitemap.xml
    sitemap_exists = os.path.exists("sitemap.xml")
    report("sitemap.xml exists", sitemap_exists)
    sitemap_urls = []
    if sitemap_exists:
        try:
            tree = ET.parse("sitemap.xml")
            root = tree.getroot()
            ns = {'ns': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
            for url in root.findall('ns:url', ns):
                loc = url.find('ns:loc', ns).text
                sitemap_urls.append(loc)
            report("sitemap.xml is valid XML syntax", True)
            report(f"sitemap.xml contains public URLs ({len(sitemap_urls)} found)", len(sitemap_urls) >= 30)
            
            # Check sitemap URLs are canonical and exist locally
            missing_sitemap_files = []
            for u in sitemap_urls:
                rel = u.replace("https://www.lisanicoleny.com/", "")
                if rel == "":
                    rel = "index.html"
                if not os.path.exists(rel):
                    missing_sitemap_files.append(rel)
            report("All sitemap.xml URLs map to existing local files", len(missing_sitemap_files) == 0, str(missing_sitemap_files))
            report("sitemap.xml excludes 404 and error routes", not any("404" in u for u in sitemap_urls))
        except Exception as e:
            report("sitemap.xml is valid XML syntax", False, str(e))

    # 3. HTML Pages Audit
    html_files = sorted([f for f in glob.glob("*.html") if f not in ("col.html", "presentation.html")])
    indexable_files = [f for f in html_files if f not in ("404.html", "error-404.html")]
    report(f"Total production public pages verified ({len(html_files)})", len(html_files) >= 30)
    
    titles = {}
    descriptions = {}
    canonicals = {}
    missing_titles = []
    missing_descs = []
    missing_canons = []
    broken_internal_links = []
    missing_alts = []
    invalid_json_ld = []
    accidental_noindex = []
    em_dashes_found = []
    emojis_found = []
    template_leakage = []

    for h in html_files:
        with open(h, "r", encoding="utf-8", errors="ignore") as f:
            c = f.read()

        # Title
        t = re.search(r'<title[^>]*>(.*?)</title>', c, re.I | re.DOTALL)
        if t and t.group(1).strip() and "WION" not in t.group(1):
            title_text = re.sub(r'\s+', ' ', t.group(1)).strip()
            titles[h] = title_text
        else:
            missing_titles.append(h)

        # Meta description
        d = re.search(r'<meta[^>]*name=[\'\"]description[\'\"][^>]*content=[\'\"]([^\'\"]*)[\'\"]', c, re.I)
        if d and d.group(1).strip():
            descriptions[h] = d.group(1).strip()
        else:
            missing_descs.append(h)

        # Canonical (for indexable pages)
        if h in indexable_files:
            canon = re.search(r'<link[^>]*rel=[\'\"]canonical[\'\"][^>]*href=[\'\"]([^\'\"]*)[\'\"]', c, re.I)
            if canon and canon.group(1).strip().startswith("https://www.lisanicoleny.com"):
                canonicals[h] = canon.group(1).strip()
            else:
                missing_canons.append(h)

        # Noindex check
        if "noindex" in c.lower() and h not in ("404.html", "error-404.html"):
            accidental_noindex.append(h)

        # Links
        links = re.findall(r'<a[^>]*href=[\'\"]([^\'\"]*)[\'\"]', c)
        for l in links:
            raw = l.strip()
            if not raw or raw.startswith(('#', 'tel:', 'mailto:', 'javascript:', 'http://', 'https://')):
                continue
            target = raw.split('?')[0].split('#')[0]
            if target and not os.path.exists(target):
                broken_internal_links.append((h, raw))

        # Images
        imgs = re.findall(r'<img[^>]*>', c)
        for img in imgs:
            if 'alt=' not in img:
                missing_alts.append((h, img))

        # JSON-LD
        json_blocks = re.findall(r'<script type=[\'\"]application/ld\+json[\'\"]>([\s\S]*?)</script>', c)
        for jb in json_blocks:
            try:
                parsed = json.loads(jb.strip())
                if "@context" not in parsed or "@type" not in parsed:
                    invalid_json_ld.append((h, "missing @context/@type"))
            except Exception as e:
                invalid_json_ld.append((h, str(e)))

        # Em dash check
        if re.search(r'—|&mdash;|&#8212;', c):
            em_dashes_found.append(h)

        # Emoji check
        if re.search(r'[\U00010000-\U0010ffff]', c):
            emojis_found.append(h)

        # Template placeholder check
        if any(k in c.lower() for k in ["favdevs", "mthemeus", "roller derby", "730 grant street"]):
            template_leakage.append(h)

    # Assertions
    report("Every indexable page has a descriptive title", len(missing_titles) == 0, str(missing_titles))
    report("Every indexable page has a meta description", len(missing_descs) == 0, str(missing_descs))
    report("Every indexable page has a valid canonical tag", len(missing_canons) == 0, str(missing_canons))
    report("No accidental noindex on public indexable pages", len(accidental_noindex) == 0, str(accidental_noindex))
    report("No broken internal links found across all pages", len(broken_internal_links) == 0, str(broken_internal_links))
    report("All images have alt attributes", len(missing_alts) == 0, str(missing_alts))
    report("All JSON-LD structured data blocks parse as valid JSON", len(invalid_json_ld) == 0, str(invalid_json_ld))
    report("Zero em dashes found across codebase", len(em_dashes_found) == 0, str(em_dashes_found))
    report("Zero emoji icons found across codebase", len(emojis_found) == 0, str(emojis_found))
    report("Zero template leakage or placeholder copy", len(template_leakage) == 0, str(template_leakage))
    
    # 4. Mandatory legal pages check
    report("privacy-policy.html exists", os.path.exists("privacy-policy.html"))
    report("terms-and-conditions.html exists", os.path.exists("terms-and-conditions.html"))
    report("404.html custom error page exists", os.path.exists("404.html"))

    # 5. Performance and Web Caching headers check
    report("_headers static caching configuration exists", os.path.exists("_headers"))
    report(".htaccess server caching configuration exists", os.path.exists(".htaccess"))

    print("=" * 70)
    print(f"TEST RESULTS: {passed} PASSED, {failed} FAILED")
    print("=" * 70)
    return failed == 0

if __name__ == "__main__":
    success = run_tests()
    sys.exit(0 if success else 1)
