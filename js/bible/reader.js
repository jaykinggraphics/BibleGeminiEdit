
/* =========================================================
   DAILY WORD — BIBLE READER
   File: js/bible/reader.js

   Responsibilities:
   - Bible translation selection
   - Bible books and chapters
   - Verse-by-verse formatting
   - Bible reader modal
   - Previous chapter navigation
   - Verse bookmarking
   - Reader font controls
   - Text highlighting

   Connected to:
   - js/bible/translations.js
   - js/bible/api.js
   - js/helpers.js
   - js/app.js
   ========================================================= */

import {
  BIBLE_TRANSLATIONS,
  DEFAULT_BIBLE_TRANSLATION
} from './translations.js';

import {
  bibleRequest,
  responseArray,
  responseObject
} from './api.js';

import {
  escapeHTML,
  escapeAttribute,
  toast
} from '../helpers.js';


/* =========================================================
   READER STATE
   ========================================================= */

const bibleState = {
  translation: DEFAULT_BIBLE_TRANSLATION,
  books: [],
  currentBook: null,
  chapters: [],
  currentChapter: null,
  loading: false,
  requestNumber: 0,
  fontSize: window.matchMedia('(max-width: 700px)').matches ? 15 : 15,
  fontFamily: 'Ranade'
};

let initialized = false;
let bibleReaderScrollY = 0;
let bibleReaderBodyStyles = null;
const bibleRequestCache = new Map();

function cachedBibleRequest(payload) {
  const key = JSON.stringify(payload);
  if (bibleRequestCache.has(key)) return bibleRequestCache.get(key);
  const request = bibleRequest(payload).catch(error => {
    bibleRequestCache.delete(key);
    throw error;
  });
  bibleRequestCache.set(key, request);
  return request;
}


/* =========================================================
   READER INITIALISATION

   onBookmarkVerse:
     Receives (verseNumber, verseText, chapter)

   getDailyChapter:
     Returns { bookName, chapterNumber }

   onEscape:
     Optional callback for other application modals.
   ========================================================= */

