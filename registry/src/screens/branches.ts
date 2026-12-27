// The list of branches, a page of it at a time.

import type { Block } from "@emdash-cms/blocks";
import { ltr, actions, button, context, header, type Options, select, text, type Ui } from "./ui";
import { addressLine, type Branch, MAX_BRANCHES, mainIndex } from "../../../core/src/settings";
import type { Lang } from "../../../core/src/i18n";

/** EmDash's limit of 2,000 values in one screen would let through some 65. */
export const PER_PAGE = 50;

export const branchName = (lang: Lang, b: Branch): string => b.name || b.city || text(lang)("Branch");

export function branchesScreen({ lang, s }: Ui, near: number): Block[] {
	const T = text(lang);
	const total = s.branches.length;
	const from = Math.floor(Math.min(Math.max(0, near), total - 1) / PER_PAGE) * PER_PAGE;
	const main = s.branches[mainIndex(s)]!.id;
	const pages: Options = Array.from({ length: Math.ceil(total / PER_PAGE) }, (_, n) => {
		const first = n * PER_PAGE;
		return [String(first), ltr(`${first + 1}–${Math.min(total, first + PER_PAGE)} / ${total}`)];
	});
	const rows = s.branches.slice(from, from + PER_PAGE).map((b, k) => {
		const n = from + k;
		const items = [
			["duplicate", T("Duplicate")],
			...(b.id === main ? [] : [b.hidden ? ["show", T("Show")] : ["hide", T("Hide")]]),
			...(n > 0 ? [["up", T("Move up")]] : []),
			...(n < total - 1 ? [["down", T("Move down")]] : []),
		];
		return {
			name: branchName(lang, b),
			address: addressLine(b) || T("No address yet"),
			status: b.id === main ? T("Main") : b.hidden ? T("Hidden") : "",
			edit: button("edit", T("Edit"), `${b.id}/details`),
			more: { type: "menu", action_id: "row", label: T("More"), items: items.map(([act, label]) => ({ label, value: `${act}/${b.id}` })) },
		};
	});
	return [
		header(T("Branches")),
		context(T("The order here is the order visitors see.")),
		{
			type: "table",
			page_action_id: "list",
			columns: [
				{ key: "name", label: T("Name") },
				{ key: "address", label: T("Address") },
				{ key: "status", label: T("Status") },
				{ key: "edit", label: "", format: "element" },
				{ key: "more", label: "", format: "element" },
			],
			rows,
		},
		...(pages.length > 1 ? [actions(select("list", T("Branches"), pages, String(from)))] : []),
		total < MAX_BRANCHES ? actions(button("add", T("Add branch"), "", "primary")) : context(T("This is the most there can be: %s branches.", String(MAX_BRANCHES))),
	];
}
