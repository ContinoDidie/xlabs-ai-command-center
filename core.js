(() => {
  const MODULES = [
    { id: "commander", href: "index.html", es: "Commander", en: "Commander", color: "#f4f8ff" },
    { id: "code", href: "code.html", es: "Code", en: "Code", color: "#00e5ff" },
    { id: "design", href: "design.html", es: "Design", en: "Design", color: "#00ffd1" },
    { id: "marketing", href: "marketing.html", es: "Marketing", en: "Marketing", color: "#39ff14" },
    { id: "bi", href: "bi.html", es: "BI", en: "BI", color: "#ff0b55" },
    { id: "automation", href: "automation.html", es: "Automation", en: "Automation", color: "#a855f7" }
  ];

  // Cuatro proyectos estratégicos.
  // MiniApp y Shooter son productos de Xinergy Labs.
  const PROJECTS = [
    "Xinergy Labs",
    "BestDeal Crypto",
    "Arquitectos del Caos",
    "InterCaribbean Entertainment"
  ];

  // Telegram WebApp
  let tgUser = null;

  if (window.Telegram && window.Telegram.WebApp) {
    const tg = window.Telegram.WebApp;

    tg.ready();
    tg.expand();

    try {
      tg.setHeaderColor("#050212");
      tg.setBackgroundColor("#050212");
    } catch (_) {}

    tgUser = tg.initDataUnsafe && tg.initDataUnsafe.user
      ? tg.initDataUnsafe.user
      : null;

    if (
      tg.BackButton &&
      !location.pathname.endsWith("index.html") &&
      location.pathname !== "/"
    ) {
      tg.BackButton.show();

      tg.BackButton.onClick(() => {
        location.href = "index.html";
      });
    }
  }

  // Estado global: idioma y proyecto activo.
  const safeRead = (key, fallback) => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch (_) {
      return fallback;
    }
  };

  let lang = safeRead("xlabs_lang", "es") === "en" ? "en" : "es";

  const savedProject = safeRead("xlabs_project", PROJECTS[0]);

  let activeProject = PROJECTS.includes(savedProject)
    ? savedProject
    : PROJECTS[0];

  function applyLanguage(targetLang) {
    lang = targetLang === "en" ? "en" : "es";

    try {
      localStorage.setItem("xlabs_lang", lang);
    } catch (_) {}

    document.documentElement.lang = lang;

    document.querySelectorAll("[data-es][data-en]").forEach((el) => {
      el.textContent = el.dataset[lang];
    });

    document.querySelectorAll(".mod-pill").forEach((pill) => {
      pill.textContent = pill.dataset[lang];
    });

    window.dispatchEvent(
      new CustomEvent("xlabs:langchange", {
        detail: { lang }
      })
    );
  }

  function setProject(proj) {
    if (!PROJECTS.includes(proj)) return;

    activeProject = proj;

    try {
      localStorage.setItem("xlabs_project", activeProject);
    } catch (_) {}

    const selector = document.getElementById("xlabs-project-select");

    if (selector) {
      selector.value = activeProject;
    }

    window.dispatchEvent(
      new CustomEvent("xlabs:projectchange", {
        detail: { project: activeProject }
      })
    );
  }

  // Sincronización local entre pestañas del mismo navegador.
  window.addEventListener("storage", (event) => {
    if (
      event.key === "xlabs_project" &&
      PROJECTS.includes(event.newValue)
    ) {
      setProject(event.newValue);
    }

    if (
      event.key === "xlabs_lang" &&
      ["es", "en"].includes(event.newValue)
    ) {
      applyLanguage(event.newValue);
    }
  });

  // Barra de navegación y selector de proyectos.
  function mountSubbar() {
    const header = document.querySelector("header");

    if (!header || document.getElementById("xlabs-subbar")) return;

    const currentPage = (
      location.pathname.split("/").pop() || "index.html"
    ).toLowerCase();

    const subbar = document.createElement("div");

    subbar.id = "xlabs-subbar";

    subbar.style.cssText =
      "border-bottom:1px solid #18334b;background:#070c1a;padding:8px 0;font-size:12px;";

    const wrap = document.createElement("div");

    wrap.style.cssText =
      "width:min(1120px,calc(100% - 34px));margin:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;";

    const navPills = document.createElement("div");

    navPills.style.cssText =
      "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";

    MODULES.forEach((module) => {
      const link = document.createElement("a");

      link.href = module.href;
      link.className = "mod-pill";
      link.dataset.es = module.es;
      link.dataset.en = module.en;
      link.textContent = module[lang];

      const isActive = currentPage === module.href;

      link.style.cssText =
        `padding:5px 10px;border-radius:8px;font-weight:700;font-size:11px;border:1px solid ${isActive ? module.color : "#1c3349"};background:${isActive ? "#0e1d33" : "#09111e"};color:${isActive ? module.color : "#9aabc0"};transition:.15s;`;

      navPills.appendChild(link);
    });

    const projectBox = document.createElement("div");

    projectBox.style.cssText =
      "display:flex;align-items:center;gap:8px;";

    const select = document.createElement("select");

    select.id = "xlabs-project-select";

    select.style.cssText =
      "background:#0b1728;color:#f4f8ff;border:1px solid #24506a;border-radius:8px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;";

    PROJECTS.forEach((project) => {
      const option = document.createElement("option");

      option.value = project;
      option.textContent = project;
      option.selected = project === activeProject;

      select.appendChild(option);
    });

    select.addEventListener("change", (event) => {
      setProject(event.target.value);
    });

    projectBox.appendChild(select);

    wrap.appendChild(navPills);
    wrap.appendChild(projectBox);

    subbar.appendChild(wrap);

    header.insertAdjacentElement("afterend", subbar);
  }

  // Inicialización.
  document.addEventListener("DOMContentLoaded", () => {
    mountSubbar();
    applyLanguage(lang);

    const langBtn = document.getElementById("lang");

    if (langBtn) {
      langBtn.addEventListener("click", () => {
        applyLanguage(lang === "es" ? "en" : "es");
      });
    }

    const yearEl = document.getElementById("year");

    if (yearEl) {
      yearEl.textContent = new Date().getFullYear();
    }
  });

  // API global para los demás módulos.
  window.XLABS_CORE = {
    getLang: () => lang,
    setLang: applyLanguage,
    getProject: () => activeProject,
    setProject,
    getTelegramUser: () => tgUser,
    getProjects: () => PROJECTS.slice(),
    getContext: () => ({
      project: activeProject,
      lang
    }),
    storageMode: "local"
  };
})();
