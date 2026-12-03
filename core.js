(() => {
  'use strict';

  const MODULES = [
    { id:'commander', href:'index.html', es:'Commander', en:'Commander', color:'#f4f8ff' },
    { id:'code', href:'code.html', es:'Code', en:'Code', color:'#00e5ff' },
    { id:'design', href:'design.html', es:'Design', en:'Design', color:'#00ffd1' },
    { id:'marketing', href:'marketing.html', es:'Marketing', en:'Marketing', color:'#39ff14' },
    { id:'bi', href:'bi.html', es:'BI', en:'BI', color:'#ff0b55' },
    { id:'automation', href:'automation.html', es:'Automation', en:'Automation', color:'#a855f7' }
  ];

  const PROJECTS = ['Xinergy Labs','BestDeal Crypto','Arquitectos del Caos','InterCaribbean Entertainment'];

  const read = (key, fallback) => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch (_) {
      return fallback;
    }
  };

  const write = (key, value) => {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  };

  let lang = read('xlabs_lang','es') === 'en' ? 'en' : 'es';
  const stored = read('xlabs_project', PROJECTS[0]);
  let activeProject = PROJECTS.includes(stored) ? stored : PROJECTS[0];

  let tgUser = null;

  if (window.Telegram?.WebApp) {
    const tg = window.Telegram.WebApp;

    tg.ready();
    tg.expand();

    try {
      tg.setHeaderColor('#050212');
      tg.setBackgroundColor('#050212');
    } catch (_) {}

    tgUser = tg.initDataUnsafe?.user || null;

    // Display context only; never use this as server authentication.
    if (
      tg.BackButton &&
      !location.pathname.toLowerCase().endsWith('index.html') &&
      location.pathname !== '/'
    ) {
      tg.BackButton.show();
      tg.BackButton.onClick(() => {
        location.href = 'index.html';
      });
    }
  }

  function applyLanguage(target) {
    lang = target === 'en' ? 'en' : 'es';
    write('xlabs_lang', lang);

    document.documentElement.lang = lang;

    document.querySelectorAll('[data-es][data-en]').forEach(el => {
      const value = el.dataset[lang];
      if (value != null) el.textContent = value;
    });

    document.querySelectorAll('.mod-pill').forEach(el => {
      el.textContent = el.dataset[lang] || el.textContent;
    });

    window.dispatchEvent(
      new CustomEvent('xlabs:langchange', {
        detail: { lang }
      })
    );
  }

  function setProject(project) {
    if (!PROJECTS.includes(project)) return false;

    activeProject = project;
    write('xlabs_project', project);

    const select = document.getElementById('xlabs-project-select');

    if (select) select.value = project;

    window.dispatchEvent(
      new CustomEvent('xlabs:projectchange', {
        detail: { project }
      })
    );

    return true;
  }

  window.addEventListener('storage', e => {
    if (e.key === 'xlabs_project' && PROJECTS.includes(e.newValue)) {
      setProject(e.newValue);
    }

    if (e.key === 'xlabs_lang' && ['es','en'].includes(e.newValue)) {
      applyLanguage(e.newValue);
    }
  });

  function mountSubbar() {
    const header = document.querySelector('header');

    if (!header || document.getElementById('xlabs-subbar')) return;

    const current = (
      location.pathname.split('/').pop() || 'index.html'
    ).toLowerCase();

    const bar = document.createElement('div');

    bar.id = 'xlabs-subbar';

    bar.style.cssText =
      'border-bottom:1px solid #18334b;background:#070c1a;padding:8px 0;font-size:12px';

    const wrap = document.createElement('div');

    wrap.style.cssText =
      'width:min(1120px,calc(100% - 34px));margin:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap';

    const nav = document.createElement('div');

    nav.style.cssText =
      'display:flex;gap:6px;flex-wrap:wrap';

    MODULES.forEach(m => {
      const a = document.createElement('a');

      a.href = m.href;
      a.className = 'mod-pill';
      a.dataset.es = m.es;
      a.dataset.en = m.en;
      a.textContent = m[lang];

      a.style.cssText =
        `padding:5px 10px;border-radius:8px;font-weight:700;font-size:11px;border:1px solid ${current===m.href?m.color:'#1c3349'};background:${current===m.href?'#0e1d33':'#09111e'};color:${current===m.href?m.color:'#9aabc0'}`;

      nav.append(a);
    });

    const box = document.createElement('div');

    box.style.cssText =
      'display:flex;align-items:center;gap:8px';

    const label = document.createElement('label');

    label.htmlFor = 'xlabs-project-select';
    label.textContent = lang === 'es' ? 'Proyecto' : 'Project';

    label.style.cssText =
      'color:#9aabc0;font-size:11px';

    const select = document.createElement('select');

    select.id = 'xlabs-project-select';
    select.setAttribute('aria-label','Active project');

    select.style.cssText =
      'max-width:220px;background:#0b1728;color:#f4f8ff;border:1px solid #24506a;border-radius:8px;padding:6px 9px;font-size:11px';

    PROJECTS.forEach(p => {
      const o = document.createElement('option');

      o.value = p;
      o.textContent = p;
      o.selected = p === activeProject;

      select.append(o);
    });

    select.addEventListener('change', e => {
      setProject(e.target.value);
    });

    box.append(label, select);
    wrap.append(nav, box);
    bar.append(wrap);

    header.insertAdjacentElement('afterend', bar);
  }

  function init() {
    mountSubbar();
    applyLanguage(lang);

    const btn = document.getElementById('lang');

    if (btn) {
      btn.addEventListener('click', () => {
        applyLanguage(lang === 'es' ? 'en' : 'es');
      });
    }

    const year = document.getElementById('year');

    if (year) {
      year.textContent = new Date().getFullYear();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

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
    storageMode: 'local'
  };

})();
