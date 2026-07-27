// State Management
let documents = [];
let activeDocId = null;
let apiKey = localStorage.getItem('gemini_api_key') || '';
let hasServerApiKey = false;
let chatSessions = {}; // Map of doc_id -> list of message objects


// Pre-defined quick questions for the default QA Manual document
const DEFAULT_DOC_QUESTIONS = [
    "What is the customer-reported defect rate objective (PPM)?",
    "Where is Plant 1 and Plant 2 located?",
    "What are the CAPA opening criteria?",
    "What happens to raw materials failing incoming inspection?"
];

// DOM Elements
const apiKeyInput = document.getElementById('api-key-input');
const apiStatusDot = document.getElementById('api-status-dot');
const toggleKeyVisibility = document.getElementById('toggle-key-visibility');
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const documentListContainer = document.getElementById('document-list-container');
const docCountBadge = document.getElementById('doc-count');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const chatMessages = document.getElementById('chat-messages');
const welcomeView = document.getElementById('welcome-view');
const currentDocTitle = document.getElementById('current-doc-title');
const currentDocMeta = document.getElementById('current-doc-meta');
const clearChatBtn = document.getElementById('clear-chat-btn');
const modeBadge = document.getElementById('mode-badge');
const footerDocStatus = document.getElementById('footer-doc-status');

// Upload elements
const uploadProgressBox = document.getElementById('upload-progress-box');
const uploadFilenameTxt = document.getElementById('upload-filename-txt');
const uploadProgressFill = document.getElementById('upload-progress-fill');
const uploadStatusTxt = document.getElementById('upload-status-txt');

// Inspector Elements
const contextInspector = document.getElementById('context-inspector');
const inspectorDocName = document.getElementById('inspector-doc-name');
const inspectorDocPage = document.getElementById('inspector-doc-page');
const inspectorSourceText = document.getElementById('inspector-source-text');
const closeInspectorBtn = document.getElementById('close-inspector-btn');

// Suggestion elements
const quickQuestionsBox = document.getElementById('quick-questions-box');
const quickQuestionsContainer = document.getElementById('quick-questions-container');

// Configure Marked Options for beautiful rendering
marked.setOptions({
    breaks: true,
    gfm: true
});

// Initializer
async function init() {
    // Check server configuration
    await fetchConfig();

    // Setup API Key UI
    if (apiKey) {
        apiKeyInput.value = apiKey;
    }
    updateApiStatus();

    // Load Documents
    fetchDocuments();

    // Attach Event Listeners
    setupEventListeners();
}

async function fetchConfig() {
    try {
        const response = await fetch('/api/config');
        if (response.ok) {
            const data = await response.json();
            hasServerApiKey = !!data.has_server_api_key;
        }
    } catch (err) {
        console.error('Error fetching server config:', err);
    }
}

// Event Registration
function setupEventListeners() {
    // API Key input change
    apiKeyInput.addEventListener('input', (e) => {
        const key = e.target.value.trim();
        apiKey = key;
        if (key) {
            localStorage.setItem('gemini_api_key', key);
        } else {
            localStorage.removeItem('gemini_api_key');
        }
        updateApiStatus();
    });


    // Toggle API Key visibility
    toggleKeyVisibility.addEventListener('click', () => {
        if (apiKeyInput.type === 'password') {
            apiKeyInput.type = 'text';
            toggleKeyVisibility.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
        } else {
            apiKeyInput.type = 'password';
            toggleKeyVisibility.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
        }
    });

    // File Drag & Drop
    dropZone.addEventListener('click', () => fileInput.click());
    
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.style.borderColor = 'var(--accent-cyan)';
        dropZone.style.background = 'rgba(6, 182, 212, 0.04)';
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.style.borderColor = 'var(--border-color)';
        dropZone.style.background = 'transparent';
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.style.borderColor = 'var(--border-color)';
        dropZone.style.background = 'transparent';
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFileUpload(files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        const files = e.target.files;
        if (files.length > 0) {
            handleFileUpload(files[0]);
        }
    });

    // Chat sending handlers
    sendBtn.addEventListener('click', handleSendMessage);
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSendMessage();
        }
    });

    // Auto-growing textarea
    chatInput.addEventListener('input', () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = (chatInput.scrollHeight - 6) + 'px';
    });

    // Clear Chat
    clearChatBtn.addEventListener('click', () => {
        if (activeDocId) {
            chatSessions[activeDocId] = [];
            renderChatHistory();
        }
    });

    // Context Drawer Close
    closeInspectorBtn.addEventListener('click', () => {
        contextInspector.classList.remove('active');
    });
}

