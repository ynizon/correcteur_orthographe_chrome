# 🔍 Correcteur Gemini Nano

[![Version](https://img.shields.io/badge/version-2.0-blue.svg)](https://www.gameandme.fr)
[![Manifest](https://img.shields.io/badge/manifest-v3-green.svg)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![AI](https://img.shields.io/badge/AI-Gemini_Nano-orange.svg)](https://developer.chrome.com/docs/ai/built-in-ai)

**Correcteur Gemini Nano** est une extension de navigateur moderne qui intègre l'intelligence artificielle directement dans vos champs de saisie. Elle utilise **Gemini Nano**, le modèle de langage ultra-léger de Google, s'exécutant localement dans votre navigateur pour une correction orthographique et grammaticale instantanée et privée.

<img src="screenshot.png">
---

## ✨ Points Forts

- 🔒 **Confidentialité Totale** : Aucune donnée ne quitte votre ordinateur. La correction est effectuée localement via l'API `window.ai`.
- 🚀 **Performance Native** : Latence quasi nulle grâce à l'exécution on-device.
- 🔄 **Comparateur Intelligent** : Basculez entre la version originale et corrigée d'un clic pour garder le contrôle.
- 📊 **Feedback Visuel** : Affichage précis du nombre de fautes corrigées directement sous le champ de saisie.
- 🖱️ **Clic droit, partout** : Corrigez n'importe quel champ (`textarea`, champ texte, éditeur riche `contenteditable` comme Gmail) depuis le menu contextuel, sur tous les sites, sans bouton qui gêne la saisie.
- ↩️ **Ctrl+Z natif** : Le texte est remplacé via l'édition native du navigateur, compatible React/Vue et annulable.

---

## 🛠️ Configuration Requise (API Expérimentale)

Cette extension utilise les fonctionnalités de l'IA intégrée ("Built-in AI") de Google Chrome.

### Activation de Gemini Nano :
1.  **Flags Chrome** :
    *   `chrome://flags/#optimization-guide-on-device-model` → **Enabled BypassPrefRequirement**
    *   `chrome://flags/#prompt-api-for-gemini-nano` → **Enabled**
2.  **Mise à jour du modèle** :
    *   Allez sur `chrome://components/`
    *   Cherchez **Optimization Guide On Device Model**
    *   Cliquez sur **Check for update** (attendez la fin du téléchargement, ~1.5 Go).
3.  **Redémarrage** : Relancez complètement votre navigateur.

---

## 📦 Installation

1.  Téléchargez ou clonez ce dépôt.
2.  Rendez-vous sur `chrome://extensions/`.
3.  Activez le **Mode développeur**.
4.  Cliquez sur **Charger l'extension dépaquetée** et sélectionnez le dossier du projet.

---

## 🖥️ Utilisation

Faites un **clic droit** dans un champ de texte :

1.  **Corriger avec Gemini Nano** : lance l'analyse IA et remplace le texte du champ.
2.  **Revenir au texte d'origine** / **Rétablir la correction** : apparaît uniquement sur un champ déjà corrigé, pour comparer les deux versions. L'entrée disparaît si vous retouchez le texte entre-temps (Ctrl+Z reste disponible).

**Raccourci clavier** : `Alt+G`, le curseur dans le champ, lance directement la correction. `Ctrl+Z` l'annule.

Le raccourci fonctionne dans tout champ de texte, y compris dans les iframes.

Une notification en bas à droite indique la progression puis le nombre de fautes corrigées. Si vous continuez à taper pendant la correction, votre saisie n'est pas écrasée.

Les champs mot de passe et en lecture seule sont ignorés.

---

## ⚙️ Détails Techniques

- **Moteur** : Gemini Nano via `navigator.ai.languageModel`.
- **Système de Prompt** : Utilise un `systemPrompt` strict pour garantir que seule la correction est renvoyée, sans bavardage de l'IA.
- **UI** : Menu contextuel natif (`contexts: ["editable"]`), notification isolée en Shadow DOM (aucun conflit avec le CSS des sites).
- **Iframes** : Content script injecté dans toutes les frames ; l'action cible la frame où le clic droit a eu lieu.

---

## 📄 Licence

Ce projet est sous licence MIT.

---

**Développé par [Yohann Nizon](https://www.gameandme.fr)**
