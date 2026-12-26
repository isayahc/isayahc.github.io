//! Deterministic MA-06 field controller. Meters, seconds and a Y-up world.
//! A fixed step advances both the mission and two alternating support tripods.
use super::{layout, smooth, Point, RefCell, PI, ROBOT, TAU};

type Xz = [f64; 2];
const SITES: [[Xz; 4]; 3] = [
    [[0., -8.9], [9.8, 1.0], [-9.5, 1.8], [0., 9.1]],
    [[-8.8, -8.0], [8.8, -8.4], [8.8, 8.5], [-8.8, 8.5]],
    [[-11., 7.8], [11., 8.5], [0., -11.5], [0., 6.1]],
];
const HZ: f64 = 60.;
const STEP: usize = 10;
const REACH: f64 = 5.65;
const DOCK: f64 = 5.45;
const DIG: u32 = 81;
const LIMIT: f64 = 12.8;
const GRADE: f64 = 0.24;
const LEN: usize = 32;

fn distance(a: Xz, b: Xz) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}

fn rotate([x, z]: Xz, yaw: f64) -> Xz {
    let (s, c) = yaw.sin_cos();
    [x * c + z * s, z * c - x * s]
}

fn nominal(i: usize, at: Xz, yaw: f64) -> Xz {
    let foot = layout(i).1;
    let [x, z] = rotate([foot[0], foot[2]], yaw);
    [x + at[0], z + at[1]]
}

#[derive(Clone)]
pub(super) struct Game {
    sites: [Xz; 4],
    done: [u32; 3],
    pub center: Xz,
    velocity: Xz,
    pub heading: f64,
    pub feet: [Xz; 6],
    pub lifts: [f64; 6],
    pub phase: f64,
    ticks: usize,
    settle: usize,
    started: bool,
    elapsed: u32,
    launch: u32,
    beam: bool,
    remainder: f64,
    values: [f64; LEN],
}

impl Game {
    fn new(sector: usize) -> Self {
        Self {
            sites: SITES[sector % SITES.len()],
            done: [0; 3],
            center: [0.; 2],
            velocity: [0.; 2],
            heading: PI,
            feet: std::array::from_fn(|i| nominal(i, [0.; 2], PI)),
            lifts: [0.; 6],
            phase: 0.,
            ticks: 0,
            settle: 0,
            started: false,
            elapsed: 0,
            launch: 0,
            beam: false,
            remainder: 0.,
            values: [0.; LEN],
        }
    }

    pub fn height(&self, field: &super::Terrain, x: f64, z: f64) -> f64 {
        field.height(x + self.center[0], z + self.center[1]) * GRADE
    }

    pub fn oriented(&self, v: Point) -> Point {
        let [x, z] = rotate([v[0], v[2]], self.heading);
        [x, v[1], z]
    }

    fn target(&self) -> usize {
        (0..3)
            .filter(|&i| self.done[i] != DIG)
            .min_by(|&a, &b| {
                distance(self.sites[a], self.center)
                    .total_cmp(&distance(self.sites[b], self.center))
            })
            .unwrap_or(3)
    }

    /// Advance one fixed step. A vein cannot yield twice. A completed haul locks input.
    fn tick(&mut self, input: Xz, mine: bool) {
        self.beam = false;
        if self.launch > 0 {
            self.launch = (self.launch + 1).min(241);
            self.walk([0.; 2]);
            return;
        }
        let target = self.target();
        let near = distance(self.sites[target], self.center);
        if target == 3 && near <= DOCK {
            self.launch = 1;
            self.walk([0.; 2]);
            return;
        }
        let magnitude = input[0].hypot(input[1]);
        self.started |= magnitude > 0.04 || mine;
        self.elapsed += u32::from(self.started);
        let lock = mine && target < 3 && near <= REACH;
        if lock {
            self.done[target] += 1;
            self.beam = self.done[target] < DIG;
        }
        let intent = if lock || magnitude <= 0.04 {
            [0.; 2]
        } else {
            input.map(|v| v / magnitude.max(1.) * 3.35)
        };
        self.walk(intent);
    }

