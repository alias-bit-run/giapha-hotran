import React, { useEffect, useState } from "react";
import "./content.css";

// Hiển thị nội dung bài viết dạng văn bản thuần: React tự thoát ký tự đặc biệt nên KHÔNG bao giờ chèn HTML thô.
// Cú pháp đơn giản: dòng trống = đoạn mới; "## " đầu dòng = tiêu đề phụ; các dòng bắt đầu "- " = gạch đầu dòng.
export function PostBody({ text }) {
  const blocks = String(text || "").replace(/\r\n?/g, "\n").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  if (!blocks.length) return <p className="post-empty">Bài viết chưa có nội dung.</p>;
  return <div className="post-text">{blocks.map((block, index) => {
    const lines = block.split("\n");
    if (lines.length === 1 && lines[0].startsWith("## ")) return <h3 key={index}>{lines[0].slice(3)}</h3>;
    if (lines.every((line) => line.startsWith("- "))) return <ul key={index}>{lines.map((line, i) => <li key={i}>{line.slice(2)}</li>)}</ul>;
    return <p key={index}>{lines.map((line, i) => <React.Fragment key={i}>{i > 0 && <br />}{line}</React.Fragment>)}</p>;
  })}</div>;
}

export function PostArticle({ post }) {
  return <article className="post-article">
    {post.coverUrl && <img className="post-article-cover" src={post.coverUrl} alt="" />}
    <div className="post-meta"><span>{post.category}</span><span>·</span><span>{post.date}</span></div>
    <h1>{post.title}</h1>
    <PostBody text={post.content || post.excerpt} />
  </article>;
}

function usePostFetch(url) {
  const [state, setState] = useState({ loading: true, post: null, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, post: null, error: "" });
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Không tải được bài viết.");
        setState({ loading: false, post: result, error: "" });
      })
      .catch((cause) => { if (cause.name !== "AbortError") setState({ loading: false, post: null, error: cause.message }); });
    return () => controller.abort();
  }, [url]);
  return state;
}

// Đọc bài trong khu thành viên (hộp thoại).
export function PostReaderModal({ postId, onClose }) {
  const { loading, post, error } = usePostFetch(`/api/posts/${postId}`);
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="modal post-reader-modal" role="dialog" aria-modal="true" aria-label="Đọc bài viết">
      <div className="modal-header"><div><span className="eyebrow">BÀI VIẾT</span></div><button type="button" className="close-button" onClick={onClose} aria-label="Đóng">×</button></div>
      {loading && <p>Đang tải bài viết…</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      {post && <PostArticle post={post} />}
    </section>
  </div>;
}

// Trang đọc bài trên website công khai.
export function PublicPostArticle({ postId, onBack }) {
  const { loading, post, error } = usePostFetch(`/api/public/posts/${postId}`);
  return <div className="public-post-view">
    <button type="button" className="text-button" onClick={onBack}>← Tất cả bài viết</button>
    {loading && <p>Đang tải bài viết…</p>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    {post && <PostArticle post={post} />}
  </div>;
}

export function PublicPostList({ posts, onOpen }) {
  if (!posts.length) return <p>Chưa có bài viết công khai.</p>;
  return posts.map((post) => <article className="public-list-row public-post-row" key={post.id}>
    {post.coverUrl && <img className="public-post-thumb" src={post.coverUrl} alt="" loading="lazy" />}
    <div>
      <strong><button type="button" className="post-title-link" onClick={() => onOpen(post.id)}>{post.title}</button></strong>
      <span>{post.category} · {post.date}</span>
      <p>{post.excerpt}</p>
      <button type="button" className="text-button" onClick={() => onOpen(post.id)}>Đọc tiếp →</button>
    </div>
  </article>);
}
