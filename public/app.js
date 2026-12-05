// Genesis Micro — Desktop & Tablet Client Application

let socket = null;
let soundEnabled = true;
let audioCtx = null;
let isPinned = false;
let videoStream = null;
let scanAnimFrame = null;
let isConnecting = false;

let deferredPrompt = null;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(() => {
    console.log('[PWA] Service Worker registered.');
  }).catch(err => console.error('[PWA Error]', err));
}

let state = {
  activeAgentId: 1,
  globalThinkingDepth: 2,
  agents: [],
  serverUrl: '',
  localIp: '',
  qrCodeDataUrl: ''
};

// --- PAIRING TOKEN MANAGEMENT ---
function getPairingToken() {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token');
    if (urlToken && urlToken.trim()) {
      localStorage.setItem('genesis_pairing_token', urlToken.trim());
      if (window.history && window.history.replaceState) {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
      return urlToken.trim();
    }
  } catch {}
  return localStorage.getItem('genesis_pairing_token') || '';
}

// --- GET ACTIVE PC IP / HOST FOR WEBSOCKET ---
function getTargetHost() {
  const savedIp = localStorage.getItem('genesis_pc_ip');
  if (savedIp) return savedIp;
  if (window.location.host && window.location.host !== 'localhost' && !window.location.host.startsWith('127.0.0.1')) {
    return window.location.host;
  }
  return '192.168.1.142:3030'; // Wi-Fi PC IP fallback
}

// --- WEBSOCKET REAL-TIME COMMUNICATION ---
function initWebSocket(customHost = null) {
  if (isConnecting) return;
  isConnecting = true;

  let rawTarget = customHost || getTargetHost();
  let pairingToken = getPairingToken();

  // Extract ?token=... if a full pairing QR URL was scanned or pasted
  try {
    const parsedTarget = new URL(/^https?:\/\//i.test(rawTarget) ? rawTarget : `http://${rawTarget}`);
    const scannedToken = parsedTarget.searchParams.get('token');
    if (scannedToken && scannedToken.trim()) {
      pairingToken = scannedToken.trim();
      localStorage.setItem('genesis_pairing_token', pairingToken);
    }
  } catch {}

  let host = rawTarget;
  
  // Clean host string: strip http:// or https:// prefix and trailing paths/query
  host = host.replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '').trim();
  
  // Append default port 3030 if missing
  if (!host.includes(':')) {
    host += ':3030';
  }

  // ALWAYS force unencrypted ws:// for PC WebSocket bridge connection
  const tokenQuery = pairingToken ? `/?token=${encodeURIComponent(pairingToken)}` : '';
  const wsUrl = `ws://${host}${tokenQuery}`;

  console.log(`[Genesis Micro] Connecting to PC Deck at: ws://${host}`);
  
  const statusEl = document.getElementById('connection-status');
  const modalMsgEl = document.getElementById('modal-conn-msg');

  statusEl.className = 'status-pill offline';
  statusEl.querySelector('.status-text').textContent = 'Connecting...';
  
  if (modalMsgEl) {
    modalMsgEl.className = 'modal-conn-msg connecting';
    modalMsgEl.textContent = `⏳ Connecting to ${host}...`;
  }

  if (socket) {
    try { socket.close(); } catch (e) {}
  }

  try {
    socket = new WebSocket(wsUrl);
  } catch (e) {
    console.error('[WebSocket Init Error]', e);
    statusEl.querySelector('.status-text').textContent = 'Invalid IP';
    if (modalMsgEl) {
      modalMsgEl.className = 'modal-conn-msg error';
      modalMsgEl.textContent = '❌ Invalid IP address specified';
    }
    isConnecting = false;
    return;
  }

  const connTimeout = setTimeout(() => {
    if (socket && socket.readyState !== WebSocket.OPEN) {
      try { socket.close(); } catch (e) {}
      statusEl.className = 'status-pill offline';
      statusEl.querySelector('.status-text').textContent = 'Timed Out';
      if (modalMsgEl) {
        modalMsgEl.className = 'modal-conn-msg error';
        modalMsgEl.textContent = `⚠️ Connection timed out to ${host}. Check IP & Wi-Fi!`;
      }
      isConnecting = false;
    }
  }, 4000);

  socket.onopen = () => {
    clearTimeout(connTimeout);
    isConnecting = false;
    console.log('[WebSocket] Connected to Genesis Micro PC Bridge!');
    statusEl.className = 'status-pill online';
    statusEl.querySelector('.status-text').textContent = 'Bridge Online';
    
    if (modalMsgEl) {
      modalMsgEl.className = 'modal-conn-msg success';
      modalMsgEl.textContent = '🟢 Connected! Launching Deck...';
    }

    localStorage.setItem('genesis_pc_ip', host);
    stopCameraScan();
    
    // Hide pairing modal smoothly after connection
    setTimeout(() => {
      document.getElementById('pairing-modal').classList.add('hidden');
    }, 500);
  };

  socket.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'INIT' || msg.type === 'STATE_UPDATE') {
      state = { ...state, ...msg.data };
      renderDeck();
    }
  };

  socket.onclose = (e) => {
    clearTimeout(connTimeout);
    isConnecting = false;
    statusEl.className = 'status-pill offline';
    statusEl.querySelector('.status-text').textContent = 'Disconnected';
  };

  socket.onerror = (err) => {
    clearTimeout(connTimeout);
    isConnecting = false;
    console.error('[WebSocket Error]', err);
    statusEl.className = 'status-pill offline';
    statusEl.querySelector('.status-text').textContent = 'Connection Failed';
    if (modalMsgEl) {
      modalMsgEl.className = 'modal-conn-msg error';
      modalMsgEl.textContent = `❌ Unable to reach PC at ${host}. Verify Wi-Fi.`;
    }
  };
}

