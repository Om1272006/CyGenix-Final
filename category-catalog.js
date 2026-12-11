"use strict";

(() => {
  const categoryGrid = document.querySelector('[aria-label="Business Domains"], #category-grid');
  const subcategoryGrid = document.getElementById("sub-grid");
  const templateGrid = document.querySelector('[aria-label="Templates Inspiration Gallery"]');
  if (!categoryGrid && !subcategoryGrid && !templateGrid) return;

  const pageIsMobile = /mobile/i.test(window.location.pathname);
  const paths = {
    categories: pageIsMobile ? "/business_explore_categories_mobile/" : "/business_explore_categories/",
    subcategories: pageIsMobile ? "/business_subcategory_listing_mobile/" : "/business_subcategory_listing/",
    templates: pageIsMobile
      ? "/business_templates_gallery_editorial_masonry_mobile/"
      : "/business_templates_gallery_editorial_masonry/",
    requirement: pageIsMobile ? "/business_post_requirement_mobile/" : "/business_post_requirement/",
    ai: pageIsMobile ? "/business_ai_powered_analysis_mobile/" : "/business_ai_powered_analysis/",
    contributors: pageIsMobile
      ? "/business_instant_connect_verified_contributors_mobile/"
      : "/business_instant_connect_verified_contributors/"
  };
  const selectedOptions = new Set();
  let catalog;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function quantity(count, singular, plural = `${singular}s`) {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  function urlFor(path, values) {
    const url = new URL(path, window.location.origin);
    Object.entries(values).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
    });
    return `${url.pathname}${url.search}`;
  }

  function announce(container, message, isError = false) {
    container.replaceChildren();
    let status = document.getElementById("category-catalog-status");
    if (!status) {
      status = element("p", "font-body text-body-sm");
      status.id = "category-catalog-status";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      container.before(status);
    }
    status.classList.toggle("text-error", isError);
    status.classList.toggle("text-muted-brown", !isError);
    status.textContent = message;
  }

  const activeGrid = categoryGrid || subcategoryGrid || templateGrid;
  activeGrid.replaceChildren(element("p", "font-body text-body-sm text-muted-brown", "Loading category workflow..."));

  function updateBreadcrumb(steps) {
    const crumb = document.getElementById("domain-crumb");
    const container = document.querySelector('nav[aria-label="Breadcrumb"]') || (crumb && crumb.parentElement);
    if (!container) return;
    container.replaceChildren();
    steps.forEach((step, index) => {
      if (index) container.append(document.createTextNode(" / "));
      if (step.href && index !== steps.length - 1) {
        const link = element("a", "underline hover:text-primary", step.label);
        link.href = step.href;
        container.append(link);
      } else {
        container.append(element("span", "", step.label));
      }
    });
    if (crumb) crumb.textContent = steps[steps.length - 1]?.label || "";
  }

  function updateBackLink(href, label) {
    const link = [...document.querySelectorAll("main a")].find((item) =>
      item.textContent.trim().includes("All Categories")
    );
    if (!link) return;
    link.href = href;
    link.textContent = label;
  }

  function updateHeaderBackLink(href, label) {
    const link = [...document.querySelectorAll("header a")].find((item) => {
      const description = `${item.getAttribute("aria-label") || ""} ${item.textContent}`;
      return /back|categor|subcategor/i.test(description) && !/CyGenix/i.test(description);
    });
    if (!link) return;
    link.href = href;
    link.setAttribute("aria-label", label);
    link.textContent = label;
  }

  function categoryCard(category) {
    const card = element("a", pageIsMobile
      ? "cat-card bg-card-surface border border-border-beige rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-primary transition-colors"
      : "domain-card bg-card-surface border border-border-beige hover:border-primary rounded-md p-7 flex flex-col items-center text-center gap-3.5 shadow-sm transition-colors");
    card.href = urlFor(paths.subcategories, { cat: category.id });
    card.dataset.name = [
      category.name,
      ...category.subcategories.flatMap((subcategory) => [
        subcategory.name,
        ...subcategory.problems.map((problem) => problem.title)
      ])
    ].join(" ").toLocaleLowerCase();
    const icon = element("span", pageIsMobile
      ? "w-10 h-10 rounded-xl bg-primary-container border border-soft-champagne text-on-primary-container flex items-center justify-center"
      : "w-12 h-12 rounded-md bg-warm-ivory border border-border-beige flex items-center justify-center text-primary");
    icon.append(element("span", "material-symbols-outlined text-[24px]", category.icon || "grid-2x2"));
    card.append(icon);
    const content = element("div", "flex flex-col gap-1");
    content.append(element("h2", "font-headline text-headline-sm text-deep-espresso", category.name));
    content.append(element(
      "p",
      "font-body text-label-sm text-muted-brown",
      `${quantity(category.subcategory_count, "subcategory", "subcategories")} · ${quantity(category.problem_count, "problem")} · ${quantity(category.template_count, "published template")}`
    ));
    card.append(content);
    return card;
  }

  function renderCategories() {
    categoryGrid.replaceChildren(...catalog.categories.map(categoryCard));
    const count = document.getElementById("cat-count");
    if (count) count.textContent = `${catalog.categories.length} categories`;
    const heading = [...document.querySelectorAll("h2")].find((item) =>
      item.textContent.includes("Business Domains") || item.textContent.includes("Business Categories")
    );
    if (heading) heading.textContent = `${catalog.categories.length} Business Categories`;

    window.filterDomains = (query) => {
      const term = query.trim().toLocaleLowerCase();
      categoryGrid.querySelectorAll(".domain-card, .cat-card").forEach((card) => {
        card.classList.toggle("hidden", Boolean(term) && !card.dataset.name.includes(term));
      });
    };
    window.filterCategories = window.filterDomains;
  }

  function categoryPills(activeCategory) {
    const switcher = document.querySelector('[role="tablist"][aria-label="Switch Business Domain"]');
    if (!switcher) return;
    switcher.classList.remove("hidden");
    switcher.replaceChildren(...catalog.categories.map((category) => {
      const button = element("button");
      button.type = "button";
      button.className = category.id === activeCategory.id
        ? "dom-pill shrink-0 min-h-10 px-4 rounded-full bg-primary text-on-primary text-xs font-semibold whitespace-nowrap transition-colors"
        : "dom-pill shrink-0 min-h-10 px-4 rounded-full bg-card-surface border border-border-beige text-deep-espresso text-xs font-semibold whitespace-nowrap transition-colors";
      button.textContent = category.name;
      button.setAttribute("aria-pressed", String(category.id === activeCategory.id));
      button.addEventListener("click", () => {
        window.location.href = urlFor(paths.subcategories, { cat: category.id });
      });
      return button;
    }));
  }

  function subcategoryCard(category, subcategory) {
    const card = element("a", "sub-card block rounded-xl border border-border-beige bg-card-surface p-4 space-y-3 shadow-sm hover:border-primary transition-colors");
    card.href = urlFor(paths.subcategories, { cat: category.id, sub: subcategory.id });
    card.dataset.search = `${subcategory.name} ${subcategory.problems.map((problem) => problem.title).join(" ")}`.toLocaleLowerCase();
    const header = element("div", "flex flex-wrap items-start justify-between gap-2");
    header.append(element("h2", "font-headline text-title-md text-deep-espresso", subcategory.name));
    header.append(element(
      "span",
      "rounded-full bg-soft-beige px-2.5 py-1 font-label text-label-sm text-deep-espresso",
      quantity(subcategory.problem_count, "problem")
    ));
    card.append(header);
    card.append(element(
      "p",
      "font-body text-body-sm text-muted-brown",
      "Select this subcategory to see its specific business problems."
    ));
    return card;
  }

  function problemCard(category, subcategory, problem) {
    const card = element("a", "sub-card group block rounded-xl border border-border-beige bg-card-surface p-5 space-y-4 shadow-sm hover:border-primary transition-colors");
    card.href = urlFor(paths.templates, {
      cat: category.id,
      sub: subcategory.id,
      problem_id: problem.id
    });
    card.dataset.search = `${problem.title} ${problem.description}`.toLocaleLowerCase();
    const heading = element("div", "flex flex-wrap items-start justify-between gap-3");
    const title = element("div", "space-y-1");
    title.append(element("p", "font-label text-label-sm uppercase tracking-wide text-primary", category.name));
    title.append(element("h2", "font-headline text-title-md text-deep-espresso", problem.title));
    heading.append(title);
    heading.append(element(
      "span",
      "rounded-full bg-soft-beige px-3 py-1 font-label text-label-sm text-deep-espresso",
      quantity(problem.template_count, "template")
    ));
    card.append(heading);
    if (problem.description) {
      card.append(element("p", "font-body text-body-sm text-muted-brown", problem.description));
    }
    const footer = element("div", "flex items-center justify-between gap-2 border-t border-border-beige pt-3");
    footer.append(element(
      "span",
      "font-label text-label-sm text-primary",
      "Explore solution templates"
    ));
    footer.append(element("span", "font-label text-label-sm text-primary", "→"));
    card.append(footer);
    return card;
  }

  function customRequestCard(category, subcategory) {
    const card = element("article", "sub-card flex cursor-pointer flex-col justify-between gap-5 rounded-xl border border-dashed border-primary/50 bg-warm-ivory p-5 transition-colors hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary");
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-haspopup", "dialog");
    card.dataset.openContributorChoice = "true";
    card.dataset.choiceCategory = category.id;
    card.dataset.choiceCategoryName = category.name;
    card.dataset.choiceSubcategory = subcategory.id;
    card.dataset.choiceSubcategoryName = subcategory.name;
    card.dataset.search = "custom solution custom request different problem";
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        card.click();
      }
    });
    card.append(element("p", "font-label text-label-sm uppercase tracking-wide text-primary", "CUSTOM REQUEST"));
    card.append(element("h2", "font-headline text-title-md text-deep-espresso", "Need a custom-made solution?"));
    card.append(element(
      "p",
      "font-body text-body-sm text-muted-brown",
      "Describe your unique challenge and connect with the right people to build a solution for your business."
    ));
    card.append(element(
      "span",
      "inline-flex w-fit items-center gap-2 rounded bg-primary px-4 py-2.5 font-label text-label-sm text-on-primary",
      "Choose how to continue →"
    ));
    return card;
  }

  function addCustomOptions(category, subcategory) {
    if (!catalog.customOptions.length) return;
    const section = element("section", "rounded-xl border border-border-beige bg-card-surface p-4 space-y-3");
    section.append(element("h2", "font-headline text-title-md text-deep-espresso", "Need a different solution?"));
    section.append(element("p", "font-body text-body-sm text-muted-brown", "Choose a custom option or continue to one of the existing solution workflows."));
    const optionList = element("div", "grid grid-cols-1 sm:grid-cols-2 gap-2");
    catalog.customOptions.forEach((option) => {
      const label = element("label", "flex items-start gap-2 rounded border border-border-beige p-2.5 font-body text-body-sm text-deep-espresso");
      const checkbox = element("input", "mt-1 accent-primary");
      checkbox.type = "checkbox";
      checkbox.checked = selectedOptions.has(option.id);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selectedOptions.add(option.id);
        else selectedOptions.delete(option.id);
        updateOptionLinks();
      });
      label.append(checkbox, element("span", "", option.title));
      optionList.append(label);
    });
    section.append(optionList);
    const customLabel = element("label", "block font-label text-label-sm text-deep-espresso");
    customLabel.append(element("span", "block mb-1", "Describe another problem (optional)"));
    const customInput = element("input", "w-full rounded border border-border-beige bg-warm-ivory px-3 py-2 font-body text-body-sm");
    customInput.id = "custom-business-problem";
    customInput.maxLength = 1000;
    customInput.placeholder = "Add details to include with your selection";
    customInput.addEventListener("input", updateOptionLinks);
    customLabel.append(customInput);
    section.append(customLabel);
    const actions = element("div", "flex flex-wrap gap-2");
    [
      ["Post Requirement", paths.requirement],
      ["Ask AI Advisor", paths.ai],
      ["Find Contributors", paths.contributors]
    ].forEach(([label, path]) => {
      const link = element("a", "rounded bg-primary px-3 py-2 font-label text-label-sm text-on-primary hover:bg-primary-hover", label);
      link.dataset.optionAction = "true";
      link.dataset.path = path;
      actions.append(link);
    });
    section.append(actions);
    subcategoryGrid.after(section);
    updateOptionLinks(category, subcategory);
  }

  function updateOptionLinks(category, subcategory) {
    const activeCategory = category || catalog.categories.find((item) =>
      item.subcategories.some((sub) => sub.id === new URLSearchParams(location.search).get("sub"))
    );
    const activeSubcategory = subcategory || activeCategory?.subcategories.find((item) =>
      item.id === new URLSearchParams(location.search).get("sub")
    );
    const params = new URLSearchParams();
    if (activeCategory) {
      params.set("category", activeCategory.id);
      params.set("category_name", activeCategory.name);
    }
    if (activeSubcategory) params.set("subcategory", activeSubcategory.id);
    selectedOptions.forEach((id) => params.append("custom_option", id));
    const customProblem = document.getElementById("custom-business-problem")?.value.trim();
    if (customProblem) params.set("custom_problem", customProblem);
    document.querySelectorAll("[data-option-action]").forEach((link) => {
      link.href = `${link.dataset.path}?${params.toString()}`;
    });
  }

  function setHeader(category, title, subtitle, breadcrumbSteps) {
    updateBreadcrumb(breadcrumbSteps);
    const heading = document.getElementById("domain-title");
    if (heading) heading.textContent = title;
    const description = document.getElementById("domain-subtitle");
    if (description) description.textContent = subtitle;
    const categoryUrl = urlFor(paths.subcategories, { cat: category.id });
    const backLink = [...document.querySelectorAll("main a")].find((item) =>
      item.textContent.trim().includes("All Categories")
    );
    if (backLink) {
      backLink.href = breadcrumbSteps.length > 2 ? categoryUrl : paths.categories;
      backLink.textContent = breadcrumbSteps.length > 2 ? "← All Subcategories" : "← All Categories";
    }
    if (breadcrumbSteps.length > 2) {
      updateHeaderBackLink(categoryUrl, "← Subcategories");
    } else {
      updateHeaderBackLink(paths.categories, "← Categories");
    }
  }

  function renderSubcategories(category) {
    categoryPills(category);
    setHeader(
      category,
      `${category.name} — Subcategories`,
      "Choose a subcategory to view its specific business problems.",
      [{ label: "Explore Categories", href: paths.categories }, { label: category.name }]
    );
    subcategoryGrid.replaceChildren(...category.subcategories.map((subcategory) => subcategoryCard(category, subcategory)));
    window.filterSubs = (query) => {
      const term = query.trim().toLocaleLowerCase();
      subcategoryGrid.querySelectorAll(".sub-card").forEach((card) => {
        card.classList.toggle("hidden", Boolean(term) && !card.dataset.search.includes(term));
      });
    };
  }

  function renderProblems(category, subcategory) {
    const switcher = document.querySelector('[role="tablist"][aria-label="Switch Business Domain"]');
    if (switcher) switcher.classList.add("hidden");
    setHeader(
      category,
      `${category.name} — Problems & Subcategories`,
      "Choose a specific business challenge to see solution templates designed for it.",
      [
        { label: "Explore Categories", href: paths.categories },
        { label: category.name, href: urlFor(paths.subcategories, { cat: category.id }) },
        { label: subcategory.name }
      ]
    );
    subcategoryGrid.replaceChildren(
      customRequestCard(category, subcategory),
      ...subcategory.problems.map((problem) => problemCard(category, subcategory, problem))
    );
    if (!subcategory.problems.length) {
      subcategoryGrid.append(element("p", "font-body text-body-sm text-muted-brown", "No active problems are listed in this subcategory yet."));
    }
    addCustomOptions(category, subcategory);
    window.filterSubs = (query) => {
      const term = query.trim().toLocaleLowerCase();
      subcategoryGrid.querySelectorAll(".sub-card").forEach((card) => {
        card.classList.toggle("hidden", Boolean(term) && !card.dataset.search.includes(term));
      });
    };
  }

  function domainCode(category) {
    const value = `${category.id} ${category.name}`.toLocaleLowerCase();
    if (/sales|revenue/.test(value)) return "sales";
    if (/finance|accounting|credit/.test(value)) return "finance";
    if (/operation|supply|logistic/.test(value)) return "operations";
    return "all";
  }

  function templateOutline(template) {
    if (!template.is_sample) return [];
    return template.id.endsWith("-action-plan")
      ? [
        "Set a baseline and define the target outcome.",
        "Assign an owner and list the next actions.",
        "Review weekly milestones and record results."
      ]
      : [
        "Record the owner and current status.",
        "Set a target date for the next update.",
        "Track one measurable outcome before closing."
      ];
  }

  function templateArtwork(template, large = false) {
    const artwork = element("div", large
      ? "template-art flex min-h-72 flex-col justify-between rounded-xl bg-warm-ivory p-5 sm:p-8"
      : "template-art flex aspect-[4/3] flex-col justify-between rounded-t-md bg-warm-ivory p-4");
    const heading = element("div", "flex items-start justify-between gap-3");
    const brand = element("div", "space-y-1");
    brand.append(element("p", "font-label text-label-sm uppercase tracking-wide text-primary", "CyGenix · Template Preview"));
    brand.append(element("p", "font-body text-body-sm text-muted-brown", template.is_sample ? "Testing sample · preview only" : "Published solution template"));
    heading.append(brand);
    heading.append(element("span", "rounded-full border border-border-beige bg-card-surface px-2.5 py-1 font-label text-label-sm text-deep-espresso", template.is_sample ? "SAMPLE" : "PUBLISHED"));
    artwork.append(heading);

    if (template.is_sample) {
      const sheet = element("div", "space-y-3 rounded-lg border border-border-beige bg-card-surface p-4 shadow-sm");
      sheet.append(element("p", "font-headline text-title-sm text-deep-espresso", template.title));
      const outline = element("ol", "space-y-2");
      templateOutline(template).forEach((item, index) => {
        const row = element("li", "flex items-start gap-2 font-body text-body-sm text-muted-brown");
        row.append(element("span", "grid h-5 w-5 shrink-0 place-items-center rounded-full bg-soft-beige font-label text-label-sm text-primary", `${index + 1}`));
        row.append(element("span", "", item));
        outline.append(row);
      });
      sheet.append(outline);
      artwork.append(sheet);
    } else {
      artwork.append(element(
        "p",
        "rounded-lg border border-border-beige bg-card-surface p-4 font-body text-body-sm text-muted-brown",
        "No preview file is attached to this published template."
      ));
    }
    return artwork;
  }

  function templateCard(template, category, subcategory, problem) {
    const card = element("article", pageIsMobile
      ? "gal-card overflow-hidden rounded-xl border border-border-beige bg-card-surface shadow-sm"
      : "gal-card break-inside-avoid mb-6 overflow-hidden rounded-md border border-border-beige bg-card-surface shadow-sm");
    card.dataset.search = `${template.title} ${template.description}`.toLocaleLowerCase();
    card.dataset.dom = domainCode(category);
    card.append(templateArtwork(template));

    const details = element("div", "space-y-3 p-4 sm:p-5");
    details.append(element(
      "p",
      "font-label text-label-sm text-primary",
      template.is_sample ? "Testing sample · not production-ready" : "Published solution template"
    ));
    details.append(element("h2", "font-headline text-title-md text-deep-espresso", template.title));
    details.append(element(
      "p",
      "font-body text-body-sm text-muted-brown",
      template.description || "Published for the selected business problem."
    ));
    const viewButton = element(
      "button",
      "inline-flex min-h-10 items-center rounded bg-primary px-4 py-2 font-label text-label-sm text-on-primary hover:bg-primary-hover",
      "View template"
    );
    viewButton.type = "button";
    viewButton.addEventListener("click", () => openTemplatePreview(template, category, subcategory, problem, viewButton));
    details.append(viewButton);
    card.append(details);
    return card;
  }

  function openTemplatePreview(template, category, subcategory, problem, trigger) {
    const dialog = element("dialog", "template-preview-dialog");
    dialog.id = "template-preview-dialog";
    dialog.setAttribute("aria-labelledby", "template-preview-title");
    const panel = element("div", "template-preview-panel relative grid grid-cols-1 gap-0 overflow-hidden rounded-xl border border-border-beige bg-card-surface shadow-2xl md:grid-cols-2");
    const previewSide = element("section", "space-y-4 bg-soft-beige p-5 sm:p-7");
    previewSide.append(element("p", "font-label text-label-sm uppercase tracking-wide text-primary", "Template preview"));
    previewSide.append(templateArtwork(template, true));

    const details = element("section", "space-y-4 p-5 sm:p-7");
    const close = element("button", "absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full border border-border-beige bg-card-surface font-label text-title-sm text-deep-espresso hover:bg-warm-ivory", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close template preview");
    close.addEventListener("click", () => dialog.close());
    details.append(element(
      "p",
      "pr-12 font-label text-label-sm text-primary",
      template.is_sample ? "Testing sample · not production-ready" : "Published solution template"
    ));
    const title = element("h2", "font-headline text-title-lg text-deep-espresso", template.title);
    title.id = "template-preview-title";
    details.append(title);
    details.append(element("p", "font-body text-body-sm text-muted-brown", template.description || "No description has been added for this template yet."));

    const context = element("div", "flex flex-wrap gap-2");
    context.append(element("span", "rounded-full bg-soft-beige px-3 py-1 font-label text-label-sm text-deep-espresso", category.name));
    context.append(element("span", "rounded-full bg-soft-beige px-3 py-1 font-label text-label-sm text-deep-espresso", subcategory.name));
    details.append(context);
    details.append(element("p", "rounded-lg border border-border-beige bg-warm-ivory p-3 font-body text-body-sm text-muted-brown", `Problem: ${problem.title}`));

    const useButton = element(
      "button",
      "w-full rounded bg-primary px-4 py-3 font-label text-label-sm text-on-primary opacity-60",
      template.is_sample ? "Testing sample · preview only" : "Template activation unavailable"
    );
    useButton.type = "button";
    useButton.disabled = true;
    useButton.title = "Template activation is not available in this preview.";
    details.append(useButton);
    const customize = element(
      "a",
      "block w-full rounded border border-border-beige px-4 py-3 text-center font-label text-label-sm text-deep-espresso hover:bg-warm-ivory",
      "Customize this solution"
    );
    customize.href = urlFor(paths.requirement, {
      category: category.id,
      category_name: category.name,
      subcategory: subcategory.id,
      problem: problem.title,
      template: template.title
    });
    details.append(customize);
    details.append(element("p", "font-body text-body-sm text-muted-brown", template.is_sample
      ? "This seeded example is for testing only; it is not a downloadable or production-ready template."
      : "This preview does not include a downloadable file."));

    panel.append(close, previewSide, details);
    dialog.append(panel);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      trigger.focus({ preventScroll: true });
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }

  function customTemplateCard(category, subcategory, problem) {
    const card = element("article", pageIsMobile
      ? "gal-card flex flex-col justify-between gap-4 rounded-xl border border-dashed border-primary/50 bg-warm-ivory p-5"
      : "gal-card break-inside-avoid mb-6 flex flex-col justify-between gap-4 rounded-md border border-dashed border-primary/50 bg-warm-ivory p-6");
    card.dataset.search = "custom solution custom request";
    card.dataset.dom = domainCode(category);
    card.append(element("p", "font-label text-label-sm uppercase tracking-wide text-primary", "CUSTOM SOLUTION"));
    card.append(element("h2", "font-headline text-title-md text-deep-espresso", "Need something specific to this problem?"));
    card.append(element("p", "font-body text-body-sm text-muted-brown", "Post the requirement to connect with contributors who can shape a solution around your needs."));
    const link = element("a", "inline-flex w-fit rounded bg-primary px-4 py-2 font-label text-label-sm text-on-primary hover:bg-primary-hover", "Create a custom request →");
    link.href = urlFor(paths.requirement, {
      category: category.id,
      category_name: category.name,
      subcategory: subcategory.id,
      problem: problem.title
    });
    card.append(link);
    return card;
  }

  function renderTemplates(category, subcategory, problem) {
    const title = document.querySelector("main h1");
    if (title) title.textContent = `Solution Templates — ${problem.title}`;
    const nav = document.querySelector('nav[aria-label="Breadcrumb"]') || document.querySelector("main .flex.items-center.gap-1\\.5");
    if (nav) {
      nav.replaceChildren();
      [
        { label: "Explore Categories", href: paths.categories },
        { label: category.name, href: urlFor(paths.subcategories, { cat: category.id }) },
        { label: subcategory.name, href: urlFor(paths.subcategories, { cat: category.id, sub: subcategory.id }) },
        { label: problem.title }
      ].forEach((step, index, steps) => {
        if (index) nav.append(document.createTextNode(" / "));
        if (step.href && index < steps.length - 1) {
          const link = element("a", "underline hover:text-primary", step.label);
          link.href = step.href;
          nav.append(link);
        } else {
          nav.append(element("span", "", step.label));
        }
      });
    }
    updateHeaderBackLink(
      urlFor(paths.subcategories, { cat: category.id, sub: subcategory.id }),
      "Back to problems"
    );
    templateGrid.replaceChildren();
    templateGrid.append(customTemplateCard(category, subcategory, problem));
    if (problem.templates.length) {
      templateGrid.append(...problem.templates.map((template) =>
        templateCard(template, category, subcategory, problem)
      ));
      if (typeof window.applyGalleryFilters === "function") window.applyGalleryFilters();
      return;
    }
    const emptyState = element("div", pageIsMobile
      ? "rounded-2xl border border-border-beige bg-card-surface p-5 space-y-2"
      : "rounded-md border border-border-beige bg-card-surface p-6 space-y-2");
    emptyState.append(element("h2", "font-headline text-title-md text-deep-espresso", "No published templates for this problem yet"));
    emptyState.append(element(
      "p",
      "font-body text-body-sm text-muted-brown",
      "You can still post this exact problem as a requirement or ask CyGenix AI to help plan a solution."
    ));
    const params = { category: category.id, category_name: category.name, subcategory: subcategory.id, problem: problem.title };
    const actions = element("div", "flex flex-wrap gap-2 pt-2");
    [
      ["Post Requirement", paths.requirement],
      ["Ask AI Advisor", paths.ai],
      ["Find Contributors", paths.contributors]
    ].forEach(([label, path]) => {
      const link = element("a", "rounded bg-primary px-3 py-2 font-label text-label-sm text-on-primary hover:bg-primary-hover", label);
      link.href = urlFor(path, params);
      actions.append(link);
    });
    emptyState.append(actions);
    templateGrid.append(emptyState);
    if (typeof window.applyGalleryFilters === "function") window.applyGalleryFilters();
  }

  function findCategory(requestedId) {
    return catalog.categories.find((category) =>
      category.id === requestedId || category.id.startsWith(`${requestedId}-`) ||
      category.name.toLocaleLowerCase() === requestedId.toLocaleLowerCase()
    );
  }

  async function initialize() {
    try {
      const response = await fetch("/api/categories");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load the category catalog.");
      catalog = payload;

      if (categoryGrid) {
        renderCategories();
        return;
      }

      const params = new URLSearchParams(window.location.search);
      if (subcategoryGrid) {
        const requestedCategory = params.get("cat") || "";
        const category = findCategory(requestedCategory) || catalog.categories[0];
        if (!category) throw new Error("No active categories are available.");
        const requestedSubcategory = params.get("sub");
        const subcategory = requestedSubcategory && category.subcategories.find((item) =>
          item.id === requestedSubcategory || item.slug === requestedSubcategory
        );
        if (subcategory) renderProblems(category, subcategory);
        else renderSubcategories(category);
        return;
      }

      const category = findCategory(params.get("cat") || "");
      const subcategory = category?.subcategories.find((item) =>
        item.id === params.get("sub") || item.slug === params.get("sub")
      );
      const problem = subcategory?.problems.find((item) => item.id === params.get("problem_id"));
      if (!category || !subcategory || !problem) {
        throw new Error("Choose a category, subcategory, and exact problem before viewing solution templates.");
      }
      renderTemplates(category, subcategory, problem);
    } catch (error) {
      announce(activeGrid, error.message || "Could not load the category workflow.", true);
    }
  }

  initialize();
})();