    /// Translate and yaw the chassis while leaving each support foot fixed in world space.
    /// The swing tripod leads the chassis by half a stance at touchdown.
    fn walk(&mut self, intent: Xz) {
        let mut vel = std::array::from_fn(|i| self.velocity[i] * 0.81 + intent[i] * 0.19);
        let speed = distance(vel, [0.; 2]);
        if speed < 0.035 {
            vel = [0.; 2];
        }
        let error = (vel[0].atan2(vel[1]) - self.heading + PI).rem_euclid(TAU) - PI;
        let turn = if speed > 0.28 {
            (error * 3.5).clamp(-0.92, 0.92)
        } else {
            0.
        };
        // Bound simultaneous rotation and translation by the available leg reach.
        let travel = 1. - 0.53 * turn.abs();
        self.velocity = vel;
        let old = self.center;
        for i in 0..2 {
            self.center[i] = (old[i] + vel[i] * travel / HZ).clamp(-LIMIT, LIMIT);
        }
        for (i, &site) in self.sites.iter().enumerate() {
            if i < 3 && self.done[i] == DIG {
                continue;
            }
            let d = distance(self.center, site);
            let radius = if i == 3 { 4.65 } else { 3.98 };
            if d < radius {
                for (v, c) in self.center.iter_mut().zip(site) {
                    *v = c + (*v - c) * radius / d;
                }
                // A deposit can overlap the field edge. Do not let its normal push
                // the body past the boundary, or clamp it inside the deposit.
                if self.center.iter().any(|v| v.abs() > LIMIT) {
                    self.center = old;
                }
            }
        }
        let delta = [self.center[0] - old[0], self.center[1] - old[1]];
        self.heading = (self.heading + turn / HZ).rem_euclid(TAU);
        if distance(old, self.center) > 1e-8 || turn != 0. {
            self.settle = STEP * 2;
        }
        if self.settle == 0 && self.ticks.is_multiple_of(STEP) {
            return;
        }
        self.settle = self.settle.saturating_sub(1);
        let group = (self.ticks / STEP) % 2;
        let k = self.ticks % STEP;
        let blend = smooth((k + 1) as f64 / STEP as f64);
        let prior = smooth(k as f64 / STEP as f64);
        let f = ((blend - prior) / (1. - prior)).clamp(0., 1.);
        let lead = STEP as f64 * 0.5;
        let ahead = std::array::from_fn(|i| self.center[i] + delta[i] * lead);
        for i in (group..6).step_by(2) {
            let goal = nominal(i, ahead, self.heading + turn / HZ * lead);
            for (v, g) in self.feet[i].iter_mut().zip(goal) {
                *v += f * (g - *v);
            }
            self.lifts[i] = if k + 1 == STEP {
                0.
            } else {
                0.32 * (PI * (k + 1) as f64 / STEP as f64).sin().powi(2)
            };
        }
        self.ticks = (self.ticks + 1) % (2 * STEP);
        self.phase = self.ticks as f64 / (2 * STEP) as f64;
    }

    /// Compact state for the browser. The four site rows contain world X, Z and mined fraction.
    fn snapshot(&mut self) -> *const f64 {
        let t = self.target();
        let d = distance(self.center, self.sites[t]);
        let in_range = t < 3 && d <= REACH;
        let count = self.done.iter().filter(|&&p| p == DIG).count();
        self.values[..18].copy_from_slice(&[
            self.center[0],
            self.center[1],
            self.heading,
            self.elapsed as f64 / HZ,
            count as f64,
            t as f64,
            d,
            f64::from(in_range),
            f64::from(self.beam),
            self.launch.saturating_sub(1) as f64 / HZ,
            f64::from(self.launch > 0),
            f64::from(self.started),
            REACH,
            DOCK,
            LIMIT,
            GRADE,
            f64::from(self.center.iter().any(|x| x.abs() >= LIMIT - 0.01)),
            self.phase,
        ]);
        for (i, [x, z]) in self.sites.into_iter().enumerate() {
            let n = 18 + 3 * i;
            self.values[n..n + 3].copy_from_slice(&[
                x,
                z,
                self.done.get(i).copied().unwrap_or_default() as f64 / DIG as f64,
            ]);
        }
        self.values.as_ptr()
    }
}

thread_local! {
    static GAME: RefCell<Game> = RefCell::new(Game::new(0));
    static TOUR: RefCell<[f64;6]> = const { RefCell::new([0.;6]) };
}

#[no_mangle]
pub extern "C" fn miner_start(sector: u32) -> *const f64 {
    GAME.with(|g| {
        let mut g = g.borrow_mut();
        *g = Game::new(sector as usize);
        g.snapshot()
    })
}

#[no_mangle]
pub extern "C" fn miner_update(dt: f64, right: f64, down: f64, tool: u32) -> *const f64 {
    if ![dt, right, down].into_iter().all(f64::is_finite) {
        return std::ptr::null();
    }
    GAME.with(|g| {
        let mut g = g.borrow_mut();
        g.remainder += dt.clamp(0., 0.25) * HZ;
        while g.remainder >= 1. {
            g.tick([right.clamp(-1., 1.), down.clamp(-1., 1.)], tool != 0);
            g.remainder -= 1.;
        }
        g.snapshot()
    })
}

