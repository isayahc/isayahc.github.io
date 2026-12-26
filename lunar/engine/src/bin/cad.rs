//! Build the structural parts directly in the pinned FormaRust workbench.
//! STEP, editable feature trees and display triangles all come from the same Design.
use forma_core::workbench::Design;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{collections::BTreeMap, fs, path::PathBuf};

type Point = [f64; 3];
type Outline = Vec<[f64; 2]>;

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
fn scaled(points: &[[f64; 2]], sx: f64, sy: f64) -> Value {
    profile(
        &points
            .iter()
            .map(|p| [p[0] * sx, p[1] * sy])
            .collect::<Outline>(),
    )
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
            * if matches!(group, "pivot" | "femur" | "shin" | "shoe" | "cover") {
                6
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
    let deck = [
        [-830., -904.],
        [-556., -1291.],
        [556., -1291.],
        [830., -904.],
        [907., 167.],
        [790., 870.],
        [510., 1292.],
        [-510., 1292.],
        [-790., 870.],
        [-907., 167.],
    ];
    let bolt_grid = [
        [-565., -802., 22.],
        [565., -802., 22.],
        [-565., 802., 22.],
        [565., 802., 22.],
    ];
    add(
        "frame",
        "belly",
        "black",
        profile(&deck),
        266.,
        &bolt_grid,
        true,
        &[[0., -82., 0.]],
    )?;
    add(
        "frame",
        "frame-plate",
        "steel",
        profile(&deck),
        56.,
        &bolt_grid,
        true,
        &[[0., 80., 0.]],
    )?;
    add(
        "deck",
        "carrier",
        "graphite",
        scaled(&deck, 0.928, 0.954),
        196.,
        &bolt_grid,
        true,
        &[[0., 103., 0.]],
    )?;
    add(
        "deck",
        "deck-panel",
        "orange",
        scaled(&deck, 0.91, 0.957),
        85.,
        &bolt_grid,
        true,
        &[[0., 209., 0.]],
    )?;
    add(
        "lid",
        "equipment-fairing",
        "white",
        profile(&[
            [-472., -1143.],
            [472., -1143.],
            [651., -871.],
            [679., 236.],
            [503., 506.],
            [-503., 506.],
            [-679., 236.],
            [-651., -871.],
        ]),
        331.,
        &[],
        true,
        &[[0., 24., 0.]],
    )?;
    add(
        "battery",
        "battery-tray",
        "alloy",
        profile(&[
            [-335., -601.5],
            [335., -601.5],
            [374.5, -562.],
            [374.5, 562.],
            [335., 601.5],
            [-335., 601.5],
            [-374.5, 562.],
            [-374.5, -562.],
        ]),
        231.,
        &[],
        true,
        &[[0., 0., -290.]],
    )?;
    add(
        "mast",
        "mast-sleeve",
        "steel",
        circle(250.),
        185.,
        &[[0., 0., 166.]],
        true,
        &[[0., 90., 0.]],
    )?;
    add(
        "scanner",
        "scanner-base",
        "graphite",
        circle(196.),
        56.,
        &[[0., 0., 49.]],
        true,
        &zero,
    )?;
    let optical = [
        [-650., -125.],
        [-500., -264.],
        [500., -264.],
        [650., -125.],
        [650., 161.],
        [530., 259.],
        [-530., 259.],
        [-650., 161.],
    ];
    let lenses = [[-224., 0., 150.], [224., 0., 150.]];
    add(
        "head",
        "camera-pod",
        "orange",
        profile(&optical),
        632.,
        &lenses,
        false,
        &zero,
    )?;
    add(
        "head",
        "optical-gasket",
        "black",
        scaled(&optical, 0.958, 0.887),
        98.,
        &lenses,
        false,
        &[[0., 0., 331.]],
    )?;
    add(
        "head",
        "lens-plate",
        "alloy",
        scaled(&optical, 0.927, 0.797),
        28.,
        &lenses,
        false,
        &[[0., 0., 377.]],
    )?;
    add(
        "head",
        "lens-mask",
        "black",
        scaled(&optical, 0.897, 0.745),
        34.,
        &lenses,
        false,
        &[[0., 0., 386.]],
    )?;
    add(
        "pivot",
        "hip-slew",
        "graphite",
        circle(275.),
        370.,
        &[[0., 0., 102.]],
        true,
        &zero,
    )?;
    add(
        "femur",
        "hip-drive",
        "black",
        circle(222.),
        456.,
        &[[0., 0., 91.]],
        false,
        &zero,
    )?;
    add(
        "femur",
        "upper-link",
        "alloy",
        profile(&[
            [20., -160.],
            [290., -190.],
            [880., -125.],
            [1100., -100.],
            [1090., 119.],
            [880., 183.],
            [245., 196.],
            [70., 125.],
        ]),
        292.,
        &[[304., 0., 62.], [846., 0., 66.]],
        false,
        &zero,
    )?;
    add(
        "femur",
        "upper-shell",
        "orange",
        profile(&[
            [96., 163.],
            [210., 245.],
            [745., 245.],
            [961., 174.],
            [853., 57.],
            [330., 3.],
            [210., 25.],
        ]),
        395.,
        &[[798., 136., 15.]],
        false,
        &zero,
    )?;
    add(
        "femur",
        "side-plate",
        "ochre",
        profile(&[
            [190., -101.],
            [306., -169.],
            [900., -116.],
            [855., 33.],
            [360., -22.],
            [225., -17.],
        ]),
        45.,
        &[],
        false,
        &[[0., 0., 160.], [0., 0., -160.]],
    )?;
    add(
        "shin",
        "knee-drive",
        "black",
        circle(245.),
        500.,
        &[[0., 0., 102.]],
        false,
        &zero,
    )?;
    add(
        "shin",
        "lower-link",
        "graphite",
        profile(&[
            [50., -167.],
            [280., -192.],
            [1432., -90.],
            [1870., -55.],
            [1870., 60.],
            [580., 143.],
            [130., 145.],
        ]),
        206.,
        &[[378., 0., 64.], [1005., 0., 52.]],
        false,
        &zero,
    )?;
    add(
        "cover",
        "shin-guard",
        "white",
        profile(&[
            [164., 145.],
            [263., 257.],
            [552., 249.],
            [1247., 166.],
            [1433., 81.],
            [1356., -29.],
            [980., -29.],
            [353., -70.],
        ]),
        326.,
        &[[355., 75., 13.], [1295., 75., 13.]],
        false,
        &zero,
    )?;
    add(
        "cover",
        "knee-cap",
        "orange",
        profile(&[
            [274., 222.],
            [459., 214.],
            [520., -20.],
            [365., -46.],
            [175., 142.],
        ]),
        344.,
        &[[355., 75., 13.]],
        false,
        &zero,
    )?;
    add(
        "cover",
        "vent-insert",
        "graphite",
        profile(&[
            [574., 112.],
            [626., 155.],
            [1213., 91.],
            [1180., 51.],
            [642., 44.],
        ]),
        9.,
        &[],
        false,
        &[[0., 0., 166.], [0., 0., -166.]],
    )?;
    add(
        "shoe",
        "foot-pad",
        "rubber",
        circle(186.),
        55.,
        &[],
        true,
        &[[0., 27.5, 0.]],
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
