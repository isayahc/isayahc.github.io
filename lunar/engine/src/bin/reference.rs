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
            0..=55 => Input {
                fire: true,
                cursor: Some([0., 0.]),
                ..Input::default()
            },
            56..=189 => Input {
                tractor: true,
                ..Input::default()
            },
            190..=246 => Input {
                thrust: [0.1, 0.3, 1.],
                yaw: 0.45,
                pitch: 0.33,
                roll: -0.5,
                ..Input::default()
            },
            247 => Input {
                look: [-0.36, 0.78],
                ..Input::default()
            },
            248..=290 => Input::default(),
            291..=371 => Input {
                brake: true,
                ..Input::default()
            },
            _ => Input {
                fire: true,
                tractor: tick > 495,
                ..Input::default()
            },
        };
        let flags = input.fire as u8
            | (input.brake as u8) << 1
            | (input.tractor as u8) << 2
            | (input.cursor.is_some() as u8) << 3;
        let [x, y, z] = input.thrust;
        let [ax, ay] = input.cursor.unwrap_or_default();
        let [tx, ty, d, h] = input.lens;
        let args = [
            1. / 60.,
            x,
            z,
            y,
            input.yaw,
            flags as f64,
            ax,
            ay,
            tx,
            ty,
            d,
            h,
            input.pitch,
            input.roll,
            input.look[0],
            input.look[1],
            input.side,
        ];
        r.pilot(args[0], input);
        r.pilot_pose()?;
        for v in args.iter().chain(&r.mission.values).chain(&r.data) {
            flight.write_all(&v.to_le_bytes())?;
        }
    }
    Ok(())
}
