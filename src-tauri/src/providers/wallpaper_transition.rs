//! Short-lived native Win32 desktop wallpaper transition overlay.
//!
//! Renders a silky 60 FPS GPU-composited transition (`circle` expanding from
//! OyeNotch at top-center, `fade`, or `slide` left-to-right) strictly behind
//! normal windows (`HWND_BOTTOM`), commits `IDesktopWallpaper::SetWallpaper`
//! once the overlay reaches 100% coverage so Explorer updates invisibly with
//! zero flicker, then destroys all HWNDs and GDI resources immediately
//! (0% CPU and 0 MB RAM at rest, zero extra crates).

use std::sync::atomic::{AtomicU64, Ordering};

/// Supported wallpaper transition styles (`wallpaper.transition` setting).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WallpaperTransition {
    None,
    Circle,
    Fade,
    Slide,
}

impl WallpaperTransition {
    pub fn from_setting(raw: Option<&str>) -> Self {
        match raw.map(str::trim).map(str::to_ascii_lowercase).as_deref() {
            Some("none" | "off") => Self::None,
            Some("fade") => Self::Fade,
            Some("slide") => Self::Slide,
            Some("circle") | None => Self::Circle,
            _ => Self::Circle,
        }
    }
}

/// Hold duration (ms) after `IDesktopWallpaper::SetWallpaper` is invoked so
/// Windows 11 Explorer finishes transcoding and its native desktop cross-fade
/// invisibly underneath the opaque overlay (prevents old-wallpaper flash-back).
/// Rapid wallpaper clicks still cancel immediately via `TRANSITION_GEN`.
pub const SETTLE_MS: u64 = 900;

/// Monotonic counter so clicking a new wallpaper immediately cancels any
/// in-flight transition without overlapping windows.
static TRANSITION_GEN: AtomicU64 = AtomicU64::new(0);

/// Cancels any active transition and returns a fresh generation token.
pub fn next_generation() -> u64 {
    TRANSITION_GEN.fetch_add(1, Ordering::SeqCst) + 1
}

/// Smooth cubic ease-out curve for crisp, springy reveal timing.
pub fn ease_out_cubic(t: f64) -> f64 {
    let clamped = t.clamp(0.0, 1.0);
    1.0 - (1.0 - clamped).powi(3)
}

/// Computes an aspect-preserving center-cropped source rectangle `(sx, sy, sw, sh)`
/// matching Windows' default Fill wallpaper scaling.
pub fn cover_crop_rect(src_w: i32, src_h: i32, dst_w: i32, dst_h: i32) -> (i32, i32, i32, i32) {
    if src_w <= 0 || src_h <= 0 || dst_w <= 0 || dst_h <= 0 {
        return (0, 0, src_w.max(1), src_h.max(1));
    }
    let src_ratio = src_w as f64 / src_h as f64;
    let dst_ratio = dst_w as f64 / dst_h as f64;

    if src_ratio > dst_ratio {
        // Source is wider than monitor: crop left & right evenly.
        let crop_w = ((src_h as f64 * dst_ratio).round() as i32).clamp(1, src_w);
        let sx = (src_w - crop_w) / 2;
        (sx, 0, crop_w, src_h)
    } else {
        // Source is taller than monitor: crop top & bottom evenly.
        let crop_h = ((src_w as f64 / dst_ratio).round() as i32).clamp(1, src_h);
        let sy = (src_h - crop_h) / 2;
        (0, sy, src_w, crop_h)
    }
}

/// Minimum circle radius centered at top-center `(width / 2, 0)` needed to
/// cover both bottom corners of a `width x height` monitor cleanly.
pub fn circle_max_radius(width: i32, height: i32) -> f64 {
    let half_w = width.max(1) as f64 * 0.5;
    let h = height.max(1) as f64;
    half_w.hypot(h) + 24.0
}

#[cfg(windows)]
pub fn run_transition_and_apply(
    path: String,
    monitor_id: Option<String>,
    mode: WallpaperTransition,
    generation: u64,
    apply_fn: impl Fn(&str, Option<&str>) -> Result<(), String>,
) {
    if mode == WallpaperTransition::None {
        let _ = apply_fn(&path, monitor_id.as_deref());
        return;
    }

    let ok =
        unsafe { play_windows_overlay(&path, monitor_id.as_deref(), mode, generation, &apply_fn) };
    if !ok && TRANSITION_GEN.load(Ordering::SeqCst) == generation {
        let _ = apply_fn(&path, monitor_id.as_deref());
    }
}

