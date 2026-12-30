import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import _ from "lodash";
import { faker } from "@faker-js/faker";
import {
  validEmail,
  validUUID,
  generateHexColor,
  sanitiseName,
  sanitiseUsername,
  sanitiseURL,
  toSlug,
  validUUIDs,
  parseAndValidatePage,
  parseAndValidateLimit,
  generateNanoID,
  generateUniqueUsername,
  sanitizeHttpUrl,
  isHexColorWithoutHash,
  toTrimmedString,
  normalize,
  arraysEqual,
  dateToISOString,
  readFile,
} from "../../src/helpers";

describe("validate email", () => {
  it('should be a valid email "yashu@codecarrot.net"', () => {
    const response = validEmail("yashu@codecarrot.net");
    expect(response).toBeTruthy();
  });

  it('should be a valid email "ya___u@codecarrot.net"', () => {
    const response = validEmail("ya___u@codecarrot.net");
    expect(response).toBeTruthy();
  });

  it('should be a valid email "ya___u@codecarrot.nt"', () => {
    const response = validEmail("ya___u@codecarrot.nt");
    expect(response).toBeTruthy();
  });

  it('should be a valid email "y@codecarrot.nt"', () => {
    const response = validEmail("y@codecarrot.nt");
    expect(response).toBeTruthy();
  });

  it('should be a valid email "y@codecarr.otn"', () => {
    const response = validEmail("y@codecar.rotn");
    expect(response).toBeTruthy();
  });

  it('should not be a valid email "y@codecarrot.n"', () => {
    const response = validEmail("y@codecarrot.n");
    expect(response).toBeFalsy();
  });

  it('should not be a valid email "y@codecarrotn"', () => {
    const response = validEmail("y@codecarrotn");
    expect(response).toBeFalsy();
  });

  it('should not be a valid email "y@codecarrotn@"', () => {
    const response = validEmail("y@codecarrotn@");
    expect(response).toBeFalsy();
  });

  it('should not be a valid email "y@codecarr.otn@"', () => {
    const response = validEmail("y@codecar.rotn@");
    expect(response).toBeFalsy();
  });

  it('should not be a valid email "y@code$%&$%carrot.n"', () => {
    const response = validEmail("y@code$%&$%carrot.n");
    expect(response).toBeFalsy();
  });

  it('should not be a valid email "^#^3y@code$%&$%carrot.n"', () => {
    const response = validEmail("^#^3y@code$%&$%carrot.n");
    expect(response).toBeFalsy();
  });

  it('should not be a valid email "___yashu@carrot.n"', () => {
    const response = validEmail("___yashu@carrot.n");
    expect(response).toBeFalsy();
  });
});

describe("validate UUID", () => {
  it("should return empty string with empty string", () => {
    const value = validUUID("");
    expect(value).toBeNull();
  });

  it("should return empty string with random string", () => {
    const value = validUUID("&(9798709879");
    expect(value).toBeNull();
  });

  it("should return empty string with SQL injection", () => {
    const value = validUUID("DELETE * FROM posts;");
    expect(value).toBeNull();
  });

  it("should return UUID with valid UUID", () => {
    const value = validUUID("1A3578E2-9594-4DDD-8D98-ACC55B1D6F99");

    expect(value).toBe("1A3578E2-9594-4DDD-8D98-ACC55B1D6F99");
    expect(typeof value).toBe("string");
  });
});

