import { debugLog } from "./debugLogging";

const regexCache = new Map<string, RegExp>();

// Templater-inspired syntax patterns
const TEMPLATER_PATTERNS = {
	// <%* ... %> for JavaScript execution blocks (for future extensibility)
	execution: /<%\*([\s\S]*?)%>/g,
	// <% jira.field %> for simple field access
	simpleField: /<%\s*jira\.(\w+)\s*%>/g,
	// <% jira.section("name") %> for section content
	section: /<%\s*jira\.section\(['"]([^'"]+)['"]\)\s*%>/g,
	// <% jira.line("name") %> for line content
	line: /<%\s*jira\.line\(['"]([^'"]+)['"]\)\s*%>/g,
	// <% jira.inline("name") %> for inline content
	inline: /<%\s*jira\.inline\(['"]([^'"]+)['"]\)\s*%>/g,
	// <% if jira.field %> ... <% endif %> for conditionals
	conditional: /<%\s*if\s+jira\.(\w+)\s*%>([\s\S]*?)<%\s*endif\s*%>/g,
	// Legacy backtick support for backward compatibility
	legacySection: /`jira-sync-section-(\w+)`/g,
	legacyLine: /`jira-sync-line-(\w+)`/g,
	legacyInline: /`jira-sync-inline-start-(\w+)`([\s\S]*?)`jira-sync-inline-end`/g
};

function getRegex(type: "section" | "line" | "inline", name: string): RegExp {
	const key = `${type}:${name}`;
	if (regexCache.has(key)) return regexCache.get(key)!;

	let regex: RegExp;
	switch (type) {
		case "section":
			regex = new RegExp(
				`\`jira-sync-section-${name}\`([\\s\\S]*?)\\n?([\\s\\S]*?)(?=\\n#+ |\\n[^\\n]*\`jira-sync-|$)`,
				"g"
			);
			break;
		case "line":
			regex = new RegExp(
				`\`jira-sync-line-${name}\` *(.*?)(?=\\n|$)`,
				"g"
			);
			break;
		case "inline":
			regex = new RegExp(
				`\`jira-sync-inline-start-${name}\`([\\s\\S]*?)\`jira-sync-inline-end\``,
				"g"
			);
			break;
	}

	regexCache.set(key, regex);
	return regex;
}

function updateJiraSyncBlock(
	fileContent: string,
	type: "section" | "line" | "inline",
	name: string,
	content: string,
	force: boolean
): string {
	const regex = getRegex(type, name);

	let newBlock: string;
	switch (type) {
		case "section":
			newBlock = `\`jira-sync-section-${name}\`\n${content}`;
			break;
		case "line":
			newBlock = `\`jira-sync-line-${name}\`${content.split("\n")[0]}`;
			break;
		case "inline":
			newBlock = `\`jira-sync-inline-start-${name}\`${content}\`jira-sync-inline-end\``;
			break;
	}

	const updated = fileContent.replace(regex, () => newBlock);
	if (updated !== fileContent) return updated;

	if (force) {
		return fileContent + `\n${newBlock}`;
	}

	return fileContent;
}

export function updateJiraSyncContent(
	fileContent: string,
	sectionName: string,
	markdownContent: string,
	force: boolean = false
): string {
	fileContent = updateJiraSyncBlock(fileContent, "section", sectionName, markdownContent, force);
	fileContent = updateJiraSyncBlock(fileContent, "line", sectionName, markdownContent, force);
	fileContent = updateJiraSyncBlock(fileContent, "inline", sectionName, markdownContent, force);
	return fileContent;
}

function extractValues(
	fileContent: string,
	type: "section" | "line" | "inline"
): Record<string, string> {
	const regex = getRegex(type, "([\\w-]+)");
	const values: Record<string, string> = {};

	let match;
	while ((match = regex.exec(fileContent)) !== null) {
		switch (type) {
			case "section":
				values[match[1]] = (match[3] || "").trim();
				break;
			case "line":
				values[match[1]] = (match[2] || "").trim();
				break;
			case "inline":
				values[match[1]] = (match[2] || "").trim();
				break;
		}
	}

	return values;
}

export function extractAllJiraSyncValuesFromContent(
	fileContent: string
): Record<string, string> {
	const sections = extractValues(fileContent, "section");
	const lines = extractValues(fileContent, "line");
	const inlines = extractValues(fileContent, "inline");

	const result = { ...sections, ...lines, ...inlines };
	debugLog(`extracted content from file: ${JSON.stringify(result)}`);
	return result;
}

/**
 * Enhanced template variable replacement with Templater-inspired syntax
 */
