import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MarketingAnalytics } from "./MarketingAnalytics";

let path = "/dashboard";
vi.mock("react-router-dom", () => ({ useLocation: () => ({ pathname: path }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ loading: false, session: null }) }));

it("excludes the dashboard and loads one container only after opt-in", () => {
  const app = <MarketingAnalytics>Page</MarketingAnalytics>;
  const { rerender } = render(app);
  const scripts = () => document.querySelectorAll('script[src*="googletagmanager.com"]');
  expect(screen.queryByText("Allow analytics")).toBeNull();
  path = "/";
  rerender(<MarketingAnalytics>Home</MarketingAnalytics>);
  fireEvent.click(screen.getByText("Decline"));
  window.dispatchEvent(new Event("aassay:demo-saved"));
  expect(window).not.toHaveProperty("dataLayer");
  expect(scripts()).toHaveLength(0);
  fireEvent.click(screen.getByText("Analytics settings"));
  fireEvent.click(screen.getByText("Allow analytics"));
  expect(scripts()[0].getAttribute("src")).toContain("GTM-TQJ9TMR5");
  path = "/pricing";
  rerender(<MarketingAnalytics>Pricing</MarketingAnalytics>);
  expect(scripts()).toHaveLength(1);
  expect(window).toHaveProperty("dataLayer.2.1", "page_view");
  expect(window).toHaveProperty("dataLayer.2.2.send_to", "G-2TH29C06FV");
  expect(window).toHaveProperty("dataLayer.3.page_path", "/pricing");
  window.dispatchEvent(new Event("aassay:demo-saved"));
  expect(window).toHaveProperty("dataLayer.4.1", "generate_lead");

});
