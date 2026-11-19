# Google Search Console & Analytics Setup Guide: Lisa Nicole (LisaNicoleNY LLC)

**Target Property:** `https://www.lisanicoleny.com`  
**Purpose:** Actionable, step-by-step instructions for the website owner to verify domain ownership, submit XML sitemaps, request priority indexing, and monitor organic Google search traffic.  
**Audience:** Website Owner & Business Administrator  

---

## 1. Domain Ownership Verification (Recommended: DNS Method)

To verify the entire root domain (including `www`, non-`www`, `https://`, and any subdomains):

### Step 1: Open Google Search Console
1. Navigate to: [https://search.google.com/search-console/](https://search.google.com/search-console/)
2. Sign in with the official business Google account (`Lisanicolenyllc@gmail.com`).

### Step 2: Add Domain Property
1. Click **Add Property** in the top left dropdown.
2. Select **Domain** (not URL prefix).
3. Enter `lisanicoleny.com` (do not include `https://` or `www`).
4. Click **Continue**.

### Step 3: Add TXT Record to DNS Provider (GoDaddy, Namecheap, Cloudflare, etc.)
1. Google Search Console will display a TXT verification string (e.g., `google-site-verification=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX`).
2. Log in to your domain registrar or DNS management portal.
3. Add a new DNS record with the following settings:
   * **Type:** `TXT`
   * **Host / Name:** `@` (or leave blank if your provider defaults to root)
   * **Value / Content:** Paste the Google verification string exactly as provided.
   * **TTL:** `Automatic` or `300 seconds` (5 minutes).
4. Save the record.
5. Return to Google Search Console and click **Verify**. (If verification does not succeed immediately, allow 5-15 minutes for DNS propagation and click Verify again).

---

## 2. Submitting the XML Sitemap

Once domain verification is confirmed:

1. In the Google Search Console left-hand sidebar, navigate to **Indexing > Sitemaps**.
2. Under **Add a new sitemap**, enter:
   `sitemap.xml`
3. Click **Submit**.
4. Confirm that the status reports **Success** and that Google discovers all 34 canonical URLs.

---

## 3. Requesting Priority Indexing for Key Landing Pages

To accelerate discovery and indexation of high-priority commercial pages:

1. In the top search bar ("Inspect any URL in 'lisanicoleny.com'"), paste the URL of a key landing page:
   * `https://www.lisanicoleny.com/` (Homepage)
   * `https://www.lisanicoleny.com/service.html` (Services Hub)
   * `https://www.lisanicoleny.com/location-wantagh.html` (Wantagh Studio)
   * `https://www.lisanicoleny.com/service-soft-glam.html` (Soft Glam)
   * `https://www.lisanicoleny.com/service-eyelash-extensions.html` (Lash Extensions)
   * `https://www.lisanicoleny.com/shop.html` (Cosmetics Store)
2. Press **Enter**.
3. If the page is not yet indexed, click the **Request Indexing** button.
4. Googlebot will schedule an immediate crawl queue priority for that URL.

---

## 4. Monitoring Performance & Coverage Reports

Check Google Search Console weekly to track organic search health:

### 4.1 Performance Report (Search Results)
* **Total Clicks:** How many prospective clients clicked through from Google search results.
* **Total Impressions:** How often your website appeared in search results for queries.
* **Average CTR (Click-Through Rate):** Percentage of impressions that converted into visits (optimized titles and meta descriptions will drive higher CTR).
* **Average Position:** Ranking position for queries like "licensed esthetician wantagh ny" or "bridal makeup long island".

### 4.2 Page Indexing (Coverage) Report
* Verify that all 34 public URLs transition to **Indexed**.
* Confirm that `404.html` and `error-404.html` appear under "Excluded by 'noindex' tag" as intended.
* Ensure zero pages report 5xx server errors, redirect loops, or blocked resources.

---

## 5. Google Analytics 4 (GA4) Integration Guidelines

1. Create a GA4 property under `Lisanicolenyllc@gmail.com` at [https://analytics.google.com/](https://analytics.google.com/).
2. Obtain your **Measurement ID** (format: `G-XXXXXXXXXX`).
3. Add the measurement snippet asynchronously in `<head>` of production pages:
```html
<!-- Google Analytics 4 -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-XXXXXXXXXX', { 'anonymize_ip': true });
</script>
```
4. Enable Enhanced Measurement to automatically track scroll depth, external clicks, and form submissions.

