import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./polish.css";
import "./mobile.css";
import "./heritage-refresh.css";
import "./phase32.css";
import "./phase33.css";
import "./phase34.css";
import "./phase341.css";
import "./phase343.css";
import "./phase41.css";
import "./phase42.css";
import { KinshipPage } from "./KinshipPage.jsx";
import { FocusedFamilyTree } from "./FocusedFamilyTree.jsx";
import { WholeFamilyNetwork, TreeZoom } from "./WholeFamilyNetwork.jsx";
import { ProfileFamilyRelations } from "./ProfileFamilyRelations.jsx";
import { buildGedcom } from "./gedcom-export.mjs";
import { GedcomImportPanel } from "./GedcomImportPanel.jsx";
import { BranchMemberPanel } from "./BranchEditor.jsx";
import { TwoFactorChallenge,TwoFactorSettings } from "./TwoFactor.jsx";
import { buildFamilyBook } from "./family-book.mjs";
const foldSearch = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().trim();
import { Icon } from "./HeritageIcon.jsx";
import { DisplayProvider, DisplaySettings } from "./DisplaySettings.jsx";
import { GalleryPage, uploadMedia, readJson, ErrorBoundary, MyStories } from "./Phase32.jsx";
import { LocationsPage } from "./LocationsPage.jsx";
import { BackupCard, ChangePasswordModal, ForcedPasswordScreen, TemporaryPasswordPanel } from "./AccountSecurity.jsx";
import { PostEditorModal, PostsPage } from "./PostsPage.jsx";
import { PublicPostArticle, PublicPostList } from "./PostViews.jsx";
import { EventsPage, EventWhenFacts, PublicEventRows, UpcomingEventsList } from "./EventsPage.jsx";
import { EventDateFields } from "./EventDateFields.jsx";
import { PROVINCES, matchProvince } from "./vietnamProvinces.js";
import "./phase43.css";
import "./phase431.css";
import "./phase51.css";
// Contact center integration v1
import { ContactInbox, PublicContact } from "./ContactCenter.jsx";
// Toolbar controls integration v1
import { ToolbarMailbox, ToolbarAccount } from "./ToolbarControls.jsx";
// Safety center integration v1
import { SafetyCenter } from "./SafetyCenter.jsx";
// Heritage menu integration v1
import { PublicNavigation, MemberQuickNavigation } from "./HeritageNavigation.jsx";
// Social membership integration v1
import { SocialRegistration, SocialAuthButtons, SocialReturnNotice, socialInitialSection } from "./SocialRegistration.jsx";
// Design direction A: Di san Viet. Last import intentionally wins over legacy public/profile styles.
import "./di-san-viet.css";
import "./family-layout.css";
import "./tree-mobile.css";
import "./mobile-lists.css";
import "./admin-users.css";
import "./readability.css";
import { reviewGenealogy } from "./data-quality.mjs";
import { ListSearch } from "./ListSearch.jsx";

const navigation = [
  { id: "overview", label: "Tổng quan", icon: "dashboard" },
  { id: "tree", label: "Phả đồ", icon: "lineage", group: "Gia phả" },
  { id: "members", label: "Thành viên", icon: "members" },
  { id: "kinship", label: "Tra cứu họ hàng", icon: "kinship" },
  { id: "locations", label: "Quê quán", icon: "pin" },
  { id: "events", label: "Sự kiện", icon: "calendar", group: "Hoạt động" },
  { id: "forum", label: "Trao đổi nội bộ", icon: "forum" },
  { id: "contribute", label: "Gửi câu chuyện", icon: "quill" },
  { id: "posts", label: "Bài viết", icon: "scroll", group: "Tư liệu" },
  { id: "gallery", label: "Thư viện", icon: "gallery" },
  { id: "timeline", label: "Nhật ký thế hệ", icon: "history" },
  { id: "inbox", label: "Hòm thư", icon: "inbox", badge: true, group: "Quản trị" },
  { id: "approvals", label: "Xét duyệt nội dung", icon: "seal" },
  { id: "admins", label: "Quản trị viên", icon: "shield" },
  { id: "website", label: "Website dòng họ", icon: "settings", group: "Hệ thống" },
  { id: "import", label: "Nhập / xuất dữ liệu", icon: "archive" },
  { id: "safety", label: "An toàn dữ liệu", icon: "safety" },
  { id: "activity", label: "Nhật ký hoạt động", icon: "activity" },
  { id: "twofactor", label: "Bảo mật 2FA", icon: "shield" },
];

const publicNavigationIcons = {
  "Trang chủ": "home",
  "Về dòng họ": "roots",
  "Sự kiện": "calendar",
  "Tin tức": "scroll",
  "Ký ức & Phả ký": "book",
  "Liên hệ": "mail"
};

const pageTitles = {
  kinship: "Tra cứu quan hệ dòng họ", overview: "Tổng quan", tree: "Phả đồ dòng họ", members: "Thành viên",
  import: "Nhập và xuất dữ liệu", events: "Lịch sự kiện", posts: "Bài viết & phả ký",
  gallery: "Thư viện dòng họ", inbox: "Hòm thư dòng họ", website: "Thiết lập website",
  admins: "Quản lý tài khoản", approvals: "Xét duyệt nội dung", locations: "Quê quán các chi",
  timeline: "Nhật ký thế hệ", contribute: "Gửi câu chuyện dòng họ", forum: "Trao đổi nội bộ",
  safety: "An toàn dữ liệu", twofactor:"Bảo mật hai bước", activity: "Nhật ký hoạt động", personProfile: "Hồ sơ thành viên"
};

const defaultMenuItems = ["Trang chủ", "Phả ký", "Phả đồ", "Tin tức", "Sự kiện", "Liên hệ"];

const themes = [
  { id: "heritage", name: "Nếp nhà", color: "#7d2a27" },
  { id: "earth", name: "Đất quê", color: "#9b6845" },
  { id: "indigo", name: "Lam cổ", color: "#455b73" },
  { id: "lacquer", name: "Sơn mài", color: "#27211e" },
  { id: "lotus", name: "Sen thanh", color: "#718879" },
  { id: "parchment", name: "Giấy dó", color: "#b1945d" }
];


function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadCsv(rows, filename) {
  const csv = rows.map((row) => row.map((value) => {
    const text = String(value ?? "");
    return `"${text.replace(/"/g, '""')}"`;
  }).join(",")).join("\r\n");
  downloadBlob(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), filename);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === '"' && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  if (!rows.length) return [];
  const headers = rows[0].map((header) => header.trim().toLowerCase().replace(/^\uFEFF/, ""));
  return rows.slice(1).map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function getPersonFormValues(form, family) {
  const values = Object.fromEntries(new FormData(form).entries());
  const parentIds = [values.fatherId, values.motherId].filter(Boolean);
  const parents = family.people.filter((person) => parentIds.includes(person.id));
  delete values.fatherId;
  delete values.motherId;
  values.generation = Number(values.generation) || 1;
  if ("recordVersion" in values) values.recordVersion = Number(values.recordVersion);
  values.parentIds = parentIds;
  values.spouseId = values.spouseId || "";
  values.photo = values.photo || "";
  return values;
}

function eventDateForInput(value = "") {
  const match = String(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : String(value);
}

function formatEventDate(value = "") {
  const isoDate = eventDateForInput(value);
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value);
}

