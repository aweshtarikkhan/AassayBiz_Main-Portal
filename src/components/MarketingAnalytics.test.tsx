import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MarketingAnalytics, marketingUrl } from "./MarketingAnalytics";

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
  path = "/contact";
  rerender(<MarketingAnalytics><form data-marketing=""><input aria-label="test" /></form></MarketingAnalytics>);
  const input = screen.getByLabelText("test");
  fireEvent.input(input, { target: { value: "private@example.org" } });
  fireEvent.input(input);
  window.dispatchEvent(new Event("aassay:form-saved"));
  const events = Reflect.get(window, "dataLayer").map((row: {event?: string}) => row.event);
  expect(events.slice(-2)).toEqual(["contact_form_start", "contact_submit"]);
  expect(events.filter((event: string) => event === "contact_form_start")).toHaveLength(1);
  const layer = Reflect.get(window, "dataLayer") as Array<{event?: string}>;
  const start = layer.length;
  for (const href of ["/book-demo","/pricing","tel:123","mailto:private@example.org","https://wa.me/123"]) {
    rerender(<MarketingAnalytics><a href={href} onClick={e => e.preventDefault()}>CTA</a></MarketingAnalytics>);
    fireEvent.click(screen.getByText("CTA"));
  }
  window.dispatchEvent(new Event("aassay:form-error"));
  for (path of ["/partner", "/book-demo"]) {
    rerender(<MarketingAnalytics><form data-marketing=""><input aria-label="lead" /></form></MarketingAnalytics>);
    fireEvent.input(screen.getByLabelText("lead"));
    window.dispatchEvent(new Event("aassay:form-error"));
    window.dispatchEvent(new Event("aassay:form-saved"));
  }
  expect(layer.slice(start).map(row => row.event).filter(e => e && e !== "marketing_page_view")).toEqual([
    "book_demo_click", "pricing_click", "phone_click", "email_click", "whatsapp_click",
    "contact_form_error", "partner_form_start", "partner_form_error", "partner_submit",
    "demo_form_start", "demo_form_error"
  ]);
  expect(JSON.stringify(layer)).not.toContain("private@example.org");
});

it("accepts campaign links but excludes sensitive and unknown parameters", () => {
  expect(marketingUrl("?utm_source=google&gclid=Ab-1", "#features")).toBe(true);
  for (const query of ["?email=test", "?utm_source=a%40b.com", "?utm_term=9988776655", "?token=abc", "?utm_id=x&utm_id=y"])
    expect(marketingUrl(query)).toBe(false);
  expect(marketingUrl("", "#access_token=abc")).toBe(false);

});