describe("validate UUIDs", () => {
  it("should return empty string with empty array", () => {
    const value = validUUIDs([]);
    expect(value).toStrictEqual([]);
  });

  it("should return empty string with invalid UUID in array", () => {
    const value = validUUIDs(["sdfs", "tevedfsad", "*****"]);
    expect(value).toStrictEqual([]);
  });

  it("should return empty string with SQL injection in array", () => {
    const value = validUUIDs([
      'UPDATE posts SET title = "LOL"',
      "DELETE posts",
    ]);
    expect(value).toStrictEqual([]);
  });

  it("should return empty string with invalid UUID in array", () => {
    const value = validUUIDs([
      "48EACC70-6D5E-403F-8CC2-AD945A3F3C",
      "E82739-FB69-4F06-9FEE-184CC834A492",
      "7D663644-5714-42-8A34-C34971A48A45",
      "BC8F29C0-5813-4162-94-7EB137CD2B13",
    ]);
    expect(value).toStrictEqual([]);
  });

  it("should return array of UUID with array of valid UUID", () => {
    const value = validUUIDs([
      "12E67136-3A19-4F71-9B41-DA8CE61BC80F",
      "D7573C0E-7909-448C-BA1D-6B29042F95C8",
    ]);
    expect(value).toEqual([
      "12E67136-3A19-4F71-9B41-DA8CE61BC80F",
      "D7573C0E-7909-448C-BA1D-6B29042F95C8",
    ]);
    expect(_.isArray(value)).toBeTruthy();
  });
});

describe("generateHexColor", () => {
  it("should generate 6 digit HEX color code", () => {
    const color = generateHexColor();
    const result = /^#([a-fA-F0-9]){3}$|[a-fA-F0-9]{6}$/gi.test(color);

    expect(result).toBeTruthy();
  });
});

describe("sanitise username", () => {
  it('should return "Yashu.Code"', () => {
    const res = sanitiseUsername("Yashu.Code");

    expect(res).toBe("Yashu.Code");
    expect(typeof res).toBe("string");
  });

  it('should strip spaces → "AlbertREW"', () => {
    const res = sanitiseUsername("   Albert   REW    ");

    expect(res).toBe("AlbertREW");
    expect(typeof res).toBe("string");
  });

  it('should keep underscores → "john_doe"', () => {
    const res = sanitiseUsername("john_doe");

    expect(res).toBe("john_doe");
    expect(typeof res).toBe("string");
  });

  it('should keep hyphens → "user-name"', () => {
    const res = sanitiseUsername("user-name");

    expect(res).toBe("user-name");
    expect(typeof res).toBe("string");
  });

  it('should strip invalid chars → "badname"', () => {
    const res = sanitiseUsername("bad|name!!");

    expect(res).toBe("badname");
    expect(typeof res).toBe("string");
  });

  it("should truncate usernames longer than 30 chars", () => {
    const res = sanitiseUsername(
      "averylllllllllllllooooooooonnnnnnngggggggggusername",
    );

    expect(res.length).toBeLessThanOrEqual(30);
    expect(typeof res).toBe("string");
  });

  it("should return empty string for null input", () => {
    const res = sanitiseUsername(null);

    expect(res).toBe("");
    expect(typeof res).toBe("string");
  });

  it("should return empty string for non-string input (number)", () => {
    const res = sanitiseUsername(12345);

    expect(res).toBe("");
    expect(typeof res).toBe("string");
  });

  it('should strip non-latin chars → "123"', () => {
    const res = sanitiseUsername("超長用戶名123");

    expect(res).toBe("123");
    expect(typeof res).toBe("string");
  });

  it("should handle empty string input", () => {
    const res = sanitiseUsername("");

    expect(res).toBe("");
    expect(typeof res).toBe("string");
  });
});

describe("sanitise name", () => {
  it('should return "Yash Code"', () => {
    const res = sanitiseName("Yash Code");

    expect(res).toBe("Yash Code");
    expect(typeof res).toBe("string");
  });

  it('should return "Sydnee.Oconner"', () => {
    const res = sanitiseName("Sydnee.Oconner");

    expect(res).toBe("Sydnee.Oconner");
    expect(typeof res).toBe("string");
  });

  it('should return "Anne-Marie"', () => {
    const res = sanitiseName("Anne-Marie");

    expect(res).toBe("Anne-Marie");
    expect(typeof res).toBe("string");
  });

  it('should return "O\'Connor"', () => {
    const res = sanitiseName("O'Connor");

    expect(res).toBe("O'Connor");
    expect(typeof res).toBe("string");
  });

  it('should trim spaces and return "John Doe"', () => {
    const res = sanitiseName("   John Doe   ");

    expect(res).toBe("John Doe");
    expect(typeof res).toBe("string");
  });

  it('should remove symbols and return "MrSmith"', () => {
    const res = sanitiseName("Mr.@Smith!");

    expect(res).toBe("Mr.Smith");
    expect(typeof res).toBe("string");
  });

  it('should keep multiple spaces inside and return "Mary Ann"', () => {
    const res = sanitiseName("Mary   Ann");

    expect(res).toBe("Mary   Ann");
    expect(typeof res).toBe("string");
  });

  it("should return empty string for null", () => {
    const res = sanitiseName(null);

    expect(res).toBe("");
    expect(typeof res).toBe("string");
  });

  it("should return empty string for numbers", () => {
    const res = sanitiseName(12345);

    expect(res).toBe("");
    expect(typeof res).toBe("string");
  });
});

