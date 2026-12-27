// One branch, a part at a time: EmDash refuses a screen with more than 2,000
// values, and the countries alone are 700.

import type { Block, FormField } from "@emdash-cms/blocks";
import { idsOf, resolve } from "../../../core/src/channels";
import { checks } from "../../../core/src/checks";
import { clockOf, contextOf } from "../../../core/src/config";
import { NOTE_ICONS, TYPES } from "../../../core/src/generated/data";
import { typedHours, writtenHours } from "../../../core/src/hours";
import { dayNames, tr } from "../../../core/src/i18n";
import { keyOf } from "../../../core/src/key";
import { type Branch, MAX, mainIndex, sanitize, type Settings } from "../../../core/src/settings";
import { slug } from "../../../core/src/text";
import { zonesOf } from "../../../core/src/zones";
import { branchName } from "./branches";
import { actions, button, channelName, context, countries, draw, example, type Form, has, header, input, ltr, type Options, search, select, str, take, text, type Ui, type Values, verdict } from "./ui";

export const PARTS = ["details", "contact", "hours", "dates", "notes", "order", "form"] as const;
export type Part = (typeof PARTS)[number];
/** The parts that are a list, and its name in the settings. */
export const LISTS = { dates: "special", notes: "notes", order: "order" } as const;

/** What a "Remove" button names: the item itself, so that a second click removes nothing else. */
export const itemKey = (item: unknown): string => keyOf(JSON.stringify(item));

const labels = (ui: Ui): Record<Part, string> => {
	const T = text(ui.lang);
	return {
		details: T("Details"),
		contact: T("Contact"),
		hours: T("Opening hours"),
		dates: T("Holidays and special dates"),
		notes: T("Good to know"),
		order: T("Ordering and booking"),
		form: T("Form and page"),
	};
};

const MAIN_CHANNELS = ["whatsapp", "email", "sms"] as const;
const phonesShown = (b: Branch): number => Math.min(MAX.phones, b.phones.length + 1);

