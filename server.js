"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const ROOT = __dirname;
const SESSION_COOKIE = "cygenix_session";
const SESSION_DAYS = 7;
const PBKDF2_ITERATIONS = 310000;
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/;
const SCREEN_SLUGS = fs.readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(ROOT, entry.name, "code.html")))
  .map((entry) => entry.name);
const STATIC_FILES = {
  "/screen-bridge.js": ["screen-bridge.js", "text/javascript; charset=utf-8"]
};
const SCREEN_SLUG_SET = new Set(SCREEN_SLUGS);

function routeTokens(value) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !/^\d+$/.test(token))
    .map((token) => {
      if (token === "biz") return "business";
      if (token === "user") return "freelancer";
      if (token === "contributor") return "home";
      if (["catalogue", "solutions", "categories"].includes(token)) return "category";
      if (token === "shared") return "help";
      if (token === "disputes") return "support";
      return token;
    });
}

function resolveScreen(pathname, referer = "") {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  if (cleanPath === "/") return "welcome_landing_page";
  const segments = cleanPath.split("/").filter(Boolean);
  if (segments.length && SCREEN_SLUG_SET.has(segments[0])) {
    if (segments.length === 1 || (segments.length === 2 && segments[1] === "code.html")) {
      return segments[0];
    }
  }

  let refererPath = "";
  try {
    refererPath = referer ? new URL(referer).pathname : "";
  } catch {
    refererPath = "";
  }
  const refererSlug = refererPath.split("/").filter(Boolean).find((part) => SCREEN_SLUG_SET.has(part));
  const isMobileTarget = /mobile/i.test(cleanPath) || Boolean(refererSlug && refererSlug.endsWith("_mobile"));
  const mobileScreen = (desktopSlug, mobileSlug) =>
    isMobileTarget && SCREEN_SLUG_SET.has(mobileSlug) ? mobileSlug : desktopSlug;

  const explicitRoutes = [
    [/^\/biz-03b-subcategories(?:-mobile)?(?:\/|$)/, "business_subcategory_listing", "business_subcategory_listing_mobile"],
    [/^\/biz-03c-templates(?:\/|$)/, "business_templates_gallery_editorial_masonry", "business_templates_gallery_editorial_masonry_mobile"],
    [/^\/biz-03d-templates-gallery(?:\/|$)/, "business_templates_gallery_editorial_masonry", "business_templates_gallery_editorial_masonry_mobile"],
    [/^\/biz-(?:05b|07)-contributor-profile(?:\/|$)/, "business_contributor_profile", "business_contributor_profile_mobile"],
    [/^\/biz-07-workspace(?:\/|$)/, "business_requirement_details_workspace", "business_requirement_details_workspace_mobile"],
    [/^\/biz-08-review-proposals(?:\/|$)/, "business_review_proposals", "business_review_proposals_mobile"],
    [/^\/biz-09c-requirement-details-workspace(?:\/|$)/, "business_requirement_details_workspace", "business_requirement_details_workspace_mobile"],
    [/^\/biz-11-notifications(?:-mobile)?(?:\/|$)/, "notification_pop_up", "notification_pop_up_mobile"],
    [/^\/user-11-notifications(?:-mobile)?(?:\/|$)/, "notification_pop_up", "notification_pop_up_mobile"],
    [/^\/biz-13-messages(?:\/|$)/, "inbox_messaging_centre", "inbox_messaging_centre"],
    [/^\/user-02-messages(?:\/|$)/, "freelancer_messaging_centre", "freelancer_messaging_centre"],
    [/^\/user-02-msg-mobile(?:\/|$)/, "freelancer_messaging_centre", "freelancer_messaging_centre"]
  ];
  for (const [pattern, desktopSlug, mobileSlug] of explicitRoutes) {
    if (!pattern.test(cleanPath)) continue;
    if (cleanPath.startsWith("/biz-07-workspace") && refererSlug && refererSlug.startsWith("business_instant_connect")) {
      return mobileScreen("business_contributor_profile", "business_contributor_profile_mobile");
    }
    return mobileScreen(desktopSlug, mobileSlug);
  }

  const canonicalParent = SCREEN_SLUG_SET.has(segments[0]) ? segments[0] : null;
  const targetPath = canonicalParent ? segments.slice(1).join("/") : cleanPath;
  const targetTokens = new Set(routeTokens(targetPath));
  if (!targetTokens.size) return null;

  let bestSlug = null;
  let bestScore = 0;
  for (const slug of SCREEN_SLUGS) {
    const slugTokens = new Set(routeTokens(slug));
    const matches = [...targetTokens].filter((token) => slugTokens.has(token)).length;
    if (!matches) continue;

    let score = (matches / targetTokens.size) + (matches / slugTokens.size);
    if (isMobileTarget === slug.endsWith("_mobile")) score += 1.5;
    if (!isMobileTarget && slug.endsWith("_mobile")) score -= 0.75;
    if (refererSlug && refererSlug.startsWith("business_") && slug.startsWith("business_")) score += 0.1;
    if (refererSlug && refererSlug.startsWith("freelancer_") && slug.startsWith("freelancer_")) score += 0.1;
    if (score > bestScore) {
      bestSlug = slug;
      bestScore = score;
    }
  }
  return bestScore >= 0.9 ? bestSlug : canonicalParent;
}

