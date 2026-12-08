//! Native Win32 screen color picker with a live magnified pixel loupe.
//!
//! Captures the virtual desktop once into an in-memory BGRA DIB buffer so
//! sampling is instantaneous, flicker-free, and never reads our own overlay.
//! - Left-click: picks the pixel under the cursor and returns `(r, g, b)`.
//! - Right-click / Escape: cancels and returns `None`.

/// Formats `(r, g, b)` as CSS `rgb(R, G, B)`.
pub fn format_rgb(r: u8, g: u8, b: u8) -> String {
    format!("rgb({r}, {g}, {b})")
}

/// Formats `(r, g, b)` as lowercase `#rrggbb`.
pub fn format_hex(r: u8, g: u8, b: u8) -> String {
    format!("#{r:02x}{g:02x}{b:02x}")
}

#[cfg(windows)]
pub fn pick_color() -> Result<Option<(u8, u8, u8)>, String> {
    use std::cell::RefCell;
    use std::ffi::c_void;
    use std::sync::Once;

    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, CreateCompatibleDC, CreateDIBSection,
        CreateFontW, CreateSolidBrush, DIB_RGB_COLORS, DeleteDC, DeleteObject, FONT_CHARSET,
        FONT_CLIP_PRECISION, FONT_OUTPUT_PRECISION, FONT_QUALITY, FillRect, FrameRect, GetDC,
        HBITMAP, HBRUSH, HFONT, InvalidateRect, ReleaseDC, SRCCOPY, SelectObject, SetBkMode,
        SetTextColor, StretchDIBits, TRANSPARENT, TextOutW,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::Input::KeyboardAndMouse::{SetCapture, VK_ESCAPE};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetCursorPos,
        GetMessageW, GetSystemMetrics, HCURSOR, HWND_TOPMOST, IDC_CROSS, LWA_ALPHA, LoadCursorW,
        MSG, PostQuitMessage, RegisterClassW, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN,
        SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOSIZE,
        SWP_SHOWWINDOW, SetCursor, SetLayeredWindowAttributes, SetWindowPos, ShowWindow,
        TranslateMessage, WM_KEYDOWN, WM_LBUTTONDOWN, WM_MOUSEMOVE, WM_PAINT, WM_RBUTTONDOWN,
        WM_SETCURSOR, WNDCLASSW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
        WS_EX_TRANSPARENT, WS_POPUP,
    };
    use windows::core::{PCWSTR, w};

    const LOUPE_W: i32 = 210;
    const LOUPE_H: i32 = 76;
    const GRID_CELLS: i32 = 9; // 9x9 pixels magnified around cursor
    const CELL_PX: i32 = 6; // 54x54 magnified box

    struct PickerState {
        vx: i32,
        vy: i32,
        vw: i32,
        vh: i32,
        pixels: Vec<u8>, // top-down BGRA
        cursor_x: i32,
        cursor_y: i32,
        picked: Option<(u8, u8, u8)>,
        loupe_hwnd: HWND,
        cross_cursor: HCURSOR,
        font: HFONT,
    }

    impl PickerState {
        fn sample(&self, screen_x: i32, screen_y: i32) -> (u8, u8, u8) {
            let x = (screen_x - self.vx).clamp(0, self.vw.saturating_sub(1));
            let y = (screen_y - self.vy).clamp(0, self.vh.saturating_sub(1));
            let idx = ((y * self.vw + x) as usize) * 4;
            if idx + 2 < self.pixels.len() {
                (self.pixels[idx + 2], self.pixels[idx + 1], self.pixels[idx])
            } else {
                (0, 0, 0)
            }
        }

        fn position_loupe(&self) {
            let mut lx = self.cursor_x + 20;
            let mut ly = self.cursor_y + 20;
            if lx + LOUPE_W > self.vx + self.vw {
                lx = self.cursor_x - LOUPE_W - 16;
            }
            if ly + LOUPE_H > self.vy + self.vh {
                ly = self.cursor_y - LOUPE_H - 16;
            }
            unsafe {
                let _ = SetWindowPos(
                    self.loupe_hwnd,
                    Some(HWND_TOPMOST),
                    lx,
                    ly,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
                let _ = InvalidateRect(Some(self.loupe_hwnd), None, false);
            }
        }
    }

    thread_local! {
        static PICKER: RefCell<Option<PickerState>> = const { RefCell::new(None) };
    }

    unsafe extern "system" fn overlay_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_SETCURSOR => {
                PICKER.with(|p| {
                    if let Some(st) = p.borrow().as_ref() {
                        unsafe {
                            SetCursor(Some(st.cross_cursor));
                        }
                    }
                });
                LRESULT(1)
            }
            WM_MOUSEMOVE => {
                let mut pt = POINT::default();
                if unsafe { GetCursorPos(&mut pt) }.is_ok() {
                    PICKER.with(|p| {
                        if let Some(st) = p.borrow_mut().as_mut() {
                            st.cursor_x = pt.x;
                            st.cursor_y = pt.y;
                            st.position_loupe();
                        }
                    });
                }
                LRESULT(0)
            }
            WM_LBUTTONDOWN => {
                let mut pt = POINT::default();
                if unsafe { GetCursorPos(&mut pt) }.is_ok() {
                    PICKER.with(|p| {
                        if let Some(st) = p.borrow_mut().as_mut() {
                            st.picked = Some(st.sample(pt.x, pt.y));
                        }
                    });
                }
                unsafe { PostQuitMessage(0) };
                LRESULT(0)
            }
            WM_RBUTTONDOWN => {
                unsafe { PostQuitMessage(0) };
                LRESULT(0)
            }
            WM_KEYDOWN => {
                if wparam.0 == VK_ESCAPE.0 as usize {
                    unsafe { PostQuitMessage(0) };
                }
                LRESULT(0)
            }
            _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
        }
    }

    unsafe extern "system" fn loupe_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_PAINT {
            use windows::Win32::Graphics::Gdi::{BeginPaint, EndPaint, PAINTSTRUCT};
            let mut ps = PAINTSTRUCT::default();
            let hdc = unsafe { BeginPaint(hwnd, &mut ps) };
            PICKER.with(|p| {
                let borrow = p.borrow();
                let Some(st) = borrow.as_ref() else {
                    return;
                };
                let (r, g, b) = st.sample(st.cursor_x, st.cursor_y);
                unsafe {
                    // Rosé Pine base background (#191724 -> BGR 0x00241719)
                    let bg: HBRUSH = CreateSolidBrush(COLORREF(0x0024_1719));
                    let border: HBRUSH = CreateSolidBrush(COLORREF(0x00e7_a7c4)); // Iris #c4a7e7
                    let full = RECT {
                        left: 0,
                        top: 0,
                        right: LOUPE_W,
                        bottom: LOUPE_H,
                    };
                    FillRect(hdc, &full, bg);
                    FrameRect(hdc, &full, border);
                    let _ = DeleteObject(bg.into());
                    let _ = DeleteObject(border.into());

                    // Magnified 9x9 pixel patch around cursor
                    let half = GRID_CELLS / 2;
                    let mut patch = vec![0u8; (GRID_CELLS * GRID_CELLS * 4) as usize];
                    for dy in 0..GRID_CELLS {
                        for dx in 0..GRID_CELLS {
                            let (pr, pg, pb) = st.sample(st.cursor_x + dx - half, st.cursor_y + dy - half);
                            let dst = ((dy * GRID_CELLS + dx) as usize) * 4;
                            patch[dst] = pb;
                            patch[dst + 1] = pg;
                            patch[dst + 2] = pr;
                            patch[dst + 3] = 255;
                        }
                    }
                    let bmi = BITMAPINFO {
                        bmiHeader: BITMAPINFOHEADER {
                            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                            biWidth: GRID_CELLS,
                            biHeight: -GRID_CELLS, // top-down
                            biPlanes: 1,
                            biBitCount: 32,
                            biCompression: BI_RGB.0,
                            ..Default::default()
                        },
                        ..Default::default()
                    };
                    let grid_x = 10;
                    let grid_y = 11;
                    let grid_side = GRID_CELLS * CELL_PX;
                    StretchDIBits(
                        hdc,
                        grid_x,
                        grid_y,
                        grid_side,
                        grid_side,
                        0,
                        0,
                        GRID_CELLS,
                        GRID_CELLS,
                        Some(patch.as_ptr().cast()),
                        &bmi,
                        DIB_RGB_COLORS,
                        SRCCOPY,
                    );

                    // Frame around zoom box + crisp reticle on center pixel
                    let frame_br = CreateSolidBrush(COLORREF(0x0052_3539));
                    let grid_rect = RECT {
                        left: grid_x - 1,
                        top: grid_y - 1,
                        right: grid_x + grid_side + 1,
                        bottom: grid_y + grid_side + 1,
                    };
                    FrameRect(hdc, &grid_rect, frame_br);
                    let _ = DeleteObject(frame_br.into());

                    let ret_br = CreateSolidBrush(COLORREF(0x00ff_ffff));
                    let cx = grid_x + half * CELL_PX;
                    let cy = grid_y + half * CELL_PX;
                    let ret_rect = RECT {
                        left: cx,
                        top: cy,
                        right: cx + CELL_PX,
                        bottom: cy + CELL_PX,
                    };
                    FrameRect(hdc, &ret_rect, ret_br);
                    let _ = DeleteObject(ret_br.into());

                    // Color swatch + rgb(...) + #rrggbb text
                    let swatch_br =
                        CreateSolidBrush(COLORREF((u32::from(b) << 16) | (u32::from(g) << 8) | u32::from(r)));
                    let swatch_rect = RECT {
                        left: 74,
                        top: 12,
                        right: 92,
                        bottom: 30,
                    };
                    FillRect(hdc, &swatch_rect, swatch_br);
                    let _ = DeleteObject(swatch_br.into());

                    let old_font = SelectObject(hdc, st.font.into());
                    SetBkMode(hdc, TRANSPARENT);
                    SetTextColor(hdc, COLORREF(0x00f4_dee0)); // #e0def4
                    let hex_w: Vec<u16> = format_hex(r, g, b).encode_utf16().collect();
                    let _ = TextOutW(hdc, 98, 13, &hex_w);

                    SetTextColor(hdc, COLORREF(0x00d8_cf9c)); // Foam #9ccfd8
                    let rgb_w: Vec<u16> = format_rgb(r, g, b).encode_utf16().collect();
                    let _ = TextOutW(hdc, 74, 38, &rgb_w);

                    SetTextColor(hdc, COLORREF(0x00aa_8c90)); // Subtle #908caa
                    let hint_w: Vec<u16> = "Click to copy · Esc".encode_utf16().collect();
                    let _ = TextOutW(hdc, 74, 56, &hint_w);
                    SelectObject(hdc, old_font);
                }
            });
            let _ = unsafe { EndPaint(hwnd, &ps) };
            return LRESULT(0);
        }
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }

    // Run on a dedicated STA/UI thread with its own Win32 message loop so we never block Tauri's main thread.
    let handle = std::thread::Builder::new()
        .name("oyenotch-eyedropper".into())
        .spawn(|| -> Result<Option<(u8, u8, u8)>, String> {
            unsafe {
                let vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
                let vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
                let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
                let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
                if vw <= 0 || vh <= 0 {
                    return Err("invalid virtual screen bounds".into());
                }

                // Snapshot the entire virtual desktop once into a top-down 32-bit BGRA DIB.
                let screen_dc = GetDC(None);
                if screen_dc.is_invalid() {
                    return Err("GetDC failed".into());
                }
                let mem_dc = CreateCompatibleDC(Some(screen_dc));
                let bmi = BITMAPINFO {
                    bmiHeader: BITMAPINFOHEADER {
                        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                        biWidth: vw,
                        biHeight: -vh,
                        biPlanes: 1,
                        biBitCount: 32,
                        biCompression: BI_RGB.0,
                        ..Default::default()
                    },
                    ..Default::default()
                };
                let mut bits: *mut c_void = std::ptr::null_mut();
                let hbmp: HBITMAP =
                    CreateDIBSection(Some(screen_dc), &bmi, DIB_RGB_COLORS, &mut bits, None, 0)
                        .map_err(|e| format!("CreateDIBSection failed: {e}"))?;
                let old_bmp = SelectObject(mem_dc, hbmp.into());
                let _ = BitBlt(mem_dc, 0, 0, vw, vh, Some(screen_dc), vx, vy, SRCCOPY);
                let byte_len = (vw as usize) * (vh as usize) * 4;
                let pixels = std::slice::from_raw_parts(bits as *const u8, byte_len).to_vec();
                SelectObject(mem_dc, old_bmp);
                let _ = DeleteObject(hbmp.into());
                let _ = DeleteDC(mem_dc);
                ReleaseDC(None, screen_dc);

                let instance = GetModuleHandleW(None).map_err(|e| e.to_string())?;
                let overlay_cls = w!("OyeNotchDropperOverlay");
                let loupe_cls = w!("OyeNotchDropperLoupe");
                static REG: Once = Once::new();
                REG.call_once(|| {
                    let wc1 = WNDCLASSW {
                        lpfnWndProc: Some(overlay_proc),
                        hInstance: instance.into(),
                        lpszClassName: overlay_cls,
                        ..Default::default()
                    };
                    let wc2 = WNDCLASSW {
                        lpfnWndProc: Some(loupe_proc),
                        hInstance: instance.into(),
                        lpszClassName: loupe_cls,
                        ..Default::default()
                    };
                    RegisterClassW(&wc1);
                    RegisterClassW(&wc2);
                });

                let cross_cursor = LoadCursorW(None, IDC_CROSS).unwrap_or_default();
                let font = CreateFontW(
                    15,
                    0,
                    0,
                    0,
                    600,
                    0,
                    0,
                    0,
                    FONT_CHARSET(0),
                    FONT_OUTPUT_PRECISION(0),
                    FONT_CLIP_PRECISION(0),
                    FONT_QUALITY(0),
                    0,
                    PCWSTR(w!("Segoe UI").as_ptr()),
                );

                let overlay = CreateWindowExW(
                    WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_LAYERED,
                    overlay_cls,
                    w!("OyeNotch Color Picker"),
                    WS_POPUP,
                    vx,
                    vy,
                    vw,
                    vh,
                    None,
                    None,
                    Some(instance.into()),
                    None,
                )
                .map_err(|e| e.to_string())?;
                // Alpha = 1/255: invisible to the eye, captures clicks/Esc across all monitors.
                let _ = SetLayeredWindowAttributes(overlay, COLORREF(0), 1, LWA_ALPHA);

                let loupe = CreateWindowExW(
                    WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT,
                    loupe_cls,
                    w!("OyeNotch Loupe"),
                    WS_POPUP,
                    0,
                    0,
                    LOUPE_W,
                    LOUPE_H,
                    None,
                    None,
                    Some(instance.into()),
                    None,
                )
                .map_err(|e| e.to_string())?;

                let mut pt = POINT::default();
                let _ = GetCursorPos(&mut pt);
                let state = PickerState {
                    vx,
                    vy,
                    vw,
                    vh,
                    pixels,
                    cursor_x: pt.x,
                    cursor_y: pt.y,
                    picked: None,
                    loupe_hwnd: loupe,
                    cross_cursor,
                    font,
                };
                state.position_loupe();
                PICKER.with(|p| *p.borrow_mut() = Some(state));

                let _ = ShowWindow(overlay, SW_SHOWNOACTIVATE);
                let _ = SetWindowPos(
                    overlay,
                    Some(HWND_TOPMOST),
                    vx,
                    vy,
                    vw,
                    vh,
                    SWP_SHOWWINDOW,
                );
                let _ = windows::Win32::UI::WindowsAndMessaging::SetForegroundWindow(overlay);
                SetCapture(overlay);
                SetCursor(Some(cross_cursor));

                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }

                let result = PICKER.with(|p| p.borrow_mut().take().and_then(|s| s.picked));
                let _ = DestroyWindow(loupe);
                let _ = DestroyWindow(overlay);
                let _ = DeleteObject(font.into());
                Ok(result)
            }
        })
        .map_err(|e| e.to_string())?;

    handle
        .join()
        .map_err(|_| "eyedropper thread panicked".to_string())?
}

#[cfg(not(windows))]
pub fn pick_color() -> Result<Option<(u8, u8, u8)>, String> {
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_rgb_and_hex() {
        assert_eq!(format_rgb(196, 167, 231), "rgb(196, 167, 231)");
        assert_eq!(format_hex(196, 167, 231), "#c4a7e7");
        assert_eq!(format_hex(0, 15, 255), "#000fff");
    }
}