describe("parse and validate page", () => {
  it("defaults to 1 when value is undefined", () => {
    expect(parseAndValidatePage()).toBe(1);
  });

  it("defaults to 1 when value is empty string", () => {
    expect(parseAndValidatePage("")).toBe(1);
  });

  it("defaults to 1 when value is non-numeric", () => {
    expect(parseAndValidatePage("abc")).toBe(1);
  });

  it("defaults to 1 when value is 0", () => {
    expect(parseAndValidatePage("0")).toBe(1);
  });

  it("defaults to 1 when value is negative", () => {
    expect(parseAndValidatePage("-5")).toBe(1);
  });

  it("returns the integer when value is a valid positive integer", () => {
    expect(parseAndValidatePage("5")).toBe(5);
  });

  it("floors a float value", () => {
    expect(parseAndValidatePage("3.7")).toBe(3);
  });

  it("caps the value at PAGE_UPPER_LIMIT (99999999)", () => {
    expect(parseAndValidatePage("100000000000")).toBe(99999999);
  });
});

describe("parseAndValidateLimit", () => {
  const max = 50;

  it("returns max when value is empty string", () => {
    expect(parseAndValidateLimit("", max)).toBe(max);
  });

  it("returns max when value is non-numeric", () => {
    expect(parseAndValidateLimit("abc", max)).toBe(max);
  });

  it("returns value when less than max", () => {
    expect(parseAndValidateLimit("10", max)).toBe(10);
  });

  it("caps the value at max when greater than max", () => {
    expect(parseAndValidateLimit("100", max)).toBe(max);
  });

  it("returns max when value is negative", () => {
    expect(parseAndValidateLimit("-5", max)).toBe(50);
  });

  it("return max when value is set to 0", () => {
    expect(parseAndValidateLimit("0", max)).toBe(0);
  });

  it("floors a float value", () => {
    expect(parseAndValidateLimit("7.5", max)).toBe(7);
  });
});

describe("generateNanoID", () => {
  const nanoIdRegex = /^[0-9a-z]+$/;
  it("should create a random ID of length 2 if length <= 2", () => {
    const randomId = generateNanoID(Number.MIN_SAFE_INTEGER);
    expect(randomId.length).toBe(2);
    expect(randomId).toMatch(nanoIdRegex);
  });

  it("should create a random ID of length 36 if length >= 36", () => {
    const randomId = generateNanoID(Number.MAX_SAFE_INTEGER);
    expect(randomId.length).toBe(36);
    expect(randomId).toMatch(nanoIdRegex);
  });

  it("should create a random ID only using [a-z0-9]", () => {
    for (let length = 2; length < 10; length++) {
      const randomId = generateNanoID(length);
      expect(randomId.length).toBe(length);
      expect(randomId).toMatch(nanoIdRegex);
    }
  });
});

