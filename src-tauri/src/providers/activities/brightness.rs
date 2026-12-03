//! Internal display brightness HUD watcher via Windows WMI (`ROOT\WMI`:
//! `WmiMonitorBrightness` + `WmiMonitorBrightnessEvent`).
//!
//! Gracefully no-ops on desktops without an internal backlight panel. External
//! DDC/CI monitors stay out of scope for v1 (recorded in the Backlog).

use std::time::Duration;

use super::{Activities, Activity, Style, hud_duration};
use crate::i18n;

/// Rosé Pine Gold for brightness HUD.
pub const GOLD: &str = "#f6c177";

/// Normalizes a raw WMI brightness percentage (`0..=100`) to `0.0..=1.0`.
pub fn normalize_brightness(raw: i32) -> f64 {
    f64::from(raw.clamp(0, 100)) / 100.0
}

fn show(activities: &Activities, raw: i32) {
    let app = activities.app();
    let duration = hud_duration(app);
    let mut alert = Activity::alert("system.brightness", "brightness", duration);
    alert.title = i18n::t(app, "system.brightness.title");
    alert.icon = Some("brightness".into());
    alert.color = Some(GOLD.into());
    alert.progress = Some(normalize_brightness(raw));
    alert.priority = 100;
    alert.style = Style::Level;
    activities.upsert(alert);
}

#[cfg(windows)]
pub fn watch(activities: Activities) {
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
        CoSetProxyBlanket, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
    };
    use windows::Win32::System::Variant::{VARIANT, VT_I2, VT_I4, VT_UI1, VT_UI2, VT_UI4};
    use windows::Win32::System::Wmi::{
        IWbemClassObject, IWbemLocator, IWbemServices, WBEM_FLAG_FORWARD_ONLY,
        WBEM_FLAG_RETURN_IMMEDIATELY, WbemLocator,
    };
    use windows::core::{BSTR, w};

    // Standard Win32 RPC auth constants (avoids needing the `Win32_System_Rpc` feature).
    const RPC_C_AUTHN_WINNT: u32 = 10;
    const RPC_C_AUTHZ_NONE: u32 = 0;

    fn read_int_prop(obj: &IWbemClassObject, name: windows::core::PCWSTR) -> Option<i32> {
        let mut val = VARIANT::default();
        unsafe {
            obj.Get(name, 0, &mut val, None, None).ok()?;
            let inner = &val.Anonymous.Anonymous;
            match inner.vt {
                VT_UI1 => Some(i32::from(inner.Anonymous.bVal)),
                VT_I2 => Some(i32::from(inner.Anonymous.iVal)),
                VT_UI2 => Some(i32::from(inner.Anonymous.uiVal)),
                VT_I4 => Some(inner.Anonymous.lVal),
                VT_UI4 => Some(inner.Anonymous.ulVal as i32),
                _ => i32::try_from(&val).ok(),
            }
        }
    }

    fn query_current(services: &IWbemServices) -> Option<i32> {
        let enumerator = unsafe {
            services
                .ExecQuery(
                    &BSTR::from("WQL"),
                    &BSTR::from("SELECT CurrentBrightness FROM WmiMonitorBrightness"),
                    WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                    None,
                )
                .ok()?
        };
        let mut objs: [Option<IWbemClassObject>; 1] = [None];
        let mut returned = 0u32;
        let hr = unsafe { enumerator.Next(2_000, &mut objs, &mut returned) };
        if hr.is_err() || returned == 0 {
            return None;
        }
        let obj = objs[0].as_ref()?;
        read_int_prop(obj, w!("CurrentBrightness"))
    }

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let Ok(locator) =
        (unsafe { CoCreateInstance::<_, IWbemLocator>(&WbemLocator, None, CLSCTX_INPROC_SERVER) })
    else {
        log::debug!("brightness: WbemLocator unavailable");
        return;
    };

    let Ok(services) = (unsafe {
        locator.ConnectServer(
            &BSTR::from("ROOT\\WMI"),
            &BSTR::new(),
            &BSTR::new(),
            &BSTR::new(),
            0,
            &BSTR::new(),
            None,
        )
    }) else {
        log::debug!("brightness: ROOT\\WMI unavailable");
        return;
    };

    unsafe {
        let _ = CoSetProxyBlanket(
            &services,
            RPC_C_AUTHN_WINNT,
            RPC_C_AUTHZ_NONE,
            None,
            RPC_C_AUTHN_LEVEL_CALL,
            RPC_C_IMP_LEVEL_IMPERSONATE,
            None,
            EOAC_NONE,
        );
    }

    // Check once whether an internal panel exposes WmiMonitorBrightness; desktops exit cleanly here.
    let Some(mut last) = query_current(&services) else {
        log::debug!("brightness: no internal WmiMonitorBrightness panel found; skipping watcher");
        return;
    };

    // Prefer zero-CPU event-driven WMI notification query.
    let event_enum = unsafe {
        services.ExecNotificationQuery(
            &BSTR::from("WQL"),
            &BSTR::from("SELECT * FROM WmiMonitorBrightnessEvent"),
            WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
            None,
        )
    };

    if let Ok(enumerator) = event_enum {
        loop {
            let mut objs: [Option<IWbemClassObject>; 1] = [None];
            let mut returned = 0u32;
            let hr = unsafe { enumerator.Next(1_500, &mut objs, &mut returned) };
            if hr.is_ok()
                && returned > 0
                && let Some(obj) = objs[0].as_ref()
                && let Some(level) = read_int_prop(obj, w!("Brightness"))
                && level != last
            {
                last = level;
                show(&activities, level);
            }
        }
    }

    // Fallback: only reached if an internal panel exists but the WMI event subscription failed.
    log::debug!("brightness: WmiMonitorBrightnessEvent unavailable; falling back to polling");
    loop {
        std::thread::sleep(Duration::from_millis(250));
        if let Some(level) = query_current(&services)
            && level != last
        {
            last = level;
            show(&activities, level);
        }
    }
}

#[cfg(not(windows))]
pub fn watch(_: Activities) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_clamps_brightness_values() {
        assert_eq!(normalize_brightness(-10), 0.0);
        assert_eq!(normalize_brightness(0), 0.0);
        assert!((normalize_brightness(50) - 0.5).abs() < 1e-9);
        assert!((normalize_brightness(73) - 0.73).abs() < 1e-9);
        assert_eq!(normalize_brightness(100), 1.0);
        assert_eq!(normalize_brightness(250), 1.0);
    }
}