function parseEventDate(value) {
  const isoDate = eventDateForInput(value);
  const date = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function exportPeople(people) {
  const rows = [
    ["Họ tên", "Giới tính", "Đời", "Quan hệ", "Năm sinh", "Năm mất", "Chi", "Địa chỉ", "Tỉnh/thành"],
    ...people.map((person) => [
      person.name,
      person.gender === "female" ? "Nữ" : "Nam",
      person.generation,
      person.relation || "",
      person.birth || "",
      person.death || "",
      person.branch || "",
      person.address || "",
      PROVINCES.find((item) => item.key === person.province)?.name || ""
    ])
  ];
  downloadCsv(rows, "gia-pha-thanh-vien.csv");
}

function App() {
  const initialPersonId = new URLSearchParams(window.location.search).get("member");
  const [auth, setAuth] = useState({ ready: false, bootstrapRequired: false, bootstrapEnabled: false, bootstrapTokenRequired: false, user: null, twoFactorRequired: false });
  const [publicData, setPublicData] = useState(null);
  const [family, setFamily] = useState(null);
  const [narrow,setNarrow]=useState(()=>{try{return localStorage.getItem("family.nav.compact")==="1"}catch{return false}});
  useEffect(()=>{try{localStorage.setItem("family.nav.compact",narrow?"1":"0")}catch{}},[narrow]);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [active, setActive] = useState(() => initialPersonId ? "personProfile" : "overview");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [profileReturnPage, setProfileReturnPage] = useState("tree");
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [posts, setPosts] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [messages, setMessages] = useState([]);
  const [inboxUnread, setInboxUnread] = useState(0);
  const [activity, setActivity] = useState([]);
  const [theme, setTheme] = useState("heritage");
  const [siteName, setSiteName] = useState("Gia phả dòng họ Trần");
  const [siteIntro, setSiteIntro] = useState("Nơi lưu giữ gốc tích, phả hệ và những giá trị truyền thống của con cháu qua bao thế hệ.");
  const [templeAddress, setTempleAddress] = useState("");
  const [menuItems, setMenuItems] = useState(defaultMenuItems);
  const [customDomain, setCustomDomain] = useState("");
  const [websitePreview, setWebsitePreview] = useState(false);
  const [memberFilter, setMemberFilter] = useState({ generation: "all", gender: "all", status: "all", branch: "all", location: "all" });
  const [zoom, setZoom] = useState(100);
  const [pin,setPin]=useState(null);
  const [reviewPage,setReviewPage]=useState(null);
  const [treeView, setTreeView] = useState("lineage");
  const [treeFocusId, setTreeFocusId] = useState(initialPersonId || "");
  const treeViewportRef = useRef({left:0,top:0});
  const wholeNetworkViewportRef = useRef({left:0,top:0});
  const [collapsed, setCollapsed] = useState({});
  const [importResult, setImportResult] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    Promise.all([fetch("/api/auth/status"), fetch("/api/public")])
      .then(async ([authResponse, publicResponse]) => {
        if (!authResponse.ok || !publicResponse.ok) throw new Error("Không tải được trang dòng họ.");
        const [authResult, publicResult] = await Promise.all([authResponse.json(), publicResponse.json()]);
        setAuth({
          ready: true,
          bootstrapRequired: authResult.bootstrapRequired,
          bootstrapEnabled: authResult.bootstrapEnabled,
          bootstrapTokenRequired: authResult.bootstrapTokenRequired,
          user: authResult.user,
          twoFactorRequired: authResult.twoFactorRequired===true
        });
        setPublicData(publicResult);
        if (publicResult.theme) setTheme(publicResult.theme);
        if (publicResult.siteName) setSiteName(publicResult.siteName);
        if (publicResult.siteIntro) setSiteIntro(publicResult.siteIntro);
        if (publicResult.templeAddress !== undefined) setTempleAddress(publicResult.templeAddress);
        if (Array.isArray(publicResult.menuItems)) setMenuItems(publicResult.menuItems);
      })
      .catch((cause) => {
        setAuth({ ready: true, bootstrapRequired: false, bootstrapEnabled: false, bootstrapTokenRequired: false, user: null });
        setError(cause.message);
      });
  }, []);

  useEffect(() => {
    if (!auth.user || auth.user.mustChangePassword) {
      setFamily(null);
      return undefined;
    }
    let activeRequest = true;
    Promise.all([fetch("/api/family"), fetch("/api/posts"), fetch("/api/albums"), fetch("/api/activity")])
      .then(async ([familyResponse, postsResponse, albumsResponse, activityResponse]) => {
        const [familyResult, postsResult, albumsResult, activityResult] = await Promise.all([
          familyResponse.json(),
          postsResponse.json(),
          albumsResponse.json(),
          activityResponse.json()
        ]);
        if (!familyResponse.ok || !postsResponse.ok || !albumsResponse.ok || !activityResponse.ok) {
          throw new Error(familyResult.error || postsResult.error || albumsResult.error || activityResult.error || "Không tải được dữ liệu gia phả.");
        }
        if (!activeRequest) return;
        setFamily(familyResult);
        setPosts(postsResult);
        setAlbums(albumsResult);
        setActivity(activityResult);
        if (familyResult.settings) {
          setTheme(familyResult.settings.theme || "heritage");
          setSiteName(familyResult.settings.siteName || familyResult.name);
          setSiteIntro(familyResult.settings.siteIntro || familyResult.description);
          setTempleAddress(familyResult.settings.templeAddress || "");
          setMenuItems(Array.isArray(familyResult.settings.menuItems) ? familyResult.settings.menuItems : defaultMenuItems);
          setCustomDomain(familyResult.settings.customDomain || "");
        }
        setCollapsed(getInitialCollapsedBranches(familyResult.people));
        if (initialPersonId) {
          const initialPerson = familyResult.people.find((person) => String(person.id) === initialPersonId);
          if (initialPerson) {
            setSelected(initialPerson);
            setProfileReturnPage("tree");
            setActive("personProfile");
          } else {
            setActive("overview");
            const url = new URL(window.location.href);
            url.searchParams.delete("member");
            window.history.replaceState(null, "", url);
          }
        }
      })
      .catch((cause) => { if (activeRequest) setError(cause.message); });
    return () => { activeRequest = false; };
  }, [auth.user, initialPersonId]);

  useEffect(() => {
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


  useEffect(() => {
    function syncProfileRoute() {
      const memberId = new URLSearchParams(window.location.search).get("member");
      const person = family?.people.find((member) => String(member.id) === memberId);
      if (person) {
        setTreeFocusId(person.id);
        setSelected(person);
        setActive("personProfile");
      } else if (active === "personProfile") {
        setSelected(null);
        setActive(profileReturnPage);
      }
    }
    window.addEventListener("popstate", syncProfileRoute);
    return () => window.removeEventListener("popstate", syncProfileRoute);
  }, [active, family, profileReturnPage]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const people = useMemo(() => {
    if (!family) return [];
    return family.people.filter((person) => {
      const matchesQuery = foldSearch([person.name, person.branch, person.address].join(" ")).includes(foldSearch(query));
      const matchesGeneration = memberFilter.generation === "all" || String(person.generation) === memberFilter.generation;
      const matchesGender = memberFilter.gender === "all" || person.gender === memberFilter.gender;
      const isAlive = !person.death;
      const matchesStatus = memberFilter.status === "all" || (memberFilter.status === "alive" ? isAlive : !isAlive);
      const matchesBranch = memberFilter.branch === "all" || (person.branch || "Chưa phân chi") === memberFilter.branch;
      const matchesLocation = memberFilter.location === "all" || (person.address || "Chưa cập nhật") === memberFilter.location;
      return matchesQuery && matchesGeneration && matchesGender && matchesStatus && matchesBranch && matchesLocation;
    });
  }, [family, query, memberFilter]);

  const unreadCount = inboxUnread;
  const generationCount = family ? new Set(family.people.map((person) => person.generation)).size : 0;
  function refreshActivity() {
    fetch("/api/activity")
      .then(async (response) => (response.ok ? response.json() : null))
      .then((result) => { if (Array.isArray(result)) setActivity(result); })
      .catch(() => {});
  }
  const log = () => refreshActivity();

  function openPersonProfile(person) {
    window.scrollTo(0,0);
    setTreeFocusId(person.id);
    if (active !== "personProfile") setProfileReturnPage(active);
    setSelected(person);
    setActive("personProfile");
    const url = new URL(window.location.href);
    url.searchParams.set("member", person.id);
    window.history.pushState({ memberId: String(person.id) }, "", url);
  }

  function closePersonProfile() {
    setSelected(null);
    setActive(profileReturnPage);
    const url = new URL(window.location.href);
    url.searchParams.delete("member");
    window.history.replaceState({ page: profileReturnPage }, "", url);
  }

  function navigateToSection(section,review=null) {
    setReviewPage(section==="safety" ? review : null);
    setActive(section);
    window.scrollTo(0,0);
    setQuery("");
    setSelected(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("member");
    window.history.replaceState({ page: section }, "", url);
  }

  async function exportGedcomSafely({includeLiving=false}={}){
    if(auth.user?.role!=='admin'){setError('Chỉ quản trị viên mới có thể xuất GEDCOM.');return;}
    if(includeLiving&&!window.confirm(
      'Tệp GEDCOM sẽ bao gồm họ tên và quan hệ của người còn sống hoặc chưa rõ tình trạng. '+
      'Chỉ lưu trong thiết bị tin cậy và không công khai. Bạn xác nhận muốn xuất toàn bộ?'
    ))return;
    try {
      const response=await fetch('/api/family/relationships',{credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw Error('Không xác minh được quyền truy cập quan hệ gia phả.');
      const relations=await response.json();
      const result=buildGedcom(family?.people||[],relations,{includeLiving});
      if(!result.summary.individuals)throw Error(
        'Không có hồ sơ đủ điều kiện xuất. Hãy kiểm tra năm mất hoặc lựa chọn xuất người còn sống.'
      );
      const filename='gia-pha-'+new Date().toISOString().slice(0,10)+(includeLiving?'-day-du':'-rieng-tu')+'.ged';
      downloadBlob(new Blob([result.text],{type:'text/plain;charset=utf-8'}),filename);
      setNotice('Đã xuất GEDCOM: '+result.summary.individuals+' người, '+result.summary.families+
        ' nhóm gia đình. '+result.summary.omittedPrivacy+' hồ sơ được ẩn theo quyền riêng tư.');
    }catch(e){setError('Không thể xuất GEDCOM: '+e.message);}
  }

  async function exportBookSafely({includeLiving=false,includeBiography=false}={}){
    if(auth.user?.role!=='admin'){setError('Chỉ quản trị viên được xuất sách gia phả.');return;}
    if(includeLiving&&!window.confirm(
      'Bản sách sẽ bao gồm tên và quan hệ của người còn sống hoặc chưa rõ tình trạng. '+
      'Chỉ lưu trữ trên thiết bị tin cậy, không đăng công khai. Bạn xác nhận?'
    ))return;
    if(includeBiography&&!window.confirm(
      'Tiểu sử có thể nhắc tới thông tin riêng tư của người khác. '+
      'Bạn đã kiểm tra nội dung và thực sự muốn đưa tiểu sử vào bản sách?'
    ))return;
    try{
      const response=await fetch('/api/family/relationships',{credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw Error('Không xác minh được quyền truy cập quan hệ gia phả.');
      const relations=await response.json();
      const result=buildFamilyBook(family?.people||[],relations,
        {familyName:family?.name,includeLiving,includeBiography});
      const file='sach-gia-pha-'+new Date().toISOString().slice(0,10)+
        (includeLiving?'-day-du':'-rieng-tu')+'.html';
      downloadBlob(new Blob([result.html],{type:'text/html;charset=utf-8'}),file);
      setNotice('Đã tạo sách gia phả: '+result.summary.people+' người, '+
        result.summary.generations+' thế hệ. '+result.summary.omittedPrivacy+
        ' hồ sơ được ẩn; mở tệp HTML và chọn In để lưu PDF.');
    }catch(e){setError('Không xuất được sách gia phả: '+e.message);}
  }

  async function refreshFamilySafely() {
    try {
      const response = await fetch('/api/family', { cache: 'no-store' });
      const next = await readJson(response);
      if (!response.ok) throw Error(next.error || 'Không tải được gia phả.');
      setFamily(next);
      setSelected(old => old ? next.people.find(p => p.id === old.id) || null : null);
    } catch (cause) { setError('Thao tác có thể đã được lưu, nhưng chưa tải lại được dữ liệu: ' + cause.message); }
  }
  useEffect(() => {
    const open = () => navigateToSection('safety');
    window.addEventListener('giapha:open-safety', open);
    return () => window.removeEventListener('giapha:open-safety', open);
  }, []);

  async function addPerson(event) {
    event.preventDefault();
    const person = getPersonFormValues(event.currentTarget, family);
    try {
      const response = await fetch("/api/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(person)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể thêm thành viên.");
      setFamily((current) => ({ ...current, people: [...current.people, result] }));
      setModal(null);
      log(`đã thêm thành viên ${result.name}`);
      setNotice("Đã thêm thành viên vào phả đồ.");
      await refreshFamilySafely();
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function updatePerson(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = getPersonFormValues(form, family);
    const personId = new FormData(form).get("id");
    delete values.id;
    try {
      const response = await fetch(`/api/people/${personId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể cập nhật hồ sơ.");
      setFamily((current) => ({ ...current, people: current.people.map((person) => person.id === result.id ? result : person) }));
      setSelected(result);
      setModal(null);
      log(`đã cập nhật hồ sơ ${result.name}`);
      setNotice("Đã cập nhật hồ sơ thành viên.");
      await refreshFamilySafely();
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function deletePerson(person) {
    if (!window.confirm(`Chuyển hồ sơ ${person.name} vào thùng rác? Hồ sơ sẽ ẩn khỏi phả đồ; nội dung và quan hệ gốc vẫn được giữ để khôi phục.`)) return;
    try {
      const response = await fetch(`/api/people/${person.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recordVersion: person.recordVersion }) });
      if (!response.ok) { const failure = await readJson(response); throw new Error(failure.error || "Không thể chuyển hồ sơ vào thùng rác."); }
      setFamily((current) => ({ ...current, people: current.people.filter((member) => member.id !== person.id) }));
      closePersonProfile();
      log(`đã xóa hồ sơ ${person.name}`);
      setNotice("Đã chuyển hồ sơ vào thùng rác. Có thể khôi phục trong An toàn dữ liệu.");
      await refreshFamilySafely();
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function saveEvent(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form.entries());
    data.lunar = data.lunar === "on";
    data.lunarLeap = data.lunar && data.lunarLeap === "on";
    data.reminder = data.reminder === "on";
    data.date = formatEventDate(data.date);
    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể tạo sự kiện.");
      setFamily((current) => ({ ...current, events: [...current.events, result] }));
      setModal(null);
      log(`đã tạo sự kiện ${result.title}`);
      setNotice("Đã tạo sự kiện.");
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function updateEvent(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form.entries());
    const eventId = data.id;
    delete data.id;
    data.lunar = data.lunar === "on";
    data.lunarLeap = data.lunar && data.lunarLeap === "on";
    data.reminder = data.reminder === "on";
    data.date = formatEventDate(data.date);
    try {
      const response = await fetch(`/api/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể cập nhật sự kiện.");
      setFamily((current) => ({ ...current, events: current.events.map((item) => item.id === eventId ? result : item) }));
      setModal(null);
      log(`đã cập nhật sự kiện ${result.title}`);
      setNotice("Đã cập nhật sự kiện.");
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function deleteEvent(event) {
    if (!window.confirm(`Xóa sự kiện “${event.title}”?`)) return;
    try {
      const response = await fetch(`/api/events/${event.id}`, { method: "DELETE" });
      if (!response.ok) {
        const result = await readJson(response);
        throw new Error(result.error || "Không thể xóa sự kiện.");
      }
      setFamily((current) => ({ ...current, events: current.events.filter((item) => item.id !== event.id) }));
      setModal(null);
      log(`đã xóa sự kiện ${event.title}`);
      setNotice("Đã xóa sự kiện.");
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function handleImport(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setImportResult("");
    try {
      const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
      if (!rows.length) throw new Error("Tệp không có dòng dữ liệu nào.");
      const peopleToImport = rows.map((row, index) => {
        const values = Object.fromEntries(Object.entries(row).map(([key, value]) => [String(key).trim().toLowerCase(), value]));
        const name = values["họ tên"] || values["ho ten"] || values.name || values["họ và tên"];
        if (!String(name || "").trim()) throw new Error(`Dòng ${index + 2}: cần có cột Họ tên và giá trị tương ứng.`);
        const rawGender = String(values["giới tính"] || values.gender || "").toLowerCase();
        return {
          name: String(name).trim(),
          gender: rawGender.startsWith("nữ") || rawGender.startsWith("nu") || rawGender === "female" ? "female" : "male",
          generation: Number(values["đời"] || values["doi"] || values.generation) || 1,
          relation: String(values["quan hệ"] || values["quan he"] || values.relation || "Thành viên"),
          birth: String(values["năm sinh"] || values["nam sinh"] || values.birth || ""),
          death: String(values["năm mất"] || values["nam mat"] || values.death || ""),
          branch: String(values["chi"] || values.branch || "Chưa phân chi"),
          address: String(values["địa chỉ"] || values["dia chi"] || values.address || ""),
          province: matchProvince(String(values["tỉnh/thành"] || values["tỉnh thành"] || values["tinh/thanh"] || values.province || ""))?.key || ""
        };
      });
      const response = await fetch("/api/people/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ people: peopleToImport })
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Nhập dữ liệu thất bại.");
      setFamily((current) => ({ ...current, people: [...current.people, ...result.people] }));
      setImportResult(`Đã nhập ${result.imported} thành viên. Hãy kiểm tra phả đồ và danh sách.`);
      log(`đã nhập ${result.imported} thành viên từ tệp Excel`);
      setNotice("Nhập dữ liệu thành công.");
      await refreshFamilySafely();
    } catch (cause) {
      setImportResult(cause.message);
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  function downloadTemplate() {
    downloadCsv([
      ["Họ tên", "Giới tính", "Đời", "Quan hệ", "Năm sinh", "Năm mất", "Chi", "Địa chỉ", "Tỉnh/thành"],
      ["Nguyễn Văn Mẫu", "Nam", "1", "Trưởng nam", "1980", "", "Chi trưởng", "12 Lê Lợi, Hội An", "Đà Nẵng"]
    ], "mau-nhap-gia-pha.csv");
  }

  async function assignProvince(person, province) {
    const response = await fetch(`/api/people/${person.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ province, recordVersion: person.recordVersion }) });
    const result = await readJson(response).catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Không thể lưu tỉnh/thành.");
    setFamily((current) => ({ ...current, people: current.people.map((item) => (item.id === result.id ? result : item)) }));
  }

  async function bulkAssignProvince(ids, province) {
    const response = await fetch("/api/people/bulk-province", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, province, recordVersions: Object.fromEntries(family.people.filter(p => ids.includes(p.id)).map(p => [p.id, p.recordVersion])) }) });
    const result = await readJson(response).catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Không thể gán tỉnh/thành.");
    const changed = new Set(ids);
    setFamily((current) => ({ ...current, people: current.people.map((item) => (changed.has(item.id) ? { ...item, province } : item)) }));
    log(`đã gán tỉnh/thành cho ${result.updated} hồ sơ`);
    await refreshFamilySafely();
    return result.updated;
  }

  async function refreshAlbums() { const r=await fetch("/api/albums"); const data=await readJson(r); if(!r.ok) throw Error(data.error); setAlbums(data); }

  async function createAlbum(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const title = formData.get("title");
    const description = formData.get("description") || "";
    try {
      const response = await fetch("/api/albums", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description })
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể tạo album.");
      setAlbums((current) => [result, ...current]);
      setModal(null);
      refreshActivity();
      const files = formData.getAll("media").filter(f=>f.size);
      try { for (const file of files) await uploadMedia(result.id,file); await refreshAlbums(); setNotice("Đã tạo album ảnh và lưu tư liệu."); } catch(e) { setError("Album đã tạo. Một số tệp chưa tải: "+e.message+". Mở album để tải lại."); await refreshAlbums().catch(()=>{}); }
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function deleteMessages(ids) {
    if (!ids.length || !window.confirm("Xóa vĩnh viễn "+ids.length+" lời nhắn đã chọn?")) return false;
    try {
      for(let i=0;i<ids.length;i+=100){
        const batch=ids.slice(i,i+100);
        const response=await fetch("/api/admin/contact-messages/bulk-delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ids:batch})});
        const result=await readJson(response);
        if(!response.ok)throw new Error(result.error || "Không thể xóa thư.");
        setMessages(current=>current.filter(m=>!batch.includes(m.id)));
      }
      setNotice("Đã xóa lời nhắn.");
      return true;
    } catch(cause){setError(cause.message);return false;}
  }

  async function markMessage(messageId, read = true) {
    try {
      const response = await fetch(`/api/admin/contact-messages/${encodeURIComponent(messageId)}/read`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ read })
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể cập nhật lời nhắn.");
      setMessages(current => current.map(message => message.id === messageId ? { ...message, read } : message));
    } catch (cause) { setError(cause.message); }
  }

  async function saveWebsiteSettings(overrides = {}) {
    try {
      const payload = {
        siteName,
        siteIntro,
        theme,
        templeAddress,
        menuItems,
        customDomain,
        ...overrides
      };
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể lưu cấu hình website.");
      setTheme(result.theme);
      setSiteName(result.siteName);
      setSiteIntro(result.siteIntro);
      setTempleAddress(result.templeAddress || "");
      setMenuItems(result.menuItems || defaultMenuItems);
      setCustomDomain(result.customDomain || "");
      setPublicData((current) => current ? { ...current, ...result } : current);
      refreshActivity();
      setNotice("Đã lưu cấu hình website dòng họ.");
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function submitAuthentication(mode, values) {
    const endpoint = mode === "bootstrap" ? "/api/auth/bootstrap" : "/api/auth/login";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values)
    });
    const result = await readJson(response);
    if (!response.ok) throw new Error(result.error || "Không thể đăng nhập.");
    setError("");
    setAuth({ ready: true, bootstrapRequired: false, bootstrapEnabled: false, bootstrapTokenRequired: false, user: result.user, twoFactorRequired: result.twoFactorRequired===true });
  }

  async function submitMembershipRequest(values) {
    const response = await fetch("/api/auth/membership-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values)
    });
    const result = await readJson(response);
    if (!response.ok) throw new Error(result.error || "Không thể gửi yêu cầu.");
    return result.message;
  }

  async function submitContact(values) {
    const response = await fetch("/api/public/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values)
    });
    const result = await readJson(response);
    if (!response.ok) throw new Error(result.error || "Không thể gửi lời nhắn.");
    return result.message;
  }

  async function logout() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("Không thể kết thúc phiên đăng nhập.");
    setAuth((current) => ({ ...current, user: null }));
    setFamily(null);
    setPin(null);
    setPosts([]);
    setAlbums([]);
    setMessages([]);
    setActivity([]);
    setWebsitePreview(false);
    setActive("overview");
  }

  function showPublicSite() {
    setWebsitePreview(true);
    fetch("/api/public")
      .then(async (response) => {
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error || "Không tải được website công khai.");
        setPublicData(result);
      })
      .catch((cause) => setError(cause.message));
  }

  if (!auth.ready) return <div className="loading"><span className="seal">GP</span><p>Đang mở không gian gia phả…</p></div>;
  if (auth.twoFactorRequired) return <TwoFactorChallenge
    onVerified={user=>{setError("");setAuth(current=>({...current,user,twoFactorRequired:false}));}}
    onLogout={async()=>{try{await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'});}catch{}
      setAuth(current=>({...current,user:null,twoFactorRequired:false}));}}
  />;
  if (!auth.user) return <PublicSite
    publicData={publicData}
    bootstrapRequired={auth.bootstrapRequired}
    bootstrapEnabled={auth.bootstrapEnabled}
    bootstrapTokenRequired={auth.bootstrapTokenRequired}
    loadError={error}
    onAuthenticate={submitAuthentication}
    onJoin={submitMembershipRequest}
    onContact={submitContact}
  />;
  if (auth.user.mustChangePassword) return <ForcedPasswordScreen
    user={auth.user}
    onChanged={(result) => { setError(""); setAuth((current) => ({ ...current, user: result.user })); setNotice(result.message || "Đã đổi mật khẩu."); }}
    onLogout={() => logout().catch((cause) => setError(cause.message))}
  />;
  if (websitePreview) {
    return <PublicSite publicData={publicData} siteNameOverride={siteName} siteIntroOverride={siteIntro} theme={theme} onBack={() => setWebsitePreview(false)} onContact={submitContact} onJoin={submitMembershipRequest} />;
  }
  if (!family && !error) return <div className="loading"><span className="seal">GP</span><p>Đang tải dữ liệu thành viên…</p></div>;
  if (!family) return <div className="load-error"><strong>Không mở được dữ liệu</strong><p>{error}</p><button className="button primary" onClick={() => window.location.reload()}>Thử lại</button></div>;

  const currentPageTitle = active === "personProfile" ? selected?.name || pageTitles.personProfile : pageTitles[active];
  const isAdmin = auth.user.role === "admin";
  const home=pin&&pin.owner===auth.user.id ? family.people.find(p=>p.id===pin.id) : null;
  const goHome=()=>{
    if(!home)return;
    wholeNetworkViewportRef.current={left:0,top:0};
    setTreeFocusId(home.id);
    setTreeView("network");
    navigateToSection("tree");
  };
  const visibleNavigation = navigation.filter((item) => isAdmin || !["import", "website", "admins", "approvals", "inbox", "safety"].includes(item.id));
  const todayLabel = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(new Date()).toUpperCase();

  return (
    <div className="app-shell" data-compact={narrow} data-page={active} style={{ "--accent": themes.find((item) => item.id === theme)?.color || "#7d2a27" }}>
      <aside className={`sidebar ${mobileMenu ? "mobile-open" : ""}`}>
        <button className="brand" onClick={() => navigateToSection("overview")} aria-label="Về tổng quan">
          <div className="seal">GP</div>
          <div><strong>GIA PHẢ</strong><span>KHÔNG GIAN DÒNG HỌ</span></div>
        </button>
        <div className="family-switcher"><span className="family-avatar">{family.name.replace(/^Dòng họ\s+/i, "").charAt(0)}</span><span><small>ĐANG QUẢN LÝ</small><strong>{displayFamilyName(family.name)}</strong></span></div>
        <MemberQuickNavigation items={visibleNavigation} active={active === "personProfile" ? profileReturnPage : active} open={mobileMenu} onToggle={() => setMobileMenu(v => !v)} onClose={() => setMobileMenu(false)} onNavigate={id => { navigateToSection(id); setMobileMenu(false); }} panelId="family-navigation" />
        <nav id="family-navigation" className="side-nav" aria-label="Tất cả menu dòng họ">
          {visibleNavigation.map((item) => (
            <React.Fragment key={item.id}>
              {(item.group||(!isAdmin&&item.id==="activity")) && <div className="nav-group">{item.group||"Tài khoản"}</div>}
              <button title={item.label} aria-label={item.label} aria-current={active === item.id || active === "personProfile" && profileReturnPage === item.id ? "page" : undefined} className={`nav-item ${active === item.id || active === "personProfile" && profileReturnPage === item.id ? "active" : ""}`} onClick={() => {navigateToSection(item.id);setMobileMenu(false);}}>
                <Icon>{item.icon}</Icon><span>{item.label}</span>{item.badge && unreadCount > 0 && <em>{unreadCount}</em>}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="plan-card"><span>{isAdmin ? "KHÔNG GIAN DÒNG HỌ" : "KẾT NỐI CỘI NGUỒN"}</span><strong>{family.people.length} <small>thành viên</small></strong><div className="plan-progress"><i style={{ width: `${Math.min(family.people.length / 2, 100)}%` }} /></div><button onClick={() => navigateToSection(isAdmin ? "website" : "tree")}>{isAdmin ? "Quản lý không gian" : "Mở phả đồ"} <span>→</span></button></div>
          {auth.user.passwordEnabled !== false && <button className="sidebar-password" onClick={() => {setMobileMenu(false);setModal({ type: "password" });}}><Icon>key</Icon> Đổi mật khẩu</button>}
          <button className="profile-button" onClick={() => logout().catch((cause) => setError(cause.message))} title="Đăng xuất">
            <span className="profile-avatar">{auth.user.name.charAt(0)}</span>
            <span><strong>{auth.user.name}</strong><small>{isAdmin ? "Quản trị viên" : "Thành viên"}</small></span>
            <b>↪</b>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <input ref={fileInput} className="file-input" type="file" accept=".csv,text/csv" onChange={handleImport} />
        <header className="topbar">
          <button className="nav-size" aria-pressed={narrow} title={narrow?"Mở rộng menu":"Thu gọn menu"} aria-label={narrow?"Mở rộng menu":"Thu gọn menu"} onClick={()=>setNarrow(!narrow)}><Icon small>menu</Icon></button>
          {active==="tree"&&<div className="tm-title"><h1>Phả đồ</h1><small>{family.people.length} người · {new Set(family.people.map(p=>p.generation)).size} đời</small></div>}
          {["members","events","posts"].includes(active)&&<div className="list-caption">
            <h1>{{members:"Thành viên",events:"Sự kiện",posts:"Bài viết"}[active]}</h1>
            <small>{active==="members"?family.people.length+" người":active==="events"?family.events.length+" sự kiện":posts.length+" bài viết"}</small>
          </div>}
          <RosterSearch people={family.people} onSelect={openPersonProfile}/>
          <div className="breadcrumb"><span>Không gian dòng họ</span><b>/</b><strong>{currentPageTitle}</strong></div>
          <div className="topbar-actions"><DisplaySettings />
            <button className="icon-button" title="Xem website công khai" onClick={showPublicSite}><Icon small>external</Icon> <span>Xem website</span></button>
            {isAdmin && <ToolbarMailbox unreadCount={unreadCount} active={active === "inbox"} onOpen={() => { navigateToSection("inbox"); setMobileMenu(false); window.dispatchEvent(new Event("giapha:inbox-refresh")); setNotice("Đã mở và làm mới hòm thư."); }} />}
            <ToolbarAccount user={auth.user} onChangePassword={() => setModal({ type: "password" })} onLogout={logout} />
          </div>
        </header>

        <div className="page-content">
          {error && <div className="inline-error"><span>{error}</span><button onClick={() => setError("")}>Đóng</button></div>}
          {active === "personProfile" && selected ? <PersonProfilePage
            person={selected}
            pinned={home?.id===selected.id}
            onPin={()=>{
              const remove=home?.id===selected.id;
              setPin(remove?null:{owner:auth.user.id,id:selected.id});
              setNotice(remove?"Đã bỏ dấu trang.":"Đã lưu vị trí trong phiên này. Tài khoản và hồ sơ không thay đổi.");
            }}
            onHistory={()=>navigateToSection("safety",{tab:"history",id:selected.id})}
            people={family.people}
            returnTitle={pageTitles[profileReturnPage] || pageTitles.tree}
            onBack={closePersonProfile}
            onSelect={openPersonProfile}
            onEdit={() => setModal({ type: "personEdit", person: selected })}
            onAddRelative={(person) => setModal({ type: "person", person })}
            onNotice={setNotice}
            onDelete={() => deletePerson(selected)}
            canManage={isAdmin}
          /> : <>
            <div className={`page-heading ${active === "members" ? "members-heading" : ""}`}>
              <div><span className="eyebrow">{active === "overview" ? todayLabel : "KHÔNG GIAN DÒNG HỌ"}</span><h1>{pageTitles[active]}</h1>
                <p>{active === "overview" ? "Cùng gìn giữ cội nguồn, kết nối các thế hệ." : active === "members" ? "Tìm theo tên, chi họ hoặc quê quán." : sectionSubtitle(active)}</p>
              </div>
              <div className="heading-actions">
                {isAdmin && (active === "tree" || active === "members" || active === "overview") && <button className="button primary" onClick={() => setModal({ type: "person" })}>＋ Thêm thành viên</button>}
                {isAdmin && active === "events" && <button className="button primary" onClick={() => setModal({ type: "event" })}>＋ Tạo sự kiện</button>}
                {isAdmin && active === "posts" && <button className="button primary" onClick={() => setModal({ type: "post" })}>＋ Viết bài</button>}
                {isAdmin && active === "gallery" && <button className="button primary" onClick={() => setModal({ type: "album" })}>＋ Tạo album</button>}
              </div>
            </div>
            {active === "overview" && <Overview home={home} goHome={goHome} unreadCount={unreadCount} family={family} posts={posts} messages={messages} onNavigate={navigateToSection} onSelectPerson={openPersonProfile} isAdmin={isAdmin} />}
            {active === "kinship" && <KinshipPage homeId={home?.id} people={family.people} />}
            {active === "tree" && <TreePage homeId={home?.id} onReview={isAdmin?()=>navigateToSection("safety",{tab:"relationships"}):null} onAdd={()=>setModal({type:"person"})} people={family.people} zoom={zoom} setZoom={setZoom} collapsed={collapsed} setCollapsed={setCollapsed} treeView={treeView} setTreeView={setTreeView} focusId={treeFocusId} setFocusId={setTreeFocusId} viewportRef={treeViewportRef} networkViewportRef={wholeNetworkViewportRef} onSelect={openPersonProfile} onExport={exportPeople} onGedcom={exportGedcomSafely} onBook={exportBookSafely} canManage={isAdmin} />}
            {active === "members" && <MembersPage onCreate={isAdmin?()=>setModal({type:"person"}):undefined} people={people} allPeople={family.people} query={query} setQuery={setQuery} filters={memberFilter} setFilters={setMemberFilter} onSelect={openPersonProfile} onExport={() => exportPeople(people)} inputRef={fileInput} onTemplate={downloadTemplate} canManage={isAdmin} />}
            {active === "members" && !isAdmin && <BranchMemberPanel people={family.people} onChanged={refreshFamilySafely} />}
            {active === "locations" && <LocationsPage people={family.people} onSelect={openPersonProfile} Avatar={PersonAvatar} canManage={isAdmin} onAssignProvince={assignProvince} onBulkAssignProvince={bulkAssignProvince} />}
            {active === "import" && isAdmin && <><ImportPage inputRef={fileInput} onFile={handleImport} onTemplate={downloadTemplate} onExport={() => exportPeople(people)} importResult={importResult} busy={busy} count={family.people.length} /><GedcomImportPanel existingPeople={family.people} onImported={async result=>{await refreshFamilySafely();setNotice(`Đã nhập ${result.imported} hồ sơ từ GEDCOM, dữ liệu cũ được giữ nguyên.`);}} /></>}
            {active === "events" && <EventsPage onCreate={isAdmin?()=>setModal({type:"event"}):undefined} events={family.events} onDetails={(event) => setModal({ type: "eventDetail", event, canManage: isAdmin })} />}
            {active === "timeline" && <TimelinePage events={family.events} posts={posts} />}
            {active === "posts" && <PostsPage onCreate={isAdmin?()=>setModal({type:"post"}):undefined} posts={posts} setPosts={setPosts} onLog={log} onNotice={setNotice} canManage={isAdmin} />}
            {active === "contribute" && <MemberContributionPage onNotice={setNotice} onBrowse={()=>navigateToSection("posts")} />}
            {active === "forum" && <DiscussionPage />}
            {active === "gallery" && <GalleryPage albums={albums} onRefresh={refreshAlbums} onCreate={() => setModal({ type: "album" })}  canManage={isAdmin} />}
            {active === "inbox" && isAdmin && <InboxPage messages={messages} onRead={markMessage} onDelete={deleteMessages} onSelect={(message) => { markMessage(message.id); setModal({ type: "message", message }); }} />}
            {active === "website" && isAdmin && <WebsitePage family={family} theme={theme} setTheme={setTheme} siteName={siteName} setSiteName={setSiteName} siteIntro={siteIntro} setSiteIntro={setSiteIntro} templeAddress={templeAddress} setTempleAddress={setTempleAddress} menuItems={menuItems} setMenuItems={setMenuItems} customDomain={customDomain} setCustomDomain={setCustomDomain} onPreview={showPublicSite} onSave={() => saveWebsiteSettings()} />}
            {active === "admins" && isAdmin && <AdminsPage onNotice={setNotice} currentUserId={auth.user.id} />}
            {active === "approvals" && isAdmin && <AdminApprovalsPage onNotice={setNotice} onPublished={post=>setPosts(current=>[post,...current.filter(p=>p.id!==post.id)])} onError={(message) => setError(message)} />}
            {active === "safety" && isAdmin && <SafetyCenter initial={reviewPage} people={family.people} onFamilyChanged={refreshFamilySafely} onOpenPerson={id => { const person = family.people.find(p => p.id === id); if (person) openPersonProfile(person); else setError("Hồ sơ không ở danh sách hoạt động. Hãy kiểm tra Thùng rác."); }} />}
            {active === "activity" && <ActivityPage activity={activity} isAdmin={isAdmin} />}
            {active === "twofactor" && <TwoFactorSettings onChanged={enabled=>setAuth(current=>({...current,user:{...current.user,twoFactorEnabled:enabled}}))} />}
          </>}
        </div>
      </main>

      {modal?.type === "password" && <ChangePasswordModal onClose={() => setModal(null)} onChanged={(result) => { setModal(null); setAuth((current) => ({ ...current, user: result.user })); setNotice(result.message || "Đã đổi mật khẩu."); }} />}
      {modal?.type === "post" && <PostEditorModal onClose={() => setModal(null)} onSaved={(result) => { setPosts((current) => [result, ...current]); setModal(null); log(`đã tạo bài viết ${result.title}`); setNotice("Đã lưu bài viết."); }} />}
      {modal && modal.type !== "password" && modal.type !== "post" && <ModalDialog modal={modal} family={family} onClose={() => setModal(null)} onPerson={addPerson} onUpdatePerson={updatePerson} onEvent={saveEvent} onUpdateEvent={updateEvent} onEditEvent={(event) => setModal({ type: "eventEdit", event })} onDeleteEvent={deleteEvent} onAlbum={createAlbum} />}
      {notice && <div className="toast" role="status"><span aria-hidden="true">✓</span>{notice}</div>}
    </div>
  );
}

function sectionSubtitle(section) {
  return ({
    tree: "Tra cứu các thế hệ và mối quan hệ trong gia phả.",
    members: "Hồ sơ con cháu, được gìn giữ qua từng thế hệ.",
    locations: "Tra cứu quê quán theo thành phố đã được ghi nhận.",
    import: "Nhập danh sách từ Excel hoặc xuất bản sao lưu dữ liệu.",
    events: "Lễ giỗ, họp mặt và những ngày quan trọng của dòng họ.",
    timeline: "Các sự kiện và câu chuyện được ghi lại theo thời gian.",
    posts: "Chia sẻ tin tức, phả ký và thông báo đến con cháu.",
    contribute: "Gửi ký ức gia đình để Ban quản trị xét duyệt.",
    forum: "Hỏi đáp và trao đổi riêng trong cộng đồng thành viên.",
    gallery: "Những bức ảnh, thước phim lưu giữ ký ức gia đình.",
    inbox: "Tiếp nhận thông tin và lời nhắn từ con cháu.",
    website: "Tùy chỉnh trang giới thiệu công khai của dòng họ.",
    admins: "Phân công người cùng gìn giữ và cập nhật gia phả.",
    safety: "Sao lưu an toàn, khôi phục và kiểm tra chất lượng hồ sơ.",
    activity: "Theo dõi các thay đổi trong không gian gia phả.",
    twofactor: "Bật mã xác thực từ ứng dụng và quản lý mã khôi phục để bảo vệ tài khoản."
  })[section];
}

// Keep the stored settings intact. Only normalize the old Trần seed label for display.
function displayFamilyName(name) {
  return /^Dòng họ Trần\s*(?:\(\s*demo\s*\)|[-–—]\s*demo)$/iu.test(name.trim())
    ? "Dòng họ Trần" : name;
}

function Overview({ home,goHome,family, posts, messages, onNavigate, onSelectPerson, isAdmin, unreadCount }) {
  const quality=useMemo(()=>isAdmin?reviewGenealogy(family.people,{limit:0}):null,[family.people,isAdmin]);
  const tasks = isAdmin ? [
    ["Hoàn thiện thông tin dòng họ", "Thêm lời giới thiệu và lịch sử dòng họ", "website"],
    ["Kiểm tra phả đồ", "Rà soát hồ sơ và các nhánh gia đình", "tree"],
    ["Mời người thân cùng quản lý", "Phân quyền cho ban liên lạc", "admins"],
    ["Nhập danh sách từ Excel", "Cập nhật thành viên hàng loạt", "import"]
  ] : [
    ["Tra cứu phả đồ", "Khám phá các thế hệ và mối quan hệ", "tree"],
    ["Tìm hiểu các chi họ", "Xem quê quán đã được khai báo", "locations"],
    ["Gửi câu chuyện gia đình", "Chia sẻ ký ức để Ban quản trị duyệt", "contribute"],
    ["Xem lịch dòng họ", "Theo dõi sự kiện và ngày giỗ", "events"]
  ];
  const taskStorageKey = `family-archive:overview-tasks:${isAdmin ? "admin" : "member"}`;
  const [doneTasks, setDoneTasks] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(taskStorageKey) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const doneCount = tasks.filter(([, , target]) => doneTasks.includes(target)).length;
  function openTask(target) {
    if (!doneTasks.includes(target)) {
      const next = [...doneTasks, target];
      setDoneTasks(next);
      try { localStorage.setItem(taskStorageKey, JSON.stringify(next)); } catch { /* bỏ qua nếu trình duyệt chặn lưu trữ */ }
    }
    onNavigate(target);
  }
  return (
    <div className="overview-layout">
      <div className="overview-main">
        <section className="welcome-card"><div className="welcome-copy"><span>GIA PHẢ ĐANG ĐƯỢC GÌN GIỮ</span><h2>{displayFamilyName(family.name)}</h2><p>{/^Không gian gia phả mô phỏng \d+ hồ sơ, \d+ thế hệ\.?$/iu.test(family.description?.trim()) ? `${family.people.length} hồ sơ · ${new Set(family.people.map(p=>p.generation).filter(Boolean)).size} thế hệ` : family.description}</p><button className="button light" onClick={() => onNavigate(isAdmin ? "website" : "tree")}>{isAdmin ? "Chỉnh sửa thông tin dòng họ" : "Mở phả đồ dòng họ"} <b>→</b></button></div><div className="welcome-mark">家</div></section>
        <section className="lookup-shortcuts" aria-label="Tra cứu nhanh">
          <button onClick={()=>onNavigate("members")}>Tìm thành viên</button>
          <button onClick={()=>onNavigate("kinship")}>Tra cứu họ hàng</button>
          {home&&<button onClick={goHome}>Vị trí của tôi · {home.name}</button>}
          {quality&&<button onClick={()=>onNavigate("safety",{tab:"quality"})}>Rà soát hồ sơ <small>{quality.totals.error} lỗi · {quality.totals.warning} cảnh báo · {quality.missingBirth} thiếu năm sinh</small></button>}
        </section>
        <div className="stat-grid">
          <StatCard label="Thành viên" value={family.people.length} detail="Hồ sơ đang lưu" icon="♙" />
          <StatCard label="Thế hệ" value={new Set(family.people.map((person) => person.generation)).size} detail="Từ thủy tổ đến nay" icon="⌘" />
          <StatCard label="Sự kiện" value={family.events.length} detail="Đã ghi trong lịch" icon="◷" />
          <StatCard label="Bài viết" value={posts.length} detail="Tin tức và phả ký" icon="▤" />
        </div>
        <section className="card demo-summary"><div className="card-heading"><div><h2>Phân bố các thế hệ</h2><p>Thống kê từ hồ sơ hiện có</p></div><button className="text-button" onClick={() => onNavigate("members")}>Tra cứu →</button></div>{[...new Set(family.people.map(p=>p.generation))].sort((a,b)=>a-b).map(g=>{const n=family.people.filter(p=>p.generation===g).length;return <div className="generation-meter" key={g}><span>Đời {g}</span><div className="generation-track" role="meter" aria-label={`Đời ${g}`} aria-valuemin={0} aria-valuemax={Math.max(1,family.people.length)} aria-valuenow={n}><span style={{width: `${100*n/Math.max(1,family.people.length)}%`}} /></div><strong>{n}</strong></div>})}</section><section className="card recent-card">
          <div className="card-heading"><div><h2>Thành viên mới cập nhật</h2><p>Hồ sơ trong gia phả</p></div><button className="text-button" onClick={() => onNavigate("members")}>Xem danh sách →</button></div>
          {family.people.slice(-4).reverse().map((person) => <button className="compact-person" key={person.id} onClick={() => onSelectPerson(person)}><PersonAvatar person={person} /><span><strong>{person.name}</strong><small>Đời thứ {person.generation} · {person.branch || "Chưa phân chi"}</small></span><em>{person.birth || "—"}</em></button>)}
        </section>
      </div>
      <aside className="overview-aside">
        {(!isAdmin||doneCount<tasks.length)&&<section className="card todo-card"><div className="card-heading"><div><h2>{isAdmin ? "Bắt đầu hoàn thiện" : "Kết nối dòng họ"}</h2><p>{isAdmin ? "Gợi ý các bước tiếp theo" : "Hoạt động dành cho thành viên"}</p></div><span className="task-count">{doneCount}/{tasks.length}</span></div>{tasks.map(([title, detail, target]) => <button className="task-row" key={target} onClick={() => openTask(target)}><span className="task-check">{doneTasks.includes(target) ? "✓" : "○"}</span><span><strong>{title}</strong><small>{detail}</small></span><b>›</b></button>)}</section>}
        <section className="card upcoming-card"><div className="card-heading"><div><h2>Sắp diễn ra</h2><p>Lịch dòng họ</p></div><button className="text-button" onClick={() => onNavigate("events")}>Tất cả</button></div><UpcomingEventsList events={family.events} /></section>
        {isAdmin && <section className="card message-teaser"><div className="card-heading"><div><h2>Lời nhắn mới</h2><p>{unreadCount} lời nhắn chưa đọc</p></div><button className="text-button" onClick={() => onNavigate("inbox")}>Mở hòm thư</button></div>{messages.filter((message) => !message.read).slice(0, 2).map((message) => <button className="teaser-row" key={message.id} onClick={() => onNavigate("inbox")}><span className="tiny-avatar">{message.name.charAt(0)}</span><span><strong>{message.name}</strong><small>{message.subject}</small></span></button>)}</section>}
      </aside>
    </div>
  );
}

function StatCard({ label, value, detail, icon }) {
  return <div className="stat-card"><span className="stat-icon"><Icon>{({"♙":"members","⌘":"lineage","◷":"calendar","▤":"scroll"})[icon] || "activity"}</Icon></span><div><small>{label}</small><strong>{value}</strong><span>{detail}</span></div><span className="stat-spark">↗</span></div>;
}

function buildFamilyTree(people) {
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const visited = new Set();
  const sortByGeneration = (first, second) => first.generation - second.generation || (first.birth || "").localeCompare(second.birth || "") || first.name.localeCompare(second.name);

  function buildBranch(person) {
    if (visited.has(person.id)) return null;
    const members = [person];
    visited.add(person.id);
    const spouse = peopleById.get(person.spouseId) || people.find((member) => member.spouseId === person.id);
    if (spouse && !visited.has(spouse.id)) {
      members.push(spouse);
      visited.add(spouse.id);
    }
    members.sort((first, second) => (first.gender === "male" ? 0 : 1) - (second.gender === "male" ? 0 : 1));
    const memberIds = new Set(members.map((member) => member.id));
    const children = people.filter((member) => !visited.has(member.id) && member.parentIds?.some((parentId) => memberIds.has(parentId))).sort(sortByGeneration);
    const branches = [];
    for (const child of children) {
      const branch = buildBranch(child);
      if (branch) branches.push(branch);
    }
    return {
      id: person.id,
      generation: Math.min(...members.map((member) => Number(member.generation) || 1)),
      members,
      children: branches
    };
  }

  const roots = people.filter((person) => !person.parentIds?.some((parentId) => peopleById.has(parentId))).sort(sortByGeneration);
  const branches = [];
  for (const person of roots) {
    const branch = buildBranch(person);
    if (branch) branches.push(branch);
  }
  for (const person of [...people].sort(sortByGeneration)) {
    const branch = buildBranch(person);
    if (branch) branches.push(branch);
  }
  return branches;
}

function getTreeBranchIds(branches) {
  return branches.flatMap((branch) => [branch.id, ...getTreeBranchIds(branch.children)]);
}

function getInitialCollapsedBranches(people) {
  const collapsed = {};
  function collect(branches) {
    for (const branch of branches) {
      if (branch.generation >= 3) collapsed[branch.id] = true;
      collect(branch.children);
    }
  }
  collect(buildFamilyTree(people));
  return collapsed;
}

function TreeBranch({ branch, collapsed, setCollapsed, onSelect, hideSpouses }) {
  const isCollapsed = Boolean(collapsed[branch.id]);
  const members = hideSpouses ? branch.members.filter((person) => person.id === branch.id || !person.spouseId) : branch.members;
  return <li className="tree-family">
    <span className="tree-generation" data-generation={branch.generation}>ĐỜI {branch.generation}</span>
    <div className={`tree-couple ${members.length > 1 ? "has-spouse" : ""}`}>
      {members.map((person) => <button className={`tree-node ${person.gender === "female" ? "female" : ""} ${person.death ? "deceased" : ""}`} key={person.id} onClick={() => onSelect(person)}>
        <PersonAvatar person={person} />
        <strong>{person.name}</strong>
        <small>{person.relation || "Thành viên"}</small>
        <em>{person.birth || "Chưa rõ"}{person.death ? ` – ${person.death}` : ""}</em>
      </button>)}
    </div>
    {branch.children.length > 0 && <>
      <div className="tree-branch-control"><span /><button className="tree-branch-toggle" title={isCollapsed ? "Mở nhánh" : "Thu gọn nhánh"} aria-label={`${isCollapsed ? "Mở" : "Thu gọn"} nhánh đời ${branch.generation}`} onClick={() => setCollapsed((state) => ({ ...state, [branch.id]: !state[branch.id] }))}>{isCollapsed ? "+" : "−"}</button></div>
      {isCollapsed ? <div className="tree-collapsed-note">{branch.children.length} nhánh con</div> : <ul className="tree-children">{branch.children.map((child) => <TreeBranch key={child.id} branch={child} collapsed={collapsed} setCollapsed={setCollapsed} onSelect={onSelect} hideSpouses={hideSpouses} />)}</ul>}
    </>}
  </li>;
}

const TREE_VIEWS = [
  ["network", "Toàn họ"],
  ["focus", "Quanh một người"],
  ["lineage", "Theo dòng dõi"],
  ["generation", "Theo thế hệ"],
  ["list", "Danh sách"],
];

function TreePage({ homeId,onReview,onAdd, people, zoom, setZoom, collapsed, setCollapsed, treeView, setTreeView, focusId, setFocusId, viewportRef, networkViewportRef, onSelect, onExport, onGedcom, onBook, canManage=false }) {
  const generations = [...new Set(people.map((person) => person.generation))].sort((a, b) => a - b);
  const view=treeView, setView=setTreeView;
  const [wide,setWide]=useState(false);
  const [filtersOpen,toggleFilters]=useState(false);
  const wideButton=useRef(null);
  const sheet=useRef(null);
  const [mobile,setMobile]=useState(()=>window.matchMedia("(max-width:800px), (max-width:1024px) and (max-height:540px)").matches);
  const exportMenu=useRef(null);
  useEffect(()=>{
    const menu=exportMenu.current;
    if(!menu)return;
    menu.open=false;
    const outside=e=>{if(menu.open&&!menu.contains(e.target))menu.open=false};
    const escape=e=>{
      if(menu.open&&e.key==="Escape"){
        e.preventDefault();
        menu.open=false;
        menu.querySelector("summary").focus();
      }
    };
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    document.addEventListener("keydown",escape);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
      document.removeEventListener("keydown",escape);
    };
  },[view,wide,mobile]);
  useEffect(()=>{
    const mq=window.matchMedia("(max-width:800px), (max-width:1024px) and (max-height:540px)");
    const resize=()=>{sheet.current?.close();setMobile(mq.matches)};
    mq.addEventListener("change",resize);
    return ()=>mq.removeEventListener("change",resize);
  },[]);
  useEffect(()=>{
    if(!wide)return;
    const key=e=>{if(!e.defaultPrevented&&e.key==="Escape"&&!sheet.current?.open)setWide(false)};
    const old=document.body.style.overflow;
    document.body.style.overflow="hidden";
    document.addEventListener("keydown",key);
    return ()=>{document.body.style.overflow=old;document.removeEventListener("keydown",key);wideButton.current?.focus({preventScroll:true});};
  },[wide]);
  const [search, setSearch] = useState("");
  const [generationFilter, setGenerationFilter] = useState("all");
  const [maxGeneration, setMaxGeneration] = useState("all");
  const [hideSpouses, setHideSpouses] = useState(false);
  const [gedcomIncludeLiving, setGedcomIncludeLiving] = useState(false);
  const [bookIncludeBiography, setBookIncludeBiography] = useState(false);
  const [showConnectors, setShowConnectors] = useState(true);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panStart = useRef(null);
  const canvasRef = useRef(null);
  const [searchCollapsed,setSearchCollapsed]=useState({});
  const normalizedSearch = foldSearch(search);
  const branches = useMemo(() => buildFamilyTree(people), [people]);
  const branchIds = useMemo(() => getTreeBranchIds(branches), [branches]);
  useEffect(()=>{
    if(mobile&&canvasRef.current){
      setSearchCollapsed({});
      viewportRef.current={left:0,top:0};
      canvasRef.current.scrollTo(0,0);
    }
  },[normalizedSearch,generationFilter,maxGeneration]);
  const visibleBranches = useMemo(() => {
    function prune(branch) {
      if (maxGeneration !== "all" && branch.generation > Number(maxGeneration)) return null;
      const children = branch.children.map(prune).filter(Boolean);
      const matches = branch.members.some((person) =>
        (!normalizedSearch || foldSearch(person.name).includes(normalizedSearch)) &&
        (generationFilter === "all" || String(person.generation) === generationFilter)
      );
      if (!matches && !children.length) return null;
      return { ...branch, children };
    }
    return branches.map(prune).filter(Boolean);
  }, [branches, generationFilter, maxGeneration, normalizedSearch]);
  const filteredPeople = people.filter((person) =>
    (!normalizedSearch || foldSearch(person.name).includes(normalizedSearch)) &&
    (generationFilter === "all" || String(person.generation) === generationFilter) &&
    (maxGeneration === "all" || person.generation <= Number(maxGeneration))
  );
  const maleCount = people.filter((person) => person.gender === "male").length;
  const femaleCount = people.filter((person) => person.gender === "female").length;

  useEffect(() => {
    if (view !== "lineage") return undefined;
    const frame = window.requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (canvas && (viewportRef.current.left || viewportRef.current.top)) {
        canvas.scrollLeft=viewportRef.current.left;
        canvas.scrollTop=viewportRef.current.top;
        return;
      }
      const rootCouple = canvas?.querySelector(".genealogy-tree > .tree-family > .tree-couple");
      const rootNodes = rootCouple?.querySelectorAll(":scope > .tree-node");
      if (!canvas || !rootNodes?.length) return;
      const firstNode = rootNodes[0].getBoundingClientRect();
      const lastNode = rootNodes[rootNodes.length - 1].getBoundingClientRect();
      const canvasBounds = canvas.getBoundingClientRect();
      const rootLeft = firstNode.left - canvasBounds.left;
      const rootRight = lastNode.right - canvasBounds.left;
      if (rootLeft < 0 || rootRight > canvas.clientWidth) {
        canvas.scrollLeft += (rootLeft + rootRight) / 2 - canvas.clientWidth / 2;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [collapsed, view, zoom, visibleBranches, wide, mobile]);

  useEffect(() => {
    const labels = canvasRef.current?.querySelectorAll(".tree-generation");
    if (!labels) return;
    const groups = new Map();
    for (const label of labels) { label.hidden = true; const g = label.dataset.generation; const x = label.parentElement.getBoundingClientRect().left; if (!groups.has(g) || x < groups.get(g).x) groups.set(g,{label,x}); }
    for (const {label} of groups.values()) label.hidden = false;
  }, [visibleBranches, collapsed, view, zoom]);

  function handleCanvasPointerDown(event) {
    if (event.pointerType !== "mouse" || event.button !== 0 || event.target.closest("button")) return;
    panStart.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleCanvasPointerMove(event) {
    if (panStart.current) {event.currentTarget.scrollLeft = panStart.current.left + panStart.current.x - event.clientX; event.currentTarget.scrollTop = panStart.current.top + panStart.current.y - event.clientY;}
  }

  function handleCanvasPointerUp() {
    panStart.current = null;
  }

  function resizeLineage(next) {
    const canvas=canvasRef.current;
    if (canvas && zoom!==next) {
      const ratio=next/zoom;
      viewportRef.current={
        left:Math.max(0,(canvas.scrollLeft+canvas.clientWidth/2)*ratio-canvas.clientWidth/2),
        top:Math.max(0,(canvas.scrollTop+canvas.clientHeight/2)*ratio-canvas.clientHeight/2)
      };
    }
    setZoom(next);
  }

  function handleCanvasWheel(event) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    resizeLineage(Math.min(200, Math.max(50, zoom + (event.deltaY < 0 ? 10 : -10))));
  }

  const simpleView=view!=="network"&&view!=="focus";
  const filtered=simpleView&&(generationFilter!=="all"||maxGeneration!=="all"||!!search);
  const fields=<><label className="tree-select">Đời<select aria-label="Tìm theo đời" value={generationFilter} onChange={(event) => setGenerationFilter(event.target.value)}><option value="all">Tất cả</option>{generations.map((generation) => <option key={generation} value={generation}>Đời {generation}</option>)}</select></label>
        <label className="tree-select">Hiển thị đến<select aria-label="Độ sâu hiển thị" value={maxGeneration} onChange={(event) => setMaxGeneration(event.target.value)}><option value="all">Tất cả thế hệ</option>{generations.map((generation) => <option key={generation} value={generation}>Đời {generation}</option>)}</select></label></>;
  const branchTools=<><div className="tree-preferences">
            <label><input type="checkbox" checked={hideSpouses} onChange={(event) => setHideSpouses(event.target.checked)} /> Ẩn hôn phối</label>
            <label><input type="checkbox" checked={showConnectors} onChange={(event) => setShowConnectors(event.target.checked)} /> Hiện đường nối</label>
          </div>
          <div className="tree-branch-actions"><button className="button subtle" onClick={() => (mobile&&normalizedSearch?setSearchCollapsed:setCollapsed)(Object.fromEntries(branchIds.map((id) => [id, true])))}>Thu gọn tất cả</button><button className="button subtle" onClick={() => (mobile&&normalizedSearch?setSearchCollapsed:setCollapsed)({})}>Mở tất cả nhánh</button></div></>;
  const printTree=()=>{
    sheet.current?.close();
    if(exportMenu.current)exportMenu.current.open=false;
    window.print();
  };
  const exportsPanel=<div className="tree-actions">
          <button className="button subtle" type="button" onClick={printTree}>In phả đồ</button>
          <button className="button subtle" type="button" disabled={!people.length}
            onClick={()=>onExport(people)}>Xuất Excel (CSV) · Toàn bộ ({people.length})</button>
          {filtered&&<button className="button subtle" type="button" disabled={!filteredPeople.length}
            onClick={()=>onExport(filteredPeople)}>Xuất theo bộ lọc ({filteredPeople.length})</button>}
          {canManage&&<div className="gedcom-actions">
            <label><input type="checkbox" checked={gedcomIncludeLiving} onChange={event=>setGedcomIncludeLiving(event.target.checked)}/> Bao gồm người còn sống/chưa rõ (cần xác nhận)</label>
            <button className="button subtle" type="button" onClick={()=>onGedcom({includeLiving:gedcomIncludeLiving})}>⇩ Xuất GEDCOM</button>
            <label><input type="checkbox" checked={bookIncludeBiography} onChange={event=>setBookIncludeBiography(event.target.checked)}/> Bao gồm tiểu sử (cần kiểm tra riêng tư)</label>
            <button className="button subtle" type="button" onClick={()=>onBook({includeLiving:gedcomIncludeLiving,includeBiography:bookIncludeBiography})}>⇩ Tải sách gia phả</button>
          </div>}
        </div>;
  const zoomTools=<TreeZoom zoom={zoom} resize={resizeLineage} className={mobile?"tm-zoom":""}/>;
  return (
    <section className="card tree-card" data-wide={wide} data-options={filtersOpen} data-mode={view}>
      {mobile ? <div className="tm-controls">
        <div className="tm-bar">
          {!wide&&<select aria-label="Kiểu hiển thị" value={view} onChange={e=>setView(e.target.value)}>
            {TREE_VIEWS.map(([id,label]) => <option key={id} value={id}>{label}</option>)}
          </select>}
          {wide&&<strong>Phả đồ</strong>}
          {!wide&&<button className="tm-tools" aria-haspopup="dialog" onClick={()=>sheet.current.showModal()}>
            <Icon small>settings</Icon>Công cụ{filtered?" •":""}
          </button>}
          <button ref={wideButton} aria-label={wide?"Thoát toàn màn hình":"Toàn màn hình"} aria-pressed={wide} onClick={()=>setWide(!wide)}>
            {wide?"Thoát":<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg>}
          </button>
        </div>
        {simpleView&&!wide&&<div className="tm-find">
          <label><Icon small>search</Icon><input type="search" aria-label="Tìm thành viên trong phả đồ" placeholder="Tìm theo tên" value={search} onChange={e=>setSearch(e.target.value)}/></label>
          {view==="lineage"&&zoomTools}
        </div>}
        {wide&&view==="lineage"&&<div className="tm-wide">{zoomTools}</div>}
        <dialog ref={sheet} className="tm-sheet" aria-labelledby="tm-heading" onClick={e=>{if(e.target===sheet.current)sheet.current.close()}}>
          <div>
            <header><h2 id="tm-heading">Công cụ phả đồ</h2><button onClick={()=>sheet.current.close()}>Xong</button></header>
            {canManage&&<button className="button primary" onClick={()=>{sheet.current.close();onAdd()}}>＋ Thêm thành viên</button>}
            {simpleView&&<section><h3>Bộ lọc</h3><div className="tm-fields">{fields}</div>
              {filtered&&<button onClick={()=>{setGenerationFilter("all");setMaxGeneration("all");setSearch("")}}>Xóa bộ lọc</button>}
            </section>}
            {view==="lineage"&&<section><h3>Nhánh gia đình</h3>{branchTools}</section>}
            <details><summary>In và xuất</summary>{exportsPanel}</details>
          </div>
        </dialog>
      </div> : <>
      <div className="tree-topline">
        <div className="tree-summary" aria-label="Thống kê thành viên">
          <span><i className="legend-dot living" /> Còn sống / chưa rõ</span>
          <span><i className="legend-dot deceased" /> Đã khuất</span>
          <b>{people.length} thành viên</b><b>{maleCount} nam</b><b>{femaleCount} nữ</b><b>{generations.length} thế hệ</b>
        </div>
        {view!=="focus"&&view!=="network"&&<button className="tree-options" aria-expanded={filtersOpen} onClick={()=>toggleFilters(!filtersOpen)}>{filtersOpen?"Đóng lọc":"Bộ lọc"}</button>}
        <button className="tree-expand" ref={wideButton} aria-pressed={wide} onClick={()=>setWide(!wide)}>{wide?"Thoát":"Toàn màn hình"}</button>
        <details ref={exportMenu} className="export-box"><summary>In và xuất</summary>
        {exportsPanel}</details>
      </div>
      <div className="tree-filters">
        <div className="tree-view-switch" role="group" aria-label="Kiểu hiển thị">
          {TREE_VIEWS.map(([id,label]) => (
            <button key={id} type="button" className={view === id ? "selected" : ""}
              aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
          ))}
        </div>
        {view !== "focus" && view !== "network" && <><label className="search-field"><Icon small>search</Icon><input aria-label="Tìm thành viên trong phả đồ" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên…" /></label>
        {fields}</>}
      </div>
      </>}
      {view === "network" ? <WholeFamilyNetwork homeId={homeId} onReview={onReview} people={people} focusId={focusId} onFocusChange={setFocusId} onSelect={onSelect} viewportRef={networkViewportRef}/> : view === "lineage" ? <>
        {!mobile&&<div className="tree-toolbar">{zoomTools}{branchTools}</div>}
        <div ref={canvasRef} className={`tree-canvas ${showConnectors ? "" : "no-connectors"}`} role="region" aria-label="Phả đồ tương tác" onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove} onPointerUp={handleCanvasPointerUp} onPointerCancel={handleCanvasPointerUp} onWheel={handleCanvasWheel} onScroll={event=>{viewportRef.current={left:event.currentTarget.scrollLeft,top:event.currentTarget.scrollTop};}}>
          <div className="tree-inner" style={{ zoom: zoom / 100 }}>
            {visibleBranches.length ? <ul className="genealogy-tree">{visibleBranches.map((branch) => <TreeBranch key={branch.id} branch={branch} collapsed={mobile&&normalizedSearch?searchCollapsed:collapsed} setCollapsed={mobile&&normalizedSearch?setSearchCollapsed:setCollapsed} onSelect={onSelect} hideSpouses={hideSpouses} />)}</ul> : <div className="tree-empty">Không tìm thấy thành viên phù hợp với bộ lọc.</div>}
          </div>
        </div>
      </> : view === "focus" ? <FocusedFamilyTree people={people} focusId={focusId} onFocusChange={setFocusId} onSelect={onSelect}/> : view === "generation" ? <div className="generation-columns" aria-label="Thành viên theo thế hệ">
        {!filteredPeople.length&&<p role="status">Không có thành viên phù hợp với bộ lọc.</p>}
        {generations.map((generation) => {
          const members = filteredPeople.filter((person) => person.generation === generation);
          if (!members.length) return null;
          return <section className="generation-column" key={generation}>
            <header><span>ĐỜI {generation}</span><b>{members.length}</b></header>
            {members.map((person) => <button className="generation-person" key={person.id} onClick={() => onSelect(person)}>
              <PersonAvatar person={person} />
              <span><strong>{person.name}</strong><small>{person.branch || "Chưa phân chi"}</small></span>
            </button>)}
          </section>;
        })}
      </div> : <div className="tree-directory">
        {filteredPeople.length ? <div className="responsive-table"><table><thead><tr><th>THÀNH VIÊN</th><th>ĐỜI</th><th>CHI / NHÁNH</th><th>NĂM SINH</th><th>TRẠNG THÁI</th></tr></thead><tbody>
          {[...filteredPeople].sort((first, second) => first.generation - second.generation || first.name.localeCompare(second.name, "vi")).map((person) => <tr key={person.id}><td><button className="tree-directory-person" onClick={() => onSelect(person)}><PersonAvatar person={person} /><span><strong>{person.name}</strong><small>{person.relation || "Thành viên"}</small></span></button></td><td>Đời {person.generation}</td><td>{person.branch || "Chưa phân chi"}</td><td>{person.birth || "—"}</td><td>{person.death ? "Đã khuất" : "Còn sống / chưa rõ"}</td></tr>)}
        </tbody></table></div> : <div className="tree-empty">Không tìm thấy thành viên phù hợp với bộ lọc.</div>}
      </div>}
      <div className="tree-footnote"><span>ⓘ</span> {view === "network" ? "Mỗi người xuất hiện một lần trong mạng lưới · đường nối phân loại quan hệ ruột/nuôi/giám hộ, nhiều phối ngẫu và trạng thái xác minh." : view === "lineage" ? "Dấu + mở rộng từng nhánh · Vuốt hoặc cuộn hai chiều · Dùng nút +/− để thu phóng · Chọn hồ sơ để xem chi tiết." : view === "focus" ? "Chọn người ở giữa, xem nhiều phối ngẫu và nhóm cha mẹ; liên kết cũ luôn được gắn nhãn chưa xác minh." : view === "generation" ? "Các thế hệ được sắp theo cột ngang; chọn một thành viên để mở hồ sơ và các mối quan hệ." : "Dữ liệu phả hệ được giữ nguyên; các bộ lọc chỉ thay đổi cách hiển thị."}</div>
    </section>
  );
}

function MembersPage({ onCreate, people, allPeople, query, setQuery, filters, setFilters, onSelect, onExport, inputRef, onTemplate, canManage }) {
  const byId = useMemo(() => new Map(allPeople.map(p => [p.id, p])), [allPeople]);
  const [pageSize, setPageSize] = useState(20);
  const [currentPage, setCurrentPage] = useState(0);
  const branches = [...new Set(allPeople.map((person) => person.branch || "Chưa phân chi"))].sort((a, b) => a.localeCompare(b, "vi"));
  const locations = [...new Set(allPeople.map((person) => person.address || "Chưa cập nhật"))].sort((a, b) => a.localeCompare(b, "vi"));
  const pageCount = Math.max(1, Math.ceil(people.length / pageSize));
  const page = Math.min(currentPage, pageCount - 1);
  const pageStart = page * pageSize;
  const visiblePeople = people.slice(pageStart, pageStart + pageSize);

  useEffect(() => setCurrentPage(0), [query, filters.generation, filters.gender, filters.status, filters.branch, filters.location]);

  function getParents(person, gender) {
    return (person.parentIds || [])
      .map((id) => byId.get(id))
      .find((parent) => parent?.gender === gender);
  }

  const fileButtons=<> {canManage && <button className="button subtle" onClick={onTemplate}>▧ Tải mẫu Excel (CSV)</button>}
        <button className="button subtle" onClick={onExport}>▣ Xuất Excel (CSV)</button>
        {canManage && <button className="button primary" onClick={() => inputRef.current?.click()}>⇧ Nhập từ Excel / CSV</button>} </>;
  const excel=<details className="export-box"><summary>Nhập và xuất Excel</summary><div className="members-export-actions">{fileButtons}</div></details>;
  const sizePicker=<label className="member-page-size">Hiển thị<select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setCurrentPage(0); }}><option value="10">10</option><option value="20">20</option><option value="50">50</option><option value="100">100</option></select>dòng</label>;
  const genderPicker=<select aria-label="Lọc theo giới tính" value={filters.gender} onChange={(event) => setFilters({ ...filters, gender: event.target.value })}><option value="all">Tất cả giới tính</option><option value="male">Nam</option><option value="female">Nữ</option></select>;
  const filterFields=<>            <label>Đời<select value={filters.generation} onChange={(event) => setFilters({ ...filters, generation: event.target.value })}><option value="all">Tất cả các đời</option>{[...new Set(allPeople.map((person) => person.generation))].sort((a, b) => a - b).map((generation) => <option value={generation} key={generation}>Đời {generation}</option>)}</select></label>
            <label>Trạng thái<select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="all">Mọi trạng thái</option><option value="alive">Còn sống / chưa rõ</option><option value="deceased">Đã khuất</option></select></label>
            <label>Chi / nhánh<select value={filters.branch} onChange={(event) => setFilters({ ...filters, branch: event.target.value })}><option value="all">Tất cả chi</option>{branches.map((branch) => <option value={branch} key={branch}>{branch}</option>)}</select></label>
            <label>Quê quán / nơi ở<select value={filters.location} onChange={(event) => setFilters({ ...filters, location: event.target.value })}><option value="all">Mọi địa điểm</option>{locations.map((location) => <option value={location} key={location}>{location}</option>)}</select></label>
</>;
  const filterCount=Object.values(filters).filter(value=>value!=="all").length;
  const panel=useRef(null);
  const [tool,setTool]=useState("filters");
  function openTool(name){
    setTool(name);
    panel.current.showModal();
  }
  return <div className="members-page">
    <ListSearch label="Tìm thành viên" value={query} update={setQuery} action="Thêm" actionLabel="Thêm thành viên" create={onCreate}/>
    <div className="directory-tools">
      <button onClick={()=>openTool("filters")}><Icon small>settings</Icon>Bộ lọc{filterCount?" ("+filterCount+")":""}</button>
      <button onClick={()=>openTool("excel")}>Excel</button>
      <small role="status">{people.length} kết quả</small>
    </div>
    <dialog className="directory-sheet" ref={panel} aria-labelledby="directory-heading" onClick={e=>{if(e.target===panel.current)panel.current.close()}}>
      <div>
        <header><h2 id="directory-heading">{tool==="filters"?"Lọc thành viên":"Excel và CSV"}</h2>
        <button onClick={()=>panel.current.close()}>Đóng</button></header>
        {tool==="filters"?<>
          <label>Giới tính{genderPicker}</label>{filterFields}
          <footer>
            <button onClick={()=>setFilters({generation:"all",gender:"all",branch:"all",status:"all",location:"all"})}>Xóa bộ lọc</button>
            <button className="button primary" onClick={()=>panel.current.close()}>Xem {people.length} kết quả</button>
          </footer>
        </>:<div className="directory-files" onClick={e=>{if(e.target.closest("button"))panel.current.close()}}>{fileButtons}</div>}
      </div>
    </dialog>
    <section className="card members-table-card">
      <div className="members-table-toolbar">
        {sizePicker}
        <div className="member-table-filters">
          <details className="member-extra-filters"><summary aria-label="Bộ lọc khác" title="Bộ lọc khác">Bộ lọc khác</summary><div>
            {filterFields}
          </div></details>
          {genderPicker}
          <label className="search-field"><Icon small>search</Icon><input aria-label="Tìm thành viên" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm tên, chi họ, quê quán…" /></label>
        </div>
        {excel}
      </div>
      {people.length===0&&<p className="roster-empty">Không có thành viên phù hợp. Hãy thử tên khác hoặc thay đổi bộ lọc.</p>}
      <div className="roster-cards">{visiblePeople.map(person=>
        <button key={person.id} type="button" onClick={()=>onSelect(person)} aria-label={'Xem hồ sơ '+person.name}>
          <PersonAvatar person={person}/><span><strong>{person.name}</strong>
          <small>{['Đời '+person.generation,person.branch,person.relation].filter(Boolean).join(' · ')}</small>
          {(person.birth||person.death)&&<small>{[person.birth&&'Sinh '+person.birth,person.death&&'Mất '+person.death].filter(Boolean).join(' · ')}</small>}
          </span><span aria-hidden="true">›</span>
        </button>)}</div>
      <div className="responsive-table members-responsive-table"><table className="members-table"><thead><tr><th>HỌ VÀ TÊN</th><th>GIỚI TÍNH</th><th>ĐỜI</th><th>THÂN PHỤ</th><th>THÂN MẪU</th><th>HÔN PHỐI</th><th>SINH</th><th>TÌNH TRẠNG</th><th>THAO TÁC</th></tr></thead>
        <tbody>{visiblePeople.map((person) => {
          const father = getParents(person, "male");
          const mother = getParents(person, "female");
          const spouse = byId.get(person.spouseId) || allPeople.find((member) => member.spouseId === person.id);
          return <tr key={person.id} onClick={() => onSelect(person)}>
            <td><span className="table-person member-name-cell"><PersonAvatar person={person} /><span><strong>{person.name}</strong><small>{person.relation || "Thành viên"}</small></span></span></td>
            <td><span className={`member-gender ${person.gender === "female" ? "female" : ""}`}>{person.gender === "female" ? "Nữ" : "Nam"}</span></td>
            <td>{person.generation}</td><td>{father?.name || "—"}</td><td>{mother?.name || "—"}</td><td>{spouse?.name || "—"}</td>
            <td>{person.birth || "—"}</td><td><span className={`member-status ${person.death ? "deceased" : "living"}`}>{person.death ? `Mất năm ${person.death}` : "Còn sống / chưa rõ"}</span></td>
            <td><button className="row-more" title={`Xem hồ sơ ${person.name}`} onClick={(event) => { event.stopPropagation(); onSelect(person); }}>···</button></td>
          </tr>;
        })}</tbody>
      </table></div>
      <div className="directory-size">{sizePicker}</div>
      <div className="members-table-footer"><span>Hiển thị <strong>{people.length ? pageStart + 1 : 0}–{Math.min(pageStart + pageSize, people.length)}</strong> trên tổng số <strong>{people.length}</strong> thành viên</span><div><button disabled={page === 0} onClick={() => setCurrentPage((value) => Math.max(0, value - 1))} aria-label="Trang trước">‹</button><span>{page + 1} / {pageCount}</span><button disabled={page >= pageCount - 1} onClick={() => setCurrentPage((value) => value + 1)} aria-label="Trang sau">›</button></div></div>
    </section>
  </div>;
}

const portraitPalettes = [
  { background: "#d8c9ae", skin: "#c58d68", hair: "#392e2a", clothing: "#35464b", collar: "#e7d6b7" },
  { background: "#c9d1c2", skin: "#dfb18a", hair: "#4b3730", clothing: "#5b4940", collar: "#eadfcd" },
  { background: "#d8c4c0", skin: "#a96f53", hair: "#282625", clothing: "#39434f", collar: "#e5d7c5" },
  { background: "#c7d0d5", skin: "#e1b992", hair: "#55463b", clothing: "#405c58", collar: "#e8dfd0" },
  { background: "#dfd4b8", skin: "#bd8060", hair: "#332d2a", clothing: "#6b403b", collar: "#efe2c8" },
  { background: "#cfc8ba", skin: "#d5a77f", hair: "#69605a", clothing: "#454c55", collar: "#e5d9c4" }
];

function PersonPortrait({ person }) {
  const seed = [...`${person.id || ""}${person.name || ""}`].reduce((total, character) => total + character.charCodeAt(0), 0);
  const palette = portraitPalettes[seed % portraitPalettes.length];
  const female = person.gender === "female";
  const hair = Number(person.generation) <= 3 && seed % 3 === 0 ? "#85817a" : palette.hair;
  const hairPaths = female
    ? [
      "M19.5 24c.5-9 5.2-14 12.5-14s12 5 12.5 14c-4-2-6.5-5-8-8-4 4-9.5 6-17 8z",
      "M19 24c1-8 5-13 13-13 7 0 12 5 13 13-3-1-6-4-8-7-4 4-10 6-18 7z",
      "M19.5 25c-1-9 4-15 12.5-15s13 6 12.5 15c-4-3-8-5-11-8-3 4-7 6-14 8z"
    ]
    : [
      "M19.5 24c0-9.5 4.8-15 12.5-15s12.5 5.5 12.5 15c-4.5-3-8.5-5-12.5-5-3.5 3-7.5 4.5-12.5 5z",
      "M19 24c1-10 5-15 13-15 7 0 11 5 13 14-4-1-7-3-10-6-4 4-9 6-16 7z",
      "M20 24c-1-8 3-15 12-15 9 0 13 7 12 15-3-2-5-4-7-7-5 5-10 7-17 7z"
    ];

  return <svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" fill={palette.background} />
    <circle cx="51" cy="12" r="13" fill="#fff8e9" opacity=".16" />
    <path d="M5 64c1-13 10-21 27-21s26 8 27 21" fill={palette.clothing} />
    <path d="m22 45 10 10 10-10 5 3-8 16H25l-8-16z" fill={palette.collar} />
    <path d="M26 36h12v12H26z" fill={palette.skin} />
    {female && <path d="M18 27c-2-12 4-20 14-20s17 8 14 20l-1 17-6 6-1-21c-6 4-14 4-20 1v20l-5-6z" fill={hair} />}
    <ellipse cx="20.5" cy="29" rx="3" ry="4.3" fill={palette.skin} />
    <ellipse cx="43.5" cy="29" rx="3" ry="4.3" fill={palette.skin} />
    <ellipse cx="32" cy="28" rx={11.5 + seed % 3 * 0.5} ry="15" fill={palette.skin} />
    <path d={hairPaths[seed % hairPaths.length]} fill={hair} />
    <path d="M25 26.5h3m8 0h3" stroke="#382d29" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="27" cy="29" r="1" fill="#342b27" />
    <circle cx="37" cy="29" r="1" fill="#342b27" />
    {seed % 7 === 0 && <g fill="none" stroke="#594a3e" strokeWidth=".9"><circle cx="27" cy="29" r="3.2" /><circle cx="37" cy="29" r="3.2" /><path d="M30.2 29h3.6" /></g>}
    {female && seed % 2 === 0 && <g fill="#c6a45e"><circle cx="20.5" cy="34" r=".8" /><circle cx="43.5" cy="34" r=".8" /></g>}
    <path d="m32 30 1.5 4h-3M29 37c2 1.5 4 1.5 6 0" fill="none" stroke="#815646" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
    <path d="m25 46 7 6 7-6" fill="none" stroke="#fff9ed" strokeOpacity=".5" strokeWidth="1" />
  </svg>;
}

function PersonAvatar({ person, className = "" }) {
  const genderClass = person.gender === "female" ? "female" : "";
  const classes = `avatar ${genderClass} ${className}`.trim();
  const initial = (String(person.name ?? "").trim().split(/\s+/).at(-1) || "?").charAt(0);
  return person.photo
    ? <img className={`${classes} person-photo-avatar`} src={person.photo} alt={`Ảnh ${person.name}`} />
    : <span className={`${classes} portrait-avatar`} aria-label={`Chân dung minh họa ${person.name}`}><PersonPortrait person={person} /><span className="visually-hidden">{initial}</span></span>;
}

function PersonPhotoField({ defaultValue = "", person }) {
  const [photo, setPhoto] = useState(defaultValue);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  function readPhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      setError("Ảnh phải có định dạng JPG, PNG, WebP hoặc GIF.");
      event.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Ảnh không được vượt quá 2 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setError("Không đọc được tệp ảnh.");
        return;
      }
      setPhoto(reader.result);
      setError("");
    };
    reader.onerror = () => setError("Không đọc được tệp ảnh.");
    reader.readAsDataURL(file);
  }

  return <div className="person-photo-field">
    <div className="person-photo-preview">{photo ? <img src={photo} alt="Ảnh đại diện xem trước" /> : person ? <PersonAvatar person={person} className="person-photo-preview-avatar" /> : <span>＋</span>}</div>
    <div className="person-photo-controls">
      <strong>Ảnh đại diện</strong><small>JPG, PNG, WebP hoặc GIF · tối đa 2 MB</small>
      <div><label className="photo-file-button">Chọn ảnh<input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={readPhoto} /></label>{photo && <button type="button" className="text-button" onClick={() => { setPhoto(""); setError(""); if (inputRef.current) inputRef.current.value = ""; }}>Gỡ ảnh</button>}</div>
      {error && <small className="photo-error" role="alert">{error}</small>}
    </div>
    <input type="hidden" name="photo" value={photo} readOnly />
  </div>;
}

