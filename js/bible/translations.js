
/* =========================================================
   DAILY WORD — BIBLE TRANSLATIONS MODULE
   File: js/bible/translations.js
   ========================================================= */

import {
  BIBLE_TRANSLATIONS,
  DEFAULT_BIBLE_TRANSLATION
} from '../config.js';


/* =========================================================
   AVAILABLE BIBLE TRANSLATIONS
   Translation IDs are maintained in config.js.
   ========================================================= */

export {
  BIBLE_TRANSLATIONS,
  DEFAULT_BIBLE_TRANSLATION
};


/* =========================================================
   GET A TRANSLATION
   ========================================================= */

export function getBibleTranslation(key) {

  return BIBLE_TRANSLATIONS[key] || null;

}


/* =========================================================
   GET THE DEFAULT TRANSLATION
   ========================================================= */

export function getDefaultBibleTranslation() {

  return DEFAULT_BIBLE_TRANSLATION;

}


/* =========================================================
   CHECK WHETHER A TRANSLATION EXISTS
   ========================================================= */

export function isSupportedTranslation(key) {

  return Object.prototype.hasOwnProperty.call(
    BIBLE_TRANSLATIONS,
    key
  );

}


/* =========================================================
   GET ALL AVAILABLE TRANSLATION KEYS
   ========================================================= */

export function getTranslationKeys() {

  return Object.keys(BIBLE_TRANSLATIONS);

}
