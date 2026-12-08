//! Native Windows Control Center provider:
//! - Wi-Fi & Bluetooth toggles via WinRT `Windows.Devices.Radios.Radio`
//! - Thermal / Power mode (`quiet` / `balanced` / `performance`) via Windows Power
//!   Overlay Schemes (`PowerSetActiveOverlayScheme`) + Power Scheme fallback
//! - Keep Awake / Caffeine via per-thread `SetThreadExecutionState`
//! - Master volume (reusing `music::volume`) and internal panel brightness via WMI
//!
//! Runs zero background polling when closed (`watching == false`).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::Provider;
use crate::hub::Hub;

pub const ID: &str = "control-center";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PowerMode {
    Quiet,
    Balanced,
    Performance,
}

impl PowerMode {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "quiet" | "saver" | "efficiency" => Some(Self::Quiet),
            "balanced" => Some(Self::Balanced),
            "performance" | "high" => Some(Self::Performance),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ControlCenterState {
    pub wifi_available: bool,
    pub wifi_on: bool,
    pub bluetooth_available: bool,
    pub bluetooth_on: bool,
    pub keep_awake: bool,
    pub power_mode: Option<PowerMode>,
    /// 0..=100 when an internal backlight panel is present.
    pub brightness: Option<u8>,
    /// 0.0..=1.0
    pub volume: f32,
    pub muted: bool,
    /// Battery percentage (0..=100) and AC/charging state when a battery exists.
    pub battery_percent: Option<u8>,
    pub battery_plugged: bool,
}

enum AwakeCmd {
    Set(bool),
}

struct Ctx {
    hub: Arc<Hub>,
    state: Mutex<ControlCenterState>,
    watching: AtomicBool,
    keep_awake: AtomicBool,
    awake_tx: Mutex<Option<mpsc::Sender<AwakeCmd>>>,
}

impl Ctx {
    fn publish(&self, next: ControlCenterState) {
        *self.state.lock().unwrap() = next.clone();
        self.hub.publish(ID, &next);
    }

    fn refresh(&self) {
        let mut next = sample_system_state();
        next.keep_awake = self.keep_awake.load(Ordering::Relaxed);
        self.publish(next);
    }

    fn set_keep_awake(&self, on: bool) {
        self.keep_awake.store(on, Ordering::Relaxed);
        if let Some(tx) = self.awake_tx.lock().unwrap().as_ref() {
            let _ = tx.send(AwakeCmd::Set(on));
        }
        let mut cur = self.state.lock().unwrap().clone();
        cur.keep_awake = on;
        self.publish(cur);
    }
}

/// Dedicated thread owning `SetThreadExecutionState` (the flag is per-thread on Windows).
fn spawn_awake_thread() -> mpsc::Sender<AwakeCmd> {
    let (tx, rx) = mpsc::channel::<AwakeCmd>();
    std::thread::spawn(move || {
        #[cfg(windows)]
        {
            use windows::Win32::System::Power::{
                ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED, SetThreadExecutionState,
            };
            while let Ok(AwakeCmd::Set(on)) = rx.recv() {
                let flags = if on {
                    ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED
                } else {
                    ES_CONTINUOUS
                };
                unsafe {
                    SetThreadExecutionState(flags);
                }
            }
            unsafe {
                SetThreadExecutionState(ES_CONTINUOUS);
            }
        }
        #[cfg(not(windows))]
        while rx.recv().is_ok() {}
    });
    tx
}

#[cfg(windows)]
mod os {
    use std::ffi::c_void;

    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
        CoSetProxyBlanket, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
    };
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows::Win32::System::Power::{
        GetSystemPowerStatus, PowerGetActiveScheme, PowerSetActiveScheme, SYSTEM_POWER_STATUS,
    };
    use windows::Win32::System::Variant::{VARIANT, VT_I2, VT_I4, VT_UI1, VT_UI2, VT_UI4};
    use windows::Win32::System::Wmi::{
        IWbemClassObject, IWbemLocator, IWbemServices, WBEM_FLAG_FORWARD_ONLY,
        WBEM_FLAG_RETURN_IMMEDIATELY, WbemLocator,
    };
    use windows::core::{BSTR, GUID, PCSTR, w};

