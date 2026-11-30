'use strict';

(function () {
  const STORAGE_KEY = 'habit-tracker:v1';

  // ---------- Date helpers (local time, never UTC) ----------
  const pad = (n) => String(n).padStart(2, '0');
  const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const startOfToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  };
  const addDays = (d, n) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  };
  // UI copy is English, so keep dates English too (en-GB: day-month order, Monday-first).
  const LOCALE = 'en-GB';
  const fmt = (d, opts) => d.toLocaleDateString(LOCALE, opts);

  // Monday-first weekday initials, e.g. ["Mon", "Tue", ...]
  const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
    fmt(new Date(2024, 0, 1 + i), { weekday: 'short' }) // 2024-01-01 is a Monday
  );

  // ---------- State ----------
  // Set by load() when stored data exists but can't be read. While `saveBlocked`
  // is true we refuse to write, so the unreadable original is never overwritten.
  let loadProblem = null;
  let saveBlocked = false;

  let state = load();
  const ui = { offset: 0, pendingDelete: null, focusKey: null };

  function load() {
    const fallback = { habits: [], view: 'week' };
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      loadProblem = "Your browser is blocking storage, so habits can't be saved.";
      return fallback;
    }
    if (!raw) return fallback;

    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || !Array.isArray(data.habits)) {
        throw new Error('Unexpected data shape');
      }
      const habits = data.habits
        .filter((h) => h && typeof h.id === 'string' && typeof h.name === 'string' && h.name.trim())
        .map((h) => ({
          id: h.id,
          name: h.name,
          description: typeof h.description === 'string' ? h.description : '',
          createdAt: typeof h.createdAt === 'string' ? h.createdAt : toKey(startOfToday()),
          done: h.done && typeof h.done === 'object' ? h.done : {},
        }));
      return { habits, view: data.view === 'month' ? 'month' : 'week' };
    } catch (err) {
      console.warn('Habit Tracker: could not read saved data.', err);
      // Keep a copy of the unreadable data before anything can overwrite it.
      const backupKey = `${STORAGE_KEY}:corrupt-${Date.now()}`;
      try {
        localStorage.setItem(backupKey, raw);
        loadProblem = `Your saved habits couldn't be read, so the app started fresh. The old data was kept in browser storage under "${backupKey}".`;
      } catch (backupErr) {
        saveBlocked = true;
        loadProblem = "Your saved habits couldn't be read, and there was no room to back them up. Saving is paused so the old data isn't overwritten.";
      }
      return fallback;
    }
  }

  /** Persist state. Returns true on success; on failure shows a storage notice. */
  function save() {
    if (saveBlocked) {
      showStatus("Saving is paused because your old data couldn't be read or backed up. Changes won't survive a reload.");
      return false;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      hideStatus();
      return true;
    } catch (err) {
      showStatus("Couldn't save. Your browser storage may be full or disabled, so this change won't survive a reload.");
      return false;
    }
  }

  function newId() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const form = $('add-form');
  const nameInput = $('habit-name');
  const descInput = $('habit-desc');
  const errorEl = $('add-error');
  const list = $('habit-list');
  const emptyState = $('empty-state');
  const controls = $('controls');
  const todayLabel = $('today-label');
  const periodLabel = $('period-label');
  const prevBtn = $('prev-period');
  const nextBtn = $('next-period');
  const thisBtn = $('this-period');
  const viewButtons = document.querySelectorAll('[data-view]');
  const statusEl = $('storage-status');
  const statusText = $('storage-status-text');
  const statusDismiss = $('storage-status-dismiss');

  /** Tiny element builder. Strings become text nodes (never innerHTML). */
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const child of [].concat(children ?? [])) {
      if (child == null || child === false) continue;
      node.append(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    nameInput.setAttribute('aria-invalid', 'true');
  }

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
    nameInput.removeAttribute('aria-invalid');
  }

  // Storage notices live in their own banner, separate from the add-form error.
  // kind 'save' clears itself on the next successful save; kind 'load' stays
  // until the user dismisses it, so they don't miss that their data was reset.
  function showStatus(msg, kind = 'save') {
    statusText.textContent = msg;
    statusEl.dataset.kind = kind;
    statusEl.hidden = false;
  }

  function hideStatus() {
    if (statusEl.dataset.kind === 'save') statusEl.hidden = true;
  }

  // ---------- Derived data ----------
  function getPeriod(today) {
    if (state.view === 'week') {
      const end = addDays(today, ui.offset * 7);
      const start = addDays(end, -6);
      const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
      const sameYear = start.getFullYear() === end.getFullYear();
      const label =
        fmt(start, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' }) +
        ' – ' +
        fmt(end, { day: 'numeric', month: 'short', year: 'numeric' });
      return { kind: 'week', days, leading: 0, label, unit: 'week' };
    }
    const first = new Date(today.getFullYear(), today.getMonth() + ui.offset, 1);
    const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const days = Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1));
    const leading = (first.getDay() + 6) % 7; // Monday-first
    return { kind: 'month', days, leading, label: fmt(first, { month: 'long', year: 'numeric' }), unit: 'month' };
  }

  function currentStreak(habit, today) {
    let d = habit.done[toKey(today)] ? today : addDays(today, -1);
    let n = 0;
    while (habit.done[toKey(d)]) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  }

  // ---------- Rendering ----------
  function renderHabit(habit, period, today) {
    const todayKey = toKey(today);
    const doneToday = !!habit.done[todayKey];

    // Stats: streak + completion within the visible period (up to today)
    const elapsed = period.days.filter((d) => d <= today);
    const doneInPeriod = elapsed.filter((d) => habit.done[toKey(d)]).length;
    const streak = currentStreak(habit, today);
    const stats = el('p', { class: 'habit-stats' }, [
      el('strong', {}, String(streak)),
      '-day streak',
      ' · ',
      el('strong', {}, `${doneInPeriod}/${elapsed.length || 0}`),
      ui.offset === 0 ? ` this ${period.unit}` : ` that ${period.unit}`,
    ]);

    // Actions
    const actions = el('div', { class: 'habit-actions' });
    actions.append(
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn-today',
          'aria-pressed': String(doneToday),
          'data-action': 'toggle',
          'data-id': habit.id,
          'data-date': todayKey,
          'data-focus': `${habit.id}:today`,
        },
        [el('span', { class: 'check', 'aria-hidden': 'true' }, doneToday ? '✓' : ''), 'Done today']
      )
    );

    if (ui.pendingDelete === habit.id) {
      actions.append(
        el('div', { class: 'confirm', role: 'group', 'aria-label': `Confirm deleting ${habit.name}` }, [
          el('span', { class: 'confirm-text' }, 'Delete this habit?'),
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn-danger btn-small',
              'data-action': 'confirm-delete',
              'data-id': habit.id,
              'data-focus': `${habit.id}:confirm`,
            },
            'Delete'
          ),
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn-secondary btn-small',
              'data-action': 'cancel-delete',
              'data-id': habit.id,
              'data-focus': `${habit.id}:cancel`,
            },
            'Cancel'
          ),
        ])
      );
    } else {
      actions.append(
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn-ghost-danger',
            'data-action': 'ask-delete',
            'data-id': habit.id,
            'data-focus': `${habit.id}:delete`,
            'aria-label': `Delete ${habit.name}`,
          },
          'Delete'
        )
      );
    }

    const head = el('div', { class: 'habit-head' }, [
      el('div', { class: 'habit-info' }, [
        el('h3', { class: 'habit-name' }, habit.name),
        habit.description ? el('p', { class: 'habit-desc' }, habit.description) : null,
        stats,
      ]),
      actions,
    ]);

    // Grid
    const grid = el('div', {
      class: `grid grid-${period.kind}`,
      role: 'group',
      'aria-label': `${habit.name}, ${period.label}`,
    });

    if (period.kind === 'month') {
      WEEKDAYS.forEach((w) => grid.append(el('div', { class: 'weekday', 'aria-hidden': 'true' }, w)));
      for (let i = 0; i < period.leading; i++) grid.append(el('div', { 'aria-hidden': 'true' }));
    }

    for (const d of period.days) {
      const key = toKey(d);
      const isDone = !!habit.done[key];
      const isToday = key === todayKey;
      const isFuture = d > today;
      const label =
        fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }) + (isToday ? ' (today)' : '');

      const content =
        period.kind === 'week'
          ? [
              el('span', { class: 'dow', 'aria-hidden': 'true' }, fmt(d, { weekday: 'short' })),
              el('span', { class: 'num', 'aria-hidden': 'true' }, String(d.getDate())),
            ]
          : [el('span', { class: 'num', 'aria-hidden': 'true' }, String(d.getDate()))];

      grid.append(
        el(
          'button',
          {
            type: 'button',
            class: 'day' + (isToday ? ' is-today' : ''),
            'aria-pressed': String(isDone),
            'aria-label': label,
            title: isFuture ? 'Future day' : label,
            disabled: isFuture,
            'data-action': 'toggle',
            'data-id': habit.id,
            'data-date': key,
            'data-focus': `${habit.id}:${key}`,
          },
          content
        )
      );
    }

    return el('li', { class: 'card habit' }, [head, grid]);
  }

  function render() {
    const today = startOfToday();
    const hasHabits = state.habits.length > 0;

    todayLabel.textContent = fmt(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    emptyState.hidden = hasHabits;
    controls.hidden = !hasHabits;
    list.hidden = !hasHabits;

    viewButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));

    const period = getPeriod(today);
    periodLabel.textContent = period.label;
    prevBtn.setAttribute('aria-label', `Previous ${period.unit}`);
    nextBtn.setAttribute('aria-label', `Next ${period.unit}`);
    nextBtn.disabled = ui.offset >= 0;
    thisBtn.disabled = ui.offset === 0;

    // Remember focus inside the list so keyboard users don't lose their place.
    const active = document.activeElement;
    if (!ui.focusKey && active && list.contains(active) && active.dataset.focus) {
      ui.focusKey = active.dataset.focus;
    }

    const frag = document.createDocumentFragment();
    state.habits.forEach((h) => frag.append(renderHabit(h, period, today)));
    list.replaceChildren(frag);

    if (ui.focusKey) {
      const target = list.querySelector(`[data-focus="${CSS.escape(ui.focusKey)}"]`);
      if (target) target.focus();
      ui.focusKey = null;
    }
  }

  // ---------- Events ----------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim().replace(/\s+/g, ' ');
    const description = descInput.value.trim().replace(/\s+/g, ' ');

    if (!name) {
      showError('Please enter a habit name.');
      nameInput.focus();
      return;
    }
    if (state.habits.some((h) => h.name.toLowerCase() === name.toLowerCase())) {
      showError(`You already have a habit called "${name}".`);
      nameInput.focus();
      return;
    }

    state.habits.push({ id: newId(), name, description, createdAt: toKey(startOfToday()), done: {} });
    if (!save()) {
      // Don't pretend it worked: undo, keep what the user typed, and leave the notice up.
      state.habits.pop();
      nameInput.focus();
      return;
    }
    form.reset();
    clearError();
    nameInput.focus();
    render();
  });

  nameInput.addEventListener('input', () => {
    if (!errorEl.hidden) clearError();
  });

  // ---------- Description character counter ----------
  const descCount = $('desc-count');
  const descCountLive = $('desc-count-live');
  const DESC_MAX = descInput.maxLength;
  const DESC_WARN_AT = 20; // remaining characters when the counter turns amber
  let descLevel = 'ok';

  function updateDescCount() {
    const used = descInput.value.length;
    const left = DESC_MAX - used;
    const level = left <= 0 ? 'full' : left <= DESC_WARN_AT ? 'near' : 'ok';
    descCount.textContent = `${used} / ${DESC_MAX}`;
    descCount.classList.toggle('is-near', level === 'near');
    descCount.classList.toggle('is-full', level === 'full');
    // Announce only when crossing a threshold, not on every keystroke.
    if (level !== descLevel) {
      descCountLive.textContent =
        level === 'full' ? 'Character limit reached' : level === 'near' ? `${left} characters left` : '';
      descLevel = level;
    }
  }
  descInput.addEventListener('input', updateDescCount);
  form.addEventListener('reset', () => setTimeout(updateDescCount)); // after the fields clear
  updateDescCount();

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;
    const { action, id, date } = btn.dataset;
    const index = state.habits.findIndex((h) => h.id === id);
    if (index === -1) return;
    const habit = state.habits[index];

    switch (action) {
      case 'toggle': {
        if (date > toKey(startOfToday())) return; // no future ticks
        if (habit.done[date]) delete habit.done[date];
        else habit.done[date] = true;
        save();
        break;
      }
      case 'ask-delete':
        ui.pendingDelete = id;
        ui.focusKey = `${id}:confirm`;
        break;
      case 'cancel-delete':
        ui.pendingDelete = null;
        ui.focusKey = `${id}:delete`;
        break;
      case 'confirm-delete': {
        state.habits.splice(index, 1);
        ui.pendingDelete = null;
        save();
        const next = state.habits[index] || state.habits[index - 1];
        if (next) ui.focusKey = `${next.id}:today`;
        else nameInput.focus();
        break;
      }
    }
    render();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ui.pendingDelete) {
      ui.focusKey = `${ui.pendingDelete}:delete`;
      ui.pendingDelete = null;
      render();
    }
  });

  viewButtons.forEach((b) =>
    b.addEventListener('click', () => {
      if (state.view === b.dataset.view) return;
      state.view = b.dataset.view;
      ui.offset = 0;
      save();
      render();
    })
  );

  prevBtn.addEventListener('click', () => {
    ui.offset -= 1;
    render();
  });
  nextBtn.addEventListener('click', () => {
    if (ui.offset < 0) ui.offset += 1;
    render();
  });
  thisBtn.addEventListener('click', () => {
    ui.offset = 0;
    render();
  });

  // Keep multiple tabs in sync.
  window.addEventListener('storage', (e) => {
    // key is null when another tab calls localStorage.clear().
    if (e.key === THEME_KEY || e.key === null) {
      const t = e.newValue;
      if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
      else document.documentElement.removeAttribute('data-theme');
      renderThemeButton();
    }
    if (e.key === STORAGE_KEY || e.key === null) {
      loadProblem = null;
      state = load();
      if (loadProblem) showStatus(loadProblem, 'load');
      render();
    }
  });

  // Roll over to a new day if the page stays open past midnight.
  let lastDay = toKey(startOfToday());
  const checkDay = () => {
    const now = toKey(startOfToday());
    if (now !== lastDay) {
      lastDay = now;
      render();
    }
  };
  setInterval(checkDay, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDay();
  });

  // ---------- Theme toggle ----------
  // The saved choice is applied by the inline script in <head> (before paint).
  // With no saved choice, the page follows the OS setting.
  const THEME_KEY = 'habit-tracker:theme';
  const themeBtn = $('theme-toggle');
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const currentTheme = () =>
    document.documentElement.getAttribute('data-theme') || (darkQuery.matches ? 'dark' : 'light');

  function renderThemeButton() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    themeBtn.querySelector('.icon').textContent = next === 'dark' ? '☾' : '☀';
    themeBtn.querySelector('.label').textContent = next === 'dark' ? 'Dark' : 'Light';
    themeBtn.setAttribute('aria-label', `Switch to ${next} theme`);
    themeBtn.title = `Switch to ${next} theme`;
  }

  themeBtn.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (err) {
      // Theme still switches for this visit; it just won't be remembered.
    }
    renderThemeButton();
  });
  darkQuery.addEventListener('change', renderThemeButton);
  renderThemeButton();

  statusDismiss.addEventListener('click', () => {
    statusEl.hidden = true;
  });

  if (loadProblem) showStatus(loadProblem, 'load');
  render();
})();
