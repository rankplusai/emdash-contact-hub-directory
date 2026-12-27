// The directory plugin's screens: what EmDash's admin sends comes in here,
// untrusted, and a whole screen goes back.

import type { Block, BlockResponse } from "@emdash-cms/blocks";
import { checks } from "../../../core/src/checks";
import { changeDraft, Conflict, discardDraft, loadDraft, newPreview, publishDraft, switchOff, switchOn } from "../../../core/src/draft";
import { type Host, SEEN_KEY } from "../../../core/src/handlers";
import { isRtl, type Lang, pickLang } from "../../../core/src/i18n";
import { loaderSnippet } from "../../../core/src/loader";
import { load, MAX_BRANCHES, mainIndex, sanitize, type Settings, TooBig } from "../../../core/src/settings";
import { addBranch, swap } from "../../../core/src/owner";
import { fitZones } from "../../../core/src/zones";
import { branchForm, branchScreen, PARTS, type Part, removeItem } from "./branch";
import { branchesScreen, branchName } from "./branches";
import { businessScreen, designScreen, openScreen, PAGE_FORMS, type PageForm } from "./pages";
import { actions, button, code, context, type Form, header, ltr, section, type Sent, str, text, type Ui, type Values, verdict } from "./ui";

export interface ScreenHost extends Host {
	/** Not the slug when the plugin was installed from the directory. */
	pluginId: string;
}

const PAGES = ["/branches", "/business", "/open", "/design", "/setup"] as const;
type Page = (typeof PAGES)[number];
const PAGE_OF: Record<PageForm, Page> = { business: "/business", channels: "/business", buttons: "/business", open: "/open", design: "/design" };

/** Where the owner is: a page of the menu, or a part of one branch ("loop/hours"). */
type Place = { page: Page; near?: number } | { branch: string; part: Part };

function placeOf(v: unknown): Place {
	const page = PAGES.find((path) => path === v);
	if (page) return { page };
	const [branch = "", part] = str(v).split("/");
	const known = PARTS.find((id) => id === part);
	return known ? { branch, part: known } : { page: "/branches" };
}
const placeName = (place: Place): string => ("page" in place ? place.page : `${place.branch}/${place.part}`);

const isRecord = (v: unknown): v is Values => typeof v === "object" && v !== null && !Array.isArray(v);
const indexOf = (s: Settings, id: string): number => s.branches.findIndex((b) => b.id === id);

/** In right-to-left text the plus at the end of "Rank+" would be drawn before the word. */
const NAME = "Contact+ - Contact Hub By Rank+";
const footer = (lang: Lang): Block[] => [
	context(isRtl(lang) ? ltr(NAME) : NAME),
	actions({ type: "link", label: "www.rankplus.io", target: { kind: "external", url: `https://www.rankplus.io/${lang === "he" ? "" : "en/"}` } }),
];

/** What is not on the site yet, and what to do about it. */
function bar(ui: Ui, place: Place, on: boolean, pending: boolean, link: string): Block[] {
	const T = text(ui.lang);
	const here = placeName(place);
	const setup = here === "/setup";
	const preview = button("preview", T("Preview on my site"), here);
	const discard = {
		type: "button",
		action_id: "discard",
		label: T("Discard changes"),
		value: here,
		confirm: { title: T("Discard changes"), text: T("Go back to what is on your site now?"), confirm: T("Discard changes"), deny: T("Cancel"), style: "danger" },
	} as const;
	const blocks: Block[] = !on
		? [{ type: "banner", variant: "alert", title: T("Visitors do not see the contact hub yet.") }, actions(button("on", T("Show it on my site"), here, "primary"), preview)]
		: pending
			? [{ type: "banner", title: T("Your changes are not on your site yet.") }, actions(button("publish", T("Publish"), here, "primary"), preview, discard)]
			: setup
				? [{ type: "banner", title: T("The contact hub is on your site.") }, actions(preview, button("off", T("Hide it from my site"), here))]
				: [];
	if (link) blocks.push(section(T("Open this private address. It shows your changes to whoever has it, for one hour.")), code(link));
	return blocks;
}

