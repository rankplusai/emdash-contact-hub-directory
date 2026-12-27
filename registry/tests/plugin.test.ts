// Inside workerd, through EmDash's own routes and its validation of every screen.

import type { Block, BlockResponse, FormBlock, TableBlock } from "@emdash-cms/blocks";
import { createPluginRuntimeTestHost, type PluginRuntimeTestHost } from "@emdash-cms/plugin-test";
import { env, withEnv } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CONFIG_CACHE, PANEL_CACHE } from "../../core/src/handlers";
import { loaderSnippet } from "../../core/src/loader";
import { DIRECTORY_ID } from "../../core/tests/directory-id";

const PAGES = ["/branches", "/business", "/open", "/design", "/setup"];
let host: PluginRuntimeTestHost;

beforeEach(async () => {
	host = await createPluginRuntimeTestHost();
});
afterEach(async () => {
	await host.dispose();
});

/** A visitor's request, through the host's own route policy. */
const visit = (route: string, method = "GET") =>
	host.actions.routes.request(route.split("?")[0]!, {
		method,
		url: `https://plugin.test/_emdash/api/plugins/${host.manifest.id}/${route}`,
	});
const data = async (route: string) => ((await (await visit(route)).json()) as { data: any }).data;

/** Every block of a screen, those inside tabs and columns too. */
const all = (blocks: Block[]): Block[] =>
	blocks.flatMap((b) => [b, ...(b.type === "tab" ? b.panels.flatMap((panel) => all(panel.blocks)) : b.type === "columns" ? b.columns.flatMap(all) : b.type === "accordion" ? all(b.blocks) : [])]);
const forms = (page: BlockResponse) => all(page.blocks).filter((b): b is FormBlock => b.type === "form");
const table = (page: BlockResponse) => all(page.blocks).find((b): b is TableBlock => b.type === "table");
const field = (page: BlockResponse, id: string) => forms(page).flatMap((form) => form.fields).find((f) => f.action_id === id) as any;
const codes = (page: BlockResponse) => all(page.blocks).flatMap((b) => (b.type === "code" ? [b.code] : []));
const names = (page: BlockResponse) => table(page)!.rows.map((row) => row.name);
const json = (page: BlockResponse) => JSON.stringify(page);

const load = (page: string, locale = "en") => host.admin.loadPage(page, { locale });
const act = (action: string, value?: unknown, page = "/branches", locale = "en") => host.admin.act(page, action, { value, locale });
const submit = (action: string, values: Record<string, unknown>, page = "/branches", locale = "en") => host.admin.submit(page, action, values, { locale });
/** The stored draft. */
const draft = async () => (await host.inspect.kv.get<any>("state:draft")) ?? (await host.inspect.setting<any>("rpch"));

const PARTS = ["details", "contact", "hours", "dates", "notes", "order", "form"];

describe("the public routes", () => {
	it("say the panel is off on a fresh install, and give it once it is on", async () => {
		expect(await data("config")).toEqual({ v: expect.stringMatching(/^1\.0\.0-[0-9a-f]{8}$/), enabled: false });
		await act("on", "/setup", "/setup");
		expect(await data("config?lang=he")).toMatchObject({ enabled: true, cfg: { lang: "he", dir: "rtl" } });
	});
	it("may be cached, and the panel only under its own version", async () => {
		const { v } = await data("config");
		for (const [route, cache] of [["config", CONFIG_CACHE], [`panel?v=${v}`, PANEL_CACHE]] as const) {
			const response = await visit(route);
			expect([response.status, response.headers.get("cache-control")]).toEqual([200, cache]);
		}
		const other = await visit("panel?v=1.0.0-00000000");
		expect([other.ok, other.headers.get("cache-control")]).toEqual([false, "private, no-store"]);
	});
	it("are three, for GET alone", async () => {
		expect(host.manifest.routes.filter((route) => typeof route === "object" && route.public).map((route) => (route as { name: string }).name)).toEqual(["config", "panel", "draft"]);
		for (const route of ["config", "panel", "draft"]) expect((await visit(route, "POST")).status).toBe(405);
	});
	it("write clocks and weeks as the country does, inside workerd too", async () => {
		await submit("business", { name: "Tamar", country: "US" }, "/business");
		await act("on", "/setup", "/setup");
		expect((await data("config")).cfg).toMatchObject({ h12: true, weekStart: 0 });
		await submit("business", { name: "Tamar", country: "DE" }, "/business");
		await act("publish", "/business", "/business");
		expect((await data("config")).cfg).toMatchObject({ h12: false, weekStart: 1 });
	});
});

