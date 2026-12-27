extern crate webview2_com_sys;
pub use webview2_com_sys::Microsoft;

#[macro_use]
extern crate webview2_com_macros;

mod callback;
mod options;
mod pwstr;

use std::{fmt, sync::mpsc};

use windows::core::HRESULT;

pub use callback::*;
pub use options::*;
pub use pwstr::*;

#[derive(Debug)]
pub enum Error {
    WindowsError(windows::core::Error),
    CallbackError(String),
    TaskCanceled,
    SendError,
}

impl std::error::Error for Error {}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{self:?}")
    }
}

impl From<windows::core::Error> for Error {
    fn from(err: windows::core::Error) -> Self {
        Self::WindowsError(err)
    }
}

impl From<HRESULT> for Error {
    fn from(err: HRESULT) -> Self {
        Self::WindowsError(windows::core::Error::from(err))
    }
}

pub type Result<T> = std::result::Result<T, Error>;

/// The WebView2 threading model runs everything on the UI thread, including callbacks which it triggers
/// with `PostMessage`, and we're using this here because it's waiting for some async operations in WebView2
/// to finish before starting the main message loop. As long as there are no pending results in `rx`, it
/// will pump Window messages and check for a result after each message is dispatched.
///
/// `GetMessage` is a blocking call, so if we want to send results from another thread, senders from other
/// threads should "kick" the message loop after sending the result by calling `PostThreadMessage` with an
/// ignorable/unhandled message such as `WM_APP`.
pub fn wait_with_pump<T>(rx: mpsc::Receiver<T>) -> Result<T> {
    // Patched: 原生 GetMessage 泵无法在部分 WebView2 版本（如 Evergreen 152+ / 159）上
    // 派发 COM STA 异步完成回调，导致 AddScriptToExecuteOnDocumentCreated 等调用永久等待。
    // 改用 CoWaitForMultipleHandles(COWAIT_DISPATCH_CALLS | COWAIT_DISPATCH_WINDOW_MESSAGES)，
    // 在等待期间同时派发 COM 回调与窗口消息。
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Com::{
        CoWaitForMultipleHandles, COWAIT_DISPATCH_CALLS, COWAIT_DISPATCH_WINDOW_MESSAGES,
    };
    use windows::Win32::System::Threading::CreateEventW;

    let event = unsafe { CreateEventW(None, false, false, None)? };
    let handles = [event];
    let result = loop {
        match rx.try_recv() {
            Ok(value) => break Ok(value),
            Err(mpsc::TryRecvError::Disconnected) => break Err(Error::TaskCanceled),
            Err(mpsc::TryRecvError::Empty) => {}
        }
        unsafe {
            let _ = CoWaitForMultipleHandles(
                (COWAIT_DISPATCH_CALLS.0 | COWAIT_DISPATCH_WINDOW_MESSAGES.0) as u32,
                50,
                &handles,
            );
        }
    };
    unsafe {
        let _ = CloseHandle(event);
    }
    result
}
