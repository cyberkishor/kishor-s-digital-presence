import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockSettings = vi.hoisted(() => ({ googleAnalyticsId: "G-TEST123456" }));

vi.mock("@/lib/siteSettings", () => ({
  siteSettings: mockSettings,
}));

import { GoogleAnalytics } from "@/components/GoogleAnalytics";

describe("GoogleAnalytics", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    document.head.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    delete (window as Partial<Window>).dataLayer;
    delete (window as Partial<Window>).gtag;
    mockSettings.googleAnalyticsId = "G-TEST123456";
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("injects gtag script and initializes dataLayer with js and config commands", () => {
    act(() => {
      root.render(<GoogleAnalytics />);
    });

    const script = document.getElementById("google-analytics-gtag") as HTMLScriptElement | null;
    expect(script).not.toBeNull();
    expect(script?.async).toBe(true);
    expect(script?.src).toBe("https://www.googletagmanager.com/gtag/js?id=G-TEST123456");

    expect(Array.isArray(window.dataLayer)).toBe(true);
    expect(typeof window.gtag).toBe("function");
    expect(window.dataLayer).toHaveLength(2);

    const firstCall = Array.from(window.dataLayer[0] as ArrayLike<unknown>);
    const secondCall = Array.from(window.dataLayer[1] as ArrayLike<unknown>);
    expect(firstCall[0]).toBe("js");
    expect(firstCall[1]).toBeInstanceOf(Date);
    expect(secondCall).toEqual(["config", "G-TEST123456"]);
  });

  it("does not duplicate script or config calls when mounted more than once", () => {
    const secondContainer = document.createElement("div");
    document.body.appendChild(secondContainer);
    const secondRoot = createRoot(secondContainer);

    act(() => {
      root.render(<GoogleAnalytics />);
      secondRoot.render(<GoogleAnalytics />);
    });

    expect(document.querySelectorAll("#google-analytics-gtag")).toHaveLength(1);
    expect(window.dataLayer).toHaveLength(2);

    act(() => {
      secondRoot.unmount();
    });
    secondContainer.remove();
  });

  it("does nothing when googleAnalyticsId is empty", () => {
    mockSettings.googleAnalyticsId = "   ";
    act(() => {
      root.render(<GoogleAnalytics />);
    });

    expect(document.getElementById("google-analytics-gtag")).toBeNull();
    expect(window.dataLayer).toBeUndefined();
    expect(window.gtag).toBeUndefined();
  });
});
