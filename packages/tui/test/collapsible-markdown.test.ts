import assert from "node:assert";
import { describe, it } from "node:test";
import {
	CollapsibleMarkdown,
	DEFAULT_COLLAPSED_LINES,
} from "../src/components/collapsible-markdown.ts";
import { Markdown } from "../src/components/markdown.ts";
import { visibleWidth } from "../src/utils.ts";
import { defaultMarkdownTheme } from "./test-themes.ts";

function stripAnsi(line: string): string {
	return line.replace(/\x1b\[[0-9;]*m/g, "");
}

function nonEmptyLines(lines: string[]): string[] {
	return lines.map((line) => stripAnsi(line).trim()).filter((line) => line !== "");
}

const LONG_CODE_BLOCK = ["```ts", ...Array.from({ length: 20 }, (_, i) => `const value${i} = ${i};`), "```"].join(
	"\n",
);

describe("CollapsibleMarkdown", () => {
	it("collapses long content to the preview line count plus a hint line", () => {
		const markdown = new CollapsibleMarkdown(LONG_CODE_BLOCK, 0, 0, defaultMarkdownTheme);
		const lines = markdown.render(80);

		assert.strictEqual(lines.length, DEFAULT_COLLAPSED_LINES + 1);
		assert.strictEqual(stripAnsi(lines.at(-1) ?? "").trim().startsWith("... ("), true);
		assert.match(stripAnsi(lines.at(-1) ?? ""), /more lines, ctrl\+o to expand/);
	});

	it("reports the number of hidden lines in the hint", () => {
		const markdown = new CollapsibleMarkdown(LONG_CODE_BLOCK, 0, 0, defaultMarkdownTheme, undefined, {
			collapsedLines: 5,
			hintFor: (hidden) => `[collapsed: ${hidden}]`,
		});
		const lines = markdown.render(80);
		const full = new Markdown(LONG_CODE_BLOCK, 0, 0, defaultMarkdownTheme).render(80);

		assert.strictEqual(lines.length, 6);
		assert.deepStrictEqual(nonEmptyLines(lines.slice(0, 5)), nonEmptyLines(full.slice(0, 5)));
		assert.strictEqual(stripAnsi(lines[5] ?? "").trim(), `[collapsed: ${full.length - 5}]`);
	});

	it("renders unchanged content when it fits within the limit", () => {
		const text = "# Title\n\nshort body";
		const collapsible = new CollapsibleMarkdown(text, 0, 0, defaultMarkdownTheme);
		const plain = new Markdown(text, 0, 0, defaultMarkdownTheme);

		assert.deepStrictEqual(collapsible.render(80), plain.render(80));
		assert.strictEqual(collapsible.isExpanded(), false);
	});

	it("shows the full content after setExpanded(true) and collapses again on toggle", () => {
		const collapsible = new CollapsibleMarkdown(LONG_CODE_BLOCK, 0, 0, defaultMarkdownTheme);
		const full = new Markdown(LONG_CODE_BLOCK, 0, 0, defaultMarkdownTheme).render(80);

		collapsible.setExpanded(true);
		assert.strictEqual(collapsible.isExpanded(), true);
		assert.deepStrictEqual(collapsible.render(80), full);

		collapsible.toggleExpanded();
		assert.strictEqual(collapsible.isExpanded(), false);
		const collapsed = collapsible.render(80);
		assert.strictEqual(collapsed.length, DEFAULT_COLLAPSED_LINES + 1);
		assert.deepStrictEqual(collapsed.slice(0, DEFAULT_COLLAPSED_LINES), full.slice(0, DEFAULT_COLLAPSED_LINES));
	});

	it("keeps the collapsed preview in sync with setText", () => {
		const collapsible = new CollapsibleMarkdown("short", 0, 0, defaultMarkdownTheme);
		assert.deepStrictEqual(collapsible.render(80), new Markdown("short", 0, 0, defaultMarkdownTheme).render(80));

		collapsible.setText(LONG_CODE_BLOCK);
		const lines = collapsible.render(80);
		assert.strictEqual(lines.length, DEFAULT_COLLAPSED_LINES + 1);
		assert.match(stripAnsi(lines.at(-1) ?? ""), /more lines/);
	});

	it("pads the hint line to the full width", () => {
		const markdown = new CollapsibleMarkdown(LONG_CODE_BLOCK, 2, 0, defaultMarkdownTheme);
		const lines = markdown.render(60);
		assert.strictEqual(visibleWidth(lines.at(-1) ?? ""), 60);
	});

	it("applies the configured hint style", () => {
		const markdown = new CollapsibleMarkdown(LONG_CODE_BLOCK, 0, 0, defaultMarkdownTheme, undefined, {
			collapsedLines: 3,
			hintFor: () => "hint",
			hintStyle: (text) => `\x1b[31m${text}\x1b[0m`,
		});
		const hint = markdown.render(40).at(-1) ?? "";
		assert.strictEqual(stripAnsi(hint).trim(), "hint");
		assert.match(hint, /\x1b\[31m/, "uses the configured red style");
	});

	it("does not add a hint when content has exactly the preview line count", () => {
		const exact = ["```ts", ...Array.from({ length: DEFAULT_COLLAPSED_LINES - 2 }, (_, i) => `let v${i} = ${i};`), "```"].join("\n");
		const plainLines = new Markdown(exact, 0, 0, defaultMarkdownTheme).render(80);
		const markdown = new CollapsibleMarkdown(exact, 0, 0, defaultMarkdownTheme);

		assert.strictEqual(plainLines.length, DEFAULT_COLLAPSED_LINES);
		assert.deepStrictEqual(markdown.render(80), plainLines);
	});
});
