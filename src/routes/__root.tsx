import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { registerServiceWorker } from "../lib/pwa";
import { UpdateBanner } from "../components/UpdateBanner";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { BASE_FONTS_URL } from "@/lib/themes";
import { applyTextSize, readTextSize } from "@/lib/a11y";
import { SITE_NAME, pageSeo, siteJsonLd } from "@/lib/seo";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="j-page p-10 text-center max-w-md">
        <h1 className="j-h text-6xl">404</h1>
        <p className="mt-3 text-[var(--color-muted)]">This page has been lost to the embers.</p>
        <a href="/" className="j-btn inline-block mt-6">Return to the Journal</a>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: import("@tanstack/react-router").ErrorComponentProps) {
  useEffect(() => { reportLovableError(error, { boundary: "root" }); }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="j-page p-10 text-center max-w-md">
        <h1 className="j-h text-2xl">The fire flickers&hellip;</h1>
        <p className="mt-3 text-[var(--color-muted)]">{error instanceof Error ? error.message : String(error)}</p>
        <button onClick={reset} className="j-btn mt-6">Rekindle</button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => {
    // Site-wide defaults; a page's own head() overrides these tags by name.
    // Canonical links are set per page (links are not merged), see docs/SEO.md.
    const seo = pageSeo();
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        ...seo.meta,
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: SITE_NAME },
        { property: "og:locale", content: "en_US" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "application-name", content: SITE_NAME },
        { name: "theme-color", content: "#1a0d03" },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
        { name: "apple-mobile-web-app-title", content: "Ember" },
      ],
      links: [
        { rel: "manifest", href: "/manifest.webmanifest" },
        { rel: "icon", type: "image/png", sizes: "192x192", href: "/icons/icon-192.png" },
        { rel: "icon", type: "image/png", sizes: "512x512", href: "/icons/icon-512.png" },
        { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
        { rel: "stylesheet", href: appCss },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        { rel: "stylesheet", href: BASE_FONTS_URL },
      ],
      scripts: [{ type: "application/ld+json", children: siteJsonLd() }],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => { registerServiceWorker(); applyTextSize(readTextSize()); }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <UpdateBanner />
    </QueryClientProvider>
  );
}