describe("the screens", () => {
	it.each(PAGES)("%s opens in both languages, and in English for the others", async (page) => {
		const [en, he, ar] = await Promise.all([load(page), load(page, "he"), load(page, "ar")]);
		expect(json(he)).toMatch(/[א-ת]/);
		expect(json(en).replace(/"code":"(?:[^"\\]|\\.)*"/g, "")).not.toMatch(/[א-ת]/);
		const text = (r: BlockResponse) => json(r).replace(/-\d{10,}"/g, '"');
		expect(text(ar)).toBe(text(en));
	});
	it.each(PARTS)("a branch's %s opens in both languages", async (part) => {
		await submit("business", { name: "Tamar", country: "US" }, "/business");
		expect(json(await act("edit", `main/${part}`))).not.toMatch(/[א-ת]/);
		expect(json(await act("edit", `main/${part}`, "/branches", "he"))).toMatch(/[א-ת]/);
	});
	it("take no unknown action, form or branch", async () => {
		for (const sent of [() => act("nothing", { a: 1 }), () => act("edit", "gone/details"), () => act("edit", 7), () => act("delete", "gone"), () => submit("contact:gone", { email: "a@example.com" }), () => submit("constructor", {}), () => act("__proto__")])
			expect(names(await sent())).toHaveLength(1);
		expect(await draft()).toBeNull();
	});
	it("are for people who may manage plugins", async () => {
		const request = { method: "POST", headers: { "X-EmDash-Request": "1" }, body: { type: "page_load", page: "/branches" } };
		expect((await host.actions.routes.request("admin", request)).status).toBe(401);
		const user = await host.fixtures.user({ email: "editor@example.com", role: "editor" });
		expect((await host.actions.routes.request("admin", { ...request, user })).status).toBe(403);
	});
});

describe("branches", () => {
	it("can be added, named, copied, hidden, moved and deleted", async () => {
		await submit("details:main", { name: "Loop", city: "Chicago" });
		const added = await act("add");
		expect(field(added, "name")).toBeDefined();
		expect(names(await load("/branches"))).toEqual(["Loop", "New branch"]);
		const [, second] = (await draft()).branches;
		await submit(`details:${second.id}`, { name: "North Side" });
		expect((await draft()).branches[1]).toMatchObject({ name: "North Side", slug: "north-side" });
		await act("row", `duplicate/${second.id}`);
		expect(names(await load("/branches"))).toEqual(["Loop", "North Side", "North Side (copy)"]);
		await act("row", `up/${second.id}`);
		expect(names(await act("row", `hide/${second.id}`))).toEqual(["North Side", "Loop", "North Side (copy)"]);
		expect((await draft()).branches[0].hidden).toBe(true);
		await act("row", `down/${second.id}`);
		await act("row", `show/${second.id}`);
		expect(names(await act("delete", second.id))).toEqual(["Loop", "North Side (copy)"]);
	});
	it("keep their main one", async () => {
		await act("add");
		await act("row", "hide/main");
		await act("delete", "main");
		expect((await draft()).branches[0]).toMatchObject({ id: "main", hidden: false });
		const other = (await draft()).branches[1].id;
		await act("main", other);
		await act("delete", "main");
		expect(await draft()).toMatchObject({ business: { mainBranch: other }, branches: [{ id: other }] });
	});
	it("ask for the time zone while there is no country", async () => {
		const page = await act("edit", "main/details");
		expect(json(page)).toContain("Choose the time zone of this branch");
		expect(field(page, "tz")).toMatchObject({ type: "text_input", initial_value: "", placeholder: "America/Chicago" });
		expect(json(await submit("details:main", { tz: "London" }))).toContain("Choose the time zone of this branch");
		expect(json(await submit("details:main", { tz: "Europe/London" }))).not.toContain("Choose the time zone of this branch");
		expect((await draft()).branches[0].tz).toBe("Europe/London");
	});
	it("take the country's time zone, and ask where only the owner can tell", async () => {
		await submit("business", { country: "IL" }, "/business");
		expect((await draft()).branches[0].tz).toBe("Asia/Jerusalem");
		await submit("business", { country: "US" }, "/business");
		expect((await draft()).branches[0].tz).toBe("UTC");
		const page = await act("edit", "main/details");
		expect(field(page, "tz").options.length).toBeGreaterThan(20);
		expect(json(page)).toContain("Choose the time zone");
		// The hints stand above the form, so each names the fields it is about.
		expect(json(page)).toContain("Latitude, Longitude: In Google Maps, right-click the place");
		expect(json(await submit("details:main", { tz: "America/Chicago" }))).not.toContain("Choose the time zone of this branch");
		expect((await draft()).branches[0].tz).toBe("America/Chicago");
	});
	it("have up to five phones, each with a verdict", async () => {
		await submit("business", { country: "US" }, "/business");
		const page = await submit("contact:main", { phone0: "(312) 555-0142", label0: "Bookings", phone1: "12", email: "x@", whatsapp: "*2345" });
		expect((await draft()).branches[0]).toMatchObject({ phones: [{ number: "(312) 555-0142", label: "Bookings" }, { number: "12", label: "" }], email: "x@" });
		expect(json(page)).toContain("Works. Will dial \u2066+13125550142\u2069");
		expect(json(page)).toContain("This number looks too short or too long. Example: \u2066(212) 555-0142\u2069");
		expect(json(page)).toContain("Short numbers work for calls only.");
		expect(page.toast?.type).toBe("error");
		expect(field(page, "phone2")).toBeDefined();
		expect(field(page, "phone3")).toBeUndefined();
	});
	it("have hours for each day; one that cannot be read is not saved, and stays in its field", async () => {
		await submit("hours:main", { day1: "9-17", day2: "9-13, 16-20" });
		const page = await submit("hours:main", { day1: "", day2: "nine to five" });
		expect((await draft()).branches[0].hours.slice(1, 3)).toEqual([[], [["09:00", "13:00"], ["16:00", "20:00"]]]);
		expect(field(page, "day2").initial_value).toBe("nine to five");
		expect(field(page, "day1").initial_value).toBe("");
		expect(page.toast?.type).toBe("error");
	});
	it("have dates, notes and order links, added and removed one at a time", async () => {
		await submit("dates:main", { date: "2030-12-25", label: "Holiday", hours: "" });
		await submit("dates:main", { date: "2030-12-24", hours: "9-12" });
		await submit("notes:main", { icon: "parking", text: "Behind the building" });
		await submit("order:main", { ch: "wolt", url: "wolt.com/en/usa/chicago/tamar" });
		expect((await draft()).branches[0]).toMatchObject({
			special: [{ date: "2030-12-25", label: "Holiday", ranges: [] }, { date: "2030-12-24", ranges: [["09:00", "12:00"]] }],
			notes: [{ icon: "parking", text: "Behind the building" }],
			order: [{ ch: "wolt", url: "wolt.com/en/usa/chicago/tamar" }],
		});
		const dates = await act("edit", "main/dates");
		expect(table(dates)!.rows).toHaveLength(2);
		// The button names what it removes, so a second click removes nothing more.
		const button = table(dates)!.rows[0]!.remove as { action_id: string; value: string };
		await act(button.action_id, button.value);
		expect(table(await act(button.action_id, button.value))!.rows).toHaveLength(1);
		for (const part of ["notes", "order"]) {
			const { action_id, value } = table(await act("edit", `main/${part}`))!.rows[0]!.remove as { action_id: string; value: string };
			await act(action_id, value);
		}
		expect((await draft()).branches[0]).toMatchObject({ special: [{ date: "2030-12-24" }], notes: [], order: [] });
	});
	it("refuse a link from elsewhere, keep it in its field and say why", async () => {
		const page = await submit("order:main", { ch: "wolt", url: "https://evil.example/x", label: "" });
		expect(field(page, "url").initial_value).toBe("https://evil.example/x");
		expect(json(page)).toContain("This link is not from Wolt. It should start with \u2066wolt.com\u2069.");
		expect(page.toast?.type).toBe("error");
		expect((await draft())?.branches[0].order ?? []).toEqual([]);
	});
	it("refuse an address that is none, and keep the one they had", async () => {
		await submit("form:main", { form: "link", formUrl: "/contact", page: "/chicago" });
		const page = await submit("form:main", { form: "link", formUrl: "javascript:alert(1)", page: "" });
		expect((await draft()).branches[0]).toMatchObject({ formUrl: "/contact", page: "" });
		expect(field(page, "formUrl").initial_value).toBe("javascript:alert(1)");
		expect(page.toast?.type).toBe("error");
	});
	it("can be 200, by pages (Review Focus 3)", async () => {
		const long = "A long name for a branch, as some have, with its street and its city".repeat(2).slice(0, 120);
		await host.fixtures.plugin.setting("rpch", { branches: Array.from({ length: 200 }, (_, n) => ({ id: `b${n}`, name: `${n} ${long}`, street: long, city: long })) });
		const first = await load("/branches", "he");
		expect(names(first)).toHaveLength(50);
		const last = await act("list", "150");
		expect(names(last)[0]).toMatch(/^150 /);
		expect(json(await act("add"))).toContain("200");
		expect((await draft()).branches).toHaveLength(200);
		// A change on a later page stays there.
		expect(names(await act("row", "hide/b160"))[0]).toMatch(/^150 /);
	});
	it("open with every list full", async () => {
		const many = <T,>(n: number, one: (n: number) => T) => Array.from({ length: n }, (_, k) => one(k));
		await host.fixtures.plugin.setting("rpch", {
			business: { country: "US" },
			branches: [{
				id: "main", phones: many(5, () => ({ number: "2125550142", label: "x" })), notes: many(12, (n) => ({ text: `${n}` })), order: many(12, (n) => ({ ch: "wolt", url: `wolt.com/${n}` })),
				special: many(100, (n) => ({ date: new Date(Date.UTC(2030, 0, 1 + n)).toISOString().slice(0, 10), label: "x".repeat(60), ranges: many(6, (h) => [`0${h}:00`, `0${h}:30`]) })),
			}],
		});
		for (const part of PARTS) expect((await act("edit", `main/${part}`)).blocks.length).toBeGreaterThan(2);
	});
});

describe("the other screens", () => {
	it("save the business", async () => {
		await submit("business", { name: "Tamar", logo: "/logo.svg", country: "IL", clock: "24", weekStart: "0" }, "/business");
		await submit("channels", { instagram: "@tamar", telegram: "tamar_shop", profiles: "https://example.com/a\nhttps://example.com/b", message: "Hi" }, "/business");
		await submit("buttons", { main0: "whatsapp", main1: "form", main2: "", main3: "whatsapp", maps: ["waze"], form: "link", formUrl: "/contact" }, "/business");
		expect(await draft()).toMatchObject({
			business: { name: "Tamar", logo: "/logo.svg", country: "IL", clock: "24", social: { instagram: "@tamar" }, telegram: "tamar_shop", profiles: ["https://example.com/a", "https://example.com/b"], message: "Hi", form: "link", formUrl: "/contact" },
			main: ["whatsapp", "form"],
			maps: { waze: true, googlemaps: false, applemaps: false },
		});
	});
	it("show the line at the bottom of the panel until the owner says no", async () => {
		await act("on", "/setup", "/setup");
		expect(field(await load("/design"), "credit").initial_value).toBe(true);
		expect((await data("config")).cfg.credit).toBe(true);
		await submit("design", { credit: false }, "/design");
		await act("publish", "/design", "/design");
		expect((await data("config")).cfg.credit).toBe(false);
	});
	it("link to our site in the reader's language", async () => {
		const link = async (locale: string) => json(await load("/design", locale)).match(/https:\/\/www\.rankplus\.io\/[^"]*/)?.[0];
		expect([await link("en"), await link("he"), await link("de")]).toEqual(["https://www.rankplus.io/en/", "https://www.rankplus.io/", "https://www.rankplus.io/en/"]);
	});
	it("save the ways to open and the design", async () => {
		await submit("open", { fabDesktop: false, rule: "only", pages: "/menu\n/blog/*" }, "/open");
		await submit("design", { color: "#0A7D55", shape: "circle", bottomDesktop: 40, credit: true }, "/design");
		expect(await draft()).toMatchObject({ open: { fabDesktop: false, fabMobile: true, rule: "only", pages: ["/menu", "/blog/*"] }, design: { color: "#0a7d55", shape: "circle", bottomDesktop: 40, size: "m" }, credit: true });
	});
	it("refuse a colour that is none, and keep the one they had", async () => {
		await submit("design", { color: "#0A7D55" }, "/design");
		const page = await submit("design", { color: "green" }, "/design");
		expect((await draft()).design.color).toBe("#0a7d55");
		expect(field(page, "color").initial_value).toBe("green");
	});
	it("give a link for each branch once there are two", async () => {
		await submit("details:main", { name: "Loop" });
		await act("add");
		expect(codes(await load("/open")).join("\n")).toMatch(/#contact-hub\n[\s\S]*#contact-hub-branch-loop/);
	});
});

describe("the draft", () => {
	it("is seen by visitors only when it is published", async () => {
		await act("on", "/setup", "/setup");
		const page = await submit("business", { name: "Next" }, "/business");
		expect(json(page)).toContain('"action_id":"publish"');
		expect((await data("config")).cfg.name).not.toBe("Next");
		const after = await act("publish", "/business", "/business");
		expect(json(after)).not.toContain('"action_id":"publish"');
		expect(field(after, "name").initial_value).toBe("Next");
		expect((await data("config")).cfg.name).toBe("Next");
	});
	it("can be thrown away", async () => {
		await act("on", "/setup", "/setup");
		await submit("business", { name: "Next" }, "/business");
		expect(field(await act("discard", "/business", "/business"), "name").initial_value).toBe("");
	});
	it("comes back to the same part of the same branch", async () => {
		await act("on", "/setup", "/setup");
		const page = await submit("notes:main", { text: "x" });
		const publish = all(page.blocks).flatMap((b) => (b.type === "actions" ? b.elements : [])).find((e) => "action_id" in e && e.action_id === "publish") as { value: string };
		expect(table(await act("publish", publish.value))!.columns.map((c) => c.key)).toContain("remove");
	});
	it("has a private link on the site's own address (Review Focus 5)", async () => {
		await submit("business", { name: "Next" }, "/business");
		const link = codes(await act("preview", "/setup", "/setup")).find((code) => code.includes("contact-hub-preview="))!;
		const url = new URL(link);
		expect(url.origin).toMatch(/^https?:\/\/[\w.-]+(:\d+)?$/);
		expect(url.pathname).toBe("/");
		const token = url.searchParams.get("contact-hub-preview")!;
		expect((await data(`draft?token=${token}&lang=en`)).cfg.name).toBe("Next");
		const refused = await visit(`draft?token=${"0".repeat(64)}`);
		expect([refused.ok, refused.headers.get("cache-control")]).toEqual([false, "private, no-store"]);
		expect((await visit(`draft?token=${token}`)).headers.get("cache-control")).toContain("no-store");
	});
});

describe("setup", () => {
	it("gives the snippet of this very install, and says when pages asked for the panel", async () => {
		const page = await load("/setup");
		expect(codes(page)).toContain(loaderSnippet("rankplus-contact-hub"));
		expect(codes(page).join()).toContain("data-contact-hub-form hidden");
		const before = json(page);
		await data("config");
		const after = json(await load("/setup"));
		expect(before).toContain("have not asked");
		expect(after).toContain("last asked");
	});
	it("switches the panel off without publishing the draft", async () => {
		await act("on", "/setup", "/setup");
		await submit("business", { name: "Next" }, "/business");
		await act("off", "/setup", "/setup");
		expect(await data("config")).toMatchObject({ enabled: false });
		expect((await host.inspect.setting<any>("rpch")).business.name).toBe("");
	});
});

describe("structured data", () => {
	const metadata = (path: string) =>
		host.transport.invokeHook("page:metadata", { page: { url: `https://example.com${path}`, path, locale: null, kind: "custom", pageType: "website", title: null, siteName: "Example" } }) as Promise<any>;
	it("is on the home page while the panel is on", async () => {
		await submit("business", { name: "Tamar", country: "US" }, "/business");
		await submit("details:main", { name: "Loop", street: "1 N State St", city: "Chicago" });
		expect((await metadata("/")) ?? null).toBeNull();
		await act("on", "/setup", "/setup");
		const answer = [(await metadata("/"))].flat()[0];
		expect(answer).toMatchObject({ kind: "jsonld", id: "rpch", graph: { "@context": "https://schema.org" } });
		expect(JSON.stringify(answer)).toContain("Chicago");
		expect((await metadata("/about")) ?? null).toBeNull();
	});
	it("never breaks a page", async () => {
		await act("on", "/setup", "/setup");
		expect((await host.transport.invokeHook("page:metadata", { page: { url: "not an address", path: "/" } })) ?? null).toBeNull();
	});
});

describe("installed from the directory", () => {
	// The installer replaces the manifest's id, and nothing else, before it
	// stores the plugin (emdash/src/api/handlers/registry.ts).
	beforeEach(async () => {
		await host.dispose();
		const bindings = env as unknown as { EMDASH_PLUGIN_MANIFEST: string };
		const manifest = JSON.stringify({ ...JSON.parse(bindings.EMDASH_PLUGIN_MANIFEST), id: DIRECTORY_ID });
		host = await withEnv({ ...bindings, EMDASH_PLUGIN_MANIFEST: manifest }, () => createPluginRuntimeTestHost());
		expect(host.manifest.id).toBe(DIRECTORY_ID);
	});
	it("gives a snippet with its real address, saves and serves", async () => {
		expect(codes(await load("/setup"))).toContain(loaderSnippet(DIRECTORY_ID));
		await act("on", "/setup", "/setup");
		expect(await data("config")).toMatchObject({ enabled: true });
	});
});

it("asks for no access and contacts nothing", async () => {
	await act("on", "/setup", "/setup");
	await data("config");
	await data("panel");
	expect(host.manifest.capabilities).toEqual([]);
	expect(host.manifest.allowedHosts).toEqual([]);
	expect(host.http.requests()).toEqual([]);
});