    use super::{ControlCenterState, PowerMode};
    use crate::providers::music::volume;

    // Windows 11 Power Overlay Mode GUIDs (drive modern OEM firmware fan curves & TDP).
    const OVERLAY_QUIET: GUID = GUID::from_u128(0x961cc777_2547_4f9d_8174_7d86181b8a7a);
    const OVERLAY_BALANCED: GUID = GUID::from_u128(0x00000000_0000_0000_0000_000000000000);
    const OVERLAY_PERFORMANCE: GUID = GUID::from_u128(0xded574b5_45a0_4f42_8737_46345c09c238);

    // Standard Windows Power Scheme GUIDs (fallback & companion for non-overlay schemes).
    const SCHEME_POWER_SAVER: GUID = GUID::from_u128(0xa1841308_3541_4fab_bc81_f71556f20b4a);
    const SCHEME_BALANCED: GUID = GUID::from_u128(0x381b4222_f694_41f0_9685_ff5bb260df2e);
    const SCHEME_HIGH_PERF: GUID = GUID::from_u128(0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c);

    type GetOverlayFn = unsafe extern "system" fn(*mut GUID) -> u32;
    type SetOverlayFn = unsafe extern "system" fn(*const GUID) -> u32;

    fn read_radios() -> ((bool, bool), (bool, bool)) {
        let mut wifi = (false, false);
        let mut bt = (false, false);
        let Ok(op) = Radio::GetRadiosAsync() else {
            return (wifi, bt);
        };
        let Ok(list) = op.join() else {
            return (wifi, bt);
        };
        for radio in list {
            let Ok(kind) = radio.Kind() else { continue };
            let Ok(state) = radio.State() else { continue };
            let is_on = state == RadioState::On;
            match kind {
                RadioKind::WiFi => {
                    wifi.0 = true;
                    wifi.1 |= is_on;
                }
                RadioKind::Bluetooth => {
                    bt.0 = true;
                    bt.1 |= is_on;
                }
                _ => {}
            }
        }
        (wifi, bt)
    }

    pub fn set_radio(kind_str: &str, on: bool) -> Result<(), String> {
        let target_kind = match kind_str {
            "wifi" => RadioKind::WiFi,
            "bluetooth" => RadioKind::Bluetooth,
            _ => return Err(format!("unknown radio '{kind_str}'")),
        };
        let list = Radio::GetRadiosAsync()
            .and_then(|op| op.join())
            .map_err(|e| e.message())?;
        let next = if on { RadioState::On } else { RadioState::Off };
        let mut touched = false;
        for radio in list {
            if radio.Kind().ok() == Some(target_kind) {
                let _ = radio.SetStateAsync(next).and_then(|op| op.join());
                touched = true;
            }
        }
        if touched {
            Ok(())
        } else {
            Err(format!("{kind_str} radio unavailable"))
        }
    }

    pub fn get_power_mode() -> Option<PowerMode> {
        // First check active scheme; if High Performance or Power Saver is active directly, honor it.
        let mut active_ptr: *mut GUID = std::ptr::null_mut();
        if unsafe { PowerGetActiveScheme(None, &mut active_ptr) }.is_ok() && !active_ptr.is_null()
        {
            let active = unsafe { *active_ptr };
            unsafe {
                let _ = windows::Win32::Foundation::LocalFree(Some(
                    windows::Win32::Foundation::HLOCAL(active_ptr as *mut c_void),
                ));
            }
            if active == SCHEME_HIGH_PERF {
                return Some(PowerMode::Performance);
            }
            if active == SCHEME_POWER_SAVER {
                return Some(PowerMode::Quiet);
            }
        }

        // Under Balanced (modern Windows 11 default), read the effective Power Overlay Mode.
        unsafe {
            if let Ok(module) = LoadLibraryW(w!("powrprof.dll"))
                && let Some(sym) = GetProcAddress(module, PCSTR(c"PowerGetEffectiveOverlayScheme".as_ptr().cast()))
            {
                let func: GetOverlayFn = std::mem::transmute(sym);
                let mut guid = GUID::zeroed();
                if func(&mut guid) == 0 {
                    if guid == OVERLAY_QUIET {
                        return Some(PowerMode::Quiet);
                    }
                    if guid == OVERLAY_PERFORMANCE {
                        return Some(PowerMode::Performance);
                    }
                    if guid == OVERLAY_BALANCED {
                        return Some(PowerMode::Balanced);
                    }
                }
            }
        }
        Some(PowerMode::Balanced)
    }