export function createBibleReader({
  onBookmarkVerse = null,
  getDailyChapter = null,
  onEscape = null
} = {}) {

  /* =======================================================
     GET DAILY CHAPTER
     ======================================================= */

  function dailyChapter() {

    if (typeof getDailyChapter === 'function') {
      const result = getDailyChapter();

      if (result?.bookName && result?.chapterNumber) {
        return result;
      }
    }

    const heading =
      document.querySelector('.chapter-banner p')?.textContent ||
      document.querySelector('.page-intro p')?.textContent ||
      'Genesis 1';

    const match = heading.trim().match(/^(.*?)\s+(\d+)$/);

    return match
      ? {
          bookName: match[1],
          chapterNumber: match[2]
        }
      : {
          bookName: 'Genesis',
          chapterNumber: '1'
        };
  }


  /* =======================================================
     BOOK AND CHAPTER UTILITIES
     ======================================================= */

  function getChapterNumber(chapter) {

    if (!chapter) return null;

    if (
      chapter.number &&
      String(chapter.number).toLowerCase() !== 'intro'
    ) {
      return String(chapter.number);
    }

    const id = String(chapter.id || '');
    const match = id.match(/\.(\d+)$/);

    if (match) return match[1];

    const reference = String(chapter.reference || '');
    const referenceMatch = reference.match(/(\d+)\s*$/);

    return referenceMatch ? referenceMatch[1] : null;
  }


  function getReadableChapters(chapters) {

    return chapters.filter(chapter => {

      const number = getChapterNumber(chapter);

      return number !== null && number !== '0';

    });

  }


  function normalizeBookName(value) {

    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

  }


  function findBookByName(name) {

    return bibleState.books.find(book =>
      normalizeBookName(book.name) === normalizeBookName(name)
    );

  }


  /* =======================================================
     VERSE-BY-VERSE CONTENT FORMATTING

     Removes unsafe HTML elements and attributes before
     displaying Bible content.
     ======================================================= */

  function formatBibleContent(html) {

    const parser = new DOMParser();

    const doc = parser.parseFromString(
      String(html || ''),
      'text/html'
    );

    const allowed = new Set([
      'P',
      'DIV',
      'SPAN',
      'I',
      'EM',
      'B',
      'STRONG',
      'H1',
      'H2',
      'H3',
      'H4',
      'SUP',
      'SUB',
      'BR',
      'HR',
      'SMALL'
    ]);

    function clean(node) {

      [...node.childNodes].forEach(child => {

        if (child.nodeType === Node.ELEMENT_NODE) {

          if (!allowed.has(child.tagName)) {

            const fragment = doc.createDocumentFragment();

            while (child.firstChild) {
              fragment.appendChild(child.firstChild);
            }

            child.replaceWith(fragment);

            return;
          }

          const originalClass = child.getAttribute('class') || '';
          const originalVerseNumber = child.getAttribute('data-number') || '';
          const classTokens = originalClass.split(/\s+/).filter(Boolean);
          const verseTokens = classTokens.filter(token =>
            /^(v|verse-number)$/i.test(token)
          );
          const headingTokens = classTokens.filter(token =>
            /^(s[1-4]?|ms[1-3]?|mt[1-4]?|mte[1-4]?|d|heading|section-heading|chapter-heading|title)$/i.test(token)
          );
          const jesusTokens = classTokens.filter(token =>
            /^(wj|words-of-jesus|jesus-words|red-letter)$/i.test(token)
          );

          [...child.attributes].forEach(attribute => {
            child.removeAttribute(attribute.name);
          });

          // Restore only recognised, safe Bible-formatting classes.
          if (verseTokens.length) child.classList.add(...verseTokens);
          if (/^\d+$/.test(originalVerseNumber)) {
            child.setAttribute('data-number', originalVerseNumber);
          }
          if (headingTokens.length || /^H[1-4]$/.test(child.tagName)) {
            child.classList.add('bible-section-heading');
          }
          if (jesusTokens.length) {
            child.classList.add('bible-words-of-jesus');
          }

          clean(child);

        } else if (child.nodeType !== Node.TEXT_NODE) {

          child.remove();

        }

      });

    }

    clean(doc.body);

    doc.body.querySelectorAll('h1,h2,h3,h4').forEach(heading => {
      heading.classList.add('bible-section-heading');
    });

    const markerSelector =
      'span.v, span.verse-number, sup.verse-number';

    const verseMarkers = [
      ...doc.body.querySelectorAll(markerSelector)
    ];

    if (verseMarkers.length) {

      const verseGroups = [];

      let currentVerse = null;

      const originalNodes = [...doc.body.childNodes];

      originalNodes.forEach(node => {

        if (
          node.nodeType === Node.ELEMENT_NODE &&
          node.matches('.bible-section-heading,h1,h2,h3,h4')
        ) {
          currentVerse = null;
          const heading = node.cloneNode(true);
          heading.classList.add('bible-section-heading');
          verseGroups.push(heading);
          return;
        }

        const working = node.cloneNode(true);

        const markers = [
          ...(working.nodeType === Node.ELEMENT_NODE &&
          working.matches(markerSelector)
            ? [working]
            : []),

          ...(working.querySelectorAll
            ? [...working.querySelectorAll(markerSelector)]
            : [])
        ];

        if (!markers.length) {

          if (currentVerse) {

            currentVerse
              .querySelector('.bible-verse-text')
              ?.appendChild(working);

          } else if (working.textContent.trim()) {

            const wrapper = doc.createElement('div');

            wrapper.className = 'bible-intro-text';
            wrapper.appendChild(working);

            verseGroups.push(wrapper);

          }

          return;
        }

        markers.forEach((marker, index) => {

          const number = (marker.getAttribute('data-number') || marker.textContent).trim();

          if (!/^\d+$/.test(number)) return;

          const row = doc.createElement('div');

          row.className = 'bible-verse';

          const numberElement = doc.createElement('span');

          numberElement.className = 'bible-verse-number';
          numberElement.textContent = number;

          const textElement = doc.createElement('span');

          textElement.className = 'bible-verse-text';

          let sibling = marker.nextSibling;

          while (sibling) {

            const next = sibling.nextSibling;

            textElement.appendChild(sibling);

            sibling = next;

          }

          marker.replaceWith(numberElement);

          row.appendChild(numberElement);
          row.appendChild(textElement);

          verseGroups.push(row);

          currentVerse = row;

        });

      });

      if (verseGroups.length) {

        doc.body.innerHTML = '';

        verseGroups.forEach(group => {
          doc.body.appendChild(group);
        });

      }

    }

    doc.body.querySelectorAll('p').forEach(paragraph => {
      paragraph.classList.add('bible-paragraph');
    });

    return doc.body.innerHTML;

  }


  /* =======================================================
     READER MESSAGES
     ======================================================= */

  function setReaderMessage(message) {

    const body = document.getElementById('readerBody');

    if (!body) return;

    body.innerHTML = `
      <div class="reader-loading">
        ${escapeHTML(message)}
      </div>
    `;

  }


  function setReaderLoading(loading) {

    bibleState.loading = loading;

    const body = document.getElementById('readerBody');

    if (body && loading) {
      body.innerHTML =
        '<div class="reader-loading">Loading Bible chapter...</div>';
    }

    [
      'bibleBook',
      'bibleChapter',
      'bibleVerse',
      'bibleTranslation',
      'previousChapter',
      'nextChapter'
    ].forEach(id => {

      const element = document.getElementById(id);

      if (element) {
        element.disabled = loading;
      }

    });

    const translationSelect = document.getElementById('bibleTranslation');
    if (translationSelect) translationSelect.disabled = loading;

  }


  /* =======================================================
     TRANSLATION DROPDOWN
     ======================================================= */

  function populateTranslationSelector() {

    const select = document.getElementById('bibleTranslation');

    if (!select) return;

    select.innerHTML = Object.entries(BIBLE_TRANSLATIONS)
      .map(([key, translation]) => `
        <option value="${escapeAttribute(key)}">
          ${escapeHTML(key)} — ${escapeHTML(translation.name || key)}
        </option>
      `)
      .join('');

    select.value = bibleState.translation;
    select.disabled = bibleState.loading;

  }


  /* =======================================================
     PRELOAD TODAY'S ASSIGNED CHAPTER
     Runs as the Study page initialises, before the reader opens.
     Cached in-flight requests are shared with the modal if opened early.
     ======================================================= */

  async function prefetchDailyChapter() {
    try {
      const translation = BIBLE_TRANSLATIONS[bibleState.translation];
      if (!translation) return;

      const booksResult = await cachedBibleRequest({
        action: 'books',
        bibleId: translation.id
      });
      const books = responseArray(booksResult);
      if (!books.length) return;

      const heading = dailyChapter();
      const book = books.find(item =>
        normalizeBookName(item.name) === normalizeBookName(heading.bookName)
      ) || books[0];
      if (!book) return;

      const chaptersResult = Array.isArray(book.chapters) && book.chapters.length
        ? { data: book.chapters }
        : await cachedBibleRequest({
            action: 'chapters',
            bibleId: translation.id,
            bookId: book.id
          });

      const chapters = getReadableChapters(responseArray(chaptersResult));
      const target = chapters.find(chapter =>
        String(getChapterNumber(chapter)) === String(heading.chapterNumber)
      ) || chapters[0];
      if (!target) return;

      await cachedBibleRequest({
        action: 'chapter',
        bibleId: translation.id,
        chapterId: target.id
      });
    } catch (error) {
      // Preloading is best-effort; normal reader loading handles errors.
    }
  }


  /* =======================================================
     LOAD BIBLE BOOKS
     ======================================================= */

  async function loadBibleBooks() {

    const translation =
      BIBLE_TRANSLATIONS[bibleState.translation];

    const result = await cachedBibleRequest({
      action: 'books',
      bibleId: translation.id
    });

    const books = responseArray(result);

    if (!books.length) {
      throw new Error('No Bible books were returned.');
    }

    bibleState.books = books;

    const select = document.getElementById('bibleBook');

    if (select) {

      select.innerHTML = books.map(book => `
        <option value="${escapeAttribute(book.id)}">
          ${escapeHTML(book.name)}
        </option>
      `).join('');

    }

    return books;

  }


  /* =======================================================
     LOAD CHAPTERS FOR A BOOK
     ======================================================= */

  async function loadBibleChapters(bookId) {

    const translation =
      BIBLE_TRANSLATIONS[bibleState.translation];

    const book = bibleState.books.find(item => item.id === bookId);

    let chapters = Array.isArray(book?.chapters)
      ? book.chapters
      : [];

    if (!chapters.length) {

      const result = await cachedBibleRequest({
        action: 'chapters',
        bibleId: translation.id,
        bookId
      });

      chapters = responseArray(result);

    }

    chapters = getReadableChapters(chapters);

    if (!chapters.length) {
      throw new Error('Unable to load chapters for this book.');
    }

    bibleState.currentBook = bookId;
    bibleState.chapters = chapters;

    const select = document.getElementById('bibleChapter');

    if (select) {

      select.innerHTML = chapters.map(chapter => `
        <option value="${escapeAttribute(chapter.id)}">
          ${escapeHTML(
            getChapterNumber(chapter) ||
            String(chapter.id).split('.').pop()
          )}
        </option>
      `).join('');

    }

    return chapters;

  }


  /* =======================================================
     VERSE SELECTOR
     ======================================================= */

  function populateVerseSelector() {
    const select = document.getElementById('bibleVerse');
    const body = document.getElementById('readerBody');
    if (!select || !body) return;
    const verses = [...body.querySelectorAll('.bible-verse-number')]
      .map(node => node.textContent.trim())
      .filter(number => /^\d+$/.test(number));
    select.innerHTML = '<option value="">All verses</option>' +
      verses.map(number => `<option value="${escapeAttribute(number)}">Verse ${escapeHTML(number)}</option>`).join('');
    select.value = '';
    select.disabled = !verses.length || bibleState.loading;
  }

  function clearVerseFocusOnManualScroll(body) {
    if (!body || body.dataset.manualFocusClearBound === 'true') return;

    const clearFocus = () => {
      body.querySelectorAll('.bible-verse.is-focused').forEach(row => {
        row.classList.remove('is-focused');
      });
    };

    body.addEventListener('wheel', clearFocus, { passive: true });
    body.addEventListener('touchstart', clearFocus, { passive: true });
    body.addEventListener('keydown', event => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
        clearFocus();
      }
    });

    body.dataset.manualFocusClearBound = 'true';
  }


  function focusSelectedVerse(value) {
    const body = document.getElementById('readerBody');
    if (!body) return;

    body.querySelectorAll('.bible-verse.is-focused').forEach(row => {
      row.classList.remove('is-focused');
    });

    if (!value) {
      body.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const target = [...body.querySelectorAll('.bible-verse')].find(row =>
      row.querySelector('.bible-verse-number')?.textContent.trim() === String(value)
    );

    if (!target) return;

    clearVerseFocusOnManualScroll(body);
    target.classList.add('is-focused');

    // Scroll the Scripture pane only; do not move the page behind the modal.
    const bodyRect = body.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const targetTop = body.scrollTop + targetRect.top - bodyRect.top;
    const centeredTop = targetTop - (body.clientHeight - target.offsetHeight) / 2;

    body.scrollTo({
      top: Math.max(0, centeredTop),
      behavior: 'smooth'
    });
  }


  async function getAdjacentChapterId(direction) {
    const current = bibleState.currentChapter;
    if (!current) return null;

    const linkedId = current[direction]?.id;
    if (linkedId) return linkedId;

    const currentBookIndex = bibleState.books.findIndex(
      book => book.id === bibleState.currentBook
    );
    if (currentBookIndex < 0) return null;

    const currentIndex = bibleState.chapters.findIndex(
      chapter => chapter.id === current.id
    );
    const step = direction === 'next' ? 1 : -1;
    const adjacentIndex = currentIndex + step;

    if (adjacentIndex >= 0 && adjacentIndex < bibleState.chapters.length) {
      return bibleState.chapters[adjacentIndex].id;
    }

    const adjacentBook = bibleState.books[currentBookIndex + step];
    if (!adjacentBook) return null;

    let chapters = Array.isArray(adjacentBook.chapters)
      ? adjacentBook.chapters
      : [];

    if (!chapters.length) {
      const result = await cachedBibleRequest({
        action: 'chapters',
        bibleId: BIBLE_TRANSLATIONS[bibleState.translation].id,
        bookId: adjacentBook.id
      });
      chapters = responseArray(result);
    }

    chapters = getReadableChapters(chapters);
    if (!chapters.length) return null;

    return direction === 'next'
      ? chapters[0].id
      : chapters[chapters.length - 1].id;
  }

  /* =======================================================
     DISPLAY A BIBLE CHAPTER
     ======================================================= */

  async function displayBibleChapter(chapterId) {

    const translation =
      BIBLE_TRANSLATIONS[bibleState.translation];

    const requestId = ++bibleState.requestNumber;

    setReaderLoading(true);

    try {

      const result = await cachedBibleRequest({
        action: 'chapter',
        bibleId: translation.id,
        chapterId
      });

      if (requestId !== bibleState.requestNumber) return;

      const chapter = responseObject(result);

      if (!chapter?.content) {
        throw new Error('This chapter has no readable content.');
      }

      bibleState.currentChapter = chapter;

      const body = document.getElementById('readerBody');

      if (body) {

        body.innerHTML = formatBibleContent(chapter.content);

        body.style.fontSize = `${bibleState.fontSize}px`;

        body.style.fontFamily =
          `${bibleState.fontFamily}, sans-serif`;

      }

      populateVerseSelector();

      const copyright = document.getElementById('readerCopyright');

      if (copyright) {

        copyright.textContent = chapter.copyright || '';

        copyright.hidden = !chapter.copyright;

      }

      const chapterSelect =
        document.getElementById('bibleChapter');

      if (chapterSelect) {
        chapterSelect.value = chapterId;
      }

      const [previousId, nextId] = await Promise.all([
        getAdjacentChapterId('previous'),
        getAdjacentChapterId('next')
      ]);
      if (requestId !== bibleState.requestNumber) return;

      const previous = document.getElementById('previousChapter');
      const next = document.getElementById('nextChapter');

      if (previous) {
        previous.disabled = !previousId;
        previous.setAttribute('aria-disabled', String(previous.disabled));
      }
      if (next) {
        next.disabled = !nextId;
        next.setAttribute('aria-disabled', String(next.disabled));
      }

    } catch (error) {

      if (requestId === bibleState.requestNumber) {
        setReaderMessage(
          error.message || 'Unable to load this chapter.'
        );
      }

    } finally {

      if (requestId === bibleState.requestNumber) {

        bibleState.loading = false;

        [
          'bibleBook',
          'bibleChapter',
          'bibleVerse'
        ].forEach(id => {

          const element = document.getElementById(id);

          if (element) {
            element.disabled = false;
          }

        });

        const translationSelect = document.getElementById('bibleTranslation');
        if (translationSelect) translationSelect.disabled = false;

        const previous = document.getElementById('previousChapter');
        const next = document.getElementById('nextChapter');
        if (previous) previous.disabled = false;
        if (next) next.disabled = false;

        Promise.all([
          getAdjacentChapterId('previous'),
          getAdjacentChapterId('next')
        ]).then(([previousId, nextId]) => {
          if (requestId !== bibleState.requestNumber) return;
          if (previous) {
            previous.disabled = !previousId;
            previous.setAttribute('aria-disabled', String(previous.disabled));
          }
          if (next) {
            next.disabled = !nextId;
            next.setAttribute('aria-disabled', String(next.disabled));
          }
        }).catch(() => {
          if (previous) previous.disabled = !bibleState.currentChapter?.previous?.id;
          if (next) next.disabled = !bibleState.currentChapter?.next?.id;
        });

      }

    }

  }


  /* =======================================================
     OPEN BIBLE READER
     ======================================================= */

  async function openBibleReader() {

    const modal = document.getElementById('bibleModal');

    if (!modal) return;

    /* Freeze the page behind the reader without losing its scroll position. */
    bibleReaderScrollY = window.scrollY || window.pageYOffset || 0;
    bibleReaderBodyStyles = {
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      right: document.body.style.right,
      width: document.body.style.width
    };

    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
    document.body.style.position = 'fixed';
    document.body.style.top = `-${bibleReaderScrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';

    modal.classList.add('show');
    modal.setAttribute('aria-hidden', 'false');

    setReaderMessage('Preparing Bible reader...');

    try {

      populateTranslationSelector();

      await loadBibleBooks();

      const heading = dailyChapter();

      const book =
        findBookByName(heading.bookName) ||
        bibleState.books[0];

      if (!book) {
        throw new Error('The requested Bible book could not be found.');
      }

      const chapters = await loadBibleChapters(book.id);

      const wanted = chapters.find(chapter =>
        String(getChapterNumber(chapter)) ===
        String(heading.chapterNumber)
      ) || chapters[0];

      const bookSelect = document.getElementById('bibleBook');

      if (bookSelect) {
        bookSelect.value = book.id;
      }

      if (wanted) {

        const chapterSelect =
          document.getElementById('bibleChapter');

        if (chapterSelect) {
          chapterSelect.value = wanted.id;
        }

        await displayBibleChapter(wanted.id);

      }

    } catch (error) {

      setReaderMessage(
        error.message || 'Unable to prepare the Bible reader.'
      );

    }

  }


  /* =======================================================
     CLOSE BIBLE READER
     ======================================================= */

  function closeBibleReader() {

    const modal = document.getElementById('bibleModal');

    if (!modal) return;

    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');

    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');

    /* Restore the body's original inline styles and exact page position. */
    if (bibleReaderBodyStyles) {
      document.body.style.position = bibleReaderBodyStyles.position;
      document.body.style.top = bibleReaderBodyStyles.top;
      document.body.style.left = bibleReaderBodyStyles.left;
      document.body.style.right = bibleReaderBodyStyles.right;
      document.body.style.width = bibleReaderBodyStyles.width;
      bibleReaderBodyStyles = null;
    }

    window.scrollTo(0, bibleReaderScrollY);

  }


  /* =======================================================
     CHANGE TRANSLATION
     ======================================================= */

  async function changeBibleTranslation(key) {

    if (
      !BIBLE_TRANSLATIONS[key] ||
      key === bibleState.translation ||
      bibleState.loading
    ) {
      return;
    }

    // Capture the reader's actual selection before changing translation.
    // The dropdowns are the source of truth because the daily-plan passage
    // is only the initial reader position, not the user's current selection.
    const bookSelect = document.getElementById('bibleBook');
    const chapterSelect = document.getElementById('bibleChapter');
    const verseSelect = document.getElementById('bibleVerse');

    const selectedBook =
      bibleState.books.find(book => book.id === (bookSelect?.value || bibleState.currentBook)) ||
      bibleState.books.find(book => book.id === bibleState.currentBook);

    const previousBookName =
      selectedBook?.name ||
      bibleState.currentChapter?.reference?.trim().match(/^(.*?)\s+\d+$/)?.[1] ||
      dailyChapter().bookName;

    const selectedChapter =
      bibleState.chapters.find(chapter =>
        chapter.id === (chapterSelect?.value || bibleState.currentChapter?.id)
      ) || bibleState.currentChapter;

    const currentChapterNumber =
      getChapterNumber(selectedChapter) ||
      bibleState.currentChapter?.reference?.trim().match(/\s+(\d+)$/)?.[1] ||
      dailyChapter().chapterNumber;

    const selectedVerse = verseSelect?.value || '';

    bibleState.translation = key;
    setReaderLoading(true);

    bibleState.currentChapter = null;
    bibleState.chapters = [];
    bibleState.currentBook = null;
    bibleState.requestNumber++;

    try {
      populateTranslationSelector();
      await loadBibleBooks();

      // Match by the selected book's name in the new translation. Never
      // silently fall back to the first book (Genesis) if it is not found.
      const book = findBookByName(previousBookName);
      if (!book) {
        throw new Error(
          `Unable to find ${previousBookName} in the selected translation.`
        );
      }

      const chapters = await loadBibleChapters(book.id);
      const target = chapters.find(chapter =>
        String(getChapterNumber(chapter)) === String(currentChapterNumber)
      );

      if (!target) {
        throw new Error(
          `Unable to find ${previousBookName} ${currentChapterNumber} in the selected translation.`
        );
      }

      if (bookSelect) bookSelect.value = book.id;
      if (chapterSelect) chapterSelect.value = target.id;

      await displayBibleChapter(target.id);

      // Keep the same verse selected when it exists in the new translation.
      if (selectedVerse && verseSelect) {
        const verseExists = [...verseSelect.options].some(
          option => option.value === selectedVerse
        );
        if (verseExists) {
          verseSelect.value = selectedVerse;
          focusSelectedVerse(selectedVerse);
        }
      }

    } catch (error) {
      setReaderLoading(false);
      setReaderMessage(
        error.message || 'Unable to switch translation.'
      );
    }
  }

  /* =======================================================
     CHANGE BIBLE BOOK
     ======================================================= */

  async function changeBibleBook(bookId) {

    if (!bookId || bibleState.loading) return;

    try {

      const chapters = await loadBibleChapters(bookId);

      if (chapters[0]) {

        const select =
          document.getElementById('bibleChapter');

        if (select) {
          select.value = chapters[0].id;
        }

        await displayBibleChapter(chapters[0].id);

      }

    } catch (error) {

      setReaderMessage(
        error.message || 'Unable to load this book.'
      );

    }

  }


  /* =======================================================
     CHANGE CHAPTER
     ======================================================= */

  async function changeBibleChapter(chapterId) {

    if (!chapterId || bibleState.loading) return;

    await displayBibleChapter(chapterId);

  }


  /* =======================================================
     CHAPTER NAVIGATION
     Load the adjacent chapter, including across book boundaries.
     ======================================================= */

  async function navigateBibleChapter(direction) {
    const chapter = bibleState.currentChapter;
    if (!chapter || bibleState.loading) return;

    const target = await getAdjacentChapterId(direction);
    if (!target) return;

    try {
      const bookId = target.split('.')[0];

      if (bookId !== bibleState.currentBook) {
        await loadBibleChapters(bookId);
        const bookSelect = document.getElementById('bibleBook');
        if (bookSelect) {
          bookSelect.value = bookId;
          const bookField = bookSelect.closest('.reader-field');
          const visibleValue = bookField?.querySelector('.reader-select-value');
          const selectedOption = bookSelect.options[bookSelect.selectedIndex];
          if (visibleValue && selectedOption) {
            visibleValue.textContent = selectedOption.textContent.trim();
          }
        }
      }

      const chapterSelect = document.getElementById('bibleChapter');
      if (chapterSelect) chapterSelect.value = target;

      await displayBibleChapter(target);
    } catch (error) {
      setReaderMessage(
        error.message || `Unable to open the ${direction === 'next' ? 'next' : 'previous'} chapter.`
      );
    }
  }

  async function previousBibleChapter() {
    return navigateBibleChapter('previous');
  }

  async function nextBibleChapter() {
    return navigateBibleChapter('next');
  }

  /* =======================================================
     VERSE BOOKMARKING

     The actual database operation is supplied by app.js.
     ======================================================= */

  function setupVerseBookmarks() {

    const body = document.getElementById('readerBody');

    if (!body || body.dataset.bookmarkBound === 'true') {
      return;
    }

    body.dataset.bookmarkBound = 'true';

    body.addEventListener('click', event => {

      const row = event.target.closest('.bible-verse');

      if (!row) return;

      const number = row
        .querySelector('.bible-verse-number')
        ?.textContent
        ?.trim();

      const text = row
        .querySelector('.bible-verse-text')
        ?.textContent
        ?.trim();

      if (!number || !text) return;

      if (!confirm(
        `Bookmark verse ${number}?\n\n${text}`
      )) {
        return;
      }

      if (typeof onBookmarkVerse !== 'function') {

        toast('Bookmark service is not connected yet.');

        return;

      }

      Promise.resolve(
        onBookmarkVerse(number, text, bibleState.currentChapter)
      ).catch(error => {

        console.error('Bookmark error:', error);

        toast(error.message || 'Unable to bookmark this verse.');

      });

    });

  }


  /* =======================================================
     FONT SIZE CONTROLS
     ======================================================= */

  function updateFontSize() {

    const body = document.getElementById('readerBody');

    if (body) {
      body.style.fontSize = `${bibleState.fontSize}px`;
    }

    const display = document.getElementById('fontSize');

    if (display) {
      display.textContent = bibleState.fontSize;
    }

  }


  function increaseFontSize() {

    bibleState.fontSize = Math.min(
      30,
      bibleState.fontSize + 1
    );

    updateFontSize();

  }


  function decreaseFontSize() {

    bibleState.fontSize = Math.max(
      13,
      bibleState.fontSize - 1
    );

    updateFontSize();

  }


  function changeFontFamily(fontFamily) {

    if (!fontFamily) return;

    bibleState.fontFamily = fontFamily;

    const body = document.getElementById('readerBody');

    if (body) {
      body.style.fontFamily = `${fontFamily}, sans-serif`;
    }

  }


  /* =======================================================
     TEXT HIGHLIGHTING
     ======================================================= */

  function setupTextHighlighting() {

    const body = document.getElementById('readerBody');

    const colour = document.getElementById('highlightColor');

    if (!body || body.dataset.highlightBound === 'true') {
      return;
    }

    body.dataset.highlightBound = 'true';

    body.addEventListener('mouseup', () => {

      const selection = window.getSelection();

      if (!selection || !selection.toString().trim()) {
        return;
      }

      try {

        const range = selection.getRangeAt(0);

        if (!body.contains(range.commonAncestorContainer)) {
          return;
        }

        const mark = document.createElement('mark');

        mark.style.background =
          colour?.value || '#fff09a';

        range.surroundContents(mark);

        selection.removeAllRanges();

      } catch (error) {

        // Some selections cannot be wrapped safely.
        // The reader remains usable.

      }

    });

  }


  /* =======================================================
     BRANDED CUSTOM SELECT MENUS
     Keep native selects as the source of truth so the existing
     Bible loading logic and change handlers remain unchanged.
     ======================================================= */

  function setupBrandedReaderSelects() {
    const ids = ['bibleBook', 'bibleTranslation', 'bibleChapter', 'bibleVerse'];

    ids.forEach(id => {
      const select = document.getElementById(id);
      if (!select || select.dataset.brandedSelectReady === 'true') return;

      const field = select.closest('.reader-field');
      if (!field) return;

      select.dataset.brandedSelectReady = 'true';
      select.classList.add('reader-native-select');

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'reader-select-trigger';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-label', select.getAttribute('aria-label') || id);

      const value = document.createElement('span');
      value.className = 'reader-select-value';
      const chevron = document.createElement('span');
      chevron.className = 'reader-select-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = '';
      trigger.append(value, chevron);

      const menu = document.createElement('div');
      menu.className = 'reader-select-menu';
      menu.setAttribute('role', 'listbox');
      menu.setAttribute('aria-label', select.getAttribute('aria-label') || id);
      menu.hidden = true;
      document.body.appendChild(menu);
      field.insertBefore(trigger, select);
      field.classList.add('has-branded-select');

      const close = () => {
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        trigger.classList.remove('is-open');
      };

      const sync = () => {
        const selected = select.options[select.selectedIndex];
        value.textContent = selected ? (id === 'bibleTranslation' ? select.value.trim().toUpperCase() : selected.textContent.trim()) : 'Select';
        trigger.disabled = select.disabled;
        trigger.classList.toggle('is-disabled', select.disabled);
        menu.replaceChildren();

        [...select.options].forEach(option => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'reader-select-option';
          item.setAttribute('role', 'option');
          item.setAttribute('aria-selected', String(option.value === select.value));
          item.textContent = id === 'bibleTranslation' ? option.value.trim().toUpperCase() : option.textContent.trim();
          item.disabled = option.disabled;
          if (option.value === select.value) item.classList.add('is-selected');
          item.addEventListener('click', () => {
            if (select.disabled || option.disabled) return;
            select.value = option.value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            sync();
            close();
            trigger.focus();
          });
          menu.appendChild(item);
        });
      };

      trigger.addEventListener('click', () => {
        if (select.disabled) return;
        const opening = menu.hidden;
        document.querySelectorAll('.reader-select-menu').forEach(other => { other.hidden = true; });
        document.querySelectorAll('.reader-select-trigger').forEach(other => {
          other.setAttribute('aria-expanded', 'false');
          other.classList.remove('is-open');
        });
        if (!opening) return close();
        sync();
        const rect = trigger.getBoundingClientRect();
        menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 220) - 8)) + 'px';
        menu.style.width = rect.width + 'px';
        menu.style.top = 'auto';
        menu.style.bottom = 'auto';
        menu.hidden = false;
        const menuHeight = Math.min(menu.scrollHeight || 280, 280);
        const roomBelow = window.innerHeight - rect.bottom;
        if (roomBelow < Math.min(menuHeight, 220) && rect.top > roomBelow) {
          menu.style.bottom = (window.innerHeight - rect.top + 5) + 'px';
        } else {
          menu.style.top = (rect.bottom + 5) + 'px';
        }
        trigger.setAttribute('aria-expanded', 'true');
        trigger.classList.add('is-open');
      });

      select.addEventListener('change', sync);
      select.addEventListener('input', sync);
      new MutationObserver(sync).observe(select, { childList: true, subtree: true, attributes: true });
      sync();
    });

    if (!document.documentElement.dataset.readerSelectDismissBound) {
      document.documentElement.dataset.readerSelectDismissBound = 'true';
      document.addEventListener('click', event => {
        if (event.target.closest('.reader-select-trigger, .reader-select-menu')) return;
        document.querySelectorAll('.reader-select-menu').forEach(menu => { menu.hidden = true; });
        document.querySelectorAll('.reader-select-trigger').forEach(trigger => {
          trigger.setAttribute('aria-expanded', 'false');
          trigger.classList.remove('is-open');
        });
      });
      document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        document.querySelectorAll('.reader-select-menu').forEach(menu => { menu.hidden = true; });
        document.querySelectorAll('.reader-select-trigger').forEach(trigger => {
          trigger.setAttribute('aria-expanded', 'false');
          trigger.classList.remove('is-open');
        });
      });
      window.addEventListener('resize', () => {
        document.querySelectorAll('.reader-select-menu').forEach(menu => { menu.hidden = true; });
      });
    }
  }


  /* =======================================================
     BIND READER EVENTS
     ======================================================= */

  function bindEvents() {

    setupBrandedReaderSelects();

    const openButton = document.getElementById('openBible');

    const closeButton = document.getElementById('closeBible');

    const modal = document.getElementById('bibleModal');

    const bookSelect = document.getElementById('bibleBook');

    const chapterSelect = document.getElementById('bibleChapter');

    const verseSelect = document.getElementById('bibleVerse');

    const translationSelect = document.getElementById('bibleTranslation');

    const previousButton = document.getElementById('previousChapter');
    const nextButton = document.getElementById('nextChapter');

    const fontUp = document.getElementById('fontUp');

    const fontDown = document.getElementById('fontDown');

    const fontSelect = document.getElementById('readerFont');


    if (openButton) {
      openButton.addEventListener('click', openBibleReader);
    }

    if (closeButton) {
      closeButton.addEventListener('click', closeBibleReader);
    }

    if (modal) {

      modal.addEventListener('click', event => {

        if (event.target === modal) {
          closeBibleReader();
        }

      });

    }

    if (bookSelect) {

      bookSelect.addEventListener('change', event => {
        changeBibleBook(event.target.value);
      });

    }

    if (chapterSelect) {

      chapterSelect.addEventListener('change', event => {
        changeBibleChapter(event.target.value);
      });

    }

    if (verseSelect) {
      verseSelect.addEventListener('change', event => focusSelectedVerse(event.target.value));
    }

    if (translationSelect) {
      translationSelect.addEventListener('change', event => {
        changeBibleTranslation(event.target.value);
      });
    }

    if (previousButton) {
      previousButton.addEventListener('click', previousBibleChapter);
    }

    if (nextButton) {
      nextButton.addEventListener('click', nextBibleChapter);
    }

    if (fontUp) {
      fontUp.addEventListener('click', increaseFontSize);
    }

    if (fontDown) {
      fontDown.addEventListener('click', decreaseFontSize);
    }

    if (fontSelect) {

      fontSelect.addEventListener('change', event => {
        changeFontFamily(event.target.value);
      });

    }

    setupVerseBookmarks();

    setupTextHighlighting();

    updateFontSize();

  }


  /* =======================================================
     KEYBOARD ESCAPE
     ======================================================= */

  function handleEscape(event) {

    if (event.key !== 'Escape') return;

    const modal = document.getElementById('bibleModal');

    if (modal?.classList.contains('show')) {
      closeBibleReader();
    }

    if (typeof onEscape === 'function') {
      onEscape(event);
    }

  }


  /* =======================================================
     INITIALISE ONCE
     ======================================================= */

  function init() {

    if (initialized) return;

    initialized = true;

    bindEvents();

    document.addEventListener('keydown', handleEscape);

    // Warm the assigned chapter after initial page content settles so study rendering is instant.
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => prefetchDailyChapter(), { timeout: 1200 });
    } else {
      setTimeout(() => prefetchDailyChapter(), 700);
    }

  }


  /* =======================================================
     PUBLIC READER API

     These functions are available to js/app.js.
     ======================================================= */

  return {

    init,

    openBibleReader,
    closeBibleReader,

    loadBibleBooks,
    loadBibleChapters,
    displayBibleChapter,

    changeBibleTranslation,
    changeBibleBook,
    changeBibleChapter,

    previousBibleChapter,
    nextBibleChapter,

    formatBibleContent,

    setupVerseBookmarks,

    getState() {
      return bibleState;
    },

    getCurrentChapter() {
      return bibleState.currentChapter;
    },

    getCurrentTranslation() {
      return bibleState.translation;
    }

  };

}