describe("generateUniqueUsername", () => {
  it("should append suffix when baseUsername < 22 chars", () => {
    const base = faker.string.alpha({ length: { min: 1, max: 21 } });
    const username = generateUniqueUsername(base);

    expect(username.length).toBe(base.length + 1 + 8);
  });

  it("should trim base to 21 chars when baseUsername >= 22 chars", () => {
    const longBase = faker.string.alpha({ length: { min: 22, max: 40 } });
    const username = generateUniqueUsername(longBase);

    const trimmed = longBase.slice(0, 21);
    expect(username.startsWith(trimmed)).toBe(true);
    expect(username.length).toBe(21 + 1 + 8);
  });

  it("should always use '_' separator", () => {
    const base = faker.string.alpha(10);
    const username = generateUniqueUsername(base);

    expect(username.includes("_")).toBe(true);
    expect(username.split("_")[0]).toBe(base);
  });

  it("should always append an 8-character suffix", () => {
    const base = faker.string.alpha(10);
    const username = generateUniqueUsername(base);

    const suffix = username.split("_")[1];
    expect(suffix.length).toBe(8);
  });

  it("should return different usernames on separate calls (randomness check)", () => {
    const base = faker.string.alpha(10);

    const first = generateUniqueUsername(base);
    const second = generateUniqueUsername(base);

    expect(first).not.toBe(second);
  });

  it("should not trim base when exactly 21 chars", () => {
    const base = faker.string.alpha(21);
    const username = generateUniqueUsername(base);

    expect(username.startsWith(base)).toBe(true);
    expect(username.length).toBe(21 + 1 + 8);
  });

  it("should trim base when exactly 22 chars", () => {
    const base = faker.string.alpha(22);
    const username = generateUniqueUsername(base);

    expect(username.startsWith(base.slice(0, 21))).toBe(true);
    expect(username.length).toBe(21 + 1 + 8);
  });

  it("should handle empty string", () => {
    const username = generateUniqueUsername("");

    expect(username.length).toBe(0 + 1 + 8);
    expect(username.startsWith("_")).toBe(true);
  });
});

describe("sanitiseURL", () => {
  it.each([null, undefined, 12345, true, {}, []] as unknown[])(
    'returns "" for non-string input %j',
    (input) => {
      expect(sanitiseURL(input as string)).toBe("");
    },
  );

  it.each([
    ["Hello World", "hello-world"],
    ["HELLO WORLD", "hello-world"],
    ["Hello, World!", "hello-world"],
    ["a!!!b???c", "a-b-c"],
    ["Hello   World", "hello-world"],
    ["  Hello World  ", "hello-world"],
    ["--Hello--", "hello"],
    ["__hello", "hello"],
    ["hello_world", "hello_world"],
    ["https://example.com/path", "https-example-com-path"],
    ["", ""],
    ["!!!", ""],
    ["---", ""],
  ] as Array<[string, string]>)(
    "sanitiseURL(%j) returns %j",
    (input, expected) => {
      expect(sanitiseURL(input)).toBe(expected);
    },
  );
});

describe("toSlug", () => {
  it.each([null, undefined, 12345, true, {}, []] as unknown[])(
    'returns "" for non-string input %j',
    (input) => {
      expect(toSlug(input)).toBe("");
    },
  );

  it.each([
    ["Hello World", "hello-world"],
    ["HELLO WORLD", "hello-world"],
    ["Hello, World!", "hello-world"],
    ["Hello   World", "hello-world"],
    ["Hello  World", "hello-world"],
    ["don't stop", "dont-stop"],
    ["C++ Programming", "c-programming"],
    ["hello_world", "hello_world"],
    ["Hello 123 World", "hello-123-world"],
    ["Hello\t\tWorld", "hello-world"],
    [" Hello World ", "hello-world"],
    ["\tHello World\t", "hello-world"],
    ["! Hello World", "hello-world"],
    ["Hello World !", "hello-world"],
    ["", ""],
    ["!!!", ""],
  ] as Array<[string, string]>)("toSlug(%j) returns %j", (input, expected) => {
    expect(toSlug(input)).toBe(expected);
  });
});