function RosterSearch({people,onSelect}){
  const [term,setTerm]=useState("");
  const [open,setOpen]=useState(false);
  const q=foldSearch(term);
  const results=q?people.filter(p=>foldSearch([p.name,p.branch,p.birth].join(" ")).includes(q)).slice(0,8):[];
  return <div className="roster-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}} onKeyDown={e=>{if(e.key==="Escape"){setOpen(false);e.target.blur()}}}>
    <input type="search" aria-label="Tìm nhanh thành viên" placeholder="Tìm người…" value={term} onFocus={()=>setOpen(true)} onChange={e=>{setTerm(e.target.value);setOpen(true)}}/>
    {open&&q&&<div>{results.map(p=><button key={p.id} onMouseDown={e=>e.preventDefault()} onClick={()=>{document.activeElement?.blur();setTerm("");setOpen(false);onSelect(p)}}><b>{p.name}</b><small>{['Đời '+p.generation,p.birth,p.branch].filter(Boolean).join(' · ')}</small></button>)}
     {!results.length&&<p>Không tìm thấy thành viên.</p>}</div>}
  </div>
}

function RelativeField({title,name,options,selected,onChange,label}){
  const [term,setTerm]=useState("");
  const [value,setValue]=useState(selected||"");
  const id=onChange?selected:value;
  const matches=options.filter(p=>p.id===id||foldSearch(label(p)).includes(foldSearch(term)));
  return <div className="relative-field">
    <label className="form-label">{title}<input type="search" aria-label={"Lọc "+title} placeholder="Gõ tên, năm sinh hoặc chi họ" value={term}
      onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}} onChange={e=>setTerm(e.target.value)}/></label>
    <select name={name} aria-label={title} value={id||""} onChange={e=>{(onChange||setValue)(e.target.value);setTerm("")}}>
      <option value="">Chưa cập nhật</option>
      {matches.map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}
    </select>
    {term&&<small role="status">{matches.filter(p=>p.id!==id).length} lựa chọn khác. Chọn trong danh sách để thay đổi.</small>}
  </div>
}

