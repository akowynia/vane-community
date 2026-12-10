/**
 * Shared prompt formatting instructions for Mermaid diagrams and GitHub-style callouts.
 * Used across both standard Search Writer and Deep Research synthesis pipelines.
 */

export const getMermaidPromptRules = (
  headingPrefix = '- **Mermaid Diagrams**:',
  subBulletIndent = '  ',
): string => {
  const b = `${subBulletIndent}*`;
  return [
    `${headingPrefix} When explaining multi-step processes, system architecture, lifecycles, decision flows, or algorithms, generate a clean, valid \`\`\`mermaid code block to visually anchor the explanation. NEVER draw ASCII-art or box-drawing diagrams in plain text or generic code blocks. Adhere strictly to these syntax rules:`,
    `${b} Supported diagram types: \`flowchart TD\` / \`flowchart LR\`, \`sequenceDiagram\`, \`stateDiagram-v2\`, \`classDiagram\`, \`erDiagram\`.`,
    `${b} For \`flowchart\` diagrams, ALWAYS enclose node labels in double quotes inside brackets/braces: e.g. \`node1["Step 1 (Setup)"]\`, \`cond{"Is Valid?"}\`, \`db[("PostgreSQL Database")]\`. Never leave unquoted text containing parentheses, colons, slashes, dashes, or special characters.`,
    `${b} Keep node and participant identifiers concise and alphanumeric without spaces (e.g. \`step_1\`, \`auth_service\`).`,
    `${b} Always close subgraphs with \`end\` and quote subgraph names: \`subgraph group1 ["Worker Pool"]\`.`,
    `${b} For \`sequenceDiagram\`, do NOT wrap participant aliases after \`as\` in double quotes (use \`participant A as assistant.py (Pi)\`, NOT \`participant A as "assistant.py (Pi)"\`), and avoid wrapping ordinary message labels after \`:\` in double quotes or embedding semicolons.`,
    `${b} Never embed raw HTML tags (\`<br>\`, \`<div>\`, \`<b>\`) or Markdown formatting (\`**bold**\`) inside labels, and NEVER place \`[number]\` citation markers inside Mermaid code blocks.`,
  ].join('\n');
};

export const getCalloutPromptRules = (
  headingPrefix = '- **GitHub-style Callouts**:',
  subBulletIndent = '  ',
): string => {
  const b = `${subBulletIndent}*`;
  return [
    `${headingPrefix} Use GitHub callouts for important callouts, definitions, tips, and warnings:`,
    `${b} \`> [!NOTE]\` for helpful background context, definitions, or non-obvious nuances.`,
    `${b} \`> [!TIP]\` for actionable best practices, optimizations, and shortcuts.`,
    `${b} \`> [!WARNING]\` for critical traps, breaking changes, safety warnings, or conflicting data.`,
  ].join('\n');
};
