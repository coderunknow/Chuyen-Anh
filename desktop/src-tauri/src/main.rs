// Non-distributable D0 prototype (PR #121, P4-01). It opens the bundled single-file app in a WebView.
// It makes no network request of its own: the page is served from the bundle (tauri://localhost).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running the D0 prototype");
}
