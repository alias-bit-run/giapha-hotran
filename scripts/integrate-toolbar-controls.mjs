import { readFileSync, writeFileSync } from 'node:fs';
const mainPath = 'apps/web/src/main.jsx';
const contactPath = 'apps/web/src/ContactCenter.jsx';
let main = readFileSync(mainPath, 'utf8');
let contact = readFileSync(contactPath, 'utf8');
const marker = '// Toolbar controls integration v1';
if (main.includes(marker)) {
  if (!contact.includes('// Toolbar notification sync v1')) throw Error('Incomplete toolbar integration');
  console.log('Toolbar integration already present');
  process.exit(0);
}
function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Expected one source anchor: ' + before.slice(0, 100));
  return source.replace(before, () => after);
}
main = replaceOnce(main, 'import { ContactInbox, PublicContact } from "./ContactCenter.jsx";', 'import { ContactInbox, PublicContact } from "./ContactCenter.jsx";\n' + marker + '\nimport { ToolbarMailbox, ToolbarAccount } from "./ToolbarControls.jsx";');
main = replaceOnce(main, '  const [messages, setMessages] = useState([]);', '  const [messages, setMessages] = useState([]);\n  const [inboxUnread, setInboxUnread] = useState(0);');
const begin = main.indexOf('  useEffect(() => {\n    if (auth.user?.role !== "admin") {');
const ending = '  }, [auth.user?.role]);';
const end = main.indexOf(ending, begin);
if (begin < 0 || end < begin) throw Error('Inbox polling effect not found');
main = main.slice(0, begin) + `  useEffect(() => {
    if (auth.user?.role !== "admin" || auth.user?.mustChangePassword) {
      setMessages([]); setInboxUnread(0);
      return undefined;
    }
    let alive = true, running = false, queued = false;
    const controller = new AbortController();
    async function refreshMessages() {
      if (!alive || document.hidden) return;
      if (running) { queued = true; return; }
      running = true;
      try {
        const response = await fetch("/api/admin/contact-messages?page=1&read=unread", { cache: "no-store", signal: controller.signal });
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error || "Không tải được thông báo hòm thư.");
        if (!Array.isArray(result.items) || !Number.isInteger(result.summary?.unread)) throw new Error("Dữ liệu thông báo không hợp lệ.");
        if (!alive) return;
        setInboxUnread(result.summary.unread);
        setMessages(result.items.map(item => ({
          id: item.id, name: String(item.name || "Khách"), email: item.email,
          subject: item.subject || "Lời nhắn từ website",
          date: Number.isNaN(Date.parse(item.createdAt)) ? "" : new Date(item.createdAt).toLocaleDateString("vi-VN"),
          read: Boolean(item.read), text: String(item.message || "")
        })));
      } catch (cause) { if (alive && cause.name !== "AbortError") setError(cause.message); }
      finally { running = false; if (queued && alive) { queued = false; refreshMessages(); } }
    }
    function syncSummary(event) {
      if (alive && Number.isInteger(event.detail?.unread)) setInboxUnread(Math.max(0, event.detail.unread));
    }
    refreshMessages();
    const timer = window.setInterval(refreshMessages, 30000);
    document.addEventListener("visibilitychange", refreshMessages);
    window.addEventListener("giapha:contact-changed", refreshMessages);
    window.addEventListener("giapha:inbox-refresh", refreshMessages);
    window.addEventListener("giapha:contact-summary", syncSummary);
    return () => {
      alive = false; controller.abort(); window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshMessages);
      window.removeEventListener("giapha:contact-changed", refreshMessages);
      window.removeEventListener("giapha:inbox-refresh", refreshMessages);
      window.removeEventListener("giapha:contact-summary", syncSummary);
    };
  }, [auth.user?.id, auth.user?.role, auth.user?.mustChangePassword]);
` + main.slice(end + ending.length);
main = replaceOnce(main, '  const unreadCount = messages.filter((message) => !message.read).length;', '  const unreadCount = inboxUnread;');
main = replaceOnce(main,
  '{isAdmin && <button className="icon-button notification-button" title="Hòm thư" onClick={() => setActive("inbox")}><Icon small>mail</Icon>{unreadCount > 0 && <i />}</button>}',
  '{isAdmin && <ToolbarMailbox unreadCount={unreadCount} active={active === "inbox"} onOpen={() => { navigateToSection("inbox"); setMobileMenu(false); window.dispatchEvent(new Event("giapha:inbox-refresh")); setNotice("Đã mở và làm mới hòm thư."); }} />}'
);
main = replaceOnce(main,
  '<span className="top-avatar" title={auth.user.email}>{auth.user.name.charAt(0)}</span>',
  '<ToolbarAccount user={auth.user} onChangePassword={() => setModal({ type: "password" })} onLogout={logout} />'
);
main = replaceOnce(main, '<Overview family={family}', '<Overview unreadCount={unreadCount} family={family}');
main = replaceOnce(main, 'function Overview({ family, posts, messages, onNavigate, onSelectPerson, isAdmin })', 'function Overview({ family, posts, messages, onNavigate, onSelectPerson, isAdmin, unreadCount })');
main = replaceOnce(main, '{messages.filter((message) => !message.read).length} lời nhắn chưa đọc', '{unreadCount} lời nhắn chưa đọc');
contact = replaceOnce(contact,
  "const post=(url,data,method='POST')=>api(url,{method,body:JSON.stringify(data)});",
  "// Toolbar notification sync v1\nconst post=async(url,data,method='POST')=>{const result=await api(url,{method,body:JSON.stringify(data)});if(url.startsWith('/api/admin/contact-'))window.dispatchEvent(new Event('giapha:contact-changed'));return result;};"
);
contact = replaceOnce(contact, 'const reload=()=>setRefresh(n=>n+1);', "const reload=()=>setRefresh(n=>n+1);\n useEffect(()=>{const openInbox=()=>{setSettings(false);setRefresh(n=>n+1);};window.addEventListener('giapha:inbox-refresh',openInbox);return()=>window.removeEventListener('giapha:inbox-refresh',openInbox);},[]);");
contact = replaceOnce(contact, 'if(active){setData(result);', "if(active){window.dispatchEvent(new CustomEvent('giapha:contact-summary',{detail:result.summary}));setData(result);");
writeFileSync(mainPath, main);
writeFileSync(contactPath, contact);
console.log('Toolbar integrated: no account or database data changed.');
