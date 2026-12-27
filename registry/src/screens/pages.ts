// The screens that hold one form or a few: the business, ways to open, design.

import type { Block } from "@emdash-cms/blocks";
import { idsOf } from "../../../core/src/channels";
import { CHANNELS } from "../../../core/src/generated/data";
import { MAX, type Settings, visible } from "../../../core/src/settings";
import { formChoices, verdicts } from "./branch";
import { boxes, channelName, code, context, countries, draw, example, type Form, has, header, input, ltr, type Options, search, section, select, str, take, text, toggle, type Ui } from "./ui";

const lines = (v: unknown): string[] => str(v).split("\n").map((line) => line.trim()).filter(Boolean);
const slots = Array.from({ length: MAX.main }, (_, k) => k);

export const PAGE_FORMS = {
	business(ui: Ui): Form {
		const T = text(ui.lang);
		const { business } = ui.s;
		const names = new Intl.DateTimeFormat(ui.lang, { weekday: "long", timeZone: "UTC" });
		// 4 January 2026 was a Sunday.
		const day = (n: number) => [String(n), names.format(new Date(Date.UTC(2026, 0, 4 + n)))] as const;
		return {
			action: "business",
			fields: [
				input("name", T("Business name"), business.name),
				input("logo", T("Logo"), business.logo, "/logo.svg"),
				search("country", T("Country"), countries(ui.lang, T("Choose a country")), business.country),
				select("clock", T("Clock"), [["auto", T("As usual in the country")], ["12", ltr("9:00 AM – 5:00 PM")], ["24", ltr("9:00 – 17:00")]], business.clock),
				select("weekStart", T("First day of the week"), [["auto", T("As usual in the country")], day(0), day(1), day(6)], business.weekStart),
			],
			checked: { logo: "business.logo" },
			change: (draft, v) => take(draft.business, v, ["name", "logo", "country", "clock", "weekStart"]),
		};
	},

	channels(ui: Ui): Form {
		const T = text(ui.lang);
		const { business } = ui.s;
		const direct = ["telegram", "messenger"] as const;
		const social = idsOf("social");
		return {
			action: "channels",
			fields: [
				input("message", T("WhatsApp message to start with"), business.message, "", true),
				...direct.map((id) => input(id, channelName(ui.lang, id), business[id], example(ui.lang, id))),
				...social.map((id) => input(id, channelName(ui.lang, id), business.social[id] ?? "", example(ui.lang, id))),
				input("profiles", T("Other official profiles"), business.profiles.join("\n"), "", true),
			],
			checked: { ...Object.fromEntries(direct.map((id) => [id, `business.${id}`])), ...Object.fromEntries(social.map((id) => [id, `business.social.${id}`])) },
			change(draft, v) {
				take(draft.business, v, ["message", ...direct]);
				take(draft.business.social, v, social);
				if (has(v, "profiles")) draft.business.profiles = lines(v.profiles);
			},
		};
	},

	buttons(ui: Ui): Form {
		const T = text(ui.lang);
		const { business, main, maps } = ui.s;
		const choices: Options = [
			["", T("None")],
			...Object.keys(CHANNELS).filter((id) => CHANNELS[id]!.group !== "social").map((id) => [id, channelName(ui.lang, id)] as const),
			["form", T("Send a message (form)")],
		];
		return {
			action: "buttons",
			fields: [
				...slots.map((k) => select(`main${k}`, `${T("Main buttons")} (${k + 1})`, choices, main[k] ?? "")),
				boxes("maps", T("Directions"), Object.keys(maps).map((id) => [id, channelName(ui.lang, id)] as const), Object.keys(maps).filter((id) => maps[id])),
				select("form", T("Contact form"), [["", T("No form")], ...formChoices(ui)], business.form),
				{ ...input("formUrl", T("Address of the page with the form"), business.formUrl, "/contact"), condition: { field: "form", eq: "link" } },
			],
			checked: { formUrl: "business.formUrl" },
			change(draft, v) {
				take(draft.business, v, ["form", "formUrl"]);
				draft.main = slots.map((k) => (has(v, `main${k}`) ? str(v[`main${k}`]) : (draft.main[k] ?? ""))).filter(Boolean);
				const { maps: on } = v;
				if (Array.isArray(on)) for (const id of Object.keys(draft.maps)) draft.maps[id] = on.includes(id);
			},
		};
	},

	open(ui: Ui): Form {
		const T = text(ui.lang);
		const { open } = ui.s;
		return {
			action: "open",
			fields: [
				toggle("fabDesktop", T("Floating button on computers"), open.fabDesktop, T("Stays in the corner of every page.")),
				toggle("fabMobile", T("Floating button on phones"), open.fabMobile, T("Has its own height setting.")),
				toggle("anchors", T("Links and menu items"), open.anchors, T("Any link to #contact-hub opens the panel, with or without the floating button.")),
				select("rule", T("Pages with the floating button"), [["all", T("All pages")], ["only", T("Only on some")], ["except", T("All except some")]], open.rule),
				{ ...input("pages", T("Addresses of these pages, one per line"), open.pages.join("\n"), "/menu\n/blog/*", true), condition: { field: "rule", neq: "all" } },
			],
			change(draft, v) {
				take(draft.open, v, ["fabDesktop", "fabMobile", "anchors", "rule"]);
				if (has(v, "pages")) draft.open.pages = lines(v.pages);
			},
		};
	},

	design(ui: Ui): Form {
		const T = text(ui.lang);
		const { design, credit } = ui.s;
		const number = (action_id: string, label: string, initial_value: number) => ({ type: "number_input", action_id, label, initial_value, min: 8, max: 400 }) as const;
		return {
			action: "design",
			fields: [
				input("color", T("Color"), design.color, "#1a66e8"),
				select("shape", T("Shape"), [["pill", T("With text")], ["circle", T("Circle")], ["square", T("Square")]], design.shape),
				select("icon", T("Icon"), [["chat", T("Chat")], ["phone", T("Phone")], ["pin", T("Pin")], ["shop", T("Store")]], design.icon),
				input("label", T("Text"), design.label, T("Contact us")),
				select("size", T("Size"), [["s", T("Small")], ["m", T("Medium")], ["l", T("Large")]], design.size),
				select("side", T("Side"), [["auto", T("Automatic")], ["left", T("Left")], ["right", T("Right")]], design.side),
				number("bottomDesktop", T("Distance from the bottom, computers"), design.bottomDesktop),
				number("bottomMobile", T("Distance from the bottom, phones"), design.bottomMobile),
				select("theme", T("Light or dark"), [["light", T("Light")], ["dark", T("Dark")], ["auto", T("Automatic")]], design.theme),
				toggle("credit", T("Show “Powered by Rank+” at the bottom of the panel?"), credit, T("It is a small text link to our site. The plugin works the same either way.")),
			],
			change(draft, v) {
				const { color } = draft.design;
				take(draft.design, v, ["color", "shape", "icon", "label", "size", "side", "bottomDesktop", "bottomMobile", "theme"]);
				take(draft, v, ["credit"]);
				if (/^#[a-f0-9]{6}$/i.test(str(draft.design.color))) return;
				draft.design.color = color;
				return { color: T("This does not look right. Example: %s", ltr("#1a66e8")) };
			},
		};
	},
} satisfies Record<string, (ui: Ui) => Form>;

export type PageForm = keyof typeof PAGE_FORMS;

export function businessScreen(ui: Ui): Block[] {
	const T = text(ui.lang);
	const channels = PAGE_FORMS.channels(ui);
	const ids = ["business", "channels", "buttons"];
	return [
		header(T("Your business")),
		{
			type: "tab",
			default_tab: Math.max(0, ids.indexOf(ui.sent?.action ?? "")),
			panels: [
				{ label: T("Details"), blocks: [context(`${T("Country")}: ${T("Used to read local phone numbers.")}`), ...draw(ui, PAGE_FORMS.business(ui))] },
				{
					label: T("Channels"),
					blocks: [
						context(T("Shared by all branches.")),
						context(`${T("Other official profiles")}: ${T("One address per line. Visitors do not see these; they tell search engines that the profiles are yours.")}`),
						...draw(ui, channels),
						...verdicts(ui, channels),
					],
				},
				{
					label: T("Main buttons"),
					blocks: [
						context(T("Up to four large buttons at the top. While you are closed, WhatsApp or the form moves ahead of the phone.")),
						context(`${T("Contact form")}: ${T("Setup shows how to mark a form in your layout.")}`),
						...draw(ui, PAGE_FORMS.buttons(ui)),
					],
				},
			],
		},
	];
}

/** Links to branches past this many are left for the owner to write. */
const LINKS = 50;

function links(ui: Ui, s: Settings): string {
	const branches = visible(s);
	return ["#contact-hub", ...["hours", "order", "navigate", "form"].map((part) => `#contact-hub-${part}`), ...(branches.length > 1 ? branches.slice(0, LINKS).map((b) => `#contact-hub-branch-${b.slug}`) : [])].join("\n");
}

export function openScreen(ui: Ui): Block[] {
	const T = text(ui.lang);
	return [
		header(T("Ways to open")),
		context(T("Use one or all of them. Each works on its own.")),
		...draw(ui, PAGE_FORMS.open(ui)),
		section(T("Links you can use anywhere")),
		context(T("Put one of these in a menu, a button or an image. Add it to the end of a page address for ads, emails and QR codes.")),
		code(links(ui, ui.s)),
	];
}

export function designScreen(ui: Ui): Block[] {
	const T = text(ui.lang);
	return [
		header(T("Design")),
		context(T("The panel uses your site’s own font.")),
		context(`${T("Side")}: ${T("Automatic keeps it away from the accessibility button, else on the right.")}`),
		context(`${T("Light or dark")}: ${T("Automatic follows each visitor’s device.")}`),
		...draw(ui, PAGE_FORMS.design(ui)),
	];
}
