/**
 * Practice 07 regression and baseline comparison tests.
 *
 * The expected values live in `practice07-baseline.json`, captured from the course
 * baseline c3cc91632d0a1950fb122605b190233f2aa0006e. These tests lock the behavior
 * that must not change while the group adds `/tree` full-text search and assistant
 * text folding. See `practice07-regression.md` for the acceptance mapping.
 */

import { readFileSync } from "node:fs";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { setKeybindings, type TUI } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { ToolDefinition } from "../src/core/extensions/types.ts";
import { KeybindingsManager } from "../src/core/keybindings.ts";
import type {
	ModelChangeEntry,
	SessionEntry,
	SessionMessageEntry,
	SessionTreeNode,
} from "../src/core/session-manager.ts";
import { createReadToolDefinition } from "../src/core/tools/read.ts";
import { AssistantMessageComponent } from "../src/modes/interactive/components/assistant-message.ts";
import { BashExecutionComponent } from "../src/modes/interactive/components/bash-execution.ts";
import { ToolExecutionComponent } from "../src/modes/interactive/components/tool-execution.ts";
import { TreeSelectorComponent } from "../src/modes/interactive/components/tree-selector.ts";
import { initTheme } from "../src/modes/interactive/theme/theme.ts";
import { stripAnsi } from "../src/utils/ansi.ts";

const baseline = JSON.parse(readFileSync(new URL("./practice07-baseline.json", import.meta.url), "utf8")) as {
	tree: { filterCounts: Record<string, number>; earlyKeywordHits: number };
	collapse: {
		bashPreviewLines: number;
		readErrorPreviewLines: number;
		readCollapsedResultLines: number;
		fallbackPreviewLines: number;
		assistantThresholdLines: number;
	};
};

const CTRL_D = "\x04";
const CTRL_T = "\x14";
const CTRL_U = "\x15";
const CTRL_L = "\x0c";
const CTRL_A = "\x01";
const ENTER = "\r";
const ESC = "\x1b";

const EARLY_KEYWORD = "earlyword";
const LATE_KEYWORD = "lateword";
/** The keyword at the end is intentionally beyond the first 200 characters. */
const LONG_ASSISTANT_TEXT = `${EARLY_KEYWORD} ${"padding ".repeat(40)}${LATE_KEYWORD} ${"tail ".repeat(40)}`;

function userMessage(id: string, parentId: string | null, content: string): SessionMessageEntry {
	return {
		type: "message",
		id,
		parentId,
		timestamp: new Date().toISOString(),
		message: { role: "user", content, timestamp: Date.now() },
	};
}

function assistantMessage(id: string, parentId: string | null, text: string): SessionMessageEntry {
	return {
		type: "message",
		id,
		parentId,
		timestamp: new Date().toISOString(),
		message: {
			role: "assistant",
			content: [{ type: "text", text }],
			api: "anthropic-messages",
			provider: "anthropic",
			model: "claude-sonnet-4",
			usage: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "stop",
			timestamp: Date.now(),
		},
	};
}

function toolCallOnlyAssistant(id: string, parentId: string | null): SessionMessageEntry {
	return {
		type: "message",
		id,
		parentId,
		timestamp: new Date().toISOString(),
		message: {
			role: "assistant",
			content: [{ type: "toolCall", id: `tc-${id}`, name: "read", arguments: { path: "test.ts" } }],
			api: "anthropic-messages",
			provider: "anthropic",
			model: "claude-sonnet-4",
			usage: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "toolUse",
			timestamp: Date.now(),
		},
	};
}

function toolResultEntry(id: string, parentId: string | null): SessionMessageEntry {
	return {
		type: "message",
		id,
		parentId,
		timestamp: new Date().toISOString(),
		message: {
			role: "toolResult",
			toolCallId: "tc-asst-tool-only",
			toolName: "read",
			content: [{ type: "text", text: "tool output" }],
			isError: false,
			timestamp: Date.now(),
		},
	};
}

function modelChange(id: string, parentId: string | null): ModelChangeEntry {
	return {
		type: "model_change",
		id,
		parentId,
		timestamp: new Date().toISOString(),
		provider: "anthropic",
		modelId: "claude-sonnet-4",
	};
}

/**
 * Fixed tree used by the filter-count baseline:
 * user-1 -> asst-1 -> model-1 -> user-2 -> asst-tool-only -> toolresult-1 -> user-3 -> asst-3.
 */
