#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::{Arc, Mutex};

use pulse_monitor::{Monitor, Snapshot};
use tauri::State;

#[tauri::command]
async fn sample(state: State<'_, Arc<Mutex<Monitor>>>) -> Result<Option<Snapshot>, String> {
    let monitor = Arc::clone(&state);
    tauri::async_runtime::spawn_blocking(move || {
        let mut monitor = monitor
            .lock()
            .map_err(|_| "Collector unavailable".to_owned())?;
        Ok(monitor.sample())
    })
    .await
    .map_err(|_| "Collector task stopped".to_owned())?
}

fn main() {
    tauri::Builder::default()
        .manage(Arc::new(Mutex::new(Monitor::default())))
        .invoke_handler(tauri::generate_handler![sample])
        .run(tauri::generate_context!())
        .expect("failed to start PULSE");
}
