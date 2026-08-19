const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const discordBot = require('./discordBot');
const crypto = require('crypto');

const DB_PATH = path.join(__dirname, 'db.json');
const CHUNK_SIZE = 8 * 1024 * 1024; // 8MB

// In-memory storage for active session keys
const uploadSessions = {};
// downloadSessions: { [token]: { id: fileId, key: Buffer(key), expires: number } }
const downloadSessions = {};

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

function getAllItems() {
    if (!fs.existsSync(DB_PATH)) return [];
    try {
        const data = fs.readFileSync(DB_PATH, 'utf8');
        return JSON.parse(data);
    } catch (e) {
        console.error('Error reading db.json:', e);
        return [];
    }
}

const userManager = require('./userManager');

function saveAllItems(items) {
    fs.writeFileSync(DB_PATH, JSON.stringify(items, null, 2), 'utf8');
}

function getFiles(showAll = false, accessPolicy = null) {
    const items = getAllItems();
    return items.filter(item => {
        if (item.type === 'folder') return false;
        if (!showAll && item.status && item.status !== 'complete') return false;
        if (accessPolicy && !userManager.isFileAccessible(item, accessPolicy)) return false;
        return true;
    }).map(f => {
        f.folder = normalizePath(f.folder || '/');
        return f;
    });
}

function getFolders(accessPolicy = null) {
    const items = getAllItems();
    const explicitFolders = items.filter(i => i.type === 'folder').map(f => normalizePath(f.path));
    const fileFolders = items.filter(i => i.type !== 'folder').map(f => normalizePath(f.folder || '/'));
    let all = new Set(['/', ...explicitFolders, ...fileFolders]);
    let list = Array.from(all);
    if (accessPolicy) {
        list = list.filter(fp => userManager.isPathAccessible(fp, accessPolicy));
    }
    return list.sort();
}

function getFolderContents(targetFolder = '/', showAll = false, accessPolicy = null) {
    const normTarget = normalizePath(targetFolder);

    if (accessPolicy && !userManager.isPathAccessible(normTarget, accessPolicy)) {
        return {
            currentFolder: normTarget,
            folders: [],
            files: []
        };
    }

    const allFiles = getFiles(showAll, accessPolicy);
    const allFolders = getFolders(accessPolicy);

    const subfolderSet = new Set();
    allFolders.forEach(fp => {
        if (fp === '/' || fp === normTarget) return;
        let rel;
        if (normTarget === '/') {
            rel = fp.slice(1);
        } else if (fp.startsWith(normTarget + '/')) {
            rel = fp.slice(normTarget.length + 1);
        } else {
            return;
        }

        const topSegment = rel.split('/')[0];
        if (topSegment) {
            const childPath = normalizePath(normTarget === '/' ? `/${topSegment}` : `${normTarget}/${topSegment}`);
            if (!accessPolicy || userManager.isPathAccessible(childPath, accessPolicy)) {
                subfolderSet.add(topSegment);
            }
        }
    });

    allFiles.forEach(f => {
        const fFolder = normalizePath(f.folder || '/');
        if (fFolder === normTarget) return;
        let rel;
        if (normTarget === '/') {
            rel = fFolder.slice(1);
        } else if (fFolder.startsWith(normTarget + '/')) {
            rel = fFolder.slice(normTarget.length + 1);
        } else {
            return;
        }

        const topSegment = rel.split('/')[0];
        if (topSegment) {
            const childPath = normalizePath(normTarget === '/' ? `/${topSegment}` : `${normTarget}/${topSegment}`);
            if (!accessPolicy || userManager.isPathAccessible(childPath, accessPolicy)) {
                subfolderSet.add(topSegment);
            }
        }
    });

    const subfolders = Array.from(subfolderSet).map(name => {
        const fullPath = normalizePath(normTarget === '/' ? `/${name}` : `${normTarget}/${name}`);
        const insideFiles = allFiles.filter(f => {
            const fFolder = normalizePath(f.folder || '/');
            return fFolder === fullPath || fFolder.startsWith(fullPath + '/');
        });
        const insideSize = insideFiles.reduce((acc, cur) => acc + (cur.size || 0), 0);
        return {
            name,
            path: fullPath,
            itemCount: insideFiles.length,
            totalSize: insideSize
        };
    }).sort((a, b) => a.name.localeCompare(b.name));

    const files = allFiles.filter(f => normalizePath(f.folder || '/') === normTarget);

    return {
        currentFolder: normTarget,
        folders: subfolders,
        files: files
    };
}

