//! Verible's Verilog language server (from Logix Engine's `logix-core`
//! package, run as `get_engine_info`'s `language_server` says: its
//! command, arguments and environment; `engine::language_server`), for live
//! errors and other editor help while typing. Logix IDE relays the language
//! server protocol (LSP) between the server and the editor's LSP client:
//! this module only frames messages; the UI speaks the protocol.

use crate::engine::ServerCommand;
use std::process::Stdio;

use anyhow::{bail, Context, Result};
use tokio::io::{AsyncBufRead, AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};

/// A running language server. Dropping it stops the server.
pub struct LanguageServer {
    stdin: ChildStdin,
    child: Child,
}

impl LanguageServer {
    /// Starts the server as the engine gives it (`server`: the program,
    /// its arguments and environment). Each message from the server (JSON,
    /// without headers) goes to `on_message`; `on_exit` is called once
    /// when the server stops.
    pub fn start<M, E>(server: &ServerCommand, on_message: M, on_exit: E) -> Result<Self>
    where
        M: Fn(String) + Send + 'static,
        E: FnOnce() + Send + 'static,
    {
        // Its messages, in this session's log folder (logging.rs).
        let exe = &server.command;
        let stderr =
            crate::logging::open_child("verible-verilog-ls", &format!("{} started", exe.display()))
                .map_or_else(Stdio::null, Stdio::from);
        let mut cmd = Command::new(exe);
        // Before the engine's own variables, which win.
        crate::platform::clean_appimage_env_async(&mut cmd);
        cmd.args(&server.args)
            .envs(&server.env)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(stderr)
            .kill_on_drop(true);
        crate::platform::hide_console_async(&mut cmd);
        let mut child = cmd
            .spawn()
            .with_context(|| format!("can't start {}", exe.display()))?;
        let stdin = child.stdin.take().context("no stdin pipe")?;
        let stdout = child.stdout.take().context("no stdout pipe")?;
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout);
            while let Ok(Some(message)) = read_message(&mut reader).await {
                on_message(message);
            }
            on_exit();
        });
        Ok(LanguageServer { stdin, child })
    }

    /// Stops the server and waits until it has exited, so its program's
    /// files are free (Windows keeps a running program's file from being
    /// deleted).
    pub async fn stop(mut self) {
        let _ = self.child.kill().await;
    }

    /// Sends one message (JSON, without headers) to the server.
    pub async fn send(&mut self, message: &str) -> Result<()> {
        self.stdin.write_all(&frame(message)).await?;
        self.stdin.flush().await?;
        Ok(())
    }
}

/// An LSP message with its `Content-Length` header.
fn frame(message: &str) -> Vec<u8> {
    let mut out = format!("Content-Length: {}\r\n\r\n", message.len()).into_bytes();
    out.extend_from_slice(message.as_bytes());
    out
}

/// Reads one LSP message. `None` at the end of the stream.
async fn read_message<R: AsyncBufRead + Unpin>(reader: &mut R) -> Result<Option<String>> {
    let mut length: Option<usize> = None;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).await? == 0 {
            return Ok(None);
        }
        let line = line.trim_end();
        if line.is_empty() {
            break; // End of the headers.
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                length = Some(value.trim().parse().context("bad Content-Length")?);
            }
        }
    }
    let Some(length) = length else {
        bail!("LSP message without Content-Length");
    };
    let mut body = vec![0; length];
    reader.read_exact(&mut body).await?;
    Ok(Some(String::from_utf8_lossy(&body).into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn reads_framed_messages() {
        let mut data = frame(r#"{"id":1}"#);
        data.extend(b"Content-Type: application/vscode-jsonrpc\r\n");
        data.extend(frame("{\"x\":\"\u{e9}\"}"));
        let mut reader = BufReader::new(&data[..]);
        assert_eq!(
            read_message(&mut reader).await.unwrap().as_deref(),
            Some(r#"{"id":1}"#)
        );
        assert_eq!(
            read_message(&mut reader).await.unwrap().as_deref(),
            Some("{\"x\":\"\u{e9}\"}")
        );
        assert_eq!(read_message(&mut reader).await.unwrap(), None);
    }

    #[test]
    fn frames_with_byte_length() {
        // Content-Length counts bytes, not characters.
        assert_eq!(frame("\u{e9}"), b"Content-Length: 2\r\n\r\n\xc3\xa9");
    }

    /// Talks to the real Verible language server. Run with:
    /// `LOGIX_IDE_TEST_VERIBLE_LS=<path to verible-verilog-ls>
    ///  cargo test real_language_server -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_language_server() {
        use std::sync::{Arc, Mutex};
        // As Logix Engine's get_engine_info gives it (language_server).
        let exe = ServerCommand {
            command: std::env::var("LOGIX_IDE_TEST_VERIBLE_LS").unwrap().into(),
            args: vec!["--ruleset=none".into(), "--lsp_enable_hover=true".into()],
            env: Default::default(),
        };
        let received = Arc::new(Mutex::new(Vec::<String>::new()));
        let sink = received.clone();
        let mut server =
            LanguageServer::start(&exe, move |m| sink.lock().unwrap().push(m), || {}).unwrap();
        server
            .send(r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"processId":null,"rootUri":null,"capabilities":{}}}"#)
            .await
            .unwrap();
        server
            .send(r#"{"jsonrpc":"2.0","method":"initialized","params":{}}"#)
            .await
            .unwrap();
        let text = "module main;\\n  wire x\\nendmodule\\n";
        server
            .send(&format!(
                r#"{{"jsonrpc":"2.0","method":"textDocument/didOpen","params":{{"textDocument":{{"uri":"file:///tmp/logix-test/main.v","languageId":"verilog","version":1,"text":"{text}"}}}}}}"#
            ))
            .await
            .unwrap();
        for _ in 0..50 {
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
            if received
                .lock()
                .unwrap()
                .iter()
                .any(|m| m.contains("publishDiagnostics"))
            {
                break;
            }
        }
        let messages = received.lock().unwrap().clone();
        for m in &messages {
            println!("{}", &m[..m.len().min(300)]);
        }
        let diag = messages
            .iter()
            .find(|m| m.contains("publishDiagnostics"))
            .expect("diagnostics");
        assert!(diag.contains("syntax error"), "{diag}");
    }
}
