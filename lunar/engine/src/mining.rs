//! A local inertial frame in the asteroid belt. The browser supplies controls and
//! the chase camera's frustum. All target selection, impacts and cargo are here.
use super::{Point, POD_X, TAU, ZERO};

const DT: f64 = 1. / 120.;
const JET: f64 = 240.;
const TANK: f64 = 22.;
const DRY: f64 = 158.;
const RANGE: f64 = 46.;
const QUOTAS: [u32; 4] = [12, 18, 26, 0]; // The last mode has no cargo limit.
const ROCKS: usize = 18;
const ORE: usize = 80;
const BURSTS: usize = 12;
pub const LAYOUT: [usize; 4] = [40, ROCKS, ORE, BURSTS];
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
    pub fire: bool,
    pub brake: bool,
    pub tractor: bool,
    /// Normalized display coordinates, or center-priority targeting.
    pub cursor: Option<[f64; 2]>,
    /// Half-angle tangents, camera setback and camera rise.
    pub lens: [f64; 4],
}
impl Default for Input {
    fn default() -> Self {
        Self {
            thrust: ZERO,
            yaw: 0.,
            fire: false,
            brake: false,
            tractor: false,
            cursor: None,
            lens: [0.81, 0.49, 10.5, 2.6],
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Rock {
    p: Point,
    v: Point,
    r: f64,
    hp: u8,
    max_hp: u8,
    kind: u8,
    flash: f64,
    life: f64,
    spin: f64,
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
    pub angle: f64,
    spin: f64,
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
    rocks: [Rock; ROCKS],
    drops: [Drop; ORE],
    bursts: [Burst; BURSTS],
    next_burst: usize,
    pub values: [f64; ROW],
}
impl Game {
    pub fn new(level: usize) -> Self {
        let level = level % QUOTAS.len();
        let mut game = Self {
            p: ZERO,
            v: ZERO,
            angle: 0.,
            spin: 0.,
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
            rocks: [Rock::default(); ROCKS],
            drops: [Drop::default(); ORE],
            bursts: [Burst::default(); BURSTS],
            next_burst: 0,
            values: [0.; ROW],
        };
        for i in 0..ROCKS {
            game.spawn(i, true);
        }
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
    fn world(&self, [x, y, forward]: Point) -> Point {
        let (s, c) = self.angle.sin_cos();
        [x * c + forward * s, y, x * s - forward * c]
    }
    fn local(&self, [x, y, z]: Point) -> Point {
        let (s, c) = self.angle.sin_cos();
        [c * x + s * z, y, s * x - c * z]
    }
    fn spawn(&mut self, i: usize, opening: bool) {
        // One shot is available straight ahead. Other rocks cross at different depths.
        let initial = [
            [0., 2.55, 29., 4.3],
            [-15., 5.8, 25., 4.6],
            [13.5, 0.6, 22., 3.65],
            [7.6, 10.1, 38., 3.7],
            [-8., -3.8, 19., 2.15],
            [26., 7., 35., 3.8],
            [-25., -3.5, 32., 3.75],
            [3.7, -6.4, 43., 3.1],
            [-6.7, 13.6, 49., 4.6],
        ];
        let mut r = 2.25 + self.random() * 2.85;
        let mut p = ZERO;
        let mut v;
        if opening && i < initial.len() {
            let [x, y, z, radius] = initial[i];
            r = radius;
            p = [x, y, -z];
            if self.level > 0 && i > 0 {
                let twist = if self.level == 1 { 0.54 } else { -0.86 };
                let (s, c) = f64::sin_cos(twist);
                p = [c * x - s * (y - 2.6), 2.6 + s * x + c * (y - 2.6), -z];
            }
            v = [
                (self.random() - 0.5) * 1.35,
                (self.random() - 0.5) * 0.52,
                0.35 + self.random() * 0.85,
            ];
            if i == 0 {
                v = [0.21, -0.04, 0.42];
            }
        } else {
            for _ in 0..16 {
                let a = if opening {
                    self.random() * TAU
                } else {
                    (self.random() - 0.5) * 1.28
                };
                let dist = if opening {
                    28. + self.random() * 36.
                } else {
                    48. + self.random() * 26.
                };
                let elev = (self.random() - 0.48) * 0.42;
                p = add(
                    self.p,
                    self.world([a.sin() * dist, elev * dist, a.cos() * dist]),
                    1.,
                );
                if self
                    .rocks
                    .iter()
                    .all(|b| b.hp == 0 || norm(sub(b.p, p)) > b.r + r + 2.)
                {
                    break;
                }
            }
            let speed = 1.25 + self.random() * 1.5;
            v = cap(sub(self.p, p), speed);
            v[0] += self.random() - 0.5;
        }
        // In endless play new arrivals speed up with every haul.
        let tier = if self.quota == 0 {
            1. + (self.cargo as f64 / 45.).min(4.)
        } else {
            self.level as f64
        };
        let hp = (r * 0.85).round() as u8 + 1 + tier.min(3.) as u8;
        let kind = ((i + self.level + self.killed as usize) % 3) as u8;
        let spin = self.random() * TAU;
        self.rocks[i] = Rock {
            p,
            v: v.map(|n| n * (1. + tier * 0.46)),
            r,
            hp,
            max_hp: hp,
            kind,
            flash: 0.,
            life: 0.,
            spin,
        };
    }

    /// The jets produce force in body axes. Differential fore/aft burns turn
    /// the drone and consume the same finite propellant as linear manoeuvres.
    fn burn(&mut self, input: Input) {
        let mass = self.mass();
        self.braking = input.brake;
        let [right, up, forward] = if input.brake {
            cap(self.local(self.v).map(|v| -v * mass / DT), 2. * JET)
        } else {
            cap(input.thrust, 1.).map(|v| 2. * JET * v)
        };
        let inertia = mass * 1.86;
        let rate = if input.brake { 0. } else { input.yaw * 1.95 };
        let torque = ((rate - self.spin) * inertia * 9.).clamp(-850., 850.);
        let left = ((forward + torque / self.lever) * 0.5).clamp(-JET, JET);
        let right_jet = ((forward - torque / self.lever) * 0.5).clamp(-JET, JET);
        let cost = (right.abs() + up.abs() + left.abs() + right_jet.abs()) * DT / 2100.;
        let duty = if cost > 0. {
            (self.fuel / cost).min(1.)
        } else {
            1.
        };
        self.fuel = (self.fuel - cost).max(0.);
        self.jets = [up, -right, right_jet, left].map(|n| n * duty);
        let acceleration = self
            .world([right, up, left + right_jet])
            .map(|n| n * duty / mass);
        self.p = add(add(self.p, self.v, DT), acceleration, 0.5 * DT * DT);
        self.v = add(self.v, acceleration, DT);
        let alpha = (left - right_jet) * self.lever * duty / inertia;
        self.angle = (self.angle + self.spin * DT + alpha * DT * DT * 0.5).rem_euclid(TAU);
        self.spin += alpha * DT;
    }

    /// Screen-space sight line tested against moving, three-dimensional targets.
    /// Pointer mode permits misses. Assisted fire chooses a visible target.
    fn acquire(&mut self, input: Input) {
        let [tx, ty, back, rise] = input.lens;
        let [x, y] = input.cursor.unwrap_or([0.; 2]);
        let dir = cap([x * tx, y * ty, 1.], 1.);
        let origin = [0., rise, -back];
        let mut best = f64::INFINITY;
        self.target = None;
        self.aim = self.world(add(origin, dir, 94.));
        for (i, rock) in self.rocks.iter().enumerate() {
            if rock.hp == 0 {
                continue;
            }
            let pos = sub(rock.p, self.p);
            let local = self.local(pos);
            let delta = sub(local, origin);
            let depth = delta[2];
            if local[2] < 1. || depth > 107. {
                continue;
            }
            let into = dot(delta, dir);
            let miss = norm(add(delta, dir, -into));
            let fraction = miss / rock.r;
            let rank = if input.cursor.is_some() {
                if miss > rock.r * 1.06 + depth * ty * 0.014 {
                    continue;
                }
                into - ((rock.r * rock.r - miss * miss).max(0.)).sqrt()
            } else {
                let dx = delta[0] / (depth * tx);
                let dy = delta[1] / (depth * ty);
                if dx.abs() > 0.985 || dy.abs() > 0.955 {
                    continue;
                }
                dx.hypot(dy) + depth * 0.004
            };
            if rank < best {
                best = rank;
                self.target = Some(i);
                let bias = if input.cursor.is_some() {
                    fraction.min(0.74)
                } else {
                    0.
                };
                let towards_cursor = cap(add(delta.map(|v| -v), dir, into), 1.);
                let hit = add(pos, self.world(towards_cursor), bias * rock.r);
                self.aim = add(
                    hit,
                    cap(pos, 1.),
                    -rock.r * 0.91 * (1. - bias * bias).sqrt(),
                );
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
        self.killed += 1;
        self.burst(rock.p, rock.r, rock.kind);
        self.rocks[i].life = 2.3 + self.random() * 1.2;
        for n in 0..(4 + rock.kind) {
            if let Some(index) = self.drops.iter().position(|d| d.ttl <= 0.) {
                let a = n as f64 * 2.4 + rock.spin;
                let axis = cap([a.sin(), self.random() * 1.6 - 0.8, a.cos()], 1.);
                self.drops[index] = Drop {
                    p: add(rock.p, axis, rock.r * 0.68),
                    v: add(rock.v, axis, 1. + self.random() * 2.1),
                    kind: rock.kind,
                    ttl: 32.,
                    pulled: false,
                };
            }
        }
    }
    fn pulse(&mut self) {
        self.shots += 1;
        self.impact = add(self.p, self.aim, 1.);
        self.cooldown = 0.158;
        self.heat = (self.heat + 0.111).min(1.);
        self.cooling = self.heat >= 0.999;
        if let Some(i) = self.target {
            self.rocks[i].hp -= 1;
            self.rocks[i].flash = 0.145;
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
            let d = norm(offset);
            if d > rock.r + 1.95 {
                continue;
            }
            let n = offset.map(|v| v / d.max(0.00001));
            let impact = dot(sub(self.v, rock.v), n);
            self.p = add(rock.p, n, rock.r + 1.955);
            if impact < 0. {
                self.v = add(self.v, n, -1.48 * impact);
                if self.damage <= 0. {
                    self.hull = self.hull.saturating_sub(1);
                    self.damage = 1.6;
                }
            }
        }
        for i in 0..ROCKS {
            let r = &mut self.rocks[i];
            if r.hp == 0 {
                r.life -= DT;
            }
            if (r.hp == 0 && r.life <= 0.) || norm(sub(self.p, r.p)) > 105. {
                self.spawn(i, false);
            }
        }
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
            d.pulled = dist < 8. || (self.tractor && dist < RANGE);
            if d.pulled {
                let desired = add(self.v, cap(delta.map(|v| v * 5.), 34.), 1.);
                d.v = add(d.v, sub(desired, d.v), DT * 6.);
            }
            d.p = add(d.p, d.v, DT);
            d.ttl = (d.ttl - DT).max(0.);
            if norm(sub(self.p, d.p)) <= 1.9 {
                d.ttl = 0.;
                self.cargo += 1;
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
            || norm(input.thrust) > 0.001
            || input.brake;
        if !self.armed {
            return;
        }
        self.elapsed += 1;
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
        self.values[..40].copy_from_slice(&[
            self.p[0],
            self.p[1],
            self.p[2],
            self.angle,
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
            self.spin,
        ]);
        let mut k = 40;
        for r in &self.rocks {
            let [x, y, z] = sub(r.p, self.p);
            self.values[k..k + 10].copy_from_slice(&[
                x,
                y,
                z,
                r.r,
                r.hp as f64,
                r.max_hp as f64,
                r.kind as f64,
                r.flash,
                r.life,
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
        assert!(g.angle > 0. && g.fuel < TANK);
        assert_eq!(g.p, ZERO);
        assert_eq!(g.jets[2], -g.jets[3]);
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
        let mass = g.mass();
        run(
            &mut g,
            240,
            Input {
                tractor: true,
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
    fn endless_collects_past_the_last_quota_and_stops_on_hull_loss() {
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
    fn all_sectors_playable_at_different_aspects() {
        for level in 0..3 {
            for lens in [[0.78, 0.487, 13.65, 3.257], [0.398, 0.861, 12.85, 3.87]] {
                let mut g = Game::new(level);
                let mut pilot = Input {
                    lens,
                    ..Input::default()
                };
                for _ in 0..900 {
                    pilot.fire = g.target.is_some();
                    pilot.tractor = g.drops.iter().any(|d| d.ttl > 0.);
                    pilot.yaw = if !pilot.fire && !pilot.tractor {
                        0.3
                    } else {
                        0.
                    };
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
                assert!(g.hull > 0 && g.killed > 0);
            }
        }
    }
}