function sendCommand(type, payload = {}) {
  playMechanicalClick();
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type, payload }));
  } else {
    handleOfflineCommand(type, payload);
  }
}

function handleOfflineCommand(type, payload) {
  if (type === 'SELECT_AGENT') {
    state.activeAgentId = payload.agentId;
  } else if (type === 'SET_THINKING_DEPTH') {
    state.globalThinkingDepth = payload.depth;
  } else if (type === 'TRIGGER_MACRO') {
    const current = state.agents.find(a => a.id === state.activeAgentId);
    if (current) {
      current.logs.push(`Local macro triggered: ${payload.macro}`);
    }
  }
  renderDeck();
}

// --- THEME ENGINE ---
function initThemeEngine() {
  const themeSelect = document.getElementById('theme-select');
  const customColorBox = document.getElementById('custom-color-box');
  const primaryPicker = document.getElementById('primary-color-picker');
  const secondaryPicker = document.getElementById('secondary-color-picker');

  const savedTheme = localStorage.getItem('genesis_theme') || 'genesis-violet';
  applyTheme(savedTheme);
  themeSelect.value = savedTheme;

  if (savedTheme === 'custom') {
    customColorBox.classList.remove('hidden');
    const savedPrimary = localStorage.getItem('genesis_primary') || '#a855f7';
    const savedSecondary = localStorage.getItem('genesis_secondary') || '#06b6d4';
    primaryPicker.value = savedPrimary;
    secondaryPicker.value = savedSecondary;
    applyCustomPalette(savedPrimary, savedSecondary);
  }

  themeSelect.addEventListener('change', (e) => {
    const val = e.target.value;
    localStorage.setItem('genesis_theme', val);
    if (val === 'custom') {
      customColorBox.classList.remove('hidden');
      applyCustomPalette(primaryPicker.value, secondaryPicker.value);
    } else {
      customColorBox.classList.add('hidden');
      applyTheme(val);
    }
  });

  primaryPicker.addEventListener('input', (e) => {
    localStorage.setItem('genesis_primary', e.target.value);
    applyCustomPalette(e.target.value, secondaryPicker.value);
  });

  secondaryPicker.addEventListener('input', (e) => {
    localStorage.setItem('genesis_secondary', e.target.value);
    applyCustomPalette(primaryPicker.value, e.target.value);
  });
}

function applyTheme(themeName) {
  document.body.className = `theme-${themeName}`;
  document.body.style.removeProperty('--accent-primary');
  document.body.style.removeProperty('--accent-secondary');
  document.body.style.removeProperty('--border-glow');
}

function applyCustomPalette(primary, secondary) {
  document.body.className = 'theme-custom';
  document.body.style.setProperty('--accent-primary', primary);
  document.body.style.setProperty('--accent-secondary', secondary);
  document.body.style.setProperty('--border-glow', primary);
}