describe("sanitizeHttpUrl", () => {
  it("returns a valid URL unchanged", () => {
    expect(sanitizeHttpUrl("https://example.com/path")).toBe(
      "https://example.com/path",
    );
    expect(sanitizeHttpUrl("https://example.com/path?query=1#fragment")).toBe(
      "https://example.com/path?query=1#fragment",
    );
  });

  it("removes the trailing slash from a non-root pathname", () => {
    expect(sanitizeHttpUrl("https://example.com/path/")).toBe(
      "https://example.com/path",
    );
    expect(sanitizeHttpUrl("https://example.com/a/b/")).toBe(
      "https://example.com/a/b",
    );
  });

  it("normalizes the root pathname", () => {
    // sanitizeHttpUrl sets pathname to "" for "/", but WHATWG URL
    // serialization re-adds "/" for special schemes such as https.
    expect(sanitizeHttpUrl("https://example.com/")).toBe(
      "https://example.com/",
    );
    // For a non-special scheme the empty pathname is observable.
    expect(sanitizeHttpUrl("custom://example.com/")).toBe(
      "custom://example.com",
    );
  });

  it("collapses duplicate slashes in the pathname", () => {
    expect(sanitizeHttpUrl("https://example.com//a///b")).toBe(
      "https://example.com/a/b",
    );
    expect(sanitizeHttpUrl("https://example.com//a///b//")).toBe(
      "https://example.com/a/b",
    );
  });

  it("trims surrounding whitespace", () => {
    expect(sanitizeHttpUrl("  https://example.com/path  ")).toBe(
      "https://example.com/path",
    );
    expect(sanitizeHttpUrl("\thttps://example.com/path\n")).toBe(
      "https://example.com/path",
    );
  });

  it("throws a TypeError for non-string input", () => {
    const nonStrings: unknown[] = [123, null, undefined, {}, [], true];

    for (const value of nonStrings) {
      expect(() => sanitizeHttpUrl(value as unknown as string)).toThrow(
        TypeError,
      );
    }
  });

  it("throws a TypeError for unparsable input", () => {
    const unparsable = ["not-a-url", "", "   ", "example.com", "://bad"];

    for (const value of unparsable) {
      expect(() => sanitizeHttpUrl(value)).toThrow(TypeError);
    }
  });
});

describe("isHexColorWithoutHash", () => {
  it("accepts 3 hex chars", () => {
    expect(isHexColorWithoutHash("abc")).toBe(true);
    expect(isHexColorWithoutHash("ABC")).toBe(true);
    expect(isHexColorWithoutHash("a1B")).toBe(true);
    expect(isHexColorWithoutHash("012")).toBe(true);
  });

  it("accepts 4 hex chars", () => {
    expect(isHexColorWithoutHash("abcd")).toBe(true);
    expect(isHexColorWithoutHash("ABCD")).toBe(true);
    expect(isHexColorWithoutHash("a1b2")).toBe(true);
    expect(isHexColorWithoutHash("0123")).toBe(true);
  });

  it("accepts 6 hex chars", () => {
    expect(isHexColorWithoutHash("aabbcc")).toBe(true);
    expect(isHexColorWithoutHash("AABBCC")).toBe(true);
    expect(isHexColorWithoutHash("a1B2c3")).toBe(true);
    expect(isHexColorWithoutHash("012345")).toBe(true);
  });

  it("rejects a '#' prefix", () => {
    expect(isHexColorWithoutHash("#abc")).toBe(false);
    expect(isHexColorWithoutHash("#abcd")).toBe(false);
    expect(isHexColorWithoutHash("#aabbcc")).toBe(false);
  });

  it("rejects 5 and 7 hex chars", () => {
    expect(isHexColorWithoutHash("abcde")).toBe(false);
    expect(isHexColorWithoutHash("abcdefg")).toBe(false);
  });

  it("rejects other lengths", () => {
    expect(isHexColorWithoutHash("")).toBe(false);
    expect(isHexColorWithoutHash("ab")).toBe(false);
    expect(isHexColorWithoutHash("aabbccdd")).toBe(false);
  });

  it("rejects non-hex characters", () => {
    expect(isHexColorWithoutHash("abg")).toBe(false);
    expect(isHexColorWithoutHash("xyz123")).toBe(false);
    expect(isHexColorWithoutHash("ggg")).toBe(false);
    expect(isHexColorWithoutHash("aabbcc ")).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(isHexColorWithoutHash(123)).toBe(false);
    expect(isHexColorWithoutHash(null)).toBe(false);
    expect(isHexColorWithoutHash(undefined)).toBe(false);
    expect(isHexColorWithoutHash(true)).toBe(false);
    expect(isHexColorWithoutHash({})).toBe(false);
    expect(isHexColorWithoutHash([])).toBe(false);
  });
});