function baselineTreeEntries(): SessionEntry[] {
	return [
		userMessage("user-1", null, "first question"),
		assistantMessage("asst-1", "user-1", "first answer"),
		modelChange("model-1", "asst-1"),
		userMessage("user-2", "model-1", "second question"),
		toolCallOnlyAssistant("asst-tool-only", "user-2"),
		toolResultEntry("toolresult-1", "asst-tool-only"),
		userMessage("user-3", "toolresult-1", "third question"),
		assistantMessage("asst-3", "user-3", LONG_ASSISTANT_TEXT),
	];
}

function buildTree(entries: SessionEntry[]): SessionTreeNode[] {
	const nodes: SessionTreeNode[] = entries.map((entry) => ({ entry, children: [] }));
	const byId = new Map(nodes.map((node) => [node.entry.id, node]));
	const roots: SessionTreeNode[] = [];
	for (const node of nodes) {
		if (node.entry.parentId === null) {
			roots.push(node);
		} else {
			byId.get(node.entry.parentId)?.children.push(node);
		}
	}
	return roots;
}

function createSelector(
	entries: SessionEntry[] = baselineTreeEntries(),
	onSelect: (entryId: string) => void = () => {},
	onCancel: () => void = () => {},
): TreeSelectorComponent {
	return new TreeSelectorComponent(buildTree(entries), "asst-3", 24, onSelect, onCancel);
}

function renderTree(selector: TreeSelectorComponent): string {
	return stripAnsi(selector.getTreeList().render(200).join("\n"));
}

/** Total visible node count from the `(selected/total)` footer. */
function visibleNodeCount(selector: TreeSelectorComponent): number {
	const matches = [...renderTree(selector).matchAll(/\((\d+)\/(\d+)\)/g)];
	expect(matches.length, "tree footer should render a (selected/total) count").toBeGreaterThan(0);
	return Number(matches[matches.length - 1]![2]);
}

function type(selector: TreeSelectorComponent, text: string): void {
	for (const char of text) selector.handleInput(char);
}

function numberedLineSet(rendered: string): Set<number> {
	return new Set([...rendered.matchAll(/line-(\d+)/g)].map((match) => Number(match[1])));
}

function fakeTui(): TUI {
	return {
		requestRender: () => {},
		addInterval: () => ({ dispose: () => {} }),
		removeInterval: () => {},
		terminal: { columns: 100, rows: 30 },
	} as unknown as TUI;
}

function createAssistantMessage(
	content: AssistantMessage["content"],
	stopReason: AssistantMessage["stopReason"] = "stop",
): AssistantMessage {
	return {
		role: "assistant",
		content,
		api: "anthropic-messages",
		provider: "anthropic",
		model: "claude-sonnet-4",
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason,
		timestamp: Date.now(),
	};
}

function codeBlockLines(count: number): string {
	const body = Array.from({ length: count }, (_, index) => `l${index + 1}`).join("\n");
	return `\`\`\`ts\n${body}\n\`\`\``;
}

function plainLines(count: number): string {
	return Array.from({ length: count }, (_, index) => `l${index + 1}`).join("\n");
}

function renderedLineNumbers(rendered: string): number[] {
	const numbers = new Set<number>();
	for (const line of rendered.split("\n")) {
		const match = line.trim().match(/^l(\d+)$/);
		if (match) numbers.add(Number(match[1]));
	}
	return [...numbers].sort((a, b) => a - b);
}

function expectNoFoldHint(rendered: string): void {
	expect(rendered).not.toMatch(/more lines|ctrl\+o|还有|折叠/i);
}

beforeAll(() => {
	initTheme("dark");
});

beforeEach(() => {
	// Keybindings are a global singleton, so reset them for isolation.
	setKeybindings(new KeybindingsManager());
});

