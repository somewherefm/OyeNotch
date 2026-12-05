//! Adaptive Weather provider (`weather`) powered by keyless Open-Meteo APIs.
//!
//! - Privacy-first: never runs forced GPS or IP geolocation; uses only the
//!   user-selected city / coordinates saved in `weather.location`.
//! - Calm 20-minute polling cadence over existing `ureq = "3"` with local disk
//!   caching (`weather-cache.json`) so startup & offline display the last reading
//!   immediately with an explicit timestamp.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::Manager;
use url::Url;

use super::{Provider, now_ms};
use crate::hub::Hub;
use crate::settings::Settings;

pub const ID: &str = "weather";
const LOCATION_KEY: &str = "weather.location";
const CACHE_FILE: &str = "weather-cache.json";
const POLL_INTERVAL: Duration = Duration::from_secs(20 * 60);
const MANUAL_REFRESH_MIN_GAP: Duration = Duration::from_secs(30);
const HTTP_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherLocation {
    pub name: String,
    #[serde(default)]
    pub country: Option<String>,
    #[serde(default)]
    pub admin1: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentWeather {
    pub temp_c: f64,
    pub feels_like_c: f64,
    pub humidity: u32,
    pub wind_kph: f64,
    pub code: u32,
    pub is_day: bool,
    pub scene: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HourlyPoint {
    pub time: String,
    pub temp_c: f64,
    pub code: u32,
    pub is_day: bool,
    pub precip_prob: u32,
    pub scene: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPoint {
    pub date: String,
    pub min_c: f64,
    pub max_c: f64,
    pub code: u32,
    pub precip_prob: u32,
    pub scene: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForecastData {
    pub location: WeatherLocation,
    pub current: CurrentWeather,
    pub hourly: Vec<HourlyPoint>,
    pub daily: Vec<DailyPoint>,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct WeatherState {
    location: Option<WeatherLocation>,
    current: Option<CurrentWeather>,
    hourly: Vec<HourlyPoint>,
    daily: Vec<DailyPoint>,
    updated_at: Option<u64>,
    stale: bool,
    fetching: bool,
    error: Option<String>,
}

#[derive(Default)]
struct InnerState {
    cached: Option<ForecastData>,
    loaded: bool,
    fetching: bool,
    stale: bool,
    error: Option<String>,
    wake_requested: bool,
    last_manual_refresh: Option<Instant>,
}

/// Maps an Open-Meteo WMO weather interpretation code + day/night flag into a
/// semantic Rosé Pine scene identifier.
pub fn wmo_to_scene(code: u32, is_day: bool) -> &'static str {
    match code {
        0 => {
            if is_day {
                "clear-day"
            } else {
                "clear-night"
            }
        }
        1 | 2 => {
            if is_day {
                "partly-cloudy"
            } else {
                "clear-night"
            }
        }
        3 => "cloudy",
        45 | 48 => "fog",
        51..=67 | 80..=82 => "rain",
        71..=77 | 85 | 86 => "snow",
        95 | 96 | 99 => "storm",
        _ => "cloudy",
    }
}

fn http_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_global(Some(HTTP_TIMEOUT))
        .build()
        .into()
}

fn cache_path(hub: &Hub) -> PathBuf {
    hub.app()
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir())
        .join(CACHE_FILE)
}

fn load_cache(path: &Path) -> Option<ForecastData> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str::<ForecastData>(&raw).ok()
}

fn save_cache(path: &Path, data: &ForecastData) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(data) {
        let _ = fs::write(path, json);
    }
}

fn configured_location(hub: &Hub) -> Option<WeatherLocation> {
    let raw = hub.app().state::<Settings>().get(LOCATION_KEY)?;
    let loc: WeatherLocation = serde_json::from_value(raw).ok()?;
    (loc.latitude.is_finite()
        && loc.longitude.is_finite()
        && (-90.0..=90.0).contains(&loc.latitude)
        && (-180.0..=180.0).contains(&loc.longitude)
        && !loc.name.trim().is_empty())
    .then_some(loc)
}

