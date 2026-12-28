'use strict';

(() => {
  const DRAFT_KEY = 'princess_archives_2026_draft_v2';
  const MAX_FILE_BYTES = 10 * 1024 * 1024;
  const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif']);

  const STEP_META = [
    { chapter: 'Opening Letter', note: 'members only' },
    { chapter: 'Entry 01 of 05', note: 'sign the guestbook' },
    { chapter: 'Entry 02 of 05', note: 'exhibit A' },
    { chapter: 'Entry 03 of 05', note: 'roll the credits' },
    { chapter: 'Entry 04 of 05', note: 'no holding back' },
    { chapter: 'Entry 05 of 05', note: 'for the time capsule' },
    { chapter: 'Final Letter', note: 'ready to wax seal' },
  ];

  // Elements
  const dustLayer = document.getElementById('dustLayer');
  const ephemeraLayer = document.getElementById('ephemeraLayer');
  const masthead = document.getElementById('masthead');
  const inviteGate = document.getElementById('inviteGate');
  const inviteForm = document.getElementById('inviteForm');
  const inviteCodeInput = document.getElementById('inviteCodeInput');
  const inviteSubmitBtn = document.getElementById('inviteSubmitBtn');
  const inviteSubmitText = document.getElementById('inviteSubmitText');
  const inviteError = document.getElementById('inviteError');
  const openingStage = document.getElementById('openingStage');
  const heroEnvelope = document.getElementById('heroEnvelope');
  const envHint = document.getElementById('envHint');
  const replayOpeningBtn = document.getElementById('replayOpeningBtn');
  const dossierCard = document.getElementById('dossierCard');

  const form = document.getElementById('archiveForm');
  const panels = Array.from(document.querySelectorAll('.step-panel'));
  const progressWrap = document.getElementById('progressWrap');
  const progressChapter = document.getElementById('progressChapter');
  const progressNote = document.getElementById('progressNote');
  const progressFill = document.getElementById('progressFill');
  const progressButtons = Array.from(document.querySelectorAll('.progress-step-btn'));

  const homeBtn = document.getElementById('homeBtn');
  const enterBtn = document.getElementById('enterBtn');

  const nameInput = document.getElementById('nameInput');
  const nameError = document.getElementById('nameError');

  const photoUploadBranch = document.getElementById('photoUploadBranch');
  const photoInput = document.getElementById('photoInput');
  const polaroidFrame = document.getElementById('polaroidFrame');
  const polaroidWindow = document.getElementById('polaroidWindow');
  const polaroidPreview = document.getElementById('polaroidPreview');
  const insideJokeGroup = document.getElementById('insideJokeGroup');
  const loyalResponse = document.getElementById('loyalResponse');
  const polaroidActions = document.getElementById('polaroidActions');
  const polaroidStamp = document.getElementById('polaroidStamp');
  const photoCaptionInput = document.getElementById('photoCaptionInput');
  const photoError = document.getElementById('photoError');
  const tintToggleBtn = document.getElementById('tintToggleBtn');
  const replacePhotoBtn = document.getElementById('replacePhotoBtn');
  const removePhotoBtn = document.getElementById('removePhotoBtn');

  const skipDefenseCard = document.getElementById('skipDefenseCard');
  const skipReasonInput = document.getElementById('skipReasonInput');
  const skipError = document.getElementById('skipError');
  const skipPhotoBtn = document.getElementById('skipPhotoBtn');
  const undoSkipBtn = document.getElementById('undoSkipBtn');
  const q2NextBtn = document.getElementById('q2NextBtn');

  const reviewInput = document.getElementById('reviewInput');
  const chestInput = document.getElementById('chestInput');
  const lastThingInput = document.getElementById('lastThingInput');
  const reviewCount = document.getElementById('reviewCount');
  const chestCount = document.getElementById('chestCount');
  const lastThingCount = document.getElementById('lastThingCount');

  const finalEnvelopeScene = document.getElementById('finalEnvelopeScene');
  const envelopeSenderName = document.getElementById('envelopeSenderName');
  const miniPolaroidPeek = document.getElementById('miniPolaroidPeek');
  const miniPolaroidImg = document.getElementById('miniPolaroidImg');
  const preSealView = document.getElementById('preSealView');
  const postSealView = document.getElementById('postSealView');
  const sealBtn = document.getElementById('sealBtn');
  const sealBtnText = document.getElementById('sealBtnText');
  const submitError = document.getElementById('submitError');

  const sealedThankYou = document.getElementById('sealedThankYou');
  const receiptCode = document.getElementById('receiptCode');
  const receiptName = document.getElementById('receiptName');
  const receiptPhoto = document.getElementById('receiptPhoto');
  const receiptDate = document.getElementById('receiptDate');
  const newEntryBtn = document.getElementById('newEntryBtn');
  const toast = document.getElementById('toast');

  // State
  let currentStep = 0;
  let maxStepReached = 0;
  let selectedFile = null;
  let previewObjectUrl = null;
  let filmTintOn = true;
  let isSkippingPhoto = false;
  let isSealed = false;
  let isSubmitting = false;
  let toastTimer = null;
  let openingTimers = [];
  let openingStarted = false;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* --------------------------------------------------------------------------
     Atmosphere: Floating Golden Dust Motes & Subtle Pointer Parallax
     -------------------------------------------------------------------------- */
  function spawnDustMotes() {
    if (prefersReducedMotion || !dustLayer) return;
    const count = window.innerWidth < 680 ? 10 : 18;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const mote = document.createElement('span');
      mote.className = 'dust-mote';
      const size = 2 + Math.random() * 3.8;
      mote.style.width = `${size}px`;
      mote.style.height = `${size}px`;
      mote.style.left = `${Math.random() * 100}%`;
      mote.style.top = `${10 + Math.random() * 88}%`;
      mote.style.setProperty('--dur', `${14 + Math.random() * 14}s`);
      mote.style.setProperty('--delay', `${-Math.random() * 16}s`);
      mote.style.setProperty('--drift-x', `${(Math.random() - 0.5) * 90}px`);
      mote.style.setProperty('--alpha', `${0.22 + Math.random() * 0.4}`);
      frag.appendChild(mote);
    }
    dustLayer.appendChild(frag);
  }

  function setupParallax() {
    if (prefersReducedMotion || !ephemeraLayer) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    let rafId = null;
    window.addEventListener(
      'mousemove',
      (e) => {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          const nx = (e.clientX / window.innerWidth - 0.5) * 28;
          const ny = (e.clientY / window.innerHeight - 0.5) * 24;
          ephemeraLayer.style.setProperty('--px', `${nx.toFixed(1)}px`);
          ephemeraLayer.style.setProperty('--py', `${ny.toFixed(1)}px`);
          rafId = null;
        });
      },
      { passive: true }
    );
  }

  /* --------------------------------------------------------------------------
     Opening Sequence: Closed Envelope -> Open Flap -> Slide Out -> Unfold Letter
     -------------------------------------------------------------------------- */
  function clearOpeningTimers() {
    openingTimers.forEach((id) => clearTimeout(id));
    openingTimers = [];
  }

  function startOpeningSequence() {
    if (openingStarted) return;
    openingStarted = true;
    clearOpeningTimers();

    if (prefersReducedMotion) {
      openingStage.classList.add('phase-revealed');
      masthead.classList.remove('is-subtle');
      return;
    }

    envHint.textContent = 'Opening…';
    openingStage.classList.add('phase-opening');

    openingTimers.push(
      setTimeout(() => {
        openingStage.classList.add('phase-sliding');
      }, 900)
    );

    openingTimers.push(
      setTimeout(() => {
        openingStage.classList.add('phase-revealed');
        masthead.classList.remove('is-subtle');
      }, 2250)
    );
  }

  function replayOpeningSequence() {
    clearOpeningTimers();
    openingStarted = false;
    openingStage.classList.add('no-transition');
    openingStage.classList.remove('phase-opening', 'phase-sliding', 'phase-revealed');
    void openingStage.offsetWidth;
    openingStage.classList.remove('no-transition');
    void openingStage.offsetWidth;
    masthead.classList.add('is-subtle');
    envHint.textContent = 'Tap the seal to open';
    openingTimers.push(setTimeout(startOpeningSequence, 1400));
  }

  /* --------------------------------------------------------------------------
     Helpers & Draft Persistence
     -------------------------------------------------------------------------- */
  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3400);
  }

  function countWords(text) {
    const trimmed = String(text || '').trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  function updateWordCount(textarea, labelEl) {
    const words = countWords(textarea.value);
    labelEl.textContent = words === 1 ? '1 word' : `${words} words`;
  }

  function autoResizeTextarea(textarea) {
    textarea.style.height = 'auto';
    const next = Math.min(Math.max(textarea.scrollHeight, 160), 420);
    textarea.style.height = `${next}px`;
  }

  function saveDraft() {
    if (isSealed) return;
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          name: nameInput.value,
          photoCaption: photoCaptionInput.value,
          skipReason: skipReasonInput.value,
          review2026: reviewInput.value,
          sayItWithChest: chestInput.value,
          oneLastThing: lastThingInput.value,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function restoreDraft() {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.name === 'string') nameInput.value = data.name;
      if (typeof data.photoCaption === 'string') photoCaptionInput.value = data.photoCaption;
      if (typeof data.skipReason === 'string') skipReasonInput.value = data.skipReason;
      if (typeof data.review2026 === 'string') reviewInput.value = data.review2026;
      if (typeof data.sayItWithChest === 'string') chestInput.value = data.sayItWithChest;
      if (typeof data.oneLastThing === 'string') lastThingInput.value = data.oneLastThing;
    } catch {
      // Ignore malformed draft
    }
  }

  function clearDraft() {
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore
    }
  }

  function updateProgress() {
    const meta = STEP_META[currentStep] || STEP_META[0];
    const showBar = currentStep > 0 && !isSealed;
    progressWrap.classList.toggle('is-visible', showBar);
    progressChapter.textContent = meta.chapter;
    progressNote.textContent = meta.note;

    progressFill.style.width = `${(currentStep / 6) * 100}%`;

    progressButtons.forEach((btn) => {
      const step = Number(btn.dataset.step);
      btn.classList.toggle('is-active', step === currentStep);
      btn.classList.toggle('is-done', step < currentStep && step <= maxStepReached);
      btn.disabled = step > maxStepReached || isSealed;
    });
  }

  function shakeElement(el) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function syncFinalPreview() {
    const cleanName = nameInput.value.trim();
    envelopeSenderName.textContent = cleanName || 'A Valued Accomplice';

    if (previewObjectUrl) {
      miniPolaroidImg.src = previewObjectUrl;
      miniPolaroidPeek.classList.add('is-visible');
    } else {
      miniPolaroidImg.removeAttribute('src');
      miniPolaroidPeek.classList.remove('is-visible');
    }
  }

  /* --------------------------------------------------------------------------
     Q02: Photo Upload vs. Skip Defense Flow
     -------------------------------------------------------------------------- */
  function syncQ2State() {
    const hasPhoto = Boolean(selectedFile);

    if (hasPhoto) {
      isSkippingPhoto = false;
      photoUploadBranch.hidden = false;
      skipDefenseCard.hidden = true;
      insideJokeGroup.hidden = false;
      loyalResponse.hidden = false;
      polaroidActions.hidden = false;
      skipPhotoBtn.hidden = true;
      q2NextBtn.textContent = 'Keep & Continue →';
      return;
    }

    insideJokeGroup.hidden = true;
    loyalResponse.hidden = true;
    polaroidActions.hidden = true;

    if (isSkippingPhoto) {
      photoUploadBranch.hidden = true;
      skipDefenseCard.hidden = false;
      skipPhotoBtn.hidden = true;
      q2NextBtn.textContent = 'Submit Defense & Next →';
      setTimeout(() => skipReasonInput.focus(), 260);
    } else {
      photoUploadBranch.hidden = false;
      skipDefenseCard.hidden = true;
      skipPhotoBtn.hidden = false;
      q2NextBtn.textContent = 'Next Page →';
    }
  }

  function revokePreviewUrl() {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
  }

  function clearPhoto() {
    selectedFile = null;
    photoInput.value = '';
    revokePreviewUrl();
    polaroidPreview.removeAttribute('src');
    polaroidWindow.classList.remove('has-image');
    polaroidFrame.classList.remove('is-mounted');
    polaroidStamp.textContent = 'FIG. 01 · PRINCESS ARCHIVES';
    photoError.textContent = '';
    syncQ2State();
    syncFinalPreview();
  }

  function handleSelectedFile(file) {
    photoError.textContent = '';
    skipError.textContent = '';
    if (!file) return;

    if (file.type && !ALLOWED_MIMES.has(file.type.toLowerCase())) {
      photoError.textContent = 'Please choose a JPG, PNG, GIF, WebP, or AVIF image.';
      shakeElement(polaroidFrame);
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      photoError.textContent = 'That file is a bit hefty — max size is 10 MB.';
      shakeElement(polaroidFrame);
      return;
    }

    revokePreviewUrl();
    selectedFile = file;
    previewObjectUrl = URL.createObjectURL(file);
    polaroidPreview.src = previewObjectUrl;
    polaroidWindow.classList.add('has-image');
    polaroidPreview.classList.toggle('has-film-tint', filmTintOn);

    // Re-trigger Polaroid tilt-and-settle animation
    polaroidFrame.classList.remove('is-mounted');
    void polaroidFrame.offsetWidth;
    polaroidFrame.classList.add('is-mounted');

    const mb = (file.size / (1024 * 1024)).toFixed(file.size < 1024 * 1024 ? 2 : 1);
    const shortDate = new Date().toLocaleDateString(undefined, { month: 'short', year: 'numeric' }).toUpperCase();
    polaroidStamp.textContent = `EXHIBIT A · ${shortDate} · ${mb} MB`;

    syncQ2State();
    syncFinalPreview();
    setTimeout(() => photoCaptionInput.focus(), 420);
  }

  function activateSkipDefense() {
    isSkippingPhoto = true;
    skipError.textContent = '';
    photoError.textContent = '';
    syncQ2State();
  }

  /* --------------------------------------------------------------------------
     Page-Turn Navigation
     -------------------------------------------------------------------------- */
  function validateStep(step) {
    if (step === 1) {
      if (!nameInput.value.trim()) {
        nameError.textContent = "Nice try being mysterious. Drop your name first.";
        shakeElement(nameInput);
        nameInput.focus();
        return false;
      }
      nameError.textContent = '';
    }

    if (step === 2 && !selectedFile) {
      if (!isSkippingPhoto) {
        activateSkipDefense();
        return false;
      }
      if (!skipReasonInput.value.trim()) {
        skipError.textContent = "Come on homie, give me at least one excuse before moving on.";
        shakeElement(skipDefenseCard);
        skipReasonInput.focus();
        return false;
      }
      skipError.textContent = '';
    }

    return true;
  }

  function goToStep(targetStep) {
    if (targetStep < 0 || targetStep > 6) return;
    if (targetStep === currentStep) return;

    const isGoingForward = targetStep > currentStep;
    if (isGoingForward) {
      if (!validateStep(currentStep)) return;
      if (targetStep > 1 && !nameInput.value.trim()) {
        targetStep = 1;
      }
    }

    const activePanel = panels.find((p) => Number(p.dataset.step) === currentStep);
    const nextPanel = panels.find((p) => Number(p.dataset.step) === targetStep);
    if (!nextPanel) return;

    if (activePanel) {
      activePanel.classList.remove('is-active');
    }

    if (targetStep === 0) {
      dossierCard.hidden = true;
      nextPanel.classList.add('is-active');
      masthead.classList.toggle('is-subtle', !openingStage.classList.contains('phase-revealed'));
    } else {
      dossierCard.hidden = false;
      masthead.classList.remove('is-subtle');
      nextPanel.classList.add('is-active');

      if (!prefersReducedMotion) {
        dossierCard.classList.remove('is-turning-forward', 'is-turning-back');
        void dossierCard.offsetWidth;
        dossierCard.classList.add(isGoingForward ? 'is-turning-forward' : 'is-turning-back');
      }
    }

    currentStep = targetStep;
    if (currentStep > maxStepReached) {
      maxStepReached = currentStep;
    }

    updateProgress();
    if (currentStep === 2) syncQ2State();
    if (currentStep === 6) syncFinalPreview();

    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });

    setTimeout(() => {
      if (currentStep === 1 && !nameInput.value) nameInput.focus();
      if (currentStep === 3 && !reviewInput.value) reviewInput.focus();
      if (currentStep === 4 && !chestInput.value) chestInput.focus();
      if (currentStep === 5 && !lastThingInput.value) lastThingInput.focus();
    }, 340);
  }

  /* --------------------------------------------------------------------------
     Wax Seal Sparkle Burst & Submission
     -------------------------------------------------------------------------- */
  function burstGoldSparks(originEl) {
    if (prefersReducedMotion) return;
    const rect = originEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const colors = ['#c9ae7b', '#a3824c', '#6e2c26', '#717958', '#f5e9c6'];

    for (let i = 0; i < 26; i++) {
      const spark = document.createElement('span');
      spark.className = 'seal-spark';
      const angle = (Math.PI * 2 * i) / 26 + (Math.random() - 0.5) * 0.25;
      const dist = 64 + Math.random() * 128;
      spark.style.left = `${cx}px`;
      spark.style.top = `${cy}px`;
      spark.style.background = colors[i % colors.length];
      spark.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      spark.style.setProperty('--dy', `${Math.sin(angle) * dist - 22}px`);
      document.body.appendChild(spark);
      spark.addEventListener('animationend', () => spark.remove());
    }
  }

  function formatTimestamp(isoString) {
    try {
      const d = new Date(isoString);
      return d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting || isSealed) return;

    const cleanName = nameInput.value.trim();
    if (!cleanName) {
      goToStep(1);
      validateStep(1);
      return;
    }

    submitError.textContent = '';
    isSubmitting = true;
    sealBtn.disabled = true;
    sealBtnText.textContent = 'Sealing the letter…';
    finalEnvelopeScene.classList.add('is-sealing');

    const formData = new FormData();
    formData.append('name', cleanName);
    formData.append('photoCaption', selectedFile ? photoCaptionInput.value.trim() : '');
    formData.append('skipReason', selectedFile ? '' : skipReasonInput.value.trim());
    formData.append('review2026', reviewInput.value.trim());
    formData.append('sayItWithChest', chestInput.value.trim());
    formData.append('oneLastThing', lastThingInput.value.trim());
    if (selectedFile) {
      formData.append('photo', selectedFile);
    }

    try {
      const response = await fetch('/api/submissions', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Could not seal your archives right now. Please try again.');
      }

      isSealed = true;
      clearDraft();
      finalEnvelopeScene.classList.add('is-sealed');
      burstGoldSparks(sealBtn);

      setTimeout(() => {
        receiptCode.textContent = data.dossierCode || 'PA-26-SEALED';
        receiptName.textContent = cleanName;
        receiptPhoto.textContent = data.hasPhoto
          ? 'Polaroid + inside joke'
          : data.skippedPhoto
            ? 'Skipped (defense filed)'
            : 'None attached';
        receiptDate.textContent = formatTimestamp(data.sealedAt || new Date().toISOString());
        sealedThankYou.textContent =
          `Your contribution to the archives has been secured, ${cleanName}. Thank you for being part of my 2026. Until another chapter, homie. 🤎`;

        preSealView.hidden = true;
        postSealView.hidden = false;
        updateProgress();
      }, 880);
    } catch (err) {
      finalEnvelopeScene.classList.remove('is-sealing');
      submitError.textContent = err.message || 'Something went wrong. Please try again.';
      sealBtn.disabled = false;
      sealBtnText.textContent = 'Seal the Archives';
    } finally {
      isSubmitting = false;
    }
  }

  function resetArchive() {
    isSealed = false;
    isSubmitting = false;
    isSkippingPhoto = false;
    maxStepReached = 0;
    form.reset();
    clearPhoto();
    clearDraft();
    finalEnvelopeScene.classList.remove('is-sealing', 'is-sealed');
    preSealView.hidden = false;
    postSealView.hidden = true;
    sealBtn.disabled = false;
    sealBtnText.textContent = 'Seal the Archives';
    submitError.textContent = '';
    nameError.textContent = '';
    skipError.textContent = '';
    [reviewInput, chestInput, lastThingInput, skipReasonInput].forEach((ta) => {
      ta.style.height = '';
    });
    updateWordCount(reviewInput, reviewCount);
    updateWordCount(chestInput, chestCount);
    updateWordCount(lastThingInput, lastThingCount);
    goToStep(0);
    replayOpeningSequence();
  }

  /* --------------------------------------------------------------------------
     Event Wiring
     -------------------------------------------------------------------------- */
  heroEnvelope.addEventListener('click', startOpeningSequence);
  replayOpeningBtn.addEventListener('click', replayOpeningSequence);

  enterBtn.addEventListener('click', () => goToStep(1));
  homeBtn.addEventListener('click', () => {
    if (!isSealed) goToStep(0);
  });

  document.querySelectorAll('[data-nav="next"]').forEach((btn) => {
    btn.addEventListener('click', () => goToStep(currentStep + 1));
  });

  document.querySelectorAll('[data-nav="prev"]').forEach((btn) => {
    btn.addEventListener('click', () => goToStep(currentStep - 1));
  });

  progressButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.step);
      if (target <= maxStepReached && !isSealed) {
        goToStep(target);
      }
    });
  });

  nameInput.addEventListener('input', () => {
    if (nameInput.value.trim()) nameError.textContent = '';
    saveDraft();
  });

  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      goToStep(2);
    }
  });

  photoCaptionInput.addEventListener('input', saveDraft);
  skipReasonInput.addEventListener('input', () => {
    if (skipReasonInput.value.trim()) skipError.textContent = '';
    autoResizeTextarea(skipReasonInput);
    saveDraft();
  });

  skipPhotoBtn.addEventListener('click', activateSkipDefense);
  undoSkipBtn.addEventListener('click', () => {
    isSkippingPhoto = false;
    skipError.textContent = '';
    syncQ2State();
  });

  [
    [reviewInput, reviewCount],
    [chestInput, chestCount],
    [lastThingInput, lastThingCount],
  ].forEach(([ta, countEl]) => {
    ta.addEventListener('input', () => {
      updateWordCount(ta, countEl);
      autoResizeTextarea(ta);
      saveDraft();
    });
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        goToStep(currentStep + 1);
      }
    });
  });

  // Polaroid upload interactions
  polaroidWindow.addEventListener('click', () => photoInput.click());
  polaroidWindow.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      photoInput.click();
    }
  });

  replacePhotoBtn.addEventListener('click', () => photoInput.click());
  removePhotoBtn.addEventListener('click', clearPhoto);

  tintToggleBtn.addEventListener('click', () => {
    filmTintOn = !filmTintOn;
    polaroidPreview.classList.toggle('has-film-tint', filmTintOn);
    tintToggleBtn.classList.toggle('is-active', filmTintOn);
    tintToggleBtn.textContent = filmTintOn ? 'Film tint: on' : 'Film tint: off';
  });

  photoInput.addEventListener('change', () => {
    const file = photoInput.files && photoInput.files[0];
    if (file) handleSelectedFile(file);
  });

  ['dragenter', 'dragover'].forEach((evtName) => {
    polaroidFrame.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      polaroidFrame.classList.add('is-dragover');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    polaroidFrame.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      polaroidFrame.classList.remove('is-dragover');
    });
  });

  polaroidFrame.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const file = dt && dt.files && dt.files[0];
    if (file) handleSelectedFile(file);
  });

  form.addEventListener('submit', handleSubmit);
  newEntryBtn.addEventListener('click', resetArchive);

  function revealEnvelopeOpening() {
    inviteGate.hidden = true;
    openingStage.hidden = false;
    envHint.textContent = 'Tap the seal to open';
    openingTimers.push(setTimeout(startOpeningSequence, 1300));
  }

  async function initInviteGate() {
    try {
      const res = await fetch('/api/invite/status', { cache: 'no-store' });
      const data = await res.json();
      if (!data.required || data.unlocked) {
        revealEnvelopeOpening();
        return;
      }
      openingStage.hidden = true;
      inviteGate.hidden = false;
      setTimeout(() => inviteCodeInput.focus(), 180);
    } catch {
      // Fail closed to gate on unexpected error so private flow stays guarded
      openingStage.hidden = true;
      inviteGate.hidden = false;
    }
  }

  async function handleInviteSubmit(e) {
    e.preventDefault();
    const code = inviteCodeInput.value.trim();
    if (!code) {
      inviteError.textContent = 'Enter your invitation code first.';
      shakeElement(inviteCodeInput);
      inviteCodeInput.focus();
      return;
    }

    inviteError.textContent = '';
    inviteSubmitBtn.disabled = true;
    inviteSubmitText.textContent = 'Checking guest list…';

    try {
      const res = await fetch('/api/invite/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.unlocked) {
        throw new Error(data.error || 'Not on the guest list. Double-check your invite code.');
      }

      inviteGate.classList.add('is-unlocking');
      setTimeout(() => {
        inviteGate.classList.remove('is-unlocking');
        inviteCodeInput.value = '';
        revealEnvelopeOpening();
      }, prefersReducedMotion ? 10 : 480);
    } catch (err) {
      inviteError.textContent = err.message || 'Not on the guest list.';
      shakeElement(inviteCodeInput);
      inviteCodeInput.select();
    } finally {
      inviteSubmitBtn.disabled = false;
      inviteSubmitText.textContent = 'Unlock the Envelope';
    }
  }

  if (inviteForm) {
    inviteForm.addEventListener('submit', handleInviteSubmit);
  }
  if (inviteCodeInput) {
    inviteCodeInput.addEventListener('input', () => {
      if (inviteError.textContent) inviteError.textContent = '';
    });
  }

  // Initialize atmosphere & state
  spawnDustMotes();
  setupParallax();
  restoreDraft();
  updateWordCount(reviewInput, reviewCount);
  updateWordCount(chestInput, chestCount);
  updateWordCount(lastThingInput, lastThingCount);
  syncQ2State();
  updateProgress();

  // Check Members Only invite gate before starting the envelope opening
  initInviteGate();
})();
