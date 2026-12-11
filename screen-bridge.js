"use strict";

async function apiRequest(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) throw new Error(result.error || "Request could not be completed.");
  return result;
}

function goTo(path) {
  window.location.assign(path);
}

function currentScreenSlug() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  return parts.find((part) =>
    /^(business|freelancer|notification|inbox|welcome|contributor)_/.test(part)
  ) || (/^(?:biz-|user-|contributor-)/.test(parts[0] || "") ? parts[0] : "");
}

function isMobileScreen() {
  return /(?:_mobile|-mobile)$/.test(currentScreenSlug()) ||
    window.matchMedia("(max-width: 640px)").matches;
}

function isContributorScreen() {
  const slug = currentScreenSlug();
  if (slug.startsWith("business_")) return false;
  return slug.startsWith("freelancer_") ||
    slug.startsWith("contributor_") ||
    /\/user-/.test(window.location.pathname) ||
    /freelancer|contributor/i.test(document.title);
}

function messageCentrePath() {
  if (isContributorScreen()) return "/freelancer_messaging_centre/";
  return "/inbox_messaging_centre/";
}

async function apiGet(path) {
  const response = await fetch(path, { credentials: "same-origin" });
  let result = {};
  try { result = await response.json(); } catch {}
  if (!response.ok) throw new Error(result.error || "Request could not be completed.");
  return result;
}

