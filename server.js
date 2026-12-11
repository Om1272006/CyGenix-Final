"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const ROOT = __dirname;
const SESSION_COOKIE = "cygenix_session";
const SESSION_DAYS = 7;
const DEFAULT_AI_MODEL = "@cf/meta/llama-3.1-8b-instruct";
const PBKDF2_ITERATIONS = 310000;
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/;
const MAX_AI_MESSAGES = 12;
const MAX_AI_MESSAGE_LENGTH = 4000;
const MAX_AI_CONTEXT_LENGTH = 24000;
const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;
const DEFAULT_PROBLEM_SOLUTION_TYPES = ["custom_requirement", "find_contributors", "ai_advisor"];
const ALLOWED_PROBLEM_SOLUTION_TYPES = new Set([
  "custom_requirement", "find_contributors", "ai_advisor", "published_template"
]);
const CHAT_ATTACHMENT_TYPES = new Set([
  "image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf", "text/plain",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip", "audio/mpeg", "audio/mp4", "audio/webm", "video/mp4", "video/webm"
]);
const SCREEN_SLUGS = fs.readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(ROOT, entry.name, "code.html")))
  .map((entry) => entry.name);
const STATIC_FILES = {
  "/screen-bridge.js": ["screen-bridge.js", "text/javascript; charset=utf-8"],
  "/category-catalog.js": ["category-catalog.js", "text/javascript; charset=utf-8"],
  "/portal-theme.css": ["portal-theme.css", "text/css; charset=utf-8", "public, max-age=31536000, immutable"],
  "/portal-paper-texture-v2.png": ["portal-paper-texture-v2.png", "image/png", "public, max-age=31536000, immutable"]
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

function validateAIChatMessages(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_AI_MESSAGES) {
    throw new APIError(400, `Send between 1 and ${MAX_AI_MESSAGES} chat messages.`);
  }

  let totalLength = 0;
  let previousRole = "assistant";
  const messages = value.map((message) => {
    if (!message || typeof message !== "object" || Array.isArray(message) ||
      !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
      throw new APIError(400, "Each chat message must have a user or assistant role and text content.");
    }

    const content = message.content.trim();
    if (!content || content.length > MAX_AI_MESSAGE_LENGTH) {
      throw new APIError(400, `Each chat message must be between 1 and ${MAX_AI_MESSAGE_LENGTH} characters.`);
    }
    if (message.role === previousRole) {
      throw new APIError(400, "Chat messages must alternate between user and assistant.");
    }

    totalLength += content.length;
    if (totalLength > MAX_AI_CONTEXT_LENGTH) {
      throw new APIError(400, "The conversation is too long. Start a new chat and try again.");
    }
    previousRole = message.role;
    return { role: message.role, content };
  });

  if (messages[0].role !== "user" || messages[messages.length - 1].role !== "user") {
    throw new APIError(400, "The conversation must start and end with a user message.");
  }
  return messages;
}

function now() {
  return new Date().toISOString();
}

