
/* =========================================================
   DAILY WORD — PRIVATE NOTES
   File: js/features/notes.js

   Handles:
   - Loading private notes
   - Creating notes
   - Editing notes
   - Deleting notes
   - Searching notes
   - Displaying notes by date

   ========================================================= */

import { getSupabase } from '../supabase.js';

import {
  toast,
  friendlyAuthError,
  escapeHTML
} from '../helpers.js';

import {
  getStudyDetails
} from '../bible/reading-plan.js';


/* =========================================================
   STATE
   ========================================================= */

let currentNotes = [];

let currentEditingNote = null;


/* =========================================================
   HELPERS
   ========================================================= */

function getElement(id) {
  return document.getElementById(id);
}


function setText(id, value) {
  const element = getElement(id);

  if (element) {
    element.textContent = value;
  }
}


async function getCurrentUser() {

  const sb = await getSupabase();

  const {
    data,
    error
  } = await sb.auth.getSession();

  if (error) throw error;

  const user = data.session?.user;

  if (!user) {
    throw new Error('Please log in to access your notes.');
  }

  return {
    sb,
    user
  };

}


/* =========================================================
   LOAD ALL PRIVATE NOTES
   ========================================================= */

export async function loadNotesPage() {

  const container = getElement('notesList');

  if (!container) return;

  container.innerHTML = '<p>Loading your notes...</p>';

  try {

    const {
      sb,
      user
    } = await getCurrentUser();

    const {
      data,
      error
    } = await sb
      .from('notes')
      .select('id,study_date,chapter_reference,content,updated_at')
      .eq('user_id', user.id)
      .order('study_date', {
        ascending: false
      });

    if (error) throw error;

    currentNotes = data || [];

    renderNotes(currentNotes);

    setText(
      'notesCount',
      String(currentNotes.length)
    );

  } catch (error) {

    console.error('Load notes:', error);

    container.textContent =
      friendlyAuthError(error);

  }

}


/* =========================================================
   DISPLAY NOTES
   ========================================================= */

function renderNotes(notes) {

  const container = getElement('notesList');

  if (!container) return;

  if (!notes.length) {

    container.innerHTML = `
      <div class="empty-inline">
        <h3>No notes yet</h3>
        <p>
          Your private Bible study notes will appear here
          after you save them.
        </p>
      </div>
    `;

    return;

  }

  container.innerHTML = notes.map(note => `

    <article
      class="note-card"
      data-note-id="${escapeHTML(note.id)}"
    >

      <div class="note-card-header">

        <div>

          <span class="note-reference">
            ${escapeHTML(
              note.chapter_reference || 'Bible study'
            )}
          </span>

          <small class="note-date">
            ${escapeHTML(note.study_date || '')}
          </small>

        </div>

        <div class="note-actions">

          <button
            type="button"
            class="secondary-btn"
            data-note-action="edit"
            data-note-id="${escapeHTML(note.id)}"
          >
            Edit
          </button>

          <button
            type="button"
            class="secondary-btn"
            data-note-action="delete"
            data-note-id="${escapeHTML(note.id)}"
          >
            Delete
          </button>

        </div>

      </div>

      <p class="note-content">
        ${escapeHTML(note.content).replace(/\n/g, '<br>')}
      </p>

    </article>

  `).join('');

}


/* =========================================================
   SAVE A NEW NOTE
   ========================================================= */

export async function saveNote() {

  const contentInput = getElement('noteContent');

  const referenceInput = getElement('noteReference');

  const button = getElement('saveNote');

  const content = contentInput?.value.trim() || '';

  const reference = referenceInput?.value.trim() || '';

  if (!content) {

    toast('Write something before saving your note.');

    return;

  }

  if (!reference) {

    toast('Enter the Bible chapter reference.');

    return;

  }

  if (button) {

    button.disabled = true;

    button.textContent = 'Saving...';

  }

  try {

    const {
      sb,
      user
    } = await getCurrentUser();

    const {
      error
    } = await sb
      .from('notes')
      .insert({

        user_id: user.id,

        study_date: getStudyDetails().studyDate,

        chapter_reference: reference,

        content

      });

    if (error) throw error;

    if (contentInput) contentInput.value = '';

    if (referenceInput) referenceInput.value = '';

    toast('Your note has been saved.');

    await loadNotesPage();

  } catch (error) {

    console.error('Save note:', error);

    toast(friendlyAuthError(error));

  } finally {

    if (button) {

      button.disabled = false;

      button.textContent = 'Save note';

    }

  }

}


/* =========================================================
   EDIT NOTE
   ========================================================= */

async function editNote(noteId) {

  const note = currentNotes.find(
    item => String(item.id) === String(noteId)
  );

  if (!note) return;

  const reference = prompt(
    'Edit the Bible reference:',
    note.chapter_reference || ''
  );

  if (reference === null) return;

  const content = prompt(
    'Edit your note:',
    note.content || ''
  );

  if (content === null) return;

  if (!reference.trim() || !content.trim()) {

    toast('Both the reference and note are required.');

    return;

  }

  try {

    const {
      sb,
      user
    } = await getCurrentUser();

    const {
      error
    } = await sb
      .from('notes')
      .update({

        chapter_reference: reference.trim(),

        content: content.trim(),

        updated_at: new Date().toISOString()

      })
      .eq('id', noteId)
      .eq('user_id', user.id);

    if (error) throw error;

    toast('Your note has been updated.');

    await loadNotesPage();

  } catch (error) {

    console.error('Edit note:', error);

    toast(friendlyAuthError(error));

  }

}


