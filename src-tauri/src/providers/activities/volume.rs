//! Volume HUD watcher: when the default output's volume or mute changes (via
//! hardware keys, Windows mixer, or scrolling over the collapsed notch), the
//! island shows a Rosé Pine liquid-fill HUD bar (Iris `#c4a7e7` for volume,
//! Love `#eb6f92` for mute) for a resettable duration.

use std::sync::Mutex;
use std::time::Duration;

use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, eMultimedia, eRender};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
};
use windows::core::Result;

use super::{Activities, Activity, Style, hud_duration};
use crate::i18n;

/// Rosé Pine Iris for active volume, Love for mute.
pub const IRIS: &str = "#c4a7e7";
pub const LOVE: &str = "#eb6f92";

const POLL: Duration = Duration::from_millis(120);
/// Re-resolve the default device about every 2 s.
const DEVICE_EVERY: u32 = 16;

/// Tracks the last announced `(level, muted)` so immediate scroll-wheel pushes
/// aren't duplicated by the 120ms poll thread.
static LAST_SHOWN: Mutex<Option<(f32, bool)>> = Mutex::new(None);

struct Endpoint {
    id: String,
    volume: IAudioEndpointVolume,
}

/// Immediately pushes a volume HUD update (called by collapsed notch scroll).
pub fn push_level(level: f32, muted: bool) {
    *LAST_SHOWN.lock().unwrap() = Some((level, muted));
    if let Some(activities) = super::handle() {
        show(&activities, level, muted);
    }
}

pub fn watch(activities: Activities) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let Ok(enumerator) = (unsafe {
        CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL)
    }) else {
        log::warn!("volume: no audio device enumerator");
        return;
    };

    let mut endpoint: Option<Endpoint> = None;
    let mut last: Option<(f32, bool)> = None;
    let mut tick = 0u32;
    loop {
        if endpoint.is_none() || tick.is_multiple_of(DEVICE_EVERY) {
            match default_endpoint(&enumerator) {
                Ok(next) => {
                    if endpoint.as_ref().map(|e| &e.id) != Some(&next.id) {
                        // New device: take its level silently.
                        last = None;
                    }
                    endpoint = Some(next);
                }
                Err(_) => {
                    // No output device (e.g. headphones unplugged on a desktop).
                    endpoint = None;
                    last = None;
                }
            }
        }
        tick = tick.wrapping_add(1);

        if let Some(ep) = &endpoint
            && let Ok(current) = read(&ep.volume)
        {
            if let Some(previous) = last
                && ((previous.0 - current.0).abs() > 0.004 || previous.1 != current.1)
            {
                let already_pushed = LAST_SHOWN.lock().unwrap().is_some_and(|shown| {
                    (shown.0 - current.0).abs() <= 0.004 && shown.1 == current.1
                });
                if !already_pushed {
                    show(&activities, current.0, current.1);
                }
            }
            last = Some(current);
        }
        std::thread::sleep(POLL);
    }
}

fn default_endpoint(enumerator: &IMMDeviceEnumerator) -> Result<Endpoint> {
    unsafe {
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
        let raw = device.GetId()?;
        let id = raw.to_string().unwrap_or_default();
        CoTaskMemFree(Some(raw.0 as _));
        let volume = device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)?;
        Ok(Endpoint { id, volume })
    }
}

fn read(volume: &IAudioEndpointVolume) -> Result<(f32, bool)> {
    unsafe {
        Ok((
            volume.GetMasterVolumeLevelScalar()?,
            volume.GetMute()?.as_bool(),
        ))
    }
}

fn show(activities: &Activities, level: f32, muted: bool) {
    let app = activities.app();
    let duration = hud_duration(app);
    let mut alert = Activity::alert("system.volume", "volume", duration);
    alert.title = i18n::t(
        app,
        if muted {
            "system.volume.muted"
        } else {
            "system.volume.title"
        },
    );
    alert.icon = Some(
        if muted || level <= 0.001 {
            "mute"
        } else {
            "volume"
        }
        .into(),
    );
    alert.color = Some(if muted { LOVE } else { IRIS }.into());
    alert.progress = Some(if muted { 0.0 } else { level as f64 });
    alert.priority = 100;
    alert.style = Style::Level;
    activities.upsert(alert);
}