function PersonFormFields({ person, family }) {
  const parents = family.people.filter((member) => person?.parentIds?.includes(member.id));
  const father = parents.find((member) => member.gender === "male");
  const mother = parents.find((member) => member.gender === "female");
  const candidates = family.people.filter((member) => member.id !== person?.id);
  const existingSpouse = candidates.find((member) => member.id === person?.spouseId) || candidates.find((member) => member.spouseId === person?.id);
  const [gender, setGender] = useState(person?.gender || "male");
  const [spouseId, setSpouseId] = useState(existingSpouse?.id || "");
  const [province, setProvince] = useState(person?.province || "");
  const spouseCandidates = candidates.filter((member) => member.gender !== gender);
  const generationCount = Math.max(10, ...family.people.map((member) => member.generation + 1));

  function personLabel(member) {
    const parts = [member.name, `Đời ${member.generation}`];
    if (member.birth) parts.push(member.birth);
    if (member.death) parts.push(`Mất ${member.death}`);
    if (member.branch) parts.push(member.branch);
    return parts.join(" · ");
  }

  return <div className="person-form-fields">
    <input type="hidden" name="recordVersion" value={person?.recordVersion ?? 0} readOnly />
    <h3>Thông tin cơ bản</h3>
    <PersonPhotoField key={person?.id || "new-person"} person={person} defaultValue={person?.photo || ""} />
    <label className="form-label">Họ và tên *<input name="name" required defaultValue={person?.name || ""} placeholder="Họ và tên đầy đủ" /></label>
    <div className="form-columns">
      <label className="form-label">Giới tính<select name="gender" value={gender} onChange={(event) => { setGender(event.target.value); if (family.people.find((member) => member.id === spouseId)?.gender === event.target.value) setSpouseId(""); }}><option value="male">Nam</option><option value="female">Nữ</option></select></label>
      <label className="form-label">Đời thứ<select name="generation" defaultValue={person?.generation || 1}>{Array.from({ length: generationCount }, (_, index) => index + 1).map((number) => <option key={number} value={number}>{number}</option>)}</select></label>
    </div>
    <h3>Năm sinh và năm mất</h3>
    <div className="form-columns">
      <label className="form-label">Năm sinh<input inputMode="numeric" name="birth" defaultValue={person?.birth || ""} placeholder="Ví dụ: 1888" /></label>
      <label className="form-label">Năm mất<input inputMode="numeric" name="death" defaultValue={person?.death || ""} placeholder="Nếu đã mất" /></label>
    </div>
    <h3>Vị trí trong dòng họ</h3>
    <div className="form-columns">
      <label className="form-label">Vai trò trong dòng họ<input name="relation" defaultValue={person?.relation || ""} placeholder="Trưởng nam, con gái…" /></label>
      <label className="form-label">Chi / nhánh<input name="branch" defaultValue={person?.branch || ""} placeholder="Chi trưởng" /></label>
    </div>
    <h3>Quan hệ gia đình</h3>
    <div className="person-relationships">
      <RelativeField title="Thân phụ" name="fatherId" selected={father?.id} options={candidates.filter(p=>p.gender==="male")} label={personLabel}/>
      <RelativeField title="Thân mẫu" name="motherId" selected={mother?.id} options={candidates.filter(p=>p.gender==="female")} label={personLabel}/>
      <RelativeField title="Hôn phối" name="spouseId" selected={spouseId} onChange={setSpouseId} options={spouseCandidates} label={personLabel}/>
    </div>
    <h3>Quê quán và tiểu sử</h3>
    <label className="form-label">Địa chỉ / quê quán<input name="address" defaultValue={person?.address || ""} placeholder="Quê quán hoặc nơi ở" onBlur={(event) => { if (!province) { const match = matchProvince(event.target.value); if (match) setProvince(match.key); } }} /></label>
    <label className="form-label">Tỉnh/thành phố (hiển thị trên bản đồ quê quán)<select name="province" value={province} onChange={(event) => setProvince(event.target.value)}><option value="">Chưa xác định</option>{PROVINCES.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}</select></label>
    <label className="form-label">Tiểu sử<textarea name="bio" rows="4" defaultValue={person?.bio || ""} placeholder="Thông tin, công trạng hoặc ghi chú về thành viên…" /></label>
  </div>;
}

