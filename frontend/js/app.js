const API_BASE = window.IRIS_CONFIG && typeof window.IRIS_CONFIG.API_BASE === "string"
  ? window.IRIS_CONFIG.API_BASE.replace(/\/+$/, "")
  : "";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_WALLPAPER_BYTES = 10 * 1024 * 1024;
const APPEARANCE_STORAGE_KEY = "iris-appearance-v1";
const CONTRAST_MODES = ["auto", "light", "dark"];
const CONTRAST_SURFACE_SELECTOR = [
  ".app-shell", ".sidebar", ".topbar", ".main-content", ".page-heading", ".home-section-heading",
  ".sidebar-status", ".hero-card", ".feature-card", ".home-document", ".upload-card",
  ".document-toolbar", ".content-panel", ".ideas-list li", ".insight-group", ".preview-content",
  ".collection-card", ".collection-empty", ".settings-row", ".about-card", ".drop-zone",
  ".file-card", ".version-pill", ".engine-badge", ".chat-widget", ".chat-header", ".chat-form",
  ".appearance-card", ".wallpaper-preset", ".wallpaper-upload", ".select-control select",
  ".button-secondary", ".button-quiet", ".theme-option", ".wallpaper-footer", ".app-footer",
  ".result-tabs", ".section-heading", ".upload-footer", ".toast-notice", ".message.assistant",
  ".history-entry", ".insight-tag", ".upload-illustration", ".nav-count", ".range-control",
  ".select-control",
].join(",");
const CONTRAST_TEXT_SELECTOR = "h1,h2,h3,h4,p,small,strong,em,b,label,a,button,span,svg,i,output,li,pre,code,input,select";
const WALLPAPER_DB_NAME = "iris-document-ai-local";
const WALLPAPER_DB_VERSION = 1;
const WALLPAPER_STORE = "wallpapers";
const CUSTOM_WALLPAPER_KEY = "custom-background";
const RESULT_VIEWS = ["summary", "ideas", "insights", "preview"];
const DEFAULT_APPEARANCE = {
  contrast: "auto",
  wallpaper: "official",
  overlayOpacity: 24,
  blur: 1,
  position: "center center",
  fit: "cover",
  ambient: 50,
};
const WALLPAPER_PRESETS = {
  official: {
    label: "IRIS Official",
    image: `url("${new URL("./assets/iris-official-background.svg", document.baseURI).href}")`,
    dimensions: { width: 1920, height: 1080 },
  },
  "midnight-blue": {
    label: "Midnight Blue",
    image: "radial-gradient(ellipse at 72% 25%, #176B9B 0, transparent 38%), radial-gradient(ellipse at 20% 85%, #263D85 0, transparent 42%), linear-gradient(135deg, #071425, #101C3A 54%, #11132B)",
  },
  "deep-space": {
    label: "Deep Space",
    image: "radial-gradient(ellipse at 70% 20%, #444A8D 0, transparent 31%), radial-gradient(ellipse at 24% 72%, #254B78 0, transparent 37%), linear-gradient(145deg, #070B18, #11172E 58%, #101024)",
  },
  "purple-nebula": {
    label: "Purple Nebula",
    image: "radial-gradient(ellipse at 72% 34%, #8954B4 0, transparent 34%), radial-gradient(ellipse at 18% 82%, #453C9C 0, transparent 44%), linear-gradient(135deg, #100D27, #21153C 58%, #10162D)",
  },
  aurora: {
    label: "Aurora",
    image: "radial-gradient(ellipse at 22% 10%, #398A9A 0, transparent 31%), radial-gradient(ellipse at 75% 40%, #4E65B2 0, transparent 36%), radial-gradient(ellipse at 55% 100%, #427B83 0, transparent 39%), linear-gradient(145deg, #071721, #101B36 55%, #10162D)",
  },
  "dark-gradient": {
    label: "Dark Gradient",
    image: "radial-gradient(ellipse at 82% 18%, #46427D 0, transparent 38%), linear-gradient(145deg, #101321, #171B31 56%, #111525)",
  },
  "light-minimal": {
    label: "Light Minimal",
    image: "radial-gradient(ellipse at 78% 20%, #D6D5F6 0, transparent 38%), radial-gradient(ellipse at 16% 85%, #C8E7F1 0, transparent 42%), linear-gradient(135deg, #E9EEF8, #F8F9FD 58%, #E8EDF8)",
  },
};
const PAGE_TITLES = {
  home: "Inicio",
  analyzer: "Analizador",
  documents: "Mis documentos",
  history: "Conversaciones",
  notifications: "Notificaciones",
  profile: "Mi perfil",
  settings: "Configuración",
  about: "Acerca de IRIS",
};
const state = {
  file: null,
  documentId: null,
  documentInfo: null,
  analysis: null,
  history: [],
  notifications: [],
  activePage: "home",
  activeResult: "summary",
  busy: false,
  chatOpen: false,
  unreadNotifications: 0,
  appearance: { ...DEFAULT_APPEARANCE },
  customWallpaperUrl: null,
  customWallpaperDimensions: null,
  pendingWallpaperFile: null,
  pendingWallpaperUrl: null,
  pendingWallpaperDimensions: null,
  hasCustomWallpaper: false,
  persistenceWarningShown: false,
};
let contrastAnalysisFrame = 0;
let contrastAnalysisVersion = 0;
let contrastAnalysisWarningSource = "";
let wallpaperAnalysisImageCache = { source: "", promise: null };

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const dropZone = $("#drop-zone");
const fileInput = $("#file-input");
const analyzeButton = $("#analyze-button");
const sidebar = $("#sidebar");
const mainContent = $("#main-content");
const sidebarBackdrop = $("#sidebar-backdrop");

function showNotice(message, type = "error", record = true) {
  const notice = $("#notice");
  if (!notice) return;
  notice.textContent = message;
  notice.className = `notice toast-notice ${type}`;
  window.clearTimeout(showNotice.timeout);
  showNotice.timeout = window.setTimeout(() => notice.classList.add("hidden"), 6000);
  if (record) {
    state.notifications.unshift({ message, type, time: new Date() });
    state.notifications = state.notifications.slice(0, 30);
    state.unreadNotifications += 1;
    renderNotificationCount();
    if (state.activePage === "notifications") renderNotifications();
  }
}

function hideNotice() {
  const notice = $("#notice");
  if (!notice) return;
  notice.classList.add("hidden");
  window.clearTimeout(showNotice.timeout);
}

