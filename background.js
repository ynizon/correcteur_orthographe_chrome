// Menu contextuel "Correcteur" sur tous les champs éditables (textarea, input texte, contenteditable).

const MENU_CORRECT = 'gemini-correct';
const MENU_TOGGLE = 'gemini-toggle';
// Pas de menu là où une extension ne peut pas agir (chrome://, Web Store, lecteur PDF…).
const DOCUMENT_URL_PATTERNS = ['http://*/*', 'https://*/*', 'file:///*'];

// « & » devant une lettre = mnémonique : la touche active l'entrée quand le menu est ouvert.
const CORRECT_TITLE = 'Corri&ger avec Gemini Nano';
const TOGGLE_TITLES = {
  corrected: '&Revenir au texte d\'origine',
  original: '&Rétablir la correction'
};

// Raccourci géré par content.js (keydown) ; rappelés dans les titres, Chrome n'affichant pas d'accélérateur.
const CORRECT_SHORTCUT = 'Alt+G';
const withShortcut = (title, shortcut) => `${title}   (${shortcut})`;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_CORRECT,
      title: withShortcut(CORRECT_TITLE, CORRECT_SHORTCUT),
      contexts: ['editable'],
      documentUrlPatterns: DOCUMENT_URL_PATTERNS
    });
    chrome.contextMenus.create({
      id: MENU_TOGGLE,
      title: TOGGLE_TITLES.corrected,
      visible: false, // affichée seulement sur un champ déjà corrigé (voir gemini-menu-state)
      contexts: ['editable'],
      documentUrlPatterns: DOCUMENT_URL_PATTERNS
    });
  });
});

// État envoyé par le content script au clic droit : null (rien à annuler), 'corrected' ou 'original'.
// Traitement synchrone : le menu est sur le point de s'ouvrir.
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== 'gemini-menu-state') return;
  const title = TOGGLE_TITLES[msg.toggle];
  chrome.contextMenus.update(
    MENU_TOGGLE,
    title ? { visible: true, title } : { visible: false },
    () => void chrome.runtime.lastError // menu pas encore créé : sans conséquence
  );
});

const ACTIONS = {
  [MENU_CORRECT]: 'correct',
  [MENU_TOGGLE]: 'toggle'
};

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const action = ACTIONS[info.menuItemId];
  if (!action || !tab || tab.id === undefined) return;

  // Le menu cible la frame du clic droit.
  const frameId = info.frameId ?? 0;
  const message = { type: 'gemini-action', action };
  try {
    await chrome.tabs.sendMessage(tab.id, message, { frameId });
  } catch (e) {
    // Page ouverte avant l'installation / la mise à jour de l'extension : le content script
    // n'y est pas encore. Le clic sur le menu accorde activeTab, on l'injecte puis on réessaie.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId] }, files: ['content.js'] });
      await chrome.tabs.sendMessage(tab.id, message, { frameId });
    } catch (err) {
      console.warn('Correcteur Gemini Nano : impossible d\'agir sur cette page.', err);
    }
  }
});
