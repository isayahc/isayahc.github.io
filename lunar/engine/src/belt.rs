//! Two overlapping fields on different inertial drifts. A cell's contents depend
//! only on its address and sector. Turning the camera never changes the field.
use super::{Point, TAU};
use std::collections::BTreeMap;

const CELL: f64 = 56.;
const RADIUS: i32 = 4;
const CUBE: usize = ((2 * RADIUS + 1) as usize).pow(3);
const DRIFT: [Point; 2] = [[0.13, -0.06, 0.22], [-0.16, 0.1, -0.17]];
// The launch pocket has clear space for the first burn, with bodies on all sides.
const NEAR: [[f64; 4]; 16] = [
    [0., 2.35, -24., 4.1],
    [-18., 6.2, -26., 4.8],
    [16., -2., -35., 4.5],
    [10., 17., -41., 4.2],
    [-6., -18., -30., 3.8],
    [36., 5.5, -13., 6.4],
    [-37., -5., -7., 5.8],
    [35., 0., -56., 5.1],
    [-15., 17., -58., 5.7],
    [10., 34., 5., 6.1],
    [-27., 24., 23., 4.4],
    [18., -23., 16., 5.9],
    [2., 7., 33., 5.2],
    [-16., -4., 28., 4.5],
    [-5., -35., 4., 7.3],
    [44., 20., 20., 6.5],
];
pub const COUNT: usize = NEAR.len() + 2 * CUBE;
pub const VIEW: f64 = 220.;
pub(crate) type Address = [i32; 4];

#[derive(Clone, Copy, Default)]
pub struct Rock {
    pub p: Point,
    pub v: Point,
    pub r: f64,
    pub hp: u8,
    pub max_hp: u8,
    pub kind: u8,
    pub flash: f64,
    pub spin: f64,
    pub shape: u8,
    pub(crate) key: Address,
}

impl Rock {
    pub fn opening_seam(&mut self) {
        self.p = [3.02, -0.4, -3.16];
        self.v = [0.17, -0.06, -0.25];
        self.r = 0.87;
        self.hp = 4;
        self.max_hp = 4;
        self.kind = 0;
        self.shape = 0;
        self.spin = 1.17;
    }
}
#[derive(Default)]
pub struct Belt {
    cells: [Option<[i32; 3]>; 2],
    // Store edits only. An unvisited cell costs no memory and a mined body stays gone.
    scars: BTreeMap<Address, (u8, f64)>,
}
fn sample(state: &mut u32) -> f64 {
    *state = state.wrapping_mul(1664525).wrapping_add(1013904223);
    f64::from(*state) / 4294967296.
}
fn generate(key: Address, sector: usize, time: f64) -> Rock {
    let [layer, x, y, z] = key;
    let mut seed = 0xa1b23u32 + 47 * sector as u32;
    for part in key {
        seed = (seed ^ (part as u32)).wrapping_mul(0x85ebca6b);
        seed ^= seed >> 16;
    }
    let mut rand = || sample(&mut seed);
    let mut rock = Rock {
        key,
        ..Rock::default()
    };
    if layer == 2 {
        let [mut a, mut b, c, r] = NEAR[x as usize];
        if x != 0 && sector != 3 {
            let (s, k) = (0.55 * sector as f64).sin_cos();
            (a, b) = (a * k - b * s, b * k + a * s);
        }
        rock.p = [a, b, c];
        rock.r = r;
        rock.kind = ((x as usize + sector) % 3) as u8;
        rock.v = if x == 0 {
            [0.16, -0.04, 0.12]
        } else {
            std::array::from_fn(|_| (rand() - 0.5) * 0.53)
        };
    } else {
        rock.p = [x, y, z].map(|n| (f64::from(n) + (rand() - 0.5) * 0.81) * CELL);
        if rock.p.iter().map(|a| a * a).sum::<f64>() < 54. * 54. {
            return rock;
        }
        rock.v = DRIFT[layer as usize];
        rock.r = 2.6 + rand().powi(2) * 4.65;
        rock.kind = (rand() * 3.) as u8;
    }
    rock.p = std::array::from_fn(|i| rock.p[i] + rock.v[i] * time);
    rock.hp = (rock.r * 0.84).round() as u8 + 1 + (sector % 3) as u8;
    rock.max_hp = rock.hp;
    rock.spin = rand() * TAU;
    rock.shape = (rand() * 126.) as u8;
    rock
}
impl Belt {
    pub fn record(&mut self, rock: Rock, time: f64) {
        self.scars.insert(rock.key, (rock.hp, time));
    }
    /// Only the streamed window moves with the player. Absolute trajectories
    /// are reconstructed from elapsed time when a cell becomes visible again.
    pub fn sync(&mut self, rocks: &mut [Rock], p: Point, time: f64, sector: usize) {
        if self.cells[0].is_none() {
            for (i, rock) in rocks.iter_mut().take(NEAR.len()).enumerate() {
                *rock = generate([2, i as i32, 0, 0], sector, time);
            }
        }
        for (layer, v) in DRIFT.iter().enumerate() {
            let cell = std::array::from_fn(|i| ((p[i] - v[i] * time) / CELL).round() as i32);
            if Some(cell) == self.cells[layer] {
                continue;
            }
            self.cells[layer] = Some(cell);
            let [x, y, z] = cell;
            let mut slot = NEAR.len() + layer * CUBE;
            for a in x - RADIUS..=x + RADIUS {
                for b in y - RADIUS..=y + RADIUS {
                    for c in z - RADIUS..=z + RADIUS {
                        let key = [layer as i32, a, b, c];
                        let mut rock = generate(key, sector, time);
                        if let Some(&(hp, hit)) = self.scars.get(&key) {
                            rock.hp = hp;
                            rock.flash = (0.145 + hit - time).max(0.);
                        }
                        rocks[slot] = rock;
                        slot += 1;
                    }
                }
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn horizon_fits_inside_loaded_cells_in_all_directions() {
        let earliest = (RADIUS as f64 + 0.5 - 0.405) * CELL;
        assert!(earliest > VIEW + 8.);
    }
    #[test]
    fn revisiting_a_cell_restores_its_trajectory_damage_and_depletion() {
        let mut belt = Belt::default();
        let mut rocks = vec![Rock::default(); COUNT];
        belt.sync(&mut rocks, [0.; 3], 0., 3);
        let mut damaged = rocks[NEAR.len() + 1];
        let mut empty = rocks[NEAR.len() + 2];
        assert!(damaged.hp > 1 && empty.hp > 0);
        damaged.hp -= 1;
        empty.hp = 0;
        belt.record(damaged, 0.);
        belt.record(empty, 0.);
        belt.sync(&mut rocks, [500., -620., 300.], 17., 3);
        assert!(!rocks.iter().any(|r| r.key == damaged.key));
        belt.sync(&mut rocks, [0.; 3], 37., 3);
        let r = rocks.iter().find(|r| r.key == damaged.key).unwrap();
        assert_eq!(r.hp, damaged.hp);
        assert_eq!(
            r.p,
            std::array::from_fn(|i| damaged.p[i] + 37. * damaged.v[i])
        );
        assert_eq!(rocks.iter().find(|r| r.key == empty.key).unwrap().hp, 0);
    }
}
