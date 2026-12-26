//! Build the structural parts directly in the pinned FormaRust workbench.
//! STEP, editable feature trees and display triangles all come from the same Design.
use forma_core::workbench::Design;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{collections::BTreeMap, fs, path::PathBuf};

type Point = [f64; 3];
fn profile(points: &[[f64; 2]]) -> Value {
    let segments: Vec<_> = points
        .windows(2)
        .map(|p| {
            let x = p[1][0] - p[0][0];
            let y = p[1][1] - p[0][1];
            json!({"length":x.hypot(y),"angle":y.atan2(x).to_degrees(),"sweep":0})
        })
        .collect();
    json!({"kind":"path","x":points[0][0],"y":points[0][1],"segments":segments,"closing":0})
}
fn circle(r: f64) -> Value {
    json!({"kind":"circle","x":0,"y":0,"radius":r})
}
fn transaction(id: &str, sketch: Value, depth: f64, bores: &[[f64; 3]]) -> Value {
    let mut nodes = vec![
        json!({"id":1,"name":format!("{id} profile"),"feature":sketch}),
        json!({"id":2,"name":id,"feature":{"kind":"extrude","profile":1,"height":depth},"pose":{"z":-depth/2.}}),
    ];
    for &[x, y, r] in bores {
        let prev = nodes.len();
        nodes.push(json!({"id":prev+1,"feature":{"kind":"circle","x":x,"y":y,"radius":r}}));
        nodes.push(json!({"id":prev+2,"feature":{"kind":"extrude","profile":prev+1,"height":depth+2.},"pose":{"z":-depth/2.-1.}}));
        nodes.push(json!({"id":prev+3,"feature":{"kind":"boolean","mode":"cut","left":prev,"right":prev+2,"exact":true}}));
    }
    json!({"op":"load","nodes":nodes})
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let out = PathBuf::from(std::env::args_os().nth(1).expect("CAD output directory"));
    fs::create_dir_all(&out)?;
    let mut parts = BTreeMap::<String, Vec<Value>>::new();
    let mut report = vec![];
    let mut add = |group: &str,
                   id: &str,
                   finish: &str,
                   sketch: Value,
                   depth: f64,
                   bores: &[[f64; 3]],
                   horizontal: bool,
                   centers: &[Point]|
     -> Result<(), Box<dyn std::error::Error>> {
        let mut cad = Design::default();
        let tree = transaction(id, sketch, depth, bores);
        let result = cad
            .edit(0, &tree.to_string(), false)
            .map_err(|why| format!("{id} design: {why}"))?;
        let parsed: Value = serde_json::from_str(&result)?;
        let bodies = parsed["scene"]["bodies"].as_array().unwrap();
        assert_eq!(bodies.len(), 1);
        let body = &bodies[0];
        let volume = body["analytic_volume"]
            .as_f64()
            .unwrap_or_else(|| body["volume"].as_f64().unwrap());
        assert!(volume.is_finite() && volume > 0.);
        let step = cad.step().map_err(|why| format!("{id} STEP: {why}"))?;
        assert!(step.contains("MANIFOLD_SOLID_BREP"));
        fs::write(out.join(format!("{id}.step")), &step)?;
        fs::write(
            out.join(format!("{id}.tree.json")),
            serde_json::to_vec_pretty(&tree)?,
        )?;
        let faces: Vec<Vec<Point>> = serde_json::from_value(body["mesh"].clone())?;
        // The kernel emits convex face fragments. Keep counterclockwise winding and mm precision.
        let mut triangles = Vec::new();
        for f in faces {
            for edge in f[1..].windows(2) {
                for [x, y, z] in [f[0], edge[0], edge[1]] {
                    let p = if horizontal { [x, -z, y] } else { [x, y, z] };
                    triangles.push(p.map(|c| (c * 1000.).round() as i32));
                }
            }
        }
        let digest = format!("{:x}", Sha256::digest(step.as_bytes()));
        let qty = centers.len()
            * if matches!(group, "engine" | "bell") {
                4
            } else {
                1
            };
        report.push(json!({"name":id,"link":group,"count":qty,"mm3":volume,"bores":bores.len(),"sha256":digest,"centers_mm":centers,"rotate_x_deg":if horizontal{90}else{0}}));
        parts
            .entry(group.into())
            .or_default()
            .push(json!({"id":id,"finish":finish,"centers":centers,"xyz_um":triangles}));
        Ok(())
    };
    let zero = [[0., 0., 0.]];

    let oct = |x: f64, y: f64, cut: f64| {
        profile(&[
            [-x + cut, -y],
            [x - cut, -y],
            [x, -y + cut],
            [x, y - cut],
            [x - cut, y],
            [-x + cut, y],
            [-x, y - cut],
            [-x, -y + cut],
        ])
    };
    let bore = |w: f64, h: f64, r: f64| [[-w, -h, r], [w, -h, r], [-w, h, r], [w, h, r]];
    let bolts = bore(810., 830., 24.);
    add(
        "frame",
        "lower-bulkhead",
        "alloy",
        oct(1100., 1140., 331.),
        129.,
        &bolts,
        true,
        &[[0., -335., 0.]],
    )?;
    add(
        "frame",
        "equipment-bus",
        "graphite",
        oct(1060., 1100., 315.),
        538.,
        &[],
        true,
        &zero,
    )?;
    add(
        "frame",
        "thrust-truss",
        "steel",
        oct(2030., 145., 54.),
        202.,
        &bore(1350., 80., 30.),
        true,
        &[[0., -33., 993.], [0., -33., -993.]],
    )?;
    add(
        "frame",
        "truss-fairing",
        "orange",
        oct(1980., 131., 50.),
        89.,
        &bore(1350., 80., 30.),
        true,
        &[[0., 115., 993.], [0., 115., -993.]],
    )?;
    add(
        "frame",
        "side-rail",
        "white",
        oct(137., 703., 100.),
        625.,
        &[],
        true,
        &[[-1134., 0., 0.], [1134., 0., 0.]],
    )?;
    add(
        "frame",
        "bus-collar",
        "orange",
        oct(1140., 1160., 353.),
        92.,
        &bolts,
        true,
        &[[0., 277., 0.]],
    )?;
    add(
        "cap",
        "avionics-shell",
        "white",
        oct(1125., 1140., 350.),
        322.,
        &bolts,
        true,
        &zero,
    )?;
    add(
        "cap",
        "thermal-break",
        "rubber",
        oct(989., 1032., 340.),
        51.,
        &bolts,
        true,
        &[[0., 185., 0.]],
    )?;
    add(
        "hatch",
        "dorsal-hatch",
        "orange",
        oct(988., 1031., 355.),
        132.,
        &bore(652., 680., 28.),
        true,
        &zero,
    )?;
    add(
        "hatch",
        "panel-inset",
        "black",
        oct(478., 643., 60.),
        45.,
        &[],
        true,
        &[[0., 85., -83.]],
    )?;
    add(
        "optics",
        "optical-bridge",
        "black",
        oct(945., 320., 136.),
        262.,
        &[[0., 0., 258.]],
        false,
        &zero,
    )?;
    add(
        "optics",
        "visor-frame",
        "white",
        oct(889., 278., 137.),
        79.,
        &[[0., 0., 246.], [-550., 0., 121.], [550., 0., 121.]],
        false,
        &[[0., 0., 151.]],
    )?;
    add(
        "optics",
        "lens-flange",
        "orange",
        circle(367.),
        125.,
        &[[0., 0., 245.]],
        false,
        &[[0., 0., 239.]],
    )?;
    add(
        "optics",
        "lens-barrel",
        "graphite",
        circle(302.),
        275.,
        &[[0., 0., 208.]],
        false,
        &[[0., 0., 329.]],
    )?;
    add(
        "cargo",
        "cargo-bay",
        "alloy",
        oct(888., 294., 105.),
        533.,
        &[],
        true,
        &zero,
    )?;
    add(
        "cargo",
        "sample-cartridge",
        "orange",
        oct(226., 213., 49.),
        641.,
        &[],
        true,
        &[[-511., 102., 0.], [0., 102., 0.], [511., 102., 0.]],
    )?;
    add(
        "skids",
        "landing-runner",
        "steel",
        oct(70., 1117., 57.),
        115.,
        &[],
        true,
        &[[-940., 0., 0.], [940., 0., 0.]],
    )?;
    add(
        "skids",
        "crush-pad",
        "rubber",
        oct(118., 189., 57.),
        64.,
        &[],
        true,
        &[
            [-940., -88., -860.],
            [940., -88., -860.],
            [-940., -88., 860.],
            [940., -88., 860.],
        ],
    )?;
    add(
        "laser",
        "extractor-yoke",
        "black",
        circle(292.),
        204.,
        &[[0., 0., 105.]],
        true,
        &zero,
    )?;
    add(
        "laser",
        "gimbal",
        "orange",
        oct(226., 192., 72.),
        394.,
        &[[0., 0., 96.]],
        false,
        &[[0., -216., 61.]],
    )?;
    add(
        "antenna",
        "comms-mount",
        "steel",
        circle(179.),
        119.,
        &[[0., 0., 81.]],
        true,
        &zero,
    )?;
    add(
        "engine",
        "propulsion-case",
        "white",
        oct(466., 466., 243.),
        505.,
        &[[0., 0., 226.]],
        true,
        &zero,
    )?;
    add(
        "engine",
        "pod-cap",
        "orange",
        oct(475., 475., 242.),
        225.,
        &[[0., 0., 174.]],
        true,
        &[[0., 374., 0.]],
    )?;
    add(
        "engine",
        "manifold",
        "alloy",
        circle(387.),
        91.,
        &[[0., 0., 135.]],
        true,
        &[[0., 539., 0.]],
    )?;
    add(
        "engine",
        "fuel-inlet",
        "graphite",
        circle(205.),
        611.,
        &[[0., 0., 103.]],
        true,
        &zero,
    )?;
    add(
        "engine",
        "mounting-band",
        "black",
        oct(475., 475., 245.),
        132.,
        &[[0., 0., 221.]],
        true,
        &[[0., -324., 0.]],
    )?;
    add(
        "bell",
        "chamber",
        "steel",
        circle(289.),
        212.,
        &[[0., 0., 162.]],
        true,
        &zero,
    )?;
    add(
        "bell",
        "throat-ring",
        "alloy",
        circle(257.),
        57.,
        &[[0., 0., 174.]],
        true,
        &[[0., -139., 0.]],
    )?;
    add(
        "bell",
        "outlet-lip",
        "steel",
        circle(392.),
        55.,
        &[[0., 0., 349.]],
        true,
        &[[0., -449., 0.]],
    )?;
    let mut inventory = BTreeMap::new();
    for (id, pieces) in &parts {
        let mut lo = [f64::INFINITY; 3];
        let mut hi = [f64::NEG_INFINITY; 3];
        for piece in pieces {
            for origin in piece["centers"].as_array().unwrap() {
                for xyz in piece["xyz_um"].as_array().unwrap() {
                    for i in 0..3 {
                        let value =
                            origin[i].as_f64().unwrap() / 1000. + xyz[i].as_f64().unwrap() / 1e6;
                        lo[i] = lo[i].min(value);
                        hi[i] = hi[i].max(value);
                    }
                }
            }
        }
        let dimensions: [f64; 3] = std::array::from_fn(|i| hi[i] - lo[i]);
        let digest = format!("{:x}", Sha256::digest(serde_json::to_vec(pieces)?));
        inventory.insert(id, json!({"digest":digest,"size":dimensions}));
    }
    fs::write(out.join("parts.json"), serde_json::to_vec_pretty(&report)?)?;
    fs::write(out.join("inventory.json"), serde_json::to_vec(&inventory)?)?;
    fs::write(out.join("mesh.json"), serde_json::to_vec(&parts)?)?;
    println!(
        "FormaRust workbench generated {} designs in {} groups",
        report.len(),
        parts.len()
    );
    Ok(())
}
