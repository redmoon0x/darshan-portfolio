/* ============================================================
   CONFIG  —  the only file you ever need to edit
   ============================================================

   ┌──────────────────────────────────────────────────────────┐
   │  GET A KEY  (5 minutes, once — then never touch it again) │
   └──────────────────────────────────────────────────────────┘
   1. Open  https://console.cloud.google.com
   2. Top bar -> "Select a project" -> "New Project" -> Create
   3. Left menu -> "APIs & Services" -> "Library"
   4. Search "Google Drive API" -> Open it -> "Enable"
   5. "APIs & Services" -> "Credentials" -> "Create credentials"
      -> "API key"  ->  Copy it
      (then restrict it: Application restrictions -> Websites,
       add your domain; API restrictions -> Google Drive API)
   6. Put it in .env as  DRIVE_API_KEY=...  then run
        npm run build:env
      (that generates assets/js/env.js, which this file reads below)

   After that: anything Darshan drops into the Drive folder
   appears on the site automatically. No pasting, no console.
   ============================================================ */

const CONFIG = {

  /* ---- 1. key comes from .env via `npm run build:env` ---- */
  DRIVE_API_KEY: (window.ENV && window.ENV.DRIVE_API_KEY) || '',

  /* ---- 2. the folder that holds his work (already filled) ---- */
  DRIVE_FOLDER_ID: '1EDVRvsyDoh80acMNxP02lHNB1Wr-sfGx',

  /* ---- 3. optional: pin the cover image.
         Exact filename in Drive. Leave empty to use the newest
         landscape still automatically. ---- */
  COVER_FILE: '',

  /* ---- 4. the film that leads the Work section.
         A filename matching this pattern wins; otherwise the
         longest landscape video is used. ---- */
  FEATURED_MATCH: /showreel|reel\s*2026|demo\s*reel/i,

  /* ---- 5a. group a run of shots of the same subject into one series
         card in the stills grid. Stills whose kind is listed here and
         whose title shares a stem (e.g. "NKA 5077", "NKA 5086") show as a
         single frame with a ×N badge; the other frames stay reachable in
         the lightbox. Leave empty to show every still on its own. ---- */
  SERIES_KINDS: ['Product'],

  /* ---- 5. optional display names.
         Key is the exact filename in Drive. These only change how
         a file is labelled on the site; nothing is moved or renamed.
         rotate: -90 or 90 turns a thumbnail that Drive serves sideways
         (the video itself always plays the right way up). ---- */
  LABELS: {
    'Sequence 02.mp4': { title: 'Kunjarugiri', kind: 'Aerial' },
    'final01.mp4': { title: 'Final 01', kind: 'Street' },
    'shri_bhramii_1.mp4': { title: 'Shri Bhramii', kind: 'Commercial', rotate: -90 },

    'NKA_5077.JPG': { title: 'NKA 5077', kind: 'Product' },
    'NKA_5086.JPG': { title: 'NKA 5086', kind: 'Product' },
    'NKA_5085.JPG': { title: 'NKA 5085', kind: 'Product' },
    'NKA_5084.JPG': { title: 'NKA 5084', kind: 'Product' },

    'DJI_20260909180258_0137_D.jpg': { title: 'DJI 0137', kind: 'Aerial' },
    'ChatGPT Image Sep 9, 2026, 07_38_37 PM.png': { title: 'Aerial 01', kind: 'Aerial' },
    'ChatGPT Image Sep 9, 2026, 07_36_02 PM.png': { title: 'Aerial 02', kind: 'Aerial' },
    'ChatGPT Image Sep 9, 2026, 07_34_38 PM.png': { title: 'Aerial 03', kind: 'Aerial' },
    'ChatGPT Image Sep 9, 2026, 07_39_43 PM.png': { title: 'Aerial 04', kind: 'Aerial' },
    'ChatGPT Image Sep 9, 2026, 07_36_56 PM.png': { title: 'Street', kind: 'Street' }
  },

  /* ---- 6. how often to re-check Drive (minutes) ---- */
  REFRESH_MINUTES: 15,

  /* ---- 7. CONTACT — fill these in.
         A channel with an empty value is not shown on the site at all,
         so nothing half-finished can ever reach a visitor. ---- */

  EMAIL: '',

  /* number only, country code first, no +, spaces or dashes: 919876543210 */
  WHATSAPP: '',
  PHONE: '',

  /* just the handle, no @: darshankumar */
  INSTAGRAM: '',

  AVAILABILITY: 'Available for work — 2026'
};
