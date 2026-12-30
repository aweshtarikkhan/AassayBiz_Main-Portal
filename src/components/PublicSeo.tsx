import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";
import { SEO } from "@/components/shared/SEO";

const pages = new Map([
  ["/", ["GST Billing & Accounting Software in India", "Create GST invoices, manage inventory and track payments with Aassay Biz. Compare plans or book a demo for your business in India."]],
  ["/pricing", ["Plans & Pricing for GST Billing Software", "Compare Aassay Biz plans and features for invoicing, accounting and inventory management. Choose a plan for your business."]],
  ["/contact", ["Contact Aassay Biz", "Get in touch with Aassay Biz for product questions, billing help or support with your account."]],
  ["/book-demo", ["Book an Aassay Biz Demo", "See how Aassay Biz handles GST invoicing, stock and payment tracking. Book a demo to explore the features your team needs."]],
  ["/partner", ["Partner with Aassay Biz", "Explore the Aassay Biz partner program and apply to help businesses manage GST billing, accounting and inventory."]],
]);
const aliases = new Map([["/contact-us", "/contact"], ["/partner-with-us", "/partner"]]);
const policies = new Set(["/privacy", "/privacy-policy", "/terms", "/terms-of-service", "/terms-conditions", "/refund", "/refund-policy", "/cancellation-refund", "/cancellation-policy"]);
const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Aassay Biz", url: "https://aassaybiz.com/" };

export function PublicSeo() {
  const route = useLocation().pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (policies.has(route)) return null;
  const path = aliases.get(route) ?? route;
  const page = pages.get(path);
  if (!page) {
    const privateRoute = /^\/(login|register|forgot-password|reset-password|portal|checkout|admin|demo|try|partner-login|partner-dashboard|partner-register|partner-portal)(\/|$)/.test(route);
    return privateRoute ? <Helmet><meta name="robots" content="noindex" /></Helmet> : null;
  }
  return <SEO title={page[0]} description={page[1]} path={path}
    image="https://aassaybiz.com/og-image.jpg" jsonLd={path === "/" ? website : undefined} />;
}
