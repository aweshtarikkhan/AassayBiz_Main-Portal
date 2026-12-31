import postcss from "postcss";
import selectorParser from "postcss-selector-parser";
import { renderPublicPages } from "./prerender-public";
import { searchSchema } from "./src/lib/search-schema";
import type { Plugin } from "vite";
import { pages } from "./src/lib/public-search";

const escapeHtml = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

// Inline the existing styles used by the static page. The complete stylesheet
// remains available for dialogs, menus, other routes and runtime state.
function criticalStyles(css: string, html: string) {
  const classes = new Set(Array.from(html.matchAll(/class="([^"]+)"/g), m => m[1]).join(" ").split(/\s+/));
  const sheet = postcss.parse(css);
  sheet.walkRules(rule => {
    if (!rule.selector.includes(".")) return;
    const selectors = selectorParser().astSync(rule.selector);
    const used = selectors.nodes.some(selector => {
      let matched = false, hasClass = false;
      selector.walkClasses(node => {
        hasClass = true;
        if (classes.has(node.value)) matched = true;
      });
      return matched || !hasClass;
    });
    if (!used) rule.remove();
  });
  sheet.walkAtRules(rule => { if (rule.nodes?.length === 0) rule.remove(); });
  return sheet.toString();
}

// Keep the SPA fallback free of a homepage canonical on private and unknown URLs.
export function publicHtml(): Plugin {
  return {
    name: "public-search-html",
    apply: "build",
    enforce: "post",
    async generateBundle(_, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset" || typeof index.source !== "string") {
        this.error("Missing Vite HTML entry");
      }
      const logo = Object.keys(bundle).find(file => /public-brand-.*[.]webp$/.test(file));
      if (!logo) this.error("Missing public logo");
      const rendered = await renderPublicPages("/" + logo);
      this.emitFile({type:"asset",fileName:"app-noindex.html",source:index.source.replace('name="robots" content="index,follow"', 'name="robots" content="noindex,nofollow"')});
      for (const [path, [label, description]] of pages) {
        const url = "https://aassaybiz.com" + path;
        const title = escapeHtml(label.includes("Aassay Biz") ? label : label + " | Aassay Biz");
        const desc = escapeHtml(description);
        const schema=JSON.stringify(searchSchema(path,label,description)).replaceAll("<","\\u003c");
        const markup = rendered.get(path);
        const chunk = Object.values(bundle).find(asset => asset.type === "chunk" && asset.name === (path === "/" ? "LandingPage" : path === "/pricing" ? "PricingPage" : ""));
        const preload = markup && chunk ? '<link rel="modulepreload" crossorigin href="/'+chunk.fileName+'" />' : "";
        const source = index.source
          .replace(/<link rel="stylesheet"[^>]*href="\/([^"]+[.]css)"[^>]*>/g, (tag, file) => {
            const asset = bundle[file];
            if (!markup || asset?.type !== "asset") return tag;
            const css = typeof asset.source === "string" ? asset.source : new TextDecoder().decode(asset.source);
            if (/<\/style|url\(\.\./i.test(css)) return tag;
            return "<style data-public-css>" + criticalStyles(css, markup) + "</style>" +
              tag.replace("<link ", '<link media="print" data-full-css ');
          })
          .replace("</head>", () => preload + "</head>")
          .replace('<div id="root"></div>', original => markup ? '<div id="root" data-prerendered="true">'+markup+'</div>' : original)
          .replace(/<title>.*?<\/title>/, "<title>" + title + "</title>")
          .replace(/((?:property|name)="(?:og:title|twitter:title)" content=")[^"]+"/g, '$1' + title + '"')
          .replace(/((?:property|name)="(?:description|og:description|twitter:description)" content=")[^"]+"/g, '$1' + desc + '"')
          .replace(/property="og:url" content="[^"]+"/, 'property="og:url" content="' + url + '"')
          .replace("</head>", '<script data-rh="true" type="application/ld+json">' + schema + '</script><link data-rh="true" rel="canonical" href="' + url + '" />\n</head>');
        this.emitFile({type: "asset", fileName: "search-" + (path.slice(1).replaceAll("/", "-") || "home") + ".html", source});
      }
    },
  };
}
