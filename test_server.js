"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createApplication } = require("./server");

async function createClient(baseUrl) {
  let cookie = "";
  return {
    async call(method, endpoint, body, expectedStatus = 200) {
      const response = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: {
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      const payload = await response.json();
      assert.equal(response.status, expectedStatus, JSON.stringify(payload));
      return payload;
    }
  };
}

async function withServer(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "cygenix-test-"));
  const application = createApplication({ databasePath: path.join(directory, "test.sqlite3") });
  await new Promise((resolve) => application.server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${application.server.address().port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve) => application.server.close(resolve));
    application.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("business and contributor can complete the application, revision, and approval workflow", async () => {
  await withServer(async (baseUrl) => {
    const business = await createClient(baseUrl);
    const contributor = await createClient(baseUrl);
    const secondContributor = await createClient(baseUrl);
    await business.call("POST", "/api/register", {
      name: "Asha Business", email: "asha@example.test", password: "a-strong-password", role: "business"
    }, 201);
    const contributorResult = await contributor.call("POST", "/api/register", {
      name: "Kiran Contributor", email: "kiran@example.test", password: "another-strong-password", role: "contributor"
    }, 201);
    await secondContributor.call("POST", "/api/register", {
      name: "Meera Contributor", email: "meera@example.test", password: "third-strong-password", role: "contributor"
    }, 201);
    assert.equal("password_hash" in contributorResult.user, false);

    const created = await business.call("POST", "/api/jobs", {
      title: "Automate stock summaries",
      description: "Build a weekly stock summary that highlights items requiring review.",
      category: "Operations", execution_type: "project", budget: 15000
    }, 201);
    assert.equal((await contributor.call("GET", "/api/jobs")).jobs[0].id, created.id);
    await contributor.call("POST", `/api/jobs/${created.id}/apply`, {
      message: "I have relevant experience and can deliver a clear weekly summary."
    }, 201);
    await secondContributor.call("POST", `/api/jobs/${created.id}/apply`, {
      message: "I can build the workflow and document it for the business team."
    }, 201);

    const detail = await business.call("GET", `/api/jobs/${created.id}`);
    assert.equal(detail.applications.length, 2);
    const selectedId = detail.applications.find((item) => item.contributor_name === "Kiran Contributor").contributor_id;
    await business.call("POST", `/api/jobs/${created.id}/award`, { contributor_id: selectedId });
    assert.equal((await business.call("GET", `/api/jobs/${created.id}`)).status, "in_progress");
    await secondContributor.call("POST", `/api/jobs/${created.id}/submit`, {
      deliverable: "This user is not the selected contributor and must not submit."
    }, 404);
    await contributor.call("POST", `/api/jobs/${created.id}/submit`, {
      deliverable: "Weekly stock summary workflow completed with a handover note."
    });
    await business.call("POST", `/api/jobs/${created.id}/review`, { decision: "revise" });
    assert.equal((await contributor.call("GET", `/api/jobs/${created.id}`)).status, "revision_requested");
    await contributor.call("POST", `/api/jobs/${created.id}/submit`, {
      deliverable: "Revised weekly summary workflow with the requested improvements documented."
    });
    await business.call("POST", `/api/jobs/${created.id}/review`, { decision: "approve" });
    assert.equal((await contributor.call("GET", `/api/jobs/${created.id}`)).status, "completed");
  });
});