describe("toTrimmedString", () => {
  it("trims leading and trailing whitespace from strings", () => {
    expect(toTrimmedString("  hello  ")).toBe("hello");
    expect(toTrimmedString("\thello world\n")).toBe("hello world");
    expect(toTrimmedString("  hello world  ")).toBe("hello world");
  });

  it("returns the string unchanged when it has no surrounding whitespace", () => {
    expect(toTrimmedString("hello")).toBe("hello");
  });

  it("returns an empty string for empty or whitespace-only strings", () => {
    expect(toTrimmedString("")).toBe("");
    expect(toTrimmedString("   ")).toBe("");
  });

  it("returns null for non-strings", () => {
    expect(toTrimmedString(null)).toBeNull();
    expect(toTrimmedString(undefined)).toBeNull();
    expect(toTrimmedString(123)).toBeNull();
    expect(toTrimmedString(true)).toBeNull();
    expect(toTrimmedString({})).toBeNull();
    expect(toTrimmedString([])).toBeNull();
  });
});

describe("normalize", () => {
  it("deduplicates and sorts", () => {
    expect(normalize(["read", "write", "read", "admin"])).toEqual([
      "admin",
      "read",
      "write",
    ]);
    expect(normalize(["zebra", "apple", "mango", "apple"])).toEqual([
      "apple",
      "mango",
      "zebra",
    ]);
  });

  it("returns an empty array for an empty array", () => {
    expect(normalize([])).toEqual([]);
  });

  it("returns the same values when already deduplicated and sorted", () => {
    expect(normalize(["a", "b", "c"])).toEqual(["a", "b", "c"]);
  });

  it("collapses repeated values to a single entry", () => {
    expect(normalize(["a", "a", "a"])).toEqual(["a"]);
  });

  it("does not mutate the input array", () => {
    const input = ["b", "a", "b"];
    normalize(input);
    expect(input).toEqual(["b", "a", "b"]);
  });
});

describe("arraysEqual", () => {
  it("returns true for arrays with the same elements in the same order", () => {
    expect(arraysEqual(["a", "b", "c"], ["a", "b", "c"])).toBe(true);
  });

  it("returns true for two empty arrays", () => {
    expect(arraysEqual([], [])).toBe(true);
  });

  it("is order-sensitive", () => {
    expect(arraysEqual(["a", "b", "c"], ["c", "b", "a"])).toBe(false);
    expect(arraysEqual(["b", "a"], ["a", "b"])).toBe(false);
  });

  it("returns false on length mismatch", () => {
    expect(arraysEqual(["a", "b"], ["a", "b", "c"])).toBe(false);
    expect(arraysEqual(["a", "b", "c"], ["a", "b"])).toBe(false);
    expect(arraysEqual([], ["a"])).toBe(false);
    expect(arraysEqual(["a"], [])).toBe(false);
  });

  it("returns false when an element differs", () => {
    expect(arraysEqual(["a", "b", "c"], ["a", "x", "c"])).toBe(false);
  });
});

describe("dateToISOString", () => {
  it("converts a Date to an ISO string", () => {
    const date = new Date("2023-01-15T10:30:00.000Z");
    expect(dateToISOString(date)).toBe("2023-01-15T10:30:00.000Z");
    expect(dateToISOString(date)).toBe(date.toISOString());
  });

  it("passes strings through unchanged", () => {
    expect(dateToISOString("2023-01-15T10:30:00.000Z")).toBe(
      "2023-01-15T10:30:00.000Z",
    );
    expect(dateToISOString("2023-01-15")).toBe("2023-01-15");
    expect(dateToISOString("not-a-date")).toBe("not-a-date");
  });
});

describe("readFile", () => {
  let tempDir: string;
  let filePath: string;
  const contents = "hello from a temp file";

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "helpers-readfile-"));
    filePath = path.join(tempDir, "example.txt");
    fs.writeFileSync(filePath, contents, "utf-8");
  });

  afterAll(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("resolves with the file contents for a real file", async () => {
    await expect(readFile(filePath)).resolves.toBe(contents);
  });

  it("rejects for a missing path", async () => {
    await expect(readFile(path.join(tempDir, "missing.txt"))).rejects.toThrow();
  });
});