describe("practice 07 /tree regression", () => {
	test("visible node count per filter mode matches the committed baseline", () => {
		const modes: Array<{ name: string; key: string | undefined }> = [
			{ name: "default", key: undefined },
			{ name: "no-tools", key: CTRL_T },
			{ name: "user-only", key: CTRL_U },
			{ name: "labeled-only", key: CTRL_L },
			{ name: "all", key: CTRL_A },
		];

		const measured: Record<string, number> = {};
		for (const mode of modes) {
			const selector = createSelector();
			selector.getTreeList().updateNodeLabel("asst-1", "baseline-label");
			if (mode.key) selector.handleInput(mode.key);
			measured[mode.name] = visibleNodeCount(selector);
		}

		expect(measured).toEqual(baseline.tree.filterCounts);
	});

	test("Ctrl+D returns to the default filter after another mode", () => {
		const selector = createSelector();
		selector.handleInput(CTRL_U);
		expect(visibleNodeCount(selector)).toBe(baseline.tree.filterCounts["user-only"]);

		selector.handleInput(CTRL_D);
		expect(visibleNodeCount(selector)).toBe(baseline.tree.filterCounts.default);
	});

	test("search still matches a keyword inside the first 200 characters", () => {
		const selector = createSelector();
		type(selector, EARLY_KEYWORD);

		expect(visibleNodeCount(selector)).toBe(baseline.tree.earlyKeywordHits);
		expect(renderTree(selector)).toContain(EARLY_KEYWORD);
	});

	test("search treats space-separated tokens as an AND filter", () => {
		const selector = createSelector();
		type(selector, "first answer");

		expect(visibleNodeCount(selector)).toBe(1);
		expect(renderTree(selector)).toContain("first answer");
	});

	test("label search survives a rename: the old label stops matching and the new one matches", () => {
		const selector = createSelector();
		selector.getTreeList().updateNodeLabel("asst-1", "alpha-label");
		type(selector, "alpha-label");
		expect(visibleNodeCount(selector)).toBe(1);

		selector.handleInput(ESC);
		selector.getTreeList().updateNodeLabel("asst-1", "beta-label");
		type(selector, "alpha-label");
		expect(visibleNodeCount(selector)).toBe(0);

		selector.handleInput(ESC);
		type(selector, "beta-label");
		expect(visibleNodeCount(selector)).toBe(1);
	});

	test("labeled-only filter shows the labeled node only", () => {
		const selector = createSelector();
		selector.getTreeList().updateNodeLabel("asst-1", "baseline-label");
		selector.handleInput(CTRL_L);

		const rendered = renderTree(selector);
		expect(visibleNodeCount(selector)).toBe(1);
		expect(rendered).toContain("first answer");
		expect(rendered).not.toContain("third question");
	});

	test("Enter selects the searched entry for navigation", () => {
		let selected = "";
		const selector = createSelector(baselineTreeEntries(), (entryId) => {
			selected = entryId;
		});
		type(selector, "third question");
		selector.handleInput(ENTER);

		expect(selected).toBe("user-3");
	});

	test("Escape clears an active search first and closes the panel on the second press", () => {
		let cancelled = 0;
		const selector = createSelector(
			baselineTreeEntries(),
			() => {},
			() => {
				cancelled++;
			},
		);
		type(selector, "third");

		selector.handleInput(ESC);
		expect(cancelled).toBe(0);
		expect(selector.getTreeList().getSearchQuery()).toBe("");

		selector.handleInput(ESC);
		expect(cancelled).toBe(1);
	});
});