function ImportPage({ inputRef, onFile, onTemplate, onExport, importResult, busy, count }) {
  return <div className="import-layout"><section className="card import-main"><div className="import-title"><span className="import-icon">⇅</span><div><h2>Nhập thành viên từ bảng tính</h2><p>Mở và lưu tệp CSV bằng Excel hoặc Google Sheets.</p></div></div><div className="import-steps"><div><b>01</b><span><strong>Tải tệp mẫu</strong><small>Dùng đúng tên cột để hệ thống nhận diện dữ liệu.</small></span><button className="button subtle" onClick={onTemplate}>⇩ Tải mẫu CSV</button></div><div><b>02</b><span><strong>Điền thông tin</strong><small>Bắt buộc: Họ tên. Các trường khác có thể để trống.</small></span></div><div><b>03</b><span><strong>Tải lên và kiểm tra</strong><small>Dữ liệu chỉ được thêm khi toàn bộ dòng hợp lệ.</small></span></div></div><button className="upload-zone" onClick={() => inputRef.current?.click()}><span>⇧</span><strong>{busy ? "Đang kiểm tra tệp…" : "Chọn tệp CSV để tải lên"}</strong><small>Kéo thả tệp vào đây hoặc bấm để duyệt · CSV UTF-8</small></button>{importResult && <div className={`import-result ${importResult.startsWith("Đã nhập") ? "success" : "failure"}`}>{importResult}</div>}</section><aside className="import-aside"><section className="card import-info"><span className="eyebrow">DỮ LIỆU HIỆN TẠI</span><strong>{count} <small>thành viên</small></strong><p>Nhập dữ liệu sẽ thêm hồ sơ mới vào danh sách, không xóa dữ liệu đang có.</p><button className="button subtle full-width" onClick={onExport}>⇩ Sao lưu danh sách hiện tại</button></section><section className="card import-info"><h3>Các cột trong tệp mẫu</h3><div className="column-list">{["Họ tên (bắt buộc)", "Giới tính", "Đời", "Quan hệ", "Năm sinh", "Năm mất", "Chi"].map((item) => <span key={item}>✓ <small>{item}</small></span>)}</div></section><div className="privacy-note">ⓘ Tệp được xử lý trong phiên demo này. Hãy kiểm tra kỹ danh sách trước khi dùng cho dữ liệu chính thức.</div></aside></div>;
}

