const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const fs = require('fs');
const { exec } = require('child_process');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3030;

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
const serverUrl = `http://${primaryIp}:${PORT}`;
let qrCodeDataUrl = '';

// Initial AI Agent Deck State
let activeAgentId = 1;
let globalThinkingDepth = 2;

let agents = [
  {
    id: 1,
    name: 'Antigravity',
    status: 'thinking',
    task: 'Genesis Micro PC-Tablet Bridge active',
    thinkingDepth: 2,
    progress: 75,
    logs: [
      `PC server active on ${primaryIp}:${PORT}`,
      'WebSocket state synchronization active',
      'Thinking: checking network throughput...'
    ]
  },
  {
    id: 2,
    name: 'Claude',
    status: 'completed',
    task: 'Execution of 42 unit test suites',
    thinkingDepth: 1,
    progress: 100,
    logs: ['42 passed, 0 failed', 'Code coverage: 94.2%', 'Test run completed in 1.4s']
  },
  {
    id: 3,
    name: 'Kimi',
    status: 'attention',
    task: 'Permission review on file system access',
    thinkingDepth: 3,
    progress: 40,
    logs: [
      'Scanning AST for unsanitized paths...',
      'WARNING: Elevated access requested',
      'Awaiting user approval on PC...'
    ]
  },
  {
    id: 4,
    name: 'Genesis Grid',
    status: 'idle',
    task: 'Standby for API schema changes',
    thinkingDepth: 2,
    progress: 0,
    logs: ['Ready for next task.']
  },
  {
    id: 5,
    name: 'Coraje OS',
    status: 'thinking',
    task: 'Generating schema migration scripts',
    thinkingDepth: 4,
    progress: 25,
    logs: ['Deep reasoning model engaged (O1-Max)', 'Analyzing foreign key constraints...']
  },
  {
    id: 6,
    name: 'Odysseus',
    status: 'idle',
    task: 'Standby',
    thinkingDepth: 1,
    progress: 0,
    logs: ['Idle.']
  }
];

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
              let cmd = '';
              if (id === 2) cmd = 'start "" "C:\\Users\\Coraj\\Desktop\\Open Design.lnk"'; // Claude
              if (id === 3) cmd = 'start "" "C:\\Users\\Coraj\\Desktop\\Kimi.lnk"';
              if (id === 4) cmd = 'start "" "C:\\Users\\Coraj\\Desktop\\Genesis Grid Dev.lnk"';
              if (id === 5) cmd = 'start "" "C:\\Users\\Coraj\\.gemini\\antigravity\\scratch\\coraje-os\\start_coraje_os.bat"';
              if (id === 6) cmd = 'start "" "C:\\Users\\Coraj\\.gemini\\antigravity\\scratch\\odysseus\\start_odysseus.bat"';

              if (cmd) {
                currentAgent.logs.push(`Launching ${currentAgent.name}...`);
                currentAgent.status = 'thinking';
                broadcastState();
                exec(cmd, (err) => {
                  if (err) currentAgent.logs.push(`Launch failed: ${err.message}`);
                  else currentAgent.logs.push(`Launch command sent to PC.`);
                  currentAgent.status = 'completed';
                  broadcastState();
                });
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
        case 'OPEN_MACRO_CONFIG': {
          const macroPath = path.join(__dirname, 'macros.json');
          if (!fs.existsSync(macroPath)) {
            fs.writeFileSync(macroPath, JSON.stringify({}, null, 2));
          }
          exec(`start notepad "${macroPath}"`);
          break;
        }
        case 'TRIGGER_MACRO': {
          const { macro } = event.payload;
          const currentAgent = agents.find(a => a.id === activeAgentId);
          if (!currentAgent) break;

          // Execute real macro if it exists in macros.json
          const macroPath = path.join(__dirname, 'macros.json');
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
          const direction = event.payload.direction;
          const currentAgent = agents.find(a => a.id === activeAgentId);
          if (currentAgent) {
            currentAgent.logs.push(`D-Pad navigate: ${direction}`);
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

server.listen(PORT, '0.0.0.0', async () => {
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
