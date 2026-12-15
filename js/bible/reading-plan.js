
/* =========================================================
   DAILY WORD — 2027 BIBLE READING PLAN
   File: js/bible/reading-plan.js

   Handles:
   - The complete 66-book Bible reading sequence
   - 365 daily chapter assignments
   - Monthly reading ranges
   - Daily study date and chapter references
   - Africa/Lagos date calculations
   ========================================================= */


/* =========================================================
   BIBLE BOOKS AND CHAPTER COUNTS
   ========================================================= */

export const BIBLE_BOOKS = [
  ['Genesis', 50],
  ['Exodus', 40],
  ['Leviticus', 27],
  ['Numbers', 36],
  ['Deuteronomy', 34],
  ['Joshua', 24],
  ['Judges', 21],
  ['Ruth', 4],
  ['1 Samuel', 31],
  ['2 Samuel', 24],
  ['1 Kings', 22],
  ['2 Kings', 25],
  ['1 Chronicles', 29],
  ['2 Chronicles', 36],
  ['Ezra', 10],
  ['Nehemiah', 13],
  ['Esther', 10],
  ['Job', 42],
  ['Psalms', 150],
  ['Proverbs', 31],
  ['Ecclesiastes', 12],
  ['Song of Solomon', 8],
  ['Isaiah', 66],
  ['Jeremiah', 52],
  ['Lamentations', 5],
  ['Ezekiel', 48],
  ['Daniel', 12],
  ['Hosea', 14],
  ['Joel', 3],
  ['Amos', 9],
  ['Obadiah', 1],
  ['Jonah', 4],
  ['Micah', 7],
  ['Nahum', 3],
  ['Habakkuk', 3],
  ['Zephaniah', 3],
  ['Haggai', 2],
  ['Zechariah', 14],
  ['Malachi', 4],
  ['Matthew', 28],
  ['Mark', 16],
  ['Luke', 24],
  ['John', 21],
  ['Acts', 28],
  ['Romans', 16],
  ['1 Corinthians', 16],
  ['2 Corinthians', 13],
  ['Galatians', 6],
  ['Ephesians', 6],
  ['Philippians', 4],
  ['Colossians', 4],
  ['1 Thessalonians', 5],
  ['2 Thessalonians', 3],
  ['1 Timothy', 6],
  ['2 Timothy', 4],
  ['Titus', 3],
  ['Philemon', 1],
  ['Hebrews', 13],
  ['James', 5],
  ['1 Peter', 5],
  ['2 Peter', 3],
  ['1 John', 5],
  ['2 John', 1],
  ['3 John', 1],
  ['Jude', 1],
  ['Revelation', 22]
];


/* =========================================================
   MONTHS AND EXISTING MONTH COLOURS
   ========================================================= */

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export const MONTH_STYLES = [
  '#9a4514,#401b09',
  '#005440,#002d25',
  '#075a55,#002f2d',
  '#456719,#1d3009',
  '#86500f,#3c1d08',
  '#a53616,#43180b',
  '#46413d,#201e1c',
  '#244d79,#102944',
  '#6a3c76,#2c1839',
  '#7b4c20,#35200d',
  '#245b66,#102c36',
  '#385c35,#1c321d'
];


/* =========================================================
   PLAN CONFIGURATION
   ========================================================= */

export const PLAN_YEAR = 2027;
export const PLAN_DAYS = 365;
export const PLAN_TIME_ZONE = 'Africa/Lagos';


/* =========================================================
   GET CURRENT DATE IN AFRICA/LAGOS
   ========================================================= */

export function getLagosDate() {

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PLAN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const values = {};

  parts.forEach(part => {
    values[part.type] = part.value;
  });

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day)
  };
}


/* =========================================================
   GET CHAPTER ASSIGNED TO A PARTICULAR DAY

   Day 1   = Genesis 1
   Day 2   = Genesis 2
   ...
   ========================================================= */

export function chapterAt(dayNumber) {

  let remaining = Number(dayNumber);

  if (
    !Number.isInteger(remaining) ||
    remaining < 1 ||
    remaining > PLAN_DAYS
  ) {
    return 'End of reading plan';
  }

  for (const [book, chapterCount] of BIBLE_BOOKS) {

    if (remaining <= chapterCount) {
      return `${book} ${remaining}`;
    }

    remaining -= chapterCount;
  }

  return 'End of reading plan';
}