async function request(path, options = {}) {
  if (!API_BASE) {
    throw new Error("La URL de la API no está configurada. Define PRODUCTION_API_BASE en frontend/js/config.js.");
  }
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, options);
  } catch {
    throw new Error(`No se pudo conectar con la API (${API_BASE}). Comprueba la URL y que el backend esté disponible.`);
  }
  if (!response.ok) {
    let message = `La solicitud falló (${response.status}).`;
    try {
      const payload = await response.json();
      const detail = payload.error?.message || payload.detail;
      message = typeof detail === "string" ? detail : detail?.message || message;
    } catch { /* La respuesta no incluía JSON legible. */ }
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function closeSidebar({ restoreFocus = false } = {}) {
  sidebar.classList.remove("open", "collapsed");
  mainContent.classList.remove("expanded", "menu-open");
  sidebarBackdrop.classList.remove("visible");
  sidebarBackdrop.hidden = true;
  $("#menu-toggle").setAttribute("aria-expanded", "false");
  $("#menu-toggle").setAttribute("aria-label", "Abrir menú");
  if (restoreFocus) $("#menu-toggle").focus();
}

function toggleSidebar() {
  const toggle = $("#menu-toggle");
  const expanded = toggle.getAttribute("aria-expanded") === "true";
  if (expanded) {
    closeSidebar({ restoreFocus: true });
    return;
  }
  if (state.chatOpen) setChatOpen(false, false);
  toggle.setAttribute("aria-expanded", "true");
  toggle.setAttribute("aria-label", "Cerrar menú");
  if (window.matchMedia("(max-width: 820px)").matches) {
    sidebar.classList.add("open");
    mainContent.classList.add("menu-open");
    sidebarBackdrop.hidden = false;
    requestAnimationFrame(() => sidebarBackdrop.classList.add("visible"));
    $("[data-page]", sidebar)?.focus();
  } else {
    sidebar.classList.add("collapsed");
    mainContent.classList.add("expanded");
  }
}

function setActiveNavigation(page, result = null) {
  $$(".nav-link").forEach((item) => item.classList.remove("active"));
  const pageLink = $(`.nav-link[data-page="${page}"]`);
  const resultLink = result && $(`.nav-link[data-result="${result}"]`);
  (resultLink || pageLink)?.classList.add("active");
  $$(".result-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.result === state.activeResult));
}

function navigateTo(page, result = null) {
  if (!PAGE_TITLES[page]) return;
  if (state.chatOpen) setChatOpen(false, false);
  state.activePage = page;
  if (result && RESULT_VIEWS.includes(result)) state.activeResult = result;
  $$(".page-view").forEach((view) => view.classList.toggle("hidden", view.id !== `page-${page}`));
  $("#breadcrumb-current").textContent = PAGE_TITLES[page];
  setActiveNavigation(page, page === "analyzer" ? result : null);
  if (page === "documents") renderDocuments();
  if (page === "history") renderConversationHistory();
  if (page === "notifications") {
    state.unreadNotifications = 0;
    renderNotificationCount();
    renderNotifications();
  }
  if (page === "home") renderHomeDocument();
  if (page === "settings") requestAnimationFrame(updateWallpaperPreview);
  closeSidebar();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function navigateToResult(result) {
  if (!RESULT_VIEWS.includes(result)) return;
  state.activeResult = result;
  navigateTo("analyzer", result);
  renderResultView();
  if (!state.analysis && state.documentId) {
    showNotice("Analiza el documento para consultar los resultados.", "error");
  } else if (!state.documentId) {
    showNotice("Añade y analiza un documento para consultar esta sección.", "error");
  }
}

function renderResultView() {
  $$(".result-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.result === state.activeResult));
  RESULT_VIEWS.forEach((view) => {
    $(`#result-${view}`).classList.toggle("hidden", view !== state.activeResult);
  });
  $$(".nav-link[data-result]").forEach((link) => link.classList.toggle("active", link.dataset.result === state.activeResult && state.activePage === "analyzer"));
}

function formatTimestamp(value) {
  return new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" }).format(value);
}

function updateDocumentShell() {
  const active = Boolean(state.documentId);
  $("#documents-count").textContent = active ? "1" : "0";
  $("#chat-context-label").textContent = active
    ? `Documento: ${state.documentInfo.filename}`
    : "Carga un documento para conversar";
  $("#chat-launcher-dot").classList.toggle("hidden", !active);
  $("#question-input").disabled = !active || state.busy;
  $("#send-button").disabled = !active || state.busy;
  if (active) {
    $("#document-name").textContent = state.documentInfo.filename;
    $("#document-kind").textContent = `${state.documentInfo.extension} · ${state.documentInfo.details}`;
    $("#document-status").innerHTML = state.analysis
      ? "<i></i> Análisis listo"
      : "<i></i> Análisis pendiente";
    $("#clear-button").disabled = state.busy;
    $("#document-workspace").classList.remove("hidden");
    $("#upload-card").classList.add("hidden");
    $("#reanalyze-button").innerHTML = state.analysis
      ? "<span>↻</span> Reanalizar"
      : '<span class="button-spark">✦</span> Analizar documento';
  } else {
    $("#document-workspace").classList.add("hidden");
    $("#upload-card").classList.remove("hidden");
  }
  renderHomeDocument();
}

function resetChat() {
  state.history = [];
  $("#chat-messages").replaceChildren();
  const welcome = document.createElement("div");
  welcome.className = "chat-welcome";
  welcome.innerHTML = '<div class="iris-avatar large"><span>✦</span><i></i></div><strong>Hola, soy IRIS.</strong><p>Pregúntame sobre el documento que estás analizando. Mis respuestas se basan en su contenido.</p>';
  $("#chat-messages").append(welcome);
  updateDocumentShell();
  renderConversationHistory();
}

function selectFile(file) {
  if (state.busy) return;
  hideNotice();
  const extension = file.name.split(".").pop().toLowerCase();
  if (!["pdf", "txt"].includes(extension)) {
    showNotice("Formato no permitido. Selecciona un archivo PDF o TXT.");
    return;
  }
  if (!file.size) {
    showNotice("El archivo está vacío. Selecciona un documento con contenido.");
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    showNotice("El archivo supera el límite de 10 MB.");
    return;
  }
  if (state.documentId) {
    request(`/documents/${state.documentId}`, { method: "DELETE" }).catch((error) => {
      showNotice(`No se pudo liberar el documento anterior: ${error.message}`);
    });
  }
  state.file = file;
  state.documentId = null;
  state.documentInfo = null;
  state.analysis = null;
  state.activeResult = "summary";
  $("#file-name").textContent = file.name;
  $("#file-details").textContent = `${extension.toUpperCase()} · ${formatBytes(file.size)}`;
  $("#file-type-icon").textContent = extension.toUpperCase();
  $("#file-type-icon").style.background = extension === "pdf" ? "#462b37" : "#27334b";
  $("#file-type-icon").style.color = extension === "pdf" ? "#ff9daa" : "#9eb8ff";
  $("#file-card").classList.remove("hidden");
  dropZone.classList.add("hidden");
  $("#upload-step").textContent = "Archivo seleccionado";
  analyzeButton.disabled = false;
  analyzeButton.innerHTML = '<span class="button-spark">✦</span> Analizar documento <span class="button-arrow">→</span>';
  $("#document-workspace").classList.add("hidden");
  resetChat();
  renderResultView();
}

function renderList(element, values, emptyMessage) {
  element.replaceChildren();
  if (!Array.isArray(values) || !values.length) {
    const empty = document.createElement("li");
    empty.className = "ideas-empty";
    empty.textContent = emptyMessage;
    element.append(empty);
    return;
  }
  for (const value of values) {
    const item = document.createElement("li");
    item.textContent = value;
    element.append(item);
  }
}

function renderAnalysis(data) {
  state.analysis = data;
  $("#summary-content").textContent = data.summary;
  $("#summary-content").classList.remove("empty-content");
  renderList($("#ideas-list"), data.key_ideas, "No se identificaron ideas principales en el documento.");
  const conclusions = Array.isArray(data.conclusions) ? data.conclusions : [];
  $("#conclusions-wrap").classList.toggle("hidden", !conclusions.length);
  renderList($("#conclusions-list"), conclusions, "No se identificaron conclusiones.");
  const categories = [
    ["Palabras clave", data.keywords],
    ["Personas y organizaciones", data.entities],
    ["Fechas", data.dates],
    ["Cifras y datos", data.facts],
    ["Conceptos importantes", data.concepts],
  ];
  const container = $("#insights-content");
  container.replaceChildren();
  for (const [label, items] of categories) {
    const group = document.createElement("article");
    group.className = "insight-group";
    const heading = document.createElement("h4");
    heading.textContent = label;
    const tags = document.createElement("div");
    tags.className = "insight-tags";
    if (Array.isArray(items) && items.length) {
      for (const value of items) {
        const tag = document.createElement("span");
        tag.className = "insight-tag";
        tag.textContent = value;
        tags.append(tag);
      }
    } else {
      const empty = document.createElement("span");
      empty.className = "insight-empty";
      empty.textContent = "No identificado";
      tags.append(empty);
    }
    group.append(heading, tags);
    container.append(group);
  }
  $("#document-status").innerHTML = "<i></i> Análisis listo";
  $("#reanalyze-button").innerHTML = "<span>↻</span> Reanalizar";
  updateDocumentShell();
}

function renderAnalysisPending() {
  $("#summary-content").textContent = "IRIS mostrará aquí el resumen cuando termine el análisis.";
  $("#summary-content").classList.add("empty-content");
  $("#conclusions-wrap").classList.add("hidden");
  renderList($("#ideas-list"), [], "Las ideas aparecerán cuando termine el análisis.");
  const categories = [
    "Palabras clave",
    "Personas y organizaciones",
    "Fechas",
    "Cifras y datos",
    "Conceptos importantes",
  ];
  const container = $("#insights-content");
  container.replaceChildren();
  for (const label of categories) {
    const group = document.createElement("article");
    group.className = "insight-group";
    const heading = document.createElement("h4");
    heading.textContent = label;
    const empty = document.createElement("span");
    empty.className = "insight-empty";
    empty.textContent = "Pendiente de análisis";
    const tags = document.createElement("div");
    tags.className = "insight-tags";
    tags.append(empty);
    group.append(heading, tags);
    container.append(group);
  }
}

async function analyzeDocument() {
  if (!state.file || state.busy || state.analysis) return;
  state.busy = true;
  hideNotice();
  updateDocumentShell();
  if (state.documentId) renderAnalysisPending();
  analyzeButton.disabled = true;
  analyzeButton.innerHTML = '<span class="spinner"></span> Preparando análisis...';
  $("#reanalyze-button").disabled = true;
  try {
    if (!state.documentId) {
      $("#upload-step").textContent = "Extrayendo texto";
      $("#file-state").innerHTML = '<i class="loading-dot"></i> Subiendo documento';
      const formData = new FormData();
      formData.append("file", state.file);
      const uploaded = await request("/documents/upload", { method: "POST", body: formData });
      state.documentId = uploaded.document_id;
      state.documentInfo = {
        filename: uploaded.filename,
        extension: uploaded.filename.split(".").pop().toUpperCase(),
        details: uploaded.page_count ? `${uploaded.page_count} páginas` : `${uploaded.character_count.toLocaleString("es")} caracteres`,
        size: uploaded.size_bytes,
      };
      $("#preview-content").textContent = uploaded.preview;
      $("#preview-caption").textContent = uploaded.filename;
      $("#preview-pages").textContent = state.documentInfo.details;
      $("#preview-truncated").classList.toggle("hidden", !uploaded.preview_truncated);
      $("#file-state").innerHTML = "<i></i> Texto extraído";
      $("#upload-step").textContent = "Texto extraído";
      renderAnalysisPending();
      updateDocumentShell();
      resetChat();
      showNotice("Documento cargado. IRIS ya puede responder preguntas sobre su contenido.", "success");
    }
    state.busy = true;
    $("#upload-step").textContent = "Analizando con IA";
    $("#document-status").innerHTML = '<i class="loading-dot"></i> Analizando';
    analyzeButton.innerHTML = '<span class="spinner"></span> Analizando documento...';
    $("#reanalyze-button").innerHTML = '<span class="spinner"></span> Analizando...';
    const result = await request(`/documents/${state.documentId}/analyze`, { method: "POST" });
    renderAnalysis(result.analysis);
    $("#upload-step").textContent = "Análisis completado";
    $("#file-state").innerHTML = "<i></i> Análisis completado";
    navigateTo("analyzer", state.activeResult);
    renderResultView();
    showNotice("Análisis completado. Explora las vistas sin volver a procesar el documento.", "success");
  } catch (error) {
    $("#upload-step").textContent = "No se pudo completar";
    if ($("#file-state")) $("#file-state").innerHTML = '<i class="error-dot"></i> Revisa el archivo';
    if (state.documentId) {
      $("#document-status").textContent = "Pendiente de análisis";
      renderAnalysisPending();
    }
    showNotice(error.message);
  } finally {
    state.busy = false;
    analyzeButton.disabled = !state.file || Boolean(state.analysis);
    analyzeButton.innerHTML = state.analysis
      ? '<span class="button-spark">✦</span> Análisis completado'
      : '<span class="button-spark">✦</span> Reintentar análisis <span class="button-arrow">→</span>';
    $("#reanalyze-button").disabled = !state.documentId;
    if (state.documentId) $("#reanalyze-button").innerHTML = state.analysis
      ? "<span>↻</span> Reanalizar"
      : '<span class="button-spark">✦</span> Analizar documento';
    updateDocumentShell();
  }
}

async function clearDocument() {
  if (state.busy) {
    showNotice("Espera a que termine el procesamiento antes de quitar el documento.");
    return;
  }
  if (state.documentId) {
    try {
      await request(`/documents/${state.documentId}`, { method: "DELETE" });
    } catch (error) {
      showNotice(`No se pudo quitar el documento: ${error.message}`);
      return;
    }
  }
  state.file = null;
  state.documentId = null;
  state.documentInfo = null;
  state.analysis = null;
  state.activeResult = "summary";
  fileInput.value = "";
  analyzeButton.disabled = true;
  analyzeButton.innerHTML = '<span class="button-spark">✦</span> Analizar documento <span class="button-arrow">→</span>';
  $("#file-card").classList.add("hidden");
  dropZone.classList.remove("hidden");
  $("#upload-step").textContent = "Esperando archivo";
  $("#preview-content").textContent = "Carga un documento para consultar el texto extraído.";
  $("#preview-caption").textContent = "Contenido extraído del archivo";
  $("#preview-pages").textContent = "";
  $("#preview-truncated").classList.add("hidden");
  $("#summary-content").textContent = "Analiza el documento para generar un resumen.";
  $("#summary-content").classList.add("empty-content");
  $("#ideas-list").replaceChildren();
  $("#insights-content").replaceChildren();
  $("#conclusions-wrap").classList.add("hidden");
  resetChat();
  updateDocumentShell();
  renderResultView();
  if (state.activePage === "documents") renderDocuments();
  showNotice("Documento y conversación de esta sesión eliminados.", "success");
}

function toggleChat(force = null) {
  setChatOpen(force === null ? !state.chatOpen : force, true);
}

function setChatOpen(open, restoreFocus = true) {
  state.chatOpen = open;
  $("#chat-widget").classList.toggle("open", state.chatOpen);
  $("#chat-widget").setAttribute("aria-hidden", String(!state.chatOpen));
  $("#chat-launcher").setAttribute("aria-expanded", String(state.chatOpen));
  $("#chat-launcher").setAttribute("aria-label", state.chatOpen ? "Cerrar chat con IRIS" : "Abrir chat contextual con IRIS");
  if (state.chatOpen) {
    $("#question-input").focus();
    $("#chat-messages").scrollTop = $("#chat-messages").scrollHeight;
  } else if (restoreFocus) {
    $("#chat-launcher").focus();
  }
}

function appendMessage(role, text, { pending = false, store = false } = {}) {
  const messages = $("#chat-messages");
  messages.querySelector(".chat-welcome")?.remove();
  const bubble = document.createElement("div");
  bubble.className = `message ${role}${pending ? " pending" : ""}`;
  bubble.textContent = text;
  if (pending) {
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-label", "IRIS está generando una respuesta");
    bubble.prepend(spinner);
  }
  messages.append(bubble);
  messages.scrollTop = messages.scrollHeight;
  if (store) {
    state.history.push({ role, content: text });
    state.history = state.history.slice(-12);
  }
  return bubble;
}

async function sendQuestion(event) {
  event.preventDefault();
  const input = $("#question-input");
  const question = input.value.trim();
  if (!question || !state.documentId || state.busy) return;
  state.busy = true;
  updateDocumentShell();
  input.value = "";
  appendMessage("user", question, { store: true });
  const pending = appendMessage("assistant", "IRIS está buscando en el documento...", { pending: true });
  $("#send-button").disabled = true;
  try {
    const result = await request(`/documents/${state.documentId}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, history: state.history.slice(0, -1) }),
    });
    pending.replaceChildren(document.createTextNode(result.answer));
    pending.classList.remove("pending");
    state.history.push({ role: "assistant", content: result.answer });
    state.history = state.history.slice(-12);
  } catch (error) {
    pending.replaceChildren(document.createTextNode(error.message));
    pending.classList.remove("pending");
    showNotice(error.message);
  } finally {
    state.busy = false;
    updateDocumentShell();
    $("#question-input").focus();
    renderConversationHistory();
  }
}

function renderHomeDocument() {
  const container = $("#home-active-document");
  if (!container) return;
  container.classList.toggle("hidden", !state.documentId);
  if (!state.documentId) return;
  container.replaceChildren();
  const identity = document.createElement("div");
  identity.className = "document-identity";
  identity.innerHTML = '<span class="document-mark">▤</span>';
  const details = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = state.documentInfo.filename;
  const status = document.createElement("small");
  status.textContent = state.analysis ? "Análisis listo · disponible en esta sesión" : "Documento cargado · análisis pendiente";
  details.append(name, status);
  identity.append(details);
  const action = document.createElement("button");
  action.type = "button";
  action.className = "button button-secondary";
  action.dataset.page = "analyzer";
  action.textContent = "Abrir documento →";
  container.append(identity, action);
}

function renderDocuments() {
  const container = $("#documents-list");
  container.replaceChildren();
  if (!state.documentId) {
    const empty = document.createElement("div");
    empty.className = "collection-empty";
    empty.innerHTML = '<span class="empty-orb">▤</span><strong>Aún no hay documentos</strong><p>Los documentos se mantienen temporalmente en memoria. Añade uno para empezar a analizarlo.</p>';
    const action = document.createElement("button");
    action.type = "button";
    action.className = "button button-primary";
    action.dataset.page = "analyzer";
    action.textContent = "Añadir documento";
    empty.append(action);
    container.append(empty);
    return;
  }
  const item = document.createElement("article");
  item.className = "collection-card";
  item.innerHTML = '<span class="document-mark">▤</span>';
  const details = document.createElement("div");
  details.className = "collection-details";
  const name = document.createElement("strong");
  name.textContent = state.documentInfo.filename;
  const meta = document.createElement("small");
  meta.textContent = `${state.documentInfo.extension} · ${state.documentInfo.details} · ${state.analysis ? "Análisis listo" : "Análisis pendiente"}`;
  details.append(name, meta);
  const open = document.createElement("button");
  open.type = "button";
  open.className = "button button-secondary";
  open.dataset.page = "analyzer";
  open.textContent = "Abrir";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button-quiet";
  remove.dataset.action = "clear-document";
  remove.textContent = "Quitar";
  item.append(details, open, remove);
  container.append(item);
}

function renderConversationHistory() {
  const container = $("#history-content");
  if (!container) return;
  container.replaceChildren();
  if (!state.history.length) {
    const empty = document.createElement("div");
    empty.className = "collection-empty";
    empty.innerHTML = '<span class="empty-orb">⌁</span><strong>Sin mensajes todavía</strong><p>Abre el chat contextual de IRIS para conversar sobre el documento activo.</p>';
    const action = document.createElement("button");
    action.type = "button";
    action.className = "button button-primary";
    action.dataset.chatOpen = "";
    action.textContent = "Abrir chat IRIS";
    empty.append(action);
    container.append(empty);
    return;
  }
  state.history.forEach((message) => {
    const entry = document.createElement("article");
    entry.className = `history-entry ${message.role}`;
    const label = document.createElement("small");
    label.textContent = message.role === "user" ? "TÚ" : "IRIS";
    const content = document.createElement("div");
    content.textContent = message.content;
    entry.append(label, content);
    container.append(entry);
  });
}

function renderNotificationCount() {
  const count = $("#notification-count");
  count.textContent = String(state.unreadNotifications);
  count.classList.toggle("hidden", state.unreadNotifications === 0);
}

function renderNotifications() {
  const container = $("#notifications-list");
  if (!container) return;
  container.replaceChildren();
  if (!state.notifications.length) {
    const empty = document.createElement("div");
    empty.className = "collection-empty";
    empty.innerHTML = '<span class="empty-orb">♧</span><strong>Todo al día</strong><p>Los avisos de carga, análisis y errores aparecerán aquí durante la sesión.</p>';
    container.append(empty);
    return;
  }
  state.notifications.forEach((notice) => {
    const item = document.createElement("article");
    item.className = "collection-card";
    const icon = document.createElement("span");
    icon.className = `feature-icon ${notice.type === "error" ? "violet" : "teal"}`;
    icon.textContent = notice.type === "error" ? "!" : "✓";
    const details = document.createElement("div");
    details.className = "collection-details";
    const message = document.createElement("strong");
    message.textContent = notice.message;
    const time = document.createElement("small");
    time.textContent = `${notice.type === "error" ? "Aviso" : "Actualización"} · ${formatTimestamp(notice.time)}`;
    details.append(message, time);
    item.append(icon, details);
    container.append(item);
  });
}

function saveAppearancePreferences() {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(state.appearance));
    localStorage.setItem("iris-theme", state.appearance.contrast === "light" ? "light" : "dark");
  } catch {
    if (!state.persistenceWarningShown) {
      state.persistenceWarningShown = true;
      showNotice("No se pudieron guardar las preferencias. Se mantendrán hasta cerrar esta pestaña.", "error");
    }
  }
}

function openWallpaperDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB no está disponible en este navegador."));
      return;
    }
    const request = window.indexedDB.open(WALLPAPER_DB_NAME, WALLPAPER_DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(WALLPAPER_STORE)) database.createObjectStore(WALLPAPER_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("No se pudo abrir el almacenamiento local de imágenes."));
    request.onblocked = () => reject(new Error("El almacenamiento local de imágenes está bloqueado."));
  });
}

async function getStoredWallpaper() {
  const database = await openWallpaperDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(WALLPAPER_STORE, "readonly");
    const request = transaction.objectStore(WALLPAPER_STORE).get(CUSTOM_WALLPAPER_KEY);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(new Error("No se pudo recuperar la imagen personalizada."));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      reject(new Error("Falló la lectura de la imagen personalizada."));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error("Se canceló la lectura de la imagen personalizada."));
    };
  });
}

async function storeWallpaper(blob) {
  const database = await openWallpaperDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(WALLPAPER_STORE, "readwrite");
    transaction.objectStore(WALLPAPER_STORE).put(blob, CUSTOM_WALLPAPER_KEY);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error("No se pudo guardar la imagen en el dispositivo."));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error("Se canceló el guardado de la imagen."));
    };
  });
}

async function deleteStoredWallpaper() {
  const database = await openWallpaperDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(WALLPAPER_STORE, "readwrite");
    transaction.objectStore(WALLPAPER_STORE).delete(CUSTOM_WALLPAPER_KEY);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error("No se pudo eliminar la imagen guardada."));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error("Se canceló la eliminación de la imagen."));
    };
  });
}

async function validateWallpaperImage(blob) {
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!(blob instanceof Blob) || !allowedTypes.includes(blob.type) || blob.size === 0 || blob.size > MAX_WALLPAPER_BYTES) {
    throw new Error("La imagen debe ser JPG, PNG o WEBP y no superar los 10 MB.");
  }
  if (typeof createImageBitmap !== "function") {
    throw new Error("Este navegador no permite validar la imagen seleccionada.");
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 50000000) {
      throw new Error("La imagen tiene dimensiones inválidas o demasiado grandes.");
    }
    return { width: bitmap.width, height: bitmap.height };
  } catch (error) {
    if (error instanceof Error && error.message.includes("dimensiones")) throw error;
    throw new Error("No se pudo leer la imagen. Selecciona un archivo de imagen válido.");
  } finally {
    if (bitmap) bitmap.close();
  }
}

function selectedWallpaperImage() {
  if (state.appearance.wallpaper === "custom" && state.customWallpaperUrl) {
    return `url("${state.customWallpaperUrl}")`;
  }
  return WALLPAPER_PRESETS[state.appearance.wallpaper]?.image || WALLPAPER_PRESETS.official.image;
}

function selectedWallpaperDimensions() {
  if (state.appearance.wallpaper === "custom") return state.customWallpaperDimensions;
  return WALLPAPER_PRESETS[state.appearance.wallpaper]?.dimensions || null;
}

function resolveWallpaperFit(dimensions, containerWidth, containerHeight) {
  if (state.appearance.fit === "contain") return "contain";
  if (!dimensions || !containerWidth || !containerHeight) return state.appearance.fit;
  const imageRatio = dimensions.width / dimensions.height;
  const containerRatio = containerWidth / containerHeight;
  const ratioDifference = Math.max(imageRatio / containerRatio, containerRatio / imageRatio);
  const portraitImageOnWideViewport = imageRatio <= 1 && containerRatio >= 1.25 && ratioDifference >= 1.45;
  return portraitImageOnWideViewport ? "contain" : "cover";
}

function wallpaperDeviceForWidth(width) {
  if (width <= 600) return "mobile";
  if (width <= 1024) return "tablet";
  return "desktop";
}

function resolveWallpaperPosition(position, device) {
  const focalPoint = {
    "center center": [50, 50],
    "top center": [50, 0],
    "bottom center": [50, 100],
    "center left": [0, 50],
    "center right": [100, 50],
  }[position] || [50, 50];
  const edgeInset = device === "mobile" ? 18 : device === "tablet" ? 8 : 0;
  const x = Math.max(edgeInset, Math.min(100 - edgeInset, focalPoint[0]));
  const y = Math.max(edgeInset, Math.min(100 - edgeInset, focalPoint[1]));
  return `${x}% ${y}%`;
}

function updateWallpaperPreview() {
  const previewArt = $("#wallpaper-preview-art");
  if (!previewArt) return;
  const preview = previewArt.parentElement;
  const pending = Boolean(state.pendingWallpaperUrl);
  const image = pending
    ? `url("${state.pendingWallpaperUrl}")`
    : selectedWallpaperImage();
  const dimensions = pending ? state.pendingWallpaperDimensions : selectedWallpaperDimensions();
  preview.style.setProperty("--wallpaper-preview-image", image);
  preview.style.setProperty("--wallpaper-preview-position", state.appearance.position);
  previewArt.style.backgroundImage = image;
  previewArt.style.backgroundPosition = state.appearance.position;
  previewArt.style.backgroundSize = resolveWallpaperFit(dimensions, previewArt.clientWidth || 320, previewArt.clientHeight || 180);
  previewArt.style.filter = `blur(${state.appearance.blur}px)`;
  $("#wallpaper-preview-shade").style.opacity = String(state.appearance.overlayOpacity / 100);
  $("#wallpaper-preview-ambient").style.opacity = String(state.appearance.ambient / 100);
  $("#wallpaper-preview-label").textContent = pending
    ? "Vista previa · sin aplicar"
    : state.appearance.wallpaper === "custom"
      ? "Mi imagen"
      : WALLPAPER_PRESETS[state.appearance.wallpaper]?.label || WALLPAPER_PRESETS.official.label;
}

function applyWallpaper(persist = true) {
  const background = $("#app-background");
  if (state.appearance.wallpaper === "custom" && !state.customWallpaperUrl) state.appearance.wallpaper = "official";
  const viewportHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const viewportWidth = background.clientWidth || window.innerWidth;
  const device = wallpaperDeviceForWidth(viewportWidth);
  const effectiveFit = resolveWallpaperFit(
    selectedWallpaperDimensions(),
    viewportWidth,
    background.clientHeight || viewportHeight,
  );
  background.dataset.preset = state.appearance.wallpaper;
  background.dataset.device = device;
  background.dataset.effectiveFit = effectiveFit;
  background.style.setProperty("--wallpaper-image", selectedWallpaperImage());
  background.style.setProperty("--wallpaper-position", state.appearance.position);
  background.style.setProperty("--wallpaper-fit", state.appearance.fit);
  background.style.setProperty("--wallpaper-effective-fit", effectiveFit);
  ["desktop", "tablet", "mobile"].forEach((targetDevice) => {
    background.style.setProperty(
      `--wallpaper-position-${targetDevice}`,
      resolveWallpaperPosition(state.appearance.position, targetDevice),
    );
  });
  background.style.setProperty("--wallpaper-blur", `${state.appearance.blur}px`);
  $("#wallpaper-overlay").style.opacity = String(state.appearance.overlayOpacity / 100);
  $("#wallpaper-ambient").style.opacity = String(state.appearance.ambient / 100);

  $$(".wallpaper-preset").forEach((button) => {
    const active = button.dataset.wallpaper === state.appearance.wallpaper;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#custom-wallpaper-preset").classList.toggle("hidden", !state.hasCustomWallpaper);
  $("#remove-custom-wallpaper").classList.toggle("hidden", !state.hasCustomWallpaper);
  $("#overlay-opacity").value = String(state.appearance.overlayOpacity);
  $("#overlay-value").value = `${state.appearance.overlayOpacity}%`;
  $("#overlay-value").textContent = `${state.appearance.overlayOpacity}%`;
  $("#background-blur").value = String(state.appearance.blur);
  $("#blur-value").value = `${state.appearance.blur} px`;
  $("#blur-value").textContent = `${state.appearance.blur} px`;
  $("#ambient-light").value = String(state.appearance.ambient);
  $("#ambient-value").value = `${state.appearance.ambient}%`;
  $("#ambient-value").textContent = `${state.appearance.ambient}%`;
  $("#background-position").value = state.appearance.position;
  $("#background-fit").value = state.appearance.fit;
  updateWallpaperPreview();
  if (state.appearance.contrast === "auto" && appearanceInitialized) scheduleContrastAnalysis();
  if (persist) saveAppearancePreferences();
}

function loadWallpaperAnalysisImage(source, width, height) {
  const imageMatch = source.match(/^url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]*))\s*\)$/);
  const imageSource = imageMatch ? imageMatch[1] || imageMatch[2] || imageMatch[3].trim() : "";
  const cacheKey = imageSource || `gradient:${source}:${width}x${height}`;
  if (wallpaperAnalysisImageCache.source === cacheKey && wallpaperAnalysisImageCache.promise) {
    return wallpaperAnalysisImageCache.promise;
  }

  let imageUrl = imageSource;
  if (!imageUrl) {
    const escapedBackground = source
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;background-image:${escapedBackground};background-size:cover;background-position:center;background-repeat:no-repeat"></div></foreignObject></svg>`;
    imageUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("No se pudo cargar la imagen del wallpaper para analizar su contraste."));
    image.src = imageUrl;
  });
  wallpaperAnalysisImageCache = { source: cacheKey, promise };
  promise.catch(() => {
    if (wallpaperAnalysisImageCache.source === cacheKey) wallpaperAnalysisImageCache = { source: "", promise: null };
  });
  return promise;
}

function wallpaperPositionPercent(value) {
  if (value === "left" || value === "top") return 0;
  if (value === "right" || value === "bottom") return 100;
  const percentage = Number.parseFloat(value);
  return Number.isFinite(percentage) ? percentage : 50;
}

function drawWallpaperImage(context, image, width, height, fit, positionX, positionY) {
  const scale = fit === "contain"
    ? Math.min(width / image.naturalWidth, height / image.naturalHeight)
    : Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  const x = (width - drawWidth) * positionX / 100;
  const y = (height - drawHeight) * positionY / 100;
  context.drawImage(image, x, y, drawWidth, drawHeight);
}

async function createWallpaperAnalysisPixels() {
  const background = $("#app-background");
  const viewportWidth = background.clientWidth || window.innerWidth;
  const viewportHeight = background.clientHeight || window.innerHeight;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(96, Math.min(360, Math.round(viewportWidth)));
  canvas.height = Math.max(96, Math.round(viewportHeight * canvas.width / viewportWidth));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas no está disponible para analizar el wallpaper.");

  const backgroundStyle = getComputedStyle(background, "::before");
  const position = backgroundStyle.backgroundPosition.split(/\s+/);
  const positionX = wallpaperPositionPercent(position[0]);
  const positionY = wallpaperPositionPercent(position[1] || position[0]);
  const image = await loadWallpaperAnalysisImage(selectedWallpaperImage(), canvas.width, canvas.height);

  context.fillStyle = "#0a1020";
  context.fillRect(0, 0, canvas.width, canvas.height);
  drawWallpaperImage(context, image, canvas.width, canvas.height, "cover", positionX, positionY);
  drawWallpaperImage(
    context,
    image,
    canvas.width,
    canvas.height,
    backgroundStyle.backgroundSize === "contain" ? "contain" : "cover",
    positionX,
    positionY,
  );
  const overlayOpacity = state.appearance.overlayOpacity / 100;
  if (overlayOpacity > 0) {
    const overlay = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    overlay.addColorStop(0, "#070d1d");
    overlay.addColorStop(0.53, "#11132b");
    overlay.addColorStop(1, "#100c20");
    context.globalAlpha = overlayOpacity;
    context.fillStyle = overlay;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalAlpha = 1;
  }
  return {
    width: canvas.width,
    height: canvas.height,
    viewportWidth,
    viewportHeight,
    pixels: context.getImageData(0, 0, canvas.width, canvas.height).data,
  };
}

function relativeLuminance(red, green, blue) {
  const linearize = (value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
}

function sampleWallpaperLuminance(pixels, canvasWidth, canvasHeight, x, y) {
  const centerX = Math.max(0, Math.min(canvasWidth - 1, Math.round(x)));
  const centerY = Math.max(0, Math.min(canvasHeight - 1, Math.round(y)));
  const luminances = [];
  for (let offsetY = -2; offsetY <= 2; offsetY += 2) {
    for (let offsetX = -2; offsetX <= 2; offsetX += 2) {
      const sampleX = Math.max(0, Math.min(canvasWidth - 1, centerX + offsetX));
      const sampleY = Math.max(0, Math.min(canvasHeight - 1, centerY + offsetY));
      const index = (sampleY * canvasWidth + sampleX) * 4;
      luminances.push(relativeLuminance(pixels[index], pixels[index + 1], pixels[index + 2]));
    }
  }
  return luminances.reduce((total, value) => total + value, 0) / luminances.length;
}

function measureElementContrast(element, analysis) {
  const rect = element.getBoundingClientRect();
  const left = Math.max(0, rect.left);
  const right = Math.min(analysis.viewportWidth, rect.right);
  const top = Math.max(0, rect.top);
  const bottom = Math.min(analysis.viewportHeight, rect.bottom);
  if (right <= left || bottom <= top) return null;

  const values = [];
  [0.2, 0.5, 0.8].forEach((xRatio) => {
    [0.2, 0.5, 0.8].forEach((yRatio) => {
      const x = (left + (right - left) * xRatio) * analysis.width / analysis.viewportWidth;
      const y = (top + (bottom - top) * yRatio) * analysis.height / analysis.viewportHeight;
      values.push(sampleWallpaperLuminance(analysis.pixels, analysis.width, analysis.height, x, y));
    });
  });
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] >= 0.22 ? "light" : "dark";
}

function setElementContrast(element, mode) {
  if (element.dataset.irisContrast !== mode) element.dataset.irisContrast = mode;
}

function applySafeContrastFallback(source) {
  document.body.dataset.irisContrast = "dark";
  document.body.style.colorScheme = "dark";
  document.querySelectorAll(CONTRAST_SURFACE_SELECTOR).forEach((element) => setElementContrast(element, "dark"));
  document.querySelectorAll(CONTRAST_TEXT_SELECTOR).forEach((element) => setElementContrast(element, "dark"));
  if (contrastAnalysisWarningSource !== source) {
    contrastAnalysisWarningSource = source;
    showNotice("No se pudo analizar el wallpaper; se aplicó contraste oscuro como alternativa segura.", "error", false);
  }
}

async function analyzeWallpaperContrast(version) {
  if (state.appearance.contrast !== "auto" || version !== contrastAnalysisVersion) return;
  const source = selectedWallpaperImage();
  try {
    const analysis = await createWallpaperAnalysisPixels();
    if (version !== contrastAnalysisVersion || state.appearance.contrast !== "auto") return;
    const viewport = {
      left: 0,
      top: 0,
      right: analysis.viewportWidth,
      bottom: analysis.viewportHeight,
      width: analysis.viewportWidth,
      height: analysis.viewportHeight,
    };
    const bodyMode = measureElementContrast({ getBoundingClientRect: () => viewport }, analysis) || "dark";
    document.body.dataset.irisContrast = bodyMode;
    document.body.style.colorScheme = bodyMode;
    document.querySelectorAll(CONTRAST_SURFACE_SELECTOR).forEach((element) => {
      if (!element.getClientRects().length) return;
      const mode = measureElementContrast(element, analysis);
      if (mode) setElementContrast(element, mode);
    });
    document.querySelectorAll(CONTRAST_TEXT_SELECTOR).forEach((element) => {
      if (!element.getClientRects().length || element.closest(".button-primary,.chat-launcher,.profile-avatar,.message.user")) return;
      const mode = measureElementContrast(element, analysis);
      if (mode) setElementContrast(element, mode);
    });
    contrastAnalysisWarningSource = "";
  } catch {
    if (version === contrastAnalysisVersion && state.appearance.contrast === "auto") {
      applySafeContrastFallback(source);
    }
  }
}

function scheduleContrastAnalysis() {
  if (!appearanceInitialized || state.appearance.contrast !== "auto") return;
  const version = ++contrastAnalysisVersion;
  if (contrastAnalysisFrame) cancelAnimationFrame(contrastAnalysisFrame);
  contrastAnalysisFrame = requestAnimationFrame(() => {
    contrastAnalysisFrame = 0;
    analyzeWallpaperContrast(version);
  });
}

function applyContrast(mode, persist = true) {
  const selected = CONTRAST_MODES.includes(mode) ? mode : "auto";
  state.appearance.contrast = selected;
  document.body.dataset.contrastMode = selected;
  document.body.classList.remove("light");

  if (selected === "auto") {
    document.body.dataset.irisContrast = "dark";
    document.body.style.colorScheme = "dark";
    scheduleContrastAnalysis();
  } else {
    contrastAnalysisVersion += 1;
    if (contrastAnalysisFrame) cancelAnimationFrame(contrastAnalysisFrame);
    contrastAnalysisFrame = 0;
    document.body.dataset.irisContrast = selected;
    document.body.style.colorScheme = selected;
    document.querySelectorAll("[data-iris-contrast]").forEach((element) => {
      if (element !== document.body) element.removeAttribute("data-iris-contrast");
    });
  }

  $$(".theme-option").forEach((button) => {
    const active = button.dataset.contrast === selected;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const modeNames = { auto: "automático", light: "claro", dark: "oscuro" };
  const modeActions = {
    auto: "analiza el wallpaper",
    light: "fuerza textos oscuros",
    dark: "fuerza textos claros",
  };
  const toggle = $("#top-theme-toggle");
  toggle.dataset.contrastMode = selected;
  toggle.dataset.stateMark = { auto: "A", light: "C", dark: "O" }[selected];
  toggle.setAttribute("aria-label", `Contraste ${modeNames[selected]}: ${modeActions[selected]}. Cambiar modo de contraste.`);
  toggle.title = `Contraste ${modeNames[selected]}`;
  toggle.classList.remove("contrast-changing");
  void toggle.offsetWidth;
  toggle.classList.add("contrast-changing");
  if (persist) saveAppearancePreferences();
}

function clampNumber(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, number)) : fallback;
}

async function initializeAppearance() {
  let saved = {};
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch {
    showNotice("No se pudieron leer las preferencias guardadas; se usarán los valores predeterminados.", "error");
  }
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) saved = {};
  let legacyTheme = null;
  try {
    legacyTheme = localStorage.getItem("iris-theme");
  } catch { /* La preferencia nueva conserva su valor predeterminado. */ }
  const positionOptions = ["center center", "top center", "bottom center", "center left", "center right"];
  state.appearance = {
    contrast: CONTRAST_MODES.includes(saved.contrast)
      ? saved.contrast
      : saved.theme === "light" || saved.theme === "dark"
        ? saved.theme
        : legacyTheme === "light" || legacyTheme === "dark"
          ? legacyTheme
          : DEFAULT_APPEARANCE.contrast,
    wallpaper: Object.prototype.hasOwnProperty.call(WALLPAPER_PRESETS, saved.wallpaper) || saved.wallpaper === "custom"
      ? saved.wallpaper
      : "official",
    overlayOpacity: clampNumber(saved.overlayOpacity, 0, 70, DEFAULT_APPEARANCE.overlayOpacity),
    blur: clampNumber(saved.blur, 0, 12, DEFAULT_APPEARANCE.blur),
    position: positionOptions.includes(saved.position) ? saved.position : DEFAULT_APPEARANCE.position,
    fit: saved.fit === "contain" ? "contain" : "cover",
    ambient: clampNumber(saved.ambient, 0, 100, DEFAULT_APPEARANCE.ambient),
  };

  try {
    const stored = await getStoredWallpaper();
    if (stored) {
      state.customWallpaperDimensions = await validateWallpaperImage(stored);
      state.customWallpaperUrl = URL.createObjectURL(stored);
      state.hasCustomWallpaper = true;
    }
  } catch (error) {
    if (state.appearance.wallpaper === "custom") {
      state.appearance.wallpaper = "official";
      showNotice(`${error.message} Se restauró el fondo oficial de IRIS.`, "error");
    }
  }
  if (state.appearance.wallpaper === "custom" && !state.customWallpaperUrl) {
    state.appearance.wallpaper = "official";
    showNotice("La imagen personalizada ya no está disponible. Se restauró el fondo oficial de IRIS.", "error");
  }
  applyContrast(state.appearance.contrast, false);
  applyWallpaper(false);
  saveAppearancePreferences();
  appearanceInitialized = true;
  scheduleContrastAnalysis();
}

async function selectWallpaperFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  const expectedType = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }[extension];
  if (!expectedType || file.type !== expectedType) {
    showNotice("Selecciona una imagen JPG, PNG o WEBP válida.", "error");
    return;
  }
  try {
    state.pendingWallpaperDimensions = await validateWallpaperImage(file);
    if (state.pendingWallpaperUrl) URL.revokeObjectURL(state.pendingWallpaperUrl);
    state.pendingWallpaperFile = file;
    state.pendingWallpaperUrl = URL.createObjectURL(file);
    $("#pending-wallpaper-image").src = state.pendingWallpaperUrl;
    $("#pending-wallpaper-name").textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(2)} MB`;
    $("#pending-wallpaper").classList.remove("hidden");
    $("#cancel-wallpaper").classList.remove("hidden");
    $("#apply-wallpaper").disabled = false;
    updateWallpaperPreview();
  } catch (error) {
    showNotice(error.message, "error");
  }
}

function cancelPendingWallpaper() {
  if (state.pendingWallpaperUrl) URL.revokeObjectURL(state.pendingWallpaperUrl);
  state.pendingWallpaperUrl = null;
  state.pendingWallpaperFile = null;
  state.pendingWallpaperDimensions = null;
  $("#wallpaper-file-input").value = "";
  $("#pending-wallpaper").classList.add("hidden");
  $("#cancel-wallpaper").classList.add("hidden");
  $("#apply-wallpaper").disabled = true;
  updateWallpaperPreview();
}

async function applyPendingWallpaper() {
  if (!state.pendingWallpaperFile || !state.pendingWallpaperUrl) return;
  try {
    await storeWallpaper(state.pendingWallpaperFile);
    if (state.customWallpaperUrl) URL.revokeObjectURL(state.customWallpaperUrl);
    state.customWallpaperUrl = state.pendingWallpaperUrl;
    state.customWallpaperDimensions = state.pendingWallpaperDimensions;
    state.pendingWallpaperUrl = null;
    state.pendingWallpaperFile = null;
    state.pendingWallpaperDimensions = null;
    state.hasCustomWallpaper = true;
    state.appearance.wallpaper = "custom";
    $("#wallpaper-file-input").value = "";
    $("#pending-wallpaper").classList.add("hidden");
    $("#cancel-wallpaper").classList.add("hidden");
    $("#apply-wallpaper").disabled = true;
    applyWallpaper();
    showNotice("Tu imagen se guardó localmente y ahora es el fondo de IRIS.", "success");
  } catch (error) {
    showNotice(error.message, "error");
  }
}

async function removeCustomWallpaper() {
  try {
    await deleteStoredWallpaper();
    if (state.customWallpaperUrl) URL.revokeObjectURL(state.customWallpaperUrl);
    state.customWallpaperUrl = null;
    state.customWallpaperDimensions = null;
    state.hasCustomWallpaper = false;
    if (state.appearance.wallpaper === "custom") state.appearance.wallpaper = "official";
    applyWallpaper();
    showNotice("Se eliminó la imagen personalizada. El fondo oficial está disponible.", "success");
  } catch (error) {
    showNotice(error.message, "error");
  }
}

async function restoreAppearanceDefaults() {
  let storageError = null;
  try {
    await deleteStoredWallpaper();
  } catch (error) {
    storageError = error;
  }
  try {
    if (state.customWallpaperUrl) URL.revokeObjectURL(state.customWallpaperUrl);
    state.customWallpaperUrl = null;
    state.customWallpaperDimensions = null;
    state.hasCustomWallpaper = false;
    cancelPendingWallpaper();
    state.appearance = { ...DEFAULT_APPEARANCE };
    applyContrast(DEFAULT_APPEARANCE.contrast, false);
    applyWallpaper();
  } catch (error) {
    showNotice(error.message, "error");
    return;
  }
  showNotice(
    storageError
      ? `Se restauraron el contraste y el fondo oficial, pero no se pudo eliminar la imagen guardada: ${storageError.message}`
      : "Se restauraron el contraste automático y el fondo oficial de IRIS.",
    storageError ? "error" : "success",
  );
}

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) selectFile(fileInput.files[0]);
});
dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropZone.classList.add("dragging");
});
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragging"));
dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropZone.classList.remove("dragging");
  if (event.dataTransfer.files[0]) selectFile(event.dataTransfer.files[0]);
});
$("#menu-toggle").addEventListener("click", toggleSidebar);
sidebarBackdrop.addEventListener("click", () => closeSidebar({ restoreFocus: true }));
$("#chat-launcher").addEventListener("click", () => toggleChat());
$("#chat-close").addEventListener("click", () => toggleChat(false));
$("#remove-file").addEventListener("click", clearDocument);
$("#clear-button").addEventListener("click", clearDocument);
analyzeButton.addEventListener("click", analyzeDocument);
$("#reanalyze-button").addEventListener("click", () => {
  if (!state.documentId || state.busy) return;
  state.analysis = null;
  analyzeDocument();
});
$("#chat-form").addEventListener("submit", sendQuestion);
$("#top-theme-toggle").addEventListener("click", () => {
  const nextMode = CONTRAST_MODES[(CONTRAST_MODES.indexOf(state.appearance.contrast) + 1) % CONTRAST_MODES.length];
  applyContrast(nextMode);
});
$$(".theme-option").forEach((button) => button.addEventListener("click", () => applyContrast(button.dataset.contrast)));
$$(".wallpaper-preset").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.wallpaper === "custom" && !state.customWallpaperUrl) return;
    state.appearance.wallpaper = button.dataset.wallpaper;
    applyWallpaper();
  });
});
$("#choose-wallpaper").addEventListener("click", () => $("#wallpaper-file-input").click());
$("#wallpaper-file-input").addEventListener("change", () => {
  const file = $("#wallpaper-file-input").files[0];
  if (file) selectWallpaperFile(file);
});
$("#apply-wallpaper").addEventListener("click", applyPendingWallpaper);
$("#cancel-wallpaper").addEventListener("click", cancelPendingWallpaper);
$("#remove-custom-wallpaper").addEventListener("click", removeCustomWallpaper);
$("#restore-appearance").addEventListener("click", restoreAppearanceDefaults);
$("#overlay-opacity").addEventListener("input", (event) => {
  state.appearance.overlayOpacity = Number(event.target.value);
  applyWallpaper();
});
$("#background-blur").addEventListener("input", (event) => {
  state.appearance.blur = Number(event.target.value);
  applyWallpaper();
});
$("#ambient-light").addEventListener("input", (event) => {
  state.appearance.ambient = Number(event.target.value);
  applyWallpaper();
});
$("#background-position").addEventListener("change", (event) => {
  state.appearance.position = event.target.value;
  applyWallpaper();
});
$("#background-fit").addEventListener("change", (event) => {
  state.appearance.fit = event.target.value;
  applyWallpaper();
});
let wallpaperResizeFrame = 0;
let appearanceInitialized = false;
function refreshWallpaperLayout() {
  if (!appearanceInitialized) return;
  if (wallpaperResizeFrame) cancelAnimationFrame(wallpaperResizeFrame);
  wallpaperResizeFrame = requestAnimationFrame(() => {
    wallpaperResizeFrame = 0;
    applyWallpaper(false);
  });
}
window.addEventListener("resize", refreshWallpaperLayout);
if (window.visualViewport) window.visualViewport.addEventListener("resize", refreshWallpaperLayout);
window.addEventListener("scroll", scheduleContrastAnalysis, { passive: true });
const contrastMutationObserver = new MutationObserver((mutations) => {
  if (mutations.some((mutation) => mutation.type === "childList" || mutation.attributeName === "class")) {
    scheduleContrastAnalysis();
  }
});
contrastMutationObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
$("#clear-notifications").addEventListener("click", () => {
  state.notifications = [];
  state.unreadNotifications = 0;
  renderNotificationCount();
  renderNotifications();
  showNotice("Notificaciones de esta sesión eliminadas.", "success", false);
});
$("#main-content").addEventListener("click", (event) => {
  const pageLink = event.target.closest("[data-page]");
  const resultLink = event.target.closest("[data-result]");
  const chatOpen = event.target.closest("[data-chat-open]");
  const clear = event.target.closest('[data-action="clear-document"]');
  if (pageLink) navigateTo(pageLink.dataset.page);
  else if (resultLink && !resultLink.classList.contains("result-tab")) navigateToResult(resultLink.dataset.result);
  else if (chatOpen) toggleChat(true);
  else if (clear) clearDocument();
});
$$(".result-tab").forEach((tab) => {
  tab.addEventListener("click", () => navigateToResult(tab.dataset.result));
});
$$(".nav-link[data-page]").forEach((button) => {
  button.addEventListener("click", () => navigateTo(button.dataset.page));
});
$$(".nav-link[data-result]").forEach((button) => {
  button.addEventListener("click", () => navigateToResult(button.dataset.result));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (state.chatOpen) toggleChat(false);
    else if ($("#menu-toggle").getAttribute("aria-expanded") === "true") closeSidebar({ restoreFocus: true });
  }
});

initializeAppearance().catch((error) => {
  applyContrast(DEFAULT_APPEARANCE.contrast, false);
  applyWallpaper(false);
  showNotice(`No se pudo cargar la personalización visual: ${error.message}`, "error");
});
updateDocumentShell();
renderResultView();
renderNotificationCount();
renderConversationHistory();
renderNotifications();
