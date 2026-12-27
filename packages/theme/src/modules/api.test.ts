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

  it("returns an empty URLSearchParams for an empty object", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({});

    expect(result.toString()).toBe("");
    expect([...result.entries()]).toEqual([]);
  });

  it("returns an empty URLSearchParams when every value is null or undefined", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      a: null,
      b: undefined,
    });

    expect(result.toString()).toBe("");
    expect([...result.keys()]).toEqual([]);
  });

  it("keeps falsy but valid values such as empty strings and negative numbers", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({ q: "", offset: -1 });

    expect(result.has("q")).toBe(true);
    expect(result.get("q")).toBe("");
    expect(result.get("offset")).toBe("-1");
    expect(result.toString()).toBe("q=&offset=-1");
  });

  it("keeps an empty array as an empty value and adds no comma for a single-element array", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      empty: [],
      single: ["only"],
    });

    expect(result.has("empty")).toBe(true);
    expect(result.get("empty")).toBe("");
    expect(result.get("single")).toBe("only");
    expect(result.toString()).toBe("empty=&single=only");
  });

  it("does not filter falsy elements inside arrays", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({ mixed: [0, "", false] });

    expect(result.get("mixed")).toBe("0,,false");
    expect(result.toString()).toBe("mixed=0%2C%2Cfalse");
  });

  it('preserves the literal strings "null" and "undefined"', () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      nullLike: "null",
      undefinedLike: "undefined",
    });

    expect(result.get("nullLike")).toBe("null");
    expect(result.get("undefinedLike")).toBe("undefined");
  });

  it("URL-encodes special characters in keys and values when serialized", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      q: "hello world & x=1 #frag %100",
      tags: ["a", "b", "c"],
      "key with space": "v",
      unicode: "café ☕",
    });

    expect(result.get("q")).toBe("hello world & x=1 #frag %100");
    expect(result.get("tags")).toBe("a,b,c");
    expect(result.toString()).toBe(
      "q=hello+world+%26+x%3D1+%23frag+%25100&tags=a%2Cb%2Cc&key+with+space=v&unicode=caf%C3%A9+%E2%98%95",
    );
  });

  it("preserves insertion order for non-integer keys", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({ b: "2", a: "1", c: "3" });

    expect([...result.keys()]).toEqual(["b", "a", "c"]);
    expect(result.toString()).toBe("b=2&a=1&c=3");
  });

  it("ignores inherited properties", () => {
    const service = new TestAPIService();
    const query = Object.assign(Object.create({ inherited: "x" }), {
      own: "y",
    });

    const result = service.buildQueryParams(query);

    expect(result.has("inherited")).toBe(false);
    expect(result.get("own")).toBe("y");
    expect(result.toString()).toBe("own=y");
  });

  it("builds a realistic filter query with an opaque cursor and an array enum", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      first: 10,
      after: "aGVsbG8+dw==",
      visibility: ["public", "private"],
    });

    expect(result.get("first")).toBe("10");
    expect(result.get("after")).toBe("aGVsbG8+dw==");
    expect(result.get("visibility")).toBe("public,private");
    expect(result.toString()).toBe(
      "first=10&after=aGVsbG8%2Bdw%3D%3D&visibility=public%2Cprivate",
    );
  });

  it("stringifies special numeric values using String() semantics", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      nan: Number.NaN,
      inf: Number.POSITIVE_INFINITY,
      negInf: Number.NEGATIVE_INFINITY,
      exp: 1e21,
    });

    expect(result.get("nan")).toBe("NaN");
    expect(result.get("inf")).toBe("Infinity");
    expect(result.get("negInf")).toBe("-Infinity");
    expect(result.get("exp")).toBe("1e+21");
    expect(result.toString()).toBe(
      "nan=NaN&inf=Infinity&negInf=-Infinity&exp=1e%2B21",
    );
  });

  it("keeps an empty-string key", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({ "": "value" });

    expect(result.has("")).toBe(true);
    expect(result.get("")).toBe("value");
    expect(result.toString()).toBe("=value");
  });

  it("preserves the order of remaining keys when skipped values are interleaved", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({
      a: "1",
      skipNull: null,
      b: "2",
      skipUndefined: undefined,
      c: "3",
    });

    expect([...result.keys()]).toEqual(["a", "b", "c"]);
    expect(result.toString()).toBe("a=1&b=2&c=3");
  });

  it("joins arrays of negative and fractional numbers with commas", () => {
    const service = new TestAPIService();

    const result = service.buildQueryParams({ deltas: [-1, 1.5, 0] });

    expect(result.get("deltas")).toBe("-1,1.5,0");
    expect(result.toString()).toBe("deltas=-1%2C1.5%2C0");
  });

  it("returns a fresh URLSearchParams on each call", () => {
    const service = new TestAPIService();
    const query = { q: "hello" };

    const first = service.buildQueryParams(query);
    const second = service.buildQueryParams(query);

    expect(first).not.toBe(second);
    first.set("extra", "mutated");

    expect(second.has("extra")).toBe(false);
    expect([...second.entries()]).toEqual([["q", "hello"]]);
  });
});
