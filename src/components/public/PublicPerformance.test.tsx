import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { PublicHeader } from "./PublicHeader";
import { PublicChat } from "./PublicChat";

const state = vi.hoisted(() => ({ signedIn: false, loaded: 0 }));
vi.mock("@/lib/auth", () => ({useAuth: () => ({session:state.signedIn ? {} : null})}));
vi.mock("./AIChatWidget", () => {
  state.loaded++;
  return { AIChatWidget: ({initialOpen}: {initialOpen:boolean}) => <div>{initialOpen ? "Chat opened" : "Closed"}</div> };
});
afterEach(cleanup);

it("keeps public branding stable when the auth session changes", () => {
  const view = render(<MemoryRouter><PublicHeader /></MemoryRouter>);
  const src = screen.getByAltText("Aassay Biz").getAttribute("src");
  expect(src).toContain("public-brand");
  expect(src).not.toContain("?v=");
  expect(view.container.querySelector('a[href="/pricing"]')).toBeTruthy();
  expect(view.container.querySelector('a[href="/login"]')).toBeTruthy();
  state.signedIn = true;
  view.rerender(<MemoryRouter><PublicHeader /></MemoryRouter>);
  expect(screen.getByAltText("Aassay Biz").getAttribute("src")).toBe(src);
  expect(view.container.querySelector('a[href="/dashboard"]')).toBeTruthy();
});
it("loads the public assistant on the first click and opens it immediately", async () => {
  render(<PublicChat />);
  expect(state.loaded).toBe(0);
  fireEvent.click(screen.getByRole("button",{name:"Open AI Chatbot"}));
  expect(await screen.findByText("Chat opened")).toBeTruthy();
  expect(state.loaded).toBe(1);
});
