import React, { useState } from "react";
import "./security.css";

const MIN_PASSWORD_LENGTH = 12;

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// Biểu mẫu đổi mật khẩu dùng chung cho hộp thoại tự nguyện và màn hình bắt buộc (sau khi được cấp mật khẩu tạm).
export function PasswordChangeForm({ forced = false, onChanged, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const currentPassword = String(data.get("currentPassword") || "");
    const newPassword = String(data.get("newPassword") || "");
    const confirmPassword = String(data.get("confirmPassword") || "");
    if (newPassword.length < MIN_PASSWORD_LENGTH) return setError(`Mật khẩu mới phải có tối thiểu ${MIN_PASSWORD_LENGTH} ký tự.`);
    if (newPassword !== confirmPassword) return setError("Hai lần nhập mật khẩu mới chưa khớp.");
    if (newPassword === currentPassword) return setError("Mật khẩu mới phải khác mật khẩu hiện tại.");
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể đổi mật khẩu.");
      onChanged(result);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return <form className="password-form" onSubmit={submit}>
    {forced && <p className="password-intro">Quản trị viên vừa cấp cho bạn một mật khẩu tạm. Hãy đặt mật khẩu riêng của bạn để tiếp tục.</p>}
    {error && <div className="inline-error" role="alert">{error}</div>}
    <label className="form-label">{forced ? "Mật khẩu tạm *" : "Mật khẩu hiện tại *"}<input name="currentPassword" type="password" required maxLength="200" autoComplete="current-password" /></label>
    <label className="form-label">Mật khẩu mới *<input name="newPassword" type="password" required minLength={MIN_PASSWORD_LENGTH} maxLength="200" autoComplete="new-password" /><small className="field-hint">Tối thiểu {MIN_PASSWORD_LENGTH} ký tự. Các thiết bị khác sẽ bị đăng xuất.</small></label>
    <label className="form-label">Nhập lại mật khẩu mới *<input name="confirmPassword" type="password" required minLength={MIN_PASSWORD_LENGTH} maxLength="200" autoComplete="new-password" /></label>
    <div className="modal-footer">
      {onCancel && <button type="button" className="button subtle" onClick={onCancel}>Hủy</button>}
      <button className="button primary" disabled={busy}>{busy ? "Đang lưu…" : "Đổi mật khẩu"}</button>
    </div>
  </form>;
}

export function ChangePasswordModal({ onClose, onChanged }) {
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="modal password-modal" role="dialog" aria-modal="true" aria-label="Đổi mật khẩu">
      <div className="modal-header"><div><span className="eyebrow">TÀI KHOẢN</span><h2>Đổi mật khẩu</h2></div><button type="button" className="close-button" onClick={onClose} aria-label="Đóng">×</button></div>
      <PasswordChangeForm onChanged={onChanged} onCancel={onClose} />
    </section>
  </div>;
}

export function ForcedPasswordScreen({ user, onChanged, onLogout }) {
  return <div className="forced-password-screen">
    <section className="forced-password-card">
      <span className="seal">GP</span>
      <span className="eyebrow">BẢO MẬT TÀI KHOẢN</span>
      <h1>Đặt mật khẩu mới</h1>
      <p className="password-account">{user.name} · {user.email}</p>
      <PasswordChangeForm forced onChanged={onChanged} />
      <button type="button" className="text-button" onClick={onLogout}>Đăng xuất</button>
    </section>
  </div>;
}

// Hiện mật khẩu tạm đúng một lần cho quản trị viên chuyển cho thành viên.
export function TemporaryPasswordPanel({ result, onClose }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return <div className="temp-password-panel" role="status">
    <div>
      <strong>Mật khẩu tạm cho {result.name}</strong>
      <small>{result.email}</small>
    </div>
    <code className="temp-password-value">{result.temporaryPassword}</code>
    <p>Chỉ hiển thị một lần. Hãy chuyển cho thành viên qua kênh riêng (gặp trực tiếp hoặc tin nhắn), không đăng nơi công khai. Họ sẽ bị đăng xuất mọi nơi và phải đổi mật khẩu ngay khi đăng nhập.</p>
    <div className="temp-password-actions">
      <button type="button" className="button subtle" onClick={copy}>{copied ? "Đã sao chép ✓" : "Sao chép"}</button>
      <button type="button" className="button primary" onClick={onClose}>Đã chuyển xong</button>
    </div>
  </div>;
}

export function BackupCard() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/backup");
      if (!response.ok) {
        const result = await readJson(response);
        throw new Error(result.error || "Không thể tạo bản sao lưu.");
      }
      const blob = await response.blob();
      const name = /filename="?([^";]+)"?/.exec(response.headers.get("Content-Disposition") || "")?.[1] || "family-archive.json";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`Đã tải ${name}.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function restore(file) {
    if (!file) return;
    setBusy(true); setError(""); setMessage("");
    try {
      if (file.size > 8000000) throw new Error("Tệp vượt quá 8 MB.");
      const backup = JSON.parse(await file.text());
      const send = async (extra) => {
        const response = await fetch("/api/admin/restore", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({backup,...extra})});
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error || "Không thể phục hồi.");
        return result;
      };
      const preview = await send({preview:true});
      if (!window.confirm(`Phục hồi ${preview.counts.people} thành viên, ${preview.counts.posts} bài viết, ${preview.counts.events} sự kiện? Dữ liệu hiện tại sẽ bị thay thế. Hãy tải bản sao lưu hiện tại trước khi tiếp tục.`)) return;
      if (window.prompt("Sau khi lưu bản sao hiện tại, nhập RESTORE để xác nhận") !== "RESTORE") return;
      await send({confirm:"RESTORE"});
      setMessage("Đã phục hồi dữ liệu. Hãy tải lại trang.");
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  return <section className="card settings-card backup-card">
    <div className="settings-title"><span className="settings-icon">⛁</span><div><h2>Sao lưu dữ liệu</h2><p>Tải bản sao nội dung gia phả. Không bao gồm tài khoản, hộp thư và diễn đàn.</p></div></div>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {message && <p className="backup-message" role="status">{message}</p>}
    <button type="button" className="button primary" onClick={download} disabled={busy}>{busy ? "Đang tạo bản sao lưu…" : "Tải bản sao lưu"}</button>
    <label className="field-hint">Phục hồi nội dung gia phả (JSON, tối đa 8 MB)<input type="file" accept=".json,application/json" disabled={busy} onChange={e => { const file=e.target.files?.[0]; e.target.value=""; restore(file); }} /></label>
    <small className="field-hint">Tệp chứa dữ liệu gia đình riêng tư: chỉ lưu ở nơi an toàn, không gửi cho người khác. Nên tải định kỳ và cất thêm ở một nơi khác máy chủ.</small>
  </section>;
}
