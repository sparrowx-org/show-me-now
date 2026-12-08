package api

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/sparrowx-org/show-me-now/internal/auth"
	"github.com/sparrowx-org/show-me-now/internal/id"
	"github.com/sparrowx-org/show-me-now/internal/store"
)

const (
	modeRaw      = iota // text/plain source view
	modePreview         // inline, original mime type
	modeDownload        // attachment
)

// unlockCookiePrefix + share id is the cookie holding the unlock proof.
const unlockCookiePrefix = "smn_unlock_"

// unlockTTL is how long a password stays valid for in the browser.
const unlockTTL = 2 * time.Hour

var langRe = regexp.MustCompile(`^[a-z0-9+#._-]{1,24}$`)

type shareView struct {
	ID            string `json:"id"`
	Kind          string `json:"kind"`
	Title         string `json:"title"`
	Filename      string `json:"filename"`
	MIME          string `json:"mime"`
	Lang          string `json:"lang"`
	Size          int64  `json:"size"`
	CreatedAt     int64  `json:"created_at"`
	ExpiresAt     int64  `json:"expires_at"`
	Views         int64  `json:"views"`
	Locked        bool   `json:"locked"`
	Previewable   bool   `json:"previewable"`
	URL           string `json:"url"`
	RawURL        string `json:"raw_url"`
	PreviewURL    string `json:"preview_url"`
	DownloadURL   string `json:"download_url"`
	DeleteToken   string `json:"delete_token,omitempty"`
}

func (s *Server) view(sh *store.Share, r *http.Request) shareView {
	base := s.baseURL(r)
	return shareView{
		ID:            sh.ID,
		Kind:          sh.Kind,
		Title:         sh.Title,
		Filename:      sh.Filename,
		MIME:          sh.MIME,
		Lang:          sh.Lang,
		Size:          sh.Size,
		CreatedAt:     sh.CreatedAt,
		ExpiresAt:     sh.ExpiresAt,
		Views:         sh.Views,
		Previewable:   Previewable(sh.MIME),
		URL:           base + "/s/" + sh.ID,
		RawURL:        base + "/raw/" + sh.ID,
		PreviewURL:    base + "/p/" + sh.ID,
		DownloadURL:   base + "/d/" + sh.ID,
	}
}

// ---------------------------------------------------------------- create ---

type createInput struct {
	Content  string
	Kind     string
	Title    string
	Filename string
	Lang     string
	Password string
	TTL      *int64
	Alias    string
	Reader   io.Reader
}

type createError struct {
	status  int
	message string
}

func (e *createError) Error() string { return e.message }

func badRequest(format string, args ...any) *createError {
	return &createError{status: http.StatusBadRequest, message: fmt.Sprintf(format, args...)}
}

func (s *Server) handleCreate(w http.ResponseWriter, r *http.Request) {
	if !s.authorizedUploader(r) {
		writeError(w, http.StatusUnauthorized, "需要上传令牌")
		return
	}
	// Allow a little slack on top of the payload limit for multipart framing.
	r.Body = http.MaxBytesReader(w, r.Body, s.cfg.MaxUploadBytes+(2<<20))

	in, err := s.parseCreate(r)
	if err != nil {
		var ce *createError
		if errors.As(err, &ce) {
			writeError(w, ce.status, ce.message)
			return
		}
		writeError(w, http.StatusBadRequest, "无法解析请求: "+err.Error())
		return
	}

	sh, deleteToken, err := s.persist(in)
	if err != nil {
		var ce *createError
		if errors.As(err, &ce) {
			writeError(w, ce.status, ce.message)
			return
		}
		if errors.Is(err, store.ErrDuplicate) {
			writeError(w, http.StatusConflict, "该短链别名已被占用")
			return
		}
		s.log.Error("create share failed", "error", err)
		writeError(w, http.StatusInternalServerError, "保存失败")
		return
	}

	v := s.view(sh, r)
	v.DeleteToken = deleteToken
	s.log.Info("share created", "id", sh.ID, "kind", sh.Kind, "size", sh.Size)
	writeJSON(w, http.StatusCreated, v)
}

