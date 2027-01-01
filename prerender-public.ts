import { createServer } from "vite";
import { resources } from "./src/lib/resources";
import path from "node:path";

// Render the same signed-out React components at build time. No network,
// session data, browser storage or private route modules are needed.
export async function renderPublicPages(logo: string) {
  const server = await createServer({
    configFile: false, envFile: false, publicDir: false, appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    ssr: { noExternal: ["react-helmet-async"] },
    optimizeDeps: { noDiscovery: true },
    esbuild: { jsx: "automatic" },
    resolve: { alias: [
      {find: "@/lib/auth", replacement: "virtual:public-auth"},
      {find: "@/integrations/supabase/client", replacement: "virtual:public-client"},
      {find: "@/assets/public-brand.webp", replacement: "virtual:public-logo"},
      {find: "@", replacement: path.resolve("src")},
    ] },
    plugins: [{
      name: "offline-public-render",
      resolveId(id) { if (id.startsWith("virtual:public-")) return id; },
      load(id) {
        if (id === "virtual:public-auth") return "export const useAuth=()=>({session:null,loading:false,user:null});";
        if (id === "virtual:public-client") return "export const supabase={};";
        if (id === "virtual:public-logo") return "export default "+JSON.stringify(logo);
      }
    }]
  });
  try {
    const { render } = await server.ssrLoadModule("/render-public.tsx");
    const views = new Map<string,string>();
    for (const [route,name] of Object.entries({
      ...Object.fromEntries(resources.map(([path]) => [path, path === "/gst-billing-software" ? "GstBillingPage" : "ResourcePage"])),
      "/contact":"ContactUsPage", "/partner":"PartnerWithUsPage", "/book-demo":"BookDemoPage",
      "/":"LandingPage", "/pricing":"PricingPage",
      "/privacy-policy":"PrivacyPolicyPage", "/refund-policy":"RefundPolicyPage",
      "/terms-of-service":"TermsOfServicePage"
    })) {
      const page = await server.ssrLoadModule("/src/pages/"+name+".tsx");
      const html = render(page.default,route);
      if (!html.includes("<h1") || html.includes("/src/assets/") || html.includes("<script src=")) {
        throw new Error("Unexpected static content on "+route);
      }
      // Prevent native form submission before React attaches the submit handler.
      views.set(route,html.replaceAll("<form ", '<form inert="" '));
    }
    return views;
  } finally {
    await server.close();
  }
}
