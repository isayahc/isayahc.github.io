//! MA-07 flight and inspection. One FormaRust scene for native export and WASM.
mod attitude;
mod belt;
mod mining;
use forma_core::{AssetReference, Coordinates, Error, Instance, Scene, Transform, SCHEMA_VERSION};
pub use mining::{Game, Input};
use std::{cell::RefCell, f64::consts::TAU};
const LENGTH: f64 = 48.;
type Point = [f64; 3];
const BODY: [&str; 8] = [
    "frame", "cap", "hatch", "optics", "cargo", "laser", "skids", "antenna",
];
const GROUPS: usize = BODY.len() + 8;
const OUTPUT: usize = GROUPS * 6 + 4;
const ZERO: Point = [0.; 3];
const POD_X: f64 = 2.02;
const POD_Z: f64 = 0.993;

fn component(id: String, asset: &str, parent_id: Option<String>) -> Instance {
    Instance {
        id: id.clone(),
        name: id,
        asset_id: asset.into(),
        parent_id,
        asset_version: None,
        cloud_version_id: None,
        transform: Transform::default(),
        visible: true,
    }
}

/// Bind every placed rigid group to its workbench mesh digest and dimensions.
fn assembly() -> Scene {
    let catalog: serde_json::Value = serde_json::from_str(include_str!("inventory.json")).unwrap();
    let assets = catalog
        .as_object()
        .unwrap()
        .iter()
        .map(|(key, row)| AssetReference {
            id: key.clone(),
            source_digest: row["digest"].as_str().unwrap().into(),
            dimensions_xyz_m: serde_json::from_value(row["size"].clone()).unwrap(),
            color_rgb: None,
            semantics: None,
            filesystem_version: None,
            manifest_path: None,
            project_revision: None,
        })
        .collect();
    let mut instances = Vec::with_capacity(GROUPS);
    for name in BODY {
        instances.push(component(
            name.into(),
            name,
            (name != "frame").then(|| "frame".to_owned()),
        ));
    }
    for i in 0..4 {
        let name = format!("engine-{}", i + 1);
        instances.push(component(name.clone(), "engine", Some("frame".to_owned())));
        instances.push(component(format!("bell-{}", i + 1), "bell", Some(name)));
    }
    let scene = Scene {
        schema_version: SCHEMA_VERSION.into(),
        id: "ma-07".into(),
        revision: 0,
        coordinates: Coordinates::default(),
        room_width_depth_height_m: [LENGTH, LENGTH, 12.],
        assets,
        instances,
        regions: vec![],
        dependencies: vec![],
        animation: None,
        source_oi: None,
    };
    scene.validate().expect("invalid FormaRust assembly");
    scene
}

fn transform(p: Point, angles: Point) -> Transform {
    Transform {
        translation_m: p,
        rotation_xyz_deg: angles.map(f64::to_degrees),
    }
}

/// Periodic inspection shot. A fresh asteroid enters during the last
/// two seconds, followed by five pulses and a stream of recovered ore.
pub fn tour(time: f64) -> [f64; 10] {
    let t = time.rem_euclid(LENGTH);
    let u = (t + 2.).rem_euclid(8.) - 2.;
    let progress = ((u + 2.) / 2.25).clamp(0., 1.);
    let incoming = (1. - progress).powi(3);
    let phase = t * TAU / 8.;
    let height = 2.56 + 0.135 * phase.sin();
    let x = -3.07 + 0.061 * u - 6.1 * incoming;
    let z = 3.18 - 0.096 * u + 3.7 * incoming;
    let age = [0.36, 0.91, 1.46, 2.01, 2.56]
        .into_iter()
        .filter(|shot| u >= *shot)
        .map(|shot| u - shot)
        .next_back()
        .unwrap_or(2.);
    let force = -180. * 0.135 * (TAU / 8.).powi(2) * phase.sin();
    [
        t * 2.4,
        u,
        x,
        z,
        ((t + 2.) / 8.).floor() % 3.,
        age,
        height,
        2.4,
        force,
        0.29 * phase.cos(),
    ]
}

pub struct Drone {
    pub scene: Scene,
    pub data: [f64; OUTPUT],
    pub mission: Game,
    pub station: [f64; 10],
}

impl Default for Drone {
    fn default() -> Self {
        let mut d = Self {
            scene: assembly(),
            data: [0.; OUTPUT],
            mission: Game::new(0),
            station: tour(0.),
        };
        d.pose([0.; 3], ZERO, 0., 0.).expect("invalid assembly");
        // Recover the actual force lever from the workbench assembly.
        let p = d.scene.world_point("engine-1", ZERO).unwrap();
        d.mission.lever = p[0].abs();
        d.sample(0.428, 0.).unwrap();
        d
    }
}