// Update API key status icons
function updateApiStatus() {
    if (apiKey) {
        apiStatusDot.className = 'status-dot dot-green';
        modeBadge.className = 'mode-indicator connected';
        modeBadge.querySelector('.mode-text').innerText = 'Gemini AI Active';
        apiKeyInput.placeholder = 'AI2zaSy...';
    } else if (hasServerApiKey) {
        apiStatusDot.className = 'status-dot dot-green';
        modeBadge.className = 'mode-indicator connected';
        modeBadge.querySelector('.mode-text').innerText = 'Gemini AI Active (Server Key)';
        apiKeyInput.placeholder = '•••••••• (Loaded from Server)';
    } else {
        apiStatusDot.className = 'status-dot dot-red';
        modeBadge.className = 'mode-indicator';
        modeBadge.querySelector('.mode-text').innerText = 'Search Only';
        apiKeyInput.placeholder = 'AI2zaSy...';
    }
}


// Fetch lists of documents from backend
async function fetchDocuments() {
    try {
        const response = await fetch('/api/documents');
        if (!response.ok) throw new Error('Failed to load documents');
        
        documents = await response.ok ? await response.json() : [];
        docCountBadge.innerText = documents.length;
        renderDocumentList();
        
        // Auto select the first loaded document if none is active
        if (documents.length > 0 && !activeDocId) {
            const defaultDoc = documents.find(d => d.id === 'default') || documents[0];
            selectDocument(defaultDoc.id);
        }
    } catch (err) {
        console.error('Error fetching documents:', err);
        documentListContainer.innerHTML = `<div class="list-placeholder" style="color: #ef4444">Error loading documents</div>`;
    }
}

// Render document items in sidebar
function renderDocumentList() {
    if (documents.length === 0) {
        documentListContainer.innerHTML = `<div class="list-placeholder">No documents uploaded</div>`;
        return;
    }

    documentListContainer.innerHTML = '';
    documents.forEach(doc => {
        const item = document.createElement('div');
        item.className = `doc-item ${doc.id === activeDocId ? 'active' : ''}`;
        item.innerHTML = `
            <div class="doc-item-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            </div>
            <div class="doc-item-info">
                <span class="doc-item-name" title="${doc.name}">${doc.name}</span>
                <span class="doc-item-details">${doc.page_count} pages • ${doc.chunk_count} passages</span>
            </div>
        `;
        item.addEventListener('click', () => selectDocument(doc.id));
        documentListContainer.appendChild(item);
    });
}

// Select a specific document and active it
function selectDocument(docId) {
    activeDocId = docId;
    
    // Highlight list
    const items = documentListContainer.querySelectorAll('.doc-item');
    items.forEach((item, idx) => {
        if (documents[idx] && documents[idx].id === docId) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });

    const activeDoc = documents.find(d => d.id === docId);
    if (!activeDoc) return;

    // Update active details
    currentDocTitle.innerText = activeDoc.name;
    currentDocMeta.innerText = `${activeDoc.page_count} pages • ${activeDoc.chunk_count} chunks indexed`;
    footerDocStatus.innerText = `Active document: ${activeDoc.name}`;

    // Enable inputs
    chatInput.disabled = false;
    sendBtn.disabled = false;
    chatInput.placeholder = `Ask a question about "${activeDoc.name}"...`;

    // Render Chat History
    if (!chatSessions[docId]) {
        chatSessions[docId] = [];
    }
    renderChatHistory();

    // Render Quick Questions
    if (docId === 'default') {
        quickQuestionsBox.style.display = 'block';
        quickQuestionsContainer.innerHTML = '';
        DEFAULT_DOC_QUESTIONS.forEach(question => {
            const chip = document.createElement('button');
            chip.className = 'prompt-chip';
            chip.innerText = question;
            chip.addEventListener('click', () => {
                chatInput.value = question;
                handleSendMessage();
            });
            quickQuestionsContainer.appendChild(chip);
        });
    } else {
        quickQuestionsBox.style.display = 'none';
    }
}

