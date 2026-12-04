/**
 * Coffpen Blog - Main JavaScript Engine
 * Features: 6-Theme Palette Manager, Smart Share Handler, Custom Context Menu, Local Comment Fallback
 */

const THEMES = ['dark', 'light', 'sepia', 'forest', 'midnight', 'rose'];
const PAPERBOY_STORAGE_KEY = 'coffpen_paperboy_notifications_v1';
const PAPERBOY_SESSION_KEY = 'coffpen_paperboy_seen';
const PAPERBOY_FIRST_DELAY = 8000;
const PAPERBOY_SNOOZE_DELAYS = [
    1000 * 60 * 60 * 24 * 21,
    1000 * 60 * 60 * 24 * 60
];
let notificationConfigPromise = null;
let firebaseClientPromise = null;
let paperboyImagePromise = null;
let sidebarPreviousFocus = null;

// Theme Management
const THEME_COLORS = {
    dark: '#0f1013',
    light: '#f5f6f8',
    sepia: '#f7f2ea',
    forest: '#0b1512',
    midnight: '#090e1a',
    rose: '#faf4f5'
};

function initTheme() {
    const savedTheme = localStorage.getItem('coffpen_theme') || 'dark';
    setTheme(savedTheme, false);
}

function setTheme(themeName, animate = true) {
    if (!THEMES.includes(themeName)) themeName = 'dark';

    if (animate && document.documentElement.classList.contains('page-ready')) {
        document.documentElement.classList.add('theme-transitioning');
        clearTimeout(window.__themeTransitionTimeout);
        window.__themeTransitionTimeout = setTimeout(function () {
            document.documentElement.classList.remove('theme-transitioning');
        }, 350);
    }

    document.documentElement.setAttribute('data-theme', themeName);
    localStorage.setItem('coffpen_theme', themeName);

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta && THEME_COLORS[themeName]) {
        themeColorMeta.setAttribute('content', THEME_COLORS[themeName]);
    }

    const buttons = document.querySelectorAll('.theme-opt-btn');
    buttons.forEach(btn => {
        if (btn.getAttribute('data-theme-val') === themeName) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

function cycleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    const currentIndex = THEMES.indexOf(currentTheme);
    const nextIndex = (currentIndex + 1) % THEMES.length;
    setTheme(THEMES[nextIndex], true);
}

function getSiteBaseUrl() {
    const mainScript = Array.from(document.scripts).find(function (script) {
        return /\/assets\/js\/main(?:\.min)?\.js(?:\?|$)/.test(script.src);
    });
    return mainScript ? new URL('../../', mainScript.src) : new URL('./', window.location.href);
}

function beginPageLifecycle() {
    endPageLifecycle();
    window.__COFFPEN_PAGE_CONTROLLER = new AbortController();
    window.__COFFPEN_PAGE_CLEANUPS = [];
    return window.__COFFPEN_PAGE_CONTROLLER;
}

function endPageLifecycle() {
    const controller = window.__COFFPEN_PAGE_CONTROLLER;
    if (!controller) return;

    window.dispatchEvent(new Event('coffpen:before-navigation'));
    controller.abort();
    (window.__COFFPEN_PAGE_CLEANUPS || []).forEach(function (cleanup) {
        try {
            cleanup();
        } catch (error) {
            console.warn('Coffpen page cleanup failed:', error);
        }
    });
    window.__COFFPEN_PAGE_CLEANUPS = [];
    window.__COFFPEN_PAGE_CONTROLLER = null;
}

function addPageEventListener(target, type, listener, options) {
    const normalizedOptions = typeof options === 'boolean'
        ? { capture: options }
        : Object.assign({}, options || {});
    const controller = window.__COFFPEN_PAGE_CONTROLLER;
    if (controller && !controller.signal.aborted) {
        normalizedOptions.signal = controller.signal;
    }
    target.addEventListener(type, listener, normalizedOptions);
}

function registerPageCleanup(cleanup) {
    if (typeof cleanup !== 'function') return;
    if (!Array.isArray(window.__COFFPEN_PAGE_CLEANUPS)) {
        window.__COFFPEN_PAGE_CLEANUPS = [];
    }
    window.__COFFPEN_PAGE_CLEANUPS.push(cleanup);
}

function buildSidebarContent(baseUrl) {
    const posts = Array.isArray(window.COFFPEN_POSTS) ? window.COFFPEN_POSTS : [];
    const readingPost = posts.map(function (post) {
        return { post: post, progress: getPostReadingRecord(post) };
    }).filter(function (item) {
        const percent = Number(item.progress.percent) || 0;
        return percent > 0 && percent < 0.9;
    }).sort(function (first, second) {
        return Number(second.progress.updatedAt || 0) - Number(first.progress.updatedAt || 0);
    })[0] || null;

    const homeUrl = new URL('index.html', baseUrl).href;
    const latestUrl = new URL('index.html#latest-posts-heading', baseUrl).href;
    const standaloneUrl = new URL('index.html?kind=standalone#latest-posts-heading', baseUrl).href;
    const playlistsUrl = new URL('index.html#seriesHub', baseUrl).href;
    const notesUrl = new URL('index.html?kind=note#latest-posts-heading', baseUrl).href;
    const aboutUrl = new URL('about.html', baseUrl).href;
    const adminUrl = new URL('admin/index.html', baseUrl).href;

    const continueMarkup = readingPost
        ? '<div class="blackthemeSideBox sidebar-continue-box">' +
            '<h6>' + readerIcon('book-open') + '<span>ادامه مطالعه</span></h6>' +
            '<a class="sidebar-continue-card" href="' + new URL(readingPost.post.url, baseUrl).href + '">' +
                '<span class="sidebar-continue-icon">' + readerIcon('bookmark') + '</span>' +
                '<span class="sidebar-continue-copy"><strong>' + escapeHtml(readingPost.post.title) + '</strong>' +
                    '<span class="sidebar-progress-track"><i style="width:' +
                    Math.round(Math.min(1, Number(readingPost.progress.percent) || 0) * 100) + '%"></i></span></span>' +
                '<b>' + Math.round((Number(readingPost.progress.percent) || 0) * 100).toLocaleString('fa-IR') + '٪</b>' +
            '</a>' +
        '</div>'
        : '';

    return '<div class="sidebar-header">' +
            '<span class="sidebar-title">منوی وبلاگ</span>' +
            '<button type="button" class="sidebar-close-btn" title="بستن منو" aria-label="بستن منو">' +
                '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" ' +
                'stroke="currentColor" stroke-width="2"><path d="m6 6 12 12M18 6 6 18"></path></svg>' +
            '</button>' +
        '</div>' +
        continueMarkup +
        '<div class="blackthemeSideBox">' +
            '<h6>' + readerIcon('list') + '<span>بخش‌های سایت</span></h6>' +
            '<ul class="sidebar-links-list sidebar-primary-links">' +
                '<li><a href="' + homeUrl + '">' + readerIcon('home') + '<span>صفحه اصلی</span></a></li>' +
                '<li><a href="' + latestUrl + '">' + readerIcon('clock') + '<span>تازه‌ترین نوشته‌ها</span></a></li>' +
                '<li><a href="' + playlistsUrl + '">' + readerIcon('layers') + '<span>پلی‌لیست‌ها</span></a></li>' +
                '<li><a href="' + standaloneUrl + '">' + readerIcon('book-open') + '<span>داستان‌های مستقل</span></a></li>' +
                '<li><a href="' + notesUrl + '">' + readerIcon('edit') + '<span>دل‌نوشته‌ها</span></a></li>' +
                '<li><a href="' + aboutUrl + '">' + readerIcon('user') + '<span>درباره نویسنده</span></a></li>' +
            '</ul>' +
        '</div>' +
        buildNotificationSidebarMarkup() +
        '<div class="blackthemeSideBox sidebar-secondary-links">' +
            '<h6>' + readerIcon('link') + '<span>ابزارها و پیوندها</span></h6>' +
            '<ul class="sidebar-links-list">' +
                '<li><a href="' + adminUrl + '">' + readerIcon('edit') + '<span>پنل مدیریت نوشته‌ها</span></a></li>' +
                '<li><a href="https://soheil-aghayani.github.io/Portfolio/" target="_blank" rel="noopener">' +
                    readerIcon('globe') + '<span>پورتفولیو</span></a></li>' +
                '<li><a href="https://github.com/soheil-aghayani" target="_blank" rel="noopener">' +
                    readerIcon('github') + '<span>گیت‌هاب</span></a></li>' +
            '</ul>' +
        '</div>';
}

function buildNotificationSidebarMarkup() {
    return '<div class="blackthemeSideBox sidebar-notification-box" data-notification-box hidden>' +
        '<h6>' + readerIcon('bell') + '<span>خبررسان داستان‌ها</span></h6>' +
        '<button type="button" class="sidebar-notification-control" data-notification-toggle>' +
            '<span class="sidebar-notification-icon">' + readerIcon('bell') + '</span>' +
            '<span class="sidebar-notification-copy"><strong>اعلان داستان‌های تازه</strong>' +
                '<small data-notification-status>در حال بررسی…</small></span>' +
            '<span class="sidebar-notification-switch" aria-hidden="true"><i></i></span>' +
        '</button>' +
    '</div>';
}

function ensureGlobalSidebar() {
    const navList = document.querySelector('.blackthemeBox > header nav ul');
    const adminActions = document.querySelector('.admin-header-actions');
    if (!document.getElementById('blackthemeMenu') && (navList || adminActions)) {
        const menuButtonMarkup =
            '<button type="button" id="blackthemeMenu" class="theme-toggle-btn global-menu-toggle" ' +
            'title="منوی اصلی" aria-label="باز کردن منوی وبلاگ">' +
                '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" ' +
                'stroke="currentColor" stroke-width="1.75" stroke-linecap="round">' +
                    '<path d="M4 7h16M4 12h16M4 17h16"></path>' +
                '</svg>' +
            '</button>';
        if (navList) {
            const menuItem = document.createElement('li');
            menuItem.className = 'global-menu-item';
            menuItem.innerHTML = menuButtonMarkup;
            navList.appendChild(menuItem);
        } else {
            const holder = document.createElement('span');
            holder.className = 'global-admin-menu-item';
            holder.innerHTML = menuButtonMarkup;
            holder.querySelector('button').classList.add('admin-icon-btn');
            adminActions.appendChild(holder);
        }
    }

    const existingMenu = document.getElementById('blackthemeMenu');
    if (navList && existingMenu && existingMenu.closest('li')) {
        existingMenu.closest('li').classList.add('global-menu-item');
    }

    const baseUrl = getSiteBaseUrl();
    let overlay = document.querySelector('.blackthemeOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'blackthemeOverlay';
        document.body.appendChild(overlay);
    }
    let sidebar = document.querySelector('.blackthemeSidebar');
    if (!sidebar) {
        sidebar = document.createElement('aside');
        sidebar.className = 'blackthemeSidebar';
        sidebar.id = 'blackthemeSidebar';
        sidebar.setAttribute('aria-label', 'منوی وبلاگ');
        sidebar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(sidebar);
    }
    sidebar.id = sidebar.id || 'blackthemeSidebar';
    sidebar.dataset.coffpenPersist = 'true';
    sidebar.innerHTML = buildSidebarContent(baseUrl);
    sidebar.inert = true;
    setSidebarFocusability(sidebar, false);
    overlay.dataset.coffpenPersist = 'true';
}

function setSidebarFocusability(sidebar, isOpen) {
    if (!sidebar) return;
    sidebar.querySelectorAll('a, button, input, select, textarea, [tabindex]').forEach(function (element) {
        if (!isOpen) {
            if (!Object.prototype.hasOwnProperty.call(element.dataset, 'sidebarTabIndex')) {
                element.dataset.sidebarTabIndex = element.getAttribute('tabindex') || '';
            }
            element.setAttribute('tabindex', '-1');
            return;
        }

        const previousTabIndex = element.dataset.sidebarTabIndex;
        if (previousTabIndex === '') element.removeAttribute('tabindex');
        else if (previousTabIndex != null) element.setAttribute('tabindex', previousTabIndex);
        delete element.dataset.sidebarTabIndex;
    });
}

// Sidebar Drawer
function initSidebar() {
    ensureGlobalSidebar();
    const menuBtn = document.getElementById('blackthemeMenu');
    const sidebar = document.querySelector('.blackthemeSidebar');
    const overlay = document.querySelector('.blackthemeOverlay');
    const closeButton = sidebar ? sidebar.querySelector('.sidebar-close-btn') : null;
    const notificationButton = sidebar ? sidebar.querySelector('[data-notification-toggle]') : null;

    if (menuBtn && sidebar && overlay) {
        const initiallyOpen = sidebar.classList.contains('set');
        menuBtn.setAttribute('aria-controls', sidebar.id || 'blackthemeSidebar');
        sidebar.setAttribute('aria-hidden', initiallyOpen ? 'false' : 'true');
        sidebar.inert = !initiallyOpen;
        setSidebarFocusability(sidebar, initiallyOpen);
        menuBtn.setAttribute('aria-expanded', initiallyOpen ? 'true' : 'false');
        menuBtn.onclick = function (e) {
            e.preventDefault();
            const shouldOpen = !sidebar.classList.contains('set');
            if (shouldOpen) sidebarPreviousFocus = document.activeElement;
            sidebar.classList.toggle('set', shouldOpen);
            overlay.classList.toggle('set', shouldOpen);
            sidebar.setAttribute('aria-hidden', shouldOpen ? 'false' : 'true');
            sidebar.inert = !shouldOpen;
            setSidebarFocusability(sidebar, shouldOpen);
            menuBtn.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
            if (shouldOpen) {
                window.requestAnimationFrame(function () {
                    const firstFocusable = getSidebarFocusableElements(sidebar)[0];
                    if (firstFocusable) firstFocusable.focus();
                });
            }
        };

        overlay.onclick = function () {
            closeSidebar();
        };
        if (closeButton) closeButton.onclick = closeSidebar;
        if (notificationButton) {
            notificationButton.onclick = function () {
                closeSidebar();
                handleNotificationMenuAction();
            };
        }
        if (!sidebar.dataset.keyboardReady) {
            sidebar.dataset.keyboardReady = 'true';
            sidebar.addEventListener('keydown', handleSidebarKeydown);
        }
        sidebar.querySelectorAll('.theme-opt-btn').forEach(function (button) {
            button.onclick = function () {
                setTheme(button.dataset.themeVal);
            };
        });
    }
}

function getSidebarFocusableElements(sidebar) {
    if (!sidebar) return [];
    return Array.from(sidebar.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(function (element) {
        return !element.hidden && element.offsetParent !== null;
    });
}

function handleSidebarKeydown(event) {
    const sidebar = event.currentTarget;
    if (!sidebar.classList.contains('set')) return;
    if (event.key === 'Escape') {
        event.preventDefault();
        closeSidebar();
        return;
    }
    if (event.key !== 'Tab') return;
    const focusable = getSidebarFocusableElements(sidebar);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function closeSidebar() {
    const sidebar = document.querySelector('.blackthemeSidebar');
    const overlay = document.querySelector('.blackthemeOverlay');
    const menuBtn = document.getElementById('blackthemeMenu');
    if (sidebar) sidebar.classList.remove('set');
    if (sidebar) sidebar.setAttribute('aria-hidden', 'true');
    if (sidebar) sidebar.inert = true;
    if (sidebar) setSidebarFocusability(sidebar, false);
    if (overlay) overlay.classList.remove('set');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    const previousFocus = sidebarPreviousFocus;
    sidebarPreviousFocus = null;
    if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
    }
}

function getPaperboyPreviewMode() {
    try {
        return new URLSearchParams(window.location.search).get('paperboy-preview') || '';
    } catch (error) {
        return '';
    }
}

function readPaperboyState() {
    try {
        return Object.assign({
            declines: 0,
            snoozeUntil: 0,
            subscribed: false,
            autoDisabled: false
        }, JSON.parse(localStorage.getItem(PAPERBOY_STORAGE_KEY) || '{}'));
    } catch (error) {
        return { declines: 0, snoozeUntil: 0, subscribed: false, autoDisabled: false };
    }
}

function writePaperboyState(nextState) {
    try {
        localStorage.setItem(PAPERBOY_STORAGE_KEY, JSON.stringify(nextState));
    } catch (error) {
        // The invitation still works for this visit when storage is unavailable.
    }
    refreshNotificationMenu();
}

function loadNotificationConfig() {
    if (window.COFFPEN_NOTIFICATIONS) return Promise.resolve(window.COFFPEN_NOTIFICATIONS);
    if (notificationConfigPromise) return notificationConfigPromise;

    notificationConfigPromise = new Promise(function (resolve) {
        const script = document.createElement('script');
        script.src = new URL('assets/js/firebase-config.js?v=20260814-2', getSiteBaseUrl()).href;
        script.onload = function () {
            resolve(window.COFFPEN_NOTIFICATIONS || { enabled: false });
        };
        script.onerror = function () {
            resolve({ enabled: false });
        };
        document.head.appendChild(script);
    });
    return notificationConfigPromise;
}

function isNotificationSupported() {
    return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
}

function refreshNotificationMenu() {
    const box = document.querySelector('[data-notification-box]');
    if (!box) return;

    const config = window.COFFPEN_NOTIFICATIONS || {};
    const preview = Boolean(getPaperboyPreviewMode());
    const available = Boolean(config.enabled || preview);
    box.hidden = !available;
    if (!available) return;

    const state = readPaperboyState();
    const control = box.querySelector('[data-notification-toggle]');
    const status = box.querySelector('[data-notification-status]');
    const permission = 'Notification' in window ? Notification.permission : 'unsupported';
    const active = permission === 'granted' && state.subscribed;

    box.classList.toggle('is-active', active);
    if (control) control.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (!status) return;

    if (active) status.textContent = 'روشن است؛ خبرها را می‌آورد';
    else if (!isNotificationSupported() && !preview) status.textContent = 'این مرورگر پشتیبانی نمی‌کند';
    else if (permission === 'denied') status.textContent = 'در تنظیمات مرورگر مسدود شده';
    else if (state.autoDisabled) status.textContent = 'خاموش است؛ هر وقت خواستید روشنش کنید';
    else if (Number(state.snoozeUntil) > Date.now()) status.textContent = 'فعلاً مزاحم نمی‌شود';
    else status.textContent = 'خاموش است';
}

async function initPaperboyNotifications() {
    const previewMode = getPaperboyPreviewMode();
    const isAdminPage = /\/admin(?:\/|$)/.test(window.location.pathname);
    if (isAdminPage && !previewMode) return;

    const config = await loadNotificationConfig();
    refreshNotificationMenu();
    if (!config.enabled && !previewMode) return;
    if (!isNotificationSupported() && !previewMode) return;

    const state = readPaperboyState();
    const permission = 'Notification' in window ? Notification.permission : 'default';
    if (permission === 'granted' && state.subscribed && !previewMode) return;
    if (permission === 'denied' && !previewMode) return;
    if (state.autoDisabled && !previewMode) return;
    if (Number(state.snoozeUntil) > Date.now() && !previewMode) return;

    try {
        if (sessionStorage.getItem(PAPERBOY_SESSION_KEY) && !previewMode) return;
        sessionStorage.setItem(PAPERBOY_SESSION_KEY, '1');
    } catch (error) {
        // Showing once per page is still preferable when session storage is blocked.
    }

    preloadPaperboyImage();
    const mode = previewMode === 'return' || (!previewMode && state.declines > 0) ? 'return' : 'first';
    window.setTimeout(function () {
        showPaperboy(mode);
    }, previewMode ? 600 : PAPERBOY_FIRST_DELAY);
}

function getPaperboyImageUrl() {
    return new URL('assets/images/paperboy.webp?v=20260801-4', getSiteBaseUrl()).href;
}

function preloadPaperboyImage() {
    if (paperboyImagePromise) return paperboyImagePromise;
    paperboyImagePromise = new Promise(function (resolve) {
        const image = new Image();
        let settled = false;
        const finish = function () {
            if (settled) return;
            settled = true;
            resolve();
        };
        image.onload = function () {
            if (typeof image.decode === 'function') image.decode().catch(function () {}).then(finish);
            else finish();
        };
        image.onerror = finish;
        image.src = getPaperboyImageUrl();
    });
    return paperboyImagePromise;
}

async function handleNotificationMenuAction() {
    const previewMode = getPaperboyPreviewMode();
    const config = await loadNotificationConfig();
    if (!config.enabled && !previewMode) return;

    const state = readPaperboyState();
    const permission = 'Notification' in window ? Notification.permission : 'unsupported';
    if (!isNotificationSupported() && !previewMode) {
        showPaperboy('unsupported');
    } else if (permission === 'denied' && !previewMode) {
        showPaperboy('blocked');
    } else if (permission === 'granted' && state.subscribed) {
        showPaperboy('manage');
    } else {
        showPaperboy(state.declines > 0 ? 'return' : 'first');
    }
}

function createPaperboy() {
    const current = document.querySelector('.paperboy-notifier');
    if (current) current.remove();

    const notifier = document.createElement('section');
    notifier.className = 'paperboy-notifier';
    notifier.dataset.coffpenPersist = 'true';
    notifier.setAttribute('role', 'dialog');
    notifier.setAttribute('aria-label', 'خبررسان داستان‌های سیاه و قلم');
    notifier.setAttribute('aria-live', 'polite');
    notifier.innerHTML =
        '<div class="paperboy-wall" aria-hidden="true"></div>' +
        '<div class="paperboy-character" aria-hidden="true">' +
            '<img class="paperboy-image" src="' + getPaperboyImageUrl() + '" alt="">' +
        '</div>' +
        '<div class="paperboy-speech">' +
            '<span class="paperboy-kicker">خبررسان سیاه و قلم</span>' +
            '<p data-paperboy-message></p>' +
            '<div class="paperboy-actions" data-paperboy-actions></div>' +
        '</div>';
    document.body.appendChild(notifier);
    return notifier;
}

async function showPaperboy(mode) {
    await preloadPaperboyImage();
    const notifier = createPaperboy();
    renderPaperboyDialogue(notifier, mode);
    window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
            notifier.classList.add('is-visible');
        });
    });
}

