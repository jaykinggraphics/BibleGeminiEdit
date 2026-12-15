
/* =========================================================
   DAILY WORD — COMMUNITY
   File: js/features/community.js
   ========================================================= */

import { getSupabase } from '../supabase.js';

import {
  toast,
  friendlyAuthError,
  escapeHTML,
  escapeAttribute
} from '../helpers.js';


let currentUser = null;
let communityModalItems = [];
let communityModalIndex = 0;


/* =========================================================
   HELPERS
   ========================================================= */

function getElement(id) {
  return document.getElementById(id);
}


async function getCommunityUser() {
  const sb = await getSupabase();

  const { data, error } = await sb.auth.getUser();

  if (error) throw error;

  if (!data.user) {
    throw new Error('Please log in to continue.');
  }

  currentUser = data.user;

  return {
    sb,
    user: data.user
  };
}


function getVisitorLikeId() {
  const key = 'dw-community-visitor-id';

  let id = localStorage.getItem(key);

  if (!id) {
    id = crypto.randomUUID
      ? crypto.randomUUID()
      : `visitor-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    localStorage.setItem(key, id);
  }

  return id;
}


function getShareText(item) {
  return `${item.username || 'Reader'}: ${item.content}

${item.chapter_reference || 'Bible reflection'}`;
}


/* =========================================================
   COMMUNITY STYLES
   ========================================================= */

function ensureCommunityStyles() {
  if (getElement('communityFeatureStyles')) return;

  const style = document.createElement('style');

  style.id = 'communityFeatureStyles';

  style.textContent = `
    .community-entry {
      padding: 14px;
      margin: 10px 0;
      border: 1px solid var(--border,#eadfd2);
      border-radius: 14px;
      background: var(--card,#fff);
    }

    .community-author-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 7px;
    }

    .community-author {
      font-weight: 700;
      color: var(--ink,#26170f);
    }

    .community-date,
    .community-modal-meta {
      font-size: 12px;
      color: var(--muted,#806f60);
    }

    .community-reference {
      display: inline-block;
      margin: 4px 0;
      padding: 5px 9px;
      border-radius: 20px;
      background: var(--soft,#f2e6d6);
      font-size: 12px;
    }

    .community-preview {
      font-size: 13px;
      line-height: 1.6;
      margin: 8px 0;
      color: var(--ink,#26170f);
      overflow-wrap: anywhere;
    }

    .community-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 10px;
    }

    .community-action,
    .community-open {
      border: 1px solid var(--border,#eadfd2);
      background: transparent;
      color: inherit;
      border-radius: 22px;
      padding: 7px 12px;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }

    .community-action.active {
      background: #f2e6d6;
      border-color: #b8794e;
      color: #78370f;
    }

    .community-open {
      margin-top: 10px;
      border-radius: 9px;
      background: var(--soft,#f5eee5);
      font-weight: 700;
    }

    .community-modal {
      position: fixed;
      inset: 0;
      z-index: 99999;
      background: rgba(0,0,0,.62);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .community-modal.show {
      display: flex;
    }

    .community-modal-panel {
      position: relative;
      width: min(640px,100%);
      max-height: 82vh;
      overflow-y: auto;
      background: var(--card,#fff);
      color: var(--ink,#26170f);
      border-radius: 18px;
      padding: 22px;
    }

    .community-modal-close {
      position: absolute;
      right: 14px;
      top: 10px;
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 28px;
      cursor: pointer;
    }

    .community-modal-content {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      line-height: 1.8;
      margin: 18px 0;
    }

    .community-modal-nav {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin-top: 20px;
    }

    .community-modal-owner-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }

    .community-edit {
      color: #8a4b17;
    }

    .community-delete {
      color: #b3261e;
    }

    html.modal-open,
    body.modal-open {
      overflow: hidden !important;
    }

    html[data-theme="dark"] .community-entry,
    html[data-theme="dark"] .community-modal-panel {
      background: #2b1b12 !important;
      color: #fff4e8 !important;
      border-color: #5a3b28 !important;
    }

    html[data-theme="dark"] .community-author,
    html[data-theme="dark"] .community-preview,
    html[data-theme="dark"] .community-modal-content {
      color: #fff4e8 !important;
    }

    html[data-theme="dark"] .community-action,
    html[data-theme="dark"] .community-open {
      background: #382317;
      color: #fff1e4;
      border-color: #69472f;
    }

    html[data-theme="dark"] .community-action.active {
      background: #613719;
      color: #fff0dc;
    }

    @media(max-width:520px) {
      .community-modal {
        padding: 8px;
      }

      .community-modal-panel {
        padding: 18px;
      }
    }
  `;

  document.head.appendChild(style);
}


/* =========================================================
   LOAD PUBLIC REFLECTIONS
   ========================================================= */

export async function loadCommunity() {
  const list = getElement('communityList');

  if (!list) return;

  ensureCommunityStyles();

  list.textContent = 'Loading community reflections...';

  try {
    const sb = await getSupabase();

    const {
      data: posts,
      error
    } = await sb
      .from('reflections')
      .select('id,user_id,content,chapter_reference,created_at')
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;

    if (!posts?.length) {
      list.innerHTML = `
        <div class="empty-inline">
          No public reflections have been shared yet.
          Be the first to share what stood out in your reading.
        </div>
      `;

      return;
    }

    const ids = posts.map(post => post.id);

    const userIds = [
      ...new Set(posts.map(post => post.user_id))
    ];

    const [
      authorsResult,
      likesResult,
      sessionResult
    ] = await Promise.all([

      sb.from('profiles')
        .select('id,username')
        .in('id', userIds),

      sb.from('reflection_likes')
        .select('id,reflection_id,user_id,visitor_id')
        .in('reflection_id', ids),

      sb.auth.getUser()

    ]);

    if (authorsResult.error) throw authorsResult.error;
    if (likesResult.error) throw likesResult.error;

    currentUser = sessionResult.data?.user || null;

    const authors = new Map(
      (authorsResult.data || []).map(
        author => [author.id, author.username]
      )
    );

    const likes = likesResult.data || [];

    const visitorId = getVisitorLikeId();

    const viewerId = currentUser?.id || null;


    list.innerHTML = posts.map(post => {
      const username =
        authors.get(post.user_id) || 'Reader';

      const postLikes = likes.filter(
        like => like.reflection_id === post.id
      );

      const liked = viewerId
        ? postLikes.some(like => like.user_id === viewerId)
        : postLikes.some(like => like.visitor_id === visitorId);

      const preview = post.content.length > 115
        ? post.content.slice(0, 115) + '…'
        : post.content;

      return `
        <article
          class="community-entry"
          data-reflection-id="${escapeAttribute(post.id)}"
          data-user-id="${escapeAttribute(post.user_id)}"
          data-username="${escapeAttribute(username)}"
          data-content="${escapeAttribute(post.content)}"
          data-reference="${escapeAttribute(post.chapter_reference || 'Bible reflection')}"
        >

          <div class="community-author-row">
            <b class="community-author">
              ${escapeHTML(username)} dropped a reflection
            </b>

            <small class="community-date">
              ${new Date(post.created_at).toLocaleDateString()}
            </small>
          </div>

          <span class="community-reference">
            ${escapeHTML(post.chapter_reference || 'Bible reflection')}
          </span>

          <p class="community-preview">
            ${escapeHTML(preview)}
          </p>

          <div class="community-actions">

            <button
              class="community-action ${liked ? 'active' : ''}"
              data-community-action="like"
              type="button"
            >
              ♡ ${postLikes.length} Like${postLikes.length === 1 ? '' : 's'}
            </button>

            <button
              class="community-action"
              data-community-action="copy"
              type="button"
            >
              Copy
            </button>

            <button
              class="community-action"
              data-community-action="share"
              type="button"
            >
              ↗ Share
            </button>

          </div>

          <button
            class="community-open"
            data-community-open
            type="button"
          >
            Read full reflection →
          </button>

        </article>
      `;
    }).join('');

  } catch (error) {
    console.error('Community loading:', error);
    list.textContent = friendlyAuthError(error);
  }
}


/* =========================================================
   PUBLISH A REFLECTION
   ========================================================= */

export async function publishReflection() {
  const button = getElement('publishReflection');

  const content =
    getElement('communityContent')?.value.trim() || '';

  const reference =
    getElement('communityReference')?.value.trim() || '';

  if (!content || !reference) {
    toast('Enter your reflection and its Bible reference.');
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = 'Publishing...';
  }

  try {
    const { sb, user } = await getCommunityUser();

    const { error } = await sb
      .from('reflections')
      .insert({
        user_id: user.id,
        content,
        chapter_reference: reference,
        is_public: true
      });

    if (error) throw error;

    getElement('communityContent').value = '';

    toast('Your reflection has been shared.');

    await loadCommunity();

  } catch (error) {
    toast(friendlyAuthError(error));

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Share reflection';
    }
  }
}


/* =========================================================
   COMMUNITY REFLECTION MODAL
   ========================================================= */

function createCommunityModal() {
  let modal = getElement('communityReflectionModal');

  if (modal) return modal;

  modal = document.createElement('div');

  modal.id = 'communityReflectionModal';
  modal.className = 'community-modal';

  modal.innerHTML = `
    <section
      class="community-modal-panel"
      role="dialog"
      aria-modal="true"
      aria-label="Community reflection"
    >

      <button
        class="community-modal-close"
        type="button"
        aria-label="Close"
      >
        ×
      </button>

      <div
        class="community-modal-meta"
        id="communityModalCounter"
      ></div>

      <h2 id="communityModalAuthor"></h2>

      <span
        class="community-reference"
        id="communityModalReference"
      ></span>

      <div
        class="community-modal-content"
        id="communityModalText"
      ></div>

      <div
        class="community-actions"
        id="communityModalActions"
      ></div>

      <div
        class="community-modal-owner-actions"
        id="communityModalOwnerActions"
      ></div>

      <div class="community-modal-nav">

        <button
          class="secondary-btn"
          id="communityPrev"
          type="button"
        >
          ← Previous
        </button>

        <button
          class="secondary-btn"
          id="communityNext"
          type="button"
        >
          Next →
        </button>

      </div>

    </section>
  `;

  document.body.appendChild(modal);

  modal.querySelector('.community-modal-close')
    .addEventListener('click', closeCommunityReflection);

  modal.addEventListener('click', event => {
    if (event.target === modal) {
      closeCommunityReflection();
    }
  });

  modal.addEventListener('click', handleCommunityAction);

  modal.querySelector('#communityPrev')
    .addEventListener('click', () => {
      showCommunityReflection(
        Math.max(0, communityModalIndex - 1)
      );
    });

  modal.querySelector('#communityNext')
    .addEventListener('click', () => {
      showCommunityReflection(
        Math.min(
          communityModalItems.length - 1,
          communityModalIndex + 1
        )
      );
    });

  const panel = modal.querySelector('.community-modal-panel');

  let touchStartX = 0;

  panel.addEventListener('touchstart', event => {
    touchStartX = event.changedTouches[0].screenX;
  }, { passive: true });

  panel.addEventListener('touchend', event => {
    const difference =
      event.changedTouches[0].screenX - touchStartX;

    if (Math.abs(difference) > 55) {
      showCommunityReflection(
        Math.max(
          0,
          Math.min(
            communityModalItems.length - 1,
            communityModalIndex + (difference < 0 ? 1 : -1)
          )
        )
      );
    }
  }, { passive: true });

  return modal;
}


function openCommunityReflection(entry) {
  const all = [
    ...document.querySelectorAll(
      '.community-entry[data-reflection-id]'
    )
  ];

  const index = all.indexOf(entry);

  if (index < 0) return;

  communityModalItems = all;

  const modal = createCommunityModal();

  showCommunityReflection(index);

  modal.classList.add('show');

  document.documentElement.classList.add('modal-open');
  document.body.classList.add('modal-open');
}


function closeCommunityReflection() {
  const modal = getElement('communityReflectionModal');

  if (modal) modal.classList.remove('show');

  document.documentElement.classList.remove('modal-open');
  document.body.classList.remove('modal-open');
}


function showCommunityReflection(index) {
  communityModalIndex = index;

  const entry = communityModalItems[index];

  const modal = getElement('communityReflectionModal');

  if (!entry || !modal) return;

  modal.querySelector('#communityModalCounter').textContent =
    `Reflection ${index + 1} of ${communityModalItems.length}`;

  modal.querySelector('#communityModalAuthor').textContent =
    `${entry.dataset.username} dropped a reflection`;

  modal.querySelector('#communityModalReference').textContent =
    entry.dataset.reference;

  modal.querySelector('#communityModalText').textContent =
    entry.dataset.content;

  modal.querySelector('#communityPrev').disabled = index === 0;

  modal.querySelector('#communityNext').disabled =
    index === communityModalItems.length - 1;

  const actions = modal.querySelector('#communityModalActions');

  actions.dataset.reflectionId = entry.dataset.reflectionId;

  actions.innerHTML = `
    <button class="community-action" data-community-action="like" type="button">
      ♡ Like
    </button>

    <button class="community-action" data-community-action="copy" type="button">
      Copy
    </button>

    <button class="community-action" data-community-action="share" type="button">
      ↗ Share
    </button>
  `;

  const ownerActions = modal.querySelector('#communityModalOwnerActions');

  const isOwner =
    !!currentUser && entry.dataset.userId === currentUser.id;

  ownerActions.dataset.reflectionId = entry.dataset.reflectionId;

  ownerActions.innerHTML = isOwner
    ? `
      <button
        class="community-action community-edit"
        data-community-owner="edit"
        type="button"
      >
        Edit reflection
      </button>

      <button
        class="community-action community-delete"
        data-community-owner="delete"
        type="button"
      >
        Delete reflection
      </button>
    `
    : '';
}


/* =========================================================
   LIKE, COPY AND SHARE
   ========================================================= */

async function handleCommunityAction(event) {
  const openButton = event.target.closest('[data-community-open]');

  if (openButton) {
    const entry = openButton.closest('.community-entry');

    if (entry) openCommunityReflection(entry);

    return;
  }

  const button = event.target.closest('[data-community-action]');

  if (!button) return;

  const modalActions = button.closest('#communityModalActions');

  const entry = button.closest('.community-entry');

  const id =
    modalActions?.dataset.reflectionId ||
    entry?.dataset.reflectionId;

  if (!id) return;

  const source = entry || communityModalItems.find(
    item => item.dataset.reflectionId === id
  );

  if (!source) return;

  event.stopPropagation();

  const action = button.dataset.communityAction;

  const shareText = getShareText({
    username: source.dataset.username,
    content: source.dataset.content,
    chapter_reference: source.dataset.reference
  });


  if (action === 'copy') {
    try {
      await navigator.clipboard.writeText(shareText);
      toast('Reflection copied.');
    } catch {
      toast('Copy is unavailable in this browser.');
    }

    return;
  }


  if (action === 'share') {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Bible reflection',
          text: shareText
        });
      } catch (error) {
        if (error.name !== 'AbortError') {
          window.open(
            `https://wa.me/?text=${encodeURIComponent(shareText)}`,
            '_blank',
            'noopener'
          );
        }
      }
    } else {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(shareText)}`,
        '_blank',
        'noopener'
      );
    }

    return;
  }


  if (action === 'like') {
    await toggleReflectionLike(id);
  }
}


async function toggleReflectionLike(reflectionId) {
  try {
    const sb = await getSupabase();

    const { data: sessionData, error: sessionError } =
      await sb.auth.getSession();

    if (sessionError) throw sessionError;

    const user = sessionData.session?.user || null;

    const visitorId = getVisitorLikeId();

    let query = sb
      .from('reflection_likes')
      .select('id')
      .eq('reflection_id', reflectionId);

    query = user
      ? query.eq('user_id', user.id)
      : query.eq('visitor_id', visitorId);

    const {
      data: existing,
      error: findError
    } = await query.maybeSingle();

    if (findError) throw findError;

    if (existing) {
      const { error } = await sb
        .from('reflection_likes')
        .delete()
        .eq('id', existing.id);

      if (error) throw error;

    } else {
      const { error } = await sb
        .from('reflection_likes')
        .insert(
          user
            ? {
                reflection_id: reflectionId,
                user_id: user.id,
                visitor_id: null
              }
            : {
                reflection_id: reflectionId,
                user_id: null,
                visitor_id: visitorId
              }
        );

      if (error) throw error;
    }

    await loadCommunity();

    if (
      getElement('communityReflectionModal')
        ?.classList.contains('show')
    ) {
      communityModalItems = [
        ...document.querySelectorAll(
          '.community-entry[data-reflection-id]'
        )
      ];

      const index = communityModalItems.findIndex(
        item => item.dataset.reflectionId === reflectionId
      );

      if (index >= 0) showCommunityReflection(index);
      else closeCommunityReflection();
    }

  } catch (error) {
    toast(friendlyAuthError(error));
  }
}


/* =========================================================
   EDIT AND DELETE OWN REFLECTIONS
   ========================================================= */

async function handleCommunityOwnerAction(button) {
  const action = button.dataset.communityOwner;

  const modal = getElement('communityReflectionModal');

  const id = modal
    ?.querySelector('#communityModalOwnerActions')
    ?.dataset.reflectionId;

  const entry = communityModalItems.find(
    item => item.dataset.reflectionId === id
  );

  if (
    !entry ||
    !currentUser ||
    entry.dataset.userId !== currentUser.id
  ) {
    toast('You can only manage your own reflections.');
    return;
  }

  const sb = await getSupabase();


  if (action === 'delete') {
    if (!confirm('Delete this reflection permanently?')) return;

    const { error } = await sb
      .from('reflections')
      .delete()
      .eq('id', id)
      .eq('user_id', currentUser.id);

    if (error) {
      toast(friendlyAuthError(error));
      return;
    }

    closeCommunityReflection();

    toast('Your reflection has been deleted.');

    await loadCommunity();

    return;
  }


  if (action === 'edit') {
    const reference = prompt(
      'Edit the Bible reference:',
      entry.dataset.reference
    );

    if (reference === null) return;

    const content = prompt(
      'Edit your reflection:',
      entry.dataset.content
    );

    if (content === null) return;

    if (!reference.trim() || !content.trim()) {
      toast('Both the Bible reference and reflection are required.');
      return;
    }

    const { error } = await sb
      .from('reflections')
      .update({
        chapter_reference: reference.trim(),
        content: content.trim()
      })
      .eq('id', id)
      .eq('user_id', currentUser.id);

    if (error) {
      toast(friendlyAuthError(error));
      return;
    }

    toast('Your reflection has been updated.');

    await loadCommunity();

    communityModalItems = [
      ...document.querySelectorAll(
        '.community-entry[data-reflection-id]'
      )
    ];

    const index = communityModalItems.findIndex(
      item => item.dataset.reflectionId === id
    );

    if (index >= 0) {
      showCommunityReflection(index);
    } else {
      closeCommunityReflection();
    }
  }
}


/* =========================================================
   INITIALISE COMMUNITY
   ========================================================= */

export function initCommunity() {
  ensureCommunityStyles();

  const list = getElement('communityList');

  if (list && !list.dataset.communityBound) {
    list.dataset.communityBound = 'true';

    list.addEventListener('click', handleCommunityAction);
  }

  const publishButton = getElement('publishReflection');

  if (publishButton && !publishButton.dataset.communityBound) {
    publishButton.dataset.communityBound = 'true';

    publishButton.addEventListener('click', publishReflection);
  }

  const modal = getElement('communityReflectionModal');

  if (modal && !modal.dataset.communityBound) {
    modal.dataset.communityBound = 'true';

    modal.addEventListener('click', handleCommunityAction);
  }

  if (list) loadCommunity();
}