// File Upload Logic
async function handleFileUpload(file) {
    if (!file.name.endsWith('.pdf')) {
        alert('Only PDF files are supported.');
        return;
    }

    // Toggle progress UI
    uploadProgressBox.style.display = 'block';
    uploadFilenameTxt.innerText = file.name;
    uploadProgressFill.style.width = '0%';
    uploadStatusTxt.innerText = 'Uploading file...';
    dropZone.style.pointerEvents = 'none';

    const formData = new FormData();
    formData.append('file', file);
    formData.append('document_name', file.name.replace('.pdf', ''));

    try {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/upload', true);

        // Upload progress hook
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
                const percent = Math.round((e.loaded / e.total) * 100);
                uploadProgressFill.style.width = percent + '%';
                if (percent === 100) {
                    uploadStatusTxt.innerText = 'Parsing and indexing document text...';
                }
            }
        };

        xhr.onload = async () => {
            dropZone.style.pointerEvents = 'auto';
            if (xhr.status === 200) {
                const response = JSON.parse(xhr.responseText);
                uploadStatusTxt.innerText = 'Completed!';
                
                // Hide panel after a short delay
                setTimeout(() => {
                    uploadProgressBox.style.display = 'none';
                }, 2000);

                // Reload document list
                await fetchDocuments();
                
                // Select newly uploaded document
                selectDocument(response.id);
            } else {
                let errMsg = 'Failed to upload PDF.';
                try {
                    const response = JSON.parse(xhr.responseText);
                    errMsg = response.detail || errMsg;
                } catch(e) {}
                uploadStatusTxt.innerText = 'Failed';
                alert(errMsg);
                setTimeout(() => {
                    uploadProgressBox.style.display = 'none';
                }, 3000);
            }
        };

        xhr.onerror = () => {
            dropZone.style.pointerEvents = 'auto';
            uploadStatusTxt.innerText = 'Network error';
            alert('A network error occurred during upload.');
            setTimeout(() => {
                uploadProgressBox.style.display = 'none';
            }, 3000);
        };

        xhr.send(formData);
    } catch (err) {
        console.error('Upload catch block:', err);
        dropZone.style.pointerEvents = 'auto';
        uploadProgressBox.style.display = 'none';
    }
}

