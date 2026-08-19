// ─────────────────────────────────────────────────────────────
// DiCopy — Copyparty Frontend Client Implementation
// ─────────────────────────────────────────────────────────────

// ── File Extension Categories ──
const EXT_MAP = {
    audio: new Set(['.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.opus', '.weba', '.wma', '.mid', '.midi']),
    video: new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi', '.m4v', '.ogv', '.flv', '.wmv']),
    image: new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.avif']),
    doc:   new Set(['.pdf', '.doc', '.docx', '.odt', '.rtf', '.epub', '.xls', '.xlsx', '.ppt', '.pptx']),
    code:  new Set(['.txt', '.md', '.json', '.js', '.ts', '.css', '.html', '.xml', '.py', '.sh', '.bat', '.ps1', '.c', '.cpp', '.h', '.java', '.php', '.rs', '.go', '.sql', '.yaml', '.yml', '.ini', '.log']),
    arch:  new Set(['.zip', '.tar', '.gz', '.7z', '.rar', '.bz2', '.xz', '.tgz', '.iso'])
};

function getExt(filename) {
    const idx = filename.lastIndexOf('.');
    return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

function getFileType(filename) {
    const ext = getExt(filename);
    if (EXT_MAP.audio.has(ext)) return 'audio';
    if (EXT_MAP.video.has(ext)) return 'video';
    if (EXT_MAP.image.has(ext)) return 'image';
    if (EXT_MAP.doc.has(ext)) return 'doc';
    if (EXT_MAP.code.has(ext)) return 'code';
    if (EXT_MAP.arch.has(ext)) return 'arch';
    return 'other';
}

function getFileIcon(type) {
    switch (type) {
        case 'folder': return '📁';
        case 'audio':  return '🎵';
        case 'video':  return '🎬';
        case 'image':  return '🖼️';
        case 'doc':    return '📄';
        case 'code':   return '💻';
        case 'arch':   return '📦';
        default:       return '📄';
    }
}

// ── Formatters ──
function formatSize(bytes) {
    if (!bytes || bytes === 0) return { text: '0 B', cls: 'sz-b' };
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const val = parseFloat((bytes / Math.pow(k, i)).toFixed(2));
    const cls = i === 0 ? 'sz-b' : (i === 1 ? 'sz-k' : (i === 2 ? 'sz-m' : 'sz-g'));
    return { text: `${val} ${sizes[i]}`, cls };
}

function formatDate(isoString) {
    if (!isoString) return '--';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '--';
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    const hr = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yr}-${mo}-${da} ${hr}:${mi}`;
}

function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatEta(seconds) {
    if (!isFinite(seconds) || seconds <= 0) return '0s';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
}

// ── Main State ──
document.addEventListener('DOMContentLoaded', () => {
    let currentFolder = '/';
    let currentFiles = [];
    let currentFolders = [];
    let selectedIds = new Set();
    let sortKey = 'name';
    let sortAsc = true;
    let viewMode = localStorage.getItem('dicopy_view_mode') || 'list';
    let activeFilter = 'all';
    let searchQuery = '';

    // Playback state
    let audioPlaylist = [];
    let currentTrackIndex = -1;
    let isLooping = false;
    let isShuffling = false;

    // Active media / preview abort controller
    let activeMediaAbort = null;

    // User authentication state
    let currentUser = null;
    let hasSystemUsers = false;

    // Toast Timer
    let toastTimeout = null;

    // ── DOM References ──
    const breadcrumbs = document.getElementById('breadcrumbs');
    const dirInfoText = document.getElementById('dir-info-text');
    const filesTbody = document.getElementById('files-tbody');
    const filesGrid = document.getElementById('files-grid');
    const fileTableWrapper = document.getElementById('file-table-wrapper');
    const fileGridWrapper = document.getElementById('file-grid-wrapper');
    const emptyState = document.getElementById('empty-state');
    const chkSelectAll = document.getElementById('chk-select-all');

    // Drawers
    const opSearch = document.getElementById('op_search');
    const opBup = document.getElementById('op_bup');
    const btnToggleSearch = document.getElementById('btn-toggle-search');
    const btnToggleUpload = document.getElementById('btn-toggle-upload');
    const srchInput = document.getElementById('srch_input');
    const srchClear = document.getElementById('srch_clear');
    const filterChips = document.querySelectorAll('.chip');
    const uploadTargetDir = document.getElementById('upload-target-dir');

    // Selection Bar
    const actBar = document.getElementById('act_bar');
    const actBarCount = document.getElementById('act-bar-count');
    const btnBatchDownload = document.getElementById('btn-batch-download');
    const btnBatchMove = document.getElementById('btn-batch-move');
    const btnBatchDelete = document.getElementById('btn-batch-delete');
    const btnDeselectAll = document.getElementById('btn-deselect-all');

    // Buttons in Nombar
    const btnRoot = document.getElementById('btn-root');
    const btnMkdir = document.getElementById('btn-mkdir');
    const btnViewToggle = document.getElementById('btn-view-toggle');
    const btnThemeToggle = document.getElementById('btn-theme-toggle');
    const btnUserAuth = document.getElementById('btn-user-auth');
    const btnStats = document.getElementById('btn-stats');
    const btnHelp = document.getElementById('btn-help');
    const btnRefresh = document.getElementById('btn-refresh');

    // Sorting Table Headers
    const sortHeaders = {
        name: document.getElementById('th-sort-name'),
        size: document.getElementById('th-sort-size'),
        date: document.getElementById('th-sort-date')
    };

    // Upload Elements
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const folderInput = document.getElementById('folder-input');
    const btnBrowseFiles = document.getElementById('btn-browse-files');
    const btnBrowseFolder = document.getElementById('btn-browse-folder');
    const btnStartUpload = document.getElementById('btn-start-upload');
    const btnClearQueue = document.getElementById('btn-clear-queue');
    const queueContainer = document.getElementById('upload-queue-container');
    const queueCountText = document.getElementById('queue-count-text');
    const queueSpeedText = document.getElementById('queue-speed-text');
    const queueEtaText = document.getElementById('queue-eta-text');
    const queueProgressBar = document.getElementById('queue-progress-bar');
    const uploadFileItems = document.getElementById('upload-file-items');
    const dragOverlay = document.getElementById('drag-overlay');

    let uploadQueue = [];

    // Docked Audio Player Elements
    const playerDock = document.getElementById('player-dock');
    const dockAudio = document.getElementById('dock-audio-elem');
    const btnPlayerPlay = document.getElementById('btn-player-play');
    const btnPlayerPrev = document.getElementById('btn-player-prev');
    const btnPlayerNext = document.getElementById('btn-player-next');
    const btnPlayerLoop = document.getElementById('btn-player-loop');
    const btnPlayerShuffle = document.getElementById('btn-player-shuffle');
    const playerTrackTitle = document.getElementById('player-track-title');
    const playerTrackTime = document.getElementById('player-track-time');
    const playerSeekbarWrap = document.getElementById('player-seekbar-wrap');
    const playerSeekbarFill = document.getElementById('player-seekbar-fill');
    const playerVolume = document.getElementById('player-volume');
    const btnPlayerMute = document.getElementById('btn-player-mute');
    const btnPlayerPlaylist = document.getElementById('btn-player-playlist');
    const playlistDrawer = document.getElementById('player-playlist-drawer');
    const playlistItems = document.getElementById('playlist-items');
    const playlistCount = document.getElementById('playlist-count');
    const btnClearPlaylist = document.getElementById('btn-clear-playlist');
    const btnPlayerClose = document.getElementById('btn-player-close');

    // Modals
    const modalVideo = document.getElementById('modal-video');
    const modalVideoElem = document.getElementById('modal-video-elem');
    const modalVideoTitle = document.getElementById('modal-video-title');
    const videoLoader = document.getElementById('video-loader');

    const modalImage = document.getElementById('modal-image');
    const modalImageElem = document.getElementById('modal-image-elem');
    const modalImageTitle = document.getElementById('modal-image-title');
    const imageLoader = document.getElementById('image-loader');
    const btnImgPrev = document.getElementById('btn-img-prev');
    const btnImgNext = document.getElementById('btn-img-next');
    let currentImageIndex = -1;
    let galleryImages = [];

    const modalText = document.getElementById('modal-text');
    const modalTextContent = document.getElementById('modal-text-content');
    const modalTextTitle = document.getElementById('modal-text-title');
    const textLoader = document.getElementById('text-loader');
    const btnCopyText = document.getElementById('btn-copy-text');

    const modalMkdir = document.getElementById('modal-mkdir');
    const mkdirInput = document.getElementById('mkdir-input');
    const btnMkdirSubmit = document.getElementById('btn-mkdir-submit');

    const modalRename = document.getElementById('modal-rename');
    const renameFileId = document.getElementById('rename-file-id');
    const renameInput = document.getElementById('rename-input');
    const btnRenameSubmit = document.getElementById('btn-rename-submit');

    const modalMove = document.getElementById('modal-move');
    const moveTargetInfo = document.getElementById('move-target-info');
    const moveFolderSelect = document.getElementById('move-folder-select');
    const moveFolderCustom = document.getElementById('move-folder-custom');
    const btnMoveSubmit = document.getElementById('btn-move-submit');

    const modalLogin = document.getElementById('modal-login');
    const formSiteLogin = document.getElementById('form-site-login');
    const loginUsername = document.getElementById('login-username');
    const loginPassword = document.getElementById('login-password');
    const siteLoginError = document.getElementById('site-login-error');



    const modalStats = document.getElementById('modal-stats');
    const modalHelp = document.getElementById('modal-help');

    // Toast
    const toast = document.getElementById('toast');
    const toastBody = document.getElementById('toast-body');
    const toastTimer = document.getElementById('toastt');
    const toastClose = document.getElementById('toast-close');

    // ── Theme Management ──
    const themes = ['dark', 'nord', 'monokai', 'retro', 'light'];
    let themeIndex = 0;
    const savedTheme = localStorage.getItem('dicopy_theme') || 'dark';
    themeIndex = themes.indexOf(savedTheme) >= 0 ? themes.indexOf(savedTheme) : 0;
    applyTheme(themes[themeIndex]);

    function applyTheme(name) {
        document.documentElement.setAttribute('data-theme', name);
        localStorage.setItem('dicopy_theme', name);
        btnThemeToggle.textContent = `[theme: ${name}]`;
    }

    btnThemeToggle.addEventListener('click', () => {
        themeIndex = (themeIndex + 1) % themes.length;
        applyTheme(themes[themeIndex]);
        showToast(`Theme changed: ${themes[themeIndex]}`);
    });

    // ── User Authentication & Token Helpers ──
    function getAuthToken() {
        return localStorage.getItem('dicopy_token') || sessionStorage.getItem('dicopy_token') || '';
    }
    function setAuthToken(token) {
        localStorage.setItem('dicopy_token', token);
    }
    function clearAuthToken() {
        localStorage.removeItem('dicopy_token');
        sessionStorage.removeItem('dicopy_token');
    }
    function getAuthHeaders(extraHeaders = {}) {
        const token = getAuthToken();
        return token ? { 'Authorization': `Bearer ${token}`, ...extraHeaders } : { ...extraHeaders };
    }

    let effectivePolicy = null;
    let guestPolicy = null;

    async function checkCurrentUser() {
        try {
            const res = await fetch('/api/auth/me', { headers: getAuthHeaders() });
            const data = await res.json();
            currentUser = data.user || null;
            guestPolicy = data.guestPolicy || null;
            effectivePolicy = data.effectivePolicy || null;
            hasSystemUsers = Boolean(data.hasUsers);
            updateUserAuthUI();
        } catch (e) {
            console.error('Auth check error:', e);
            updateUserAuthUI();
        }
    }

    function updateUserAuthUI() {
        if (currentUser) {
            if (currentUser.role === 'admin') {
                btnUserAuth.textContent = '[🛡️ admin]';
                btnUserAuth.classList.add('highlight');
            } else {
                btnUserAuth.textContent = `[👤 ${currentUser.username}]`;
                btnUserAuth.classList.add('highlight');
            }
        } else {
            btnUserAuth.textContent = '[👤 login]';
            btnUserAuth.classList.remove('highlight');
        }
        applyPermissionsToUI();
    }

    function userCan(action) {
        if (currentUser && currentUser.role === 'admin') return true;
        if (effectivePolicy) {
            if (effectivePolicy.role === 'admin') return true;
            return effectivePolicy.permissions && effectivePolicy.permissions[action] !== false;
        }
        return !hasSystemUsers;
    }

    function applyPermissionsToUI() {
        const canUpload = userCan('upload');
        const canMkdir = userCan('mkdir');
        const canDelete = userCan('delete');
        const canMove = userCan('move');
        const canRename = userCan('rename');
        const canRead = userCan('read');

        btnToggleUpload.style.display = canUpload ? 'inline-block' : 'none';
        if (!canUpload) opBup.style.display = 'none';
        btnMkdir.style.display = canMkdir ? 'inline-block' : 'none';
        if (btnBatchDelete) btnBatchDelete.style.display = canDelete ? 'inline-block' : 'none';
        if (btnBatchMove) btnBatchMove.style.display = canMove ? 'inline-block' : 'none';
    }

    btnUserAuth.addEventListener('click', () => {
        if (currentUser) {
            if (confirm(`You are logged in as "${currentUser.username}". Do you want to log out?`)) {
                fetch('/api/auth/logout', { method: 'POST', headers: getAuthHeaders() }).catch(() => {});
                clearAuthToken();
                currentUser = null;
                showToast('Logged out.');
                checkCurrentUser().then(() => fetchFolderContents());
            }
        } else {
            siteLoginError.style.display = 'none';
            loginUsername.value = '';
            loginPassword.value = '';
            openModal(modalLogin);
            loginUsername.focus();
        }
    });

    formSiteLogin.addEventListener('submit', async (e) => {
        e.preventDefault();
        siteLoginError.style.display = 'none';
        const username = loginUsername.value.trim();
        const password = loginPassword.value;

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Login failed');

            setAuthToken(data.token);
            currentUser = data.user;
            showToast(`Login successful: ${currentUser.username}`);
            closeModal(modalLogin);
            updateUserAuthUI();
            fetchFolderContents();
        } catch (err) {
            siteLoginError.textContent = err.message;
            siteLoginError.style.display = 'block';
        }
    });

    checkCurrentUser();

    // ── View Mode Toggle ──
    function applyViewMode(mode) {
        viewMode = mode;
        localStorage.setItem('dicopy_view_mode', mode);
        if (mode === 'grid') {
            fileTableWrapper.style.display = 'none';
            fileGridWrapper.style.display = 'block';
            btnViewToggle.textContent = '[view: ☷]';
        } else {
            fileTableWrapper.style.display = 'block';
            fileGridWrapper.style.display = 'none';
            btnViewToggle.textContent = '[view: ☰]';
        }
    }
    applyViewMode(viewMode);

    btnViewToggle.addEventListener('click', () => {
        applyViewMode(viewMode === 'list' ? 'grid' : 'list');
    });

    // ── Toast Notification ──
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

    function getFileAuthQuery() {
        const token = getAuthToken();
        return token ? `?authToken=${encodeURIComponent(token)}` : '';
    }

    // ── Breadcrumb & Routing ──
    function safeDecodeURI(str) {
        if (!str || typeof str !== 'string') return '';
        try {
            let dec = decodeURIComponent(str);
            if (dec.includes('%')) {
                try { dec = decodeURIComponent(dec); } catch (e) {}
            }
            return dec;
        } catch (e) {
            return str;
        }
    }

    function setFolder(folderPath, updateHash = true) {
        currentFolder = normalizePath(folderPath);
        uploadTargetDir.textContent = currentFolder;
        selectedIds.clear();
        updateActBar();
        renderBreadcrumbs();
        fetchFolderContents();
        if (updateHash) {
            const currentHash = normalizePath(safeDecodeURI(location.hash.slice(1)));
            if (currentHash !== currentFolder) {
                location.hash = '#' + currentFolder;
            }
        }
    }

    function normalizePath(p) {
        if (!p || typeof p !== 'string') return '/';
        let clean = safeDecodeURI(p).trim().replace(/\\/g, '/');
        if (!clean.startsWith('/')) clean = '/' + clean;
        clean = clean.replace(/\/+/g, '/');
        if (clean.length > 1 && clean.endsWith('/')) {
            clean = clean.slice(0, -1);
        }
        return clean;
    }

    function renderBreadcrumbs() {
        breadcrumbs.innerHTML = '';

        const rootLink = document.createElement('a');
        rootLink.className = 'crumb-link';
        rootLink.textContent = '//';
        rootLink.title = 'Root Directory';
        rootLink.onclick = () => setFolder('/');
        breadcrumbs.appendChild(rootLink);

        if (currentFolder === '/') return;

        const parts = currentFolder.split('/').filter(Boolean);
        let accPath = '';

        parts.forEach((seg, i) => {
            const sep = document.createElement('span');
            sep.className = 'crumb-sep';
            sep.textContent = '/';
            breadcrumbs.appendChild(sep);

            accPath += '/' + seg;
            const segPath = accPath;

            if (i === parts.length - 1) {
                const cur = document.createElement('span');
                cur.className = 'crumb-current';
                cur.textContent = seg;
                breadcrumbs.appendChild(cur);
            } else {
                const link = document.createElement('a');
                link.className = 'crumb-link';
                link.textContent = seg;
                link.onclick = () => setFolder(segPath);
                breadcrumbs.appendChild(link);
            }
        });
    }

    btnRoot.addEventListener('click', () => setFolder('/'));

    // Handle hash change navigation
    window.addEventListener('hashchange', () => {
        const hash = safeDecodeURI(location.hash.slice(1));
        const norm = normalizePath(hash);
        if (norm !== currentFolder) {
            setFolder(norm, false);
        }
    });

    // ── Fetch Folder Contents ──
    async function fetchFolderContents() {
        dirInfoText.textContent = 'Loading contents...';
        try {
            const res = await fetch(`/api/files?folder=${encodeURIComponent(currentFolder)}`, {
                headers: getAuthHeaders()
            });

            if (res.status === 401) {
                currentUser = null;
                updateUserAuthUI();
                dirInfoText.textContent = 'Please log in to access this directory [👤 login].';
                currentFolders = [];
                currentFiles = [];
                renderView();
                return;
            }
            if (res.status === 403) {
                dirInfoText.textContent = 'You do not have permission to view this directory or it is hidden.';
                currentFolders = [];
                currentFiles = [];
                renderView();
                return;
            }
            if (!res.ok) throw new Error('Failed to load directory');
            const data = await res.json();

            currentFolders = data.folders || [];
            currentFiles = data.files || [];

            renderView();
        } catch (e) {
            console.error(e);
            dirInfoText.textContent = 'Error: Failed to load directory';
            showToast('Error: Failed to load directory');
        }
    }

    // ── Render Views (List & Grid) ──
    function getFilteredAndSortedItems() {
        let files = [...currentFiles];
        let folders = [...currentFolders];

        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            files = files.filter(f => f.filename.toLowerCase().includes(q));
            folders = folders.filter(f => f.name.toLowerCase().includes(q));
        }

        if (activeFilter !== 'all') {
            files = files.filter(f => {
                const type = getFileType(f.filename);
                if (activeFilter === 'media') return type === 'audio' || type === 'video';
                if (activeFilter === 'images') return type === 'image';
                if (activeFilter === 'docs') return type === 'doc';
                if (activeFilter === 'archives') return type === 'arch';
                if (activeFilter === 'code') return type === 'code';
                return true;
            });
            if (activeFilter !== 'all') {
                folders = [];
            }
        }

        folders.sort((a, b) => sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));

        files.sort((a, b) => {
            let res = 0;
            if (sortKey === 'name') {
                res = a.filename.localeCompare(b.filename);
            } else if (sortKey === 'size') {
                res = (a.size || 0) - (b.size || 0);
            } else if (sortKey === 'date') {
                res = new Date(a.uploadDate || 0) - new Date(b.uploadDate || 0);
            }
            return sortAsc ? res : -res;
        });

        return { folders, files };
    }

    function renderView() {
        const { folders, files } = getFilteredAndSortedItems();

        const totalItems = folders.length + files.length;
        let totalBytes = 0;
        files.forEach(f => totalBytes += (f.size || 0));
        const formattedTotal = formatSize(totalBytes);

        dirInfoText.textContent = `${totalItems} items (${folders.length} folders, ${files.length} files) — ${formattedTotal.text} total`;

        if (folders.length === 0 && files.length === 0 && currentFolder === '/') {
            emptyState.style.display = 'block';
        } else {
            emptyState.style.display = 'none';
        }

        renderTable(folders, files);
        renderGrid(folders, files);
    }

    function renderTable(folders, files) {
        filesTbody.innerHTML = '';
        const canDel = userCan('delete');
        const canRen = userCan('rename');
        const canMov = userCan('move');
        const canRead = userCan('read');

        // Parent Directory Row (drop target to move up)
        if (currentFolder !== '/') {
            const parentRow = document.createElement('tr');
            parentRow.className = 'parent-dir-row' + (canMov ? ' folder-drop-target' : '');
            const parentPath = currentFolder.substring(0, currentFolder.lastIndexOf('/')) || '/';

            parentRow.innerHTML = `
                <td></td>
                <td colspan="4">
                    <div class="file-name-cell">
                        <span class="file-icon">📁</span>
                        <a href="javascript:void(0)" class="folder-link">.. [parent directory]</a>
                    </div>
                </td>
            `;
            parentRow.querySelector('.folder-link').onclick = () => setFolder(parentPath);

            if (canMov) {
                parentRow.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    parentRow.classList.add('drag-hover');
                });
                parentRow.addEventListener('dragleave', () => parentRow.classList.remove('drag-hover'));
                parentRow.addEventListener('drop', (e) => {
                    e.preventDefault();
                    parentRow.classList.remove('drag-hover');
                    try {
                        const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                        if (data && data.ids) executeMove(data.ids, parentPath);
                    } catch (err) { }
                });
            }

            filesTbody.appendChild(parentRow);
        }

        // Folders
        folders.forEach(folder => {
            const tr = document.createElement('tr');
            if (canMov) tr.className = 'folder-drop-target';
            const sz = formatSize(folder.totalSize || 0);
            tr.innerHTML = `
                <td class="td-chk"></td>
                <td>
                    <div class="file-name-cell">
                        <span class="file-icon">📁</span>
                        <a href="javascript:void(0)" class="folder-link">${escapeHtml(folder.name)}/</a>
                        <span class="tag-badge">${folder.itemCount} items</span>
                    </div>
                </td>
                <td class="td-size"><span class="cpr-size-pill ${sz.cls}">${sz.text}</span></td>
                <td class="td-date">--</td>
                <td class="td-acts">
                    <div class="action-links">
                        <a href="javascript:void(0)" class="act-link open-dir">[open]</a>
                        ${canDel ? `<a href="javascript:void(0)" class="act-link danger del-dir">[del]</a>` : ''}
                    </div>
                </td>
            `;

            tr.querySelector('.folder-link').onclick = () => setFolder(folder.path);
            tr.querySelector('.open-dir').onclick = () => setFolder(folder.path);
            const delBtn = tr.querySelector('.del-dir');
            if (delBtn) delBtn.onclick = () => deleteFolder(folder.path);

            if (canMov) {
                tr.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    tr.classList.add('drag-hover');
                });
                tr.addEventListener('dragleave', () => tr.classList.remove('drag-hover'));
                tr.addEventListener('drop', (e) => {
                    e.preventDefault();
                    tr.classList.remove('drag-hover');
                    try {
                        const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                        if (data && data.ids) executeMove(data.ids, folder.path);
                    } catch (err) { }
                });
            }

            filesTbody.appendChild(tr);
        });

        // Files
        files.forEach(file => {
            const tr = document.createElement('tr');
            const type = getFileType(file.filename);
            const icon = getFileIcon(type);
            const sz = formatSize(file.size);
            const isSelected = selectedIds.has(file.id);

            if (isSelected) tr.classList.add('selected');

            if (canMov) {
                tr.draggable = true;
                tr.addEventListener('dragstart', (e) => {
                    const ids = selectedIds.has(file.id) ? Array.from(selectedIds) : [file.id];
                    e.dataTransfer.setData('text/plain', JSON.stringify({ ids }));
                    e.dataTransfer.effectAllowed = 'move';
                    tr.classList.add('dragging-item');
                });
                tr.addEventListener('dragend', () => tr.classList.remove('dragging-item'));
            }

            tr.innerHTML = `
                <td class="td-chk">
                    <input type="checkbox" class="file-chk" data-id="${file.id}" ${isSelected ? 'checked' : ''}>
                </td>
                <td>
                    <div class="file-name-cell">
                        <span class="file-icon">${icon}</span>
                        <span class="file-link" title="${escapeHtml(file.filename)}">${escapeHtml(file.filename)}</span>
                        ${type === 'audio' || type === 'video' ? `<span class="tag-badge">${type}</span>` : ''}
                    </div>
                </td>
                <td class="td-size"><span class="cpr-size-pill ${sz.cls}">${sz.text}</span></td>
                <td class="td-date">${formatDate(file.uploadDate)}</td>
                <td class="td-acts">
                    <div class="action-links">
                        ${(type === 'audio' || type === 'video') && canRead ? `<a href="javascript:void(0)" class="act-link act-play">[play]</a>` : ''}
                        ${(type === 'image' || type === 'code') && canRead ? `<a href="javascript:void(0)" class="act-link act-view">[view]</a>` : ''}
                        ${canRead ? `<a href="javascript:void(0)" class="act-link act-dl">[dl]</a>` : ''}
                        ${canMov ? `<a href="javascript:void(0)" class="act-link act-move">[mov]</a>` : ''}
                        ${canRen ? `<a href="javascript:void(0)" class="act-link act-rename">[ren]</a>` : ''}
                        ${canDel ? `<a href="javascript:void(0)" class="act-link danger act-del">[del]</a>` : ''}
                    </div>
                </td>
            `;

            const chk = tr.querySelector('.file-chk');
            chk.addEventListener('change', () => {
                if (chk.checked) selectedIds.add(file.id);
                else selectedIds.delete(file.id);
                tr.classList.toggle('selected', chk.checked);
                updateActBar();
            });

            tr.querySelector('.file-link').onclick = () => handlePrimaryFileAction(file);

            const playBtn = tr.querySelector('.act-play');
            if (playBtn) playBtn.onclick = () => playMedia(file);

            const viewBtn = tr.querySelector('.act-view');
            if (viewBtn) viewBtn.onclick = () => viewFile(file);

            const dlBtn = tr.querySelector('.act-dl');
            if (dlBtn) dlBtn.onclick = () => downloadSingleFile(file);

            const movBtn = tr.querySelector('.act-move');
            if (movBtn) movBtn.onclick = () => openMoveModal([file.id], file.filename);

            const renBtn = tr.querySelector('.act-rename');
            if (renBtn) renBtn.onclick = () => openRenameModal(file);

            const delBtn = tr.querySelector('.act-del');
            if (delBtn) delBtn.onclick = () => deleteSingleFile(file);

            filesTbody.appendChild(tr);
        });

        chkSelectAll.checked = files.length > 0 && files.every(f => selectedIds.has(f.id));
    }

    function renderGrid(folders, files) {
        filesGrid.innerHTML = '';
        const canDel = userCan('delete');
        const canMov = userCan('move');
        const canRead = userCan('read');

        // Folders
        folders.forEach(folder => {
            const card = document.createElement('div');
            card.className = 'grid-card' + (canMov ? ' folder-drop-target' : '');
            const sz = formatSize(folder.totalSize || 0);

            card.innerHTML = `
                <div class="grid-card-icon">📁</div>
                <div class="grid-card-name">${escapeHtml(folder.name)}/</div>
                <div class="grid-card-meta">
                    <span class="cpr-size-pill ${sz.cls}">${sz.text}</span>
                    <span class="tag-badge">${folder.itemCount} items</span>
                </div>
            `;
            card.onclick = () => setFolder(folder.path);

            if (canMov) {
                card.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    card.classList.add('drag-hover');
                });
                card.addEventListener('dragleave', () => card.classList.remove('drag-hover'));
                card.addEventListener('drop', (e) => {
                    e.preventDefault();
                    card.classList.remove('drag-hover');
                    try {
                        const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                        if (data && data.ids) executeMove(data.ids, folder.path);
                    } catch (err) { }
                });
            }

            filesGrid.appendChild(card);
        });

        // Files
        files.forEach(file => {
            const card = document.createElement('div');
            card.className = 'grid-card';
            const type = getFileType(file.filename);
            const icon = getFileIcon(type);
            const sz = formatSize(file.size);
            const isSelected = selectedIds.has(file.id);

            if (isSelected) card.classList.add('selected');

            if (canMov) {
                card.draggable = true;
                card.addEventListener('dragstart', (e) => {
                    const ids = selectedIds.has(file.id) ? Array.from(selectedIds) : [file.id];
                    e.dataTransfer.setData('text/plain', JSON.stringify({ ids }));
                    e.dataTransfer.effectAllowed = 'move';
                    card.classList.add('dragging-item');
                });
                card.addEventListener('dragend', () => card.classList.remove('dragging-item'));
            }

            card.innerHTML = `
                <input type="checkbox" class="grid-card-chk" data-id="${file.id}" ${isSelected ? 'checked' : ''}>
                <div class="grid-card-icon">${icon}</div>
                <div class="grid-card-name" title="${escapeHtml(file.filename)}">${escapeHtml(file.filename)}</div>
                <div class="grid-card-meta">
                    <span class="cpr-size-pill ${sz.cls}">${sz.text}</span>
                </div>
                <div class="grid-card-acts">
                    ${(type === 'audio' || type === 'video') && canRead ? `<a href="javascript:void(0)" class="act-link act-play">[play]</a>` : ''}
                    ${canRead ? `<a href="javascript:void(0)" class="act-link act-dl">[dl]</a>` : ''}
                    ${canMov ? `<a href="javascript:void(0)" class="act-link act-move">[mov]</a>` : ''}
                    ${canDel ? `<a href="javascript:void(0)" class="act-link danger act-del">[del]</a>` : ''}
                </div>
            `;

            const chk = card.querySelector('.grid-card-chk');
            chk.addEventListener('change', (e) => {
                e.stopPropagation();
                if (chk.checked) selectedIds.add(file.id);
                else selectedIds.delete(file.id);
                card.classList.toggle('selected', chk.checked);
                updateActBar();
            });

            card.onclick = (e) => {
                if (e.target.tagName === 'A' || e.target.tagName === 'INPUT') return;
                handlePrimaryFileAction(file);
            };

            const playBtn = card.querySelector('.act-play');
            if (playBtn) playBtn.onclick = (e) => { e.stopPropagation(); playMedia(file); };

            const dlBtn = card.querySelector('.act-dl');
            if (dlBtn) dlBtn.onclick = (e) => { e.stopPropagation(); downloadSingleFile(file); };

            const movBtn = card.querySelector('.act-move');
            if (movBtn) movBtn.onclick = (e) => { e.stopPropagation(); openMoveModal([file.id], file.filename); };

            const delBtn = card.querySelector('.act-del');
            if (delBtn) delBtn.onclick = (e) => { e.stopPropagation(); deleteSingleFile(file); };

            filesGrid.appendChild(card);
        });
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // ── Primary Actions by Type ──
    function handlePrimaryFileAction(file) {
        const type = getFileType(file.filename);
        if (type === 'audio' || type === 'video') {
            playMedia(file);
        } else if (type === 'image' || type === 'code' || type === 'doc') {
            viewFile(file);
        } else {
            downloadSingleFile(file);
        }
    }

    // ── Sorting ──
    Object.keys(sortHeaders).forEach(key => {
        const th = sortHeaders[key];
        if (!th) return;
        th.addEventListener('click', () => {
            if (sortKey === key) {
                sortAsc = !sortAsc;
            } else {
                sortKey = key;
                sortAsc = true;
            }
            updateSortUI();
            renderView();
        });
    });

    function updateSortUI() {
        Object.keys(sortHeaders).forEach(key => {
            const th = sortHeaders[key];
            if (!th) return;
            const icon = th.querySelector('.sort-icon');
            if (sortKey === key) {
                th.classList.add('active');
                if (icon) icon.textContent = sortAsc ? '▲' : '▼';
            } else {
                th.classList.remove('active');
                if (icon) icon.textContent = '';
            }
        });
    }

    btnRefresh.addEventListener('click', () => {
        fetchFolderContents();
        showToast('Directory refreshed');
    });

    // ── Search & Filter ──
    btnToggleSearch.addEventListener('click', () => {
        const isHidden = opSearch.style.display === 'none';
        opSearch.style.display = isHidden ? 'block' : 'none';
        btnToggleSearch.classList.toggle('highlight', isHidden);
        if (isHidden) srchInput.focus();
    });

    srchInput.addEventListener('input', () => {
        searchQuery = srchInput.value.trim();
        renderView();
    });

    srchClear.addEventListener('click', () => {
        srchInput.value = '';
        searchQuery = '';
        renderView();
    });

    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeFilter = chip.dataset.filter;
            renderView();
        });
    });

    // ── Multi-select Action Bar ──
    chkSelectAll.addEventListener('change', () => {
        const { files } = getFilteredAndSortedItems();
        if (chkSelectAll.checked) {
            files.forEach(f => selectedIds.add(f.id));
        } else {
            selectedIds.clear();
        }
        renderView();
        updateActBar();
    });

    function updateActBar() {
        if (selectedIds.size > 0) {
            actBar.style.display = 'block';
            let selBytes = 0;
            currentFiles.forEach(f => {
                if (selectedIds.has(f.id)) selBytes += (f.size || 0);
            });
            const formatted = formatSize(selBytes);
            actBarCount.textContent = `${selectedIds.size} files selected (${formatted.text})`;
        } else {
            actBar.style.display = 'none';
        }
    }

    btnDeselectAll.addEventListener('click', () => {
        selectedIds.clear();
        renderView();
        updateActBar();
    });

    btnBatchMove.addEventListener('click', () => {
        if (selectedIds.size === 0) return;
        openMoveModal(Array.from(selectedIds));
    });

    btnBatchDelete.addEventListener('click', async () => {
        if (selectedIds.size === 0) return;
        if (!confirm(`Are you sure you want to delete ${selectedIds.size} selected file(s)?`)) return;

        const ids = Array.from(selectedIds);
        let count = 0;
        for (const id of ids) {
            try {
                const res = await fetch(`/api/delete/${id}`, {
                    method: 'DELETE',
                    headers: getAuthHeaders()
                });
                if (res.ok) count++;
            } catch (e) {
                console.error(e);
            }
        }
        showToast(`${count} file(s) deleted.`);
        selectedIds.clear();
        updateActBar();
        fetchFolderContents();
    });

    btnBatchDownload.addEventListener('click', async () => {
        if (selectedIds.size === 0) return;
        const ids = Array.from(selectedIds);
        for (const id of ids) {
            const f = currentFiles.find(item => item.id === id);
            if (f) await downloadSingleFile(f);
        }
    });

    // ── Move File(s) System ──
    async function openMoveModal(fileIds, singleFileName = null) {
        moveTargetFileIds = fileIds;
        if (singleFileName) {
            moveTargetInfo.textContent = `Move: "${singleFileName}"`;
        } else {
            moveTargetInfo.textContent = `Move: ${fileIds.length} files`;
        }

        moveFolderCustom.value = '';
        moveFolderSelect.innerHTML = '<option value="/">// [Root Directory]</option>';

        try {
            const res = await fetch('/api/folders', { headers: getAuthHeaders() });
            if (res.ok) {
                const folders = await res.json();
                folders.forEach(fPath => {
                    if (fPath === '/') return;
                    const opt = document.createElement('option');
                    opt.value = fPath;
                    opt.textContent = `${fPath}/`;
                    if (fPath === currentFolder) opt.selected = true;
                    moveFolderSelect.appendChild(opt);
                });
            }
        } catch (e) {
            console.error('Folders fetch error:', e);
        }

        openModal(modalMove);
    }

    btnMoveSubmit.addEventListener('click', async () => {
        const customPath = moveFolderCustom.value.trim();
        const selectedPath = moveFolderSelect.value;
        const targetFolder = customPath ? normalizePath(customPath) : selectedPath;

        if (moveTargetFileIds.length === 0) return;

        await executeMove(moveTargetFileIds, targetFolder);
        closeModal(modalMove);
    });

    async function executeMove(ids, targetFolder) {
        try {
            showToast('Moving files...');
            const res = await fetch('/api/move', {
                method: 'POST',
                headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ id: ids, targetFolder })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Move failed');

            showToast(`${data.movedCount || ids.length} file(s) moved to "${targetFolder}".`);
            ids.forEach(id => selectedIds.delete(id));
            updateActBar();
            fetchFolderContents();
        } catch (e) {
            showToast(`Move error: ${e.message}`);
        }
    }

    // ── Download Single File ──
    async function downloadSingleFile(file) {
        try {
            showToast(`Downloading: ${file.filename}...`);
            const a = document.createElement('a');
            a.href = `/api/download/${file.id}${getFileAuthQuery()}`;
            a.download = file.filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } catch (e) {
            showToast(`Error: ${e.message}`);
        }
    }

    // ── Delete Single File ──
    async function deleteSingleFile(file) {
        if (!confirm(`Are you sure you want to delete "${file.filename}"?`)) return;
        try {
            const res = await fetch(`/api/delete/${file.id}`, {
                method: 'DELETE',
                headers: getAuthHeaders()
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || 'Failed to delete');
            }
            showToast(`Deleted: ${file.filename}`);
            fetchFolderContents();
        } catch (e) {
            showToast(`Delete error: ${e.message}`);
        }
    }

    // ── Delete Folder ──
    async function deleteFolder(folderPath) {
        if (!confirm(`Are you sure you want to delete folder "${folderPath}" and all files inside?`)) return;
        try {
            const res = await fetch('/api/delete-folder', {
                method: 'POST',
                headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ folder: folderPath })
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || 'Failed to delete folder');
            }
            showToast(`Folder deleted: ${folderPath}`);
            fetchFolderContents();
        } catch (e) {
            showToast(`Error: ${e.message}`);
        }
    }

    // ── Media Playback (Docked Audio Player & Video Modal) ──
    async function playMedia(file) {
        const type = getFileType(file.filename);

        if (type === 'video') {
            openVideoModal(file);
            return;
        }

        try {
            const streamUrl = `/api/stream/${file.id}${getFileAuthQuery()}`;

            audioPlaylist = currentFiles.filter(f => getFileType(f.filename) === 'audio');
            currentTrackIndex = audioPlaylist.findIndex(f => f.id === file.id);

            loadAndPlayAudio(streamUrl, file.filename);
            updatePlaylistDrawer();
        } catch (e) {
            showToast(`Playback error: ${e.message}`);
        }
    }

    function loadAndPlayAudio(src, title) {
        playerDock.style.display = 'block';
        playerTrackTitle.textContent = title;
        dockAudio.src = src;
        dockAudio.play().then(() => {
            btnPlayerPlay.textContent = '⏸';
        }).catch(err => {
            console.error('Playback error:', err);
        });
    }

    btnPlayerPlay.addEventListener('click', () => {
        if (dockAudio.paused) {
            dockAudio.play();
            btnPlayerPlay.textContent = '⏸';
        } else {
            dockAudio.pause();
            btnPlayerPlay.textContent = '▶';
        }
    });

    btnPlayerPrev.addEventListener('click', () => {
        if (audioPlaylist.length === 0 || currentTrackIndex <= 0) return;
        currentTrackIndex--;
        playMedia(audioPlaylist[currentTrackIndex]);
    });

    btnPlayerNext.addEventListener('click', () => {
        if (audioPlaylist.length === 0 || currentTrackIndex >= audioPlaylist.length - 1) return;
        currentTrackIndex++;
        playMedia(audioPlaylist[currentTrackIndex]);
    });

    btnPlayerLoop.addEventListener('click', () => {
        isLooping = !isLooping;
        btnPlayerLoop.classList.toggle('active', isLooping);
        showToast(isLooping ? 'Loop Mode On' : 'Loop Mode Off');
    });

    btnPlayerShuffle.addEventListener('click', () => {
        isShuffling = !isShuffling;
        btnPlayerShuffle.classList.toggle('active', isShuffling);
        showToast(isShuffling ? 'Shuffle On' : 'Shuffle Off');
    });

    dockAudio.addEventListener('timeupdate', () => {
        if (!dockAudio.duration) return;
        const cur = dockAudio.currentTime;
        const dur = dockAudio.duration;
        const pct = (cur / dur) * 100;
        playerSeekbarFill.style.width = `${pct}%`;
        playerTrackTime.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    });

    dockAudio.addEventListener('ended', () => {
        if (isLooping) {
            dockAudio.currentTime = 0;
            dockAudio.play();
        } else if (isShuffling && audioPlaylist.length > 1) {
            let nextIdx = Math.floor(Math.random() * audioPlaylist.length);
            if (nextIdx === currentTrackIndex) nextIdx = (nextIdx + 1) % audioPlaylist.length;
            currentTrackIndex = nextIdx;
            playMedia(audioPlaylist[currentTrackIndex]);
        } else if (currentTrackIndex < audioPlaylist.length - 1) {
            currentTrackIndex++;
            playMedia(audioPlaylist[currentTrackIndex]);
        } else {
            btnPlayerPlay.textContent = '▶';
        }
    });

    playerSeekbarWrap.addEventListener('click', (e) => {
        if (!dockAudio.duration) return;
        const rect = playerSeekbarWrap.getBoundingClientRect();
        const pos = (e.clientX - rect.left) / rect.width;
        dockAudio.currentTime = pos * dockAudio.duration;
    });

    playerVolume.addEventListener('input', () => {
        dockAudio.volume = playerVolume.value;
        btnPlayerMute.textContent = dockAudio.volume === 0 ? '🔇' : '🔊';
    });

    btnPlayerMute.addEventListener('click', () => {
        dockAudio.muted = !dockAudio.muted;
        btnPlayerMute.textContent = dockAudio.muted ? '🔇' : '🔊';
    });

    btnPlayerPlaylist.addEventListener('click', () => {
        const isHidden = playlistDrawer.style.display === 'none';
        playlistDrawer.style.display = isHidden ? 'block' : 'none';
    });

    function updatePlaylistDrawer() {
        playlistItems.innerHTML = '';
        playlistCount.textContent = audioPlaylist.length;

        audioPlaylist.forEach((item, idx) => {
            const li = document.createElement('li');
            li.className = 'playlist-item' + (idx === currentTrackIndex ? ' active' : '');
            li.innerHTML = `<span>${idx + 1}. ${escapeHtml(item.filename)}</span>`;
            li.onclick = () => {
                currentTrackIndex = idx;
                playMedia(item);
            };
            playlistItems.appendChild(li);
        });
    }

    btnClearPlaylist.addEventListener('click', () => {
        audioPlaylist = [];
        currentTrackIndex = -1;
        updatePlaylistDrawer();
        dockAudio.pause();
        playerDock.style.display = 'none';
    });

    btnPlayerClose.addEventListener('click', () => {
        dockAudio.pause();
        playerDock.style.display = 'none';
    });

    // ── Video Modal ──
    async function openVideoModal(file) {
        if (activeMediaAbort) {
            activeMediaAbort.abort();
        }
        activeMediaAbort = new AbortController();
        const currentAbort = activeMediaAbort;

        modalVideoTitle.textContent = file.filename;
        videoLoader.style.display = 'flex';
        modalVideoElem.style.display = 'none';
        modalVideoElem.pause();
        modalVideoElem.removeAttribute('src');
        modalVideoElem.load();
        openModal(modalVideo);

        try {
            const streamUrl = `/api/stream/${file.id}${getFileAuthQuery()}`;
            modalVideoElem.src = streamUrl;
            modalVideoElem.oncanplay = () => {
                if (currentAbort.signal.aborted) return;
                videoLoader.style.display = 'none';
                modalVideoElem.style.display = 'block';
            };
            modalVideoElem.load();
        } catch (e) {
            if (!currentAbort.signal.aborted) {
                showToast(`Video error: ${e.message}`);
                closeModal(modalVideo);
            }
        }
    }

    // ── Image / Text / Code Viewer ──
    async function viewFile(file) {
        const type = getFileType(file.filename);

        if (type === 'image') {
            galleryImages = currentFiles.filter(f => getFileType(f.filename) === 'image');
            currentImageIndex = galleryImages.findIndex(f => f.id === file.id);
            loadImageLightbox(file);
        } else {
            openTextModal(file);
        }
    }

    async function loadImageLightbox(file) {
        if (activeMediaAbort) activeMediaAbort.abort();
        activeMediaAbort = new AbortController();
        const currentAbort = activeMediaAbort;

        modalImageTitle.textContent = file.filename;
        imageLoader.style.display = 'flex';
        modalImageElem.style.display = 'none';
        modalImageElem.removeAttribute('src');
        openModal(modalImage);

        try {
            const rawUrl = `/api/raw/${file.id}${getFileAuthQuery()}`;
            modalImageElem.src = rawUrl;
            modalImageElem.onload = () => {
                if (currentAbort.signal.aborted) return;
                imageLoader.style.display = 'none';
                modalImageElem.style.display = 'block';
            };
        } catch (e) {
            if (!currentAbort.signal.aborted) {
                showToast(`Failed to load image: ${e.message}`);
                closeModal(modalImage);
            }
        }
    }

    btnImgPrev.addEventListener('click', () => {
        if (galleryImages.length === 0 || currentImageIndex <= 0) return;
        currentImageIndex--;
        loadImageLightbox(galleryImages[currentImageIndex]);
    });

    btnImgNext.addEventListener('click', () => {
        if (galleryImages.length === 0 || currentImageIndex >= galleryImages.length - 1) return;
        currentImageIndex++;
        loadImageLightbox(galleryImages[currentImageIndex]);
    });

    async function openTextModal(file) {
        if (activeMediaAbort) activeMediaAbort.abort();
        activeMediaAbort = new AbortController();
        const currentAbort = activeMediaAbort;

        modalTextTitle.textContent = file.filename;
        textLoader.style.display = 'flex';
        modalTextContent.style.display = 'none';
        modalTextContent.textContent = '';
        openModal(modalText);

        try {
            const rawUrl = `/api/raw/${file.id}${getFileAuthQuery()}`;
            const res = await fetch(rawUrl, {
                headers: getAuthHeaders(),
                signal: currentAbort.signal
            });
            if (!res.ok) throw new Error('Failed to read text');
            const txt = await res.text();

            if (currentAbort.signal.aborted) return;
            textLoader.style.display = 'none';
            modalTextContent.textContent = txt;
            modalTextContent.style.display = 'block';
        } catch (e) {
            if (!currentAbort.signal.aborted) {
                showToast(`Text read error: ${e.message}`);
                closeModal(modalText);
            }
        }
    }

    btnCopyText.addEventListener('click', () => {
        navigator.clipboard.writeText(modalTextContent.textContent).then(() => {
            showToast('Text copied to clipboard!');
        });
    });

    // ── Make Directory (mkdir) ──
    btnMkdir.addEventListener('click', () => {
        mkdirInput.value = '';
        openModal(modalMkdir);
        mkdirInput.focus();
    });

    btnMkdirSubmit.addEventListener('click', async () => {
        const name = mkdirInput.value.trim();
        if (!name) return;

        const newPath = normalizePath(currentFolder === '/' ? `/${name}` : `${currentFolder}/${name}`);
        try {
            const res = await fetch('/api/mkdir', {
                method: 'POST',
                headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ folder: newPath })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to create folder');

            closeModal(modalMkdir);
            showToast(`Folder created: ${name}`);
            fetchFolderContents();
        } catch (e) {
            showToast(`Error: ${e.message}`);
        }
    });

    // ── Rename Modal ──
    function openRenameModal(file) {
        renameFileId.value = file.id;
        renameInput.value = file.filename;
        openModal(modalRename);
        renameInput.focus();
    }

    btnRenameSubmit.addEventListener('click', async () => {
        const id = renameFileId.value;
        const newName = renameInput.value.trim();
        if (!newName) return;

        try {
            const res = await fetch('/api/rename', {
                method: 'POST',
                headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ id, newName })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to rename');

            closeModal(modalRename);
            showToast(`Renamed: ${newName}`);
            fetchFolderContents();
        } catch (e) {
            showToast(`Error: ${e.message}`);
        }
    });

    // ── Storage Stats ──
    btnStats.addEventListener('click', async () => {
        openModal(modalStats);
        try {
            const res = await fetch('/api/stats', { headers: getAuthHeaders() });
            const stats = await res.json();
            document.getElementById('stat-total-files').textContent = stats.totalFiles;
            document.getElementById('stat-total-folders').textContent = stats.totalFolders;
            document.getElementById('stat-total-size').textContent = formatSize(stats.totalSize).text;
            document.getElementById('stat-total-chunks').textContent = stats.totalChunks;
            const botText = document.getElementById('stat-bot-status-text');
            if (stats.isBotReady) {
                botText.textContent = `Connected (${stats.botUser || 'Online'})`;
                botText.style.color = '#43b581';
            } else {
                botText.textContent = 'Connecting...';
                botText.style.color = '#e6a817';
            }
        } catch (e) {
            console.error(e);
        }
    });

    // ── Help Modal ──
    btnHelp.addEventListener('click', () => openModal(modalHelp));

    // ── Modal Helper Functions ──
    function openModal(el) {
        el.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function closeModal(el) {
        el.style.display = 'none';
        document.body.style.overflow = '';

        if (activeMediaAbort) {
            activeMediaAbort.abort();
            activeMediaAbort = null;
        }

        if (el === modalVideo) {
            modalVideoElem.pause();
            modalVideoElem.removeAttribute('src');
            modalVideoElem.load();
        } else if (el === modalImage) {
            modalImageElem.removeAttribute('src');
        }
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

    // ── Upload Box & up2k Multi-chunk System ──
    btnToggleUpload.addEventListener('click', () => {
        const isHidden = opBup.style.display === 'none';
        opBup.style.display = isHidden ? 'block' : 'none';
        btnToggleUpload.classList.toggle('highlight', isHidden);
    });

    btnBrowseFiles.addEventListener('click', () => fileInput.click());
    btnBrowseFolder.addEventListener('click', () => folderInput.click());

    fileInput.addEventListener('change', () => addFilesToQueue(fileInput.files));
    folderInput.addEventListener('change', () => addFilesToQueue(folderInput.files));

    function addFilesToQueue(files) {
        if (!files || files.length === 0) return;
        for (const file of files) {
            uploadQueue.push(file);
        }
        updateQueueUI();
        opBup.style.display = 'block';
    }

    function updateQueueUI() {
        if (uploadQueue.length === 0) {
            queueContainer.style.display = 'none';
            btnStartUpload.disabled = true;
            btnClearQueue.style.display = 'none';
            return;
        }

        queueContainer.style.display = 'block';
        btnStartUpload.disabled = false;
        btnClearQueue.style.display = 'inline-flex';

        let totalBytes = 0;
        uploadQueue.forEach(f => totalBytes += f.size);
        const formatted = formatSize(totalBytes);

        queueCountText.textContent = `${uploadQueue.length} files queued (${formatted.text})`;
        renderQueueCards();
    }

    function renderQueueCards() {
        uploadFileItems.innerHTML = '';
        uploadQueue.forEach((file, idx) => {
            const card = document.createElement('div');
            card.className = 'upload-file-card';
            const sz = formatSize(file.size);
            card.id = `up-card-${idx}`;
            card.innerHTML = `
                <div class="upload-file-info">
                    <span>${getFileIcon(getFileType(file.name))}</span>
                    <span>${escapeHtml(file.name)}</span>
                    <span class="cpr-size-pill ${sz.cls}">(${sz.text})</span>
                </div>
                <div class="upload-file-status" id="up-status-${idx}">Ready</div>
            `;
            uploadFileItems.appendChild(card);
        });
    }

    btnClearQueue.addEventListener('click', () => {
        uploadQueue = [];
        fileInput.value = '';
        folderInput.value = '';
        updateQueueUI();
    });

    btnStartUpload.addEventListener('click', async () => {
        if (uploadQueue.length === 0) return;

        btnStartUpload.disabled = true;
        btnBrowseFiles.disabled = true;
        btnBrowseFolder.disabled = true;
        btnClearQueue.style.display = 'none';

        const totalFiles = uploadQueue.length;
        let totalQueueBytes = uploadQueue.reduce((acc, f) => acc + f.size, 0);
        let totalUploadedBytes = 0;
        const startTime = Date.now();

        for (let i = 0; i < totalFiles; i++) {
            const file = uploadQueue[i];
            const statusEl = document.getElementById(`up-status-${i}`);
            if (statusEl) statusEl.textContent = 'Uploading...';

            try {
                await uploadSingleFileChunked(file, (bytesUploaded) => {
                    const overallUploaded = totalUploadedBytes + bytesUploaded;
                    const overallPct = ((overallUploaded / totalQueueBytes) * 100).toFixed(1);
                    queueProgressBar.style.width = `${overallPct}%`;

                    const elapsed = (Date.now() - startTime) / 1000;
                    const speed = elapsed > 0 ? overallUploaded / elapsed : 0;
                    const eta = speed > 0 ? (totalQueueBytes - overallUploaded) / speed : 0;

                    queueSpeedText.textContent = `${(speed / (1024 * 1024)).toFixed(2)} MB/s`;
                    queueEtaText.textContent = `${formatEta(eta)} remaining`;
                });

                totalUploadedBytes += file.size;
                if (statusEl) {
                    statusEl.textContent = '✅ Completed';
                    statusEl.style.color = '#43b581';
                }
            } catch (err) {
                console.error(err);
                if (statusEl) {
                    statusEl.textContent = `❌ Error: ${err.message}`;
                    statusEl.style.color = '#dd3344';
                }
            }
        }

        showToast(`Upload completed for ${totalFiles} file(s).`);
        uploadQueue = [];
        fileInput.value = '';
        folderInput.value = '';
        btnBrowseFiles.disabled = false;
        btnBrowseFolder.disabled = false;
        btnStartUpload.disabled = true;

        fetchFolderContents();
    });

    async function uploadSingleFileChunked(file, onProgress) {
        const CHUNK_SIZE = 8 * 1024 * 1024; // 8MB
        const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

        const initRes = await fetch('/api/upload/init', {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
                filename: file.name,
                size: file.size,
                totalChunks,
                folder: currentFolder
            })
        });

        if (!initRes.ok) {
            const errData = await initRes.json();
            throw new Error(errData.error || 'Failed to initialize upload');
        }

        const { uploadId, uploadedChunks } = await initRes.json();
        let fileUploadedBytes = 0;

        for (let i = 0; i < totalChunks; i++) {
            const chunkSize = (i === totalChunks - 1) ? (file.size % CHUNK_SIZE || CHUNK_SIZE) : CHUNK_SIZE;

            if (uploadedChunks && uploadedChunks[i]) {
                fileUploadedBytes += chunkSize;
                if (onProgress) onProgress(fileUploadedBytes);
                continue;
            }

            const start = i * CHUNK_SIZE;
            const chunkSlice = file.slice(start, Math.min(start + CHUNK_SIZE, file.size));

            const formData = new FormData();
            formData.append('chunk', chunkSlice);
            formData.append('uploadId', uploadId);
            formData.append('chunkIndex', i);
            formData.append('totalChunks', totalChunks);

            const chunkRes = await fetch('/api/upload/chunk', {
                method: 'POST',
                headers: getAuthHeaders(),
                body: formData
            });
            if (!chunkRes.ok) throw new Error(`Failed to upload chunk ${i + 1}`);

            fileUploadedBytes += chunkSize;
            if (onProgress) onProgress(fileUploadedBytes);
        }

        await fetch('/api/upload/complete', {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ uploadId })
        });
    }

    // ── Drag & Drop Handling ──
    let dragCounter = 0;

    window.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragCounter++;
        dragOverlay.style.display = 'flex';
    });

    window.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter <= 0) {
            dragCounter = 0;
            dragOverlay.style.display = 'none';
        }
    });

    window.addEventListener('dragover', (e) => e.preventDefault());

    window.addEventListener('drop', (e) => {
        e.preventDefault();
        dragCounter = 0;
        dragOverlay.style.display = 'none';
        if (e.dataTransfer && e.dataTransfer.files) {
            addFilesToQueue(e.dataTransfer.files);
        }
    });

    // ── Global Keyboard Shortcuts ──
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
            if (e.key === 'Escape') {
                e.target.blur();
                document.querySelectorAll('.cpr-modal-overlay').forEach(m => closeModal(m));
            }
            return;
        }

        if (e.key === '/') {
            e.preventDefault();
            opSearch.style.display = 'block';
            btnToggleSearch.classList.add('highlight');
            srchInput.focus();
        } else if (e.key === 'Escape') {
            document.querySelectorAll('.cpr-modal-overlay').forEach(m => closeModal(m));
            opSearch.style.display = 'none';
            btnToggleSearch.classList.remove('highlight');
        } else if (e.key === ' ') {
            if (playerDock.style.display !== 'none') {
                e.preventDefault();
                btnPlayerPlay.click();
            }
        } else if (e.key === 'n' || e.key === 'N') {
            if (playerDock.style.display !== 'none') {
                btnPlayerNext.click();
            }
        } else if (e.key === 'p' || e.key === 'P') {
            if (playerDock.style.display !== 'none') {
                btnPlayerPrev.click();
            }
        } else if (e.key === 'u' || e.key === 'U') {
            btnToggleUpload.click();
        }
    });

    // ── Initial Navigation from Hash ──
    const initialHash = safeDecodeURI(location.hash.slice(1));
    setFolder(initialHash || '/', false);
});