    pub fn set_power_mode(mode: PowerMode) -> Result<(), String> {
        let overlay = match mode {
            PowerMode::Quiet => OVERLAY_QUIET,
            PowerMode::Balanced => OVERLAY_BALANCED,
            PowerMode::Performance => OVERLAY_PERFORMANCE,
        };

        // Ensure Balanced scheme is active first when using Windows 11 Power Overlay Modes,
        // otherwise High Performance overrides the overlay slider.
        let _ = unsafe { PowerSetActiveScheme(None, Some(&SCHEME_BALANCED)) };

        let overlay_ok = unsafe {
            if let Ok(module) = LoadLibraryW(w!("powrprof.dll"))
                && let Some(sym) =
                    GetProcAddress(module, PCSTR(c"PowerSetActiveOverlayScheme".as_ptr().cast()))
            {
                let func: SetOverlayFn = std::mem::transmute(sym);
                func(&overlay) == 0
            } else {
                false
            }
        };

        if overlay_ok {
            return Ok(());
        }

        // Fallback to classic Windows power schemes (e.g. systems without overlay support).
        let scheme = match mode {
            PowerMode::Quiet => SCHEME_POWER_SAVER,
            PowerMode::Balanced => SCHEME_BALANCED,
            PowerMode::Performance => SCHEME_HIGH_PERF,
        };
        unsafe { PowerSetActiveScheme(None, Some(&scheme)) }
            .ok()
            .map_err(|e| format!("failed to set power scheme: {e}"))
    }

