export interface LangOption {
  value: string
  label: string
}

export const LANG_OPTIONS: LangOption[] = [
  { value: 'auto', label: '自动识别' },
  { value: 'text', label: '纯文本' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'python', label: 'Python' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'tsx', label: 'TSX / JSX' },
  { value: 'java', label: 'Java' },
  { value: 'kotlin', label: 'Kotlin' },
  { value: 'swift', label: 'Swift' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'csharp', label: 'C#' },
  { value: 'php', label: 'PHP' },
  { value: 'ruby', label: 'Ruby' },
  { value: 'bash', label: 'Bash / Shell' },
  { value: 'sql', label: 'SQL' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'toml', label: 'TOML' },
  { value: 'xml', label: 'XML' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'scss', label: 'SCSS' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'diff', label: 'Diff' },
  { value: 'dockerfile', label: 'Dockerfile' },
  { value: 'graphql', label: 'GraphQL' },
  { value: 'protobuf', label: 'Protobuf' },
  { value: 'lua', label: 'Lua' },
]

/** Cheap heuristic so the language picker can default to something sensible. */
export function guessLanguage(source: string): string {
  const text = source.slice(0, 4000)
  const trimmed = text.trimStart()
  if (!trimmed) return ''

  if (/^<!doctype html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) return 'html'
  if (/^<\?xml/i.test(trimmed)) return 'xml'
  if (/^#!/.test(trimmed)) {
    if (/python/.test(trimmed.split('\n')[0])) return 'python'
    if (/node|deno|bun/.test(trimmed.split('\n')[0])) return 'javascript'
    return 'bash'
  }
  if (/^package\s+\w+/m.test(text) && /\bfunc\s+\w*\s*\(/.test(text)) return 'go'
  if (/\bfn\s+\w+\s*\(/.test(text) && /\blet\s+mut\b|\bimpl\b|::/.test(text)) return 'rust'
  if (/^\s*(def|class)\s+\w+.*:\s*$/m.test(text) || /^\s*from\s+[\w.]+\s+import\b/m.test(text)) return 'python'
  if (/\binterface\s+\w+|\btype\s+\w+\s*=|:\s*(string|number|boolean)\b/.test(text)) return 'typescript'
  if (/\b(import|export)\s+.*\bfrom\s+['"]/.test(text) || /\b(const|let|var|function)\s+\w+/.test(text)) return 'javascript'
  if (/^\s*#include\s*[<"]/m.test(text)) return 'cpp'
  if (/\b(public|private|protected)\s+(static\s+)?(class|void|int|String)\b/.test(text)) return 'java'
  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE|CREATE\s+TABLE|ALTER\s+TABLE)\b/im.test(text)) return 'sql'
  if (/^\s*<\w+[\s\S]*>/.test(trimmed) && /<\/\w+>/.test(text)) return 'html'
  if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && endsAsJSON(trimmed)) return 'json'
  if (/^---\s*$/m.test(text) || /^\w[\w.-]*:\s.*$/m.test(text)) return 'yaml'
  if (/^\s*[.#]?[\w-]+\s*\{[\s\S]*:\s*[^;]+;/m.test(text)) return 'css'
  if (/^(diff --git|@@ -\d)/m.test(text)) return 'diff'
  if (/^\s*[\w.-]+\s*=\s*.+$/m.test(text)) return 'toml'
  return ''
}

function endsAsJSON(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}