function mountCyGenixAIChat() {
  if (window.self !== window.top || document.getElementById("cygenix-ai-chat-host")) return;

  const host = document.createElement("div");
  host.id = "cygenix-ai-chat-host";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        color: #38251b;
        font-family: Inter, ui-sans-serif, system-ui, sans-serif;
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 2147483000;
      }
      * { box-sizing: border-box; }
      button, textarea { font: inherit; }
      .launcher {
        align-items: center;
        background: #815a34;
        border: 1px solid #6f4a2d;
        border-radius: 999px;
        box-shadow: 0 6px 24px rgba(56, 37, 27, .24);
        color: #fffaf2;
        cursor: pointer;
        display: flex;
        font-size: 14px;
        font-weight: 650;
        gap: 8px;
        min-height: 48px;
        padding: 0 18px;
      }
      .mark { font-size: 13px; letter-spacing: .03em; }
      .launcher:hover { background: #704b2d; }
      .panel {
        background: #fcfaf6;
        border: 1px solid #d9ccba;
        border-radius: 14px;
        bottom: 62px;
        box-shadow: 0 16px 48px rgba(56, 37, 27, .25);
        display: flex;
        flex-direction: column;
        max-height: min(72dvh, 620px);
        overflow: hidden;
        position: absolute;
        right: 0;
        width: min(390px, calc(100vw - 32px));
      }
      .panel[hidden] { display: none; }
      .header {
        align-items: center;
        background: #f3ede3;
        border-bottom: 1px solid #e4d8c8;
        display: flex;
        gap: 12px;
        justify-content: space-between;
        padding: 13px 15px;
      }
      .title { font-size: 15px; font-weight: 700; margin: 0; }
      .subtitle { color: #765d49; font-size: 11px; margin: 3px 0 0; }
      .header-actions { display: flex; gap: 5px; }
      .icon-button {
        background: transparent;
        border: 0;
        border-radius: 6px;
        color: #624630;
        cursor: pointer;
        font-size: 13px;
        padding: 6px;
      }
      .icon-button:hover { background: #e7dccd; }
      .privacy {
        background: #f8f4ec;
        color: #765d49;
        font-size: 11px;
        line-height: 1.45;
        margin: 0;
        padding: 9px 14px;
      }
      .messages {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 9px;
        min-height: 180px;
        overflow-y: auto;
        padding: 13px;
      }
      .message {
        border-radius: 12px;
        font-size: 13px;
        line-height: 1.5;
        max-width: 90%;
        overflow-wrap: anywhere;
        padding: 9px 12px;
        white-space: pre-wrap;
      }
      .message.assistant {
        align-self: flex-start;
        background: #f1ece3;
        border: 1px solid #e2d7c8;
      }
      .message.user {
        align-self: flex-end;
        background: #815a34;
        color: #fffaf2;
      }
      .status {
        color: #624630;
        font-size: 12px;
        min-height: 0;
        padding: 0 13px 8px;
      }
      .status[hidden] { display: none; }
      .status[data-error="true"] { color: #9c322a; }
      .composer {
        align-items: flex-end;
        border-top: 1px solid #e4d8c8;
        display: flex;
        gap: 8px;
        padding: 10px;
      }
      textarea {
        background: #fff;
        border: 1px solid #d9ccba;
        border-radius: 9px;
        color: #38251b;
        font-size: 13px;
        line-height: 1.4;
        max-height: 100px;
        min-height: 42px;
        padding: 10px;
        resize: vertical;
        width: 100%;
      }
      textarea:focus { border-color: #815a34; outline: 2px solid rgba(129, 90, 52, .18); }
      .send {
        background: #815a34;
        border: 0;
        border-radius: 9px;
        color: #fffaf2;
        cursor: pointer;
        font-size: 13px;
        font-weight: 650;
        min-height: 42px;
        padding: 0 13px;
      }
      .send:disabled { cursor: wait; opacity: .6; }
      @media (max-width: 480px) {
        :host { bottom: 12px; right: 12px; }
        .panel { bottom: 60px; max-height: 74dvh; width: calc(100vw - 24px); }
      }
    </style>
    <button class="launcher" type="button" aria-expanded="false" aria-controls="panel">
      <span class="mark" aria-hidden="true">AI</span><span>Ask CyGenix AI</span>
    </button>
    <section class="panel" id="panel" role="dialog" aria-labelledby="title" hidden>
      <header class="header">
        <div>
          <h2 class="title" id="title">CyGenix AI Advisor</h2>
          <p class="subtitle">Llama 3.1 · Cloudflare Workers AI</p>
        </div>
        <div class="header-actions">
          <button class="icon-button clear" type="button" aria-label="Start a new chat">New chat</button>
          <button class="icon-button close" type="button" aria-label="Close chat">Close</button>
        </div>
      </header>
      <p class="privacy">Prompts are sent to Cloudflare to generate replies. Avoid passwords, payment details, and confidential personal information. Free daily quota applies.</p>
      <div class="messages" role="log" aria-live="polite"></div>
      <div class="status" role="status" aria-live="polite" hidden></div>
      <form class="composer">
        <textarea rows="2" maxlength="4000" aria-label="Message CyGenix AI" placeholder="Ask about CyGenix or describe your project..." required></textarea>
        <button class="send" type="submit">Send</button>
      </form>
    </section>`;

  document.body.append(host);
  const launcher = shadow.querySelector(".launcher");
  const panel = shadow.querySelector(".panel");
  const closeButton = shadow.querySelector(".close");
  const clearButton = shadow.querySelector(".clear");
  const form = shadow.querySelector(".composer");
  const input = shadow.querySelector("textarea");
  const sendButton = shadow.querySelector(".send");
  const messageLog = shadow.querySelector(".messages");
  const status = shadow.querySelector(".status");
  const conversation = [];
  let sending = false;

  function appendMessage(role, content) {
    const message = document.createElement("div");
    message.className = `message ${role}`;
    message.textContent = content;
    messageLog.append(message);
    messageLog.scrollTop = messageLog.scrollHeight;
  }

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.hidden = !message;
    status.dataset.error = isError ? "true" : "false";
  }

  messageLog.setAttribute("aria-label", "AI chat messages");
  appendMessage("assistant", "Hi! I can help you understand CyGenix, plan a project, or draft a requirement. What would you like to work on?");

  launcher.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    launcher.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) input.focus();
  });
  closeButton.addEventListener("click", () => {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  });
  clearButton.addEventListener("click", () => {
    conversation.length = 0;
    messageLog.replaceChildren();
    showStatus("");
    appendMessage("assistant", "New chat started. What would you like help with?");
    input.focus();
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeButton.click();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const content = input.value.trim();
    if (!content || sending) return;

    input.value = "";
    appendMessage("user", content);
    const messages = [...conversation.slice(-10), { role: "user", content }];
    sending = true;
    input.disabled = true;
    sendButton.disabled = true;
    showStatus("Thinking...");
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages })
      });
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("The AI service returned an invalid response.");
      }
      if (!result || typeof result !== "object") throw new Error("The AI service returned an invalid response.");
      if (!response.ok) throw new Error(result.error || "The AI request could not be completed.");
      if (typeof result.reply !== "string" || !result.reply.trim()) {
        throw new Error("The AI service returned no answer.");
      }
      conversation.splice(0, conversation.length, ...messages, { role: "assistant", content: result.reply });
      if (conversation.length > 12) conversation.splice(0, conversation.length - 12);
      appendMessage("assistant", result.reply);
      showStatus("");
    } catch (error) {
      showStatus(error.message || "The AI request could not be completed.", true);
    } finally {
      sending = false;
      input.disabled = false;
      sendButton.disabled = false;
      input.focus();
    }
  });
}

function addSignInLink(container, message) {
  if (!/sign in/i.test(message) || container.querySelector("a[href='/login']")) return;
  const link = document.createElement("a");
  link.href = "/login";
  link.className = "block mt-2 font-label text-label-sm text-primary hover:underline";
  link.textContent = "Sign in";
  container.append(link);
}

let activeContributorDialog = null;

function openContributorChoiceDialog(trigger) {
  if (activeContributorDialog) return;
  const dialog = document.createElement("dialog");
  dialog.id = "cygenix-contributor-dialog";
  dialog.setAttribute("aria-labelledby", "cygenix-contributor-title");
  dialog.style.cssText = "position:fixed;inset:0;width:min(100vw,40rem);max-width:calc(100vw - 2rem);max-height:calc(100dvh - 2rem);margin:auto;padding:0;border:1px solid #D9CCBA;border-radius:1rem;background:#FCFAF6;color:#38251B;box-shadow:0 24px 80px rgba(0,0,0,.3);overflow:auto";
  const content = document.createElement("div");
  content.className = "p-5 sm:p-7";
  dialog.append(content);
  ["choiceCategory", "choiceCategoryName", "choiceSubcategory", "choiceSubcategoryName"].forEach((key) => {
    if (trigger?.dataset[key]) dialog.dataset[key] = trigger.dataset[key];
  });
  renderContributorChoices(content, dialog);
  if (!document.getElementById("cygenix-contributor-dialog-style")) {
    const style = document.createElement("style");
    style.id = "cygenix-contributor-dialog-style";
    style.textContent = "#cygenix-contributor-dialog::backdrop{background:rgba(56,37,27,.48)}#cygenix-contributor-dialog[data-step=contributors]::backdrop{background:rgba(56,37,27,.68)}";
    document.head.append(style);
  }
  activeContributorDialog = dialog;
  dialog.addEventListener("close", () => {
    dialog.remove();
    activeContributorDialog = null;
    if (trigger?.isConnected) trigger.focus();
  }, { once: true });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dialog.close();
  });
  dialog.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    if (!button) {
      if (event.target === dialog) dialog.close();
      return;
    }
    if (button.hasAttribute("data-choice-close")) {
      dialog.close();
    } else if (button.hasAttribute("data-choice-connect")) {
      openContributorPicker(dialog);
    } else if (button.hasAttribute("data-choice-requirement")) {
      dialog.close();
      const params = new URLSearchParams();
      if (dialog.dataset.choiceCategory) params.set("category", dialog.dataset.choiceCategory);
      if (dialog.dataset.choiceCategoryName) params.set("category_name", dialog.dataset.choiceCategoryName);
      if (dialog.dataset.choiceSubcategory) params.set("subcategory", dialog.dataset.choiceSubcategory);
      if (dialog.dataset.choiceSubcategoryName) params.set("subcategory_name", dialog.dataset.choiceSubcategoryName);
      const query = params.toString();
      goTo(`${isMobileScreen() ? "/business_post_requirement_mobile/" : "/business_post_requirement/"}${query ? `?${query}` : ""}`);
    } else if (button.hasAttribute("data-choice-back")) {
      dialog.dataset.step = "options";
      renderContributorChoices(content, dialog);
    } else if (button.hasAttribute("data-profile-back")) {
      openContributorPicker(dialog);
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector("[data-choice-connect]").focus();
}

function renderContributorChoices(content, dialog) {
  content.innerHTML = `
    <header class="flex items-start justify-between gap-4 mb-5">
      <div>
        <p class="font-label text-label-sm text-primary uppercase tracking-wide">Find Contributors</p>
        <h2 id="cygenix-contributor-title" class="font-display text-headline-lg text-deep-espresso">How would you like to get started?</h2>
      </div>
      <button type="button" data-choice-close aria-label="Close" class="w-9 h-9 shrink-0 rounded-full border border-border-beige text-deep-espresso hover:bg-warm-ivory">✕</button>
    </header>
    <p id="cygenix-contributor-context" class="font-body text-body-sm text-muted-brown mb-5"></p>
    <div class="grid gap-3 sm:grid-cols-2">
      <button type="button" data-choice-connect class="rounded-lg border border-border-beige bg-warm-ivory p-4 text-left hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
        <span class="material-symbols-outlined text-primary">person_search</span>
        <span class="block font-label text-label-md text-deep-espresso mt-2">Instant Connect</span>
        <span class="block font-body text-body-sm text-muted-brown mt-1">Browse up to five verified portfolios and start a private chat.</span>
      </button>
      <button type="button" data-choice-requirement class="rounded-lg border border-border-beige bg-warm-ivory p-4 text-left hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
        <span class="material-symbols-outlined text-primary">post_add</span>
        <span class="block font-label text-label-md text-deep-espresso mt-2">Post Requirement</span>
        <span class="block font-body text-body-sm text-muted-brown mt-1">Describe the work and receive applications from contributors.</span>
      </button>
    </div>`;
  const context = [dialog?.dataset.choiceSubcategoryName, dialog?.dataset.choiceCategoryName].filter(Boolean).join(" · ");
  const intro = content.querySelector("#cygenix-contributor-context");
  intro.textContent = context
    ? `For ${context}, choose a verified contributor for a direct chat or post a requirement for broader proposals.`
    : "Choose a verified contributor for a direct chat, or post a requirement for broader proposals.";
}

async function connectToContributor(dialog, contributorId, button, status) {
  button.disabled = true;
  button.textContent = "Opening chat…";
  try {
    const connection = await apiRequest("/api/connections", { contributor_id: contributorId });
    if (dialog) dialog.close();
    openConnectedInbox(connection.id);
  } catch (error) {
    button.disabled = false;
    button.textContent = "Instant Connect";
    status.textContent = error.message;
    status.classList.remove("hidden");
    if (!status.isConnected) (dialog?.firstElementChild || button.parentElement).append(status);
    addSignInLink(status, error.message);
  }
}

function openConnectedInbox(connectionId) {
  const inbox = new URL(messageCentrePath(), window.location.origin);
  inbox.searchParams.set("connection", connectionId);
  goTo(`${inbox.pathname}${inbox.search}`);
}

const DEMO_CONTRIBUTORS = [
  {
    id: "demo-aanya-mehta", name: "Aanya Mehta", role: "UI/UX & Product Designer", location: "Pune",
    completed_jobs: 4, skills: ["Figma", "Design systems", "Prototyping"],
    completed_projects: [
      { title: "Commerce app redesign", category: "Product design" },
      { title: "Analytics dashboard concept", category: "UI/UX" }
    ]
  },
  {
    id: "demo-aarav-shah", name: "Aarav Shah", role: "Full-Stack Developer", location: "Ahmedabad",
    completed_jobs: 6, skills: ["React", "Node.js", "PostgreSQL"],
    completed_projects: [
      { title: "Inventory management portal", category: "Web development" },
      { title: "Customer support dashboard", category: "Full-stack" }
    ]
  },
  {
    id: "demo-riya-kapoor", name: "Riya Kapoor", role: "Automation Specialist", location: "Jaipur",
    completed_jobs: 3, skills: ["Workflow automation", "APIs", "CRM"],
    completed_projects: [
      { title: "Lead follow-up automation", category: "Business automation" },
      { title: "CRM reporting workflow", category: "Integrations" }
    ]
  },
  {
    id: "demo-kabir-nair", name: "Kabir Nair", role: "Mobile App Developer", location: "Kochi",
    completed_jobs: 5, skills: ["Flutter", "iOS", "Android"],
    completed_projects: [
      { title: "Local delivery app prototype", category: "Mobile development" },
      { title: "Field team companion app", category: "Flutter" }
    ]
  },
  {
    id: "demo-meera-iyer", name: "Meera Iyer", role: "Cloud & DevOps Engineer", location: "Chennai",
    completed_jobs: 4, skills: ["AWS", "CI/CD", "Docker"],
    completed_projects: [
      { title: "Cloud deployment pipeline", category: "DevOps" },
      { title: "Service monitoring setup", category: "Cloud infrastructure" }
    ]
  }
].map((contributor) => ({ ...contributor, is_demo: true }));

function openDemoConversation(contributor, button, status, dialog) {
  button.disabled = true;
  button.textContent = "Opening demo chat…";
  try {
    sessionStorage.setItem("cygenix-demo-contact", JSON.stringify(contributor));
    const inbox = new URL(messageCentrePath(), window.location.origin);
    inbox.searchParams.set("demo_profile", contributor.id);
    if (dialog) dialog.close();
    goTo(`${inbox.pathname}${inbox.search}`);
  } catch (error) {
    button.disabled = false;
    button.textContent = "Instant Connect";
    status.textContent = "The demo conversation could not be opened in this browser.";
    status.classList.remove("hidden");
    console.error("Could not save the demo conversation.", error);
  }
}

function contributorProfilePath(contributor) {
  const path = isMobileScreen() ? "/business_contributor_profile_mobile/" : "/business_contributor_profile/";
  const profile = new URL(path, window.location.origin);
  profile.searchParams.set(contributor.is_demo ? "demo_profile" : "contributor_id", contributor.id);
  return `${profile.pathname}${profile.search}`;
}

function renderBusinessContributorProfile(contributor) {
  const isDemo = contributor.is_demo === true;
  const main = document.querySelector("main");
  if (!main) throw new Error("The contributor profile page is unavailable.");
  main.replaceChildren();

  const page = document.createElement("div");
  page.className = "mx-auto flex w-full max-w-5xl flex-col gap-6";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "self-start font-label text-label-sm text-primary hover:underline";
  back.textContent = "← Back to contributors";
  back.addEventListener("click", () => {
    if (window.history.length > 1) window.history.back();
    else goTo("/business_dashboard_overview/");
  });

  const card = document.createElement("section");
  card.className = "rounded-xl border border-border-beige bg-card-surface p-5 shadow-sm sm:p-8";
  const header = document.createElement("div");
  header.className = "flex items-start gap-4";
  const avatar = document.createElement("span");
  avatar.className = "flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-antique-bronze bg-primary-container font-label text-title-md text-on-primary-container";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = contributor.name.split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
  const identity = document.createElement("div");
  const badge = document.createElement("p");
  badge.className = "font-label text-label-sm uppercase tracking-wide text-primary";
  badge.textContent = isDemo ? "Demo profile · preview only" : "CyGenix contributor portfolio";
  const name = document.createElement("h1");
  name.className = "mt-1 font-display text-headline-lg text-deep-espresso";
  name.textContent = contributor.name;
  const role = document.createElement("p");
  role.className = "mt-1 font-body text-body-md text-muted-brown";
  role.textContent = [contributor.role || "Contributor on CyGenix", contributor.location].filter(Boolean).join(" · ");
  identity.append(badge, name, role);
  header.append(avatar, identity);

  const projectCount = document.createElement("p");
  projectCount.className = "mt-5 font-body text-body-sm text-muted-brown";
  projectCount.textContent = isDemo
    ? `${contributor.completed_jobs} sample projects`
    : `${contributor.completed_jobs} completed ${contributor.completed_jobs === 1 ? "project" : "projects"}`;
  const skills = document.createElement("div");
  skills.className = "mt-4 flex flex-wrap gap-2";
  for (const skill of contributor.skills || []) {
    const tag = document.createElement("span");
    tag.className = "rounded-full border border-border-beige bg-warm-ivory px-3 py-1 font-body text-label-sm text-deep-espresso";
    tag.textContent = skill;
    skills.append(tag);
  }

  const work = document.createElement("section");
  work.className = "mt-6 border-t border-border-beige pt-5";
  const workHeading = document.createElement("h2");
  workHeading.className = "font-display text-headline-sm text-deep-espresso";
  workHeading.textContent = isDemo ? "Sample portfolio work" : "Completed CyGenix work";
  const projects = document.createElement("ul");
  projects.className = "mt-3 space-y-3";
  for (const project of contributor.completed_projects || []) {
    const item = document.createElement("li");
    item.className = "rounded-lg border border-border-beige bg-warm-ivory p-4";
    const title = document.createElement("h3");
    title.className = "font-label text-label-md text-deep-espresso";
    title.textContent = project.title;
    const category = document.createElement("p");
    category.className = "mt-1 font-body text-body-sm text-muted-brown";
    category.textContent = project.category;
    item.append(title, category);
    projects.append(item);
  }
  if (!projects.childElementCount) {
    const empty = document.createElement("li");
    empty.className = "font-body text-body-sm text-muted-brown";
    empty.textContent = "No completed projects are available for this profile yet.";
    projects.append(empty);
  }
  work.append(workHeading, projects);

  const actions = document.createElement("div");
  actions.className = "mt-6 flex flex-wrap items-center gap-3";
  const status = document.createElement("p");
  status.className = "hidden mt-3 w-full font-body text-body-sm text-error";
  status.setAttribute("role", "alert");
  const connect = document.createElement("button");
  connect.type = "button";
  connect.className = "rounded-lg bg-primary px-4 py-2.5 font-label text-label-sm text-on-primary hover:bg-primary-hover";
  connect.textContent = "Instant Connect";
  if (isDemo) {
    connect.addEventListener("click", () => openDemoConversation(contributor, connect, status));
  } else {
    connect.addEventListener("click", () => connectToContributor(null, contributor.id, connect, status));
  }
  actions.append(connect);

  card.append(header, projectCount, skills, work, actions, status);
  if (isDemo) {
    const note = document.createElement("p");
    note.className = "mt-4 rounded-lg border border-border-beige bg-warm-ivory p-3 font-body text-body-sm text-muted-brown";
    note.textContent = "This is sample content. Demo chat messages stay in this browser and are not delivered to a real contributor.";
    card.append(note);
  }
  page.append(back, card);
  main.append(page);
}

async function applyContributorProfileFromUrl() {
  if (!currentScreenSlug().startsWith("business_contributor_profile")) return;
  const params = new URLSearchParams(window.location.search);
  const demoId = params.get("demo_profile");
  const contributorId = params.get("contributor_id");
  if (!demoId && !contributorId) return;

  try {
    if (demoId) {
      const contributor = DEMO_CONTRIBUTORS.find((item) => item.id === demoId);
      if (!contributor) throw new Error("This demo profile is no longer available.");
      renderBusinessContributorProfile(contributor);
      return;
    }
    const result = await apiGet(`/api/contributors/${encodeURIComponent(contributorId)}`);
    if (!result.contributor) throw new Error("Contributor profile was not found.");
    renderBusinessContributorProfile(result.contributor);
  } catch (error) {
    const main = document.querySelector("main");
    if (main) {
      const notice = document.createElement("p");
      notice.className = "m-6 rounded-lg border border-error bg-error-container p-4 font-body text-body-sm text-on-error-container";
      notice.setAttribute("role", "alert");
      notice.textContent = error.message;
      main.replaceChildren(notice);
      addSignInLink(notice, error.message);
    }
  }
}

async function openContributorPicker(dialog) {
  dialog.dataset.step = "contributors";
  const content = dialog.firstElementChild;
  content.replaceChildren();
  const heading = document.createElement("header");
  heading.className = "flex items-start justify-between gap-4 mb-5";
  const titleGroup = document.createElement("div");
  titleGroup.innerHTML = '<p class="font-label text-label-sm text-primary uppercase tracking-wide">Instant Connect</p><h2 id="cygenix-contributor-title" class="font-display text-headline-lg text-deep-espresso">Contributor profiles</h2>';
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("data-choice-close", "");
  close.setAttribute("aria-label", "Close");
  close.className = "w-9 h-9 shrink-0 rounded-full border border-border-beige text-deep-espresso hover:bg-warm-ivory";
  close.textContent = "✕";
  heading.append(titleGroup, close);
  const back = document.createElement("button");
  back.type = "button";
  back.className = "mb-4 text-primary font-label text-label-sm hover:underline";
  back.textContent = "← Back to options";
  back.setAttribute("data-choice-back", "");
  const intro = document.createElement("p");
  intro.className = "font-body text-body-sm text-muted-brown mb-4";
  intro.textContent = "Choose View Profile for portfolio details, or Instant Connect to open a conversation.";
  const status = document.createElement("p");
  status.className = "font-body text-body-sm text-muted-brown py-2";
  status.setAttribute("role", "status");
  status.textContent = "Loading contributor profiles…";
  content.append(heading, back, intro, status);
  let contributors = [];
  let loadError = null;
  try {
    const result = await apiGet("/api/contributors/verified");
    if (!Array.isArray(result.contributors)) throw new Error("Contributor profiles are unavailable.");
    contributors = result.contributors;
  } catch (error) {
    loadError = error;
  }

  const samples = DEMO_CONTRIBUTORS.slice(0, Math.max(0, 5 - contributors.length));
  if (loadError) {
    status.textContent = `Unable to load live profiles: ${loadError.message} Demo profiles below are preview-only.`;
    status.setAttribute("role", "alert");
    addSignInLink(status, loadError.message);
  } else if (!contributors.length) {
    status.textContent = "No live profiles are available yet. Demo profiles below are preview-only.";
  } else if (samples.length) {
    status.textContent = `Showing ${contributors.length} live and ${samples.length} demo profiles. Demo profiles are preview-only.`;
  } else {
    status.remove();
  }

  const list = document.createElement("div");
  list.className = "space-y-3";
  for (const contributor of [...contributors, ...samples]) {
    const isDemo = contributor.is_demo === true;
    const card = document.createElement("article");
    card.className = "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border-beige bg-warm-ivory p-4";
    const details = document.createElement("div");
    details.className = "flex items-start gap-3";
    const avatar = document.createElement("span");
    avatar.className = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-label text-label-md text-primary";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = contributor.name.split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
    const profileCopy = document.createElement("div");
    const name = document.createElement("h3");
    name.className = "font-label text-label-md text-deep-espresso";
    name.textContent = contributor.name;
    const completed = document.createElement("p");
    completed.className = "font-body text-body-sm text-muted-brown";
    completed.textContent = isDemo
      ? `${contributor.role} · ${contributor.location}`
      : `${contributor.completed_jobs} completed ${contributor.completed_jobs === 1 ? "project" : "projects"}`;
    const badge = document.createElement("span");
    badge.className = "mt-2 inline-flex rounded-full border border-border-beige px-2 py-1 font-label text-label-sm text-muted-brown";
    badge.textContent = isDemo ? "Demo · preview only" : "Completed CyGenix work";
    const actions = document.createElement("div");
    actions.className = "flex items-center gap-2";
    const profile = document.createElement("button");
    profile.type = "button";
    profile.className = "rounded border border-border-beige bg-card-surface px-3 py-2 font-label text-label-sm text-deep-espresso hover:border-primary";
    profile.textContent = "View Profile";
    profile.addEventListener("click", () => {
      dialog.close();
      goTo(contributorProfilePath(contributor));
    });
    profileCopy.append(name, completed, badge);
    details.append(avatar, profileCopy);
    actions.append(profile);
    const connect = document.createElement("button");
    connect.type = "button";
    connect.className = "rounded bg-primary px-3 py-2 font-label text-label-sm text-on-primary hover:bg-primary-hover";
    connect.textContent = "Instant Connect";
    if (isDemo) {
      connect.addEventListener("click", () => openDemoConversation(contributor, connect, status, dialog));
    } else {
      connect.addEventListener("click", () => connectToContributor(dialog, contributor.id, connect, status));
    }
    actions.append(connect);
    card.append(details, actions);
    list.append(card);
  }
  content.append(list);
}

function isNotificationPopupScreen() {
  return currentScreenSlug().startsWith("notification_pop_up") ||
    /\/(?:biz|user)-11-notifications(?:-mobile)?(?:\/|$)/.test(window.location.pathname);
}

let activePortalDialog = null;
let portalPopupTrigger = null;
let portalPopupLoading = false;

function isPortalPopupUrl(value) {
  const path = new URL(value, window.location.href).pathname.toLowerCase();
  return /(?:_modal|_pop_up)(?:_mobile)?(?:\/|$)/.test(path) ||
    /modal(?:-mobile)?(?:\/|$)/.test(path) ||
    /(?:notification_pop_up|requirement_details_workspace|requirement-details-workspace|biz-07-workspace|(?:biz|user)-11-notifications)(?:-mobile)?(?:\/|$)/.test(path);
}

function popupSourceMode(path) {
  if (/notification_pop_up_mobile|(?:biz|user)-11-notifications-mobile/.test(path)) return "mobile-notifications";
  if (/notification_pop_up|(?:biz|user)-11-notifications/.test(path)) return "notifications";
  return "dialog";
}

function installPopupFrameBehavior(frame, dialog, trigger, sourceUrl) {
  const frameDocument = frame.contentDocument;
  if (!frameDocument) throw new Error("The popup content could not be accessed.");
  const sourceMode = popupSourceMode(new URL(sourceUrl).pathname);

  const panels = [...frameDocument.querySelectorAll('[role="dialog"][aria-modal="true"]')];
  if (panels.length) {
    frameDocument.body.replaceChildren(...panels);
    frameDocument.documentElement.style.cssText = "height:100%;background:transparent";
    frameDocument.body.style.cssText = "box-sizing:border-box;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:1rem;background:transparent";
    panels.forEach((panel) => {
      panel.style.maxHeight = "calc(100vh - 2rem)";
      panel.style.overflowY = "auto";
    });

    if (sourceMode === "notifications") {
      frameDocument.body.style.cssText = "box-sizing:border-box;position:fixed;top:4rem;right:1rem;width:min(28rem,calc(100vw - 2rem));max-height:calc(100vh - 5rem);margin:0;padding:0;background:transparent";
      panels[0].style.maxHeight = "calc(100vh - 5rem)";
      panels[0].style.overflowY = "auto";
      const list = frameDocument.getElementById("popup-list");
      if (list) list.style.maxHeight = "calc(100vh - 15rem)";
    }
  } else if (sourceMode === "mobile-notifications") {
    const toolbar = frameDocument.querySelector("body > header");
    const content = frameDocument.querySelector("body > main");
    if (!toolbar || !content) throw new Error("The notifications panel is unavailable.");
    frameDocument.body.replaceChildren(toolbar, content);
    frameDocument.documentElement.style.cssText = "height:100%;background:transparent";
    frameDocument.body.style.cssText = "box-sizing:border-box;display:flex;flex-direction:column;width:min(100%,32rem);height:100vh;max-height:100vh;margin:0 auto;padding:0;background:#FCFAF6;overflow:hidden;border:1px solid #A77B50;border-radius:1rem;box-shadow:0 20px 60px rgba(0,0,0,.24)";
    content.style.cssText += ";min-height:0;overflow-y:auto";
  } else {
    return false;
  }

  frameDocument.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
    }
  }, true);
  frameDocument.addEventListener("click", (event) => {
    const target = event.target instanceof frame.contentWindow.Element
      ? event.target.closest("a, button")
      : null;

    if (!target) {
      if (event.target === frameDocument.body || event.target === frameDocument.documentElement) {
        dialog.close();
      }
      return;
    }

    const label = (target.getAttribute("aria-label") || "").toLowerCase();
    const text = linkLabel(target);
    if (
      target.tagName === "A" &&
      (/close|back/.test(label) || text === "done" || text === "cancel")
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      dialog.close();
      return;
    }

    if (target.tagName === "BUTTON" && text === "mark all read") {
      const markAllRead = frame.contentWindow.markAllPopupRead;
      if (typeof markAllRead === "function") {
        event.preventDefault();
        event.stopImmediatePropagation();
        markAllRead();
      }
      else {
        frameDocument.querySelectorAll("#popup-list .popup-row, main section a").forEach((row) => {
          row.classList.remove("bg-primary-container/25", "bg-primary-container/20");
        });
        frameDocument.querySelectorAll("#popup-list .unread-dot, main section a span.w-2.h-2.bg-primary").forEach((dot) => dot.remove());
        frameDocument.querySelectorAll("span").forEach((badge) => {
          if (/^\d+\s+unread$/i.test(badge.textContent.trim())) badge.textContent = "0 Unread";
        });
      }
      return;
    }

    if (target.tagName !== "A" || target.target === "_blank") return;
    const destination = new URL(target.href, frameDocument.baseURI);
    if (destination.origin !== window.location.origin) return;
    event.preventDefault();
    dialog.close();
    if (isPortalPopupUrl(destination)) {
      window.setTimeout(() => {
        openPortalPopup(destination, trigger).catch((error) => {
          console.error("Could not open the portal popup.", error);
          window.alert("This popup could not be loaded. Please try again.");
        });
      }, 0);
    } else {
      goTo(destination.href);
    }
  }, true);

  frameDocument.querySelector("button, a[href], input, textarea, select")?.focus();
  return true;
}

async function openPortalPopup(destination, trigger) {
  if (activePortalDialog || portalPopupLoading) return;
  portalPopupLoading = true;

  try {
    const popupUrl = new URL(destination, window.location.href);
    if (popupUrl.origin !== window.location.origin) throw new Error("The popup must be on this site.");
    const response = await fetch(popupUrl, { credentials: "same-origin" });
    if (!response.ok) throw new Error("Could not load the popup.");

    const sourceDocument = new DOMParser().parseFromString(await response.text(), "text/html");
    sourceDocument.querySelectorAll('script[src]').forEach((script) => {
      if (new URL(script.getAttribute("src"), response.url).pathname === "/screen-bridge.js") {
        script.remove();
      }
    });
    const base = sourceDocument.createElement("base");
    base.href = response.url;
    sourceDocument.head.prepend(base);

    const dialog = document.createElement("dialog");
    dialog.className = "cygenix-portal-popup";
    dialog.setAttribute("aria-label", sourceDocument.title || "Popup");
    dialog.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;overflow:hidden";
    const frame = document.createElement("iframe");
    frame.title = sourceDocument.title || "Popup";
    frame.style.cssText = "display:block;width:100%;height:100%;border:0;background:transparent";
    dialog.append(frame);
    if (!document.getElementById("cygenix-portal-popup-style")) {
      const style = document.createElement("style");
      style.id = "cygenix-portal-popup-style";
      style.textContent = ".cygenix-portal-popup::backdrop{background:rgba(56,37,27,.38)}";
      document.head.append(style);
    }

    portalPopupTrigger = trigger;
    activePortalDialog = dialog;
    dialog.addEventListener("close", () => {
      dialog.remove();
      activePortalDialog = null;
      const previousTrigger = portalPopupTrigger;
      portalPopupTrigger = null;
      if (previousTrigger?.isConnected) previousTrigger.focus();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    frame.srcdoc = `<!doctype html>${sourceDocument.documentElement.outerHTML}`;

    try {
      await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
      const handledAsPopup = installPopupFrameBehavior(frame, dialog, trigger, response.url);
      if (!handledAsPopup) {
        dialog.close();
        goTo(response.url);
      }
    } catch (error) {
      dialog.close();
      throw error;
    }
  } finally {
    portalPopupLoading = false;
  }
}

function safeReturnPath(value) {
  if (!value) return null;
  try {
    const url = new URL(value, window.location.origin);
    return url.origin === window.location.origin
      ? `${url.pathname}${url.search}${url.hash}`
      : null;
  } catch {
    return null;
  }
}

function linkLabel(link) {
  const clone = link.cloneNode(true);
  clone.querySelectorAll(".material-symbols-outlined, svg").forEach((icon) => icon.remove());
  return (clone.textContent.trim() || link.getAttribute("aria-label") || "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function updateNavigation() {
  const businessNav = document.querySelector('nav[aria-label="Business Portal Navigation"]');
  if (businessNav) {
    const sidebar = businessNav.closest("aside") || businessNav.parentElement;
    let inboxLink = null;
    for (const link of sidebar.querySelectorAll("a[href]")) {
      const currentLabel = linkLabel(link);
      if (currentLabel !== "instant connect" && currentLabel !== "messages") continue;
      if (inboxLink) {
        link.remove();
        continue;
      }
      inboxLink = link;
      const icon = link.querySelector(".material-symbols-outlined");
      if (icon) icon.textContent = "chat_bubble_outline";
      const label = [...link.querySelectorAll("span")].find((span) =>
        ["instant connect", "messages"].includes(span.textContent.trim().toLowerCase())
      );
      if (label) label.textContent = "Inbox";
      else link.textContent = "Inbox";
      link.href = messageCentrePath();
      link.setAttribute("aria-label", "Inbox");
      link.removeAttribute("onclick");
    }
  }
  if (currentScreenSlug().startsWith("business_")) {
    document.querySelectorAll('nav[aria-label*="Bottom Navigation"] a[href]').forEach((link) => {
      if (linkLabel(link) !== "messages") return;
      link.href = messageCentrePath();
      link.removeAttribute("onclick");
    });
  }
}

function applyRequirementStatusFromUrl() {
  if (!currentScreenSlug().includes("my_requirements")) return;
  const status = new URL(window.location.href).searchParams.get("status")?.toLowerCase();
  const statusNames = { pending: "Pending", active: "Active", completed: "Completed" };
  const selectedStatus = statusNames[status];
  if (!selectedStatus || typeof window.setStatusFilter !== "function") return;
  const tab = [...document.querySelectorAll(".status-tab")].find((item) =>
    item.textContent.trim().toLowerCase().startsWith(selectedStatus.toLowerCase())
  );
  if (tab) window.setStatusFilter(selectedStatus, tab);
}

async function addAuthenticatedSignOut() {
  const slug = currentScreenSlug();
  if (!slug || /(?:login|signup|register|welcome)/i.test(slug)) return;

  const response = await fetch("/api/me", { credentials: "same-origin" });
  if (!response.ok) throw new Error("Could not check the current account.");
  const result = await response.json();
  if (!result.user) return;

  const signOutExists = [...document.querySelectorAll("a, button")].some((element) =>
    /^(?:sign ?out|log ?out)$/i.test(linkLabel(element))
  );
  if (signOutExists) return;

  const menu = document.getElementById("account-dropdown") ||
    document.getElementById("user-account-dropdown");
  if (menu) {
    const link = document.createElement("a");
    link.href = "/login";
    link.className = "px-3 py-1.5 rounded hover:bg-warm-ivory font-label text-label-sm text-error";
    link.textContent = "Sign Out";
    menu.append(link);
    return;
  }

  const nav = document.querySelector("aside nav");
  const referenceLink = nav && nav.querySelector("a");
  if (!referenceLink) return;
  const signOutLink = referenceLink.cloneNode(false);
  signOutLink.href = "/login";
  signOutLink.removeAttribute("aria-current");
  signOutLink.removeAttribute("onclick");
  signOutLink.innerHTML = '<span class="material-symbols-outlined text-[17px] text-deep-espresso">logout</span><span>Sign Out</span>';
  nav.append(signOutLink);
}

function showAuthError(message) {
  const error = document.getElementById("login-error");
  if (error) {
    error.textContent = message;
    error.classList.remove("hidden");
  } else {
    window.alert(message);
  }
}

window.handleSignUp = async function handleSignUp(event) {
  event.preventDefault();
  const role = document.querySelector('input[name="acctType"]:checked')?.value;
  try {
    const result = await apiRequest("/api/register", {
      name: document.getElementById("su-name")?.value.trim(),
      email: document.getElementById("su-email")?.value.trim(),
      password: document.getElementById("su-pw")?.value,
      role
    });
    goTo(result.user.role === "business" ? "/business_dashboard_overview" : "/freelancer_home_dashboard_opportunities_feed");
  } catch (error) {
    showAuthError(error.message);
  }
};

window.handleLogin = async function handleLogin(event) {
  event.preventDefault();
  const selectedRole = document.getElementById("role-con")?.classList.contains("bg-primary") ? "contributor" : "business";
  try {
    const result = await apiRequest("/api/login", {
      email: document.getElementById("login-id")?.value.trim(),
      password: document.getElementById("login-pw")?.value
    });
    if (result.user.role !== selectedRole) {
      throw new Error(`This account belongs to the ${result.user.role} portal.`);
    }
    goTo(result.user.role === "business" ? "/business_dashboard_overview" : "/freelancer_home_dashboard_opportunities_feed");
  } catch (error) {
    showAuthError(error.message);
  }
};

function applyRequirementContextFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const categoryName = params.get("category_name")?.trim();
  const subcategoryName = params.get("subcategory_name")?.trim();
  if (!categoryName || !subcategoryName) return;

  const title = document.getElementById("req-title");
  if (title) {
    title.value = `Custom solution for ${subcategoryName}`;
    title.dispatchEvent(new Event("input", { bubbles: true }));
  }

  const category = document.getElementById("req-category");
  if (category) {
    let option = [...category.options].find((item) =>
      item.textContent.trim().toLocaleLowerCase() === categoryName.toLocaleLowerCase()
    );
    if (!option) {
      option = document.createElement("option");
      option.value = categoryName;
      option.textContent = categoryName;
      category.add(option);
    }
    category.value = option.value;
    category.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const problem = document.getElementById("req-problem") || document.getElementById("req-desc");
  if (problem) {
    problem.value = `Category: ${categoryName}\nSubcategory: ${subcategoryName}\n\nDescribe the specific business challenge and the solution you need.`;
  }
  const deliverables = document.getElementById("req-deliverables");
  if (deliverables) deliverables.value = "List the outcomes, key features, and acceptance criteria you need.";
}

window.publishRequirement = async function publishRequirement() {
  const title = document.getElementById("req-title")?.value.trim() || "";
  const problem = document.getElementById("req-problem")?.value.trim() || "";
  const deliverables = document.getElementById("req-deliverables")?.value.trim() || "";
  const category = document.getElementById("req-category")?.value || "Other";
  const rawBudget = document.getElementById("req-budget")?.value || "";
  const budget = Number(rawBudget.replace(/[^\d]/g, ""));
  const scope = document.getElementById("tab-retainer")?.classList.contains("border-2")
    ? "contract"
    : document.getElementById("tab-project")?.classList.contains("border-2") ? "project" : "instant";

  try {
    await apiRequest("/api/jobs", {
      title,
      description: `Business problem:\n${problem}\n\nExpected deliverables:\n${deliverables}`,
      category,
      execution_type: scope,
      budget
    });
    document.getElementById("published-banner")?.classList.remove("hidden");
    document.getElementById("published-banner")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    window.alert(error.message);
  }
};

applyRequirementContextFromUrl();
if (window.self === window.top) mountCyGenixAIChat();
updateNavigation();
applyRequirementStatusFromUrl();
applyContributorProfileFromUrl();
addAuthenticatedSignOut().catch((error) => console.error("Could not add the account sign-out action.", error));

document.addEventListener("click", async (event) => {
  const choiceCard = event.target instanceof Element
    ? event.target.closest("[data-open-contributor-choice]")
    : null;
  if (choiceCard) {
    event.preventDefault();
    event.stopImmediatePropagation();
    openContributorChoiceDialog(choiceCard);
    return;
  }
  const target = event.target instanceof Element ? event.target.closest("a, button") : null;
  if (!target) return;
  if (activeContributorDialog && target.closest("#cygenix-contributor-dialog")) return;
  const label = (target.getAttribute("aria-label") || "").toLowerCase();
  const text = linkLabel(target);

  if (/^(?:sign ?out|log ?out)$/i.test(text)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    try {
      await apiRequest("/api/logout", {});
    } catch (error) {
      window.alert(error.message);
      return;
    }
    goTo("/login");
    return;
  }

  if (target.getAttribute("aria-label") === "Close notifications pop-up") {
    event.preventDefault();
    if (activePortalDialog) {
      activePortalDialog.close();
      return;
    }
    const returnTo = new URL(window.location.href).searchParams.get("returnTo");
    goTo(safeReturnPath(returnTo) || "/business_dashboard_overview/");
    return;
  }

  if (activePortalDialog) {
    if (target.closest(".cygenix-portal-popup")) return;
  }

  if (
    isNotificationPopupScreen() &&
    (target.getAttribute("aria-label") === "Back" || text === "done")
  ) {
    event.preventDefault();
    const returnTo = new URL(window.location.href).searchParams.get("returnTo");
    goTo(safeReturnPath(returnTo) || "/business_dashboard_overview/");
    return;
  }

  const bellIcon = target.querySelector(".material-symbols-outlined");
  if (
    (/notification/i.test(label) || (bellIcon && bellIcon.textContent.trim() === "notifications")) &&
    !target.closest("#notif-dropdown")
  ) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const notificationPath = isMobileScreen() ? "/notification_pop_up_mobile/" : "/notification_pop_up/";
    openPortalPopup(notificationPath, target).catch((error) => {
      console.error("Could not open notifications.", error);
      window.alert("Notifications could not be loaded. Please try again.");
    });
    return;
  }

  const destination = target.getAttribute("href");
  const destinationPath = destination ? new URL(destination, window.location.href).pathname : "";
  if (!isContributorScreen() && (
    text === "find contributors" ||
    /business_instant_connect_verified_contributors|biz-05-instant-connect/i.test(destinationPath)
  )) {
    event.preventDefault();
    event.stopImmediatePropagation();
    openContributorChoiceDialog(target);
    return;
  }

  if (destination && isPortalPopupUrl(new URL(destination, window.location.href))) {
    event.preventDefault();
    openPortalPopup(new URL(destination, window.location.href), target).catch((error) => {
      console.error("Could not open the portal popup.", error);
      window.alert("This popup could not be loaded. Please try again.");
    });
    return;
  }

  if (label === "messages" && target.tagName === "BUTTON") {
    event.preventDefault();
    event.stopImmediatePropagation();
    goTo(messageCentrePath());
    return;
  }

  if (
    text === "view profile" &&
    (currentScreenSlug().includes("instant_connect") || /\/biz-05-instant-connect(?:\/|$)/.test(window.location.pathname))
  ) {
    event.preventDefault();
    goTo(isMobileScreen() ? "/business_contributor_profile_mobile/" : "/business_contributor_profile/");
    return;
  }

  if (text === "review proposals") {
    event.preventDefault();
    openPortalPopup(isMobileScreen()
      ? "/business_requirement_details_workspace_mobile/"
      : "/business_requirement_details_workspace/", target).catch((error) => {
      console.error("Could not open the requirement workspace.", error);
      window.alert("The requirement workspace could not be loaded. Please try again.");
    });
  }
}, true);