// --- ELECTRON WINDOW CONTROLS ---
function initElectronControls() {
  const pinBtn = document.getElementById('pin-btn');
  const minBtn = document.getElementById('min-btn');
  const maxBtn = document.getElementById('max-btn');
  const closeBtn = document.getElementById('close-btn');

  if (window.electronAPI) {
    pinBtn.addEventListener('click', async () => {
      isPinned = await window.electronAPI.toggleAlwaysOnTop();
      pinBtn.classList.toggle('active-pin', isPinned);
      playMechanicalClick();
    });

    minBtn.addEventListener('click', () => { window.electronAPI.minimize(); playMechanicalClick(); });
    maxBtn.addEventListener('click', () => { window.electronAPI.maximize(); playMechanicalClick(); });
    closeBtn.addEventListener('click', () => { window.electronAPI.close(); });
  } else {
    document.getElementById('window-controls').style.display = 'none';
  }
}

// --- CAMERA QR CODE SCANNER FOR TABLETS ---
async function startCameraScan() {
  const container = document.getElementById('scanner-container');
  const video = document.getElementById('qr-video');
  const canvas = document.getElementById('qr-canvas');
  const ctx = canvas.getContext('2d');

  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Camera) {
    try {
      await window.Capacitor.Plugins.Camera.requestPermissions();
    } catch (e) {
      console.log('Capacitor camera permission request fallback', e);
    }
  }

  container.classList.remove('hidden');

  try {
    videoStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = videoStream;
    video.setAttribute('playsinline', true);
    await video.play();

    const scanFrame = () => {
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.height = video.videoHeight;
        canvas.width = video.videoWidth;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        if (window.jsQR) {
          const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
          if (code && code.data) {
            console.log('[QR Code Scanned]', code.data);
            stopCameraScan(); // IMMEDIATELY STOP CAMERA SCAN LOOP
            let scannedHost = code.data.trim();
            document.getElementById('target-ip-input').value = scannedHost;
            playMechanicalClick();
            initWebSocket(scannedHost);
            return;
          }
        }
      }
      scanAnimFrame = requestAnimationFrame(scanFrame);
    };
    scanAnimFrame = requestAnimationFrame(scanFrame);
  } catch (err) {
    alert('Camera permission denied or camera not available. Please type your PC IP address manually!');
    container.classList.add('hidden');
  }
}

function stopCameraScan() {
  if (scanAnimFrame) {
    cancelAnimationFrame(scanAnimFrame);
    scanAnimFrame = null;
  }
  if (videoStream) {
    videoStream.getTracks().forEach(track => track.stop());
    videoStream = null;
  }
  const container = document.getElementById('scanner-container');
  if (container) container.classList.add('hidden');
}

// --- RENDER FUNCTIONS ---
function renderDeck() {
  renderAgentKeys();
  renderRotaryDial();
  renderTelemetryDrawer();
  updatePairingModalInfo();
}

function renderAgentKeys() {
  const container = document.getElementById('agent-grid');
  if (!container) return;

  container.innerHTML = '';

  for (let i = 1; i <= 6; i++) {
    const agent = state.agents.find(a => a.id === i) || {
      id: i,
      name: `Agent ${i}`,
      status: 'idle',
      task: 'Standby',
      thinkingDepth: 1,
      progress: 0
    };

    const isSelected = agent.id === state.activeAgentId;
    const keyEl = document.createElement('div');
    keyEl.className = `agent-keycap ${isSelected ? 'active-channel' : ''}`;
    keyEl.setAttribute('data-status', agent.status);
    keyEl.setAttribute('data-id', agent.id);

    keyEl.innerHTML = `
      <div class="key-top">
        <div class="key-number">CH-${agent.id}</div>
        <div class="status-led" title="Status: ${agent.status.toUpperCase()}"></div>
      </div>
      <div class="key-middle">
        <div class="key-title">${agent.name}</div>
        <div class="key-task">${agent.task}</div>
      </div>
      <div class="key-bottom">
        <span class="key-status-text">${agent.status}</span>
        <span class="depth-badge">L${agent.thinkingDepth || state.globalThinkingDepth}</span>
      </div>
    `;

    keyEl.addEventListener('click', () => {
      sendCommand('SELECT_AGENT', { agentId: agent.id });
    });

    container.appendChild(keyEl);
  }
}

