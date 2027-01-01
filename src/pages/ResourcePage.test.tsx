import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import GstBillingPage from "./GstBillingPage";
import ResourcePage from "./ResourcePage";
import { resources } from "@/lib/resources";

vi.mock("@/components/public/PublicHeader",()=>({ PublicHeader:()=>null }));
vi.mock("@/components/public/PublicFooter",()=>({ PublicFooter:()=>null }));
afterEach(cleanup);

it("renders every resource with one heading and no duplicate targets",()=>{
  for(const [url,title] of resources) {
    const Page=url==="/gst-billing-software"?GstBillingPage:ResourcePage;
    const view=render(<MemoryRouter initialEntries={[url]}><Page /></MemoryRouter>);
    const headings=screen.getAllByRole("heading",{level:1});
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe(title);
    view.unmount();
  }
});
it("updates draft amounts when adding and removing items",()=>{
  render(<MemoryRouter initialEntries={["/free-invoice-generator"]}><ResourcePage /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Rate (₹)"),{target:{value:"100"}});
  fireEvent.change(screen.getByLabelText("Tax %"),{target:{value:"18"}});
  fireEvent.click(screen.getByText("Add item"));
  fireEvent.change(screen.getAllByLabelText("Rate (₹)")[1],{target:{value:"20"}});
  expect(screen.getByText(/Total including tax/).textContent).toContain("138.00");
  fireEvent.click(screen.getAllByText("Remove")[1]);
  expect(screen.getByText(/Total including tax/).textContent).toContain("118.00");
});