function saveFileMetadata(metadata) {
    const items = getAllItems();
    metadata.folder = normalizePath(metadata.folder || '/');
    items.push(metadata);
    saveAllItems(items);
}

function deleteFileMetadata(id) {
    let items = getAllItems();
    const file = items.find(f => f.id === id);
    items = items.filter(f => f.id !== id);
    saveAllItems(items);
    return file;
}

function getFileMetadata(id) {
    const items = getAllItems();
    const f = items.find(item => item.id === id && item.type !== 'folder');
    if (f) f.folder = normalizePath(f.folder || '/');
    return f;
}

function deriveKey(password, salt) {
    return crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
}

async function mkdir(folderPath) {
    const norm = normalizePath(folderPath);
    if (norm === '/') return;

    const items = getAllItems();
    const exists = items.some(i => i.type === 'folder' && normalizePath(i.path) === norm);
    if (!exists) {
        items.push({
            type: 'folder',
            path: norm,
            name: norm.split('/').pop(),
            createdAt: new Date().toISOString()
        });
        saveAllItems(items);
    }
}

async function renameFile(id, newName) {
    if (!newName || !newName.trim()) throw new Error('New name cannot be empty');
    const items = getAllItems();
    const fileIndex = items.findIndex(f => f.id === id && f.type !== 'folder');
    if (fileIndex === -1) throw new Error('File not found');

    items[fileIndex].filename = newName.trim();
    saveAllItems(items);
    return items[fileIndex];
}

async function deleteFolder(folderPath) {
    const norm = normalizePath(folderPath);
    if (norm === '/') throw new Error('Root directory cannot be deleted');

    let items = getAllItems();
    
    const filesToDelete = items.filter(item => 
        item.type !== 'folder' && (
            normalizePath(item.folder || '/') === norm || 
            normalizePath(item.folder || '/').startsWith(norm + '/')
        )
    );

    for (const f of filesToDelete) {
        if (f.chunks && Array.isArray(f.chunks)) {
            for (const msgId of f.chunks) {
                if (msgId) {
                    try {
                        await discordBot.deleteChunk(msgId);
                    } catch (e) {
                        console.error(`Failed to delete chunk ${msgId}:`, e.message);
                    }
                }
            }
        }
    }

    items = items.filter(item => {
        if (item.type === 'folder') {
            const p = normalizePath(item.path);
            return p !== norm && !p.startsWith(norm + '/');
        } else {
            const fP = normalizePath(item.folder || '/');
            return fP !== norm && !fP.startsWith(norm + '/');
        }
    });

    saveAllItems(items);
}

async function initUpload(filename, size, totalChunks, password = null, folder = '/') {
    const items = getAllItems();
    const normFolder = normalizePath(folder);

    const existing = items.find(f =>
        f.type !== 'folder' &&
        f.filename === filename &&
        f.size === size &&
        normalizePath(f.folder || '/') === normFolder &&
        f.status === 'uploading'
    );

    if (existing) {
        return {
            uploadId: existing.id,
            uploadedChunks: existing.chunks
        };
    }

    const uploadId = uuidv4();
    let metadata = {
        id: uploadId,
        filename: filename,
        folder: normFolder,
        size: size,
        totalChunks: totalChunks,
        chunks: new Array(totalChunks).fill(null),
        uploadDate: new Date().toISOString(),
        status: 'uploading',
        isEncrypted: false
    };

    saveFileMetadata(metadata);

    return {
        uploadId: uploadId,
        uploadedChunks: metadata.chunks
    };
}

async function uploadChunk(uploadId, chunkIndex, buffer) {
    const items = getAllItems();
    const fileIndex = items.findIndex(f => f.id === uploadId && f.type !== 'folder');

    if (fileIndex === -1) throw new Error('Upload session not found');

    const file = items[fileIndex];
    if (file.chunks[chunkIndex]) {
        return;
    }

    let finalBuffer = buffer;

    console.log(`Uploading chunk ${parseInt(chunkIndex) + 1}/${file.totalChunks} for ${file.filename}`);
    const obfuscatedName = `data_${file.id.substring(0, 8)}`;
    const messageId = await discordBot.uploadChunk(finalBuffer, obfuscatedName, parseInt(chunkIndex) + 1);

    file.chunks[chunkIndex] = messageId;
    items[fileIndex] = file;
    saveAllItems(items);
}