/* =========================================================
   GET DAY NUMBER FROM A DATE
   ========================================================= */

export function getPlanDayNumber(year, month, day) {

  const date = new Date(
    Date.UTC(year, month - 1, day)
  );

  const start = new Date(
    Date.UTC(PLAN_YEAR, 0, 1)
  );

  return Math.floor(
    (date - start) / 86400000
  ) + 1;
}


/* =========================================================
   GET TODAY'S ASSIGNED CHAPTER

   The plan follows Africa/Lagos calendar dates.
   Outside 2027, the fallback is Genesis 1.
   ========================================================= */

export function todayPlanReference() {

  const today = getLagosDate();

  if (today.year !== PLAN_YEAR) {
    return 'Genesis 1';
  }

  const dayNumber = getPlanDayNumber(
    today.year,
    today.month,
    today.day
  );

  if (
    dayNumber < 1 ||
    dayNumber > PLAN_DAYS
  ) {
    return 'Genesis 1';
  }

  return chapterAt(dayNumber);
}


/* =========================================================
   GET THE READING RANGE FOR A MONTH
   ========================================================= */

export function rangeForMonth(monthIndex) {

  const index = Number(monthIndex);

  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index > 11
  ) {
    return '';
  }

  const days = new Date(
    PLAN_YEAR,
    index + 1,
    0
  ).getDate();

  const firstDay = getPlanDayNumber(
    PLAN_YEAR,
    index + 1,
    1
  );

  const lastDay = getPlanDayNumber(
    PLAN_YEAR,
    index + 1,
    days
  );

  const firstChapter = chapterAt(firstDay);
  const lastChapter = chapterAt(lastDay);

  return `${firstChapter} → ${lastChapter} · ${days} days`;
}


/* =========================================================
   GET DETAILS FOR THE SELECTED DAILY STUDY

   URL parameters:
   ?m=0&d=1

   m = zero-based month index
   d = day of the month
   ========================================================= */

export function getStudyDetails(search = window.location.search) {

  const params = new URLSearchParams(search);

  const rawMonth = Number(params.get('m') ?? 0);
  const rawDay = Number(params.get('d') ?? 1);

  const monthIndex = Number.isFinite(rawMonth)
    ? Math.max(0, Math.min(11, rawMonth))
    : 0;

  const daysInMonth = new Date(
    PLAN_YEAR,
    monthIndex + 1,
    0
  ).getDate();

  const day = Number.isFinite(rawDay)
    ? Math.max(1, Math.min(daysInMonth, rawDay))
    : 1;

  const studyDate =
    `${PLAN_YEAR}-` +
    `${String(monthIndex + 1).padStart(2, '0')}-` +
    `${String(day).padStart(2, '0')}`;

  const dayNumber = getPlanDayNumber(
    PLAN_YEAR,
    monthIndex + 1,
    day
  );

  return {
    mi: monthIndex,
    d: day,
    studyDate,
    dayNumber,
    chapter: chapterAt(dayNumber)
  };
}


/* =========================================================
   DETERMINE THE LAST AVAILABLE MONTH

   A month becomes available when its first day arrives
   in Africa/Lagos.

   The existing test account access can be preserved by
   passing its email to isTestAccess().
   ========================================================= */

export function isTestAccess(email) {

  return String(email || '').trim().toLowerCase() ===
    'joshuaiyanu249@gmail.com';

}


export function getAvailableMonthIndex(email = '') {

  if (isTestAccess(email)) {
    return 11;
  }

  const today = getLagosDate();

  if (today.year < PLAN_YEAR) {
    return -1;
  }

  if (today.year > PLAN_YEAR) {
    return 11;
  }

  return today.month - 1;

}


/* =========================================================
   CHECK WHETHER A MONTH IS AVAILABLE
   ========================================================= */

export function isMonthAvailable(monthIndex, email = '') {

  const index = Number(monthIndex);

  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index > 11
  ) {
    return false;
  }

  return index <= getAvailableMonthIndex(email);

}