function renderPaperboyDialogue(notifier, mode) {
    const message = notifier.querySelector('[data-paperboy-message]');
    const actions = notifier.querySelector('[data-paperboy-actions]');
    const dialogues = {
        first: {
            text: 'قربان… یک لحظه! اگر داستان تازه‌ای رسید، اجازه می‌دهید خبرتان کنم؟',
            primary: ['enable', 'آره، خبرم کن'],
            secondary: ['later', 'فعلاً نه']
        },
        return: {
            text: 'سلام مجدد قربان! اگر علاقه‌مندید، این بار اجازه می‌دهید خبر داستان‌های تازه را برایتان بیاورم؟',
            primary: ['enable', 'بله، این بار خبرم کن'],
            secondary: ['later', 'فعلاً نه']
        },
        manage: {
            text: 'خبررسانی روشن است، قربان. اگر بخواهید می‌توانم دیگر خبری نیاورم.',
            primary: ['disable', 'اعلان‌ها را خاموش کن'],
            secondary: ['stay', 'روشن بماند']
        },
        blocked: {
            text: 'به‌نظر می‌رسد درِ اعلان‌ها از تنظیمات مرورگر بسته شده، قربان. اگر روزی بازش کردید، زنگولهٔ منو منتظرتان است.',
            secondary: ['close', 'متوجه شدم']
        },
        unsupported: {
            text: 'افسوس قربان؛ این مرورگر راهی برای رساندن روزنامه‌های من ندارد.',
            secondary: ['close', 'متوجه شدم']
        }
    };
    const dialogue = dialogues[mode] || dialogues.first;
    message.textContent = dialogue.text;
    actions.innerHTML = '';

    [dialogue.primary, dialogue.secondary].filter(Boolean).forEach(function (definition, index) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.paperboyAction = definition[0];
        button.textContent = definition[1];
        if (index > 0 || !dialogue.primary) button.className = 'secondary';
        button.addEventListener('click', function () {
            handlePaperboyAction(notifier, button.dataset.paperboyAction);
        });
        actions.appendChild(button);
    });
}

function setPaperboyMessage(notifier, text, busy) {
    const message = notifier.querySelector('[data-paperboy-message]');
    const actions = notifier.querySelector('[data-paperboy-actions]');
    if (message) message.textContent = text;
    if (actions && busy) actions.innerHTML = '<span class="paperboy-thinking">•••</span>';
}

function handlePaperboyAction(notifier, action) {
    if (action === 'later') {
        const state = readPaperboyState();
        state.declines = Number(state.declines || 0) + 1;
        const delay = PAPERBOY_SNOOZE_DELAYS[state.declines - 1];
        if (delay) state.snoozeUntil = Date.now() + delay;
        else {
            state.snoozeUntil = 0;
            state.autoDisabled = true;
        }
        writePaperboyState(state);
        setPaperboyMessage(
            notifier,
            state.autoDisabled
                ? 'حتماً قربان؛ دیگر خودم مزاحم نمی‌شوم. هر وقت خواستید، زنگولهٔ منو را صدا بزنید.'
                : 'حتماً قربان؛ مزاحم نمی‌شوم. شاید مدتی دیگر دوباره سری زدم.',
            true
        );
        window.setTimeout(function () { dismissPaperboy(notifier); }, 2600);
        return;
    }

    if (action === 'enable') {
        requestPaperboyPermission(notifier);
        return;
    }

    if (action === 'disable') {
        disableStoryNotifications(notifier);
        return;
    }

    dismissPaperboy(notifier);
}

async function requestPaperboyPermission(notifier) {
    const previewMode = getPaperboyPreviewMode();
    if (previewMode) {
        setPaperboyMessage(notifier, 'باعث افتخار است قربان! از این به بعد خبرهای تازه را خودم می‌آورم.', true);
        window.setTimeout(function () { dismissPaperboy(notifier, true); }, 2300);
        return;
    }

    const permissionRequest = Notification.requestPermission();
    setPaperboyMessage(notifier, 'یک لحظه قربان… دارم کیف روزنامه‌ها را آماده می‌کنم.', true);

    try {
        const permission = await permissionRequest;
        if (permission !== 'granted') {
            setPaperboyMessage(notifier, 'اشکالی ندارد قربان. زنگولهٔ داخل منو هر وقت خواستید منتظرتان است.', true);
            refreshNotificationMenu();
            window.setTimeout(function () { dismissPaperboy(notifier); }, 2600);
            return;
        }

        await enableStoryNotifications();
        const state = readPaperboyState();
        state.subscribed = true;
        state.snoozeUntil = 0;
        state.autoDisabled = false;
        writePaperboyState(state);
        setPaperboyMessage(notifier, 'باعث افتخار است قربان! از این به بعد خبرهای تازه را خودم می‌آورم.', true);
        window.setTimeout(function () { dismissPaperboy(notifier, true); }, 2400);
    } catch (error) {
        console.error('Coffpen notification subscription failed:', error);
        setPaperboyMessage(notifier, 'امروز راه خبررسانی کمی شلوغ است، قربان. لطفاً بعداً دوباره زنگولهٔ منو را امتحان کنید.', true);
        window.setTimeout(function () { dismissPaperboy(notifier); }, 3200);
    }
}

async function loadFirebaseClient() {
    if (firebaseClientPromise) return firebaseClientPromise;
    firebaseClientPromise = (async function () {
        const config = await loadNotificationConfig();
        if (!config.enabled || !config.firebaseConfig || !config.vapidKey) {
            throw new Error('Firebase notifications are not configured.');
        }

        const version = config.sdkVersion || '12.16.0';
        const base = 'https://www.gstatic.com/firebasejs/' + version + '/';
        const modules = await Promise.all([
            import(base + 'firebase-app.js'),
            import(base + 'firebase-auth.js'),
            import(base + 'firebase-firestore.js'),
            import(base + 'firebase-messaging.js')
        ]);
        const appModule = modules[0];
        const app = appModule.getApps().length
            ? appModule.getApps()[0]
            : appModule.initializeApp(config.firebaseConfig);
        return {
            app: app,
            auth: modules[1],
            firestore: modules[2],
            messaging: modules[3],
            settings: config
        };
    })();
    return firebaseClientPromise;
}

async function getFirebaseUser(client) {
    const auth = client.auth.getAuth(client.app);
    if (auth.currentUser) return auth.currentUser;
    return (await client.auth.signInAnonymously(auth)).user;
}

async function enableStoryNotifications() {
    const client = await loadFirebaseClient();
    if (!(await client.messaging.isSupported())) throw new Error('Messaging is not supported.');

    const baseUrl = getSiteBaseUrl();
    const registration = await navigator.serviceWorker.register(
        new URL('firebase-messaging-sw.js', baseUrl).href,
        { scope: baseUrl.pathname }
    );
    const messaging = client.messaging.getMessaging(client.app);
    const token = await client.messaging.getToken(messaging, {
        vapidKey: client.settings.vapidKey,
        serviceWorkerRegistration: registration
    });
    if (!token) throw new Error('No messaging token was returned.');

    const user = await getFirebaseUser(client);
    const database = client.firestore.getFirestore(client.app);
    const reference = client.firestore.doc(database, 'pushSubscriptions', user.uid);
    const existing = await client.firestore.getDoc(reference);
    await client.firestore.setDoc(reference, {
        token: token,
        active: true,
        createdAt: existing.exists() && existing.data().createdAt
            ? existing.data().createdAt
            : client.firestore.serverTimestamp(),
        updatedAt: client.firestore.serverTimestamp(),
        locale: navigator.language || 'fa-IR'
    });
}

async function disableStoryNotifications(notifier) {
    setPaperboyMessage(notifier, 'بسیار خوب قربان… دفتر خبررسانی را می‌بندم.', true);
    try {
        const client = await loadFirebaseClient();
        const user = await getFirebaseUser(client);
        const database = client.firestore.getFirestore(client.app);
        await client.firestore.deleteDoc(
            client.firestore.doc(database, 'pushSubscriptions', user.uid)
        );
        if (await client.messaging.isSupported()) {
            await client.messaging.deleteToken(client.messaging.getMessaging(client.app));
        }
        const state = readPaperboyState();
        state.subscribed = false;
        state.autoDisabled = true;
        state.snoozeUntil = 0;
        writePaperboyState(state);
        setPaperboyMessage(notifier, 'انجام شد قربان. دیگر خبری نمی‌آورم؛ مگر اینکه دوباره صدایم کنید.', true);
    } catch (error) {
        console.error('Coffpen notification unsubscribe failed:', error);
        setPaperboyMessage(notifier, 'نتوانستم دفتر را کامل ببندم، قربان. لطفاً کمی بعد دوباره امتحان کنید.', true);
    }
    window.setTimeout(function () { dismissPaperboy(notifier); }, 2700);
}

function dismissPaperboy(notifier, happy) {
    if (!notifier || notifier.classList.contains('is-leaving')) return;
    notifier.classList.toggle('is-happy', Boolean(happy));
    notifier.classList.add('is-leaving');
    notifier.classList.remove('is-visible');
    window.setTimeout(function () {
        notifier.remove();
    }, 1450);
}


// Custom Right-Click Context Menu
function initContextMenu() {
    if (window.__COFFPEN_CONTEXT_MENU_READY) return;
    const contextMenu = document.getElementById('customContextMenu');
    if (!contextMenu) return;
    contextMenu.dataset.coffpenPersist = 'true';
    window.__COFFPEN_CONTEXT_MENU_READY = true;

    document.addEventListener('contextmenu', function (e) {
        e.preventDefault();

        const mouseX = e.clientX;
        const mouseY = e.clientY;
        const menuWidth = contextMenu.offsetWidth || 220;
        const menuHeight = contextMenu.offsetHeight || 240;
        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;

        let leftPos = mouseX;
        let topPos = mouseY;

        if (mouseX + menuWidth > windowWidth) {
            leftPos = mouseX - menuWidth;
        }
        if (mouseY + menuHeight > windowHeight) {
            topPos = mouseY - menuHeight;
        }

        contextMenu.style.left = leftPos + 'px';
        contextMenu.style.top = topPos + 'px';
        contextMenu.classList.add('active');
    });

    document.addEventListener('click', function (e) {
        if (!contextMenu.contains(e.target)) {
            contextMenu.classList.remove('active');
        }
    });

    document.addEventListener('scroll', function () {
        contextMenu.classList.remove('active');
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            contextMenu.classList.remove('active');
            closeShareModal();
        }
    });
}

// Smart Share Handler: PC Context Menu Modal / Phone Direct Native Share & Copy
let currentShareTitle = '';
let currentShareUrl = '';

function getStoryShareData() {
    const heading = document.querySelector('.blackthemePostBoxTitle, .story-hero h1, article h1');
    const canonical = document.querySelector('link[rel="canonical"]');
    const cleanUrl = new URL(canonical ? canonical.href : window.location.href, window.location.href);
    cleanUrl.hash = '';
    cleanUrl.search = '';

    return {
        title: heading && heading.textContent.trim() ? heading.textContent.trim() + ' | سیاه و قلم' : document.title,
        url: cleanUrl.href
    };
}

function ensureStoryShareUi() {
    if (!document.getElementById('toast-notification')) {
        const toast = document.createElement('div');
        toast.id = 'toast-notification';
        toast.className = 'toast-notification';
        toast.setAttribute('aria-live', 'polite');
        toast.dataset.coffpenPersist = 'true';
        toast.innerHTML = '<span>لینک نوشته با موفقیت کپی شد!</span>';
        document.body.appendChild(toast);
    }

    if (document.getElementById('shareModal')) return;

    const modal = document.createElement('div');
    modal.id = 'shareModal';
    modal.className = 'share-modal-overlay';
    modal.dataset.coffpenPersist = 'true';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'shareModalTitle');
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML =
        '<div class="share-modal-card">' +
            '<div class="share-modal-header">' +
                '<h3 id="shareModalTitle">اشتراک‌گذاری نوشته</h3>' +
                '<button type="button" class="share-modal-close" aria-label="بستن پنجره">' + readerIcon('x') + '</button>' +
            '</div>' +
            '<div class="share-grid">' +
                '<button type="button" class="share-grid-item" data-share-target="whatsapp">' + readerIcon('message') + '<span>واتساپ</span></button>' +
                '<button type="button" class="share-grid-item" data-share-target="telegram">' + readerIcon('send') + '<span>تلگرام</span></button>' +
                '<button type="button" class="share-grid-item" data-share-target="x">' + readerIcon('x') + '<span>ایکس</span></button>' +
                '<button type="button" class="share-grid-item" data-share-target="copy">' + readerIcon('link') + '<span>کپی لینک</span></button>' +
            '</div>' +
            '<div class="share-link-box">' +
                '<input id="shareModalInput" class="share-link-input" type="text" readonly aria-label="نشانی نوشته">' +
                '<button type="button" class="share-copy-btn">کپی</button>' +
            '</div>' +
        '</div>';
    document.body.appendChild(modal);

    modal.addEventListener('click', function (event) {
        if (event.target === modal || event.target.closest('.share-modal-close')) {
            closeShareModal();
            return;
        }
        const target = event.target.closest('[data-share-target]');
        if (!target) return;
        if (target.dataset.shareTarget === 'whatsapp') shareToWhatsApp();
        else if (target.dataset.shareTarget === 'telegram') shareToTelegram();
        else if (target.dataset.shareTarget === 'x') shareToX();
        else copyModalLink();
    });
    modal.querySelector('.share-copy-btn').addEventListener('click', copyModalLink);
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && modal.classList.contains('active')) closeShareModal();
    });
}

function handleSmartShare(event, title, url) {
    if (event) event.preventDefault();

    ensureStoryShareUi();
    const targetTitle = title || document.title;
    const targetUrl = url || window.location.href;
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth <= 768;

    if (isMobile) {
        if (navigator.share) {
            navigator.share({
                title: targetTitle,
                text: targetTitle,
                url: targetUrl
            }).catch(function (error) {
                if (!error || error.name !== 'AbortError') openShareModal(targetTitle, targetUrl, event);
            });
        } else {
            openShareModal(targetTitle, targetUrl, event);
        }
    } else {
        openShareModal(targetTitle, targetUrl, event);
    }
}

function openShareModal(title, url, event) {
    ensureStoryShareUi();
    currentShareTitle = title || document.title;
    currentShareUrl = url || window.location.href;

    const modal = document.getElementById('shareModal');
    const input = document.getElementById('shareModalInput');

    if (modal && input) {
        input.value = currentShareUrl;
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
        window.setTimeout(function () {
            const closeButton = modal.querySelector('.share-modal-close');
            if (closeButton) closeButton.focus();
        }, 0);
    }
}

function closeShareModal() {
    const modal = document.getElementById('shareModal');
    if (modal) {
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
    }
}

function copyModalLink() {
    const input = document.getElementById('shareModalInput');
    if (input) {
        copyStoryLink(input.value);
        closeShareModal();
    }
}

function shareToTelegram() {
    const url = `https://t.me/share/url?url=${encodeURIComponent(currentShareUrl)}&text=${encodeURIComponent(currentShareTitle)}`;
    window.open(url, '_blank');
}

function shareToX() {
    const url = `https://twitter.com/intent/tweet?url=${encodeURIComponent(currentShareUrl)}&text=${encodeURIComponent(currentShareTitle)}`;
    window.open(url, '_blank');
}

