package api

import (
	"path"
	"strings"
)

// extLang maps a file extension to the language id understood by the
// frontend highlighter.
var extLang = map[string]string{
	".go": "go", ".mod": "go", ".rs": "rust", ".py": "python", ".pyi": "python",
	".js": "javascript", ".mjs": "javascript", ".cjs": "javascript", ".jsx": "jsx",
	".ts": "typescript", ".mts": "typescript", ".cts": "typescript", ".tsx": "tsx",
	".java": "java", ".kt": "kotlin", ".kts": "kotlin", ".swift": "swift",
	".c": "c", ".h": "c", ".cc": "cpp", ".cpp": "cpp", ".cxx": "cpp", ".hpp": "cpp",
	".cs": "csharp", ".php": "php", ".rb": "ruby", ".pl": "perl", ".lua": "lua",
	".sh": "bash", ".bash": "bash", ".zsh": "bash", ".fish": "fish", ".ps1": "powershell",
	".sql": "sql", ".json": "json", ".jsonc": "json", ".yaml": "yaml", ".yml": "yaml",
	".toml": "toml", ".ini": "ini", ".cfg": "ini", ".conf": "ini", ".xml": "xml",
	".css": "css", ".scss": "scss", ".less": "less", ".vue": "vue", ".svelte": "svelte",
	".dockerfile": "dockerfile", ".graphql": "graphql", ".proto": "protobuf",
	".diff": "diff", ".patch": "diff", ".csv": "csv", ".log": "log", ".txt": "text",
	".md": "markdown", ".markdown": "markdown", ".html": "html", ".htm": "html",
	".svg": "xml", ".r": "r", ".scala": "scala", ".dart": "dart", ".ex": "elixir",
	".exs": "elixir", ".erl": "erlang", ".hs": "haskell", ".zig": "zig", ".nim": "nim",
}

// langExt is the reverse lookup used when a language is picked manually.
var langExt = map[string]string{
	"go": ".go", "rust": ".rs", "python": ".py", "javascript": ".js", "typescript": ".ts",
	"java": ".java", "kotlin": ".kt", "swift": ".swift", "c": ".c", "cpp": ".cpp",
	"csharp": ".cs", "php": ".php", "ruby": ".rb", "bash": ".sh", "sql": ".sql",
	"json": ".json", "yaml": ".yaml", "toml": ".toml", "xml": ".xml", "css": ".css",
	"html": ".html", "markdown": ".md", "diff": ".diff", "text": ".txt",
}

// LangFromFilename guesses the highlighting language from a file name.
func LangFromFilename(name string) string {
	base := strings.ToLower(path.Base(name))
	if base == "dockerfile" || strings.HasPrefix(base, "dockerfile.") {
		return "dockerfile"
	}
	if base == "makefile" {
		return "makefile"
	}
	return extLang[path.Ext(base)]
}

// IsTextMIME reports whether a mime type should be treated as readable text.
func IsTextMIME(mime string) bool {
	mime = strings.ToLower(mime)
	if strings.HasPrefix(mime, "text/") {
		return true
	}
	switch mime {
	case "application/json", "application/xml", "application/javascript",
		"application/x-sh", "application/x-yaml", "application/yaml",
		"application/sql", "application/toml", "application/x-httpd-php":
		return true
	}
	return strings.HasSuffix(mime, "+json") || strings.HasSuffix(mime, "+xml")
}

// InferKind decides the share kind when the client did not specify one.
func InferKind(kind, filename, mime string) string {
	switch kind {
	case "text", "code", "html", "markdown", "file":
		return kind
	}
	ext := strings.ToLower(path.Ext(filename))
	switch ext {
	case ".html", ".htm":
		return "html"
	case ".md", ".markdown":
		return "markdown"
	}
	if IsTextMIME(mime) {
		if LangFromFilename(filename) != "" {
			return "code"
		}
		return "text"
	}
	return "file"
}

// Previewable reports whether the frontend can render the payload inline.
func Previewable(mime string) bool {
	mime = strings.ToLower(mime)
	switch {
	case strings.HasPrefix(mime, "image/"), strings.HasPrefix(mime, "video/"),
		strings.HasPrefix(mime, "audio/"):
		return true
	case mime == "application/pdf":
		return true
	case IsTextMIME(mime):
		return true
	}
	return false
}
