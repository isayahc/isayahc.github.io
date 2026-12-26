//! A local inertial frame in the asteroid belt. The browser supplies controls and
//! the chase camera's frustum. All target selection, impacts and cargo are here.
mod autopilot;
use super::{
    attitude::Attitude,
    belt::{Belt, Rock, COUNT as ROCKS, VIEW},
    Point, POD_X, ZERO,
};
use autopilot::Guidance;

const DT: f64 = 1. / 120.;
const JET: f64 = 690.;
const EXHAUST: f64 = 7200.;
const TANK: f64 = 22.;
const DRY: f64 = 158.;
const RANGE: f64 = 16.;
const LASER: f64 = 94.;
const QUOTAS: [u32; 4] = [12, 18, 26, 0]; // The last mode has no cargo limit.

const ORE: usize = 80;
const BURSTS: usize = 12;
pub const LAYOUT: [usize; 4] = [59, ROCKS, ORE, BURSTS];
pub const ROW: usize = LAYOUT[0] + 10 * ROCKS + 6 * (ORE + BURSTS);
fn sub(a: Point, b: Point) -> Point {
    std::array::from_fn(|i| a[i] - b[i])
}
fn add(a: Point, v: Point, scale: f64) -> Point {
    std::array::from_fn(|i| a[i] + v[i] * scale)
}
fn dot(a: Point, b: Point) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn norm(a: Point) -> f64 {
    dot(a, a).sqrt()
}
fn cap(a: Point, max: f64) -> Point {
    let m = norm(a);
    if m > max {
        a.map(|x| x * max / m)
    } else {
        a
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Input {
    /// Screen right, vertical, forward.
    pub thrust: Point,
    pub yaw: f64,
    pub pitch: f64,
    pub roll: f64,
    pub look: [f64; 2],
    pub side: f64,
    pub fire: bool,
    pub brake: bool,
    pub tractor: bool,
    /// Normalized display coordinates. The default shot follows the sight.
    pub cursor: Option<[f64; 2]>,
    /// Half-angle tangents, camera setback and camera rise.
    pub lens: [f64; 4],
}
impl Default for Input {
    fn default() -> Self {
        Self {
            thrust: ZERO,
            yaw: 0.,
            pitch: 0.,
            roll: 0.,
            look: [0., 0.],
            side: 0.,
            fire: false,
            brake: false,
            tractor: false,
            cursor: None,
            lens: [0.81, 0.49, 10.5, 2.6],
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Drop {
    p: Point,
    v: Point,
    ttl: f64,
    kind: u8,
    pulled: bool,
}
#[derive(Clone, Copy, Default)]
struct Burst {
    p: Point,
    ttl: f64,
    size: f64,
    kind: u8,
}
pub struct Game {
    pub p: Point,
    v: Point,
    pub attitude: Attitude,
    belt: Belt,
    guide: Guidance,
    pub lever: f64,
    jets: [f64; 4],
    fuel: f64,
    hull: u8,
    damage: f64,
    level: usize,
    seed: u32,
    armed: bool,
    elapsed: u32,
    remainder: f64,
    cargo: u32,
    quota: u32,
    killed: u32,
    heat: f64,
    cooling: bool,
    cooldown: f64,
    tractor: bool,
    braking: bool,
    pub aim: Point,
    target: Option<usize>,
    impact: Point,
    shots: u32,
    picked: f64,
    rocks: Vec<Rock>,
    drops: [Drop; ORE],
    bursts: [Burst; BURSTS],
    next_burst: usize,
    pub values: Vec<f64>,
}
impl Game {
    pub fn new(level: usize) -> Self {
        let level = level % QUOTAS.len();
        let mut game = Self {
            p: ZERO,
            v: ZERO,
            attitude: Attitude::default(),
            belt: Belt::default(),
            guide: Guidance::default(),
            lever: POD_X,
            jets: [0.; 4],
            fuel: TANK,
            hull: 4,
            damage: 0.,
            level,
            seed: 81351 + level as u32 * 781,
            armed: false,
            elapsed: 0,
            remainder: 0.,
            cargo: 0,
            quota: QUOTAS[level],
            killed: 0,
            heat: 0.,
            cooling: false,
            cooldown: 0.,
            tractor: false,
            braking: false,
            aim: [0., 2.6, -32.],
            target: None,
            impact: ZERO,
            shots: 0,
            picked: 0.,
            rocks: vec![Rock::default(); ROCKS],
            drops: [Drop::default(); ORE],
            bursts: [Burst::default(); BURSTS],
            next_burst: 0,
            values: vec![0.; ROW],
        };
        game.belt.sync(&mut game.rocks, ZERO, 0., level);
        game.acquire(Input::default());
        game
    }
    fn random(&mut self) -> f64 {
        self.seed = self.seed.wrapping_mul(1664525).wrapping_add(1013904223);
        f64::from(self.seed) / 4294967296.
    }
    fn mass(&self) -> f64 {
        DRY + self.fuel + self.cargo as f64 * 1.5
    }
    fn world(&self, p: Point) -> Point {
        self.attitude.world(p)
    }
    fn local(&self, p: Point) -> Point {
        self.attitude.local(p)
    }
    /// Body-frame translation and attitude jets are independent. The brake
    /// commands thrust against world velocity, even after a half turn.
    fn burn(&mut self, input: Input) {
        let mass = self.mass();
        self.braking = input.brake;
        let [right, up, forward] = if input.brake {
            cap(self.local(self.v).map(|v| -v * mass / DT), 2. * JET)
        } else {
            cap(input.thrust, 1.).map(|n| n * 2. * JET)
        };
        let angular = self.attitude.step(
            DT,
            [input.yaw, input.pitch, input.roll],
            input.brake,
            mass,
            self.lever,
        );
        let cost = (right.abs() + up.abs() + forward.abs() + angular) * DT / EXHAUST;
        let duty = if cost > 0. {
            (self.fuel / cost).min(1.)
        } else {
            1.
        };
        if !self.guide.active {
            self.fuel = (self.fuel - cost).max(0.);
        }
        self.jets = [up, -right, forward * 0.5, forward * 0.5].map(|f| f * duty * 240. / JET);
        let acceleration = self.world([right, up, forward]).map(|f| f * duty / mass);
        self.p = add(add(self.p, self.v, DT), acceleration, 0.5 * DT * DT);
        self.v = add(self.v, acceleration, DT);
    }
    /// Only the sight ray can trigger a hit. A small tolerance covers the
    /// irregular silhouette of the rendered rock and fingertip placement.
    fn acquire(&mut self, input: Input) {
        let [tx, ty, back, rise] = input.lens;
        let [x, y] = input.cursor.unwrap_or_default();
        let dir = self.world(cap([x * tx, y * ty, 1.], 1.));
        let origin = self.world([input.side, rise, -back]);
        let mut best = f64::INFINITY;
        self.target = None;
        self.aim = add(origin, dir, LASER + back);
        for (i, r) in self.rocks.iter().enumerate() {
            if r.hp == 0 {
                continue;
            }
            let pos = sub(r.p, self.p);
            if dot(pos, pos) > (LASER + r.r).powi(2) {
                continue;
            }
            let d = sub(pos, origin);
            let along = dot(d, dir);
            if along < back + 0.15 {
                continue;
            }
            let miss2 = (dot(d, d) - along * along).max(0.);
            let tolerance = 0.96 * r.r + along * ty * 0.016;
            if miss2 > tolerance * tolerance {
                continue;
            }
            let depth = along - ((r.r * 0.97).powi(2) - miss2).max(0.).sqrt();
            if depth < best {
                best = depth;
                self.target = Some(i);
                self.aim = add(origin, dir, depth);
            }
        }
    }
    fn burst(&mut self, p: Point, size: f64, kind: u8) {
        self.bursts[self.next_burst] = Burst {
            p,
            ttl: 1.25,
            size,
            kind,
        };
        self.next_burst = (self.next_burst + 1) % BURSTS;
    }
    fn crack(&mut self, i: usize) {
        let rock = self.rocks[i];
        if !self.guide.active {
            self.killed += 1;
        }
        self.record_seam(rock);
        self.burst(rock.p, rock.r, rock.kind);

        for n in 0..(4 + rock.kind) {
            if let Some(index) = self.drops.iter().position(|d| d.ttl <= 0.) {
                let a = n as f64 * 2.4 + rock.spin;
                let axis = cap([a.sin(), self.random() * 1.6 - 0.8, a.cos()], 1.);
                self.drops[index] = Drop {
                    p: add(rock.p, axis, rock.r * 0.68),
                    v: add(rock.v, axis, 0.49 + self.random() * 0.78),
                    kind: rock.kind,
                    ttl: 90.,
                    pulled: false,
                };
            }
        }
    }
    fn pulse(&mut self) {
        if !self.guide.active {
            self.shots += 1;
        }
        self.pulse_delay();
        self.impact = add(self.p, self.aim, 1.);
        self.cooldown = 0.158;
        self.heat = (self.heat + 0.111).min(1.);
        self.cooling = self.heat >= 0.999;
        if let Some(i) = self.target {
            self.rocks[i].hp -= 1;
            self.rocks[i].flash = 0.145;
            self.belt.record(self.rocks[i], self.elapsed as f64 * DT);
            if self.rocks[i].hp == 0 {
                self.crack(i);
            } else {
                self.burst(self.impact, 0.34, self.rocks[i].kind);
            }
        }
    }
    fn debris(&mut self) {
        for rock in &mut self.rocks {
            if rock.hp == 0 {
                continue;
            }
            rock.p = add(rock.p, rock.v, DT);
            rock.flash = (rock.flash - DT).max(0.);
            let offset = sub(self.p, rock.p);
            let distance2 = dot(offset, offset);
            if distance2 > (rock.r + 1.95).powi(2) {
                continue;
            }
            let d = distance2.sqrt();
            let n = offset.map(|v| v / d.max(0.00001));
            let impact = dot(sub(self.v, rock.v), n);
            self.p = add(rock.p, n, rock.r + 1.955);
            if impact < 0. {
                self.v = add(self.v, n, -1.48 * impact);
                if !self.guide.active && self.damage <= 0. && impact < -1.1 {
                    self.hull = self.hull.saturating_sub(1);
                    self.damage = 1.6;
                }
            }
        }
        self.belt.sync(
            &mut self.rocks,
            self.p,
            self.elapsed as f64 * DT,
            self.level,
        );
        for b in &mut self.bursts {
            b.ttl = (b.ttl - DT).max(0.);
        }
    }
    fn collect(&mut self) {
        for d in &mut self.drops {
            if d.ttl <= 0. {
                continue;
            }
            let delta = sub(self.p, d.p);
            let dist = norm(delta);
            d.pulled = dist < 5.5 || (self.tractor && dist < RANGE);
            if d.pulled {
                let desired = add(self.v, cap(delta.map(|v| v * 5.), 34.), 1.);
                d.v = add(d.v, sub(desired, d.v), DT * 6.);
            }
            d.p = add(d.p, d.v, DT);
            d.ttl = (d.ttl - DT).max(0.);
            if norm(sub(self.p, d.p)) <= 1.9 {
                d.ttl = 0.;
                if !self.guide.active {
                    self.cargo += 1;
                }
                self.picked = 0.62;
                if self.quota > 0 && self.cargo >= self.quota {
                    break;
                }
            }
        }
    }
    fn full(&self) -> bool {
        self.quota > 0 && self.cargo >= self.quota
    }
    fn over(&self) -> bool {
        self.full() || self.hull == 0 || self.fuel <= 0.
    }
    fn tick(&mut self, input: Input) {
        if self.over() {
            return;
        }
        self.armed |= input.fire
            || input.tractor
            || input.yaw != 0.
            || input.pitch != 0.
            || input.roll != 0.
            || norm(input.thrust) > 0.001
            || input.brake;
        if !self.armed {
            return;
        }
        self.elapsed += 1;
        if !self.guide.active {
            self.guide.manual_ticks += 1;
        }
        self.damage = (self.damage - DT).max(0.);
        self.picked = (self.picked - DT).max(0.);
        self.tractor = input.tractor;
        self.burn(input);
        self.debris();
        self.cooldown = (self.cooldown - DT).max(0.);
        self.heat = (self.heat
            - DT * if input.fire && !self.cooling {
                0.155
            } else {
                0.68
            })
        .max(0.);
        if self.cooling && self.heat <= 0.23 {
            self.cooling = false;
        }
        self.acquire(input);
        if input.fire && self.cooldown <= 0. && !self.cooling && self.hull > 0 {
            self.pulse();
        }
        if self.hull > 0 {
            self.collect();
        }
    }
    pub fn advance(&mut self, dt: f64, input: Input) {
        self.handoff();
        if !self.over() && input.look != [0.; 2] {
            self.armed = true;
            self.attitude.steer(input.look);
        }
        self.remainder += dt.clamp(0., 0.25);
        while self.remainder >= DT - 1e-12 {
            self.tick(input);
            self.remainder -= DT;
        }
        self.acquire(input);
    }
    pub fn report(&mut self) -> *const f64 {
        let flag = |b| f64::from(u8::from(b));
        let mut count = 0;
        let mut nearest = 1e9_f64;
        for d in &self.drops {
            if d.ttl > 0. {
                count += 1;
                nearest = nearest.min(norm(sub(d.p, self.p)));
            }
        }
        let impact = sub(self.impact, self.p);
        let mass = self.mass();
        let full = self.full();
        let forward = self.world([0., 0., 1.]);
        let relative_v = self.local(self.v);
        self.values[..40].copy_from_slice(&[
            self.p[0],
            self.p[1],
            self.p[2],
            forward[0].atan2(-forward[2]),
            self.v[0],
            self.v[1],
            self.v[2],
            norm(self.v),
            self.fuel / TANK,
            self.hull as f64,
            self.elapsed as f64 * DT,
            self.quota as f64,
            self.cargo as f64,
            self.killed as f64,
            flag(self.armed),
            flag(full),
            if self.hull == 0 {
                1.
            } else if self.fuel <= 0. {
                2.
            } else {
                0.
            },
            self.heat,
            flag(self.cooling),
            self.damage,
            self.cooldown,
            flag(self.tractor),
            flag(self.braking),
            self.target.map_or(-1., |i| i as f64),
            self.aim[0],
            self.aim[1],
            self.aim[2],
            self.shots as f64,
            impact[0],
            impact[1],
            impact[2],
            self.jets[0],
            self.jets[1],
            self.jets[2],
            self.jets[3],
            count as f64,
            nearest,
            self.picked,
            mass,
            self.attitude.rate[0],
        ]);
        self.values[40..44].copy_from_slice(&self.attitude.q);
        self.values[44..47].copy_from_slice(&self.attitude.rate);
        self.values[47..50].copy_from_slice(&relative_v);
        self.values[50..52].copy_from_slice(&[RANGE, LASER]);
        self.values[52..55].copy_from_slice(&self.attitude.torque);
        self.values[55..59].copy_from_slice(&[
            self.guide.manual_ticks as f64 * DT,
            self.guide.ticks as f64 * DT,
            VIEW,
            flag(self.guide.active),
        ]);
        let mut k = LAYOUT[0];
        for r in &self.rocks {
            let [x, y, z] = sub(r.p, self.p);
            self.values[k..k + 10].copy_from_slice(&[
                x,
                y,
                z,
                r.r,
                if x * x + y * y + z * z < VIEW * VIEW {
                    r.hp as f64
                } else {
                    0.
                },
                r.max_hp as f64,
                r.kind as f64,
                r.flash,
                r.shape as f64,
                r.spin,
            ]);
            k += 10;
        }
        for d in &self.drops {
            let [x, y, z] = sub(d.p, self.p);
            self.values[k..k + 6].copy_from_slice(&[x, y, z, d.ttl, d.kind as f64, flag(d.pulled)]);
            k += 6;
        }
        for b in &self.bursts {
            let [x, y, z] = sub(b.p, self.p);
            self.values[k..k + 6].copy_from_slice(&[x, y, z, b.ttl, b.kind as f64, b.size]);
            k += 6;
        }
        self.values.as_ptr()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn run(g: &mut Game, n: usize, input: Input) {
        for _ in 0..n {
            g.advance(DT, input);
        }
    }
    #[test]
    fn drift_is_inertial_and_braking_burns_fuel() {
        let mut g = Game::new(0);
        run(
            &mut g,
            120,
            Input {
                thrust: [0., 0., 1.],
                ..Input::default()
            },
        );
        let (v, p, fuel) = (g.v, g.p, g.fuel);
        run(&mut g, 120, Input::default());
        assert_eq!(g.v, v);
        assert_eq!(g.fuel, fuel);
        assert!(norm(sub(g.p, add(p, v, 1.))) < 1e-9);
        run(
            &mut g,
            150,
            Input {
                brake: true,
                ..Input::default()
            },
        );
        assert!(norm(g.v) < 1e-8 && g.fuel < fuel);
    }
    #[test]
    fn turning_costs_propellant_without_linear_motion() {
        let mut g = Game::new(0);
        run(
            &mut g,
            60,
            Input {
                yaw: 1.,
                ..Input::default()
            },
        );
        assert!(g.world([0., 0., 1.])[0] > 0. && g.fuel < TANK);
        assert_eq!(g.p, ZERO);
        assert!(g.attitude.rate[0] > 1.);
    }
    #[test]
    fn aiming_and_collection_are_separate() {
        let mut g = Game::new(0);
        run(
            &mut g,
            20,
            Input {
                fire: true,
                cursor: Some([-0.98, 0.98]),
                ..Input::default()
            },
        );
        assert_eq!(g.rocks[0].hp, g.rocks[0].max_hp);
        run(
            &mut g,
            110,
            Input {
                fire: true,
                cursor: Some([0., 0.]),
                ..Input::default()
            },
        );
        assert_eq!(g.killed, 1);
        assert_eq!(g.cargo, 0);
        assert_eq!(g.drops.iter().filter(|d| d.ttl > 0.).count(), 4);
        run(
            &mut g,
            120,
            Input {
                tractor: true,
                ..Input::default()
            },
        );
        assert_eq!(g.cargo, 0);
        run(
            &mut g,
            170,
            Input {
                thrust: [0., 0., 1.],
                ..Input::default()
            },
        );
        let mass = g.mass();
        run(
            &mut g,
            165,
            Input {
                tractor: true,
                brake: true,
                ..Input::default()
            },
        );
        assert_eq!(g.cargo, 4);
        assert!(g.mass() > mass);
        run(&mut g, 200, Input::default());
        assert_eq!(g.cargo, 4);
    }
    #[test]
    fn impact_and_passive_pickup() {
        let mut g = Game::new(0);
        g.rocks[0].p = [0., 0., -5.8];
        g.rocks[0].v = [0., 0., 2.];
        g.drops[0] = Drop {
            p: [3., 0., 0.],
            ttl: 5.,
            ..Drop::default()
        };
        run(
            &mut g,
            100,
            Input {
                brake: true,
                ..Input::default()
            },
        );
        assert_eq!(g.hull, 3);
        assert_eq!(g.cargo, 1);
    }
    #[test]
    fn overheating_and_recovery() {
        let mut g = Game::new(0);
        run(
            &mut g,
            244,
            Input {
                fire: true,
                ..Input::default()
            },
        );
        assert!(g.cooling);
        let count = g.shots;
        run(
            &mut g,
            40,
            Input {
                fire: true,
                ..Input::default()
            },
        );
        assert_eq!(g.shots, count);
        run(&mut g, 180, Input::default());
        assert!(!g.cooling && g.heat == 0.);
    }
    #[test]
    fn free_flight_collects_past_the_last_quota_and_stops_on_hull_loss() {
        let mut g = Game::new(3);
        assert_eq!(g.quota, 0);
        g.cargo = 26;
        for d in &mut g.drops[..3] {
            d.p = [0., 0., 1.];
            d.ttl = 2.;
        }
        let input = Input {
            tractor: true,
            ..Input::default()
        };
        run(&mut g, 24, input);
        assert_eq!(g.cargo, 29);
        assert!(!g.over());
        g.hull = 0;
        run(&mut g, 24, input);
        assert_eq!(g.elapsed, 24);
        g.report();
        assert_eq!(g.values[15], 0.);
        assert_eq!(g.values[16], 1.);
    }
    #[test]
    fn reverse_the_view_mid_coast_and_burn_backwards() {
        let mut g = Game::new(3);
        run(
            &mut g,
            96,
            Input {
                thrust: [0., 0., 1.],
                ..Input::default()
            },
        );
        let original = g.v;
        g.advance(
            DT,
            Input {
                look: [std::f64::consts::PI, 0.],
                ..Input::default()
            },
        );
        run(&mut g, 180, Input::default());
        assert!(g.world([0., 0., 1.])[2] > 0.99999);
        assert_eq!(g.v, original);
        run(
            &mut g,
            144,
            Input {
                thrust: [0., 0., 1.],
                ..Input::default()
            },
        );
        assert!(g.v[2] > 0. && g.p[2] < 0.);
    }
    #[test]
    fn loop_through_the_poles_and_roll_without_leveling() {
        let mut g = Game::new(3);
        for _ in 0..4 {
            g.advance(
                DT,
                Input {
                    look: [0., std::f64::consts::FRAC_PI_2],
                    ..Input::default()
                },
            );
            run(&mut g, 116, Input::default());
            assert!((g.attitude.q.iter().map(|v| v * v).sum::<f64>() - 1.).abs() < 1e-10);
            let point = [3., -4., 2.];
            assert!(norm(sub(point, g.local(g.world(point)))) < 1e-10);
        }
        assert!(g.world([0., 0., 1.])[2] < -0.999);
        run(
            &mut g,
            90,
            Input {
                roll: 1.,
                ..Input::default()
            },
        );
        run(&mut g, 180, Input::default());
        assert!(g.world([0., 1., 0.])[0] > 0.995);
        assert_eq!(g.p, ZERO);
    }
    #[test]
    fn stationary_fire_and_tractor_do_not_play_the_game() {
        for level in 0..4 {
            let mut g = Game::new(level);
            let input = Input {
                fire: true,
                tractor: true,
                ..Input::default()
            };
            run(&mut g, 360, input);
            assert_eq!(g.cargo, 0);
            // Some loose fragments can drift into range. Staying parked
            // must never vacuum up the entire field or finish a sector.
            run(&mut g, 2040, input);
            assert_eq!(g.p, ZERO);
            assert!(g.cargo < 4);
            assert!(!g.over());
        }
    }
    #[test]
    fn all_sectors_playable_at_different_aspects() {
        // Test pilot uses only normal controls. Aim at a visible rock, then
        // accelerate and brake to meet the released ore before seeking another.
        for level in 0..3 {
            for lens in [[0.78, 0.487, 13.65, 3.257], [0.398, 0.861, 12.85, 3.87]] {
                let mut g = Game::new(level);
                for _ in 0..1200 {
                    let mut pilot = Input {
                        lens,
                        tractor: true,
                        ..Input::default()
                    };
                    if let Some(d) = g
                        .drops
                        .iter()
                        .filter(|d| d.ttl > 0.)
                        .min_by(|a, b| norm(sub(a.p, g.p)).total_cmp(&norm(sub(b.p, g.p))))
                    {
                        let v = add(d.v, cap(sub(d.p, g.p).map(|n| n * 0.65), 12.), 1.);
                        pilot.thrust = g.local(cap(sub(v, g.v), 1.));
                    } else {
                        pilot.brake = norm(g.v) > 0.1;
                        let mut nearest = 100.;
                        for r in &g.rocks {
                            if r.hp == 0 {
                                continue;
                            }
                            let p = sub(r.p, g.p);
                            let [x, y, z] = g.local(p);
                            let ax = x / (lens[0] * (z + lens[2]));
                            let ay = (y - lens[3]) / (lens[1] * (z + lens[2]));
                            if z > 2. && ax.abs() < 0.93 && ay.abs() < 0.93 && norm(p) < nearest {
                                nearest = norm(p);
                                pilot.cursor = Some([ax, ay]);
                                pilot.fire = true;
                            }
                        }
                        if !pilot.fire && !pilot.brake {
                            pilot.yaw = 0.32;
                        }
                    }
                    g.advance(0.1, pilot);
                    if g.over() {
                        break;
                    }
                }
                assert_eq!(
                    g.cargo, g.quota,
                    "sector {level}, lens {lens:?}, hull {}",
                    g.hull
                );
                assert!(g.hull > 0 && g.killed > 0 && norm(g.p) > 5.);
            }
        }
    }
}