class APIError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function now() {
  return new Date().toISOString();
}

function createDatabase(databasePath) {
  if (databasePath !== ":memory:") fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 10000;");
  if (databasePath !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('business', 'contributor')),
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      execution_type TEXT NOT NULL CHECK (execution_type IN ('instant', 'project', 'contract')),
      budget INTEGER NOT NULL CHECK (budget BETWEEN 1 AND 10000000),
      status TEXT NOT NULL CHECK (status IN ('active', 'in_progress', 'submitted', 'revision_requested', 'completed')),
      assigned_contributor TEXT REFERENCES users(id),
      deliverable TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, created_at);
    CREATE INDEX IF NOT EXISTS jobs_business ON jobs(business_id, created_at);
    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      contributor_id TEXT NOT NULL REFERENCES users(id),
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'rejected')),
      created_at TEXT NOT NULL,
      UNIQUE(job_id, contributor_id)
    );
    CREATE INDEX IF NOT EXISTS applications_job ON applications(job_id, created_at);
  `);
  return db;
}

function passwordDigest(password, salt = crypto.randomBytes(16)) {
  const digest = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, "sha256");
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${salt.toString("hex")}$${digest.toString("hex")}`;
}

function passwordMatches(password, encoded) {
  const [algorithm, iterations, saltHex, digestHex] = encoded.split("$");
  if (algorithm !== "pbkdf2_sha256" || !/^\d+$/.test(iterations || "")) return false;
  const expected = Buffer.from(digestHex || "", "hex");
  const actual = crypto.pbkdf2Sync(password, Buffer.from(saltHex, "hex"), Number(iterations), expected.length, "sha256");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function jsonResponse(res, status, value, headers = {}) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    ...securityHeaders(),
    ...headers
  });
  res.end(body);
}

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "Cache-Control": "no-store"
  };
}

function screenSecurityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self' https: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' https: data:; connect-src 'self' https:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    "Cache-Control": "no-store"
  };
}

function cookieValue(req) {
  const entry = (req.headers.cookie || "").split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  return entry ? decodeURIComponent(entry.slice(SESSION_COOKIE.length + 1)) : null;
}