function renderRotaryDial() {
  const knob = document.getElementById('rotary-knob');
  const levelDisplay = document.getElementById('knob-level-display');
  const angles = [-45, 15, 75, 135];

  const depth = state.globalThinkingDepth || 2;
  const currentAngle = angles[depth - 1];

  if (knob) knob.style.transform = `rotate(${currentAngle}deg)`;
  if (levelDisplay) levelDisplay.textContent = `LVL ${depth}`;

  document.querySelectorAll('.tick-mark').forEach(tick => {
    const lvl = Number(tick.getAttribute('data-level'));
    tick.classList.toggle('active', lvl === depth);
  });
}

function renderTelemetryDrawer() {
  const activeAgent = state.agents.find(a => a.id === state.activeAgentId) || {
    id: 1,
    name: 'Agent 1',
    status: 'idle',
    task: 'Standby',
    progress: 0,
    logs: ['No logs available.']
  };

  document.getElementById('active-agent-badge').textContent = `CH-${activeAgent.id}`;
  document.getElementById('active-agent-title').textContent = activeAgent.name;
  
  const statusTag = document.getElementById('active-agent-status-tag');
  statusTag.textContent = activeAgent.status.toUpperCase();
  statusTag.className = `status-tag tag-${activeAgent.status}`;

  document.getElementById('progress-percent').textContent = `${activeAgent.progress || 0}%`;
  document.getElementById('progress-bar-fill').style.width = `${activeAgent.progress || 0}%`;

  const logsContainer = document.getElementById('telemetry-logs');
  logsContainer.innerHTML = '';
  
  const logs = activeAgent.logs || ['Genesis Micro deck online.'];
  logs.forEach(log => {
    const line = document.createElement('div');
    line.className = 'log-line';
    line.textContent = `> ${log}`;
    logsContainer.appendChild(line);
  });

  logsContainer.scrollTop = logsContainer.scrollHeight;
}

function updatePairingModalInfo() {
  if (state.qrCodeDataUrl) {
    document.getElementById('qr-image').src = state.qrCodeDataUrl;
  }
  if (state.serverUrl) {
    document.getElementById('pc-url-display').textContent = state.serverUrl;
  }
}

// --- WEB AUDIO MECHANICAL SOUND FX ---
function playMechanicalClick(type = 'click') {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    if (type === 'dial') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(800, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, audioCtx.currentTime + 0.03);
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.03);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + 0.03);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(450, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(80, audioCtx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + 0.04);
    }
  } catch (e) {}

  if (navigator.vibrate) navigator.vibrate(type === 'dial' ? 12 : 25);
}

// --- ROTARY DIAL EVENTS ---
function initRotaryEvents() {
  const knob = document.getElementById('rotary-knob');
  if (!knob) return;

  let isDragging = false;
  let startY = 0;

  const handleStart = (y) => { isDragging = true; startY = y; };
  const handleMove = (y) => {
    if (!isDragging) return;
    const deltaY = startY - y;
    if (Math.abs(deltaY) > 30) {
      let currentDepth = state.globalThinkingDepth || 2;
      if (deltaY > 0 && currentDepth < 4) {
        currentDepth++; playMechanicalClick('dial'); sendCommand('SET_THINKING_DEPTH', { depth: currentDepth });
      } else if (deltaY < 0 && currentDepth > 1) {
        currentDepth--; playMechanicalClick('dial'); sendCommand('SET_THINKING_DEPTH', { depth: currentDepth });
      }
      startY = y;
    }
  };
  const handleEnd = () => { isDragging = false; };

  knob.addEventListener('mousedown', (e) => handleStart(e.clientY));
  window.addEventListener('mousemove', (e) => handleMove(e.clientY));
  window.addEventListener('mouseup', handleEnd);

  knob.addEventListener('touchstart', (e) => handleStart(e.touches[0].clientY), { passive: true });
  window.addEventListener('touchmove', (e) => { if (isDragging && e.touches.length > 0) handleMove(e.touches[0].clientY); }, { passive: true });
  window.addEventListener('touchend', handleEnd);

  knob.addEventListener('wheel', (e) => {
    e.preventDefault();
    let currentDepth = state.globalThinkingDepth || 2;
    if (e.deltaY < 0 && currentDepth < 4) { currentDepth++; playMechanicalClick('dial'); sendCommand('SET_THINKING_DEPTH', { depth: currentDepth }); }
    else if (e.deltaY > 0 && currentDepth > 1) { currentDepth--; playMechanicalClick('dial'); sendCommand('SET_THINKING_DEPTH', { depth: currentDepth }); }
  }, { passive: false });

  document.querySelectorAll('.tick-mark').forEach(tick => {
    tick.addEventListener('click', () => {
      const level = Number(tick.getAttribute('data-level'));
      playMechanicalClick('dial'); sendCommand('SET_THINKING_DEPTH', { depth: level });
    });
  });
}