/// Queries Open-Meteo's keyless geocoding API for user-typed city names.
fn search_cities(query: &str) -> Result<Vec<WeatherLocation>, String> {
    let q = query.trim();
    if q.chars().count() < 2 {
        return Ok(vec![]);
    }
    let url = Url::parse_with_params(
        "https://geocoding-api.open-meteo.com/v1/search",
        &[
            ("name", q),
            ("count", "6"),
            ("language", "en"),
            ("format", "json"),
        ],
    )
    .map_err(|e| e.to_string())?;

    let mut res = http_agent()
        .get(url.as_str())
        .call()
        .map_err(|e| format!("Network error: {e}"))?;
    if res.status().as_u16() != 200 {
        return Err(format!("Geocoding HTTP {}", res.status().as_u16()));
    }
    let body = res
        .body_mut()
        .read_to_string()
        .map_err(|e| format!("Read error: {e}"))?;
    let v: Value = serde_json::from_str(&body).map_err(|e| format!("JSON error: {e}"))?;
    let results = v["results"].as_array().cloned().unwrap_or_default();
    let mut out = Vec::new();
    for r in results {
        let (Some(name), Some(lat), Some(lon)) = (
            r["name"].as_str(),
            r["latitude"].as_f64(),
            r["longitude"].as_f64(),
        ) else {
            continue;
        };
        out.push(WeatherLocation {
            name: name.to_string(),
            country: r["country"].as_str().map(String::from),
            admin1: r["admin1"].as_str().map(String::from),
            latitude: lat,
            longitude: lon,
        });
    }
    Ok(out)
}

fn fetch_forecast(loc: &WeatherLocation) -> Result<ForecastData, String> {
    let lat = format!("{:.4}", loc.latitude);
    let lon = format!("{:.4}", loc.longitude);
    let url = Url::parse_with_params(
        "https://api.open-meteo.com/v1/forecast",
        &[
            ("latitude", lat.as_str()),
            ("longitude", lon.as_str()),
            (
                "current",
                "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
            ),
            (
                "hourly",
                "temperature_2m,weather_code,precipitation_probability,is_day",
            ),
            (
                "daily",
                "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
            ),
            ("timezone", "auto"),
            ("forecast_days", "5"),
        ],
    )
    .map_err(|e| e.to_string())?;

    let mut res = http_agent()
        .get(url.as_str())
        .call()
        .map_err(|e| format!("Offline: {e}"))?;
    if res.status().as_u16() != 200 {
        return Err(format!("Open-Meteo HTTP {}", res.status().as_u16()));
    }
    let body = res
        .body_mut()
        .read_to_string()
        .map_err(|e| format!("Read error: {e}"))?;
    let v: Value = serde_json::from_str(&body).map_err(|e| format!("JSON error: {e}"))?;
    parse_forecast_json(&v, loc, now_ms()).ok_or_else(|| "Incomplete weather data".into())
}

/// Parses an Open-Meteo `/v1/forecast` JSON response into current, next-6h hourly, and 5-day daily slices.
pub fn parse_forecast_json(
    v: &Value,
    loc: &WeatherLocation,
    updated_at: u64,
) -> Option<ForecastData> {
    let cur = &v["current"];
    let temp_c = cur["temperature_2m"].as_f64()?;
    let feels_like_c = cur["apparent_temperature"].as_f64().unwrap_or(temp_c);
    let humidity = cur["relative_humidity_2m"].as_u64().unwrap_or(0).min(100) as u32;
    let wind_kph = cur["wind_speed_10m"].as_f64().unwrap_or(0.0).max(0.0);
    let code = cur["weather_code"].as_u64().unwrap_or(0) as u32;
    let is_day = cur["is_day"].as_u64().unwrap_or(1) != 0;
    let current_time = cur["time"].as_str().unwrap_or("");

    let current = CurrentWeather {
        temp_c,
        feels_like_c,
        humidity,
        wind_kph,
        code,
        is_day,
        scene: wmo_to_scene(code, is_day).to_string(),
    };

    // Hourly: pick the next 6 upcoming hours strictly at/after `current.time`.
    let mut hourly = Vec::new();
    let h_times = v["hourly"]["time"].as_array();
    let h_temps = v["hourly"]["temperature_2m"].as_array();
    let h_codes = v["hourly"]["weather_code"].as_array();
    let h_probs = v["hourly"]["precipitation_probability"].as_array();
    let h_days = v["hourly"]["is_day"].as_array();
    if let (Some(times), Some(temps), Some(codes)) = (h_times, h_temps, h_codes) {
        for (i, time_val) in times.iter().enumerate() {
            let Some(t_str) = time_val.as_str() else {
                continue;
            };
            if !current_time.is_empty() && t_str < current_time {
                continue;
            }
            let Some(temp) = temps.get(i).and_then(Value::as_f64) else {
                continue;
            };
            let h_code = codes.get(i).and_then(Value::as_u64).unwrap_or(0) as u32;
            let prob = h_probs
                .and_then(|a| a.get(i))
                .and_then(Value::as_u64)
                .unwrap_or(0)
                .min(100) as u32;
            let h_day = h_days
                .and_then(|a| a.get(i))
                .and_then(Value::as_u64)
                .unwrap_or(1)
                != 0;
            hourly.push(HourlyPoint {
                time: t_str.to_string(),
                temp_c: temp,
                code: h_code,
                is_day: h_day,
                precip_prob: prob,
                scene: wmo_to_scene(h_code, h_day).to_string(),
            });
            if hourly.len() >= 6 {
                break;
            }
        }
    }

    // Daily: up to 5 days.
    let mut daily = Vec::new();
    let d_dates = v["daily"]["time"].as_array();
    let d_max = v["daily"]["temperature_2m_max"].as_array();
    let d_min = v["daily"]["temperature_2m_min"].as_array();
    let d_codes = v["daily"]["weather_code"].as_array();
    let d_probs = v["daily"]["precipitation_probability_max"].as_array();
    if let (Some(dates), Some(maxs), Some(mins), Some(codes)) = (d_dates, d_max, d_min, d_codes) {
        for (i, date_val) in dates.iter().enumerate().take(5) {
            let (Some(date), Some(max_c), Some(min_c)) = (
                date_val.as_str(),
                maxs.get(i).and_then(Value::as_f64),
                mins.get(i).and_then(Value::as_f64),
            ) else {
                continue;
            };
            let d_code = codes.get(i).and_then(Value::as_u64).unwrap_or(0) as u32;
            let prob = d_probs
                .and_then(|a| a.get(i))
                .and_then(Value::as_u64)
                .unwrap_or(0)
                .min(100) as u32;
            daily.push(DailyPoint {
                date: date.to_string(),
                min_c,
                max_c,
                code: d_code,
                precip_prob: prob,
                scene: wmo_to_scene(d_code, true).to_string(),
            });
        }
    }

    Some(ForecastData {
        location: loc.clone(),
        current,
        hourly,
        daily,
        updated_at,
    })
}

