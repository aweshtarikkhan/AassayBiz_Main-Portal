# Aassay Biz public SEO rollout

The preferred origin is https://aassaybiz.com. Google previously selected https://www.aassaybiz.com/. The original eight sitemap URLs have been submitted for crawling. Google makes the final indexing and canonical decisions.

## Deploy

1. Run `node seo-routes.mjs --check` with Node 22.18+ (regenerate with `node seo-routes.mjs` after route changes). Run `npm run build` from this repo with the normal production environment. Verify dist contains index.html and 8 search-*.html files. Keep all 10 HTML files and assets together in every release. The test output under node_modules is not a release.
2. Back up the current dist and the active Nginx virtual host files. Inspect the active configuration locally with `sudo nginx -T`. Confirm the document root is /var/www/aassaybiz/dist, both HTTPS hostnames have working TLS, and there are no conflicting exact locations or redirect rules. Adjust the snippet root if needed.
3. Publish the complete dist using the usual production process. Copy aassay-public-seo.conf outside the web root to /etc/nginx/snippets/aassay-public-seo.conf. Include it once inside the HTTPS server block serving both hostnames, or once per matching HTTPS block if separate. Do not put it at http scope or in an API-only server. Preserve existing HTTP-to-HTTPS handling and remove conflicting redirects to www for these public routes.

~~~nginx
include /etc/nginx/snippets/aassay-public-seo.conf;
~~~

4. Confirm app-noindex.html exists. Copy aassay-spa-fallback.conf to the same snippets directory. In the existing frontend location / only, replace the SPA try_files fallback with the following line. Keep proxy, API, auth callback, asset and verification locations intact. Check any server-specific links outside App.tsx first, including payment and password reset callbacks. If extra frontend paths exist, add explicit handling before enabling the strict 404 fallback. Never overwrite the entire virtual host.

~~~nginx
include /etc/nginx/snippets/aassay-spa-fallback.conf;
~~~

Test refresh on login, CRM, settings, a known invoice edit URL and the portal in staging. Confirm a nonexistent path returns HTTP 404, /login returns noindex and /pricing has its own canonical. Back up both snippets and roll both back together if any route fails.

Run `sudo nginx -t && sudo systemctl reload nginx`. If the test fails, restore the backup before retrying. Do not reload an invalid config.
5. Check the following from a terminal. Expect a single 301 to the matching HTTPS non-www route with query preserved, followed by 200. Inspect the title and canonical in the raw HTML. Confirm login, dashboard, APIs, demo booking and assets still work.

~~~sh
for page in '' pricing book-demo contact partner privacy-policy terms-of-service refund-policy
do
  curl -sSIL --max-redirs 3 "https://www.aassaybiz.com/$page?check=1" | grep -Ei '^(HTTP/|location:)'
  curl -fsS "https://aassaybiz.com/$page" | grep -E '<title>|rel="canonical"'
done
~~~

6. In Search Console, inspect the homepage using Test Live URL. Check rendered HTML for one canonical, then request a fresh crawl after deployment. Review the indexed Google-selected canonical after recrawl. Keep the GTM snippet for ownership.
7. To roll back, restore the previous Nginx configuration, test and reload before restoring the previous site build. Never leave the snippet enabled with an older build missing search-*.html.

## Follow-up from the original audit

- Check mobile Core Web Vitals after sufficient field data is available. Compare LCP, CLS and INP against the pre-release period. This release removes the signature font stylesheet from the 8 public routes.
- Review Search Console queries and clicks for pricing and demo pages after recrawl. Validate the homepage WebSite and Organization markup on the deployed page.
- After updating the Nginx include and deploying the new build, inspect the homepage and submit the updated sitemap. Do not publish unverified limits or real customer data.
- Check completed demo events separately from page views before reporting conversions. After analytics opt-in, successful demo saves send generate_lead. Verify receipt in GA4 before reporting conversions.
