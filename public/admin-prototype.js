/* AcerttaPay /admin — protótipo aprovado integrado aos contratos reais do servidor. */
(() => {
  'use strict';
  const root = document.getElementById('adminV2');
  if (!root) return;
  const $ = (s, node = root) => node.querySelector(s);
  const $$ = (s, node = root) => [...node.querySelectorAll(s)];
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const activeSection = root.dataset.adminSection || 'overview';
  const form = $('[data-au-settings-form]');
  let activeOverlay = null;
  let restoreFocus = null;
  let confirmationCallback = null;
  let changed = false;

  function closeModal() {
    if (!activeOverlay) return;
    activeOverlay.hidden = true;
    activeOverlay = null;
    confirmationCallback = null;
    document.body.style.removeProperty('overflow');
    if (restoreFocus && restoreFocus.isConnected) restoreFocus.focus({ preventScroll: true });
  }
  function openModal(id) {
    closeModal();
    const overlay = $('#' + id);
    if (!overlay) return;
    restoreFocus = document.activeElement;
    overlay.hidden = false;
    activeOverlay = overlay;
    document.body.style.overflow = 'hidden';
    (overlay.querySelector('input:not([type=hidden]):not([disabled]),button') || overlay).focus({ preventScroll: true });
  }
  function confirmAction({ title, detail, word = '', button = 'Confirmar', run }) {
    openModal('auConfirmOverlay');
    $('#auConfirmTitle').textContent = title;
    $('#auConfirmText').textContent = detail;
    $('#auConfirmWordLabel').hidden = !word;
    $('#auConfirmWordExpected').textContent = word;
    $('#auConfirmWord').value = '';
    const btn = $('#auConfirmSubmit');
    btn.textContent = button;
    confirmationCallback = { run, word };
  }
  function textNotice(message, error = false) {
    let notice = $('[data-au-client-notice]');
    if (!notice) {
      notice = document.createElement('div');
      notice.dataset.auClientNotice = '1';
      const main = $('#auMain');
      if (main) main.prepend(notice);
    }
    notice.className = 'au-alert ' + (error ? 'error' : 'success');
    notice.textContent = message;
    notice.setAttribute('role', error ? 'alert' : 'status');
    notice.scrollIntoView({ block: 'nearest' });
  }

  function setNavSearch(value) {
    const query = norm(value);
    $$('[data-au-nav-search]').forEach(el => { if (el.value !== value) el.value = value; });
    $$('[data-au-nav-group]').forEach(group => {
      let visible = 0;
      $$('[data-au-nav-item]', group).forEach(item => {
        const match = !query || norm(item.dataset.auSearch).includes(query);
        item.hidden = !match;
        if (match) visible++;
      });
      group.hidden = visible === 0;
    });
  }
  const drawer = $('[data-au-drawer]');
  const drawerCover = $('[data-au-drawer-cover]');
  const drawerOpener = $('[data-au-drawer-open]');
  function setDrawer(open) {
    if (!drawer || !drawerCover) return;
    drawer.hidden = !open;
    drawerCover.hidden = !open;
    drawerOpener?.setAttribute('aria-expanded', String(open));
    if (open) {
      $('input[data-au-nav-search]', drawer)?.focus();
    } else drawerOpener?.focus({ preventScroll: true });
  }
  $$('[data-au-nav-search]').forEach(input => input.addEventListener('input', () => setNavSearch(input.value)));
  drawerOpener?.addEventListener('click', () => setDrawer(true));
  $$('[data-au-drawer-close]').forEach(b => b.addEventListener('click', () => setDrawer(false)));
  drawerCover?.addEventListener('click', () => setDrawer(false));

  function controlFor(row) { return $('[data-au-control]', row); }
  function hiddenFor(row) { return $('[data-au-hidden-value]', row); }
  function closeField(row, discard) {
    if (!row) return;
    const editor = $('[data-au-editor]', row);
    const display = $('[data-au-display]', row);
    const editButton = $('[data-au-edit]', row);
    if (discard && row.__auSnapshot) {
      const hidden = hiddenFor(row), cleared = $('[data-au-clear-value]', row);
      if (hidden) hidden.value = row.__auSnapshot.hidden;
      if (cleared) cleared.value = row.__auSnapshot.clear;
      if (row.dataset.auSecret === '1') row.dataset.auSecretPending = row.__auSnapshot.secretPending;
    }
    if (editor) editor.hidden = true;
    if (display) display.hidden = false;
    if (editButton) { editButton.hidden = false; editButton.setAttribute('aria-expanded', 'false'); }
    row.classList.remove('is-editing');
    delete row.__auSnapshot;
    updateField(row);
    if (discard) editButton?.focus({ preventScroll: true });
  }
  function openField(row) {
    if (!row || !form || !form.contains(row)) return;
    $$('[data-au-field].is-editing', form).forEach(x => closeField(x, true));
    const hidden = hiddenFor(row), cleared = $('[data-au-clear-value]', row);
    row.__auSnapshot = { hidden: hidden?.value || '', clear: cleared?.value || '0', secretPending: row.dataset.auSecretPending || '0' };
    const control = controlFor(row);
    if (!control) return;
    control.value = row.dataset.auSecret === '1' ? '' : (hidden?.value || '');
    if (cleared && cleared.value === '1') control.value = '';
    const editor = $('[data-au-editor]', row), display = $('[data-au-display]', row), pencil = $('[data-au-edit]', row);
    row.classList.add('is-editing');
    editor.hidden = false;
    display.hidden = true;
    pencil.hidden = true;
    pencil.setAttribute('aria-expanded', 'true');
    updateClearButton(row);
    control.focus({ preventScroll: true });
    if (control instanceof HTMLInputElement && control.type !== 'number' && control.type !== 'password') control.select();
  }
  function updateClearButton(row) {
    const clear = $('[data-au-clear-secret]', row), hidden = $('[data-au-clear-value]', row);
    if (clear) clear.textContent = hidden?.value === '1' ? 'Desfazer limpeza' : 'Limpar';
  }
  function displayValue(row) {
    const secret = row.dataset.auSecret === '1';
    const hidden = hiddenFor(row);
    if (secret) {
      if ($('[data-au-clear-value]', row)?.value === '1') return 'A limpar ao salvar';
      if (row.dataset.auSecretPending === '1') return 'Novo valor · protegido';
      return row.dataset.auSecretConfigured === '1' ? 'Configurado · protegido' : 'Não configurado';
    }
    const value = hidden?.value || '';
    const control = controlFor(row);
    if (control instanceof HTMLSelectElement) return [...control.options].find(option => option.value === value)?.textContent || value || 'Não informado';
    return value || 'Não informado';
  }
  function updateField(row) {
    const display = $('[data-au-display]', row);
    if (display) display.textContent = displayValue(row);
    const secret = row.dataset.auSecret === '1';
    const current = hiddenFor(row)?.value || '';
    const cleared = $('[data-au-clear-value]', row)?.value === '1';
    const isDirty = secret
      ? (cleared || row.dataset.auSecretPending === '1')
      : current !== (row.dataset.auInitial || '');
    row.classList.toggle('is-dirty', isDirty);
    updateSaveStatus();
  }
  function applyField(row) {
    if (!row) return;
    const control = controlFor(row), hidden = hiddenFor(row);
    if (!control || !hidden) return;
    const input = control.value;
    if (control.required && !control.checkValidity()) return control.reportValidity();
    if (control instanceof HTMLInputElement && ['number','email','url'].includes(control.type) && input && !control.checkValidity()) return control.reportValidity();
    if (row.dataset.auSecret === '1') {
      if (input.trim()) {
        hidden.value = input;
        row.dataset.auSecretPending = '1';
        const clear = $('[data-au-clear-value]', row);
        if (clear) clear.value = '0';
      } else if ($('[data-au-clear-value]', row)?.value !== '1') {
        // Leave the existing secret in place when the editor is blank.
        if (row.__auSnapshot) {
          hidden.value = row.__auSnapshot.hidden;
          row.dataset.auSecretPending = row.__auSnapshot.secretPending;
        }
      }
      control.value = '';
    } else {
      hidden.value = input;
    }
    closeField(row, false);
  }
  function clearSecret(row) {
    const clear = $('[data-au-clear-value]', row);
    if (!clear) return;
    if (clear.value === '1') { clear.value = '0'; updateClearButton(row); updateField(row); return; }
    confirmAction({ title: 'Limpar credencial', detail: 'O valor só será apagado após clicar em Salvar configuração. Verifique se os serviços dependentes podem continuar funcionando.', button: 'Preparar limpeza', run: () => {
      clear.value = '1'; hiddenFor(row).value = '';
      row.dataset.auSecretPending = '0';
      const c = controlFor(row); if (c) c.value = '';
      updateClearButton(row); updateField(row);
    } });
  }
  function updateSaveStatus() {
    if (!form) return;
    const fields = $$('[data-au-field]', form);
    changed = fields.some(row => row.classList.contains('is-dirty'));
    const status = $('[data-au-save-status]', form);
    if (status) {
      status.textContent = changed ? 'Há alterações pendentes. Salve esta seção para aplicar.' : 'Sem alterações pendentes.';
      status.classList.toggle('is-dirty', changed);
    }
  }
  $$('[data-au-switch]', form || root).forEach(input => input.addEventListener('change', () => {
    const row = input.closest('[data-au-field]');
    const label = $('[data-au-switch-label]', row);
    if (label) label.textContent = input.checked ? 'Ligado' : 'Desligado';
    row.classList.toggle('is-dirty', (input.checked ? '1' : '0') !== row.dataset.auInitial);
    updateSaveStatus();
  }));
  if (form) {
    form.addEventListener('submit', e => {
      if ($('[data-au-field].is-editing', form)) {
        e.preventDefault(); textNotice('Confirme ou cancele a edição antes de salvar a seção.', true); return;
      }
      changed = false; // submit proceeds to existing backend, with all 55 contracts unchanged
      const button = form.querySelector('[type=submit]');
      if (button) button.disabled = true;
    });
    $('[data-au-reset-section]', form)?.addEventListener('click', () => {
      if (!changed) return;
      confirmAction({ title: 'Descartar alterações', detail: 'Os valores pendentes nesta seção voltarão ao que está salvo no servidor.', button: 'Descartar', run: () => { changed = false; window.location.reload(); } });
    });
  }

  function copyValue(raw) {
    const value = String(raw || '');
    if (!value) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).then(() => textNotice('Link copiado.'), () => fallbackCopy(value));
    } else fallbackCopy(value);
  }
  function fallbackCopy(value) {
    if (typeof window.showCopyValueDialog === 'function') {
      window.showCopyValueDialog({ title: 'Link de entrada', value, label: 'Endereço', copyLabel: 'Copiar', closeLabel: 'Fechar' });
    } else {
      openModal('auHelpOverlay'); $('#auHelpTitle').textContent = 'Link de entrada'; $('#auHelpText').textContent = value;
    }
  }

  function openUserForm(button) {
    const creating = !button;
    const dialog = $('#auUserForm');
    if (!dialog) return;
    $('#auUserTitle').textContent = creating ? 'Novo acesso' : 'Editar acesso';
    $('#auUserSubmit').textContent = creating ? 'Salvar acesso' : 'Salvar alterações';
    const userId = button?.dataset?.id || '';
    if (!creating && !/^\d+$/.test(userId)) return;
    dialog.action = creating ? '/admin/add-user' : `/admin/update-user/${userId}`;
    $('#auUserEmail').value = button?.dataset?.email || '';
    $('#auUserName').value = button?.dataset?.name || '';
    $('#auUserRole').value = button?.dataset?.role || 'user';
    $('#auUserCanImport').checked = creating ? true : button?.dataset?.import === '1';
    const welcomeGroup = $('[data-au-welcome-group]');
    if (welcomeGroup) welcomeGroup.hidden = !creating;
    const msg = dialog.querySelector('[name=welcome_admin_message]'); if (msg) msg.value = '';
    const send = $('#auUserWelcome'); if (send && !send.disabled) send.checked = creating;
    openModal('auUserOverlay');
    $('#auUserEmail')?.focus();
  }
  function actionDescription(formElement) {
    const kind = formElement.dataset.auConfirm;
    if (kind === 'remove-access') return { title: 'Remover acesso', detail: `Remover ${formElement.dataset.auConfirmLabel || 'esta pessoa'}? O histórico financeiro será preservado, mas o acesso será encerrado.`, button: 'Remover acesso' };
    if (kind === 'disconnect-drive') return { title: 'Desconectar Google Drive', detail: 'O envio de novos backups para a conta do Google Drive será interrompido. As cópias locais continuam preservadas.', button: 'Desconectar' };
    if (kind === 'db-optimize') return { title: 'Otimizar banco', detail: 'Executar manutenção leve do SQLite? A operação pode utilizar recursos do servidor.', button: 'Otimizar' };
    if (kind === 'db-vacuum') return { title: 'Compactar banco (VACUUM)', detail: 'Esta operação pode bloquear o SQLite. Faça backup consistente e execute em janela de manutenção. Confirme somente se estiver pronto para esse procedimento.', word: 'COMPACTAR', button: 'Executar VACUUM' };
    return null;
  }
  $$('form[data-au-confirm]').forEach(el => el.addEventListener('submit', e => {
    e.preventDefault();
    const info = actionDescription(el);
    if (!info) return;
    confirmAction({ ...info, run: () => HTMLFormElement.prototype.submit.call(el) });
  }));
  $('#auRestoreForm')?.addEventListener('submit', e => {
    const word = $('#auRestoreWord').value.trim();
    if (word !== 'RESTAURAR' || !$('#auRestoreAck').checked) {
      e.preventDefault(); textNotice('Digite RESTAURAR e confirme as consequências para continuar.', true);
    }
  });

  // Access search, filter, sort and pagination shared by table and mobile cards.
  const accessUsers = $$('[data-au-access-row]');
  let accessPage = 1;
  function updateAccess() {
    if (!accessUsers.length) return;
    const query = norm($('[data-au-user-search]')?.value);
    const filter = $('[data-au-user-filter]')?.value || 'all';
    const sort = $('[data-au-user-sort]')?.value || 'name';
    const rows = accessUsers.filter(el => {
      const hay = norm(`${el.dataset.auUserName} ${el.dataset.auUserEmail}`);
      if (query && !hay.includes(query)) return false;
      if (filter === 'pending') return el.dataset.auUserPending === '1';
      if (filter === 'never') return el.dataset.auUserNever === '1';
      if (filter !== 'all') return el.dataset.auUserRole === filter;
      return true;
    }).sort((a, b) => {
      if (sort === 'created') return Number(b.dataset.auUserCreated) - Number(a.dataset.auUserCreated);
      if (sort === 'last') return Number(b.dataset.auUserLast) - Number(a.dataset.auUserLast);
      return norm(a.dataset.auUserName).localeCompare(norm(b.dataset.auUserName), 'pt-BR');
    });
    const uniqueCount = new Set(rows.map(r => r.dataset.auUserId)).size;
    const pages = Math.max(1, Math.ceil(uniqueCount / 10));
    accessPage = Math.min(Math.max(accessPage, 1), pages);
    const allowedIds = [...new Set(rows.map(r => r.dataset.auUserId))].slice((accessPage - 1) * 10, accessPage * 10);
    const idSet = new Set(allowedIds);
    accessUsers.forEach(r => { r.hidden = !idSet.has(r.dataset.auUserId); });
    [$$('tbody'), $$('.mobile-users')].flat().filter(Boolean).forEach(parent => {
      rows.filter(r => parent.contains(r)).forEach(row => parent.append(row));
    });
    const countEl = $('[data-au-access-count]'), pageEl = $('[data-au-access-page]');
    if (countEl) countEl.textContent = `${uniqueCount} acesso(s)`;
    if (pageEl) pageEl.textContent = `Página ${accessPage} de ${pages}`;
    const empty = $('[data-au-access-empty]'); if (empty) empty.hidden = uniqueCount > 0;
    $('[data-au-access-prev]')?.toggleAttribute('disabled', accessPage <= 1);
    $('[data-au-access-next]')?.toggleAttribute('disabled', accessPage >= pages);
  }
  $$('[data-au-user-search],[data-au-user-filter],[data-au-user-sort]').forEach(el => {
    el.addEventListener(el.matches('input') ? 'input' : 'change', () => { accessPage = 1; updateAccess(); });
  });
  $('[data-au-access-prev]')?.addEventListener('click', () => { accessPage--; updateAccess(); });
  $('[data-au-access-next]')?.addEventListener('click', () => { accessPage++; updateAccess(); });
  updateAccess();

  const catalog = Array.isArray(window.AP_ADMIN_CATALOG) ? window.AP_ADMIN_CATALOG : [];
  const sections = [
    ['overview','Visão geral'],['access','Acessos'],['google','Login com Google'],
    ['security','Sessão e segurança'],['whatsapp','Envio por WhatsApp'],
    ['email','E-mail transacional'],['push','Alertas e push'],['messages','Mensagens do app'],
    ['backup','Backup e restauração'],['statementPdf','Fatura em PDF com IA'],
    ['database','Banco e manutenção'],['system','Sistema']
  ];
  function showSearchResults(value) {
    const container = $('[data-au-global-results]'); if (!container) return;
    container.replaceChildren();
    const query = norm(value);
    const matches = [...sections.map(([section,label])=>({section,key:'',label})), ...catalog]
      .filter(item => !query || norm(item.label + ' ' + item.key + ' ' + item.section).includes(query)).slice(0, 24);
    if (!matches.length) { container.textContent = 'Nenhuma configuração encontrada.'; return; }
    matches.forEach(item => {
      const a = document.createElement('a');
      a.className = 'admin-link';
      const to = item.section === 'messages' ? '/admin/messages' : `/admin?section=${encodeURIComponent(item.section)}`;
      a.href = to + (item.key ? `#${encodeURIComponent(item.key)}` : '');
      a.textContent = item.label;
      container.append(a);
    });
  }
  $('[data-au-global-search]')?.addEventListener('input', e => showSearchResults(e.target.value));
  const targetField = decodeURIComponent(location.hash.slice(1));
  if (targetField && /^[A-Z0-9_]+$/.test(targetField)) {
    const row = $$('[data-au-field]').find(x => x.dataset.auField === targetField);
    row?.scrollIntoView({ block: 'center' });
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (activeOverlay) { closeModal(); e.preventDefault(); }
      else if (drawer && !drawer.hidden) setDrawer(false);
      else {
        const editing = $('[data-au-field].is-editing');
        if (editing) { closeField(editing, true); e.preventDefault(); }
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); openModal('auSearchOverlay'); showSearchResults('');
    }
    if (activeOverlay && e.key === 'Tab') {
      const candidates = [...activeOverlay.querySelectorAll('button:not([disabled]),input:not([disabled]),select,textarea,a[href]')].filter(x => !x.closest('[hidden]'));
      if (!candidates.length) return;
      const first = candidates[0], last = candidates[candidates.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  window.addEventListener('beforeunload', e => {
    if (!changed) return;
    e.preventDefault(); e.returnValue = '';
  });
  document.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || !root.contains(button)) return;
    if (button.hasAttribute('data-au-modal-close')) { closeModal(); return; }
    if (button.hasAttribute('data-au-user-new')) { openUserForm(null); return; }
    if (button.hasAttribute('data-au-user-edit')) { openUserForm(button); return; }
    if (button.hasAttribute('data-au-email-test-open')) { openModal('auEmailOverlay'); return; }
    if (button.hasAttribute('data-au-restore-open')) { openModal('auRestoreOverlay'); return; }
    if (button.hasAttribute('data-au-copy')) { copyValue(button.dataset.auCopy); return; }
    if (button.hasAttribute('data-au-help')) {
      const tooltip = $('[data-au-tooltip]', button.closest('[data-au-field]'));
      if (tooltip) { tooltip.hidden = !tooltip.hidden; button.setAttribute('aria-expanded', String(!tooltip.hidden)); }
      return;
    }
    if (button.hasAttribute('data-au-edit')) { openField(button.closest('[data-au-field]')); return; }
    if (button.hasAttribute('data-au-cancel')) { closeField(button.closest('[data-au-field]'), true); return; }
    if (button.hasAttribute('data-au-apply')) { applyField(button.closest('[data-au-field]')); return; }
    if (button.hasAttribute('data-au-clear-secret')) { clearSecret(button.closest('[data-au-field]')); return; }
    if (button.id === 'auConfirmSubmit') {
      const c = confirmationCallback;
      if (!c) return;
      if (c.word && $('#auConfirmWord').value.trim() !== c.word) {
        $('#auConfirmWord').setCustomValidity(`Digite ${c.word} exatamente.`);
        $('#auConfirmWord').reportValidity();
        $('#auConfirmWord').setCustomValidity(''); return;
      }
      const run = c.run;
      closeModal();
      run();
    }
  });
  $$('[data-au-editor] input,[data-au-editor] select,[data-au-editor] textarea').forEach(el => el.addEventListener('keydown', e => {
    if (e.key === 'Enter' && el.tagName !== 'TEXTAREA') {
      e.preventDefault(); applyField(el.closest('[data-au-field]'));
    }
  }));
  $$('.au-dialog-overlay').forEach(overlay => overlay.addEventListener('click', e => {
    if (e.target === overlay) closeModal();
  }));
})();
