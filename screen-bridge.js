"use strict";

async function apiRequest(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  let result = {};
  try { result = await response.json(); } catch {}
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
  return slug.startsWith("freelancer_") ||
    slug.startsWith("contributor_") ||
    /\/user-/.test(window.location.pathname) ||
    /freelancer|contributor/i.test(document.title);
}

function messageCentrePath() {
  return isContributorScreen() ? "/freelancer_messaging_centre/" : "/inbox_messaging_centre/";
}

function isNotificationPopupScreen() {
  return currentScreenSlug().startsWith("notification_pop_up") ||
    /\/(?:biz|user)-11-notifications(?:-mobile)?(?:\/|$)/.test(window.location.pathname);
}

function notificationPopupPath() {
  const slug = isMobileScreen() ? "notification_pop_up_mobile" : "notification_pop_up";
  const currentUrl = new URL(window.location.href);
  const returnTo = isNotificationPopupScreen()
    ? currentUrl.searchParams.get("returnTo") || "/business_dashboard_overview/"
    : `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
  return `/${slug}/?returnTo=${encodeURIComponent(returnTo)}`;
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
  const notificationLinks = [...document.querySelectorAll("a[href]")].filter((link) =>
    linkLabel(link) === "notifications" && !link.closest("#notif-dropdown")
  );
  for (const link of notificationLinks) {
    const section = link.closest("nav, aside") || link.parentElement?.parentElement;
    const hasMessagesLink = section && [...section.querySelectorAll("a[href]")].some((candidate) =>
      candidate !== link && linkLabel(candidate) === "messages"
    );
    if (hasMessagesLink) {
      link.remove();
      continue;
    }

    const icon = link.querySelector(".material-symbols-outlined");
    if (icon) icon.textContent = "chat_bubble_outline";
    const svgIcon = link.querySelector("svg");
    if (svgIcon) {
      svgIcon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M8 10h8m-8 4h5m8-2a9 9 0 11-18 0 9 9 0 0118 0z"></path>';
    }
    const label = [...link.querySelectorAll("span")].find((span) =>
      span.textContent.trim().toLowerCase() === "notifications"
    );
    if (label) label.textContent = "Messages";
    else link.append(document.createTextNode("Messages"));
    link.href = messageCentrePath();
    link.setAttribute("aria-label", "Messages");
    link.removeAttribute("onclick");
  }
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

updateNavigation();
addAuthenticatedSignOut().catch((error) => console.error("Could not add the account sign-out action.", error));

document.addEventListener("click", async (event) => {
  const target = event.target instanceof Element ? event.target.closest("a, button") : null;
  if (!target) return;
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
    const returnTo = new URL(window.location.href).searchParams.get("returnTo");
    goTo(safeReturnPath(returnTo) || "/business_dashboard_overview/");
    return;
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
    goTo(notificationPopupPath());
    return;
  }

  if (/\/(?:biz-11-notifications|user-11-notifications)(?:\/|$)/i.test(target.getAttribute("href") || "")) {
    event.preventDefault();
    goTo(notificationPopupPath());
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
    goTo(isMobileScreen()
      ? "/business_requirement_details_workspace_mobile/"
      : "/business_requirement_details_workspace/");
  }
}, true);
