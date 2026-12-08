// Package webui embeds the compiled frontend so the server ships as a single
// binary with no runtime asset dependencies.
package webui

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// Assets returns the root of the built frontend.
func Assets() (fs.FS, error) { return fs.Sub(dist, "dist") }