async function markUploadComplete(uploadId) {
    const items = getAllItems();
    const fileIndex = items.findIndex(f => f.id === uploadId && f.type !== 'folder');
    if (fileIndex === -1) return;

    items[fileIndex].status = 'complete';
    saveAllItems(items);

    delete uploadSessions[uploadId];
}

async function prepareDownload(id, password = null) {
    const meta = getFileMetadata(id);
    if (!meta) throw new Error('File not found');
    return null; // Master password is no longer required; access is controlled via permissions
}

async function moveFiles(ids, targetFolder) {
    const normTarget = normalizePath(targetFolder);
    if (normTarget !== '/') {
        await mkdir(normTarget);
    }
    const items = getAllItems();
    let movedCount = 0;
    const idSet = new Set(Array.isArray(ids) ? ids : [ids]);

    for (let i = 0; i < items.length; i++) {
        if (items[i].type !== 'folder' && idSet.has(items[i].id)) {
            items[i].folder = normTarget;
            movedCount++;
        }
    }

    saveAllItems(items);
    return { movedCount, targetFolder: normTarget };
}

// ── Chunk Caching & Fast On-Demand Streaming ──
const chunkCache = new Map();
const MAX_CACHED_CHUNKS = 32; // ~256 MB memory cache for instant playback/rewind
const inFlightChunkDownloads = new Map();

function getCachedChunk(cacheKey) {
    if (!chunkCache.has(cacheKey)) return null;
    const val = chunkCache.get(cacheKey);
    // Move to end for LRU refresh
    chunkCache.delete(cacheKey);
    chunkCache.set(cacheKey, val);
    return val;
}

function setCachedChunk(cacheKey, buffer) {
    if (chunkCache.has(cacheKey)) {
        chunkCache.delete(cacheKey);
    } else if (chunkCache.size >= MAX_CACHED_CHUNKS) {
        const firstKey = chunkCache.keys().next().value;
        chunkCache.delete(firstKey);
    }
    chunkCache.set(cacheKey, buffer);
}

function clearFileChunkCache(fileId) {
    for (const key of chunkCache.keys()) {
        if (key.startsWith(`${fileId}_`)) {
            chunkCache.delete(key);
        }
    }
}

async function getDecryptedChunk(id, chunkIndex, token = null, signal = null) {
    const meta = getFileMetadata(id);
    if (!meta) throw new Error('File not found');
    if (chunkIndex < 0 || chunkIndex >= meta.chunks.length) {
        throw new Error('Chunk index out of bounds');
    }

    const cacheKey = `${id}_${chunkIndex}`;
    const cached = getCachedChunk(cacheKey);
    if (cached) return cached;

    // Check if another parallel request is already downloading this chunk
    if (inFlightChunkDownloads.has(cacheKey)) {
        return await inFlightChunkDownloads.get(cacheKey);
    }

    let key = null;
    if (meta.isEncrypted) {
        if (!token || !downloadSessions[token]) {
            throw new Error('Download unauthorized or session expired');
        }
        if (downloadSessions[token].id !== id) {
            throw new Error('Invalid token for this file');
        }
        key = downloadSessions[token].key;
    }

    const downloadPromise = (async () => {
        try {
            const messageId = meta.chunks[chunkIndex];
            let chunkBuffer = await discordBot.downloadChunk(messageId, 5, signal);

            if (meta.isEncrypted) {
                const iv = chunkBuffer.slice(0, 12);
                const authTag = chunkBuffer.slice(12, 28);
                const encryptedContent = chunkBuffer.slice(28);

                const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
                decipher.setAuthTag(authTag);
                chunkBuffer = Buffer.concat([decipher.update(encryptedContent), decipher.final()]);
            }

            setCachedChunk(cacheKey, chunkBuffer);
            return chunkBuffer;
        } finally {
            inFlightChunkDownloads.delete(cacheKey);
        }
    })();

    inFlightChunkDownloads.set(cacheKey, downloadPromise);
    return await downloadPromise;
}

