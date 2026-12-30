import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";
import { SEO } from "@/components/shared/SEO";

import { pages } from "@/lib/public-search";
const aliases = new Map([["/contact-us", "/contact"], ["/partner-with-us", "/partner"]]);
const policies = new Set(["/privacy", "/privacy-policy", "/terms", "/terms-of-service", "/terms-conditions", "/refund", "/refund-policy", "/cancellation-refund", "/cancellation-policy"]);
const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Aassay Biz", publisher: { "@type": "Organization", name: "Aassay Biz", url: "https://aassaybiz.com/" }, url: "https://aassaybiz.com/" };

export function PublicSeo() {
  const route = useLocation().pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (policies.has(route)) return null;
  const path = aliases.get(route) ?? route;
  const page = pages.get(path);
  if (!page) {
    const privateRoute = /^\/(login|register|forgot-password|reset-password|portal|checkout|admin|demo|try|partner-login|partner-dashboard|partner-register|partner-portal)(\/|$)/.test(route);
    return <Helmet>
      <link href="https://fonts.googleapis.com/css2?family=Alex+Brush&family=Allura&family=Caveat&family=Dancing+Script&family=Great+Vibes&family=Handlee&family=Pacifico&family=Parisienne&family=Sacramento&family=Satisfy&family=Herr+Von+Muellerhoff&family=Mrs+Saint+Delafield&family=Kristi&family=Monsieur+La+Doulaise&family=Pinyon+Script&family=Meie+Script&family=La+Belle+Aurore&family=Nothing+You+Could+Do&family=Homemade+Apple&family=Zeyada&family=Cedarville+Cursive&display=swap" rel="stylesheet" />
      {privateRoute && <meta name="robots" content="noindex" />}
    </Helmet>;
  }
  return <SEO title={page[0]} description={page[1]} path={path}
    image="https://aassaybiz.com/og-image.jpg" jsonLd={path === "/" ? website : undefined} />;
}
