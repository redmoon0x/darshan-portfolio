(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const API = 'https://www.googleapis.com/drive/v3/files';
  const CACHE_KEY = 'dk.portfolio.v9';

  const FIELDS = {
    room: { field: '#0B0B0A' },
    programme: { field: '#EFEBE3' }
  };

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));

  const previewUrl = id => `https://drive.google.com/file/d/${id}/preview`;
  const thumbnailUrl = (id, width = 1600) => `https://drive.google.com/thumbnail?id=${id}&sz=w${width}`;
  const srcSetFor = (id, widths) => widths.map(width => `${thumbnailUrl(id, width)} ${width}w`).join(', ');
  const pad = value => String(value).padStart(2, '0');
  const plural = (count, one, many) => count === 1 ? one : many;

  const categories = [
    [/reel|short|vertical|tiktok/i, 'Reel'],
    [/interview|podcast|talk|conversation/i, 'Interview'],
    [/event|wedding|festival|aftermovie|memoir/i, 'Event'],
    [/drone|aerial|air|sky|fpv|fly|flight|orbit|dji/i, 'Aerial'],
    [/ad|commercial|brand|product|teaser|promo/i, 'Commercial'],
    [/doc|feature|film|story|long|ep\d/i, 'Long-form']
  ];

  const kindFromFilename = filename => (categories.find(([pattern]) => pattern.test(filename)) || [, 'Edit'])[1];

  const cleanTitle = filename => {
    const base = filename
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/\s*[—–|]\s*/g, ' · ')
      .replace(/\s*[-_]\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (/^ChatGPT Image /i.test(base)) {
      const match = base.match(/([A-Z][a-z]{2}) (\d{1,2}), (\d{4}), (\d{2}) (\d{2}) (\d{2}) (AM|PM)/);
      if (match) {
        const months = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
        let hour = Number(match[4]);
        if (match[7] === 'PM' && hour < 12) hour += 12;
        if (match[7] === 'AM' && hour === 12) hour = 0;
        return `${match[2].padStart(2, '0')}.${months[match[1]] || '01'}.${match[3].slice(2)} / ${pad(hour)}:${match[5]}`;
      }
    }

    return base;
  };

  const formatDuration = milliseconds => {
    if (!milliseconds) return '';
    const total = Math.round(milliseconds / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return `${hours ? `${hours}:${String(minutes).padStart(2, '0')}` : minutes}:${String(seconds).padStart(2, '0')}`;
  };

  const formatDimensions = (width, height) => width && height ? `${width} × ${height}` : '';

  const formatLabel = (width, height) => {
    if (!width || !height) return '';
    const ratio = width / height;
    if (Math.abs(ratio - 16 / 9) < .1) return '16:9';
    if (Math.abs(ratio - 9 / 16) < .06) return '9:16';
    if (Math.abs(ratio - 4 / 5) < .08) return '4:5';
    if (Math.abs(ratio - 1) < .05) return '1:1';
    if (Math.abs(ratio - 3 / 2) < .07) return '3:2';
    if (Math.abs(ratio - 2 / 3) < .07) return '2:3';
    return ratio >= 1 ? 'Landscape' : 'Portrait';
  };

  /* ---------- Drive feed ---------- */
  async function listFolder(folderId, depth = 0) {
    const query = `'${folderId}' in parents and trashed = false`;
    const fields = 'nextPageToken,files(id,name,mimeType,size,createdTime,videoMediaMetadata(durationMillis,width,height),imageMediaMetadata(width,height,rotation))';
    let pageToken = '';
    let files = [];

    do {
      const request = `${API}?key=${encodeURIComponent(CONFIG.DRIVE_API_KEY)}` +
        `&q=${encodeURIComponent(query)}&pageSize=200&orderBy=createdTime desc` +
        `&fields=${encodeURIComponent(fields)}` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
      const response = await fetch(request);
      if (!response.ok) {
        const error = new Error(`Drive ${response.status}`);
        error.status = response.status;
        throw error;
      }
      const data = await response.json();
      files = files.concat(data.files || []);
      pageToken = data.nextPageToken || '';
    } while (pageToken);

    if (depth < 2) {
      const folders = files.filter(file => file.mimeType === 'application/vnd.google-apps.folder');
      const nested = await Promise.all(folders.map(folder => listFolder(folder.id, depth + 1).catch(() => [])));
      files = files.concat(...nested);
    }

    return files;
  }

  function buildItems(files) {
    const labels = CONFIG.LABELS || {};

    return files
      .filter(file => file.mimeType?.startsWith('video/') || file.mimeType?.startsWith('image/'))
      .map(file => {
        const label = labels[file.name] || {};
        const video = file.videoMediaMetadata || {};
        const photo = file.imageMediaMetadata || {};
        const isImage = file.mimeType.startsWith('image/');
        const sourceWidth = Number(isImage ? photo.width : video.width) || 0;
        const sourceHeight = Number(isImage ? photo.height : video.height) || 0;

        // Drive reports rotation as quarter turns (0–3) or degrees (90/270).
        const rawRotation = Math.abs(Number(photo.rotation) || 0);
        const turns = rawRotation > 3 ? Math.round(rawRotation / 90) : rawRotation;
        const rotated = isImage && turns % 2 === 1;
        const width = rotated ? sourceHeight : sourceWidth;
        const height = rotated ? sourceWidth : sourceHeight;

        return {
          id: file.id,
          name: file.name,
          title: label.title || cleanTitle(file.name),
          kind: label.kind || (isImage ? 'Still' : kindFromFilename(file.name)),
          isImage,
          width,
          height,
          ratio: width && height ? Math.min(2.5, Math.max(.4, width / height)) : 16 / 9,
          format: formatLabel(width, height),
          dimensions: formatDimensions(width, height),
          duration: formatDuration(Number(video.durationMillis) || 0),
          durationMs: Number(video.durationMillis) || 0,
          rotate: Number(label.rotate) || 0,
          createdTime: file.createdTime || ''
        };
      })
      .sort((a, b) => b.createdTime.localeCompare(a.createdTime));
  }

  function selectFeatured(items) {
    const videos = items.filter(item => !item.isImage);
    const pinned = CONFIG.FEATURED_MATCH && videos.find(item => CONFIG.FEATURED_MATCH.test(item.name));
    if (pinned) return pinned;
    const landscape = videos.filter(item => item.width >= item.height).sort((a, b) => b.durationMs - a.durationMs);
    return landscape[0] || videos[0] || null;
  }

  async function fetchPortfolio() {
    const files = await listFolder(CONFIG.DRIVE_FOLDER_ID);
    const items = buildItems(files);
    const featured = selectFeatured(items);
    return { items, featuredId: featured?.id || null };
  }

  function readCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY));
      return raw && raw.data && Array.isArray(raw.data.items) ? raw : null;
    } catch {
      return null;
    }
  }

  const isFresh = cache => cache && Date.now() - cache.savedAt < CONFIG.REFRESH_MINUTES * 60000;

  function writeCache(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data })); } catch {}
  }

  /* ---------- rendering ---------- */
  const filmGrid = $('#filmGrid');
  const workMeta = $('#workMeta');
  const feedState = $('#feedState');
  const feedStateCode = $('#feedStateCode');
  const feedStateTitle = $('#feedStateTitle');
  const feedStateNote = $('#feedStateNote');
  const feedStateLink = $('#feedStateLink');
  const feedNote = $('#feedNote');
  const stillsSection = $('#stills');
  const stillGrid = $('#stillGrid');
  const stillCount = $('#stillCount');

  let order = [];

  const stillCard = (item, sizes, shape, series = 1) => {
    const meta = [item.kind, item.format].filter(Boolean).join(' · ');
    const badge = series > 1 ? `<span class="still__series" aria-hidden="true">${series} frames</span>` : '';
    const label = series > 1
      ? `View ${escapeHtml(item.title)} — first of ${series} frames`
      : `View ${escapeHtml(item.title)}`;
    return `
      <figure class="still ${shape}" data-reveal>
        <button class="still__plate" type="button" style="--ratio:${item.ratio}"
          data-media-id="${item.id}" data-kind="image"
          data-title="${escapeHtml(item.title)}" data-meta="${escapeHtml(meta)}"
          data-width="${item.width}" data-height="${item.height}"
          aria-label="${label}">
          <img referrerpolicy="no-referrer" src="${thumbnailUrl(item.id, 1200)}"
            srcset="${srcSetFor(item.id, [600, 900, 1200, 1600])}"
            sizes="${sizes}"
            width="${item.width || ''}" height="${item.height || ''}"
            alt="${escapeHtml(item.title)} — ${escapeHtml(item.kind)} still by Darshan Kumar" loading="lazy" decoding="async" />
          ${badge}
          <span class="still__zoom" aria-hidden="true">View</span>
        </button>
        <figcaption class="still__cap">
          <span class="still__title">${escapeHtml(item.title)}</span>
          <span class="still__meta">${escapeHtml(meta)}</span>
        </figcaption>
      </figure>`;
  };

  const stillThumb = (item, index, total) => {
    const meta = [item.kind, item.format].filter(Boolean).join(' · ');
    return `
      <button class="still__thumb" type="button"
        data-media-id="${item.id}" data-kind="image"
        data-title="${escapeHtml(item.title)}" data-meta="${escapeHtml(meta)}"
        data-width="${item.width}" data-height="${item.height}"
        aria-label="View ${escapeHtml(item.title)}, frame ${index + 1} of ${total}">
        <img referrerpolicy="no-referrer" src="${thumbnailUrl(item.id, 600)}"
          srcset="${srcSetFor(item.id, [300, 450, 600])}" sizes="(max-width: 640px) 33vw, 14vw"
          alt="${escapeHtml(item.title)} — ${escapeHtml(item.kind)} still by Darshan Kumar" loading="lazy" decoding="async" />
      </button>`;
  };

  const seriesCard = (lead, members) => {
    const meta = [lead.kind, lead.format].filter(Boolean).join(' · ');
    const stemLabel = String(lead.title).replace(/\s+\d+$/, '').trim() || lead.kind;
    const thumbs = members.slice(1).map((item, index) => stillThumb(item, index + 1, members.length)).join('');
    return `
      <figure class="still still--series" data-reveal>
        <button class="still__plate" type="button" style="--ratio:${lead.ratio}"
          data-media-id="${lead.id}" data-kind="image"
          data-title="${escapeHtml(lead.title)}" data-meta="${escapeHtml(meta)}"
          data-width="${lead.width}" data-height="${lead.height}"
          aria-label="View ${escapeHtml(lead.title)} — first of ${members.length} frames">
          <img referrerpolicy="no-referrer" src="${thumbnailUrl(lead.id, 1200)}"
            srcset="${srcSetFor(lead.id, [600, 900, 1200, 1600])}"
            sizes="(max-width: 900px) 100vw, 44vw"
            loading="lazy" decoding="async" />
          <span class="still__series" aria-hidden="true">${members.length} frames</span>
          <span class="still__zoom" aria-hidden="true">View</span>
        </button>
        <div class="still__aside">
          <p class="still__aside-kicker">${escapeHtml(lead.kind)} · series</p>
          <h3 class="still__aside-title">${escapeHtml(stemLabel)}</h3>
          <p class="still__aside-note">${members.length} angles from one shoot. Open any frame to step through the set in the player.</p>
          <div class="still__thumbs" role="group" aria-label="${escapeHtml(stemLabel)} — more frames">
            ${thumbs}
          </div>
        </div>
        <figcaption class="still__cap">
          <span class="still__title">${escapeHtml(lead.title)}</span>
          <span class="still__meta">${escapeHtml(meta)}</span>
        </figcaption>
      </figure>`;
  };

  function renderStills(images) {
    if (!images.length) {
      stillsSection.hidden = true;
      stillCount.textContent = '00';
      return;
    }

    stillsSection.hidden = false;
    stillCount.textContent = `${pad(images.length)} ${plural(images.length, 'frame', 'frames')}`;

    // Portrait frames run as a row of narrow plates; landscape frames alternate
    // 7/5 spans, and an odd final frame closes as a wide right-aligned plate.
    const talls = images.filter(item => item.ratio < 1);
    const wides = images.filter(item => item.ratio >= 1);
    const wideShape = index => {
      if (index === wides.length - 1 && index % 2 === 0) return 'still--close';
      return index % 4 === 0 || index % 4 === 3 ? 'still--w7' : 'still--w5';
    };

    // Collapse a run of shots of the same subject into one series feature so
    // the grid reads as one product, not the same angle four times. The other
    // frames stay reachable through the series thumbnails and the lightbox.
    const seriesKinds = CONFIG.SERIES_KINDS || [];
    const stem = title => String(title).replace(/\s+\d+$/, '').trim();
    const groups = new Map();
    talls.forEach(item => {
      if (!seriesKinds.includes(item.kind)) return;
      const key = `${item.kind}::${stem(item.title)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    const seriesByLead = new Map();
    const inSeries = new Set();
    groups.forEach(members => {
      if (members.length < 2) return;
      seriesByLead.set(members[0].id, members);
      members.slice(1).forEach(item => inSeries.add(item.id));
    });

    const tallTiles = talls
      .filter(item => !inSeries.has(item.id))
      .map(item => seriesByLead.has(item.id)
        ? seriesCard(item, seriesByLead.get(item.id))
        : stillCard(item, '(max-width: 640px) 50vw, 25vw', 'still--tall')).join('');

    stillGrid.innerHTML =
      wides.map((item, index) => stillCard(item, '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 58vw', wideShape(index))).join('') +
      tallTiles;
  }

  const filmCard = (item, lead, index, total) => {
    const meta = [item.kind, item.format].filter(Boolean).join(' · ');
    const playerMeta = [item.kind, item.format, item.duration].filter(Boolean).join(' · ');
    const tall = !lead && item.ratio < 1;
    const shape = lead ? 'film--lead' : tall ? 'film--tall' : 'film--wide';
    const sizes = lead ? '100vw' : tall ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 30vw'
      : '(max-width: 640px) 100vw, 50vw';
    const rotated = item.rotate ? ` class="is-rotated" style="--rot:${item.rotate}deg"` : '';
    return `
      <button class="film ${shape}" type="button" data-reveal
        data-media-id="${item.id}" data-kind="video"
        data-title="${escapeHtml(item.title)}" data-meta="${escapeHtml(playerMeta)}"
        data-width="${item.width}" data-height="${item.height}"
        aria-label="Play ${escapeHtml(item.title)}${item.duration ? `, ${item.duration}` : ''}">
        <span class="film__media" style="--ratio:${item.ratio}">
          <img${rotated} referrerpolicy="no-referrer" src="${thumbnailUrl(item.id, lead ? 1600 : 1200)}"
            srcset="${srcSetFor(item.id, lead ? [800, 1200, 1600, 2000] : [600, 900, 1200])}"
            sizes="${sizes}"
            alt="" loading="${lead ? 'eager' : 'lazy'}" decoding="async" />
          <span class="film__index" aria-hidden="true">${pad(index + 1)} / ${pad(total)}</span>
          <span class="film__play" aria-hidden="true">
            <span class="film__disc"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
            ${item.duration ? `<span class="film__dur">${item.duration}</span>` : ''}
          </span>
        </span>
        <span class="film__cap">
          <span class="film__title">${escapeHtml(item.title)}</span>
          <span class="film__meta">${escapeHtml(meta)}</span>
        </span>
      </button>`;
  };

  function renderFilms(videos, featuredId) {
    if (!videos.length) {
      filmGrid.innerHTML = '';
      workMeta.textContent = '00 films';
      return false;
    }

    const featured = videos.find(item => item.id === featuredId) || videos[0];
    const others = videos.filter(item => item.id !== featured.id);
    const ordered = [featured, ...others];
    const hasVertical = others.some(item => item.ratio < 1);
    filmGrid.innerHTML = ordered.map((item, index) => filmCard(item, index === 0, index, ordered.length)).join('') +
      `<div class="films__note" data-reveal>
        <p class="films__note-title">${hasVertical ? 'Cut for the feed.<br /><em>Framed for the screen.</em>' : 'One master,<br /><em>every placement.</em>'}</p>
        <p>Every project is delivered from one master in the shapes it needs to live in, so the vertical cut is composed, not cropped.</p>
        <div class="films__specs" aria-label="Delivery formats"><span>9:16</span><span>16:9</span><span>1:1</span><span>4:5</span></div>
      </div>`;
    workMeta.textContent = `${pad(videos.length)} ${plural(videos.length, 'film', 'films')}`;
    return true;
  }

  const STATES = {
    noKey: { code: 'Feed — not configured', title: 'Selected work is offline.', note: 'The portfolio feed has no key configured yet. Every other section of this page is live.', link: 'Get in touch' },
    empty: { code: 'Feed — empty', title: 'No work is published yet.', note: 'The Drive folder is connected and ready for the first upload. Nothing fabricated is shown in its place.', link: 'Get in touch' },
    error: { code: 'Feed — unreachable', title: 'The work could not load.', note: 'Drive did not answer, so nothing unreliable is being shown. Try again in a moment.', link: 'Get in touch' },
    noVideos: { code: 'Feed — stills only', title: 'No films are published yet.', note: 'The stills from the same folder are below.', link: 'See the stills' }
  };

  function paintState(kind) {
    const state = STATES[kind] || STATES.error;
    feedState.hidden = false;
    feedStateCode.textContent = state.code;
    feedStateTitle.textContent = state.title;
    feedStateNote.textContent = state.note;
    feedStateLink.innerHTML = `${state.link} <span aria-hidden="true">→</span>`;
    feedStateLink.href = kind === 'noVideos' ? '#stills' : '#contact';
  }

  function showFeedState(kind) {
    paintState(kind);
    filmGrid.innerHTML = '';
    stillsSection.hidden = true;
    workMeta.textContent = kind === 'empty' ? '00 films' : 'Feed unavailable';
    stillCount.textContent = kind === 'empty' ? '00' : '—';
  }

  function renderPortfolio(data) {
    const items = data.items || [];
    if (!items.length) {
      showFeedState('empty');
      return;
    }

    const videos = items.filter(item => !item.isImage);
    const images = items.filter(item => item.isImage);

    feedState.hidden = true;
    // player order follows the page: films first, then stills as laid out
    const featured = videos.find(item => item.id === data.featuredId) || videos[0];
    const filmOrder = featured ? [featured, ...videos.filter(item => item !== featured)] : [];
    const stillOrder = [...images.filter(item => item.ratio >= 1), ...images.filter(item => item.ratio < 1)];
    order = [...filmOrder, ...stillOrder].map(item => ({
      id: item.id,
      kind: item.isImage ? 'image' : 'video',
      title: item.title,
      meta: [item.kind, item.format, item.duration].filter(Boolean).join(' · '),
      width: item.width,
      height: item.height
    }));

    renderFilms(videos, data.featuredId);
    renderStills(images);
    setupScreen(items, data.featuredId);
    observeReveals();

    if (!videos.length) {
      paintState('noVideos');
      workMeta.textContent = '00 films';
    }
  }

  async function loadPortfolio({ force = false } = {}) {
    if (!CONFIG.DRIVE_API_KEY) {
      showFeedState('noKey');
      return;
    }

    const cached = readCache();
    if (cached) {
      renderPortfolio(cached.data);
      if (isFresh(cached) && !force) return;
    }

    try {
      const data = await fetchPortfolio();
      writeCache(data);
      renderPortfolio(data);
      feedNote.hidden = true;
    } catch {
      if (!cached) showFeedState('error');
      else feedNote.hidden = false;
    }
  }

  /* ---------- hero screen: the projected frame ---------- */
  const screenFrames = $('#screenFrames');
  const screenKind = $('#screenKind');
  const screenIndex = $('#screenIndex');
  const screenCaption = $('#screenCaption');
  const screenBar = $('#screenBar');
  const reelButton = $('#reelButton');
  const reelTitle = $('#reelTitle');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const SLIDE_MS = 6500;
  let screenTimer = 0;
  let screenSignature = '';

  function setupScreen(items, featuredId) {
    const featured = items.find(item => item.id === featuredId && !item.isImage);
    if (featured) {
      reelButton.hidden = false;
      reelButton.dataset.mediaId = featured.id;
      reelButton.dataset.kind = 'video';
      reelButton.dataset.title = featured.title;
      reelButton.dataset.meta = [featured.kind, featured.format, featured.duration].filter(Boolean).join(' · ');
      reelButton.dataset.width = featured.width;
      reelButton.dataset.height = featured.height;
      reelButton.setAttribute('aria-label', `Play ${featured.title}${featured.duration ? `, ${featured.duration}` : ''}`);
      reelTitle.textContent = `${featured.title}${featured.duration ? ` · ${featured.duration}` : ''}`;
    } else {
      reelButton.hidden = true;
    }

    // Landscape stills carry the screen; aerials lead because they are the signature.
    const pinned = CONFIG.COVER_FILE && items.find(item => item.name === CONFIG.COVER_FILE);
    const frames = items
      .filter(item => item.isImage && item.ratio >= 1.3)
      .sort((a, b) => (b === pinned) - (a === pinned) || (b.kind === 'Aerial') - (a.kind === 'Aerial'))
      .slice(0, 6);
    if (!frames.length) return;

    const signature = frames.map(item => item.id).join();
    if (signature === screenSignature) return;
    screenSignature = signature;

    const poster = $('.screen__frame.is-local', screenFrames);
    const slides = frames.map((item, index) => {
      const frame = document.createElement('picture');
      frame.className = 'screen__frame';
      frame.innerHTML = `<img referrerpolicy="no-referrer" src="${thumbnailUrl(item.id, 1600)}"
        srcset="${srcSetFor(item.id, [1000, 1600, 2200])}" sizes="100vw"
        alt="${escapeHtml(item.title)} — ${escapeHtml(item.kind)} still by Darshan Kumar"
        ${index ? 'loading="lazy"' : ''} decoding="async" />`;
      frame.dataset.title = item.title;
      frame.dataset.kind = item.kind;
      frame.dataset.format = item.format;
      return frame;
    });

    const first = slides[0].querySelector('img');
    const begin = () => {
      $$('.screen__frame:not(.is-local)', screenFrames).forEach(node => { if (!slides.includes(node)) node.remove(); });
      slides.forEach(slide => { if (!slide.isConnected) screenFrames.append(slide); });
      runScreen(slides, 0, poster);
    };
    // decode the first frame off-screen so the swap never flashes
    screenFrames.append(slides[0]);
    if (first.complete && first.naturalWidth) begin();
    else first.addEventListener('load', begin, { once: true });
  }

  function runScreen(slides, index, poster) {
    clearTimeout(screenTimer);
    slides.forEach((slide, i) => slide.classList.toggle('is-on', i === index));
    poster?.classList.remove('is-on');
    const current = slides[index];
    screenKind.textContent = current.dataset.kind || 'Still';
    screenIndex.textContent = `${pad(index + 1)} / ${pad(slides.length)}`;
    screenCaption.textContent = [current.dataset.title, current.dataset.format].filter(Boolean).join(' · ');

    screenBar.classList.remove('is-running');
    if (slides.length < 2 || reducedMotion.matches) return;
    screenBar.style.setProperty('--slide-ms', `${SLIDE_MS}ms`);
    void screenBar.offsetWidth;
    screenBar.classList.add('is-running');
    screenTimer = setTimeout(() => runScreen(slides, (index + 1) % slides.length, poster), SLIDE_MS);
  }

  /* ---------- viewfinder timecode ---------- */
  const timecode = $('#timecode');
  if (timecode && !reducedMotion.matches) {
    const start = performance.now();
    const tick = now => {
      const frames = Math.floor((now - start) / 40); // 25 fps
      const f = frames % 25;
      const s = Math.floor(frames / 25);
      timecode.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}:${pad(f)}`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- scroll reveals ---------- */
  const revealer = 'IntersectionObserver' in window && !reducedMotion.matches
    ? new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          revealer.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: .08 })
    : null;

  function observeReveals() {
    const pending = $$('[data-reveal]:not(.is-in)');
    if (!revealer) {
      pending.forEach(node => node.classList.add('is-in'));
      return;
    }
    document.documentElement.classList.add('can-reveal');
    let row = 0;
    let lastTop = -1;
    pending.forEach(node => {
      const top = Math.round(node.getBoundingClientRect().top);
      row = Math.abs(top - lastTop) < 40 ? row + 1 : 0;
      lastTop = top;
      node.style.setProperty('--delay', `${Math.min(row, 3) * 90}ms`);
      revealer.observe(node);
    });
  }

  /* ---------- contact channels ---------- */
  const icons = {
    email: '<path d="M3 6h18v12H3z"/><path d="M3 7l9 7 9-7"/>',
    whatsapp: '<path d="M20.5 11.6a8.2 8.2 0 0 1-12.1 7.3L3.5 20.5l1.6-4.8a8.2 8.2 0 1 1 15.4-4.1z"/><path d="M9.4 8.6c.3 0 .6.7.8 1.1.1.3.1.5-.1.8l-.5.6c.5 1 1.4 1.9 2.4 2.4l.6-.5c.3-.2.5-.2.8-.1.4.2 1.1.5 1.1.8 0 .7-.5 1.5-1.2 1.6-.6.1-1.5-.1-2.9-.8-1.4-.7-2.7-2-3.4-3.4-.7-1.4-.9-2.3-.8-2.9.1-.7.9-1.2 1.6-1.2z"/>',
    phone: '<path d="M5 3h4l2 5-2.6 1.4a12.5 12.5 0 0 0 5.2 5.2L15 12l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
    instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.4 6.6h.01"/>'
  };

  const digitsOnly = value => String(value || '').replace(/[^\d]/g, '');
  const formatPhone = value => value.replace(/^(\d{2})(\d{5})(\d{5})$/, '+$1 $2 $3');

  function renderChannels() {
    const configuredEmail = String(CONFIG.EMAIL || '').trim();
    const email = configuredEmail.toLowerCase() === 'hello@darshankumar.edit' ? '' : configuredEmail;
    const whatsapp = digitsOnly(CONFIG.WHATSAPP);
    const phone = digitsOnly(CONFIG.PHONE);
    const instagram = String(CONFIG.INSTAGRAM || '').trim().replace(/^@/, '');
    const rows = [
      email && { key: 'Email', value: email, href: `mailto:${email}`, icon: 'email' },
      whatsapp && { key: 'WhatsApp', value: formatPhone(whatsapp), href: `https://wa.me/${whatsapp}`, icon: 'whatsapp', external: true },
      phone && { key: 'Phone', value: formatPhone(phone), href: `tel:${phone}`, icon: 'phone' },
      instagram && { key: 'Instagram', value: `@${instagram}`, href: `https://instagram.com/${encodeURIComponent(instagram)}`, icon: 'instagram', external: true }
    ].filter(Boolean);

    $('#channels').innerHTML = rows.map(row => `
      <li data-reveal><a class="channel" href="${escapeHtml(row.href)}"${row.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>
        <span class="channel__key">${row.key}</span>
        <span class="channel__value">${escapeHtml(row.value)}</span>
        <span class="channel__icon"><svg viewBox="0 0 24 24" aria-hidden="true">${icons[row.icon]}</svg></span>
      </a></li>`).join('');
    $('#channels').hidden = rows.length === 0;
    $('#channelEmpty').hidden = rows.length > 0;
  }

  /* ---------- player ---------- */
  const player = $('#player');
  const playerStage = $('#playerStage');
  const playerTitle = $('#playerTitle');
  const playerMeta = $('#playerMeta');
  const playerIndex = $('#playerIndex');
  const playerPrev = $('#playerPrev');
  const playerNext = $('#playerNext');
  const pageMain = $('main');
  const pageHeader = $('.head');
  const pageFooter = $('.foot');
  let lastFocus = null;
  let currentIndex = -1;

  function paintPlayer() {
    const item = order[currentIndex];
    if (!item) return;
    const portrait = Number(item.width) > 0 && Number(item.height) > 0 && Number(item.width) < Number(item.height);

    playerStage.innerHTML = item.kind === 'image'
      ? `<img referrerpolicy="no-referrer" src="${thumbnailUrl(item.id, 2200)}" alt="${escapeHtml(item.title)}" />`
      : `<iframe class="${portrait ? 'is-portrait' : ''}" src="${previewUrl(item.id)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen title="${escapeHtml(item.title)}"></iframe>`;
    playerTitle.textContent = item.title;
    playerMeta.textContent = item.meta || '';
    playerIndex.textContent = `${pad(currentIndex + 1)} / ${pad(order.length)}`;
    const single = order.length < 2;
    playerPrev.disabled = single;
    playerNext.disabled = single;
  }

  function step(direction) {
    if (order.length < 2) return;
    currentIndex = (currentIndex + direction + order.length) % order.length;
    paintPlayer();
  }

  function openPlayer(trigger) {
    lastFocus = document.activeElement;
    const index = order.findIndex(item => item.id === trigger.dataset.mediaId);
    currentIndex = index === -1 ? 0 : index;
    if (index === -1) {
      order = [{
        id: trigger.dataset.mediaId,
        kind: trigger.dataset.kind,
        title: trigger.dataset.title,
        meta: trigger.dataset.meta,
        width: trigger.dataset.width,
        height: trigger.dataset.height
      }];
    }
    paintPlayer();
    player.hidden = false;
    pageMain.inert = true;
    pageHeader.inert = true;
    pageFooter.inert = true;
    document.body.classList.add('is-locked');
    $('#playerClose').focus();
  }

  function closePlayer() {
    player.hidden = true;
    playerStage.innerHTML = '';
    pageMain.inert = false;
    pageHeader.inert = false;
    pageFooter.inert = false;
    document.body.classList.remove('is-locked');
    lastFocus?.focus();
  }

  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-media-id]');
    if (trigger && !player.contains(trigger)) openPlayer(trigger);
  });
  $('#playerClose').addEventListener('click', closePlayer);
  playerPrev.addEventListener('click', () => step(-1));
  playerNext.addEventListener('click', () => step(1));
  playerStage.addEventListener('click', event => { if (event.target === playerStage) closePlayer(); });

  document.addEventListener('keydown', event => {
    if (player.hidden) return;
    if (event.key === 'Escape') { closePlayer(); return; }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = $$('button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])', player);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  /* ---------- header tone + active nav ---------- */
  const root = document.documentElement;
  const themeMeta = $('meta[name="theme-color"]');
  const zones = $$('[data-field]');
  const headEl = $('.head');
  const navSections = ['work', 'about', 'process', 'services', 'contact'].map(id => document.getElementById(id)).filter(Boolean);
  const navLinks = $$('.head__nav a');
  const progressBar = $('#progressBar');
  let currentField = '';

  function setField(name) {
    if (!name || name === currentField) return;
    currentField = name;
    const field = FIELDS[name] || FIELDS.room;
    root.style.setProperty('--field', field.field);
    themeMeta?.setAttribute('content', field.field);
  }

  function checkHeader() {
    const probe = 40;
    const light = zones.some(zone => {
      if (zone.hidden || zone.dataset.field !== 'programme' || zone === headEl) return false;
      const rect = zone.getBoundingClientRect();
      return rect.top <= probe && rect.bottom >= probe;
    });
    headEl.classList.toggle('head--light', light);
    headEl.classList.toggle('head--scrolled', scrollY > 40);
    setField(light ? 'programme' : 'room');
    if (progressBar) {
      const max = document.documentElement.scrollHeight - innerHeight;
      progressBar.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0})`;
    }
  }

  function checkNav() {
    const probe = scrollY + innerHeight * .4;
    let active = '';
    for (const section of navSections) {
      if (section.hidden) continue;
      if (section.offsetTop <= probe && section.offsetTop + section.offsetHeight > probe) {
        active = section.id;
        break;
      }
    }
    navLinks.forEach(link => {
      if (link.getAttribute('href') === `#${active}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      checkHeader();
      checkNav();
      ticking = false;
    });
  };

  document.addEventListener('error', event => {
    const image = event.target;
    if (!image || image.tagName !== 'IMG') return;
    const card = image.closest('.film, .still');
    if (card) card.classList.add('is-missing');
  }, true);

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  $('#year').textContent = new Date().getFullYear();
  $$('[data-availability]').forEach(node => { node.textContent = CONFIG.AVAILABILITY; });
  renderChannels();
  onScroll();
  observeReveals();
  requestAnimationFrame(() => document.body.classList.add('is-loaded'));
  loadPortfolio();

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && CONFIG.DRIVE_API_KEY) loadPortfolio();
  });
})();