// Stream media with immediate first-chunk playback & HTTP 206 Range support
async function streamFileRange(id, token, rangeHeader, res, signal, getMimeType) {
    const meta = getFileMetadata(id);
    if (!meta) throw new Error('File not found');

    const totalSize = meta.size;
    let start = 0;
    let end = totalSize - 1;

    if (rangeHeader) {
        const parts = rangeHeader.replace(/bytes=/, '').split('-');
        start = parseInt(parts[0], 10);
        end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;
        if (isNaN(start) || start < 0) start = 0;
        if (isNaN(end) || end >= totalSize) end = totalSize - 1;
    }

    const mimeType = getMimeType ? getMimeType(meta.filename) : 'application/octet-stream';
    const contentLength = end - start + 1;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'no-cache');

    if (rangeHeader) {
        res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Content-Length': contentLength
        });
    } else {
        res.setHeader('Content-Length', totalSize);
        res.writeHead(200);
    }

    const startChunk = Math.floor(start / CHUNK_SIZE);
    const endChunk = Math.min(meta.chunks.length - 1, Math.floor(end / CHUNK_SIZE));

    for (let c = startChunk; c <= endChunk; c++) {
        if (signal && signal.aborted) {
            break;
        }

        // Pre-fetch next chunk asynchronously in background
        if (c + 1 <= endChunk && !chunkCache.has(`${id}_${c + 1}`)) {
            getDecryptedChunk(id, c + 1, token, signal).catch(() => {});
        }

        const chunkBuf = await getDecryptedChunk(id, c, token, signal);
        const chunkStartByte = c * CHUNK_SIZE;

        const sliceStart = Math.max(0, start - chunkStartByte);
        const sliceEnd = Math.min(chunkBuf.length - 1, end - chunkStartByte);

        if (sliceStart <= sliceEnd) {
            const dataSlice = chunkBuf.slice(sliceStart, sliceEnd + 1);
            if (!res.writableEnded && !res.destroyed) {
                res.write(dataSlice);
            }
        }
    }

    if (!res.writableEnded && !res.destroyed) {
        res.end();
    }
}

// Parallel chunk download for full files
async function getFileStream(id, token = null, signal = null) {
    const meta = getFileMetadata(id);
    if (!meta) throw new Error('File not found');

    const totalChunks = meta.chunks.length;
    const decryptedChunks = new Array(totalChunks);

    // Concurrency limit: 4 chunks in parallel
    const CONCURRENCY = 4;
    let nextIndex = 0;

    async function worker() {
        while (nextIndex < totalChunks) {
            if (signal && signal.aborted) throw new Error('Download aborted');
            const currentIndex = nextIndex++;
            decryptedChunks[currentIndex] = await getDecryptedChunk(id, currentIndex, token, signal);
        }
    }

    const workers = [];
    for (let i = 0; i < Math.min(CONCURRENCY, totalChunks); i++) {
        workers.push(worker());
    }

    await Promise.all(workers);

    return {
        filename: meta.filename,
        buffer: Buffer.concat(decryptedChunks)
    };
}

async function deleteFile(id) {
    const meta = deleteFileMetadata(id);
    if (!meta) return;

    clearFileChunkCache(id);

    if (meta.chunks && Array.isArray(meta.chunks)) {
        for (const msgId of meta.chunks) {
            if (msgId) {
                try {
                    await discordBot.deleteChunk(msgId);
                } catch (e) {
                    console.error(`Failed to delete chunk ${msgId}:`, e.message);
                }
            }
        }
    }
}

function getStats() {
    const files = getFiles(false);
    const folders = getFolders();
    let totalSize = 0;
    let totalChunks = 0;

    files.forEach(f => {
        totalSize += (f.size || 0);
        if (f.chunks) totalChunks += f.chunks.length;
    });

    return {
        totalFiles: files.length,
        totalFolders: Math.max(0, folders.length - 1),
        totalSize: totalSize,
        totalChunks: totalChunks,
        isBotReady: discordBot.client ? discordBot.client.isReady() : false,
        botUser: (discordBot.client && discordBot.client.user) ? discordBot.client.user.tag : null
    };
}

module.exports = {
    getFiles,
    getFolders,
    getFolderContents,
    getFileMetadata,
    normalizePath,
    mkdir,
    renameFile,
    moveFiles,
    deleteFolder,
    initUpload,
    uploadChunk,
    markUploadComplete,
    getDecryptedChunk,
    streamFileRange,
    getFileStream,
    deleteFile,
    prepareDownload,
    getStats
};
