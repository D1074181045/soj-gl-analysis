import { describe, expect, it } from "vitest";
import {
  buildPageHref,
  dashboardPageHref,
  firstQueryValue,
  getPageItems,
  parsePageParam,
} from "@/components/Pagination";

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

  it("builds multi-parameter pagination URLs with custom pageParam", () => {
    expect(
      buildPageHref("/players", 1, {
        pageParam: "mp",
        params: { q: "明", p: "2", player: "阿明", mp: "3" },
      })
    ).toBe("/players?q=%E6%98%8E&p=2&player=%E9%98%BF%E6%98%8E");

    expect(
      buildPageHref("/players", 3, {
        pageParam: "mp",
        params: { q: "", player: "阿明", mp: "1" },
      })
    ).toBe("/players?player=%E9%98%BF%E6%98%8E&mp=3");
  });

  it("parses query values and positive integer page params safely", () => {
    expect(firstQueryValue(undefined)).toBeUndefined();
    expect(firstQueryValue("abc")).toBe("abc");
    expect(firstQueryValue(["first", "second"])).toBe("first");

    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam("")).toBe(1);
    expect(parsePageParam("0")).toBe(1);
    expect(parsePageParam("-2")).toBe(1);
    expect(parsePageParam("abc")).toBe(1);
    expect(parsePageParam("2.5")).toBe(1);
    expect(parsePageParam("3")).toBe(3);
    expect(parsePageParam(["4", "9"])).toBe(4);
  });
});