function sessionCookie(token, secure) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? "; Secure" : ""}`;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const type = req.headers["content-type"] || "";
    if (!type.toLowerCase().includes("application/json")) {
      reject(new APIError(415, "Content-Type must be application/json."));
      req.resume();
      return;
    }
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1000000) {
        reject(new APIError(413, "Request body is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!value || Array.isArray(value) || typeof value !== "object") {
          reject(new APIError(400, "JSON object expected."));
        } else {
          resolve(value);
        }
      } catch {
        reject(new APIError(400, "Invalid JSON."));
      }
    });
    req.on("error", reject);
  });
}

function validateOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new APIError(403, "Cross-origin requests are not allowed.");
  }
  if (originHost.toLowerCase() !== (req.headers.host || "").toLowerCase()) {
    throw new APIError(403, "Cross-origin requests are not allowed.");
  }
}

function createApplication(options = {}) {
  const databasePath = options.databasePath || process.env.CYGENIX_DATABASE || path.join(ROOT, "data", "cygenix.sqlite3");
  const secureCookie = options.secureCookie ?? ["1", "true", "yes"].includes((process.env.CYGENIX_SECURE_COOKIE || "").toLowerCase());
  const db = createDatabase(databasePath);

  function currentUser(req, required = true) {
    const token = cookieValue(req);
    if (token) {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const user = db.prepare(`
        SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ? AND sessions.expires_at > ?
      `).get(tokenHash, now());
      if (user) return user;
    }
    if (required) throw new APIError(401, "Please sign in to continue.");
    return null;
  }

  function createSession(userId) {
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now());
    db.prepare("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(tokenHash, userId, expires);
    return sessionCookie(token, secureCookie);
  }

  function getJob(jobId) {
    const job = db.prepare(`
      SELECT jobs.*, users.name AS business_name,
        (SELECT COUNT(*) FROM applications WHERE applications.job_id = jobs.id) AS applicant_count
      FROM jobs JOIN users ON users.id = jobs.business_id WHERE jobs.id = ?
    `).get(jobId);
    if (!job) throw new APIError(404, "Requirement not found.");
    return job;
  }

  function jobJson(job, user, detail = false) {
    const result = {
      id: job.id, business_id: job.business_id, business_name: job.business_name,
      title: job.title, description: job.description, category: job.category,
      execution_type: job.execution_type, budget: job.budget, status: job.status,
      assigned_contributor: job.assigned_contributor, assigned_to: job.assigned_contributor,
      deliverable: job.deliverable, created_at: job.created_at, updated_at: job.updated_at,
      applicant_count: job.applicant_count
    };
    if (user.role === "contributor") {
      result.my_application = db.prepare(
        "SELECT id, status FROM applications WHERE job_id = ? AND contributor_id = ?"
      ).get(job.id, user.id) || null;
    }
    if (detail && user.role === "business" && job.business_id === user.id) {
      result.applications = db.prepare(`
        SELECT applications.id, applications.contributor_id, users.name AS contributor_name,
          applications.message, applications.status, applications.created_at
        FROM applications JOIN users ON users.id = applications.contributor_id
        WHERE applications.job_id = ? ORDER BY applications.created_at
      `).all(job.id);
    }
    return result;
  }

  function transaction(operation) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  async function handle(req, res) {
    try {
      const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const pathname = decodeURIComponent(url.pathname);
      if (req.method === "GET" && pathname === "/health") {
        db.prepare("SELECT 1").get();
        jsonResponse(res, 200, { status: "ok" });
        return;
      }
      if (req.method === "GET" && STATIC_FILES[pathname]) {
        const [filename, contentType] = STATIC_FILES[pathname];
        const body = fs.readFileSync(path.join(ROOT, filename));
        res.writeHead(200, {
          "Content-Type": contentType, "Content-Length": body.length, ...securityHeaders()
        });
        res.end(body);
        return;
      }
      if (req.method === "GET" && !pathname.startsWith("/api/")) {
        const pathSegments = pathname.split("/").filter(Boolean);
        if (pathSegments.length === 1 && SCREEN_SLUG_SET.has(pathSegments[0]) && !url.pathname.endsWith("/")) {
          res.writeHead(308, { Location: `${pathname}/`, "Cache-Control": "no-store" });
          res.end();
          return;
        }
        const slug = resolveScreen(pathname, req.headers.referer || "");
        if (!slug) {
          jsonResponse(res, 404, { error: "Page not found." });
          return;
        }
        let html = fs.readFileSync(path.join(ROOT, slug, "code.html"), "utf8");
        html = html.replace(/<\/body\s*>/i, '<script src="/screen-bridge.js" defer></script></body>');
        const body = Buffer.from(html);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": body.length,
          ...screenSecurityHeaders()
        });
        res.end(body);
        return;
      }
      if (!pathname.startsWith("/api/")) {
        jsonResponse(res, 404, { error: "Page not found." });
        return;
      }

      if (req.method === "GET" && pathname === "/api/me") {
        const user = currentUser(req, false);
        jsonResponse(res, 200, { user: user ? publicUser(user) : null });
        return;
      }
      if (req.method === "GET" && pathname === "/api/jobs") {
        const user = currentUser(req);
        const jobs = user.role === "business"
          ? db.prepare(`
            SELECT jobs.*, users.name AS business_name,
              (SELECT COUNT(*) FROM applications WHERE applications.job_id = jobs.id) AS applicant_count
            FROM jobs JOIN users ON users.id = jobs.business_id
            WHERE jobs.business_id = ? ORDER BY jobs.created_at DESC
          `).all(user.id)
          : db.prepare(`
            SELECT jobs.*, users.name AS business_name,
              (SELECT COUNT(*) FROM applications WHERE applications.job_id = jobs.id) AS applicant_count
            FROM jobs JOIN users ON users.id = jobs.business_id
            WHERE jobs.status = 'active' OR jobs.assigned_contributor = ? OR EXISTS (
              SELECT 1 FROM applications WHERE applications.job_id = jobs.id AND applications.contributor_id = ?
            ) ORDER BY jobs.created_at DESC
          `).all(user.id, user.id);
        jsonResponse(res, 200, { jobs: jobs.map((job) => jobJson(job, user)) });
        return;
      }
      const detailMatch = pathname.match(/^\/api\/jobs\/([0-9a-f-]{36})$/i);
      if (req.method === "GET" && detailMatch) {
        const user = currentUser(req);
        const job = getJob(detailMatch[1]);
        const canView = job.business_id === user.id || job.assigned_contributor === user.id ||
          (user.role === "contributor" && job.status === "active") ||
          (user.role === "contributor" && Boolean(db.prepare(
            "SELECT 1 FROM applications WHERE job_id = ? AND contributor_id = ?"
          ).get(job.id, user.id)));
        if (!canView) throw new APIError(404, "Requirement not found.");
        jsonResponse(res, 200, jobJson(job, user, true));
        return;
      }
      if (req.method !== "POST") throw new APIError(404, "Endpoint not found.");

      validateOrigin(req);
      const data = await readJson(req);
      if (pathname === "/api/register") {
        const name = typeof data.name === "string" ? data.name.trim() : "";
        const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
        const password = data.password;
        if (typeof password !== "string" || password.length < 10 || password.length > 128) {
          throw new APIError(400, "Password must be between 10 and 128 characters.");
        }
        if (name.length < 2 || name.length > 80) throw new APIError(400, "Name must be between 2 and 80 characters.");
        if (email.length > 254 || !EMAIL_RE.test(email)) throw new APIError(400, "Enter a valid email address.");
        if (!["business", "contributor"].includes(data.role)) throw new APIError(400, "Choose a valid account type.");
        const userId = crypto.randomUUID();
        try {
          db.prepare("INSERT INTO users(id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(userId, name, email, passwordDigest(password), data.role, now());
        } catch (error) {
          if (String(error.message).includes("UNIQUE")) throw new APIError(409, "An account with that email already exists.");
          throw error;
        }
        const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
        jsonResponse(res, 201, { user: publicUser(user) }, { "Set-Cookie": createSession(userId) });
        return;
      }

      if (pathname === "/api/login") {
        const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
        const password = data.password;
        if (typeof password !== "string" || email.length > 254 || !EMAIL_RE.test(email)) {
          throw new APIError(401, "Email or password is incorrect.");
        }
        const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
        if (!user || !passwordMatches(password, user.password_hash)) {
          throw new APIError(401, "Email or password is incorrect.");
        }
        jsonResponse(res, 200, { user: publicUser(user) }, { "Set-Cookie": createSession(user.id) });
        return;
      }

      if (pathname === "/api/logout") {
        const token = cookieValue(req);
        if (token) {
          const hash = crypto.createHash("sha256").update(token).digest("hex");
          db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash);
        }
        jsonResponse(res, 200, { ok: true }, { "Set-Cookie": `${sessionCookie("", secureCookie)}; Max-Age=0` });
        return;
      }

      const user = currentUser(req);
      if (pathname === "/api/jobs") {
        if (user.role !== "business") throw new APIError(403, "Only business accounts can post requirements.");
        const title = typeof data.title === "string" ? data.title.trim() : "";
        const description = typeof data.description === "string" ? data.description.trim() : "";
        const category = typeof data.category === "string" ? data.category.trim() : "";
        const budget = data.budget;
        if (title.length < 5 || title.length > 120) throw new APIError(400, "Title must be between 5 and 120 characters.");
        if (description.length < 30 || description.length > 5000) throw new APIError(400, "Description must be between 30 and 5,000 characters.");
        if (category.length < 2 || category.length > 40) throw new APIError(400, "Choose a valid category.");
        if (!["instant", "project", "contract"].includes(data.execution_type)) throw new APIError(400, "Choose a valid execution type.");
        if (!Number.isSafeInteger(budget) || budget < 1 || budget > 10000000) {
          throw new APIError(400, "Budget must be a whole number between 1 and 10,000,000 credits.");
        }
        const jobId = crypto.randomUUID();
        const timestamp = now();
        db.prepare(`
          INSERT INTO jobs(id, business_id, title, description, category, execution_type, budget, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
        `).run(jobId, user.id, title, description, category, data.execution_type, budget, timestamp, timestamp);
        jsonResponse(res, 201, { id: jobId });
        return;
      }

      const actionMatch = pathname.match(/^\/api\/jobs\/([0-9a-f-]{36})\/(apply|award|submit|review)$/i);
      if (!actionMatch) throw new APIError(404, "Endpoint not found.");
      const [, jobId, action] = actionMatch;

      if (action === "apply") {
        if (user.role !== "contributor") throw new APIError(403, "Only contributor accounts can apply.");
        const message = typeof data.message === "string" ? data.message.trim() : "";
        if (message.length < 20 || message.length > 2000) throw new APIError(400, "Application note must be between 20 and 2,000 characters.");
        const job = getJob(jobId);
        if (job.status !== "active") throw new APIError(409, "This requirement is no longer open.");
        if (job.business_id === user.id) throw new APIError(403, "You cannot apply to your own requirement.");
        try {
          db.prepare("INSERT INTO applications(id, job_id, contributor_id, message, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)")
            .run(crypto.randomUUID(), jobId, user.id, message, now());
        } catch (error) {
          if (String(error.message).includes("UNIQUE")) throw new APIError(409, "You have already applied to this requirement.");
          throw error;
        }
        jsonResponse(res, 201, { ok: true });
        return;
      }

      if (action === "award") {
        if (user.role !== "business") throw new APIError(403, "Only the business owner can select an applicant.");
        if (typeof data.contributor_id !== "string") throw new APIError(404, "Pending application not found.");
        transaction(() => {
          const job = getJob(jobId);
          if (job.business_id !== user.id) throw new APIError(404, "Requirement not found.");
          if (job.status !== "active") throw new APIError(409, "This requirement is no longer open.");
          const application = db.prepare(
            "SELECT id FROM applications WHERE job_id = ? AND contributor_id = ? AND status = 'pending'"
          ).get(jobId, data.contributor_id);
          if (!application) throw new APIError(404, "Pending application not found.");
          db.prepare("UPDATE jobs SET status = 'in_progress', assigned_contributor = ?, updated_at = ? WHERE id = ? AND status = 'active'")
            .run(data.contributor_id, now(), jobId);
          db.prepare("UPDATE applications SET status = CASE WHEN contributor_id = ? THEN 'accepted' ELSE 'rejected' END WHERE job_id = ?")
            .run(data.contributor_id, jobId);
        });
        jsonResponse(res, 200, { ok: true });
        return;
      }

      if (action === "submit") {
        if (user.role !== "contributor") throw new APIError(403, "Only the selected contributor can submit work.");
        const deliverable = typeof data.deliverable === "string" ? data.deliverable.trim() : "";
        if (deliverable.length < 20 || deliverable.length > 5000) throw new APIError(400, "Deliverable must be between 20 and 5,000 characters.");
        const job = getJob(jobId);
        if (job.assigned_contributor !== user.id) throw new APIError(404, "Requirement not found.");
        if (!["in_progress", "revision_requested"].includes(job.status)) throw new APIError(409, "This requirement is not accepting a submission.");
        db.prepare("UPDATE jobs SET status = 'submitted', deliverable = ?, updated_at = ? WHERE id = ?")
          .run(deliverable, now(), jobId);
        jsonResponse(res, 200, { ok: true });
        return;
      }

      if (action === "review") {
        if (user.role !== "business") throw new APIError(403, "Only the business owner can review work.");
        if (!["approve", "revise"].includes(data.decision)) throw new APIError(400, "Choose approve or revise.");
        const job = getJob(jobId);
        if (job.business_id !== user.id) throw new APIError(404, "Requirement not found.");
        if (job.status !== "submitted") throw new APIError(409, "There is no deliverable to review.");
        db.prepare("UPDATE jobs SET status = ?, updated_at = ? WHERE id = ?")
          .run(data.decision === "approve" ? "completed" : "revision_requested", now(), jobId);
        jsonResponse(res, 200, { ok: true });
        return;
      }

      throw new APIError(404, "Endpoint not found.");
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      if (error instanceof APIError) {
        jsonResponse(res, error.status, { error: error.message });
        return;
      }
      console.error("Request failed:", error);
      jsonResponse(res, 500, { error: "The server could not complete this request." });
    }
  }

  return {
    server: http.createServer((req, res) => void handle(req, res)),
    close() { db.close(); }
  };
}

if (require.main === module) {
  const host = process.env.CYGENIX_HOST || "127.0.0.1";
  const port = Number(process.env.PORT || process.env.CYGENIX_PORT || 8000);
  const app = createApplication();
  app.server.listen(port, host, () => {
    console.log(`CyGenix MVP listening on http://${host}:${port}`);
  });
  const shutdown = () => app.server.close(() => {
    app.close();
    process.exit(0);
  });
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

module.exports = { createApplication };