#[derive(Default)]
pub struct WeatherProvider {
    hub: OnceLock<Arc<Hub>>,
    inner: Mutex<InnerState>,
    wake: Condvar,
}

impl WeatherProvider {
    fn ensure_loaded(&self, hub: &Hub) {
        let path = cache_path(hub);
        let mut st = self.inner.lock().unwrap();
        if st.loaded {
            return;
        }
        st.loaded = true;
        if let Some(c) = load_cache(&path) {
            st.stale = true;
            st.cached = Some(c);
        }
    }

    fn publish(&self, hub: &Hub) {
        let loc = configured_location(hub);
        let st = self.inner.lock().unwrap();
        let matching_cache = st.cached.as_ref().filter(|c| {
            loc.as_ref().is_some_and(|l| {
                (c.location.latitude - l.latitude).abs() < 0.01
                    && (c.location.longitude - l.longitude).abs() < 0.01
            })
        });
        let state = match matching_cache {
            Some(c) => WeatherState {
                location: loc,
                current: Some(c.current.clone()),
                hourly: c.hourly.clone(),
                daily: c.daily.clone(),
                updated_at: Some(c.updated_at),
                stale: st.stale,
                fetching: st.fetching,
                error: st.error.clone(),
            },
            None => WeatherState {
                location: loc,
                current: None,
                hourly: vec![],
                daily: vec![],
                updated_at: None,
                stale: false,
                fetching: st.fetching,
                error: st.error.clone(),
            },
        };
        drop(st);
        hub.publish(ID, &state);
    }

    fn poll_once(&self, hub: &Hub) {
        self.ensure_loaded(hub);
        let Some(loc) = configured_location(hub) else {
            self.publish(hub);
            return;
        };
        {
            let mut st = self.inner.lock().unwrap();
            st.fetching = true;
            st.error = None;
        }
        self.publish(hub);

        let path = cache_path(hub);
        match fetch_forecast(&loc) {
            Ok(data) => {
                save_cache(&path, &data);
                let mut st = self.inner.lock().unwrap();
                st.cached = Some(data);
                st.stale = false;
                st.fetching = false;
                st.error = None;
            }
            Err(err) => {
                let mut st = self.inner.lock().unwrap();
                st.stale = st.cached.is_some();
                st.fetching = false;
                st.error = Some(err);
            }
        }
        self.publish(hub);
    }

    fn wake_poller(&self) {
        {
            let mut st = self.inner.lock().unwrap();
            st.wake_requested = true;
        }
        self.wake.notify_one();
    }
}

