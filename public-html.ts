import { searchSchema } from "./src/lib/search-schema";
import type { Plugin } from "vite";
import { pages } from "./src/lib/public-search";

const escapeHtml = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

// Keep the SPA fallback free of a homepage canonical on private and unknown URLs.
export function publicHtml(): Plugin {
  return {
    name: "public-search-html",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset" || typeof index.source !== "string") {
        this.error("Missing Vite HTML entry");
      }
      this.emitFile({type:"asset",fileName:"app-noindex.html",source:index.source.replace('name="robots" content="index,follow"', 'name="robots" content="noindex,nofollow"')});
      for (const [path, [label, description]] of pages) {
        const url = "https://aassaybiz.com" + path;
        const title = escapeHtml(label.includes("Aassay Biz") ? label : label + " | Aassay Biz");
        const desc = escapeHtml(description);
        const schema=JSON.stringify(searchSchema(path,label,description)).replaceAll("<","\\u003c");
        const source = index.source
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
