//! MA-06 motion adapter for FormaRust. The native tests and browser share this code.
mod mining;
mod terrain;
use forma_core::{
    ik, AssetReference, Coordinates, Error, Instance, Scene, Transform, SCHEMA_VERSION,
};
use std::{
    cell::RefCell,
    f64::consts::{PI, TAU},
};
use terrain::{Terrain, CELLS, LENGTH, STRIDE};

type Point = [f64; 3];
const COXA: f64 = 0.43;
const UPPER: f64 = 1.08;
const LOWER: f64 = 1.877;
const ANKLE: f64 = 0.173;
const STANCE: f64 = 0.60;
const BODY: [&str; 7] = ["frame", "deck", "battery", "lid", "scanner", "mast", "head"];
const CHAIN: [&str; 5] = ["pivot", "femur", "shin", "cover", "shoe"];
const GROUPS: usize = BODY.len() + 6 * CHAIN.len();
const EXTRA: usize = 12;
const OUTPUT: usize = GROUPS * 6 + EXTRA * 6 + 2;
const ZERO: Point = [0.; 3];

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
    for i in 0..6 {
        let id = |name: &str| format!("leg-{}-{name}", i + 1);
        for (name, parent) in
            CHAIN
                .into_iter()
                .zip([None, Some("pivot"), Some("femur"), Some("shin"), None])
        {
            instances.push(component(id(name), name, parent.map(id)));
        }
    }
    let scene = Scene {
        schema_version: SCHEMA_VERSION.into(),
        id: "ma-06".into(),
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
fn difference(a: Point, b: Point) -> Point {
    std::array::from_fn(|i| a[i] - b[i])
}
fn smooth(t: f64) -> f64 {
    t * t * t * (10. + t * (6. * t - 15.))
}

/// Neutral geometry and phase for one of two alternating tripods.
fn layout(i: usize) -> (Point, Point, f64) {
    let side = if i < 3 { -1. } else { 1. };
    let row = (i % 3) as f64 - 1.;
    let middle = row == 0.;
    let socket = [side * if middle { 0.904 } else { 0.747 }, 0., row * 0.91];
    let foot = [side * if middle { 2.962 } else { 2.048 }, 0., row * 2.466];
    let shift = if middle == (side > 0.) { 0. } else { 0.5 };
    (socket, foot, shift)
}

/// Scratch forward kinematics for FormaRust's bounded iterative solver.
/// The hip is relative to its mounting direction. The knee rotates relative to the femur.
fn forward(base: f64, q: &[f64]) -> ik::Pose {
    let yaw = base + q[0];
    let knee = q[1] + q[2];
    let radius = COXA + UPPER * q[1].cos() + LOWER * knee.cos();
    ik::Pose {
        position: [
            radius * yaw.cos(),
            UPPER * q[1].sin() + LOWER * knee.sin(),
            -radius * yaw.sin(),
        ],
        tool_z: [yaw.sin(), 0., yaw.cos()],
    }
}

fn solve(base: f64, position: Point) -> Result<ik::Solution, Error> {
    // A fixed, nonsingular starting posture makes arbitrary seeks independent of playback history.
    let joints = [
        ik::Joint {
            initial: 0.,
            minimum: -1.15,
            maximum: 1.15,
        },
        ik::Joint {
            initial: 0.56,
            minimum: -0.75,
            maximum: 1.52,
        },
        ik::Joint {
            initial: -2.06,
            minimum: -2.93,
            maximum: -0.29,
        },
    ];
    ik::solve(
        &joints,
        ik::Goal {
            position,
            tool_z: None,
        },
        |q| Ok(forward(base, q)),
    )
}

/// Intrinsic XYZ orientation for the sole. Rotate Y onto the slope normal, then turn about local Y.
fn sole_angles([nx, ny, nz]: Point, yaw: f64) -> Point {
    let d = (2. * (1. + ny)).sqrt();
    let (s, c) = (yaw / 2.).sin_cos();
    let (x, y, z, w) = (
        (nz * c + nx * s) / d,
        d / 2. * s,
        (-nx * c + nz * s) / d,
        d / 2. * c,
    );
    let ry = (2. * (x * z + w * y)).clamp(-1., 1.);
    if ry.abs() > 1. - 1e-13 {
        return [
            (2. * (y * z + w * x)).atan2(1. - 2. * (x * x + z * z)),
            ry.asin(),
            0.,
        ];
    }
    [
        (2. * (w * x - y * z)).atan2(1. - 2. * (x * x + y * y)),
        ry.asin(),
        (2. * (w * z - x * y)).atan2(1. - 2. * (y * y + z * z)),
    ]
}

/// The complete transform graph and the display stream derived from it.
pub struct Rover {
    pub scene: Scene,
    terrain: Terrain,
    pub data: [f64; OUTPUT],
}

impl Default for Rover {
    fn default() -> Self {
        Self {
            scene: assembly(),
            terrain: Terrain::new(),
            data: [0.; OUTPUT],
        }
    }
}

impl Rover {
    /// Evaluate a frame in meters. Exploding the display does not change any IK goals.
    pub fn sample(&mut self, travel: f64, split: f64) -> Result<(), Error> {
        self.animate(travel, split, None)
    }

    fn animate(
        &mut self,
        travel: f64,
        split: f64,
        game: Option<&mining::Game>,
    ) -> Result<(), Error> {
        if !travel.is_finite() || !(0.0..=1.0).contains(&split) {
            return Err(Error::new(
                "INPUT",
                "sample",
                "Invalid travel or separation",
            ));
        }
        let phase = game.map_or(travel / STRIDE, |g| g.phase);
        let orient = |v: Point| game.map_or(v, |g| g.oriented(v));
        let ground = |x, z| {
            game.map_or_else(
                || self.terrain.height(x, z + travel),
                |g| g.height(&self.terrain, x, z),
            )
        };
        let a = ground(-1.7, 1.56);
        let b = ground(1.7, 1.56);
        let c = ground(-1.7, -1.56);
        let d = ground(1.7, -1.56);
        let rock = (TAU * phase).sin();
        let body_y = 1.265 + 0.033 * (TAU * (2. * phase + 0.12)).cos() + (a + b + c + d) * 0.25;
        let body_angles = [
            (c + d - a - b) * 0.12 + 0.016 * (2. * TAU * phase).sin(),
            0.022 * rock,
            (b + d - a - c) * 0.11 - 0.028 * rock,
        ];
        let gaze = 0.136 + 0.23 * (TAU * phase / 4.).cos() + 0.067 * (TAU * phase / 2.).sin();
        let frame = [
            transform(
                [0.052 * rock, body_y, 0.025 * (2. * TAU * phase).sin()],
                body_angles,
            ),
            transform([0., 0.33 * split, 0.], ZERO),
            transform([0., 0.324 + 0.996 * split, 0.], ZERO),
            transform([0., 0.423 + 1.684 * split, 0.], ZERO),
            transform(
                [0., 0.655 + 2.255 * split, 0.059],
                [0., phase * TAU * 1.5, 0.],
            ),
            transform(
                [0., 0.357 + 0.724 * split, 0.839 + 0.462 * split],
                [0., gaze, 0.],
            ),
            transform(
                [
                    0.08 * gaze.sin(),
                    0.962 + 1.433 * split,
                    0.912 + 1.263 * split,
                ],
                [
                    0.033 + 0.075 * (TAU * phase / 4.).sin() - body_angles[0],
                    gaze,
                    -body_angles[2],
                ],
            ),
        ];
        for (instance, t) in self.scene.instances.iter_mut().zip(frame) {
            instance.transform = t;
        }
        if let Some(g) = game {
            let body = &mut self.scene.instances[0].transform;
            body.translation_m = orient(body.translation_m);
            body.rotation_xyz_deg = [0., g.heading.to_degrees(), 0.];
        }
        let mut contacts = 0;
        let mut worst = 0f64;
        for i in 0..6 {
            let (socket, foot, shift) = layout(i);
            let pivot = self.scene.world_point("frame", socket)?;
            let base =
                -(foot[2] - socket[2]).atan2(foot[0] - socket[0]) + game.map_or(0., |g| g.heading);
            let (x, z, y, origin, u, swing, lift) = if let Some(g) = game {
                let x = g.feet[i][0] - g.center[0];
                let z = g.feet[i][1] - g.center[1];
                let lift = g.lifts[i];
                (
                    x,
                    z,
                    ground(x, z) + lift,
                    z,
                    if lift > 0. { 0.8 } else { 0. },
                    0.,
                    lift,
                )
            } else {
                let u = (phase + shift).rem_euclid(1.);
                let swing = ((u - STANCE) / (1. - STANCE)).clamp(0., 1.);
                let origin = foot[2] + ((phase + shift).floor() - shift + STANCE / 2.) * STRIDE;
                let x = foot[0];
                let z = origin + STRIDE * smooth(swing) - travel;
                let start = self.terrain.height(x, origin);
                let end = self.terrain.height(x, origin + STRIDE);
                let lift = 0.422 * (PI * swing).sin().powi(2);
                let y = start + (end - start) * smooth(swing) + lift;
                (x, z, y, origin, u, swing, lift)
            };
            let raw = [
                ground(x - 0.15, z) - ground(x + 0.15, z),
                0.30,
                ground(x, z - 0.15) - ground(x, z + 0.15),
            ];
            let norm = raw.iter().map(|v| v * v).sum::<f64>().sqrt();
            let normal = raw.map(|v| v / norm);
            let ankle: Point = std::array::from_fn(|k| [x, y, z][k] + ANKLE * normal[k]);
            let solution = solve(base, difference(ankle, pivot))?;
            let q = solution.joints;
            let yaw = base + q[0];
            let (s, c) = yaw.sin_cos();
            let expansion = 0.377 * split;
            let poses = [
                transform(
                    [
                        pivot[0] + 0.515 * c * split,
                        pivot[1] + 0.56 * split,
                        pivot[2] - 0.515 * s * split,
                    ],
                    [0., yaw, 0.],
                ),
                transform([COXA + 0.217 * split, 0., 0.], [0., 0., q[1]]),
                transform(
                    [UPPER + expansion * q[1].cos(), -expansion * q[1].sin(), 0.],
                    [0., 0., q[2]],
                ),
                transform([0., 0.586 * split, 0.], ZERO),
                transform(
                    [x + 1.109 * c * split, y, z - 1.109 * s * split],
                    sole_angles(normal, yaw),
                ),
            ];
            let idx = BODY.len() + i * CHAIN.len();
            for (part, t) in self.scene.instances[idx..].iter_mut().zip(poses) {
                part.transform = t;
            }
            let offset = 6 * GROUPS + i * EXTRA;
            self.data[offset..offset + EXTRA].copy_from_slice(&[
                x,
                z,
                ground(x, z),
                origin,
                u,
                swing,
                lift,
                normal[0],
                normal[1],
                normal[2],
                solution.error_m,
                shift,
            ]);
            worst = worst.max(solution.error_m);
            if u <= STANCE {
                contacts += 1;
            }
        }
        self.scene.instances[0].transform.translation_m[1] += 0.56 * split;
        for (row, instance) in self
            .data
            .as_chunks_mut::<6>()
            .0
            .iter_mut()
            .zip(&self.scene.instances)
        {
            row[..3].copy_from_slice(&instance.transform.translation_m);
            row[3..].copy_from_slice(&instance.transform.rotation_xyz_deg.map(f64::to_radians));
        }
        self.data[OUTPUT - 2] = f64::from(contacts);
        self.data[OUTPUT - 1] = worst;
        Ok(())
    }
}

// One instance per WebAssembly module. Exports return borrowed views until the next call.
thread_local! {static ROBOT:RefCell<Rover>=RefCell::new(Rover::default());}

#[no_mangle]
pub extern "C" fn frame_at(travel: f64, split: f64) -> *const f64 {
    ROBOT.with(|r| {
        let mut robot = r.borrow_mut();
        if robot.sample(travel, split).is_err() {
            return std::ptr::null();
        }
        robot.data.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn sample_height(x: f64, z: f64) -> f64 {
    ROBOT.with(|r| r.borrow().terrain.height(x, z))
}
#[no_mangle]
pub extern "C" fn grid() -> *const f32 {
    ROBOT.with(|r| r.borrow().terrain.0.as_ptr())
}
#[no_mangle]
pub extern "C" fn advance(distance: f64, dt: f64) -> f64 {
    (distance + dt * 0.92).rem_euclid(LENGTH)
}
static MODEL: [f64; 10] = [
    STRIDE,
    LENGTH,
    CELLS as f64,
    COXA,
    UPPER,
    LOWER,
    ANKLE,
    STANCE,
    GROUPS as f64,
    EXTRA as f64,
];
#[no_mangle]
pub extern "C" fn model() -> *const f64 {
    MODEL.as_ptr()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_unreachable_targets() {
        assert!(solve(0., [8., -5., 2.]).is_err());
    }
    #[test]
    fn walk_and_inspect() {
        let mut r = Rover::default();
        let mut max = 0f64;
        for i in 0..=2048 {
            let t = LENGTH * i as f64 / 2048.;
            r.sample(t, 0.).unwrap();
            max = max.max(r.data[OUTPUT - 1]);
            assert!(r.data[OUTPUT - 2] >= 3.);
            if i % 64 == 0 {
                r.scene.validate().unwrap();
                for j in 0..6 {
                    let a = r
                        .scene
                        .world_point(&format!("leg-{}-shin", j + 1), [LOWER, 0., 0.])
                        .unwrap();
                    let b = r
                        .scene
                        .world_point(&format!("leg-{}-shoe", j + 1), [0., ANKLE, 0.])
                        .unwrap();
                    let error = difference(a, b).iter().map(|x| x * x).sum::<f64>().sqrt();
                    assert!(error <= 0.0005 + 1e-10);
                }
                r.sample(t, 1.).unwrap();
                r.scene.validate().unwrap();
            }
        }
        println!("2048 frames + wrap. Peak IK error {max:.9} m");
        assert!(max < 0.0005);
    }
}