function MemberContributionPage({ onNotice, onBrowse }) {
  const [submitted, setSubmitted] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setSending(true);
    try {
      const response = await fetch("/api/member/contributions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể gửi câu chuyện.");
      form.reset();
      setSubmitted(v=>v+1);
      onNotice("Câu chuyện đã được gửi để Ban quản trị xét duyệt.");
    } catch (cause) {
      setError(cause.message);
    } finally { setSending(false); }
  }

  return <section className="card contribution-card">
    <span className="eyebrow">KÝ ỨC & PHẢ KÝ</span>
    <h2>Chia sẻ câu chuyện của gia đình</h2>
    <p>Nội dung chỉ được đăng lên trang công khai sau khi Ban quản trị duyệt.</p>
    {submitted > 0 && <div className="public-form-message success" role="status">Đã gửi thành công. Bạn có thể gửi thêm một câu chuyện khác.</div>}
    {error && <div className="public-form-message error" role="alert">{error}</div>}
    <form onSubmit={submit}>
      <label className="form-label">Tiêu đề *<input name="title" required maxLength="160" placeholder="Ví dụ: Ký ức ngày giỗ ở từ đường" /></label>
      <label className="form-label">Câu chuyện *<textarea name="story" required rows="8" maxLength="10000" placeholder="Ghi lại câu chuyện, kỷ niệm hoặc tư liệu gia đình…" /></label>
      <button className="button primary" disabled={sending}>{sending ? "Đang gửi…" : "Gửi để xét duyệt"}</button>
    </form>
    <MyStories refresh={submitted} /><p>Bài đã duyệt xuất hiện tại Bài viết và Website → Ký ức & Phả ký.</p><button className="button subtle" onClick={onBrowse}>Xem bài viết đã đăng</button>
  </section>;
}

