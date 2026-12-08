<!-- coderabbit-ai-generated:v1 -->

# PULSE

PULSE is a lightweight Windows system monitor built with Rust, React, TypeScript, and Tauri 2. It brings live readings, recent history, and a searchable process list into a single graphite workspace.

> PULSE started as a curious experiment to see what Rust could do, simply for fun.

## Run on Windows

Download the x64 NSIS installer from the **Windows build** workflow artifacts, then open PULSE from the Start menu. PULSE targets Windows 10 and 11 with the Microsoft Edge WebView2 runtime. The installer runs for the current user and uses the WebView2 bootstrapper if the runtime is missing. Development and CI builds are unsigned.

### Develop or build locally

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