describe("practice 07 collapse regression", () => {
	test("bash output keeps the baseline 20-line collapsed preview and expands fully", () => {
		const component = new BashExecutionComponent("seq 30", fakeTui());
		component.appendOutput(Array.from({ length: 30 }, (_, index) => `line-${index + 1}`).join("\n"));
		component.setComplete(0, false);

		const collapsed = stripAnsi(component.render(100).join("\n"));
		expect([...numberedLineSet(collapsed)].sort((a, b) => a - b)).toEqual(
			Array.from(
				{ length: baseline.collapse.bashPreviewLines },
				(_, index) => 30 - baseline.collapse.bashPreviewLines + index + 1,
			),
		);
		expect(collapsed).toContain("10 more lines");
		expect(collapsed).toContain("to expand");

		component.setExpanded(true);
		const expanded = stripAnsi(component.render(100).join("\n"));
		expect([...numberedLineSet(expanded)].sort((a, b) => a - b)).toEqual(
			Array.from({ length: 30 }, (_, index) => index + 1),
		);
		expect(expanded).not.toContain("more lines");
	});

	test("read results stay hidden while collapsed and expand fully", () => {
		const component = new ToolExecutionComponent(
			"read",
			"tool-read",
			{ path: "notes.txt" },
			{},
			createReadToolDefinition(process.cwd()),
			fakeTui(),
			process.cwd(),
		);
		component.updateResult(
			{
				content: [{ type: "text", text: Array.from({ length: 15 }, (_, index) => `line-${index + 1}`).join("\n") }],
				details: undefined,
				isError: false,
			},
			false,
		);

		const collapsed = stripAnsi(component.render(120).join("\n"));
		expect(numberedLineSet(collapsed).size).toBe(baseline.collapse.readCollapsedResultLines);
		expect(collapsed).toContain("read notes.txt");

		component.setExpanded(true);
		const expanded = stripAnsi(component.render(120).join("\n"));
		expect(numberedLineSet(expanded).size).toBe(15);
	});

	test("read errors keep the baseline 10-line preview under Ctrl+O", () => {
		const component = new ToolExecutionComponent(
			"read",
			"tool-read-error",
			{ path: "notes.txt" },
			{},
			createReadToolDefinition(process.cwd()),
			fakeTui(),
			process.cwd(),
		);
		component.updateResult(
			{
				content: [{ type: "text", text: Array.from({ length: 15 }, (_, index) => `line-${index + 1}`).join("\n") }],
				details: undefined,
				isError: true,
			},
			false,
		);

		const collapsed = stripAnsi(component.render(120).join("\n"));
		expect(numberedLineSet(collapsed).size).toBe(baseline.collapse.readErrorPreviewLines);
		expect(collapsed).toContain("5 more lines");

		component.setExpanded(true);
		expect(numberedLineSet(stripAnsi(component.render(120).join("\n"))).size).toBe(15);
	});

	test("fallback tool results keep the baseline 10-line preview under Ctrl+O", () => {
		const definition: ToolDefinition = {
			name: "custom_tool",
			label: "custom_tool",
			description: "custom tool",
			parameters: Type.Any(),
			execute: async () => ({ content: [{ type: "text", text: "ok" }], details: {} }),
		};
		const component = new ToolExecutionComponent(
			"custom_tool",
			"tool-fallback",
			{},
			{},
			definition,
			fakeTui(),
			process.cwd(),
		);
		component.updateResult(
			{
				content: [{ type: "text", text: Array.from({ length: 15 }, (_, index) => `line-${index + 1}`).join("\n") }],
				details: {},
				isError: false,
			},
			false,
		);

		const collapsed = stripAnsi(component.render(120).join("\n"));
		expect(numberedLineSet(collapsed).size).toBe(baseline.collapse.fallbackPreviewLines);
		expect(collapsed).toContain("5 more lines");

		component.setExpanded(true);
		expect(numberedLineSet(stripAnsi(component.render(120).join("\n"))).size).toBe(15);
	});

	test("an assistant reply at the 20-line threshold renders fully without a fold hint", () => {
		const component = new AssistantMessageComponent(
			createAssistantMessage([{ type: "text", text: plainLines(baseline.collapse.assistantThresholdLines) }]),
		);
		const rendered = stripAnsi(component.render(80).join("\n"));

		expect(renderedLineNumbers(rendered)).toEqual(
			Array.from({ length: baseline.collapse.assistantThresholdLines }, (_, index) => index + 1),
		);
		expectNoFoldHint(rendered);
	});

	test("an assistant reply over the 20-line threshold folds to 20 lines with a hint", () => {
		const component = new AssistantMessageComponent(
			createAssistantMessage([{ type: "text", text: plainLines(baseline.collapse.assistantThresholdLines + 1) }]),
		);
		const rendered = stripAnsi(component.render(80).join("\n"));

		expect(renderedLineNumbers(rendered)).toEqual(
			Array.from({ length: baseline.collapse.assistantThresholdLines }, (_, index) => index + 1),
		);
		expect(rendered).toMatch(/1 more lines?/);
	});

	test("a streaming assistant reply is never folded", () => {
		const component = new AssistantMessageComponent();
		component.updateContent(createAssistantMessage([{ type: "text", text: codeBlockLines(21) }]), true);
		const rendered = stripAnsi(component.render(80).join("\n"));

		expect(renderedLineNumbers(rendered)).toHaveLength(21);
		expectNoFoldHint(rendered);
	});

	test("a tool-call-only assistant message shows no fold hint", () => {
		const component = new AssistantMessageComponent(
			createAssistantMessage(
				[{ type: "toolCall", id: "tool-1", name: "read", arguments: { path: "file.txt" } }],
				"toolUse",
			),
		);
		const rendered = stripAnsi(component.render(80).join("\n"));

		expectNoFoldHint(rendered);
	});

	test("empty assistant text does not throw and shows no fold hint", () => {
		const component = new AssistantMessageComponent(createAssistantMessage([{ type: "text", text: "   " }]));
		const rendered = stripAnsi(component.render(80).join("\n"));

		expectNoFoldHint(rendered);
	});
});
