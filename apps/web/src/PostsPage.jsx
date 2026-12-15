import { Icon } from "./HeritageIcon.jsx";
import { ListSearch } from "./ListSearch.jsx";
import React, { useEffect, useRef, useState } from "react";
import { PostArticle, PostReaderModal } from "./PostViews.jsx";
import "./content.css";

const CONTENT_MAX = 50000;
const EXCERPT_MAX = 600;
const COVER_MAX_BYTES = 1.4 * 1024 * 1024;
const CATEGORIES = ["Tin tức", "Phả ký", "Thông báo", "Công đức"];

// Thu nhỏ ảnh bìa trong trình duyệt (tối đa 1280 px, JPEG) để tệp nhẹ và không vượt giới hạn của máy chủ.
async function prepareCover(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Ảnh bìa phải là JPEG, PNG hoặc WebP.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  for (const quality of [0.85, 0.72, 0.6, 0.45]) {
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if ((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75 <= COVER_MAX_BYTES) return dataUrl;
  }
  throw new Error("Ảnh quá lớn, hãy chọn ảnh nhỏ hơn.");
}

async function sendJson(url, method, body) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result?.error || "Không thể thực hiện yêu cầu.");
  return result;
}

export function PostEditorModal({ postId = "", onClose, onSaved, onDeleted }) {
  const isNew = !postId;
  const [loading, setLoading] = useState(!isNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("edit");
  const [fields, setFields] = useState({ title: "", category: "Tin tức", excerpt: "", content: "", status: "Bản nháp" });
  const [existingCover, setExistingCover] = useState("");
  const [coverChange, setCoverChange] = useState(undefined); // undefined = giữ nguyên, "" = xóa, chuỗi data URL = ảnh mới
  const fileInput = useRef(null);

  useEffect(() => {
    if (isNew) return undefined;
    const controller = new AbortController();
    fetch(`/api/posts/${postId}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Không tải được bài viết.");
        setFields({ title: result.title, category: result.category, excerpt: result.excerpt, content: result.content || "", status: result.status });
        setExistingCover(result.coverUrl || "");
        setLoading(false);
      })
      .catch((cause) => { if (cause.name !== "AbortError") { setError(cause.message); setLoading(false); } });
    return () => controller.abort();
  }, [postId, isNew]);

  const update = (name) => (event) => setFields((current) => ({ ...current, [name]: event.target.value }));
  const coverSrc = coverChange === undefined ? existingCover : coverChange;

  async function chooseCover(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    try {
      setCoverChange(await prepareCover(file));
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { ...fields };
      if (coverChange !== undefined) body.coverImage = coverChange;
      const result = isNew ? await sendJson("/api/posts", "POST", body) : await sendJson(`/api/posts/${postId}`, "PATCH", body);
      onSaved(result, isNew);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Xóa bài viết "${fields.title}"? Không thể hoàn tác.`)) return;
    setBusy(true);
    try {
      await sendJson(`/api/posts/${postId}`, "DELETE");
      onDeleted(postId, fields.title);
    } catch (cause) {
      setError(cause.message);
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="modal post-editor-modal" onSubmit={save}>
      <div className="modal-header"><div><span className="eyebrow">KHÔNG GIAN DÒNG HỌ</span><h2>{isNew ? "Viết bài mới" : "Sửa bài viết"}</h2></div><button type="button" className="close-button" onClick={onClose} aria-label="Đóng">×</button></div>
      {loading ? <p>Đang tải bài viết…</p> : <>
        <div className="post-editor-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "edit"} className={tab === "edit" ? "selected" : ""} onClick={() => setTab("edit")}>Soạn thảo</button>
          <button type="button" role="tab" aria-selected={tab === "preview"} className={tab === "preview" ? "selected" : ""} onClick={() => setTab("preview")}>Xem trước</button>
        </div>
        {error && <div className="inline-error" role="alert">{error}</div>}
        {tab === "preview" ? <PostArticle post={{ ...fields, coverUrl: coverSrc, date: "Xem trước" }} /> : <>
          <label className="form-label">Tiêu đề bài viết *<input value={fields.title} onChange={update("title")} required maxLength="200" placeholder="Nhập tiêu đề…" /></label>
          <div className="form-columns">
            <label className="form-label">Chuyên mục<input value={fields.category} onChange={update("category")} list="post-categories" maxLength="60" /><datalist id="post-categories">{CATEGORIES.map((name) => <option key={name} value={name} />)}</datalist></label>
            <label className="form-label">Trạng thái<select value={fields.status} onChange={update("status")}><option>Bản nháp</option><option>Đã đăng</option></select></label>
          </div>
          <div className="form-label post-cover-field">
            <span>Ảnh bìa (tùy chọn)</span>
            {coverSrc ? <img src={coverSrc} alt="Ảnh bìa đã chọn" /> : <div className="post-cover-empty">Chưa có ảnh bìa</div>}
            <div className="post-cover-actions">
              <button type="button" className="button subtle" onClick={() => fileInput.current?.click()}>{coverSrc ? "Đổi ảnh" : "Chọn ảnh"}</button>
              {coverSrc && <button type="button" className="button subtle" onClick={() => setCoverChange("")}>Xóa ảnh</button>}
              <input ref={fileInput} className="file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseCover} />
            </div>
          </div>
          <label className="form-label">Tóm tắt<textarea value={fields.excerpt} onChange={update("excerpt")} rows="2" maxLength={EXCERPT_MAX} placeholder="Để trống để tự lấy từ phần đầu nội dung." /></label>
          <label className="form-label">Nội dung<textarea className="post-content-input" value={fields.content} onChange={update("content")} rows="14" maxLength={CONTENT_MAX} placeholder="Viết nội dung bài ở đây…" /><small className="field-hint">Dòng trống = đoạn mới · <code>## </code> đầu dòng = tiêu đề phụ · <code>- </code> đầu dòng = gạch đầu dòng. {fields.content.length.toLocaleString("vi-VN")} / {CONTENT_MAX.toLocaleString("vi-VN")} ký tự.</small></label>
        </>}
        <div className="modal-footer">
          {!isNew && <button type="button" className="button danger" onClick={remove} disabled={busy}>Xóa bài</button>}
          <button type="button" className="button subtle" onClick={onClose}>Hủy</button>
          <button className="button primary" disabled={busy}>{busy ? "Đang lưu…" : isNew ? "Lưu bài viết" : "Lưu thay đổi"}</button>
        </div>
      </>}
    </form>
  </div>;
}

export function PostsPage({ onCreate, posts, setPosts, canManage, onLog, onNotice }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [actionError, setActionError] = useState("");
  const [editorId, setEditorId] = useState(null); // null = đóng, "" = bài mới, id = sửa
  const [readingId, setReadingId] = useState("");
  const filteredPosts = posts.filter((post) => (filter === "all" || (filter === "published" ? post.status === "Đã đăng" : post.status === "Bản nháp")) && `${post.title} ${post.category}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function togglePost(post) {
    const status = post.status === "Đã đăng" ? "Bản nháp" : "Đã đăng";
    setActionError("");
    try {
      const result = await sendJson(`/api/posts/${post.id}`, "PATCH", { status });
      setPosts((current) => current.map((item) => (item.id === result.id ? result : item)));
      onLog(`${status === "Đã đăng" ? "đã đăng" : "đã chuyển về bản nháp"} bài viết ${post.title}`);
      onNotice(status === "Đã đăng" ? "Bài viết đã được đăng trên website." : "Bài viết đã chuyển về bản nháp.");
    } catch (cause) {
      setActionError(cause.message);
    }
  }

  return <section className="card posts-card">
    <ListSearch label="Tìm bài viết" value={query} update={setQuery} action="Viết bài" actionLabel="Viết bài" create={onCreate}/>
    <div className="posts-tabs">
      {[["all", "Tất cả"], ["published", "Đã đăng"], ...(canManage ? [["draft", "Bản nháp"]] : [])].map(([key, label]) => <button key={key} aria-pressed={filter===key} className={filter === key ? "selected" : ""} onClick={() => setFilter(key)}>{label}{key === "all" && <span>{posts.length}</span>}</button>)}
      <label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm bài viết…" /></label>
    </div>
    {actionError && <p className="inline-error">{actionError}</p>}
    {filteredPosts.length ? filteredPosts.map((post) => <article className="post-row" key={post.id}>
      <div className="post-cover">{post.coverUrl ? <img src={post.coverUrl} alt="" loading="lazy" /> : <Icon small>book</Icon>}</div>
      <div className="post-body">
        <div className="post-meta"><span>{post.category}</span><span>·</span><span>{post.date}</span></div>
        <h2><button type="button" className="post-title-link" onClick={() => setReadingId(post.id)}>{post.title}</button></h2>
        <p>{post.excerpt}</p>
      </div>
      <div className="post-actions">
        <span className={`status ${post.status === "Đã đăng" ? "published" : "draft"}`}>{post.status}</span>
        {canManage && <>
          <button className="button subtle" onClick={() => togglePost(post)}>{post.status === "Đã đăng" ? "Hạ bài" : "Đăng bài"}</button>
          <button className="button subtle" onClick={() => setEditorId(post.id)}>Sửa</button>
        </>}
      </div>
    </article>) : <div className="empty-state"><span>▤</span><h3>Không có bài viết phù hợp</h3><p>Thử đổi bộ lọc hoặc từ khóa tìm kiếm.</p></div>}
    {canManage && <button className="button subtle add-draft" onClick={() => setEditorId("")}>＋ Viết bài mới</button>}
    {readingId && <PostReaderModal postId={readingId} onClose={() => setReadingId("")} />}
    {editorId !== null && <PostEditorModal
      key={editorId || "new"}
      postId={editorId}
      onClose={() => setEditorId(null)}
      onSaved={(result, isNew) => {
        setPosts((current) => (isNew ? [result, ...current] : current.map((item) => (item.id === result.id ? result : item))));
        setEditorId(null);
        onLog(`${isNew ? "đã tạo" : "đã cập nhật"} bài viết ${result.title}`);
        onNotice("Đã lưu bài viết.");
      }}
      onDeleted={(id, title) => {
        setPosts((current) => current.filter((item) => item.id !== id));
        setEditorId(null);
        onLog(`đã xóa bài viết ${title}`);
        onNotice("Đã xóa bài viết.");
      }}
    />}
  </section>;
}