/* =========================================================
   DELETE NOTE
   ========================================================= */

async function deleteNote(noteId) {

  const confirmed = confirm(
    'Are you sure you want to delete this note permanently?'
  );

  if (!confirmed) return;

  try {

    const {
      sb,
      user
    } = await getCurrentUser();

    const {
      error
    } = await sb
      .from('notes')
      .delete()
      .eq('id', noteId)
      .eq('user_id', user.id);

    if (error) throw error;

    toast('Your note has been deleted.');

    await loadNotesPage();

  } catch (error) {

    console.error('Delete note:', error);

    toast(friendlyAuthError(error));

  }

}


/* =========================================================
   SEARCH NOTES
   ========================================================= */

export function searchNotes(searchTerm) {

  const query = String(searchTerm || '')
    .trim()
    .toLowerCase();

  if (!query) {

    renderNotes(currentNotes);

    return;

  }

  const filtered = currentNotes.filter(note => {

    const content = String(note.content || '').toLowerCase();

    const reference = String(
      note.chapter_reference || ''
    ).toLowerCase();

    const date = String(
      note.study_date || ''
    ).toLowerCase();

    return (
      content.includes(query) ||
      reference.includes(query) ||
      date.includes(query)
    );

  });

  renderNotes(filtered);

}


/* =========================================================
   EVENT HANDLERS
   ========================================================= */

function setupNoteEvents() {

  const saveButton = getElement('saveNote');

  if (saveButton && !saveButton.dataset.notesBound) {

    saveButton.dataset.notesBound = 'true';

    saveButton.addEventListener('click', saveNote);

  }


  const searchInput = getElement('notesSearch');

  if (searchInput && !searchInput.dataset.notesBound) {

    searchInput.dataset.notesBound = 'true';

    searchInput.addEventListener('input', event => {

      searchNotes(event.target.value);

    });

  }


  const notesList = getElement('notesList');

  if (notesList && !notesList.dataset.notesBound) {

    notesList.dataset.notesBound = 'true';

    notesList.addEventListener('click', event => {

      const button = event.target.closest(
        '[data-note-action]'
      );

      if (!button) return;

      const noteId = button.dataset.noteId;

      if (button.dataset.noteAction === 'edit') {

        editNote(noteId);

      }

      if (button.dataset.noteAction === 'delete') {

        deleteNote(noteId);

      }

    });

  }

}


/* =========================================================
   DAILY STUDY NOTE SUPPORT
   ========================================================= */

export async function loadDailyNote() {

  const textarea = getElement('dailyNote');

  if (!textarea) return;

  try {

    const {
      sb,
      user
    } = await getCurrentUser();

    const {
      studyDate,
      chapter
    } = getStudyDetails();

    const {
      data,
      error
    } = await sb
      .from('notes')
      .select('id,content')
      .eq('user_id', user.id)
      .eq('study_date', studyDate)
      .eq('chapter_reference', chapter)
      .maybeSingle();

    if (error) throw error;

    textarea.value = data?.content || '';

  } catch (error) {

    console.error('Load daily note:', error);

    toast(friendlyAuthError(error));

  }

}


/* =========================================================
   SAVE DAILY STUDY NOTE
   ========================================================= */

export async function saveDailyNote() {

  const textarea = getElement('dailyNote');

  const button = getElement('saveDailyNote');

  const content = textarea?.value.trim() || '';

  if (!content) {

    toast('Write your study note before saving.');

    return;

  }

  if (button) {

    button.disabled = true;

    button.textContent = 'Saving...';

  }

  try {

    const {
      sb,
      user
    } = await getCurrentUser();

    const {
      studyDate,
      chapter
    } = getStudyDetails();

    const {
      data: existing,
      error: findError
    } = await sb
      .from('notes')
      .select('id')
      .eq('user_id', user.id)
      .eq('study_date', studyDate)
      .eq('chapter_reference', chapter)
      .maybeSingle();

    if (findError) throw findError;

    let result;

    if (existing) {

      result = await sb
        .from('notes')
        .update({

          content,

          updated_at: new Date().toISOString()

        })
        .eq('id', existing.id)
        .eq('user_id', user.id);

    } else {

      result = await sb
        .from('notes')
        .insert({

          user_id: user.id,

          study_date: studyDate,

          chapter_reference: chapter,

          content

        });

    }

    if (result.error) throw result.error;

    toast('Your study note has been saved.');

    await loadDailyNote();

  } catch (error) {

    console.error('Save daily note:', error);

    toast(friendlyAuthError(error));

  } finally {

    if (button) {

      button.disabled = false;

      button.textContent = 'Save note';

    }

  }

}


/* =========================================================
   INITIALISE NOTES
   ========================================================= */

export function initNotes() {

  setupNoteEvents();

  if (getElement('notesList')) {

    loadNotesPage();

  }

  if (getElement('dailyNote')) {

    loadDailyNote();

  }

}


/* =========================================================
   PUBLIC API
   ========================================================= */

export {
  editNote,
  deleteNote
};