function seedCategoryDatabase(db) {
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, "category-seed.json"), "utf8"));
  if (!Array.isArray(seed.categories) || !Array.isArray(seed.customOptions)) {
    throw new Error("The category seed data has an invalid shape.");
  }

  const insertCategory = db.prepare(`
    INSERT OR IGNORE INTO business_categories(id, name, icon, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertSubcategory = db.prepare(`
    INSERT OR IGNORE INTO business_subcategories(id, category_id, slug, name, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertProblem = db.prepare(`
    INSERT OR IGNORE INTO business_problems(
      id, category_id, subcategory_id, slug, title, description, position, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?)
  `);
  const insertSolutionType = db.prepare(`
    INSERT OR IGNORE INTO business_problem_solution_types(problem_id, solution_type) VALUES (?, ?)
  `);
  const insertOption = db.prepare(`
    INSERT OR IGNORE INTO business_category_options(id, title, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const timestamp = now();

  db.exec("BEGIN IMMEDIATE");
  try {
    seed.categories.forEach((category) => {
      insertCategory.run(category.id, category.name, category.icon || "grid-2x2", category.position, timestamp, timestamp);
      category.subcategories.forEach((subcategory) => {
        insertSubcategory.run(
          subcategory.id, category.id, subcategory.slug, subcategory.name, subcategory.position, timestamp, timestamp
        );
        subcategory.problems.forEach((problem) => {
          insertProblem.run(
            problem.id, category.id, subcategory.id, problem.slug, problem.title, problem.position, timestamp, timestamp
          );
          problem.solutionTypes.forEach((solutionType) => {
            if (!ALLOWED_PROBLEM_SOLUTION_TYPES.has(solutionType)) {
              throw new Error(`Unknown category solution type: ${solutionType}`);
            }
            insertSolutionType.run(problem.id, solutionType);
          });
        });
      });
    });
    seed.customOptions.forEach((option, index) => {
      insertOption.run(option.id, option.title, index + 1, timestamp, timestamp);
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function seedSampleTemplates(db) {
  const problems = db.prepare(`
    SELECT problems.id, problems.title, subcategories.name AS subcategory_name
    FROM business_problems AS problems
    JOIN business_subcategories AS subcategories ON subcategories.id = problems.subcategory_id
    WHERE problems.is_active = 1
    ORDER BY problems.id
  `).all();
  const insertTemplate = db.prepare(`
    INSERT OR IGNORE INTO business_templates(
      id, problem_id, title, description, status, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'published', 1, ?, ?)
  `);
  const timestamp = now();

  db.exec("BEGIN IMMEDIATE");
  try {
    problems.forEach((problem) => {
      insertTemplate.run(
        `sample-${problem.id}-action-plan`,
        problem.id,
        `Sample: ${problem.title} Action Plan`,
        `TESTING SAMPLE · A starter plan for ${problem.title.toLowerCase()} in ${problem.subcategory_name}. Define a baseline, assign an owner, set weekly milestones, and review the outcome. Replace this sample content before production use.`,
        timestamp,
        timestamp
      );
      insertTemplate.run(
        `sample-${problem.id}-progress-tracker`,
        problem.id,
        `Sample: ${problem.title} Progress Tracker`,
        `TESTING SAMPLE · Example tracker for ${problem.title.toLowerCase()}. Record the owner, current status, target date, and one measurable outcome. Customize this sample before using it with a real business.`,
        timestamp,
        timestamp
      );
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function readCategoryCatalog(db, categoryId = null, includeSampleTemplates = false) {
  const categories = db.prepare(`
    SELECT categories.id, categories.name, categories.icon, categories.position,
      (SELECT COUNT(*) FROM business_subcategories
        WHERE category_id = categories.id AND is_active = 1) AS subcategory_count,
      (SELECT COUNT(*) FROM business_problems
        WHERE category_id = categories.id AND is_active = 1) AS problem_count,
      (SELECT COUNT(*) FROM business_templates JOIN business_problems
        ON business_problems.id = business_templates.problem_id
        WHERE business_problems.category_id = categories.id AND business_problems.is_active = 1
          AND business_templates.status = 'published'
          AND (business_templates.is_sample = 0 OR ? = 1)) AS template_count
    FROM business_categories AS categories
    WHERE categories.is_active = 1 AND (? IS NULL OR categories.id = ?)
    ORDER BY categories.position, categories.name COLLATE NOCASE
  `).all(Number(includeSampleTemplates), categoryId, categoryId).map((category) => ({
    ...category,
    subcategories: []
  }));
  const categoriesById = new Map(categories.map((category) => [category.id, category]));
  if (!categories.length) {
    return {
      categories,
      customOptions: db.prepare(`
        SELECT id, title FROM business_category_options WHERE is_active = 1 ORDER BY position, title
      `).all(),
      totals: { categories: 0, subcategories: 0, problems: 0, templates: 0 }
    };
  }

  const categoryIds = [...categoriesById.keys()];
  const placeholders = categoryIds.map(() => "?").join(",");
  const subcategories = db.prepare(`
    SELECT subcategories.id, subcategories.category_id, subcategories.slug, subcategories.name,
      subcategories.position,
      (SELECT COUNT(*) FROM business_problems
        WHERE subcategory_id = subcategories.id AND is_active = 1) AS problem_count,
      (SELECT COUNT(*) FROM business_templates JOIN business_problems
        ON business_problems.id = business_templates.problem_id
        WHERE business_problems.subcategory_id = subcategories.id AND business_problems.is_active = 1
          AND business_templates.status = 'published'
          AND (business_templates.is_sample = 0 OR ? = 1)) AS template_count
    FROM business_subcategories AS subcategories
    WHERE subcategories.is_active = 1 AND subcategories.category_id IN (${placeholders})
    ORDER BY subcategories.position, subcategories.name COLLATE NOCASE
  `).all(Number(includeSampleTemplates), ...categoryIds).map((subcategory) => ({
    ...subcategory,
    problems: []
  }));
  const subcategoriesById = new Map(subcategories.map((subcategory) => [subcategory.id, subcategory]));
  subcategories.forEach((subcategory) => categoriesById.get(subcategory.category_id).subcategories.push(subcategory));

  const problemRows = db.prepare(`
    SELECT id, category_id, subcategory_id, slug, title, description, position,
      (SELECT COUNT(*) FROM business_templates
        WHERE problem_id = business_problems.id AND status = 'published'
          AND (is_sample = 0 OR ? = 1)) AS template_count
    FROM business_problems
    WHERE is_active = 1 AND category_id IN (${placeholders})
    ORDER BY position, title COLLATE NOCASE
  `).all(Number(includeSampleTemplates), ...categoryIds).map((problem) => ({
    ...problem,
    solution_types: [],
    templates: []
  }));
  const problemsById = new Map(problemRows.map((problem) => [problem.id, problem]));
  problemRows.forEach((problem) => subcategoriesById.get(problem.subcategory_id)?.problems.push(problem));
  const problemIds = [...problemsById.keys()];
  if (problemIds.length) {
    const problemPlaceholders = problemIds.map(() => "?").join(",");
    db.prepare(`
      SELECT problem_id, solution_type FROM business_problem_solution_types
      WHERE problem_id IN (${problemPlaceholders})
    `).all(...problemIds).forEach(({ problem_id, solution_type }) => {
      problemsById.get(problem_id).solution_types.push(solution_type);
    });
    db.prepare(`
      SELECT id, problem_id, title, description, is_sample
      FROM business_templates
      WHERE status = 'published' AND (is_sample = 0 OR ? = 1)
        AND problem_id IN (${problemPlaceholders})
      ORDER BY title COLLATE NOCASE
    `).all(Number(includeSampleTemplates), ...problemIds).forEach((template) => {
      const problem = problemsById.get(template.problem_id);
      problem.templates.push(template);
      if (!problem.solution_types.includes("published_template")) problem.solution_types.push("published_template");
    });
  }

  const customOptions = db.prepare(`
    SELECT id, title FROM business_category_options WHERE is_active = 1 ORDER BY position, title
  `).all();
  return {
    categories,
    customOptions,
    totals: {
      categories: categories.length,
      subcategories: categories.reduce((total, category) => total + category.subcategory_count, 0),
      problems: categories.reduce((total, category) => total + category.problem_count, 0),
      templates: categories.reduce((total, category) => total + category.template_count, 0)
    }
  };
}

function categorySlug(value) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function categoryText(value, field, maxLength, required = true) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string") throw new APIError(400, `${field} must be text.`);
  const text = value.trim();
  if ((required && !text) || text.length > maxLength) {
    throw new APIError(400, `${field} must be ${required ? "non-empty and " : ""}at most ${maxLength} characters.`);
  }
  return text;
}

function categoryPosition(value, fallback = 0) {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 0 || value > 1000000) {
    throw new APIError(400, "position must be an integer between 0 and 1000000.");
  }
  return value;
}

function requireCategoryAdmin(req, configuredToken) {
  if (!configuredToken) {
    throw new APIError(503, "Category administration is disabled. Configure CYGENIX_CATEGORY_ADMIN_TOKEN.");
  }
  const match = (req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw new APIError(401, "A category admin Bearer token is required.");
  const supplied = Buffer.from(match[1]);
  const expected = Buffer.from(configuredToken);
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
    throw new APIError(403, "The category admin token is invalid.");
  }
}

function handleCategoryAdmin(db, method, pathname, data) {
  const categoryPath = pathname.match(/^\/api\/admin\/categories\/([^/]+)$/);
  const subcategoryCollectionPath = pathname.match(/^\/api\/admin\/categories\/([^/]+)\/subcategories$/);
  const subcategoryPath = pathname.match(/^\/api\/admin\/subcategories\/([^/]+)$/);
  const problemCollectionPath = pathname.match(/^\/api\/admin\/subcategories\/([^/]+)\/problems$/);
  const problemPath = pathname.match(/^\/api\/admin\/problems\/([^/]+)$/);
  const templateCollectionPath = pathname.match(/^\/api\/admin\/problems\/([^/]+)\/templates$/);
  const templatePath = pathname.match(/^\/api\/admin\/templates\/([^/]+)$/);
  const optionPath = pathname.match(/^\/api\/admin\/options(?:\/([^/]+))?$/);
  const timestamp = now();

  if (pathname === "/api/admin/categories" && method === "POST") {
    const name = categoryText(data.name, "name", 120);
    const id = categorySlug(name);
    if (!id) throw new APIError(400, "name must contain letters or numbers.");
    if (db.prepare("SELECT id FROM business_categories WHERE id = ?").get(id)) {
      throw new APIError(409, "A category with this name already exists.");
    }
    db.prepare(`
      INSERT INTO business_categories(id, name, icon, position, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name, categoryText(data.icon || "grid-2x2", "icon", 64), categoryPosition(data.position), timestamp, timestamp);
    return { status: 201, body: { category: db.prepare("SELECT id, name, icon, position FROM business_categories WHERE id = ?").get(id) } };
  }
  if (categoryPath && method === "PATCH") {
    const current = db.prepare("SELECT * FROM business_categories WHERE id = ? AND is_active = 1").get(categoryPath[1]);
    if (!current) throw new APIError(404, "Category not found.");
    const name = categoryText(data.name, "name", 120, false) ?? current.name;
    const icon = categoryText(data.icon, "icon", 64, false) ?? current.icon;
    const position = categoryPosition(data.position, current.position);
    db.prepare("UPDATE business_categories SET name = ?, icon = ?, position = ?, updated_at = ? WHERE id = ?")
      .run(name, icon, position, timestamp, current.id);
    return { status: 200, body: { category: { id: current.id, name, icon, position } } };
  }
  if (categoryPath && method === "DELETE") {
    const result = db.prepare("UPDATE business_categories SET is_active = 0, updated_at = ? WHERE id = ? AND is_active = 1")
      .run(timestamp, categoryPath[1]);
    if (!result.changes) throw new APIError(404, "Category not found.");
    return { status: 200, body: { ok: true } };
  }
  if (subcategoryCollectionPath && method === "POST") {
    const category = db.prepare("SELECT id FROM business_categories WHERE id = ? AND is_active = 1").get(subcategoryCollectionPath[1]);
    if (!category) throw new APIError(404, "Category not found.");
    const name = categoryText(data.name, "name", 120);
    const slug = categorySlug(categoryText(data.slug || name, "slug", 120));
    if (!slug) throw new APIError(400, "slug must contain letters or numbers.");
    const id = `${category.id}--${slug}`;
    if (db.prepare("SELECT id FROM business_subcategories WHERE category_id = ? AND slug = ?").get(category.id, slug)) {
      throw new APIError(409, "A subcategory with this name already exists.");
    }
    db.prepare(`
      INSERT INTO business_subcategories(id, category_id, slug, name, position, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, category.id, slug, name, categoryPosition(data.position), timestamp, timestamp);
    return { status: 201, body: { subcategory: { id, category_id: category.id, slug, name, position: categoryPosition(data.position) } } };
  }
  if (subcategoryPath && method === "PATCH") {
    const current = db.prepare("SELECT * FROM business_subcategories WHERE id = ? AND is_active = 1").get(subcategoryPath[1]);
    if (!current) throw new APIError(404, "Subcategory not found.");
    const name = categoryText(data.name, "name", 120, false) ?? current.name;
    const slug = data.slug === undefined ? current.slug : categorySlug(categoryText(data.slug, "slug", 120));
    if (!slug) throw new APIError(400, "slug must contain letters or numbers.");
    const collision = db.prepare("SELECT id FROM business_subcategories WHERE category_id = ? AND slug = ? AND id != ?")
      .get(current.category_id, slug, current.id);
    if (collision) throw new APIError(409, "A subcategory with this slug already exists.");
    const position = categoryPosition(data.position, current.position);
    db.prepare("UPDATE business_subcategories SET slug = ?, name = ?, position = ?, updated_at = ? WHERE id = ?")
      .run(slug, name, position, timestamp, current.id);
    return { status: 200, body: { subcategory: { id: current.id, category_id: current.category_id, slug, name, position } } };
  }
  if (subcategoryPath && method === "DELETE") {
    const result = db.prepare("UPDATE business_subcategories SET is_active = 0, updated_at = ? WHERE id = ? AND is_active = 1")
      .run(timestamp, subcategoryPath[1]);
    if (!result.changes) throw new APIError(404, "Subcategory not found.");
    return { status: 200, body: { ok: true } };
  }
  if (problemCollectionPath && method === "POST") {
    const subcategory = db.prepare(`
      SELECT id, category_id FROM business_subcategories WHERE id = ? AND is_active = 1
    `).get(problemCollectionPath[1]);
    if (!subcategory) throw new APIError(404, "Subcategory not found.");
    const title = categoryText(data.title, "title", 240);
    const slug = categorySlug(categoryText(data.slug || title, "slug", 160));
    if (!slug) throw new APIError(400, "slug must contain letters or numbers.");
    const id = `${subcategory.id}--${slug}`;
    const solutionTypes = data.solution_types === undefined ? DEFAULT_PROBLEM_SOLUTION_TYPES : data.solution_types;
    if (!Array.isArray(solutionTypes) || solutionTypes.some((type) =>
      typeof type !== "string" || !ALLOWED_PROBLEM_SOLUTION_TYPES.has(type) || type === "published_template"
    )) {
      throw new APIError(400, "solution_types must contain supported non-template solution types.");
    }
    if (new Set(solutionTypes).size !== solutionTypes.length) throw new APIError(400, "solution_types cannot contain duplicates.");
    if (db.prepare("SELECT id FROM business_problems WHERE subcategory_id = ? AND slug = ?").get(subcategory.id, slug)) {
      throw new APIError(409, "A problem with this slug already exists.");
    }
    db.prepare(`
      INSERT INTO business_problems(id, category_id, subcategory_id, slug, title, description, position, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, subcategory.category_id, subcategory.id, slug, title,
      categoryText(data.description || "", "description", 2000, false) || "",
      categoryPosition(data.position), timestamp, timestamp
    );
    const addType = db.prepare("INSERT INTO business_problem_solution_types(problem_id, solution_type) VALUES (?, ?)");
    solutionTypes.forEach((type) => addType.run(id, type));
    return { status: 201, body: { problem: db.prepare("SELECT * FROM business_problems WHERE id = ?").get(id) } };
  }
  if (problemPath && method === "PATCH") {
    const current = db.prepare("SELECT * FROM business_problems WHERE id = ? AND is_active = 1").get(problemPath[1]);
    if (!current) throw new APIError(404, "Problem not found.");
    const title = categoryText(data.title, "title", 240, false) ?? current.title;
    const description = categoryText(data.description, "description", 2000, false) ?? current.description;
    const position = categoryPosition(data.position, current.position);
    let types;
    if (data.solution_types !== undefined) {
      types = data.solution_types;
      if (!Array.isArray(types) || types.some((type) =>
        typeof type !== "string" || !ALLOWED_PROBLEM_SOLUTION_TYPES.has(type) || type === "published_template"
      ) || new Set(types).size !== types.length) {
        throw new APIError(400, "solution_types must contain unique supported non-template solution types.");
      }
    }
    db.prepare("UPDATE business_problems SET title = ?, description = ?, position = ?, updated_at = ? WHERE id = ?")
      .run(title, description, position, timestamp, current.id);
    if (types) {
      db.prepare("DELETE FROM business_problem_solution_types WHERE problem_id = ? AND solution_type != 'published_template'")
        .run(current.id);
      const addType = db.prepare("INSERT INTO business_problem_solution_types(problem_id, solution_type) VALUES (?, ?)");
      types.forEach((type) => addType.run(current.id, type));
    }
    return { status: 200, body: { problem: db.prepare("SELECT * FROM business_problems WHERE id = ?").get(current.id) } };
  }
  if (problemPath && method === "DELETE") {
    const result = db.prepare("UPDATE business_problems SET is_active = 0, updated_at = ? WHERE id = ? AND is_active = 1")
      .run(timestamp, problemPath[1]);
    if (!result.changes) throw new APIError(404, "Problem not found.");
    return { status: 200, body: { ok: true } };
  }
  if (templateCollectionPath && method === "POST") {
    const problem = db.prepare("SELECT id FROM business_problems WHERE id = ? AND is_active = 1").get(templateCollectionPath[1]);
    if (!problem) throw new APIError(404, "Problem not found.");
    const title = categoryText(data.title, "title", 200);
    const description = categoryText(data.description || "", "description", 2000, false) || "";
    const status = data.status === undefined ? "draft" : data.status;
    if (!["draft", "published", "archived"].includes(status)) throw new APIError(400, "status must be draft, published, or archived.");
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO business_templates(id, problem_id, title, description, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, problem.id, title, description, status, timestamp, timestamp);
    return { status: 201, body: { template: { id, problem_id: problem.id, title, description, status } } };
  }
  if (templatePath && method === "PATCH") {
    const current = db.prepare("SELECT * FROM business_templates WHERE id = ?").get(templatePath[1]);
    if (!current) throw new APIError(404, "Template not found.");
    const title = categoryText(data.title, "title", 200, false) ?? current.title;
    const description = categoryText(data.description, "description", 2000, false) ?? current.description;
    const status = data.status === undefined ? current.status : data.status;
    if (!["draft", "published", "archived"].includes(status)) throw new APIError(400, "status must be draft, published, or archived.");
    db.prepare("UPDATE business_templates SET title = ?, description = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(title, description, status, timestamp, current.id);
    return { status: 200, body: { template: { id: current.id, problem_id: current.problem_id, title, description, status } } };
  }
  if (templatePath && method === "DELETE") {
    const result = db.prepare("DELETE FROM business_templates WHERE id = ?").run(templatePath[1]);
    if (!result.changes) throw new APIError(404, "Template not found.");
    return { status: 200, body: { ok: true } };
  }
  if (optionPath && method === "POST" && !optionPath[1]) {
    const title = categoryText(data.title, "title", 160);
    const id = categorySlug(title);
    if (!id) throw new APIError(400, "title must contain letters or numbers.");
    if (db.prepare("SELECT id FROM business_category_options WHERE id = ?").get(id)) {
      throw new APIError(409, "A custom option with this title already exists.");
    }
    const position = categoryPosition(data.position);
    db.prepare(`
      INSERT INTO business_category_options(id, title, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
    `).run(id, title, position, timestamp, timestamp);
    return { status: 201, body: { option: { id, title, position } } };
  }
  if (optionPath && optionPath[1] && method === "PATCH") {
    const current = db.prepare("SELECT * FROM business_category_options WHERE id = ? AND is_active = 1").get(optionPath[1]);
    if (!current) throw new APIError(404, "Custom option not found.");
    const title = categoryText(data.title, "title", 160, false) ?? current.title;
    const position = categoryPosition(data.position, current.position);
    db.prepare("UPDATE business_category_options SET title = ?, position = ?, updated_at = ? WHERE id = ?")
      .run(title, position, timestamp, current.id);
    return { status: 200, body: { option: { id: current.id, title, position } } };
  }
  if (optionPath && optionPath[1] && method === "DELETE") {
    const result = db.prepare("UPDATE business_category_options SET is_active = 0, updated_at = ? WHERE id = ? AND is_active = 1")
      .run(timestamp, optionPath[1]);
    if (!result.changes) throw new APIError(404, "Custom option not found.");
    return { status: 200, body: { ok: true } };
  }
  throw new APIError(404, "Category administration endpoint not found.");
}

function createDatabase(databasePath, enableSampleTemplates = false) {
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
    CREATE TABLE IF NOT EXISTS connections (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contributor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(business_id, contributor_id)
    );
    CREATE INDEX IF NOT EXISTS connections_business ON connections(business_id, created_at);
    CREATE INDEX IF NOT EXISTS connections_contributor ON connections(contributor_id, created_at);
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id),
      content TEXT NOT NULL DEFAULT '',
      attachment_name TEXT,
      attachment_type TEXT,
      attachment_data BLOB,
      created_at TEXT NOT NULL,
      CHECK (content != '' OR attachment_data IS NOT NULL)
    );
    CREATE INDEX IF NOT EXISTS messages_connection ON messages(connection_id, created_at);
    CREATE TABLE IF NOT EXISTS business_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'grid-2x2',
      position INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS business_subcategories (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES business_categories(id),
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(category_id, slug)
    );
    CREATE INDEX IF NOT EXISTS business_subcategories_category
      ON business_subcategories(category_id, is_active, position);
    CREATE TABLE IF NOT EXISTS business_problems (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES business_categories(id),
      subcategory_id TEXT NOT NULL REFERENCES business_subcategories(id),
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(subcategory_id, slug)
    );
    CREATE INDEX IF NOT EXISTS business_problems_category
      ON business_problems(category_id, is_active, position);
    CREATE INDEX IF NOT EXISTS business_problems_subcategory
      ON business_problems(subcategory_id, is_active, position);
    CREATE TABLE IF NOT EXISTS business_problem_solution_types (
      problem_id TEXT NOT NULL REFERENCES business_problems(id) ON DELETE CASCADE,
      solution_type TEXT NOT NULL CHECK (
        solution_type IN ('custom_requirement', 'find_contributors', 'ai_advisor', 'published_template')
      ),
      PRIMARY KEY(problem_id, solution_type)
    );
    CREATE TABLE IF NOT EXISTS business_templates (
      id TEXT PRIMARY KEY,
      problem_id TEXT NOT NULL REFERENCES business_problems(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
      is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS business_templates_problem
      ON business_templates(problem_id, status);
    CREATE TABLE IF NOT EXISTS business_category_options (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const templateColumns = db.prepare("PRAGMA table_info(business_templates)").all();
  if (!templateColumns.some((column) => column.name === "is_sample")) {
    db.exec("ALTER TABLE business_templates ADD COLUMN is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0, 1))");
  }
  seedCategoryDatabase(db);
  if (enableSampleTemplates) seedSampleTemplates(db);
  const awardedJobs = db.prepare(`
    SELECT business_id, assigned_contributor, MIN(created_at) AS created_at
    FROM jobs
    WHERE assigned_contributor IS NOT NULL
    GROUP BY business_id, assigned_contributor
  `).all();
  const addConnection = db.prepare(`
    INSERT OR IGNORE INTO connections(id, business_id, contributor_id, created_at)
    VALUES (?, ?, ?, ?)
  `);
  awardedJobs.forEach((job) => {
    addConnection.run(crypto.randomUUID(), job.business_id, job.assigned_contributor, job.created_at);
  });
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
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cache-Control": "no-store",
    ...(process.env.CYGENIX_HSTS === "1" || process.env.NODE_ENV === "production"
      ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }
      : {})
  };
}

function screenSecurityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self' https: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' https: data:; connect-src 'self' https:; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cache-Control": "no-store",
    ...(process.env.CYGENIX_HSTS === "1" || process.env.NODE_ENV === "production"
      ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }
      : {})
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

function readJson(req, maxBytes = 1000000) {
  return new Promise((resolve, reject) => {
    const type = req.headers["content-type"] || "";
    if (!type.toLowerCase().includes("application/json")) {
      reject(new APIError(415, "Content-Type must be application/json."));
      req.resume();
      return;
    }
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      callback(value);
    };
    const timeout = setTimeout(() => {
      req.destroy();
      finish(reject, new APIError(408, "Request timed out."));
    }, 30000);
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        finish(reject, new APIError(413, "Request body is too large."));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!value || Array.isArray(value) || typeof value !== "object") {
          finish(reject, new APIError(400, "JSON object expected."));
        } else {
          finish(resolve, value);
        }
      } catch {
        finish(reject, new APIError(400, "Invalid JSON."));
      }
    });
    req.on("aborted", () => finish(reject, new APIError(400, "Request aborted.")));
    req.on("error", (error) => finish(reject, error));
  });
}

