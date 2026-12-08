use std::io::{self, BufRead, Write};

fn main() -> io::Result<()> {
    let mut monitor = pulse_monitor::Monitor::default();
    let mut output = io::stdout().lock();
    for request in io::stdin().lock().lines() {
        request?;
        serde_json::to_writer(&mut output, &monitor.sample())?;
        writeln!(output)?;
        output.flush()?;
    }
    Ok(())
}