#[no_mangle]
pub extern "C" fn miner_pose() -> *const f64 {
    GAME.with(|g| {
        ROBOT.with(|r| {
            let mut rover = r.borrow_mut();
            if rover.animate(0., 0., Some(&g.borrow())).is_err() {
                return std::ptr::null();
            }
            rover.data.as_ptr()
        })
    })
}

/// Showcase route, interrupted by a short extraction every four full strides.
/// A seek into the gait inspector cancels the dwell without modifying a player's run.
#[no_mangle]
pub extern "C" fn miner_tour(travel: f64, dwell: f64, dt: f64) -> *const f64 {
    TOUR.with(|t| {
        let mut row = t.borrow_mut();
        let spacing = 4. * super::STRIDE;
        let slot = (travel / spacing).floor();
        let site = (slot + 0.5) * spacing;
        let mut z = travel;
        let mut hold = if travel >= site { 2.26 } else { 0. };
        if travel < site && travel + dt * 0.92 >= site {
            z = site;
            hold = 0.0001;
        } else if dwell > 0. && dwell < 2.25 {
            hold = dwell + dt;
        } else {
            z += dt * 0.92;
        }
        *row = [
            z.rem_euclid(super::LENGTH),
            hold,
            if (slot as i32) % 2 == 0 { -4.98 } else { 4.98 },
            site - z + 0.38,
            ((hold - 0.21) / 1.35).clamp(0., 1.),
            f64::from((0.21..1.56).contains(&hold)),
        ];
        row.as_ptr()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Rover;

    #[test]
    fn complete_every_route() {
        for level in 0..SITES.len() {
            let mut g = Game::new(level);
            let mut rover = Rover::default();
            for _ in 0..1800 {
                let t = g.target();
                let pos = g.sites[t];
                g.tick([pos[0] - g.center[0], pos[1] - g.center[1]], true);
                rover.animate(0., 0., Some(&g)).unwrap();
                assert!(rover.data[crate::OUTPUT - 1] < 0.0005);
                assert!(rover.data[crate::OUTPUT - 2] >= 3.);
                if g.launch > 120 {
                    break;
                }
            }
            assert_eq!(g.done, [DIG; 3]);
            assert!(g.launch > 120);
            let at = g.elapsed;
            for _ in 0..60 {
                g.tick([1., 1.], true);
            }
            assert_eq!(at, g.elapsed);
        }
    }

    #[test]
    fn deposits_do_not_push_the_rover_out_of_bounds() {
        for sector in 0..SITES.len() {
            let mut g = Game::new(sector);
            let mut seed = 12342u32;
            for _ in 0..360 {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                let (s, c) = (f64::from(seed) / 4294967296. * TAU).sin_cos();
                for _ in 0..171 {
                    g.tick([c, s], false);
                    assert!(g.center.iter().all(|v| v.abs() <= LIMIT));
                    for (i, &site) in g.sites.iter().enumerate() {
                        let min = if i == 3 { 4.65 } else { 3.98 };
                        assert!(distance(g.center, site) >= min - 1e-9);
                    }
                }
            }
        }
    }

    #[test]
    fn steering_and_partial_extraction() {
        let mut g = Game::new(0);
        for _ in 0..120 {
            g.tick([0.; 2], false);
        }
        assert_eq!(g.elapsed, 0);
        for _ in 0..120 {
            g.tick([0.; 2], true);
        }
        assert_eq!(g.done, [0; 3]);
        for _ in 0..110 {
            g.tick([0., -1.], true);
        }
        assert!(g.done[0] > 0 && g.done[0] < DIG);
        let saved = g.done;
        let mut rover = Rover::default();
        let mut seed = 97831u32;
        let mut input = [1., 0.];
        for i in 0..4096 {
            if i % 36 == 0 {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                let (s, c) = (seed as f64 * 0.1).sin_cos();
                input = if i % 180 == 0 { [0., 0.] } else { [s, c] };
            }
            let feet = g.feet;
            let lifts = g.lifts;
            g.tick(input, false);
            for j in 0..6 {
                if lifts[j] == 0. && g.lifts[j] == 0. {
                    assert_eq!(feet[j], g.feet[j]);
                }
            }
            assert_eq!(g.done, saved);
            assert!(g.center.iter().all(|v| v.abs() <= LIMIT + 1e-7));
            rover.animate(0., 0., Some(&g)).unwrap();
            assert!(rover.data[crate::OUTPUT - 1] < 0.0005);
        }
    }
}
