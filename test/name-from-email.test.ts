import { describe, expect, it } from "vitest";
import { joinName, nameFromEmail, splitName } from "@/lib/nameFromEmail";

describe("nameFromEmail", () => {
  it("splits first and last at the dot", () => {
    expect(nameFromEmail("asha.rao@vyntics.com")).toEqual({ first: "Asha", last: "Rao", full: "Asha Rao" });
  });
  it("is case-insensitive and keeps extra parts in the last name", () => {
    expect(nameFromEmail("ANITA.K.Rao@Vyntics.com")?.full).toBe("Anita K Rao");
  });
  it("uses only the first name when there is no dot", () => {
    expect(nameFromEmail("asha@vyntics.com")).toEqual({ first: "Asha", last: "", full: "Asha" });
  });
  it("gives nothing for other domains or bad input", () => {
    expect(nameFromEmail("asha.rao@gmail.com")).toBeNull();
    expect(nameFromEmail("asha.rao@vyntics.com.evil.io")).toBeNull();
    expect(nameFromEmail("")).toBeNull();
    expect(nameFromEmail(null)).toBeNull();
  });
});

describe("splitName / joinName", () => {
  it("round-trips", () => {
    expect(splitName("Asha Kumar Rao")).toEqual({ first: "Asha", last: "Kumar Rao" });
    expect(joinName(" Asha ", " Rao ")).toBe("Asha Rao");
    expect(joinName("Asha", "")).toBe("Asha");
  });
});