async function setupScreen(host: ScreenHost, ui: Ui): Promise<Block[]> {
	const T = text(ui.lang);
	const seen = await host.kv.get<unknown>(SEEN_KEY).catch(() => null);
	const when = typeof seen === "number" && Math.abs(seen) < 8.64e15 ? `${new Intl.DateTimeFormat(ui.lang, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(seen)} UTC` : "";
	return [
		header(T("Setup")),
		{ type: "banner", ...(!when && { variant: "alert" }), title: when ? T("Your pages last asked for the contact hub: %s", when) : T("Your pages have not asked for the contact hub yet. Paste the snippet below.") },
		section(T("Paste this once into your site’s layout, just before </body>. EmDash does not let plugins from the directory do it for you.")),
		code(loaderSnippet(host.pluginId)),
		section(T("To show your own form in the panel, put it in the layout inside this element. It stays hidden until the panel opens it.")),
		code('<div data-contact-hub-form hidden>\n  <!-- your form -->\n</div>'),
		context(T("Then choose “The form marked in my layout” under Business, Main buttons. The form keeps sending as it does now.")),
	];
}

/** The form an action id names, on this draft. */
function formOf(ui: Ui, action: string): { form: Form; place: Place } | null {
	const [name = "", id = ""] = action.split(":");
	if (!id && Object.hasOwn(PAGE_FORMS, name)) return { form: PAGE_FORMS[name as PageForm](ui), place: { page: PAGE_OF[name as PageForm] } };
	const part = PARTS.find((one) => one === name);
	const n = indexOf(ui.s, id);
	return part && n >= 0 ? { form: branchForm(ui, n, part), place: { branch: id, part } } : null;
}

const get = (s: unknown, path: string): unknown => path.split(".").reduce<unknown>((o, key) => (isRecord(o) || Array.isArray(o) ? (o as Values)[key] : undefined), s);
function set(s: unknown, path: string, value: unknown): void {
	const keys = path.split(".");
	const last = keys.pop()!;
	(get(s, keys.join(".")) as Values)[last] = value;
}

/** Puts a sent form into the draft. What is wrong is told, and never takes the place of what was right. */
function apply(ui: Ui, form: Form, now: Settings, sent: Sent): Settings {
	const draft = structuredClone(now);
	const wrong = form.change(draft, sent.values) ?? {};
	sent.typed = new Set(Object.keys(wrong));
	const clean = sanitize(draft);
	const verdicts = form.checked ? checks(draft, clean) : {};
	for (const [id, path] of Object.entries(form.checked ?? {})) {
		const r = verdicts[path];
		if (!r || r.ok) continue;
		wrong[id] = verdict(ui.lang, id.replace(/\d$/, ""), r);
		// An address is stored only when it is one; a number or a link is kept as it was typed.
		if (get(clean, path) === "") {
			set(draft, path, get(now, path));
			sent.typed.add(id);
		}
	}
	sent.problems = Object.entries(wrong).map(([id, why]) => `${form.fields.find((f) => f.action_id === id)?.label ?? ""}: ${why}`);
	return fitZones(now, sanitize(draft));
}

