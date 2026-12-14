// App Logic
const app = {
    // Textes meta des pages generales : doivent rester identiques a ceux de
    // build_data.py (pages pre-rendues), pour un <head> coherent avant/apres le JS.
    meta: {
        homeTitle: 'Wolofal yi – Poésie wolofal (ajami) des grands auteurs mourides',
        home: "Lisez la poésie religieuse wolofal (ajami) des grands auteurs mourides : Sëriñ Muusaa Ka, Sëriñ Mbay Jaxate, Sëriñ Moor Kayre et d'autres voix du patrimoine, avec textes, manuscrits, audios et vidéos.",
        themes: "Parcourez la poésie wolofal par thème, tous auteurs confondus : relation entre le taalibe et son Sëriñ, gratitude, éducation de l'âme, patience face aux épreuves et bien d'autres sujets.",
        manuscripts: "Manuscrits originaux en ajami et recueils transcrits des poètes wolofal, classés par auteur, à consulter et à télécharger en PDF.",
        about: "Wolofal yi est une archive numérique de la poésie religieuse wolofal (ajami) des grands auteurs mourides : présentation, mission et contact.",
        videos: "Les dernières vidéos de la chaîne YouTube Wolofal yi : récitations et lectures de poèmes wolofal des grands auteurs mourides."
    },

    shortTheme: (name) => name.split(' (')[0],

    poemDescription: (poem, author) => {
        const themes = poem.themes || [];
        const theme = themes.length ? ` (thème : ${app.shortTheme(themes[0])})` : '';
        return `${poem.title} : poème en wolofal de ${author.name}${theme}.` + (poem.excerpt ? ' ' + poem.excerpt : '');
    },

    themeDescription: (theme, n) => `Thème « ${app.shortTheme(theme.name)} » : ${n} poème${n > 1 ? 's' : ''} en wolofal des grands auteurs mourides.`,

    state: {
        isDark: false,
        searchQuery: '',
        fontSize: window.innerWidth <= 768 ? 1.05 : 1.4,
        isZen: false,
        currentView: 'home',
        currentAuthorSlug: null,
        currentPoemId: null,
        currentThemeId: null,
        authorThemeFilter: null,
        manuscriptTypeFilter: 'all',
        activeHighlightIndex: -1,
        totalHighlights: 0,
        contentLoaded: false,
        lastRenderedPath: null
    },

    init: () => {
        // Init theme
        const savedTheme = localStorage.getItem('theme');
        if (savedTheme === 'dark') {
            app.toggleTheme(true);
        }

        // Escape key to toggle/exit Zen mode
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && app.state.isZen) {
                app.toggleZen();
            }
        });

        // Route via l'URL (History API) pour permettre les liens directs et le bouton retour.
        // Ne re-rend que si le chemin a reellement change (un clic sur une ancre #chap-N
        // du sommaire d'un poeme cree aussi une entree d'historique, mais ne change pas le pathname).
        window.addEventListener('popstate', () => {
            if (window.location.pathname === app.state.lastRenderedPath) return;
            const { view, param } = app.parsePath();
            app.render(view, param);
        });

        // Si un vieux lien en hash (#/auteur/1, #/poeme/id, ...) est ouvert/colle
        // APRES le chargement initial (l'app tourne deja), redirige aussi dans ce cas :
        // redirectLegacyHash() seul (appele plus bas) ne couvre que le chargement initial.
        window.addEventListener('hashchange', () => {
            if (!window.location.hash.startsWith('#/')) return;
            app.redirectLegacyHash();
            const { view, param } = app.parsePath();
            app.render(view, param);
        });

        app.redirectLegacyHash();
        const { view, param } = app.parsePath();
        app.render(view, param);

        app.loadContents();

        app.setupInstallButton();

        // Enregistre le service worker (PWA) : rend le site installable et
        // relancable instantanement. N'echoue pas silencieusement le reste de
        // l'app si le navigateur ne le supporte pas ou si ca rate.
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/service-worker.js').catch((err) => {
                    console.error('Echec de l\'enregistrement du service worker :', err);
                });
            });
        }
    },

    // Invitation a installer l'appli (PWA) : bandeau fixe en bas de l'ecran
    // (visible sans defiler, fermable, reaffiche au bout de 14 jours) + bouton
    // dans le pied de page.
    // Android/Chrome : declenche l'invite d'installation native.
    // iPhone/iPad (Safari) : pas d'invite possible, on affiche la marche a suivre.
    // Rien n'est affiche si l'appli est deja installee (mode standalone).
    setupInstallButton: () => {
        const footer = document.querySelector('footer');
        const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        if (!footer || standalone) return;

        const KEY = 'wolofal-install-dismissed';
        const DELAY = 14 * 24 * 3600 * 1000;
        const dismissedRecently = () => {
            try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < DELAY; } catch (e) { return false; }
        };

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'install-btn';
        btn.hidden = true;
        btn.textContent = '📲 Installer l\'appli';
        footer.appendChild(btn);

        const bar = document.createElement('div');
        bar.className = 'install-bar';
        bar.hidden = true;
        bar.innerHTML = '<span class="install-bar-text">📲 Installer <strong>Wolofal yi</strong> sur votre téléphone</span>' +
            '<button type="button" class="install-bar-go">Installer</button>' +
            '<button type="button" class="install-bar-close" aria-label="Fermer">✕</button>';
        document.body.appendChild(bar);

        let deferredPrompt = null;
        const hideAll = () => { btn.hidden = true; bar.hidden = true; };
        const showAll = () => {
            btn.hidden = false;
            if (!dismissedRecently()) setTimeout(() => { if (!btn.hidden) bar.hidden = false; }, 2500);
        };
        const install = async () => {
            if (deferredPrompt) {
                deferredPrompt.prompt();
                await deferredPrompt.userChoice;
                deferredPrompt = null;
                hideAll();
            } else {
                alert('Pour installer l\'appli : touchez le bouton Partager de Safari, puis « Sur l\'écran d\'accueil ».');
            }
        };

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            deferredPrompt = e;
            showAll();
        });
        window.addEventListener('appinstalled', hideAll);
        btn.addEventListener('click', install);
        bar.querySelector('.install-bar-go').addEventListener('click', install);
        bar.querySelector('.install-bar-close').addEventListener('click', () => {
            bar.hidden = true;
            try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
        });

        const ua = navigator.userAgent;
        const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        if (isIOS) showAll();
    },

    // Charge le texte des poèmes en arrière-plan et le fusionne dans authorsData.
    // Le premier rendu (galerie, bios, titres) n'attend pas ce chargement.
    loadContents: async () => {
        try {
            const res = await fetch('/data/poemes_content.json?v=12');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const contents = await res.json();
            authorsData.forEach(author => {
                author.poems.forEach(poem => {
                    if (contents[poem.id] !== undefined) {
                        poem.content = contents[poem.id];
                    }
                });
            });
            app.state.contentLoaded = true;
            // Si un poème était affiché en attente de son texte, on le re-rend
            if (app.state.currentView === 'reader') {
                app.render('reader', app.state.currentPoemId);
            } else if (app.state.currentView === 'home' && !app.state.searchQuery) {
                app.fillHomeVerse();
            }
        } catch (e) {
            console.error('Impossible de charger le texte des poèmes :', e);
        }
    },

    // Retrouve {author, poem} a partir de l'id interne d'un poeme (id de fichier,
    // utilise partout ailleurs dans l'appli) - sert a construire l'URL publique
    // /auteur-slug/poeme-slug sans faire porter cette recherche a chaque appelant.
    findAuthorAndPoemById: (poemId) => {
        for (const a of authorsData) {
            const poem = a.poems.find(p => p.id === poemId);
            if (poem) return { author: a, poem };
        }
        return { author: null, poem: null };
    },

    routeToPath: (view, param) => {
        if (view === 'author') return `/${encodeURIComponent(param)}`;
        if (view === 'reader') {
            const { author, poem } = app.findAuthorAndPoemById(param);
            if (!author || !poem) return '/';
            return `/${encodeURIComponent(author.slug)}/${encodeURIComponent(poem.slug || poem.id)}`;
        }
        if (view === 'themes') return '/themes';
        if (view === 'theme') return `/themes/${encodeURIComponent(param)}`;
        if (view === 'manuscripts') return '/manuscrits';
        if (view === 'videos') return '/videos';
        if (view === 'playlist') return `/videos/${encodeURIComponent(param)}`;
        if (view === 'about') return '/apropos';
        return '/';
    },

    // Le param retourne pour la vue 'reader' reste l'id interne du poeme (pas le
    // slug d'URL) : renderReader/currentPoemId/le chargement du contenu continuent
    // d'utiliser cet id partout ailleurs, inchange par cette migration d'URL.
    parsePath: () => {
        const parts = window.location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        if (parts.length === 0) return { view: 'home', param: null };
        const [first, second] = parts;
        if (first === 'themes') {
            return second ? { view: 'theme', param: second } : { view: 'themes', param: null };
        }
        if (first === 'manuscrits') return { view: 'manuscripts', param: null };
        if (first === 'videos') return second ? { view: 'playlist', param: second } : { view: 'videos', param: null };
        if (first === 'apropos') return { view: 'about', param: null };
        const author = authorsData.find(a => a.slug === first);
        if (!author) return { view: 'notfound', param: null };
        if (second) {
            const poem = author.poems.find(p => p.slug === second || p.id === second);
            if (!poem) return { view: 'notfound', param: null };
            return { view: 'reader', param: poem.id };
        }
        return { view: 'author', param: first };
    },

    // Compatibilite avec les anciens liens en hash (#/auteur/1, #/poeme/id, ...)
    // partages/mis en favoris avant la migration vers des URLs propres.
    redirectLegacyHash: () => {
        const hash = window.location.hash;
        if (!hash.startsWith('#/')) return;
        const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
        let newPath = null;
        if (parts[0] === 'auteur' && parts[1]) {
            const author = authorsData.find(a => a.id === parseInt(parts[1], 10));
            if (author) newPath = `/${encodeURIComponent(author.slug)}`;
        } else if (parts[0] === 'poeme' && parts[1]) {
            const { author, poem } = app.findAuthorAndPoemById(parts[1]);
            if (author && poem) newPath = `/${encodeURIComponent(author.slug)}/${encodeURIComponent(poem.slug || poem.id)}`;
        } else if (parts[0] === 'themes') {
            newPath = '/themes';
        } else if (parts[0] === 'theme' && parts[1]) {
            newPath = `/themes/${encodeURIComponent(parts[1])}`;
        } else if (parts[0] === 'manuscrits') {
            newPath = '/manuscrits';
        } else if (parts[0] === 'apropos') {
            newPath = '/apropos';
        }
        window.history.replaceState(null, '', newPath || (window.location.pathname + window.location.search));
    },

    toggleTheme: (forceDark = false) => {
        app.state.isDark = forceDark ? true : !app.state.isDark;
        document.documentElement.setAttribute('data-theme', app.state.isDark ? 'dark' : 'light');
        localStorage.setItem('theme', app.state.isDark ? 'dark' : 'light');
        const btn = document.getElementById('themeToggle');
        if (btn) {
            btn.textContent = app.state.isDark ? '☀️' : '🌙';
            const label = app.state.isDark ? 'Passer en mode clair' : 'Passer en mode sombre';
            btn.title = label;
            btn.setAttribute('aria-label', label);
        }
    },

    handleSearch: (e) => {
        app.state.searchQuery = e.target.value.toLowerCase();
        
        const clearBtn = document.getElementById('clearSearchBtn');
        if (clearBtn) {
            clearBtn.style.display = app.state.searchQuery ? 'block' : 'none';
        }
        
        if (app.state.currentView === 'reader') {
            let poem = null;
            for (const a of authorsData) {
                const p = a.poems.find(p => p.id === app.state.currentPoemId);
                if (p) {
                    poem = p;
                    break;
                }
            }
            if (poem && poem.content !== undefined) {
                const { parsedContent } = app.parsePoemContent(poem.content, app.state.searchQuery, poem.stanzaSize || 2);
                const poemContentEl = document.getElementById('poemContent');
                if (poemContentEl) {
                    poemContentEl.innerHTML = parsedContent;
                    
                    if (app.state.searchQuery && app.state.totalHighlights > 0) {
                        app.setActiveHighlight(0);
                    } else {
                        app.state.activeHighlightIndex = -1;
                        app.state.totalHighlights = 0;
                        app.updateMatchCounter();
                    }
                }
            }
        } else if (app.state.currentView === 'author') {
            app.renderAuthor(document.getElementById('app'), app.state.currentAuthorSlug);
        } else if (app.state.currentView === 'videos') {
            app.renderVideos(document.getElementById('app'));
        } else if (app.state.currentView === 'playlist') {
            app.renderPlaylist(document.getElementById('app'), app.state.currentPlaylistId);
        } else {
            app.renderHome(document.getElementById('app'));
        }
    },

    clearSearch: () => {
        app.state.searchQuery = '';
        const input = document.getElementById('searchInput');
        if (input) input.value = '';
        const clearBtn = document.getElementById('clearSearchBtn');
        if (clearBtn) clearBtn.style.display = 'none';
        
        app.state.activeHighlightIndex = -1;
        app.state.totalHighlights = 0;
        
        if (app.state.currentView === 'reader') {
            let poem = null;
            for (const a of authorsData) {
                const p = a.poems.find(p => p.id === app.state.currentPoemId);
                if (p) {
                    poem = p;
                    break;
                }
            }
            if (poem && poem.content !== undefined) {
                const { parsedContent } = app.parsePoemContent(poem.content, '', poem.stanzaSize || 2);
                const poemContentEl = document.getElementById('poemContent');
                if (poemContentEl) poemContentEl.innerHTML = parsedContent;
            }
            app.updateMatchCounter();
        } else if (app.state.currentView === 'author') {
            app.renderAuthor(document.getElementById('app'), app.state.currentAuthorSlug);
        } else if (app.state.currentView === 'videos') {
            app.renderVideos(document.getElementById('app'));
        } else if (app.state.currentView === 'playlist') {
            app.renderPlaylist(document.getElementById('app'), app.state.currentPlaylistId);
        } else {
            app.renderHome(document.getElementById('app'));
        }
    },

    navigateHighlight: (direction) => {
        if (app.state.totalHighlights === 0) return;
        
        let nextIndex = app.state.activeHighlightIndex + direction;
        if (nextIndex >= app.state.totalHighlights) nextIndex = 0;
        if (nextIndex < 0) nextIndex = app.state.totalHighlights - 1;
        
        app.setActiveHighlight(nextIndex);
    },

    setActiveHighlight: (index) => {
        app.state.activeHighlightIndex = index;
        app.updateMatchCounter();
        
        const container = document.getElementById('poemContent');
        if (!container) return;
        
        // Reset all highlights to default soft color
        container.querySelectorAll('.dynamic-highlight').forEach(el => {
            el.classList.remove('active-match');
        });
        
        const activeEl = container.querySelector(`.dynamic-highlight[data-index="${index}"]`);
        if (activeEl) {
            activeEl.classList.add('active-match');
            activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    },

    updateMatchCounter: () => {
        const nav = document.getElementById('searchNavigator');
        const counter = document.getElementById('matchCounter');
        if (!nav || !counter) return;
        
        if (app.state.searchQuery && app.state.totalHighlights > 0) {
            nav.style.display = 'flex';
            counter.textContent = `${app.state.activeHighlightIndex + 1} / ${app.state.totalHighlights}`;
        } else {
            nav.style.display = 'none';
        }
    },

    navigate: (view, param = null) => {
        const newPath = app.routeToPath(view, param);
        if (window.location.pathname === newPath) {
            app.render(view, param);
        } else {
            window.history.pushState({ view, param }, '', newPath);
            app.render(view, param);
        }
    },

    // Met a jour <link rel="canonical"> et <meta property="og:url"> (+ description
    // si fournie) pour que chaque page ait ses propres balises. Googlebot execute le
    // JS et relit le DOM final, ce qui aide l'indexation individuelle de chaque page
    // meme sans rendu cote serveur.
    updateMeta: (description) => {
        const canonicalUrl = `https://wolofalyi.com${window.location.pathname}`;

        let canonicalEl = document.querySelector('link[rel="canonical"]');
        if (!canonicalEl) {
            canonicalEl = document.createElement('link');
            canonicalEl.setAttribute('rel', 'canonical');
            document.head.appendChild(canonicalEl);
        }
        canonicalEl.setAttribute('href', canonicalUrl);

        let ogUrlEl = document.querySelector('meta[property="og:url"]');
        if (!ogUrlEl) {
            ogUrlEl = document.createElement('meta');
            ogUrlEl.setAttribute('property', 'og:url');
            document.head.appendChild(ogUrlEl);
        }
        ogUrlEl.setAttribute('content', canonicalUrl);

        // document.title est deja pose par chaque branche de render() juste avant
        // l'appel a updateMeta() : on le propage a og:title/twitter:title pour que
        // les deux restent coherents (ex: partage sur les reseaux, meme si les
        // scrapers qui n'executent pas le JS ne verront que le titre generique).
        const ogTitleEl = document.querySelector('meta[property="og:title"]');
        if (ogTitleEl) ogTitleEl.setAttribute('content', document.title);
        const twitterTitleEl = document.querySelector('meta[name="twitter:title"]');
        if (twitterTitleEl) twitterTitleEl.setAttribute('content', document.title);

        if (description) {
            const descEl = document.querySelector('meta[name="description"]');
            if (descEl) descEl.setAttribute('content', description);
            const ogDescEl = document.querySelector('meta[property="og:description"]');
            if (ogDescEl) ogDescEl.setAttribute('content', description);
            const twitterDescEl = document.querySelector('meta[name="twitter:description"]');
            if (twitterDescEl) twitterDescEl.setAttribute('content', description);
        }
    },

    // Injecte/retire un bloc JSON-LD (schema.org) decrivant la page courante,
    // pour aider Google a comprendre le contenu (auteur, oeuvre litteraire,
    // langue) au-dela du simple texte visible. Passer null retire le bloc.
    setStructuredData: (data) => {
        let el = document.getElementById('structured-data');
        if (!data) {
            if (el) el.remove();
            return;
        }
        if (!el) {
            el = document.createElement('script');
            el.type = 'application/ld+json';
            el.id = 'structured-data';
            document.head.appendChild(el);
        }
        el.textContent = JSON.stringify(data);
    },

    // Statistiques de visites (GoatCounter, sans cookie). Le site change de page sans
    // recharger : on compte chaque nouveau chemin a la main (no_onload dans index.html).
    // Un re-rendu du meme chemin (ex. apres chargement du texte) n'est pas recompte.
    trackView: () => {
        const path = window.location.pathname;
        if (app.state.lastTrackedPath === path) return;
        app.state.lastTrackedPath = path;
        const send = () => {
            const gc = window.goatcounter;
            if (gc && gc.count) gc.count({ path, title: document.title });
        };
        if (window.goatcounter && window.goatcounter.count) send();
        else window.addEventListener('load', send, { once: true });
    },

    render: (view, param = null) => {
        setTimeout(app.trackView, 0); // apres que le titre de la page soit a jour
        app.state.currentView = view;
        app.state.lastRenderedPath = window.location.pathname;
        const container = document.getElementById('app');
        window.scrollTo(0, 0);

        // Reset Zen mode on navigation
        if (app.state.isZen) app.toggleZen();

        // Update search clear button visibility
        const clearBtn = document.getElementById('clearSearchBtn');
        if (clearBtn) {
            clearBtn.style.display = app.state.searchQuery ? 'block' : 'none';
        }

        if (view === 'home') {
            document.title = app.meta.homeTitle;
            app.updateMeta(app.meta.home);
            app.setStructuredData({
                '@context': 'https://schema.org',
                '@type': 'WebSite',
                name: 'Wolofal yi',
                url: 'https://wolofalyi.com/',
                description: app.meta.home,
                inLanguage: 'wo'
            });
            app.renderHome(container);
        } else if (view === 'author') {
            app.state.currentAuthorSlug = param;
            app.state.authorThemeFilter = null;
            app.renderAuthor(container, param);
        } else if (view === 'reader') {
            app.state.currentPoemId = param;
            app.renderReader(container, param);
        } else if (view === 'themes') {
            document.title = "Thèmes | Wolofal yi";
            app.updateMeta(app.meta.themes);
            app.setStructuredData(null);
            app.renderThemes(container);
        } else if (view === 'theme') {
            app.state.currentThemeId = param;
            app.renderTheme(container, param);
        } else if (view === 'manuscripts') {
            document.title = "Manuscrits | Wolofal yi";
            app.updateMeta(app.meta.manuscripts);
            app.setStructuredData(null);
            app.state.manuscriptTypeFilter = app.state.manuscriptTypeFilter || 'all';
            app.renderManuscripts(container);
        } else if (view === 'videos') {
            document.title = "Vidéos | Wolofal yi";
            app.updateMeta(app.meta.videos);
            app.setStructuredData(null);
            app.renderVideos(container);
        } else if (view === 'playlist') {
            app.state.currentPlaylistId = param;
            app.renderPlaylist(container, param);
        } else if (view === 'about') {
            document.title = "À propos | Wolofal yi";
            app.updateMeta(app.meta.about);
            app.setStructuredData(null);
            app.renderAbout(container);
        } else if (view === 'notfound') {
            document.title = "Page introuvable | Wolofal yi";
            app.updateMeta();
            app.setStructuredData(null);
            app.renderNotFound(container);
        }
    },

    // Regex de recherche insensible aux accents : "geram" trouve "Gëram",
    // "serin" trouve "Sëriñ", etc. Indispensable pour les titres wolof.
    searchRegex: (query, flags = 'i') => {
        const classes = ['aàâäã', 'eéèëê', 'iîïì', 'oóôöò', 'uùûü', 'nñŋ', 'cç', "'’‘"];
        let pattern = '';
        for (const ch of query) {
            const lower = ch.toLowerCase();
            const cls = classes.find(c => c.includes(lower));
            if (cls) {
                pattern += '[' + cls + ']';
            } else {
                pattern += ch.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
            }
        }
        return new RegExp(pattern, flags);
    },

    renderHome: (container) => {
        const query = app.state.searchQuery;

        if (query) {
            const regex = app.searchRegex(query);
            let matchingPoems = [];
            authorsData.forEach(author => {
                const authorMatches = regex.test(author.name) || (author.altName && regex.test(author.altName));
                author.poems.forEach(poem => {
                    // tier = pertinence : titre d'abord, puis auteur, extrait, contenu
                    let tier = null;
                    if (regex.test(poem.title)) tier = 0;
                    else if (authorMatches) tier = 1;
                    else if (poem.excerpt && regex.test(poem.excerpt)) tier = 2;
                    else if (poem.content && regex.test(poem.content)) tier = 3;

                    if (tier !== null) {
                        matchingPoems.push({
                            ...poem,
                            authorName: author.name,
                            authorId: author.id,
                            tier
                        });
                    }
                });
            });

            matchingPoems.sort((a, b) => a.tier - b.tier || a.title.localeCompare(b.title));

            const poemsHtml = matchingPoems.map(poem => {
                const snippet = app.getSearchSnippet(poem.content, query);
                return `
                <a class="search-poem-card" href="${app.routeToPath('reader', poem.id)}" onclick="app.navigate('reader', '${poem.id}'); return false;">
                    <div style="display: flex; flex-direction: column; gap: 0.25rem; text-align: left; width: 100%;">
                        <span class="poem-title" style="font-size: 1.3rem;">${poem.title}</span>
                        <span class="poem-author" style="font-size: 0.9rem; color: var(--accent-text); font-weight: 500;">par ${poem.authorName}</span>
                        ${poem.excerpt ? `<span class="poem-excerpt">${poem.excerpt}</span>` : ''}
                        ${snippet ? `<div class="poem-snippet">${snippet}</div>` : ''}
                    </div>
                    <span class="poem-meta" style="white-space: nowrap; margin-left: 1rem;">Lire &rarr;</span>
                </a>
                `;
            }).join('');

            container.innerHTML = `
                <div class="gallery-header">
                    <h1>Résultats de recherche</h1>
                    <p>${matchingPoems.length} poème(s) trouvé(s) pour "${app.videosEsc(query)}"</p>
                </div>
                <div class="search-results" style="max-width: 800px; margin: 0 auto; display: flex; flex-direction: column; width: 100%;">
                    ${poemsHtml || `
                    <div class="empty-state">
                        <svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="11" cy="11" r="8"></circle>
                            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                            <line x1="11" y1="8" x2="11" y2="14"></line>
                            <line x1="8" y1="11" x2="14" y2="11"></line>
                        </svg>
                        <h3>Aucun poème trouvé</h3>
                        <p>Nous n'avons trouvé aucun poème correspondant à "${app.videosEsc(query)}". Vérifiez l'orthographe ou essayez un autre mot-clé.</p>
                        <button class="ctrl-btn" onclick="app.clearSearch()" style="margin-top: 1rem; font-weight: 600;">Réinitialiser la recherche</button>
                    </div>
                    `}
                </div>
            `;
        } else {
            const authorsHtml = authorsData.map(author => `
                <a class="author-card" href="${app.routeToPath('author', author.slug)}" onclick="app.navigate('author', '${author.slug}'); return false;">
                    <div class="card-image" ${author.image ? `role="img" aria-label="Portrait de ${author.name}"` : 'aria-hidden="true"'} style="${author.image ? `background-image: url('${app.assetUrl(author.image)}'); background-size: cover; background-position: top;` : ''}">
                        ${!author.image ? `<span>${app.getInitials(author.name)}</span>` : ''}
                    </div>
                    <div class="card-content">
                        <h3>${author.name}</h3>
                        <p>${author.shortBio}</p>
                    </div>
                </a>
            `).join('');

            container.innerHTML = `
                <div class="gallery-header">
                    <h1>Les Grands Auteurs</h1>
                    <p>Découvrez les voix qui ont façonné la littérature Wolofal.</p>
                </div>

                ${app.homeNewPoemsHtml()}
                ${app.homeResumeHtml()}
                <div id="home-verse"></div>

                <div class="home-intro">
                    <p>Wolofal yi est une archive numérique dédiée à la poésie religieuse en Wolofal (l'écriture ajami du wolof), transmise par les grandes figures du mouridisme. Le site rassemble textes, manuscrits originaux et enregistrements audio pour préserver et transmettre ce patrimoine.</p>
                    <a href="/apropos" onclick="app.navigate('about'); return false;">En savoir plus &rarr;</a>
                </div>

                ${app.homeStatsHtml()}
                ${app.homeThemesHtml()}

                <div class="authors-grid">
                    ${authorsHtml || '<p style="text-align:center; grid-column: 1/-1;">Aucun résultat trouvé.</p>'}
                </div>

                ${app.homeFavsHtml()}
                <div id="home-videos"></div>
            `;
            app.initReveal(container);
            app.initCounters(container);
            if (app.state.contentLoaded) app.fillHomeVerse();
            app.fillHomeVideos();
        }
    },

    // ---------- Aides communes (poèmes, stockage local, partage) ----------

    allPoems: () => {
        const all = [];
        authorsData.forEach(author => author.poems.forEach(poem => all.push({ poem, author })));
        return all;
    },

    hashStr: (s) => {
        let h = 0;
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return h;
    },

    store: {
        get: (key, fallback) => {
            try {
                const raw = localStorage.getItem(key);
                return raw === null ? fallback : JSON.parse(raw);
            } catch (e) { return fallback; }
        },
        set: (key, value) => {
            try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* stockage indisponible */ }
        }
    },

    poemUrl: (poemId) => `https://wolofalyi.com${app.routeToPath('reader', poemId)}`,

    // Carte compacte d'un poème (rangées "nouveautés", "favoris", "à lire aussi")
    poemMiniCard: (poem, author, badge) => {
        const esc = app.videosEsc;
        return `
            <a class="new-poem-card" href="${app.routeToPath('reader', poem.id)}" onclick="app.navigate('reader', '${poem.id}'); return false;">
                <span class="new-poem-badge">${esc(badge)}</span>
                <span class="new-poem-title">${esc(poem.title)}</span>
                <span class="new-poem-author">${esc(author.name)}</span>
                ${poem.excerpt ? `<span class="new-poem-excerpt">${esc(poem.excerpt)}</span>` : ''}
            </a>`;
    },

    // Strophes d'un poème, découpées comme à l'affichage (voir parsePoemContent)
    poemStanzas: (poem) => {
        const size = poem.stanzaSize || 2;
        const stanzas = [];
        let cur = [];
        const flush = () => {
            if (!cur.length) return;
            if (size > 0 && cur.length % size === 0) {
                for (let i = 0; i < cur.length; i += size) stanzas.push(cur.slice(i, i + size));
            } else {
                stanzas.push(cur);
            }
            cur = [];
        };
        for (const line of (poem.content || '').split('\n')) {
            const t = line.trim();
            if (t === '' || t.startsWith('## ')) flush();
            else cur.push(t);
        }
        flush();
        return stanzas;
    },

    // ---------- Accueil : compteurs, reprise de lecture, vers du jour, thèmes, favoris ----------

    homeStatsHtml: () => {
        const poems = authorsData.reduce((n, a) => n + a.poems.length, 0);
        const manuscripts = (window.manuscriptsData || []).length;
        const tile = (n, label) => `<div class="stat"><span class="stat-num" data-count="${n}">${n}</span><span class="stat-label">${label}</span></div>`;
        return `<div class="home-stats reveal">
            ${tile(poems, 'poèmes')}
            ${tile(authorsData.length, 'auteurs')}
            ${manuscripts ? tile(manuscripts, 'manuscrits') : ''}
        </div>`;
    },

    // Anime les nombres de .stat-num de 0 à leur valeur quand ils deviennent visibles
    initCounters: (root) => {
        const nums = root.querySelectorAll('.stat-num[data-count]');
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce || !('IntersectionObserver' in window)) return;
        const run = (el) => {
            const target = parseInt(el.dataset.count, 10);
            const start = performance.now();
            const dur = 1300;
            const tick = (now) => {
                const p = Math.min(1, (now - start) / dur);
                el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))).toLocaleString('fr-FR');
                if (p < 1) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        };
        const io = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    run(entry.target);
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.6 });
        nums.forEach(el => { el.textContent = '0'; io.observe(el); });
    },

    homeResumeHtml: () => {
        const last = app.store.get('wolofal_last', null);
        if (!last) return '';
        const { author, poem } = app.findAuthorAndPoemById(last.id);
        if (!poem) return '';
        const esc = app.videosEsc;
        return `<a class="resume-card reveal" href="${app.routeToPath('reader', poem.id)}" onclick="app.navigate('reader', '${poem.id}'); return false;">
            <span class="resume-label">Reprendre ma lecture</span>
            <span class="resume-title">${esc(poem.title)} <span class="resume-author">— ${esc(author.name)}</span></span>
            <span class="resume-go">&rarr;</span>
        </a>`;
    },

    // Poème + strophe du jour : même choix pour tous les visiteurs, change à minuit
    verseOfDay: () => {
        const all = app.allPoems().filter(({ poem }) => poem.content).sort((a, b) => a.poem.id.localeCompare(b.poem.id));
        if (!all.length) return null;
        const d = new Date();
        const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
        for (let k = 0; k < all.length; k++) {
            const pick = all[(day * 7919 + k) % all.length];
            const stanzas = app.poemStanzas(pick.poem).filter(s => {
                const len = s.join(' ').length;
                return s.length >= 2 && s.length <= 6 && len >= 30 && len <= 320;
            });
            if (stanzas.length) return { ...pick, lines: stanzas[day % stanzas.length] };
        }
        return null;
    },

    fillHomeVerse: () => {
        const slot = document.getElementById('home-verse');
        if (!slot) return;
        const v = app.verseOfDay();
        if (!v) return;
        const esc = app.videosEsc;
        app.state.verseOfDay = v;
        slot.innerHTML = `<section class="home-verse reveal">
            <span class="home-verse-label">Vers du jour</span>
            <blockquote class="home-verse-text">${v.lines.map(esc).join('<br>')}</blockquote>
            <div class="home-verse-src">— ${esc(v.poem.title)}, ${esc(v.author.name)}</div>
            <div class="home-verse-actions">
                <a class="verse-btn" href="${app.routeToPath('reader', v.poem.id)}" onclick="app.navigate('reader', '${v.poem.id}'); return false;">Lire le poème &rarr;</a>
                <button class="verse-btn verse-img" onclick="app.shareVerseOfDay()">${app.imgIcon} Partager en image</button>
                <button class="verse-btn verse-wa" onclick="app.shareVerseText()">${app.waIcon} Texte</button>
            </div>
        </section>`;
        app.initReveal(slot);
    },

    shareVerseText: () => {
        const v = app.state.verseOfDay;
        if (v) app.shareOnWhatsApp(v.poem.id, v.lines.join('\n'));
    },

    // Vers du jour : ouvre un aperçu de la carte-image (à partager ou télécharger)
    shareVerseOfDay: () => {
        const v = app.state.verseOfDay;
        if (v) app.openShareCard(v.poem.id, v.lines);
    },

    imgIcon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',

    // Découpe un texte en lignes qui tiennent dans maxW (canvas)
    wrapCanvasText: (g, text, maxW) => {
        const words = text.split(/\s+/).filter(Boolean);
        const out = [];
        let cur = '';
        words.forEach(w => {
            const test = cur ? cur + ' ' + w : w;
            if (cur && g.measureText(test).width > maxW) { out.push(cur); cur = w; } else { cur = test; }
        });
        if (cur) out.push(cur);
        return out;
    },

    // Dessine la carte 1080x1350 (fond papier, logo, vers, titre, auteur) et renvoie un Blob PNG
    renderVerseCard: async (lines, title, authorName) => {
        const W = 1080, H = 1350, MAXW = 840;
        try {
            await Promise.all([
                document.fonts.load('400 60px "Playfair Display"'),
                document.fonts.load('italic 400 30px "Playfair Display"'),
                document.fonts.load('400 28px "Cinzel"'),
            ]);
        } catch (e) { /* polices de secours */ }
        const logo = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = '/assets/logo_3d.png'; });
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        const SERIF = '"Playfair Display", Georgia, "Times New Roman", serif';
        const CAPS = '"Cinzel", Georgia, serif';
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';

        // Fond papier
        const bg = g.createRadialGradient(W / 2, H * 0.42, 120, W / 2, H / 2, H * 0.85);
        bg.addColorStop(0, '#fbf6ea'); bg.addColorStop(1, '#e9dec8');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.strokeStyle = '#b8893a'; g.lineWidth = 3; g.strokeRect(36, 36, W - 72, H - 72);
        g.globalAlpha = 0.45; g.lineWidth = 1.5; g.strokeRect(52, 52, W - 104, H - 104); g.globalAlpha = 1;

        // Logo 3D dore (PNG transparent) + filets dores de chaque cote
        if (logo) {
            const lw = 300, lh = lw * logo.height / logo.width, ly0 = 70;
            g.save();
            g.shadowColor = 'rgba(90, 60, 10, 0.35)'; g.shadowBlur = 18; g.shadowOffsetY = 8;
            g.drawImage(logo, (W - lw) / 2, ly0, lw, lh);
            g.restore();
            const ly = ly0 + lh / 2;
            g.strokeStyle = '#b8893a'; g.lineWidth = 2;
            g.beginPath(); g.moveTo(110, ly); g.lineTo((W - lw) / 2 - 20, ly); g.moveTo((W + lw) / 2 + 20, ly); g.lineTo(W - 110, ly); g.stroke();
        }

        // Vers : on réduit la taille jusqu'à ce que tout tienne dans la zone centrale
        const top = 360, bottom = 1040;
        let size = 74, rows = [];
        for (; size >= 30; size -= 2) {
            g.font = `400 ${size}px ${SERIF}`;
            rows = lines.flatMap(l => app.wrapCanvasText(g, l, MAXW));
            if (rows.length * size * 1.38 <= bottom - top) break;
        }
        const lh = size * 1.38;
        let y = top + ((bottom - top) - rows.length * lh) / 2 + size * 0.95;
        g.fillStyle = '#1b1914';
        rows.forEach(r => { g.fillText(r, W / 2, y); y += lh; });

        // Séparateur, titre, auteur, site
        g.strokeStyle = '#b8893a'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(W / 2 - 70, 1085); g.lineTo(W / 2 + 70, 1085); g.stroke();
        let tsize = 34;
        g.font = `italic 400 ${tsize}px ${SERIF}`;
        while (g.measureText(title).width > MAXW && tsize > 20) { tsize -= 2; g.font = `italic 400 ${tsize}px ${SERIF}`; }
        let t = title;
        while (g.measureText(t).width > MAXW && t.length > 4) t = t.slice(0, -2);
        if (t !== title) t = t.trimEnd() + '…';
        g.fillStyle = '#5b4d36';
        g.fillText(t, W / 2, 1140);
        g.font = `400 28px ${CAPS}`;
        g.fillStyle = '#a9782a';
        g.fillText('— ' + authorName.toUpperCase() + ' —', W / 2, 1195);
        g.font = `400 24px ${CAPS}`;
        g.fillStyle = '#8a7a5c';
        g.fillText('wolofalyi.com', W / 2, 1262);

        return new Promise(res => c.toBlob(res, 'image/png'));
    },

    // Fenêtre d'aperçu : Partager (feuille de partage du téléphone) / Télécharger
    openShareCard: async (poemId, lines) => {
        const { author, poem } = app.findAuthorAndPoemById(poemId);
        if (!poem) return;
        document.querySelector('.share-modal')?.remove();
        const modal = document.createElement('div');
        modal.className = 'share-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Partager le vers en image');
        modal.innerHTML = '<div class="share-modal-box"><p class="share-modal-wait">Création de l\'image…</p></div>';
        document.body.appendChild(modal);
        let url = null;
        const close = () => { modal.remove(); if (url) URL.revokeObjectURL(url); document.removeEventListener('keydown', onKey); };
        const onKey = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', onKey);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

        const blob = await app.renderVerseCard(lines, poem.title, author.name);
        if (!blob) { modal.querySelector('.share-modal-box').innerHTML = '<p>Impossible de créer l\'image.</p><button class="verse-btn share-close">Fermer</button>'; modal.querySelector('.share-close').onclick = close; return; }
        url = URL.createObjectURL(blob);
        const file = new File([blob], 'vers-wolofal-yi.png', { type: 'image/png' });
        const link = app.poemUrl(poemId);
        const canShareFile = !!(navigator.canShare && navigator.canShare({ files: [file] }));
        const box = modal.querySelector('.share-modal-box');
        box.innerHTML = `<img src="${url}" alt="Carte du vers : ${app.videosEsc(poem.title)}">
            <div class="share-modal-actions">
                ${canShareFile ? `<button class="verse-btn share-go">${app.imgIcon} Partager</button>` : ''}
                <a class="verse-btn" href="${url}" download="vers-wolofal-yi.png">Télécharger</a>
                <button class="verse-btn share-close">Fermer</button>
            </div>`;
        box.querySelector('.share-close').onclick = close;
        const go = box.querySelector('.share-go');
        if (go) go.onclick = async () => {
            try { await navigator.share({ files: [file], text: `${poem.title} — ${author.name}\n${link}` }); close(); }
            catch (e) { /* annulé par l'utilisateur */ }
        };
    },

    homeThemesHtml: () => {
        const counts = app.countPoemsByTheme();
        const top = (window.themesData || [])
            .map(t => ({ t, n: counts[t.name] || 0 }))
            .filter(x => x.n > 0)
            .sort((a, b) => b.n - a.n)
            .slice(0, 6);
        if (!top.length) return '';
        const esc = app.videosEsc;
        const pills = top.map(({ t, n }) => `<a class="theme-pill" href="${app.routeToPath('theme', t.id)}" onclick="app.navigate('theme', '${t.id}'); return false;">${esc(t.name.split(' (')[0])} <span class="theme-pill-count">${n}</span></a>`).join('');
        return `<div class="home-themes reveal">
            <span class="home-themes-label">Parcourir par thème</span>
            <div class="theme-pills">${pills}<a class="theme-pill theme-pill-all" href="/themes" onclick="app.navigate('themes'); return false;">Tous les thèmes &rarr;</a></div>
        </div>`;
    },

    homeFavsHtml: () => {
        const favs = app.getFavs();
        const cards = favs.map(id => app.findAuthorAndPoemById(id)).filter(x => x.poem)
            .map(({ poem, author }) => app.poemMiniCard(poem, author, '♥ Favori')).join('');
        if (!cards) return '';
        return `<div class="reveal">${app.videoRow('Mes favoris', cards)}</div>`;
    },

    // ---------- Favoris, partage, poème au hasard ----------

    getFavs: () => app.store.get('wolofal_favs', []),

    toggleFav: (poemId, btn) => {
        let favs = app.getFavs();
        if (favs.includes(poemId)) favs = favs.filter(id => id !== poemId);
        else favs.unshift(poemId);
        app.store.set('wolofal_favs', favs);
        if (btn) app.paintFavButton(btn, favs.includes(poemId));
    },

    paintFavButton: (btn, isFav) => {
        btn.classList.toggle('is-fav', isFav);
        btn.innerHTML = isFav ? '♥ Dans mes favoris' : '♡ Ajouter aux favoris';
        btn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    },

    waIcon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.8-.7-1.4-1.6-1.6-1.9-.2-.3 0-.4.1-.6.1-.1.3-.3.4-.5.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5-.1-.1-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15l-1.4 5 5.2-1.4A10 10 0 1 0 12 2z"/></svg>',

    // Ouvre WhatsApp avec le texte (strophe éventuelle) + titre, auteur et lien du poème
    shareOnWhatsApp: (poemId, text) => {
        const { author, poem } = app.findAuthorAndPoemById(poemId);
        if (!poem) return;
        const msg = (text ? `« ${text} »\n\n` : '') + `${poem.title} — ${author.name}\n${app.poemUrl(poemId)}`;
        window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    },

    shareStanza: (btn) => {
        const el = btn.closest('.poem-stanza');
        if (!el) return;
        const clone = el.cloneNode(true);
        clone.querySelectorAll('.stanza-share').forEach(n => n.remove());
        clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        app.shareOnWhatsApp(app.state.currentPoemId, clone.textContent.trim());
    },

    copyPoemLink: (poemId, btn) => {
        const url = app.poemUrl(poemId);
        const done = () => {
            if (!btn) return;
            const old = btn.innerHTML;
            btn.innerHTML = '✓ Lien copié';
            setTimeout(() => { btn.innerHTML = old; }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(done, () => window.prompt('Copiez ce lien :', url));
        } else {
            window.prompt('Copiez ce lien :', url);
        }
    },

    randomPoem: () => {
        const all = app.allPoems().filter(({ poem }) => poem.id !== app.state.currentPoemId);
        if (!all.length) return;
        const { poem } = all[Math.floor(Math.random() * all.length)];
        app.navigate('reader', poem.id);
    },

    // ---------- Page poème : "À lire aussi" et vidéo liée ----------

    relatedPoemsHtml: (poem, author) => {
        const themes = poem.themes || [];
        let pool = app.allPoems().filter(x => x.poem.id !== poem.id && (x.poem.themes || []).some(t => themes.includes(t)));
        // ordre pseudo-aléatoire mais stable pour un poème donné
        const rank = (x) => app.hashStr(x.poem.id + '|' + poem.id);
        pool.sort((a, b) => rank(a) - rank(b));
        let picks = pool.slice(0, 3);
        if (picks.length < 3) {
            const same = author.poems.filter(p => p.id !== poem.id && !picks.some(x => x.poem.id === p.id))
                .map(p => ({ poem: p, author })).sort((a, b) => rank(a) - rank(b));
            picks = picks.concat(same).slice(0, 3);
        }
        const idx = author.poems.findIndex(p => p.id === poem.id);
        const next = author.poems.length > 1 ? author.poems[(idx + 1) % author.poems.length] : null;
        const esc = app.videosEsc;
        return `
            <section class="related">
                <h3 class="related-title">À lire aussi</h3>
                <div class="related-grid">
                    ${picks.map(x => app.poemMiniCard(x.poem, x.author, (x.poem.themes || [])[0] ? x.poem.themes[0].split(' (')[0] : 'Poème')).join('')}
                </div>
                ${next ? `<a class="related-next" href="${app.routeToPath('reader', next.id)}" onclick="app.navigate('reader', '${next.id}'); return false;">Poème suivant de ${esc(author.name)} : <strong>${esc(next.title)}</strong> &rarr;</a>` : ''}
            </section>`;
    },

    // Cherche dans les vidéos de la chaîne celle dont le titre contient celui du poème
    fillPoemVideo: async (poem) => {
        const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
        const title = norm(poem.title);
        if (title.length < 14) return;
        let data;
        try { data = await app.loadVideosData(); } catch (e) { return; }
        const seen = new Map();
        (data.videos || []).forEach(v => seen.set(v.id, v));
        (data.playlists || []).forEach(pl => (pl.videos || []).forEach(v => seen.set(v.id, v)));
        const audioStr = JSON.stringify(poem.audio || '');
        const match = [...seen.values()].find(v => norm(v.title).includes(title) && !audioStr.includes(v.id));
        const slot = document.getElementById('poem-video');
        if (!match || !slot || app.state.currentPoemId !== poem.id) return;
        slot.innerHTML = `<div class="poem-video"><h4>▶ Vidéo de la chaîne</h4>${app.videoCard(match)}</div>`;
        const fold = slot.closest('.media-fold'); if (fold) fold.classList.add('has-media');
    },

    // Rangée "Derniers poèmes ajoutés" (date d'ajout calculée par build_data.py)
    homeNewPoemsHtml: () => {
        const all = [];
        authorsData.forEach(author => author.poems.forEach(poem => {
            if (poem.added) all.push({ poem, author });
        }));
        // plus récents d'abord ; à date égale, ordre stable inverse de l'import
        all.sort((a, b) => b.poem.added.localeCompare(a.poem.added));
        const latest = all.slice(0, 10);
        if (!latest.length) return '';
        const fmt = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
        const cards = latest.map(({ poem, author }) => app.poemMiniCard(poem, author, `Nouveau · ${fmt(poem.added)}`)).join('');
        return `<div class="reveal">${app.videoRow('Derniers poèmes ajoutés', cards)}</div>`;
    },

    // Rangée "Dernières vidéos" de l'accueil : chargée après l'affichage de la page,
    // et simplement omise si la chaîne n'est pas joignable.
    fillHomeVideos: async () => {
        let data;
        try {
            data = await app.loadVideosData();
        } catch (e) {
            return;
        }
        const slot = document.getElementById('home-videos');
        if (!slot || !data.videos || !data.videos.length) return;
        const esc = app.videosEsc;
        const ch = data.channel || {};
        const stats = ch.subscribers ? `<span class="home-yt-stats">${esc(ch.subscribers)} abonnés${ch.videoCount ? ` · ${esc(ch.videoCount)} vidéos` : ''}</span>` : '';
        const links = `${stats}<a class="vrow-all" href="/videos" onclick="app.navigate('videos'); return false;">Toutes les vidéos &rarr;</a>`;
        slot.innerHTML = `<div class="reveal">${app.videoRow('Dernières vidéos', data.videos.slice(0, 10).map(v => app.videoCard(v)).join(''), links)}</div>`;
        app.initReveal(slot);

        // Compteur "vidéos" ajouté aux chiffres clés une fois la chaîne connue
        const statsEl = document.querySelector('.home-stats');
        if (statsEl && /^\d+$/.test(String(ch.videoCount || '')) && !statsEl.querySelector('[data-yt]')) {
            statsEl.insertAdjacentHTML('beforeend', `<div class="stat" data-yt="1"><span class="stat-num" data-count="${ch.videoCount}">${ch.videoCount}</span><span class="stat-label">vidéos</span></div>`);
            app.initCounters(statsEl);
        }
    },

    // Animation d'apparition au défilement (désactivée si l'utilisateur réduit les animations)
    initReveal: (root) => {
        const targets = root.querySelectorAll('.author-card, .reveal');
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce || !('IntersectionObserver' in window)) {
            targets.forEach(el => el.classList.add('in'));
            return;
        }
        const io = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('in');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });
        targets.forEach((el, i) => {
            el.classList.add('reveal-ready');
            el.style.setProperty('--d', (el.classList.contains('author-card') ? (i % 3) * 90 : 0) + 'ms');
            io.observe(el);
        });
    },

    // Nombre de poèmes par nom de thème, tous auteurs confondus
    countPoemsByTheme: () => {
        const counts = {};
        authorsData.forEach(author => {
            author.poems.forEach(poem => {
                (poem.themes || []).forEach(name => {
                    counts[name] = (counts[name] || 0) + 1;
                });
            });
        });
        return counts;
    },

    renderThemes: (container) => {
        const counts = app.countPoemsByTheme();
        const themesHtml = (window.themesData || []).map(theme => {
            const n = counts[theme.name] || 0;
            return `
            <a class="theme-card ${n === 0 ? 'theme-card-empty' : ''}" href="${app.routeToPath('theme', theme.id)}" onclick="app.navigate('theme', '${theme.id}'); return false;">
                <h3>${theme.name}</h3>
                <span class="theme-count">${n} poème${n > 1 ? 's' : ''}</span>
            </a>
            `;
        }).join('');

        container.innerHTML = `
            <div class="gallery-header">
                <h1>Les Thèmes</h1>
                <p>Parcourez les poèmes par thème, tous auteurs confondus.</p>
            </div>
            <div class="themes-grid">
                ${themesHtml || '<p style="text-align:center;">Aucun thème défini.</p>'}
            </div>
        `;
    },

    renderTheme: (container, themeId) => {
        const theme = (window.themesData || []).find(t => t.id === themeId);
        if (!theme) {
            app.navigate('themes');
            return;
        }

        const themeCount = authorsData.reduce((n, a) => n + a.poems.filter(p => (p.themes || []).includes(theme.name)).length, 0);
        document.title = `${theme.name} | Wolofal yi`;
        app.updateMeta(app.themeDescription(theme, themeCount));
        app.setStructuredData({
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: theme.name,
            url: `https://wolofalyi.com${app.routeToPath('theme', theme.id)}`,
            isPartOf: {
                '@type': 'WebSite',
                name: 'Wolofal yi',
                url: 'https://wolofalyi.com/'
            }
        });

        let poems = [];
        authorsData.forEach(author => {
            author.poems.forEach(poem => {
                if ((poem.themes || []).includes(theme.name)) {
                    poems.push({ ...poem, authorName: author.name, authorId: author.id });
                }
            });
        });
        poems.sort((a, b) => a.authorName.localeCompare(b.authorName) || a.title.localeCompare(b.title));

        const poemsHtml = poems.map(poem => `
            <a class="search-poem-card" href="${app.routeToPath('reader', poem.id)}" onclick="app.navigate('reader', '${poem.id}'); return false;">
                <div style="display: flex; flex-direction: column; gap: 0.25rem; text-align: left; width: 100%;">
                    <span class="poem-title" style="font-size: 1.3rem;">${poem.title}</span>
                    <span class="poem-author" style="font-size: 0.9rem; color: var(--accent-text); font-weight: 500;">par ${poem.authorName}</span>
                    ${poem.excerpt ? `<span class="poem-excerpt">${poem.excerpt}</span>` : ''}
                </div>
                <span class="poem-meta" style="white-space: nowrap; margin-left: 1rem;">Lire &rarr;</span>
            </a>
        `).join('');

        container.innerHTML = `
            <div class="author-view">
                <button class="back-button" onclick="app.navigate('themes')">
                    &larr; Tous les thèmes
                </button>
                <div class="gallery-header">
                    <h1>${theme.name}</h1>
                    <p>${poems.length} poème${poems.length > 1 ? 's' : ''}</p>
                </div>
                <div class="search-results" style="max-width: 800px; margin: 0 auto; display: flex; flex-direction: column; width: 100%;">
                    ${poemsHtml || `
                    <div class="empty-state">
                        <h3>Aucun poème pour ce thème</h3>
                        <p>Les poèmes de ce thème seront bientôt disponibles.</p>
                    </div>
                    `}
                </div>
            </div>
        `;
    },

    // Convertit un lien de partage Google Drive (".../file/d/ID/view...") en URL
    // embarquable pour un <iframe> ("/preview"). Laisse les autres URLs telles quelles.
    // Un chemin local (ex: "assets/photo.png") doit rester resolu depuis la
    // racine du site meme quand l'URL affichee n'est plus '/' (routage par
    // chemin propre) : on force un '/' devant s'il n'y en a pas deja un, et on
    // laisse intactes les URLs externes (http...) ou data:.
    assetUrl: (path) => {
        if (!path) return path;
        if (/^([a-z]+:)?\/\//i.test(path) || path.startsWith('/') || path.startsWith('data:')) return path;
        return '/' + path;
    },

    driveEmbedUrl: (url) => {
        const m = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
        return m ? `https://drive.google.com/file/d/${m[1]}/preview` : app.assetUrl(url);
    },

    // URL de téléchargement direct pour un lien Drive ; sinon l'URL d'origine.
    driveDownloadUrl: (url) => {
        const m = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
        return m ? `https://drive.google.com/uc?export=download&id=${m[1]}` : app.assetUrl(url);
    },

    isPdfUrl: (url) => {
        return url.toLowerCase().endsWith('.pdf') || url.includes('drive.google.com');
    },

    renderManuscripts: (container) => {
        const filter = app.state.manuscriptTypeFilter || 'all';
        const manuscripts = (window.manuscriptsData || []).filter(m => filter === 'all' || m.type === filter);

        const byAuthor = {};
        manuscripts.forEach(m => {
            (byAuthor[m.authorId] = byAuthor[m.authorId] || []).push(m);
        });

        const authorsHtml = authorsData
            .filter(a => byAuthor[a.id] && byAuthor[a.id].length > 0)
            .map(author => {
                const cards = byAuthor[author.id].map(m => `
                    <div class="manuscript-card">
                        <span class="manuscript-type-badge manuscript-type-${m.type}">${m.type === 'ajami' ? 'Ajami' : 'Transcrit'}</span>
                        <h3>${m.title}</h3>
                        <div style="display:flex; gap:0.5rem; margin-top:0.75rem;">
                            <a href="${app.driveEmbedUrl(m.url)}" target="_blank" class="ctrl-btn" style="text-decoration:none; flex:1; text-align:center;">👁️ Consulter</a>
                            <a href="${app.driveDownloadUrl(m.url)}" target="_blank" download class="ctrl-btn" style="text-decoration:none; flex:1; text-align:center;">📥 Télécharger</a>
                        </div>
                    </div>
                `).join('');
                return `
                    <div class="manuscript-author-section">
                        <h2>${author.name}</h2>
                        <div class="manuscripts-grid">${cards}</div>
                    </div>
                `;
            }).join('');

        container.innerHTML = `
            <div class="gallery-header">
                <h1>Les Manuscrits</h1>
                <p>Manuscrits originaux en Ajami et recueils transcrits, classés par auteur.</p>
            </div>
            <div class="theme-pills" style="justify-content:center; margin-bottom:2rem;">
                <button class="theme-pill ${filter === 'all' ? 'active' : ''}" onclick="app.setManuscriptFilter('all')">Tous</button>
                <button class="theme-pill ${filter === 'ajami' ? 'active' : ''}" onclick="app.setManuscriptFilter('ajami')">Ajami</button>
                <button class="theme-pill ${filter === 'transcrit' ? 'active' : ''}" onclick="app.setManuscriptFilter('transcrit')">Transcrit</button>
            </div>
            ${authorsHtml || `
            <div class="empty-state">
                <h3>Aucun manuscrit</h3>
                <p>Aucun manuscrit disponible pour l'instant dans cette catégorie.</p>
            </div>
            `}
        `;
    },

    renderAbout: (container) => {
        container.innerHTML = `
            <div class="gallery-header">
                <h1>À propos</h1>
                <p>Wolofal yi — Préservation et diffusion du patrimoine littéraire Wolofal.</p>
            </div>
            <div class="about-content">
                <section class="about-section">
                    <h2>Présentation</h2>
                    <p>Wolofal yi est une archive numérique dédiée à la poésie religieuse en Wolofal (l'écriture ajami du wolof), transmise par les grandes figures du mouridisme : Sëriñ Muusaa Ka, Sëriñ Mbay Jaxate, Sëriñ Moor Kayre, Soxna Maymuuna Mbàkke Al Kubra, Seex Sàmba Jaara Mbay, et d'autres voix du patrimoine littéraire wolof.</p>
                    <p>Le site rassemble les textes de ces poèmes, leurs manuscrits originaux, ainsi que des enregistrements audio, pour permettre à chacun de lire, écouter et explorer cette littérature par auteur ou par thème.</p>
                </section>
                <section class="about-section">
                    <h2>Notre mission</h2>
                    <p>Ces textes, souvent transmis de génération en génération sous forme manuscrite, risquent de se perdre avec le temps. Notre mission est de les préserver, de les rendre accessibles gratuitement en ligne, et de faciliter leur transmission aux générations futures — dans le respect de leur langue, de leur graphie originale et de leur sens spirituel.</p>
                </section>
                <section class="about-section">
                    <h2>Contact</h2>
                    <p>Pour toute question, correction, ou pour contribuer avec un manuscrit ou un enregistrement, écrivez-nous :</p>
                    <a href="mailto:serignmbayjaxate@gmail.com" class="ctrl-btn about-contact-btn">✉️ serignmbayjaxate@gmail.com</a>
                </section>
            </div>
        `;
    },

    // Données de la chaîne YouTube (data/videos.json, regénéré par build_data.py)
    loadVideosData: async () => {
        if (!app.state.videosData) {
            const res = await fetch('/data/videos.json?v=4');
            if (!res.ok) throw new Error(res.status);
            app.state.videosData = await res.json();
        }
        return app.state.videosData;
    },

    videosEsc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),

    // Ligne défilante (carrousel) : titre + flèches + cartes sur une seule ligne
    videoRow: (titleHtml, cardsHtml, linkHtml = '') => `
        <section class="vrow">
            <div class="vrow-head">
                <h2 class="vrow-title">${titleHtml}</h2>
                <div class="vrow-ctrl">
                    ${linkHtml}
                    <button class="vrow-arrow" onclick="app.scrollRow(this, -1)" aria-label="Précédent">&#8249;</button>
                    <button class="vrow-arrow" onclick="app.scrollRow(this, 1)" aria-label="Suivant">&#8250;</button>
                </div>
            </div>
            <div class="vrow-track">${cardsHtml}</div>
        </section>`,

    scrollRow: (btn, dir) => {
        const track = btn.closest('.vrow').querySelector('.vrow-track');
        track.scrollBy({ left: dir * track.clientWidth * 0.85, behavior: 'smooth' });
    },

    videoCard: (v, big = false) => {
        const esc = app.videosEsc;
        const fmtDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
        const fmtViews = (n) => n == null ? '' : ` · ${n.toLocaleString('fr-FR')} vue${n > 1 ? 's' : ''}`;
        return `
            <div class="video-card">
                <button class="video-thumb${big ? ' video-thumb-big' : ''}" data-video="${esc(v.id)}" onclick="app.playVideo(this)" aria-label="Lire : ${esc(v.title)}"><img src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg" alt="" loading="lazy"><span class="video-play">&#9654;</span></button>
                ${big ? '' : `<span class="video-title">${esc(v.title)}</span><span class="video-meta">${fmtDate(v.published)}${fmtViews(v.views)}</span>`}
            </div>`;
    },

    // Page Vidéos : vidéo à la une, playlists et dernières vidéos de la chaîne.
    // Le lecteur (youtube-nocookie) n'est chargé qu'au clic pour ne pas déposer
    // de traceurs avant que l'on lise une vidéo.
    renderVideos: async (container) => {
        const esc = app.videosEsc;
        // Titre conservé pour les lecteurs d'écran et le référencement, mais masqué à l'écran
        const header = '<h1 class="sr-only">Vidéos</h1>';
        // Page pré-rendue : on garde sa liste statique le temps du chargement
        if (!app.state.videosData && !container.querySelector('[data-prerendered="videos"]')) container.innerHTML = header + '<p class="videos-loading">Chargement des vidéos...</p>';
        let data;
        try {
            data = await app.loadVideosData();
        } catch (e) {
            if (app.state.currentView !== 'videos') return;
            container.innerHTML = header + `<div class="empty-state"><h3>Vidéos indisponibles</h3><p>Retrouvez-les directement sur notre chaîne YouTube.</p></div>`;
            return;
        }
        if (app.state.currentView !== 'videos') return;

        // Recherche : titres de toutes les vidéos connues (dernières + playlists)
        const query = app.state.searchQuery;
        if (query) {
            const regex = app.searchRegex(query);
            const seen = new Map();
            [...data.videos, ...(data.playlists || []).flatMap(pl => pl.videos)].forEach(v => { if (!seen.has(v.id)) seen.set(v.id, v); });
            const found = [...seen.values()].filter(v => regex.test(v.title));
            container.innerHTML = header + `
                <div class="gallery-header">
                    <h2 style="font-size:2rem;">Résultats de recherche</h2>
                    <p>${found.length} vidéo${found.length > 1 ? 's' : ''} trouvée${found.length > 1 ? 's' : ''} pour "${esc(query)}"</p>
                </div>
                ${found.length ? `<div class="videos-grid">${found.map(v => app.videoCard(v)).join('')}</div>` : `
                <div class="empty-state">
                    <h3>Aucune vidéo trouvée</h3>
                    <p>Essayez un autre mot-clé, ou cherchez directement sur la chaîne YouTube.</p>
                    <button class="ctrl-btn" onclick="app.clearSearch()" style="margin-top: 1rem; font-weight: 600;">Réinitialiser la recherche</button>
                </div>`}
            `;
            return;
        }

        const fmtDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
        const fmtViews = (n) => n == null ? '' : ` · ${n.toLocaleString('fr-FR')} vue${n > 1 ? 's' : ''}`;
        const [featured, ...others] = data.videos;
        const ch = data.channel || {};
        const allPlaylists = data.playlists || [];
        const podcasts = allPlaylists.filter(pl => pl.category === 'podcast');
        const poemPlaylists = allPlaylists.filter(pl => pl.category !== 'podcast');
        // Une ligne défilante par playlist : ses vidéos sur une seule ligne
        const plRow = (pl) => app.videoRow(
            `<a href="${app.routeToPath('playlist', pl.id)}" onclick="app.navigate('playlist', '${esc(pl.id)}'); return false;">${esc(pl.title)}</a> <span class="videos-subtitle-count">${pl.count} vidéo${pl.count > 1 ? 's' : ''}</span>`,
            pl.videos.map(v => app.videoCard(v)).join(''),
            `<a class="vrow-all" href="${app.routeToPath('playlist', pl.id)}" onclick="app.navigate('playlist', '${esc(pl.id)}'); return false;">Tout voir &rarr;</a>`
        );
        const podcastsHtml = podcasts.map(plRow).join('');
        const playlistsHtml = poemPlaylists.map(plRow).join('');

        container.innerHTML = header + `
            <div class="channel-card">
                ${ch.banner ? `<div class="channel-cover" style="background-image:url('${esc(ch.banner)}')" role="img" aria-label="Bannière de la chaîne YouTube"></div>` : ''}
                <div class="channel-bar">
                    ${ch.avatar ? `<img class="channel-avatar" src="${esc(ch.avatar)}" alt="" width="72" height="72">` : ''}
                    <div class="channel-id">
                        <div class="channel-name">${esc(data.channelName)}</div>
                        <div class="channel-handle">@serignembayediakhate1075</div>
                    </div>
                    <div class="channel-stats">
                        ${ch.subscribers ? `<div><strong>${esc(ch.subscribers)}</strong><span>abonnés</span></div>` : ''}
                        ${ch.videoCount ? `<div><strong>${esc(ch.videoCount)}</strong><span>vidéos</span></div>` : ''}
                    </div>
                    <a class="channel-subscribe" href="${esc(data.channelUrl)}?sub_confirmation=1" target="_blank" rel="noopener">S'abonner</a>
                </div>
            </div>
            <div class="video-featured">
                <div class="video-featured-player">${app.videoCard(featured, true)}</div>
                <div class="video-featured-info">
                    <span class="video-badge">À LA UNE</span>
                    <h2>${esc(featured.title)}</h2>
                    <p class="video-meta">${fmtDate(featured.published)}${fmtViews(featured.views)}</p>
                </div>
            </div>
            ${app.videoRow('Dernières vidéos', others.map(v => app.videoCard(v)).join(''), `<a class="vrow-all" href="${esc(data.channelUrl)}/videos" target="_blank" rel="noopener">Tout voir sur YouTube &rarr;</a>`)}
            ${podcastsHtml ? `<h2 class="videos-subtitle">Podcasts</h2>${podcastsHtml}` : ''}
            ${playlistsHtml ? `<h2 class="videos-subtitle">Playlists de poèmes</h2>${playlistsHtml}` : ''}
        `;
    },

    // Page d'une playlist : lecteur "tout lire" + grille des vidéos (le flux RSS
    // de YouTube n'expose que les 15 plus récentes ; lien YouTube pour le reste).
    renderPlaylist: async (container, playlistId) => {
        const esc = app.videosEsc;
        if (!app.state.videosData) container.innerHTML = '<p class="videos-loading">Chargement de la playlist...</p>';
        let data = null;
        try {
            data = await app.loadVideosData();
        } catch (e) {
            data = null;
        }
        if (app.state.currentView !== 'playlist') return;
        const pl = data && (data.playlists || []).find(p => p.id === playlistId);
        if (!pl) {
            document.title = "Page introuvable | Wolofal yi";
            app.updateMeta();
            app.renderNotFound(container);
            return;
        }
        document.title = `${pl.title} - Vidéos | Wolofal yi`;
        app.updateMeta(`Playlist « ${pl.title} » : ${pl.count} vidéo${pl.count > 1 ? 's' : ''} sur la chaîne YouTube Wolofal yi.`);
        app.setStructuredData(null);
        const ytUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(pl.id)}`;
        const plQuery = app.state.searchQuery;
        const shown = plQuery ? pl.videos.filter(v => app.searchRegex(plQuery).test(v.title)) : pl.videos;
        container.innerHTML = `
            <button class="back-button" onclick="app.navigate('videos')">&larr; Retour aux vidéos</button>
            <div class="gallery-header">
                <h1>${esc(pl.title)}</h1>
                <p>${pl.count} vidéo${pl.count > 1 ? 's' : ''} · playlist de la chaîne YouTube</p>
            </div>
            <div class="video-featured-player playlist-player">
                <button class="video-thumb video-thumb-big" data-playlist="${esc(pl.id)}" onclick="app.playVideo(this)" aria-label="Tout lire : ${esc(pl.title)}" style="background-image:url('https://i.ytimg.com/vi/${esc(pl.thumb || '')}/hqdefault.jpg')"><span class="video-play">&#9654;</span><span class="playlist-count">Tout lire</span></button>
            </div>
            ${shown.length ? `<div class="videos-grid" style="margin-top:2rem;">${shown.map(v => app.videoCard(v)).join('')}</div>` : '<p style="margin-top:2rem;">Aucune vidéo de cette playlist ne correspond à votre recherche.</p>'}
            <div style="text-align:center; margin-top:2rem;">
                <a class="ctrl-btn" href="${ytUrl}" target="_blank" rel="noopener" style="text-decoration:none; font-weight:600; padding:0.8rem 1.5rem;">${pl.count > pl.videos.length ? `Voir les ${pl.count} vidéos sur YouTube` : 'Ouvrir sur YouTube'} &rarr;</a>
            </div>
        `;
    },

    // Remplace la vignette par le lecteur YouTube (vidéo seule ou playlist) au clic
    playVideo: (btn) => {
        const wrap = document.createElement('div');
        wrap.className = 'video-embed' + (btn.classList.contains('video-thumb-big') ? ' video-embed-big' : '');
        const src = btn.dataset.playlist
            ? `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(btn.dataset.playlist)}&autoplay=1&rel=0`
            : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(btn.dataset.video)}?autoplay=1&rel=0`;
        wrap.innerHTML = `<iframe src="${src}" title="Lecteur YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
        btn.replaceWith(wrap);
    },

    renderNotFound: (container) => {
        container.innerHTML = `
            <div class="gallery-header">
                <h1>Page introuvable</h1>
                <p>Ce lien ne correspond à aucune page du site.</p>
            </div>
            <div style="text-align:center; margin-top: 2rem;">
                <a href="/" class="ctrl-btn" onclick="app.navigate('home'); return false;" style="text-decoration:none; font-weight:600; padding: 0.8rem 1.5rem;">&larr; Retour à l'accueil</a>
            </div>
        `;
    },

    setManuscriptFilter: (type) => {
        app.state.manuscriptTypeFilter = type;
        app.renderManuscripts(document.getElementById('app'));
    },

    setAuthorThemeFilter: (themeId) => {
        app.state.authorThemeFilter = themeId;
        app.renderAuthor(document.getElementById('app'), app.state.currentAuthorSlug);
    },

    renderAuthor: (container, authorSlug) => {
        const author = authorsData.find(a => a.slug === authorSlug);
        if (!author) return;

        document.title = `${author.name} | Wolofal yi`;
        app.updateMeta(author.altName ? `${author.altName} — ${author.shortBio}` : author.shortBio);
        app.setStructuredData({
            '@context': 'https://schema.org',
            '@type': 'Person',
            name: author.name,
            alternateName: author.altName || undefined,
            description: author.shortBio,
            image: author.image ? `https://wolofalyi.com${app.assetUrl(author.image)}` : undefined,
            url: `https://wolofalyi.com${app.routeToPath('author', author.slug)}`
        });

        const query = app.state.searchQuery;
        const regex = query ? app.searchRegex(query) : null;
        let poems = query ? author.poems.filter(p => {
            return regex.test(p.title) ||
                (p.excerpt && regex.test(p.excerpt)) ||
                (p.content && regex.test(p.content));
        }) : [...author.poems];

        // Pastilles de filtre par thème : uniquement les thèmes présents chez cet auteur
        const themeCounts = {};
        author.poems.forEach(p => (p.themes || []).forEach(name => {
            themeCounts[name] = (themeCounts[name] || 0) + 1;
        }));
        const authorThemes = (window.themesData || []).filter(t => themeCounts[t.name]);
        const activeFilter = app.state.authorThemeFilter;
        let themePillsHtml = '';
        if (authorThemes.length > 0) {
            const pills = authorThemes.map(t => `
                <button class="theme-pill ${activeFilter === t.id ? 'active' : ''}" onclick="app.setAuthorThemeFilter('${t.id}')">
                    ${t.name} <span class="theme-pill-count">${themeCounts[t.name]}</span>
                </button>
            `).join('');
            themePillsHtml = `
                <div class="theme-pills" role="group" aria-label="Filtrer par thème">
                    <button class="theme-pill ${!activeFilter ? 'active' : ''}" onclick="app.setAuthorThemeFilter(null)">
                        Tous <span class="theme-pill-count">${author.poems.length}</span>
                    </button>
                    ${pills}
                </div>
            `;
        }

        if (activeFilter) {
            const theme = (window.themesData || []).find(t => t.id === activeFilter);
            if (theme) {
                poems = poems.filter(p => (p.themes || []).includes(theme.name));
            }
        }
        poems.sort((a, b) => a.title.localeCompare(b.title));

        const poemsHtml = poems.map(poem => {
            const snippet = query ? app.getSearchSnippet(poem.content, query) : '';
            return `
            <a class="poem-item" href="${app.routeToPath('reader', poem.id)}" onclick="app.navigate('reader', '${poem.id}'); return false;" style="display: flex; flex-direction: column; align-items: flex-start; gap: 0.25rem; padding: 1.5rem;">
                <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
                    <span class="poem-title" style="font-size: 1.3rem;">${poem.title}</span>
                    <span class="poem-meta" style="white-space: nowrap; margin-left: 1rem;">Lire &rarr;</span>
                </div>
                ${poem.excerpt ? `<span class="poem-excerpt">${poem.excerpt}</span>` : ''}
                ${snippet ? `<div class="poem-snippet" style="width: 100%;">${snippet}</div>` : ''}
            </a>
            `;
        }).join('');

        container.innerHTML = `
            <div class="author-view">
                <button class="back-button" onclick="app.navigate('home')">
                    &larr; Retour à la galerie
                </button>
                <div class="author-header">
                    <div class="author-portrait" ${author.image ? `role="img" aria-label="Portrait de ${author.name}"` : 'aria-hidden="true"'} style="${author.image ? `background-image: url('${app.assetUrl(author.image)}'); background-size: cover; background-position: top;` : ''}"></div>
                    <div class="author-info">
                        <h1>${author.name}</h1>
                        <div class="author-bio">${author.fullBio.replace(/\n/g, '<br>')}</div>
                    </div>
                </div>
                <div class="poems-list">
                    <h2>Œuvres Disponibles</h2>
                    ${themePillsHtml}
                    <div class="poems-grid">
                        ${poemsHtml || '<p>Aucun poème trouvé.</p>'}
                    </div>
                </div>
            </div>
        `;
    },

    renderReader: (container, poemId) => {
        let poem = null;
        let author = null;

        for (const a of authorsData) {
            const p = a.poems.find(p => p.id === poemId);
            if (p) {
                poem = p;
                author = a;
                break;
            }
        }

        if (!poem) return;

        const poemStructuredData = {
            '@context': 'https://schema.org',
            '@type': 'CreativeWork',
            name: poem.title,
            genre: 'Poem',
            inLanguage: 'wo',
            description: poem.excerpt,
            url: `https://wolofalyi.com${app.routeToPath('reader', poem.id)}`,
            author: {
                '@type': 'Person',
                name: author.name,
                url: `https://wolofalyi.com${app.routeToPath('author', author.slug)}`
            },
            isPartOf: {
                '@type': 'WebSite',
                name: 'Wolofal yi',
                url: 'https://wolofalyi.com/'
            }
        };

        // Le texte est chargé en async : si pas encore là, on affiche une attente
        // et loadContents() re-rendra la vue une fois le JSON arrivé.
        if (poem.content === undefined) {
            document.title = `${poem.title} - par ${author.name} | Wolofal yi`;
            app.updateMeta(app.poemDescription(poem, author));
            app.setStructuredData(poemStructuredData);
            // Page pré-rendue (voir build_data.py) : on garde son texte statique le
            // temps que le JSON arrive, au lieu de le remplacer par "Chargement…".
            if (container.querySelector(`[data-prerendered="poem"][data-poem-id="${poemId}"]`)) return;
            container.innerHTML = `
                <div class="reader-view" style="max-width: 1200px; text-align: center; padding: 4rem 1rem;">
                    <p style="opacity: 0.7;">Chargement du texte…</p>
                </div>
            `;
            return;
        }

        const { parsedContent, tocHtml } = app.parsePoemContent(poem.content, app.state.searchQuery, poem.stanzaSize || 2);

        document.title = `${poem.title} - par ${author.name} | Wolofal yi`;
        app.updateMeta(app.poemDescription(poem, author));
        app.setStructuredData(poemStructuredData);

        const manuscriptIsPdf = poem.manuscript && app.isPdfUrl(poem.manuscript);
        const manuscriptEmbedUrl = poem.manuscript ? app.driveEmbedUrl(poem.manuscript) : '';
        const manuscriptDownloadUrl = poem.manuscript ? app.driveDownloadUrl(poem.manuscript) : '';
        const manuscriptIframeSrc = poem.manuscript && poem.manuscript.includes('drive.google.com')
            ? manuscriptEmbedUrl
            : `${manuscriptEmbedUrl}#toolbar=0&navpanes=0&scrollbar=0&page=1`;

        container.innerHTML = `
            <div class="reader-view" style="max-width: 1200px;">
                <div class="reader-top-bar">
                    <button class="back-button" style="margin-bottom:0;" onclick="app.navigate('author', '${author.slug}')">
                        &larr; Retour à ${author.name}
                    </button>
                    
                    <!-- Navigateur de recherche (Ctrl+F) -->
                    <div id="searchNavigator" class="search-navigator" style="display: none; align-items: center; gap: 0.5rem;">
                        <span id="matchCounter" style="font-size: 0.9rem; color: var(--text-color); font-weight: 500;">0 / 0</span>
                        <button class="ctrl-btn nav-arrow" onclick="app.navigateHighlight(-1)" style="padding: 0.25rem 0.6rem; font-weight: bold;">&larr;</button>
                        <button class="ctrl-btn nav-arrow" onclick="app.navigateHighlight(1)" style="padding: 0.25rem 0.6rem; font-weight: bold;">&rarr;</button>
                    </div>
                    
                    <div class="controls" style="margin-bottom:0; display: flex; align-items: center; gap: 0.5rem;">
                        <button class="ctrl-btn" onclick="app.toggleZen()">🧘 Mode Zen</button>
                        <button class="ctrl-btn" onclick="app.changeFontSize(-0.1)">A-</button>
                        <span id="fontSizeIndicator" style="font-size: 0.9rem; font-weight: 600; min-width: 45px; text-align: center; color: var(--text-color);">${Math.round(app.state.fontSize * 100)}%</span>
                        <button class="ctrl-btn" onclick="app.changeFontSize(0.1)">A+</button>
                    </div>
                </div>

                <div class="archive-container">
                    <div class="archive-metadata-pane">
                        <div class="reader-header" style="margin-bottom:2rem; text-align:left;">
                            <h1 class="reader-title" style="font-size:2.5rem;">${poem.title}</h1>
                            <div class="reader-author">par ${author.name}</div>
                            <div class="reader-actions">
                                <button class="ctrl-btn fav-btn" onclick="app.toggleFav('${poem.id}', this)">♡ Ajouter aux favoris</button>
                                <button class="ctrl-btn wa-btn" onclick="app.shareOnWhatsApp('${poem.id}')">${app.waIcon} WhatsApp</button>
                                <button class="ctrl-btn" onclick="app.copyPoemLink('${poem.id}', this)">🔗 Copier le lien</button>
                            </div>
                        </div>
                        
                        <div class="archive-info" style="margin-bottom:2rem; font-size:0.95rem; color:var(--text-color); opacity:0.8; line-height:1.6;">
                            <p><strong>Source :</strong> Manuscrit numérique</p>
                            <p><strong>Langue :</strong> Wolofal (Ajami)</p>
                            <p><strong>Format :</strong> Transcription dynamique</p>
                        </div>
                        
                        ${tocHtml}

                        <details class="media-fold${(poem.audio || poem.manuscript) ? ' has-media' : ''}">
                        <summary>▶ Écouter, voir la vidéo ou le manuscrit</summary>
                        ${poem.audio ? app.renderAudio(poem.audio) : ''}

                        <div id="poem-video"></div>

                        ${poem.manuscript ? `
                        <div class="manuscript-placeholder">
                            ${manuscriptIsPdf ? `
                                    <div class="manuscript-pdf-card" style="width: 100%; border: 1px solid var(--border-color); border-radius: 12px; background: var(--card-bg); box-shadow: 0 4px 6px rgba(0,0,0,0.05); margin-top: 1rem; padding: 1rem; display: flex; flex-direction: column; gap: 0.8rem;">
                                        <h4 style="margin: 0; color: var(--text-color); font-size: 1.1rem; text-align: center;">📄 Aperçu du Manuscrit</h4>
                                        <div class="manuscript-preview" style="width: 100%; height: 350px; overflow: hidden; border-radius: 8px; border: 1px solid var(--border-color);">
                                            <iframe src="${manuscriptIframeSrc}" style="width: 100%; height: 100%; border: none;" frameborder="0"></iframe>
                                        </div>
                                        <div style="display: flex; flex-direction: column; width: 100%; gap: 0.5rem;">
                                            <a href="${manuscriptDownloadUrl}" target="_blank" download class="ctrl-btn" style="text-decoration: none; font-weight: 600; display: inline-flex; align-items: center; gap: 0.5rem; justify-content: center; width: 100%;">
                                                📥 Télécharger le PDF
                                            </a>
                                            <a href="${manuscriptEmbedUrl}" target="_blank" class="ctrl-btn" style="text-decoration: none; font-weight: 600; display: inline-flex; align-items: center; gap: 0.5rem; justify-content: center; width: 100%;">
                                                👁️ Visualiser en plein écran
                                            </a>
                                        </div>
                                    </div>
                                ` : `
                                    <div style="text-align: center; display: flex; flex-direction: column; gap: 1rem; margin-top: 1rem;">
                                        <img class="manuscript-preview" src="${app.assetUrl(poem.manuscript)}" alt="Manuscrit Original de ${poem.title}" style="width: 100%; height: auto; border-radius: 8px; border: 1px solid var(--border-color); box-shadow: 0 4px 6px rgba(0,0,0,0.1); display: block;">
                                        <a href="${app.assetUrl(poem.manuscript)}" target="_blank" download class="ctrl-btn" style="text-decoration: none; font-weight: 600; display: inline-flex; align-items: center; gap: 0.5rem; justify-content: center;">
                                            📥 Télécharger l'image du manuscrit
                                        </a>
                                    </div>
                                `}
                        </div>
                        ` : ''}
                        </details>
                    </div>
                    
                    <div class="archive-text-pane" style="scroll-behavior: smooth;">
                        <div class="poem-content" id="poemContent" lang="wo" style="font-size: ${app.state.fontSize}rem">
                            ${parsedContent}
                        </div>
                        
                        <div style="margin-top: 3rem; display: flex; justify-content: center; gap: 1rem; margin-bottom: 2rem;">
                            <button class="ctrl-btn" onclick="app.navigate('author', '${author.slug}')" style="font-weight: 600; padding: 0.8rem 1.5rem;">
                                &larr; Retour à ${author.name}
                            </button>
                            <button class="ctrl-btn" onclick="window.scrollTo({top: 0, behavior: 'smooth'})" style="font-weight: 600; padding: 0.8rem 1.5rem;">
                                &uarr; Remonter en haut
                            </button>
                        </div>

                        ${app.relatedPoemsHtml(poem, author)}
                    </div>
                </div>
            </div>
        `;

        // Favori, reprise de lecture et vidéo liée
        const favBtn = container.querySelector('.fav-btn');
        if (favBtn) app.paintFavButton(favBtn, app.getFavs().includes(poem.id));
        app.store.set('wolofal_last', { id: poem.id, t: Date.now() });
        app.fillPoemVideo(poem);
        // Médias : repliés sur téléphone (le poème doit être visible sans défiler), ouverts sur grand écran
        const mediaFold = container.querySelector('.media-fold');
        if (mediaFold) mediaFold.open = window.matchMedia('(min-width: 769px)').matches;

        const query = app.state.searchQuery;
        if (query && app.state.totalHighlights > 0) {
            setTimeout(() => {
                app.setActiveHighlight(0);
            }, 300);
        } else {
            app.updateMatchCounter();
        }
    },

    toggleZen: () => {
        app.state.isZen = !app.state.isZen;
        document.body.classList.toggle('zen-active', app.state.isZen);
    },

    changeFontSize: (delta) => {
        app.state.fontSize = Math.max(1.0, Math.min(3.0, app.state.fontSize + delta));
        const poemEl = document.getElementById('poemContent');
        if (poemEl) poemEl.style.fontSize = `${app.state.fontSize}rem`;
        const indicator = document.getElementById('fontSizeIndicator');
        if (indicator) {
            indicator.textContent = `${Math.round(app.state.fontSize * 100)}%`;
        }
    },

    switchAudioTab: (event, partId) => {
        const container = event.target.closest('.media-section');
        if (!container) return;
        
        container.querySelectorAll('.audio-tab-content').forEach(el => {
            el.style.display = 'none';
            const iframe = el.querySelector('iframe');
            if (iframe) {
                const src = iframe.src;
                iframe.src = '';
                iframe.src = src;
            }
            const audio = el.querySelector('audio');
            if (audio) {
                audio.pause();
            }
        });
        
        container.querySelectorAll('.tab-btn').forEach(btn => {
            btn.style.borderColor = 'var(--border-color)';
            btn.style.color = 'var(--text-color)';
        });
        
        const activeContent = container.querySelector(`#${partId}`);
        if (activeContent) activeContent.style.display = 'block';
        
        event.target.style.borderColor = 'var(--accent-color)';
        event.target.style.color = 'var(--accent-color)';
    },

    renderSingleAudio: (audioObj) => {
        if (!audioObj || !audioObj.url) return '';
        
        let playerHtml = '';
        if (audioObj.type === 'youtube') {
            if (audioObj.url.includes('list=')) {
                let playlistId = '';
                try {
                    playlistId = new URL(audioObj.url).searchParams.get('list');
                } catch (e) {
                    playlistId = audioObj.url.split('list=')[1].split('&')[0];
                }
                
                playerHtml = `
                    <div class="video-container">
                        <iframe src="https://www.youtube-nocookie.com/embed/videoseries?list=${playlistId}" 
                            title="YouTube playlist player" frameborder="0" 
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
                            allowfullscreen>
                        </iframe>
                    </div>
                    <div style="text-align: center; margin-top: 10px;">
                        <a href="https://www.youtube.com/playlist?list=${playlistId}" target="_blank" style="color: var(--accent-text); text-decoration: none; font-size: 0.9rem;">
                            (Si la playlist ne démarre pas, cliquez ici pour la regarder sur YouTube)
                        </a>
                    </div>`;
            } else {
                let videoId = '';
                try {
                    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
                    const match = audioObj.url.match(regExp);
                    if (match && match[2].length === 11) {
                        videoId = match[2];
                    } else {
                        if (audioObj.url.includes('v=')) {
                            videoId = new URL(audioObj.url).searchParams.get('v');
                        } else if (audioObj.url.includes('youtu.be/')) {
                            videoId = audioObj.url.split('youtu.be/')[1].split('?')[0].split('&')[0];
                        }
                    }
                } catch (e) {
                    console.error("Error parsing video URL:", e);
                }

                playerHtml = `
                    <div class="video-container">
                        <iframe src="https://www.youtube-nocookie.com/embed/${videoId}?rel=0" 
                            title="YouTube video player" frameborder="0" 
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
                            allowfullscreen>
                        </iframe>
                    </div>
                    <div style="text-align: center; margin-top: 10px;">
                        <a href="https://www.youtube.com/watch?v=${videoId}" target="_blank" style="color: var(--accent-text); text-decoration: none; font-size: 0.9rem;">
                            (Si la vidéo ne démarre pas, cliquez ici pour la regarder sur YouTube)
                        </a>
                    </div>`;
            }
        } else if (audioObj.type === 'mp3') {
            playerHtml = `
                <div class="audio-container">
                    <audio controls>
                        <source src="${audioObj.url}" type="audio/mpeg">
                        Votre navigateur ne supporte pas l'élément audio.
                    </audio>
                </div>`;
        }
        return playerHtml;
    },

    renderAudio: (audio) => {
        if (!audio) return '';

        let audioObj = audio;
        if (typeof audio === 'string') {
            const trimmed = audio.trim();
            if (!trimmed) return '';
            if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                try {
                    audioObj = JSON.parse(trimmed);
                } catch(e) {
                    audioObj = trimmed;
                }
            }
        }
        
        if (typeof audioObj === 'string') {
            const trimmed = audioObj.trim();
            if (trimmed.includes('youtube.com') || trimmed.includes('youtu.be')) {
                audioObj = { type: 'youtube', url: trimmed };
            } else {
                audioObj = { type: 'mp3', url: trimmed };
            }
        }

        if (Array.isArray(audioObj)) {
            if (audioObj.length === 0) return '';
            
            let tabsHtml = `<div class="audio-tabs" style="display: flex; gap: 0.5rem; margin-bottom: 1rem; flex-wrap: wrap;">`;
            let playersHtml = `<div class="audio-players">`;
            
            audioObj.forEach((item, index) => {
                const label = item.label || `Partie ${index + 1}`;
                const isActive = index === 0;
                
                tabsHtml += `
                    <button class="ctrl-btn tab-btn" 
                        onclick="window.app.switchAudioTab(event, 'audio-part-${index}')"
                        style="flex: 1; text-align: center; ${isActive ? 'border-color: var(--accent-color); color: var(--accent-text);' : ''}">
                        ${label}
                    </button>
                `;
                
                playersHtml += `
                    <div id="audio-part-${index}" class="audio-tab-content" style="display: ${isActive ? 'block' : 'none'};">
                        ${window.app.renderSingleAudio(item)}
                    </div>
                `;
            });
            
            tabsHtml += `</div>`;
            playersHtml += `</div>`;
            
            return `<div class="media-section">${tabsHtml}${playersHtml}</div>`;
        }

        return `<div class="media-section">${window.app.renderSingleAudio(audioObj)}</div>`;
    },

    getInitials: (name) => {
        return name.split(' ').map(n => n[0]).join('').substring(0, 2);
    },

    getSearchSnippet: (content, query) => {
        if (!content || !query) return '';

        const match = app.searchRegex(query).exec(content);
        if (!match) return '';
        const index = match.index;

        // Extract surrounding context (50 characters before/after)
        const start = Math.max(0, index - 50);
        const end = Math.min(content.length, index + match[0].length + 50);
        let snippet = content.substring(start, end);

        // Replace newlines with / for a clean single-line display
        snippet = snippet.replace(/\n+/g, ' / ');

        if (start > 0) snippet = '...' + snippet;
        if (end < content.length) snippet = snippet + '...';

        // Highlight matching text (accent- and case-insensitive)
        return snippet.replace(app.searchRegex(query, 'gi'), m => `<mark style="background-color: rgba(212, 175, 55, 0.3); color: inherit; padding: 0.1rem 0.2rem; border-radius: 4px; font-weight: bold;">${m}</mark>`);
    },

    parsePoemContent: (content, query, stanzaSize = 2) => {
        let parsedContent = '';
        let tocItems = '';
        let chapterCount = 0;
        let highlightCount = 0;
        const lines = content.split('\n');
        let currentStanzaLines = [];

        // Un paragraphe (lignes non vides consécutives) n'est redécoupé par StanzaSize
        // que si ça tombe juste (multiple exact) : sinon on le garde entier, pour ne
        // pas casser une strophe irrégulière déjà délimitée par des lignes vides.
        // Pas de bouton de partage sur chaque strophe (trop charge) : le partage se fait au niveau du poème
        const shareBtn = '';
        function flushStanza() {
            if (currentStanzaLines.length === 0) return;
            if (stanzaSize > 0 && currentStanzaLines.length % stanzaSize === 0) {
                for (let i = 0; i < currentStanzaLines.length; i += stanzaSize) {
                    const chunk = currentStanzaLines.slice(i, i + stanzaSize);
                    parsedContent += `<div class="poem-stanza">${chunk.join('<br>')}${shareBtn}</div>`;
                }
            } else {
                parsedContent += `<div class="poem-stanza">${currentStanzaLines.join('<br>')}${shareBtn}</div>`;
            }
            currentStanzaLines = [];
        }

        for (let line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('## ')) {
                flushStanza();
                chapterCount++;
                const title = trimmed.substring(3).trim();
                const id = `chap-${chapterCount}`;
                tocItems += `<li style="margin-bottom:8px;"><a href="#${id}" style="color:var(--accent-color); text-decoration:none;">${title}</a></li>`;
                parsedContent += `<h2 id="${id}" style="margin-top: 2rem; margin-bottom: 1rem; font-size: inherit; font-weight: inherit; font-family: inherit; color: var(--accent-text); border-bottom: 1px solid var(--border-color); padding-bottom: 0.5rem;">${title}</h2>`;
            } else if (trimmed === '') {
                flushStanza();
            } else {
                let highlightedLine = line;
                if (query) {
                    const regex = app.searchRegex(query, 'gi');
                    highlightedLine = line.replace(regex, (match) => {
                        const idx = highlightCount++;
                        return `<mark class="dynamic-highlight" data-index="${idx}" style="background-color: rgba(212, 175, 55, 0.35); padding: 0.1rem 0.2rem; border-radius: 4px; font-weight: bold;">${match}</mark>`;
                    });
                }
                currentStanzaLines.push(highlightedLine);
            }
        }
        flushStanza();
        
        let tocHtml = '';
        if (chapterCount > 0) {
            const isOpen = window.innerWidth > 768 ? 'open' : '';
            tocHtml = `
            <details class="poem-toc" ${isOpen}>
                <summary>
                    <h3 style="margin: 0; font-family: 'Cinzel', serif; font-size: 1.2rem; color: var(--primary-color);">Sommaire</h3>
                    <span class="toc-arrow" style="font-size: 0.9rem; transition: transform 0.3s; color: var(--text-color); opacity: 0.8;">▼</span>
                </summary>
                <ul style="list-style:none; padding-left:0; margin-top:15px;">
                    ${tocItems}
                </ul>
            </details>
            `;
        }

        if (query) {
            app.state.totalHighlights = highlightCount;
        } else {
            app.state.totalHighlights = 0;
        }

        return { parsedContent, tocHtml };
    }
};

window.app = app;
document.addEventListener('DOMContentLoaded', app.init);
