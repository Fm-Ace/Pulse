# PULSE

PULSE is a lightweight Windows system monitor built with Rust, React, TypeScript, and Tauri 2. It brings live readings, recent history, and a searchable process list into a single graphite workspace.

> PULSE is a curious vibe-coded experiment to see what Rust could do, simply for fun.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:21d1069ee5af2cecbf18e4549717d10b78a2d38e39f530d14541a4cd5da31d34 -->

## Install PULSE on Windows

Open [GitHub Releases](https://github.com/Fm-Ace/Pulse/releases/latest), download the Windows x64 file ending in **-setup.exe**, and run it. Open PULSE from the Start menu. The installer supports Windows 10 and 11, installs for the current user, and downloads WebView2 automatically if it is missing (internet required in that case). No development tools are required. The installer is unsigned.

## Development and release

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2b793339cb5d2cead8b71b8116e403f0799e5d4f0d41be22f02d86c5c77d42db -->

The Windows workflow publishes the installer when a maintainer pushes a version tag matching the app, such as `v1.0.0`. Pull requests and main builds keep their CI artifacts. Process enumeration runs at most once every three seconds, independently of the selected chart interval.

<!-- /coderabbit-ai-generated:v1 -->

### Build from source



<!-- /coderabbit-ai-generated:v1 -->

Install [Node.js 24](https://nodejs.org/), the current [stable Rust toolchain](https://rustup.rs/), and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows), including Visual Studio C++ Build Tools and WebView2. From this repository:

```powershell
npm ci
npm run tauri -- dev
```

Build the x64 installer:

```powershell
rustup target add x86_64-pc-windows-msvc
npm run tauri -- build --target x86_64-pc-windows-msvc --ci -- --locked
```

Find the executable at `target/x86_64-pc-windows-msvc/release/pulse.exe` and the installer in that directory’s `bundle/nsis/` folder.

### Browser development preview

Run `npm ci`, then `npm run dev:preview` and open [localhost:1420](http://localhost:1420/). This local development mode uses the same Rust collector to read metrics from the machine running Vite. The browser preview does not claim Windows data when hosted on Linux. GPU and disk throughput are Windows collector features. Keep this development server local: it displays live readings and process names from its host.

## Readings and limitations

| View | What PULSE reads |
| --- | --- |
| Processor | Total and per logical processor utilization from operating system counters. |
| Memory | Physical memory in use is total minus memory immediately available to the OS. Swap figures are reported separately. |
| Graphics | DXGI adapter inventory and Windows WDDM performance counters. Load is the busiest measured engine per adapter. Missing or invalid counter data appears as `—`. |
| Storage | Mounted capacity and free space, refreshed about every five seconds. Transfer rates come from Windows LogicalDisk counters where available. |
| Network | Receive and send rates from interface counter deltas over monotonic elapsed time. The overview adds interface rates; use the interface view to isolate virtual adapters or VPN traffic that may also pass through another interface. |
| Processes | OS reported process names, PIDs and resident memory. CPU is normalized to total logical CPU capacity and needs two observations of a process. |

PULSE samples every 1, 2, or 5 seconds. Pause stops sampling. History stays in memory for up to five minutes and displays gaps when a reading is missing. Only preferences persist across sessions. The desktop app does not send telemetry. Unsupported sensors such as GPU temperature and fan speed are omitted.

## Project layout

- `monitor/`: Rust collector, Windows DXGI/PDH integration, and the development preview adapter.
- `src-tauri/`: Desktop window, read-only IPC bridge, and Windows bundle configuration.
- `src/`: React views, chart rendering, and session history.
- `.github/workflows/windows.yml`: Builds and uploads the Windows installer and runs tests on Windows.

Run `npm test`, `npm run build`, `cargo fmt --all --check`, and `cargo test --locked -p pulse-monitor` for local checks. The collector and its platform independent tests also run on Linux.