#[cfg(not(windows))]
pub fn run_transition_and_apply(
    path: String,
    monitor_id: Option<String>,
    _mode: WallpaperTransition,
    _generation: u64,
    apply_fn: impl Fn(&str, Option<&str>) -> Result<(), String>,
) {
    let _ = apply_fn(&path, monitor_id.as_deref());
}

#[cfg(windows)]
mod win_impl {
    use std::mem::size_of;
    use std::sync::Once;
    use std::sync::atomic::Ordering;
    use std::time::{Duration, Instant};

    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, SIZE, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        BITMAP, BeginPaint, BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreateEllipticRgn,
        CreateRectRgn, DeleteDC, DeleteObject, EndPaint, GetDC, GetObjectW, HALFTONE, HBITMAP,
        HDC, InvalidateRect, PAINTSTRUCT, ReleaseDC, SRCCOPY, SelectObject, SetBrushOrgEx,
        SetStretchBltMode, SetWindowRgn, StretchBlt, UpdateWindow,
    };
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
        CoUninitialize,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::Shell::{
        DesktopWallpaper, IDesktopWallpaper, IShellItemImageFactory, SHCreateItemFromParsingName,
        SIIGBF_BIGGERSIZEOK, SIIGBF_RESIZETOFIT,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GWLP_USERDATA,
        GetWindowLongPtrW, HWND_BOTTOM, LWA_ALPHA, MSG, PM_REMOVE, PeekMessageW, RegisterClassW,
        SWP_NOACTIVATE, SWP_SHOWWINDOW, SetLayeredWindowAttributes, SetWindowLongPtrW,
        SetWindowPos, TranslateMessage, WM_ERASEBKGND, WM_PAINT, WNDCLASSW, WS_EX_LAYERED,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_POPUP,
    };
    use windows::core::{HSTRING, PCWSTR, w};

    use super::{
        SETTLE_MS, TRANSITION_GEN, WallpaperTransition, circle_max_radius, cover_crop_rect,
        ease_out_cubic,
    };

    const DURATION_MS: u64 = 500;
    const FRAME_MS: u64 = 16;

    struct SurfaceState {
        mem_dc: HDC,
        width: i32,
        height: i32,
        offset_x: i32,
    }

    struct OverlayWindow {
        hwnd: HWND,
        rect: RECT,
        mem_dc: HDC,
        bitmap: HBITMAP,
        state: Box<SurfaceState>,
    }

    impl Drop for OverlayWindow {
        fn drop(&mut self) {
            unsafe {
                let _ = SetWindowLongPtrW(self.hwnd, GWLP_USERDATA, 0);
                let _ = DestroyWindow(self.hwnd);
                let _ = DeleteDC(self.mem_dc);
                let _ = DeleteObject(self.bitmap.into());
            }
        }
    }

    static REGISTER_CLASS: Once = Once::new();

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_ERASEBKGND => LRESULT(1),
            WM_PAINT => unsafe {
                let mut ps = PAINTSTRUCT::default();
                let hdc = BeginPaint(hwnd, &mut ps);
                let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const SurfaceState;
                if !ptr.is_null() {
                    let s = &*ptr;
                    let _ = BitBlt(
                        hdc,
                        s.offset_x,
                        0,
                        s.width,
                        s.height,
                        Some(s.mem_dc),
                        0,
                        0,
                        SRCCOPY,
                    );
                }
                let _ = EndPaint(hwnd, &ps);
                LRESULT(0)
            },
            _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
        }
    }

    fn ensure_class_registered() {
        REGISTER_CLASS.call_once(|| unsafe {
            let instance = GetModuleHandleW(None).unwrap_or_default();
            let wc = WNDCLASSW {
                lpfnWndProc: Some(wnd_proc),
                hInstance: instance.into(),
                lpszClassName: w!("OyeNotchWallpaperTransition"),
                ..Default::default()
            };
            RegisterClassW(&wc);
        });
    }

    unsafe fn target_monitor_rects(target_id: Option<&str>) -> Vec<RECT> {
        let mut rects = Vec::new();
        let Ok(desktop): Result<IDesktopWallpaper, _> =
            (unsafe { CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL) })
        else {
            return rects;
        };
        let Ok(count) = (unsafe { desktop.GetMonitorDevicePathCount() }) else {
            return rects;
        };
        for i in 0..count {
            let Ok(pwstr) = (unsafe { desktop.GetMonitorDevicePathAt(i) }) else {
                continue;
            };
            let id = unsafe { pwstr.to_string().unwrap_or_default() };
            let rect = unsafe { desktop.GetMonitorRECT(PCWSTR(pwstr.0)).ok() };
            unsafe { CoTaskMemFree(Some(pwstr.0 as _)) };

            let Some(r) = rect else {
                continue;
            };
            if r.right - r.left <= 0 || r.bottom - r.top <= 0 || id.is_empty() {
                continue;
            }
            if target_id.is_none_or(|t| id.eq_ignore_ascii_case(t)) {
                rects.push(r);
            }
        }
        rects
    }

    unsafe fn load_image_bitmap(path: &str, max_dim: i32) -> Option<(HBITMAP, i32, i32)> {
        let factory: IShellItemImageFactory =
            unsafe { SHCreateItemFromParsingName(&HSTRING::from(path), None).ok()? };
        let hbmp = unsafe {
            factory
                .GetImage(
                    SIZE {
                        cx: max_dim,
                        cy: max_dim,
                    },
                    SIIGBF_RESIZETOFIT | SIIGBF_BIGGERSIZEOK,
                )
                .ok()?
        };
        let mut bmp = BITMAP::default();
        let got = unsafe {
            GetObjectW(
                hbmp.into(),
                size_of::<BITMAP>() as i32,
                Some(&mut bmp as *mut _ as *mut _),
            )
        };
        if got == 0 || bmp.bmWidth <= 0 || bmp.bmHeight <= 0 {
            unsafe {
                let _ = DeleteObject(hbmp.into());
            }
            return None;
        }
        Some((hbmp, bmp.bmWidth, bmp.bmHeight))
    }

    unsafe fn create_overlay_for_monitor(
        src_dc: HDC,
        src_w: i32,
        src_h: i32,
        rect: RECT,
        mode: WallpaperTransition,
    ) -> Option<OverlayWindow> {
        let w = rect.right - rect.left;
        let h = rect.bottom - rect.top;
        if w <= 0 || h <= 0 {
            return None;
        }

        let screen_dc = unsafe { GetDC(None) };
        let mem_dc = unsafe { CreateCompatibleDC(Some(screen_dc)) };
        let bitmap = unsafe { CreateCompatibleBitmap(screen_dc, w, h) };
        unsafe {
            let _ = ReleaseDC(None, screen_dc);
        }
        if mem_dc.is_invalid() || bitmap.is_invalid() {
            unsafe {
                if !mem_dc.is_invalid() {
                    let _ = DeleteDC(mem_dc);
                }
                if !bitmap.is_invalid() {
                    let _ = DeleteObject(bitmap.into());
                }
            }
            return None;
        }

        unsafe {
            let _ = SelectObject(mem_dc, bitmap.into());
            let _ = SetStretchBltMode(mem_dc, HALFTONE);
            let _ = SetBrushOrgEx(mem_dc, 0, 0, None);
            let (sx, sy, sw, sh) = cover_crop_rect(src_w, src_h, w, h);
            let _ = StretchBlt(mem_dc, 0, 0, w, h, Some(src_dc), sx, sy, sw, sh, SRCCOPY);
        }

        let instance = unsafe { GetModuleHandleW(None).unwrap_or_default() };
        let ex_style = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW;
        let Ok(hwnd) = (unsafe {
            CreateWindowExW(
                ex_style,
                w!("OyeNotchWallpaperTransition"),
                PCWSTR::null(),
                WS_POPUP,
                rect.left,
                rect.top,
                w,
                h,
                None,
                None,
                Some(instance.into()),
                None,
            )
        }) else {
            unsafe {
                let _ = DeleteDC(mem_dc);
                let _ = DeleteObject(bitmap.into());
            }
            return None;
        };

        let initial_offset = if mode == WallpaperTransition::Slide {
            -w
        } else {
            0
        };
        let state = Box::new(SurfaceState {
            mem_dc,
            width: w,
            height: h,
            offset_x: initial_offset,
        });
        let state_ptr = &*state as *const SurfaceState as isize;
        unsafe {
            let _ = SetWindowLongPtrW(hwnd, GWLP_USERDATA, state_ptr);
            let init_alpha = if mode == WallpaperTransition::Fade {
                0u8
            } else {
                255u8
            };
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), init_alpha, LWA_ALPHA);

            match mode {
                WallpaperTransition::Circle => {
                    let cx = w / 2;
                    let rgn = CreateEllipticRgn(cx - 1, -1, cx + 1, 1);
                    if !rgn.is_invalid() && SetWindowRgn(hwnd, Some(rgn), false) == 0 {
                        let _ = DeleteObject(rgn.into());
                    }
                }
                WallpaperTransition::Slide => {
                    let rgn = CreateRectRgn(0, 0, 1, h);
                    if !rgn.is_invalid() && SetWindowRgn(hwnd, Some(rgn), false) == 0 {
                        let _ = DeleteObject(rgn.into());
                    }
                }
                WallpaperTransition::Fade | WallpaperTransition::None => {}
            }

            let _ = SetWindowPos(
                hwnd,
                Some(HWND_BOTTOM),
                rect.left,
                rect.top,
                w,
                h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
            let _ = InvalidateRect(Some(hwnd), None, false);
            let _ = UpdateWindow(hwnd);
        }

        Some(OverlayWindow {
            hwnd,
            rect,
            mem_dc,
            bitmap,
            state,
        })
    }

    unsafe fn pump_messages() {
        let mut msg = MSG::default();
        while unsafe { PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE) }.as_bool() {
            unsafe {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }

    pub unsafe fn play_windows_overlay(
        path: &str,
        monitor_id: Option<&str>,
        mode: WallpaperTransition,
        generation: u64,
        apply_fn: &impl Fn(&str, Option<&str>) -> Result<(), String>,
    ) -> bool {
        ensure_class_registered();
        let co_hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };

        let ok = (|| -> bool {
            let rects = unsafe { target_monitor_rects(monitor_id) };
            if rects.is_empty() {
                return false;
            }
            let max_dim = rects
                .iter()
                .map(|r| (r.right - r.left).max(r.bottom - r.top))
                .max()
                .unwrap_or(1920)
                .clamp(640, 3840);

            let Some((src_bmp, src_w, src_h)) = (unsafe { load_image_bitmap(path, max_dim) }) else {
                return false;
            };
            if TRANSITION_GEN.load(Ordering::SeqCst) != generation {
                unsafe {
                    let _ = DeleteObject(src_bmp.into());
                }
                return true;
            }

            let screen_dc = unsafe { GetDC(None) };
            let src_dc = unsafe { CreateCompatibleDC(Some(screen_dc)) };
            unsafe {
                let _ = ReleaseDC(None, screen_dc);
                let _ = SelectObject(src_dc, src_bmp.into());
            }

            let mut overlays = Vec::with_capacity(rects.len());
            for rect in rects {
                if let Some(ov) =
                    unsafe { create_overlay_for_monitor(src_dc, src_w, src_h, rect, mode) }
                {
                    overlays.push(ov);
                }
            }

            unsafe {
                let _ = DeleteDC(src_dc);
                let _ = DeleteObject(src_bmp.into());
            }

            if overlays.is_empty() {
                return false;
            }

            // Animate smoothly at ~60 FPS for DURATION_MS.
            let start = Instant::now();
            let duration = Duration::from_millis(DURATION_MS);
            loop {
                if TRANSITION_GEN.load(Ordering::SeqCst) != generation {
                    return true;
                }
                let elapsed = start.elapsed();
                let raw_t = (elapsed.as_secs_f64() / duration.as_secs_f64()).min(1.0);
                let ease = ease_out_cubic(raw_t);

                for ov in &mut overlays {
                    let w = ov.rect.right - ov.rect.left;
                    let h = ov.rect.bottom - ov.rect.top;
                    unsafe {
                        match mode {
                            WallpaperTransition::Fade => {
                                let alpha = (ease * 255.0).round().clamp(0.0, 255.0) as u8;
                                let _ = SetLayeredWindowAttributes(
                                    ov.hwnd,
                                    COLORREF(0),
                                    alpha,
                                    LWA_ALPHA,
                                );
                            }
                            WallpaperTransition::Circle => {
                                if raw_t >= 1.0 {
                                    let _ = SetWindowRgn(ov.hwnd, None, true);
                                } else {
                                    let r = (circle_max_radius(w, h) * ease).round().max(1.0) as i32;
                                    let cx = w / 2;
                                    let rgn = CreateEllipticRgn(cx - r, -r, cx + r, r);
                                    if !rgn.is_invalid()
                                        && SetWindowRgn(ov.hwnd, Some(rgn), true) == 0
                                    {
                                        let _ = DeleteObject(rgn.into());
                                    }
                                }
                            }
                            WallpaperTransition::Slide => {
                                if raw_t >= 1.0 {
                                    ov.state.offset_x = 0;
                                    let _ = SetWindowRgn(ov.hwnd, None, false);
                                } else {
                                    let reveal = ((w as f64 * ease).round() as i32).clamp(1, w);
                                    ov.state.offset_x = reveal - w;
                                    let rgn = CreateRectRgn(0, 0, reveal, h);
                                    if !rgn.is_invalid()
                                        && SetWindowRgn(ov.hwnd, Some(rgn), false) == 0
                                    {
                                        let _ = DeleteObject(rgn.into());
                                    }
                                }
                                let _ = InvalidateRect(Some(ov.hwnd), None, false);
                                let _ = UpdateWindow(ov.hwnd);
                            }
                            WallpaperTransition::None => {}
                        }
                    }
                }

                unsafe { pump_messages() };
                if raw_t >= 1.0 {
                    break;
                }
                std::thread::sleep(Duration::from_millis(FRAME_MS));
            }

            if TRANSITION_GEN.load(Ordering::SeqCst) != generation {
                return true;
            }

            // Now that the new wallpaper covers 100% of the monitor(s), commit it
            // via IDesktopWallpaper underneath so Explorer paints invisibly.
            let _ = apply_fn(path, monitor_id);

            // Hold the opaque overlay briefly while Explorer commits the desktop frame.
            let settle_until = Instant::now() + Duration::from_millis(SETTLE_MS);
            while Instant::now() < settle_until {
                if TRANSITION_GEN.load(Ordering::SeqCst) != generation {
                    break;
                }
                unsafe { pump_messages() };
                std::thread::sleep(Duration::from_millis(FRAME_MS));
            }

            // Overlays drop automatically here, destroying every HWND & GDI handle.
            true
        })();

        if co_hr.is_ok() {
            unsafe { CoUninitialize() };
        }
        ok
    }
}

