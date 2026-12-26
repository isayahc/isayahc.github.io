//! MA-07 flight and inspection. One FormaRust scene for native export and WASM.
mod mining;
mod terrain;
use forma_core::{AssetReference, Coordinates, Error, Instance, Scene, Transform, SCHEMA_VERSION};
pub use mining::{Game, Input};
use std::{
    cell::RefCell,
    f64::consts::{PI, TAU},
};
use terrain::{Terrain, CELLS, LENGTH};
type Point = [f64; 3];
const BODY: [&str; 8] = [
    "frame", "cap", "hatch", "optics", "cargo", "laser", "skids", "antenna",
];
const GROUPS: usize = BODY.len() + 8;
const OUTPUT: usize = GROUPS * 6 + 4;
const ZERO: Point = [0.; 3];
const POD_X: f64 = 2.02;
const POD_Z: f64 = 0.993;
const SKID: f64 = 1.22;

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

/// Routine flyby for the portfolio. Acceleration and speed vanish at each stop.
pub fn tour(t: f64) -> [f64; 10] {
    let t = t.rem_euclid(LENGTH);
    let sector = (t / 12.).floor();
    let clock = t - sector * 12.;
    let stop = sector * 12. + 6.;
    let u = if clock < 6. {
        ((clock + 4.) / 8.).min(1.)
    } else {
        ((clock - 8.) / 8.).max(0.)
    };
    let blend = u.powi(3) * (10. + u * (6. * u - 15.));
    let z = stop + 12. * (blend - if clock < 6. { 1. } else { 0. });
    let speed = 45. * (u * (1. - u)).powi(2);
    let accel = 11.25 * u * (1. - u) * (1. - 2. * u);
    let a = t * TAU / 12.;
    let height = 2.59 + 0.145 * a.cos() + 0.042 * (2. * a).sin();
    let lift = 180. * (1.62 - (TAU / 12.).powi(2) * (0.145 * a.cos() + 0.168 * (2. * a).sin()));
    [
        z,
        clock,
        if (sector as usize).is_multiple_of(2) {
            -4.55
        } else {
            4.55
        },
        stop - z + 0.7,
        ((clock - 4.6) / 2.68).clamp(0., 1.),
        f64::from((4.6..7.28).contains(&clock)),
        height,
        speed,
        lift,
        180. * accel,
    ]
}

pub struct Drone {
    pub scene: Scene,
    terrain: Terrain,
    pub data: [f64; OUTPUT],
    pub mission: Game,
    pub station: [f64; 10],
}

impl Default for Drone {
    fn default() -> Self {
        let mut d = Self {
            scene: assembly(),
            terrain: Terrain::new(),
            data: [0.; OUTPUT],
            mission: Game::new(0),
            station: tour(0.),
        };
        d.pose([0.; 3], 0., 0., 0.).expect("invalid assembly");
        // Recover the actual force lever and feet from the workbench assembly.
        let p = d.scene.world_point("engine-1", ZERO).unwrap();
        d.mission.lever = p[0].abs();
        d.mission.floor = -d.scene.world_point("skids", [0., -0.12, 0.]).unwrap()[1];
        d.sample(0.428, 0.).unwrap();
        d
    }
}

impl Drone {
    fn pose(&mut self, center: Point, yaw: f64, gimbal: f64, split: f64) -> Result<(), Error> {
        let items = &mut self.scene.instances;
        let poses = [
            transform(center, [0., yaw, 0.]),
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
        let yaw = 0.075 * (t * TAU / 12.).sin();
        let track = ((5.3 - (clock - 6.).abs()) / 2.5).clamp(0., 1.);
        let gimbal = (x.atan2(aim - 0.19) - yaw) * track * (1. - split);
        self.pose([0., h + 0.25 * split, z], yaw, gimbal, split)
    }

    pub fn pilot_pose(&mut self) -> Result<(), Error> {
        let g = &self.mission;
        let [x, z] = g.sites[g.target()];
        let yaw = g.angle;
        let local = (x - g.p[0] - 0.19 * yaw.sin()).atan2(z - g.p[2] - 0.19 * yaw.cos()) - yaw;
        self.pose(g.p, yaw, local, 0.)
    }

    pub fn pilot(&mut self, dt: f64, input: Input) -> *const f64 {
        self.mission.advance(dt, input, &self.terrain);
        self.mission.report(&self.terrain)
    }

    pub fn start(&mut self, level: usize) -> *const f64 {
        let lever = self.mission.lever;
        let floor = self.mission.floor;
        self.mission = Game::new(level);
        self.mission.lever = lever;
        self.mission.floor = floor;
        self.mission.report(&self.terrain)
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
    x: f64,
    z: f64,
    vertical: f64,
    yaw: f64,
    flags: u32,
    nx: f64,
    nz: f64,
) -> *const f64 {
    if ![dt, x, z, vertical, yaw, nx, nz]
        .into_iter()
        .all(f64::is_finite)
    {
        return std::ptr::null();
    }
    let input = Input {
        stick: [x, z],
        vertical: vertical.clamp(-1., 1.),
        yaw: yaw.clamp(-1., 1.),
        mine: flags & 1 != 0,
        brake: flags & 2 != 0,
        manual: flags & 4 != 0,
        waypoint: (flags & 8 != 0).then_some([nx, nz]),
    };
    VEHICLE.with(|d| d.borrow_mut().pilot(dt, input))
}
#[no_mangle]
pub extern "C" fn sample_height(x: f64, z: f64) -> f64 {
    VEHICLE.with(|d| d.borrow().terrain.height(x, z))
}
#[no_mangle]
pub extern "C" fn grid() -> *const f32 {
    VEHICLE.with(|d| d.borrow().terrain.0.as_ptr())
}
static MODEL: [f64; 4] = [LENGTH, CELLS as f64, GROUPS as f64, OUTPUT as f64];
#[no_mangle]
pub extern "C" fn model() -> *const f64 {
    MODEL.as_ptr()
}