    fn connect_wmi() -> Option<IWbemServices> {
        const RPC_C_AUTHN_WINNT: u32 = 10;
        const RPC_C_AUTHZ_NONE: u32 = 0;
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let locator: IWbemLocator =
                CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER).ok()?;
            let services = locator
                .ConnectServer(
                    &BSTR::from("ROOT\\WMI"),
                    &BSTR::new(),
                    &BSTR::new(),
                    &BSTR::new(),
                    0,
                    &BSTR::new(),
                    None,
                )
                .ok()?;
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
            Some(services)
        }
    }

    pub fn get_brightness() -> Option<u8> {
        let services = connect_wmi()?;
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
        if unsafe { enumerator.Next(1_500, &mut objs, &mut returned) }.is_err() || returned == 0 {
            return None;
        }
        let obj = objs[0].as_ref()?;
        let mut val = VARIANT::default();
        unsafe {
            obj.Get(w!("CurrentBrightness"), 0, &mut val, None, None).ok()?;
            let inner = &val.Anonymous.Anonymous;
            let n = match inner.vt {
                VT_UI1 => i32::from(inner.Anonymous.bVal),
                VT_I2 => i32::from(inner.Anonymous.iVal),
                VT_UI2 => i32::from(inner.Anonymous.uiVal),
                VT_I4 => inner.Anonymous.lVal,
                VT_UI4 => inner.Anonymous.ulVal as i32,
                _ => i32::try_from(&val).ok()?,
            };
            Some(n.clamp(0, 100) as u8)
        }
    }

    pub fn set_brightness(level: u8) -> Result<(), String> {
        let level = level.clamp(0, 100);
        let services = connect_wmi().ok_or("WMI unavailable")?;
        unsafe {
            let mut class_obj: Option<IWbemClassObject> = None;
            services
                .GetObject(
                    &BSTR::from("WmiMonitorBrightnessMethods"),
                    Default::default(),
                    None,
                    Some(&mut class_obj),
                    None,
                )
                .map_err(|e| e.message())?;
            let class_obj = class_obj.ok_or("WmiMonitorBrightnessMethods unavailable")?;

            let mut in_params_def: Option<IWbemClassObject> = None;
            class_obj
                .GetMethod(w!("WmiSetBrightness"), 0, &mut in_params_def, std::ptr::null_mut())
                .map_err(|e| e.message())?;
            let in_params = in_params_def
                .ok_or("WmiSetBrightness signature missing")?
                .SpawnInstance(0)
                .map_err(|e| e.message())?;

            // WMI COM Automation expects VT_I4 (i32) for CIM_UINT32 `Timeout`
            // and VT_UI1 (u8) for CIM_UINT8 `Brightness`; passing VT_UI4 fails
            // with WBEM_E_TYPE_MISMATCH (0x80041005).
            let v_timeout = VARIANT::from(0i32);
            let v_level = VARIANT::from(level);
            in_params
                .Put(w!("Timeout"), 0, &v_timeout, 0)
                .map_err(|e| e.message())?;
            in_params
                .Put(w!("Brightness"), 0, &v_level, 0)
                .map_err(|e| e.message())?;

            let enumerator = services
                .ExecQuery(
                    &BSTR::from("WQL"),
                    &BSTR::from("SELECT * FROM WmiMonitorBrightnessMethods"),
                    WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                    None,
                )
                .map_err(|e| e.message())?;

            let mut objs: [Option<IWbemClassObject>; 1] = [None];
            let mut returned = 0u32;
            if enumerator.Next(1_500, &mut objs, &mut returned).is_err() || returned == 0 {
                return Err("no internal display panel found".into());
            }
            let inst = objs[0].as_ref().ok_or("empty brightness instance")?;
            let mut path_var = VARIANT::default();
            inst.Get(w!("__RELPATH"), 0, &mut path_var, None, None)
                .map_err(|e| e.message())?;
            let rel_path = BSTR::try_from(&path_var).map_err(|e| e.message())?;

            services
                .ExecMethod(
                    &rel_path,
                    &BSTR::from("WmiSetBrightness"),
                    Default::default(),
                    None,
                    &in_params,
                    None,
                    None,
                )
                .map_err(|e| e.message())?;
            Ok(())
        }
    }

    fn read_battery() -> (Option<u8>, bool) {
        let mut status = SYSTEM_POWER_STATUS::default();
        if unsafe { GetSystemPowerStatus(&mut status) }.is_err()
            || (status.BatteryFlag & 128) != 0
            || status.BatteryLifePercent == 255
        {
            return (None, false);
        }
        let plugged = status.ACLineStatus == 1 || (status.BatteryFlag & 8) != 0;
        (Some(status.BatteryLifePercent.min(100)), plugged)
    }

    pub fn sample_system_state() -> ControlCenterState {
        let ((wifi_available, wifi_on), (bluetooth_available, bluetooth_on)) = read_radios();
        let vol = volume::system();
        let (battery_percent, battery_plugged) = read_battery();
        ControlCenterState {
            wifi_available,
            wifi_on,
            bluetooth_available,
            bluetooth_on,
            keep_awake: false,
            power_mode: get_power_mode(),
            brightness: get_brightness(),
            volume: vol.map_or(0.5, |v| v.level),
            muted: vol.is_some_and(|v| v.muted),
            battery_percent,
            battery_plugged,
        }
    }
}

#[cfg(not(windows))]
mod os {
    use super::{ControlCenterState, PowerMode};
    pub fn set_radio(_kind: &str, _on: bool) -> Result<(), String> {
        Ok(())
    }
    pub fn set_power_mode(_mode: PowerMode) -> Result<(), String> {
        Ok(())
    }
    pub fn set_brightness(_level: u8) -> Result<(), String> {
        Ok(())
    }
    pub fn sample_system_state() -> ControlCenterState {
        ControlCenterState::default()
    }
}

fn sample_system_state() -> ControlCenterState {
    os::sample_system_state()
}

fn watch_loop(ctx: Arc<Ctx>) {
    loop {
        std::thread::sleep(Duration::from_secs(2));
        if ctx.watching.load(Ordering::Relaxed) {
            ctx.refresh();
        }
    }
}

