# 🚀 Genesis Micro - Universal AI Agent Deck 🎛️

Genesis Micro is a **Universal AI Agent Deck** that turns any PC and Tablet combination into a powerful, agentic control surface. 

It is designed as an open-source, agnostic software alternative to expensive physical macro pads (like the OpenAI Codex Micro). Instead of being locked into a single ecosystem, Genesis Micro can trigger, monitor, and manage **any** AI coding assistant—including Claude Desktop, local LLMs, Kimi, Gemini, or your own custom scripts.

## Core Purpose
Genesis Micro turns repetitive AI workflows into physical-feeling controls. It acts as a bridge between a Windows PC and any mobile device (Android, iOS, or tablet), allowing you to:
- Launch and manage multiple AI agents simultaneously
- Trigger custom scripts or complex batch files with a single tap
- Monitor execution status and agent "thinking depth"
- Keep your workflow in the "zone" without constantly switching windows

![Genesis Micro Interface](https://via.placeholder.com/800x450.png?text=Genesis+Micro+Deck)

## ✨ Features

- 🖥️ **PC Desktop Host (Electron + Node.js)**: A sleek, frameless desktop overlay widget that stays pinned to your screen and shows real-time AI agent telemetry.
- 📱 **Tablet Client (Android APK)**: A responsive, touch-optimized deck interface with haptic feedback, mechanical audio synthesizers, and real-time synchronization.
- 🎨 **Dynamic Theme Engine**: Choose from beautiful CSS themes: *Genesis Dark Violet, Antigravity Neon, Cyberpunk Amber, Emerald Matrix*, or custom RGB tuning.
- 🎛️ **Rotary Reasoning Dial**: A virtual scroll/drag dial to adjust the global "thinking depth" of your AI agents.
- 🔌 **Zero-Config Pairing**: Scan the PC's QR code using the tablet's camera, or connect instantly over USB (`adb reverse`).
- ⚡ **Real-Time WebSocket Bridge**: Instantaneous telemetry and macro commands between tablet and PC.

## 🛠️ Tech Stack

- **Host (PC)**: Node.js, Express, WebSocket (`ws`), Electron.
- **Client (Tablet)**: HTML5, CSS3, Vanilla JS, Web Audio API.
- **Android App**: Capacitor (`@capacitor/android`, `@capacitor/camera`), Android SDK.

## 🚀 Getting Started

There are two ways to run the PC Host:

### Option 1: Easy Installer (Recommended for Windows)
1. Download the latest **Genesis Micro Setup 1.0.0.exe** from the Releases page.
2. Run the installer. It will automatically launch the desktop overlay!
3. Click the **"Edit Macros"** button in the app to open the built-in GUI Settings Suite and configure your AI agents.

### Option 2: Run from Source
Make sure you have [Node.js](https://nodejs.org/) installed.

```bash
# Clone the repository
git clone https://github.com/yourusername/genesis-micro-deck.git
cd genesis-micro-deck

# Install dependencies
npm install

# Start the PC Bridge Server and Electron App
npm start
```
The desktop widget will appear, and the terminal will output a Wi-Fi IP and port (e.g. `http://192.168.1.X:3030`).

### 2. Connect Your Tablet

There are three ways to use the tablet deck:

**Option A: Android App (Recommended)**
1. Compile the APK using Android Studio or Gradle (`npx cap sync android && cd android && ./gradlew assembleDebug`).
2. Install `GenesisMicro.apk` on your tablet.
3. Open the app and tap **"Scan QR with Camera"** to scan the QR code from the PC screen, or enter the PC's IP address.

**Option B: Web Browser (PWA)**
1. Open your tablet's web browser (Chrome/Safari).
2. Navigate to the PC's IP address (e.g., `http://192.168.1.X:3030`).
3. Select "Add to Home Screen" to install it as a full-screen PWA!

**Option C: USB Developer Mode (Instant Zero-Latency)**
1. Plug your Android tablet into the PC with USB Debugging enabled.
2. Run `adb reverse tcp:3030 tcp:3030` on your PC.
3. Open the app on your tablet and enter `localhost:3030` to connect instantly via USB!

## 🤝 Contributing

This project was built to democratize physical-style macro decks for developers and creators. Feel free to submit pull requests to add new themes, macro features, or integrations with real AI SDKs (like OpenAI or Gemini)!

## 📄 License

Apache-2.0 License. Free to use, modify, and distribute.

## License & Trademarks

Copyright © 2026 **Coraje187** / **Genesis Grid Labs** ([genesisgridlabs.xyz](https://genesisgridlabs.xyz))

This project is open-source software licensed under the [Apache License 2.0](LICENSE).

**"Genesis Micro"** and **"Genesis Grid Labs"** are project names and marks owned by Coraje187 / Genesis Grid Labs. You are free to fork, modify, and redistribute the source code under the terms of the Apache-2.0 license, provided you retain the NOTICE file and do not use the Genesis Grid names, logos, or branding to endorse or represent derivative forks without prior written permission.
