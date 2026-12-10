import type { Component } from "../tui.ts";
import { visibleWidth } from "../utils.ts";
import { type DefaultTextStyle, Markdown, type MarkdownOptions, type MarkdownTheme } from "./markdown.ts";

/** Default number of rendered lines kept visible while collapsed. */
export const DEFAULT_COLLAPSED_LINES = 10;

export interface CollapsibleMarkdownOptions extends MarkdownOptions {
	/** Number of rendered lines kept visible while collapsed (default: 10). */
	collapsedLines?: number;
	/** Start expanded (default: false). */
	expanded?: boolean;
	/**
	 * Build the hint line appended while collapsed. Receives the number of hidden lines.
	 * Defaults to `... (N more lines, ctrl+o to expand)`.
	 */
	hintFor?: (hiddenLines: number) => string;
	/** Style applied to the hint line (default: dim). */
	hintStyle?: (text: string) => string;
}

const defaultHint = (hiddenLines: number): string => `... (${hiddenLines} more lines, ctrl+o to expand)`;

/**
 * Markdown component that limits long content to a preview while collapsed.
 *
 * Collapsed rendering shows the first `collapsedLines` rendered lines followed by one hint line; short content that
 * fits within the limit renders unchanged. Call `setExpanded(true)` (or `toggleExpanded()`) to show the full Markdown,
 * mirroring how `ToolExecutionComponent.setExpanded` toggles tool output.
 */
export class CollapsibleMarkdown implements Component {
	private markdown: Markdown;
	private collapsedLines: number;
	private expanded: boolean;
	private hintFor: (hiddenLines: number) => string;
	private hintStyle: (text: string) => string;

	constructor(
		text: string,
		paddingX: number,
		paddingY: number,
		theme: MarkdownTheme,
		defaultTextStyle?: DefaultTextStyle,
		options: CollapsibleMarkdownOptions = {},
	) {
		const { collapsedLines, expanded, hintFor, hintStyle, ...markdownOptions } = options;
		this.markdown = new Markdown(text, paddingX, paddingY, theme, defaultTextStyle, markdownOptions);
		this.collapsedLines = Math.max(0, collapsedLines ?? DEFAULT_COLLAPSED_LINES);
		this.expanded = expanded ?? false;
		this.hintFor = hintFor ?? defaultHint;
		this.hintStyle = hintStyle ?? ((value: string) => `\x1b[2m${value}\x1b[0m`);
	}

	setText(text: string): void {
		this.markdown.setText(text);
	}

	invalidate(): void {
		this.markdown.invalidate();
	}

	/** Whether the full content is currently shown. */
	isExpanded(): boolean {
		return this.expanded;
	}

	/** Show the full content (`true`) or the collapsed preview (`false`). */
	setExpanded(expanded: boolean): void {
		this.expanded = expanded;
	}

	/** Flip between the collapsed preview and the full content. */
	toggleExpanded(): void {
		this.expanded = !this.expanded;
	}

	render(width: number): string[] {
		const lines = this.markdown.render(width);
		if (this.expanded || lines.length <= this.collapsedLines) {
			return lines;
		}
		const visible = lines.slice(0, this.collapsedLines);
		visible.push(this.renderHint(width, lines.length - visible.length));
		return visible;
	}

	private renderHint(width: number, hiddenLines: number): string {
		const text = this.hintStyle(this.hintFor(hiddenLines));
		const paddingNeeded = Math.max(0, width - visibleWidth(text));
		return text + " ".repeat(paddingNeeded);
	}
}