export function processTemplateVariables(
	content: string,
	variables: Record<string, string>
): string {
	let processed = content;

	// Process simple field access: <% jira.fieldName %>
	processed = processed.replace(TEMPLATER_PATTERNS.simpleField, (match, fieldName) => {
		return variables[fieldName] || match;
	});

	// Process section content: <% jira.section("name") %>
	processed = processed.replace(TEMPLATER_PATTERNS.section, (match, sectionName) => {
		return variables[sectionName] || match;
	});

	// Process line content: <% jira.line("name") %>
	processed = processed.replace(TEMPLATER_PATTERNS.line, (match, lineName) => {
		return variables[lineName] || match;
	});

	// Process inline content: <% jira.inline("name") %>
	processed = processed.replace(TEMPLATER_PATTERNS.inline, (match, inlineName) => {
		return variables[inlineName] || match;
	});

	// Process conditionals: <% if jira.field %> ... <% endif %>
	processed = processed.replace(TEMPLATER_PATTERNS.conditional, (match, fieldName, content) => {
		const fieldValue = variables[fieldName];
		// Show content if field exists and is not empty
		if (fieldValue && fieldValue.trim() !== '') {
			return content;
		}
		return ''; // Hide content if field is empty or doesn't exist
	});

	// Legacy support: Replace template variables like {{variableName}} with actual values
	processed = processed.replace(/\{\{([^{}]+)\}\}/g, (match, varName) => {
		const trimmedName = varName.trim();
		if (variables.hasOwnProperty(trimmedName)) {
			const value = variables[trimmedName];
			// Handle special cases for markdown content
			if (trimmedName.toLowerCase().includes('url') || trimmedName.toLowerCase().includes('link')) {
				// For URLs, ensure no extra backticks or formatting issues
				return value.replace(/`/g, '');
			}
			return value;
		}
		return match; // Keep placeholder if variable not found
	});

	return processed;
}

/**
 * Render content with both new Templater-inspired syntax and legacy backtick syntax
 */
export function renderJiraSyncContent(
	fileContent: string,
	variables?: Record<string, string>
): string {
	let rendered = fileContent;
	
	// First, process template variables if provided
	if (variables) {
		rendered = processTemplateVariables(rendered, variables);
	}
	
	// Remove legacy jira-sync placeholders, keeping only the content
	// Section: `jira-sync-section-<name>`\n<content>
	rendered = rendered.replace(/`jira-sync-section-[\w-]+`\n?([\s\S]*?)(?=\n#+ |\n[^\n]*`jira-sync-|$)/g, (match, content) => {
		return content ? content.trim() : '';
	});
	
	// Line: `jira-sync-line-<name>`<content>
	rendered = rendered.replace(/`jira-sync-line-[\w-]+`\s*(.*?)(?=\n|$)/g, (match, content) => {
		return content ? content.trim() : '';
	});
	
	// Inline: `jira-sync-inline-start-<name>`<content>`jira-sync-inline-end`
	rendered = rendered.replace(/`jira-sync-inline-start-[\w-]+`([\s\S]*?)`jira-sync-inline-end`/g, (match, content) => {
		return content ? content.trim() : '';
	});
	
	// Clean up any remaining orphaned backticks from malformed placeholders
	rendered = rendered.replace(/`jira-sync-\w+-[\w-]*`/g, '');
	
	return rendered;
}

/**
 * Create a new template block using Templater-inspired syntax
 */
export function createTemplaterStyleBlock(
	type: "section" | "line" | "inline",
	name: string,
	defaultContent: string = ""
): string {
	switch (type) {
		case "section":
			return `<% jira.section("${name}") %>\n${defaultContent}`;
		case "line":
			return `<% jira.line("${name}") %>${defaultContent}`;
		case "inline":
			return `<% jira.inline("${name}") %>${defaultContent}`;
	}
}

/**
 * Convert legacy backtick syntax to new Templater-inspired syntax
 */
export function migrateLegacyToTemplaterSyntax(content: string): string {
	let migrated = content;
	
	// Convert legacy section syntax
	migrated = migrated.replace(/`jira-sync-section-(\w+)`/g, '<% jira.section("$1") %>');
	
	// Convert legacy line syntax
	migrated = migrated.replace(/`jira-sync-line-(\w+)`/g, '<% jira.line("$1") %>');
	
	// Convert legacy inline syntax
	migrated = migrated.replace(/`jira-sync-inline-start-(\w+)`([\s\S]*?)`jira-sync-inline-end`/g, 
		'<% jira.inline("$1") %>$2');
	
	return migrated;
}

/**
 * Optional: Templater integration hook (if Templater is available)
 * This provides a bridge for users who want to use both systems
 */
export async function processWithTemplaterIfAvailable(
	content: string,
	plugin: any,
	file?: any
): Promise<string> {
	// Check if Templater plugin is available
	const templaterPlugin = (plugin.app as any).plugins?.plugins?.['templater-obsidian'];
	
	if (templaterPlugin && file) {
		try {
			// Use Templater's API to process the content
			const templater = templaterPlugin.templater;
			if (templater && templater.parse_template) {
				return await templater.parse_template(content, file);
			}
		} catch (error) {
			console.warn('Templater processing failed, falling back to regex:', error);
		}
	}
	
	return content; // Return unchanged if Templater not available
}