function DiscussionPage() {
  const [discussions, setDiscussions] = useState([]);
  const [activeReply, setActiveReply] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/member/discussions")
      .then(async (response) => {
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error || "Không tải được chủ đề trao đổi.");
        setDiscussions(result);
      })
      .catch((cause) => setError(cause.message));
  }, []);

  async function createDiscussion(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setError("");
    try {
      const response = await fetch("/api/member/discussions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể tạo chủ đề.");
      setDiscussions((current) => [result, ...current]);
      form.reset();
      setNotice("Đã tạo chủ đề trao đổi.");
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function replyToDiscussion(event, discussion) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form).get("body");
    setError("");
    try {
      const response = await fetch(`/api/member/discussions/${discussion.id}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body })
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Không thể gửi phản hồi.");
      setDiscussions((current) => current.map((item) => item.id === discussion.id ? { ...item, replies: [...item.replies, result] } : item));
      form.reset();
      setActiveReply(null);
      setNotice("Đã gửi phản hồi.");
    } catch (cause) {
      setError(cause.message);
    }
  }

  return <div className="discussion-layout">
    <section className="card discussion-compose">
      <span className="eyebrow">TRAO ĐỔI NỘI BỘ</span><h2>Mở chủ đề mới</h2>
      <p>Chỉ thành viên đã đăng nhập mới xem và trả lời được các chủ đề.</p>
      <form onSubmit={createDiscussion}>
        <label className="form-label">Tiêu đề *<input name="title" required maxLength="180" placeholder="Ví dụ: Xin xác minh mối liên hệ của chi…" /></label>
        <label className="form-label">Nội dung *<textarea name="body" required rows="4" maxLength="5000" /></label>
        <button className="button primary">Đăng chủ đề</button>
      </form>
    </section>
    <section className="discussion-list">
      {error && <div className="public-form-message error" role="alert">{error}</div>}
      {notice && <div className="public-form-message success" role="status">{notice}</div>}
      {!discussions.length ? <EmptyState icon="?" title="Chưa có chủ đề trao đổi" description="Mở chủ đề đầu tiên để bắt đầu hỏi đáp trong dòng họ." /> : discussions.map((discussion) => <article className="card discussion-card" key={discussion.id}>
        <div className="discussion-author"><span className="tiny-avatar">{discussion.author.charAt(0)}</span><span><strong>{discussion.author}</strong><small>{new Date(discussion.createdAt).toLocaleString("vi-VN")}</small></span></div>
        <h3>{discussion.title}</h3><p>{discussion.body}</p>
        <div className="discussion-replies"><strong>{discussion.replies.length} phản hồi</strong>{discussion.replies.map((reply) => <div className="discussion-reply" key={reply.id}><b>{reply.author}</b><time>{new Date(reply.createdAt).toLocaleString("vi-VN")}</time><p>{reply.body}</p></div>)}</div>
        {activeReply === discussion.id ? <form className="discussion-reply-form" onSubmit={(event) => replyToDiscussion(event, discussion)}><label className="form-label">Phản hồi<textarea name="body" required rows="3" maxLength="3000" /></label><div><button className="button subtle" type="button" onClick={() => setActiveReply(null)}>Hủy</button><button className="button primary">Gửi phản hồi</button></div></form> : <button className="text-button" onClick={() => setActiveReply(discussion.id)}>Trả lời chủ đề →</button>}
      </article>)}
    </section>
  </div>;
}

function TimelinePage({ events, posts }) {
  const entries = [
    ...events.map((event) => ({ id: event.id, title: event.title, category: event.lunar ? "Sự kiện âm lịch" : "Sự kiện", date: event.date, detail: event.description || event.location || "" })),
    ...posts.filter((post) => post.status === "Đã đăng").map((post) => ({ id: post.id, title: post.title, category: post.category || "Phả ký", date: post.date, detail: post.excerpt || "" }))
  ].sort((first, second) => (parseEventDate(second.date)?.getTime() || 0) - (parseEventDate(first.date)?.getTime() || 0));
  return <section className="card lineage-timeline">
    <div className="card-heading"><div><span className="eyebrow">DÒNG THỜI GIAN</span><h2>Nhật ký thế hệ</h2><p>Các sự kiện và bài viết đã được ghi nhận trong gia phả.</p></div></div>
    {entries.length ? <div className="timeline-list">{entries.map((entry) => <article className="timeline-entry" key={`${entry.category}-${entry.id}`}><span className="timeline-mark" /><div><span className="eyebrow">{entry.category}</span><h3>{entry.title}</h3><time>{entry.date}</time>{entry.detail && <p>{entry.detail}</p>}</div></article>)}</div> : <EmptyState icon="◷" title="Chưa có mục nhật ký" description="Sự kiện và bài viết được duyệt sẽ xuất hiện tại đây." />}
  </section>;
}


function InboxPage() { return <ContactInbox />; }

function WebsitePage({ family, theme, setTheme, siteName, setSiteName, siteIntro, setSiteIntro, templeAddress, setTempleAddress, menuItems, setMenuItems, customDomain, setCustomDomain, onPreview, onSave }) {
  return <div className="website-layout"><div className="website-main"><section className="card settings-card"><div className="settings-title"><span className="settings-icon">⌘</span><div><h2>Thông tin trang chủ</h2><p>Giới thiệu dòng họ với con cháu và khách ghé thăm.</p></div></div><label className="form-label">Tên website<input value={siteName} onChange={(event) => setSiteName(event.target.value)} /></label><label className="form-label">Lời giới thiệu<textarea rows="3" value={siteIntro} onChange={(event) => setSiteIntro(event.target.value)} /></label><label className="form-label">Địa chỉ nhà thờ / từ đường<input value={templeAddress} onChange={(event) => setTempleAddress(event.target.value)} placeholder="Nhập địa chỉ để hiển thị trên trang liên hệ" /></label></section><section className="card settings-card"><div className="settings-title"><span className="settings-icon">◈</span><div><h2>Giao diện website</h2><p>Chọn phong cách hiển thị phù hợp với dòng họ.</p></div></div><div className="theme-grid">{themes.map((item) => <button className={`theme-option ${theme === item.id ? "chosen" : ""}`} key={item.id} onClick={() => setTheme(item.id)}><span style={{ background: item.color }}><i /><i /><i /></span><strong>{item.name}</strong>{theme === item.id && <b>✓</b>}</button>)}</div></section><section className="card settings-card"><div className="settings-title"><span className="settings-icon">☷</span><div><h2>Điều hướng website</h2><p>Sắp xếp menu hiển thị cho người xem.</p></div></div><div className="editable-menu">{menuItems.map((item, index) => <div className="menu-line" key={item}><span>⠿</span><strong>{item}</strong><span className="menu-position">{index + 1}</span><button onClick={() => setMenuItems((current) => current.filter((entry) => entry !== item))}>×</button></div>)}<button className="text-button" onClick={() => setMenuItems((current) => [...current, `Trang mới ${current.length + 1}`])}>＋ Thêm mục menu</button></div></section><section className="card settings-card"><div className="settings-title"><span className="settings-icon">◎</span><div><h2>Tên miền riêng</h2><p>Dùng địa chỉ riêng để con cháu dễ tìm thấy website.</p></div></div><div className="domain-row"><input value={customDomain} onChange={(event) => setCustomDomain(event.target.value)} placeholder="vidu: giaphaho.nguyen.vn" /><button className="button subtle" onClick={onSave}>Lưu tên miền</button></div><small className="field-hint">Chứng chỉ HTTPS và DNS cần được cấu hình ở môi trường triển khai.</small></section><BackupCard /></div><aside className="website-aside"><section className="card preview-card"><div className="preview-top"><span>PREVIEW WEBSITE</span><button onClick={onPreview}>↗</button></div><div className="preview-cover" style={{ background: `linear-gradient(135deg, ${themes.find((item) => item.id === theme)?.color}, #46362e)` }}><span>UỐNG NƯỚC NHỚ NGUỒN</span><strong>{siteName}</strong></div><div className="preview-menu">{menuItems.slice(0, 4).map((item) => <span key={item}>{item}</span>)}</div><p>{siteIntro}</p><div className="preview-stats"><span><b>{family.people.length}</b> thành viên</span><span><b>{new Set(family.people.map((person) => person.generation)).size}</b> thế hệ</span></div><button className="button primary full-width" onClick={onPreview}>Xem website công khai →</button></section><div className="privacy-note">Cấu hình giao diện, lời giới thiệu và địa chỉ từ đường được lưu trực tiếp vào cơ sở dữ liệu máy chủ. Tên miền riêng vẫn cần cấu hình DNS và HTTPS khi triển khai.</div></aside><div className="settings-footer"><span>Nhớ lưu thay đổi trước khi rời trang.</span><button className="button primary" onClick={onSave}>Lưu cấu hình</button></div></div>;
}

function AdminsPage({ onNotice, currentUserId }) {
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState("");
  const [tempPassword, setTempPassword] = useState(null);

  useEffect(() => {
    fetch("/api/admin/users")
      .then(async (response) => {
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error || "Không tải được tài khoản.");
        setAccounts(result);
      })
      .catch((cause) => setError(cause.message));
  }, []);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const roles = <><option value="member">Thành viên</option><option value="admin">Quản trị viên</option></>;

  async function update(account, action, data, form) {
    if (busy) return;
    const creating = action === "create";
    const target = creating ? data.email : account.email;
    const confirmations = {
      create: data?.role === "admin" && `Tạo tài khoản quản trị viên cho ${target}?`,
      role: `Đổi quyền của ${target} thành ${data?.role === "admin" ? "Quản trị viên" : "Thành viên"}? Người này sẽ bị đăng xuất khỏi mọi thiết bị.`,
      "reset-password": `Cấp mật khẩu tạm cho ${target}? Người này sẽ bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi đăng nhập lại.`,
      lock: `Khóa tài khoản ${target} và đăng xuất khỏi mọi thiết bị?`,
      unlock: `Mở khóa tài khoản ${target}?`
    };
    if (confirmations[action] && !window.confirm(confirmations[action])) return;
    setBusy(true);
    setFeedback(null);
    setTempPassword(null);
    if (creating) setError("");
    try {
      const suffix = creating ? "" : "/" + encodeURIComponent(account.id) + (action === "lock" ? "" : "/" + action);
      const response = await fetch("/api/admin/users" + suffix, {
        method: action === "lock" ? "DELETE" : action === "role" ? "PATCH" : "POST",
        ...(data && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
      });
      const result = response.status === 204 ? null : await readJson(response);
      if (!response.ok) throw new Error(result?.error || "Không thể cập nhật tài khoản.");
      if (creating) {
        const { temporaryPassword, ...user } = result;
        setAccounts(current => [...current, user]);
        form.reset();
      } else {
        setAccounts(current => current.map(item => {
          if (item.id !== account.id) return item;
          if (action === "lock") return {...item, status: "disabled"};
          if (action === "reset-password") return {...item, hasLocalPassword: true};
          return result;
        }));
      }
      if (creating || action === "reset-password") setTempPassword({...result, creating});
      const messages = {role: "Đã đổi vai trò.", lock: "Đã khóa tài khoản.", unlock: "Đã mở khóa."};
      if (messages[action]) setFeedback({id: account.id, text: messages[action]});
      if (creating) onNotice("Đã tạo tài khoản.");
    } catch (cause) {
      if (creating) setError(cause.message);
      else setFeedback({id: account.id, error: true, text: cause.message});
    } finally {
      setBusy(false);
    }
  }

  return <section className="card admins-card">
    <div className="admins-intro"><div><h2>Quản lý tài khoản</h2><p>Chỉ quản trị viên mới có thể thay đổi quyền truy cập nội bộ.</p></div></div>
    <form className="account-create" onSubmit={event => {
      event.preventDefault();
      update(null, "create", Object.fromEntries(new FormData(event.currentTarget)), event.currentTarget);
    }}>
      <h3>Tạo tài khoản</h3>
      <label>Họ tên<input name="name" required minLength={2} maxLength={120} disabled={busy}/></label>
      <label>Email<input name="email" type="email" required maxLength={254} disabled={busy}/></label>
      <label>Vai trò<select name="role" disabled={busy}>{roles}</select></label>
      <button className="button primary" disabled={busy}>Tạo tài khoản</button>
    </form>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {tempPassword?.creating && <TemporaryPasswordPanel result={tempPassword} onClose={() => setTempPassword(null)} />}
    <div className="responsive-table"><table><thead><tr><th>Tài khoản</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>
      {accounts.map(account => {
        const self = account.id === currentUserId;
        const active = account.status === "active";
        const locked = account.status === "disabled";
        return <tr key={account.id}>
          <td><strong>{account.name}</strong><small>{account.email}</small></td>
          <td><span className="account-caption">Vai trò</span>
            {active && !self ? <select aria-label={`Vai trò của ${account.name}`} disabled={busy} value={account.role}
              onChange={event => update(account, "role", {role: event.target.value})}>{roles}</select>
              : <strong>{account.role === "admin" ? "Quản trị viên" : "Thành viên"}</strong>}
          </td>
          <td><span className={active ? "account-active" : ""}>{locked ? "Đã khóa" : active ? "Đang hoạt động" : "Chưa kích hoạt"}</span>
            <small>{account.lastLoginAt ? "Đăng nhập gần nhất " + new Date(account.lastLoginAt).toLocaleString("vi-VN") : "Chưa ghi nhận đăng nhập"}</small>
          </td>
          <td>
            {self ? <strong>Bạn đang đăng nhập</strong> : active ?
              <span className="table-actions">
                <button disabled={busy} className="button subtle" onClick={() => update(account, "reset-password")}>Cấp mật khẩu tạm</button>
                <button disabled={busy} className="button danger" onClick={() => update(account, "lock")}>Khóa</button>
              </span> : locked && (account.hasLocalPassword === true ?
                <button disabled={busy} className="button subtle" onClick={() => update(account, "unlock")}>Mở khóa</button>
                : <span>{account.hasLocalPassword === false ? "Chưa có mật khẩu nội bộ nên không thể mở khóa tại đây." : "Chưa xác định được điều kiện mở khóa."}</span>)}
            {feedback?.id === account.id && <small role={feedback.error ? "alert" : "status"}>{feedback.text}</small>}
            {tempPassword?.id === account.id && !tempPassword.creating && <TemporaryPasswordPanel result={tempPassword} onClose={() => setTempPassword(null)} />}
          </td>
        </tr>;
      })}
      {!accounts.length && !error && <tr><td colSpan="4">Chưa có tài khoản.</td></tr>}
    </tbody></table></div>
    <div className="role-notes"><h3>Quyền hạn</h3><div><strong>Quản trị viên</strong><span>Quản lý hồ sơ, bài viết, sự kiện, phân quyền và xét duyệt yêu cầu.</span></div><div><strong>Thành viên</strong><span>Xem phả đồ nội bộ, hồ sơ, sự kiện và gửi câu chuyện chờ duyệt.</span></div></div>
    <div className="privacy-note">Tài khoản, phiên đăng nhập và dữ liệu dòng họ được lưu bền vững trong cơ sở dữ liệu SQLite của máy chủ. Khi triển khai thực tế, hãy bật HTTPS, cấu hình `APP_ORIGINS` và sao lưu tệp cơ sở dữ liệu định kỳ.</div>
  </section>;
}

function AdminApprovalsPage({ onNotice, onError, onPublished }) {
  const [requests, setRequests] = useState([]);
  const [stories, setStories] = useState([]);
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [requestResponse, storyResponse] = await Promise.all([
        fetch("/api/admin/membership-requests"),
        fetch("/api/admin/contributions")
      ]);
      const [requestResult, storyResult] = await Promise.all([requestResponse.json(), storyResponse.json()]);
      if (!requestResponse.ok || !storyResponse.ok) throw new Error(requestResult.error || storyResult.error || "Không tải được danh sách xét duyệt.");
      setRequests(requestResult);
      setStories(storyResult);
    } catch (cause) {
      onError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function review(url, decision) {
    if(busy || !window.confirm(decision.includes("từ chối") ? "Xác nhận từ chối?" : "Xác nhận duyệt yêu cầu?")) return;
    setBusy(true);
    try {
      const response = await fetch(url, { method: "POST" });
      const result = response.status === 204 ? null : await readJson(response);
      if (!response.ok) throw new Error(result?.error || "Không thể cập nhật yêu cầu.");
      if(result?.post) onPublished?.(result.post);
      onNotice(decision);
      await load();
    } catch (cause) {
      onError(cause.message);
    } finally { setBusy(false); }
  }

  return <div className="approval-grid phase32-approvals">
    <section className="card approval-card">
      <div className="card-heading"><div><h2>Yêu cầu gia nhập</h2><p>Duyệt tài khoản trước khi xem dữ liệu nội bộ.</p></div><span className="task-count">{requests.length} chờ duyệt</span></div>
      {loading ? <p>Đang tải…</p> : requests.length ? requests.map((request) => <article className="approval-row" key={request.id}><div><strong>{request.name}</strong><small>{request.email}</small>{request.authProvider && request.authProvider !== "email" && <small>{request.authProvider === "google" ? "Xác thực Google" : "Xác thực Apple"}</small>}<p>{request.reason || "Không kèm lời nhắn."}</p></div><div><button className="button primary" disabled={busy} onClick={() => review(`/api/admin/membership-requests/${request.id}/approve`, "Đã duyệt thành viên.")}>Duyệt</button><button className="button danger" disabled={busy} onClick={() => review(`/api/admin/membership-requests/${request.id}/reject`, "Đã từ chối yêu cầu.")}>Từ chối</button></div></article>) : <EmptyState icon="✓" title="Không còn yêu cầu" description="Yêu cầu gia nhập mới sẽ xuất hiện tại đây." />}
    </section>
    <section className="card approval-card">
      <div className="card-heading"><div><h2>Câu chuyện chờ duyệt</h2><p>Chỉ nội dung được duyệt mới xuất hiện trên trang công khai.</p></div><span className="task-count">{stories.length} chờ duyệt</span></div>
      <label className="form-label">Tìm câu chuyện<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tiêu đề hoặc người gửi" /></label>{loading ? <p>Đang tải…</p> : stories.length ? stories.filter(story=>(story.title+" "+story.name).toLowerCase().includes(query.toLowerCase())).map((story) => <article className="approval-row" key={story.id}><div><strong>{story.title}</strong><small>Gửi bởi {story.name} · {new Date(story.createdAt).toLocaleDateString("vi-VN")}</small><details><summary>Xem toàn bộ nội dung</summary><p>{story.story}</p></details></div><div><button className="button primary" disabled={busy} onClick={() => review(`/api/admin/contributions/${story.id}/approve`, "Đã duyệt và đăng câu chuyện.")}>Duyệt & đăng</button><button className="button danger" disabled={busy} onClick={() => review(`/api/admin/contributions/${story.id}/reject`, "Đã từ chối câu chuyện.")}>Từ chối</button></div></article>) : <EmptyState icon="文" title="Chưa có câu chuyện mới" description="Đóng góp từ thành viên sẽ được lưu tại đây." />}
    </section>
  </div>;
}

function ActivityPage({ activity, isAdmin }) {
  const [filters, setFilters] = useState({actor:"",action:"",from:"",to:""});
  const [page, setPage] = useState(1);
  const [data, setData] = useState({rows:[],total:0});
  const [error, setError] = useState("");
  const params = new URLSearchParams({...filters,page:String(page)}).toString();
  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController(); setError("");
    fetch(`/api/admin/activity?${params}`, {signal:controller.signal}).then(async r => { const body=await r.json(); if(!r.ok) throw new Error(body.error); setData(body); }).catch(e => {if(e.name!=="AbortError") setError(e.message);});
    return () => controller.abort();
  }, [isAdmin,params]);
  if (isAdmin) return <section className="card activity-card"><h2>Nhật ký hoạt động</h2><div className="audit-filters">{Object.entries({actor:"Người thực hiện",action:"Hành động (từ khóa)",from:"Từ ngày (UTC)",to:"Đến ngày (UTC)"}).map(([key,label]) => <label key={key}>{label} <input type={key === "from" || key === "to" ? "date" : "text"} value={filters[key]} onChange={e=>{setFilters(old=>({...old,[key]:e.target.value}));setPage(1);}}/></label>)} <a href={`/api/admin/activity?${params}&format=csv`}>Xuất CSV</a></div>{error && <p role="alert">{error}</p>}{data.rows.map(entry=><div className="activity-row" key={entry.id}><span><strong>{entry.actor}</strong> {entry.action}<small>{new Date(entry.createdAt).toLocaleString("vi-VN")}</small></span></div>)}<button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Trước</button> Trang {page} / {Math.max(1,Math.ceil(data.total/50))} <button disabled={page*50>=data.total} onClick={()=>setPage(p=>p+1)}>Sau</button></section>;

  return <section className="card activity-card"><div className="card-heading"><div><h2>Lịch sử cập nhật</h2><p>Hoạt động gần đây trong không gian dòng họ.</p></div></div>{activity.length ? activity.map((entry) => <div className="activity-row" key={entry.id}><span className="activity-mark">↻</span><span><strong>{entry.actor}</strong> {entry.action}<small>{entry.createdAt ? new Date(entry.createdAt).toLocaleString("vi-VN") : entry.time}</small></span></div>) : <EmptyState icon="↻" title="Chưa có hoạt động" description="Các cập nhật trong không gian dòng họ sẽ được ghi lại tại đây." />}</section>;
}

function PersonRelationCard({ label, person, onSelect }) {
  return <div className="person-relation-card">
    <span className="person-relation-label">{label}</span>
    {person ? <button className="person-relation-link" onClick={() => onSelect(person)} aria-label={`Mở hồ sơ ${person.name}`}>
      <PersonAvatar person={person} />
      <span><strong>{person.name}</strong><small>Đời thứ {person.generation}</small></span>
      <b aria-hidden="true">↗</b>
    </button> : <p className="person-relation-empty">Chưa cập nhật</p>}
  </div>;
}

function PersonProfilePage({ pinned,onPin,onHistory,person, people, returnTitle, onBack, onSelect, onEdit, onNotice, onDelete, canManage, onAddRelative }) {
  const parentIdsOf = (item) => { const value = item?.parentIds; if (Array.isArray(value)) return value; if (typeof value === "string") { try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; } } return []; };
  const addChild = () => onAddRelative({ parentIds: [person.id], generation: person.generation + 1, branch: person.branch || "" });
  const addSibling = () => onAddRelative({ parentIds: [...parentIdsOf(person)], generation: person.generation, branch: person.branch || "" });
  const shareProfile = () => {
    const url = new URL(window.location.href);
    url.searchParams.set("member", person.id);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url.toString())
        .then(() => onNotice("Đã sao chép đường dẫn hồ sơ."))
        .catch(() => window.prompt("Sao chép đường dẫn hồ sơ:", url.toString()));
    } else {
      window.prompt("Sao chép đường dẫn hồ sơ:", url.toString());
    }
  };

  return <>
    <div className="person-profile-page">
      <div className="person-profile-toolbar">
        <button className="button subtle" onClick={onBack}>← Quay lại {returnTitle}</button>
        <div>
          <button className="button subtle" onClick={onPin} aria-pressed={pinned} title="Chỉ dùng trong phiên này, không liên kết tài khoản">{pinned?"Bỏ vị trí của tôi":"Đặt làm vị trí của tôi"}</button>
          {canManage&&<button className="button subtle" onClick={onHistory}>Lịch sử hồ sơ</button>}
          <button className="button subtle" onClick={shareProfile}>↗ Chia sẻ hồ sơ</button>
          {canManage && <><button className="button danger" onClick={onDelete}>Đưa vào thùng rác</button><button className="button primary" onClick={onEdit}>Chỉnh sửa hồ sơ</button></>}
        </div>
      </div>
      <header className="card person-profile-hero">
        <div className="person-profile-portrait">
          <PersonAvatar person={person} className="person-profile-avatar" />
          {!person.photo && canManage && <button className="text-button" onClick={onEdit}>＋ Thêm ảnh</button>}
        </div>
        <div className="person-profile-intro">
          <span className="eyebrow">HỒ SƠ THÀNH VIÊN · ĐỜI {person.generation}</span>
          <h1>{person.name}</h1>
          <p>{person.relation || "Thành viên"}{person.branch ? ` · ${person.branch}` : ""}</p>
          <div className="person-profile-badges">
            <span>{person.gender === "female" ? "Nữ" : "Nam"}</span>
            <span>{person.death ? "Đã khuất" : "Còn sống / chưa rõ"}</span>
          </div>
        </div>
      </header>
      <nav className="person-profile-jump" aria-label="Chuyển đến phần hồ sơ">
        <a href="#profile-details">Thông tin</a>
        <a href="#profile-biography">Tiểu sử</a>
        <a href="#profile-family">Gia đình</a>
      </nav>
      <div className="person-profile-grid">
        <div className="person-profile-main">
          <section id="profile-details" className="card person-profile-section">
            <div className="person-profile-section-heading"><div><span className="eyebrow">THÔNG TIN CÁ NHÂN</span><h2>Thông tin cơ bản</h2></div>{canManage && <button className="text-button" onClick={onEdit}>Chỉnh sửa</button>}</div>
            <dl className="person-info-grid">
              <div><dt>Giới tính</dt><dd>{person.gender === "female" ? "Nữ" : "Nam"}</dd></div>
              <div><dt>Năm sinh</dt><dd>
                {person.birth || (canManage ? <span className="text-button" onClick={onEdit}>Chưa cập nhật</span> : "Chưa cập nhật")}
              </dd></div>
              <div><dt>Năm mất</dt><dd>
                {person.death || (canManage ? <span className="text-button" onClick={onEdit}>Còn sống / chưa rõ</span> : "Còn sống / chưa rõ")}
              </dd></div>
              <div><dt>Đời thứ</dt><dd>{person.generation}</dd></div>
              <div><dt>Quan hệ</dt><dd>{person.relation || "Thành viên"}</dd></div>
              <div><dt>Chi / nhánh</dt><dd>{person.branch || "Chưa phân chi"}</dd></div>
              <div className="person-info-wide"><dt>Địa chỉ / quê quán</dt><dd>
                {person.address || (canManage ? <span className="text-button" onClick={onEdit}>Chưa cập nhật</span> : "Chưa cập nhật")}
              </dd></div>
            </dl>
          </section>
          <section id="profile-biography" className="card person-profile-section">
            <div className="person-profile-section-heading"><div><span className="eyebrow">TIỂU SỬ</span><h2>Cuộc đời và dấu ấn</h2></div>{person.bio && canManage && <button className="text-button" onClick={onEdit}>Chỉnh sửa</button>}</div>
            {person.bio ? <p className="person-biography">{person.bio}</p> : <div className="person-bio-empty"><p>Chưa có thông tin tiểu sử cho hồ sơ này.</p>{canManage && <button className="button subtle" onClick={onEdit}>＋ Thêm tiểu sử</button>}</div>}
          </section>
        </div>
        <aside className="person-profile-side">
          <ProfileFamilyRelations person={person} people={people} onSelect={onSelect} canManage={canManage} onEdit={onEdit} onAddChild={addChild} onAddSibling={addSibling}/>
        </aside>
      </div>
    </div>
  </>;
}