#[cfg(windows)]
use win_impl::play_windows_overlay;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_transition_setting_with_circle_default() {
        assert_eq!(
            WallpaperTransition::from_setting(None),
            WallpaperTransition::Circle
        );
        assert_eq!(
            WallpaperTransition::from_setting(Some("circle")),
            WallpaperTransition::Circle
        );
        assert_eq!(
            WallpaperTransition::from_setting(Some("fade")),
            WallpaperTransition::Fade
        );
        assert_eq!(
            WallpaperTransition::from_setting(Some("slide")),
            WallpaperTransition::Slide
        );
        assert_eq!(
            WallpaperTransition::from_setting(Some("none")),
            WallpaperTransition::None
        );
        assert_eq!(
            WallpaperTransition::from_setting(Some("unknown")),
            WallpaperTransition::Circle
        );
    }

    #[test]
    fn computes_aspect_preserving_cover_crop_rects() {
        // Wider image (21:9) on 16:9 monitor crops left & right evenly.
        assert_eq!(cover_crop_rect(2560, 1080, 1920, 1080), (320, 0, 1920, 1080));
        // Taller image (4:3) on 16:9 monitor crops top & bottom evenly.
        assert_eq!(cover_crop_rect(1600, 1200, 1920, 1080), (0, 150, 1600, 900));
        // Matching aspect ratio leaves the image uncropped.
        assert_eq!(cover_crop_rect(3840, 2160, 1920, 1080), (0, 0, 3840, 2160));
    }

    #[test]
    fn circle_radius_covers_bottom_corners_from_top_center() {
        let r = circle_max_radius(1920, 1080);
        // Distance from (960, 0) to (0, 1080) is sqrt(960^2 + 1080^2) ≈ 1444.99
        assert!(r > 1445.0);
        assert_eq!(ease_out_cubic(0.0), 0.0);
        assert_eq!(ease_out_cubic(1.0), 1.0);
        assert!(ease_out_cubic(0.5) > 0.8);
    }

    #[test]
    fn settle_window_outlasts_windows_async_wallpaper_commit() {
        assert!(
            SETTLE_MS >= 800,
            "SETTLE_MS ({SETTLE_MS}ms) must outlast Windows 11 async wallpaper transcode & redraw to avoid old-wallpaper flash-back"
        );
    }
}