// Messaging and Chat Output Rendering
function renderChatHistory() {
    const session = chatSessions[activeDocId] || [];
    
    // Clear display, remove welcome screen if session is not empty
    if (session.length === 0) {
        chatMessages.innerHTML = '';
        chatMessages.appendChild(welcomeView);
        // Reshow quick questions on default doc
        if (activeDocId === 'default') {
            quickQuestionsBox.style.display = 'block';
        }
        return;
    }

    if (welcomeView.parentNode === chatMessages) {
        chatMessages.removeChild(welcomeView);
    }

    chatMessages.innerHTML = '';
    
    session.forEach((msg, msgIdx) => {
        const row = document.createElement('div');
        row.className = `message-row ${msg.role}`;
        
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble';
        
        if (msg.role === 'user') {
            bubble.innerText = msg.text;
        } else {
            // Assistant response (contains HTML parsed from markdown)
            bubble.innerHTML = marked.parse(msg.text);
            
            // Add citation accordion if sources exist
            if (msg.sources && msg.sources.length > 0) {
                const accordionId = `accordion-${activeDocId}-${msgIdx}`;
                const accordion = document.createElement('div');
                accordion.className = 'source-accordion';
                accordion.id = accordionId;
                
                accordion.innerHTML = `
                    <div class="accordion-header" onclick="document.getElementById('${accordionId}').classList.toggle('open')">
                        <span>Retrieved Context (${msg.sources.length} sources)</span>
                        <svg class="accordion-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                    </div>
                    <div class="accordion-body"></div>
                `;
                
                const accordionBody = accordion.querySelector('.accordion-body');
                msg.sources.forEach(src => {
                    const card = document.createElement('div');
                    card.className = 'citation-card';
                    
                    const textSnippetEscaped = src.text.substring(0, 100).replace(/"/g, '&quot;') + '...';
                    card.innerHTML = `
                        <div class="citation-info">
                            <span class="citation-tag">Page ${src.page}</span>
                            <span class="citation-snippet">${textSnippetEscaped}</span>
                        </div>
                        <button class="inspect-btn">Inspect Source</button>
                    `;
                    
                    card.querySelector('.inspect-btn').addEventListener('click', () => {
                        showSourceInInspector(src);
                    });
                    
                    accordionBody.appendChild(card);
                });
                
                bubble.appendChild(accordion);
            }
        }
        
        row.appendChild(bubble);
        chatMessages.appendChild(row);
    });

    scrollToBottom();
}

// Send Message Flow
async function handleSendMessage() {
    const text = chatInput.value.trim();
    if (!text || !activeDocId) return;

    // Reset textarea height
    chatInput.value = '';
    chatInput.style.height = 'auto';

    // Add user message to state and view
    const session = chatSessions[activeDocId] || [];
    session.push({ role: 'user', text: text });
    chatSessions[activeDocId] = session;
    renderChatHistory();

    // Show Typing Indicator
    const typingRow = document.createElement('div');
    typingRow.className = 'message-row assistant';
    typingRow.id = 'typing-indicator-row';
    typingRow.innerHTML = `
        <div class="message-bubble typing-bubble">
            <span class="dot"></span>
            <span class="dot"></span>
            <span class="dot"></span>
        </div>
    `;
    chatMessages.appendChild(typingRow);
    scrollToBottom();

    // Call query endpoint
    try {
        const effectiveApiKey = apiKey.trim() ? apiKey.trim() : null;
        const headers = { 'Content-Type': 'application/json' };
        if (effectiveApiKey) {
            headers['X-API-Key'] = effectiveApiKey;
        }

        const response = await fetch('/api/query', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
                document_id: activeDocId,
                query: text,
                api_key: effectiveApiKey,
                top_k: 4
            })
        });


        // Remove indicator
        const indicator = document.getElementById('typing-indicator-row');
        if (indicator) indicator.remove();

        if (!response.ok) {
            throw new Error(`Server returned error status ${response.status}`);
        }

        const data = await response.json();
        
        // Push response
        session.push({
            role: 'assistant',
            text: data.answer,
            sources: data.sources
        });
        chatSessions[activeDocId] = session;
        renderChatHistory();

    } catch (err) {
        console.error('Error sending query:', err);
        const indicator = document.getElementById('typing-indicator-row');
        if (indicator) indicator.remove();

        session.push({
            role: 'assistant',
            text: `⚠️ **Failed to complete request.**\n\n*Error details:* ${err.message}. Ensure your backend server is running and reachable.`,
            sources: []
        });
        chatSessions[activeDocId] = session;
        renderChatHistory();
    }
}

// Open inspector side drawer with page segment details
function showSourceInInspector(src) {
    const activeDoc = documents.find(d => d.id === activeDocId);
    inspectorDocName.innerText = activeDoc ? activeDoc.name : 'Document Source';
    inspectorDocPage.innerText = `Page ${src.page}`;
    inspectorSourceText.innerText = src.text;
    
    // Slide drawer in
    contextInspector.classList.add('active');
}

// Helpers
function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Run initializer on DOM load
window.addEventListener('DOMContentLoaded', init);
