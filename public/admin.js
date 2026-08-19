// ─────────────────────────────────────────────────────────────
// DiCopy — Admin Management Client Script
// ─────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    // ── Theme Management ──
    const themes = ['dark', 'nord', 'monokai', 'retro', 'light'];
    let themeIndex = 0;
    const savedTheme = localStorage.getItem('dicopy_theme') || 'dark';
    themeIndex = themes.indexOf(savedTheme) >= 0 ? themes.indexOf(savedTheme) : 0;
    applyTheme(themes[themeIndex]);

    function applyTheme(name) {
        document.documentElement.setAttribute('data-theme', name);
        localStorage.setItem('dicopy_theme', name);
        const btn = document.getElementById('btn-theme-toggle');
        if (btn) btn.textContent = `[theme: ${name}]`;
    }

    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
        themeIndex = (themeIndex + 1) % themes.length;
        applyTheme(themes[themeIndex]);
    });

    // ── Toast Helper ──
    const toast = document.getElementById('toast');
    const toastBody = document.getElementById('toast-body');
    const toastTimer = document.getElementById('toastt');
    const toastClose = document.getElementById('toast-close');
    let toastTimeout = null;

    function showToast(msg, duration = 3500) {
        if (toastTimeout) clearTimeout(toastTimeout);
        toastBody.textContent = msg;
        toast.style.display = 'block';

        toastTimer.style.transition = 'none';
        toastTimer.style.transform = 'scaleX(1)';
        requestAnimationFrame(() => {
            toastTimer.style.transition = `transform ${duration}ms linear`;
            toastTimer.style.transform = 'scaleX(0)';
        });

        toastTimeout = setTimeout(() => {
            toast.style.display = 'none';
        }, duration);
    }

    toastClose.addEventListener('click', () => {
        if (toastTimeout) clearTimeout(toastTimeout);
        toast.style.display = 'none';
    });

    // ── Token & Auth State ──
    function getToken() {
        return localStorage.getItem('dicopy_token') || sessionStorage.getItem('dicopy_token') || '';
    }

    function setToken(token) {
        localStorage.setItem('dicopy_token', token);
    }

    function clearToken() {
        localStorage.removeItem('dicopy_token');
        sessionStorage.removeItem('dicopy_token');
    }

    function authHeaders() {
        const token = getToken();
        return token ? { 'Authorization': `Bearer ${token}` } : {};
    }

    // ── DOM References ──
    const sectionLogin = document.getElementById('section-admin-login');
    const sectionDashboard = document.getElementById('section-admin-dashboard');
    const btnAdminLogout = document.getElementById('btn-admin-logout');

    const formLogin = document.getElementById('form-admin-login');
    const inputPassword = document.getElementById('input-admin-password');
    const loginErrorMsg = document.getElementById('login-error-msg');

    // Guest Policy DOM & State
    const formGuestPolicy = document.getElementById('form-guest-policy');
    const guestPermRead = document.getElementById('guest-perm-read');
    const guestPermUpload = document.getElementById('guest-perm-upload');
    const guestPermRename = document.getElementById('guest-perm-rename');
    const guestPermMove = document.getElementById('guest-perm-move');
    const guestPermMkdir = document.getElementById('guest-perm-mkdir');
    const guestPermDelete = document.getElementById('guest-perm-delete');
    const guestPathsContainer = document.getElementById('guest-paths-container');
    const guestPickerTitle = document.getElementById('guest-picker-title');
    const guestFolderList = document.getElementById('guest-folder-list');
    const guestCustomInput = document.getElementById('guest-add-custom-folder');
    const btnGuestAddFolder = document.getElementById('btn-guest-add-folder');
    const btnGuestSelectAll = document.getElementById('btn-guest-select-all');
    const btnGuestDeselectAll = document.getElementById('btn-guest-deselect-all');
    const guestSelectedPaths = new Set();
    const guestCustomPaths = new Set();

    // Users List DOM
    const usersTbody = document.getElementById('users-tbody');
    const btnRefreshUsers = document.getElementById('btn-refresh-users');
    const btnOpenCreateModal = document.getElementById('btn-open-create-modal');

    // Create User Modal DOM & State
    const modalCreate = document.getElementById('modal-create-user');
    const formCreate = document.getElementById('form-create-user');
    const createError = document.getElementById('create-user-error');
    const newPathsContainer = document.getElementById('new-user-paths-container');
    const newPickerTitle = document.getElementById('new-user-picker-title');
    const newFolderList = document.getElementById('new-user-folder-list');
    const newCustomInput = document.getElementById('new-user-add-custom-folder');
    const btnNewAddFolder = document.getElementById('btn-new-user-add-folder');
    const btnNewSelectAll = document.getElementById('btn-new-user-select-all');
    const btnNewDeselectAll = document.getElementById('btn-new-user-deselect-all');
    const newSelectedPaths = new Set();
    const newCustomPaths = new Set();

    // Edit User Modal DOM & State
    const modalEdit = document.getElementById('modal-edit-user');
    const formEdit = document.getElementById('form-edit-user');
    const editError = document.getElementById('edit-user-error');
    const editUserId = document.getElementById('edit-user-id');
    const editUserInfo = document.getElementById('edit-user-info');
    const editUserPw = document.getElementById('edit-user-password');
    const editUserActive = document.getElementById('edit-user-active');
    const editPathsContainer = document.getElementById('edit-user-paths-container');
    const editPickerTitle = document.getElementById('edit-user-picker-title');
    const editFolderList = document.getElementById('edit-user-folder-list');
    const editCustomInput = document.getElementById('edit-user-add-custom-folder');
    const btnEditAddFolder = document.getElementById('btn-edit-user-add-folder');
    const btnEditSelectAll = document.getElementById('btn-edit-user-select-all');
    const btnEditDeselectAll = document.getElementById('btn-edit-user-deselect-all');
    const editSelectedPaths = new Set();
    const editCustomPaths = new Set();

    // Stats
    const statUsersCount = document.getElementById('stat-users-count');
    const statActiveUsers = document.getElementById('stat-active-users');
    const statTotalFiles = document.getElementById('stat-total-files');
    const statTotalSize = document.getElementById('stat-total-size');

    let currentUsersList = [];
    let systemFoldersList = [];

    // ── Check Auth on Startup ──
    checkAdminAuth();

    async function checkAdminAuth() {
        const token = getToken();
        if (!token) {
            showLoginScreen();
            return;
        }

        try {
            const res = await fetch('/api/auth/me', { headers: authHeaders() });
            const data = await res.json();
            if (data && data.user && data.user.role === 'admin') {
                showDashboard();
            } else {
                showLoginScreen();
            }
        } catch (e) {
            showLoginScreen();
        }
    }

    function showLoginScreen() {
        sectionLogin.style.display = 'block';
        sectionDashboard.style.display = 'none';
        btnAdminLogout.style.display = 'none';
        inputPassword.value = '';
        loginErrorMsg.style.display = 'none';
        inputPassword.focus();
    }

    function showDashboard() {
        sectionLogin.style.display = 'none';
        sectionDashboard.style.display = 'block';
        btnAdminLogout.style.display = 'inline-block';
        loadSystemFolders().then(() => {
            loadGuestPolicy();
            loadUsers();
            loadStats();
        });
    }

    // ── Admin Login Form ──
    formLogin.addEventListener('submit', async (e) => {
        e.preventDefault();
        loginErrorMsg.style.display = 'none';
        const password = inputPassword.value;

        try {
            const res = await fetch('/api/auth/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || 'Login failed');
            }

            setToken(data.token);
            showToast('Administrator login successful!');
            showDashboard();
        } catch (err) {
            loginErrorMsg.textContent = err.message;
            loginErrorMsg.style.display = 'block';
        }
    });

    // ── Logout ──
    btnAdminLogout.addEventListener('click', async () => {
        try {
            await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
        } catch (e) { }
        clearToken();
        showToast('Administrator logged out.');
        showLoginScreen();
    });

    // ── Interactive Folder Picker Renderer ──
    function renderFolderPicker(listEl, selectedSet, customSet) {
        listEl.innerHTML = '';
        const allPaths = Array.from(new Set([
            ...systemFoldersList.filter(f => f && f !== '/'),
            ...Array.from(customSet),
            ...Array.from(selectedSet)
        ])).sort();

        if (allPaths.length === 0) {
            listEl.innerHTML = '<div class="folder-picker-empty">(No folders found in system yet. You can manually add a folder path below)</div>';
            return;
        }

        allPaths.forEach(path => {
            const isChecked = selectedSet.has(path);
            const label = document.createElement('label');
            label.className = 'folder-check-item' + (isChecked ? ' selected' : '');

            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.checked = isChecked;
            chk.onchange = () => {
                if (chk.checked) {
                    selectedSet.add(path);
                    label.classList.add('selected');
                } else {
                    selectedSet.delete(path);
                    label.classList.remove('selected');
                }
            };

            const txt = document.createElement('span');
            txt.textContent = '📁 ' + path;

            label.appendChild(chk);
            label.appendChild(txt);
            listEl.appendChild(label);
        });
    }

    function setupPickerHandlers(listEl, selectedSet, customSet, customInput, btnAdd, btnSelectAll, btnDeselectAll) {
        btnSelectAll.addEventListener('click', () => {
            const allPaths = Array.from(new Set([
                ...systemFoldersList.filter(f => f && f !== '/'),
                ...Array.from(customSet),
                ...Array.from(selectedSet)
            ]));
            allPaths.forEach(p => selectedSet.add(p));
            renderFolderPicker(listEl, selectedSet, customSet);
        });

        btnDeselectAll.addEventListener('click', () => {
            selectedSet.clear();
            renderFolderPicker(listEl, selectedSet, customSet);
        });

        const addAction = () => {
            let val = customInput.value.trim();
            if (!val) return;
            if (!val.startsWith('/')) val = '/' + val;
            customSet.add(val);
            selectedSet.add(val);
            customInput.value = '';
            renderFolderPicker(listEl, selectedSet, customSet);
        };

        btnAdd.addEventListener('click', addAction);
        customInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                addAction();
            }
        });
    }

    setupPickerHandlers(guestFolderList, guestSelectedPaths, guestCustomPaths, guestCustomInput, btnGuestAddFolder, btnGuestSelectAll, btnGuestDeselectAll);
    setupPickerHandlers(newFolderList, newSelectedPaths, newCustomPaths, newCustomInput, btnNewAddFolder, btnNewSelectAll, btnNewDeselectAll);
    setupPickerHandlers(editFolderList, editSelectedPaths, editCustomPaths, editCustomInput, btnEditAddFolder, btnEditSelectAll, btnEditDeselectAll);

    // ── Radio Toggle Handlers ──
    function setupRadioToggle(radioName, containerEl, titleEl, listEl, selectedSet, customSet) {
        document.querySelectorAll(`input[name="${radioName}"]`).forEach(radio => {
            radio.addEventListener('change', () => {
                const val = document.querySelector(`input[name="${radioName}"]:checked`)?.value;
                containerEl.style.display = val === 'all' ? 'none' : 'block';
                if (titleEl) {
                    if (val === 'blacklist') {
                        titleEl.textContent = '🚫 Select Folders to Hide (Blacklist):';
                    } else if (val === 'whitelist') {
                        titleEl.textContent = '✅ Select Allowed Folders Only (Whitelist):';
                    }
                }
                renderFolderPicker(listEl, selectedSet, customSet);
            });
        });
    }

    setupRadioToggle('guest-access-mode', guestPathsContainer, guestPickerTitle, guestFolderList, guestSelectedPaths, guestCustomPaths);
    setupRadioToggle('new-user-access-mode', newPathsContainer, newPickerTitle, newFolderList, newSelectedPaths, newCustomPaths);
    setupRadioToggle('edit-user-access-mode', editPathsContainer, editPickerTitle, editFolderList, editSelectedPaths, editCustomPaths);

    // ── Load System Folders ──
    async function loadSystemFolders() {
        try {
            const res = await fetch('/api/folders', { headers: authHeaders() });
            if (!res.ok) return;
            systemFoldersList = await res.json();
            renderFolderPicker(guestFolderList, guestSelectedPaths, guestCustomPaths);
            renderFolderPicker(newFolderList, newSelectedPaths, newCustomPaths);
            renderFolderPicker(editFolderList, editSelectedPaths, editCustomPaths);
        } catch (e) {}
    }

    // ── Guest Policy Handling ──
    async function loadGuestPolicy() {
        try {
            const res = await fetch('/api/admin/guest-policy', { headers: authHeaders() });
            if (!res.ok) return;
            const policy = await res.json();

            const p = policy.permissions || {};
            guestPermRead.checked = p.read !== false;
            guestPermUpload.checked = p.upload !== false;
            guestPermRename.checked = Boolean(p.rename);
            guestPermMove.checked = Boolean(p.move);
            guestPermMkdir.checked = Boolean(p.mkdir);
            guestPermDelete.checked = Boolean(p.delete);

            const mode = policy.accessMode || 'all';
            const radio = document.querySelector(`input[name="guest-access-mode"][value="${mode}"]`);
            if (radio) radio.checked = true;

            guestPathsContainer.style.display = mode === 'all' ? 'none' : 'block';
            if (guestPickerTitle) {
                guestPickerTitle.textContent = mode === 'blacklist'
                    ? '🚫 Select Folders to Hide (Blacklist):'
                    : '✅ Select Allowed Folders Only (Whitelist):';
            }

            guestSelectedPaths.clear();
            (policy.paths || []).forEach(p => guestSelectedPaths.add(p));
            renderFolderPicker(guestFolderList, guestSelectedPaths, guestCustomPaths);
        } catch (e) {
            console.error('Failed to load guest policy:', e);
        }
    }

    formGuestPolicy.addEventListener('submit', async (e) => {
        e.preventDefault();
        const permissions = {
            read: guestPermRead.checked,
            upload: guestPermUpload.checked,
            rename: guestPermRename.checked,
            move: guestPermMove.checked,
            mkdir: guestPermMkdir.checked,
            delete: guestPermDelete.checked
        };

        const accessMode = document.querySelector('input[name="guest-access-mode"]:checked')?.value || 'all';
        const paths = Array.from(guestSelectedPaths);

        try {
            const res = await fetch('/api/admin/guest-policy', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    ...authHeaders()
                },
                body: JSON.stringify({ permissions, accessMode, paths })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to update guest policy');

            showToast('Guest / Public policy settings saved!');
        } catch (err) {
            showToast(`Error: ${err.message}`);
        }
    });

    // ── Load Users & Stats ──
    async function loadUsers() {
        usersTbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--fg-weak); padding: 24px;">Loading users...</td></tr>`;

        try {
            const res = await fetch('/api/admin/users', { headers: authHeaders() });
            if (res.status === 401 || res.status === 403) {
                clearToken();
                showLoginScreen();
                return;
            }

            if (!res.ok) throw new Error('Failed to fetch users list');
            currentUsersList = await res.json();
            renderUsersTable(currentUsersList);
        } catch (e) {
            usersTbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #f04747; padding: 24px;">Error: ${e.message}</td></tr>`;
        }
    }

    async function loadStats() {
        try {
            const res = await fetch('/api/admin/stats', { headers: authHeaders() });
            if (!res.ok) return;
            const stats = await res.json();

            statUsersCount.textContent = stats.totalUsers || 0;
            statActiveUsers.textContent = stats.activeUsers || 0;
            statTotalFiles.textContent = stats.totalFiles || 0;
            statTotalSize.textContent = formatBytes(stats.totalSize || 0);
        } catch (e) { }
    }

    function formatBytes(bytes) {
        if (!bytes || bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    function formatDate(isoString) {
        if (!isoString) return '--';
        const d = new Date(isoString);
        if (isNaN(d.getTime())) return '--';
        return d.toLocaleDateString('en-US') + ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    }

    function renderUsersTable(users) {
        usersTbody.innerHTML = '';

        if (!users || users.length === 0) {
            usersTbody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align: center; color: var(--fg-weak); padding: 32px;">
                        No users created yet. Click "+ Add New User" to create your first user.
                    </td>
                </tr>
            `;
            return;
        }

        users.forEach(user => {
            const tr = document.createElement('tr');

            const statusHtml = user.isActive
                ? `<span class="user-status-badge user-status-active">Active</span>`
                : `<span class="user-status-badge user-status-inactive">Disabled</span>`;

            const p = user.permissions || {};
            const permBadges = `
                <span class="perm-badge ${p.read ? '' : 'disabled'}" title="View & Download Files">👁️ read</span>
                <span class="perm-badge ${p.upload ? '' : 'disabled'}" title="Upload Files">📤 upload</span>
                <span class="perm-badge ${p.rename ? '' : 'disabled'}" title="Rename Files">✏️ rename</span>
                <span class="perm-badge ${p.move ? '' : 'disabled'}" title="Move Files">📁 move</span>
                <span class="perm-badge ${p.mkdir ? '' : 'disabled'}" title="Create Folders">📂 mkdir</span>
                <span class="perm-badge ${p.delete ? '' : 'disabled'}" title="Delete Files">🗑️ delete</span>
            `;

            let accessBadge = '';
            const paths = user.paths || [];
            if (user.accessMode === 'blacklist' && paths.length > 0) {
                accessBadge = `<span class="perm-badge" style="color: #f04747; border-color: rgba(240,71,71,0.4);" title="Hidden: ${paths.join(', ')}">🚫 Hidden (${paths.length} folders)</span>`;
            } else if (user.accessMode === 'whitelist' && paths.length > 0) {
                accessBadge = `<span class="perm-badge" style="color: #43b581; border-color: rgba(67,181,129,0.4);" title="Allowed: ${paths.join(', ')}">✅ Allowed (${paths.length} folders)</span>`;
            } else {
                accessBadge = `<span class="perm-badge" style="color: var(--fg-weak);">🌐 All Open</span>`;
            }

            tr.innerHTML = `
                <td>
                    <strong style="color: var(--fg-max);">${escapeHtml(user.username)}</strong>
                </td>
                <td style="text-align: center;">${statusHtml}</td>
                <td><div style="display: flex; flex-wrap: wrap;">${permBadges}</div></td>
                <td><div>${accessBadge}</div></td>
                <td style="text-align: right; color: var(--fg-weak); font-size: 12px; font-family: var(--font-mono);">${formatDate(user.createdAt)}</td>
                <td style="text-align: right;">
                    <div class="action-links">
                        <a href="javascript:void(0)" class="act-link btn-edit-user">[edit]</a>
                        <a href="javascript:void(0)" class="act-link danger btn-del-user">[del]</a>
                    </div>
                </td>
            `;

            tr.querySelector('.btn-edit-user').onclick = () => openEditModal(user);
            tr.querySelector('.btn-del-user').onclick = () => deleteUser(user);

            usersTbody.appendChild(tr);
        });
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    btnRefreshUsers.addEventListener('click', () => {
        loadSystemFolders().then(() => {
            loadGuestPolicy();
            loadUsers();
            loadStats();
            showToast('Data refreshed.');
        });
    });

    // ── Create User ──
    btnOpenCreateModal.addEventListener('click', () => {
        formCreate.reset();
        createError.style.display = 'none';
        document.getElementById('new-perm-read').checked = true;
        document.getElementById('new-perm-upload').checked = true;
        document.getElementById('new-perm-rename').checked = true;
        document.getElementById('new-perm-move').checked = true;
        document.getElementById('new-perm-mkdir').checked = true;
        document.getElementById('new-perm-delete').checked = false;
        document.getElementById('new-user-active').checked = true;

        document.querySelector('input[name="new-user-access-mode"][value="all"]').checked = true;
        newPathsContainer.style.display = 'none';
        newSelectedPaths.clear();
        newCustomPaths.clear();
        newCustomInput.value = '';
        renderFolderPicker(newFolderList, newSelectedPaths, newCustomPaths);

        openModal(modalCreate);
        document.getElementById('new-user-username').focus();
    });

    formCreate.addEventListener('submit', async (e) => {
        e.preventDefault();
        createError.style.display = 'none';

        const username = document.getElementById('new-user-username').value.trim();
        const password = document.getElementById('new-user-password').value;

        const permissions = {
            read: document.getElementById('new-perm-read').checked,
            upload: document.getElementById('new-perm-upload').checked,
            rename: document.getElementById('new-perm-rename').checked,
            move: document.getElementById('new-perm-move').checked,
            mkdir: document.getElementById('new-perm-mkdir').checked,
            delete: document.getElementById('new-perm-delete').checked
        };

        const accessMode = document.querySelector('input[name="new-user-access-mode"]:checked')?.value || 'all';
        const paths = Array.from(newSelectedPaths);
        const isActive = document.getElementById('new-user-active').checked;

        try {
            const res = await fetch('/api/admin/users', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...authHeaders()
                },
                body: JSON.stringify({ username, password, permissions, accessMode, paths, isActive })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to create user');

            showToast(`User created: ${username}`);
            closeModal(modalCreate);
            loadUsers();
            loadStats();
        } catch (err) {
            createError.textContent = err.message;
            createError.style.display = 'block';
        }
    });

    // ── Edit User ──
    function openEditModal(user) {
        editError.style.display = 'none';
        editUserId.value = user.id;
        editUserInfo.textContent = `User: ${user.username}`;
        editUserPw.value = '';

        const p = user.permissions || {};
        document.getElementById('edit-perm-read').checked = p.read !== false;
        document.getElementById('edit-perm-upload').checked = p.upload !== false;
        document.getElementById('edit-perm-rename').checked = p.rename !== false;
        document.getElementById('edit-perm-move').checked = p.move !== false;
        document.getElementById('edit-perm-mkdir').checked = p.mkdir !== false;
        document.getElementById('edit-perm-delete').checked = Boolean(p.delete);

        const mode = user.accessMode || 'all';
        const radio = document.querySelector(`input[name="edit-user-access-mode"][value="${mode}"]`);
        if (radio) radio.checked = true;

        editPathsContainer.style.display = mode === 'all' ? 'none' : 'block';
        if (editPickerTitle) {
            editPickerTitle.textContent = mode === 'blacklist'
                ? '🚫 Select Folders to Hide (Blacklist):'
                : '✅ Select Allowed Folders Only (Whitelist):';
        }

        editSelectedPaths.clear();
        editCustomPaths.clear();
        editCustomInput.value = '';
        (user.paths || []).forEach(p => editSelectedPaths.add(p));
        renderFolderPicker(editFolderList, editSelectedPaths, editCustomPaths);

        editUserActive.checked = user.isActive !== false;

        openModal(modalEdit);
    }

    formEdit.addEventListener('submit', async (e) => {
        e.preventDefault();
        editError.style.display = 'none';

        const id = editUserId.value;
        const password = editUserPw.value.trim() || undefined;

        const permissions = {
            read: document.getElementById('edit-perm-read').checked,
            upload: document.getElementById('edit-perm-upload').checked,
            rename: document.getElementById('edit-perm-rename').checked,
            move: document.getElementById('edit-perm-move').checked,
            mkdir: document.getElementById('edit-perm-mkdir').checked,
            delete: document.getElementById('edit-perm-delete').checked
        };

        const accessMode = document.querySelector('input[name="edit-user-access-mode"]:checked')?.value || 'all';
        const paths = Array.from(editSelectedPaths);
        const isActive = editUserActive.checked;

        try {
            const res = await fetch(`/api/admin/users/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    ...authHeaders()
                },
                body: JSON.stringify({ password, permissions, accessMode, paths, isActive })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Update failed');

            showToast('User permissions and privacy settings updated.');
            closeModal(modalEdit);
            loadUsers();
            loadStats();
        } catch (err) {
            editError.textContent = err.message;
            editError.style.display = 'block';
        }
    });

    // ── Delete User ──
    async function deleteUser(user) {
        if (!confirm(`Are you sure you want to delete user "${user.username}"?`)) return;

        try {
            const res = await fetch(`/api/admin/users/${user.id}`, {
                method: 'DELETE',
                headers: authHeaders()
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Delete failed');

            showToast(`User "${user.username}" deleted.`);
            loadUsers();
            loadStats();
        } catch (err) {
            showToast(`Error: ${err.message}`);
        }
    }

    // ── Modal Helper ──
    function openModal(el) {
        el.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function closeModal(el) {
        el.style.display = 'none';
        document.body.style.overflow = '';
    }

    document.querySelectorAll('.cpr-modal-close, [data-close]').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.dataset.close;
            if (targetId) {
                const target = document.getElementById(targetId);
                if (target) closeModal(target);
            } else {
                const parentModal = btn.closest('.cpr-modal-overlay');
                if (parentModal) closeModal(parentModal);
            }
        });
    });
});

