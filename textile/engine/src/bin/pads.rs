//! Construct flat heater blanks and one continuous eight-pass heater per blank.
//! All drawing dimensions are in millimetres. The simulation consumes measured
//! CAD volumes, not the tessellated meshes used by graphics programs.
use forma_core::workbench::Design;
use serde_json::{json, Value};
use std::{
    f64::consts::{PI, SQRT_2},
    fs,
    path::PathBuf,
};

const THICK: f64 = 1.4;
const FOIL: f64 = 0.12;
const TRACK: f64 = 2.4;
const R: f64 = 9.;
const Y0: f64 = 17.;
const X0: f64 = 19.;
const H: f64 = 160.;

/// Mirror the first four passes about the midline and union at the tangent
/// of the central U-turn. This keeps each sketch under 256 display samples.
fn serpentine(w: f64, mirror: bool) -> Value {
    let mut segments = Vec::new();
    let outer = R + TRACK / 2.;
    let inner = R - TRACK / 2.;
    let l = w - 2. * X0;
    let sign = if mirror { -1. } else { 1. };
    let mut push = |length: f64, angle: f64, sweep: f64| {
        segments.push(json!({
            "length":length,"angle":sign*angle,"sweep":sign*sweep
        }))
    };
    for i in 0..4 {
        if i % 2 == 0 {
            push(l, 180., 0.);
            push(outer * 2., 90., -180.);
        } else {
            push(l, 0., 0.);
            if i == 1 {
                push(inner * 2., 90., 180.);
            }
        }
    }
    push(inner * SQRT_2, 45., 90.);
    push(TRACK, 0., 0.);
    push(outer * SQRT_2, -135., -90.);
    for i in 0..4 {
        if i % 2 == 0 {
            push(l, 180., 0.);
            push(inner * 2., -90., 180.);
        } else {
            push(l, 0., 0.);
            if i == 1 {
                push(outer * 2., -90., -180.);
            }
        }
    }
    let y = Y0 - TRACK / 2.;
    json!({"kind":"path","x":w-X0,"y":if mirror{H-y}else{y},"segments":segments,"closing":0})
}

/// Build the two co-located solids. Joined serpentine halves become one body.
fn kit(w: f64) -> Value {
    json!({"op":"load","nodes":[
      {"id":1,"name":"Cut line","feature":{"kind":"rectangle","x":w/2.,"y":H/2.,"width":w,"height":H}},
      {"id":2,"name":"Substrate","feature":{"kind":"extrude","profile":1,"height":THICK}},
      {"id":3,"name":"Four runs","feature":serpentine(w,false)},
      {"id":4,"name":"First trace","feature":{"kind":"extrude","profile":3,"height":FOIL},"pose":{"z":THICK}},
      {"id":5,"name":"Mirrored runs","feature":serpentine(w,true)},
      {"id":6,"name":"Return trace","feature":{"kind":"extrude","profile":5,"height":FOIL},"pose":{"z":THICK}},
      {"id":7,"name":"Heater","feature":{"kind":"boolean","mode":"union","left":4,"right":6,"exact":true}}
    ]})
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let dir = PathBuf::from(std::env::args_os().nth(1).expect("drawing directory"));
    fs::create_dir_all(&dir)?;
    let mut records = vec![];
    let mut constants =
        String::from("// Generated from FormaRust workbench bodies by src/bin/pads.rs.\n");
    for (name, width, ohms_per_m, count) in [("chest", 120., 9.2, 2), ("back", 200., 3.52, 1)] {
        let tree = kit(width);
        let mut workbench = Design::default();
        let response: Value =
            serde_json::from_str(&workbench.edit(0, &tree.to_string(), false)?)?;
        let bodies = response["scene"]["bodies"].as_array().expect("bodies");
        assert_eq!(bodies.len(), 2);
        let volume = |id: u32| {
            bodies.iter().find(|b| b["id"] == id).expect("pad or trace")["analytic_volume"]
                .as_f64()
                .expect("analytic volume")
        };
        let area = volume(2) / THICK;
        let length = volume(7) / (TRACK * FOIL);
        assert!((area - width * H).abs() < 1e-7);
        assert!((length - (8. * (width - 2. * X0) + 7. * PI * R)).abs() < 1e-7);
        let step = workbench.step()?;
        assert_eq!(step.matches("MANIFOLD_SOLID_BREP").count(), 2);
        fs::write(dir.join(format!("{name}.step")), step)?;
        fs::write(
            dir.join(format!("{name}.tree.json")),
            serde_json::to_string_pretty(&tree)?,
        )?;
        println!("{name}: {area:.1} mm², {length:.3} mm");
        let key = name.to_uppercase();
        constants.push_str(&format!(
            "const {key}: Pad = Pad {{\n    area: {:.8},\n    length: {:.10},\n    ohms_per_m: {ohms_per_m},\n}};\n",
            area/1e6,length/1e3
        ));
        records.push(json!({"pad":name,"quantity":count,"size_mm":[width,H],"substrate_mm":THICK,
          "trace_section_mm":[TRACK,FOIL],"area_mm2":area,"length_mm":length,"assumed_ohm_per_m":ohms_per_m}));
    }
    fs::write(
        dir.join("pads.json"),
        serde_json::to_string_pretty(&records)?,
    )?;
    fs::write("src/pads.rs", constants)?;
    Ok(())
}
