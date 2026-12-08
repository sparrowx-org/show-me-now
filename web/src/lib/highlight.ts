import { createHighlighterCore, type HighlighterCore, type LanguageRegistration } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

type LangModule = { default: LanguageRegistration[] }

// Only these grammars are bundled, each as its own lazily fetched chunk. The
// list covers what people actually paste; anything else renders as plain text.
const LANG_LOADERS: Record<string, () => Promise<LangModule>> = {
  bash: () => import('shiki/langs/bash.mjs'),
  c: () => import('shiki/langs/c.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  csharp: () => import('shiki/langs/csharp.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
  dockerfile: () => import('shiki/langs/dockerfile.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  graphql: () => import('shiki/langs/graphql.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  ini: () => import('shiki/langs/ini.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  kotlin: () => import('shiki/langs/kotlin.mjs'),
  lua: () => import('shiki/langs/lua.mjs'),
  makefile: () => import('shiki/langs/makefile.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  php: () => import('shiki/langs/php.mjs'),
  protobuf: () => import('shiki/langs/protobuf.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  ruby: () => import('shiki/langs/ruby.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  scss: () => import('shiki/langs/scss.mjs'),
  shell: () => import('shiki/langs/shell.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  swift: () => import('shiki/langs/swift.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
}

let highlighter: Promise<HighlighterCore> | null = null
const loaded = new Set<string>()
const failed = new Set<string>()

const ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  node: 'javascript',
  ts: 'typescript',
  py: 'python',
  py3: 'python',
  golang: 'go',
  rs: 'rust',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  htm: 'html',
  'c++': 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  kt: 'kotlin',
  rb: 'ruby',
  ps1: 'powershell',
  plaintext: 'text',
  txt: 'text',
  log: 'text',
  csv: 'text',
  vue: 'html',
  svelte: 'html',
  svg: 'xml',
}

export function normalizeLang(lang: string): string {
  const value = (lang || '').trim().toLowerCase()
  if (!value) return 'text'
  return ALIASES[value] ?? value
}

async function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighter) {
    highlighter = createHighlighterCore({
      themes: [import('shiki/themes/github-light.mjs'), import('shiki/themes/github-dark.mjs')],
      langs: [],
      // The JavaScript regex engine keeps the bundle free of a wasm payload.
      engine: createJavaScriptRegexEngine(),
    })
  }
  return highlighter
}

export async function highlight(code: string, lang: string, dark: boolean): Promise<string> {
  const hl = await getHighlighter()
  const normalized = normalizeLang(lang)
  if (normalized !== 'text' && !loaded.has(normalized) && !failed.has(normalized)) {
    const loader = LANG_LOADERS[normalized]
    if (!loader) {
      failed.add(normalized)
    } else {
      try {
        const mod = await loader()
        await hl.loadLanguage(mod.default)
        loaded.add(normalized)
      } catch {
        failed.add(normalized)
      }
    }
  }
  const use = loaded.has(normalized) ? normalized : 'text'
  return hl.codeToHtml(code, { lang: use, theme: dark ? 'github-dark' : 'github-light' })
}
