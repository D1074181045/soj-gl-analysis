import { describe, expect, it } from "vitest";
import { dashboardPageHref, getPageItems } from "@/components/Pagination";

describe("pagination helpers", () => {
  it("lists all pages when total <= 7", () => {
    expect(getPageItems(1, 1)).toEqual([1]);
    expect(getPageItems(1, 2)).toEqual([1, 2]);
    expect(getPageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("uses ellipsis for large page counts and fills single-number gaps", () => {
    expect(getPageItems(1, 10)).toEqual([1, 2, "ellipsis", 10]);
    expect(getPageItems(2, 10)).toEqual([1, 2, 3, "ellipsis", 10]);
    expect(getPageItems(4, 10)).toEqual([1, 2, 3, 4, 5, "ellipsis", 10]);
    expect(getPageItems(5, 10)).toEqual([1, "ellipsis", 4, 5, 6, "ellipsis", 10]);
    expect(getPageItems(7, 10)).toEqual([1, "ellipsis", 6, 7, 8, 9, 10]);
    expect(getPageItems(10, 10)).toEqual([1, "ellipsis", 9, 10]);
  });

  it("omits ?page=1 on the first page link", () => {
    expect(dashboardPageHref("/dashboard", 0)).toBe("/dashboard");
    expect(dashboardPageHref("/dashboard", 1)).toBe("/dashboard");
    expect(dashboardPageHref("/dashboard", 2)).toBe("/dashboard?page=2");
    expect(dashboardPageHref("/dashboard", 12)).toBe("/dashboard?page=12");
  });
});
