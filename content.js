// Correcteur Gemini Nano — content script.
// Pas d'UI injectée dans les champs : les actions arrivent du menu contextuel (background.js).
(() => {
  // Peut être réinjecté via chrome.scripting. Un script orphelin (extension mise à jour) ne compte pas.
  if (window.__geminiCorrecteurLoaded && window.__geminiCorrecteurRuntime?.()) return;
  window.__geminiCorrecteurLoaded = true;
  window.__geminiCorrecteurRuntime = () => { try { return !!chrome.runtime?.id; } catch (e) { return false; } };

  const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', '']);

  // Par élément : { original, corrected, displayed (texte relu après écriture), showing: 'original' | 'corrected' }
  const history = new WeakMap();
  const busy = new WeakSet();
  let lastContextTarget = null;
  let sawContextMenu = false;

  // On mémorise le champ sur lequel le clic droit a eu lieu (phase de capture : avant les handlers de la page).
  document.addEventListener('contextmenu', (e) => {
    sawContextMenu = true;
    lastContextTarget = resolveEditable(e.composedPath()[0] || e.target);
    sendMenuState(lastContextTarget);
  }, true);

  // L'entrée « avant / après » n'apparaît que sur un champ déjà corrigé. L'état est envoyé dès le
  // mousedown du clic droit pour que le menu soit à jour avant de s'ouvrir, puis confirmé au contextmenu.
  document.addEventListener('mousedown', (e) => {
    if (e.button === 2) sendMenuState(resolveEditable(e.composedPath()[0] || e.target));
  }, true);

  // null : rien à comparer ; sinon la version actuellement affichée.
  function toggleState(el) {
    const entry = el && history.get(el);
    if (!entry || busy.has(el)) return null;
    return getElementText(el) === entry.displayed ? entry.showing : null;
  }

  function sendMenuState(el) {
    try {
      chrome.runtime.sendMessage({ type: 'gemini-menu-state', toggle: toggleState(el) }).catch(() => {});
    } catch (e) {
      // Script orphelin après une mise à jour de l'extension : rien à faire.
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'gemini-action') return;
    // Repli sur le focus uniquement si le script a été injecté après le clic droit.
    const el = sawContextMenu ? lastContextTarget : resolveEditable(deepActiveElement());
    sawContextMenu = false; // cible consommée : jamais réutilisée pour un clic droit suivant non capté
    lastContextTarget = null;
    if (!el) {
      toast('Ce type de champ n\'est pas pris en charge (mot de passe, e-mail, lecture seule…).', 'info');
      return;
    }
    run(msg.action, el);
  });

  // Raccourci Alt+G (Maj tolérée) : corrige le champ qui a le focus. Ctrl+Z natif annule la correction.
  // Écoutés ici plutôt que via chrome.commands : rien à attribuer côté Chrome, actifs dès l'installation.
  const KEY_ACTIONS = { g: 'correct' };
  window.addEventListener('keydown', (e) => {
    // ctrlKey exclu : AltGr (Windows) = Ctrl+Alt, réservé à la saisie de caractères.
    if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    // e.key suit la disposition (AZERTY…) ; e.code en repli quand Option (macOS) produit un autre caractère.
    const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase()
      : (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : '');
    const action = KEY_ACTIONS[letter];
    if (!action) return;
    const el = resolveEditable(deepActiveElement());
    if (!el) return; // hors d'un champ éditable : la touche reste à la page
    e.preventDefault();
    e.stopImmediatePropagation();
    run(action, el);
  }, true);

  function run(action, el) {
    if (action === 'correct') correct(el);
    else if (action === 'toggle') toggle(el);
  }

  // ---------- Résolution du champ ----------

  function deepActiveElement() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  function resolveEditable(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) node = node?.parentElement;
    if (!node) return null;

    if (node.tagName === 'TEXTAREA') return node.readOnly || node.disabled ? null : node;
    if (node.tagName === 'INPUT') {
      // Jamais les mots de passe ni les champs non textuels.
      const type = (node.getAttribute('type') || '').toLowerCase();
      if (!TEXT_INPUT_TYPES.has(type) || node.readOnly || node.disabled) return null;
      return node;
    }
    if (!node.isContentEditable) return null;

    // Remonter jusqu'à l'hôte d'édition (racine contenteditable).
    let host = node;
    while (host.parentElement && host.parentElement.isContentEditable) host = host.parentElement;
    return host;
  }

  const isFormField = (el) => el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';

  // ---------- Lecture / écriture ----------

  function getElementText(el) {
    return isFormField(el) ? el.value : getTextFromContentEditable(el);
  }

  function getTextFromContentEditable(el) {
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      if (node.getAttribute('contenteditable') === 'false') return '';
      if (node.tagName === 'BR') return '\n';

      const display = window.getComputedStyle(node).display;
      const isBlock = display === 'block' || node.tagName === 'DIV' || node.tagName === 'P';

      let text = '';
      for (const child of node.childNodes) text += walk(child);
      if (isBlock && text && !text.endsWith('\n')) text += '\n';
      return text;
    }
    return walk(el).trim();
  }

  // execCommand('insertText') : conserve l'historique Ctrl+Z et notifie les frameworks (React, Vue…).
  // Renvoie false si le champ n'a pas pu prendre le focus : on n'écrit jamais ailleurs que dans el.
  function setElementText(el, text) {
    if (!el.isConnected) return false;
    el.focus();
    const active = deepActiveElement();
    if (active !== el && !(active && el.contains(active))) return false;
    let inserted = false;
    try {
      if (isFormField(el)) {
        el.select();
      } else {
        const range = document.createRange();
        range.selectNodeContents(el);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      inserted = document.execCommand('insertText', false, text);
    } catch (e) {
      console.warn('Correcteur Gemini Nano : insertText indisponible, repli.', e);
    }
    if (inserted) return true;

    if (isFormField(el)) {
      // Setter natif : sinon React ignore la nouvelle valeur.
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
    } else {
      el.innerText = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  // L'utilisateur est-il passé dans un autre champ pendant la correction ?
  function userMovedElsewhere(el, activeAtStart) {
    const active = deepActiveElement();
    return !!(active && active !== activeAtStart && active !== el && !el.contains(active) && resolveEditable(active));
  }

  // ---------- IA ----------

  function getModelFactory() {
    return window.ai?.languageModel || navigator.ai?.languageModel ||
      (typeof LanguageModel !== 'undefined' ? LanguageModel : null);
  }

  async function getGeminiResponse(text) {
    const modelFactory = getModelFactory();
    if (!modelFactory) throw new Error('unavailable');

    if (typeof modelFactory.availability === 'function') {
      const availability = await modelFactory.availability();
      if (availability === 'unavailable') throw new Error('unavailable');
      if (availability === 'downloadable' || availability === 'downloading') {
        toast('Téléchargement de Gemini Nano en cours, la première correction peut être longue…', 'loading', 0);
      }
    }

    const SYSTEM = "Tu es un correcteur d'orthographe, de grammaire et de typographie. Ta mission est de corriger le texte fourni en veillant impérativement à ajouter une majuscule en début de phrase et la ponctuation finale nécessaire (comme un point) si elle est manquante. Tu dois renvoyer UNIQUEMENT le texte corrigé, sur une seule ligne. Aucun saut de ligne, aucun commentaire, aucun préambule, aucun gras.";
    // Session de base, puis un clone vierge par ligne : pas de contexte qui s'accumule ni ne déborde entre lignes.
    const session = await modelFactory.create({ initialPrompts: [{ role: 'system', content: SYSTEM }] });

    try {
      const correctedLines = [];
      for (const line of text.split('\n')) {
        if (line.trim() === '') {
          correctedLines.push(line); // lignes vides conservées telles quelles
          continue;
        }
        const prompt = `Corrige l'orthographe, la grammaire et la typographie de ce texte, et renvoie uniquement la correction sur une seule ligne : "${line}"`;
        const lineSession = typeof session.clone === 'function' ? await session.clone() : session;
        let result;
        try {
          result = await lineSession.prompt(prompt);
        } finally {
          if (lineSession !== session) lineSession.destroy?.();
        }
        correctedLines.push(result.trim()
          .replace(/^\*\*.*?\*\*\s*/i, '')
          .replace(/^Voici la version corrigée\s*:\s*/i, '')
          .replace(/^Version corrigée\s*:\s*/i, '')
          .replace(/^"(.*)"$/, '$1')
          .replace(/\r?\n/g, ' ')
          .trim());
      }
      return correctedLines.join('\n');
    } finally {
      session.destroy?.();
    }
  }

  function countMistakes(original, corrected) {
    const a = original.trim().split(/\s+/);
    const b = corrected.trim().split(/\s+/);
    let mistakes = 0;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) mistakes++;
    }
    return mistakes;
  }

  // ---------- Actions ----------

  async function correct(el) {
    if (busy.has(el)) {
      toast('Correction déjà en cours…', 'loading');
      return;
    }
    const text = getElementText(el);
    if (!text.trim()) {
      toast('Le champ est vide, rien à corriger.', 'info');
      return;
    }

    busy.add(el);
    const activeAtStart = deepActiveElement();
    toast('Correction en cours…', 'loading', 0);
    try {
      const corrected = await getGeminiResponse(text);

      // L'utilisateur a pu continuer à taper pendant la correction : on n'écrase pas sa saisie.
      if (getElementText(el) !== text) {
        toast('Texte modifié pendant la correction : rien n\'a été remplacé. Relancez la correction.', 'error');
        return;
      }
      if (!corrected || corrected === text) {
        toast('Aucune faute trouvée.', 'success');
        return;
      }
      if (userMovedElsewhere(el, activeAtStart)) {
        toast('Vous écrivez dans un autre champ : correction non appliquée. Relancez-la sur le champ voulu.', 'error');
        return;
      }
      if (!setElementText(el, corrected)) {
        toast('Le champ n\'est plus accessible : correction non appliquée.', 'error');
        return;
      }
      const displayed = getElementText(el);
      history.set(el, { original: text, corrected: displayed, displayed, showing: 'corrected' });
      const n = countMistakes(text, corrected);
      toast(`${n} faute${n > 1 ? 's' : ''} corrigée${n > 1 ? 's' : ''} · clic droit → « Revenir au texte d'origine » pour annuler`, 'success');
    } catch (err) {
      if (err && err.message === 'unavailable') {
        toast('Gemini Nano n\'est pas disponible dans ce navigateur. Voir la configuration dans le README.', 'error', 6000);
      } else if (err && err.name === 'NotAllowedError') {
        toast('Gemini Nano est bloqué dans ce cadre (iframe tierce ou geste utilisateur requis).', 'error', 6000);
      } else {
        console.error('Correcteur Gemini Nano : erreur lors de la correction', err);
        toast('La correction a échoué. Réessayez dans un instant.', 'error');
      }
    } finally {
      busy.delete(el);
    }
  }

  function toggle(el) {
    const entry = history.get(el);
    if (!entry) {
      toast('Aucune correction à annuler sur ce champ.', 'info');
      return;
    }
    if (busy.has(el)) {
      toast('Correction en cours, patientez…', 'loading');
      return;
    }

    if (getElementText(el) !== entry.displayed) {
      // Texte retouché (ou champ réutilisé, ex. chat vidé après envoi) : basculer écraserait la saisie.
      history.delete(el);
      toast('Le texte a été modifié depuis la correction : retour arrière indisponible (Ctrl+Z reste possible).', 'info', 5000);
      return;
    }

    if (entry.showing === 'corrected') {
      if (!setElementText(el, entry.original)) return toast('Le champ n\'est plus accessible.', 'error');
      entry.showing = 'original';
      toast('Texte d\'origine affiché.', 'info');
    } else {
      if (!setElementText(el, entry.corrected)) return toast('Le champ n\'est plus accessible.', 'error');
      entry.showing = 'corrected';
      toast('Version corrigée affichée.', 'success');
    }
    entry.displayed = getElementText(el); // relu : l'éditeur peut normaliser le texte inséré
  }

  // ---------- Toast (Shadow DOM : immunisé contre le CSS de la page) ----------

  let toastHost = null;
  let toastTimer = null;

  function toast(message, kind = 'info', duration = 3500) {
    if (!toastHost || !toastHost.isConnected) {
      toastHost = document.createElement('gemini-correcteur-toast');
      const root = toastHost.attachShadow({ mode: 'closed' });
      root.innerHTML = `
        <style>
          :host { all: initial; }
          .t {
            position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
            max-width: min(420px, calc(100vw - 32px));
            display: flex; align-items: center; gap: 10px;
            padding: 10px 14px; border-radius: 10px;
            font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
            color: #1f2937; background: #fff;
            border: 1px solid #e5e7eb; border-left: 4px solid var(--accent);
            box-shadow: 0 8px 24px rgba(0,0,0,.14);
            opacity: 0; transform: translateY(8px);
            transition: opacity .18s ease, transform .18s ease;
            pointer-events: none;
          }
          .t.show { opacity: 1; transform: none; }
          .t[data-kind="info"]    { --accent: #4285f4; }
          .t[data-kind="loading"] { --accent: #4285f4; }
          .t[data-kind="success"] { --accent: #10b981; }
          .t[data-kind="error"]   { --accent: #ef4444; }
          .spin {
            display: none; flex: none; width: 14px; height: 14px; border-radius: 50%;
            border: 2px solid #c7d7fb; border-top-color: #4285f4;
            animation: r .8s linear infinite;
          }
          .t[data-kind="loading"] .spin { display: block; }
          @keyframes r { to { transform: rotate(360deg); } }
          @media (prefers-color-scheme: dark) {
            .t { color: #f3f4f6; background: #1f2937; border-color: #374151; }
          }
          @media (prefers-reduced-motion: reduce) {
            .t { transition: none; }
            .spin { animation-duration: 2.4s; }
          }
        </style>
        <div class="t" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span><span class="m"></span></div>`;
      toastHost._box = root.querySelector('.t');
      toastHost._msg = root.querySelector('.m');
      document.documentElement.appendChild(toastHost);
    }

    const box = toastHost._box;
    toastHost._msg.textContent = message;
    box.dataset.kind = kind;
    requestAnimationFrame(() => box.classList.add('show'));

    clearTimeout(toastTimer);
    if (duration > 0) toastTimer = setTimeout(() => box.classList.remove('show'), duration);
  }
})();