#[derive(Default)]
pub struct ControlCenterProvider {
    ctx: Mutex<Option<Arc<Ctx>>>,
}

impl Provider for ControlCenterProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let awake_tx = spawn_awake_thread();
        let ctx = Arc::new(Ctx {
            hub,
            state: Mutex::default(),
            watching: AtomicBool::new(false),
            keep_awake: AtomicBool::new(false),
            awake_tx: Mutex::new(Some(awake_tx)),
        });
        *self.ctx.lock().unwrap() = Some(ctx.clone());
        std::thread::spawn(move || {
            ctx.refresh();
            watch_loop(ctx);
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = self
            .ctx
            .lock()
            .unwrap()
            .clone()
            .ok_or("control-center not started")?;
        match action {
            "watch" => {
                let on = payload.as_bool().unwrap_or(false);
                ctx.watching.store(on, Ordering::Relaxed);
                if on {
                    ctx.refresh();
                }
            }
            "setWifi" => {
                let on = payload.as_bool().ok_or("missing boolean")?;
                os::set_radio("wifi", on)?;
                ctx.refresh();
            }
            "setBluetooth" => {
                let on = payload.as_bool().ok_or("missing boolean")?;
                os::set_radio("bluetooth", on)?;
                ctx.refresh();
            }
            "setKeepAwake" => {
                let on = payload.as_bool().ok_or("missing boolean")?;
                ctx.set_keep_awake(on);
            }
            "setPowerMode" => {
                let mode = payload
                    .as_str()
                    .and_then(PowerMode::parse)
                    .ok_or("invalid power mode")?;
                os::set_power_mode(mode)?;
                let mut cur = ctx.state.lock().unwrap().clone();
                cur.power_mode = Some(mode);
                ctx.publish(cur);
            }
            "setBrightness" => {
                let level = payload
                    .as_u64()
                    .ok_or("missing brightness level")?
                    .min(100) as u8;
                os::set_brightness(level)?;
                let mut cur = ctx.state.lock().unwrap().clone();
                cur.brightness = Some(level);
                ctx.publish(cur);
            }
            "setVolume" => {
                let mut vol_payload = serde_json::Map::new();
                vol_payload.insert("target".into(), Value::String("system".into()));
                if let Some(level) = payload["level"].as_f64() {
                    vol_payload.insert("level".into(), Value::from(level.clamp(0.0, 1.0)));
                }
                if let Some(muted) = payload["muted"].as_bool() {
                    vol_payload.insert("muted".into(), Value::Bool(muted));
                }
                crate::providers::music::volume::set(&Value::Object(vol_payload))
                    .map_err(|e| e.to_string())?;
                let mut cur = ctx.state.lock().unwrap().clone();
                if let Some(level) = payload["level"].as_f64() {
                    cur.volume = level.clamp(0.0, 1.0) as f32;
                }
                if let Some(muted) = payload["muted"].as_bool() {
                    cur.muted = muted;
                }
                ctx.publish(cur);
            }
            "openSettings" => {
                let target = match payload.as_str().unwrap_or_default() {
                    "wifi" => "ms-settings:network-wifi",
                    "bluetooth" => "ms-settings:bluetooth",
                    "power" => "ms-settings:powersleep",
                    "sound" => "ms-settings:sound",
                    "display" => "ms-settings:display",
                    other => return Err(format!("unknown settings target '{other}'")),
                };
                crate::settings::open_url(target);
            }
            _ => return Err(format!("{ID}: unknown action '{action}'")),
        }
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_power_modes_cleanly() {
        assert_eq!(PowerMode::parse("quiet"), Some(PowerMode::Quiet));
        assert_eq!(PowerMode::parse("Balanced"), Some(PowerMode::Balanced));
        assert_eq!(PowerMode::parse("PERFORMANCE"), Some(PowerMode::Performance));
        assert_eq!(PowerMode::parse("invalid"), None);
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "touches live laptop WmiMonitorBrightnessMethods hardware"]
    fn live_wmi_brightness_roundtrip() {
        let cur = os::get_brightness().expect("internal backlight panel expected");
        os::set_brightness(cur).expect("WmiSetBrightness should succeed");
    }
}
