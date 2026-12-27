/// <reference types="node" />

// Reads dist/, which this package's `test` script builds first.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** The directory takes 131,072. */
const LIMIT = 130_000;
const file = readFileSync(resolve(import.meta.dirname, "../dist/plugin.mjs"));
const code = file.toString("utf8");

describe("dist/plugin.mjs", () => {
	it(`is ${file.length} bytes, at most ${LIMIT}`, () => {
		expect(file.length).toBeLessThanOrEqual(LIMIT);
	});
	it("is not disguised", () => {
		for (const text of ["atob(", "DecompressionStream", "eval(", "new Function"]) expect(code).not.toContain(text);
		expect(code).not.toMatch(/[A-Za-z0-9+/=]{2000}/);
	});
	it("has the panel's script once", () => {
		expect(code.split("if(window.RPCHEmdash)return;").length - 1).toBe(1);
	});
});
