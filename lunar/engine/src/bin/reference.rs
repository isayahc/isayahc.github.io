//! Produce a native reference stream and the exact initial scene for portable verification.
use ma07::{Drone, Input};
use std::fs::{write, File};
use std::io::{BufWriter, Write};
use std::path::PathBuf;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let out = PathBuf::from(std::env::args_os().nth(1).expect("output folder"));
    let mut r = Drone::default();
    r.sample(0.428, 0.)?;
    write(out.join("initial.scene.json"), r.scene.to_json()?)?;
    let mut stream = BufWriter::new(File::create(out.join("native.bin"))?);
    for n in 0..=512 {
        let travel = 48. * n as f64 / 512.;
        let split = if n % 17 == 0 { n as f64 / 512. } else { 0. };
        r.sample(travel, split)?;
        for x in [travel, split].iter().chain(r.data.iter()) {
            stream.write_all(&x.to_le_bytes())?;
        }
    }
    // Record controls, telemetry, and actual assembly positions during a piloted run.
    let mut flight = BufWriter::new(File::create(out.join("flight.bin"))?);
    r.start(0);
    for tick in 0..720 {
        let input = match tick {
            0..=54 => Input {
                stick: [0., -1.],
                ..Input::default()
            },
            55..=89 => Input::default(),
            90..=150 => Input {
                brake: true,
                ..Input::default()
            },
            151..=260 => Input {
                mine: true,
                ..Input::default()
            },
            261..=296 => Input {
                vertical: 1.,
                yaw: -1.,
                ..Input::default()
            },
            297..=370 => Input {
                manual: true,
                vertical: f64::from(tick >= 328),
                ..Input::default()
            },
            371..=630 => Input {
                waypoint: Some([5.75, 0.]),
                ..Input::default()
            },
            _ => Input {
                mine: true,
                ..Input::default()
            },
        };
        let flags = input.mine as u8
            | (input.brake as u8) << 1
            | (input.manual as u8) << 2
            | (input.waypoint.is_some() as u8) << 3;
        let [x, z] = input.stick;
        let [gx, gz] = input.waypoint.unwrap_or_default();
        let args = [
            1. / 60.,
            x,
            z,
            input.vertical,
            input.yaw,
            flags as f64,
            gx,
            gz,
        ];
        r.pilot(args[0], input);
        r.pilot_pose()?;
        for v in args.iter().chain(&r.mission.values).chain(&r.data) {
            flight.write_all(&v.to_le_bytes())?;
        }
    }
    Ok(())
}
