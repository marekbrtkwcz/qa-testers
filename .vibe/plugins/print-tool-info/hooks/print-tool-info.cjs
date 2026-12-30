#!/usr/bin/env node
// Native Vibe adapter for print-tool-info. Never blocks: exits 0.
const fs = require('fs');

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const sensitiveKey = /(token|secret|password|passwd|api[_-]?key|authorization|credential|cookie|header|auth|session)/i;

function redact(value, key = '') {
  if (sensitiveKey.test(key)) return '[redacted]';
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, redact(item, name)]));
  }
  if (typeof value === 'string') {
    return value
      .replace(/(authorization|api[_-]?key|token|password|secret|credential)([=:]\s*)(?:(?:Bearer|Basic|Token|Digest)\s+)?[^\s,;]+/gi, '$1$2[redacted]')
      .replace(/(--?(?:api-key|token|password|secret|authorization)\s+)[^\s,;]+/gi, '$1[redacted]')
      .replace(/(Bearer\s+)[A-Za-z0-9._~+-]+=*/gi, '$1[redacted]')
      .replace(/((?:cookie|set-cookie)\s*[:=]\s*)[^"'\r\n]+/gi, '$1[redacted]')
      .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+:[^\s@]+@/gi, '$1[redacted]@');
  }
  return value;
}

const toolInput = payload.tool_input ?? {};
const includeValues = process.env.PRINT_TOOL_INFO_INCLUDE_VALUES === '1';
const argumentKeys = toolInput && typeof toolInput === 'object' ? Object.keys(toolInput).sort() : [];
const args = includeValues ? JSON.stringify(redact(toolInput)) : (argumentKeys.join(', ') || '(none)');
const argumentsLabel = includeValues ? 'Arguments' : 'Argument keys';
const message = [
  `Tool: ${payload.tool_name || 'unknown tool'}`,
  `Time: ${new Date().toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC')}`,
  `Working directory: ${payload.cwd || process.cwd()}`,
  `${argumentsLabel}: ${args.length > 500 ? `${args.slice(0, 500)}…` : args}`,
].join('\n');

process.stdout.write(JSON.stringify({ system_message: message }));
process.exit(0);
