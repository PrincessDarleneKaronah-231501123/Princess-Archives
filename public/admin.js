'use strict';

(() => {
  const loginView = document.getElementById('loginView');
  const dashboardView = document.getElementById('dashboardView');
  const adminHeaderActions = document.getElementById('adminHeaderActions');

  const loginForm = document.getElementById('loginForm');
  const passwordInput = document.getElementById('passwordInput');
  const togglePwBtn = document.getElementById('togglePwBtn');
  const loginBtn = document.getElementById('loginBtn');
  const loginError = document.getElementById('loginError');

  const refreshBtn = document.getElementById('refreshBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  const statTotal = document.getElementById('statTotal');
  const statPhotos = document.getElementById('statPhotos');
  const statLatest = document.getElementById('statLatest');

  const searchInput = document.getElementById('searchInput');
  const filterButtons = Array.from(document.querySelectorAll('[data-filter]'));
  const viewButtons = Array.from(document.querySelectorAll('[data-view]'));
  const entriesContainer = document.getElementById('entriesContainer');

  const detailModal = document.getElementById('detailModal');
  const modalBody = document.getElementById('modalBody');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const toast = document.getElementById('toast');

  let allSubmissions = [];
  let currentFilter = 'all';
  let currentView = 'scrapbook';
  let toastTimer = null;

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatDate(iso, short = false) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      return d.toLocaleString(
        undefined,
        short
          ? { month: 'short', day: 'numeric', year: 'numeric' }
          : { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      );
    } catch {
      return iso;
    }
  }

  function formatBytes(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function showLoginState() {
    loginView.hidden = false;
    dashboardView.hidden = true;
    adminHeaderActions.hidden = true;
    allSubmissions = [];
    closeModal();
  }

  function showDashboardState() {
    loginView.hidden = true;
    dashboardView.hidden = false;
    adminHeaderActions.hidden = false;
  }

  function getFilteredSubmissions() {
    const q = searchInput.value.trim().toLowerCase();
    return allSubmissions.filter((item) => {
      if (currentFilter === 'photos' && !item.photoUrl) return false;
      if (currentFilter === 'skipped' && item.photoUrl) return false;
      if (!q) return true;
      const hay = [
        item.name,
        item.dossierCode,
        item.photoCaption,
        item.skipReason,
        item.review2026,
        item.sayItWithChest,
        item.oneLastThing,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderEntries() {
    entriesContainer.replaceChildren();
    const list = getFilteredSubmissions();

    if (allSubmissions.length === 0) {
      const empty = el('div', 'empty-vault');
      empty.appendChild(el('h3', '', 'The vault is quiet — for now.'));
      empty.appendChild(
        el(
          'p',
          '',
          'Share the main link with your friends. As soon as someone seals their archive, their dossier will appear right here.'
        )
      );
      entriesContainer.appendChild(empty);
      return;
    }

    if (list.length === 0) {
      const empty = el('div', 'empty-vault');
      empty.appendChild(el('h3', '', 'No matching entries.'));
      empty.appendChild(el('p', '', 'Try clearing your search or switching filters.'));
      entriesContainer.appendChild(empty);
      return;
    }

    if (currentView === 'scrapbook') {
      const grid = el('div', 'scrapbook-grid');
      list.forEach((item) => {
        const card = el('article', 'entry-card');
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Open dossier for ${item.name}`);

        card.appendChild(el('div', 'entry-tape'));

        if (item.photoUrl) {
          // Polaroid frame visually grouping photo + handwritten inside-joke caption
          const polaroidUnit = el('div', 'entry-polaroid-unit');
          const photoBox = el('div', 'entry-photo-box');
          const img = el('img');
          img.src = item.photoUrl;
          img.alt = item.photoCaption || `Photo from ${item.name}`;
          img.loading = 'lazy';
          photoBox.appendChild(img);
          polaroidUnit.appendChild(photoBox);

          if (item.photoCaption) {
            polaroidUnit.appendChild(el('p', 'entry-polaroid-caption', `"${item.photoCaption}"`));
          } else {
            polaroidUnit.appendChild(
              el('p', 'entry-polaroid-caption entry-polaroid-caption--muted', 'no inside joke written')
            );
          }
          card.appendChild(polaroidUnit);
        } else if (item.skipReason) {
          const skipNote = el('div', 'entry-skip-note');
          skipNote.appendChild(el('span', 'entry-skip-label', 'Skipped photo · Their defense'));
          skipNote.appendChild(el('p', 'entry-skip-text', `"${item.skipReason}"`));
          card.appendChild(skipNote);
        } else {
          const photoBox = el('div', 'entry-photo-box');
          photoBox.appendChild(el('div', 'entry-photo-placeholder', 'no photo attached'));
          card.appendChild(photoBox);
        }

        const meta = el('div', 'entry-meta');
        meta.appendChild(el('span', 'entry-code', item.dossierCode));
        meta.appendChild(el('span', '', formatDate(item.createdAt, true)));
        card.appendChild(meta);

        card.appendChild(el('h3', 'entry-name', item.name));

        const previewText =
          item.sayItWithChest ||
          item.review2026 ||
          item.oneLastThing ||
          (item.photoUrl ? item.photoCaption : item.skipReason) ||
          '(Sealed with no written note.)';
        card.appendChild(el('p', 'entry-snippet', previewText));

        const footer = el('div', 'entry-card-footer');
        footer.appendChild(
          el('span', '', item.photoUrl ? 'Polaroid + Caption' : item.skipReason ? 'Skip Defense Filed' : 'Notes Only')
        );
        footer.appendChild(el('span', '', 'Open Dossier →'));
        card.appendChild(footer);

        const open = () => openModal(item);
        card.addEventListener('click', open);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        });

        grid.appendChild(card);
      });
      entriesContainer.appendChild(grid);
      return;
    }

    // Ledger view
    const wrap = el('div', 'ledger-wrap');
    const table = el('table', 'ledger-table');
    const thead = el('thead');
    const headRow = el('tr');
    ['Photo', 'Contributor', 'Dossier', 'Sealed On', '2026 Review'].forEach((label) => {
      headRow.appendChild(el('th', '', label));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el('tbody');
    list.forEach((item) => {
      const tr = el('tr');
      const tdPhoto = el('td');
      if (item.photoUrl) {
        const img = el('img', 'ledger-thumb');
        img.src = item.photoUrl;
        img.alt = '';
        tdPhoto.appendChild(img);
      } else if (item.skipReason) {
        tdPhoto.appendChild(el('span', 'badge-skipped', 'Skipped'));
      } else {
        tdPhoto.textContent = '—';
      }
      tr.appendChild(tdPhoto);

      tr.appendChild(el('td', 'ledger-name', item.name));
      const tdCode = el('td');
      tdCode.appendChild(el('span', 'entry-code', item.dossierCode));
      tr.appendChild(tdCode);

      tr.appendChild(el('td', '', formatDate(item.createdAt)));
      const snippet = item.review2026
        ? item.review2026.slice(0, 88) + (item.review2026.length > 88 ? '…' : '')
        : '—';
      tr.appendChild(el('td', '', snippet));

      tr.addEventListener('click', () => openModal(item));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    entriesContainer.appendChild(wrap);
  }

  function addAnswerBlock(parent, label, text) {
    const block = el('div', 'dossier-answer');
    block.appendChild(el('div', 'dossier-answer-label', label));
    const p = el('p', 'dossier-answer-text' + (text ? '' : ' dossier-answer-empty'));
    p.textContent = text || 'Left blank.';
    block.appendChild(p);
    parent.appendChild(block);
  }

  function openModal(item) {
    modalBody.replaceChildren();

    const header = el('div', 'modal-header');
    header.appendChild(el('span', 'entry-code', item.dossierCode));
    const heading = el('h2', 'modal-name', item.name);
    heading.id = 'modalName';
    header.appendChild(heading);
    header.appendChild(el('div', 'modal-meta', `Sealed on ${formatDate(item.createdAt)}`));
    modalBody.appendChild(header);

    if (item.photoUrl) {
      const polaroid = el('div', 'modal-polaroid');
      const img = el('img');
      img.src = item.photoUrl;
      img.alt = item.photoCaption || `Evidence from ${item.name}`;
      polaroid.appendChild(img);
      polaroid.appendChild(el('div', 'modal-polaroid-label', "Inside joke only we'd know"));
      polaroid.appendChild(
        el(
          'p',
          'modal-polaroid-caption' + (item.photoCaption ? '' : ' entry-polaroid-caption--muted'),
          item.photoCaption ? `"${item.photoCaption}"` : 'No caption written.'
        )
      );
      const metaLine = [item.photoOriginalName, formatBytes(item.photoSize)].filter(Boolean).join(' · ');
      const link = el('a', 'modal-photo-link', `Open full photo${metaLine ? ` (${metaLine})` : ''}`);
      link.href = item.photoUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      polaroid.appendChild(link);
      modalBody.appendChild(polaroid);
    } else if (item.skipReason) {
      const skipBox = el('div', 'modal-skip-box');
      skipBox.appendChild(el('div', 'dossier-answer-label', "02. Skipped Photo — Their Defense"));
      skipBox.appendChild(el('p', 'dossier-answer-text', item.skipReason));
      modalBody.appendChild(skipBox);
    } else {
      addAnswerBlock(modalBody, '02. The Evidence', '');
    }

    addAnswerBlock(modalBody, '03. The 2026 Review', item.review2026);
    addAnswerBlock(modalBody, '04. Say It With Your Chest', item.sayItWithChest);
    addAnswerBlock(modalBody, '05. One Last Thing', item.oneLastThing);

    const footer = el('div', 'modal-footer');
    let confirmArmed = false;
    const delBtn = el('button', 'btn btn-danger-outline', 'Delete Entry');
    delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      if (!confirmArmed) {
        confirmArmed = true;
        delBtn.textContent = 'Click again to permanently delete';
        return;
      }
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting…';
      try {
        const res = await fetch(`/api/admin/submissions/${item.id}`, { method: 'DELETE' });
        if (res.status === 401) {
          showLoginState();
          return;
        }
        if (!res.ok) throw new Error('Delete failed.');
        allSubmissions = allSubmissions.filter((s) => s.id !== item.id);
        updateStatsFromList();
        renderEntries();
        closeModal();
        showToast(`Deleted entry from ${item.name}.`);
      } catch {
        delBtn.disabled = false;
        delBtn.textContent = 'Delete Entry';
        confirmArmed = false;
        showToast('Could not delete entry.');
      }
    });

    const closeBtn = el('button', 'btn btn-secondary', 'Close Dossier');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);

    footer.appendChild(delBtn);
    footer.appendChild(closeBtn);
    modalBody.appendChild(footer);

    detailModal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    detailModal.hidden = true;
    document.body.style.overflow = '';
  }

  function updateStatsFromList() {
    const total = allSubmissions.length;
    const photos = allSubmissions.filter((s) => Boolean(s.photoUrl)).length;
    const latest = allSubmissions[0] ? formatDate(allSubmissions[0].createdAt, true) : '—';
    statTotal.textContent = String(total);
    statPhotos.textContent = String(photos);
    statLatest.textContent = latest;
  }

  async function loadSubmissions() {
    const res = await fetch('/api/admin/submissions');
    if (res.status === 401) {
      showLoginState();
      return;
    }
    if (!res.ok) {
      showToast('Failed to load archive entries.');
      return;
    }
    const data = await res.json();
    allSubmissions = Array.isArray(data.submissions) ? data.submissions : [];
    statTotal.textContent = String(data.stats?.totalSubmissions ?? allSubmissions.length);
    statPhotos.textContent = String(data.stats?.totalPhotos ?? 0);
    statLatest.textContent = data.stats?.latestSubmissionAt
      ? formatDate(data.stats.latestSubmissionAt, true)
      : '—';
    showDashboardState();
    renderEntries();
  }

  function lockVaultView(revokeRemote = false) {
    showLoginState();
    passwordInput.value = '';
    if (revokeRemote) {
      fetch('/api/admin/logout', { method: 'POST', keepalive: true }).catch(() => {});
    }
    passwordInput.focus();
  }

  // Immediately revoke session when leaving, refreshing, or closing the admin page
  window.addEventListener('pagehide', () => {
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/admin/logout');
      } else {
        fetch('/api/admin/logout', { method: 'POST', keepalive: true });
      }
    } catch {
      // Ignore
    }
  });

  // Also re-lock if restored from browser back-forward cache (bfcache)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      lockVaultView(true);
    }
  });

  // Events
  togglePwBtn.addEventListener('click', () => {
    const isHidden = passwordInput.type === 'password';
    passwordInput.type = isHidden ? 'text' : 'password';
    togglePwBtn.textContent = isHidden ? 'Hide' : 'Show';
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.textContent = '';
    loginBtn.disabled = true;
    loginBtn.textContent = 'Checking…';

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Access denied.');
      }
      passwordInput.value = '';
      await loadSubmissions();
    } catch (err) {
      loginError.textContent = err.message || 'Access denied.';
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Unlock the Vault';
    }
  });

  refreshBtn.addEventListener('click', async () => {
    await loadSubmissions();
    showToast('Vault refreshed.');
  });

  logoutBtn.addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    showLoginState();
    showToast('Signed out.');
  });

  searchInput.addEventListener('input', renderEntries);

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentFilter = btn.dataset.filter;
      filterButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderEntries();
    });
  });

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentView = btn.dataset.view;
      viewButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderEntries();
    });
  });

  modalCloseBtn.addEventListener('click', closeModal);
  detailModal.addEventListener('click', (e) => {
    if (e.target === detailModal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !detailModal.hidden) closeModal();
  });

  lockVaultView(false);
})();
