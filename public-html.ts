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
      for (const [path, [label, description]] of pages) {
        const url = "https://aassaybiz.com" + path;
        const title = escapeHtml(label.includes("Aassay Biz") ? label : label + " | Aassay Biz");
        const desc = escapeHtml(description);
        const source = index.source
          .replace(/<title>.*?<\/title>/, "<title>" + title + "</title>")
          .replace(/((?:property|name)="(?:og:title|twitter:title)" content=")[^"]+"/g, '$1' + title + '"')
          .replace(/((?:property|name)="(?:description|og:description|twitter:description)" content=")[^"]+"/g, '$1' + desc + '"')
          .replace(/property="og:url" content="[^"]+"/, 'property="og:url" content="' + url + '"')
          .replace("</head>", '<link data-rh="true" rel="canonical" href="' + url + '" />\n</head>')
          .replace('<div id="root"></div>', '<div id="root"><main><h1>' + escapeHtml(label) + '</h1><p>' + desc + '</p><nav><a href="/">Aassay Biz</a> &middot; <a href="/pricing">Compare plans</a> &middot; <a href="/book-demo">Book a demo</a></nav></main></div>');
        this.emitFile({type: "asset", fileName: "search-" + (path.slice(1) || "home") + ".html", source});
      }
    },
  };
}