impl Provider for WeatherProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let _ = self.hub.set(hub.clone());
        std::thread::spawn(move || {
            loop {
                self.poll_once(&hub);
                let st = self.inner.lock().unwrap();
                let (mut guard, _) = self
                    .wake
                    .wait_timeout_while(st, POLL_INTERVAL, |s| !s.wake_requested)
                    .unwrap();
                guard.wake_requested = false;
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let hub = self.hub.get().ok_or("weather: not started")?;
        match action {
            "searchCity" => {
                let query = payload
                    .as_str()
                    .or_else(|| payload["query"].as_str())
                    .unwrap_or_default();
                let results = search_cities(query)?;
                Ok(json!({ "results": results }))
            }
            "setLocation" => {
                if payload.is_null() {
                    crate::settings::set(hub.app(), LOCATION_KEY, Value::Null);
                    self.publish(hub);
                    return Ok(Value::Null);
                }
                let loc: WeatherLocation = serde_json::from_value(payload)
                    .map_err(|e| format!("Invalid location: {e}"))?;
                if !loc.latitude.is_finite()
                    || !loc.longitude.is_finite()
                    || !(-90.0..=90.0).contains(&loc.latitude)
                    || !(-180.0..=180.0).contains(&loc.longitude)
                {
                    return Err("Coordinates out of range".into());
                }
                crate::settings::set(
                    hub.app(),
                    LOCATION_KEY,
                    serde_json::to_value(&loc).unwrap_or(Value::Null),
                );
                self.wake_poller();
                Ok(Value::Null)
            }
            "refresh" => {
                let ok = {
                    let mut st = self.inner.lock().unwrap();
                    let allowed = st
                        .last_manual_refresh
                        .is_none_or(|at| at.elapsed() >= MANUAL_REFRESH_MIN_GAP);
                    if allowed {
                        st.last_manual_refresh = Some(Instant::now());
                        st.wake_requested = true;
                    }
                    allowed
                };
                if ok {
                    self.wake.notify_one();
                }
                Ok(Value::Null)
            }
            _ => Err(format!("weather: unsupported action '{action}'")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_wmo_codes_and_day_night_to_scenes() {
        assert_eq!(wmo_to_scene(0, true), "clear-day");
        assert_eq!(wmo_to_scene(0, false), "clear-night");
        assert_eq!(wmo_to_scene(2, true), "partly-cloudy");
        assert_eq!(wmo_to_scene(2, false), "clear-night");
        assert_eq!(wmo_to_scene(3, true), "cloudy");
        assert_eq!(wmo_to_scene(45, true), "fog");
        assert_eq!(wmo_to_scene(63, true), "rain");
        assert_eq!(wmo_to_scene(73, false), "snow");
        assert_eq!(wmo_to_scene(95, true), "storm");
    }

    #[test]
    fn parses_open_meteo_forecast_and_hourly_daily_slices() {
        let loc = WeatherLocation {
            name: "Kuala Lumpur".into(),
            country: Some("Malaysia".into()),
            admin1: None,
            latitude: 3.139,
            longitude: 101.6869,
        };
        let raw = json!({
            "current": {
                "time": "2026-12-05T17:00",
                "temperature_2m": 31.4,
                "apparent_temperature": 35.2,
                "relative_humidity_2m": 74,
                "wind_speed_10m": 11.5,
                "weather_code": 61,
                "is_day": 1
            },
            "hourly": {
                "time": ["2026-12-05T16:00", "2026-12-05T17:00", "2026-12-05T18:00", "2026-12-05T19:00"],
                "temperature_2m": [32.0, 31.4, 29.8, 28.5],
                "weather_code": [2, 61, 80, 0],
                "precipitation_probability": [20, 65, 80, 10],
                "is_day": [1, 1, 1, 0]
            },
            "daily": {
                "time": ["2026-12-05", "2026-12-06"],
                "temperature_2m_max": [33.0, 32.5],
                "temperature_2m_min": [25.0, 24.5],
                "weather_code": [61, 95],
                "precipitation_probability_max": [80, 90]
            }
        });

        let parsed = parse_forecast_json(&raw, &loc, 1_765_000_000_000).unwrap();
        assert_eq!(parsed.current.scene, "rain");
        assert_eq!(parsed.current.humidity, 74);
        // Skips 16:00 because current.time is 17:00.
        assert_eq!(parsed.hourly.len(), 3);
        assert_eq!(parsed.hourly[0].time, "2026-12-05T17:00");
        assert_eq!(parsed.hourly[2].scene, "clear-night");
        assert_eq!(parsed.daily.len(), 2);
        assert_eq!(parsed.daily[1].scene, "storm");
    }

    #[test]
    fn persists_and_reloads_weather_cache() {
        let dir = std::env::temp_dir().join(format!("myisland_weather_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let path = dir.join("weather-cache.json");
        let sample = ForecastData {
            location: WeatherLocation {
                name: "Tokyo".into(),
                country: Some("Japan".into()),
                admin1: None,
                latitude: 35.6762,
                longitude: 139.6503,
            },
            current: CurrentWeather {
                temp_c: 12.0,
                feels_like_c: 10.5,
                humidity: 55,
                wind_kph: 9.0,
                code: 0,
                is_day: false,
                scene: "clear-night".into(),
            },
            hourly: vec![],
            daily: vec![],
            updated_at: 1_765_000_000_000,
        };

        save_cache(&path, &sample);
        let reloaded = load_cache(&path).unwrap();
        assert_eq!(reloaded, sample);
        let _ = fs::remove_dir_all(&dir);
    }
}