test("authentication, validation, ownership, and origin checks are enforced", async () => {
  await withServer(async (baseUrl) => {
    const visitor = await createClient(baseUrl);
    await visitor.call("GET", "/api/jobs", undefined, 401);
    await visitor.call("POST", "/api/register", {
      name: "Weak Password", email: "weak@example.test", password: "short", role: "business"
    }, 400);
    const invalidLogin = await visitor.call("POST", "/api/login", {
      email: "missing@example.test", password: "wrong-password"
    }, 401);
    assert.equal(invalidLogin.error, "Email or password is incorrect.");

    const business = await createClient(baseUrl);
    await business.call("POST", "/api/register", {
      name: "Owner Account", email: "owner@example.test", password: "a-strong-password", role: "business"
    }, 201);
    const duplicate = await business.call("POST", "/api/register", {
      name: "Owner Again", email: "OWNER@example.test", password: "another-strong-password", role: "business"
    }, 409);
    assert.match(duplicate.error, /already exists/);
    const csrf = await fetch(`${baseUrl}/api/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://attacker.example" },
      body: JSON.stringify({})
    });
    assert.equal(csrf.status, 403);
  });
});

test("losing applicants retain access to their own application status", async () => {
  await withServer(async (baseUrl) => {
    const business = await createClient(baseUrl);
    const first = await createClient(baseUrl);
    const second = await createClient(baseUrl);
    await business.call("POST", "/api/register", {
      name: "Owner Account", email: "owner2@example.test", password: "a-strong-password", role: "business"
    }, 201);
    await first.call("POST", "/api/register", {
      name: "First Contributor", email: "first@example.test", password: "another-strong-password", role: "contributor"
    }, 201);
    await second.call("POST", "/api/register", {
      name: "Second Contributor", email: "second@example.test", password: "third-strong-password", role: "contributor"
    }, 201);
    const created = await business.call("POST", "/api/jobs", {
      title: "Prepare monthly reports", description: "Create a readable monthly report from the source business records.",
      category: "Finance", execution_type: "project", budget: 9000
    }, 201);
    await first.call("POST", `/api/jobs/${created.id}/apply`, {
      message: "I can build this report and provide a clear, documented handover."
    }, 201);
    await second.call("POST", `/api/jobs/${created.id}/apply`, {
      message: "I can prepare the report with a careful review of the requirements."
    }, 201);
    const applications = (await business.call("GET", `/api/jobs/${created.id}`)).applications;
    const selected = applications.find((item) => item.contributor_name === "First Contributor");
    await business.call("POST", `/api/jobs/${created.id}/award`, { contributor_id: selected.contributor_id });
    const losingContributor = await second.call("GET", `/api/jobs/${created.id}`);
    assert.equal(losingContributor.my_application.status, "rejected");
    assert.equal((await second.call("GET", "/api/jobs")).jobs.some((job) => job.id === created.id), true);
  });
});

test("the original exported screens are served without changing their markup", async () => {
  await withServer(async (baseUrl) => {
    const rootResponse = await fetch(`${baseUrl}/`);
    const rootHtml = await rootResponse.text();
    const originalHtml = fs.readFileSync(path.join(__dirname, "welcome_landing_page", "code.html"), "utf8");
    assert.equal(rootResponse.status, 200);
    assert.equal(rootHtml.replace('<script src="/screen-bridge.js" defer></script>', ""), originalHtml);

    const screenFolders = fs.readdirSync(__dirname, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(__dirname, entry.name, "code.html")));
    const responses = await Promise.all(screenFolders.map((entry) => fetch(`${baseUrl}/${entry.name}/`)));
    assert.equal(responses.length, 116);
    assert.equal(responses.every((response) => response.status === 200), true);
    const servedScreens = await Promise.all(responses.map((response) => response.text()));
    assert.equal(servedScreens.every((html, index) =>
      html.replace('<script src="/screen-bridge.js" defer></script>', "") ===
        fs.readFileSync(path.join(__dirname, screenFolders[index].name, "code.html"), "utf8")
    ), true);

    const legacyLogin = await fetch(`${baseUrl}/01-04-login/Login.html`);
    assert.equal(legacyLogin.status, 200);
    assert.match(await legacyLogin.text(), /01\.04 Login — CyGenix/);
    const legacyBusinessDashboard = await fetch(`${baseUrl}/biz-01-dashboard/BusinessDashboard.html`);
    assert.equal(legacyBusinessDashboard.status, 200);
    assert.match(await legacyBusinessDashboard.text(), /Business Dashboard Overview — CyGenix/);
  });
});

test("legacy workflow links resolve to the intended original screens", async () => {
  await withServer(async (baseUrl) => {
    const routes = [
      ["/biz-03b-subcategories/SubcategoryListing.html?cat=finance", "business_subcategory_listing"],
      ["/biz-03b-subcategories-mobile/SubcategoryListing.html?cat=finance", "business_subcategory_listing_mobile"],
      ["/biz-03c-templates/TemplatesListing.html?cat=finance&sub=reports", "business_templates_gallery_editorial_masonry"],
      ["/biz-03c-templates/TemplatesListing.html?cat=finance&sub=reports", "business_templates_gallery_editorial_masonry_mobile", "/business_subcategory_listing_mobile/"],
      ["/biz-07-workspace/BusinessWorkspace.html", "business_contributor_profile", "/business_instant_connect_verified_contributors/"],
      ["/biz-07-workspace/BusinessWorkspace.html", "business_requirement_details_workspace", "/business_my_requirements/"],
      ["/biz-08-review-proposals/ReviewProposals.html", "business_review_proposals"],
      ["/biz-09c-requirement-details-workspace/RequirementDetailsWorkspace.html", "business_requirement_details_workspace"],
      ["/biz-11-notifications/Notifications.html", "notification_pop_up"],
      ["/biz-11-notifications-mobile/NotificationsMobile.html", "notification_pop_up_mobile"],
      ["/biz-13-messages/BusinessMessagingCentre.html", "inbox_messaging_centre"],
      ["/user-02-messages/MessagingCentre.html", "freelancer_messaging_centre"]
    ];

    for (const [legacyPath, expectedSlug, refererPath] of routes) {
      const response = await fetch(`${baseUrl}${legacyPath}`, {
        headers: refererPath ? { referer: `${baseUrl}${refererPath}` } : {}
      });
      assert.equal(response.status, 200, legacyPath);
      const html = (await response.text()).replace('<script src="/screen-bridge.js" defer></script>', "");
      const expected = fs.readFileSync(path.join(__dirname, expectedSlug, "code.html"), "utf8");
      assert.equal(html, expected, `${legacyPath} should resolve to ${expectedSlug}`);
    }
  });
});