const FORMS: Record<Part, (ui: Ui, n: number) => Omit<Form, "action">> = {
	details(ui, n) {
		const T = text(ui.lang);
		const b = ui.s.branches[n]!;
		const { country } = contextOf(ui.s, b);
		const zones = zonesOf(country);
		const known: Options = [
			...(b.tz === "UTC" ? [["UTC", T("Choose the time zone")] as const] : zones.includes(b.tz) ? [] : [[b.tz, b.tz] as const]),
			...zones.map((zone) => [zone, zone.replaceAll("_", " ")] as const),
		];
		return {
			fields: [
				input("name", T("Branch name"), b.name, n === 0 ? ui.s.business.name : ""),
				input("street", T("Street and number"), b.street),
				input("city", T("City"), b.city),
				input("region", T("Region or state"), b.region),
				input("postal", T("Postal code"), b.postal),
				search("country", T("Country"), countries(ui.lang, T("Same as the business")), b.country),
				// Every zone of the world does not fit on this screen beside every country.
				...(!country ? [input("tz", T("Time zone"), b.tz === "UTC" ? "" : b.tz, "America/Chicago")] : known.length > 1 ? [search("tz", T("Time zone"), known, b.tz)] : []),
				search("type", T("Kind of business"), Object.entries(TYPES).map(([id, name]) => [id, tr(ui.lang, name)] as const), b.type),
				input("lat", T("Latitude"), b.lat, "41.8781"),
				input("lng", T("Longitude"), b.lng, "-87.6298"),
				input("slug", T("Name in links"), b.slug),
			],
			change(draft, v) {
				const one = draft.branches[n]!;
				const old = { ...one };
				take(one, v, ["name", "street", "city", "region", "postal", "country", "tz", "type", "lat", "lng", "slug"]);
				// A name for links comes from the first name the branch gets, and stays.
				if (old.slug === old.id && (!has(v, "slug") || v.slug === old.slug)) one.slug = slug(one.name) || old.slug;
				if (!has(v, "lat") && !has(v, "lng")) return;
				// Maps copy both numbers together.
				const both = /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/.exec(str(v.lat));
				if (both) [one.lat, one.lng] = [both[1]!, both[2]!];
				if (!str(one.lat).trim() && !str(one.lng).trim()) return;
				if (sanitize({ branches: [one] }).branches[0]!.lat) return;
				[one.lat, one.lng] = [old.lat, old.lng];
				const wrong = T("This does not look right. Example: %s", ltr("41.8781, -87.6298"));
				return { lat: wrong, lng: wrong };
			},
		};
	},

	contact(ui, n) {
		const T = text(ui.lang);
		const b = ui.s.branches[n]!;
		const at = `branches.${n}.`;
		const phones = Array.from({ length: MAX.phones }, (_, k) => k);
		return {
			fields: [
				...phones.slice(0, phonesShown(b)).flatMap((k): FormField[] => [
					input(`phone${k}`, `${channelName(ui.lang, "phone")} ${k + 1}`, b.phones[k]?.number ?? "", example(ui.lang, "phone")),
					input(`label${k}`, `${T("Name of this number")} (${k + 1})`, b.phones[k]?.label ?? "", T("Reservations")),
				]),
				...MAIN_CHANNELS.map((id) => input(id, channelName(ui.lang, id), b[id], example(ui.lang, id))),
				input("message", T("WhatsApp message to start with"), b.message, ui.s.business.message, true),
			],
			checked: { ...Object.fromEntries(phones.map((k) => [`phone${k}`, `${at}phones.${k}.number`])), ...Object.fromEntries(MAIN_CHANNELS.map((id) => [id, at + id])) },
			change(draft, v) {
				const one = draft.branches[n]!;
				take(one, v, [...MAIN_CHANNELS, "message"]);
				one.phones = phones.map((k) => ({
					number: has(v, `phone${k}`) ? str(v[`phone${k}`]) : (one.phones[k]?.number ?? ""),
					label: has(v, `label${k}`) ? str(v[`label${k}`]) : (one.phones[k]?.label ?? ""),
				}));
			},
		};
	},

	hours(ui, n) {
		const T = text(ui.lang);
		const b = ui.s.branches[n]!;
		const names = dayNames(ui.lang);
		const first = clockOf(ui.s, ui.lang).weekStart;
		return {
			fields: Array.from({ length: 7 }, (_, k) => {
				const day = (first + k) % 7;
				return input(`day${day}`, names[day]!, writtenHours(b.hours[day]!), T("Closed"));
			}),
			change(draft, v) {
				const wrong: Record<string, string> = {};
				for (let day = 0; day < 7; day++) {
					if (!has(v, `day${day}`)) continue;
					const read = typedHours(str(v[`day${day}`]));
					if (read) draft.branches[n]!.hours[day] = read;
					else wrong[`day${day}`] = T("This does not look right. Example: %s", ltr("9-13, 16-20"));
				}
				return wrong;
			},
		};
	},

	dates(ui, n) {
		const T = text(ui.lang);
		return {
			submit: T("Add a date"),
			fields: [
				{ type: "date_input", action_id: "date", label: T("Date"), initial_value: "" },
				{ type: "date_input", action_id: "to", label: T("Until (optional)"), initial_value: "" },
				input("label", T("Name"), "", T("Holiday")),
				input("hours", T("Opening hours"), "", T("Closed")),
			],
			change(draft, v): Record<string, string> | void {
				const read = typedHours(str(v.hours));
				if (!read) return { hours: T("This does not look right. Example: %s", ltr("9-13, 16-20")) };
				const item = { date: str(v.date), to: str(v.to), label: str(v.label), ranges: read };
				if (!sanitize({ branches: [{ special: [item] }] }).branches[0]!.special.length) return { date: T("Choose a date.") };
				draft.branches[n]!.special.push(item);
			},
		};
	},

	notes(ui, n) {
		const T = text(ui.lang);
		const icons = { note: T("Note"), parking: T("Parking"), door: T("Entrance"), check: T("Check mark") };
		return {
			submit: T("Add a note"),
			fields: [select("icon", T("Icon"), NOTE_ICONS.map((id) => [id, icons[id]] as const), "note"), input("text", T("Note"), "")],
			change(draft, v) {
				draft.branches[n]!.notes.push({ icon: str(v.icon) as "note", text: str(v.text) });
			},
		};
	},

	order(ui, n) {
		const T = text(ui.lang);
		const services = idsOf("order");
		return {
			submit: T("Add a link"),
			fields: [
				select("ch", T("Service"), services.map((id) => [id, channelName(ui.lang, id)] as const), services[0]!),
				input("url", T("Link"), "", example(ui.lang, "orderlink")),
				input("label", T("Button text"), "", T("Order here")),
			],
			change(draft, v) {
				const ch = services.find((id) => id === v.ch) ?? services[0]!;
				const r = resolve(ch, v.url);
				if (!r.ok) return { url: verdict(ui.lang, ch, r) };
				draft.branches[n]!.order.push({ ch, url: str(v.url), label: str(v.label) });
			},
		};
	},

	form(ui, n) {
		const T = text(ui.lang);
		const b = ui.s.branches[n]!;
		return {
			fields: [
				select("form", T("Contact form"), [["", T("Same as the business")], ["none", T("No form here")], ...formChoices(ui)], b.form),
				{ ...input("formUrl", T("Address of the page with the form"), b.formUrl, "/contact"), condition: { field: "form", eq: "link" } },
				input("page", T("This branch’s page"), b.page, "/locations/chicago"),
			],
			checked: { formUrl: `branches.${n}.formUrl`, page: `branches.${n}.page` },
			change(draft, v) {
				take(draft.branches[n]!, v, ["form", "formUrl", "page"]);
			},
		};
	},
};

