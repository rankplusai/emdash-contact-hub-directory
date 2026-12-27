// What the screens share: small builders for Block Kit, EmDash's screens as
// data, and the rule for a form that was just sent. What people typed reaches
// a screen as plain text; EmDash's admin draws it.

import type { ActionElement, Block, FormField } from "@emdash-cms/blocks";
import { type Lang, tr } from "../../../core/src/i18n";
import type { Settings } from "../../../core/src/settings";

export type Values = Record<string, unknown>;

export interface Ui {
	lang: Lang;
	/** The draft. */
	s: Settings;
	/** The form this answer is for, when some of it was refused or it may keep its place. */
	sent?: Sent;
}

export interface Sent {
	action: string;
	blockId: unknown;
	values: Values;
	/** Fields that keep what was typed, though it was not stored. */
	typed: Set<string>;
	/** What is wrong, by the label of the field. */
	problems: string[];
}

export interface Form {
	action: string;
	fields: FormField[];
	/** The button's text; "Save" when there is none. */
	submit?: string;
	/** Fields whose value has a verdict, and its place in the draft. */
	checked?: Record<string, string>;
	/** Puts the values in the draft; answers what is wrong, by field. */
	change(draft: Settings, values: Values): Record<string, string> | void;
}

export const text = (lang: Lang) => (english: string, ...args: string[]) => tr(lang, english, ...args);
export { channelName, countries, example, ltr, verdict } from "../../../core/src/owner";

export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const has = (values: Values, key: string): boolean => Object.hasOwn(values, key);
/** Copies the values that were sent, and no other. */
export function take(target: object, values: Values, keys: readonly string[]): void {
	for (const key of keys) if (has(values, key)) (target as Values)[key] = values[key];
}

export const context = (line: string): Block => ({ type: "context", text: line });
export const section = (line: string): Block => ({ type: "section", text: line });
export const header = (line: string): Block => ({ type: "header", text: line });
export const code = (lines: string): Block => ({ type: "code", code: lines });
export const actions = (...elements: ActionElement[]): Block => ({ type: "actions", elements });
export const button = (action_id: string, label: string, value: string, style?: "primary" | "danger"): ActionElement => ({
	type: "button",
	action_id,
	label,
	value,
	...(style && { style }),
});

export const input = (action_id: string, label: string, initial_value: string, placeholder = "", multiline = false): FormField => ({
	type: "text_input",
	action_id,
	label,
	initial_value,
	...(placeholder && { placeholder }),
	...(multiline && { multiline }),
});
export const toggle = (action_id: string, label: string, initial_value: boolean, description?: string): FormField => ({
	type: "toggle",
	action_id,
	label,
	initial_value,
	...(description && { description }),
});
/** [value, label] */
export type Options = readonly (readonly [string, string])[];
const options = (list: Options) => list.map(([value, label]) => ({ value, label }));
export const select = (action_id: string, label: string, list: Options, initial_value: string): FormField => ({
	type: "select",
	action_id,
	label,
	options: options(list),
	initial_value,
});
/** A list long enough to search in. */
export const search = (action_id: string, label: string, list: Options, initial_value: string): FormField => ({
	type: "combobox",
	action_id,
	label,
	options: options(list),
	initial_value,
});
export const boxes = (action_id: string, label: string, list: Options, initial_value: string[]): FormField => ({
	type: "checkbox",
	action_id,
	label,
	options: options(list),
	initial_value,
});

/** Whether a field shows already what was sent. The order of ticked boxes does not matter. */
const same = (shown: unknown, sent: unknown): boolean =>
	Array.isArray(shown) && Array.isArray(sent) ? shown.length === sent.length && shown.every((item) => sent.includes(item)) : shown === sent;

/**
 * EmDash's admin keeps a form, with its typed values and the keyboard focus,
 * while its block_id stays the same. A new id makes it show what is stored. Only
 * the form that was just sent, and shows that already, keeps its id; and only
 * an id this file made is ever repeated.
 */
export function draw(ui: Ui, form: Form): Block[] {
	const T = text(ui.lang);
	const sent = ui.sent?.action === form.action ? ui.sent : undefined;
	const fields = form.fields.map((f) =>
		sent?.typed.has(f.action_id) && "initial_value" in f && typeof f.initial_value === "string" ? ({ ...f, initial_value: str(sent.values[f.action_id]) } as FormField) : f,
	);
	const kept = typeof sent?.blockId === "string" && /^form-\d{1,16}$/.test(sent.blockId) && fields.every((f) => "initial_value" in f && same(f.initial_value, sent.values[f.action_id]));
	return [
		...(sent?.problems.length ? [{ type: "banner", variant: "error", description: sent.problems.join("\n") } satisfies Block] : []),
		{
			type: "form",
			block_id: kept ? (sent.blockId as string) : `form-${Date.now()}`,
			fields,
			submit: { label: form.submit ?? T("Save"), action_id: form.action },
		},
	];
}
