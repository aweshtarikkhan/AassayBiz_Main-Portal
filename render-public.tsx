import { Suspense } from "react";
import { ThemeProvider } from "next-themes";
import { Toaster as Sonner } from "./src/components/ui/sonner";
import { Toaster } from "./src/components/ui/toaster";
import { TooltipProvider } from "./src/components/ui/tooltip";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { HelmetProvider } from "react-helmet-async";
import type { ComponentType } from "react";

export function render(Page: ComponentType, route: string) {
  return renderToString(
    <HelmetProvider>
      <ThemeProvider attribute="class" defaultTheme="light" forcedTheme="light" enableSystem={false}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <StaticRouter location={route}>
            <Suspense fallback={null}><Page /></Suspense>
          </StaticRouter>
        </TooltipProvider>
      </ThemeProvider>
    </HelmetProvider>
  );
}