impl Drone {
    fn pose(
        &mut self,
        center: Point,
        rotation: Point,
        gimbal: f64,
        split: f64,
    ) -> Result<(), Error> {
        let items = &mut self.scene.instances;
        let poses = [
            transform(center, rotation),
            transform([0., 0.488 + 0.56 * split, 0.], ZERO),
            transform([0., 0.772 + 1.09 * split, 0.], ZERO),
            transform([0., -0.006, 1.19 + 1.42 * split], ZERO),
            transform([0., 0.035, -1.403 - 1.19 * split], ZERO),
            transform([0., -0.50 - 0.71 * split, 0.19], [0., gimbal, 0.]),
            transform([0., -1.1 - 0.95 * split, 0.], ZERO),
            transform([-0.735, 0.905 + 1.61 * split, -0.483 - 0.48 * split], ZERO),
        ];
        for (inst, tr) in items.iter_mut().zip(poses) {
            inst.transform = tr;
        }
        for i in 0..4 {
            let x = if i % 2 == 0 { -1. } else { 1. };
            let z = if i < 2 { 1. } else { -1. };
            let j = BODY.len() + 2 * i;
            items[j].transform = transform(
                [x * (POD_X + 0.984 * split), 0., z * (POD_Z + 0.698 * split)],
                ZERO,
            );
            items[j + 1].transform = transform([0., -0.488 - 0.988 * split, 0.], ZERO);
        }
        for (row, inst) in self
            .data
            .as_chunks_mut::<6>()
            .0
            .iter_mut()
            .zip(&self.scene.instances)
        {
            row[..3].copy_from_slice(&inst.transform.translation_m);
            row[3..].copy_from_slice(&inst.transform.rotation_xyz_deg.map(f64::to_radians));
        }
        // Keep the camera centered while the FormaRust scene retains world coordinates.
        self.data[0] = 0.;
        self.data[2] = 0.;
        let pivot = self.scene.world_point("laser", [0., -0.216, 0.])?;
        self.data[GROUPS * 6..GROUPS * 6 + 3].copy_from_slice(&[
            pivot[0] - center[0],
            pivot[1],
            pivot[2] - center[2],
        ]);
        self.data[OUTPUT - 1] = self.scene.world_point("skids", [0., -0.12, 0.])?[1];
        Ok(())
    }

    pub fn sample(&mut self, t: f64, split: f64) -> Result<(), Error> {
        if !t.is_finite() || !(0.0..=1.0).contains(&split) {
            return Err(Error::new(
                "INPUT",
                "sample",
                "Invalid flight time or separation",
            ));
        }
        self.station = tour(t);
        let [z, clock, x, aim, _, _, h, ..] = self.station;
        let yaw = 0.09 * (t * TAU / 8.).sin();
        let track = ((clock + 2.) / 1.55).clamp(0., 1.) * ((5.7 - clock) / 1.55).clamp(0., 1.);
        let gimbal = (x.atan2(aim - 0.19) - yaw) * track * (1. - split);
        self.pose([0., h + 0.25 * split, z], [0., yaw, 0.], gimbal, split)
    }

    pub fn pilot_pose(&mut self) -> Result<(), Error> {
        self.assembly_pose(0.)
    }
    pub fn assembly_pose(&mut self, split: f64) -> Result<(), Error> {
        let g = &self.mission;
        let [x, _, f] = g.attitude.local(g.aim);
        let local = (-x).atan2(f - 0.19);
        self.pose(g.p, g.attitude.frame_angles(), local * (1. - split), split)?;
        // The render frame follows the vehicle on all three axes.
        self.data[1] = 0.;
        self.data[OUTPUT - 3] -= self.mission.p[1];
        self.data[OUTPUT - 1] -= self.mission.p[1];
        Ok(())
    }
    pub fn pilot(&mut self, dt: f64, input: Input) -> *const f64 {
        self.mission.advance(dt, input);
        self.mission.report()
    }
    pub fn start(&mut self, level: usize) -> *const f64 {
        let lever = self.mission.lever;
        self.mission = Game::new(level);
        self.mission.lever = lever;
        self.mission.report()
    }
}

