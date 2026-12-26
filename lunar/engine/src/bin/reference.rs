//! Produce a native reference stream and the exact initial scene for portable verification.
use ma06::Rover;
use std::fs::{write, File};
use std::io::{BufWriter, Write};
use std::path::PathBuf;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let out = PathBuf::from(std::env::args_os().nth(1).expect("output folder"));
    let mut r = Rover::default();
    r.sample(0.428, 0.)?;
    write(out.join("initial.scene.json"), r.scene.to_json()?)?;
    let mut stream = BufWriter::new(File::create(out.join("native.bin"))?);
    for n in 0..=2048 {
        let travel = 48. * n as f64 / 2048.;
        let split = if n % 17 == 0 { n as f64 / 2048. } else { 0. };
        r.sample(travel, split)?;
        for x in [travel, split].iter().chain(r.data.iter()) {
            stream.write_all(&x.to_le_bytes())?;
        }
    }
    Ok(())
}
