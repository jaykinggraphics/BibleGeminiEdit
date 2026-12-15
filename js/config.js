
/* =========================================================
   DAILY WORD — APPLICATION CONFIGURATION
   File: js/config.js
   ========================================================= */

export const SUPABASE_URL =
  'https://rziqsnbvitjjhxqofvrb.supabase.co';

export const SUPABASE_KEY =
  'sb_publishable_dqL3EKKl3zZdfqhpoBHqwA_WjJntbih';


/* =========================================================
   BIBLE TRANSLATIONS
   These IDs are taken from the existing application.
   ========================================================= */

export const BIBLE_TRANSLATIONS = {
  KJV: {
    name: 'King James Authorised Version',
    id: 'de4e12af7f28f599-02'
  },

  NKJV: {
    name: 'New King James Version',
    id: '63097d2a0a2f7db3-01'
  },

  NIV: {
    name: 'New International Version',
    id: '78a9f6124f344018-01'
  },

  CEV: {
    name: 'Contemporary English Version',
    id: '555fef9a6cb31151-01'
  },

  WEB: {
    name: 'World English Bible',
    id: '9879dbb7cfe39e4d-04'
  },

  YORUBA: {
    name: 'Yoruba Bible',
    id: 'b8d1feac6e94bd74-01'
  },

  IGBO: {
    name: 'Igbo Bible',
    id: 'a36fc06b086699f1-02'
  },

  HAUSA: {
    name: 'Hausa Bible',
    id: '0ab0c764d56a715d-02'
  }
};


/* =========================================================
   DEFAULT BIBLE SETTINGS
   Preserve the existing application's default translation.
   ========================================================= */

export const DEFAULT_BIBLE_TRANSLATION = 'NKJV';
