//! Compile the tooling route and measured insert dimensions into the line.
use forma_core::production::{Decision, Operation, Order};
use std::collections::{BTreeMap, BTreeSet};
use std::{env, fs, path::PathBuf};

struct Pad {
    area: f64,
    length: f64,
    ohms_per_m: f64,
}
include!("../../../textile/engine/src/pads.rs");

fn stock(items: &[(&str, u32)]) -> BTreeMap<String, u32> {
    items.iter().map(|(s, q)| (s.to_string(), *q)).collect()
}

fn operation(machine: &str, inputs: &[(&str, u32)], output: &str) -> Operation {
    Operation {
        id: machine.to_string(),
        machine: machine.to_string(),
        inputs: stock(inputs),
        outputs: stock(&[(output, 1)]),
        tools: BTreeMap::new(),
    }
}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=../../../textile/engine/src/pads.rs");
    const { assert!(BACK.length > CHEST.length) };
    let blank = (CHEST.area * 1e6).round() as u32;
    let yarn = (CHEST.length * 1e6).round() as u32;
    let width = blank / 160;
    assert_eq!(width * 160, blank);
    let mut order = Order {
        machines: BTreeSet::from(["Cut".into(), "Stitch".into(), "Test".into()]),
        stock: stock(&[("fabric_mm2", blank), ("yarn_um", yarn)]),
        goal: stock(&[("checked", 1)]),
        operations: vec![
            operation("Test", &[("stitched", 1)], "checked"),
            operation("Cut", &[("fabric_mm2", blank)], "blank"),
            operation("Stitch", &[("blank", 1), ("yarn_um", yarn)], "stitched"),
        ],
        state_limit: 16,
    };
    let Decision::Proposed { route, expected } = order.plan().unwrap() else {
        panic!("No production route");
    };
    assert_eq!(expected, stock(&[("blank", 1), ("yarn_um", yarn)]));
    assert_eq!(route.len(), 3);
    order.machines.remove("Test");
    assert_eq!(order.plan().unwrap(), Decision::Unreachable);
    let path = PathBuf::from(env::var("OUT_DIR").unwrap()).join("recipe.rs");
    fs::write(
        path,
        format!(
            "const ROUTE:[Stage;3]=[Stage::{},Stage::{},Stage::{}];\n\
         const WIDTH_MM:u32={width};\nconst THREAD_UM:u32={yarn};\nconst OHMS:f64={};\n",
            route[0],
            route[1],
            route[2],
            CHEST.length * CHEST.ohms_per_m
        ),
    )
    .unwrap();
}
