const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const fs = require('fs');
const crypto = require('crypto');
const { exec } = require('child_process');

const configDir = path.join(os.homedir(), '.genesis-micro');
if (!fs.existsSync(configDir)) {
  fs.mkdirSync(configDir, { recursive: true });
}

const CONFIG_FILE = path.join(configDir, 'channels.json');
const MACROS_FILE = path.join(configDir, 'macros.json');
const TOKEN_FILE = path.join(configDir, 'pairing-token');

const PORT = process.env.PORT || 3030;
const BIND_HOST = process.env.GENESIS_MICRO_HOST || '127.0.0.1';

function loadOrCreatePairingToken() {
  if (process.env.GENESIS_MICRO_TOKEN && process.env.GENESIS_MICRO_TOKEN.trim().length >= 16) {
    return process.env.GENESIS_MICRO_TOKEN.trim();
  }
  try {
    if (fs.existsSync(TOKEN_FILE)) {
      const existing = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch (e) {
    console.warn('[Security] Could not read existing pairing token, regenerating:', e.message);
  }
  const generated = crypto.randomBytes(24).toString('hex');
  try {
    fs.writeFileSync(TOKEN_FILE, generated + '\n', { mode: 0o600 });
  } catch (e) {
    console.warn('[Security] Could not persist pairing token:', e.message);
  }
  return generated;
}

const PAIRING_TOKEN = loadOrCreatePairingToken();

function isValidPairingToken(candidate) {
  if (typeof candidate !== 'string' || !candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(PAIRING_TOKEN);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractRequestToken(req) {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const qToken = url.searchParams.get('token');
    if (qToken) return qToken;
  } catch {}
  const headerToken = req.headers && req.headers['x-genesis-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) return headerToken.trim();
  return '';
}

function isLoopbackAddress(addr) {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isAllowedWsOrigin(origin) {
  if (!origin) return true; // Native / Electron / Capacitor clients may omit Origin
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'capacitor:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || allIps.includes(host);
  } catch {
    return false;
  }
}

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({
  server,
  verifyClient: (info, done) => {
    const origin = info.origin || info.req.headers.origin;
    if (!isAllowedWsOrigin(origin)) {
      console.warn(`[Security] Rejected cross-origin WebSocket connection from Origin: ${origin}`);
      done(false, 403, 'Forbidden Origin');
      return;
    }
    const clientIp = info.req.socket && info.req.socket.remoteAddress;
    if (!isLoopbackAddress(clientIp)) {
      const provided = extractRequestToken(info.req);
      if (!isValidPairingToken(provided)) {
        console.warn(`[Security] Rejected unauthenticated LAN WebSocket connection from ${clientIp}`);
        done(false, 401, 'Unauthorized: valid pairing token required');
        return;
      }
    }
    done(true);
  },
});

// Get ALL non-internal IPv4 LAN addresses, prioritizing 192.168.*
function getAllLocalIps() {
  const interfaces = os.networkInterfaces();
  let ips = [];
  
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        ips.push(net.address);
      }
    }
  }
  
  // Sort IPs: prioritize 192.168.* over 10.* and 172.* (Hyper-V/WSL)
  ips.sort((a, b) => {
    if (a.startsWith('192.168.') && !b.startsWith('192.168.')) return -1;
    if (b.startsWith('192.168.') && !a.startsWith('192.168.')) return 1;
    return 0;
  });

  return ips.length > 0 ? ips : ['localhost'];
}

const allIps = getAllLocalIps();
const primaryIp = allIps[0];
const baseServerUrl = `http://${BIND_HOST === '0.0.0.0' ? primaryIp : 'localhost'}:${PORT}`;
const serverUrl = `${baseServerUrl}/?token=${encodeURIComponent(PAIRING_TOKEN)}`;
let qrCodeDataUrl = '';

// Initial AI Agent Deck State
let activeAgentId = 1;
let globalThinkingDepth = 2;

let agents = [];

function resolveConfigReadPath(userFile, fallbackName) {
  if (fs.existsSync(userFile)) return userFile;
  return path.join(__dirname, fallbackName);
}

function loadChannels() {
  const channelsPath = resolveConfigReadPath(CONFIG_FILE, 'channels.json');
  let config = {};
  if (fs.existsSync(channelsPath)) {
    try {
      config = JSON.parse(fs.readFileSync(channelsPath, 'utf8'));
    } catch (e) {
      console.error('Error reading channels.json:', e);
    }
  }
  const defaultNames = {
    1: 'Agent 1 • Main Coder',
    2: 'Agent 2 • Test Runner',
    3: 'Agent 3 • Security Scanner',
    4: 'Agent 4 • Doc Writer',
    5: 'Agent 5 • DB Migrator',
    6: 'Agent 6 • UI Designer'
  };

  agents = [1, 2, 3, 4, 5, 6].map(id => {
    const ch = config[String(id)] || { name: defaultNames[id] || `Channel ${id}`, command: '', cwd: '' };
    const existing = agents.find(a => a.id === id);
    return {
      id,
      name: ch.name,
      command: ch.command,
      cwd: ch.cwd,
      status: existing ? existing.status : (id === 1 ? 'thinking' : 'idle'),
      task: existing ? existing.task : (id === 1 ? 'System Engine active' : 'Standby'),
      thinkingDepth: existing ? existing.thinkingDepth : (id === 1 ? 2 : 1),
      progress: existing ? existing.progress : (id === 1 ? 75 : 0),
      logs: existing ? existing.logs : (id === 1 ? ['System online.'] : ['Idle.'])
    };
  });
}

loadChannels();

function broadcastState() {
  const payload = JSON.stringify({
    type: 'STATE_UPDATE',
    data: {
      activeAgentId,
      globalThinkingDepth,
      agents,
      serverUrl,
      localIp: primaryIp,
      allIps
    }
  });

  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

setInterval(() => {
  const thinkingAgents = agents.filter(a => a.status === 'thinking');
  thinkingAgents.forEach(agent => {
    agent.progress = Math.min(100, agent.progress + Math.floor(Math.random() * 8) + 2);
    if (agent.progress >= 100) {
      agent.status = 'completed';
      agent.logs.push(`Task completed successfully at ${new Date().toLocaleTimeString()}`);
    } else {
      const thoughts = [
        `Evaluating AST branch #${Math.floor(Math.random() * 100)}...`,
        `Verifying typing rules...`,
        `Optimizing runtime performance...`,
        `Synthesizing response chunk...`
      ];
      if (Math.random() > 0.6) {
        agent.logs.push(thoughts[Math.floor(Math.random() * thoughts.length)]);
        if (agent.logs.length > 8) agent.logs.shift();
      }
    }
  });
  broadcastState();
}, 2500);

wss.on('connection', (ws, req) => {
  const clientIp = req.socket.remoteAddress;
  console.log(`[WebSocket Client Connected] IP: ${clientIp}`);
  
  ws.send(JSON.stringify({
    type: 'INIT',
    data: {
      activeAgentId,
      globalThinkingDepth,
      agents,
      serverUrl,
      localIp: primaryIp,
      allIps,
      qrCodeDataUrl
    }
  }));

  ws.on('message', (message) => {
    try {
      const event = JSON.parse(message);
      console.log('[WebSocket Command]', event.type, event.payload || '');

      switch (event.type) {
        case 'SELECT_AGENT': {
          const id = Number(event.payload.agentId);
          if (id >= 1 && id <= 6) {
            activeAgentId = id;
            const currentAgent = agents.find(a => a.id === activeAgentId);
            if (currentAgent) {
              currentAgent.logs.push(`Channel ${id} selected.`);
              let cmd = currentAgent.command;

              if (cmd) {
                currentAgent.logs.push(`Launching ${currentAgent.name}...`);
                currentAgent.status = 'thinking';
                broadcastState();
                exec(cmd, { cwd: currentAgent.cwd || __dirname }, (err) => {
                  if (err) currentAgent.logs.push(`Launch failed: ${err.message}`);
                  else currentAgent.logs.push(`Launch command sent to PC.`);
                  currentAgent.status = 'completed';
                  broadcastState();
                });
              } else {
                currentAgent.logs.push(`No command mapped for Channel ${id}.`);
                currentAgent.status = 'attention';
                broadcastState();
              }
            }
          }
          break;
        }
        case 'SET_THINKING_DEPTH': {
          const depth = Number(event.payload.depth);
          if (depth >= 1 && depth <= 4) {
            globalThinkingDepth = depth;
            const currentAgent = agents.find(a => a.id === activeAgentId);
            if (currentAgent) {
              currentAgent.thinkingDepth = depth;
              currentAgent.logs.push(`Thinking depth set to Level ${depth}`);
            }
          }
          break;
        }
        case 'GET_CONFIG': {
          let currentChannels = {};
          let currentMacros = {};
          try {
            const channelsPath = resolveConfigReadPath(CONFIG_FILE, 'channels.json');
            if (fs.existsSync(channelsPath)) currentChannels = JSON.parse(fs.readFileSync(channelsPath, 'utf8'));
            
            const macroPath = resolveConfigReadPath(MACROS_FILE, 'macros.json');
            if (fs.existsSync(macroPath)) currentMacros = JSON.parse(fs.readFileSync(macroPath, 'utf8'));
          } catch (e) {
            console.error('Error reading config for GET_CONFIG', e);
          }
          ws.send(JSON.stringify({ type: 'CONFIG_DATA', payload: { channels: currentChannels, macros: currentMacros } }));
          break;
        }
        case 'SAVE_CONFIG': {
          if (!isLoopbackAddress(clientIp)) {
            console.warn(`[Security] Rejected remote SAVE_CONFIG attempt from ${clientIp}`);
            break;
          }
          try {
            const { channels, macros } = event.payload || {};
            if (channels) {
              fs.writeFileSync(CONFIG_FILE, JSON.stringify(channels, null, 2));
              loadChannels(); // Reload channels immediately
            }
            if (macros) {
              fs.writeFileSync(MACROS_FILE, JSON.stringify(macros, null, 2));
            }
          } catch (e) {
            console.error('Error saving config in SAVE_CONFIG', e);
          }
          break;
        }
        case 'TRIGGER_MACRO': {
          const { macro } = event.payload;
          const currentAgent = agents.find(a => a.id === activeAgentId);
          if (!currentAgent) break;

          // Execute real macro if it exists in macros.json
          const macroPath = resolveConfigReadPath(MACROS_FILE, 'macros.json');
          if (fs.existsSync(macroPath)) {
            try {
              const macroConfig = JSON.parse(fs.readFileSync(macroPath, 'utf8'));
              if (macroConfig[macro] && macroConfig[macro].command) {
                const cmd = macroConfig[macro].command;
                currentAgent.logs.push(`> Executing real macro: ${cmd}`);
                currentAgent.status = 'thinking';
                currentAgent.progress = 50;
                broadcastState();
                
                exec(cmd, { cwd: macroConfig[macro].cwd || __dirname }, (error, stdout, stderr) => {
                  if (error) {
                    currentAgent.logs.push(`ERROR: ${error.message}`);
                    currentAgent.status = 'error';
                  } else {
                    currentAgent.logs.push(`SUCCESS: Task completed.`);
                    currentAgent.status = 'completed';
                  }
                  currentAgent.progress = 100;
                  broadcastState();
                });
                break; // Skip the fake simulations if a real macro exists
              }
            } catch (err) {
              currentAgent.logs.push(`ERROR reading macros.json: ${err.message}`);
            }
          }

          // Fallback UI Simulations
          if (macro === 'RUN_TESTS') {
            currentAgent.status = 'thinking';
            currentAgent.progress = 10;
            currentAgent.task = 'Running full test suite...';
            currentAgent.logs.push('Executing: npm test');
          } else if (macro === 'REVIEW_PR') {
            currentAgent.status = 'thinking';
            currentAgent.progress = 15;
            currentAgent.task = 'Analyzing diffs & pull request feedback';
            currentAgent.logs.push('Fetching PR #142 diff...');
          } else if (macro === 'COMMIT_PUSH') {
            currentAgent.status = 'completed';
            currentAgent.progress = 100;
            currentAgent.task = 'Pushed commit to main branch';
            currentAgent.logs.push('git commit -m "Auto update" && git push');
          } else if (macro === 'STOP_AGENT') {
            currentAgent.status = 'idle';
            currentAgent.progress = 0;
            currentAgent.task = 'Interrupted by user';
            currentAgent.logs.push('⚠️ Agent process killed from Genesis Micro Deck');
          } else if (macro === 'TOGGLE_STATUS') {
            const statuses = ['idle', 'thinking', 'attention', 'completed', 'error'];
            const nextIdx = (statuses.indexOf(currentAgent.status) + 1) % statuses.length;
            currentAgent.status = statuses[nextIdx];
            if (currentAgent.status === 'thinking') currentAgent.progress = 30;
            currentAgent.logs.push(`Status manually toggled to: ${currentAgent.status.toUpperCase()}`);
          }
          break;
        }
        case 'STEP_NAVIGATE': {
          const direction = (event.payload.direction || '').toLowerCase();
          
          let nextId = activeAgentId;

          if (direction === 'left') {
            nextId = activeAgentId - 1;
          } else if (direction === 'right') {
            nextId = activeAgentId + 1;
          } else if (direction === 'up') {
            nextId = activeAgentId - 2;
          } else if (direction === 'down') {
            nextId = activeAgentId + 2;
          }

          // Wrap around logic
          if (nextId < 1) {
            nextId = nextId + 6; // e.g., 1 - 2 = -1 -> + 6 = 5
          } else if (nextId > 6) {
            nextId = nextId - 6; // e.g., 5 + 2 = 7 -> - 6 = 1
          }

          if (nextId !== activeAgentId) {
            activeAgentId = nextId;
            const currentAgent = agents.find(a => a.id === activeAgentId);
            if (currentAgent) {
              currentAgent.logs.push(`Cycled to Channel ${nextId} via D-Pad (${direction.toUpperCase()}).`);
              broadcastState();
            }
          }
          break;
        }
        case 'LAUNCH_ACTIVE_AGENT': {
          loadChannels(); // Dynamically reload config before launching
          const currentAgent = agents.find(a => a.id === activeAgentId);
          if (currentAgent) {
            let cmd = currentAgent.command;
            if (cmd) {
              currentAgent.logs.push(`Launching ${currentAgent.name}...`);
              currentAgent.status = 'thinking';
              broadcastState();
              exec(cmd, { cwd: currentAgent.cwd || __dirname }, (err) => {
                if (err) currentAgent.logs.push(`Launch failed: ${err.message}`);
                else currentAgent.logs.push(`Launch command sent to PC.`);
                currentAgent.status = 'completed';
                broadcastState();
              });
            } else {
              currentAgent.logs.push(`No command mapped for Channel ${activeAgentId}.`);
              currentAgent.status = 'attention';
              broadcastState();
            }
          }
          break;
        }
        case 'SIMULATE_NEW_TASK': {
          const currentAgent = agents.find(a => a.id === activeAgentId);
          if (currentAgent) {
            currentAgent.status = 'thinking';
            currentAgent.progress = 5;
            currentAgent.task = `New prompt execution: "${event.payload.prompt || 'Optimizing codebase'}"`;
            currentAgent.logs = [`Started task with depth level ${globalThinkingDepth}`];
          }
          break;
        }
      }

      broadcastState();
    } catch (err) {
      console.error('[WebSocket Error] Invalid message payload', err);
    }
  });
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/info', (req, res) => {
  const clientIp = req.socket && req.socket.remoteAddress;
  const authorized = isLoopbackAddress(clientIp) || isValidPairingToken(extractRequestToken(req));
  if (!authorized) {
    return res.status(401).json({ error: 'Unauthorized: valid pairing token required' });
  }
  res.json({
    serverUrl,
    localIp: primaryIp,
    allIps,
    port: PORT,
    activeAgentId,
    globalThinkingDepth,
    agents,
    qrCodeDataUrl
  });
});

server.listen(PORT, BIND_HOST, async () => {
  try {
    qrCodeDataUrl = await QRCode.toDataURL(serverUrl);
  } catch (err) {
    console.error('Failed to generate QR code:', err);
  }

  console.log('====================================================');
  console.log(`🤖 Genesis Micro Bridge PC Server active!`);
  console.log(`💻 Local PC Access:     http://localhost:${PORT}`);
  console.log(`📱 Wi-Fi Tablet Access: http://${primaryIp}:${PORT}`);
  console.log('====================================================');
});