thread_local! {static VEHICLE:RefCell<Drone>=RefCell::new(Drone::default());}
#[no_mangle]
pub extern "C" fn frame_at(time: f64, split: f64) -> *const f64 {
    VEHICLE.with(|d| {
        let mut d = d.borrow_mut();
        if d.sample(time, split).is_err() {
            return std::ptr::null();
        }
        d.data.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn miner_pose() -> *const f64 {
    VEHICLE.with(|d| {
        let mut d = d.borrow_mut();
        if d.pilot_pose().is_err() {
            return std::ptr::null();
        }
        d.data.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn miner_inspect(split: f64) -> *const f64 {
    VEHICLE.with(|d| {
        let mut d = d.borrow_mut();
        if !(0.0..=1.0).contains(&split) || d.assembly_pose(split).is_err() {
            return std::ptr::null();
        }
        d.data.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn miner_showcase() -> *const f64 {
    VEHICLE.with(|d| {
        let mut d = d.borrow_mut();
        d.start(3);
        d.mission.launch_showcase();
        d.mission.report()
    })
}
#[no_mangle]
pub extern "C" fn miner_roam(dt: f64) -> *const f64 {
    if !dt.is_finite() {
        return std::ptr::null();
    }
    VEHICLE.with(|d| {
        let mut d = d.borrow_mut();
        d.mission.roam(dt);
        d.mission.report()
    })
}
#[no_mangle]
pub extern "C" fn miner_handoff() -> *const f64 {
    VEHICLE.with(|d| {
        let mut d = d.borrow_mut();
        d.mission.handoff();
        d.mission.report()
    })
}
#[no_mangle]
pub extern "C" fn miner_start(level: u32) -> *const f64 {
    VEHICLE.with(|d| d.borrow_mut().start(level as usize))
}
#[no_mangle]
pub extern "C" fn miner_tour(time: f64) -> *const f64 {
    VEHICLE.with(|d| {
        let mut d = d.borrow_mut();
        d.station = tour(time);
        d.station.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn miner_update(
    dt: f64,
    right: f64,
    forward: f64,
    up: f64,
    yaw: f64,
    flags: u32,
    x: f64,
    y: f64,
    tx: f64,
    ty: f64,
    setback: f64,
    rise: f64,
    pitch: f64,
    roll: f64,
    look_x: f64,
    look_y: f64,
    side: f64,
) -> *const f64 {
    if ![
        dt, right, forward, up, yaw, x, y, tx, ty, setback, rise, pitch, roll, look_x, look_y, side,
    ]
    .into_iter()
    .all(f64::is_finite)
        || tx <= 0.
        || ty <= 0.
        || setback < 0.
    {
        return std::ptr::null();
    }
    let input = Input {
        thrust: [right, up, forward].map(|n| n.clamp(-1., 1.)),
        yaw: yaw.clamp(-1., 1.),
        pitch: pitch.clamp(-1., 1.),
        roll: roll.clamp(-1., 1.),
        look: [look_x, look_y],
        side,
        fire: flags & 1 != 0,
        brake: flags & 2 != 0,
        tractor: flags & 4 != 0,
        cursor: (flags & 8 != 0).then_some([x.clamp(-1., 1.), y.clamp(-1., 1.)]),
        lens: [tx, ty, setback, rise],
    };
    VEHICLE.with(|d| d.borrow_mut().pilot(dt, input))
}
static MODEL: [f64; 8] = [
    LENGTH,
    mining::ROW as f64,
    GROUPS as f64,
    OUTPUT as f64,
    mining::LAYOUT[0] as f64,
    mining::LAYOUT[1] as f64,
    mining::LAYOUT[2] as f64,
    mining::LAYOUT[3] as f64,
];
#[no_mangle]
pub extern "C" fn model() -> *const f64 {
    MODEL.as_ptr()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mounted_frame_matches_pilot_forward_and_up_at_every_attitude() {
        let mut drone = Drone::default();
        drone.start(3);
        for i in 0..300 {
            drone.pilot(
                1. / 60.,
                Input {
                    yaw: if i < 90 { 1. } else { -0.36 },
                    roll: if i < 90 { 0. } else { 0.77 },
                    pitch: if i < 90 { 0. } else { 1. },
                    thrust: if i < 20 { [0.3, 0., 0.] } else { ZERO },
                    ..Input::default()
                },
            );
            drone.pilot_pose().unwrap();
            for axis in [[0., 0., 1.], [0., 1., 0.]] {
                let mounted = drone.scene.world_point("frame", axis).unwrap();
                let expected = drone.mission.attitude.world(axis);
                for j in 0..3 {
                    assert!((mounted[j] - drone.mission.p[j] - expected[j]).abs() < 1e-8);
                }
            }
        }
    }
}