function shareToWhatsApp() {
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(currentShareTitle)}%20${encodeURIComponent(currentShareUrl)}`;
    window.open(url, '_blank');
}

function copySelectedText() {
    const selectedText = window.getSelection().toString();
    if (selectedText) {
        navigator.clipboard.writeText(selectedText).then(function () {
            showToast('متن انتخاب‌شده کپی شد!');
        });
    } else {
        copyStoryLink();
    }
}

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function copyStoryLink(url) {
    const targetUrl = url || window.location.href;
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(targetUrl).then(function () {
            showToast('لینک نوشته با موفقیت کپی شد!');
        }).catch(fallbackCopy);
    } else {
        fallbackCopy();
    }

    function fallbackCopy() {
        const tempInput = document.createElement('input');
        tempInput.value = targetUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
        showToast('لینک نوشته با موفقیت کپی شد!');
    }
}

function showToast(msg) {
    let toast = document.getElementById('toast-notification');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast-notification';
        toast.className = 'toast-notification';
        toast.dataset.coffpenPersist = 'true';
        toast.innerHTML = '<span></span>';
        document.body.appendChild(toast);
    }
    toast.dataset.coffpenPersist = 'true';
    if (msg) {
        const span = toast.querySelector('span');
        if (span) span.textContent = msg;
        else toast.textContent = msg;
    }
    toast.classList.add('show');
    setTimeout(function () {
        toast.classList.remove('show');
    }, 3000);
}

// Local Fallback Comment Engine
function submitLocalComment() {
    const nameInput = document.querySelector('.comment-input');
    const textInput = document.querySelector('.comment-textarea');
    const list = document.getElementById('localCommentsList');

    if (!textInput || !textInput.value.trim()) {
        showToast('لطفاً متن نظر خود را وارد کنید.');
        return;
    }

    const authorName = nameInput && nameInput.value.trim() ? nameInput.value.trim() : 'خواننده ناشناس';
    const commentBody = textInput.value.trim();

    if (list) {
        const item = document.createElement('div');
        item.className = 'comment-item';
        item.innerHTML = `<div class="comment-author">${escapeHtml(authorName)}</div><div class="comment-body">${escapeHtml(commentBody)}</div>`;
        list.prepend(item);
    }

    textInput.value = '';
    showToast('نظر شما با موفقیت ثبت شد!');
}

function escapeHtml(str) {
    return str.replace(/[&<>"']/g, function(m) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m];
    });
}

function postContentType(post) {
    return post && post.contentType === 'note' ? 'note' : 'story';
}

function readingProgressKey(pathname) {
    return 'coffpen_read_progress_' + pathname;
}

function getPostReadingProgress(post) {
    return Math.min(1, Math.max(0, Number(getPostReadingRecord(post).percent) || 0));
}

function getPostReadingRecord(post) {
    try {
        const pathname = new URL(post.url, window.location.href).pathname;
        return JSON.parse(localStorage.getItem(readingProgressKey(pathname)) || '{}');
    } catch (error) {
        return {};
    }
}

function getReadingState(progress) {
    if (progress >= 0.9) return 'read';
    if (progress > 0) return 'started';
    return 'unread';
}

function readingStateMarkup(state, className) {
    const labels = {
        unread: 'خوانده‌نشده',
        started: 'درحال‌خواندن',
        read: 'خوانده‌شده'
    };
    const icons = {
        unread: 'circle',
        started: 'book-open',
        read: 'check-circle'
    };
    const safeState = labels[state] ? state : 'unread';
    return '<span class="' + className + ' read-state-' + safeState + '" role="img" aria-label="' +
        labels[safeState] + '" title="' + labels[safeState] + '">' + readerIcon(icons[safeState]) + '</span>';
}

function initLiveHero() {
    const weekdayElement = document.getElementById('heroWeekday');
    const clockElement = document.getElementById('heroClock');
    const countElement = document.getElementById('heroPostCount');

    if (!weekdayElement && !clockElement && !countElement) return;

    const updateHeroTime = function () {
        const now = new Date();

        if (weekdayElement) {
            weekdayElement.textContent = new Intl.DateTimeFormat('fa-IR', {
                weekday: 'long'
            }).format(now);
        }

        if (clockElement) {
            clockElement.textContent = new Intl.DateTimeFormat('fa-IR', {
                hour: '2-digit',
                minute: '2-digit'
            }).format(now);
        }
    };

    if (countElement) {
        const publishedPosts = Array.isArray(window.COFFPEN_POSTS)
            ? window.COFFPEN_POSTS.length
            : document.querySelectorAll('.post-preview').length;
        countElement.textContent = publishedPosts.toLocaleString('fa-IR');
    }

    updateHeroTime();
    const timerId = window.setInterval(updateHeroTime, 30000);
    registerPageCleanup(function () { window.clearInterval(timerId); });
}

function initPostRegistry() {
    const postList = document.getElementById('postList');
    if (!postList) return;

    const posts = Array.isArray(window.COFFPEN_POSTS) ? window.COFFPEN_POSTS : [];
    const emptyState = document.querySelector('.empty-posts');
    const searchInput = document.getElementById('postSearch');
    const kindInput = document.getElementById('postKindFilter');
    const seriesInput = document.getElementById('postSeriesFilter');
    const tagInput = document.getElementById('postTagFilter');
    const seriesOrderInput = document.getElementById('postSeriesOrder');
    const seriesOrderControl = document.getElementById('postSeriesOrderControl');
    const postListTitle = document.getElementById('postListTitle');
    const advancedToggle = document.getElementById('postAdvancedToggle');
    const advancedFilters = document.getElementById('postAdvancedFilters');
    const filterStatus = document.getElementById('postFilterStatus');
    const sentinel = document.getElementById('postLoadSentinel');
    const loadStatus = document.getElementById('postLoadStatus');
    const loadMoreButton = document.getElementById('postLoadMore');
    const batchSize = 6;
    let filteredPosts = [];
    let renderedCount = 0;
    let searchTimer = null;

    if (!posts.length) {
        postList.hidden = true;
        if (sentinel) sentinel.hidden = true;
        if (emptyState) emptyState.hidden = false;
        return;
    }

    const params = new URLSearchParams(window.location.search);
    const requestedSeries = params.get('series') || 'all';
    let activeTag = params.get('tag') || '';
    const requestedKind = params.get('kind') || 'story';
    const requestedSearch = params.get('q') || '';
    const requestedOrder = params.get('order') === 'asc' ? 'asc' : 'desc';
    const hasRequestedAdvancedFilters = requestedSeries !== 'all' || Boolean(activeTag) || requestedKind !== 'story';
    const seriesNames = Array.from(new Set(posts.map(function (post) {
        return post.series || '';
    }).filter(Boolean))).sort(function (first, second) {
        return first.localeCompare(second, 'fa');
    });
    const tagNames = Array.from(new Set(posts.reduce(function (result, post) {
        const tags = Array.isArray(post.tags) ? post.tags : [];
        tags.forEach(function (tag) {
            const cleanTag = String(tag || '').trim().replace(/^#+/, '');
            if (cleanTag && !result.includes(cleanTag)) result.push(cleanTag);
        });
        return result;
    }, []))).sort(function (first, second) {
        return first.localeCompare(second, 'fa');
    });

    if (seriesInput) {
        seriesInput.innerHTML = '<option value="all">همهٔ مجموعه‌ها</option>' +
            seriesNames.map(function (name) {
                return '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + '</option>';
            }).join('');
        seriesInput.value = seriesNames.includes(requestedSeries) ? requestedSeries : 'all';
    }
    if (tagInput) {
        tagInput.innerHTML = '<option value="">همهٔ برچسب‌ها</option>' +
            tagNames.map(function (tag) {
                return '<option value="' + escapeHtml(tag) + '">' + escapeHtml(tag) + '</option>';
            }).join('');
        const matchingTag = tagNames.find(function (tag) {
            return tag.toLocaleLowerCase() === activeTag.toLocaleLowerCase();
        });
        activeTag = matchingTag || '';
        tagInput.value = activeTag;
    }
    if (kindInput) {
        kindInput.value = ['story', 'standalone', 'series', 'note', 'all'].includes(requestedKind)
            ? requestedKind
            : 'story';
        if (seriesInput && seriesInput.value !== 'all') kindInput.value = 'series';
    }
    if (searchInput) searchInput.value = requestedSearch;
    if (seriesOrderInput) seriesOrderInput.value = requestedOrder;

    function setAdvancedFiltersOpen(shouldOpen) {
        if (!advancedToggle || !advancedFilters) return;
        advancedFilters.hidden = !shouldOpen;
        advancedToggle.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
        advancedToggle.setAttribute(
            'aria-label',
            shouldOpen ? 'بستن فیلترهای پیشرفته' : 'باز کردن فیلترهای پیشرفته'
        );
    }

    setAdvancedFiltersOpen(hasRequestedAdvancedFilters);

    function normalizeLibraryText(value) {
        return String(value || '')
            .normalize('NFKC')
            .toLowerCase()
            .replace(/ي/g, 'ی')
            .replace(/ك/g, 'ک')
            .replace(/[\u200c\u200d]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function renderPostCard(post) {
        const contentType = postContentType(post);
        const contentTypeClass = contentType === 'note' ? ' post-preview-note' : '';
        const seriesAttribute = post.series ? ' data-series="' + escapeHtml(post.series) + '"' : '';
        const tagsAttribute = Array.isArray(post.tags) && post.tags.length
            ? ' data-tags="' + escapeHtml(post.tags.join('|')) + '"'
            : '';
        const episode = post.episode
            ? '<a class="post-registry-episode" href="index.html?series=' + encodeURIComponent(post.series) +
                '#latest-posts-heading" title="مشاهده پلی‌لیست «' + escapeHtml(post.series) + '»">قسمت ' +
                Number(post.episode).toLocaleString('fa-IR') + '</a>'
            : '';
        const emptyBadge = post.empty
            ? '<span class="post-registry-empty">بدون محتوا</span>'
            : '';
        const tags = Array.isArray(post.tags) && post.tags.length
            ? '<div class="post-registry-tags">' + post.tags.map(function (tag) {
                return '<a href="index.html?tag=' + encodeURIComponent(tag) + '#latest-posts-heading">#' + escapeHtml(tag) + '</a>';
            }).join('') + '</div>'
            : '';
        const readingState = getReadingState(getPostReadingProgress(post));
        return '<article class="blackthemePostBox post-preview' + contentTypeClass + '"' + seriesAttribute + tagsAttribute + '>' +
            '<div class="blackthemePostInfo">' +
                '<div class="blackthemePostInfoMain">' +
                    '<div class="blackthemePostInfoImg"><img src="assets/images/author-avatar.webp" alt="' + escapeHtml(post.author) +
                        '" class="author-avatar-img" loading="lazy" decoding="async"></div>' +
                    '<div class="blackthemePostInfoContent">' +
                        '<div class="post-title-row">' +
                            (contentType === 'note' ? '<span class="post-content-type-note">دل‌نوشته</span>' : '') +
                            '<h2 class="blackthemePostBoxTitle"><a href="' + escapeHtml(post.url) + '">' + escapeHtml(post.title) + '</a></h2>' +
                            episode +
                        '</div>' +
                        '<span class="blackthemeDate"><b>' + escapeHtml(post.author) + '</b></span>' +
                    '</div>' +
                '</div>' +
            '</div>' +
            '<div class="blackthemePostText"><p>' + escapeHtml(post.description) + '</p>' + tags + '</div>' +
            '<div class="post-action-bar">' +
                '<div class="blackthemeCont"><a href="' + escapeHtml(post.url) + '">ادامه نوشته &larr;</a></div>' +
                '<div class="post-preview-actions">' + emptyBadge +
                    readingStateMarkup(readingState, 'post-read-state') +
                    '<button type="button" class="share-icon-btn post-preview-share" data-share-title="' + escapeHtml(post.title) +
                        '" data-share-url="' + escapeHtml(post.url) + '" aria-label="اشتراک‌گذاری «' + escapeHtml(post.title) +
                        '»" title="اشتراک‌گذاری نوشته">' + readerIcon('share') + '</button>' +
                '</div>' +
            '</div>' +
        '</article>';
    }

    function updateLibraryUrl() {
        const nextParams = new URLSearchParams();
        const search = searchInput ? searchInput.value.trim() : '';
        const kind = kindInput ? kindInput.value : 'story';
        const series = seriesInput ? seriesInput.value : 'all';
        const order = seriesOrderInput ? seriesOrderInput.value : 'desc';
        if (search) nextParams.set('q', search);
        if (kind !== 'story') nextParams.set('kind', kind);
        if (series !== 'all') nextParams.set('series', series);
        if (series !== 'all' && order === 'asc') nextParams.set('order', 'asc');
        if (activeTag) nextParams.set('tag', activeTag);
        const query = nextParams.toString();
        window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
    }

    function updateLoadState() {
        const remaining = filteredPosts.length - renderedCount;
        if (!sentinel || !loadStatus || !loadMoreButton) return;

        if (!filteredPosts.length) {
            sentinel.hidden = false;
            sentinel.classList.add('empty');
            loadStatus.textContent = 'نوشته‌ای با این فیلترها پیدا نشد.';
            loadMoreButton.hidden = true;
            return;
        }

        sentinel.classList.remove('empty');
        sentinel.hidden = remaining <= 0;
        loadStatus.textContent = remaining > 0
            ? remaining.toLocaleString('fa-IR') + ' نوشتهٔ دیگر در ادامه'
            : '';
        loadMoreButton.hidden = remaining <= 0;
    }

    function updateFilterStatus() {
        if (!filterStatus) return;
        const search = searchInput ? searchInput.value.trim() : '';
        const kind = kindInput ? kindInput.value : 'story';
        const series = seriesInput ? seriesInput.value : 'all';
        const hasActiveFilter = Boolean(search || activeTag || kind !== 'story' || series !== 'all');
        if (!hasActiveFilter) {
            filterStatus.textContent = '';
            return;
        }
        const visible = Math.min(renderedCount, filteredPosts.length);
        let message = 'نمایش ' + visible.toLocaleString('fa-IR') + ' از ' +
            filteredPosts.length.toLocaleString('fa-IR') + ' نوشته';
        if (activeTag) message += ' با برچسب «' + activeTag + '»';
        filterStatus.textContent = message;
    }

    function renderNextBatch() {
        if (renderedCount >= filteredPosts.length) {
            updateLoadState();
            return;
        }
        const nextPosts = filteredPosts.slice(renderedCount, renderedCount + batchSize);
        postList.insertAdjacentHTML('beforeend', nextPosts.map(renderPostCard).join(''));
        renderedCount += nextPosts.length;
        updateFilterStatus();
        updateLoadState();
    }

    function applyLibraryFilters() {
        const query = normalizeLibraryText(searchInput ? searchInput.value : '');
        const kind = kindInput ? kindInput.value : 'story';
        const series = seriesInput ? seriesInput.value : 'all';
        const tag = normalizeLibraryText(activeTag);
        filteredPosts = posts.filter(function (post) {
            const contentType = postContentType(post);
            if (kind === 'story' && contentType !== 'story') return false;
            if (kind === 'story' && !query && series === 'all' && post.series) return false;
            if (kind === 'series' && !post.series) return false;
            if (kind === 'standalone' && (post.series || contentType !== 'story')) return false;
            if (kind === 'note' && contentType !== 'note') return false;
            if (series !== 'all' && post.series !== series) return false;

            const postTags = Array.isArray(post.tags) ? post.tags : [];
            if (tag && !postTags.some(function (postTag) {
                return normalizeLibraryText(postTag) === tag;
            })) return false;

            if (!query) return true;
            const haystack = normalizeLibraryText([
                post.title,
                post.description,
                post.author,
                post.series,
                postTags.join(' ')
            ].join(' '));
            return haystack.includes(query);
        });
        if (series !== 'all') {
            const direction = seriesOrderInput && seriesOrderInput.value === 'asc' ? 1 : -1;
            filteredPosts.sort(function (first, second) {
                const episodeDifference = Number(first.episode || 0) - Number(second.episode || 0);
                if (episodeDifference) return episodeDifference * direction;
                return (new Date(first.date || 0) - new Date(second.date || 0)) * direction;
            });
        }

        postList.innerHTML = '';
        renderedCount = 0;
        postList.hidden = false;
        if (emptyState) emptyState.hidden = true;
        if (seriesInput) seriesInput.disabled = kind === 'standalone' || kind === 'note';
        if (seriesOrderControl) seriesOrderControl.hidden = series === 'all';
        if (postListTitle) {
            postListTitle.textContent = query
                ? 'نتایج جست‌وجو'
                : {
                    story: 'داستان‌های مستقل',
                    standalone: 'داستان‌های مستقل',
                    series: 'قسمت‌های پلی‌لیست‌ها',
                    note: 'دل‌نوشته‌ها',
                    all: 'همهٔ نوشته‌ها'
                }[kind] || 'داستان‌ها';
        }
        updateLibraryUrl();
        renderNextBatch();
    }

    postList.addEventListener('click', function (event) {
        const tagLink = event.target.closest('.post-registry-tags a');
        if (tagLink) {
            event.preventDefault();
            const tagUrl = new URL(tagLink.href, window.location.href);
            activeTag = tagUrl.searchParams.get('tag') || '';
            if (tagInput) tagInput.value = activeTag;
            if (searchInput) searchInput.value = '';
            if (kindInput) kindInput.value = 'all';
            if (seriesInput) seriesInput.value = 'all';
            applyLibraryFilters();
            return;
        }
        const shareButton = event.target.closest('.post-preview-share');
        if (!shareButton) return;
        const shareUrl = new URL(shareButton.dataset.shareUrl, window.location.href).href;
        handleSmartShare(event, shareButton.dataset.shareTitle + ' | سیاه و قلم', shareUrl);
    });

    const quickFilters = document.querySelector('.post-quick-filters');
    if (quickFilters) {
        quickFilters.addEventListener('click', function (event) {
            const link = event.target.closest('a');
            if (!link) return;
            const linkUrl = new URL(link.href, window.location.href);
            const nextKind = linkUrl.searchParams.get('kind') || 'story';
            event.preventDefault();
            activeTag = '';
            if (tagInput) tagInput.value = '';
            if (kindInput) kindInput.value = nextKind;
            if (seriesInput) seriesInput.value = 'all';
            applyLibraryFilters();
        });
    }

    if (searchInput) {
        searchInput.addEventListener('input', function () {
            window.clearTimeout(searchTimer);
            searchTimer = window.setTimeout(applyLibraryFilters, 180);
        });
    }
    if (kindInput) {
        kindInput.addEventListener('change', function () {
            if (['standalone', 'note'].includes(kindInput.value) && seriesInput) seriesInput.value = 'all';
            applyLibraryFilters();
        });
    }
    if (seriesInput) {
        seriesInput.addEventListener('change', function () {
            if (seriesInput.value !== 'all' && kindInput) kindInput.value = 'series';
            applyLibraryFilters();
        });
    }
    if (tagInput) {
        tagInput.addEventListener('change', function () {
            activeTag = tagInput.value;
            applyLibraryFilters();
        });
    }
    if (seriesOrderInput) seriesOrderInput.addEventListener('change', applyLibraryFilters);
    if (advancedToggle && advancedFilters) {
        advancedToggle.addEventListener('click', function () {
            setAdvancedFiltersOpen(advancedFilters.hidden);
        });
    }
    if (loadMoreButton) loadMoreButton.addEventListener('click', renderNextBatch);

    if (window.__COFFPEN_POST_LOAD_OBSERVER) {
        window.__COFFPEN_POST_LOAD_OBSERVER.disconnect();
        window.__COFFPEN_POST_LOAD_OBSERVER = null;
    }
    if ('IntersectionObserver' in window && sentinel) {
        const loadObserver = new IntersectionObserver(function (entries) {
            if (entries.some(function (entry) { return entry.isIntersecting; })) renderNextBatch();
        }, { rootMargin: '600px 0px' });
        window.__COFFPEN_POST_LOAD_OBSERVER = loadObserver;
        registerPageCleanup(function () {
            loadObserver.disconnect();
            if (window.__COFFPEN_POST_LOAD_OBSERVER === loadObserver) {
                window.__COFFPEN_POST_LOAD_OBSERVER = null;
            }
        });
        loadObserver.observe(sentinel);
    }

    applyLibraryFilters();
}

function initSeriesHub() {
    const hub = document.getElementById('seriesHub');
    const list = document.getElementById('seriesHubList');
    if (!hub || !list) return;
    if (new URLSearchParams(window.location.search).get('series')) {
        hub.hidden = true;
        return;
    }

    const posts = Array.isArray(window.COFFPEN_POSTS) ? window.COFFPEN_POSTS : [];
    const groups = posts.reduce(function (result, post) {
        if (!post.series) return result;
        if (!result[post.series]) result[post.series] = [];
        result[post.series].push(post);
        return result;
    }, {});

    const seriesUpdates = Object.keys(groups).map(function (name) {
        const latestEpisodeFirst = groups[name].slice().sort(function (a, b) {
            const episodeDifference = Number(b.episode || 0) - Number(a.episode || 0);
            return episodeDifference || (new Date(b.date) - new Date(a.date));
        });
        return {
            name,
            posts: latestEpisodeFirst,
            latest: latestEpisodeFirst[0],
            cover: latestEpisodeFirst.find(function (post) { return post.image; })
        };
    }).sort(function (a, b) {
        return new Date(b.latest.date) - new Date(a.latest.date);
    });

    if (!seriesUpdates.length) {
        hub.hidden = true;
        return;
    }

    function getSeriesCoverThumb(source) {
        if (!source || typeof source !== 'string') return source;
        const marker = 'assets/images/';
        if (source.indexOf(marker) !== 0) return source;
        return marker + 'thumbs/' + source.slice(marker.length);
    }

    function renderSeriesCards() {
        return seriesUpdates.map(function (update, updateIndex) {
        const latest = update.latest;
        const episodeNumber = Number(latest.episode || update.posts.length).toLocaleString('fa-IR');
        const episodeProgress = update.posts.map(getPostReadingProgress);
        const playlistReadingState = episodeProgress.length && episodeProgress.every(function (progress) {
            return progress >= 0.9;
        })
            ? 'read'
            : (episodeProgress.some(function (progress) { return progress > 0; }) ? 'started' : 'unread');
        // Two cards are visible on a phone at first paint; keep only those
        // eager so a long library still lazy-loads the rest of its covers.
        const coverLoading = updateIndex < 2 ? 'eager' : 'lazy';
        const coverPriority = updateIndex < 2 ? 'high' : 'low';
        const coverMarkup = update.cover && update.cover.image
            ? '<img src="' + escapeHtml(getSeriesCoverThumb(update.cover.image)) + '" data-fallback-src="' + escapeHtml(update.cover.image) +
                '" alt="" width="360" height="450" loading="' + coverLoading + '" decoding="' + (coverLoading === 'eager' ? 'sync' : 'async') + '" fetchpriority="' + coverPriority +
                '" onerror="this.onerror=null;this.src=this.dataset.fallbackSrc">'
            : '<span class="series-update-cover-fallback" aria-hidden="true">' + readerIcon('layers') + '</span>';
        return '<a class="series-hub-card" href="index.html?series=' + encodeURIComponent(update.name) + '#latest-posts-heading">' +
            '<span class="series-update-cover">' + coverMarkup +
                readingStateMarkup(playlistReadingState, 'series-read-state') + '</span>' +
            '<span class="series-hub-copy"><strong>' + escapeHtml(update.name) + '</strong></span>' +
            '<span class="series-hub-latest">' +
                '<span class="series-update-badge">قسمت جدید ' + episodeNumber + '</span>' +
            '</span>' +
        '</a>';
        }).join('');
    }

    // sync-posts.js places the first series cards directly in index.html so
    // the browser can paint the LCP image immediately. Keep those cards and
    // only add per-device reading state after the first paint; rebuild only
    // when the page has no static cards (for example an older cached build).
    const staticCards = list.querySelectorAll('.series-hub-card');
    if (!staticCards.length) {
        list.innerHTML = renderSeriesCards();
    } else {
        seriesUpdates.forEach(function (update, updateIndex) {
            const card = staticCards[updateIndex];
            if (!card) return;
            const cover = card.querySelector('.series-update-cover');
            if (!cover || cover.querySelector('.series-read-state')) return;
            const episodeProgress = update.posts.map(getPostReadingProgress);
            const playlistReadingState = episodeProgress.length && episodeProgress.every(function (progress) {
                return progress >= 0.9;
            })
                ? 'read'
                : (episodeProgress.some(function (progress) { return progress > 0; }) ? 'started' : 'unread');
            cover.insertAdjacentHTML('beforeend', readingStateMarkup(playlistReadingState, 'series-read-state'));
        });
    }
    hub.hidden = false;

    const carouselControls = hub.querySelector('.series-carousel-controls');
    function updateCarouselControls() {
        if (!carouselControls) return;
        carouselControls.hidden = list.scrollWidth <= list.clientWidth + 2;
    }
    if (carouselControls) {
        carouselControls.addEventListener('click', function (event) {
            const button = event.target.closest('[data-series-scroll]');
            if (!button) return;
            const direction = button.dataset.seriesScroll === 'next' ? -1 : 1;
            list.scrollBy({ left: direction * list.clientWidth * 0.78, behavior: 'smooth' });
        });
    }
    window.requestAnimationFrame(updateCarouselControls);
    window.addEventListener('resize', updateCarouselControls, { passive: true });
}

function initStoryPlaylist() {
    const posts = Array.isArray(window.COFFPEN_POSTS) ? window.COFFPEN_POSTS : [];
    const story = document.querySelector('.story-body');
    if (!story || !posts.length) return;

    let filename = '';
    try {
        filename = decodeURIComponent(window.location.pathname.split('/').pop() || '');
    } catch (error) {
        filename = window.location.pathname.split('/').pop() || '';
    }

    const current = posts.find(function (post) { return post.filename === filename; });
    if (!current || !current.series) return;

    const episodes = posts.filter(function (post) {
        return post.series === current.series;
    }).sort(function (a, b) {
        return Number(a.episode || 0) - Number(b.episode || 0);
    });
    if (!episodes.length) return;

    const currentIndex = episodes.findIndex(function (post) { return post.filename === current.filename; });
    const previous = currentIndex > 0 ? episodes[currentIndex - 1] : null;
    const next = currentIndex < episodes.length - 1 ? episodes[currentIndex + 1] : null;
    const playlist = document.createElement('nav');
    playlist.className = 'story-playlist';
    playlist.setAttribute('aria-label', 'پلی‌لیست مجموعه ' + current.series);
    playlist.innerHTML =
        '<div class="story-playlist-head">' +
            '<div><span>از مجموعه</span><strong>' + escapeHtml(current.series) + '</strong></div>' +
            '<button type="button" class="story-playlist-toggle" aria-expanded="false">' +
                readerIcon('layers') + episodes.length.toLocaleString('fa-IR') + ' قسمت' +
            '</button>' +
        '</div>' +
        '<div class="story-playlist-list" hidden>' +
            episodes.map(function (post) {
                const active = post.filename === current.filename;
                const readingState = getReadingState(getPostReadingProgress(post));
                return '<a href="../' + escapeHtml(post.url) + '"' + (active ? ' class="active" aria-current="page"' : '') + '>' +
                    '<span>قسمت ' + Number(post.episode || 0).toLocaleString('fa-IR') + '</span>' +
                    '<strong>' + escapeHtml(post.title) + '</strong>' +
                    readingStateMarkup(readingState, 'post-read-state') +
                '</a>';
            }).join('') +
        '</div>' +
        '<div class="story-playlist-nav">' +
            (previous ? '<a href="../' + escapeHtml(previous.url) + '">→ قسمت قبلی</a>' : '<span></span>') +
            '<a href="../index.html?series=' + encodeURIComponent(current.series) + '#latest-posts-heading">همه قسمت‌ها</a>' +
            (next ? '<a href="../' + escapeHtml(next.url) + '">قسمت بعدی ←</a>' : '<span></span>') +
        '</div>';

    story.parentNode.insertBefore(playlist, story);
    const toggle = playlist.querySelector('.story-playlist-toggle');
    const episodeList = playlist.querySelector('.story-playlist-list');
    toggle.addEventListener('click', function () {
        episodeList.hidden = !episodeList.hidden;
        toggle.setAttribute('aria-expanded', episodeList.hidden ? 'false' : 'true');
        toggle.classList.toggle('active', !episodeList.hidden);
    });
}

function initStoryHero() {
    const story = document.querySelector('.story-body');
    const hero = document.querySelector('.headerImage:not(.site-hero)');
    if (!story || !hero || hero.dataset.storyHeroReady === 'true') return;
    hero.dataset.storyHeroReady = 'true';

    let filename = '';
    try {
        filename = decodeURIComponent(window.location.pathname.split('/').pop() || '');
    } catch (error) {
        filename = window.location.pathname.split('/').pop() || '';
    }

    const posts = Array.isArray(window.COFFPEN_POSTS) ? window.COFFPEN_POSTS : [];
    const current = posts.find(function (post) { return post.filename === filename; }) || null;
    const titleElement = document.querySelector('.blackthemePostBoxTitle');
    const title = titleElement ? titleElement.textContent.trim() : 'این نوشته';
    const descriptionMeta = document.querySelector('meta[name="description"]');
    const plainText = (story.innerText || story.textContent || '').replace(/\s+/g, ' ').trim();
    const summary = current && current.description
        ? current.description
        : descriptionMeta && descriptionMeta.content
            ? descriptionMeta.content
            : plainText.slice(0, 180) + (plainText.length > 180 ? '…' : '');
    const wordCount = plainText
        ? plainText.split(/\s+/).filter(Boolean).length
        : Number(current && current.wordCount) || 0;
    const readMinutes = Math.max(1, Math.ceil(wordCount / 180));
    const series = current && current.series ? current.series : '';
    const episode = Number(current && current.episode) || 0;
    const seriesEpisodes = series
        ? posts.filter(function (post) { return post.series === series; })
        : [];
    const chapterLabel = episode
        ? 'پیش‌درآمد قسمت ' + episode.toLocaleString('fa-IR')
        : 'پیش از شروع خواندن';
    const playlistHref = series
        ? '../index.html?series=' + encodeURIComponent(series) + '#latest-posts-heading'
        : '../index.html#latest-posts-heading';
    const article = story.closest('article');
    if (article && !article.id) article.id = 'story-reading-start';

    hero.classList.add('story-hero');
    hero.setAttribute('aria-label', 'پیش‌درآمد ' + title);
    hero.innerHTML =
        '<div class="story-hero-main">' +
            '<div class="story-hero-kicker">' + escapeHtml(chapterLabel) + '</div>' +
            '<p class="story-hero-summary">' + escapeHtml(summary || 'آماده‌ای؟ روایت از همین‌جا ادامه پیدا می‌کند.') + '</p>' +
            '<div class="story-hero-meta">' +
                (series ? '<a href="' + playlistHref + '" title="مشاهده همه قسمت‌ها">' + readerIcon('layers') + escapeHtml(series) + '</a>' : '') +
                '<span>' + readerIcon('clock') + readMinutes.toLocaleString('fa-IR') + ' دقیقه مطالعه</span>' +
                '<span>' + wordCount.toLocaleString('fa-IR') + ' کلمه</span>' +
            '</div>' +
        '</div>' +
        (episode
            ? '<div class="story-hero-chapter"><span>قسمت</span><strong>' + episode.toLocaleString('fa-IR') + '</strong><small>' +
                (seriesEpisodes.length ? 'از ' + seriesEpisodes.length.toLocaleString('fa-IR') + ' قسمت منتشرشده' : escapeHtml(series)) +
              '</small></div>'
            : '<div class="story-hero-chapter"><span>زمان مطالعه</span><strong>' + readMinutes.toLocaleString('fa-IR') + '</strong><small>دقیقه</small></div>') +
        '<div class="story-hero-footer">' +
            '<a class="story-hero-start" href="#story-reading-start">شروع خواندن ↓</a>' +
            '<div class="story-hero-progress-track" aria-hidden="true"><span></span></div>' +
            '<span class="story-hero-progress-value">۰٪</span>' +
        '</div>';

    const progressBar = hero.querySelector('.story-hero-progress-track span');
    const progressValue = hero.querySelector('.story-hero-progress-value');
    let ticking = false;
    function renderStoryHeroProgress(percent) {
        const normalized = Math.min(1, Math.max(0, Number(percent) || 0));
        progressBar.style.transform = 'scaleX(' + normalized + ')';
        progressValue.textContent = Math.round(normalized * 100).toLocaleString('fa-IR') + '٪';
    }
    function updateStoryHeroProgress() {
        if (document.body.classList.contains('reader-book-mode')) {
            ticking = false;
            return;
        }
        const rect = story.getBoundingClientRect();
        const total = Math.max(1, story.scrollHeight - window.innerHeight * 0.55);
        const percent = Math.min(1, Math.max(0, (-rect.top + window.innerHeight * 0.3) / total));
        renderStoryHeroProgress(percent);
        ticking = false;
    }
    addPageEventListener(window, 'coffpen:reader-progress', function (event) {
        if (event.detail) renderStoryHeroProgress(event.detail.percent);
    });
    addPageEventListener(window, 'scroll', function () {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(updateStoryHeroProgress);
    }, { passive: true });
    updateStoryHeroProgress();
}

function initSeriesFilter() {
    if (document.querySelector('.post-library-controls')) return;
    const params = new URLSearchParams(window.location.search);
    const requestedSeries = params.get('series');
    const requestedTag = params.get('tag');
    if (!requestedSeries && !requestedTag) return;

    const posts = Array.from(document.querySelectorAll('.post-preview'));
    const postList = document.getElementById('postList');
    const emptyState = document.querySelector('.empty-posts');
    const seriesHub = document.getElementById('seriesHub');
    let visibleCount = 0;

    posts.forEach(function (post) {
        const belongs = requestedSeries
            ? post.getAttribute('data-series') === requestedSeries
            : (post.getAttribute('data-tags') || '').split('|').includes(requestedTag);
        post.hidden = !belongs;
        if (belongs) visibleCount += 1;
    });

    if (seriesHub) seriesHub.hidden = true;

    if (postList && !document.querySelector('.series-filter-summary')) {
        const summary = document.createElement('div');
        summary.className = 'series-filter-summary';
        summary.innerHTML = '<strong>' +
            escapeHtml(requestedSeries ? 'مجموعه «' + requestedSeries + '»' : 'برچسب «' + requestedTag + '»') +
            '</strong><a href="index.html#latest-posts-heading">نمایش همه نوشته‌ها ←</a>';
        postList.parentNode.insertBefore(summary, postList);
    }

    if (emptyState && visibleCount === 0) {
        const emptyTitle = emptyState.querySelector('h2');
        const emptyText = emptyState.querySelector('p');
        const emptyLink = emptyState.querySelector('a');
        if (emptyTitle) {
            emptyTitle.textContent = requestedSeries
                ? 'هنوز قسمتی از این مجموعه منتشر نشده است'
                : 'هنوز نوشته‌ای با این برچسب منتشر نشده است';
        }
        if (emptyText) {
            emptyText.textContent = requestedSeries
                ? 'قسمت‌های مجموعه «' + requestedSeries + '» پس از انتشار اینجا نمایش داده می‌شوند.'
                : 'نوشته‌های دارای برچسب «' + requestedTag + '» پس از انتشار اینجا نمایش داده می‌شوند.';
        }
        if (emptyLink) {
            emptyLink.href = 'index.html#latest-posts-heading';
            emptyLink.textContent = 'بازگشت به همه نوشته‌ها';
        }
    } else if (emptyState && posts.length > 0) {
        emptyState.hidden = true;
    }
}

function initLongformReader() {
    if (document.getElementById('postContent')) return;

    const story = document.querySelector('.story-body');
    if (!story || story.dataset.readerReady === 'true') return;
    story.dataset.readerReady = 'true';
    normalizeLooseStoryContent(story);
    story.querySelectorAll('[style*="font-size"]').forEach(function (element) {
        element.style.removeProperty('font-size');
    });

    const plainText = (story.innerText || story.textContent || '').trim();
    const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
    const storageKey = 'coffpen_reader_' + window.location.pathname;
    const progressStorageKey = readingProgressKey(window.location.pathname);
    const prefsKey = 'coffpen_reader_preferences';
    const savedPosition = readReaderStorage(storageKey, {});
    const prefs = Object.assign({
        mode: 'scroll',
        fontScale: 1,
        lineHeight: 2.1,
        width: 760,
        readerTheme: 'auto',
        focus: false,
        rememberPosition: false
    }, readReaderStorage(prefsKey, {}));
    const initialReadingProgress = readReaderStorage(progressStorageKey, {});
    if (!Number(initialReadingProgress.percent)) {
        writeReaderStorage(progressStorageKey, {
            percent: 0.01,
            updatedAt: Date.now()
        });
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'reader-toolbar';
    toolbar.setAttribute('aria-label', 'ابزارهای مطالعه');
    toolbar.innerHTML =
        '<div class="reader-actions">' +
            readerButton('share', 'share', 'اشتراک‌گذاری نوشته') +
            readerButton('mode', 'book', 'حالت ورق‌زدن') +
            readerButton('bookmark', 'bookmark', 'ذخیره محل مطالعه') +
            readerButton('focus', 'focus', 'حالت تمرکز') +
            readerButton('toc', 'list', 'فهرست بخش‌ها', 'reader-toc-toggle') +
            readerButton('settings', 'settings', 'تنظیمات مطالعه') +
        '</div>' +
        '<div class="reader-settings-panel" hidden>' +
            '<div class="reader-setting-group" aria-label="اندازه قلم">' +
                readerButton('font-down', 'minus', 'کوچک‌کردن قلم') +
                '<span class="reader-setting-value" data-reader-value="font">۱۰۰٪</span>' +
                readerButton('font-up', 'plus', 'بزرگ‌کردن قلم') +
            '</div>' +
            '<div class="reader-setting-group" aria-label="فاصله خطوط">' +
                readerButton('line-height', 'lines', 'تغییر فاصله خطوط') +
                '<span class="reader-setting-value" data-reader-value="line">معمولی</span>' +
            '</div>' +
            '<div class="reader-setting-group" aria-label="عرض متن">' +
                readerButton('width', 'width', 'تغییر عرض متن') +
                '<span class="reader-setting-value" data-reader-value="width">متوسط</span>' +
            '</div>' +
            '<div class="reader-setting-group" aria-label="پوسته مطالعه">' +
                readerButton('reader-theme', 'sun', 'تغییر پوسته مطالعه') +
                '<span class="reader-setting-value" data-reader-value="theme">خودکار</span>' +
            '</div>' +
        '</div>' +
        '<div class="reader-toc-panel" hidden></div>';

    story.parentNode.insertBefore(toolbar, story);
    story.classList.add('reader-source');

    const progress = document.createElement('div');
    progress.className = 'reader-progress';
    progress.setAttribute('aria-hidden', 'true');
    progress.innerHTML = '<span></span>';
    document.body.appendChild(progress);

    const book = document.createElement('section');
    book.className = 'reader-book';
    book.hidden = true;
    book.innerHTML =
        '<button type="button" class="reader-page-nav reader-page-prev" data-page-action="prev" aria-label="صفحه قبل" title="صفحه قبل">' + readerIcon('chevron-right') + '</button>' +
        '<div class="reader-book-stage"></div>' +
        '<button type="button" class="reader-page-nav reader-page-next" data-page-action="next" aria-label="صفحه بعد" title="صفحه بعد">' + readerIcon('chevron-left') + '</button>' +
        '<div class="reader-page-counter" aria-live="polite"></div>';
    story.insertAdjacentElement('afterend', book);

    const headings = Array.from(story.querySelectorAll('h2, h3'));
    const tocButton = toolbar.querySelector('[data-reader-action="toc"]');
    const tocPanel = toolbar.querySelector('.reader-toc-panel');
    if (headings.length < 2) {
        if (tocButton) tocButton.hidden = true;
    } else {
        tocPanel.innerHTML = headings.map(function (heading, index) {
            if (!heading.id) heading.id = 'reader-section-' + (index + 1);
            return '<a href="#' + heading.id + '" data-reader-heading="' + heading.id + '">' +
                escapeHtml(heading.textContent.trim()) + '</a>';
        }).join('');
    }

    addReaderPausePoint(story, wordCount, function () {
        prefs.rememberPosition = true;
        applyReaderPreferences();
        saveReaderPosition(true);
        showToast('این نقطه ذخیره شد و یادآوری محل مطالعه روشن است.');
    });
    applyReaderPreferences();

    let pages = [];
    let currentPage = 0;
    let resizeTimer = null;
    let scrollTimer = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let bookBuildToken = 0;
    let pageTurnTimer = null;
    let readerLayoutResolved = false;
    const readerLayoutReady = waitForReaderLayout().then(function () {
        readerLayoutResolved = true;
    });

    function applyReaderPreferences() {
        document.documentElement.style.setProperty('--reader-font-scale', prefs.fontScale);
        document.documentElement.style.setProperty('--reader-line-height', prefs.lineHeight);
        document.documentElement.style.setProperty('--reader-width', prefs.width + 'px');
        document.documentElement.setAttribute('data-reader-theme', prefs.readerTheme);
        document.body.classList.toggle('reader-focus', Boolean(prefs.focus));
        const focusButton = toolbar.querySelector('[data-reader-action="focus"]');
        if (focusButton) focusButton.classList.toggle('active', Boolean(prefs.focus));
        const bookmarkButton = toolbar.querySelector('[data-reader-action="bookmark"]');
        if (bookmarkButton) {
            bookmarkButton.classList.toggle('active', Boolean(prefs.rememberPosition));
            bookmarkButton.setAttribute('aria-pressed', prefs.rememberPosition ? 'true' : 'false');
            bookmarkButton.setAttribute('title', prefs.rememberPosition ? 'غیرفعال‌کردن ذخیره محل مطالعه' : 'فعال‌کردن ذخیره محل مطالعه');
            bookmarkButton.setAttribute('aria-label', prefs.rememberPosition ? 'غیرفعال‌کردن ذخیره محل مطالعه' : 'فعال‌کردن ذخیره محل مطالعه');
        }
        updateReaderSettingsLabels(toolbar, prefs);
        writeReaderStorage(prefsKey, prefs);
    }

    function setMode(mode, preserveBlock) {
        prefs.mode = mode === 'book' ? 'book' : 'scroll';
        const modeButton = toolbar.querySelector('[data-reader-action="mode"]');
        if (modeButton) {
            modeButton.classList.toggle('active', prefs.mode === 'book');
            modeButton.setAttribute('title', prefs.mode === 'book' ? 'حالت اسکرول' : 'حالت ورق‌زدن');
            modeButton.setAttribute('aria-label', prefs.mode === 'book' ? 'حالت اسکرول' : 'حالت ورق‌زدن');
        }

        if (prefs.mode === 'book') {
            const block = typeof preserveBlock === 'number' ? preserveBlock : getCurrentReaderBlock(story);
            story.hidden = true;
            book.hidden = false;
            document.body.classList.add('reader-book-mode');
            queueStableBookBuild(block);
        } else {
            bookBuildToken += 1;
            book.classList.remove('reader-book-loading');
            const block = typeof preserveBlock === 'number' ? preserveBlock : getCurrentBookBlock();
            story.hidden = false;
            book.hidden = true;
            document.body.classList.remove('reader-book-mode');
            window.requestAnimationFrame(function () {
                scrollToReaderBlock(story, block, false);
                updateScrollProgress();
            });
        }
        writeReaderStorage(prefsKey, prefs);
    }

    function waitForReaderLayout() {
        const imagePromises = Array.from(story.querySelectorAll('img')).map(function (image) {
            return new Promise(function (resolve) {
                let settled = false;
                let timeoutId = null;

                function finish() {
                    if (settled) return;
                    settled = true;
                    if (timeoutId) window.clearTimeout(timeoutId);
                    image.removeEventListener('load', finish);
                    image.removeEventListener('error', finish);
                    if (image.complete && image.naturalWidth && typeof image.decode === 'function') {
                        image.decode().catch(function () {}).then(resolve);
                    } else {
                        resolve();
                    }
                }

                if (image.complete) {
                    finish();
                    return;
                }

                image.addEventListener('load', finish);
                image.addEventListener('error', finish);
                timeoutId = window.setTimeout(finish, 8000);
            });
        });
        const fontsReady = document.fonts && document.fonts.ready
            ? document.fonts.ready.catch(function () {})
            : Promise.resolve();

        return Promise.all([fontsReady].concat(imagePromises));
    }

    function queueStableBookBuild(targetBlock) {
        const buildToken = ++bookBuildToken;
        const stage = book.querySelector('.reader-book-stage');
        const counter = book.querySelector('.reader-page-counter');

        if (!readerLayoutResolved) {
            book.classList.add('reader-book-loading');
            stage.innerHTML = '';
            if (counter) counter.textContent = 'در حال آماده‌سازی صفحه‌ها…';
        }

        readerLayoutReady.then(function () {
            if (buildToken !== bookBuildToken || prefs.mode !== 'book') return;
            window.requestAnimationFrame(function () {
                window.requestAnimationFrame(function () {
                    if (buildToken !== bookBuildToken || prefs.mode !== 'book') return;
                    buildBookPages(targetBlock);
                    book.classList.remove('reader-book-loading');
                });
            });
        });
    }

    function scheduleBookRebuild() {
        if (prefs.mode !== 'book' || !readerLayoutResolved) return;
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(function () {
            if (prefs.mode === 'book') queueStableBookBuild(getCurrentBookBlock());
        }, 120);
    }

    function buildBookPages(targetBlock) {
        const stage = book.querySelector('.reader-book-stage');
        stage.innerHTML = '';
        pages = [];
        currentPage = 0;

        const blocks = Array.from(story.children);

        blocks.forEach(function (block, index) {
            block.dataset.readerBlock = index;
        });

        function createPage() {
            const page = document.createElement('article');
            page.className = 'reader-book-page measuring';
            page.dataset.startBlock = '0';
            stage.appendChild(page);
            pages.push(page);
            return page;
        }

        let page = createPage();
        let breakAfterCover = false;
        blocks.forEach(function (block, index) {
            const clone = block.cloneNode(true);
            clone.dataset.readerBlock = index;
            if (breakAfterCover) {
                breakAfterCover = false;
                page = createPage();
                page.dataset.startBlock = index;
            }
            if (!page.children.length) page.dataset.startBlock = index;
            page.appendChild(clone);

            if (page.scrollHeight > page.clientHeight && page.children.length > 1) {
                page.removeChild(clone);
                page = createPage();
                page.dataset.startBlock = index;
                page.appendChild(clone);
            }

            if (page.scrollHeight > page.clientHeight) {
                page.removeChild(clone);
                const words = (block.innerText || block.textContent || '').trim().split(/\s+/).filter(Boolean);

                if (words.length > 1 && /^(P|BLOCKQUOTE|LI|DIV)$/.test(block.tagName)) {
                    let remaining = words.slice();
                    while (remaining.length) {
                        if (page.children.length) page = createPage();
                        page.dataset.startBlock = index;

                        const piece = block.cloneNode(false);
                        piece.dataset.readerBlock = index;
                        page.appendChild(piece);

                        let low = 1;
                        let high = remaining.length;
                        let best = 1;
                        while (low <= high) {
                            const middle = Math.floor((low + high) / 2);
                            piece.textContent = remaining.slice(0, middle).join(' ');
                            if (page.scrollHeight <= page.clientHeight) {
                                best = middle;
                                low = middle + 1;
                            } else {
                                high = middle - 1;
                            }
                        }

                        const trailingWords = remaining.length - best;
                        const minimumFinalPageWords = 24;
                        const balancedBest = trailingWords > 0 && trailingWords < minimumFinalPageWords &&
                            best > minimumFinalPageWords
                            ? best - (minimumFinalPageWords - trailingWords)
                            : best;
                        piece.textContent = remaining.slice(0, balancedBest).join(' ');
                        remaining = remaining.slice(balancedBest);
                        if (remaining.length) page = createPage();
                    }
                } else {
                    page.appendChild(clone);
                    clone.classList.add('reader-oversized-block');
                }
            }

            // A leading image is the book's cover: it gets a page of its own.
            if (index === 0 && blocks.length > 1 && block.querySelector('img') && !(block.textContent || '').trim()) {
                page.classList.add('reader-book-cover');
                breakAfterCover = true;
            }
        });

        if (pages.length > 1 && !pages[pages.length - 1].children.length) {
            pages[pages.length - 1].remove();
            pages.pop();
        }

        pages.forEach(function (readerPage) {
            readerPage.classList.remove('measuring');
            readerPage.dataset.words = String((readerPage.textContent || '').trim().split(/\s+/).filter(Boolean).length);
        });

        const postNav = document.querySelector('.post-nav');
        const endPage = document.createElement('article');
        endPage.className = 'reader-book-page reader-book-end';
        endPage.dataset.startBlock = pages[pages.length - 1].dataset.startBlock;
        endPage.dataset.words = '0';
        endPage.innerHTML = '<p class="reader-end-mark" aria-hidden="true">✦</p><h2 class="reader-end-title">پایان</h2>' +
            '<p class="reader-end-lead">اگر خواندنش خوش گذشت، ادامه‌اش را از اینجا بردارید.</p>' +
            (postNav ? postNav.outerHTML : '');
        stage.appendChild(endPage);
        pages.push(endPage);

        const wantedBlock = Number.isFinite(Number(targetBlock)) ? Number(targetBlock) : 0;
        let foundPage = pages.findIndex(function (candidate) {
            return Number(candidate.dataset.startBlock || 0) === wantedBlock;
        });
        if (foundPage < 0) {
            pages.forEach(function (candidate, index) {
                if (Number(candidate.dataset.startBlock || 0) <= wantedBlock) foundPage = index;
            });
        }
        currentPage = foundPage >= 0 ? foundPage : 0;
        showBookPage(currentPage, false);
    }

    function finishPageTurn() {
        window.clearTimeout(pageTurnTimer);
        pages.forEach(function (page) {
            page.classList.remove('flip-out', 'flip-in', 'under');
        });
    }

    function remainingReadingText() {
        const storyPages = pages.filter(function (page) { return !page.classList.contains('reader-book-end'); });
        if (!storyPages.length) return '';
        const upcoming = storyPages.slice(currentPage + 1).reduce(function (sum, page) {
            return sum + Number(page.dataset.words || 0);
        }, 0);
        if (currentPage >= storyPages.length - 1 || upcoming === 0) return 'آخرین صفحه';
        const minutes = Math.ceil(upcoming / 180);
        return minutes <= 1 ? 'کمتر از یک دقیقه تا پایان' : minutes.toLocaleString('fa-IR') + ' دقیقه تا پایان';
    }

    function showBookPage(index, animate) {
        if (!pages.length) return;
        finishPageTurn();
        const previousPage = pages.findIndex(function (page) { return page.classList.contains('active'); });
        currentPage = Math.max(0, Math.min(index, pages.length - 1));
        const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const turning = animate && !reduceMotion && previousPage >= 0 && previousPage !== currentPage;
        pages.forEach(function (page, pageIndex) {
            page.classList.toggle('active', pageIndex === currentPage);
        });
        if (turning) {
            const forward = currentPage > previousPage;
            if (forward) {
                pages[previousPage].classList.add('flip-out');
            } else {
                pages[previousPage].classList.add('under');
                pages[currentPage].classList.add('flip-in');
            }
            pageTurnTimer = window.setTimeout(finishPageTurn, 620);
        }

        const counter = book.querySelector('.reader-page-counter');
        const onEndPage = pages[currentPage].classList.contains('reader-book-end');
        const storyPageCount = pages.filter(function (page) { return !page.classList.contains('reader-book-end'); }).length;
        counter.textContent = onEndPage
            ? 'پایان'
            : 'صفحه ' + (currentPage + 1).toLocaleString('fa-IR') + ' از ' + storyPageCount.toLocaleString('fa-IR') +
                ' · ' + remainingReadingText();
        book.querySelector('[data-page-action="prev"]').disabled = currentPage === 0;
        book.querySelector('[data-page-action="next"]').disabled = currentPage === pages.length - 1;
        updateBookProgress(animate);
        saveReaderPosition();
    }

    function getCurrentBookBlock() {
        if (!pages[currentPage]) return 0;
        return Number(pages[currentPage].dataset.startBlock || 0);
    }

    function updateScrollProgress(trackStatus) {
        if (prefs.mode !== 'scroll') return;
        const rect = story.getBoundingClientRect();
        const total = Math.max(1, story.scrollHeight - window.innerHeight * 0.6);
        const read = Math.max(0, -rect.top + window.innerHeight * 0.25);
        const percent = Math.min(1, read / total);
        progress.querySelector('span').style.transform = 'scaleX(' + percent + ')';
        if (trackStatus) {
            trackReadingProgress(percent, {
                mode: 'scroll',
                block: getCurrentReaderBlock(story)
            });
        }
        window.dispatchEvent(new CustomEvent('coffpen:reader-progress', {
            detail: { percent: percent, mode: 'scroll' }
        }));
    }

    function updateBookProgress(trackStatus) {
        const percent = pages.length ? (currentPage + 1) / pages.length : 0;
        progress.querySelector('span').style.transform = 'scaleX(' + percent + ')';
        if (trackStatus) {
            trackReadingProgress(percent, {
                mode: 'book',
                block: getCurrentBookBlock(),
                page: currentPage
            });
        }
        window.dispatchEvent(new CustomEvent('coffpen:reader-progress', {
            detail: {
                percent: percent,
                mode: 'book',
                page: currentPage + 1,
                totalPages: pages.length
            }
        }));
    }

    function trackReadingProgress(percent, position) {
        const previous = readReaderStorage(progressStorageKey, {});
        const highestPercent = Math.max(Number(previous.percent) || 0, Number(percent) || 0, 0.01);
        writeReaderStorage(progressStorageKey, Object.assign({}, previous, position || {}, {
            percent: Math.min(1, highestPercent),
            updatedAt: Date.now()
        }));
    }

    function saveReaderPosition(force) {
        if (!prefs.rememberPosition && force !== true) return;
        const data = prefs.mode === 'book'
            ? { mode: 'book', block: getCurrentBookBlock(), page: currentPage, savedAt: Date.now() }
            : {
                mode: 'scroll',
                block: getCurrentReaderBlock(story),
                percent: getReaderScrollPercent(story),
                savedAt: Date.now()
            };
        writeReaderStorage(storageKey, data);
    }

    toolbar.addEventListener('click', function (event) {
        const button = event.target.closest('[data-reader-action]');
        if (!button) return;
        const action = button.dataset.readerAction;

        if (action === 'share') {
            const shareData = getStoryShareData();
            handleSmartShare(event, shareData.title, shareData.url);
        } else if (action === 'mode') {
            setMode(prefs.mode === 'book' ? 'scroll' : 'book');
        } else if (action === 'bookmark') {
            prefs.rememberPosition = !prefs.rememberPosition;
            applyReaderPreferences();
            if (prefs.rememberPosition) {
                saveReaderPosition(true);
                showToast('ذخیره خودکار محل مطالعه فعال شد.');
            } else {
                writeReaderStorage(storageKey, {});
                showToast('ذخیره محل مطالعه غیرفعال و موقعیت قبلی پاک شد.');
            }
        } else if (action === 'focus') {
            prefs.focus = !prefs.focus;
            button.classList.toggle('active', prefs.focus);
            applyReaderPreferences();
        } else if (action === 'settings') {
            const panel = toolbar.querySelector('.reader-settings-panel');
            panel.hidden = !panel.hidden;
            tocPanel.hidden = true;
        } else if (action === 'toc') {
            tocPanel.hidden = !tocPanel.hidden;
            toolbar.querySelector('.reader-settings-panel').hidden = true;
        } else if (action === 'font-up' || action === 'font-down') {
            const fontChange = action === 'font-up' ? 0.1 : -0.1;
            prefs.fontScale = Math.round(
                Math.min(1.6, Math.max(0.8, Number(prefs.fontScale || 1) + fontChange)) * 100
            ) / 100;
            applyReaderPreferences();
            rebuildBookAfterPreferenceChange();
        } else if (action === 'line-height') {
            const lines = [1.75, 2.1, 2.5];
            prefs.lineHeight = lines[(lines.indexOf(prefs.lineHeight) + 1) % lines.length];
            applyReaderPreferences();
            rebuildBookAfterPreferenceChange();
        } else if (action === 'width') {
            const widths = [620, 760, 900];
            prefs.width = widths[(widths.indexOf(prefs.width) + 1) % widths.length];
            applyReaderPreferences();
            rebuildBookAfterPreferenceChange();
        } else if (action === 'reader-theme') {
            const themes = ['auto', 'paper', 'light', 'dark'];
            prefs.readerTheme = themes[(themes.indexOf(prefs.readerTheme) + 1) % themes.length];
            applyReaderPreferences();
        }
    });

    tocPanel.addEventListener('click', function (event) {
        const link = event.target.closest('a[data-reader-heading]');
        if (!link) return;
        event.preventDefault();
        const target = story.querySelector('#' + link.dataset.readerHeading);
        if (!target) return;
        const block = Array.from(story.children).indexOf(target);
        if (prefs.mode === 'book') {
            queueStableBookBuild(block);
        } else {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        tocPanel.hidden = true;
    });

    book.addEventListener('click', function (event) {
        const pauseButton = event.target.closest('.reader-pause-point button');
        if (pauseButton) {
            prefs.rememberPosition = true;
            applyReaderPreferences();
            saveReaderPosition(true);
            showToast('این صفحه ذخیره شد و یادآوری محل مطالعه روشن است.');
            return;
        }
        const pageButton = event.target.closest('[data-page-action]');
        if (!pageButton) return;
        showBookPage(currentPage + (pageButton.dataset.pageAction === 'next' ? 1 : -1), true);
    });

    // Tapping the outer quarter of a page turns it: left edge forward, right edge back (right-to-left book).
    book.querySelector('.reader-book-stage').addEventListener('click', function (event) {
        if (event.target.closest('a, button, input, select, textarea, .post-nav')) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.toString().trim()) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const ratio = (event.clientX - rect.left) / rect.width;
        if (ratio < 0.25) showBookPage(currentPage + 1, true);
        else if (ratio > 0.75) showBookPage(currentPage - 1, true);
    });

    book.addEventListener('pointerdown', function (event) {
        touchStartX = event.clientX;
        touchStartY = event.clientY;
    });
    book.addEventListener('pointerup', function (event) {
        // Never flip page if user is highlighting/selecting text
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

        // Mouse drags on desktop are for selecting text and interacting, not page swiping
        if (event.pointerType === 'mouse') return;

        const deltaX = event.clientX - touchStartX;
        const deltaY = event.clientY - touchStartY;
        if (Math.abs(deltaX) < 60 || Math.abs(deltaY) > Math.abs(deltaX)) return;
        showBookPage(currentPage + (deltaX < 0 ? 1 : -1), true);
    });

    addPageEventListener(document, 'keydown', function (event) {
        if (prefs.mode !== 'book' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
        if (event.key === 'ArrowLeft' || event.key === 'PageDown') showBookPage(currentPage + 1, true);
        if (event.key === 'ArrowRight' || event.key === 'PageUp') showBookPage(currentPage - 1, true);
    });

    addPageEventListener(window, 'scroll', function () {
        if (prefs.mode !== 'scroll') return;
        updateScrollProgress(true);
        window.clearTimeout(scrollTimer);
        scrollTimer = window.setTimeout(saveReaderPosition, 180);
    }, { passive: true });

    addPageEventListener(window, 'resize', function () {
        scheduleBookRebuild();
    });

    // The first navigation can finish before web fonts, decoded images, or the
    // final stylesheet dimensions settle. Reflow once more after the browser's
    // load/font lifecycle so a book page never remains stuck at an incomplete
    // one-page measurement until the user refreshes.
    if (document.readyState === 'complete') {
        scheduleBookRebuild();
    } else {
        addPageEventListener(window, 'load', scheduleBookRebuild, { once: true });
    }
    if (document.fonts && document.fonts.addEventListener) {
        addPageEventListener(document.fonts, 'loadingdone', scheduleBookRebuild);
    }

    if (prefs.rememberPosition) {
        maybeShowResumeNotice(savedPosition, story, function (block) {
            if (prefs.mode === 'book') queueStableBookBuild(block);
            else scrollToReaderBlock(story, block, true);
        }, function () {
            writeReaderStorage(storageKey, {});
        });
    }

    addPageEventListener(window, 'beforeunload', function () {
        saveReaderPosition();
    });
    addPageEventListener(window, 'coffpen:before-navigation', function () {
        saveReaderPosition();
    });

    setMode(prefs.mode, 0);
    updateScrollProgress();

    function rebuildBookAfterPreferenceChange() {
        if (prefs.mode === 'book') {
            window.requestAnimationFrame(function () {
                queueStableBookBuild(getCurrentBookBlock());
            });
        }
    }
}

function normalizeLooseStoryContent(story) {
    const blockTags = new Set([
        'ADDRESS', 'ASIDE', 'BLOCKQUOTE', 'DIV', 'FIGCAPTION', 'FIGURE', 'H1', 'H2', 'H3', 'H4',
        'H5', 'H6', 'HR', 'IMG', 'LI', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'UL', 'VIDEO'
    ]);
    const nodes = Array.from(story.childNodes);
    let paragraph = null;

    function ensureParagraph() {
        if (paragraph) return paragraph;
        paragraph = document.createElement('p');
        story.insertBefore(paragraph, currentNode || null);
        return paragraph;
    }

    let currentNode = null;
    nodes.forEach(function (node) {
        currentNode = node;
        const isBlock = node.nodeType === Node.ELEMENT_NODE && blockTags.has(node.tagName);
        if (isBlock) {
            paragraph = null;
            return;
        }

        if (node.nodeType === Node.TEXT_NODE && !node.textContent.trim() && !paragraph) {
            node.remove();
            return;
        }

        ensureParagraph().appendChild(node);
    });
}

function readerButton(action, icon, label, extraClass) {
    return '<button type="button" class="reader-icon-btn ' + (extraClass || '') + '" data-reader-action="' + action +
        '" aria-label="' + label + '" title="' + label + '">' + readerIcon(icon) + '</button>';
}

function readerIcon(name) {
    const icons = {
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11a2 2 0 0 1 2 2v16a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v18a2 2 0 0 1 2-2h2.5a2.5 2.5 0 0 1 2.5 2.5z"/>',
        'book-open': '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11a2 2 0 0 1 2 2v16a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v18a2 2 0 0 1 2-2h2.5a2.5 2.5 0 0 1 2.5 2.5z"/>',
        circle: '<circle cx="12" cy="12" r="8"/>',
        'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16.5 9"/>',
        bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
        bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
        layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
        focus: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
        list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
        settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21H9.6v-.1A1.7 1.7 0 0 0 8.5 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H3V9.6h.1A1.7 1.7 0 0 0 4.6 8.5a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3h4v.1A1.7 1.7 0 0 0 15.5 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9c.4.3.7.6.8 1.1h.1v4h-.1c-.1.4-.4.8-.8.9z"/>',
        minus: '<path d="M5 12h14"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        lines: '<path d="M4 6h16M4 12h16M4 18h16"/>',
        width: '<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/><path d="M8 12h8"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
        share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.1M8.7 13.3l6.6 4.1"/>',
        message: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.4 9.4 0 0 1-4-.9L3 21l1.8-4.7A8.5 8.5 0 1 1 21 11.5z"/><path d="M8.5 9.5c1 2.5 2.5 4 5 5"/>',
        send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
        link: '<path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1"/>',
        palette: '<path d="M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 0-4H12a1.5 1.5 0 0 1 0-3h2.8A6.2 6.2 0 0 0 21 7.8C21 5.1 17 3 12 3z"/><circle cx="7.5" cy="9" r=".8" fill="currentColor"/><circle cx="11" cy="6.8" r=".8" fill="currentColor"/><circle cx="15" cy="7.5" r=".8" fill="currentColor"/>',
        user: '<circle cx="12" cy="7" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
        home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
        globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
        github: '<path d="M9 19c-4 1.3-4-2-6-2.5M15 22v-3.5a3 3 0 0 0-.8-2.3c2.7-.3 5.6-1.4 5.6-6.1A4.8 4.8 0 0 0 18.5 7a4.5 4.5 0 0 0-.1-3.3S17.4 3.4 15 5a11.5 11.5 0 0 0-6 0C6.6 3.4 5.6 3.7 5.6 3.7A4.5 4.5 0 0 0 5.5 7a4.8 4.8 0 0 0-1.3 3.1c0 4.7 2.9 5.8 5.6 6.1A3 3 0 0 0 9 18.5V22"/>',
        edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        x: '<path d="M6 6l12 12M18 6 6 18"/>',
        'chevron-right': '<path d="m9 18 6-6-6-6"/>',
        'chevron-left': '<path d="m15 18-6-6 6-6"/>'
    };
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || icons.settings) + '</svg>';
}

function updateReaderSettingsLabels(toolbar, prefs) {
    const font = toolbar.querySelector('[data-reader-value="font"]');
    const line = toolbar.querySelector('[data-reader-value="line"]');
    const width = toolbar.querySelector('[data-reader-value="width"]');
    const theme = toolbar.querySelector('[data-reader-value="theme"]');
    if (font) font.textContent = Math.round(prefs.fontScale * 100).toLocaleString('fa-IR') + '٪';
    if (line) line.textContent = prefs.lineHeight < 2 ? 'فشرده' : prefs.lineHeight > 2.2 ? 'باز' : 'معمولی';
    if (width) width.textContent = prefs.width < 700 ? 'باریک' : prefs.width > 800 ? 'عریض' : 'متوسط';
    if (theme) theme.textContent = { auto: 'خودکار', paper: 'کاغذی', light: 'روشن', dark: 'تاریک' }[prefs.readerTheme] || 'خودکار';
}

function addReaderPausePoint(story, wordCount, onSave) {
    if (wordCount < 700 || story.querySelector('.reader-pause-point')) return;
    const blocks = Array.from(story.children);
    if (blocks.length < 6) return;
    const middle = blocks[Math.floor(blocks.length / 2)];
    const marker = document.createElement('aside');
    marker.className = 'reader-pause-point';
    marker.innerHTML = '<span>جای مناسبی برای مکث</span><button type="button" title="ذخیره این نقطه">' +
        readerIcon('bookmark') + 'ذخیره و ادامه در فرصتی دیگر</button>';
    middle.insertAdjacentElement('afterend', marker);
    marker.querySelector('button').addEventListener('click', function () {
        if (typeof onSave === 'function') onSave();
    });
}

function getCurrentReaderBlock(story) {
    const blocks = Array.from(story.children);
    let current = 0;
    blocks.forEach(function (block, index) {
        if (block.getBoundingClientRect().top <= window.innerHeight * 0.38) current = index;
    });
    return current;
}

function getReaderScrollPercent(story) {
    const rect = story.getBoundingClientRect();
    const total = Math.max(1, story.scrollHeight - window.innerHeight * 0.6);
    return Math.min(1, Math.max(0, (-rect.top + window.innerHeight * 0.25) / total));
}

function scrollToReaderBlock(story, block, smooth) {
    const blocks = Array.from(story.children);
    const target = blocks[Math.max(0, Math.min(Number(block) || 0, blocks.length - 1))];
    if (target) target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
}

function maybeShowResumeNotice(saved, story, resume, discard) {
    if (!saved || (!saved.block && !saved.percent) || Date.now() - Number(saved.savedAt || 0) > 1000 * 60 * 60 * 24 * 90) return;
    const notice = document.createElement('div');
    notice.className = 'reader-resume-notice';
    notice.innerHTML = '<span>' + readerIcon('bookmark') + 'ادامه از آخرین محل مطالعه؟</span>' +
        '<div><button type="button" data-resume="yes">ادامه</button><button type="button" data-resume="no">از ابتدا</button></div>';
    document.body.appendChild(notice);
    notice.addEventListener('click', function (event) {
        const choice = event.target.closest('[data-resume]');
        if (!choice) return;
        if (choice.dataset.resume === 'yes') resume(Number(saved.block || 0));
        else {
            scrollToReaderBlock(story, 0, true);
            if (discard) discard();
        }
        notice.remove();
    });
}

function readReaderStorage(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch (error) {
        return fallback;
    }
}

function writeReaderStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        // Reading preferences remain functional even when storage is unavailable.
    }
}

/* ==========================================================================
   Ambient Soundscape Player
   ========================================================================== */
function initAmbientAudio() {
    const navList = document.querySelector('.blackthemeBox > header nav ul');
    if (!navList || document.getElementById('ambientTriggerBtn')) {
        return;
    }

    const baseUrl = getSiteBaseUrl();
    const tracks = {
        cafe: new URL('assets/audio/cafe.mp3', baseUrl).href,
        rain: new URL('assets/audio/rain.mp3', baseUrl).href,
        fireplace: new URL('assets/audio/fireplace.mp3', baseUrl).href
    };

    let savedTrack = localStorage.getItem('coffpen_ambient_track') || 'cafe';
    if (!tracks[savedTrack]) savedTrack = 'cafe';
    let savedVol = parseFloat(localStorage.getItem('coffpen_ambient_vol') || '0.6');
    if (isNaN(savedVol) || savedVol < 0 || savedVol > 1) savedVol = 0.6;

    let audioElement = null;
    let isPlaying = false;
    let isMuted = false;
    let previousVol = savedVol;

    // 9 Exact SVGs provided by user
    const iconTrigger = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5"><path d="M12 4L12 20"/><path d="M16 7L16 9M16 17L16 13"/><path d="M8 17L8 15M8 7L8 11"/><path d="M20 11L20 13"/><path d="M4 11L4 13"/></g></svg>';
    const iconCafe = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M3 14c.83.642 2.077 1.017 3.5 1c1.423.017 2.67-.358 3.5-1s2.077-1.017 3.5-1c1.423-.017 2.67.358 3.5 1M8 3a2.4 2.4 0 0 0-1 2a2.4 2.4 0 0 0 1 2m4-4a2.4 2.4 0 0 0-1 2a2.4 2.4 0 0 0 1 2"/><path d="M3 10h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z"/><path d="M16.746 16.726a3 3 0 1 0 .252-5.555"/></g></svg>';
    const iconRain = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5"><path d="M14.381 8.02721C14.9767 7.81911 15.6178 7.70588 16.2857 7.70588C16.9404 7.70588 17.5693 7.81468 18.1551 8.01498M8.66667 11.2426C8.20528 10.9374 7.68059 10.7184 7.11616 10.6089C6.8475 10.5567 6.56983 10.5294 6.28571 10.5294C3.91878 10.5294 2 12.4256 2 14.7647C2 16.0746 2.60178 17.2457 3.54704 18.0226M7.11616 10.6089C6.88706 9.9978 6.7619 9.33687 6.7619 8.64706C6.7619 5.52827 9.32028 3 12.4762 3C15.4159 3 17.8371 5.19371 18.1551 8.01498M18.1551 8.01498C20.393 8.78024 22 10.8811 22 13.3529C22 15.2939 21.0091 17.0061 19.5 18.0226"/><path d="M17 19L15 21"/><path d="M16 15.5L14 17.5"/><path d="M12 20L10 22"/><path d="M11.5 15.5L9.5 17.5"/><path d="M7.5 19L5.5 21"/></g></svg>';
    const iconFireplace = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.5" d="M20 15C20 19.2545 17.3819 21.1215 15.3588 21.751C14.9274 21.8853 14.6438 21.3823 14.9019 21.0115C15.7823 19.7462 16.8 17.8159 16.8 16C16.8 14.0494 15.1559 11.7465 13.8721 10.3261C13.5786 10.0014 13.0667 10.2163 13.0507 10.6537C12.9976 12.1029 12.7689 14.0418 11.7828 15.5614C11.6241 15.806 11.2872 15.8262 11.1063 15.5975C10.7982 15.2079 10.4901 14.7265 10.182 14.3462C10.016 14.1414 9.71604 14.1386 9.52461 14.3198C8.77825 15.0265 7.73333 16.1286 7.73333 17.5C7.73333 18.4893 8.20479 19.7206 8.69077 20.6741C8.91147 21.1071 8.50204 21.615 8.08142 21.3715C6.24558 20.3088 4 18.1069 4 15C4 11.8536 8.31029 7.49484 9.95605 3.37694C10.2157 2.72714 11.0161 2.42181 11.5727 2.84585C14.9439 5.41391 20 10.3781 20 15Z"/></svg>';
    const iconPlay = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.5" d="M20.4086 9.35258C22.5305 10.5065 22.5305 13.4935 20.4086 14.6474L7.59662 21.6145C5.53435 22.736 3 21.2763 3 18.9671L3 5.0329C3 2.72368 5.53435 1.26402 7.59661 2.38548L20.4086 9.35258Z"/></svg>';
    const iconPause = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 6C2 4.11438 2 3.17157 2.58579 2.58579C3.17157 2 4.11438 2 6 2C7.88562 2 8.82843 2 9.41421 2.58579C10 3.17157 10 4.11438 10 6V18C10 19.8856 10 20.8284 9.41421 21.4142C8.82843 22 7.88562 22 6 22C4.11438 22 3.17157 22 2.58579 21.4142C2 20.8284 2 19.8856 2 18V6Z"/><path d="M14 6C14 4.11438 14 3.17157 14.5858 2.58579C15.1716 2 16.1144 2 18 2C19.8856 2 20.8284 2 21.4142 2.58579C22 3.17157 22 4.11438 22 6V18C22 19.8856 22 20.8284 21.4142 21.4142C20.8284 22 19.8856 22 18 22C16.1144 22 15.1716 22 14.5858 21.4142C14 20.8284 14 19.8856 14 18V6Z"/></g></svg>';
    const iconVolume = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1.53479 10.9714C1.60847 9.76255 1.64531 9.15814 1.95854 8.57679C2.24473 8.04563 2.7923 7.53042 3.33988 7.27707C3.93921 6.99979 4.62617 6.99979 6.00008 6.99979C6.51215 6.99979 6.76819 6.99979 7.0162 6.95791C7.26138 6.9165 7.50046 6.84478 7.72795 6.74438C7.95806 6.64283 8.17181 6.50189 8.59932 6.22002L8.81825 6.07566C11.3612 4.39898 12.6327 3.56063 13.7001 3.92487C13.9047 3.9947 14.1028 4.09551 14.2797 4.21984C15.2024 4.86829 15.2725 6.37699 15.4127 9.3944C15.4646 10.5117 15.5 11.4679 15.5 11.9998C15.5 12.5317 15.4646 13.4879 15.4127 14.6052C15.2725 17.6226 15.2024 19.1313 14.2797 19.7797C14.1028 19.9041 13.9047 20.0049 13.7001 20.0747C12.6327 20.4389 11.3612 19.6006 8.81825 17.9239L8.59932 17.7796C8.17181 17.4977 7.95806 17.3567 7.72795 17.2552C7.50046 17.1548 7.26138 17.0831 7.0162 17.0417C6.76819 16.9998 6.51215 16.9998 6.00008 16.9998C4.62617 16.9998 3.93921 16.9998 3.33988 16.7225C2.7923 16.4692 2.24473 15.9539 1.95854 15.4228C1.64531 14.8414 1.60847 14.237 1.53479 13.0282C1.51299 12.6706 1.5 12.3222 1.5 11.9998C1.5 11.6774 1.51299 11.329 1.53479 10.9714Z"/><path stroke-linecap="round" d="M20 6C20 6 21.5 7.8 21.5 12C21.5 16.2 20 18 20 18"/><path stroke-linecap="round" d="M18 9C18 9 18.5 9.9 18.5 12C18.5 14.1 18 15 18 15"/></g></svg>';
    const iconMute = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M7.0162 17.0417C6.76819 16.9998 6.51215 16.9998 6.00008 16.9998C4.62617 16.9998 3.93921 16.9998 3.33988 16.7225C2.7923 16.4692 2.24473 15.9539 1.95854 15.4228C1.64531 14.8414 1.60847 14.237 1.53479 13.0282C1.51299 12.6706 1.5 12.3222 1.5 11.9998C1.5 11.6774 1.51299 11.329 1.53479 10.9714C1.60847 9.76255 1.64531 9.15814 1.95854 8.57679C2.24473 8.04563 2.7923 7.53042 3.33988 7.27707C3.93921 6.99979 4.62617 6.99979 6.00008 6.99979C6.51215 6.99979 6.76819 6.99979 7.0162 6.95791C7.26138 6.9165 7.50046 6.84478 7.72795 6.74438C7.95806 6.64283 8.17181 6.50189 8.59932 6.22002L8.81825 6.07566C11.3612 4.39898 12.6327 3.56063 13.7001 3.92487C13.9047 3.9947 14.1028 4.09551 14.2797 4.21984C15.115 4.80685 15.2516 6.09882 15.374 8.57679"/><path d="M15.5 8.5V12C15.5 12.5319 15.4646 13.4881 15.4127 14.6054C15.2725 17.6228 15.2024 19.1315 14.2797 19.78C14.1028 19.9043 13.9047 20.0051 13.7001 20.0749C12.7327 20.405 11.5975 19.7473 9.5 18.3727C8.83333 17.9152 7.4 17 7 17" opacity=".5"/><path stroke-linecap="round" d="M20 18C20 18 21.5 16.2 21.5 12C21.5 9.56658 20.9965 7.93882 20.5729 7" opacity=".5"/><path stroke-linecap="round" d="M18 15C18 15 18.5 14.1 18.5 12C18.5 11.1381 18.4158 10.4784 18.3165 10" opacity=".5"/><path stroke-linecap="round" d="M22 2L2 22"/></g></svg>';
    const iconClose = '<svg xmlns="http://www.w3.org/2000/svg" width="32px" height="32px" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5"><path d="M19.0068 5L5.00684 19"/><path d="M19 19L5 5"/></g></svg>';

    // 1. Mount Trigger Button in nav
    const triggerLi = document.createElement('li');
    triggerLi.className = 'ambient-nav-item';
    triggerLi.dataset.coffpenPersist = 'true';
    triggerLi.innerHTML =
        '<button type="button" id="ambientTriggerBtn" class="theme-toggle-btn ambient-trigger-btn" ' +
        'title="صدای محیطی برای مطالعه" aria-label="پخش صدای محیطی" aria-haspopup="dialog" aria-expanded="false">' +
            iconTrigger +
        '</button>';

    const themeBtn = navList.querySelector('.theme-toggle-btn');
    if (themeBtn && themeBtn.closest('li')) {
        navList.insertBefore(triggerLi, themeBtn.closest('li'));
    } else {
        navList.appendChild(triggerLi);
    }

    // 2. Mount Modal in body
    let modal = document.getElementById('ambientPlayerModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'ambientPlayerModal';
        modal.className = 'ambient-player-modal';
        modal.dataset.coffpenPersist = 'true';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-label', 'صدای پس‌زمینه مطالعه');
        modal.setAttribute('aria-hidden', 'true');

        modal.innerHTML =
            '<div class="ambient-player-header">' +
                '<span class="ambient-player-title">صدای محیطی</span>' +
                '<button type="button" class="ambient-close-btn" id="ambientCloseBtn" title="بستن" aria-label="بستن پنجره">' +
                    iconClose +
                '</button>' +
            '</div>' +
            '<div class="ambient-tracks-grid">' +
                '<button type="button" class="ambient-track-btn" data-track="cafe" title="فضای کافه">' +
                    '<span class="ambient-track-icon">' + iconCafe + '</span>' +
                    '<span class="ambient-track-label">کافه</span>' +
                '</button>' +
                '<button type="button" class="ambient-track-btn" data-track="rain" title="صدای باران">' +
                    '<span class="ambient-track-icon">' + iconRain + '</span>' +
                    '<span class="ambient-track-label">باران</span>' +
                '</button>' +
                '<button type="button" class="ambient-track-btn" data-track="fireplace" title="شومینه هیزمی">' +
                    '<span class="ambient-track-icon">' + iconFireplace + '</span>' +
                    '<span class="ambient-track-label">شومینه</span>' +
                '</button>' +
            '</div>' +
            '<div class="ambient-player-controls">' +
                '<button type="button" class="ambient-play-toggle" id="ambientPlayToggle" title="پخش / توقف" aria-label="پخش">' +
                    '<span class="ambient-play-icon">' + iconPlay + '</span>' +
                    '<span class="ambient-pause-icon" style="display:none;">' + iconPause + '</span>' +
                '</button>' +
                '<div class="ambient-volume-row">' +
                    '<button type="button" class="ambient-mute-toggle" id="ambientMuteToggle" title="قطع / وصل صدا" aria-label="قطع صدا">' +
                        '<span class="ambient-vol-icon">' + iconVolume + '</span>' +
                        '<span class="ambient-mute-icon" style="display:none;">' + iconMute + '</span>' +
                    '</button>' +
                    '<div class="ambient-volume-control" dir="ltr">' +
                        '<span class="ambient-volume-endpoint" aria-hidden="true">کم</span>' +
                        '<input type="range" id="ambientVolumeSlider" class="ambient-volume-slider" dir="ltr" min="0" max="100" value="' + Math.round(savedVol * 100) + '" aria-label="بلندی صدا؛ چپ کم و راست زیاد">' +
                        '<span class="ambient-volume-endpoint" aria-hidden="true">زیاد</span>' +
                    '</div>' +
                '</div>' +
            '</div>';

        document.body.appendChild(modal);
    }

    modal.dataset.coffpenPersist = 'true';

    const triggerBtn = document.getElementById('ambientTriggerBtn');
    const closeBtn = document.getElementById('ambientCloseBtn');
    const playToggle = document.getElementById('ambientPlayToggle');
    const muteToggle = document.getElementById('ambientMuteToggle');
    const volumeSlider = document.getElementById('ambientVolumeSlider');
    const trackBtns = modal.querySelectorAll('.ambient-track-btn');
    const playIcon = playToggle.querySelector('.ambient-play-icon');
    const pauseIcon = playToggle.querySelector('.ambient-pause-icon');
    const volIcon = muteToggle.querySelector('.ambient-vol-icon');
    const muteIcon = muteToggle.querySelector('.ambient-mute-icon');

    function updateTrackUI() {
        trackBtns.forEach(function (btn) {
            btn.classList.toggle('active', btn.dataset.track === savedTrack);
        });
    }

    function updatePlayStateUI(playing) {
        isPlaying = playing;
        if (playing) {
            playIcon.style.display = 'none';
            pauseIcon.style.display = 'inline-flex';
            playToggle.setAttribute('aria-label', 'توقف');
            playToggle.title = 'توقف';
            triggerBtn.classList.add('is-active');
        } else {
            playIcon.style.display = 'inline-flex';
            pauseIcon.style.display = 'none';
            playToggle.setAttribute('aria-label', 'پخش');
            playToggle.title = 'پخش';
            triggerBtn.classList.remove('is-active');
        }
    }

    function updateVolumeUI(vol) {
        volumeSlider.value = Math.round(vol * 100);
        if (vol === 0 || isMuted) {
            volIcon.style.display = 'none';
            muteIcon.style.display = 'inline-flex';
            muteToggle.setAttribute('aria-label', 'وصل صدا');
            muteToggle.title = 'وصل صدا';
        } else {
            volIcon.style.display = 'inline-flex';
            muteIcon.style.display = 'none';
            muteToggle.setAttribute('aria-label', 'قطع صدا');
            muteToggle.title = 'قطع صدا';
        }
    }

    function ensureAudio() {
        if (!audioElement) {
            audioElement = new Audio(tracks[savedTrack]);
            audioElement.loop = true;
            audioElement.volume = isMuted ? 0 : savedVol;
            audioElement.addEventListener('play', function () { updatePlayStateUI(true); });
            audioElement.addEventListener('pause', function () { updatePlayStateUI(false); });
            audioElement.addEventListener('ended', function () { updatePlayStateUI(false); });
        }
        return audioElement;
    }

    function playAudio() {
        const audio = ensureAudio();
        audio.src = tracks[savedTrack];
        audio.volume = isMuted ? 0 : savedVol;
        audio.play().then(function () {
            updatePlayStateUI(true);
        }).catch(function (err) {
            console.warn('Ambient audio play prevented:', err);
            updatePlayStateUI(false);
        });
    }

    function pauseAudio() {
        if (audioElement) {
            audioElement.pause();
        }
        updatePlayStateUI(false);
    }

    function openModal() {
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        triggerBtn.setAttribute('aria-expanded', 'true');
    }

    function closeModal() {
        modal.classList.remove('is-open');
        modal.setAttribute('aria-hidden', 'true');
        triggerBtn.setAttribute('aria-expanded', 'false');
    }

    // Event Listeners
    triggerBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (modal.classList.contains('is-open')) {
            closeModal();
        } else {
            openModal();
        }
    });

    closeBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        closeModal();
    });

    playToggle.addEventListener('click', function (e) {
        e.stopPropagation();
        if (isPlaying) {
            pauseAudio();
        } else {
            playAudio();
        }
    });

    trackBtns.forEach(function (btn) {
        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            const selected = btn.dataset.track;
            if (selected && tracks[selected]) {
                savedTrack = selected;
                localStorage.setItem('coffpen_ambient_track', savedTrack);
                updateTrackUI();
                if (isPlaying) {
                    playAudio();
                }
            }
        });
    });

    volumeSlider.addEventListener('input', function (e) {
        const val = parseInt(e.target.value, 10) / 100;
        savedVol = val;
        isMuted = (val === 0);
        localStorage.setItem('coffpen_ambient_vol', savedVol.toString());
        if (audioElement) {
            audioElement.volume = savedVol;
        }
        updateVolumeUI(savedVol);
    });

    muteToggle.addEventListener('click', function (e) {
        e.stopPropagation();
        if (isMuted) {
            isMuted = false;
            savedVol = previousVol > 0 ? previousVol : 0.6;
            if (audioElement) audioElement.volume = savedVol;
            updateVolumeUI(savedVol);
        } else {
            isMuted = true;
            previousVol = savedVol;
            if (audioElement) audioElement.volume = 0;
            updateVolumeUI(0);
        }
    });

    document.addEventListener('click', function (e) {
        if (modal.classList.contains('is-open') && !modal.contains(e.target) && e.target !== triggerBtn && !triggerBtn.contains(e.target)) {
            closeModal();
        }
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modal.classList.contains('is-open')) {
            closeModal();
        }
    });

    // Init UI with saved settings
    updateTrackUI();
    updateVolumeUI(savedVol);
}

/* ==========================================================================
   Quote Image Card Generator (کارت‌ساز تصویری نقل‌قول)
   ========================================================================== */
function initQuoteCardGenerator() {
    if (window.__COFFPEN_QUOTE_CARD_READY) return;
    const isStoryPage = Boolean(
        document.querySelector('.story-body') ||
        document.querySelector('.blackthemePostText') ||
        document.querySelector('.reader-source') ||
        document.querySelector('meta[name="coffpen:content-type"][content="story"]')
    );
    if (!isStoryPage) return;
    window.__COFFPEN_QUOTE_CARD_READY = true;

    // Monochrome Vector SVGs (Strictly NO EMOJIS)
    const iconQuote = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/></svg>';
    const iconCard = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>';
    const iconSquare = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/></svg>';
    const iconStory = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/></svg>';
    const iconDownload = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    const iconCopy = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
    const iconClose = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const iconMinus = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>';
    const iconPlus = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';

    // 1. Create floating selection bar
    let selectionBar = document.getElementById('quoteSelectionBar');
    if (!selectionBar) {
        selectionBar = document.createElement('div');
        selectionBar.id = 'quoteSelectionBar';
        selectionBar.className = 'quote-selection-bar';
        selectionBar.innerHTML =
            '<button type="button" class="quote-bar-btn" id="quoteBarCopyBtn" title="کپی نقل‌قول">' +
                iconQuote + '<span>کپی نقل‌قول</span>' +
            '</button>' +
            '<div class="quote-bar-divider"></div>' +
            '<button type="button" class="quote-bar-btn quote-bar-primary" id="quoteBarCardBtn" title="ساخت کارت تصویری">' +
                iconCard + '<span>کارت تصویری</span>' +
            '</button>';
        document.body.appendChild(selectionBar);
    }
    selectionBar.dataset.coffpenPersist = 'true';

    // 2. Create Quote Card Modal
    let modal = document.getElementById('quoteCardModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'quoteCardModal';
        modal.className = 'quote-card-modal-overlay';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'quoteModalTitle');
        modal.innerHTML =
            '<div class="quote-card-modal-container">' +
                '<div class="quote-card-modal-header">' +
                    '<div class="quote-card-modal-title" id="quoteModalTitle">' +
                        iconCard + '<span>کارت نقل‌قول</span>' +
                    '</div>' +
                    '<button type="button" class="quote-card-close-btn" id="quoteCardCloseBtn" title="بستن" aria-label="بستن پنجره">' +
                        iconClose +
                    '</button>' +
                '</div>' +
                '<div class="quote-card-controls-row">' +
                    '<div class="quote-card-control-group">' +
                        '<span class="quote-card-aspect-label">ابعاد:</span>' +
                        '<button type="button" class="quote-ratio-btn active" data-ratio="square" aria-label="مربع ۱:۱">' +
                            iconSquare + '<span>مربع (۱:۱)</span>' +
                        '</button>' +
                        '<button type="button" class="quote-ratio-btn" data-ratio="story" aria-label="استوری ۹:۱۶">' +
                            iconStory + '<span>استوری (۹:۱۶)</span>' +
                        '</button>' +
                    '</div>' +
                    '<div class="quote-card-control-group">' +
                        '<span class="quote-card-aspect-label">اندازه متن:</span>' +
                        '<button type="button" class="quote-ratio-btn quote-font-step-btn" id="quoteFontDownBtn" title="کوچک‌تر کردن متن" aria-label="کوچک‌تر کردن متن">' +
                            iconMinus +
                        '</button>' +
                        '<button type="button" class="quote-ratio-btn quote-font-step-btn" id="quoteFontUpBtn" title="بزرگ‌تر کردن متن" aria-label="بزرگ‌تر کردن متن">' +
                            iconPlus +
                        '</button>' +
                    '</div>' +
                '</div>' +
                '<div class="quote-card-preview-area">' +
                    '<canvas id="quoteCardCanvas" class="quote-card-canvas" width="1080" height="1080"></canvas>' +
                '</div>' +
                '<div class="quote-card-modal-actions">' +
                    '<button type="button" class="quote-action-btn quote-download-btn" id="quoteCardDownloadBtn" title="دانلود تصویر با کیفیت">' +
                        iconDownload + '<span>دانلود تصویر</span>' +
                    '</button>' +
                    '<button type="button" class="quote-action-btn quote-copy-img-btn" id="quoteCardCopyImgBtn" title="کپی تصویر در حافظه">' +
                        iconCopy + '<span>کپی تصویر</span>' +
                    '</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(modal);
    }
    modal.dataset.coffpenPersist = 'true';

    const canvas = document.getElementById('quoteCardCanvas');
    const ctx = canvas.getContext('2d');
    const closeBtn = document.getElementById('quoteCardCloseBtn');
    const downloadBtn = document.getElementById('quoteCardDownloadBtn');
    const copyImgBtn = document.getElementById('quoteCardCopyImgBtn');
    const ratioBtns = modal.querySelectorAll('.quote-ratio-btn[data-ratio]');
    const copyQuoteBtn = document.getElementById('quoteBarCopyBtn');
    const makeCardBtn = document.getElementById('quoteBarCardBtn');
    const fontDownBtn = document.getElementById('quoteFontDownBtn');
    const fontUpBtn = document.getElementById('quoteFontUpBtn');

    let currentSelectedText = '';
    let currentAspectRatio = 'square'; // 'square' (1080x1080) or 'story' (1080x1920)
    let fontScaleStep = 0; // -2 to +3

    function getStoryDetails() {
        const titleEl = document.querySelector('.blackthemePostBoxTitle') || document.querySelector('h1');
        let title = titleEl ? titleEl.textContent.trim() : '';
        if (!title && document.title) {
            title = document.title.split('|')[0].trim();
        }
        return {
            title: title || 'سیاه و قلم',
            author: 'سهیل آقایانی',
            url: window.location.href
        };
    }

    function formatQuoteText(text) {
        const details = getStoryDetails();
        return '«' + text + '»\n\n' +
               '— از داستان «' + details.title + '»\n' +
               'نویسنده: ' + details.author + '\n' +
               'کافپن (سیاه و قلم): ' + details.url;
    }

    function hideSelectionBar() {
        selectionBar.classList.remove('is-visible');
    }

    function updateSelectionBar() {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
            hideSelectionBar();
            return;
        }

        const text = sel.toString().trim();
        if (text.length < 8) {
            hideSelectionBar();
            return;
        }

        const anchorNode = sel.anchorNode;
        const focusNode = sel.focusNode;
        if (!anchorNode || !focusNode) {
            hideSelectionBar();
            return;
        }

        const parent = anchorNode.nodeType === Node.ELEMENT_NODE ? anchorNode : anchorNode.parentElement;
        const isInStory = parent && (
            parent.closest('.story-body') ||
            parent.closest('.blackthemePostText') ||
            parent.closest('.reader-source') ||
            parent.closest('.reader-book-stage') ||
            parent.closest('article.blackthemePostBox')
        );

        if (!isInStory) {
            hideSelectionBar();
            return;
        }

        currentSelectedText = text;

        try {
            const range = sel.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) {
                hideSelectionBar();
                return;
            }

            selectionBar.style.visibility = 'hidden';
            selectionBar.classList.add('is-visible');
            const barWidth = selectionBar.offsetWidth || 230;
            const barHeight = selectionBar.offsetHeight || 42;

            let top = rect.top + window.scrollY - barHeight - 10;
            let left = rect.left + window.scrollX + (rect.width / 2) - (barWidth / 2);

            const minLeft = 12;
            const maxLeft = window.innerWidth - barWidth - 12;
            left = Math.max(minLeft, Math.min(maxLeft, left));

            if (top < window.scrollY + 10) {
                top = rect.bottom + window.scrollY + 10;
            }

            selectionBar.style.top = Math.round(top) + 'px';
            selectionBar.style.left = Math.round(left) + 'px';
            selectionBar.style.visibility = 'visible';
        } catch (e) {
            hideSelectionBar();
        }
    }

    function drawQuoteCard() {
        const details = getStoryDetails();
        const isStory = currentAspectRatio === 'story';
        const width = 1080;
        const height = isStory ? 1920 : 1080;

        canvas.width = width;
        canvas.height = height;

        // 1. Radial dark background
        const bgGrad = ctx.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, height * 0.7);
        bgGrad.addColorStop(0, '#191b22');
        bgGrad.addColorStop(0.55, '#0f1015');
        bgGrad.addColorStop(1, '#07080a');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // 2. Atmospheric warm amber/gold glow
        const glowGrad = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.65);
        glowGrad.addColorStop(0, 'rgba(212, 175, 55, 0.11)');
        glowGrad.addColorStop(0.55, 'rgba(212, 175, 55, 0.025)');
        glowGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 0, width, height);

        // 3. Double Outer / Inner Border
        const padOuter = 44;
        const padInner = 56;
        const cornerRadius = 24;

        function drawRoundedRect(x, y, w, h, r) {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + w - r, y);
            ctx.arcTo(x + w, y, x + w, y + r, r);
            ctx.lineTo(x + w, y + h - r);
            ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
            ctx.lineTo(x + r, y + h);
            ctx.arcTo(x, y + h, x, y + h - r, r);
            ctx.lineTo(x, y + r);
            ctx.arcTo(x, y, x + r, y, r);
            ctx.closePath();
        }

        // Outer border
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.24)';
        ctx.lineWidth = 1.75;
        drawRoundedRect(padOuter, padOuter, width - (padOuter * 2), height - (padOuter * 2), cornerRadius);
        ctx.stroke();

        // Inner border
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        drawRoundedRect(padInner, padInner, width - (padInner * 2), height - (padInner * 2), cornerRadius - 8);
        ctx.stroke();

        // Corner gold dots
        const cornerPoints = [
            [padOuter + 14, padOuter + 14],
            [width - padOuter - 14, padOuter + 14],
            [padOuter + 14, height - padOuter - 14],
            [width - padOuter - 14, height - padOuter - 14]
        ];
        ctx.fillStyle = 'rgba(212, 175, 55, 0.5)';
        cornerPoints.forEach(function (pt) {
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 3, 0, Math.PI * 2);
            ctx.fill();
        });

        // 4. Header Watermark
        const headerY = isStory ? 240 : 130;
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.font = isStory ? '600 36px Vazirmatn, Tahoma, sans-serif' : '600 28px Vazirmatn, Tahoma, sans-serif';
        ctx.fillStyle = 'rgba(212, 175, 55, 0.9)';
        ctx.fillText('کافپن   ✦   سیاه و قلم', width / 2, headerY);

        // Header line
        ctx.beginPath();
        const headerLineWidth = isStory ? 180 : 140;
        const headerLineGrad = ctx.createLinearGradient(width / 2 - headerLineWidth, 0, width / 2 + headerLineWidth, 0);
        headerLineGrad.addColorStop(0, 'rgba(212, 175, 55, 0)');
        headerLineGrad.addColorStop(0.5, 'rgba(212, 175, 55, 0.45)');
        headerLineGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
        ctx.strokeStyle = headerLineGrad;
        ctx.lineWidth = 1.25;
        ctx.moveTo(width / 2 - headerLineWidth, headerY + (isStory ? 28 : 22));
        ctx.lineTo(width / 2 + headerLineWidth, headerY + (isStory ? 28 : 22));
        ctx.stroke();

        // 5. Quote Text Calculations & Layout
        const quoteText = currentSelectedText.trim().replace(/\s+/g, ' ');
        const textLen = quoteText.length;

        let baseFontSize;
        if (isStory) {
            if (textLen < 60) baseFontSize = 74;
            else if (textLen < 120) baseFontSize = 64;
            else if (textLen < 220) baseFontSize = 54;
            else if (textLen < 380) baseFontSize = 46;
            else if (textLen < 550) baseFontSize = 39;
            else baseFontSize = 33;
        } else {
            if (textLen < 60) baseFontSize = 62;
            else if (textLen < 120) baseFontSize = 52;
            else if (textLen < 220) baseFontSize = 44;
            else if (textLen < 380) baseFontSize = 38;
            else if (textLen < 550) baseFontSize = 31;
            else baseFontSize = 26;
        }

        const fontSize = Math.max(18, baseFontSize + (fontScaleStep * (isStory ? 4 : 3)));
        const lineHeight = Math.round(fontSize * 1.8);
        const maxTextWidth = width - (isStory ? 200 : 220); // 880px / 860px
        ctx.font = '500 ' + fontSize + 'px Vazirmatn, Tahoma, sans-serif';

        const words = quoteText.split(' ');
        const lines = [];
        let currentLine = '';

        for (let i = 0; i < words.length; i++) {
            const testLine = currentLine ? currentLine + ' ' + words[i] : words[i];
            const metrics = ctx.measureText(testLine);
            if (metrics.width > maxTextWidth && currentLine) {
                lines.push(currentLine);
                currentLine = words[i];
            } else {
                currentLine = testLine;
            }
        }
        if (currentLine) {
            lines.push(currentLine);
        }

        const totalTextHeight = lines.length * lineHeight;
        const quoteCenterY = isStory ? (height * 0.46) : (height * 0.48);
        const textStartY = quoteCenterY - (totalTextHeight / 2) + (fontSize * 0.75);

        // Top decorative quotation emblem
        const emblemSize = isStory ? 92 : 72;
        ctx.save();
        ctx.direction = 'ltr';
        ctx.font = 'normal ' + emblemSize + 'px Georgia, serif';
        ctx.fillStyle = 'rgba(212, 175, 55, 0.45)';
        ctx.textAlign = 'center';
        ctx.fillText('“', width / 2, textStartY - (fontSize * 1.05));
        ctx.restore();

        // Quote text lines
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.font = '500 ' + fontSize + 'px Vazirmatn, Tahoma, sans-serif';
        ctx.fillStyle = '#fbf8f2';
        for (let j = 0; j < lines.length; j++) {
            ctx.fillText(lines[j], width / 2, textStartY + (j * lineHeight));
        }

        // 6. Footer Section
        const footerCenterY = isStory ? (height - 260) : (height - 130);

        // Divider
        const dividerY = footerCenterY - (isStory ? 76 : 56);
        const divWidth = isStory ? 200 : 150;
        const divGrad = ctx.createLinearGradient(width / 2 - divWidth, 0, width / 2 + divWidth, 0);
        divGrad.addColorStop(0, 'rgba(212, 175, 55, 0)');
        divGrad.addColorStop(0.5, 'rgba(212, 175, 55, 0.45)');
        divGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
        ctx.strokeStyle = divGrad;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(width / 2 - divWidth, dividerY);
        ctx.lineTo(width / 2 + divWidth, dividerY);
        ctx.stroke();

        // Small diamond
        const diaSize = isStory ? 6 : 5;
        ctx.fillStyle = 'rgba(212, 175, 55, 0.85)';
        ctx.beginPath();
        ctx.moveTo(width / 2, dividerY - diaSize);
        ctx.lineTo(width / 2 + diaSize, dividerY);
        ctx.lineTo(width / 2, dividerY + diaSize);
        ctx.lineTo(width / 2 - diaSize, dividerY);
        ctx.closePath();
        ctx.fill();

        // Story Title
        ctx.font = isStory ? '700 42px Vazirmatn, Tahoma, sans-serif' : '700 32px Vazirmatn, Tahoma, sans-serif';
        ctx.fillStyle = '#e8c78a';
        ctx.fillText('از داستان «' + details.title + '»', width / 2, footerCenterY);

        // Author Name
        ctx.font = isStory ? '500 30px Vazirmatn, Tahoma, sans-serif' : '500 24px Vazirmatn, Tahoma, sans-serif';
        ctx.fillStyle = 'rgba(240, 237, 230, 0.75)';
        ctx.fillText(details.author, width / 2, footerCenterY + (isStory ? 48 : 36));

        // Domain
        ctx.font = isStory ? '500 22px Vazirmatn, Tahoma, sans-serif' : '500 18px Vazirmatn, Tahoma, sans-serif';
        ctx.fillStyle = 'rgba(212, 175, 55, 0.55)';
        ctx.fillText('coffpen.ir', width / 2, footerCenterY + (isStory ? 90 : 68));
    }

    function renderCardWithFontCheck() {
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(drawQuoteCard);
        } else {
            drawQuoteCard();
        }
    }

    function openModal() {
        hideSelectionBar();
        modal.classList.add('is-open');
        renderCardWithFontCheck();
    }

    function closeModal() {
        modal.classList.remove('is-open');
    }

    // Prevent mousedown inside floating bar from clearing the user's text selection
    selectionBar.addEventListener('mousedown', function (e) {
        e.preventDefault();
    });

    let selectionTimeout = null;
    function scheduleSelectionUpdate() {
        if (selectionTimeout) clearTimeout(selectionTimeout);
        selectionTimeout = setTimeout(updateSelectionBar, 100);
    }

    document.addEventListener('mouseup', scheduleSelectionUpdate);
    document.addEventListener('touchend', scheduleSelectionUpdate);
    document.addEventListener('selectionchange', function () {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
            hideSelectionBar();
        }
    });

    document.addEventListener('mousedown', function (e) {
        if (!selectionBar.contains(e.target)) {
            hideSelectionBar();
        }
    });

    copyQuoteBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!currentSelectedText) return;
        const textToCopy = formatQuoteText(currentSelectedText);
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(textToCopy).then(function () {
                showToast('نقل‌قول در حافظه کپی شد');
            }).catch(function () {
                showToast('خطا در کپی نقل‌قول');
            });
        } else {
            const ta = document.createElement('textarea');
            ta.value = textToCopy;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            showToast('نقل‌قول در حافظه کپی شد');
        }
        hideSelectionBar();
    });

    makeCardBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!currentSelectedText) return;
        openModal();
    });

    ratioBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
            ratioBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentAspectRatio = btn.dataset.ratio || 'square';
            renderCardWithFontCheck();
        });
    });

    if (fontDownBtn) {
        fontDownBtn.addEventListener('click', function () {
            if (fontScaleStep > -2) {
                fontScaleStep -= 1;
                renderCardWithFontCheck();
            }
        });
    }

    if (fontUpBtn) {
        fontUpBtn.addEventListener('click', function () {
            if (fontScaleStep < 4) {
                fontScaleStep += 1;
                renderCardWithFontCheck();
            }
        });
    }

    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modal.classList.contains('is-open')) {
            closeModal();
        }
    });

    downloadBtn.addEventListener('click', function () {
        try {
            const dataUrl = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            const safeTitle = getStoryDetails().title.replace(/[^a-zA-Z0-9آ-ی]/g, '-').slice(0, 30);
            link.download = 'coffpen-quote-' + safeTitle + '-' + Date.now() + '.png';
            link.href = dataUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            showToast('تصویر با کیفیت ذخیره شد');
        } catch (err) {
            console.error('Download error:', err);
            showToast('خطا در دانلود تصویر');
        }
    });

    copyImgBtn.addEventListener('click', function () {
        function fallbackCopyText() {
            const formatted = formatQuoteText(currentSelectedText);
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(formatted).then(function () {
                    showToast('متن نقل‌قول در حافظه کپی شد');
                });
            } else {
                showToast('مرورگر از کپی تصویر پشتیبانی نمی‌کند');
            }
        }

        if (canvas.toBlob && navigator.clipboard && window.ClipboardItem) {
            canvas.toBlob(function (blob) {
                if (!blob) {
                    fallbackCopyText();
                    return;
                }
                navigator.clipboard.write([
                    new ClipboardItem({ 'image/png': blob })
                ]).then(function () {
                    showToast('تصویر در حافظه کپی شد');
                }).catch(function (err) {
                    console.warn('Clipboard image copy not permitted:', err);
                    fallbackCopyText();
                });
            }, 'image/png');
        } else {
            fallbackCopyText();
        }
    });
}

function initHomeNavigation() {
    if (window.__COFFPEN_HOME_NAV_READY) return;
    window.__COFFPEN_HOME_NAV_READY = true;
    document.addEventListener('click', function (e) {
        const homeLink = e.target.closest('a[href="index.html"], a[href="./index.html"], a[href="/"], .site-title a, .blackthemeInfo h1 a');
        if (!homeLink) return;

        const isCurrentlyHome = Boolean(document.getElementById('postList')) ||
                                window.location.pathname.endsWith('index.html') ||
                                window.location.pathname.endsWith('/') ||
                                !window.location.pathname.includes('.html');

        const href = homeLink.getAttribute('href');
        const isTargetHome = href === 'index.html' || href === './index.html' || href === '/' || href === './';

        if (isCurrentlyHome && isTargetHome) {
            e.preventDefault();

            window.scrollTo({ top: 0, behavior: 'smooth' });

            if (window.location.search || window.location.hash) {
                try {
                    history.pushState(null, '', window.location.pathname);
                } catch (err) {}

                const searchInput = document.getElementById('postSearch');
                if (searchInput && searchInput.value) {
                    searchInput.value = '';
                    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
                }

                const seriesFilterBack = document.querySelector('.series-filter-back');
                if (seriesFilterBack) {
                    seriesFilterBack.click();
                } else if (typeof renderFilteredPosts === 'function') {
                    renderFilteredPosts();
                }
            }
        }
    });
}

function isAmbientAudioActive() {
    const trigger = document.getElementById('ambientTriggerBtn');
    return Boolean(trigger && trigger.classList.contains('is-active'));
}

function isCoffpenPageUrl(url) {
    if (!url || url.origin !== window.location.origin) return false;
    const basePath = getSiteBaseUrl().pathname;
    if (!url.pathname.startsWith(basePath)) return false;
    return url.pathname === basePath || url.pathname.endsWith('/') || /\.html?$/i.test(url.pathname);
}

function collectPersistentPageNodes() {
    const markedNodes = Array.from(document.body.querySelectorAll('[data-coffpen-persist="true"]'));
    return markedNodes.filter(function (node) {
        return !markedNodes.some(function (other) {
            return other !== node && other.contains(node);
        });
    });
}

function removeDuplicateIds(root, nodes) {
    nodes.forEach(function (node) {
        if (!node.id) return;
        Array.from(root.querySelectorAll('[id]')).forEach(function (candidate) {
            if (candidate.id === node.id) candidate.remove();
        });
    });
}

function repositionAmbientTrigger() {
    const trigger = document.getElementById('ambientTriggerBtn');
    if (!trigger) return;

    const navList = document.querySelector('.blackthemeBox > header nav ul');
    const oldItem = trigger.closest('li');
    if (navList) {
        if (oldItem) oldItem.remove();
        document.querySelectorAll('.ambient-floating-trigger').forEach(function (host) { host.remove(); });
        const item = document.createElement('li');
        item.className = 'ambient-nav-item';
        item.dataset.coffpenPersist = 'true';
        item.appendChild(trigger);
        const themeButton = navList.querySelector('.theme-toggle-btn');
        if (themeButton && themeButton.closest('li')) navList.insertBefore(item, themeButton.closest('li'));
        else navList.appendChild(item);
        return;
    }

    if (oldItem) oldItem.remove();
    let host = document.querySelector('.ambient-floating-trigger');
    if (!host) {
        host = document.createElement('div');
        host.className = 'ambient-floating-trigger';
        host.dataset.coffpenPersist = 'true';
        host.setAttribute('role', 'group');
        host.setAttribute('aria-label', 'پخش صدای محیطی');
    }
    host.replaceChildren(trigger);
    document.body.appendChild(host);
}

function closeTransientPageOverlays() {
    closeSidebar();
    const audioModal = document.getElementById('ambientPlayerModal');
    const audioTrigger = document.getElementById('ambientTriggerBtn');
    if (audioModal) {
        audioModal.classList.remove('is-open');
        audioModal.setAttribute('aria-hidden', 'true');
    }
    if (audioTrigger) audioTrigger.setAttribute('aria-expanded', 'false');
    const shareModal = document.getElementById('shareModal');
    if (shareModal) {
        shareModal.classList.remove('active');
        shareModal.setAttribute('aria-hidden', 'true');
    }
    const quoteModal = document.getElementById('quoteCardModal');
    if (quoteModal) quoteModal.classList.remove('is-open');
    const selectionBar = document.getElementById('quoteSelectionBar');
    if (selectionBar) selectionBar.classList.remove('is-visible');
}

function replaceHeadForSoftNavigation(nextDocument, targetUrl) {
    const liveRuntimeScripts = Array.from(document.scripts).filter(function (script) {
        return script.hasAttribute('src');
    });
    const persistentStylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).filter(function (link) {
        return /\/assets\/css\/style(?:\.min)?\.css$/.test(new URL(link.href, window.location.href).pathname);
    });
    const nextHead = document.createElement('head');

    Array.from(nextDocument.head.childNodes).forEach(function (node) {
        if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'SCRIPT' && node.type !== 'application/ld+json') return;
        const clone = document.importNode(node, true);
        if (clone.nodeType === Node.ELEMENT_NODE && clone.tagName === 'LINK' && clone.hasAttribute('href')) {
            clone.href = new URL(clone.getAttribute('href'), targetUrl).href;
        }
        nextHead.appendChild(clone);
    });

    const hasGlobalStylesheet = Array.from(nextHead.querySelectorAll('link[rel="stylesheet"][href]')).some(function (link) {
        return /\/assets\/css\/style(?:\.min)?\.css$/.test(new URL(link.href, targetUrl).pathname);
    });
    if (!hasGlobalStylesheet) {
        persistentStylesheets.forEach(function (link) { nextHead.appendChild(link); });
    }

    document.head.replaceWith(nextHead);
    liveRuntimeScripts.forEach(function (script) {
        document.body.appendChild(script);
    });
}

function replacePageForSoftNavigation(html, targetUrl) {
    const nextDocument = new DOMParser().parseFromString(html, 'text/html');
    if (!nextDocument.body || !nextDocument.head) throw new Error('The destination did not return an HTML page.');

    const persistentNodes = collectPersistentPageNodes();
    const runtimeScripts = Array.from(document.scripts).filter(function (script) {
        return script.hasAttribute('src');
    });
    const nextBody = nextDocument.body;
    removeDuplicateIds(nextBody, persistentNodes);

    endPageLifecycle();
    closeTransientPageOverlays();
    persistentNodes.forEach(function (node) { node.remove(); });

    Array.from(document.body.attributes).forEach(function (attribute) {
        document.body.removeAttribute(attribute.name);
    });
    Array.from(nextBody.attributes).forEach(function (attribute) {
        document.body.setAttribute(attribute.name, attribute.value);
    });
    document.body.replaceChildren();
    Array.from(nextBody.childNodes).forEach(function (node) {
        if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'SCRIPT') return;
        document.body.appendChild(document.importNode(node, true));
    });

    persistentNodes.forEach(function (node) { document.body.appendChild(node); });
    replaceHeadForSoftNavigation(nextDocument, targetUrl);
    runtimeScripts.forEach(function (script) {
        if (!script.isConnected) document.body.appendChild(script);
    });

    document.documentElement.removeAttribute('data-reader-theme');
    document.documentElement.style.removeProperty('--reader-font-scale');
    document.documentElement.style.removeProperty('--reader-line-height');
    document.documentElement.style.removeProperty('--reader-width');
    document.documentElement.classList.toggle(
        'series-view',
        Boolean(document.getElementById('postList') && targetUrl.searchParams.has('series'))
    );
    repositionAmbientTrigger();
}

function restoreSoftNavigationPosition(url, scrollY) {
    if (url.hash) {
        let id = url.hash.slice(1);
        try { id = decodeURIComponent(id); } catch (error) {}
        const target = document.getElementById(id);
        if (target) {
            target.scrollIntoView({ block: 'start' });
            return;
        }
    }
    window.scrollTo(0, Math.max(0, Number(scrollY) || 0));
}

let softNavigationRequest = null;

async function softNavigateTo(url, options) {
    if (softNavigationRequest) softNavigationRequest.abort();
    const requestController = new AbortController();
    softNavigationRequest = requestController;
    const navigationOptions = options || {};

    try {
        const response = await fetch(url.href, {
            credentials: 'same-origin',
            signal: requestController.signal
        });
        if (!response.ok || !/text\/html/i.test(response.headers.get('content-type') || '')) {
            throw new Error('The destination page could not be loaded.');
        }
        const html = await response.text();
        if (requestController.signal.aborted) return;

        const currentUrl = new URL(window.location.href);
        const currentState = Object.assign({}, history.state || {}, {
            coffpenSoftNavigation: true,
            scrollY: window.scrollY
        });
        if (!navigationOptions.fromPopState) {
            history.replaceState(currentState, '', currentUrl.href);
            history.pushState({ coffpenSoftNavigation: true, scrollY: 0 }, '', url.href);
        }

        replacePageForSoftNavigation(html, url);
        document.title = new DOMParser().parseFromString(html, 'text/html').title || document.title;
        window.__COFFPEN_RENDERED_URL = new URL(url.href);
        initializeCoffpenPage({ softNavigation: true });
        restoreSoftNavigationPosition(url, navigationOptions.scrollY);
        const main = document.querySelector('main');
        if (main) {
            if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
            main.focus({ preventScroll: true });
        }
    } catch (error) {
        if (error && error.name === 'AbortError') return;
        console.warn('Coffpen soft navigation failed:', error);
        showToast('صفحه بارگذاری نشد؛ صدا پخش می‌ماند. دوباره تلاش کنید.');
    } finally {
        if (softNavigationRequest === requestController) softNavigationRequest = null;
    }
}

function installPersistentNavigation() {
    if (window.__COFFPEN_PERSISTENT_NAV_READY) return;
    window.__COFFPEN_PERSISTENT_NAV_READY = true;
    window.__COFFPEN_RENDERED_URL = new URL(window.location.href);
    history.replaceState(Object.assign({}, history.state || {}, {
        coffpenSoftNavigation: true,
        scrollY: window.scrollY
    }), '', window.location.href);

    document.addEventListener('click', function (event) {
        if (!isAmbientAudioActive() || event.defaultPrevented || event.button !== 0 ||
            event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest('a[href]');
        if (!link || link.hasAttribute('download') || link.hasAttribute('data-no-soft-nav') ||
            (link.target && link.target !== '_self') || link.relList.contains('external')) return;

        const url = new URL(link.href, window.location.href);
        if (!isCoffpenPageUrl(url)) return;
        if (url.pathname === window.location.pathname && url.search === window.location.search) return;

        event.preventDefault();
        softNavigateTo(url, { scrollY: 0 });
    }, true);

    window.addEventListener('popstate', function (event) {
        const url = new URL(window.location.href);
        const renderedUrl = window.__COFFPEN_RENDERED_URL;
        if (renderedUrl && url.pathname === renderedUrl.pathname && url.search === renderedUrl.search) return;
        if (!isCoffpenPageUrl(url)) return;
        softNavigateTo(url, {
            fromPopState: true,
            scrollY: event.state && event.state.scrollY
        });
    });
}

function initializeCoffpenPage(options) {
    const pageOptions = options || {};
    const pageController = beginPageLifecycle();
    initTheme();
    initSidebar();
    if (!window.__COFFPEN_CONTEXT_MENU_READY) initContextMenu();
    initAmbientAudio();
    initHomeNavigation();
    installPersistentNavigation();
    const isHomePage = Boolean(document.getElementById('postList'));
    const initializeContent = function () {
        if (pageController.signal.aborted) return;
        if (!window.__COFFPEN_NOTIFICATIONS_INITIALIZED) {
            window.__COFFPEN_NOTIFICATIONS_INITIALIZED = true;
            initPaperboyNotifications();
        }
        initPostRegistry();
        initSeriesHub();
        initLiveHero();
        initSeriesFilter();
        initStoryHero();
        initStoryPlaylist();
        initLongformReader();
        initQuoteCardGenerator();
    };

    if (pageOptions.softNavigation) {
        initializeContent();
    } else if (isHomePage && typeof window.requestIdleCallback === 'function') {
        // Let the static hero and series cards paint before hydrating the
        // searchable library and notification UI on the home page.
        window.requestIdleCallback(initializeContent, { timeout: 900 });
    } else if (isHomePage) {
        window.setTimeout(initializeContent, 0);
    } else {
        initializeContent();
    }
    window.setTimeout(function () {
        window.requestAnimationFrame(function () {
            document.documentElement.classList.add('page-ready');
        });
    }, 0);
}

// Initialize Everything on Load
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeCoffpenPage);
} else {
    initializeCoffpenPage();
}
