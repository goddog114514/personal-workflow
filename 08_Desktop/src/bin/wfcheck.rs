//! 无窗口自检工具：regen / serve，用于与 Python 服务做逐字节对照与 API 回归测试。
use std::path::PathBuf;
use std::sync::Arc;
use workflow_desktop::engine::Ctx;
use workflow_desktop::server;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("");
    match cmd {
        "regen" => {
            let root = PathBuf::from(args.get(2).cloned().unwrap_or_default());
            let ctx = Ctx::new(root);
            match ctx.regenerate_all() {
                Ok(w) => {
                    for x in w {
                        println!("{}", x);
                    }
                }
                Err(e) => {
                    eprintln!("ERR: {}", e);
                    std::process::exit(1);
                }
            }
        }
        "serve" => {
            let root = PathBuf::from(args.get(2).cloned().unwrap_or_default());
            let port: u16 = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(8765);
            let ctx = Arc::new(Ctx::new(root));
            if let Err(e) = server::serve_blocking(ctx, port) {
                eprintln!("ERR: {}", e);
                std::process::exit(1);
            }
        }
        "prepare" => {
            let root = PathBuf::from(args.get(2).cloned().unwrap_or_default());
            match workflow_desktop::seed::prepare_installed(&root) {
                Ok(()) => println!("OK {}", root.display()),
                Err(e) => {
                    eprintln!("ERR: {}", e);
                    std::process::exit(1);
                }
            }
        }
        "update" => {
            let rest: Vec<String> = args.iter().skip(2).cloned().collect();
            std::process::exit(workflow_desktop::update::cli(&rest));
        }
        _ => {
            eprintln!("usage: wfcheck regen <root> | serve <root> <port> | prepare <data_dir> | update check|download|version");
            std::process::exit(2);
        }
    }
}
