# Aassay Biz public SEO rollout

The preferred origin is https://aassaybiz.com. Google previously selected https://www.aassaybiz.com/. All eight sitemap URLs have been submitted for crawling. Google makes the final indexing and canonical decisions.

## Deploy

1. Run `npm run build` from this repo with the normal production environment. Verify dist contains index.html and eight search-*.html files. Keep all nine HTML files and assets together in every release. The test output under node_modules is not a release.
2. Back up the current dist and the active Nginx virtual host files. Inspect the active configuration locally with `sudo nginx -T`. Confirm the document root is /var/www/aassaybiz/dist, both HTTPS hostnames have working TLS, and there are no conflicting exact locations or redirect rules. Adjust the snippet root if needed.
3. Publish the complete dist using the usual production process. Copy aassay-public-seo.conf outside the web root to /etc/nginx/snippets/aassay-public-seo.conf. Include it once inside the HTTPS server block serving both hostnames, or once per matching HTTPS block if separate. Do not put it at http scope or in an API-only server. Preserve existing HTTP-to-HTTPS handling and remove conflicting redirects to www for these public routes.

~~~nginx
include /etc/nginx/snippets/aassay-public-seo.conf;
~~~

4. Run `sudo nginx -t && sudo systemctl reload nginx`. If the test fails, restore the backup before retrying. Do not reload an invalid config.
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

- Check mobile Core Web Vitals after sufficient field data is available. Compare LCP, CLS and INP against the pre-release period. This release removes the signature font stylesheet from the eight public routes.
- Review Search Console queries and clicks for pricing and demo pages after recrawl. Validate the homepage WebSite and Organization markup on the deployed page.
- Plan a GST billing product page using verified plan limits, a current product screenshot and a worked example. Do not publish unverified limits or real customer data.
- Check completed demo events separately from page views before reporting conversions. This release does not change tracking consent or add conversion events.