func (s *Server) authorizedUploader(r *http.Request) bool {
	if s.cfg.UploadToken == "" {
		return true
	}
	token := r.Header.Get("X-Upload-Token")
	if token == "" {
		token = r.URL.Query().Get("token")
	}
	return auth.TokenEqual(auth.HashToken(token), auth.HashToken(s.cfg.UploadToken))
}

func (s *Server) parseCreate(r *http.Request) (*createInput, error) {
	in := &createInput{}
	ct := r.Header.Get("Content-Type")
	mediaType, _, _ := mime.ParseMediaType(ct)

	switch {
	case mediaType == "multipart/form-data":
		if err := r.ParseMultipartForm(8 << 20); err != nil {
			return nil, badRequest("文件过大或表单格式错误")
		}
		f := r.Form
		in.Content = f.Get("content")
		in.Kind = f.Get("kind")
		in.Title = f.Get("title")
		in.Filename = f.Get("filename")
		in.Lang = f.Get("lang")
		in.Password = f.Get("password")
		in.Alias = f.Get("alias")
		if raw := f.Get("ttl"); raw != "" {
			ttl, err := strconv.ParseInt(raw, 10, 64)
			if err != nil {
				return nil, badRequest("有效期格式错误")
			}
			in.TTL = &ttl
		}

		file, header, err := r.FormFile("file")
		if err == nil {
			defer file.Close()
			if header.Filename != "" {
				in.Filename = header.Filename
			}
			in.Reader = file
		}
	case mediaType == "application/json":
		var body struct {
			Content  string `json:"content"`
			Kind     string `json:"kind"`
			Title    string `json:"title"`
			Filename string `json:"filename"`
			Lang     string `json:"lang"`
			Password string `json:"password"`
			TTL      *int64 `json:"ttl"`
			Alias    string `json:"alias"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			return nil, badRequest("JSON 格式错误")
		}
		in.Content, in.Kind, in.Title = body.Content, body.Kind, body.Title
		in.Filename, in.Lang, in.Password = body.Filename, body.Lang, body.Password
		in.TTL, in.Alias = body.TTL, body.Alias
	default:
		return nil, badRequest("仅支持 multipart/form-data 或 application/json")
	}

	if in.Reader == nil {
		if in.Content == "" {
			return nil, badRequest("内容不能为空")
		}
		in.Reader = strings.NewReader(in.Content)
	}
	return in, nil
}

func (s *Server) persist(in *createInput) (*store.Share, string, error) {
	filename := sanitizeFilename(in.Filename)
	if in.Alias != "" && !id.ValidAlias(in.Alias) {
		return nil, "", badRequest("别名只能包含字母、数字、下划线和连字符，长度 3-32")
	}
	ttl := int64(s.cfg.DefaultTTL.Seconds())
	if in.TTL != nil {
		ttl = *in.TTL
	}
	if ttl < 0 || (ttl > 0 && time.Duration(ttl)*time.Second > s.cfg.MaxTTL) {
		return nil, "", badRequest("有效期超出允许范围")
	}
	if ttl > 0 && ttl < 60 {
		return nil, "", badRequest("有效期至少 1 分钟")
	}
	if utf8.RuneCountInString(in.Password) > 128 {
		return nil, "", badRequest("访问密码过长")
	}
	lang := strings.ToLower(strings.TrimSpace(in.Lang))
	if lang != "" && !langRe.MatchString(lang) {
		return nil, "", badRequest("语言标识不合法")
	}

	br := bufio.NewReaderSize(in.Reader, 4096)
	head, _ := br.Peek(512)
	detected := http.DetectContentType(head)

	sha, size, err := s.store.PutBlob(br, s.cfg.MaxUploadBytes)
	if err != nil {
		if strings.Contains(err.Error(), "exceeds") {
			return nil, "", &createError{status: http.StatusRequestEntityTooLarge,
				message: fmt.Sprintf("内容超过上限 %d MB", s.cfg.MaxUploadBytes>>20)}
		}
		return nil, "", err
	}
	if size == 0 {
		return nil, "", badRequest("内容不能为空")
	}

	kind := InferKind(strings.ToLower(strings.TrimSpace(in.Kind)), filename, detected)
	mimeType := detected
	switch kind {
	case store.KindHTML:
		mimeType = "text/html; charset=utf-8"
	case store.KindText, store.KindCode, store.KindMarkdown:
		mimeType = "text/plain; charset=utf-8"
	}
	if lang == "" && (kind == store.KindCode || kind == store.KindText) {
		lang = LangFromFilename(filename)
	}

	passwordHash := ""
	if in.Password != "" {
		passwordHash, err = auth.HashPassword(in.Password)
		if err != nil {
			return nil, "", err
		}
	}
	deleteToken, deleteTokenHash, err := auth.NewToken()
	if err != nil {
		return nil, "", err
	}

	now := time.Now().Unix()
	sh := &store.Share{
		Kind:            kind,
		Title:           strings.TrimSpace(in.Title),
		Filename:        filename,
		MIME:            mimeType,
		Lang:            lang,
		Size:            size,
		SHA256:          sha,
		PasswordHash:    passwordHash,
		DeleteTokenHash: deleteTokenHash,
		CreatedAt:       now,
	}
	if ttl > 0 {
		sh.ExpiresAt = now + ttl
	}
	if sh.Title == "" {
		sh.Title = defaultTitle(filename, head)
	}
	if kind == store.KindFile && filename == "" {
		sh.Filename = "file"
	}

	// Random ids may collide; retry a few times before giving up.
	for attempt := 0; attempt < 6; attempt++ {
		shareID := in.Alias
		if shareID == "" {
			shareID, err = id.New(6)
			if err != nil {
				return nil, "", err
			}
		}
		sh.ID = shareID
		err = s.store.Create(sh)
		if err == nil {
			return sh, deleteToken, nil
		}
		if !errors.Is(err, store.ErrDuplicate) || in.Alias != "" {
			return nil, "", err
		}
	}
	return nil, "", errors.New("could not allocate a unique id")
}

func sanitizeFilename(name string) string {
	name = strings.ReplaceAll(name, "\\", "/")
	name = path.Base(strings.TrimSpace(name))
	if name == "." || name == "/" || name == ".." {
		return ""
	}
	if utf8.RuneCountInString(name) > 200 {
		runes := []rune(name)
		name = string(runes[:200])
	}
	return name
}

func defaultTitle(filename string, head []byte) string {
	if filename != "" {
		return filename
	}
	for _, line := range strings.Split(string(head), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if utf8.RuneCountInString(line) > 60 {
			return string([]rune(line)[:60]) + "…"
		}
		return line
	}
	return "未命名分享"
}

// ------------------------------------------------------------------ read ---

func (s *Server) handleGet(w http.ResponseWriter, r *http.Request) {
	sh, err := s.store.Get(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "分享不存在或已过期")
		return
	}
	v := s.view(sh, r)
	if sh.Locked() && !s.unlocked(r, sh) {
		v.Locked = true
		v.MIME, v.Lang, v.Filename, v.Previewable = "", "", "", false
	}
	writeJSON(w, http.StatusOK, v)
}

func (s *Server) handleUnlock(w http.ResponseWriter, r *http.Request) {
	sh, err := s.store.Get(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "分享不存在或已过期")
		return
	}
	if !sh.Locked() {
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	key := sh.ID + "|" + clientIP(r)
	if !s.limit.allow(key) {
		writeError(w, http.StatusTooManyRequests, "尝试次数过多，请稍后再试")
		return
	}
	var body struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "JSON 格式错误")
		return
	}
	if !auth.VerifyPassword(sh.PasswordHash, body.Password) {
		s.limit.fail(key)
		writeError(w, http.StatusUnauthorized, "密码不正确")
		return
	}
	s.limit.reset(key)
	http.SetCookie(w, &http.Cookie{
		Name:     unlockCookiePrefix + sh.ID,
		Value:    s.signer.Sign(sh.ID, sh.PasswordHash, unlockTTL),
		Path:     "/",
		MaxAge:   int(unlockTTL.Seconds()),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleDelete(w http.ResponseWriter, r *http.Request) {
	sh, err := s.store.Get(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "分享不存在或已过期")
		return
	}
	token := r.Header.Get("X-Delete-Token")
	if token == "" {
		token = r.URL.Query().Get("token")
	}
	if token == "" || !auth.TokenEqual(auth.HashToken(token), sh.DeleteTokenHash) {
		writeError(w, http.StatusForbidden, "删除令牌无效")
		return
	}
	if err := s.store.Delete(sh.ID); err != nil {
		s.log.Error("delete share failed", "id", sh.ID, "error", err)
		writeError(w, http.StatusInternalServerError, "删除失败")
		return
	}
	s.log.Info("share deleted", "id", sh.ID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) unlocked(r *http.Request, sh *store.Share) bool {
	value := r.Header.Get("X-Unlock-Token")
	if value == "" {
		if c, err := r.Cookie(unlockCookiePrefix + sh.ID); err == nil {
			value = c.Value
		}
	}
	if value == "" {
		return false
	}
	return s.signer.Verify(value, sh.ID, sh.PasswordHash)
}

func clientIP(r *http.Request) string {
	if fwd := r.Header.Get("X-Forwarded-For"); fwd != "" {
		return strings.TrimSpace(strings.Split(fwd, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// --------------------------------------------------------------- content ---

func (s *Server) serveContent(w http.ResponseWriter, r *http.Request, mode int) {
	sh, err := s.store.Get(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "分享不存在或已过期")
		return
	}
	if sh.Locked() && !s.unlocked(r, sh) {
		writeError(w, http.StatusUnauthorized, "需要访问密码")
		return
	}

	modTime := time.Unix(sh.CreatedAt, 0)
	w.Header().Set("Cache-Control", "no-store")
	f, err := s.store.OpenBlob(sh.SHA256)
	if err != nil {
		writeError(w, http.StatusNotFound, "内容已丢失")
		return
	}
	defer f.Close()
	s.store.IncrViews(sh.ID)
	s.setContentHeaders(w, sh, mode)
	http.ServeContent(w, r, sh.Filename, modTime, f)
}

func (s *Server) setContentHeaders(w http.ResponseWriter, sh *store.Share, mode int) {
	h := w.Header()
	name := sh.Filename
	if name == "" {
		name = sh.ID + defaultExt(sh)
	}

	switch mode {
	case modeRaw:
		h.Set("Content-Type", "text/plain; charset=utf-8")
		h.Set("Content-Disposition", disposition("inline", name))
	case modePreview:
		h.Set("Content-Type", sh.MIME)
		h.Set("Content-Disposition", disposition("inline", name))
		if activeContent(sh.MIME) {
			// Second layer of isolation on top of the iframe sandbox: the
			// payload runs in an opaque origin, so it cannot touch our
			// cookies, storage or DOM even when opened directly.
			h.Set("Content-Security-Policy", previewCSP)
		}
	default:
		h.Set("Content-Type", sh.MIME)
		h.Set("Content-Disposition", disposition("attachment", name))
		if activeContent(sh.MIME) {
			h.Set("Content-Security-Policy", "sandbox")
		}
	}
}

const previewCSP = "sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads; " +
	"default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'self'"

func activeContent(mimeType string) bool {
	base, _, _ := mime.ParseMediaType(mimeType)
	switch base {
	case "text/html", "image/svg+xml", "application/xhtml+xml", "text/xml", "application/xml":
		return true
	}
	return false
}

func defaultExt(sh *store.Share) string {
	if ext, ok := langExt[sh.Lang]; ok {
		return ext
	}
	switch sh.Kind {
	case store.KindHTML:
		return ".html"
	case store.KindMarkdown:
		return ".md"
	case store.KindText, store.KindCode:
		return ".txt"
	}
	base, _, _ := mime.ParseMediaType(sh.MIME)
	if exts, err := mime.ExtensionsByType(base); err == nil && len(exts) > 0 {
		return exts[0]
	}
	return ".txt"
}

func disposition(kind, filename string) string {
	v := mime.FormatMediaType(kind, map[string]string{"filename": filename})
	if v == "" {
		return kind
	}
	return v
}
