import { describe, expect, it, vi } from "vitest";

vi.mock("../store/user", () => ({
  useUserStore: () => ({ authToken: "" }),
}));

import { APIService } from "./api";

class TestAPIService extends APIService {
  constructor() {
    super("https://example.com");
  }

  public buildQueryParams(
    query?: Record<
      string,
      | string
      | number
      | boolean
      | (string | number | boolean)[]
      | null
      | undefined
    >,
  ): URLSearchParams {
    return super.buildQueryParams(query);
  }
}

describe("APIService.buildQueryParams", () => {
  it("returns an empty URLSearchParams for undefined query", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams(undefined);

    expect(result).toBeInstanceOf(URLSearchParams);
    expect(result.toString()).toBe("");
    expect([...result.entries()]).toEqual([]);
  });

  it("returns an empty URLSearchParams when called without arguments", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams();

    expect(result).toBeInstanceOf(URLSearchParams);
    expect(result.toString()).toBe("");
  });

  it("stringifies string, number and boolean values", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      q: "hello",
      page: 2,
      ratio: 1.5,
      zero: 0,
      active: true,
      flag: false,
    });

    expect(result.get("q")).toBe("hello");
    expect(result.get("page")).toBe("2");
    expect(result.get("ratio")).toBe("1.5");
    expect(result.get("zero")).toBe("0");
    expect(result.get("active")).toBe("true");
    expect(result.get("flag")).toBe("false");
  });

  it("joins array values with commas", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      tags: ["a", "b", "c"],
      ids: [1, 2, 3],
      mixed: ["x", 1, true],
    });

    expect(result.get("tags")).toBe("a,b,c");
    expect(result.get("ids")).toBe("1,2,3");
    expect(result.get("mixed")).toBe("x,1,true");
  });

  it("skips null and undefined values", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      keep: "yes",
      skipNull: null,
      skipUndefined: undefined,
    });

    expect(result.get("keep")).toBe("yes");
    expect(result.has("skipNull")).toBe(false);
    expect(result.has("skipUndefined")).toBe(false);
    expect([...result.keys()]).toEqual(["keep"]);
  });
});