// --- EVENT BINDINGS ---
function initEvents() {
  initThemeEngine();
  initElectronControls();

  const targetIpInput = document.getElementById('target-ip-input');
  if (targetIpInput) targetIpInput.value = getTargetHost();

  // Single Form Submit Listener (prevents duplicate event loops)
  const ipForm = document.getElementById('ip-connect-form');
  if (ipForm) {
    ipForm.addEventListener('submit', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const newHost = targetIpInput.value.trim();
      if (newHost) {
        playMechanicalClick();
        initWebSocket(newHost);
      }
    });
  }

  // Camera Scan Buttons
  const startScanBtn = document.getElementById('start-scan-btn');
  const stopScanBtn = document.getElementById('stop-scan-btn');
  if (startScanBtn) startScanBtn.addEventListener('click', startCameraScan);
  if (stopScanBtn) stopScanBtn.addEventListener('click', stopCameraScan);

  const soundBtn = document.getElementById('sound-btn');
  soundBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    soundBtn.classList.toggle('active', soundEnabled);
    document.getElementById('sound-icon').textContent = soundEnabled ? '🔊' : '🔇';
    playMechanicalClick();
  });

  const pairingBtn = document.getElementById('pairing-btn');
  const statusPill = document.getElementById('connection-status');
  const modal = document.getElementById('pairing-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');

  pairingBtn.addEventListener('click', () => modal.classList.remove('hidden'));
  statusPill.addEventListener('click', () => modal.classList.remove('hidden'));
  
  closeModalBtn.addEventListener('click', () => {
    modal.classList.add('hidden');
    stopCameraScan();
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.classList.add('hidden');
      stopCameraScan();
    }
  });

  // === CONFIGURATION MODAL LOGIC ===
  const settingsModal = document.getElementById('settings-modal');
  const closeSettingsBtn = document.getElementById('close-settings-btn');
  let currentConfigData = { channels: {}, macros: {} };

  document.getElementById('edit-macros-btn').addEventListener('click', () => {
    sendCommand('GET_CONFIG');
    settingsModal.classList.remove('hidden');
  });

  closeSettingsBtn.addEventListener('click', () => {
    settingsModal.classList.add('hidden');
  });

  // Tab switching
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      e.target.classList.add('active');
      document.getElementById(e.target.getAttribute('data-target')).classList.add('active');
    });
  });

  function renderConfigForms(data) {
    currentConfigData = data;
    const chContainer = document.getElementById('channels-form-container');
    const macContainer = document.getElementById('macros-form-container');
    chContainer.innerHTML = '';
    macContainer.innerHTML = '';

    // Render Channels (1-6)
    [1, 2, 3, 4, 5, 6].forEach(id => {
      const ch = data.channels[String(id)] || { name: `Channel ${id}`, command: '' };
      const row = document.createElement('div');
      row.className = 'config-row';
      row.innerHTML = `
        <div class="config-header">CH-${id}</div>
        <div class="config-input-group">
          <label>Name</label>
          <input type="text" id="ch-name-${id}" value="${ch.name}">
        </div>
        <div class="config-input-group">
          <label>Command</label>
          <input type="text" id="ch-cmd-${id}" value='${ch.command.replace(/'/g, "&apos;")}'>
          <button type="button" class="browse-btn" data-target="ch-cmd-${id}">Browse...</button>
        </div>
      `;
      chContainer.appendChild(row);
    });

    // Render Macros
    const defaultMacros = {
      'RUN_TESTS': { command: 'npm test', cwd: '' },
      'REVIEW_PR': { command: 'echo Reviewing PR...', cwd: '' },
      'COMMIT_PUSH': { command: 'git commit -m "Auto update" && git push', cwd: '' },
      'STOP_AGENT': { command: 'echo Agent stopped.', cwd: '' },
      'TOGGLE_STATUS': { command: 'echo Toggling status...', cwd: '' }
    };
    
    Object.keys(defaultMacros).forEach(key => {
      const mac = data.macros[key] || defaultMacros[key];
      const row = document.createElement('div');
      row.className = 'config-row';
      row.innerHTML = `
        <div class="config-header">${key}</div>
        <div class="config-input-group">
          <label>Command</label>
          <input type="text" id="mac-cmd-${key}" value='${(mac.command || '').replace(/'/g, "&apos;")}'>
          <button type="button" class="browse-btn" data-target="mac-cmd-${key}">Browse...</button>
        </div>
      `;
      macContainer.appendChild(row);
    });

    // Attach Browse Handlers
    document.querySelectorAll('.browse-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        if (window.electronAPI && window.electronAPI.selectFile) {
          const filePath = await window.electronAPI.selectFile();
          if (filePath) {
            const inputId = e.target.getAttribute('data-target');
            document.getElementById(inputId).value = `start "" "${filePath}"`;
          }
        } else {
          alert('Native file browsing is only available when running from the Desktop App.');
        }
      });
    });
  }

  // Save Settings
  document.getElementById('save-settings-btn').addEventListener('click', () => {
    const newChannels = {};
    [1, 2, 3, 4, 5, 6].forEach(id => {
      newChannels[String(id)] = {
        name: document.getElementById(`ch-name-${id}`).value,
        command: document.getElementById(`ch-cmd-${id}`).value,
        cwd: ''
      };
    });

    const newMacros = {};
    const macroKeys = ['RUN_TESTS', 'REVIEW_PR', 'COMMIT_PUSH', 'STOP_AGENT', 'TOGGLE_STATUS'];
    macroKeys.forEach(key => {
      newMacros[key] = {
        command: document.getElementById(`mac-cmd-${key}`).value,
        cwd: ''
      };
    });

    sendCommand('SAVE_CONFIG', { channels: newChannels, macros: newMacros });
    settingsModal.classList.add('hidden');
  });

  // Handle incoming CONFIG_DATA
  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'CONFIG_DATA') {
      renderConfigForms(msg.payload);
    }
  });

  document.querySelectorAll('.macro-key').forEach(btn => {
    btn.addEventListener('click', () => sendCommand('TRIGGER_MACRO', { macro: btn.getAttribute('data-macro') }));
  });

  document.querySelectorAll('.dpad-btn').forEach(btn => {
    btn.addEventListener('click', () => sendCommand('STEP_NAVIGATE', { direction: btn.getAttribute('data-dir') }));
  });

  const okBtn = document.getElementById('dpad-ok-btn');
  if (okBtn) {
    okBtn.addEventListener('click', () => {
      sendCommand('LAUNCH_ACTIVE_AGENT');
    });
  }

  document.querySelectorAll('.prompt-chip').forEach(chip => {
    chip.addEventListener('click', () => sendCommand('SIMULATE_NEW_TASK', { prompt: chip.getAttribute('data-prompt') }));
  });

  const promptForm = document.getElementById('custom-prompt-form');
  promptForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('prompt-input');
    if (input.value.trim()) {
      sendCommand('SIMULATE_NEW_TASK', { prompt: input.value.trim() });
      input.value = '';
    }
  });

  initRotaryEvents();
}