/** The two ways to have a form, for the business and for one branch. */
export function formChoices({ lang }: Ui): Options {
	const T = text(lang);
	return [
		["link", T("A link to my contact page")],
		["site", T("The form marked in my layout")],
	];
}

export function branchForm(ui: Ui, n: number, part: Part): Form {
	return { ...FORMS[part](ui, n), action: `${part}:${ui.s.branches[n]!.id}` };
}

/** A table of what the list holds, each with its "Remove". */
function list(ui: Ui, b: Branch, part: keyof typeof LISTS): Block {
	const T = text(ui.lang);
	const icons = { note: T("Note"), parking: T("Parking"), door: T("Entrance"), check: T("Check mark") };
	const day = (date: string) => (date ? new Intl.DateTimeFormat(ui.lang, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date)) : "");
	const cells: { columns: [string, string, string]; rows: [string, string, string][] } = {
		dates: () => ({
			columns: [T("Date"), T("Name"), T("Opening hours")] as [string, string, string],
			rows: b.special.map((d): [string, string, string] => [[day(d.date), day(d.to)].filter(Boolean).join(" – "), d.label, d.ranges.length ? ltr(writtenHours(d.ranges)) : T("Closed")]),
		}),
		notes: () => ({
			columns: [T("Icon"), T("Note"), ""] as [string, string, string],
			rows: b.notes.map((note): [string, string, string] => [icons[note.icon], note.text, ""]),
		}),
		order: () => ({
			columns: [T("Service"), T("Link"), T("Button text")] as [string, string, string],
			rows: b.order.map((o): [string, string, string] => [channelName(ui.lang, o.ch), ltr(o.url), o.label]),
		}),
	}[part]();
	const items: readonly unknown[] = b[LISTS[part]];
	return {
		type: "table",
		page_action_id: "list",
		empty_text: T("Nothing here yet."),
		columns: [
			...cells.columns.flatMap((label, k) => (label ? [{ key: `c${k}`, label }] : [])),
			{ key: "remove", label: "", format: "element" },
		],
		rows: cells.rows.map(([c0, c1, c2], k) => ({
			c0,
			c1,
			...(cells.columns[2] && { c2 }),
			remove: button("remove", T("Remove"), `${b.id}/${part}/${itemKey(items[k])}`),
		})),
	};
}