function validateOrigin(req, allowedOrigins) {
  const origin = req.headers.origin;
  if (!origin) return;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new APIError(403, "Cross-origin requests are not allowed.");
  }
  const allowed = allowedOrigins.length
    ? allowedOrigins.some((value) => origin === value)
    : originHost.toLowerCase() === (req.headers.host || "").toLowerCase();
  if (!allowed) {
    throw new APIError(403, "Cross-origin requests are not allowed.");
  }
}

function createApplication(options = {}) {
  const databasePath = options.databasePath || process.env.CYGENIX_DATABASE || path.join(ROOT, "data", "cygenix.sqlite3");
  const nodeEnv = options.nodeEnv || process.env.NODE_ENV;
  const enableSampleTemplates = nodeEnv !== "production" &&
    (options.enableSampleTemplates !== undefined
      ? Boolean(options.enableSampleTemplates)
      : process.env.CYGENIX_ENABLE_SAMPLE_TEMPLATES === "1");
  const secureCookie = options.secureCookie !== undefined
    ? Boolean(options.secureCookie)
    : ["1", "true", "yes"].includes((process.env.CYGENIX_SECURE_COOKIE || "").toLowerCase()) ||
      process.env.NODE_ENV === "production";
  const allowedOrigins = (options.allowedOrigins || process.env.CYGENIX_ALLOWED_ORIGINS || "")
    .split(",").map((value) => value.trim().replace(/\/+$/, "")).filter(Boolean);
  const rateLimitMax = Number(options.rateLimitMax || process.env.CYGENIX_RATE_LIMIT_MAX || 300);
  const rateLimitWindowMs = Number(options.rateLimitWindowMs || process.env.CYGENIX_RATE_LIMIT_WINDOW_MS || 60000);
  const aiRateLimitMax = Number(options.aiRateLimitMax || process.env.CYGENIX_AI_RATE_LIMIT_MAX || 10);
  const aiRateLimitWindowMs = Number(options.aiRateLimitWindowMs || process.env.CYGENIX_AI_RATE_LIMIT_WINDOW_MS || 60000);
  const cloudflareAccountId = options.cloudflareAccountId !== undefined
    ? options.cloudflareAccountId
    : process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const cloudflareApiToken = options.cloudflareApiToken !== undefined
    ? options.cloudflareApiToken
    : process.env.CLOUDFLARE_API_TOKEN || "";
  const aiModel = options.aiModel || process.env.CYGENIX_AI_MODEL || DEFAULT_AI_MODEL;
  const aiFetch = options.aiFetch || globalThis.fetch;
  const categoryAdminToken = options.categoryAdminToken !== undefined
    ? options.categoryAdminToken
    : process.env.CYGENIX_CATEGORY_ADMIN_TOKEN || "";
  const rateLimitMap = new Map();
  const aiRateLimitMap = new Map();
  const db = createDatabase(databasePath, enableSampleTemplates);
  const rateLimitTimer = setInterval(() => {
    const nowMs = Date.now();
    for (const map of [rateLimitMap, aiRateLimitMap]) {
      for (const [key, entry] of map) {
        if (nowMs - entry.startedAt >= entry.windowMs) map.delete(key);
      }
    }
  }, rateLimitWindowMs);
  if (typeof rateLimitTimer.unref === "function") rateLimitTimer.unref();

  function rateLimit(req, map = rateLimitMap, max = rateLimitMax, windowMs = rateLimitWindowMs) {
    if (!Number.isFinite(max) || max <= 0) return;
    const key = req.socket.remoteAddress || "unknown";
    const nowMs = Date.now();
    let entry = map.get(key);
    if (!entry || nowMs - entry.startedAt >= windowMs) {
      entry = { startedAt: nowMs, count: 0, windowMs };
      map.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      throw new APIError(429, "Too many requests. Please try again later.");
    }
  }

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
      if (pathname.startsWith("/api/")) {
        rateLimit(req);
        if (pathname === "/api/ai/chat") rateLimit(req, aiRateLimitMap, aiRateLimitMax, aiRateLimitWindowMs);
      }
      if (req.method === "GET" && pathname === "/health") {
        db.prepare("SELECT 1").get();
        jsonResponse(res, 200, { status: "ok", database: "ok" });
        return;
      }
      if (req.method === "GET" && pathname === "/api/categories") {
        const categoryId = url.searchParams.get("category_id");
        const catalog = readCategoryCatalog(db, categoryId, enableSampleTemplates);
        const query = (url.searchParams.get("q") || "").trim().toLocaleLowerCase();
        if (query) {
          catalog.categories = catalog.categories.flatMap((category) => {
            const categoryMatches = `${category.name} ${category.id}`.toLocaleLowerCase().includes(query);
            if (categoryMatches) return [category];
            const subcategories = category.subcategories.flatMap((subcategory) => {
              const subcategoryMatches = `${subcategory.name} ${subcategory.slug}`.toLocaleLowerCase().includes(query);
              if (subcategoryMatches) return [subcategory];
              const problems = subcategory.problems.filter((problem) =>
                `${problem.title} ${problem.description} ${problem.slug}`.toLocaleLowerCase().includes(query)
              );
              return problems.length ? [{ ...subcategory, problems }] : [];
            });
            return subcategories.length ? [{ ...category, subcategories }] : [];
          });
          catalog.totals = {
            categories: catalog.categories.length,
            subcategories: catalog.categories.reduce((total, category) => total + category.subcategories.length, 0),
            problems: catalog.categories.reduce((total, category) =>
              total + category.subcategories.reduce((subtotal, subcategory) => subtotal + subcategory.problems.length, 0), 0),
            templates: catalog.categories.reduce((total, category) => total + category.template_count, 0)
          };
        }
        jsonResponse(res, 200, catalog);
        return;
      }
      if (req.method === "GET" && STATIC_FILES[pathname]) {
        const [filename, contentType, cacheControl] = STATIC_FILES[pathname];
        const body = fs.readFileSync(path.join(ROOT, filename));
        res.writeHead(200, {
          "Content-Type": contentType, "Content-Length": body.length, ...securityHeaders(),
          ...(cacheControl ? { "Cache-Control": cacheControl } : {})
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
        html = html.replace(
          /url\("https:\/\/lh3\.googleusercontent\.com\/aida\/ALJJyrD1bn2CMba[^"]+"\)/g,
          'url("/portal-paper-texture-v2.png?v=2")'
        );
        html = html.replace(/<\/head\s*>/i, '<link rel="stylesheet" href="/portal-theme.css?v=3"></head>');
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
      if (req.method === "GET" && pathname === "/api/contributors/verified") {
        const user = currentUser(req);
        if (user.role !== "business") throw new APIError(403, "Only business accounts can browse contributors.");
        const contributors = db.prepare(`
          SELECT users.id, users.name, COUNT(jobs.id) AS completed_jobs,
            MAX(jobs.updated_at) AS latest_work
          FROM users JOIN jobs ON jobs.assigned_contributor = users.id
          WHERE users.role = 'contributor' AND jobs.status = 'completed'
            AND NOT EXISTS (
              SELECT 1 FROM connections
              WHERE connections.business_id = ? AND connections.contributor_id = users.id
            )
          GROUP BY users.id
          ORDER BY completed_jobs DESC, latest_work DESC, users.name
          LIMIT 5
        `).all(user.id);
        jsonResponse(res, 200, { contributors });
        return;
      }
      const contributorMatch = pathname.match(/^\/api\/contributors\/([0-9a-f-]{36})$/i);
      if (req.method === "GET" && contributorMatch) {
        const user = currentUser(req);
        if (user.role !== "business") throw new APIError(403, "Only business accounts can view contributor profiles.");
        const contributor = db.prepare(`
          SELECT users.id, users.name, COUNT(jobs.id) AS completed_jobs
          FROM users JOIN jobs ON jobs.assigned_contributor = users.id
          WHERE users.id = ? AND users.role = 'contributor' AND jobs.status = 'completed'
          GROUP BY users.id
        `).get(contributorMatch[1]);
        if (!contributor) throw new APIError(404, "Verified contributor not found.");
        const completedProjects = db.prepare(`
          SELECT title, category, updated_at
          FROM jobs
          WHERE assigned_contributor = ? AND status = 'completed'
          ORDER BY updated_at DESC
          LIMIT 20
        `).all(contributor.id);
        jsonResponse(res, 200, { contributor: { ...contributor, completed_projects: completedProjects } });
        return;
      }
      if (req.method === "GET" && pathname === "/api/connections") {
        const user = currentUser(req);
        const otherUserColumn = user.role === "business" ? "contributor_id" : "business_id";
        const connections = db.prepare(`
          SELECT connections.id, other_user.id AS participant_id, other_user.name AS participant_name,
            COALESCE(
              (SELECT messages.content FROM messages WHERE messages.connection_id = connections.id
                ORDER BY messages.created_at DESC LIMIT 1),
              ''
            ) AS last_message,
            (SELECT messages.attachment_name FROM messages WHERE messages.connection_id = connections.id
              ORDER BY messages.created_at DESC LIMIT 1) AS last_attachment,
            COALESCE(
              (SELECT messages.created_at FROM messages WHERE messages.connection_id = connections.id
                ORDER BY messages.created_at DESC LIMIT 1),
              connections.created_at
            ) AS last_activity
          FROM connections JOIN users AS other_user ON other_user.id = connections.${otherUserColumn}
          WHERE connections.business_id = ? OR connections.contributor_id = ?
          ORDER BY last_activity DESC
        `).all(user.id, user.id);
        jsonResponse(res, 200, { connections });
        return;
      }
      const fileMatch = pathname.match(/^\/api\/messages\/([0-9a-f-]{36})\/file$/i);
      if (req.method === "GET" && fileMatch) {
        const user = currentUser(req);
        const message = db.prepare(`
          SELECT messages.attachment_name, messages.attachment_data
          FROM messages JOIN connections ON connections.id = messages.connection_id
          WHERE messages.id = ? AND messages.attachment_data IS NOT NULL
            AND (connections.business_id = ? OR connections.contributor_id = ?)
        `).get(fileMatch[1], user.id, user.id);
        if (!message) throw new APIError(404, "File not found.");
        const downloadName = message.attachment_name.replace(/[\r\n"\\]/g, "_");
        const body = Buffer.from(message.attachment_data);
        res.writeHead(200, {
          "Content-Type": "application/octet-stream",
          "Content-Length": body.length,
          "Content-Disposition": `attachment; filename="${downloadName}"; filename*=UTF-8''${encodeURIComponent(message.attachment_name)}`,
          ...securityHeaders()
        });
        res.end(body);
        return;
      }
      const messagesMatch = pathname.match(/^\/api\/connections\/([0-9a-f-]{36})\/messages$/i);
      if (req.method === "GET" && messagesMatch) {
        const user = currentUser(req);
        const connection = db.prepare(`
          SELECT id FROM connections WHERE id = ? AND (business_id = ? OR contributor_id = ?)
        `).get(messagesMatch[1], user.id, user.id);
        if (!connection) throw new APIError(404, "Conversation not found.");
        const messages = db.prepare(`
          SELECT messages.id, messages.sender_id, users.name AS sender_name, messages.content,
            messages.attachment_name, messages.attachment_type, messages.created_at
          FROM messages JOIN users ON users.id = messages.sender_id
          WHERE messages.connection_id = ?
          ORDER BY messages.created_at DESC LIMIT 100
        `).all(connection.id).reverse().map((message) => ({
          ...message,
          is_mine: message.sender_id === user.id,
          attachment_url: message.attachment_name ? `/api/messages/${message.id}/file` : null
        }));
        jsonResponse(res, 200, { messages });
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
      if (pathname.startsWith("/api/admin/") && ["POST", "PATCH", "DELETE"].includes(req.method)) {
        requireCategoryAdmin(req, categoryAdminToken);
        validateOrigin(req, allowedOrigins);
        const data = ["POST", "PATCH"].includes(req.method) ? await readJson(req) : {};
        const result = handleCategoryAdmin(db, req.method, pathname, data);
        jsonResponse(res, result.status, result.body);
        return;
      }
      if (req.method !== "POST") throw new APIError(404, "Endpoint not found.");

      validateOrigin(req, allowedOrigins);
      const isChatFileUpload = /^\/api\/connections\/[0-9a-f-]{36}\/files$/i.test(pathname);
      const maxBodyBytes = isChatFileUpload
        ? Math.ceil(MAX_CHAT_FILE_BYTES * 4 / 3) + 100000
        : pathname === "/api/ai/chat" ? 100000 : 1000000;
      const data = await readJson(req, maxBodyBytes);
      if (pathname === "/api/ai/chat") {
        if (!/^[a-f0-9]{32}$/i.test(cloudflareAccountId)) {
          throw new APIError(503, "AI chat is not configured. Add a valid Cloudflare account ID to the server environment.");
        }
        if (!cloudflareApiToken) {
          throw new APIError(503, "AI chat is not configured. Add a Cloudflare Workers AI API token to the server environment.");
        }
        if (!/^@[a-z0-9_-]+\/[a-z0-9_-]+\/[a-z0-9._-]+$/i.test(aiModel)) {
          throw new APIError(503, "The configured AI model ID is invalid.");
        }

        const messages = validateAIChatMessages(data.messages);
        const systemPrompt = fs.readFileSync(path.join(ROOT, "ai-assistant.md"), "utf8").trim();
        if (!systemPrompt) throw new APIError(500, "The CyGenix AI assistant profile is empty.");

        let providerResponse;
        try {
          providerResponse = await aiFetch(
            `https://api.cloudflare.com/client/v4/accounts/${cloudflareAccountId}/ai/run/${aiModel}`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${cloudflareApiToken}`,
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                messages: [{ role: "system", content: systemPrompt }, ...messages],
                max_tokens: 700,
                temperature: 0.4
              }),
              signal: AbortSignal.timeout(30000)
            }
          );
        } catch (error) {
          if (error && ["AbortError", "TimeoutError"].includes(error.name)) {
            throw new APIError(504, "The AI service took too long to respond. Please try again.");
          }
          console.error("Could not reach Cloudflare Workers AI.");
          throw new APIError(502, "Could not reach the AI service. Please try again.");
        }

        let providerPayload;
        try {
          providerPayload = await providerResponse.json();
        } catch {
          console.error("Cloudflare Workers AI returned an invalid response.", providerResponse.status);
          throw new APIError(502, "The AI service returned an invalid response. Please try again.");
        }
        if (!providerPayload || typeof providerPayload !== "object" || Array.isArray(providerPayload)) {
          console.error("Cloudflare Workers AI returned an unexpected response shape.", providerResponse.status);
          throw new APIError(502, "The AI service returned an invalid response. Please try again.");
        }
        if (!providerResponse.ok || providerPayload.success !== true) {
          if (providerResponse.status === 429) {
            throw new APIError(429, "The AI free quota or rate limit has been reached. Please try again later.");
          }
          if ([401, 403].includes(providerResponse.status)) {
            throw new APIError(503, "Cloudflare credentials are invalid or lack Workers AI permission.");
          }
          console.error("Cloudflare Workers AI rejected the request.", providerResponse.status);
          throw new APIError(502, "The AI service could not complete this request. Please try again.");
        }

        const reply = providerPayload.result?.response;
        if (typeof reply !== "string" || !reply.trim()) {
          console.error("Cloudflare Workers AI returned no text.", providerResponse.status);
          throw new APIError(502, "The AI service returned no answer. Please try again.");
        }
        jsonResponse(res, 200, { reply: reply.trim(), model: aiModel });
        return;
      }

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
      if (pathname === "/api/connections") {
        if (user.role !== "business") throw new APIError(403, "Only business accounts can start a contributor chat.");
        const contributorId = typeof data.contributor_id === "string" ? data.contributor_id : "";
        const verifiedContributor = db.prepare(`
          SELECT users.id FROM users
          WHERE users.id = ? AND users.role = 'contributor'
            AND EXISTS (
              SELECT 1 FROM jobs
              WHERE jobs.assigned_contributor = users.id AND jobs.status = 'completed'
            )
        `).get(contributorId);
        if (!verifiedContributor) throw new APIError(404, "Verified contributor not found.");
        const connectionId = crypto.randomUUID();
        db.prepare(`
          INSERT OR IGNORE INTO connections(id, business_id, contributor_id, created_at)
          VALUES (?, ?, ?, ?)
        `).run(connectionId, user.id, contributorId, now());
        const connection = db.prepare(`
          SELECT id FROM connections WHERE business_id = ? AND contributor_id = ?
        `).get(user.id, contributorId);
        jsonResponse(res, 200, { id: connection.id });
        return;
      }

      const postMessagesMatch = pathname.match(/^\/api\/connections\/([0-9a-f-]{36})\/messages$/i);
      if (postMessagesMatch) {
        const connection = db.prepare(`
          SELECT id FROM connections WHERE id = ? AND (business_id = ? OR contributor_id = ?)
        `).get(postMessagesMatch[1], user.id, user.id);
        if (!connection) throw new APIError(404, "Conversation not found.");
        const content = typeof data.content === "string" ? data.content.trim() : "";
        if (!content || content.length > 3000) {
          throw new APIError(400, "Message must be between 1 and 3,000 characters.");
        }
        const messageId = crypto.randomUUID();
        db.prepare(`
          INSERT INTO messages(id, connection_id, sender_id, content, created_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(messageId, connection.id, user.id, content, now());
        jsonResponse(res, 201, { id: messageId });
        return;
      }

      const postFilesMatch = pathname.match(/^\/api\/connections\/([0-9a-f-]{36})\/files$/i);
      if (postFilesMatch) {
        const connection = db.prepare(`
          SELECT id FROM connections WHERE id = ? AND (business_id = ? OR contributor_id = ?)
        `).get(postFilesMatch[1], user.id, user.id);
        if (!connection) throw new APIError(404, "Conversation not found.");
        const fileName = typeof data.file_name === "string" ? path.basename(data.file_name).trim() : "";
        const mediaType = typeof data.media_type === "string" ? data.media_type.toLowerCase() : "";
        const encodedFile = typeof data.data === "string" ? data.data : "";
        const caption = typeof data.caption === "string" ? data.caption.trim() : "";
        if (!fileName || fileName.length > 180) throw new APIError(400, "Choose a valid file name.");
        if (!CHAT_ATTACHMENT_TYPES.has(mediaType)) throw new APIError(415, "This file type is not supported.");
        if (encodedFile.length > Math.ceil(MAX_CHAT_FILE_BYTES / 3) * 4) {
          throw new APIError(413, "Files must be 10 MB or smaller.");
        }
        if (encodedFile.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encodedFile)) {
          throw new APIError(400, "The file data is invalid.");
        }
        const fileBytes = Buffer.from(encodedFile, "base64");
        if (!fileBytes.length || fileBytes.length > MAX_CHAT_FILE_BYTES || fileBytes.toString("base64") !== encodedFile) {
          throw new APIError(413, "Files must be 10 MB or smaller.");
        }
        if (caption.length > 1000) throw new APIError(400, "File captions must be 1,000 characters or fewer.");
        const messageId = crypto.randomUUID();
        db.prepare(`
          INSERT INTO messages(id, connection_id, sender_id, content, attachment_name, attachment_type, attachment_data, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(messageId, connection.id, user.id, caption, fileName, mediaType, fileBytes, now());
        jsonResponse(res, 201, { id: messageId });
        return;
      }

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
          db.prepare(`
            INSERT OR IGNORE INTO connections(id, business_id, contributor_id, created_at)
            VALUES (?, ?, ?, ?)
          `).run(crypto.randomUUID(), user.id, data.contributor_id, now());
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
    server: http.createServer({
      requestTimeout: 30000,
      headersTimeout: 10000,
      keepAliveTimeout: 5000
    }, (req, res) => void handle(req, res)),
    close() {
      clearInterval(rateLimitTimer);
      db.close();
    }
  };
}

if (require.main === module) {
  const host = process.env.CYGENIX_HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  const port = Number(process.env.PORT || process.env.CYGENIX_PORT || 8000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("Invalid port. Set PORT or CYGENIX_PORT to an integer from 1 to 65535.");
    process.exit(1);
  }
  const app = createApplication();
  app.server.listen(port, host, () => {
    console.log(`CyGenix listening on http://${host}:${port}`);
  });
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down gracefully.`);
    const forceTimer = setTimeout(() => process.exit(1), 10000);
    if (typeof forceTimer.unref === "function") forceTimer.unref();
    app.server.close(() => {
      clearTimeout(forceTimer);
      app.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

module.exports = { createApplication };
