import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { LegacyBlogRedirect } from "@/components/LegacyBlogRedirect";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function LocationProbe() {
  const { pathname } = useLocation();
  return <div data-testid="location">{pathname}</div>;
}

describe("LegacyBlogRedirect", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  function renderAt(initialPath: string) {
    act(() => {
      root.render(
        <HelmetProvider>
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route path="/blog/:slug" element={<LocationProbe />} />
              <Route path="/:slug" element={<LegacyBlogRedirect />} />
            </Routes>
          </MemoryRouter>
        </HelmetProvider>
      );
    });
  }

  it("redirects renamed legacy root slugs without fetching", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderAt("/django-get-current-user-globally");

    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/blog/django-get-current-user-globally-in-the-project"
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("redirects published root blog slugs found in blog-index.json", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { slug: "install-mod-wsgi-mac", status: "published" },
          { slug: "secret-draft", status: "draft" },
        ]),
        { status: 200 }
      )
    );

    renderAt("/install-mod-wsgi-mac");
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/blog/install-mod-wsgi-mac"
    );
  });

  it("renders NotFound for unknown or draft root slugs", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify([{ slug: "secret-draft", status: "draft" }]),
        { status: 200 }
      )
    );

    renderAt("/secret-draft");
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="location"]')).toBeNull();
    expect(container.textContent).toContain("404");
  });
});