/** Draws a screen; only what is known here changes anything. */
export async function screen(host: ScreenHost, interaction: unknown, ui: { locale?: string } | undefined, requestUrl: string): Promise<BlockResponse> {
	const wanted = pickLang(ui?.locale);
	const lang: Lang = wanted === "he" ? "he" : "en";
	const T = text(lang);
	const sent: Values = isRecord(interaction) ? interaction : {};
	const action = str(sent.action_id);
	const value = str(sent.value);
	let place = placeOf(sent.type === "page_load" ? sent.page : value);
	let link = "";
	let form: Sent | undefined;
	let toast: BlockResponse["toast"];
	const done = (message: string) => void (toast = { type: "success", message });

	/** Changes the draft's branches. */
	const edit = (change: (s: Settings) => void) =>
		changeDraft(host, (now) => {
			const next = structuredClone(now);
			change(next);
			return next;
		});

	async function submit(): Promise<void> {
		const { settings } = await loadDraft(host);
		const found = formOf({ lang, s: settings }, action);
		if (!found || !isRecord(sent.values)) return;
		place = found.place;
		const mine: Sent = { action, blockId: sent.block_id, values: sent.values, typed: new Set(), problems: [] };
		form = mine;
		await changeDraft(host, (now) => {
			const current = formOf({ lang, s: now }, action);
			return current ? apply({ lang, s: now }, current.form, now, mine) : now;
		});
		if (mine.problems.length) toast = { type: "error", message: T("Something needs another look.") };
		else done(T("Saved as a draft."));
	}

	async function act(): Promise<void> {
		const { settings } = await loadDraft(host);
		const [first = "", second = "", third = ""] = value.split("/");
		switch (action) {
			case "on":
				await switchOn(host);
				return done(T("The contact hub is on your site."));
			case "off":
				await switchOff(host);
				return done(T("Visitors no longer see the contact hub."));
			case "publish":
				await publishDraft(host);
				return done(T("Published. Visitors see it within a minute or so."));
			case "discard":
				return discardDraft(host);
			case "preview":
				link = `${new URL(requestUrl).origin}/?contact-hub-preview=${(await newPreview(host)).token}`;
				return;
			case "list":
				place = { page: "/branches", near: Number.parseInt(value, 10) || 0 };
				return;
			case "add": {
				let id = "";
				if (settings.branches.length < MAX_BRANCHES) await edit((s) => void (id = addBranch(s, T("New branch"))));
				place = id ? { branch: id, part: "details" } : { page: "/branches", near: settings.branches.length };
				return;
			}
			case "main":
				if (indexOf(settings, value) < 0) return;
				await edit((s) => {
					const b = s.branches[indexOf(s, value)];
					if (!b) return;
					s.business.mainBranch = b.id;
					b.hidden = false;
				});
				place = { branch: value, part: "details" };
				return;
			case "delete": {
				const n = indexOf(settings, value);
				place = { page: "/branches", near: n };
				if (n < 0 || n === mainIndex(settings)) return;
				await edit((s) => {
					const at = indexOf(s, value);
					if (at >= 0 && at !== mainIndex(s)) s.branches.splice(at, 1);
				});
				return;
			}
			case "row": {
				const n = indexOf(settings, second);
				place = { page: "/branches", near: n };
				if (n < 0) return;
				await edit((s) => {
					const at = indexOf(s, second);
					const b = s.branches[at];
					if (!b) return;
					if (first === "up") swap(s.branches, at, at - 1);
					else if (first === "down") swap(s.branches, at, at + 1);
					else if (first === "hide" || first === "show") b.hidden = first === "hide";
					else if (first === "duplicate") addBranch(s, T("%s (copy)", branchName(lang, b)), at);
				});
				return;
			}
			case "remove":
				place = placeOf(`${first}/${second}`);
				if (indexOf(settings, first) >= 0) await edit((s) => removeItem(s, first, second, third));
		}
	}

	try {
		if (sent.type === "form_submit") await submit();
		else if (sent.type === "block_action") await act();
	} catch (error) {
		if (!(error instanceof TooBig) && !(error instanceof Conflict)) throw error;
		toast = { type: "error", message: error instanceof TooBig ? T("That is more than can be stored. Shorten some texts or remove a branch.") : T("Someone else saved at the same moment. Try again.") };
	}

	const { settings: s, pending } = await loadDraft(host);
	const { enabled } = (await load(host.settings)).settings;
	const view: Ui = { lang, s, ...(form && { sent: form }) };
	if ("branch" in place && indexOf(s, place.branch) < 0) place = { page: "/branches" };
	const body = await ("branch" in place
		? branchScreen(view, indexOf(s, place.branch), place.part)
		: {
				"/branches": () => branchesScreen(view, (place as { near?: number }).near ?? 0),
				"/business": () => businessScreen(view),
				"/open": () => openScreen(view),
				"/design": () => designScreen(view),
				"/setup": () => setupScreen(host, view),
			}[place.page]());
	return { blocks: [...bar(view, place, enabled, pending, link), ...body, ...footer(lang)], ...(toast && { toast }) };
}