function ModalDialog({ modal, family, onClose, onPerson, onUpdatePerson, onEvent, onUpdateEvent, onEditEvent, onDeleteEvent, onPost, onAlbum }) {
  const titles = { person: "Thêm thành viên", personEdit: "Chỉnh sửa hồ sơ thành viên", event: "Tạo sự kiện", eventEdit: "Chỉnh sửa sự kiện", post: "Viết bài mới", album: "Tạo album ảnh", message: modal.message?.subject };
  if (modal.type === "message") return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal message-modal"><div className="modal-header"><div><span className="eyebrow">LỜI NHẮN TỪ CON CHÁU</span><h2>{modal.message.subject}</h2></div><button className="close-button" onClick={onClose}>×</button></div><div className="message-sender"><span className="message-avatar">{modal.message.name.charAt(0)}</span><span><strong>{modal.message.name}</strong><small>{modal.message.date}</small></span></div><p className="message-full-text">{modal.message.text}</p><div className="modal-footer"><button className="button subtle" onClick={onClose}>Đóng</button><button className="button primary" onClick={() => { window.location.href = `mailto:?subject=${encodeURIComponent(`Phản hồi: ${modal.message.subject}`)}`; }}>Trả lời qua email</button></div></section></div>;
  if (modal.type === "eventDetail") return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal event-detail-modal"><div className="modal-header"><div><span className="eyebrow">CHI TIẾT SỰ KIỆN</span><h2>{modal.event.title}</h2></div><button className="close-button" onClick={onClose}>×</button></div><span className="event-detail-badge">{modal.event.lunar ? "Âm lịch" : "Dương lịch"}</span><dl className="event-detail-facts"><EventWhenFacts event={modal.event} /><div><dt>Địa điểm</dt><dd>{modal.event.location || "Chưa cập nhật"}</dd></div><div><dt>Nhắc lịch</dt><dd>{modal.event.reminder === false ? "Không nhắc" : "Trước sự kiện 7 ngày"}</dd></div></dl><div className="event-detail-description"><strong>Nội dung</strong><p>{modal.event.description || "Chưa có nội dung chi tiết cho sự kiện này."}</p></div><div className="modal-footer event-detail-actions">{modal.canManage && <button className="button danger" onClick={() => onDeleteEvent(modal.event)}>Xóa sự kiện</button>}<button className="button subtle" onClick={onClose}>Đóng</button>{modal.canManage && <button className="button primary" onClick={() => onEditEvent(modal.event)}>Chỉnh sửa</button>}</div></section></div>;
  const submitter = { person: onPerson, personEdit: onUpdatePerson, event: onEvent, eventEdit: onUpdateEvent, album: onAlbum }[modal.type];
  const isPersonForm = modal.type === "person" || modal.type === "personEdit";
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className={`modal archive-form-modal ${isPersonForm ? "person-edit-modal" : ""}`} onSubmit={submitter}><div className="modal-header"><div><span className="eyebrow">KHÔNG GIAN DÒNG HỌ</span><h2>{titles[modal.type]}</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div>
    <div className="archive-modal-body">
    {isPersonForm && <><PersonFormFields key={modal.person?.id || "new-person"} person={modal.person} family={family} />{modal.type === "personEdit" && <input type="hidden" name="id" value={modal.person.id} />}</>}
    {modal.type === "eventEdit" && <input type="hidden" name="id" value={modal.event.id} />}
    {(modal.type === "event" || modal.type === "eventEdit") && <><label className="form-label">Tên sự kiện *<input name="title" required defaultValue={modal.event?.title || ""} placeholder="Lễ giỗ, họp mặt…" /></label><EventDateFields key={modal.event?.id || "new-event"} event={modal.event} /><label className="form-label">Địa điểm<input name="location" defaultValue={modal.event?.location || ""} placeholder="Từ đường dòng họ" /></label><label className="form-label">Thông tin<textarea name="description" rows="3" defaultValue={modal.event?.description || ""} placeholder="Nội dung, chương trình, người liên hệ…" /></label><label className="checkbox-label"><input type="checkbox" name="reminder" defaultChecked={modal.type === "event" || modal.event?.reminder !== false} /> Nhắc trước sự kiện 7 ngày</label></>}
    {modal.type === "album" && <><label className="form-label">Tên album *<input name="title" required placeholder="Ví dụ: Lễ giỗ tổ năm 2026" /></label><label className="form-label">Mô tả<textarea name="description" rows="3" placeholder="Ghi chú về album…" /></label><label className="form-label">Ảnh / video<input type="file" name="media" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" /></label></>}
    </div>
    <div className="modal-footer"><button type="button" className="button subtle" onClick={onClose}>Hủy</button><button type="submit" className="button primary">{modal.type === "person" ? "Thêm thành viên" : "Lưu thay đổi"}</button></div>
  </form></div>;
}

function LegacyPublicSite({ family, posts, siteName, siteIntro, theme, onBack, onOpenTree }) {
  const [section, setSection] = useState("Trang chủ");
  const [query, setQuery] = useState("");
  const items = ["Trang chủ", "Phả ký", "Phả đồ", "Tin tức", "Sự kiện", "Công đức", "Liên hệ"];
  return <div className="public-site"><header className="public-nav"><button className="public-brand" onClick={() => setSection("Trang chủ")}><span className="seal">GP</span><span><strong>{siteName}</strong><small>UỐNG NƯỚC NHỚ NGUỒN</small></span></button><nav>{items.map((item) => <button className={section === item ? "selected" : ""} key={item} onClick={() => item === "Phả đồ" ? onOpenTree() : setSection(item)}>{item}</button>)}</nav><button className="public-return" onClick={onBack}>‹ Về quản trị</button></header><main className="public-content">
      {siteName.includes("Demo") && <div className="demo-label" role="note">BẢN MÔ PHỎNG · Không sử dụng thông tin người thật</div>}{section === "Trang chủ" ? <><section className="public-hero" style={{ background: `linear-gradient(110deg, ${themes.find((item) => item.id === theme)?.color || "#493729"}eF, #493729c7), radial-gradient(circle at 75% 30%, #bb9b69, #493729)` }}><span>GỐC TÍCH · PHẢ HỆ · TRUYỀN THỐNG</span><h1>{siteName}</h1><p>{siteIntro}</p><button className="button light" onClick={onOpenTree}>Tra cứu phả đồ <b>→</b></button><div className="public-counts"><div><strong>{family?.people.length || 0}</strong><span>Thành viên</span></div><div><strong>{family ? new Set(family.people.map((person) => person.generation)).size : 0}</strong><span>Thế hệ</span></div><div><strong>{posts.length}</strong><span>Bài viết</span></div><div><strong>{family?.events.length || 0}</strong><span>Sự kiện</span></div></div></section><section className="public-intro"><span className="eyebrow">LỜI GIỚI THIỆU</span><h2>Gìn giữ gốc tích, tiếp nối nếp nhà</h2><p>{siteIntro} Mỗi thành viên là một phần trong câu chuyện chung của dòng họ.</p></section><section className="public-posts"><div className="card-heading"><div><span className="eyebrow">CẬP NHẬT</span><h2>Tin tức & phả ký</h2></div><button className="text-button" onClick={() => setSection("Tin tức")}>Xem tất cả →</button></div><div className="public-post-grid">{posts.filter((post) => post.status === "Đã đăng").slice(0, 3).map((post) => <article className="public-post" key={post.id}><span>{post.category} · {post.date}</span><h3>{post.title}</h3><p>{post.excerpt}</p></article>)}</div></section></> : section === "Phả đồ" ? <section className="public-section"><span className="eyebrow">PHẢ HỆ TRỰC QUAN</span><h1>Phả đồ dòng họ</h1><button className="button primary" onClick={onOpenTree}>Mở công cụ tra cứu</button></section> : section === "Sự kiện" ? <section className="public-section"><span className="eyebrow">LỊCH DÒNG HỌ</span><h1>Sự kiện & ngày giỗ</h1>{family?.events.map((event) => <article className="public-list-row" key={event.id}><strong>{event.title}</strong><span>{event.date} · {event.lunar ? "Âm lịch" : "Dương lịch"}</span></article>)}</section> : section === "Tin tức" || section === "Phả ký" || section === "Công đức" ? <section className="public-section"><span className="eyebrow">CHUYỆN DÒNG HỌ</span><h1>{section}</h1>{posts.filter((post) => post.status === "Đã đăng" && (section === "Tin tức" || post.category === section)).map((post) => <article className="public-list-row" key={post.id}><strong>{post.title}</strong><span>{post.category} · {post.date}</span><p>{post.excerpt}</p></article>)}</section> : <section className="public-section"><span className="eyebrow">KẾT NỐI</span><h1>Liên hệ Ban liên lạc</h1><p>Gửi thông tin bổ sung, tư liệu hoặc lời nhắn cho dòng họ.</p><label className="search-field public-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Họ tên hoặc email" /></label><textarea rows="4" placeholder="Nội dung lời nhắn…" /><button className="button primary" onClick={() => window.alert(query ? "Đã ghi nhận lời nhắn trong bản demo." : "Vui lòng nhập tên hoặc email.")}>Gửi lời nhắn</button></section>}<footer className="public-footer"><span>Gìn giữ nguồn cội qua từng thế hệ</span><button onClick={onBack}>Quay lại trang quản trị</button></footer></main></div>;
}

function PublicSite({ publicData, siteNameOverride, siteIntroOverride, theme, bootstrapRequired = false, bootstrapEnabled = false, bootstrapTokenRequired = false, loadError = "", onAuthenticate, onJoin, onContact, onBack }) {
  const sections = ["Trang chủ", "Về dòng họ", "Sự kiện", "Tin tức", "Ký ức & Phả ký", "Liên hệ"];
  const [section, setSection] = useState(() => onBack ? "Trang chủ" : socialInitialSection());
  const [openPostId, setOpenPostId] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(loadError);
  const [notice, setNotice] = useState("");
  const preview = Boolean(onBack);
  const configuredSiteName = siteNameOverride || publicData?.siteName || publicData?.name || "Gia phả dòng họ";
  // The existing D1 records remain authoritative; remove only the legacy demo suffix from the public title.
  const siteName = configuredSiteName.replace(/\s*[-–—]\s*Demo\s*$/i, "").trim() || configuredSiteName;
  const siteIntro = siteIntroOverride || publicData?.siteIntro || publicData?.description || "Gìn giữ cội nguồn, kết nối con cháu và tiếp nối những giá trị tốt đẹp qua nhiều thế hệ.";
  const activeTheme = theme || publicData?.theme;
  const themeColor = themes.find((item) => item.id === activeTheme)?.color || "#2b1114";
  const templeAddress = publicData?.templeAddress || "";
  const posts = publicData?.posts || [];
  const events = publicData?.events || [];

  async function submit(event, action) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    const form = event.currentTarget;
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      const result = await action(values);
      if (result) setNotice(result);
      form.reset();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  const openJoin = () => setSection("Yêu cầu gia nhập");
  const openLogin = () => setSection("Đăng nhập");
  const isBootstrap = section === "Thiết lập quản trị" && bootstrapRequired === true;

  return <div className="public-site">
    <header className="public-nav">
      <button className="public-brand" onClick={() => setSection("Trang chủ")}><span className="seal public-brand-mark"><img src="/icons/family-app-icon.svg" alt="" /></span><span><strong>{siteName}</strong><small>GỐC TÍCH · PHẢ HỆ · TRUYỀN THỐNG</small></span></button>
      <PublicNavigation sections={sections} icons={publicNavigationIcons} section={section} onSelect={item => { setOpenPostId(""); setSection(item); }} />
      <div className="public-auth-actions"><DisplaySettings compactOnMobile />
        <div className="public-account-actions">
          {!preview && <button className="public-login" aria-current={section === "Đăng nhập" ? "page" : undefined} onClick={openLogin}>Đăng nhập</button>}
          {!preview && bootstrapRequired === true && <button className="public-login" onClick={() => setSection("Thiết lập quản trị")}>Thiết lập quản trị</button>}
          {!preview && <button className="button primary" aria-current={section === "Yêu cầu gia nhập" ? "page" : undefined} onClick={openJoin}>Xin gia nhập</button>}
          {preview && <button className="public-return" onClick={onBack}>‹ Về quản trị</button>}
        </div>
      </div>
    </header>
    <main className="public-content">
      {!preview && <SocialReturnNotice />}
      {preview && siteName.includes("Demo") && <div className="demo-label" role="note">BẢN XEM TRƯỚC · Chỉ dùng để kiểm tra giao diện</div>}
      {error && <div className="public-form-message error" role="alert">{error}</div>}
      {notice && <div className="public-form-message success" role="status">{notice}</div>}
      {section === "Trang chủ" && <>
        <section className="public-hero public-hero-home" style={{ "--public-theme": themeColor }}>
          <div className="public-hero-copy">
            <span className="eyebrow">UỐNG NƯỚC NHỚ NGUỒN</span>
            <h1>Một cội nguồn,<br />muôn thế hệ</h1>
            <p className="public-hero-family">{siteName}</p>
            <p className="public-hero-description">{siteIntro}</p>
            <div className="public-hero-actions">
              <button className="button public-hero-primary" onClick={openJoin}>Gửi yêu cầu gia nhập <b aria-hidden="true">→</b></button>
              <button className="button public-outline" onClick={() => setSection("Về dòng họ")}>Tìm hiểu dòng họ</button>
            </div>
            <p className="public-hero-note">Ban quản trị sẽ xét duyệt yêu cầu. Chỉ thành viên được duyệt mới xem được hồ sơ và phả đồ nội bộ.</p>
          </div>
          <div className="public-hero-emblem" aria-hidden="true"><img src="/icons/family-app-icon.svg" alt="" /></div>
        </section>
        <section className="public-intro"><span className="eyebrow">VỀ DÒNG HỌ</span><h2>Gìn giữ gốc tích, tiếp nối nếp nhà</h2><p>Tìm hiểu lịch sử chung, sự kiện và các tư liệu được lưu giữ. Mỗi thế hệ cùng góp phần gìn giữ truyền thống dòng họ.</p></section>
        <section className="public-explore" aria-labelledby="public-explore-heading">
          <div className="public-explore-heading"><span className="eyebrow">KHÁM PHÁ DÒNG HỌ</span><h2 id="public-explore-heading">Từ cội nguồn đến hôm nay</h2></div>
          <div className="public-explore-grid">
            {[
              { section: "Về dòng họ", title: "Cội nguồn", text: "Lịch sử và truyền thống", icon: "roots" },
              { section: "Sự kiện", title: "Sự kiện", text: "Ngày giỗ và gặp mặt", icon: "calendar" },
              { section: "Tin tức", title: "Tin tức", text: "Hoạt động mới của dòng họ", icon: "scroll" },
              { section: "Ký ức & Phả ký", title: "Ký ức", text: "Câu chuyện và tư liệu", icon: "book" },
              { section: "Liên hệ", title: "Liên hệ", text: "Kết nối Ban liên lạc", icon: "mail" },
              { section: "Yêu cầu gia nhập", title: "Gia nhập", text: "Gửi yêu cầu xét duyệt", icon: "members" }
            ].map(item => <button type="button" key={item.section} className="public-explore-card" onClick={() => { setOpenPostId(""); setSection(item.section); }}>
              <Icon small>{item.icon}</Icon>
              <strong>{item.title}</strong>
              <span>{item.text}</span>
              <span className="public-explore-arrow" aria-hidden="true">→</span>
            </button>)}
          </div>
        </section>
        <section className="public-home-columns">
          <article className="card public-feature-card"><span className="eyebrow">LỊCH DÒNG HỌ</span><h2>Sự kiện sắp tới</h2><UpcomingEventsList events={events} limit={2} variant="public" emptyText="Thông tin sự kiện sẽ được cập nhật tại đây." /><button className="text-button" onClick={() => setSection("Sự kiện")}>Xem lịch sự kiện →</button></article>
          <article className="card public-feature-card"><span className="eyebrow">CHUYỆN DÒNG HỌ</span><h2>Tin tức & phả ký</h2>{posts.slice(0, 2).map((post) => <div className="public-list-row" key={post.id}><strong><button type="button" className="post-title-link" onClick={() => { setOpenPostId(post.id); setSection(post.category === "Phả ký" ? "Ký ức & Phả ký" : "Tin tức"); }}>{post.title}</button></strong><span>{post.category} · {post.date}</span></div>)}{!posts.length && <p>Bài viết mới sẽ được Ban liên lạc cập nhật.</p>}<button className="text-button" onClick={() => setSection("Tin tức")}>Đọc bài viết →</button></article>
        </section>
        <section className="public-join-banner"><div><span className="eyebrow">KẾT NỐI CON CHÁU</span><h2>Bạn là người trong dòng họ?</h2><p>Gửi yêu cầu để Ban quản trị xác minh và cấp quyền truy cập khu vực thành viên.</p></div><button className="button primary" onClick={openJoin}>Gửi yêu cầu gia nhập</button></section>
      </>}
      {section === "Về dòng họ" && <section className="public-section public-story-section"><span className="eyebrow">LỊCH SỬ CHUNG</span><h1>Về dòng họ</h1><p>{siteIntro}</p><p>Trang công khai chỉ giới thiệu thông tin chung. Phả đồ, hồ sơ cá nhân và thông tin liên hệ nội bộ chỉ dành cho tài khoản đã được Ban quản trị duyệt.</p><button className="button primary" onClick={openJoin}>Yêu cầu gia nhập</button></section>}
      {section === "Sự kiện" && <section className="public-section"><span className="eyebrow">LỊCH DÒNG HỌ</span><h1>Sự kiện & ngày giỗ</h1><PublicEventRows events={events} /></section>}
      {["Tin tức","Ký ức & Phả ký"].includes(section) && <section className="public-section">{openPostId ? <PublicPostArticle postId={openPostId} onBack={() => setOpenPostId("")} /> : <><span className="eyebrow">CHUYỆN DÒNG HỌ</span><h1>{section}</h1><PublicPostList posts={section === "Ký ức & Phả ký" ? posts.filter(p=>p.category==="Phả ký") : posts.filter(p=>p.category!=="Phả ký")} onOpen={setOpenPostId} /></>}</section>}
      {section === "Liên hệ" && <PublicContact templeAddress={templeAddress} />}
      {section === "Yêu cầu gia nhập" && <section className="public-section public-form-section"><span className="eyebrow">KHU VỰC THÀNH VIÊN</span><h1>Yêu cầu gia nhập</h1><p>Ban quản trị sẽ xét duyệt yêu cầu trước khi tài khoản có thể xem phả đồ và dữ liệu nội bộ.</p><SocialRegistration preview={preview}><form onSubmit={(event) => submit(event, onJoin)}>
        <label className="form-label">Họ tên *<input name="name" required minLength="2" maxLength="120" /></label>
        <label className="form-label">Email *<input name="email" type="email" required maxLength="200" /></label>
        <label className="form-label">Tạo mật khẩu *<input name="password" type="password" required minLength="12" autoComplete="new-password" /><small>Tối thiểu 12 ký tự; mật khẩu chỉ dùng cho tài khoản của bạn.</small></label>
        <label className="form-label">Lời nhắn xác minh<textarea name="reason" rows="3" maxLength="1000" placeholder="Chi họ hoặc thông tin giúp Ban quản trị nhận diện mối liên hệ." /></label>
        <button className="button primary" disabled={busy || !onJoin}>{busy ? "Đang gửi…" : "Gửi yêu cầu xét duyệt"}</button>
      </form></SocialRegistration></section>}
      {(section === "Đăng nhập" || section === "Thiết lập quản trị") && <section className="public-section public-form-section"><span className="eyebrow">{isBootstrap ? "BƯỚC KHỞI TẠO" : "KHU VỰC THÀNH VIÊN"}</span><h1>{section}</h1><p>{isBootstrap ? "Tạo tài khoản quản trị đầu tiên. Sau đó, mọi tài khoản thành viên đều cần được duyệt." : "Đăng nhập bằng tài khoản đã được Ban quản trị phê duyệt."}</p>
        {!isBootstrap && <SocialAuthButtons intent="login" preview={preview} />}
        {isBootstrap && !bootstrapEnabled ? <div className="public-form-message error">Máy chủ chưa bật khởi tạo quản trị an toàn. Hãy cấu hình ADMIN_BOOTSTRAP_TOKEN rồi thử lại.</div> : <form onSubmit={(event) => submit(event, (values) => onAuthenticate(isBootstrap ? "bootstrap" : "login", values))}>
          {isBootstrap && <label className="form-label">Họ tên quản trị viên *<input name="name" required minLength="2" maxLength="120" /></label>}
          <label className="form-label">Email hoặc tên đăng nhập *<input name="email" type={isBootstrap ? "email" : "text"} required autoComplete="username" /></label>
          <label className="form-label">Mật khẩu *<input name="password" type={showPassword ? "text" : "password"} required minLength={isBootstrap ? 12 : undefined} autoComplete={isBootstrap ? "new-password" : "current-password"} /><button type="button" className="text-button" aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}</button></label>
          {isBootstrap && bootstrapTokenRequired && <label className="form-label">Mã khởi tạo *<input name="bootstrapToken" type="password" required autoComplete="off" /></label>}
          <button className="button primary" disabled={busy || !onAuthenticate}>{busy ? "Đang xử lý…" : isBootstrap ? "Tạo tài khoản quản trị" : "Đăng nhập"}</button>
        </form>}{!isBootstrap && <button className="text-button" onClick={openJoin}>Chưa có tài khoản? Gửi yêu cầu gia nhập</button>}</section>}
      {loadError && <p className="public-load-error">Không tải được dữ liệu công khai. Thử tải lại trang sau.</p>}
      <footer className="public-footer"><span>Gìn giữ nguồn cội qua từng thế hệ</span>{preview && <button onClick={onBack}>Quay lại khu vực thành viên</button>}</footer>
    </main>
  </div>;
}

function EmptyState({ icon, title, description }) {
  return <div className="empty-state"><span>{icon}</span><h3>{title}</h3><p>{description}</p></div>;
}

createRoot(document.getElementById("root")).render(<ErrorBoundary><DisplayProvider><App /></DisplayProvider></ErrorBoundary>);