window.addEventListener('DOMContentLoaded', () => {
  initWebSocket();
  initEvents();
  
  setTimeout(() => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      document.getElementById('pairing-modal').classList.remove('hidden');
    }
  }, 1000);

  if (state.agents.length === 0) {
    state.agents = [
      { id: 1, name: 'Antigravity', status: 'thinking', task: 'Genesis Micro engine active', thinkingDepth: 2, progress: 65, logs: ['System online.'] },
      { id: 2, name: 'Claude', status: 'completed', task: 'Unit test suite passed', thinkingDepth: 1, progress: 100, logs: ['42 tests passed.'] },
      { id: 3, name: 'Kimi', status: 'attention', task: 'Awaiting permission', thinkingDepth: 3, progress: 40, logs: ['Scan complete.'] },
      { id: 4, name: 'Genesis Grid', status: 'idle', task: 'Standby', thinkingDepth: 2, progress: 0, logs: ['Idle.'] },
      { id: 5, name: 'Coraje OS', status: 'thinking', task: 'Generating schema migration scripts', thinkingDepth: 4, progress: 25, logs: ['Deep reasoning active.'] },
      { id: 6, name: 'Odysseus', status: 'idle', task: 'Standby', thinkingDepth: 1, progress: 0, logs: ['Idle.'] }
    ];
  }
  renderDeck();
});
