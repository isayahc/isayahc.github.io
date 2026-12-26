//! Save a native trajectory covering control steps, faults, repairs and depletion.
use serde_json::json;
use std::{fs, path::PathBuf};
use vest_lab::Vest;

fn main() -> std::io::Result<()> {
    let dir = PathBuf::from(std::env::args_os().nth(1).expect("samples folder"));
    let mut records = Vec::new();
    let mut vest = Vest::default();
    for (count, dt, target, ambient, enabled, mask) in [
        (1, 0., 36., -5., true, 0),
        (60, 0.25, 36., -5., true, 0),
        (50, 0.5, 36., -5., true, 1),
        (80, 1., 30., 12., true, 4),
        (15, 1., 28., 20., false, 0),
        (60, 0.1, 39., 0., true, 3),
        (400, 20., 42., -15., true, 0),
    ] {
        for _ in 0..count {
            let row = vest.step(dt, target, ambient, enabled, mask);
            records.push(json!({"inputs":[dt,target,ambient,enabled,mask],"outputs":row}));
        }
    }
    fs::write(dir.join("samples.json"), serde_json::to_vec(&records)?)
}