/** The stored numbers and links, and whether each works. */
export function verdicts(ui: Ui, form: Form): Block[] {
	const all = checks(ui.s, ui.s);
	const said = ui.sent?.problems ?? [];
	const fields = Object.entries(form.checked ?? {}).flatMap(([id, path]) => {
		const r = all[path];
		const label = form.fields.find((f) => f.action_id === id)?.label;
		if (!r || !label) return [];
		const value = verdict(ui.lang, id.replace(/\d$/, ""), r);
		return said.includes(`${label}: ${value}`) ? [] : [{ label, value }];
	});
	return fields.length ? [{ type: "fields", fields }] : [];
}

function help(ui: Ui, b: Branch, part: Part): string[] {
	const T = text(ui.lang);
	switch (part) {
		case "details":
			return [
				...(b.tz === "UTC" && zonesOf(contextOf(ui.s, b).country).length ? [T("Choose the time zone of this branch: “Open now” follows its clock.")] : []),
				...(b.street || b.city ? [] : [T("Google asks for an address, so this branch is left out of the structured data until you add one.")]),
				`${T("Latitude")}, ${T("Longitude")}: ${T("In Google Maps, right-click the place, copy both numbers and paste them here.")}`,
			];
		case "contact":
			return [T("Visitors can change it before sending.")].map((line) => `${T("WhatsApp message to start with")}: ${line} ${T("Leave empty to use the message of the business.")}`);
		case "hours":
			return [hoursHelp(ui)];
		case "dates":
			return [T("These replace the weekly hours on that date."), hoursHelp(ui)];
		case "notes":
			return [T("Parking, entrance, kosher certificate and so on.")];
		case "order":
			return [];
		case "form":
			return [T("The branch’s page gets its details as structured data for search engines.")];
	}
}
const hoursHelp = ({ lang }: Ui): string => {
	const T = text(lang);
	return T("Write 9-17, or 9-13, 16-20 for a day with a break. Empty is closed, 0-24 is open 24 hours. A closing time earlier than the opening time means the next day.");
};

export function branchScreen(ui: Ui, n: number, part: Part): Block[] {
	const T = text(ui.lang);
	const b = ui.s.branches[n]!;
	const names = labels(ui);
	const form = branchForm(ui, n, part);
	const full = part in LISTS && b[LISTS[part as keyof typeof LISTS]].length >= MAX[LISTS[part as keyof typeof LISTS]];
	const main = mainIndex(ui.s) === n;
	return [
		header(branchName(ui.lang, b)),
		actions(button("list", T("All branches"), String(n))),
		actions(...PARTS.map((id) => button("edit", names[id], `${b.id}/${id}`, id === part ? "primary" : undefined))),
		...help(ui, b, part).map(context),
		...(part in LISTS ? [list(ui, b, part as keyof typeof LISTS)] : []),
		...(full ? [context(T("This list is full."))] : draw(ui, form)),
		...(part === "contact" ? verdicts(ui, form) : []),
		...(part === "details" && !main
			? [
					actions(button("main", T("Make this the main branch"), b.id), {
						type: "button",
						action_id: "delete",
						label: T("Delete branch"),
						value: b.id,
						style: "danger",
						confirm: { title: T("Delete branch"), text: branchName(ui.lang, b), confirm: T("Delete"), deny: T("Cancel"), style: "danger" },
					}),
				]
			: []),
	];
}

/** Takes one item out of a branch's list. */
export function removeItem(s: Settings, id: string, part: string, key: string): void {
	const b = s.branches.find((one) => one.id === id);
	if (!b || !Object.hasOwn(LISTS, part)) return;
	const items: unknown[] = b[LISTS[part as keyof typeof LISTS]];
	const at = items.findIndex((item) => itemKey(item) === key);
	if (at >= 0) items.splice(at, 1);
}
